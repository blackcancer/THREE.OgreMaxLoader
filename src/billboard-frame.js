import * as THREE from 'three';
import { check } from './xml.js';
import { ogreWorldOrientation, ogreWorldPosition, ogreWorldScale, ogreCameraWorldOrientation, ogreCameraWorldPosition } from './camera.js';

/**
 * Convert the current camera into an OgreMax billboard set's source frame.
 * Orientation conversion excludes scale; position conversion divides by derived
 * scale after inverse rotation. A source camera's raw quaternion/eye are not
 * reconstructed from its inverse-view carrier, including reflected cameras.
 * Inputs must have current parents. Neither graph nor camera is changed.
 * @param {THREE.Group} set - Billboard transform owner.
 * @param {THREE.Camera} camera - Current ordinary or RTT view.
 * @returns {{orientation:THREE.Quaternion,position:THREE.Vector3,direction:THREE.Vector3}} Independent local camera values.
 * @throws {OgreMaxError} E_RUNTIME for singular scale or nonfinite GPU-frame values.
 * @internal
 */
export function billboardCameraFrame(set, camera) {
  check(set?.isObject3D && camera?.isCamera, 'Invalid billboard camera frame', 'E_RUNTIME');
  const inverse = ogreWorldOrientation(set).invert(), scale = ogreWorldScale(set);
  check([...scale].every(value => Number.isFinite(value) && value !== 0), 'Singular billboard parent scale', 'E_RUNTIME');
  const orientation = inverse.clone().multiply(ogreCameraWorldOrientation(camera));
  const position = ogreCameraWorldPosition(camera).sub(ogreWorldPosition(set)).applyQuaternion(inverse).divide(scale);
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  check([...orientation, ...position, ...direction].every(value => Number.isFinite(Math.fround(value))),
    'Billboard camera frame overflows Float32', 'E_RUNTIME');
  return { orientation, position, direction };
}

/**
 * Reproduce BillboardSet::genBillboardAxes, including its selective normalization.
 * Point/nonaccurate uses raw camera X/Y; accurate point normalizes only X and
 * camera-to-pivot direction. Oriented Y retains direction magnitude. Common
 * perpendicular crosses retain both magnitudes; self perpendicular normalizes
 * only X. Parallel dynamic facing collapses rather than inventing another axis.
 * @param {{type:string,direction:THREE.Vector3,up:THREE.Vector3,accurate:boolean}} definition - Retained source fields.
 * @param {{orientation:THREE.Quaternion,position:THREE.Vector3,direction:THREE.Vector3}} frame - Source camera frame.
 * @param {THREE.Vector3} position - Billboard pivot in set-local coordinates.
 * @returns {{x:THREE.Vector3,y:THREE.Vector3}} Independent source vertex axes.
 * @throws {OgreMaxError} E_RUNTIME for overflowing derived axes.
 * @internal
 */
export function billboardAxes(definition, frame, position) {
  const { type, direction, up, accurate } = definition;
  const facing = accurate && !type.startsWith('perpendicular')
    ? position.clone().sub(frame.position).normalize() : frame.direction;
  let x, y;
  if (type === 'point') {
    y = new THREE.Vector3(0, 1, 0).applyQuaternion(frame.orientation);
    if (accurate) { x = new THREE.Vector3().crossVectors(facing, y).normalize(); y = new THREE.Vector3().crossVectors(x, facing); }
    else x = new THREE.Vector3(1, 0, 0).applyQuaternion(frame.orientation);
  } else if (type.startsWith('oriented')) {
    y = direction.clone(); x = new THREE.Vector3().crossVectors(facing, y).normalize();
  } else {
    x = new THREE.Vector3().crossVectors(up, direction);
    if (type === 'perpendicularself') x.normalize();
    y = new THREE.Vector3().crossVectors(direction, x);
  }
  check([...x, ...y].every(value => Number.isFinite(Math.fround(value))), 'Billboard axes overflow Float32', 'E_RUNTIME');
  return { x, y };
}

