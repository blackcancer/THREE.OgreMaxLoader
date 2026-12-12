import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { convexHullPlanes, focusedDirectionalBodies, focusedProjection, focusedSpotBodies, focusedViewBox, intersectHalfspaces } from '../src/focused-shadow.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const box = (min, max) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));

test('focused volume includes newly clipped frustum vertices, not merely original corners', () => {
  const view = new THREE.PerspectiveCamera(90, 1, 1, 10);
  const points = focusedViewBox(view, box([-10, -10, -3], [10, 10, -2]));
  assert.equal(points.length, 8);
  const slabs = new Map();
  for (const p of points) {
    const depth = -Math.round(p.z);
    if (!slabs.has(depth)) slabs.set(depth, []);
    slabs.get(depth).push(p);
    near(Math.abs(p.x), depth);
    near(Math.abs(p.y), depth);
  }
  assert.equal(slabs.get(2).length, 4);
  assert.equal(slabs.get(3).length, 4);
  assert.equal(focusedViewBox(view, box([20, 20, -3], [30, 30, -2])).length, 0);
});

test('focused depth clipping, camera transform, tangent contact and empty bounds', () => {
  const view = new THREE.PerspectiveCamera(90, 1, 1, 10);
  view.position.set(3, 2, 0);
  const bounds = box([-10, -10, -4], [10, 10, -2]);
  const points = focusedViewBox(view, bounds, 3);
  assert.equal(points.length, 8);
  assert.deepEqual([...new Set(points.map(p => Math.round(p.z)))].sort((a, b) => a - b), [-3, -2]);
  for (const p of points) {
    near(Math.abs(p.x - 3), -p.z);
    near(Math.abs(p.y - 2), -p.z);
  }
  const tangent = focusedViewBox(view, box([4, 2, -1], [5, 3, -1]));
  assert.ok(tangent.length > 0);
  assert.ok(tangent.every(p => Math.abs(p.z + 1) < 1e-8));
  assert.deepEqual(focusedViewBox(view, new THREE.Box3()), []);
  assert.deepEqual(focusedViewBox(view, bounds, 1), []);
});

test('half-space intersection validates inputs, de-duplicates vertices and rejects open/empty bodies', () => {
  const x = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  const planes = [x, new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Plane(new THREE.Vector3(0, -1, 0), 1),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)];
  assert.equal(intersectHalfspaces([...planes, x.clone()]).length, 8);
  assert.deepEqual(intersectHalfspaces([x]), []);
  assert.deepEqual(intersectHalfspaces([...planes, new THREE.Plane(new THREE.Vector3(1, 0, 0), -2)]), []);
  const tilted = new THREE.Vector3(1, 1, 1e-6).normalize();
  assert.deepEqual(intersectHalfspaces([
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -1e308),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -1e308),
    new THREE.Plane(tilted, 1e308)
  ]), [], 'Overflowing plane intersections cannot become shadow-volume vertices');
  for (const invalid of [null, new THREE.Plane(new THREE.Vector3(), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), NaN)]) {
    assert.throws(() => intersectHalfspaces([invalid]), /clipping plane/);
  }
  const view = new THREE.PerspectiveCamera();
  assert.throws(() => focusedViewBox({}, box([0, 0, 0], [1, 1, 1])), /camera and bounds/);
  assert.throws(() => focusedViewBox(view, {}), /camera and bounds/);
  assert.throws(() => focusedViewBox(view, box([0, 0, 0], [1, 1, 1]), -1), /far distance/);
  assert.throws(() => focusedViewBox(view, box([0, 0, 0], [1, 1, 1]), Infinity), /far distance/);
  assert.throws(() => focusedViewBox(view, box([0, 0, -2], [Infinity, 1, -1])), /bounds/);
});

