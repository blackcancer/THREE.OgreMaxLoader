import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Rotate between directions using pinned OGRE Vector3::getRotationTo semantics.
 * Source magnitudes are retained: the parallel comparison uses float-Real's
 * absolute epsilon (2^-23), while the antiparallel fallback uses 1e-6 times
 * the product of lengths. Three.js setFromUnitVectors uses different thresholds.
 * Zero/underflowed length products return identity. Near-opposite vectors choose
 * the supplied nonzero fallback axis, or the source orthogonal axis from X/Z
 * dominance. Scene-node targeting omits that axis; reflected cameras supply
 * their source world up vector. Inputs are never normalized or mutated.
 * JavaScript arithmetic is retained; this is not bit-exact OGRE float execution.
 * @param {THREE.Vector3} from - Finite current direction, possibly nonunit.
 * @param {THREE.Vector3} to - Finite requested direction, possibly nonunit.
 * @param {THREE.Vector3} [fallbackAxis] - Finite float32-compatible half-turn axis;
 * zero/omitted selects OGRE's generated axis. Ignored outside the antiparallel arc.
 * @returns {THREE.Quaternion} Independent normalized rotation or identity.
 * @throws {OgreMaxError} E_FORMAT for an invalid fallback axis or length-product overflow.
 */
export function ogreDirectionRotation(from, to, fallbackAxis) {
  check(fallbackAxis === undefined || (fallbackAxis?.isVector3 && fallbackAxis.toArray().every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value)))),
    'Invalid direction fallback axis');
  const product = from.lengthSq() * to.lengthSq();
  check(Number.isFinite(product), 'Direction length product overflows');
  const length = Math.sqrt(product), scalar = length + from.dot(to);
  if (length === 0 || Math.abs(scalar - 2 * length) <= 2 ** -23) return new THREE.Quaternion();
  let axis, w = scalar;
  if (scalar < 1e-6 * length) {
    w = 0;
    axis = fallbackAxis && fallbackAxis.toArray().some(value => value !== 0) ? fallbackAxis.clone() : Math.abs(from.x) > Math.abs(from.z)
      ? new THREE.Vector3(-from.y, from.x, 0)
      : new THREE.Vector3(0, -from.z, from.y);
  } else axis = new THREE.Vector3().crossVectors(from, to);
  return new THREE.Quaternion(axis.x, axis.y, axis.z, w).normalize();
}
