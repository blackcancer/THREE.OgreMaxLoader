import { ordinaryLens } from './oblique-projection.js';
import { worldUpdate } from './world-update.js';
import * as THREE from 'three';
import { check } from './xml.js';

const infiniteFarAdjust = 0.00001;

/**
 * Locate the source-to-output conversion outside the XML hierarchy. Search
 * the current ancestors because a model can move into another scene after
 * parsing, and its original temporary root may already have been removed.
 * @param {THREE.Object3D} object - Current camera, light or aimed node.
 * @returns {THREE.Object3D|undefined} Conversion group, if enabled.
 * @throws {OgreMaxError} E_RANGE for invalid live unit metadata.
 * @internal
 */
export function coordinateFrame(object) {
  for (let frame = object.parent; frame; frame = frame.parent) {
    if (!Object.hasOwn(frame.userData, 'ogreUnitScale')) continue;
    const unit = frame.userData.ogreUnitScale;
    check(Number.isFinite(unit) && unit > 0, 'Invalid movable unit conversion', 'E_RANGE');
    return frame;
  }
}

/**
 * Compose OGRE's source transforms until a caller-supplied manual world matrix.
 * OGRE 1.7/1.8 cameras and lights apply the parent's rotation to their
 * unit-converted offset while ordinary child nodes inherit the complete scale.
 * A manual matrix is an application-owned boundary; XML descendants inherit
 * its decomposed components without discarding its placement.
 * @param {THREE.Object3D|null} node - Scene node, or null for world space.
 * @param {THREE.Object3D|null} [frameRoot=null] - Excluded conversion ancestor for source-space target math.
 * @returns {{position: THREE.Vector3, orientation: THREE.Quaternion, scale: THREE.Vector3}}
 */
function ogreDerivedTransform(node, frameRoot = null) {
  const chain = [];
  let current = node;
  while (current && current !== frameRoot) {
    chain.push(current);
    if (!current.matrixAutoUpdate) break;
    current = current.parent;
  }
  const position = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  if (current && current !== frameRoot && !current.matrixAutoUpdate) {
    current.matrixWorld.decompose(position, orientation, scale);
    chain.pop();
  }
  for (let index = chain.length - 1; index >= 0; index--) {
    const part = chain[index];
    const delta = part.position.clone();
    if (part.userData.ogreUnscaledOffset === true && (part.isLight || part.isCamera)) {
      // OGRE 1.7/1.8 movable offsets are measured in source units. The
      // conversion frame is outside the XML hierarchy and survives zero
      // or negative scales without dividing by the inherited scale.
      const frame = coordinateFrame(part);
      if (frame && frame !== frameRoot) delta.multiplyScalar(frame.userData.ogreUnitScale);
    } else delta.multiply(scale);
    position.add(delta.applyQuaternion(orientation));
    orientation.multiply(part.quaternion);
    scale.multiply(part.scale);
  }
  return { position, orientation: orientation.normalize(), scale };
}

/**
 * Compose OGRE's derived orientation from local quaternions, independently
 * of parent scales. Decomposing Three.js's sheared world matrix is not
 * equivalent when rotated nodes have nonuniform scales.
 * @param {THREE.Object3D|null} node - Scene node, or null for world orientation.
 * @param {THREE.Object3D|null} [frameRoot=null] - Excluded conversion ancestor.
 * @returns {THREE.Quaternion} Normalized orientation in the selected frame.
 */
export function ogreWorldOrientation(node, frameRoot = null) { return ogreDerivedTransform(node, frameRoot).orientation; }

/**
 * Resolve a node-local point using OGRE's default derived-position rule.
 * OGRE combines a parent's derived scale and orientation separately before
 * applying the child's translation; multiplying Three.js world matrices can
 * instead introduce shear between rotated, nonuniformly scaled ancestors.
 * @param {THREE.Object3D|null} node - Scene node, or null for world coordinates.
 * @param {THREE.Vector3} [offset=new THREE.Vector3()] - Point in node-local space.
 * @param {THREE.Object3D|null} [frameRoot=null] - Excluded conversion ancestor.
 * @returns {THREE.Vector3} Derived point in the selected frame; neither input is mutated.
 */
