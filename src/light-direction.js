import * as THREE from 'three';
import { check } from './xml.js';
import { ogreWorldOrientation } from './camera.js';

/**
 * Resolve a directional/spot light's source direction for shadow setup.
 * Imported XML stores the final raw local normal in cloneable metadata,
 * defaulting to -Z. OGRE rotates that vector by the parent node orientation,
 * without scale, light-local rotation or target-position substitution. Its
 * magnitude is significant in the source LiSPSM alignment dot product.
 * Directional uniform/focused callers normalize this detached vector for
 * camera aiming and caster extrusion; plane-optimal uses its negated homogeneous
 * direction. Neither operation changes the source normal or native light target.
 *
 * Native application lights without source metadata retain Three.js's
 * target-driven unit direction. An explicitly present but malformed metadata
 * value is an error, not permission to silently select the native fallback.
 * The result is detached; source data and transforms remain unchanged. Native
 * target resolution may refresh the light/target world-transform caches.
 * @param {THREE.DirectionalLight|THREE.SpotLight} light Shadow-casting light.
 * @returns {THREE.Vector3} Finite nonzero world direction; XML magnitude retained.
 * @throws {OgreMaxError} E_FORMAT for invalid type, metadata or derived direction.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp
 * @internal
 */
export function targetLightDirection(light) {
  check(light?.isDirectionalLight || light?.isSpotLight, 'Expected a directional or spot light', 'E_FORMAT');
  let direction;
  if (Object.hasOwn(light.userData, 'ogreLightDirection')) {
    const values = light.userData.ogreLightDirection;
    check(Array.isArray(values) && values.length === 3 && values.every(Number.isFinite), 'Invalid source light direction', 'E_FORMAT');
    direction = new THREE.Vector3(...values).applyQuaternion(ogreWorldOrientation(light.parent));
  } else {
    check(light.target?.isObject3D, 'Expected a native light target', 'E_FORMAT');
    direction = light.target.getWorldPosition(new THREE.Vector3()).sub(light.getWorldPosition(new THREE.Vector3()));
  }
  const length = Math.hypot(...direction.toArray());
  check(length > 0 && Number.isFinite(length) && direction.toArray().every(Number.isFinite), 'Invalid derived light direction: no direction or overflow', 'E_FORMAT');
  return Object.hasOwn(light.userData, 'ogreLightDirection') ? direction : direction.divideScalar(length);
}

/**
 * Resolve the source attenuation sphere radius for view selection. XML range
 * is stored in source units independently of the material's attenuation mode.
 * Source zero is a point sphere. Three.js's native zero-distance lights use
 * its unlimited-range convention.
 * @param {THREE.PointLight|THREE.SpotLight} light - Positional light.
 * @param {number} units - Source units per output-world unit.
 * @returns {number} Nonnegative output radius or Infinity for native unlimited.
 * @throws {OgreMaxError} E_RANGE for invalid or nonrepresentable light range.
 * @internal
 */
export function lightSelectionRange(light, units) {
  if (Object.hasOwn(light.userData, 'ogreAttenuation')) {
    const source = light.userData.ogreAttenuation?.range;
    const range = source / units;
    check(Number.isFinite(source) && source >= 0 && Number.isFinite(Math.fround(range)) && range >= 0,
      'Invalid source light attenuation range', 'E_RANGE');
    return range;
  }
  check(Number.isFinite(light.distance) && light.distance >= 0 && Number.isFinite(Math.fround(light.distance)),
    'Invalid native light range', 'E_RANGE');
  return light.distance || Infinity;
}
