import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreDirectionalLight, OgreSpotLight, OgreLightTarget } from '../src/target-light.js';
import { light as xmlLight, scene } from '../src/scene.js';
import { context, xml } from './helpers.js';

const near = (actual, expected) => actual.toArray().forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-10, `${actual.toArray()} != ${expected}`));
const nativeDirection = light => light.target.getWorldPosition(new THREE.Vector3()).sub(light.getWorldPosition(new THREE.Vector3()));

test('native XML directional and spot illumination uses source orientation, even under singular scales and edited local targets', () => {
  for (const type of ['directional', 'spot']) for (const scale of [[2, 3, 4], [0, 0, 0], [-2, 0, 4]]) {
    const light = xmlLight(xml(`<light type="${type}"><position x="3" y="1" z="2"/><normal z="-2"/><rotation axisX="1" angle="0.7"/></light>`), context());
    const parent = new THREE.Group(); parent.position.set(5, 6, 7); parent.rotation.y = Math.PI / 2; parent.scale.set(...scale); parent.add(light);
    light.target.position.set(10, 20, 30);
    const child = new THREE.Object3D(); child.position.set(1, 2, 3); light.target.add(child);
    parent.updateMatrixWorld(true);
    const sourceAngle = Math.fround(0.7);
    const direction = [-Math.cos(sourceAngle), Math.sin(sourceAngle), 0];
    near(new THREE.Vector3().setFromMatrixPosition(light.target.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(light.matrixWorld)), direction);
    near(nativeDirection(light), direction);
    const expectedChild = new THREE.Vector3().setFromMatrixPosition(light.target.matrixWorld).add(child.position);
    near(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld), expectedChild.toArray());
    parent.rotation.y = 0; light.position.set(4, 3, 2); light.userData.ogreLightDirection = [1, 2, -3];
    light.target.updateWorldMatrix(true, true);
    near(nativeDirection(light), [1 / Math.sqrt(14), 2 / Math.sqrt(14), -3 / Math.sqrt(14)]);
    near(child.getWorldPosition(new THREE.Vector3()), new THREE.Vector3().setFromMatrixPosition(light.target.matrixWorld).add(child.position).toArray());
    assert.deepEqual(light.target.position.toArray(), [10, 20, 30]);
    light.userData.ogreLightDirection = [0, 0, 0];
    assert.throws(() => parent.updateMatrixWorld(true), { code: 'E_FORMAT' });
    light.userData.ogreLightDirection = [0, 0, -1]; parent.updateMatrixWorld(true); near(nativeDirection(light), [0, 0, -1]);
  }
});

test('native light cloning owns exactly one independent target and shadow and respects recursive child copying', () => {
  for (const type of ['directional', 'spot']) {
    const light = xmlLight(xml(`<light type="${type}" power="3"><position z="2"/><normal z="-2"/></light>`), context());
    const application = new THREE.Group(); application.name = 'application'; light.add(application);
    const targetChild = new THREE.Object3D(); targetChild.name = 'targetChild'; light.target.add(targetChild);
    const clone = light.clone();
    assert.equal(clone.children.length, 2); assert.equal(clone.children.filter(child => child instanceof OgreLightTarget).length, 1);
    assert.equal(clone.target.parent, clone); assert.notEqual(clone.target, light.target); assert.notEqual(clone.shadow, light.shadow);
    assert.notEqual(clone.shadow.camera, light.shadow.camera); assert.notEqual(clone.userData.ogreLightDirection, light.userData.ogreLightDirection);
    assert.equal(clone.target.children[0].name, 'targetChild'); assert.notEqual(clone.target.children[0], targetChild);
    clone.userData.ogreLightDirection[0] = 1; near(nativeDirection(clone), [1 / Math.sqrt(5), 0, -2 / Math.sqrt(5)]); near(nativeDirection(light), [0, 0, -1]);
    if (type === 'spot') for (const field of ['distance', 'angle', 'penumbra', 'decay']) assert.equal(clone[field], light[field]);
    const shallow = new light.constructor().copy(light, false);
    assert.deepEqual(shallow.children, [shallow.target]); assert.equal(shallow.target.children.length, 1);
    const native = type === 'spot' ? new THREE.SpotLight() : new THREE.DirectionalLight();
    native.target.position.set(1, 2, 3);
    const copied = new light.constructor().copy(native); assert.equal(copied.children.length, 1); assert.ok(!(copied.target instanceof OgreLightTarget));
    copied.updateMatrixWorld(true); near(copied.target.getWorldPosition(new THREE.Vector3()), [1, 3, 3]);
    const data = clone.toJSON(); assert.deepEqual(data.object.userData.ogreLightDirection, [1, 0, -2]);
  }
});

test('detached owned targets and source-free native-compatible light classes retain native matrices', () => {
  const target = new OgreLightTarget(); target.position.set(1, 2, 3); target.updateMatrixWorld(); near(target.getWorldPosition(new THREE.Vector3()), [1, 2, 3]);
  const group = new THREE.Group(); group.position.x = 4; group.add(target); group.updateMatrixWorld(true); near(target.getWorldPosition(new THREE.Vector3()), [5, 2, 3]);
  for (const Light of [OgreDirectionalLight, OgreSpotLight]) {
    const light = new Light(); light.target.position.set(1, 2, 3); light.updateMatrixWorld(); near(nativeDirection(light), [1, 2, 3]);
  }
});

test('scene graph clones preserve imported light targets and later attachment XML still undergoes grammar validation', () => {
  const source = xml('<scene><nodes><node name="owner"><rotation axisX="0" axisY="1" angle="1.5707963267948966"/><scale x="2" y="3" z="4"/><light name="sun" type="directional"><normal z="-2"/></light></node></nodes></scene>');
  const data = scene(source, context()), clone = data.root.clone();
  const angle = Math.fround(1.5707963267948966);
  near(nativeDirection(clone.getObjectByName('sun')), [-Math.sin(angle), 0, -Math.cos(angle)]);
  assert.equal(clone.getObjectByName('sun').target.parent, clone.getObjectByName('sun'));
  const ctx = { ...context(), strict: true }, live = scene(xml('<scene/>'), ctx);
  assert.throws(() => live.populate(xml('<boneAttachment><light><rotation typo="1"/></light></boneAttachment>'), new THREE.Group()), { code: 'E_UNSUPPORTED' });
});

test('native source target normalizes extreme raw magnitudes without underflow and rejects unrepresentable positions with recovery', () => {
  for (const type of ['directional', 'spot']) for (const z of ['-1e-320', '-1e308']) {
    const light = xmlLight(xml(`<light type="${type}"><normal z="${z}"/></light>`), context());
    near(nativeDirection(light), [0, 0, -1]); assert.equal(light.userData.ogreLightDirection[2], Number(z));
    light.position.z = 1e100; assert.throws(() => light.updateMatrixWorld(true), { code: 'E_FORMAT' });
    light.position.z = Infinity; assert.throws(() => light.updateMatrixWorld(true), { code: 'E_FORMAT' });
    light.position.z = 2; light.updateMatrixWorld(true); near(nativeDirection(light), [0, 0, -1]);
  }
});
