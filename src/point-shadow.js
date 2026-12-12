import * as THREE from 'three';
import { check } from './xml.js';
import { prepareProjectedShadow } from './plane-optimal-shadow.js';
import { ogreWorldOrientation, ogreCameraClipScale, ogreCameraWorldDirection, ogreCameraWorldPosition, setOgreInfinitePerspectiveDepth } from './camera.js';

/**
 * Resolve OGRE's independent point-light direction for LiSPSM alignment.
 * Default is local -Z; an imported light retains its final XML normal as a raw,
 * cloneable vector array. OGRE rotates that local vector by parent orientation,
 * without parent scale or a camera-aim substitution. Its magnitude is retained
 * because the pinned LiSPSM alignment formula uses the raw derived direction.
 * Light-local rotations are not part of the historical Light direction setter.
 * No light, metadata, parent transform or matrix cache is changed.
 * @param {THREE.PointLight} light Native or imported point light.
 * @returns {THREE.Vector3} Detached finite nonzero world direction, not normalized.
 * @throws {OgreMaxError} E_FORMAT for malformed metadata or direction overflow.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp
 */
export function pointShadowDirection(light) {
  check(light?.isPointLight, 'Expected a point light direction', 'E_FORMAT');
  const values = Object.hasOwn(light.userData, 'ogrePointDirection') ? light.userData.ogrePointDirection : [0, 0, -1];
  check(Array.isArray(values) && values.length === 3 && values.every(Number.isFinite), 'Invalid source point direction', 'E_FORMAT');
  const direction = new THREE.Vector3(...values).applyQuaternion(ogreWorldOrientation(light.parent));
  const length = Math.hypot(...direction.toArray());
  check(length > 0 && Number.isFinite(length) && direction.toArray().every(Number.isFinite), 'Invalid derived point direction', 'E_FORMAT');
  return direction;
}

/**
 * Build OGRE's default point shadow camera without mutating shadow state.
 * The light position is its world position. A 120-degree, square perspective
 * camera aims at viewPosition + viewForward * coverageDistance * offset, not
 * six cube directions. Coverage is XML farDistance in source units, or 300
 * world near distances. Imported views retain the raw source eye/direction and
 * output-unit near; native views retain world forward scale. The far clip follows
 * OGRE's source attenuation range, independently
 * of coverage. Native application lights without source attenuation metadata
 * use their output-unit distance. A zero range means infinite far, using OGRE's
 * 0.00001 perspective-depth adjustment rather than Three.js's NaN infinity path.
 * Source up is Y except for an exactly vertical aim, where Z is used.
 *
 * Camera/light world caches can refresh. Light transforms, native shadow hook,
 * viewport, map and materials remain unchanged. Coincident light/target,
 * invalid clipping intervals and nonfinite/float32-overflowing matrices fail
 * explicitly before a caller commits its configuration. The returned camera
 * is detached and owned by the caller; it has no GPU resources to dispose.
 * @param {THREE.PointLight} light Source point light.
 * @param {THREE.Camera} view Active viewing camera.
 * @param {number} offset Fractional forward coverage offset.
 * @param {number} [unitsPerMeter=1] Source units per output unit.
 * @param {number} [farDistance=0] Source XML coverage; zero uses 300 times near.
 * @returns {THREE.PerspectiveCamera} Validated detached source shadow camera.
 * @throws {OgreMaxError} E_FORMAT for invalid inputs; E_RANGE for degeneracy/overflow.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetup.cpp
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp
 */
export function pointShadowCamera(light, view, offset, unitsPerMeter = 1, farDistance = 0) {
  check(light?.isPointLight && view?.isCamera, 'Point shadows require a point light and active camera', 'E_FORMAT');
  check(Number.isFinite(offset) && Number.isFinite(unitsPerMeter) && unitsPerMeter > 0 && Number.isFinite(farDistance) && farDistance >= 0,
    'Invalid point shadow coverage or units', 'E_FORMAT');
  view.updateWorldMatrix(true, false); light.updateWorldMatrix(true, false);
  const near = view.near * ogreCameraClipScale(view);
  const sourceRange = light.userData.ogreAttenuation?.range;
  check(sourceRange === undefined || (Number.isFinite(sourceRange) && sourceRange >= 0), 'Invalid source point attenuation range', 'E_RANGE');
  const range = sourceRange === undefined ? light.distance : sourceRange / unitsPerMeter;
  check(Number.isFinite(range) && range >= 0 && Number.isFinite(view.near) && near > 0 && Number.isFinite(near) && Math.fround(near) > 0 && (range === 0 || range > near), 'Invalid point shadow clipping interval', 'E_RANGE');
  const coverage = farDistance > 0 ? farDistance / unitsPerMeter : near * 300;
  const target = ogreCameraWorldPosition(view).addScaledVector(ogreCameraWorldDirection(view), coverage * offset);
  const position = light.getWorldPosition(new THREE.Vector3()), backwards = position.clone().sub(target);
  const length = backwards.length();
  check(length > 0 && Number.isFinite(length) && [...position, ...target].every(value => Number.isFinite(Math.fround(value))), 'Undefined point shadow aim', 'E_RANGE');
  backwards.divideScalar(length);
  const camera = new THREE.PerspectiveCamera(120, 1, near, range || Infinity);
  camera.position.copy(position);
  camera.up.set(0, Math.abs(backwards.y) >= 1 ? 0 : 1, Math.abs(backwards.y) >= 1 ? 1 : 0);
  camera.lookAt(target); camera.updateMatrixWorld(true);
  if (range === 0) setOgreInfinitePerspectiveDepth(camera);
  const worldProjection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const determinant = worldProjection.determinant();
  check(worldProjection.elements.every(value => Number.isFinite(Math.fround(value))) && Number.isFinite(determinant) && determinant !== 0, 'Point shadow projection overflow', 'E_RANGE');
  return camera;
}

/**
 * Prepare the default view-oriented OGRE point camera and its one-view hook.
 * The commit marks projected sampling, retains typed camera parameters and
 * uses normal light-relative view matrices. Native point updates cannot replace
 * that projection with a cube face. Map resizing and material variants are the
 * XML configuration's separate, preflighted responsibilities.
 * @param {THREE.PointLight} light Source point light.
 * @param {THREE.Camera} view Active camera.
 * @param {number} offset Forward coverage fraction.
 * @param {number} [unitsPerMeter=1] Source units per output unit.
 * @param {number} [farDistance=0] Source XML shadow coverage distance.
 * @returns {function():void} Validated commit with detached planned frameExtents.
 * @throws {OgreMaxError} Invalid source projection as in pointShadowCamera.
 */
export function preparePointShadow(light, view, offset, unitsPerMeter, farDistance) {
  const camera = pointShadowCamera(light, view, offset, unitsPerMeter, farDistance);
  return prepareProjectedShadow(light, camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse), camera);
}
