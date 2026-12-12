import { bindVolumeCoordinates, textureLayerKey, compileTextureLayers } from './texture-layers.js';
import { dashedSurfaceShader, pointRaster, pointSurfaceShader } from './primitive-shadow.js';
import { originalMaterial } from './material-variants.js';
import { hasAlphaRejection, hasStrictAlpha, strictThreshold } from './material.js';
import { check } from './xml.js';

const casterSlots = new WeakMap();

/**
 * Install converted cutout sampling on an owned depth or point-distance caster.
 * Three.js copies map and alphaTest from the current drawable before each
 * shadow draw. Its built-in test accepts equality and skips a zero reference.
 * Preserve the projected-point compiler, deformation and packed depth output.
 * The active material supplies live diffuse opacity and vertex alpha.
 * Native point slots also supply sprite coordinates and size. Native dashed
 * lines retain the source gap discard in the depth and distance passes.
 * Native shadow callbacks and scoped buffer draws both select grouped slots.
 * @param {THREE.Material} caster - Independent native caster variant.
 * @param {THREE.Object3D} object - Logical drawable supplying material slots.
 * @returns {THREE.Material} Same owned variant with a private alpha uniform.
 * @internal
 */
export function alphaCaster(caster, object) {
  const compile = caster.onBeforeCompile, key = caster.customProgramCacheKey();
  const state = { slot: 0, bank: 0, object };
  casterSlots.set(caster, state);
  const current = () => Array.isArray(object.material) ? object.material[state.slot] : object.material;
  const sprite = () => object.isPoints && originalMaterial(current()).isPointsMaterial;
  const dashed = () => object.isLine && originalMaterial(current()).isLineDashedMaterial;
  const comparison = {
    get value() {
      const source = current();
      return hasStrictAlpha(source) ? strictThreshold(source.alphaTest) : -1;
    }
  };
  const opacity = {
    get value() {
      const source = current();
      return hasAlphaRejection(source) || sprite() ? source.opacity : 1;
    }
  };
  const vertexAlpha = {
    get value() {
      const source = current();
      return (hasAlphaRejection(source) || sprite()) && source.vertexColors;
    }
  };
  // r160 binds vec4 colour attributes only if the material opts in.
  // Three-component geometry still uses its native RGB-only path.
  caster.vertexColors = true;
  const layout = () => object.isPoints ? (sprite() ? 'sprite' : 'pixel') : (dashed() ? 'dash' : 'surface');
  caster.customProgramCacheKey = () => `${key}:ogre-alpha-caster:${state.bank}:${layout()}${textureLayerKey(current())}`;
  caster.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const marker = '#include <alphatest_fragment>';
    check(shader.fragmentShader.includes(marker), 'Missing caster alpha-test marker', 'E_UNSUPPORTED');
    shader.uniforms.ogreCasterThreshold = comparison;
    shader.uniforms.ogreCasterOpacity = opacity;
    shader.uniforms.ogreCasterVertexAlpha = vertexAlpha;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n#include <color_pars_vertex>')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#include <color_vertex>\n#include <morphcolor_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #include <color_pars_fragment>
        uniform float ogreCasterOpacity;
        uniform bool ogreCasterVertexAlpha;`)
      .replace('#include <map_fragment>', `diffuseColor.a *= ogreCasterOpacity;
        #include <map_fragment>
        #ifdef USE_COLOR_ALPHA
          if (ogreCasterVertexAlpha) diffuseColor.a *= vColor.a;
        #endif`);
    shader.fragmentShader = `uniform float ogreCasterThreshold;\n${shader.fragmentShader}`.replace(marker, `
      if (ogreCasterThreshold >= 0.0) {
        if (diffuseColor.a <= ogreCasterThreshold) discard;
      } else {
        #include <alphatest_fragment>
      }`);
    if (hasAlphaRejection(current())) compileTextureLayers(shader, current, renderer, true);
    if (dashed()) dashedSurfaceShader(shader, current);
    if (sprite()) pointSurfaceShader(shader, renderer, current);
    else if (object.isPoints) pointRaster(shader, renderer, current);
  };
  return caster;
}

/**
 * Select the current grouped caster slot after application shadow callbacks,
 * including reentrant view draws. Invalidate the native material binding on
 * slot changes so consecutive groups refresh their textures and uniforms.
 * @param {THREE.Material} material - Native buffer material.
 * @param {object|null} group - Active geometry group, if any.
 * @param {THREE.BufferGeometry} geometry - Caster geometry for this draw.
 * @param {THREE.WebGLRenderer} renderer - Current device.
 * @returns {void}
 * @internal
 */
export function selectCasterSlot(material, group, geometry, renderer) {
  const state = casterSlots.get(material);
  if (!state) return;
  const slot = group?.materialIndex ?? 0;
  const source = state.object.material;
  const pass = Array.isArray(source) ? source[slot] : source;
  if (hasAlphaRejection(pass)) bindVolumeCoordinates(pass, geometry, renderer);
  if (state.slot !== slot) {
    state.slot = slot;
    // r160 can skip uniform uploads when the material and program IDs
    // match the last draw. Alternate two keys, bounding the program count
    // independently of the number or ordering of geometry groups.
    state.bank ^= 1;
    material.needsUpdate = true;
  }
}

/** One reversible native callback per grouped drawable. @internal */
const bindings = new WeakMap();

/**
 * Remove an owned slot selector without undoing an application replacement.
 * Restore inherited methods by deleting the temporary own property.
 * @param {THREE.Scene} root - Scene releasing the callback.
 * @param {THREE.Object3D} object - Previously configured caster.
 * @returns {void}
 * @internal
 */
export function releaseCasterSlots(root, object) {
  const binding = bindings.get(object);
  if (binding?.root !== root) return;
  bindings.delete(object);
  if (object.onBeforeShadow !== binding.callback) return;
  if (binding.descriptor) Object.defineProperty(object, 'onBeforeShadow', binding.descriptor);
  else delete object.onBeforeShadow;
}

/**
 * Select native shadow slots after the caller has prepared the group. The
 * r160 shadow renderer copies textures before onBeforeShadow, then submits
 * the supplied depth/distance material directly without a material callback.
 * Only grouped loader-owned cutouts need this binding. Scoped loader draws
 * also select the slot at buffer submission, including temporary RTT schemes.
 * @param {THREE.Scene} root - Current scene owner.
 * @param {THREE.Object3D} object - Primary shadow draw.
 * @returns {boolean} Whether a new callback was installed.
 * @throws {OgreMaxError} E_RUNTIME for a locked application callback.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js#L359
 * @internal
 */
export function bindCasterSlots(root, object) {
  const before = object.onBeforeShadow;
  const previous = bindings.get(object);
  if (before && previous?.callback === before) {
    previous.root = root;
    return false;
  }
  const descriptor = Object.getOwnPropertyDescriptor(object, 'onBeforeShadow');
  check(typeof before === 'function' && (descriptor ? descriptor.configurable || descriptor.writable : Object.isExtensible(object)),
    'Grouped cutout caster needs a writable onBeforeShadow callback', 'E_RUNTIME');
  const callback = function (...args) {
    const result = before.apply(this, args);
    selectCasterSlot(args[5], args[6], args[4], args[0]);
    return result;
  };
  Object.defineProperty(object, 'onBeforeShadow', descriptor?.configurable === false ? { value: callback } :
    { value: callback, writable: true, configurable: true, enumerable: descriptor?.enumerable ?? false });
  bindings.set(object, { root, callback, descriptor });
  return true;
}
