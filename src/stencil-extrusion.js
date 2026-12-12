import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Validate which finite stencil extrusion convention should be used.
 * @param {string} value - Source hardware/software or existing bounds policy.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for an unknown policy.
 * @internal
 */
export function validateFiniteExtrusionPolicy(value) {
  check(['bounds', 'ogremax-hardware', 'ogremax-software'].includes(value), 'Invalid finite stencil extrusion policy');
}

/**
 * Unwrap only the loader's XML unit conversion before evaluating an OGRE
 * object-space distance. Ordinary application objects retain native units.
 * @param {THREE.Object3D} object - Caster or descendant drawable.
 * @returns {number} Output units per source unit.
 * @throws {OgreMaxError} E_RANGE for invalid conversion metadata.
 * @internal
 */
export function stencilSourceScale(object) {
  for (let parent = object; parent; parent = parent.parent) {
    if (!Object.hasOwn(parent.userData, 'ogreUnitScale')) continue;
    const scale = parent.userData.ogreUnitScale;
    check(Number.isFinite(scale) && scale > 0, 'Invalid stencil source unit scale', 'E_RANGE');
    return scale;
  }
  return 1;
}

/**
 * Resolve the signed 1.7/1.8 finite extrusion uniform. The hardware path
 * subtracts the inverse-transformed light's distance from the local origin.
 * The software path subtracts the light's world distance from the movable
 * origin before converting the resulting scalar to the mesh's source units.
 * An explicit application cap bounds the displacement in either direction.
 * @param {object} options - Validated source policy and distance inputs.
 * @param {'ogremax-hardware'|'ogremax-software'} options.policy - OGRE path.
 * @param {number} options.range - Light attenuation range in output units.
 * @param {number} options.scale - Output units per source unit.
 * @param {number} options.cap - Symmetric output-unit cap or Infinity.
 * @param {THREE.Vector3} options.light - World light position.
 * @param {THREE.Matrix4} options.world - Caster/instance world transform.
 * @param {?THREE.Matrix4} options.inverse - Its nonsingular inverse in
 * object-space mode.
 * @param {boolean} options.objectSpace - Extrude along local rays.
 * @returns {number} Signed extrusion in local or output units. The caller
 * validates Float32 representability before topology sampling.
 * @internal
 */
export function ogreMaxFiniteExtrusion({ policy, range, scale, cap, light, world, inverse, objectSpace }) {
  const factor = objectSpace ? scale : 1;
  const originDistance = policy === 'ogremax-hardware' && objectSpace
    ? light.clone().applyMatrix4(inverse).length()
    : new THREE.Vector3().setFromMatrixPosition(world).distanceTo(light) / factor;
  const limit = cap / factor;
  return THREE.MathUtils.clamp(range / factor - originDistance, -limit, limit);
}
