import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pointShadowCamera, pointShadowDirection, preparePointShadow } from '../src/point-shadow.js';
import { light as xmlLight, scene } from '../src/scene.js';
import { xml, context } from './helpers.js';
import { preparePlaneOptimalShadow, restorePlaneOptimalShadow, planeOptimalNativeFrameExtents } from '../src/plane-optimal-shadow.js';
import { projectedPointReceiverMaterial } from '../src/projected-point-material.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('point XML direction retains final raw normal and follows parent orientation, not scale or shadow-camera aim', () => {
  const point = xmlLight(xml('<light type="point"><normal x="1"/><normal z="-2"/></light>'), context());
  assert.deepEqual(point.userData.ogrePointDirection, [0, 0, -2]);
  const clone = point.clone(); assert.deepEqual(clone.userData.ogrePointDirection, [0, 0, -2]);
  assert.notEqual(clone.userData.ogrePointDirection, point.userData.ogrePointDirection);
  const parent = new THREE.Group(); parent.rotation.y = Math.PI / 2; parent.scale.set(2, 3, 4); parent.add(point);
  point.rotation.x = 0.7;
  pointShadowDirection(point).toArray().forEach((v, i) => close(v, [-2, 0, 0][i]));
  assert.deepEqual(point.userData.ogrePointDirection, [0, 0, -2]);
  assert.deepEqual(pointShadowDirection(new THREE.PointLight()).toArray(), [0, 0, -1]);
  assert.deepEqual(pointShadowDirection(clone).toArray(), [0, 0, -2]);
  const dot = xmlLight(xml('<light type="point"><normal x="1"/><normal z="-2"/></light>'), { ...context(), sceneDialect: 'dotscene' });
  assert.deepEqual(dot.userData.ogrePointDirection, [1, 0, 0]);
  const root = scene(xml('<scene upAxis="z" unitsPerMeter="1000"><nodes><node><rotation axisX="0" axisY="1" axisZ="0" angle="1.5707963267948966"/><scale x="2" y="3" z="4"/><light name="point" type="point"><normal z="-2"/></light></node></nodes></scene>'), { ...context(), convertCoordinates: true }).root;
  const angle = Math.fround(1.5707963267948966);
  pointShadowDirection(root.getObjectByName('point')).toArray()
    .forEach((v, i) => close(v, [-2 * Math.sin(angle), -2 * Math.cos(angle), 0][i]));
});

test('point direction rejects malformed repeated XML and mutated metadata without hiding an earlier invalid normal', () => {
  for (const content of ['<normal/>', '<normal x="oops"/><normal z="-1"/>', '<normal x="1.7e308" y="1.7e308"/>']) {
    assert.throws(() => xmlLight(xml(`<light type="point">${content}</light>`), context()), { code: 'E_FORMAT' });
  }
  for (const value of [undefined, null, {}, [], [1, 2], [1, 2, 3, 4], ['1', 0, 0], [NaN, 0, 0], [0, 0, 0], [1.7e308, 1.7e308, 0]]) {
    const point = new THREE.PointLight(); point.userData.ogrePointDirection = value;
    assert.throws(() => pointShadowDirection(point), { code: 'E_FORMAT' });
  }
  for (const value of [null, {}, new THREE.SpotLight()]) assert.throws(() => pointShadowDirection(value), { code: 'E_FORMAT' });
  const point = new THREE.PointLight(), parent = new THREE.Group(); parent.quaternion.x = NaN; parent.add(point);
  assert.throws(() => pointShadowDirection(point), { code: 'E_FORMAT' });
});