export function ogreWorldPosition(node, offset = new THREE.Vector3(), frameRoot = null) {
  const { position, orientation, scale } = ogreDerivedTransform(node, frameRoot);
  return position.add(offset.clone().multiply(scale).applyQuaternion(orientation));
}

/**
 * Compose OGRE's separate derived scale, including application-owned matrix
 * boundaries. This is not the column length of a potentially sheared matrix.
 * @param {THREE.Object3D|null} node - Scene node, or null for unit scale.
 * @returns {THREE.Vector3} Derived world scale.
 */
export function ogreWorldScale(node) { return ogreDerivedTransform(node).scale; }

/**
 * OGRE constructs camera view from derived position and orientation, omitting
 * derived scale. Position follows OGRE's scale/orientation inheritance, too.
 * Camera local orientation is not normalized: source fixed-yaw vertical normals
 * produce nonunit quaternions. Math::makeViewMatrix uses the transpose of their
 * rotation matrix, not its inverse. Parent node orientation remains normalized.
 * matrixWorld is the mathematical inverse of that view for native Three.js
 * unprojection/raycasting, not the raw source rotation-and-position matrix.
 * @param {THREE.Camera} camera Imported XML camera with an updated world matrix.
 * @returns {void}
 */
function updateOgreView(camera) {
  const position = ogreWorldPosition(camera);
  const orientation = ogreCameraWorldOrientation(camera);
  camera.matrixWorldInverse.makeRotationFromQuaternion(orientation).transpose()
    .multiply(new THREE.Matrix4().makeTranslation(-position.x, -position.y, -position.z));
  camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
}

/**
 * Give both native Three.js camera projections the source's scale-free view.
 * Keeping this in the camera classes also covers caller-driven matrix updates,
 * clones and cameras rendered outside the imported Scene.
 * @param {Function} Base Three.js perspective or orthographic camera class.
 * @returns {Function} Camera class preserving OGRE view semantics.
 */
function ogreViewCamera(Base) {
  return class extends worldUpdate(Base) {
    /**
     * Install both view matrices before native children inherit the view.
     * Application-supplied local matrices retain ordinary parent composition.
     * @returns {void}
     * @internal
     */
    updateOgreMatrixWorld() {
      if (this.matrixAutoUpdate) updateOgreView(this);
      else {
        if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
        else this.matrixWorld.copy(this.matrix);
        this.matrixWorldInverse.copy(this.matrixWorld).invert();
      }
    }
  };
}

/**
 * Perspective camera supporting OGRE's infinite far clipping in Three.js r160.
 * Native projection setup retains zoom, film offset and view offsets; only the
 * depth coefficients are replaced by OGRE's adjusted infinite projection.
 * @extends THREE.PerspectiveCamera
 */
export class OgrePerspectiveCamera extends ogreViewCamera(THREE.PerspectiveCamera) {
  /**
   * Rebuild projection and inverse, including finite-to-infinite transitions.
   * A native clone retains this implementation. Infinite far is represented by
   * Infinity in JavaScript and by clipping far="0" in the source XML.
   * @returns {void}
   */
  updateProjectionMatrix() {
    if (this.far !== Infinity) {
      super.updateProjectionMatrix();
      return;
    }
    this.far = this.near * 2;
    try { super.updateProjectionMatrix(); }
    finally { this.far = Infinity; }
    setOgreInfinitePerspectiveDepth(this);
  }
}

/**
 * Apply the source GL infinite-far depth coefficients to a perspective view.
 * Preserve its viewport, X/Y/W projection rows and public clipping settings.
 * The small finite adjustment keeps homogeneous endpoints inside the hardware
 * depth range and avoids a degenerate native far-culling plane.
 * @param {THREE.PerspectiveCamera} camera - Perspective view with valid X/Y/W rows.
 * @returns {void}
 * @see https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreMath.cpp
 * @internal
 */
