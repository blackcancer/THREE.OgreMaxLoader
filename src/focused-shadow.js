import * as THREE from 'three';
import { check } from './xml.js';
import { ogreCameraClipScale, ogreCameraWorldDirection, ogreCameraWorldPosition } from './camera.js';

/**
 * Enumerate the vertices of a bounded convex intersection of inward-facing
 * half-spaces. Three.js frustum planes use the same positive-inside convention.
 * The triple-plane construction retains vertices created by clipping, which a
 * simple filter of the original frustum corners would lose. Plane triples with
 * nearly parallel normals are ignored; the result has no meaningful order.
 *
 * This is the geometry used by OGRE's focused-shadow `V intersect S` body. It
 * is deliberately independent of scene-object traversal and shadow camera
 * state, so an empty intersection is unambiguously distinguishable from an
 * unconfigured or invalid scene.
 * @param {THREE.Plane[]} planes Inward-facing, normalized finite planes.
 * @returns {THREE.Vector3[]} Distinct vertices within every supplied plane.
 * @throws {OgreMaxError} If a plane has invalid or degenerate coefficients.
 * @internal
 */
export function intersectHalfspaces(planes) {
  for (const plane of planes) {
    check(plane?.isPlane && [...plane.normal, plane.constant].every(Number.isFinite)
      && Math.abs(plane.normal.lengthSq() - 1) < 1e-7, 'Invalid focused-shadow clipping plane');
  }
  const points = [];
  for (let i = 0; i < planes.length; i++) {
    const a = planes[i];
    for (let j = i + 1; j < planes.length; j++) {
      const b = planes[j];
      for (let k = j + 1; k < planes.length; k++) {
        const c = planes[k];
        const bc = new THREE.Vector3().crossVectors(b.normal, c.normal);
        const ca = new THREE.Vector3().crossVectors(c.normal, a.normal);
        const ab = new THREE.Vector3().crossVectors(a.normal, b.normal);
        const determinant = a.normal.dot(bc);
        if (Math.abs(determinant) < 1e-10) continue;
        const point = bc.multiplyScalar(-a.constant).addScaledVector(ca, -b.constant)
          .addScaledVector(ab, -c.constant).divideScalar(determinant);
        if (![...point].every(Number.isFinite)) continue;
        const tolerance = 1e-7 * Math.max(1, point.length());
        if (planes.some(plane => plane.distanceToPoint(point) < -tolerance)) continue;
        if (points.some(other => other.distanceTo(point) <= tolerance)) continue;
        points.push(point);
      }
    }
  }
  return points;
}

/**
 * Intersect the active view frustum with a finite scene/receiver world-space
 * box, optionally clipped by OGRE's `shadowFarDistance` view-depth plane.
 * The box must be the actual eligible bounds, not a metadata placeholder.
 * Empty boxes and disjoint regions return no vertices, allowing the caller to
 * retain OGRE's default shadow projection in that case.
 * Far-depth clipping uses the source eye and raw derived direction for the
 * limiting point. Only the half-space normal is normalized for the intersection
 * kernel; raw direction magnitude still determines the source limiting depth.
 * @param {THREE.Camera} view Active perspective or orthographic view.
 * @param {THREE.Box3} box World-space scene/receiver intersection bounds.
 * @param {number} [farDistance=0] Maximum forward view depth; zero disables it.
 * @returns {THREE.Vector3[]} Clipped receiver vertices.
 * @throws {OgreMaxError} For an invalid view, box or far distance.
 * @internal
 */
export function focusedViewBox(view, box, farDistance = 0) {
  check(view?.isCamera && box?.isBox3, 'Focused shadows require a camera and bounds');
  check(Number.isFinite(farDistance) && farDistance >= 0, 'Invalid focused shadow far distance', 'E_RANGE');
  if (box.isEmpty()) return [];
  check([...box.min, ...box.max].every(Number.isFinite), 'Invalid focused shadow bounds');
  view.updateWorldMatrix(true, false);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  const planes = [...frustum.planes,
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -box.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), box.max.x),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -box.min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), box.max.y),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -box.min.z),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), box.max.z)];
  if (farDistance > 0) {
    const direction = ogreCameraWorldDirection(view);
    check(direction.lengthSq() > 0 && [...direction].every(Number.isFinite), 'Invalid focused shadow view direction');
    const limit = ogreCameraWorldPosition(view).addScaledVector(direction, farDistance);
    planes.push(new THREE.Plane().setFromNormalAndCoplanarPoint(direction.clone().normalize().negate(), limit));
  }
  return intersectHalfspaces(planes);
}

