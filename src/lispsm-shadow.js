import * as THREE from 'three';
import { check } from './xml.js';
import { ogreCameraClipScale, ogreCameraWorldDirection } from './camera.js';

/**
 * Construct OGRE's configurable LiSPSM warp in oriented light space.
 * Direct callers retain the OGRE constructor defaults: simple NOpt, adjustment
 * 0.1 and alignment threshold 0.451 radians. XML callers pass the recovered
 * reader's explicit policy, including its zero-factor simple default. Select
 * the nearest light-visible scene point before calling this function. The
 * projected eye X/Y and the body's maximum Z define the near-plane centre;
 * the projection origin is displaced by NOpt along positive Z.
 *
 * Simple NOpt = (abs(nearest eye Z) + sqrt(viewNear * viewFar)) * factor * tweak.
 * Complex NOpt intersects the oriented light body's near-Z plane with the plane
 * through the nearest LVS point normal to the source camera direction. Its two
 * Z endpoints are transformed back to eye space; opposite signs select uniform
 * mapping, otherwise NOpt = viewNear + sqrt(z0*z1) * factor * tweak. Transforming
 * this plane uses a full inverse-transpose homogeneous covector, including
 * perspective light space; an affine normal matrix would be incorrect.
 * Tweak grows from 1 to 21 as absolute camera/light direction cosine approaches
 * one above cos(thresholdAngle) in normalized mode; raw source magnitude can exceed 21.
 * Source alignment retains the imported camera's raw derived direction too.
 * Imported near/far use output units, not inverse-view column lengths. Native
 * view distances retain forward-axis scale. An invertible raw view is required,
 * but its separate reflected orientation carrier may be singular. The returned
 * warp precedes fitting B to the unit
 * cube; it is not by itself a shadow-camera projection or a cube-light sampler.
 *
 * Empty bodies or infinite/nonfinite optimal distance use identity (no warp),
 * retaining focused mapping. Finite-arithmetic overflow or a zero body depth
 * returns null to request the caller's default-camera fallback. This explicitly
 * avoids installing the nonfinite matrices an infinite view far can generate
 * in the reference formula. No input geometry, camera or matrix is modified,
 * apart from refreshing the camera world-transform cache.
 *
 * @param {THREE.Camera} view Viewing camera with positive near and larger far.
 * @param {THREE.Matrix4} lightSpace Oriented world-to-light-space matrix.
 * @param {THREE.Vector3[]} bodyB World receiver/caster volume vertices.
 * @param {THREE.Vector3} nearest Nearest LVS point in world space.
 * @param {THREE.Vector3} lightDirection World direction towards illuminated scene.
 * @param {boolean} [sourceMagnitude=false] Retain raw direction magnitude in
 * the pinned OGRE alignment dot product. All XML light families use this mode;
 * nonunit normals can therefore produce a tweak greater than 21. The default
 * normalized angular mode remains available for callers supplying directions.
 * @param {object} [options={}] Detached optimal-distance policy; not mutated.
 * @param {boolean} [options.simpleOptimalAdjust=true] Simple or geometric NOpt.
 * @param {number} [options.optimalAdjustFactor=0.1] Finite source adjustment.
 * Nonpositive resulting NOpt disables warping; zero in complex mode leaves near.
 * @param {number} [options.lightDirectionThreshold=0.451] Finite angle in radians.
 * A singular zero alignment denominator falls back to unwarped focusing.
 * @returns {?THREE.Matrix4} Perspective warp, identity fallback, or null on overflow.
 * @throws {OgreMaxError} E_FORMAT for invalid matrices, vertices or camera distances.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupLiSPSM.cpp
 */