test('source point uniform camera has an independent 120-degree matrix and separates clipping from coverage', () => {
  const light = new THREE.PointLight(); light.position.z = 4; light.distance = 40;
  const view = new THREE.PerspectiveCamera(60, 1, 0.5, 100); view.position.z = 5;
  const sourceProjection = light.shadow.camera.projectionMatrix.clone(), hook = light.shadow.updateMatrices;
  const camera = pointShadowCamera(light, view, 0.6);
  assert.equal(camera.fov, 120); assert.equal(camera.aspect, 1); assert.equal(camera.near, 0.5); assert.equal(camera.far, 40);
  assert.deepEqual(camera.position.toArray(), [0, 0, 4]);
  camera.getWorldDirection(new THREE.Vector3()).toArray().forEach((v, i) => close(v, [0, 0, -1][i]));
  const expected = new THREE.Matrix4().set(1 / Math.sqrt(3), 0, 0, 0, 0, 1 / Math.sqrt(3), 0, 0,
    0, 0, -40.5 / 39.5, -40 / 39.5, 0, 0, -1, 0);
  camera.projectionMatrix.elements.forEach((value, index) => close(value, expected.elements[index]));
  assert.equal(light.shadow.updateMatrices, hook); assert.equal(light.shadow.getViewportCount(), 6);
  assert.ok(light.shadow.camera.projectionMatrix.equals(sourceProjection));
  light.position.set(2, 3, 4);
  const defaults = pointShadowCamera(light, view, 0.6);
  const explicit = pointShadowCamera(light, view, 0.6, 1, 10);
  const expectedTarget = new THREE.Vector3(0, 0, -1);
  const expectedDirection = expectedTarget.sub(light.position).normalize();
  explicit.getWorldDirection(new THREE.Vector3()).toArray().forEach((v, i) => close(v, expectedDirection.toArray()[i]));
  assert.equal(defaults.far, explicit.far, 'XML coverage does not replace attenuation clipping');
  assert.ok(!defaults.quaternion.equals(explicit.quaternion));
});

test('point source range and view near convert to world units, including orthographic views and vertical aim', () => {
  const light = new THREE.PointLight(); light.position.y = 4;
  light.distance = 90; light.userData.ogreAttenuation = { range: 40000 };
  const parent = new THREE.Group(); parent.scale.setScalar(2);
  const view = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.2, 100); parent.add(view);
  const camera = pointShadowCamera(light, view, 0, 1000, 10000);
  close(camera.near, 0.4); close(camera.far, 40);
  assert.deepEqual(camera.up.toArray(), [0, 0, 1]);
  camera.getWorldDirection(new THREE.Vector3()).toArray().forEach((v, i) => close(v, [0, -1, 0][i]));
  assert.deepEqual(light.position.toArray(), [0, 4, 0]);
  assert.deepEqual(parent.scale.toArray(), [2, 2, 2]);
  const other = new THREE.Group(); other.position.set(2, 3, 4); other.add(light);
  const moved = pointShadowCamera(light, view, 0, 1000);
  assert.deepEqual(moved.position.toArray(), [2, 7, 4]);
});

test('zero point attenuation range uses pinned OGRE infinite-depth coefficients, not a native cube or NaN matrix', () => {
  const light = new THREE.PointLight(); light.position.z = 4;
  const view = new THREE.PerspectiveCamera(60, 1, 0.5, 100);
  for (const metadata of [undefined, { range: 0 }]) {
    light.userData.ogreAttenuation = metadata;
    const camera = pointShadowCamera(light, view, 0.6);
    assert.equal(camera.far, Infinity);
    close(camera.projectionMatrix.elements[10], -0.99999);
    close(camera.projectionMatrix.elements[14], -0.999995);
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    camera.projectionMatrix.clone().multiply(camera.projectionMatrixInverse).elements
      .forEach((v, i) => close(v, new THREE.Matrix4().elements[i]));
    const farPoint = new THREE.Vector3(0, 0, -1e10).applyMatrix4(camera.projectionMatrix);
    assert.ok(farPoint.z < 1 && farPoint.z > 0.99);
  }
});

