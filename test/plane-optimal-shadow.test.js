import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { planeOptimalCameraProjection, planeOptimalFootprint, planeOptimalProjection, planeRayIntersections, preparePlaneOptimalShadow, restorePlaneOptimalShadow, planeOptimalNativeFrameExtents } from '../src/plane-optimal-shadow.js';
import { projectedPointReceiverMaterial } from '../src/projected-point-material.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const reference = new THREE.Vector3();

test('plane-optimal camera projection follows source affine depth rows for infinite footprint points', () => {
  for (const normal of [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)]) {
    const view = new THREE.PerspectiveCamera(90, 1, 0.1, 50);
    view.position.copy(normal); view.updateMatrixWorld();
    const receiver = new THREE.Plane(normal, 2);
    const light = new THREE.Vector4(3, 4, 2, 0);
    const footprint = planeOptimalFootprint(view, receiver);
    if (footprint[3].w === 0) {
      const index = footprint.findIndex(p => p.w === 1);
      [footprint[3], footprint[index]] = [footprint[index], footprint[3]];
    }
    const projection = planeOptimalCameraProjection(view, receiver, light);
    assert.ok(projection);
    for (const point of footprint.slice(0, 3)) {
      const affine = new THREE.Vector4(point.x, point.y, point.z, 1).applyMatrix4(projection);
      close(affine.z / affine.w, 0.99);
    }
    const h = light.clone().divideScalar(Math.hypot(light.x, light.y, light.z));
    const perturbed = footprint[3].clone().addScaledVector(h, 10).applyMatrix4(projection);
    close(perturbed.z / perturbed.w, -1);
    const cp = view.projectionMatrix.clone().multiply(view.matrixWorldInverse);
    for (const point of footprint) {
      const expected = point.clone().applyMatrix4(cp), actual = point.clone().applyMatrix4(projection);
      close(actual.x / actual.w, expected.x / expected.w);
      close(actual.y / actual.w, expected.y / expected.w);
    }
  }
});

test('plane-optimal shadow hooks retain small footprints and preserve application replacements on restoration', () => {
  const light = new THREE.SpotLight(); light.position.set(2, 3, 4);
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const original = light.shadow.updateMatrices;
  const nativeProjection = light.shadow.camera.projectionMatrix.clone();
  preparePlaneOptimalShadow(light, view, receiver)();
  const applied = light.shadow.updateMatrices;
  const projection = light.shadow.camera.projectionMatrix.clone();
  view.position.z = -5; view.updateMatrixWorld();
  assert.equal(planeOptimalCameraProjection(view, receiver, new THREE.Vector4(2, 3, 4, 1)), null);
  preparePlaneOptimalShadow(light, view, receiver)();
  assert.equal(light.shadow.updateMatrices, applied);
  assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
  restorePlaneOptimalShadow(light); assert.equal(light.shadow.updateMatrices, original);
  assert.ok(light.shadow.camera.projectionMatrix.equals(nativeProjection));
  restorePlaneOptimalShadow(light);
  view.position.z = 5;
  preparePlaneOptimalShadow(light, view, receiver)();
  const custom = () => {}; light.shadow.updateMatrices = custom;
  restorePlaneOptimalShadow(light); assert.equal(light.shadow.updateMatrices, custom);
  light.shadow.updateMatrices = original;
  preparePlaneOptimalShadow(light, view, receiver)();
  const replacement = new THREE.Matrix4().makeScale(2, 3, 4);
  light.shadow.camera.projectionMatrix.copy(replacement);
  restorePlaneOptimalShadow(light);
  assert.ok(light.shadow.camera.projectionMatrix.equals(replacement));
  assert.throws(() => preparePlaneOptimalShadow(null, view, receiver), { code: 'E_UNSUPPORTED' });
  assert.throws(() => preparePlaneOptimalShadow(new THREE.PointLight(), view, receiver), { code: 'E_RANGE' });
});