export function setOgreInfinitePerspectiveDepth(camera) {
  camera.projectionMatrix.elements[10] = infiniteFarAdjust - 1;
  camera.projectionMatrix.elements[14] = camera.near * (infiniteFarAdjust - 2);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/**
 * Recognize the source infinite perspective projection independently of the
 * camera's public far value, which a log-depth renderer also uses as scaling.
 * @param {THREE.Camera} camera - Perspective or orthographic receiving camera.
 * @returns {boolean} Whether the current depth coefficients describe infinite far.
 * @internal
 */
function hasInfinitePerspectiveDepth(camera) {
  const e = ordinaryLens(camera).elements;
  return Boolean(camera.isPerspectiveCamera && e[2] === 0 && e[6] === 0 && e[11] === -1 && e[15] === 0
    && (e[10] === infiniteFarAdjust - 1 && e[14] === camera.near * (infiniteFarAdjust - 2)
      || e[10] === -1 && e[14] < 0));
}

/**
 * Read the source far-zero state for culling. Orthographic XML cameras carry
 * a finite projection equivalent for drawing and retain the far-zero marker
 * for source visibility tests. Editing their far value selects ordinary clips.
 * @param {THREE.Camera} camera - Active Ogre or application camera.
 * @returns {boolean} Whether the source far culling plane should be skipped.
 * @internal
 */
export function hasOgreFarZero(camera) {
  return camera.far === Infinity || hasInfinitePerspectiveDepth(camera)
    || camera.userData.ogreQueryCameraFarZero === camera.far;
}

/**
 * Orthographic XML camera whose view ignores inherited node scale while its
 * projection remains the ordinary Three.js orthographic projection.
 * @extends THREE.OrthographicCamera
 */
export class OgreOrthographicCamera extends ogreViewCamera(THREE.OrthographicCamera) {}

/**
 * Resolve an imported camera's raw source orientation, preserving its magnitude.
 * OGRE composes normalized parent-node orientation with the camera's local
 * quaternion without normalizing the latter. Vertical fixed-yaw normals yield
 * nonunit camera quaternions; decomposing their inverse-view matrix changes
 * both angle and magnitude. Native application cameras retain Three.js's
 * getWorldQuaternion behavior, including their manual-matrix boundaries.
 * The result is independent and neither source nor parent is modified.
 * @param {THREE.Camera} camera - Imported or native camera with current parents.
 * @returns {THREE.Quaternion} Raw imported orientation or native world quaternion.
 */
export function ogreCameraWorldOrientation(camera) {
  return camera instanceof OgrePerspectiveCamera || camera instanceof OgreOrthographicCamera
    ? ogreWorldOrientation(camera.parent).multiply(camera.quaternion)
    : camera.getWorldQuaternion(new THREE.Quaternion());
}

/**
 * Resolve the source camera eye without deriving it from the inverse view.
 * Ordinary imported cameras compose their node-local position separately from
 * raw orientation; manual reflection carriers already store the reflected eye.
 * Native application cameras retain their own world-matrix position semantics.
 * @param {THREE.Camera} camera - Updated imported, reflected or native view.
 * @returns {THREE.Vector3} Independent source/native world eye.
 * @internal
 */
export function ogreCameraWorldPosition(camera) {
  return (camera instanceof OgrePerspectiveCamera || camera instanceof OgreOrthographicCamera) && camera.matrixAutoUpdate
    ? ogreWorldPosition(camera) : camera.getWorldPosition(new THREE.Vector3());
}

/**
 * Read Camera::getDerivedDirection without normalizing its source magnitude.
 * Imported ordinary/reflected cameras rotate local -Z by their retained raw
 * quaternion. Their inverse-view matrix and native world direction need not
 * describe that vector. Application cameras retain Three.js's normalized world
 * direction. Callers refresh world caches before combining this with a view.
 * No quaternion, matrix or source metadata is modified.
 * @param {THREE.Camera} camera - Updated imported, reflected or native view.
 * @returns {THREE.Vector3} Detached source/native forward vector.
 * @throws {OgreMaxError} E_FORMAT for a non-camera argument.
 * @internal
 */
export function ogreCameraWorldDirection(camera) {
  check(camera?.isCamera, 'Expected a camera direction', 'E_FORMAT');
  return camera instanceof OgrePerspectiveCamera || camera instanceof OgreOrthographicCamera
    ? new THREE.Vector3(0, 0, -1).applyQuaternion(ogreCameraWorldOrientation(camera))
    : camera.getWorldDirection(new THREE.Vector3());
}

/**
 * Resolve the established clip-unit policy independently of view orientation.
 * Imported XML clipping values already use output-world units; neither parent
 * scale nor a nonunit quaternion/inverse-view carrier rescales them. Reflected
 * imported cameras retain that policy, even with a singular orientation carrier.
 * Native application cameras preserve the existing forward-column scale policy.
 * This helper does not validate a complete clipping interval or refresh caches.
 * @param {THREE.Camera} camera - Updated imported, reflected or native view.
 * @returns {number} One for imported cameras, native forward-axis scale otherwise.
 * @throws {OgreMaxError} E_FORMAT for a non-camera argument.
 * @internal
 */
export function ogreCameraClipScale(camera) {
  check(camera?.isCamera, 'Expected camera clipping units', 'E_FORMAT');
  return camera instanceof OgrePerspectiveCamera || camera instanceof OgreOrthographicCamera
    ? 1 : new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).length();
}