test('point uniform commits preserve source view and restore native camera parameters across plane setup changes', () => {
  const light = new THREE.PointLight(); light.position.set(2, 0, 4); light.distance = 40;
  const shadow = light.shadow, nativeHook = shadow.updateMatrices, nativeProjection = shadow.camera.projectionMatrix.clone();
  const nativeParameters = ['fov', 'aspect', 'near', 'far'].map(field => shadow.camera[field]);
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const shader = { uniforms: { pointShadowMatrix: { value: [shadow.matrix] } }, fragmentShader: '#include <shadowmap_pars_fragment>' };
  projectedPointReceiverMaterial(new THREE.MeshPhongMaterial()).onBeforeCompile(shader, {});
  const commit = preparePointShadow(light, view, 0.6);
  assert.equal(shadow.updateMatrices, nativeHook); assert.deepEqual(commit.frameExtents.toArray(), [1, 1]);
  commit();
  assert.equal(shadow.camera.fov, 120); assert.equal(shadow.getViewportCount(), 1);
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [1]);
  const sourceCamera = pointShadowCamera(light, view, 0.6);
  assert.ok(shadow.camera.matrixWorld.equals(sourceCamera.matrixWorld));
  assert.ok(shadow.camera.matrixWorldInverse.equals(sourceCamera.matrixWorldInverse));
  const projection = shadow.camera.projectionMatrix.clone();
  shadow.camera.updateProjectionMatrix(); shadow.updateMatrices(light, 3);
  assert.ok(shadow.camera.projectionMatrix.equals(projection));
  const origin = new THREE.Vector4(0, 0, 0, 1);
  const worldClip = origin.clone().applyMatrix4(shadow.camera.matrixWorldInverse).applyMatrix4(projection);
  const texture = origin.clone().applyMatrix4(shadow.matrix);
  for (const axis of ['x', 'y', 'z']) close(texture[axis] / texture.w, 0.5 * worldClip[axis] / worldClip.w + 0.5);
  view.position.x = 1;
  preparePointShadow(light, view, 0.6)();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  preparePlaneOptimalShadow(light, view, plane)();
  assert.deepEqual(['fov', 'aspect', 'near', 'far'].map(field => shadow.camera[field]), nativeParameters);
  preparePointShadow(light, view, 0.6)();
  shadow.camera.fov = 72;
  restorePlaneOptimalShadow(light);
  assert.equal(shadow.camera.fov, 72, 'Caller-edited parameter remains caller-owned');
  assert.deepEqual(['aspect', 'near', 'far'].map(field => shadow.camera[field]), nativeParameters.slice(1));
  assert.ok(shadow.camera.projectionMatrix.equals(nativeProjection));
  assert.equal(shadow.updateMatrices, nativeHook); assert.equal(shadow.getViewportCount(), 6);
  assert.deepEqual(planeOptimalNativeFrameExtents(light).toArray(), [4, 2]);
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0]);
});

test('point uniform camera rejects malformed, coincident, singular and overflowing inputs before shadow mutation', () => {
  const light = new THREE.PointLight(); light.position.z = 4; light.distance = 40;
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const args = [light, view, 0.6, 1, 0];
  for (const [index, values] of [[0, [null, {}, new THREE.SpotLight()]], [1, [null, {}]], [2, [NaN, Infinity, '0.6']], [3, [0, -1, Infinity, '1']], [4, [-1, NaN, '2']]]) {
    for (const value of values) { const input = args.slice(); input[index] = value; assert.throws(() => pointShadowCamera(...input), { code: 'E_FORMAT' }); }
  }
  for (const value of [-1, NaN, Infinity, 0.05, 0.1]) {
    light.distance = value;
    assert.throws(() => pointShadowCamera(light, view, 0.6), { code: 'E_RANGE' });
  }
  light.distance = 40;
  for (const value of ['40', null, {}, NaN, Infinity, -1]) {
    light.userData.ogreAttenuation = { range: value };
    assert.throws(() => pointShadowCamera(light, view, 0.6), { code: 'E_RANGE' });
  }
  delete light.userData.ogreAttenuation;
  for (const value of [0, -1, Infinity, NaN, '0.1', 1e-50]) {
    view.near = value; assert.throws(() => pointShadowCamera(light, view, 0.6), { code: 'E_RANGE' });
  }
  view.near = 0.1;
  light.position.copy(view.position);
  assert.throws(() => pointShadowCamera(light, view, 0), { code: 'E_RANGE' });
  light.position.z = 4;
  assert.throws(() => pointShadowCamera(light, view, 1e308), { code: 'E_RANGE' });
  light.position.x = 1e39;
  assert.throws(() => pointShadowCamera(light, view, 0.6), { code: 'E_RANGE' });
  light.position.x = 0; view.near = 1e-308;
  assert.throws(() => pointShadowCamera(light, view, 0.6, 1, 1), { code: 'E_RANGE' });
  view.near = 0.1; view.scale.setScalar(0);
  assert.throws(() => pointShadowCamera(light, view, 0.6), { code: 'E_RANGE' });
  assert.equal(light.shadow.getViewportCount(), 6);
});
