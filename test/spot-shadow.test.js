import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { spotShadowCamera, prepareSpotShadow } from '../src/spot-shadow.js';
import { restorePlaneOptimalShadow } from '../src/plane-optimal-shadow.js';
import { light as xmlLight } from '../src/scene.js';
import { context, xml } from './helpers.js';

test('XML spot clips follow view near and independently converted source range, including finite infinite-depth math', () => {
  const light = xmlLight(xml('<light type="spot"><lightRange inner="0.5" outer="1"/><lightAttenuation range="40000"/></light>'), context());
  const view = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.2, 100), parent = new THREE.Group(); parent.scale.setScalar(2); parent.add(view);
  const finite = spotShadowCamera(light, 512, view, 1000);
  assert.equal(finite.near, 0.4); assert.equal(finite.far, 40);
  const half = 0.4 * Math.tan(0.6), expected = new THREE.Matrix4().makePerspective(-half, half, half, -half, 0.4, 40);
  finite.projectionMatrix.elements.forEach((v, i) => assert.ok(Math.abs(v - expected.elements[i]) < 1e-10));
  light.userData.ogreAttenuation.range = 0;
  const infinite = spotShadowCamera(light, 512, view, 1000);
  assert.equal(infinite.far, Infinity); assert.equal(infinite.near, 0.4);
  assert.ok(Math.abs(infinite.projectionMatrix.elements[10] + 0.99999) < 1e-10);
  assert.ok(Math.abs(infinite.projectionMatrix.elements[14] + 0.799996) < 1e-10);
  const identity = infinite.projectionMatrix.clone().multiply(infinite.projectionMatrixInverse);
  identity.elements.forEach((v, i) => assert.ok(Math.abs(v - new THREE.Matrix4().elements[i]) < 1e-10));
  assert.throws(() => spotShadowCamera(light, 512), /active camera/);
  for (const range of [-1, '40', NaN, Infinity, 100, 400]) {
    light.userData.ogreAttenuation.range = range;
    assert.throws(() => spotShadowCamera(light, 512, view, 1000), { code: 'E_RANGE' });
  }
  const native = new THREE.SpotLight(); native.distance = 40;
  const fallback = spotShadowCamera(native, 512, view, 1000);
  assert.equal(fallback.far, 40, 'Native range is already expressed in output units');
  for (const units of [0, -1, NaN, Infinity, '1']) assert.throws(() => spotShadowCamera(native, 512, view, units), { code: 'E_RANGE' });
  for (const invalid of [null, {}, new THREE.Group()]) assert.throws(() => spotShadowCamera(native, 512, invalid), { code: 'E_FORMAT' });
  for (const near of [0, -1, NaN, Infinity, Number.MIN_VALUE, '1']) {
    const bad = new THREE.PerspectiveCamera(); bad.near = near;
    assert.throws(() => spotShadowCamera(native, 512, bad), { code: 'E_RANGE' });
  }
  for (const range of [-1, NaN, Infinity, '40']) {
    native.distance = range;
    assert.throws(() => spotShadowCamera(native, 512, view), { code: 'E_RANGE' });
  }
});

test('spot orientation preview is detached, source-derived and owns its camera until native restoration', () => {
  const light = xmlLight(xml('<light type="spot"><position x="2" y="3" z="4"/><normal z="-2"/><lightRange inner="0.5" outer="1"/></light>'), context());
  const parent = new THREE.Group(); parent.rotation.y = Math.PI / 2; parent.scale.set(2, 3, 4); parent.add(light);
  light.rotation.x = 0.7;
  const hook = light.shadow.updateMatrices, projection = light.shadow.camera.projectionMatrix.clone();
  const parameters = ['fov', 'aspect', 'near', 'far'].map(field => light.shadow.camera[field]);
  const view = new THREE.PerspectiveCamera();
  const target = light.target.position.clone(), preview = spotShadowCamera(light, 512, view);
  assert.notEqual(preview, light.shadow.camera); assert.equal(light.shadow.updateMatrices, hook);
  assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
  assert.ok(light.target.position.equals(target));
  preview.getWorldDirection(new THREE.Vector3()).toArray().forEach((value, i) => assert.ok(Math.abs(value - [-1, 0, 0][i]) < 1e-8));
  assert.ok(preview.position.distanceTo(light.getWorldPosition(new THREE.Vector3())) < 1e-8);
  assert.ok(Math.abs(preview.fov - THREE.MathUtils.radToDeg(1.2)) < 1e-8);
  const commit = prepareSpotShadow(light, 512, view);
  assert.equal(light.shadow.updateMatrices, hook); commit();
  assert.ok(light.shadow.camera.matrixWorldInverse.equals(preview.matrixWorldInverse));
  light.shadow.camera.updateProjectionMatrix(); light.shadow.updateMatrices(light);
  assert.ok(light.shadow.camera.projectionMatrix.equals(preview.projectionMatrix));
  light.angle = Math.PI / 2;
  prepareSpotShadow(light, 512, view)(); assert.equal(light.shadow.camera.fov, 175);
  restorePlaneOptimalShadow(light);
  assert.equal(light.shadow.updateMatrices, hook);
  assert.deepEqual(['fov', 'aspect', 'near', 'far'].map(field => light.shadow.camera[field]), parameters);
  assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
  const native = new THREE.SpotLight(); native.position.z = 4;
  const nativePreview = spotShadowCamera(native, 128);
  assert.deepEqual(nativePreview.position.toArray(), [0, 1, 4]);
  assert.ok(nativePreview.projectionMatrix.elements.every(Number.isFinite));
});

test('spot preparation rejects malformed types, cone/size, clipping and transform limits before changing a hook', () => {
  for (const light of [null, {}, new THREE.PointLight(), { isSpotLight: true }, Object.assign(new THREE.SpotLight(), { shadow: { camera: new THREE.OrthographicCamera() } })]) {
    assert.throws(() => spotShadowCamera(light, 512), { code: 'E_FORMAT' });
  }
  for (const size of [undefined, 0, -1, 0.5, NaN, Infinity]) assert.throws(() => spotShadowCamera(new THREE.SpotLight(), size), { code: 'E_FORMAT' });
  for (const angle of [0, -1, NaN, Infinity, Math.PI, '1']) {
    const light = new THREE.SpotLight(); light.angle = angle;
    assert.throws(() => spotShadowCamera(light, 512), { code: 'E_FORMAT' });
  }
  for (const near of [0, NaN, Infinity]) {
    const light = new THREE.SpotLight(); light.shadow.camera.near = near;
    const hook = light.shadow.updateMatrices;
    assert.throws(() => prepareSpotShadow(light, 512), { code: 'E_FORMAT' });
    assert.equal(light.shadow.updateMatrices, hook);
  }
  const light = new THREE.SpotLight(); light.position.x = 1e40;
  assert.throws(() => spotShadowCamera(light, 512), { code: 'E_FORMAT' });
  light.position.x = 1e17; light.position.y = 0; light.userData.ogreLightDirection = [-1, 0, 0];
  assert.throws(() => spotShadowCamera(light, 512, new THREE.PerspectiveCamera()), /collapsed aim/);
});