test('point plane-optimal controller preflights one viewport and restores native layout and sampling by identity', () => {
  const light = new THREE.PointLight(); light.position.set(2, 3, 4);
  const shadow = light.shadow, originalHook = shadow.updateMatrices;
  const originalExtents = shadow.getFrameExtents(), originalViewports = shadow._viewports;
  const nativeProjection = shadow.camera.projectionMatrix.clone();
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const shader = { uniforms: { pointShadowMatrix: { value: [shadow.matrix] } }, fragmentShader: '#include <shadowmap_pars_fragment>' };
  projectedPointReceiverMaterial(new THREE.MeshPhongMaterial()).onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0]);
  const commit = preparePlaneOptimalShadow(light, view, receiver);
  assert.deepEqual(commit.frameExtents.toArray(), [1, 1]);
  commit.frameExtents.set(9, 9); // Caller cannot alter the prepared controller.
  assert.equal(shadow.getViewportCount(), 6);
  assert.equal(shadow.getFrameExtents(), originalExtents);
  assert.deepEqual(planeOptimalNativeFrameExtents(light).toArray(), [4, 2]);
  commit();
  assert.deepEqual(shadow.getFrameExtents().toArray(), [1, 1]);
  assert.equal(shadow.getViewportCount(), 1);
  assert.deepEqual(shadow.getViewport(0).toArray(), [0, 0, 1, 1]);
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [1]);
  const plannedNative = planeOptimalNativeFrameExtents(light); plannedNative.set(99, 99);
  assert.deepEqual(originalExtents.toArray(), [4, 2]);
  const projection = shadow.camera.projectionMatrix.clone();
  shadow.camera.updateProjectionMatrix(); // Simulate Three.js map allocation.
  shadow.updateMatrices(light, 0);
  assert.ok(shadow.camera.projectionMatrix.equals(projection));
  assert.ok(shadow.camera.matrixWorld.equals(new THREE.Matrix4()));
  shadow.camera.projectionMatrix.clone().multiply(shadow.camera.projectionMatrixInverse).elements
    .forEach((value, index) => close(value, new THREE.Matrix4().elements[index]));
  const world = new THREE.Vector4(0, 0, 0, 1);
  const clip = world.clone().applyMatrix4(projection), texture = world.clone().applyMatrix4(shadow.matrix);
  for (const axis of ['x', 'y', 'z']) close(texture[axis] / texture.w, 0.5 * clip[axis] / clip.w + 0.5);
  view.position.x = 1;
  preparePlaneOptimalShadow(light, view, receiver)();
  assert.ok(!shadow.camera.projectionMatrix.equals(projection));
  view.position.z = -5;
  const retained = shadow.camera.projectionMatrix.clone(), retainedHook = shadow.updateMatrices;
  const noFootprint = preparePlaneOptimalShadow(light, view, receiver);
  assert.deepEqual(noFootprint.frameExtents.toArray(), [1, 1]); noFootprint();
  assert.equal(shadow.updateMatrices, retainedHook);
  assert.ok(shadow.camera.projectionMatrix.equals(retained));
  restorePlaneOptimalShadow(light);
  assert.equal(shadow.updateMatrices, originalHook);
  assert.equal(shadow.getFrameExtents(), originalExtents);
  assert.equal(shadow._viewports, originalViewports);
  assert.equal(shadow.getViewportCount(), 6);
  assert.ok(shadow.camera.projectionMatrix.equals(nativeProjection));
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0]);
  const invisible = preparePlaneOptimalShadow(light, view, receiver);
  assert.deepEqual(invisible.frameExtents.toArray(), [4, 2]); invisible();
  assert.equal(shadow.updateMatrices, originalHook);
  restorePlaneOptimalShadow(light);
});

test('point plane-optimal restoration preserves independently replaced or edited application layout fields', () => {
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  for (const change of ['extentIdentity', 'extentX', 'extentY', 'viewports', 'count', 'hook']) {
    const light = new THREE.PointLight(); light.position.z = 4;
    const shadow = light.shadow, nativeViewports = shadow._viewports, nativeExtents = shadow._frameExtents;
    preparePlaneOptimalShadow(light, view, receiver)();
    if (change === 'extentIdentity') shadow._frameExtents = new THREE.Vector2(2, 3);
    if (change === 'extentX') shadow._frameExtents.x = 2;
    if (change === 'extentY') shadow._frameExtents.y = 3;
    if (change === 'viewports') shadow._viewports = [new THREE.Vector4(0, 0, 2, 3)];
    if (change === 'count') shadow._viewportCount = 7;
    if (change === 'hook') shadow.updateMatrices = () => {};
    const extent = shadow._frameExtents, viewports = shadow._viewports, hook = shadow.updateMatrices;
    const expectedExtent = change.startsWith('extent') ? extent : nativeExtents;
    assert.deepEqual(planeOptimalNativeFrameExtents(light).toArray(), expectedExtent.toArray());
    restorePlaneOptimalShadow(light);
    assert.equal(shadow._frameExtents, expectedExtent);
    assert.equal(shadow._viewports, change === 'viewports' ? viewports : nativeViewports);
    assert.equal(shadow.getViewportCount(), change === 'count' ? 7 : change === 'viewports' ? 1 : 6);
    if (change === 'hook') assert.equal(shadow.updateMatrices, hook);
  }
  const spot = new THREE.SpotLight(); spot.position.z = 4;
  preparePlaneOptimalShadow(spot, view, receiver)();
  assert.deepEqual(planeOptimalNativeFrameExtents(spot).toArray(), [1, 1]);
  restorePlaneOptimalShadow(spot);
});

