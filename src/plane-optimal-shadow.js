import * as THREE from 'three';
import { check } from './xml.js';
import { setProjectedPointMatrix } from './projected-point-material.js';
import { targetLightDirection } from './light-direction.js';
import { ogreCameraClipScale, ogreCameraWorldPosition, cloneViewCamera } from './camera.js';
import { bindShadowCascades } from './shadow-cascades.js';

const cameraHooks = new WeakMap();

/**
 * Prepare an OGRE plane-optimal projection for a complete viewing footprint.
 * The fourth footprint entry is made finite by swapping with the first finite
 * entry, then only four entries are used, as in the pinned source. Upstream's
 * depth solver treats the XYZ of its first three entries as affine points even
 * when their original W was zero. Reproduce that detail through their affine
 * plane; do not silently replace it with a constant receiver-plane depth.
 * Fewer than four entries leave the previous shadow camera unchanged in OGRE,
 * represented here by null. Numerical degeneracies instead fail explicitly.
 * Imported near uses source output units independently of quaternion magnitude;
 * native application cameras retain their forward-axis scale convention.
 *
 * @param {THREE.Camera} view Active viewing camera.
 * @param {THREE.Plane} plane World-space receiver plane.
 * @param {THREE.Vector4} light Homogeneous world light position/direction.
 * @returns {?THREE.Matrix4} World-to-clip projection, null for a small footprint.
 * @throws {OgreMaxError} Invalid input or undefined/overflowing depth projection.
 */
export function planeOptimalCameraProjection(view, plane, light) {
  const footprint = planeOptimalFootprint(view, plane);
  check(footprint !== null, 'Plane-optimal footprint overflow', 'E_RANGE');
  if (footprint.length < 4) return null;
  if (footprint[3].w === 0) {
    const index = footprint.findIndex(point => point.w !== 0);
    [footprint[3], footprint[index]] = [footprint[index], footprint[3]];
  }
  const reference = new THREE.Vector3(footprint[3].x, footprint[3].y, footprint[3].z);
  const near = view.near * ogreCameraClipScale(view);
  const viewProjection = view.projectionMatrix.clone().multiply(view.matrixWorldInverse);
  const matrix = planeOptimalProjection(viewProjection, plane, light, reference, near);
  check(matrix, 'Undefined plane-optimal light projection', 'E_RANGE');
  const points = footprint.slice(0, 3).map(point => new THREE.Vector3(point.x, point.y, point.z));
  const depthNormal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
  const length = depthNormal.length();
  check(length > 0 && Number.isFinite(length), 'Undefined plane-optimal depth plane', 'E_RANGE');
  depthNormal.divideScalar(length);
  const depthPlane = new THREE.Vector4(...depthNormal.toArray(), -depthNormal.dot(points[0]));
  const h = light.clone();
  if (h.w === 0) h.divideScalar(Math.hypot(h.x, h.y, h.z));
  const q = new THREE.Vector4(...reference.toArray(), 1);
  const normal = plane.normal.clone().normalize();
  const incidence = normal.dot(new THREE.Vector3(h.x, h.y, h.z)) + plane.constant / plane.normal.length() * h.w;
  const perturbed = h.w === 0 ? q.clone().addScaledVector(h, near * 100)
    : h.clone().addScaledVector(q.clone().sub(h), near * 0.05 / Math.abs(incidence));
  const w = new THREE.Vector4(matrix.elements[3], matrix.elements[7], matrix.elements[11], matrix.elements[15]);
  const distance = depthPlane.dot(perturbed);
  check(distance !== 0 && Number.isFinite(distance), 'Undefined plane-optimal depth interval', 'E_RANGE');
  const row = w.clone().multiplyScalar(0.99).addScaledVector(depthPlane, -1.99 * w.dot(perturbed) / distance).toArray();
  for (let col = 0; col < 4; col++) matrix.elements[col * 4 + 2] = row[col];
  const determinant = matrix.determinant();
  check(matrix.elements.every(Number.isFinite) && Number.isFinite(determinant) && determinant !== 0, 'Plane-optimal camera projection overflow', 'E_RANGE');
  return matrix;
}

