import { ordinaryLens, resliceMirror, installMirrorDepth } from './oblique-projection.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { ogreCameraClipScale, cloneViewCamera } from './camera.js';
import { preserveReflectionView } from './reflection-matrix.js';

/**
 * Evaluate a source PSSM split point without allocating a count-sized array.
 * Endpoints are exact supplied Float32 values. Internal points blend logarithmic
 * and uniform distances using the reader's splitReduction (OGRE lambda). OGRE
 * Real operations are rounded to Float32, including division/power/intermediates.
 * This allows device limits to reject huge legal integer counts before memory
 * allocation. The caller supplies an already validated immutable description.
 * @param {object} policy Source splitCount/near/far/reduction fields.
 * @param {number} index Integer boundary in [0, splitCount].
 * @returns {number} Finite source-unit boundary; arithmetic overflow rejects.
 * @throws {OgreMaxError} E_RANGE for invalid boundary or Float32 overflow.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupPSSM.cpp
 * @internal
 */
export function pssmSplitPoint(policy, index) {
  const n = policy.splitCount, near = policy.splitNearDistance, far = policy.splitFarDistance;
  check(Number.isSafeInteger(index) && index >= 0 && index <= n, 'Invalid PSSM boundary index', 'E_RANGE');
  if (index === 0) return near;
  if (index === n) return far;
  const f = Math.fround, fraction = f(index / n), lambda = policy.splitReduction;
  const log = f(f(lambda * near) * f(Math.pow(f(far / near), fraction)));
  const linear = f(f(1 - lambda) * f(near + f(fraction * f(far - near))));
  const point = f(log + linear);
  check(Number.isFinite(point), 'PSSM split arithmetic overflow', 'E_RANGE');
  return point;
}

/**
 * Create a detached viewing slice for one padded PSSM projection.
 * Borrow the same parent without adding a graph child; clone matrices/TRS and
 * camera fields, preserving native versus source-camera class semantics. The
 * original camera, custom view and graph are not changed. Its X/Y projection
 * footprint is retained while standard near/far depth rows are replaced. This
 * avoids mutating the live view as the reference C++ const-cast implementation
 * does, and keeps independently reflected/source view caches available.
 * XML distances convert to output units, then native forward-scale clipping
 * units. Imported cameras already use output units. Padded internal near must
 * remain positive; nonincreasing rounded boundaries reject rather than install
 * degenerate frusta. Receiver partition bounds are unpadded eye-space distances.
 * @param {THREE.Camera} view Active perspective or orthographic view.
 * @param {object} policy Validated source split policy.
 * @param {number} index Split index in [0, splitCount).
 * @param {number} unitsPerMeter Source-to-world divisor.
 * @returns {{camera:THREE.Camera,near:number,far:number}} Owned slice and partition.
 * @throws {OgreMaxError} E_RANGE for empty/nonpositive intervals or overflow;
 * E_FORMAT for an unsupported view projection.
 * @internal
 */
export function pssmViewSlice(view, policy, index, unitsPerMeter) {
  check(view?.isPerspectiveCamera || view?.isOrthographicCamera, 'PSSM requires a perspective or orthographic view', 'E_FORMAT');
  check(Number.isSafeInteger(index) && index >= 0 && index < policy.splitCount
    && Number.isFinite(unitsPerMeter) && unitsPerMeter > 0, 'Invalid PSSM view-slice inputs', 'E_RANGE');
  view.updateWorldMatrix(true, false);
  const divisor = unitsPerMeter * ogreCameraClipScale(view);
  check(Number.isFinite(divisor) && divisor > 0, 'Invalid PSSM clipping scale', 'E_RANGE');
  const a = pssmSplitPoint(policy, index), b = pssmSplitPoint(policy, index + 1);
  const near = Math.fround(a - (index > 0 ? policy.splitPadding : 0)) / divisor;
  const far = Math.fround(b + (index < policy.splitCount - 1 ? policy.splitPadding : 0)) / divisor;
  check(a < b && near > 0 && far > near && [near, far].every(v => Number.isFinite(Math.fround(v))), 'Invalid padded PSSM interval', 'E_RANGE');
  const camera = cloneViewCamera(view);
  preserveReflectionView(view, camera);
  camera.parent = view.parent;
  camera.near = near; camera.far = far;
  camera.projectionMatrix.copy(ordinaryLens(view));
  const e = camera.projectionMatrix.elements;
  if (camera.isPerspectiveCamera) {
    e[10] = -(far + near) / (far - near); e[14] = -2 * far * near / (far - near);
  } else {
    e[10] = -2 / (far - near); e[14] = -(far + near) / (far - near);
  }
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  installMirrorDepth(camera, resliceMirror(view, camera.projectionMatrix, true));
  camera.updateWorldMatrix(true, false);
  check(camera.projectionMatrix.elements.every(Number.isFinite), 'PSSM projection overflow', 'E_RANGE');
  return { camera, near: a / divisor, far: b / divisor };
}
