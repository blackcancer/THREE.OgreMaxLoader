import { customSampling, sampleCapture } from './texture-sampling.js';
import { check } from './xml.js';

// Runtime descriptors are never obtained from serialized material metadata.
const layers = new WeakMap();
const operations = new Set(['source1', 'source2', 'modulate', 'modulate_x2', 'modulate_x4', 'add',
  'add_signed', 'add_smooth', 'subtract', 'blend_diffuse_alpha', 'blend_texture_alpha',
  'blend_current_alpha', 'blend_manual', 'dotproduct', 'blend_diffuse_colour']);
const sources = new Set(['src_current', 'src_texture', 'src_diffuse', 'src_specular', 'src_manual']);
const simple = { replace: 'source1', modulate: 'modulate', add: 'add', alpha_blend: 'blend_texture_alpha' };

/**
 * Parse a fixed-function texture layer. Only enumerated operations and parsed
 * finite numbers feed the shader generator. Manual factors precede manual
 * operand values. RGB and alpha have independent last-write selectors.
 * @param {object} unit - Parsed texture_unit.
 * @param {Function} numeric - Material decimal reader.
 * @returns {object} Independent RGB and alpha operations.
 * @throws {OgreMaxError} For invalid operation, source, argument count or number.
 * @internal
 */
export function readTextureLayer(unit, numeric) {
  const initial = { op: 'modulate', inputs: ['src_texture', 'src_current'] };
  const layer = { colour: initial, alpha: initial };
  for (const { command, args } of unit.children) {
    if (command === 'colour_op') {
      check(args.length === 1 && Object.hasOwn(simple, args[0]), 'Invalid colour_op');
      layer.colour = { ...initial, op: simple[args[0]] };
      continue;
    }
    const alpha = command === 'alpha_op_ex';
    if (!alpha && command !== 'colour_op_ex') continue;
    const [token, left, right, ...values] = args;
    const op = token === 'dot_product' ? 'dotproduct' : token;
    check(operations.has(op) && sources.has(left) && sources.has(right), 'Invalid ' + command + ' operator or source');
    const take = () => {
      const n = Math.fround(numeric(values.shift()));
      check(Number.isFinite(n), 'Texture operand exceeds Float32', 'E_RANGE');
      return n;
    };
    const factor = op === 'blend_manual' ? take() : undefined;
    const inputs = [left, right].map(input => input === 'src_manual' ?
      Array.from({ length: alpha ? 1 : 3 }, take) : input);
    check(!values.length, 'Unexpected ' + command + ' operands');
    layer[alpha ? 'alpha' : 'colour'] = { op, inputs, factor };
  }
  return layer;
}

/**
 * Determine whether a layer can run without an image. A source selector
 * ignores its other operand. Texture-alpha blending always samples alpha,
 * even when both explicit inputs are constants. Check both channels.
 * @param {object} layer - Decoded colour and alpha expressions.
 * @returns {boolean} True if the two expressions need no texture lookup.
 * @internal
 */
export function independentLayer(layer) {
  return [layer.colour, layer.alpha].every(({ op, inputs }) =>
    op !== 'blend_texture_alpha' && (op === 'source2' || inputs[0] !== 'src_texture') &&
    (op === 'source1' || inputs[1] !== 'src_texture'));
}

/**
 * Emit a single channel operation using a finite vocabulary. Current alpha
 * refers to the previous unit even when the current unit replaces alpha.
 * @param {object} operation - Validated descriptor.
 * @param {boolean} alpha - Scalar channel instead of RGB.
 * @param {number} i - Unit ordinal.
 * @returns {string} GLSL scalar or vector expression.
 * @internal
 */
function expression({ op, inputs, factor }, alpha, i) {
  const fields = alpha ? 'a' : 'rgb';
  const names = { src_current: alpha ? 'ogreAlpha' : 'ogreRGB', src_texture: 'ogreTexel' + i + '.' + fields,
    src_diffuse: alpha ? 'ogreBaseAlpha' : 'ogreBaseRGB', src_specular: alpha ? 'ogreSpecAlpha' : 'ogreSpecRGB' };
  const literal = n => '(' + n.toExponential(9) + ')';
  const [a, b] = inputs.map(value => Array.isArray(value)
    ? (alpha ? literal(value[0]) : 'vec3(' + value.map(literal).join(',') + ')') : names[value]);
  switch (op) {
    case 'source1': return a;
    case 'source2': return b;
    case 'modulate': return a + '*' + b;
    case 'modulate_x2': return '2.0*' + a + '*' + b;
    case 'modulate_x4': return '4.0*' + a + '*' + b;
    case 'add': return a + '+' + b;
    case 'subtract': return a + '-' + b;
    case 'add_signed': return a + '+' + b + '-0.5';
    case 'add_smooth': return a + '+' + b + '-' + a + '*' + b;
    case 'dotproduct': return alpha ? a + '*' + b : 'vec3(dot(' + a + ',' + b + '))';
    default: {
      const weight = op === 'blend_manual' ? literal(factor) : {
        blend_texture_alpha: 'ogreTexel' + i + '.a', blend_current_alpha: 'ogrePriorAlpha' + i,
        blend_diffuse_alpha: 'ogreBaseAlpha', blend_diffuse_colour: names.src_diffuse
      }[op];
      return 'mix(' + b + ',' + a + ',' + weight + ')';
    }
  }
}