/**
 * Prepare a directional/spot/point shadow camera without changing renderer state.
 * The returned commit installs world-space projection and identity view caches,
 * including Three.js depth-texture bias matrix and frustum. Native shadow camera
 * updates cannot overwrite the custom matrix. Active-view changes are supplied
 * by the caller's pre-render configuration. Small footprints retain the previous
 * camera, matching the upstream early return. Point lights get one square
 * viewport and a projected-matrix marker; their native six-view layout is saved
 * by identity. Receiver/caster material adaptation and map resizing are separate
 * caller responsibilities. Preparation never mutates viewport or marker state.
 * The commit's frameExtents is a detached snapshot of the planned atlas layout,
 * allowing device-limit validation before any configuration is committed.
 * XML directional lights use the negated parent-rotated source normal as their
 * homogeneous pinhole (w=0); inherited scale and light-local rotation do not
 * alter it. Native directional lights without metadata keep target-based aim.
 * @param {THREE.DirectionalLight|THREE.SpotLight|THREE.PointLight} light Target light.
 * @param {THREE.Camera} view Active view camera.
 * @param {THREE.Plane} plane World receiver plane.
 * @returns {function():void} Commit with a THREE.Vector2 frameExtents property.
 * @throws {OgreMaxError} Invalid light or undefined/overflowing projection.
 */
export function preparePlaneOptimalShadow(light, view, plane) {
  check(light?.isDirectionalLight || light?.isSpotLight || light?.isPointLight, 'Unsupported plane-optimal light', 'E_UNSUPPORTED');
  light.updateWorldMatrix(true, false);
  const position = light.getWorldPosition(new THREE.Vector3());
  const h = light.isDirectionalLight
    ? new THREE.Vector4(...targetLightDirection(light).negate().toArray(), 0)
    : new THREE.Vector4(...position.toArray(), 1);
  const projection = planeOptimalCameraProjection(view, plane, h);
  return prepareProjectedShadow(light, projection);
}

/**
 * Prepare an owned projected shadow controller shared by plane-optimal and
 * source point-perspective and focused directional cameras. Projection is
 * world-to-clip; a supplied detached camera additionally provides its light-relative view
 * and typed camera parameters. Without one, identity view caches are used.
 * Null projection retains the previous camera/layout. The caller validates
 * matrix/camera inputs before using this internal commit factory.
 * Point layouts and camera parameters are saved once and restored on setup
 * changes. No map or material is allocated. The frameExtents property is a
 * detached planned-layout snapshot for device preflight.
 * Each native update reinstalls the prepared projection after native first-map
 * allocation or map-type reallocation resets it. Preview parameter ownership is
 * projection-specific: orthographic extents/zoom or perspective FOV/aspect,
 * plus clipping distances. No perspective-only fields are added to an ortho view.
 * @param {THREE.Light} light Validated shadow-casting light.
 * @param {?THREE.Matrix4} projection Validated world-to-clip matrix.
 * @param {THREE.PerspectiveCamera|THREE.OrthographicCamera} [preview] Detached source shadow camera.
 * @param {object} [frames] Prepared PSSM cameras, world projections, atlas layout
 * and private receiver descriptor. One native update installs its viewport's
 * camera, including after allocation. Distinct owned camera identities per
 * viewport force r160's projection-uniform refresh; changing only one camera's
 * matrix would leave later tiles drawing with the first projection. Prepared
 * preview matrices remain detached from native allocation resets. No live viewer
 * is changed. Camera identity, layout and parameters restore only while owned.
 * @returns {function():void} Commit with planned THREE.Vector2 frameExtents.
 * @internal
 */
