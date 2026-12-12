import * as THREE from 'three';
import { check } from './xml.js';
import { ogreDirectionRotation } from './direction-rotation.js';
import { syncViewLOD, OgrePerspectiveCamera, OgreOrthographicCamera, ogreCameraWorldOrientation } from './camera.js';

import { installMirrorDepth, mirrorDepth } from './oblique-projection.js';

const realEyes = new WeakMap();

/**
 * Read the unreflected source eye required by the OGRE far-zero light wedges.
 * Ordinary view inverses still supply their effective eye. Reflection setup
 * retains the eye from before its reflection matrix was applied.
 * @param {THREE.Camera} camera - Active ordinary or prepared mirror camera.
 * @param {THREE.Matrix4} inverseView - Its already computed inverse view.
 * @returns {THREE.Vector3} Detached world-space eye.
 * @internal
 */
export function stencilWedgeEye(camera, inverseView) {
  return realEyes.get(camera)?.clone() ?? new THREE.Vector3().setFromMatrixPosition(inverseView);
}

/**
 * Recognize an owned OGRE reflection carrier for the source winding rule.
 * @param {THREE.Camera} camera - Active view.
 * @returns {boolean} Whether the reflection setup prepared this camera.
 * @internal
 */
export function isOgreReflectionCamera(camera) { return realEyes.has(camera); }

/**
 * Build pinned OGRE Math::buildReflectionMatrix from raw plane coefficients.
 * No normalization is performed: R = I - 2 n n^T, translation = -2 d n.
 * A nonunit normal therefore yields a non-rigid, sometimes singular transform.
 * This differs deliberately from a normalized geometric mirror operation.
 * @param {THREE.Plane} plane - Nonzero finite float32-compatible raw equation.
 * @returns {THREE.Matrix4} Independent raw affine matrix.
 * @throws {OgreMaxError} E_FORMAT for malformed, zero or overflowing coefficients.
 */
export function ogreReflectionMatrix(plane) {
  check(plane?.isPlane && plane.normal?.isVector3 && plane.normal.toArray().every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value))) &&
    plane.normal.lengthSq() > 0 && Number.isFinite(plane.constant) && Number.isFinite(Math.fround(plane.constant)), 'Invalid raw reflection plane');
  const { x, y, z } = plane.normal, d = plane.constant;
  const matrix = new THREE.Matrix4().set(
    1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * d * x,
    -2 * y * x, 1 - 2 * y * y, -2 * y * z, -2 * d * y,
    -2 * z * x, -2 * z * y, 1 - 2 * z * z, -2 * d * z,
    0, 0, 0, 1);
  check(matrix.elements.every(value => Number.isFinite(Math.fround(value))), 'Raw reflection matrix overflows float32');
  return matrix;
}

/**
 * Prepare an immutable-by-input raw OGRE reflection view for renderer integration.
 * OGRE composes source view × raw reflection; a rigid lookAt camera cannot retain
 * the resulting nonunit scale/shear. Texture projection uses the usual clip-to-UV
 * bias after the selected depth projection. The source eye is transformed by
 * R as OGRE Camera does; it can differ from the translation of inverse(view × R).
 * Consumers must preserve this distinction for lighting, view and culling.
 * This preparation alone does not install camera hooks or flip face winding.
 * @param {THREE.Matrix4} sourceView - Updated scale-free source camera view.
 * @param {THREE.Matrix4} sourceProjection - Source perspective/orthographic projection.
 * @param {THREE.Plane} plane - Raw world-space reflection coefficients.
 * @param {boolean} [oblique=false] - Replace perspective near depth with the mirror.
 * @throws {OgreMaxError} E_RANGE for a degenerate oblique lens.
 * @returns {{depth:(OgreMirrorDepth|undefined), reflection: THREE.Matrix4, view: THREE.Matrix4, world: THREE.Matrix4,
 * textureProjection: THREE.Matrix4, sourceEye: THREE.Vector3, clippingPlane: THREE.Plane}}
 * Independent matrices, source-derived eye and normalized clipping equation.
 * @throws {OgreMaxError} E_FORMAT for invalid matrices, singular view or GPU overflow.
 */
export function prepareOgreReflection(sourceView, sourceProjection, plane, oblique = false) {
  for (const matrix of [sourceView, sourceProjection]) {
    check(matrix?.isMatrix4 && matrix.elements.every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value))), 'Invalid reflection camera matrix');
  }
  const reflection = ogreReflectionMatrix(plane);
  const view = sourceView.clone().multiply(reflection);
  check(view.elements.every(value => Number.isFinite(Math.fround(value))), 'Reflection view overflows float32');
  const determinant = view.determinant();
  check(Number.isFinite(determinant) && determinant !== 0, 'Singular reflection view');
  const world = view.clone().invert();
  check(world.elements.every(value => Number.isFinite(Math.fround(value))), 'Reflection inverse overflows float32');
  const depth = oblique ? mirrorDepth(sourceProjection, world, plane) : undefined;
  const textureProjection = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(depth?.projection ?? sourceProjection).multiply(view);
  check(textureProjection.elements.every(value => Number.isFinite(Math.fround(value))), 'Reflection texture projection overflows float32');
  const sourceEye = new THREE.Vector3().setFromMatrixPosition(sourceView.clone().invert()).applyMatrix4(reflection);
  check(sourceEye.toArray().every(value => Number.isFinite(Math.fround(value))), 'Reflection source eye overflows float32');
  return { depth, reflection, view, world, textureProjection, sourceEye, clippingPlane: plane.clone().normalize() };
}

