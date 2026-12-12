import * as THREE from 'three';
import { check } from './xml.js';
import { syncViewLOD, OgrePerspectiveCamera, ogreCameraWorldPosition, ogreWorldOrientation, ogreWorldPosition, setOgreInfinitePerspectiveDepth } from './camera.js';

// OgreMaxScene::CUBE_FACE_CAMERA_ORIENTATIONS, in Three.js XYZW order.
// The storage rig has its own WebGL face order and image conventions.
const h = Math.SQRT1_2;
const orientations = [[0, -h, 0, h], [0, -h, 0, -h], [h, 0, 0, h],
  [-h, 0, 0, h], [0, 0, 0, 1], [0, -1, 0, 0]].map(q => new THREE.Quaternion(...q));

/**
 * Synchronize a cube and its independently addressable source cameras.
 * Orthographic zero near requires a positive perspective substitute. Recover
 * infinite far only while the original orthographic placeholder is intact.
 * @param {object} entry - Bound cube and its six detached named views.
 * @param {THREE.Camera|null|undefined} source - Current clip and fallback eye source.
 * @param {THREE.Object3D} frame - Source axes and origin after import conversion.
 * @returns {void}
 * @throws {OgreMaxError} E_RANGE for unrepresentable depth or pose.
 */
function synchronize(entry, source, frame) {
  const far = source?.isOrthographicCamera && source.userData.ogreQueryCameraFarZero === source.far
    ? Infinity : source?.far ?? 10000;
  const near = source?.near === 0 && source.isOrthographicCamera ? Math.min(far / 2, 0.1) : source?.near ?? 0.1;
  check(Math.fround(near) > 0 && Number.isFinite(Math.fround(1 / (2 * near))) &&
    Number.isFinite(Math.fround(2 * near)) && (far === Infinity ||
    (Number.isFinite(Math.fround(far)) && Math.fround(far) > Math.fround(near) &&
    Number.isFinite(Math.fround(2 * far * near / (far - near))))), 'Invalid cubemap camera clipping interval', 'E_RANGE');
  const eye = entry.reference ? ogreWorldPosition(entry.reference)
    : source ? ogreCameraWorldPosition(source) : ogreWorldPosition(frame);
  const rotation = ogreWorldOrientation(frame);
  check(rotation.lengthSq() > 0 && [...eye.toArray(), ...rotation.toArray()].every(n => Number.isFinite(Math.fround(n))),
    'Invalid cubemap camera transform', 'E_RANGE');
  rotation.normalize();
  entry.cubeCamera.position.copy(eye);
  for (const face of [...entry.cubeCamera.children, ...entry.sourceFaces]) {
    syncViewLOD(source, face, true);
    if (face.near === near && face.far === far) continue;
    face.near = near;
    face.far = far === Infinity ? near * 2 : far;
    face.updateProjectionMatrix();
    if (far === Infinity) {
      face.far = far;
      setOgreInfinitePerspectiveDepth(face);
    }
  }
  entry.sourceFaces.forEach((face, index) => {
    face.position.copy(eye);
    face.quaternion.copy(rotation).multiply(orientations[index]);
    face.updateMatrixWorld(true);
  });
}

/** Scene-local XML camera namespace and ordered cube dependencies. */
export class CubeViews {
  /**
   * @param {THREE.Object3D} frame - Imported coordinate frame.
   */
  constructor(frame) {
    this.frame = frame;
    this.names = new Map();
    this.owners = new Map();
    this.counter = 0;
  }

  /**
   * Create detached views after resolving earlier XML camera references.
   * Duplicate generated names remain usable for storage but reject lookup.
   * @param {object} entry - Cube entry with its native storage camera.
   * @returns {void}
   * @throws {OgreMaxError} For invalid camera settings.
   */
  add(entry) {
    entry.sourceFaces = orientations.map((_, index) => {
      const prefix = entry.camera ? `${entry.camera.name}_CubeFaceCamera` : `CubeFaceCamera${this.counter++}_`;
      const face = new OgrePerspectiveCamera(90, 1, 0.1, 10000);
      face.name = prefix + index;
      this.names.set(face.name, this.names.has(face.name) ? null : face);
      this.owners.set(face, entry);
      return face;
    });
    synchronize(entry, entry.camera, this.frame);
  }

  /**
   * Refresh ancestors before consumers without drawing disabled targets.
   * Walk each dependency once, including explicit fallback views that can
   * introduce a cycle unavailable to ordered XML references.
   * @param {Array<object>} selected - Target and resolved camera pairs.
   * @param {THREE.Camera} [view] - Explicit fallback for anonymous cubes.
   * @returns {void}
   * @throws {OgreMaxError} For cyclic references or invalid camera settings.
   */
  refresh(selected, view) {
    const done = new Set();
    for (const { entry, camera } of selected) {
      let owner = entry.cubeCamera ? entry : this.owners.get(camera);
      const path = new Set();
      while (owner && !done.has(owner)) {
        check(!path.has(owner), 'Cyclic cubemap camera reference');
        path.add(owner);
        owner = this.owners.get(owner.camera ?? view);
      }
      for (const cube of [...path].reverse()) {
        synchronize(cube, cube.camera ?? view, this.frame);
        done.add(cube);
      }
    }
  }
}
