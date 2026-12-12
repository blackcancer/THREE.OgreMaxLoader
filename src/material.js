import { captureSampling } from './texture-sampling.js';
import { readTextureLayer, installTextureLayers, independentLayer } from './texture-layers.js';
import * as THREE from 'three';
import { originalMaterial } from './material-variants.js';
import { OgreMaxError, cloneXMLData, check } from './xml.js';
import { transparentShadowQueue, rememberTechniquePasses } from './shadow-receivers.js';
import { rememberAutomaticIllumination } from './material-illumination.js';
import { registerMaterialTechniques, materialScheme } from './material-library.js';

const alphaUniforms = new WeakMap(), alphaPasses = new WeakMap();

/**
 * Test converted OGRE alpha rejection by private pass identity, including
 * loader variants. Material names and user properties cannot enable it.
 * @param {THREE.Material} pass - Current source or drawable variant.
 * @returns {boolean} Whether equality rejects, even at threshold zero.
 * @internal
 */
export function hasStrictAlpha(pass) {
  return alphaPasses.get(originalMaterial(pass)) === 'greater';
}

/**
 * Determine whether a converted pass declares either supported alpha test.
 * A zero reference is meaningful for the strict comparison.
 * @param {THREE.Material} pass - Source or loader-created variant.
 * @returns {boolean} Whether a native caster needs the converted alpha path.
 * @internal
 */
export function hasAlphaRejection(pass) {
  return alphaPasses.has(originalMaterial(pass));
}

/**
 * Handle RGBA8 normalization by division or reciprocal multiplication. A normalized byte
 * multiplied by a rounded Float32 reciprocal can exceed the rounded quotient
 * by one ULP. Use the higher representation only for exact byte thresholds.
 * Preserve fractional application edits and the zero and one endpoints.
 * @param {number} threshold - Current normalized alpha reference.
 * @returns {number} Upper Float32 representation of that byte reference.
 * @internal
 */
export function strictThreshold(threshold) {
  const byte = threshold * 255;
  return Number.isInteger(byte) && byte >= 0 && byte <= 255
    ? Math.max(Math.fround(threshold), Math.fround(byte * Math.fround(1 / 255))) : threshold;
}

/**
 * Preserve OGRE's strict alpha comparison, including a zero threshold.
 * Native Three alphaTest means greater-or-equal and disables its shader define
 * at zero. Use a separate uniform shared by the material's compiled programs;
 * loader clones retain hooks but receive independent uniform records. Update
 * after source draw hooks so live threshold edits are observed. Expanded custom
 * shaders and strict comparison combined with alpha-to-coverage need adaptation.
 * @param {THREE.Material} material - Newly converted owned material.
 * @returns {void}
 * @throws {OgreMaxError} Unsupported shader markers/coverage at compilation.
 * @internal
 */
function strictAlphaRejection(material) {
  const compile = material.onBeforeCompile, before = material.onBeforeRender, key = material.customProgramCacheKey;
  material.onBeforeRender = function (...args) {
    before.call(this, ...args);
    if (alphaUniforms.has(this)) alphaUniforms.get(this).value = strictThreshold(this.alphaTest);
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    check(!this.alphaToCoverage, 'Strict alpha rejection with alpha-to-coverage requires adaptation', 'E_UNSUPPORTED');
    const marker = '#include <alphatest_fragment>';
    check(shader.fragmentShader?.split(marker).length === 2, 'Strict alpha rejection needs one native alpha-test marker', 'E_UNSUPPORTED');
    if (!alphaUniforms.has(this)) alphaUniforms.set(this, { value: strictThreshold(this.alphaTest) });
    shader.uniforms.ogreAlphaThreshold = alphaUniforms.get(this);
    shader.fragmentShader = `uniform float ogreAlphaThreshold;\n${shader.fragmentShader}`
      .replace(marker, 'if (diffuseColor.a <= ogreAlphaThreshold) discard;');
  };
  material.customProgramCacheKey = function () { return `${key.call(this)}:ogre-alpha-greater`; };
}

/**
 * Structured material-script error using OgreMaxError codes.
 */
export class DotMaterialError extends OgreMaxError {
  /**
   * Create a material-script failure.
   * @param {string} code - Stable error category.
   * @param {string} detail - Human-readable explanation.
   * @param {object} [meta={}] - Source context.
   */
  constructor(code, detail, meta = {}) {
    super(code, detail, meta);
    this.name = 'DotMaterialError';
  }
}