/**
 * Retain a detached reflection camera's explicit matrices on native update calls.
 * Its world translation is the OGRE source eye for Three.js cameraPosition;
 * matrixWorldInverse is independently the raw reflected view, not recomputed
 * from this eye carrier. Only loader-owned, childless cameras use this hook.
 * @this {THREE.Camera}
 * @returns {void}
 */
function updateReflectionWorld() {
  this.matrixWorld.copy(this.matrix);
  this.matrixWorldNeedsUpdate = false;
}

/**
 * Preserve a prepared reflected view when cloning a camera for a shadow slice.
 * The native clone copied both matrices and the update flags. Restore the
 * reflection update methods so subsequent view refreshes keep the raw inverse
 * view alongside its independent eye/orientation carrier.
 * @param {THREE.Camera} source - Current viewing camera.
 * @param {THREE.Camera} clone - Detached camera cloned from source.
 * @returns {void}
 * @internal
 */
export function preserveReflectionView(source, clone) {
  if (source.updateWorldMatrix !== updateReflectionWorld) return;
  realEyes.set(clone, realEyes.get(source).clone());
  clone.updateMatrixWorld = updateReflectionWorld;
  clone.updateWorldMatrix = updateReflectionWorld;
}

/**
 * Install a prepared raw view on a private, detached reflection-camera clone.
 * In Three.js r160, cameraPosition is read from matrixWorld translation, whereas
 * viewMatrix is read from matrixWorldInverse. These are intentionally separate
 * for OGRE nonunit reflection. The linear world part carries OGRE's separate
 * derived orientation: rotate source forward toward its raw reflected direction,
 * using source world up as the antiparallel fallback, then compose with source
 * orientation, without normalizing its magnitude. Imported source cameras keep
 * their raw local orientation after parent composition rather than decomposing
 * their inverse view. A vertical source may yield a non-rigid or even singular
 * eye/orientation carrier; this is distinct from the invertible raw view.
 * Native application cameras retain their existing normalized derived carrier.
 * The singular carrier is supported by the qualified ordinary shader path;
 * consumers requiring its inverse need separate qualification. The view remains
 * authoritative for projection, clipping and draw placement.
 * Updates cannot recompose TRS or invert the eye carrier over the prepared view.
 * Source projection, clipping distances and viewport layers are copied per frame.
 * The source and prepared records are never modified. Borrowed/attached cameras
 * must not be passed: hooks remain installed for this clone's whole lifetime.
 * @param {THREE.Camera} source - Updated source perspective/orthographic camera.
 * @param {THREE.Camera} target - Owned childless clone with no parent.
 * @param {object} prepared - Result of prepareOgreReflection for this source view.
 * @returns {THREE.Camera} Target with immutable-by-update raw view and source eye.
 * @throws {OgreMaxError} E_FORMAT for a borrowed, attached or non-camera target.
 */
export function applyOgreReflectionCamera(source, target, prepared) {
  check(target?.isCamera && target !== source && target.parent === null && target.children.length === 0,
    'Reflection camera must be an owned detached childless clone');
  const orientation = ogreCameraWorldOrientation(source);
  realEyes.set(target, stencilWedgeEye(source, source.matrixWorldInverse.clone().invert()));
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const reflectedDirection = direction.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(prepared.reflection));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
  const derivedOrientation = ogreDirectionRotation(direction, reflectedDirection, up).multiply(orientation);
  if (!(source instanceof OgrePerspectiveCamera || source instanceof OgreOrthographicCamera)) derivedOrientation.normalize();
  target.position.copy(prepared.sourceEye);
  target.quaternion.copy(derivedOrientation);
  target.scale.set(1, 1, 1);
  target.matrix.compose(prepared.sourceEye, derivedOrientation, target.scale);
  target.matrixWorld.copy(target.matrix);
  target.matrixWorldInverse.copy(prepared.view);
  target.matrixAutoUpdate = false;
  target.matrixWorldAutoUpdate = false;
  target.matrixWorldNeedsUpdate = false;
  target.updateMatrixWorld = updateReflectionWorld;
  target.updateWorldMatrix = updateReflectionWorld;
  target.near = source.near; target.far = source.far;
  target.layers.mask = source.layers.mask;
  target.projectionMatrix.copy(source.projectionMatrix);
  target.projectionMatrixInverse.copy(source.projectionMatrixInverse);
  installMirrorDepth(target, prepared.depth);
  syncViewLOD(source, target);
  target.userData.ogreQueryCameraFarZero = source.userData.ogreQueryCameraFarZero ?? null;
  return target;
}