export function prepareProjectedShadow(light, projection, preview, frames) {
  const fields = preview?.isOrthographicCamera
    ? ['left', 'right', 'top', 'bottom', 'zoom', 'near', 'far'] : ['fov', 'aspect', 'near', 'far'];
  const commit = () => {
    if (!projection) return;
    const shadow = light.shadow;
    if (!cameraHooks.has(shadow)) cameraHooks.set(shadow, { original: shadow.updateMatrices,
      projection: shadow.camera.projectionMatrix.clone(), inverse: shadow.camera.projectionMatrixInverse.clone(),
      frameExtents: shadow._frameExtents, viewports: shadow._viewports, viewportCount: shadow._viewportCount });
    const saved = cameraHooks.get(shadow);
    restoreOwnedLayout(shadow, saved);
    restoreOwnedCamera(shadow, saved);
    if (saved.parameters) {
      for (const field of Object.keys(saved.parameters)) if (shadow.camera[field] === saved.appliedParameters[field]) shadow.camera[field] = saved.parameters[field];
      delete saved.parameters;
    }
    // Cascade cameras replace rather than mutate this borrowed camera. Remove
    // its preceding still-owned single-view projection before parking it, so a
    // later restoration cannot resurrect the previous setup's fitted matrix.
    if (frames && saved.appliedProjection && shadow.camera.projectionMatrix.equals(saved.appliedProjection)) {
      shadow.camera.projectionMatrix.copy(saved.projection);
      shadow.camera.projectionMatrixInverse.copy(saved.inverse);
    }
    if (preview) {
      saved.parameters = Object.fromEntries(fields.map(field => [field, shadow.camera[field]]));
      saved.appliedParameters = Object.fromEntries(fields.map(field => [field, preview[field]]));
    }
    if (frames) {
      saved.frameCamera = shadow.camera;
      saved.appliedCameras = frames.cameras.map(camera => cloneViewCamera(camera));
    }
    if (light.isPointLight || frames) {
      saved.appliedExtents = frames?.frameExtents.clone() ?? new THREE.Vector2(1, 1);
      saved.extentSnapshot = saved.appliedExtents.clone();
      saved.appliedViewports = frames?.viewports.map(viewport => viewport.clone()) ?? [new THREE.Vector4(0, 0, 1, 1)];
      saved.viewportSnapshot = saved.appliedViewports.map(viewport => viewport.clone());
      saved.appliedCount = saved.appliedViewports.length;
      shadow._frameExtents = saved.appliedExtents;
      shadow._viewports = saved.appliedViewports;
      shadow._viewportCount = saved.appliedCount;
      if (light.isPointLight) setProjectedPointMatrix(shadow.matrix, true);
    }
    bindShadowCascades(shadow.matrix, frames?.descriptor);
    const update = function (ignored, viewport = 0) {
      if (frames) check(Number.isSafeInteger(viewport) && viewport >= 0 && viewport < frames.cameras.length, 'Invalid cascade viewport', 'E_RANGE');
      const activePreview = frames ? frames.cameras[viewport] : preview;
      const activeProjection = frames ? frames.projections[viewport] : projection;
      if (frames) this.camera = saved.appliedCameras[viewport];
      if (activePreview) {
        for (const field of fields) this.camera[field] = activePreview[field];
        saved.appliedParameters = Object.fromEntries(fields.map(field => [field, activePreview[field]]));
        this.camera.position.copy(activePreview.position); this.camera.quaternion.copy(activePreview.quaternion); this.camera.up.copy(activePreview.up);
        this.camera.matrix.copy(activePreview.matrix);
        this.camera.matrixWorld.copy(activePreview.matrixWorld); this.camera.matrixWorldInverse.copy(activePreview.matrixWorldInverse);
        this.camera.projectionMatrix.copy(activePreview.projectionMatrix);
      } else {
        this.camera.matrixWorld.identity();
        this.camera.matrixWorldInverse.identity();
        this.camera.projectionMatrix.copy(activeProjection);
      }
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
      this.getFrustum().setFromProjectionMatrix(activeProjection);
      this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(activeProjection);
      saved.appliedProjection = activePreview ? activePreview.projectionMatrix : activeProjection;
    };
    cameraHooks.get(shadow).applied = update;
    cameraHooks.get(shadow).appliedProjection = preview ? preview.projectionMatrix : projection;
    shadow.updateMatrices = update;
    update.call(shadow);
  };
  commit.frameExtents = frames ? frames.frameExtents.clone() : projection && light.isPointLight ? new THREE.Vector2(1, 1) : light.shadow.getFrameExtents().clone();
  return commit;
}