test('focused projection fits a clipped body to light clip space without changing the default view', () => {
  const view = new THREE.PerspectiveCamera(70, 1, 1, 50);
  view.position.set(1, 2, 8); view.lookAt(0, 0, 0); view.updateMatrixWorld();
  const light = new THREE.OrthographicCamera(-20, 20, 20, -20, 1, 100);
  light.position.set(5, 9, 12); light.lookAt(0, 0, 0); light.updateMatrixWorld();
  const body = focusedViewBox(view, box([-2, -2, -2], [2, 2, 2]));
  assert.equal(body.length, 8);
  const originalView = light.matrixWorldInverse.clone();
  const originalProjection = light.projectionMatrix.clone();
  const projection = focusedProjection(view, originalView, originalProjection, body, body);
  assert.ok(projection?.isMatrix4);
  assert.deepEqual(light.matrixWorldInverse.elements, originalView.elements);
  assert.deepEqual(light.projectionMatrix.elements, originalProjection.elements);
  const final = projection.clone().multiply(originalView);
  const transformed = body.map(point => point.clone().applyMatrix4(final));
  for (const axis of ['x', 'y', 'z']) {
    near(Math.min(...transformed.map(p => p[axis])), -1);
    near(Math.max(...transformed.map(p => p[axis])), 1);
  }
  assert.ok(projection.elements.every(Number.isFinite));
});

test('directional focused body clips receivers and extrudes toward the light', () => {
  const view = new THREE.PerspectiveCamera(90, 1, 1, 20);
  const scene = box([-10, -10, -8], [10, 10, -1]);
  const receivers = box([-2, -2, -4], [2, 2, -2]);
  const direction = new THREE.Vector3(0, 0, -1);
  const { bodyB, bodyLVS } = focusedDirectionalBodies(view, scene, receivers, direction, 5);
  assert.ok(bodyB.length > 0 && bodyLVS.length > 0);
  assert.equal(bodyB.length % 2, 0);
  for (let i = 0; i < bodyB.length / 2; i++) {
    near(bodyB[i].x, bodyB[i + bodyB.length / 2].x);
    near(bodyB[i].y, bodyB[i + bodyB.length / 2].y);
    near(bodyB[i].z + 5, bodyB[i + bodyB.length / 2].z);
    assert.ok(bodyB[i].z >= -5);
  }
  assert.ok(bodyLVS.some(point => point.z < -5));
  const automatic = focusedDirectionalBodies(view, scene, receivers, direction);
  near(automatic.bodyB[automatic.bodyB.length / 2].z - automatic.bodyB[0].z, 3000);
  assert.deepEqual(focusedDirectionalBodies(view, new THREE.Box3(), receivers, direction), { bodyB: [], bodyLVS: [] });
  assert.deepEqual(focusedDirectionalBodies(view, scene, new THREE.Box3(), direction), { bodyB: [], bodyLVS: [] });
});

test('directional focused body rejects malformed input and overflow before projection', () => {
  const view = new THREE.PerspectiveCamera(60, 1, 1, 20);
  const bounds = box([-2, -2, -4], [2, 2, -2]);
  const direction = new THREE.Vector3(0, 0, -1);
  assert.throws(() => focusedDirectionalBodies({}, bounds, bounds, direction), /body inputs/);
  assert.throws(() => focusedDirectionalBodies(view, {}, bounds, direction), /body inputs/);
  assert.throws(() => focusedDirectionalBodies(view, bounds, bounds, new THREE.Vector3()), /unit direction/);
  assert.throws(() => focusedDirectionalBodies(view, bounds, bounds, new THREE.Vector3(NaN, 0, 0)), /unit direction/);
  assert.throws(() => focusedDirectionalBodies(view, bounds, bounds, direction, -1), /far distance/);
  view.near = 0;
  assert.throws(() => focusedDirectionalBodies(view, bounds, bounds, direction), /near plane/);
  view.near = 1e38;
  assert.throws(() => focusedDirectionalBodies(view, bounds, bounds, direction), /extrusion overflow/);
});

test('convex hull extension retains only outward planes and rejects degenerate input', () => {
  const corners = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    corners.push(new THREE.Vector3(x, y, z));
  }
  const planes = convexHullPlanes([...corners, new THREE.Vector3()]);
  assert.equal(planes.length, 6);
  assert.ok(corners.every(point => planes.every(plane => plane.distanceToPoint(point) >= -1e-8)));
  assert.ok(planes.some(plane => plane.distanceToPoint(new THREE.Vector3(2, 0, 0)) < -0.9));
  assert.deepEqual(convexHullPlanes(corners.slice(0, 3)), []);
  assert.deepEqual(convexHullPlanes(corners.filter(point => point.z === -1)), []);
  assert.throws(() => convexHullPlanes({}), /hull points/);
  assert.throws(() => convexHullPlanes([new THREE.Vector3(NaN, 0, 0)]), /hull points/);
});

