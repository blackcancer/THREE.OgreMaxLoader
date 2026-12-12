import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Bake an owned static geometry using OGRE's complete directional semantics.
 * StaticGeometry transforms normal, tangent and binormal xyz by inverse scale,
 * normalizes, then rotates. For nonsingular TRS the native inverse-transpose
 * matrix represents that operation; native tangent applyMatrix4 instead applies
 * forward scale and does not transform custom binormals. Tangent w is copied,
 * never recomputed. Other custom attributes retain native raw-copy behavior.
 * A singular matrix keeps Three.js's finite zero-normal-matrix bridge policy,
 * not OGRE's undefined division by zero. Arbitrary affine matrices use the
 * inverse-transpose extension; exact source floating-point/shear parity is not
 * implied. The input must be a fresh caller-owned snapshot, not source geometry.
 * Complete position/direction Float32 planning precedes native mutation, and
 * interleaved attribute access retains unrelated components. Native bounding
 * box/sphere refresh remains delegated to BufferGeometry.applyMatrix4.
 * @param {THREE.BufferGeometry} geometry - Fresh mutable geometry snapshot.
 * @param {THREE.Matrix4} matrix - Finite static transform in destination space.
 * @returns {THREE.BufferGeometry} Same transformed snapshot.
 * @throws {OgreMaxError} Invalid direction layout or non-finite/Float32-overflowing
 * position, direction or transform, before snapshot publication.
 * @internal
 */
export function applyStaticTransform(geometry, matrix) {
  check(matrix?.isMatrix4 && matrix.elements.every(Number.isFinite), 'Invalid static transform', 'E_RANGE');
  const position = geometry.getAttribute('position'), vector = new THREE.Vector3();
  check(position?.itemSize === 3, 'Missing static positions');
  /**
   * Validate representability before rounding a planned source-Real component.
   * @param {number} value - Computed position/direction/handedness component.
   * @returns {number} Finite Float32 value.
   * @throws {OgreMaxError} E_RANGE on non-finite or overflowing input.
   */
  const real = value => {
    const result = Math.fround(value);
    check(Number.isFinite(result), 'Static geometry transform overflows Float32', 'E_RANGE');
    return result;
  };
  for (let vertex = 0; vertex < position.count; vertex++) {
    vector.fromBufferAttribute(position, vertex).applyMatrix4(matrix);
    for (const value of vector) real(value);
  }
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix), pending = [];
  for (const name of ['normal', 'tangent', 'binormal']) {
    const attribute = geometry.getAttribute(name);
    if (!attribute) continue;
    check(attribute.count === position.count && (attribute.itemSize === 3
      || name === 'tangent' && attribute.itemSize === 4), `Invalid static ${name} layout`);
    const values = new Float32Array(position.count * 3);
    for (let vertex = 0; vertex < position.count; vertex++) {
      vector.fromBufferAttribute(attribute, vertex).applyMatrix3(normalMatrix);
      // Normalization must not disguise source-Real overflow as a zero direction.
      for (const value of vector) real(value);
      vector.normalize();
      for (let component = 0; component < 3; component++) values[vertex * 3 + component] = real(vector.getComponent(component));
      if (name === 'tangent' && attribute.itemSize === 4) real(attribute.getW(vertex));
    }
    pending.push({ attribute, values });
  }
  geometry.applyMatrix4(matrix);
  for (const { attribute, values } of pending) {
    for (let vertex = 0; vertex < position.count; vertex++) attribute.setXYZ(vertex, values[vertex * 3], values[vertex * 3 + 1], values[vertex * 3 + 2]);
    attribute.needsUpdate = true;
  }
  return geometry;
}