/**
 * Predict frame extents after removing an owned projected shadow controller.
 * Returns a detached value, preserving both native and application layouts.
 * A replaced or edited extent remains application-owned and is not restored.
 * This allows the caller to preflight a larger native point atlas before changing
 * hooks, materials or renderer state. It does not resize or dispose any map.
 * @param {THREE.Light} light Light with a Three.js shadow.
 * @returns {THREE.Vector2} Planned restored extent in shadow-map tile units.
 * @internal
 */
export function planeOptimalNativeFrameExtents(light) {
  const shadow = light.shadow, saved = cameraHooks.get(shadow);
  return (saved && shadow._frameExtents === saved.appliedExtents && shadow._frameExtents.equals(saved.extentSnapshot)
    ? saved.frameExtents : shadow.getFrameExtents()).clone();
}

/**
 * Remove an owned plane-optimal/uniform-point hook before installing another setup.
 * A hook replaced by application code is preserved. Native updates subsequently
 * restore light-relative camera transforms. A still-owned projection returns
 * to its saved pre-installation value; a destination setup or application
 * replacement is preserved. No resource is disposed by this operation.
 * Owned point viewport/extent identities return to their saved native values;
 * application replacements or edited extents are retained. The point sampling
 * marker is cleared even if application code replaced the camera hook.
 * @param {THREE.Light} light Light whose shadow camera may be owned.
 * @returns {void}
 */
export function restorePlaneOptimalShadow(light) {
  bindShadowCascades(light.shadow.matrix, undefined);
  const saved = cameraHooks.get(light.shadow);
  if (!saved) return;
  restoreOwnedLayout(light.shadow, saved);
  restoreOwnedCamera(light.shadow, saved);
  if (light.isPointLight) {
    setProjectedPointMatrix(light.shadow.matrix, false);
  }
  if (light.shadow.updateMatrices === saved.applied) {
    light.shadow.updateMatrices = saved.original;
    if (saved.parameters) for (const field of Object.keys(saved.parameters)) if (light.shadow.camera[field] === saved.appliedParameters[field]) light.shadow.camera[field] = saved.parameters[field];
    if (light.shadow.camera.projectionMatrix.equals(saved.appliedProjection)) {
      light.shadow.camera.projectionMatrix.copy(saved.projection);
      light.shadow.camera.projectionMatrixInverse.copy(saved.inverse);
    }
  }
  cameraHooks.delete(light.shadow);
}

/**
 * Return a still-owned per-cascade camera binding to its borrowed predecessor.
 * Application replacements are retained. Prepared previews and the predecessor
 * are never disposed or graph-reparented; this restores only shadow.camera.
 * @param {THREE.LightShadow} shadow Native shadow owner.
 * @param {object} saved Private projected-controller ownership record.
 * @returns {void}
 * @internal
 */
function restoreOwnedCamera(shadow, saved) {
  if (saved.appliedCameras?.includes(shadow.camera)) shadow.camera = saved.frameCamera;
  delete saved.appliedCameras;
  delete saved.frameCamera;
}

/**
 * Restore only the still-owned atlas fields. Application replacement or in-place
 * edits preserve their own extent/viewports/count; no map is resized or disposed.
 * Per-view parameter/projection restoration belongs to the surrounding controller.
 * @param {THREE.LightShadow} shadow Native shadow owner.
 * @param {object} saved Private projected-controller ownership record.
 * @returns {void}
 * @internal
 */
