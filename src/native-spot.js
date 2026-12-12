import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { releaseShadowMaterials, shadowMaterialSource } from './shadows.js';
import { applyLightContributions, hasLightContributionOverride, lightContributionUniforms, refreshLightContributions, useIndependentSpecular } from './light-contributions.js';

const active = new WeakMap();
const signature = 'void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light )';
const call = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
const attenuation = 'float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );';

/**
 * Restore native spot material variants and their preceding lighting layer once.
 * @callback NativeSpotRestore
 * @returns {void}
 */

/**
 * Define portable angular smoothing for imported spots in native lighting mode.
 * r160 smoothstep has undefined results for reversed/equal edges. Imported
 * inverted cones keep their signed cosine ratio and apply t*t*(3-2*t), not the
 * OGRE exponent: native distance, colour/specular and ordered angular behavior
 * remain native. Equal/Float32-collapsed edges use a local inclusive inner step.
 * The exported zero-width cone supplies no contribution. Later channel masks
 * use native falloff with independent diffuse, specular and ambient terms.
 * Ordinary application lights, including invalid reversed native cones, retain
 * their unmodified native evaluation. No light properties or global chunks change.
 *
 * A per-draw mask follows r160's visible/layer-selected, shadow/map-priority light
 * ordering; live angle/visibility/layer/priority changes require no reactivation.
 * Material hooks/cache keys compose on shared owned Phong/Standard/Physical/
 * Lambert/Toon variants. Preparation is atomic; restore respects replacements
 * and in-place array edits, then releases the preceding layer. Restore before
 * graph/material edits or explicit reapplication. Copied root controllers and
 * independently restoring earlier layers out of order are not supported.
 * @param {THREE.Object3D} root - Complete rendered graph containing imported spots or channel masks.
 * @returns {NativeSpotRestore|undefined} Idempotent combined restore function,
 * also installed as root.userData.restoreOgreLighting; undefined for native-only graphs.
 * @throws {OgreMaxError} E_FORMAT for an invalid root, E_UNSUPPORTED at compile
 * for incompatible lighting hooks/chunks. Material preparation errors propagate.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/lights_pars_begin.glsl.js
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLLights.js
 * @see https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf
 */