/**
 * Carry texture references and per-unit projections to a loader-owned clone.
 * @param {THREE.Material} source - Converted material or prior variant.
 * @param {THREE.Material} target - Independent material.
 * @returns {void}
 * @internal
 */
export function copyTextureLayers(source, target) {
  const state = layers.get(source);
  if (!state) return;
  for (const { slot } of state.units) target[slot] = source[slot];
  layers.set(target, { ...state, projections: new Map(state.projections) });
}

/**
 * Associate a live XML reflection projection with one converted layer.
 * @param {THREE.Material} material - Current pass variant.
 * @param {string} slot - Native map or additional layer.
 * @param {THREE.Matrix4|undefined} projection - Absent for normal UV lookup.
 * @returns {boolean} Whether the layer compiler owns this slot.
 * @internal
 */
export function projectTextureLayer(material, slot, projection) {
  const state = layers.get(material);
  if (!state?.units.some(unit => unit.slot === slot)) return false;
  state.projections.set(slot, projection);
  return true;
}

/**
 * Select the alpha-only or white-base decal variant for an OGRE split pass.
 * @param {THREE.Material} material - Independent illumination stage.
 * @param {string} mode - alpha, decal or off for passes stripped of all layers.
 * @returns {boolean} Whether this pass has converted texture layers.
 * @internal
 */
export function setTextureLayerMode(material, mode) {
  const state = layers.get(material);
  if (!state) return false;
  state.mode = mode;
  return true;
}

/**
 * Return a cache suffix that distinguishes operators, UV sources and projections.
 * @param {THREE.Material} material - Active draw or caster source.
 * @returns {string} Empty for ordinary native materials.
 * @internal
 */
export function textureLayerKey(material) {
  const state = layers.get(material);
  if (!state) return '';
  return state.key + ':' + state.mode + ':' + state.units.map(unit => {
    const { slot } = unit, image = material[slot];
    if (unit.independent && !image) return 'constant';
    const kind = state.projections.get(slot) ? 'p' : image?.isCubeTexture ? 'c' : image?.isData3DTexture ? 'v' : 't';
    return kind + (image && customSampling(image, unit, true) ? '*' : '');
  }).join(',');
}

/**
 * Determine whether a converted draw requires a WebGL2 volume attribute.
 * @param {THREE.Material} material - Converted or borrowed material.
 * @returns {boolean} True for an active 3D texture layer.
 * @internal
 */
export function hasVolumeLayer(material) {
  return !!layers.get(material)?.units.some(({ slot }) => material[slot]?.isData3DTexture);
}

/**
 * Bind the original UV buffer as a three-component attribute for volume
 * programs. Three r160 reserves uv..uv3 as vec2. Its attribute binder reads
 * by name, so a non-enumerable alias avoids duplicating GPU buffers, changing
 * serialization or capturing an obsolete attribute after geometry edits.
 * WebGL supplies zero for absent V/W components of shorter vertex streams.
 * @param {THREE.Material} material - Active surface or caster source.
 * @param {THREE.BufferGeometry} geometry - Current draw geometry.
 * @param {THREE.WebGLRenderer} renderer - Active device.
 * @returns {void}
 * @throws {OgreMaxError} For WebGL1, missing coordinates or conflicting aliases.
 * @internal
 */
export function bindVolumeCoordinates(material, geometry, renderer) {
  const state = layers.get(material);
  if (!state || !material.map) return;
  for (const { slot, channel } of state.units) {
    if (!material[slot]?.isData3DTexture) continue;
    check(renderer?.capabilities?.isWebGL2, 'Volume texture sampling requires WebGL2', 'E_UNSUPPORTED');
    const uv = 'uv' + (channel || ''), name = 'ogreVolumeUV' + channel;
    const attributes = geometry?.attributes, attribute = attributes?.[uv];
    check(attribute && attribute.itemSize >= 1 && attribute.itemSize <= 4 &&
      attribute.count === attributes.position?.count, 'Missing or invalid volume coordinates ' + uv, 'E_FORMAT');
    if (name in attributes) {
      check(attributes[name] === attribute, 'Conflicting volume attribute ' + name, 'E_RUNTIME');
    } else {
      check(Object.isExtensible(attributes), 'Volume coordinates need extensible attributes', 'E_RUNTIME');
      Object.defineProperty(attributes, name, { configurable: true, get() { return this[uv]; } });
    }
  }
}