test('plane footprint uses source cyclic finite, parallel and backward-neighbour rules', () => {
  const origin = new THREE.Vector3(0, 0, 1);
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const rays = zs => zs.map((z, i) => new THREE.Vector3([1, -1, -1, 1][i], [1, 1, -1, -1][i], z));
  const finite = planeRayIntersections(origin, rays([-1, -1, -1, -1]), receiver);
  assert.deepEqual(finite.map(p => p.toArray()), [[1, 1, 0, 1], [-1, 1, 0, 1], [-1, -1, 0, 1], [1, -1, 0, 1]]);
  assert.deepEqual(planeRayIntersections(origin, rays([1, 1, 1, 1]), receiver), []);
  assert.deepEqual(planeRayIntersections(origin, rays([0, 0, 0, 0]), receiver), []);
  assert.deepEqual(planeRayIntersections(new THREE.Vector3(), rays([-1, -1, -1, -1]), receiver), []);
  assert.deepEqual(planeRayIntersections(origin, rays([-1, 0, 1, 0]), receiver).map(p => p.toArray()), [[1, 1, 0, 1], [-1, 1, 0, 0], [1, -1, 0, 0]]);
  assert.deepEqual(planeRayIntersections(origin, rays([-1, 1, 1, -1]), receiver).map(p => p.toArray()), [[1, 1, 0, 1], [0, 2, 0, 0], [0, -2, 0, 0], [1, -1, 0, 1]]);
  const oneBack = planeRayIntersections(origin, rays([-1, 1, -1, -1]), receiver);
  assert.deepEqual(oneBack.map(p => p.toArray()), [[1, 1, 0, 1], [0, 2, 0, 0], [-2, 0, 0, 0], [-1, -1, 0, 1], [1, -1, 0, 1]]);
  const before = rays([-1, 1, 0, -1]);
  const snapshots = before.map(p => p.toArray());
  planeRayIntersections(origin, before, receiver);
  assert.deepEqual(before.map(p => p.toArray()), snapshots);
  assert.deepEqual(origin.toArray(), [0, 0, 1]);
  assert.deepEqual(receiver.normal.toArray(), [0, 0, 1]);
});

test('plane footprint unprojects source near-corner order, ignores far truncation and follows parent transforms', () => {
  const camera = new THREE.PerspectiveCamera(90, 1, 1, 2);
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 2), 20);
  const points = planeOptimalFootprint(camera, receiver);
  const expected = [[10, 10, -10, 1], [-10, 10, -10, 1], [-10, -10, -10, 1], [10, -10, -10, 1]];
  points.forEach((p, i) => p.toArray().forEach((v, j) => close(v, expected[i][j])));
  assert.deepEqual(planeOptimalFootprint(camera, new THREE.Plane(new THREE.Vector3(0, 0, 1), -10)), []);
  const parent = new THREE.Group(); parent.position.set(2, 3, 4); parent.rotation.y = 0.5; parent.scale.setScalar(2); parent.add(camera); parent.updateMatrixWorld(true);
  const transformedPlane = receiver.clone().normalize().applyMatrix4(parent.matrixWorld);
  const moved = planeOptimalFootprint(camera, transformedPlane);
  points.forEach((p, i) => {
    const target = p.clone().applyMatrix4(parent.matrixWorld);
    moved[i].toArray().forEach((v, j) => close(v, target.toArray()[j]));
  });
  const ortho = new THREE.OrthographicCamera(-2, 2, 1, -1, 1, 20);
  const orthoPoints = planeOptimalFootprint(ortho, receiver);
  // OGRE's common-origin algorithm: near-corner x=2 becomes x=20 at z=-10.
  close(orthoPoints[0].x, 20); close(orthoPoints[0].y, 10);
  const snapshot = ortho.projectionMatrix.elements.slice();
  ortho.setViewOffset(100, 100, 50, 0, 50, 100);
  assert.notDeepEqual(planeOptimalFootprint(ortho, receiver).map(p => p.toArray()), orthoPoints.map(p => p.toArray()));
  assert.notDeepEqual(ortho.projectionMatrix.elements, snapshot);
});

