import { check } from './xml.js';
import { coordinateFrame, ogreCameraWorldDirection, ogreCameraWorldPosition } from './camera.js';
import { lodViewport } from './lod-viewport.js';

/**
 * Resolve exactly one Camera::getLodCamera indirection. The selected
 * projection, eye, sort mode, bias and viewport belong to that view.
 * @param {THREE.Camera} camera - Active draw camera.
 * @returns {THREE.Camera} LOD reference camera or the active camera.
 * @throws {OgreMaxError} E_FORMAT for a malformed reference.
 * @internal
 */
export function lodView(camera) {
  check(camera?.isCamera, 'LOD requires a render Camera');
  const view = camera.userData.ogreLodCamera ?? camera;
  check(view?.isCamera && view.userData, 'LOD requires a Camera');
  return view;
}

/**
 * Capture Node::getSquaredViewDepth for multiple owners in a single view.
 * OGRE uses the square of the forward projection in depth mode, including
 * for objects behind the eye. Source fixed-yaw directions keep their length.
 * A box-distance strategy measures the nearest box point independently.
 * @param {THREE.Camera} view - Effective LOD camera.
 * @returns {function(THREE.Vector3):number} World point to squared view depth.
 * @throws {OgreMaxError} E_FORMAT for an unknown mode or nonfinite depth.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreNode.cpp#L670
 * @internal
 */
export function viewDepth(view) {
  const mode = view.userData.ogreSortMode ?? 'distance';
  check(mode === 'distance' || mode === 'depth', 'Unknown LOD camera sort mode');
  const eye = ogreCameraWorldPosition(view);
  const axis = mode === 'depth' ? ogreCameraWorldDirection(view) : null;
  return point => {
    const value = axis ? ((point.x - eye.x) * axis.x + (point.y - eye.y) * axis.y +
      (point.z - eye.z) * axis.z) ** 2 : point.distanceToSquared(eye);
    check(Number.isFinite(value), 'LOD squared depth overflows');
    return value;
  };
}

/**
 * Return the physical size of one source unit. Only the loader's coordinate
 * conversion changes distance thresholds. Object scales affect bounds only.
 * @param {THREE.Object3D} object - Current LOD controller or entity.
 * @returns {number} Positive output units per source unit.
 * @internal
 */
export function lodUnit(object) {
  return coordinateFrame(object)?.userData.ogreUnitScale ?? 1;
}

/**
 * Compute OGRE's optional reference-view factor for distance strategies.
 * Configure camera.userData.ogreLodReferenceView with physical width, height
 * and vertical field of view in radians. The source approximates horizontal
 * FOV by multiplying vertical FOV by aspect. The current view uses the live
 * projection matrix, including zoom, and its own physical viewport.
 * @param {THREE.Camera} view - Effective LOD camera.
 * @returns {number} Positive squared-distance multiplier, one by default.
 * @throws {OgreMaxError} Invalid reference, projection or viewport.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDistanceLodStrategy.cpp#L116
 * @internal
 */
export function referenceViewFactor(view) {
  const reference = view.userData.ogreLodReferenceView;
  if (reference === undefined) return 1;
  check(view.isPerspectiveCamera && reference && typeof reference === 'object', 'LOD reference view needs a perspective camera');
  const { width, height, fovY } = reference;
  check([width, height, fovY].every(value => Number.isFinite(value) && value > 0) && fovY < Math.PI,
    'Invalid LOD reference view');
  const fovX = fovY * (width / height);
  check(fovX > 0 && fovX < Math.PI, 'Invalid LOD horizontal reference angle');
  const viewport = lodViewport(view), projection = view.projectionMatrix.elements;
  const area = viewport.width * viewport.height * projection[0] * projection[5];
  const factor = width * height * Math.tan(fovX / 2) * Math.tan(fovY / 2) / area;
  check(Number.isFinite(factor) && factor > 0, 'Invalid LOD reference view factor');
  return factor;
}

/**
 * Compare in OGRE's default Real precision at a level boundary. Projection,
 * unit conversion and rotated axes may introduce a few double-precision ULPs
 * even at exact equality. Preserve Three.js live edits beyond Float32 range
 * and the pixel strategy's Infinity sentinel.
 * @param {number} value - Nonnegative metric or transformed threshold.
 * @returns {number} Comparison value, leaving public coverage unchanged.
 * @internal
 */
export function lodBoundary(value) {
  const real = Math.fround(value);
  return Number.isFinite(real) && real !== 0 ? real : value;
}