export function applyOgreNativeSpotLighting(root) {
  check(root?.isObject3D, 'Expected an imported lighting graph');
  if (active.has(root)) return active.get(root);
  const imported = object => object.isSpotLight && object.userData.ogre?.tag === 'light';
  let found = false, useContributions = false; const objects = [];
  root.traverse(object => {
    if (imported(object)) found = true;
    if (hasLightContributionOverride(object)) useContributions = true;
    if (object.material) objects.push(object);
  });
  if (!found && !useContributions) return;
  const mask = [], contributions = [[], [], [], []];
  const priority = light => (light.castShadow ? 2 : 0) + (light.map ? 1 : 0);
  const refresh = (scene, camera) => {
    if (useContributions) refreshLightContributions(scene?.isScene ? scene : root, camera, contributions);
    const lights = [];
    (scene?.isScene ? scene : root).traverseVisible(object => {
      if (object.isSpotLight && (!camera || object.layers.test(camera.layers))) lights.push(object);
    });
    lights.sort((a, b) => priority(b) - priority(a));
    mask.splice(0, mask.length, ...lights.map(light => imported(light) ? (light.angle === 0 ? 2 : 1) : 0));
  };
  refresh(root, null);
  const variants = new Map(), originals = new Map();
  try {
    for (const object of objects) {
      const source = shadowMaterialSource(object);
      for (const material of Array.isArray(source) ? source : [source]) {
        if (!material || !(material.isMeshPhongMaterial || material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshToonMaterial) || variants.has(material)) continue;
        if (hasMaterialTransform(material, 'native-spot', root)) continue;
        const variant = cloneMaterial(material); variants.set(material, variant);
        markMaterialTransform(variant, 'native-spot', root);
        const compile = material.onBeforeCompile, beforeRender = material.onBeforeRender, key = material.customProgramCacheKey();
        variant.onBeforeRender = (...args) => { refresh(args[1], args[2]); beforeRender.call(variant, ...args); };
        variant.onBeforeCompile = (shader, renderer) => {
          compile.call(variant, shader, renderer);
          check(typeof shader.fragmentShader === 'string', 'Native spot requires a lighting fragment shader', 'E_UNSUPPORTED');
          const lighting = useContributions
            ? applyLightContributions(THREE.ShaderChunk.lights_fragment_begin, shader, contributions, false)
            : THREE.ShaderChunk.lights_fragment_begin;
          let fragment = shader.fragmentShader
            .replace('#include <lights_pars_begin>', THREE.ShaderChunk.lights_pars_begin)
            .replace('#include <lights_fragment_begin>', `// OGRE_NATIVE_SPOT_LIGHTING_BEGIN\n${lighting}\n// OGRE_NATIVE_SPOT_LIGHTING_END`);
          check(!fragment.includes('#include <lights_pars_begin>') && !fragment.includes('#include <lights_fragment_begin>') && [signature, call, attenuation].every(token => fragment.split(token).length === 2), 'Native spot requires the r160 lighting layout', 'E_UNSUPPORTED');
          fragment = fragment.replace(signature, signature.replace('out IncidentLight light', 'const in float ogreImportedSpot, out IncidentLight light'))
            .replace(call, 'getSpotLightInfo( spotLight, geometryPosition, ogreNativeSpotMask[i], directLight );')
            .replace(attenuation, `float spotAttenuation;
              if (ogreImportedSpot > 1.5) spotAttenuation = 0.0;
              else if (ogreImportedSpot > 0.5 && spotLight.penumbraCos <= spotLight.coneCos) {
                if (spotLight.penumbraCos == spotLight.coneCos) spotAttenuation = angleCos >= spotLight.penumbraCos ? 1.0 : 0.0;
                else {
                  float ogreNativeCone = clamp((angleCos - spotLight.coneCos) / (spotLight.penumbraCos - spotLight.coneCos), 0.0, 1.0);
                  spotAttenuation = ogreNativeCone * ogreNativeCone * (3.0 - 2.0 * ogreNativeCone);
                }
              } else spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );`);
          shader.uniforms.ogreNativeSpotMask = { value: mask };
          if (useContributions) fragment = lightContributionUniforms(false) + useIndependentSpecular(fragment, true);
          shader.fragmentShader = `#if NUM_SPOT_LIGHTS > 0\nuniform float ogreNativeSpotMask[NUM_SPOT_LIGHTS];\n#endif\n${fragment}`;
        };
        variant.customProgramCacheKey = () => `${key}:ogre-native-spot${useContributions ? ':contributions' : ''}`;
      }
    }
  } catch (error) {
    for (const variant of variants.values()) variant.dispose();
    throw error;
  }
  releaseShadowMaterials(root);
  for (const object of objects) {
    const source = object.material, mapped = Array.isArray(source) ? source.map(material => variants.get(material) || material) : variants.get(source) || source;
    originals.set(object, { source, mapped, snapshot: Array.isArray(mapped) ? mapped.slice() : null }); object.material = mapped;
  }
  const previous = root.userData.restoreOgreLighting;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true; active.delete(root);
    let failed = false, failure;
    const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    attempt(() => releaseShadowMaterials(root));
    const sources = new Map(Array.from(variants, ([source, variant]) => [variant, source]));
    for (const [object, { source, mapped, snapshot }] of originals) if (object.material === mapped) {
      attempt(() => { object.material = snapshot && (mapped.length !== snapshot.length || mapped.some((material, index) => material !== snapshot[index]))
        ? mapped.map(material => sources.get(material) || material) : source; });
    }
    const owned = Array.from(variants.values()); variants.clear(); originals.clear();
    for (const variant of owned) attempt(() => variant.dispose());
    if (previous) attempt(previous);
    if (failed) throw failure;
  };
  active.set(root, restore); root.userData.restoreOgreLighting = restore;
  return restore;
}