test('spot focused bodies extend view region toward light and clip by light frustum and scene', () => {
  const view = new THREE.PerspectiveCamera(70, 1, 1, 20);
  const light = new THREE.PerspectiveCamera(100, 1, 0.1, 30);
  light.position.set(4, 0, 1); light.lookAt(0, 0, -4); light.updateMatrixWorld();
  const lightFrustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
  const scene = box([-8, -5, -9], [8, 5, -1]);
  const { bodyB, bodyLVS } = focusedSpotBodies(view, scene, lightFrustum, light.position);
  assert.ok(bodyB.length >= 8 && bodyLVS.length >= 8);
  const inside = point => ['x', 'y', 'z'].every(axis => point[axis] >= scene.min[axis] - 1e-7 && point[axis] <= scene.max[axis] + 1e-7)
    && lightFrustum.planes.every(plane => plane.distanceToPoint(point) >= -1e-7);
  assert.ok(bodyB.every(inside));
  assert.ok(bodyLVS.every(inside));
  const focus = focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, bodyB, bodyLVS);
  assert.ok(focus?.elements.every(Number.isFinite));
  const empty = focusedSpotBodies(view, new THREE.Box3(), lightFrustum, light.position);
  assert.deepEqual(empty, { bodyB: [], bodyLVS: [] });
  assert.deepEqual(focusedSpotBodies(view, box([100, 100, 100], [101, 101, 101]), lightFrustum, light.position), empty);
  assert.deepEqual(focusedSpotBodies(view, box([-1, -1, -2], [1, 1, -2]), lightFrustum,
    new THREE.Vector3(0, 0, -2)).bodyB, [], 'Coplanar view and light have no closed caster hull');
  assert.throws(() => focusedSpotBodies({}, scene, lightFrustum, light.position), /spotlight body inputs/);
  assert.throws(() => focusedSpotBodies(view, scene, {}, light.position), /spotlight body inputs/);
  assert.throws(() => focusedSpotBodies(view, scene, lightFrustum, new THREE.Vector3(Infinity, 0, 0)), /spotlight body inputs/);
});

test('focused projection chooses nearest LVS point and falls back for empty or flat bodies', () => {
  const view = new THREE.PerspectiveCamera(60, 1, 1, 20);
  const light = new THREE.PerspectiveCamera(70, 1, 0.5, 50);
  light.position.set(3, 4, 10); light.lookAt(0, 0, 0); light.updateMatrixWorld();
  const body = [new THREE.Vector3(-1, -1, -3), new THREE.Vector3(1, 2, -6),
    new THREE.Vector3(2, -1, -4), new THREE.Vector3(-2, 1, -5)];
  const projection = focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, body,
    [body[1], body[0], body[3]]);
  assert.ok(projection?.elements.every(Number.isFinite));
  const reversed = focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, body,
    [body[3], body[0], body[1]]);
  assert.deepEqual(projection.elements, reversed.elements);
  assert.ok(focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, body, [])?.isMatrix4);
  const cube = [new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1),
    new THREE.Vector3(-1, 1, 1), new THREE.Vector3(1, -1, -1)];
  assert.ok(focusedProjection(view, new THREE.Matrix4(), new THREE.Matrix4(), cube, cube)?.isMatrix4,
    'An eye ray parallel to the light-space Y axis uses the documented fallback direction');
  const tiny = [new THREE.Vector3(0, -1, -1), new THREE.Vector3(1e-308, 1, 1),
    new THREE.Vector3(0, 1, -1), new THREE.Vector3(1e-308, -1, 1)];
  assert.equal(focusedProjection(view, new THREE.Matrix4(), new THREE.Matrix4().makeScale(1e308, 1, 1), tiny, cube), null,
    'Finite inputs must not commit an overflowing final projection');
  assert.equal(focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, [], body), null);
  assert.equal(focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix,
    [body[0], body[0].clone()], body), null);
  assert.throws(() => focusedProjection({}, light.matrixWorldInverse, light.projectionMatrix, body, body), /projection inputs/);
  assert.throws(() => focusedProjection(view, {}, light.projectionMatrix, body, body), /projection inputs/);
  assert.throws(() => focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix, {}, body), /projection inputs/);
  assert.throws(() => focusedProjection(view, light.matrixWorldInverse, light.projectionMatrix,
    [new THREE.Vector3(NaN, 0, 0)], body), /Nonfinite/);
  assert.throws(() => focusedProjection(view, light.matrixWorldInverse,
    new THREE.Matrix4().makeScale(Infinity, 1, 1), body, body), /Nonfinite/);
});