function restoreOwnedLayout(shadow, saved) {
  if (saved.appliedExtents && shadow._frameExtents === saved.appliedExtents && shadow._frameExtents.equals(saved.extentSnapshot)) shadow._frameExtents = saved.frameExtents;
  if (saved.appliedViewports && shadow._viewports === saved.appliedViewports
    && shadow._viewports.length === saved.viewportSnapshot.length
    && saved.viewportSnapshot.every((viewport, index) => shadow._viewports[index]?.isVector4 && shadow._viewports[index].equals(viewport))) {
    shadow._viewports = saved.viewports;
    if (shadow._viewportCount === saved.appliedCount) shadow._viewportCount = saved.viewportCount;
  }
}

/**
 * Forward-intersect four cyclic frustum rays with a receiver plane.
 *
 * Follows OGRE Camera::getRayForwardIntersect, expressed with world-space dot
 * products instead of rotating the plane to constant Z. Forward hits use W=1;
 * parallel rays adjacent to a forward hit use W=0. Backward hits contribute
 * directions towards their adjacent forward intersections, not negative ray
 * distances. Rays with no adjacent forward hit contribute nothing. Ordering
 * follows the input cycle and the upstream previous-neighbour-before-next rule.
 * A camera on the plane consequently produces an empty footprint.
 *
 * No near/far-distance clipping or direction normalization is applied. Finite
 * input arithmetic can overflow; null explicitly reports that failure rather
 * than returning malformed homogeneous coordinates. An empty array instead
 * means that no forward footprint was found. Inputs remain unchanged.
 *
 * @param {THREE.Vector3} anchor World-space camera origin.
 * @param {THREE.Vector3[]} directions Exactly four cyclic corner-ray vectors.
 * @param {THREE.Plane} plane Receiver plane, not necessarily normalized.
 * @returns {?THREE.Vector4[]} Ordered finite/infinite footprint, or null on overflow.
 * @throws {OgreMaxError} E_FORMAT for invalid ray or plane inputs.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp
 */
export function planeRayIntersections(anchor, directions, plane) {
  check(anchor?.isVector3 && anchor.toArray().every(Number.isFinite), 'Invalid plane footprint origin', 'E_FORMAT');
  check(Array.isArray(directions) && directions.length === 4 && directions.every(ray => ray?.isVector3 && ray.toArray().every(Number.isFinite)), 'Invalid plane footprint rays', 'E_FORMAT');
  check(plane?.isPlane && [...plane.normal.toArray(), plane.constant].every(Number.isFinite), 'Invalid plane footprint receiver plane', 'E_FORMAT');
  const length = Math.hypot(...plane.normal.toArray());
  check(length > 0 && Number.isFinite(length), 'Invalid plane footprint normal', 'E_FORMAT');
  const normal = plane.normal.clone().divideScalar(length);
  const delta = -normal.dot(anchor) - plane.constant / length;
  if (!Number.isFinite(delta)) return null;
  const kinds = [], points = [];
  for (const ray of directions) {
    const denominator = normal.dot(ray);
    const product = denominator * delta;
    if (!Number.isFinite(product)) return null;
    kinds.push(product === 0 ? 1 : product < 0 ? 2 : 0);
    const point = product === 0 ? ray.clone() : anchor.clone().addScaledVector(ray, delta / denominator);
    if (!point.toArray().every(Number.isFinite)) return null;
    points.push(point);
  }
  const result = [];
  const append = (point, w) => result.push(new THREE.Vector4(...point.toArray(), w));
  for (let i = 0; i < 4; i++) {
    if (kinds[i] === 0) append(points[i], 1);
    else {
      const previous = (i + 3) % 4, next = (i + 1) % 4;
      if (kinds[previous] === 0 || kinds[next] === 0) {
        if (kinds[i] === 1) append(points[i], 0);
        else {
          if (kinds[previous] === 0) append(points[previous].clone().sub(points[i]), 0);
          if (kinds[next] === 0) append(points[next].clone().sub(points[i]), 0);
        }
      }
    }
  }
  return result.every(point => point.toArray().every(Number.isFinite)) ? result : null;
}

