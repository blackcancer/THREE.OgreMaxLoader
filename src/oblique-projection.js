import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Private snapshot for a single prepared reflection or cascade.
 * @typedef {object} OgreMirrorDepth
 * @property {THREE.Matrix4} lens Original perspective lens.
 * @property {THREE.Plane} plane World equation before view transformation.
 * @property {THREE.Matrix4} projection Lens with oblique clip depth.
 * @internal
 */
const mirrors = new WeakMap();

/**
 * Read the ordinary lens before a mirror replaced its depth row. The result
 * is borrowed and must be cloned before editing the near or far distance.
 * @param {THREE.Camera} camera - Ordinary or private reflected view.
 * @returns {THREE.Matrix4} Unmodified lens for the current capture.
 * @internal
 */
export function ordinaryLens(camera) {
  return mirrors.get(camera)?.lens ?? camera.projectionMatrix;
}

/**
 * Move the perspective near boundary onto the mirror using the opposite
 * far corner. Transform the plane as a covector using the actual inverse
 * view, which can differ from the shader eye for a nonunit raw reflection.
 * @param {THREE.Matrix4} lens - Ordinary WebGL perspective matrix.
 * @param {THREE.Matrix4} world - Inverse of the raw reflected view.
 * @param {THREE.Plane} plane - Current world-space mirror equation.
 * @param {boolean} [cascade=false] - Keep an ordinary shadow fitting volume
 * when the mirror excludes the entire slice, including the opposite corner.
 * @returns {OgreMirrorDepth|undefined} Detached lens and depth projection.
 * @throws {OgreMaxError} E_FORMAT for incompatible lenses or E_RANGE for singular depth mappings.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreFrustum.cpp#L463-L500
 * @internal
 */
export function mirrorDepth(lens, world, plane, cascade = false) {
  const e = lens.elements;
  check(e[2] === 0 && e[6] === 0 && e[3] === 0 && e[7] === 0 && e[11] === -1 && e[15] === 0
    && lens.determinant() !== 0, 'Mirror requires an ordinary WebGL perspective lens');
  const { x, y, z } = plane.normal;
  const p = new THREE.Vector4(x, y, z, plane.constant).applyMatrix4(world.clone().transpose());
  const corner = new THREE.Vector4(Math.sign(p.x), Math.sign(p.y), 1, 1).applyMatrix4(lens.clone().invert());
  const divisor = p.dot(corner);
  const tolerance = Number.EPSILON * p.length() * corner.length();
  // A cascade ending at or before the mirror has no visible receivers.
  // Its atlas slot must still exist. Avoid an inverted or singular frustum.
  if (cascade && p.w < 0 && divisor <= tolerance) return;
  check(Number.isFinite(divisor) && Math.abs(divisor) > tolerance,
    'Mirror intersects the opposite clip corner', 'E_RANGE');
  p.multiplyScalar(2 / divisor);
  const projection = lens.clone();
  const row = projection.elements;
  row[2] = p.x; row[6] = p.y; row[10] = p.z + 1; row[14] = p.w;
  const gpu = new THREE.Matrix4().fromArray(row.map(Math.fround));
  check(gpu.elements.every(Number.isFinite) && gpu.determinant() !== 0
    && projection.clone().invert().elements.every(value => Number.isFinite(Math.fround(value))),
  'Singular or overflowing mirror depth projection', 'E_RANGE');
  return { lens: lens.clone(), plane: plane.clone(), projection };
}

/**
 * Bind a prepared mirror lens to a reusable camera or discard stale state
 * when a new capture uses ordinary depth.
 * @param {THREE.Camera} camera - Owned target with the ordinary lens installed.
 * @param {OgreMirrorDepth} [depth] - Validated projection.
 * @returns {void}
 * @internal
 */
export function installMirrorDepth(camera, depth) {
  if (!depth) { mirrors.delete(camera); return; }
  mirrors.set(camera, depth);
  camera.projectionMatrix.copy(depth.projection);
  camera.projectionMatrixInverse.copy(depth.projection).invert();
}

/**
 * Recalculate mirror depth after changing the ordinary lens for a cascade
 * or infinite stencil pass. The source camera is read only.
 * @param {THREE.Camera} source - Current view carrying the mirror equation.
 * @param {THREE.Matrix4} lens - Replacement ordinary projection.
 * @param {boolean} [cascade=false] - Allow an empty receiver interval.
 * @returns {OgreMirrorDepth|undefined} New mapping for a mirror only.
 * @internal
 */
export function resliceMirror(source, lens, cascade = false) {
  const depth = mirrors.get(source);
  if (depth) return mirrorDepth(lens, source.matrixWorldInverse.clone().invert(), depth.plane, cascade);
}
