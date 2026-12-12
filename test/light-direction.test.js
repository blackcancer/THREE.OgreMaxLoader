import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { targetLightDirection } from '../src/light-direction.js';
import { light as xmlLight } from '../src/scene.js';
import { context, xml } from './helpers.js';

test('source target-light direction preserves raw normals independently of target position, scale and local light rotation', () => {
  for (const type of ['directional', 'spot']) {
    const light = xmlLight(xml(`<light type="${type}"><position x="3"/><normal x="1"/><normal z="-2"/></light>`), context());
    assert.deepEqual(light.userData.ogreLightDirection, [0, 0, -2]);
    const clone = light.clone();
    assert.deepEqual(clone.userData.ogreLightDirection, [0, 0, -2]);
    assert.notEqual(clone.userData.ogreLightDirection, light.userData.ogreLightDirection);
    const parent = new THREE.Group(); parent.rotation.y = Math.PI / 2; parent.scale.set(2, 3, 4); parent.add(light);
    light.rotation.x = 0.7; light.target.position.set(10, 20, 30);
    const actual = targetLightDirection(light);
    actual.toArray().forEach((value, i) => assert.ok(Math.abs(value - [-2, 0, 0][i]) < 1e-8));
    actual.setScalar(9); assert.deepEqual(light.userData.ogreLightDirection, [0, 0, -2]);
    assert.deepEqual(targetLightDirection(clone).toArray(), [0, 0, -2]);
    const dot = xmlLight(xml(`<light type="${type}"><normal x="1"/><normal z="-2"/></light>`), { ...context(), sceneDialect: 'dotscene' });
    assert.deepEqual(targetLightDirection(dot).toArray(), [1, 0, 0]);
    assert.deepEqual(targetLightDirection(xmlLight(xml(`<light type="${type}"/>`), context())).toArray(), [0, 0, -1]);
    for (const content of ['<normal/>', '<normal x="bad"/><normal z="-1"/>', '<normal x="1.7e308" y="1.7e308"/>']) {
      assert.throws(() => xmlLight(xml(`<light type="${type}">${content}</light>`), context()), { code: 'E_FORMAT' });
    }
  }
});

test('native target lights retain target-driven unit directions and malformed source or target directions fail explicitly', () => {
  for (const Light of [THREE.DirectionalLight, THREE.SpotLight]) {
    const light = new Light(); light.position.set(1, 2, 3); light.target.position.set(1, 2, -7);
    assert.deepEqual(targetLightDirection(light).toArray(), [0, 0, -1]);
    for (const value of [undefined, null, {}, [], [1, 2], [1, 2, 3, 4], ['1', 0, 0], [NaN, 0, 0], [0, 0, 0], [1.7e308, 1.7e308, 0]]) {
      light.userData.ogreLightDirection = value;
      assert.throws(() => targetLightDirection(light), { code: 'E_FORMAT' });
    }
    delete light.userData.ogreLightDirection;
    light.target.position.copy(light.position);
    assert.throws(() => targetLightDirection(light), { code: 'E_FORMAT' });
    light.target.position.x = Infinity;
    assert.throws(() => targetLightDirection(light), { code: 'E_FORMAT' });
    light.target = null;
    assert.throws(() => targetLightDirection(light), { code: 'E_FORMAT' });
    light.userData.ogreLightDirection = [0, 0, -1];
    const parent = new THREE.Group(); parent.quaternion.x = NaN; parent.add(light);
    assert.throws(() => targetLightDirection(light), { code: 'E_FORMAT' });
  }
  for (const value of [null, {}, new THREE.PointLight(), new THREE.RectAreaLight()]) {
    assert.throws(() => targetLightDirection(value), { code: 'E_FORMAT' });
  }
});