/**
 * Derive OGRE's plane-optimal footprint from an active Three.js viewing camera.
 * Near corners are unprojected in OGRE order: top-right, top-left, bottom-left,
 * bottom-right. As in Camera::forwardIntersect, all rays originate at the
 * camera position, including for an orthographic view; this deliberately does
 * not substitute a parallel-ray orthographic extension. Far clipping does not
 * truncate the footprint. Off-axis projections and parent transforms are used.
 *
 * The world-transform cache is refreshed, but the camera projection, transform
 * properties and receiver plane are not changed. A finite invertible projection
 * and raw view are required. Corners use inverse(view), whereas the ray anchor
 * uses the source derived eye; a reflected orientation carrier may be singular
 * and is never substituted for inverse(view). Overflow/unprojectable corners
 * yield null. This distinction applies to both source projection families.
 *
 * @param {THREE.Camera} view Active viewing camera with a projection matrix.
 * @param {THREE.Plane} plane World-space receiver plane.
 * @returns {?THREE.Vector4[]} Ordered footprint, empty if invisible, null on overflow.
 * @throws {OgreMaxError} E_FORMAT for an invalid camera or receiver plane.
 */
export function planeOptimalFootprint(view, plane) {
  check(view?.isCamera && view.projectionMatrix?.isMatrix4 && view.projectionMatrix.elements.every(Number.isFinite), 'Invalid plane footprint camera', 'E_FORMAT');
  const determinant = view.projectionMatrix.determinant();
  check(Number.isFinite(determinant) && determinant !== 0, 'Invalid plane footprint projection', 'E_FORMAT');
  view.updateWorldMatrix(true, false);
  check(view.matrixWorldInverse.elements.every(Number.isFinite) && Number.isFinite(view.matrixWorldInverse.determinant()) && view.matrixWorldInverse.determinant() !== 0, 'Invalid plane footprint camera transform', 'E_FORMAT');
  const unproject = view.matrixWorldInverse.clone().invert().multiply(view.projectionMatrix.clone().invert());
  const anchor = ogreCameraWorldPosition(view);
  const directions = [];
  for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const corner = new THREE.Vector4(x, y, -1, 1).applyMatrix4(unproject);
    if (corner.w === 0 || !corner.toArray().every(Number.isFinite)) return null;
    const direction = new THREE.Vector3(corner.x / corner.w, corner.y / corner.w, corner.z / corner.w).sub(anchor);
    if (!direction.toArray().every(Number.isFinite)) return null;
    directions.push(direction);
  }
  return planeRayIntersections(anchor, directions, plane);
}

/**
 * Construct the world-to-clip plane-optimal shadow homography.
 *
 * This is the closed-form equivalent of OGRE's constrained projection: the
 * first, second and fourth rows annihilate the homogeneous light position;
 * points on the receiver plane retain the viewing camera's normalized X/Y.
 * The plane maps to depth 0.99 and OGRE's perturbed reference point to -1.
 * Projection along light rays is S = (plane · light) I - light planeᵀ;
 * multiplying the view projection by S avoids an arbitrary fixed matrix
 * coefficient and the two linear systems used by the upstream implementation.
 *
 * Directional light vectors point from the receiver towards the light. Their
 * length is normalized here. Positional lights use homogeneous W=1. The
 * reference is a finite point on the plane, selected by the caller from the
 * visible plane footprint; it determines depth range, not the X/Y homography.
 * All distances must use the same world-unit convention. Inputs are not mutated.
 *
 * A null result denotes a geometrically/numerically undefined projection:
 * light on/parallel to the plane, reference on the view horizon, singular view
 * projection, zero perturbed depth interval, or arithmetic overflow. The caller
 * must handle that case explicitly rather than install a nonfinite camera.
 * This kernel does not select the footprint, configure a Three.js shadow camera,
 * replace a point-light cube atlas, or claim XML/rendering support by itself.
 *
 * @param {THREE.Matrix4} viewProjection Viewing projection times world inverse.
 * @param {THREE.Plane} plane Receiver plane, normal need not be unit length.
 * @param {THREE.Vector4} light Direction (W=0) or world position (W=1).
 * @param {THREE.Vector3} reference Finite visible point on the receiver plane.
 * @param {number} near Positive viewing-camera near distance in world units.
 * @returns {?THREE.Matrix4} World-to-clip matrix, or null for a degenerate case.
 * @throws {OgreMaxError} E_FORMAT for malformed inputs or off-plane reference.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupPlaneOptimal.cpp
 */
