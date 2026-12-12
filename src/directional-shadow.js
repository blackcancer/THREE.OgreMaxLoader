import * as THREE from 'three';
import { check } from './xml.js';
import { targetLightDirection } from './light-direction.js';
import { ogreCameraClipScale, ogreCameraWorldDirection, ogreCameraWorldPosition } from './camera.js';

const updates = new WeakMap();

/**
 * Fit the default OGRE directional shadow camera to the active view.
 * The default shadow distance is 300 times the view near plane; the window is
 * twice that distance. The light camera is extruded 10000 source units and its
 * position truncated to whole texels in light space to suppress view jitter.
 * Light transforms remain untouched: native shadow matrices use a proxy light.
 * Imported XML aims along the parent-rotated source normal, excluding parent
 * scale and light-local rotation. Native lights retain target-driven direction.
 * Source view eye and raw quaternion direction are independent of its inverse
 * view; imported clipping units are not rescaled by a nonunit camera carrier.
 * @param {THREE.DirectionalLight} light Source directional light.
 * @param {THREE.Camera} view Active view with a positive near clipping distance.
 * @param {number} offset Forward offset as a fraction of shadow distance.
 * @param {number} [unitsPerMeter=1] Source units per output unit. The view near
 * distance uses imported output units or native forward-axis scale; only OGRE's
 * fixed extrusion additionally uses this source-unit conversion factor.
 * @param {number} [farDistance=0] XML shadow coverage distance in source units;
 * zero selects the default 300-times-near coverage rather than a zero window.
 * @returns {void}
 * @throws {OgreMaxError} Invalid near distance, direction or transform overflow.
 */
export function directionalShadow(light, view, offset, unitsPerMeter, farDistance) {
  prepareDirectionalShadow(light, view, offset, unitsPerMeter, farDistance)();
}

/**
 * Validate and prepare a directional projection without changing shadow state.
 * World transform caches may be refreshed during calculation. Call the returned
 * closure only after every light in a configuration has passed validation.
 * @param {THREE.DirectionalLight} light Target light.
 * @param {THREE.Camera} view Active camera.
 * @param {number} offset Fractional forward offset.
 * @param {number} [unitsPerMeter=1] Source-unit conversion.
 * @param {number} [farDistance=0] Source coverage distance; zero is automatic.
 * @param {number} [mapSize=light.shadow.mapSize.x] Planned texture width.
 * @returns {function():void} Commit the validated projection and native hook.
 * @throws {OgreMaxError} Invalid projection inputs or arithmetic overflow.
 */
export function prepareDirectionalShadow(light, view, offset, unitsPerMeter = 1, farDistance = 0, mapSize = light.shadow.mapSize.x) {
  check(Number.isFinite(unitsPerMeter) && unitsPerMeter > 0, 'Invalid directional shadow unit conversion');
  check(Number.isFinite(farDistance) && farDistance >= 0, 'Invalid shadow far distance');
  view.updateWorldMatrix(true, false);
  const forwardScale = ogreCameraClipScale(view);
  const near = view.near * forwardScale;
  const distance = farDistance > 0 ? farDistance / unitsPerMeter : near * 300;
  check(near > 0 && Number.isFinite(near), 'Directional shadows require a positive view near plane');
  const target = ogreCameraWorldPosition(view).addScaledVector(ogreCameraWorldDirection(view), distance * offset);
  const backwards = targetLightDirection(light).normalize().negate();
  const up = Math.abs(backwards.y) >= 1 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const rotation = new THREE.Matrix4().lookAt(backwards, new THREE.Vector3(), up);
  const position = target.addScaledVector(backwards, 10000 / unitsPerMeter).applyMatrix4(rotation.clone().transpose());
  const texel = distance * 2 / mapSize;
  position.x -= position.x % texel;
  position.y -= position.y % texel;
  position.applyMatrix4(rotation);
  const far = near * 200001; // OGRE's orthographic far=0 depth approximation.
  check([...position, distance, far].every(value => Number.isFinite(Math.fround(value))), 'Directional shadow transform overflow');
  const proxy = Object.create(light);
  proxy.matrixWorld = new THREE.Matrix4().makeTranslation(...position);
  proxy.target = new THREE.Object3D();
  proxy.target.matrixWorld.makeTranslation(...position.clone().sub(backwards));
  return () => {
    const shadow = light.shadow, camera = shadow.camera;
    camera.left = camera.bottom = -distance;
    camera.right = camera.top = distance;
    camera.near = near; camera.far = far; camera.up.copy(up);
    camera.updateProjectionMatrix();
    if (!updates.has(shadow)) updates.set(shadow, shadow.updateMatrices);
    const original = updates.get(shadow);
    shadow.updateMatrices = function () { original.call(this, proxy); };
  };
}