/**
 * Construct OGRE's directional focused-shadow bodies in output world units.
 * B starts with view-visible receivers inside the light-visible scene bounds;
 * it is extended backwards along the light ray to include eligible casters.
 * LVS is the view-visible scene body used to orient the custom projection.
 * WebGL has no depth-clamp capability in this integration, so the extrusion
 * path is used. The default extent is OGRE's 3000 times view-near distance.
 * Imported near is already in output units; native forward scale is preserved.
 *
 * @param {THREE.Camera} view Active camera with positive world-space near.
 * @param {THREE.Box3} sceneBounds Light-visible caster/scene bounds.
 * @param {THREE.Box3} receiverBounds View-visible receiver bounds.
 * @param {THREE.Vector3} lightDirection Unit vector from light toward scene.
 * @param {number} [farDistance=0] XML shadow distance in output world units.
 * @returns {{bodyB: THREE.Vector3[], bodyLVS: THREE.Vector3[]}} Focus volumes.
 * @throws {OgreMaxError} For malformed direction or view near distance.
 * @internal
 */
export function focusedDirectionalBodies(view, sceneBounds, receiverBounds, lightDirection, farDistance = 0) {
  check(view?.isCamera && sceneBounds?.isBox3 && receiverBounds?.isBox3
    && lightDirection?.isVector3, 'Invalid focused directional body inputs');
  check([...lightDirection].every(Number.isFinite) && Math.abs(lightDirection.lengthSq() - 1) < 1e-7,
    'Focused directional light requires a unit direction');
  check(Number.isFinite(farDistance) && farDistance >= 0, 'Invalid focused shadow far distance', 'E_RANGE');
  if (sceneBounds.isEmpty() || receiverBounds.isEmpty()) return { bodyB: [], bodyLVS: [] };
  view.updateWorldMatrix(true, false);
  const near = view.near * ogreCameraClipScale(view);
  check(Number.isFinite(near) && near > 0, 'Focused shadows require a positive view near plane');
  const receivers = focusedViewBox(view, receiverBounds.clone().intersect(sceneBounds), farDistance);
  const extent = farDistance > 0 ? farDistance : near * 3000;
  check(Number.isFinite(Math.fround(extent)), 'Focused directional extrusion overflow');
  const bodyB = receivers.concat(receivers.map(point => point.clone().addScaledVector(lightDirection, -extent)));
  const bodyLVS = focusedViewBox(view, sceneBounds);
  return { bodyB, bodyLVS };
}

/**
 * Build inward-facing planes of the 3-D convex hull of finite vertices.
 * Coplanar triples are ignored, and repeated face planes are collapsed. This
 * provides the explicit `ConvexBody.extend(lightPosition)` step needed by
 * OGRE's point/spot focused algorithm before clipping against the scene and
 * light frusta. A lower-dimensional or empty body has no closed hull.
 * @param {THREE.Vector3[]} points Finite world-space source vertices.
 * @returns {THREE.Plane[]} Unique inward-facing hull planes.
 * @throws {OgreMaxError} For malformed or nonfinite points.
 * @internal
 */
export function convexHullPlanes(points) {
  check(Array.isArray(points) && points.every(point => point?.isVector3 && [...point].every(Number.isFinite)),
    'Invalid focused shadow hull points');
  if (points.length < 4) return [];
  const tolerance = 1e-8 * Math.max(1, ...points.map(point => point.length()));
  const planes = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      for (let k = j + 1; k < points.length; k++) {
        const normal = new THREE.Vector3().crossVectors(
          points[j].clone().sub(points[i]), points[k].clone().sub(points[i]));
        if (normal.lengthSq() < 1e-20) continue;
        normal.normalize();
        let positive = false, negative = false;
        for (const point of points) {
          const distance = normal.dot(point.clone().sub(points[i]));
          if (distance > tolerance) positive = true;
          if (distance < -tolerance) negative = true;
        }
        if (positive && negative) continue;
        if (negative) normal.negate();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, points[i]);
        if (!planes.some(existing => existing.normal.dot(plane.normal) > 1 - 1e-8
          && Math.abs(existing.constant - plane.constant) <= tolerance)) planes.push(plane);
      }
    }
  }
  return planes.length >= 4 ? planes : [];
}