/**
 * Compile ordered texture operations for r160 mesh and depth shaders.
 * Alpha is evaluated after vertex colour and before rejection. RGB combines
 * the lit diffuse result before environment, shadow modulation and fog.
 * Each additional image has its own live matrix and UV channel. Projection
 * uses the transformed world vertex after skin, morph and instance movement.
 * @param {object} shader - Mutable native shader record.
 * @param {Function} current - Current material getter, including grouped casters.
 * @param {THREE.WebGLRenderer} renderer - Current context and sampling capabilities.
 * @param {boolean} [caster=false] - Only synthesize the alpha path.
 * @returns {void}
 * @throws {OgreMaxError} Unsupported native layout or missing layer texture.
 * @internal
 */
export function compileTextureLayers(shader, current, renderer, caster = false) {
  const material = current(), state = layers.get(material);
  if (!state || state.mode === 'off' || (!material.map && state.units.some(unit => !unit.independent))) return;
  const { units, projections, mode } = state;
  const alphaOnly = caster || mode === 'alpha';
  const vertex = [], fragment = [], coords = [], samples = [], colours = [];
  const declared = new Set();
  const reflection = units.some(({ slot }) => material[slot]?.isCubeTexture);
  if (reflection) {
    // Basic omits normals on unskinned surfaces. Depth and distance omit
    // the normal transform, even when their displacement branch is active.
    shader.vertexShader = shader.vertexShader
      .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
      .replace('#if defined( USE_ENVMAP ) || defined( USE_SKINNING ) || defined( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0', '#if 1')
      .replace('#ifdef USE_DISPLACEMENTMAP', '#if 1');
    if (!shader.vertexShader.includes('#include <defaultnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace('#include <skinnormal_vertex>',
        '#include <skinnormal_vertex>\n#include <defaultnormal_vertex>');
    }
    check(shader.vertexShader.includes('#include <defaultnormal_vertex>'),
      'Cube reflection needs transformed mesh normals', 'E_UNSUPPORTED');
    coords.push(`vec3 ogreIncident = isOrthographic ? vec3(0.0,0.0,-1.0) : normalize(mvPosition.xyz);
      vec3 ogreReflection = inverseTransformDirection(reflect(ogreIncident, normalize(transformedNormal)), viewMatrix);`);
  }
  for (const [i, unit] of units.entries()) {
    const { slot } = unit, texture = material[slot], projection = projections.get(slot);
    // Preserve the XML ordinal even when no sampler or varying is needed.
    if (unit.independent && !texture) {
      samples.push('float ogrePriorAlpha' + i + ' = ogreAlpha;', 'ogreAlpha = ' + expression(unit.alpha, true, i) + ';');
      colours.push('ogreRGB = ' + expression(unit.colour, false, i) + ';');
      continue;
    }
    const { channel } = unit;
    check(texture?.isTexture && !texture.isDataArrayTexture && Number.isInteger(channel) && channel >= 0 && channel <= 7,
      'Texture layers require a 2D, volume or cube texture and UV channel 0..7', 'E_UNSUPPORTED');
    const varying = 'vOgreLayer' + i, matrix = 'ogreTransform' + i;
    const cube = texture.isCubeTexture, volume = texture.isData3DTexture;
    const sampler = cube ? 'ogreCube' + i : volume ? 'ogreVolume' + i : slot;
    const type = cube || volume ? 'vec3' : projection ? 'vec4' : 'vec2';
    vertex.push('varying ' + type + ' ' + varying + ';');
    fragment.push('varying ' + type + ' ' + varying + ';');
    if (slot !== 'map' || cube || volume) {
      fragment.push((cube ? 'uniform samplerCube ' : volume ? 'uniform highp sampler3D ' : 'uniform sampler2D ') + sampler + ';');
      shader.uniforms[sampler] = { get value() { return current()[slot]; } };
    }
    if (cube) {
      if (unit.transform) {
        vertex.push('uniform mat3 ' + matrix + ';');
        shader.uniforms[matrix] = { get value() { return layers.get(current()).units[i].transform; } };
        coords.push(varying + ' = vec3((' + matrix + ' * vec3(ogreReflection.xy,1.0)).xy,ogreReflection.z);');
      } else coords.push(varying + ' = ogreReflection;');
    } else if (projection) {
      vertex.push('uniform mat4 ' + matrix + ';');
      shader.uniforms[matrix] = { get value() { return layers.get(current()).projections.get(slot); } };
      coords.push(varying + ' = ' + matrix + ' * modelMatrix * ogreLayerPosition;');
    } else {
      const uv = volume ? 'ogreVolumeUV' + channel : 'uv' + (channel || '');
      if (!declared.has(uv)) {
        if (volume) vertex.push('attribute vec3 ' + uv + ';');
        else if (channel) vertex.push('#ifndef USE_UV' + channel + '\nattribute vec2 ' + uv + ';\n#endif');
        declared.add(uv);
      }
      vertex.push('uniform mat3 ' + matrix + ';');
      shader.uniforms[matrix] = { get value() {
        const active = current(), transform = layers.get(active).units[i].transform;
        if (transform) return transform;
        const image = active[slot];
        if (image.matrixAutoUpdate) image.updateMatrix();
        return image.matrix;
      } };
      // OGRE consumes only U for a 1D target. Its Three.js backing image
      // has one row, so V must neither select a border nor change the LOD.
      const line = unit.sampling?.line;
      const input = line ? uv + '.x,0.0' : uv + '.xy';
      const xy = '(' + matrix + ' * vec3(' + input + ',1.0)).xy';
      const output = volume ? 'vec3(' + xy + ',' + uv + '.z)' : line ? 'vec2(' + xy + '.x,0.5)' : xy;
      coords.push(varying + ' = ' + output + ';');
    }
    const lookup = customSampling(texture, unit, renderer?.capabilities?.isWebGL2)
      ? sampleCapture(shader, renderer, { current, unit, i, sampler, varying, projection }, fragment)
      : (cube ? 'textureCube' : volume ? 'texture' : projection ? 'texture2DProj' : 'texture2D') + '(' + sampler + ',' + varying + ')';
    samples.push('vec4 ogreTexel' + i + ' = ' + lookup + ';',
      'float ogrePriorAlpha' + i + ' = ogreAlpha;', 'ogreAlpha = ' + expression(unit.alpha, true, i) + ';');
    colours.push('ogreRGB = ' + expression(unit.colour, false, i) + ';');
  }
  const position = '#include <project_vertex>', map = '#include <map_fragment>', alpha = '#include <alphamap_fragment>';
  const rgb = '#include <envmap_fragment>';
  check(shader.vertexShader.includes(position) && shader.fragmentShader.includes(map) &&
    shader.fragmentShader.includes(alpha) && (alphaOnly || shader.fragmentShader.includes(rgb)),
  'Unsupported native texture layer layout', 'E_UNSUPPORTED');
  shader.vertexShader = vertex.join('\n') + '\n' + shader.vertexShader.replace(position, position + `
    vec4 ogreLayerPosition = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      ogreLayerPosition = batchingMatrix * ogreLayerPosition;
    #endif
    #ifdef USE_INSTANCING
      ogreLayerPosition = instanceMatrix * ogreLayerPosition;
    #endif
    ${coords.join('\n')}`);
  const spec = material.isMeshPhongMaterial && mode !== 'decal';
  shader.fragmentShader = fragment.join('\n') + '\n' + shader.fragmentShader.replace(map, '').replace(alpha, `
    float ogreBaseAlpha = diffuseColor.a;
    float ogreSpecAlpha = ${state.specularAlpha.toExponential(9)};
    float ogreAlpha = ogreBaseAlpha;
    ${samples.join('\n')}
    diffuseColor.a = ogreAlpha;
    ${alpha}`);
  if (!alphaOnly) shader.fragmentShader = shader.fragmentShader.replace(rgb, `
    vec3 ogreSpecRGB = ${spec ? 'reflectedLight.directSpecular + reflectedLight.indirectSpecular' : 'vec3(0.0)'};
    vec3 ogreBaseRGB = ${mode === 'decal' ? 'vec3(1.0)' : 'outgoingLight - ogreSpecRGB'};
    vec3 ogreRGB = ogreBaseRGB;
    ${colours.join('\n')}
    outgoingLight = ogreRGB + ogreSpecRGB;
    ${rgb}`);
}

/**
 * Install the layered surface compiler on a fresh native pass.
 * @param {THREE.Material} material - Owned converted pass.
 * @param {object[]} units - Ordered layer descriptors.
 * @param {number} specularAlpha - Source specular alpha.
 * @returns {void}
 * @internal
 */
export function installTextureLayers(material, units, specularAlpha) {
  check(Number.isFinite(Math.fround(specularAlpha)), 'Specular alpha exceeds Float32', 'E_RANGE');
  layers.set(material, { units, specularAlpha, projections: new Map(), mode: 'surface',
    key: ':ogre-layers:' + JSON.stringify([units, specularAlpha]) });
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
  const before = material.onBeforeRender;
  material.onBeforeRender = function (renderer, scene, camera, geometry, ...args) {
    before.call(this, renderer, scene, camera, geometry, ...args);
    bindVolumeCoordinates(this, geometry, renderer);
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    compileTextureLayers(shader, () => this, renderer);
  };
  material.customProgramCacheKey = function () { return key.call(this) + textureLayerKey(this); };
}