// Braces and comments are tokens, not whole lines. Newlines terminate directives.
/**
 * Tokenize script braces, quoted names and comments independently of lines.
 * Newlines terminate directives; block order and unknown directives are preserved.
 * @param {string} text - Decoded material script.
 * @returns {object[]}
 * @throws {OgreMaxError} For unexpected braces, invalid tokens or premature EOF.
 */
export function materialScript(text) {
  const tokens = [];
  const re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[{}]|\r?\n|[^\s{}"]+/gy;
  let offset = 0;
  while (offset < text.length) {
    if (/[ \t\r]/.test(text[offset])) { offset++; continue; }
    if (text.startsWith('/*', offset) && text.indexOf('*/', offset + 2) === -1) throw new DotMaterialError('E_FORMAT', `Unclosed comment at ${offset}`);
    re.lastIndex = offset;
    const match = re.exec(text);
    if (!match) throw new DotMaterialError('E_FORMAT', `Invalid token at ${offset}`);
    const value = match[0];
    if (value.startsWith('/*') || value.startsWith('//')) {
      if (value.includes('\n')) tokens.push('\n');
    } else {
      try { tokens.push(value.startsWith('"') ? JSON.parse(value) : value.replace('\r', '')); }
      catch (cause) { throw new DotMaterialError('E_FORMAT', `Invalid quoted token at ${offset}`, { cause }); }
    }
    offset = re.lastIndex;
  }
  let i = 0;
  /**
   * Consume one recursive material-script block.
   * @param {boolean} nested - Whether a closing brace is required.
   * @returns {object[]}
   * @throws {OgreMaxError} For unexpected braces or an unclosed block.
   */
  function block(nested) {
    const nodes = [];
    while (i < tokens.length) {
      if (tokens[i] === '\n') { i++; continue; }
      if (tokens[i] === '}') {
        if (!nested) throw new DotMaterialError('E_FORMAT', 'Unexpected closing brace');
        i++;
        return nodes;
      }
      if (tokens[i] === '{') throw new DotMaterialError('E_FORMAT', 'Unexpected opening brace');
      const words = [];
      while (i < tokens.length && !['\n', '{', '}'].includes(tokens[i])) words.push(tokens[i++]);
      while (tokens[i] === '\n') i++;
      const node = { command: words[0], args: words.slice(1), children: [] };
      if (tokens[i] === '{') { i++; node.children = block(true); }
      nodes.push(node);
    }
    if (nested) throw new DotMaterialError('E_FORMAT', 'Unclosed block');
    return nodes;
  }
  return block(false);
}

const factors = {
  one: THREE.OneFactor, zero: THREE.ZeroFactor, src_colour: THREE.SrcColorFactor,
  dest_colour: THREE.DstColorFactor, src_alpha: THREE.SrcAlphaFactor, dest_alpha: THREE.DstAlphaFactor,
  one_minus_src_colour: THREE.OneMinusSrcColorFactor, one_minus_dest_colour: THREE.OneMinusDstColorFactor,
  one_minus_src_alpha: THREE.OneMinusSrcAlphaFactor, one_minus_dest_alpha: THREE.OneMinusDstAlphaFactor
};
const blends = { add: ['one', 'one'], modulate: ['dest_colour', 'zero'], colour_blend: ['src_colour', 'one_minus_src_colour'], alpha_blend: ['src_alpha', 'one_minus_src_alpha'], replace: ['one', 'zero'] };
const blendOps = { add: THREE.AddEquation, subtract: THREE.SubtractEquation, reverse_subtract: THREE.ReverseSubtractEquation, min: THREE.MinEquation, max: THREE.MaxEquation };
const depths = { always_fail: THREE.NeverDepth, always_pass: THREE.AlwaysDepth, less: THREE.LessDepth, less_equal: THREE.LessEqualDepth, equal: THREE.EqualDepth, not_equal: THREE.NotEqualDepth, greater: THREE.GreaterDepth, greater_equal: THREE.GreaterEqualDepth };
/**
 * Resolve one named blend preset or explicit source/destination factor pair.
 * @param {string[]} args One preset or two factor names.
 * @returns {Array<string>} Validated OGRE source and destination factor names.
 * @throws {OgreMaxError} For malformed arity or unsupported factors.
 */
function blendPair(args) {
  check(args.length === 1 || args.length === 2, 'Blend requires a preset or two factors');
  const pair = args.length === 1 ? blends[args[0]] : args;
  check(pair?.length === 2 && pair.every(value => Object.hasOwn(factors, value)), 'Unknown blend factor');
  return pair;
}

/**
 * Activate OGRE's default replace factors before applying an operation alone.
 * @param {THREE.Material} material Mutable pass material.
 * @returns {void}
 */
function activateBlend(material) {
  if (material.blending === THREE.CustomBlending) return;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.ZeroFactor;
}
/**
 * Read a finite material-script number.
 * @param {string|undefined} value - Numeric token.
 * @returns {number}
 * @throws {OgreMaxError} For missing or nonnumeric values.
 */
function numeric(value) { const n = Number(value); check(typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(n), `Invalid material number ${value}`); return n; }

/**
 * Validate an OGRE on/off token, avoiding silent fallback for spelling mistakes.
 * @param {string} value Source token.
 * @returns {boolean} Whether the state is enabled.
 * @throws {OgreMaxError} Invalid state token.
 */
function enabled(value) {
  check(['on', 'off'].includes(value), `Invalid material switch ${value}`);
  return value === 'on';
}

/**
 * Map OGRE's named or independent minification/magnification/mipmap filters.
 * OGRE's anisotropic mode uses the same basic filter as linear until a
 * max_anisotropy value enables additional samples on the Three.js texture.
 * Level-zero render targets use the selected within-level minification filter.
 * Integer attachments and raw depth samplers retain nearest sampling.
 * @param {string[]} args One preset or three filter option names.
 * @param {THREE.Texture} map Texture owned by the current texture unit.
 * @returns {void}
 * @throws {OgreMaxError} For malformed or unsupported filter tokens.
 */
function filtering(args, map) {
  const presets = {
    none: ['point', 'point', 'none'],
    bilinear: ['linear', 'linear', 'point'],
    trilinear: ['linear', 'linear', 'linear'],
    anisotropic: ['anisotropic', 'anisotropic', 'linear']
  };
  check(args.length === 1 || args.length === 3, 'Filtering needs one preset or three options');
  const selected = args.length === 1 ? presets[args[0]] : args;
  const magnification = { point: THREE.NearestFilter, linear: THREE.LinearFilter, anisotropic: THREE.LinearFilter };
  const minification = {
    point: { none: THREE.NearestFilter, point: THREE.NearestMipmapNearestFilter, linear: THREE.NearestMipmapLinearFilter },
    linear: { none: THREE.LinearFilter, point: THREE.LinearMipmapNearestFilter, linear: THREE.LinearMipmapLinearFilter },
    anisotropic: { none: THREE.LinearFilter, point: THREE.LinearMipmapNearestFilter, linear: THREE.LinearMipmapLinearFilter }
  };
  check(selected && Object.hasOwn(minification, selected[0]) &&
    Object.hasOwn(magnification, selected[1]) &&
    Object.hasOwn(minification[selected[0]], selected[2]), 'Unsupported filtering');
  // OgreMax creates its render textures with zero additional mip levels.
  // A mipmapped sampler on a level-zero-only attachment can return opaque
  // black even when reading the framebuffer directly yields the correct RGBA.
  const capture = map.isRenderTargetTexture || map.isDepthTexture;
  const nearest = capture && (map.format === THREE.RGBAIntegerFormat || map.isDepthTexture || map.userData.ogreDepthEncoding);
  const mip = (capture || (map.isDataTexture && !map.mipmaps.length)) && !map.generateMipmaps ? 'none' : selected[2];
  map.minFilter = nearest ? THREE.NearestFilter : minification[selected[0]][mip];
  map.magFilter = nearest ? THREE.NearestFilter : magnification[selected[1]];
}

/**
 * Convert all techniques into a source-indexed material library and selected passes.
 * Texture creation is delegated to the caller; unsupported directives produce diagnostics.
 * Colour numbers are linear; colour textures use sRGB and data maps remain uncoloured.
 * Both named and explicit OGRE RGB/alpha blend factors and separate blend equations
 * map to Three.js custom blending. Later ordinary blend directives replace the
 * corresponding separate alpha state. Diffuse alpha alone retains replace;
 * source RGB destination dependence and first-pass depth/colour state determine
 * the technique's solid/transparent collection. All converted passes share that
 * membership, while their own GPU blend/depth factors remain independent.
 * Private first-pass identities survive loader variants and batch reparenting.
 * Named schemes and lod_index are retained; Default at highest detail selects
 * the returned surface. GPU programs, device rules and material LOD transitions
 * still require adaptation. Allocations register immediately when the context
 * provides an allocated Set, including rejected later techniques.
 * Standard-profile fixed-function techniques register private automatic OGRE
 * illumination plans for additive stencil rendering; StarMade remains on its
 * explicit BRDF mapping. Standard Phong defaults use black specular and zero
 * shininess. Strict greater alpha rejection has a shader hook even at zero;
 * greater_equal retains native inclusive comparison. Strict alpha-to-coverage
 * combinations require adaptation at compilation. Texture/program subsets and
 * source vertex-colour tracking are not claimed complete by this conversion.
 * @param {string} text - Material script.
 * @param {object} context - Strictness, diagnostics, profile and texture factory.
 * @returns {THREE.Material[]}
 * @throws {OgreMaxError} For invalid syntax/state or unsupported strict conversion.
 */
export function materials(text, context) {
  return convertMaterials(materialScript(text), context);
}

const recipes = new WeakMap();

/**
 * Read a private copy of the source for alias substitution. Rebuilding the
 * technique library also recreates shader and illumination state per variant.
 * @param {THREE.Material} material - Native library entry.
 * @returns {object|undefined} Conversion inputs, absent for adapted materials.
 * @internal
 */
export function materialRecipe(material) {
  const recipe = recipes.get(material);
  if (recipe) return { ...recipe, definition: cloneXMLData(recipe.definition) };
}

/**
 * Convert a parsed script or one isolated definition with mesh overrides.
 * @param {object[]} ast - Material syntax trees.
 * @param {object} context - Conversion options, texture factory and alias map.
 * @param {function(number,number,number):THREE.Texture|undefined} [context.inheritTexture] - Lookup of unchanged source units by technique, pass and ordinal.
 * @returns {THREE.Material[]} Selected techniques with complete pass libraries.
 * @internal
 */
export function convertMaterials(ast, context) {
  const result = [];
  /**
   * Record an unsupported directive with its original syntax tree.
   * @param {object} node - Source directive.
   * @returns {void}
   * @throws {OgreMaxError} E_UNSUPPORTED in strict mode.
   */
  function diagnostic(node) {
    const value = { code: 'E_UNSUPPORTED', path: `material/${node.command}`, source: node };
    if (context.strict) throw new DotMaterialError(value.code, value.path, value);
    context.diagnostics.push(value);
  }
  for (const definition of ast) {
    if (definition.command !== 'material') { diagnostic(definition); continue; }
    check(definition.args.length === 1, 'Material inheritance requires adaptation', 'E_UNSUPPORTED');
    const defaults = new Map();
    for (const { command, args } of definition.children) {
      if (command !== 'set_texture_alias') continue;
      check(args.length === 2 && args.every(value => value.trim()), 'Invalid set_texture_alias');
      if (!defaults.has(args[0])) defaults.set(args[0], args[1]);
    }
    const units = { ...context, defaults };
    const techniques = definition.children.filter(n => n.command === 'technique');
    check(techniques.length > 0, 'Material has no technique');
    const converted = [];
    for (const [techniqueIndex, technique] of techniques.entries()) {
    check(technique.args.length <= 1, 'Invalid technique name');
    let scheme = 'Default', lodIndex = 0;
    for (const directive of technique.children) {
      if (directive.command === 'pass') continue;
      if (directive.command === 'scheme') {
        check(directive.args.length === 1 && directive.args[0].length > 0, 'Invalid technique scheme');
        scheme = directive.args[0];
      } else if (directive.command === 'lod_index') {
        check(directive.args.length === 1, 'Invalid technique LOD index');
        lodIndex = numeric(directive.args[0]);
        check(Number.isInteger(lodIndex) && lodIndex >= 0 && lodIndex <= 65535, 'Technique LOD index exceeds uint16', 'E_RANGE');
      } else diagnostic(directive);
    }
    const passes = technique.children.filter(n => n.command === 'pass');
    check(passes.length > 0, 'Technique has no pass');
    const built = [], illumination = [];
    for (const pass of passes) {
      const unlit = pass.children.some(n => n.command === 'lighting' && n.args[0] === 'off');
      const m = unlit ? new THREE.MeshBasicMaterial() : new THREE.MeshPhongMaterial();
      const illuminationPass = { specularAlpha: 1, emissiveAlpha: 1, emissive: [0, 0, 0], alphaRejected: false, textureCount: 0 };
      const layers = context.profile !== 'starmade' ? [] : undefined;
      let alphaComparison, unitIndex = 0;
      if (context.profile !== 'starmade' && m.isMeshPhongMaterial) { m.specular.setRGB(0, 0, 0); m.shininess = 0; }
      context.allocated?.add(m);
      // OGRE defaults to replace, including diffuse alpha below one. NoBlending
      // preserves fragment alpha without activating Three's default alpha blend.
      m.blending = THREE.NoBlending;
      m.name = definition.args[0];
      m.userData.ogrePassIndex = built.length;
      m.userData.ogreTechniqueIndex = techniqueIndex;
      m.userData.ogreTechniqueName = technique.args[0] ?? String(techniqueIndex);
      m.userData.ogreScheme = scheme;
      m.userData.ogreLodIndex = lodIndex;
      m.userData.ogreIlluminationStage = 'none';
      m.userData.ogre = definition;
      for (const directive of pass.children) {
        const { command, args } = directive;
        switch (command) {
          case 'ambient': check([3, 4].includes(args.length), 'Invalid ambient colour'); m.userData.ambient = args.map(numeric); break;
          case 'diffuse':
          case 'specular':
          case 'emissive': {
            if (args[0] === 'vertexcolour') { m.vertexColors = true; break; }
            check((command === 'specular' ? [4, 5] : [3, 4]).includes(args.length), 'Invalid material colour component count');
            const target = command === 'diffuse' ? m.color : m[command];
            if (target) target.setRGB(...args.slice(0, 3).map(numeric));
            if (command === 'specular') illuminationPass.specularAlpha = args.length === 5 ? numeric(args[3]) : 1;
            if (command === 'emissive') {
              illuminationPass.emissive = args.slice(0, 3).map(numeric);
              illuminationPass.emissiveAlpha = args.length === 4 ? numeric(args[3]) : 1;
            }
            if (command === 'diffuse' && args.length > 3) { m.opacity = numeric(args[3]); check(m.opacity >= 0 && m.opacity <= 1, 'Alpha must be in [0,1]'); }
            if (command === 'specular') { m.shininess = numeric(args[args.length - 1]); check(m.shininess >= 0, 'Negative shininess'); }
            break;
          }
          case 'scene_blend': {
            const [src, dst] = blendPair(args);
            m.blending = THREE.CustomBlending;
            m.blendSrc = factors[src]; m.blendDst = factors[dst];
            m.blendSrcAlpha = null; m.blendDstAlpha = null;
            m.transparent = !(src === 'one' && dst === 'zero');
            break;
          }
          case 'separate_scene_blend': {
            check(args.length === 2 || args.length === 4, 'Separate blend needs two presets or four factors');
            const [src, dst] = blendPair(args.length === 2 ? [args[0]] : args.slice(0, 2));
            const [srcAlpha, dstAlpha] = blendPair(args.length === 2 ? [args[1]] : args.slice(2));
            m.blending = THREE.CustomBlending;
            m.blendSrc = factors[src]; m.blendDst = factors[dst];
            m.blendSrcAlpha = factors[srcAlpha]; m.blendDstAlpha = factors[dstAlpha];
            m.transparent = !(src === 'one' && dst === 'zero' && srcAlpha === 'one' && dstAlpha === 'zero');
            break;
          }
          case 'scene_blend_op': {
            check(args.length === 1 && Object.hasOwn(blendOps, args[0]), 'Unknown blend operation');
            activateBlend(m);
            m.blendEquation = blendOps[args[0]]; m.blendEquationAlpha = null;
            break;
          }
          case 'separate_scene_blend_op': {
            check(args.length === 2 && args.every(value => Object.hasOwn(blendOps, value)), 'Unknown separate blend operation');
            activateBlend(m);
            m.blendEquation = blendOps[args[0]]; m.blendEquationAlpha = blendOps[args[1]];
            break;
          }
          case 'depth_check': m.depthTest = enabled(args[0]); break;
          case 'depth_write': m.depthWrite = enabled(args[0]); break;
          case 'depth_func': check(args[0] in depths, 'Unknown depth function'); m.depthFunc = depths[args[0]]; break;
          case 'depth_bias': m.polygonOffset = true; m.polygonOffsetUnits = -numeric(args[0]); m.polygonOffsetFactor = -numeric(args[1] || '0'); break;
          case 'colour_write': m.colorWrite = enabled(args[0]); break;
          case 'cull_hardware': {
            const sides = { none: THREE.DoubleSide, clockwise: THREE.FrontSide, anticlockwise: THREE.BackSide };
            check(args[0] in sides, 'Unknown culling mode'); m.side = sides[args[0]]; break;
          }
          case 'shading': check(['flat', 'gouraud', 'phong'].includes(args[0]), 'Unknown shading mode'); m.flatShading = args[0] === 'flat'; break;
          case 'polygon_mode': check(['solid', 'wireframe'].includes(args[0]), 'Unsupported polygon mode', 'E_UNSUPPORTED'); m.wireframe = args[0] === 'wireframe'; break;
          case 'alpha_rejection':
            check(args.length === 2, 'Alpha rejection needs comparison and threshold');
            check(['greater', 'greater_equal'].includes(args[0]), 'Alpha comparison needs custom shader', 'E_UNSUPPORTED');
            m.alphaTest = numeric(args[1]) / 255; check(m.alphaTest >= 0 && m.alphaTest <= 1, 'Alpha rejection threshold outside 0..255');
            illuminationPass.alphaRejected = true; alphaComparison = args[0]; break;
          case 'alpha_to_coverage': m.alphaToCoverage = enabled(args[0]); break;
          case 'lighting': enabled(args[0]); break;
          case 'illumination_stage':
            check(args.length === 1 && ['ambient', 'per_light', 'decal'].includes(args[0]), 'Invalid pass illumination stage');
            m.userData.ogreIlluminationStage = args[0]; break;
          case 'texture_unit': textureUnit(directive, m, units, diagnostic, unitIndex++, layers); break;
          default: diagnostic(directive);
        }
      }
      if (layers?.length && (layers.length > 1 || layers[0].custom || m.map.isData3DTexture)) {
        installTextureLayers(m, layers, illuminationPass.specularAlpha);
      }
      if (alphaComparison) alphaPasses.set(m, alphaComparison);
      if (alphaComparison === 'greater') strictAlphaRejection(m);
      built.push(m);
      illuminationPass.textureCount = m.userData.ogreTextureSlots?.length ?? 0;
      illumination.push(illuminationPass);
    }
    // Preserve multipass definitions; the scene builder draws each selected pass.
    // Source Technique bases collection membership on its first pass. Native
    // CustomBlending remains active even in Three's opaque render collection.
    rememberTechniquePasses(built);
    if (context.profile !== 'starmade') rememberAutomaticIllumination(built, illumination);
    const transparent = transparentShadowQueue(built[0]);
    for (const material of built) material.transparent = transparent;
    built[0].userData.passes = built.slice(1);
    converted.push(built[0]);
    }
    registerMaterialTechniques(converted);
    const selected = materialScheme(converted[0], 'Default');
    if (converted.some(first => [first, ...first.userData.passes].some(pass => pass.userData.ogreTextureAliases?.some(Boolean)))) {
      recipes.set(selected, { definition: cloneXMLData(definition), profile: context.profile, base: context.textureBase });
    }
    result.push(selected);
  }
  return result;
}

/**
 * Assign a texture unit, its sampling state and supported UV transforms.
 * StarMade emissive/normal classification applies only to the explicit starmade profile.
 * @param {object} node - Texture-unit AST.
 * @param {THREE.Material} material - Mutable destination.
 * @param {object} context - Conversion policy and texture factory.
 * @param {function} diagnostic - Unsupported-directive reporter.
 * @param {number} index - Source unit ordinal, including empty units.
 * @param {object[]} [layers] - Ordered fixed-function descriptors for this pass.
 * @returns {void}
 * @throws {OgreMaxError} For invalid sampling or unsupported texture channels.
 */
function textureUnit(node, material, context, diagnostic, index, layers) {
  const texture = node.children.find(n => n.command === 'texture');
  const { ogreTechniqueIndex, ogrePassIndex } = material.userData;
  const assigned = context.textureAssignments?.get(JSON.stringify([material.name, ogreTechniqueIndex, ogrePassIndex, index]));
  check(node.args.length <= 1, 'Invalid texture unit name');
  let alias = node.args[0];
  for (const directive of node.children) {
    if (directive.command !== 'texture_alias') continue;
    check(directive.args.length === 1 && directive.args[0].trim(), 'Invalid texture_alias');
    alias = directive.args[0];
  }
  (material.userData.ogreTextureAliases ||= []).push(alias || null);
  if (texture) check(texture.args[0], 'Texture filename missing');
  const name = assigned ?? context.textureAliases?.get(alias) ?? context.defaults.get(alias) ?? texture?.args[0];
  let slot = layers && material.map ? 'ogreLayer' + index : 'map';
  const layer = layers && { slot, ...readTextureLayer(node, numeric), channel: 0,
    custom: node.children.some(n => ['colour_op', 'colour_op_ex', 'alpha_op_ex'].includes(n.command)) };
  const independent = !name && layer && independentLayer(layer);
  if (independent) {
    // Maya exports both standalone manual passes and blends after foliage.
    // Preserve the ordinal while reserving map for the first sampled image.
    layer.independent = true;
    layer.slot = slot = 'ogreLayer' + index;
  } else if (!name && !alias) {
    diagnostic(node);
    (material.userData.ogreTextureSlots ||= []).push(null);
    return;
  }
  if (layer) layers.push(layer);
  const emissive = node.children.some(n => n.command === 'colour_op_ex' && n.args.join(' ') === 'add src_texture src_current');
  if (context.profile === 'starmade' && emissive) slot = 'emissiveMap';
  else if (context.profile === 'starmade' && /_nrm/i.test(name)) slot = 'normalMap';
  if (material[slot]) diagnostic({ command: 'multitexture', args: [name], children: [] });
  // Retain the actual texture, including caller edits and pending images.
  // Never replay script setters on a borrowed texture. Capture units need
  // their own sampling descriptors, rebuilt below from the original script.
  const inherited = !independent && !assigned && !context.textureAliases?.has(alias)
    ? context.inheritTexture?.(ogreTechniqueIndex, ogrePassIndex, index) : undefined;
  // Validate dormant sampler directives too, without allocating a GPU object.
  const map = independent ? { offset: new THREE.Vector2(), repeat: new THREE.Vector2(1, 1),
    center: new THREE.Vector2(), rotation: 0 } : inherited ?? (name ? context.texture(name, alias) : new THREE.Texture());
  if (!independent && !name && !inherited) context.allocated?.add(map);
  // A named render target is a shared publication. Its UV transform belongs
  // to the texture unit, independently of other consumers of the same image.
  const capture = layer && (map.isRenderTargetTexture || map.isDepthTexture);
  material[slot] = independent ? null : map;
  (material.userData.ogreTextureSlots ||= []).push(slot);
  if (slot === 'emissiveMap' && material.emissive) material.emissive.setRGB(1, 1, 1);
  if (inherited && !capture) {
    if (layer) {
      for (const { command, args } of node.children) {
        if (command === 'tex_coord_set') layer.channel = numeric(args[0]);
        if (command === 'colour_op_multipass_fallback') (material.userData.ogreMultipassFallback ||= {})[slot] = blendPair(args);
      }
      if (layer.channel > 3) layer.custom = true;
    }
    return;
  }
  const transform = capture ? {
    offset: new THREE.Vector2(), repeat: new THREE.Vector2(1, 1), center: new THREE.Vector2(), rotation: 0
  } : map;
  if (capture) layer.custom = true;
  const settings = capture ? {
    isRenderTargetTexture: true, isDepthTexture: map.isDepthTexture, format: map.format,
    userData: map.userData, anisotropy: 1, address: ['wrap', 'wrap', 'wrap'], border: [0, 0, 0, 1]
  } : map;
  if (!inherited) map.flipY = false;
  if (!inherited) map.colorSpace = slot === 'normalMap' || map.isRenderTargetTexture || map.isDepthTexture ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  settings.wrapS = settings.wrapT = THREE.RepeatWrapping;
  if (map.isData3DTexture) settings.wrapR = THREE.RepeatWrapping;
  filtering(['bilinear'], settings);
  for (const directive of node.children) {
    const { command, args } = directive;
    switch (command) {
      case 'texture_alias':
      case 'texture': break;
      case 'tex_coord_set': {
        const channel = numeric(args[0]), maximum = layer ? 7 : 3;
        check(args.length === 1 && Number.isInteger(channel) && channel >= 0 && channel <= maximum,
          'Texture channel must be in 0..' + maximum, 'E_UNSUPPORTED');
        if (layer) {
          layer.channel = channel;
          if (channel > 3) layer.custom = true;
        }
        // Native r160 also compiles MAP_UV for depth-only draws. Its prefix
        // declares uv through uv3. The layered program owns higher channels.
        if (!capture) map.channel = channel > 3 ? 0 : channel;
        break;
      }
      case 'tex_address_mode': {
        const modes = { wrap: THREE.RepeatWrapping, clamp: THREE.ClampToEdgeWrapping, mirror: THREE.MirroredRepeatWrapping };
        if (capture) {
          modes.border = THREE.ClampToEdgeWrapping;
          settings.address = [args[0], args[1] ?? args[0], args[2] ?? args[0]];
        }
        check(args.length >= 1 && args.length <= 3 && args.every(a => Object.hasOwn(modes, a)), 'Unsupported texture address mode', 'E_UNSUPPORTED');
        settings.wrapS = modes[args[0]]; settings.wrapT = modes[args[1] || args[0]];
        if (map.isData3DTexture) settings.wrapR = modes[args[2] || args[0]];
        break;
      }
      case 'tex_border_colour':
        if (!capture) { diagnostic(directive); break; }
        check(args.length === 3 || args.length === 4, 'Border colour needs RGB or RGBA');
        settings.border = args.map(value => Math.fround(numeric(value)));
        if (args.length === 3) settings.border.push(1);
        check(settings.border.every(Number.isFinite), 'Border colour exceeds Float32', 'E_RANGE');
        break;
      case 'scroll': check(args.length === 2, 'Scroll needs two components'); transform.offset.set(...args.map(numeric)); break;
      case 'scale': check(args.length === 2 && args.every(a => numeric(a) !== 0), 'Scale needs two nonzero components'); transform.repeat.set(...args.map(a => 1 / numeric(a))); break;
      case 'rotate':
        check(args.length === 1, 'Rotate needs one angle');
        transform.center.set(0.5, 0.5); transform.rotation = numeric(args[0]) * Math.PI / 180; break;
      case 'max_anisotropy':
        settings.anisotropy = numeric(args[0]);
        check(args.length === 1 && Number.isSafeInteger(settings.anisotropy) && settings.anisotropy >= 1, 'Invalid anisotropy');
        break;
      case 'filtering': filtering(args, settings); break;
      case 'colour_op':
      case 'alpha_op_ex': if (!layers) diagnostic(directive); break;
      case 'colour_op_ex': break;
      case 'colour_op_multipass_fallback':
        if (context.profile !== 'starmade') {
          (material.userData.ogreMultipassFallback ||= {})[slot] = blendPair(args);
          context.diagnostics.push({ code: 'I_MULTIPASS_FALLBACK', path: 'material/' + command, source: directive });
        }
        break;
      default: diagnostic(directive);
    }
  }
  if (capture) captureSampling(map, layer, settings);
  if (layer && !independent && (capture || node.children.some(n => ['scroll', 'scale', 'rotate'].includes(n.command)))) {
    const matrix = textureTransform(transform);
    if (capture) layer.transform = matrix;
    else {
      map.matrix.copy(matrix);
      map.matrixAutoUpdate = false;
    }
  }
}

/**
 * Compose the OGRE 1.8.1 TextureUnitState matrix. Scale around the image
 * centre, add scroll in texture space, then rotate around the same centre.
 * The Three.js texture fields retain the original script parameters.
 * @param {object} transform - Unit settings with reciprocal scales.
 * @returns {THREE.Matrix3} Affine matrix acting on (u,v,1).
 * @throws {OgreMaxError} For nonrepresentable scale, translation or rotation.
 * @internal
 */
function textureTransform(transform) {
  const { repeat, offset, rotation } = transform;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const x = offset.x - repeat.x * 0.5, y = offset.y - repeat.y * 0.5;
  const matrix = new THREE.Matrix3().set(
    c * repeat.x, -s * repeat.y, 0.5 + c * x - s * y,
    s * repeat.x, c * repeat.y, 0.5 + s * x + c * y,
    0, 0, 1
  );
  check(matrix.elements.every(n => Number.isFinite(Math.fround(n))) &&
    Math.fround(repeat.x) !== 0 && Math.fround(repeat.y) !== 0, 'Texture transform exceeds Float32', 'E_RANGE');
  return matrix;
}
