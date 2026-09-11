import * as THREE from 'three';
import { OgreMaxError, check } from './xml.js';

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
const depths = { always_fail: THREE.NeverDepth, always_pass: THREE.AlwaysDepth, less: THREE.LessDepth, less_equal: THREE.LessEqualDepth, equal: THREE.EqualDepth, not_equal: THREE.NotEqualDepth, greater: THREE.GreaterDepth, greater_equal: THREE.GreaterEqualDepth };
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
 * Convert the first technique into a material library with additional selected passes.
 * Texture creation is delegated to the caller; unsupported directives produce diagnostics.
 * Colour numbers are linear; colour textures use sRGB and data maps remain uncoloured.
 * @param {string} text - Material script.
 * @param {object} context - Strictness, diagnostics, profile and texture factory.
 * @returns {THREE.Material[]}
 * @throws {OgreMaxError} For invalid syntax/state or unsupported strict conversion.
 */
export function materials(text, context) {
  const ast = materialScript(text);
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
    const techniques = definition.children.filter(n => n.command === 'technique');
    check(techniques.length > 0, 'Material has no technique');
    const technique = techniques[0];
    if (techniques.length > 1) diagnostic({ command: 'technique-selection', args: ['first'], children: techniques.slice(1) });
    const passes = technique.children.filter(n => n.command === 'pass');
    check(passes.length > 0, 'Technique has no pass');
    const built = [];
    for (const pass of passes) {
      const unlit = pass.children.some(n => n.command === 'lighting' && n.args[0] === 'off');
      const m = unlit ? new THREE.MeshBasicMaterial() : new THREE.MeshPhongMaterial();
      m.name = definition.args[0];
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
            if (command === 'diffuse' && args.length > 3) { m.opacity = numeric(args[3]); check(m.opacity >= 0 && m.opacity <= 1, 'Alpha must be in [0,1]'); m.transparent = m.opacity < 1; }
            if (command === 'specular') { m.shininess = numeric(args[args.length - 1]); check(m.shininess >= 0, 'Negative shininess'); }
            break;
          }
          case 'scene_blend': {
            const [src, dst] = blends[args[0]] || args;
            check(src in factors && dst in factors, 'Unknown blend factor');
            m.blending = THREE.CustomBlending;
            m.blendSrc = factors[src]; m.blendDst = factors[dst];
            m.transparent = !(src === 'one' && dst === 'zero');
            break;
          }
          case 'scene_blend_op': {
            const ops = { add: THREE.AddEquation, subtract: THREE.SubtractEquation, reverse_subtract: THREE.ReverseSubtractEquation, min: THREE.MinEquation, max: THREE.MaxEquation };
            check(args[0] in ops, 'Unknown blend operation'); m.blendEquation = ops[args[0]]; break;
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
            check(['greater', 'greater_equal'].includes(args[0]), 'Alpha comparison needs custom shader', 'E_UNSUPPORTED');
            m.alphaTest = numeric(args[1]) / 255; check(m.alphaTest >= 0 && m.alphaTest <= 1, 'Alpha rejection threshold outside 0..255'); break;
          case 'alpha_to_coverage': m.alphaToCoverage = enabled(args[0]); break;
          case 'lighting': enabled(args[0]); break;
          case 'texture_unit': textureUnit(directive, m, context, diagnostic); break;
          default: diagnostic(directive);
        }
      }
      built.push(m);
    }
    // Preserve multipass definitions; the scene builder draws each selected pass.
    built[0].userData.passes = built.slice(1);
    result.push(built[0]);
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
 * @returns {void}
 * @throws {OgreMaxError} For invalid sampling or unsupported texture channels.
 */
function textureUnit(node, material, context, diagnostic) {
  const texture = node.children.find(n => n.command === 'texture');
  if (!texture) { diagnostic(node); return; }
  const name = texture.args[0];
  check(name, 'Texture filename missing');
  let slot = 'map';
  const emissive = node.children.some(n => n.command === 'colour_op_ex' && n.args.join(' ') === 'add src_texture src_current');
  if (context.profile === 'starmade' && emissive) slot = 'emissiveMap';
  else if (context.profile === 'starmade' && /_nrm/i.test(name)) slot = 'normalMap';
  if (material[slot]) diagnostic({ command: 'multitexture', args: [name], children: [] });
  const map = context.texture(name);
  map.flipY = false;
  map.colorSpace = slot === 'normalMap' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  material[slot] = map;
  if (slot === 'emissiveMap' && material.emissive) material.emissive.setRGB(1, 1, 1);
  for (const directive of node.children) {
    const { command, args } = directive;
    switch (command) {
      case 'texture': break;
      case 'tex_coord_set': map.channel = numeric(args[0]); check(Number.isInteger(map.channel) && map.channel >= 0 && map.channel <= 3, 'Built-in texture channels are 0..3', 'E_UNSUPPORTED'); break;
      case 'tex_address_mode': {
        const modes = { wrap: THREE.RepeatWrapping, clamp: THREE.ClampToEdgeWrapping, mirror: THREE.MirroredRepeatWrapping };
        check(args.every(a => a in modes), 'Unsupported texture address mode', 'E_UNSUPPORTED');
        map.wrapS = modes[args[0]]; map.wrapT = modes[args[1] || args[0]]; break;
      }
      case 'scroll': check(args.length === 2, 'Scroll needs two components'); map.offset.set(...args.map(numeric)); break;
      case 'scale': check(args.length === 2 && args.every(a => numeric(a) !== 0), 'Scale needs two nonzero components'); map.repeat.set(...args.map(a => 1 / numeric(a))); break;
      case 'rotate': map.center.set(0.5, 0.5); map.rotation = numeric(args[0]) * Math.PI / 180; break;
      case 'max_anisotropy': map.anisotropy = numeric(args[0]); check(Number.isInteger(map.anisotropy) && map.anisotropy >= 1, 'Invalid anisotropy'); break;
      case 'filtering': {
        check(['none', 'bilinear', 'trilinear', 'anisotropic'].includes(args[0]), 'Unsupported filtering', 'E_UNSUPPORTED');
        map.magFilter = args[0] === 'none' ? THREE.NearestFilter : THREE.LinearFilter;
        map.minFilter = args[0] === 'none' ? THREE.NearestFilter : args[0] === 'bilinear' ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
        break;
      }
      case 'colour_op_ex':
      case 'colour_op_multipass_fallback': if (context.profile !== 'starmade') diagnostic(directive); break;
      default: diagnostic(directive);
    }
  }
}