/**
 * Construct OGRE's focused B and LVS bodies for a positional point/spot light.
 * The default aggressive-focus path clips the view by scene bounds before
 * extending its convex hull to the light position. Both B and LVS are then
 * clipped to the positional light's default shadow frustum; B is additionally clipped
 * by the scene bounds. Empty intersections request the uniform fallback.
 * With aggressive focus disabled, B starts with the complete bounded view
 * frustum, not V intersect S; the hull is still clipped by S and L afterwards.
 * LVS is unchanged. Directional focusing does not use this option in OGRE.
 *
 * Source: OGRE `FocusedShadowCameraSetup::calculateB/calculateLVS`, commit
 * 5cccbeec824798629931cfd9184bde729610e30d.
 * @param {THREE.Camera} view Active view camera.
 * @param {THREE.Box3} sceneBounds Bounds visible to default light camera.
 * @param {THREE.Frustum} lightFrustum Default positional shadow frustum.
 * @param {THREE.Vector3} lightPosition World-space point/spot origin.
 * @param {boolean} [aggressiveFocus=true] Clip V by S before extending the hull.
 * @returns {{bodyB: THREE.Vector3[], bodyLVS: THREE.Vector3[]}} Focus volumes.
 * @throws {OgreMaxError} For invalid camera, scene bounds or light origin.
 * @internal
 */
export function focusedSpotBodies(view, sceneBounds, lightFrustum, lightPosition, aggressiveFocus = true) {
  check(view?.isCamera && sceneBounds?.isBox3 && lightFrustum instanceof THREE.Frustum
    && lightPosition?.isVector3 && [...lightPosition].every(Number.isFinite),
  'Invalid focused spotlight body inputs');
  check(typeof aggressiveFocus === 'boolean', 'Invalid aggressive focus mode');
  if (sceneBounds.isEmpty()) return { bodyB: [], bodyLVS: [] };
  check([...sceneBounds.min, ...sceneBounds.max].every(Number.isFinite), 'Invalid focused shadow bounds');
  view.updateWorldMatrix(true, false);
  const viewFrustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  const viewScene = aggressiveFocus ? focusedViewBox(view, sceneBounds)
    : intersectHalfspaces(viewFrustum.planes);
  if (!viewScene.length) return { bodyB: [], bodyLVS: [] };
  const hull = convexHullPlanes([...viewScene, lightPosition]);
  const box = [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -sceneBounds.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), sceneBounds.max.x),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -sceneBounds.min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), sceneBounds.max.y),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -sceneBounds.min.z),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), sceneBounds.max.z)];
  const bodyB = hull.length ? intersectHalfspaces([...hull, ...box, ...lightFrustum.planes]) : [];
  const bodyLVS = intersectHalfspaces([...viewFrustum.planes, ...box, ...lightFrustum.planes]);
  return { bodyB, bodyLVS };
}

const normalToLight = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, -1, 0,
  0, 1, 0, 0,
  0, 0, 0, 1);
const lightToNormal = normalToLight.clone().invert();

