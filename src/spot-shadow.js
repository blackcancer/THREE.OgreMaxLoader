import * as THREE from 'three';
import { check } from './xml.js';
import { targetLightDirection } from './light-direction.js';
import { prepareProjectedShadow } from './plane-optimal-shadow.js';
import { ogreCameraClipScale, setOgreInfinitePerspectiveDepth } from './camera.js';

/**
 * Prepare a detached native spotlight camera with source-derived orientation.
 * XML normal inherits parent orientation, not scale or light-local rotation;
 * application lights without metadata retain their target-driven direction.
 * The source position remains the light's current output-world position.
 * Coverage is 1.2 times the full cone angle, capped at 175 degrees, with a
 * square map. XML lights require an active view: imported near already uses
 * output units, while native near follows world forward scale; far follows
 * source attenuation range converted to output units,
 * independently of XML shadow coverage. Zero range uses OGRE's infinite-depth
 * adjustment instead of Three.js's nonfinite infinity projection. Native lights
 * without a supplied view retain the existing r160 camera/range policy.
 * Native updates operate on a detached shadow/light proxy, never the live
 * camera, target, hook, map or focus. Only world-transform caches may refresh.
 * @param {THREE.SpotLight} light Native or imported spotlight.
 * @param {number} size Planned positive integer square texture dimension.
 * @param {THREE.Camera} [view] Required for XML lights; opt-in source clips for native lights.
 * @param {number} [unitsPerMeter=1] Source units per output-world unit.
 * @returns {THREE.PerspectiveCamera} Detached validated light-relative camera.
 * @throws {OgreMaxError} E_FORMAT for invalid light/direction/projection or missing
 * view; E_RANGE for invalid units, typed clipping values or degenerate interval.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetup.cpp
 * @internal
 */
export function spotShadowCamera(light, size, view, unitsPerMeter = 1) {
  check(light?.isSpotLight && light.shadow?.camera?.isPerspectiveCamera, 'Expected a perspective spotlight shadow', 'E_FORMAT');
  check(Number.isSafeInteger(size) && size > 0 && Number.isFinite(light.angle) && light.angle > 0 && light.angle <= Math.PI / 2,
    'Invalid spotlight shadow size or cone', 'E_FORMAT');
  const position = light.getWorldPosition(new THREE.Vector3());
  const direction = targetLightDirection(light).normalize();
  const target = position.clone().add(direction);
  check([...position, ...target].every(value => Number.isFinite(Math.fround(value))) && target.distanceToSquared(position) > 0,
    'Spotlight shadow transform overflow or collapsed aim', 'E_FORMAT');
  const proxy = Object.create(light);
  proxy.matrixWorld = new THREE.Matrix4().makeTranslation(...position);
  proxy.target = new THREE.Object3D(); proxy.target.matrixWorld.makeTranslation(...target);
  proxy.shadow = light.shadow.clone();
  check(Number.isFinite(unitsPerMeter) && unitsPerMeter > 0, 'Invalid spotlight shadow units', 'E_RANGE');
  let infinite = false;
  if (view !== undefined || Object.hasOwn(light.userData, 'ogreLightDirection')) {
    check(view?.isCamera, 'XML spot shadows require an active camera', 'E_FORMAT');
    view.updateWorldMatrix(true, false);
    const near = view.near * ogreCameraClipScale(view);
    const sourceRange = light.userData.ogreAttenuation?.range;
    check(sourceRange === undefined || (Number.isFinite(sourceRange) && sourceRange >= 0), 'Invalid source spotlight range', 'E_RANGE');
    const range = sourceRange === undefined ? light.distance : sourceRange / unitsPerMeter;
    check(Number.isFinite(range) && range >= 0 && Number.isFinite(view.near) && near > 0 && Number.isFinite(near)
      && Math.fround(near) > 0 && (range === 0 || range > near), 'Invalid spotlight clipping interval', 'E_RANGE');
    proxy.distance = range;
    proxy.shadow.camera.near = near; proxy.shadow.camera.far = range || Infinity;
    infinite = range === 0;
  }
  proxy.shadow.mapSize.set(size, size);
  proxy.shadow.focus = Math.min(1.2, THREE.MathUtils.degToRad(175) / (2 * light.angle));
  proxy.shadow.camera.updateProjectionMatrix();
  proxy.shadow.updateMatrices(proxy);
  const camera = proxy.shadow.camera;
  if (infinite) setOgreInfinitePerspectiveDepth(camera);
  const complete = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  check(complete.elements.every(value => Number.isFinite(Math.fround(value))) && complete.determinant() !== 0,
    'Invalid spotlight shadow projection', 'E_FORMAT');
  return camera;
}

/**
 * Prepare an owned one-view spot controller without changing live state.
 * The shared projected controller protects the camera from subsequent r160
 * target-based updates and restores owned parameters/hooks on setup removal.
 * @param {THREE.SpotLight} light Imported spotlight.
 * @param {number} size Planned square shadow-map size.
 * @param {THREE.Camera} [view] Required active view for XML source clipping.
 * @param {number} [unitsPerMeter=1] Source units per output-world unit.
 * @returns {function():void} Validated commit with planned frame extents.
 * @throws {OgreMaxError} For invalid camera inputs or arithmetic overflow.
 * @internal
 */
export function prepareSpotShadow(light, size, view, unitsPerMeter = 1) {
  const camera = spotShadowCamera(light, size, view, unitsPerMeter);
  return prepareProjectedShadow(light, camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse), camera);
}