test('plane footprint validates malformed inputs and reports arithmetic failure separately from invisibility', () => {
  const origin = new THREE.Vector3(0, 0, 1);
  const rays = Array.from({ length: 4 }, () => new THREE.Vector3(1, 1, -1));
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  for (const value of [null, {}, new THREE.Vector3(NaN, 0, 0)]) assert.throws(() => planeRayIntersections(value, rays, receiver), { code: 'E_FORMAT' });
  for (const value of [null, {}, [], [null, ...rays.slice(1)], [{}, ...rays.slice(1)], [new THREE.Vector3(Infinity, 0, 0), ...rays.slice(1)]]) assert.throws(() => planeRayIntersections(origin, value, receiver), { code: 'E_FORMAT' });
  for (const value of [null, {}, new THREE.Plane(new THREE.Vector3(), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), Infinity), new THREE.Plane(new THREE.Vector3(1.7e308, 1.7e308, 0), 0)]) assert.throws(() => planeRayIntersections(origin, rays, value), { code: 'E_FORMAT' });
  for (const value of [null, {}, Object.assign(new THREE.Camera(), { projectionMatrix: null }), Object.assign(new THREE.Camera(), { projectionMatrix: {} }), Object.assign(new THREE.Camera(), { projectionMatrix: new THREE.Matrix4().multiplyScalar(Infinity) }), Object.assign(new THREE.Camera(), { projectionMatrix: new THREE.Matrix4().multiplyScalar(0) }), Object.assign(new THREE.Camera(), { projectionMatrix: new THREE.Matrix4().multiplyScalar(1e100) })]) assert.throws(() => planeOptimalFootprint(value, receiver), { code: 'E_FORMAT' });
  for (const scale of [0, Infinity, 1e200]) {
    const camera = new THREE.PerspectiveCamera(); camera.scale.setScalar(scale);
    assert.throws(() => planeOptimalFootprint(camera, receiver), { code: 'E_FORMAT' });
  }
  const farOrigin = new THREE.Vector3(0, 0, 1e308);
  assert.equal(planeRayIntersections(farOrigin, rays, new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e308)), null);
  const largeRays = Array.from({ length: 4 }, () => new THREE.Vector3(1, 1, -1e308));
  assert.equal(planeRayIntersections(farOrigin, largeRays, receiver), null);
  const tinyRays = Array.from({ length: 4 }, () => new THREE.Vector3(1e308, 1, -1e-308));
  assert.equal(planeRayIntersections(origin, tinyRays, receiver), null);
  const subtractOverflow = [new THREE.Vector3(1e308, 0, -1), new THREE.Vector3(1e308, 0, 1), new THREE.Vector3(1e308, 0, 1), new THREE.Vector3(1e308, 0, -1)];
  assert.equal(planeRayIntersections(origin, subtractOverflow, receiver), null, 'Backward neighbour subtraction can overflow after every initial hit remained finite');
  const horizonCamera = new THREE.Camera();
  horizonCamera.projectionMatrix.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1);
  assert.equal(planeOptimalFootprint(horizonCamera, receiver), null);
  const cornerOverflow = new THREE.Camera();
  cornerOverflow.position.x = 1e308;
  cornerOverflow.projectionMatrix.makeScale(1e-308, 1e308, 1);
  assert.equal(planeOptimalFootprint(cornerOverflow, receiver), null);
  const divisionOverflow = new THREE.Camera();
  divisionOverflow.projectionMatrix.makeScale(1e-250, 1e100, 1e100);
  divisionOverflow.projectionMatrix.elements[15] = 1e100;
  assert.equal(planeOptimalFootprint(divisionOverflow, receiver), null);
});

