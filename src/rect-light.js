import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { releaseShadowMaterials, shadowMaterialSource } from './shadows.js';
import { attemptResourceRestore } from './resource-lifecycle.js';

const active = new WeakMap();
/**
 * Release owned rectangular/preceding lighting layers once, preserving application edits.
 * @callback RectLightingRestore
 * @returns {void}
 */
const tangent = 'T1 = normalize( V - N * dot( V, N ) );';
const stableTangent = `vec3 ogreLtcTangent = V - N * dot(V, N);
  if (dot(ogreLtcTangent, ogreLtcTangent) < 1e-12) {
    vec3 ogreLtcAxis = abs(N.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    ogreLtcTangent = cross(ogreLtcAxis, N);
  }
  T1 = normalize(ogreLtcTangent);`;

/**
 * Stabilize native r160 LTC illumination for imported XML rectangular lights.
 * When view and surface normal are aligned, the native tangent is zero. A
 * deterministic perpendicular tangent supplies the missing rotationally symmetric
 * basis; ordinary nondegenerate views retain their native tangent exactly.
 * Only local Standard/Physical material variants are changed. Global shader
 * chunks, caller materials, native lights and LTC textures are never mutated.
 * Caller hooks/cache keys compose, including attenuation-expanded physical chunks.
 * Unsupported/custom shader shapes reject explicitly at compilation.
 *
 * Activation prepares all variants before releasing shadow layers and mutating
 * materials. Failure drains all prepared variants without replacing its primary
 * error when a disposal observer throws. Restore captures owned variants before
 * retiring their maps, attempts every release and preserves its first error.
 * Restore is idempotent,
 * respects application material replacements, releases rebuilt shadow layers,
 * and restores the prior lighting layer in reverse activation order. Restore
 * before graph edits/reapplication; independently invoking a prior attenuation
 * restorer out of order is not a supported controller composition contract.
 * Cloned/JSON graphs require explicit reactivation, not copied root controllers.
 * @param {THREE.Object3D} root - Complete imported graph.
 * @returns {RectLightingRestore|undefined} Combined lighting restorer, or undefined
 * when there is no imported rectangle. Also installed as restoreOgreLighting.
 * @throws {OgreMaxError} E_FORMAT for an invalid root; E_UNSUPPORTED at compile
 * for an incompatible physical shader. Material clone failures propagate.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js
 */
export function applyOgreRectLighting(root) {
  check(root?.isObject3D, 'Expected an imported lighting graph');
  if (active.has(root)) return active.get(root);
  let imported = false; const objects = [];
  root.traverse(object => {
    if (object.isRectAreaLight && object.userData.ogre?.tag === 'light') imported = true;
    if (object.material) objects.push(object);
  });
  if (!imported) return;
  const variants = new Map(), originals = new Map();
  try {
    for (const object of objects) {
      const source = shadowMaterialSource(object);
      for (const material of Array.isArray(source) ? source : [source]) {
        if (!material?.isMeshStandardMaterial || variants.has(material)) continue;
        if (hasMaterialTransform(material, 'rectangular', root)) continue;
        const variant = cloneMaterial(material);
        markMaterialTransform(variant, 'rectangular', root);
        variants.set(material, variant);
        const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
        variant.onBeforeRender = material.onBeforeRender;
        variant.onBeforeCompile = (shader, renderer) => {
          compile.call(variant, shader, renderer);
          check(typeof shader.fragmentShader === 'string', 'Rectangular light requires a physical fragment shader', 'E_UNSUPPORTED');
          shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment);
          check(shader.fragmentShader.split(tangent).length === 2, 'Rectangular light requires one native LTC basis', 'E_UNSUPPORTED');
          shader.fragmentShader = shader.fragmentShader.replace(tangent, stableTangent);
        };
        variant.customProgramCacheKey = () => `${key}:ogre-rect-ltc`;
      }
    }
    releaseShadowMaterials(root);
  } catch (error) {
    for (const variant of variants.values()) attemptResourceRestore(root, () => variant.dispose());
    throw error;
  }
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