/**
 * Rotate source vertex offsets rigidly about the negative quad normal, as
 * genQuadVertices derives it from its diagonals. A basis-times-Z-rotation is
 * different for skewed/nonunit axes. A collapsed quad remains collapsed.
 * The third column is a native normal carrier, not an invented source vertex.
 * @param {{x:THREE.Vector3,y:THREE.Vector3}} axes - Owned source axes.
 * @param {number} angle - Source billboard spin in radians; zero for UV rotation.
 * @returns {THREE.Matrix4} Owned local vertex basis.
 * @throws {OgreMaxError} E_RUNTIME for nonfinite final basis.
 * @internal
 */
export function billboardVertexBasis({ x, y }, angle) {
  const normal = new THREE.Vector3().crossVectors(x, y).normalize();
  if (angle && normal.lengthSq() > 0) {
    const spin = new THREE.Quaternion().setFromAxisAngle(normal.clone().negate(), angle);
    x.applyQuaternion(spin); y.applyQuaternion(spin);
  }
  const basis = new THREE.Matrix4().makeBasis(x, y, normal);
  check(basis.elements.every(value => Number.isFinite(Math.fround(value))), 'Billboard vertex basis overflows Float32', 'E_RUNTIME');
  return basis;
}

/** Source facing operations retained independently of application callbacks. */
const facing = new WeakMap();

/**
 * Remember the imported facing calculation before application hooks can replace it.
 * @param {THREE.Mesh} quad - Imported billboard.
 * @param {Function} orient - Internal Three.js pre-render callback.
 * @returns {void}
 * @internal
 */
export function registerBillboardFacing(quad, orient) {
  facing.set(quad, orient);
}

/**
 * Align a separate shadow receiver draw even when its primary material is hidden.
 * Preserve the primary matrix across nested draws and orientation failures.
 * @param {THREE.Mesh} quad - Candidate primary drawable.
 * @param {THREE.Mesh} overlay - Owned receiver child.
 * @returns {void}
 * @internal
 */
export function alignBillboardReceiver(quad, overlay) {
  const orient = facing.get(quad);
  if (!orient) return;
  overlay.onBeforeRender = (renderer, scene, camera) => {
    const saved = quad.matrixWorld.clone();
    try {
      orient(renderer, scene, camera);
      overlay.matrixWorld.copy(quad.matrixWorld);
    } finally { quad.matrixWorld.copy(saved); }
  };
}

/**
 * Face each native r160 shadow camera at submission. WebGLShadowMap calculates
 * model-view before the shadow hook and skips the ordinary pre-render hook.
 * Read the committed view pose without updating a controlled shadow camera.
 * Keep borrowed callbacks and all three matrices intact on nested draws/errors.
 * @param {THREE.WebGLRenderer} renderer - Current native device.
 * @param {Function} draw - Synchronous atlas render.
 * @returns {*} Result of the atlas render.
 * @internal
 */
export function withBillboardCasters(renderer, draw) {
  const original = renderer.renderBufferDirect;
  if (typeof original !== 'function') return draw();
  renderer.renderBufferDirect = function(camera, scene, geometry, material, object, group) {
    const orient = scene === null && facing.get(object);
    if (!orient) return original.apply(this, arguments);
    const world = object.matrixWorld.clone(), view = object.modelViewMatrix.clone(), normal = object.normalMatrix.clone();
    const pose = new THREE.Camera();
    camera.matrixWorld.decompose(pose.position, pose.quaternion, pose.scale);
    pose.updateMatrixWorld();
    try {
      orient(renderer, scene, pose);
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      return original.apply(this, arguments);
    } finally {
      object.matrixWorld.copy(world);
      object.modelViewMatrix.copy(view);
      object.normalMatrix.copy(normal);
    }
  };
  try { return draw(); } finally { renderer.renderBufferDirect = original; }
}