export function lispsmWarp(view, lightSpace, bodyB, nearest, lightDirection, sourceMagnitude = false, options = {}) {
  check(view?.isCamera && Number.isFinite(view.near) && view.near > 0 && (Number.isFinite(view.far) || view.far === Infinity) && view.far > view.near, 'Invalid LiSPSM view clipping distances', 'E_FORMAT');
  check(lightSpace?.isMatrix4 && lightSpace.elements.every(Number.isFinite), 'Invalid LiSPSM light-space matrix', 'E_FORMAT');
  check(Array.isArray(bodyB) && bodyB.every(point => point?.isVector3 && point.toArray().every(Number.isFinite)), 'Invalid LiSPSM body vertices', 'E_FORMAT');
  check(nearest?.isVector3 && nearest.toArray().every(Number.isFinite), 'Invalid LiSPSM nearest point', 'E_FORMAT');
  check(lightDirection?.isVector3 && lightDirection.toArray().every(Number.isFinite), 'Invalid LiSPSM light direction', 'E_FORMAT');
  const length = Math.hypot(...lightDirection.toArray());
  check(length > 0 && Number.isFinite(length), 'Invalid LiSPSM light direction length', 'E_FORMAT');
  check(typeof sourceMagnitude === 'boolean', 'Invalid LiSPSM direction-magnitude mode', 'E_FORMAT');
  check(options && typeof options === 'object' && !Array.isArray(options), 'Invalid LiSPSM options', 'E_FORMAT');
  const { simpleOptimalAdjust = true, optimalAdjustFactor = 0.1, lightDirectionThreshold = 0.451 } = options;
  check(typeof simpleOptimalAdjust === 'boolean' && Number.isFinite(optimalAdjustFactor)
    && Number.isFinite(lightDirectionThreshold), 'Invalid LiSPSM optimal-distance controls', 'E_FORMAT');
  if (!bodyB.length) return new THREE.Matrix4();
  view.updateWorldMatrix(true, false);
  const scale = ogreCameraClipScale(view);
  const determinant = view.matrixWorldInverse.determinant();
  check(scale > 0 && Number.isFinite(scale) && Number.isFinite(determinant) && determinant !== 0
    && [...view.matrixWorld.elements, ...view.matrixWorldInverse.elements].every(Number.isFinite), 'Invalid LiSPSM view transform', 'E_FORMAT');
  const direction = ogreCameraWorldDirection(view);
  check(direction.lengthSq() > 0 && [...direction].every(Number.isFinite), 'Invalid LiSPSM view direction', 'E_FORMAT');
  const cosine = sourceMagnitude ? Math.abs(direction.dot(lightDirection))
    : Math.min(1, Math.abs(direction.clone().normalize().dot(lightDirection.clone().divideScalar(length))));
  const threshold = Math.cos(lightDirectionThreshold);
  const tweak = cosine >= threshold ? 1 + 20 * (cosine - threshold) / (1 - threshold) : 1;
  const eyeDepth = nearest.clone().applyMatrix4(view.matrixWorldInverse).z;
  const near = view.near * scale, far = view.far * scale;
  let optimal = (Math.abs(eyeDepth) + Math.sqrt(near) * Math.sqrt(far)) * optimalAdjustFactor * tweak;
  if (simpleOptimalAdjust && !(optimal > 0 && Number.isFinite(optimal))) return new THREE.Matrix4();
  const bounds = new THREE.Box3();
  for (const point of bodyB) bounds.expandByPoint(point.clone().applyMatrix4(lightSpace));
  const e = nearest.clone().applyMatrix4(lightSpace);
  const depth = bounds.max.z - bounds.min.z;
  if (![...bounds.min, ...bounds.max, ...e, depth].every(Number.isFinite) || depth <= 1e-12) return null;
  if (!simpleOptimalAdjust) {
    const determinant = lightSpace.determinant();
    if (!Number.isFinite(determinant) || determinant === 0) return null;
    const inverse = lightSpace.clone().invert();
    const plane = new THREE.Vector4(...direction, -direction.dot(nearest))
      .applyMatrix4(inverse.clone().transpose());
    const planeLength = Math.hypot(plane.x, plane.y, plane.z);
    if (![...inverse.elements, ...plane].every(Number.isFinite) || !(planeLength > 0)) return null;
    plane.divideScalar(planeLength);
    // OGRE tries both +/-Y rays; they represent the same full line. A parallel
    // line uses its documented zero-vector intersection fallback.
    const z0 = Math.abs(plane.y) < 1.1920928955078125e-7 ? new THREE.Vector3()
      : new THREE.Vector3(e.x, -(plane.x * e.x + plane.z * bounds.max.z + plane.w) / plane.y, bounds.max.z);
    const z1 = new THREE.Vector3(z0.x, z0.y, bounds.min.z);
    const eye0 = z0.applyMatrix4(inverse).applyMatrix4(view.matrixWorldInverse).z;
    const eye1 = z1.applyMatrix4(inverse).applyMatrix4(view.matrixWorldInverse).z;
    if (![eye0, eye1].every(Number.isFinite)) return null;
    if ((eye0 < 0 && eye1 > 0) || (eye1 < 0 && eye0 > 0)) return new THREE.Matrix4();
    optimal = near + Math.sqrt(Math.abs(eye0)) * Math.sqrt(Math.abs(eye1)) * optimalAdjustFactor * tweak;
    if (!(optimal > 0 && Number.isFinite(optimal))) return new THREE.Matrix4();
  }
  const centre = new THREE.Vector3(e.x, e.y, bounds.max.z + optimal);
  const translation = new THREE.Matrix4().makeTranslation(...centre.negate());
  const projection = new THREE.Matrix4().makePerspective(-1, 1, 1, -1, optimal, optimal + depth).multiply(translation);
  return projection.elements.every(Number.isFinite) ? projection : null;
}