/**
 * Construct Camera::setDirection's default fixed-world-Y orientation.
 * Math::lookRotation rebuilds right from Y cross reverse direction, then up
 * from reverse direction cross right. Exactly vertical directions create a
 * degenerate basis: OGRE's quaternion trace tie selects X, producing a nonunit
 * quaternion. Keep that magnitude for source view and reflection consumers.
 * Callers implement the source zero-direction no-op before invoking this helper.
 * Neither input direction nor camera state is modified. JavaScript arithmetic
 * is retained; this does not claim bit-exact OGRE float execution.
 * @param {THREE.Vector3} direction - Finite nonzero requested world/local direction.
 * @returns {THREE.Quaternion} Independent fixed-Y orientation, possibly nonunit.
 * @throws {OgreMaxError} E_FORMAT for zero, nonfinite or length-overflow direction.
 */
export function ogreFixedYawOrientation(direction) {
  check(Number.isFinite(direction.lengthSq()) && direction.lengthSq() > 0, 'Invalid camera direction');
  const back = direction.clone().normalize().negate();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), back);
  if (right.lengthSq() === 0) return new THREE.Quaternion(0.5, 0, 0, -back.y * 0.5);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(back, right);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));
}

/**
 * Copy a camera for a private XML reflection or shadow viewport. Three.js
 * r160 Camera.clone ignores the recursive argument. Object3D.clone forwards
 * it to the concrete camera's copy method, retaining projection fields and
 * the imported camera class without visiting attached application objects.
 * Custom clone implementations remain responsible for their own contract.
 * @param {THREE.Camera} camera - Borrowed source view.
 * @returns {THREE.Camera} Independent detached view without descendants.
 * @throws {OgreMaxError} E_ADAPTER for an invalid application camera clone.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/cameras/Camera.js#L61
 * @internal
 */
export function cloneViewCamera(camera) {
  let view;
  if (camera.clone === THREE.Camera.prototype.clone) {
    // Object3D.copy serializes userData. A live Camera is a borrowed
    // dependency, potentially cyclic, and cannot survive that round trip.
    const source = Object.create(camera);
    source.userData = { ...camera.userData };
    delete source.userData.ogreLodCamera;
    view = THREE.Object3D.prototype.clone.call(source, false);
  } else view = camera.clone(false);
  check(view?.isCamera && view !== camera && view.parent === null && view.children.length === 0,
    'Private camera clone must be independent, detached and childless', 'E_ADAPTER');
  check(view.userData !== camera.userData, 'Private camera clone must own its metadata', 'E_ADAPTER');
  syncViewLOD(camera, view);
  return view;
}

/**
 * Refresh camera-side LOD controls on a private reflection or cube view.
 * Keep borrowed cameras by identity, including live alternate projections.
 * Private views use their actual viewport unless explicitly overridden on a
 * reflection source. A cube face has its own independent square viewport.
 * @param {THREE.Camera|null|undefined} source - Current source, if any.
 * @param {THREE.Camera} target - Private view owned by the loader.
 * @param {boolean} [cube=false] - Keep the face viewport independent.
 * @returns {void}
 * @internal
 */
export function syncViewLOD(source, target, cube = false) {
  for (const key of ['ogreLodCamera', 'ogreSortMode', 'ogreUseRenderingDistance',
    'ogreLodBias', 'ogreLodReferenceView', 'ogreViewport']) {
    if (cube && key === 'ogreViewport') continue;
    const value = source?.userData[key];
    if (value === undefined || (key === 'ogreLodCamera' && value === source)) delete target.userData[key];
    else target.userData[key] = value;
  }
}