test('plane footprint keeps horizon directions homogeneous and feeds a finite projection reference', () => {
  const camera = new THREE.PerspectiveCamera(90, 1, 1, 20);
  camera.position.y = 1;
  const receiver = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const footprint = planeOptimalFootprint(camera, receiver);
  assert.deepEqual(footprint.map(p => p.w), [0, 0, 1, 1]);
  assert.ok(footprint.every(p => p.y === 0 && p.z < 0));
  const opposite = planeOptimalFootprint(camera, receiver.clone().negate());
  footprint.forEach((p, i) => assert.deepEqual(p.toArray(), opposite[i].toArray()));
  const last = footprint[3];
  const referencePoint = new THREE.Vector3(last.x, last.y, last.z);
  const viewProjection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const matrix = planeOptimalProjection(viewProjection, receiver, new THREE.Vector4(1, 4, 2, 0), referencePoint, camera.near);
  assert.ok(matrix);
  for (const point of footprint) {
    const expected = point.clone().applyMatrix4(viewProjection), actual = point.clone().applyMatrix4(matrix);
    close(actual.x / actual.w, expected.x / expected.w);
    close(actual.y / actual.w, expected.y / expected.w);
  }
  close(referencePoint.clone().applyMatrix4(matrix).z, 0.99);
});
function projection() {
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
  camera.position.set(2, 5, 8); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  return camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
}

test('plane-optimal directional and positional homographies preserve screen coordinates and source depth constraints', () => {
  const view = projection();
  for (const light of [new THREE.Vector4(1, 2, 3, 0), new THREE.Vector4(3, 7, 2, 1)]) {
    const original = [view.elements.slice(), plane.normal.toArray(), light.toArray(), reference.toArray()];
    const matrix = planeOptimalProjection(view, plane, light, reference, 0.1);
    assert.ok(matrix?.isMatrix4);
    for (const point of [reference, new THREE.Vector3(1, 0, 2), new THREE.Vector3(-3, 0, 1)]) {
      const expected = point.clone().applyMatrix4(view), actual = point.clone().applyMatrix4(matrix);
      close(actual.x, expected.x); close(actual.y, expected.y); close(actual.z, 0.99);
      const ray = light.w === 0 ? new THREE.Vector3(light.x, light.y, light.z) : new THREE.Vector3(light.x, light.y, light.z).sub(point);
      const displaced = point.clone().addScaledVector(ray, 0.01).applyMatrix4(matrix);
      close(displaced.x, actual.x); close(displaced.y, actual.y);
    }
    const h = light.clone();
    if (h.w === 0) h.divideScalar(Math.hypot(h.x, h.y, h.z));
    const q = new THREE.Vector4(0, 0, 0, 1);
    const perturbed = h.w === 0 ? q.clone().addScaledVector(h, 10) : h.clone().addScaledVector(q.clone().sub(h), 0.005 / Math.abs(h.y));
    const clip = perturbed.clone().applyMatrix4(matrix);
    close(clip.z / clip.w, -1);
    const hole = h.clone().applyMatrix4(matrix);
    close(hole.x, 0); close(hole.y, 0); close(hole.w, 0);
    assert.deepEqual([view.elements, plane.normal.toArray(), light.toArray(), reference.toArray()], original);
  }
});

test('plane-optimal handles translated, tilted and rescaled planes, light orientation and homogeneous sign', () => {
  const view = projection();
  for (const normal of [new THREE.Vector3(0, 2, 0), new THREE.Vector3(1, 2, 3), new THREE.Vector3(0, -1, 0)]) {
    const receiver = new THREE.Plane(normal, -2);
    const point = normal.clone().multiplyScalar(2 / normal.lengthSq());
    for (const light of [new THREE.Vector4(1, 4, 2, 0), new THREE.Vector4(-1, -4, -2, 0), new THREE.Vector4(1, 8, 3, 1)]) {
      const matrix = planeOptimalProjection(view, receiver, light, point, 0.1);
      assert.ok(matrix);
      const clip = new THREE.Vector4(...point.toArray(), 1).applyMatrix4(matrix);
      assert.ok(clip.w > 0); close(clip.z / clip.w, 0.99);
      const actual = point.clone().applyMatrix4(matrix), expected = point.clone().applyMatrix4(view);
      close(actual.x, expected.x); close(actual.y, expected.y);
    }
  }
});