/**
 * Derive OGRE's focused custom light projection from its already-constructed
 * receiver/caster body B and light-visible scene body LVS. The supplied default
 * light view/projection must be the actual shadow-camera matrices for this
 * light; the function does not guess those from XML metadata. It selects the
 * nearest LVS point in view space, rotates the light projection so the
 * projected eye ray is vertical, fits B to the clip cube, then restores the
 * conventional projection axes. With an empty or degenerate body, `null`
 * requests the unchanged default camera, as OGRE does for empty regions.
 *
 * Source: OGRE `FocusedShadowCameraSetup::getLSProjViewDir`,
 * `transformToUnitCube` and `getShadowCamera` (OGRECave commit
 * 5cccbeec824798629931cfd9184bde729610e30d).
 * @param {THREE.Camera} view Active rendering camera.
 * @param {THREE.Matrix4} lightView Default shadow-camera view matrix.
 * @param {THREE.Matrix4} lightProjection Default shadow-camera projection.
 * @param {THREE.Vector3[]} bodyB Receiver/caster convex-body vertices.
 * @param {THREE.Vector3[]} bodyLVS Light-visible scene vertices.
 * @param {function(THREE.Matrix4, THREE.Vector3):(?THREE.Matrix4)} [warp]
 * Optional source-derived perspective warp, applied in oriented light space
 * before fitting B to the unit cube. Null requests the native-camera fallback.
 * @returns {THREE.Matrix4|null} Focused projection or default-camera fallback.
 * @throws {OgreMaxError} For invalid matrices, vertices or view direction.
 * @internal
 */
export function focusedProjection(view, lightView, lightProjection, bodyB, bodyLVS, warp) {
  check(view?.isCamera && lightView?.isMatrix4 && lightProjection?.isMatrix4
    && Array.isArray(bodyB) && Array.isArray(bodyLVS), 'Invalid focused shadow projection inputs');
  check([...lightView.elements, ...lightProjection.elements].every(Number.isFinite)
    && [...bodyB, ...bodyLVS].every(point => point?.isVector3 && [...point].every(Number.isFinite)),
  'Nonfinite focused shadow projection inputs');
  if (!bodyB.length) return null;
  check(warp === undefined || typeof warp === 'function', 'Invalid focused shadow warp');
  view.updateWorldMatrix(true, false);
  const lightSpace = normalToLight.clone().multiply(lightProjection).multiply(lightView);
  let nearest = bodyLVS[0] ?? new THREE.Vector3();
  let nearestDepth = nearest.clone().applyMatrix4(view.matrixWorldInverse).z;
  for (let i = 1; i < bodyLVS.length; i++) {
    const depth = bodyLVS[i].clone().applyMatrix4(view.matrixWorldInverse).z;
    if (depth > nearestDepth) { nearest = bodyLVS[i]; nearestDepth = depth; }
  }
  const forward = ogreCameraWorldDirection(view);
  check(forward.lengthSq() > 0 && [...forward].every(Number.isFinite), 'Invalid focused shadow view direction');
  const projected = nearest.clone().add(forward).applyMatrix4(lightSpace)
    .sub(nearest.clone().applyMatrix4(lightSpace));
  projected.y = 0;
  if (projected.lengthSq() < 1e-20) projected.set(0, 0, -1);
  else projected.normalize();
  const rotate = new THREE.Matrix4().lookAt(new THREE.Vector3(), projected, new THREE.Vector3(0, 1, 0)).transpose();
  const oriented = rotate.multiply(normalToLight).multiply(lightProjection);
  let complete = oriented.clone().multiply(lightView);
  if (warp) {
    const perspective = warp(complete.clone(), nearest.clone());
    if (!perspective) return null;
    check(perspective.isMatrix4 && perspective.elements.every(Number.isFinite), 'Invalid focused perspective warp');
    oriented.premultiply(perspective);
    complete = oriented.clone().multiply(lightView);
  }
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const point of bodyB) {
    const transformed = point.clone().applyMatrix4(complete);
    min.min(transformed); max.max(transformed);
  }
  const span = max.clone().sub(min);
  if (![...min, ...max, ...span].every(Number.isFinite) || [...span].some(value => value <= 1e-12)) return null;
  const fit = new THREE.Matrix4().set(
    2 / span.x, 0, 0, -(max.x + min.x) / span.x,
    0, 2 / span.y, 0, -(max.y + min.y) / span.y,
    0, 0, 2 / span.z, -(max.z + min.z) / span.z,
    0, 0, 0, 1);
  const projection = lightToNormal.clone().multiply(fit).multiply(oriented);
  return projection.elements.every(Number.isFinite) ? projection : null;
}
