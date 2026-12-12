import { check } from './xml.js';
import { findOgreObject } from './object-names.js';
import { ogreWorldOrientation, ogreWorldPosition } from './camera.js';
import { assertResourceAlive } from './resource-lifecycle.js';

const detached = new WeakMap();
const receivers = new WeakMap();

/**
 * Validate source or derived coefficients before they can change a camera.
 * Keep raw normal magnitudes for OgreMax reflection matrices. Reject a normal
 * that would vanish on conversion to single precision.
 * @param {THREE.Plane} plane - Local or world equation.
 * @param {string} label - Diagnostic identifying its consumer.
 * @returns {THREE.Plane} Same equation, never normalized or cloned.
 * @throws {OgreMaxError} E_FORMAT for invalid or non-representable coefficients.
 * @internal
 */
export function checkedPlane(plane, label) {
  check(plane?.isPlane && typeof plane.clone === 'function' && plane.normal?.isVector3 && typeof plane.normal.toArray === 'function' &&
    [...plane.normal.toArray(), plane.constant].every(n => Number.isFinite(n) && Number.isFinite(Math.fround(n))) &&
    plane.normal.toArray().some(n => Math.fround(n) !== 0), label);
  return plane;
}

/**
 * Place a detached source equation in the scene coordinate frame. A unit
 * normal is required by Plane.applyMatrix4. Restore the original magnitude
 * afterwards, including the same factor on the constant.
 * @param {THREE.Plane} source - Borrowed source equation.
 * @param {THREE.Object3D} frame - Current scene or conversion frame.
 * @returns {THREE.Plane} Independent world equation.
 * @throws {OgreMaxError} E_FORMAT on a singular frame or invalid plane.
 * @internal
 */
export function scenePlane(source, frame) {
  const plane = checkedPlane(source, 'Invalid scene plane').clone();
  const magnitude = plane.normal.length();
  const determinant = frame.matrixWorld.determinant();
  check(Number.isFinite(determinant) && determinant !== 0, 'Singular scene plane coordinate frame');
  plane.normalize().applyMatrix4(frame.matrixWorld);
  plane.normal.multiplyScalar(magnitude);
  plane.constant *= magnitude;
  return checkedPlane(plane, 'Invalid derived scene plane');
}

/**
 * Derive a movable reflection equation as OGRE MovablePlane does. Convert
 * the local constant to output units exactly once before subtracting the
 * translated origin. Node scale affects position but never the local offset.
 * @param {THREE.Object3D} reference - Object holding the live source plane.
 * @param {number} unitScale - Output distance per XML unit.
 * @returns {THREE.Plane} Detached world coefficients.
 * @throws {OgreMaxError} E_FORMAT for malformed input or derived overflow.
 * @internal
 */
export function movableWorldPlane(reference, unitScale) {
  const plane = checkedPlane(reference.userData.ogrePlane, 'Invalid movable reflection plane').clone();
  plane.normal.applyQuaternion(ogreWorldOrientation(reference));
  plane.constant = plane.constant * unitScale - plane.normal.dot(ogreWorldPosition(reference));
  return checkedPlane(plane, 'Invalid derived movable reflection plane');
}

/**
 * Bind runtime-only detached equations without adding graph children.
 * @param {THREE.Scene} scene - Scene owning the render textures.
 * @param {Map<string, THREE.Plane>} planes - First equation per source name.
 * @returns {Function} Release this registration without affecting later bindings.
 * @internal
 */
export function bindDetachedPlanes(scene, planes) {
  detached.set(scene, planes);
  return () => { if (detached.get(scene) === planes) detached.delete(scene); };
}

/**
 * Return the live source equation by the exact XML renderObjectName or
 * plane name. A movable plane holds its local equation on userData.ogrePlane.
 * A detached equation is shared by all targets bound to that name until
 * render texture disposal. Mutate its normal or constant in source units
 * before the next update. Clone the result to edit an independent copy.
 * @param {THREE.Scene} scene - Loaded scene.
 * @param {string} name - Exact base name without the OGRE internal suffix.
 * @returns {THREE.Plane|undefined} Borrowed source equation, absent if unknown.
 * @throws {OgreMaxError} E_FORMAT for invalid or ambiguous names,
 * E_RUNTIME after the scene has been unloaded.
 */
export function getOgreMovablePlane(scene, name) {
  check(scene?.isScene && typeof name === 'string', 'Expected a scene and plane name');
  assertResourceAlive(scene);
  const object = findOgreObject(scene, name, 'movable', false);
  return object?.userData.ogrePlane ?? detached.get(scene)?.get(name);
}

/**
 * Associate a receiver equation with its configuration rather than the scene.
 * A later shadow block can replace or roll back the configuration atomically.
 * @param {Function} configure - Installed shadow controller.
 * @param {THREE.Plane} plane - Mutable XML receiver equation.
 * @returns {void}
 * @internal
 */
export function bindOptimalPlane(configure, plane) {
  receivers.set(configure, plane);
}

/**
 * Retrieve the active plane-optimal shadow receiver in source coordinates.
 * Edit the borrowed equation before configuring the next view. The camera
 * reads it afresh, including the scene transform and import conversion.
 * @param {THREE.Scene} scene - Loaded scene.
 * @returns {THREE.Plane|undefined} Live source plane for the active setup.
 * @throws {OgreMaxError} E_FORMAT for a non-scene, E_RUNTIME after unload.
 */
export function getOgreShadowOptimalPlane(scene) {
  check(scene?.isScene, 'Expected a scene for shadow plane lookup');
  assertResourceAlive(scene);
  return receivers.get(scene.userData.configureOgreShadows);
}