export function planeOptimalProjection(viewProjection, plane, light, reference, near) {
  check(viewProjection?.isMatrix4 && viewProjection.elements.every(Number.isFinite), 'Invalid plane-optimal view projection', 'E_FORMAT');
  check(plane?.isPlane && [...plane.normal.toArray(), plane.constant].every(Number.isFinite), 'Invalid plane-optimal receiver plane', 'E_FORMAT');
  const length = Math.hypot(...plane.normal.toArray());
  check(length > 0 && Number.isFinite(length), 'Invalid plane-optimal plane normal', 'E_FORMAT');
  check(light?.isVector4 && light.toArray().every(Number.isFinite) && (light.w === 0 || light.w === 1), 'Invalid plane-optimal light', 'E_FORMAT');
  check(reference?.isVector3 && reference.toArray().every(Number.isFinite), 'Invalid plane-optimal reference', 'E_FORMAT');
  check(Number.isFinite(near) && near > 0, 'Invalid plane-optimal near distance', 'E_FORMAT');
  const p = new THREE.Vector4(...plane.normal.toArray().map(value => value / length), plane.constant / length);
  const q = new THREE.Vector4(...reference.toArray(), 1);
  check(Math.abs(p.dot(q)) <= 1e-7 * Math.max(1, ...reference.toArray().map(Math.abs), Math.abs(p.w)), 'Plane-optimal reference is not on receiver plane', 'E_FORMAT');
  const h = light.clone();
  if (h.w === 0) {
    const directionLength = Math.hypot(h.x, h.y, h.z);
    check(directionLength > 0 && Number.isFinite(directionLength), 'Invalid plane-optimal light direction', 'E_FORMAT');
    h.divideScalar(directionLength);
  }
  const incidence = p.dot(h);
  if (incidence === 0 || !Number.isFinite(incidence)) return null;
  const s = new THREE.Matrix4();
  const pa = p.toArray(), ha = h.toArray();
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      s.elements[col * 4 + row] = (row === col ? incidence : 0) - ha[row] * pa[col];
    }
  }
  const matrix = viewProjection.clone().multiply(s);
  const w = new THREE.Vector4(matrix.elements[3], matrix.elements[7], matrix.elements[11], matrix.elements[15]);
  const referenceW = w.dot(q);
  if (referenceW === 0 || !Number.isFinite(referenceW)) return null;
  const perturbed = h.w === 0
    ? q.clone().addScaledVector(h, near * 100)
    : h.clone().addScaledVector(q.clone().sub(h), near * 0.05 / Math.abs(incidence));
  const depthDistance = p.dot(perturbed);
  if (depthDistance === 0 || !Number.isFinite(depthDistance)) return null;
  const factor = 1.99 * w.dot(perturbed) / depthDistance;
  const depth = w.clone().multiplyScalar(0.99).addScaledVector(p, -factor).toArray();
  for (let col = 0; col < 4; col++) matrix.elements[col * 4 + 2] = depth[col];
  if (referenceW < 0) matrix.multiplyScalar(-1);
  const determinant = matrix.determinant();
  if (!matrix.elements.every(Number.isFinite) || !Number.isFinite(determinant) || determinant === 0) return null;
  return matrix;
}