test('plane-optimal has an independently calculated orthographic matrix and respects world-unit changes', () => {
  const receiver = new THREE.Plane(new THREE.Vector3(0, 0, 1), 2);
  const point = new THREE.Vector3(0, 0, -2);
  const light = new THREE.Vector4(0, 0, 1, 0);
  const matrix = planeOptimalProjection(new THREE.Matrix4(), receiver, light, point, 0.1);
  // Identity viewing projection, z=-2 receiver, perturbed z=8:
  // 0.99 - (1.99/10)(z+2) = 0.592 - 0.199z.
  const expected = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.199, 0.592, 0, 0, 0, 1);
  matrix.elements.forEach((value, index) => close(value, expected.elements[index]));
  const view = projection();
  const sourceLight = new THREE.Vector4(3, 7, 2, 1);
  const source = planeOptimalProjection(view, plane, sourceLight, reference, 0.1);
  for (const units of [0.001, 1000]) {
    const worldToOriginal = new THREE.Matrix4().makeScale(1 / units, 1 / units, 1 / units);
    const scaledView = view.clone().multiply(worldToOriginal);
    const scaledLight = new THREE.Vector4(3 * units, 7 * units, 2 * units, 1);
    const scaled = planeOptimalProjection(scaledView, plane, scaledLight, reference, 0.1 * units);
    const actual = new THREE.Vector3(units, 2 * units, -units).applyMatrix4(scaled);
    const original = new THREE.Vector3(1, 2, -1).applyMatrix4(source);
    for (const axis of ['x', 'y', 'z']) close(actual[axis], original[axis]);
  }
});

test('plane-optimal rejects malformed human inputs without mutating them', () => {
  const args = [projection(), plane, new THREE.Vector4(1, 2, 3, 0), reference, 0.1];
  for (const [index, values] of [
    [0, [null, {}, new THREE.Matrix4().multiplyScalar(Infinity)]],
    [1, [null, {}, new THREE.Plane(new THREE.Vector3(), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), NaN), new THREE.Plane(new THREE.Vector3(1.7e308, 1.7e308, 0), 0)]],
    [2, [null, {}, new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(1, 2, 3, 2), new THREE.Vector4(Infinity, 1, 2, 1), new THREE.Vector4(1.7e308, 1.7e308, 0, 0)]],
    [3, [null, {}, new THREE.Vector3(NaN, 0, 0), new THREE.Vector3(0, 1, 0)]],
    [4, [0, -1, NaN, Infinity, '0.1']]
  ]) for (const value of values) {
    const input = args.slice(); input[index] = value;
    assert.throws(() => planeOptimalProjection(...input), { code: 'E_FORMAT' });
  }
});

test('plane-optimal returns null for coplanar lights, view horizons, singular matrices and overflow', () => {
  const view = projection();
  for (const light of [new THREE.Vector4(1, 0, 0, 0), new THREE.Vector4(1, 0, 2, 1)]) {
    assert.equal(planeOptimalProjection(view, plane, light, reference, 0.1), null);
  }
  const light = new THREE.Vector4(0, 1, 0, 0);
  const horizon = new THREE.PerspectiveCamera(60, 1, 0.1, 100).projectionMatrix;
  assert.equal(planeOptimalProjection(horizon, plane, light, reference, 0.1), null, 'The reference lies on the nonzero viewing projection horizon');
  assert.equal(planeOptimalProjection(horizon, plane, light, new THREE.Vector3(0, 0, -1), 0.1), null, 'A camera on the receiver plane has no invertible plane homography');
  assert.equal(planeOptimalProjection(new THREE.Matrix4().multiplyScalar(0), plane, light, reference, 0.1), null);
  const singular = new THREE.Matrix4(); singular.elements[0] = 0;
  assert.equal(planeOptimalProjection(singular, plane, light, reference, 0.1), null);
  assert.equal(planeOptimalProjection(view, plane, light, reference, Number.MAX_VALUE), null);
  const overflow = new THREE.Matrix4().multiplyScalar(1e308);
  assert.equal(planeOptimalProjection(overflow, plane, new THREE.Vector4(0, 1e308, 0, 1), reference, 0.1), null);
  assert.equal(planeOptimalProjection(new THREE.Matrix4().multiplyScalar(1e100), plane, light, reference, 0.1), null, 'A nonfinite determinant cannot be inverted safely by Three.js');
  const farPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e308);
  assert.equal(planeOptimalProjection(view, farPlane, new THREE.Vector4(0, 1e308, 0, 1), new THREE.Vector3(0, -1e308, 0), 0.1), null);
  assert.equal(planeOptimalProjection(view, plane, new THREE.Vector4(0, 1, 0, 1), reference, Number.MIN_VALUE), null, 'An underflowed near offset gives a singular depth row');
});
