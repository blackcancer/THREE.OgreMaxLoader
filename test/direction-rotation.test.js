import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ogreDirectionRotation } from '../src/direction-rotation.js';

test('OGRE direction rotations preserve inputs and support nonunit orthogonal vectors', () => {
  const from = new THREE.Vector3(2, 0, 0), to = new THREE.Vector3(0, 3, 0);
  const q = ogreDirectionRotation(from, to);
  assert.ok(q.angleTo(new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2)) < 1e-7);
  assert.deepEqual(from.toArray(), [2, 0, 0]); assert.deepEqual(to.toArray(), [0, 3, 0]);
  assert.ok(Math.abs(q.length() - 1) < 1e-12);
});

test('OGRE absolute parallel epsilon retains tiny direction magnitude and zero products', () => {
  for (const [from, to] of [
    [new THREE.Vector3(), new THREE.Vector3(1, 0, 0)],
    [new THREE.Vector3(1, 0, 0), new THREE.Vector3()],
    [new THREE.Vector3(1e-100, 0, 0), new THREE.Vector3(0, 1e-100, 0)],
    [new THREE.Vector3(2, 0, 0), new THREE.Vector3(3, 0, 0)],
    [new THREE.Vector3(0.0001, 0, 0), new THREE.Vector3(1, 0, 0.01)]
  ]) assert.ok(ogreDirectionRotation(from, to).equals(new THREE.Quaternion()));
  const angle = Math.atan(0.1);
  assert.ok(ogreDirectionRotation(new THREE.Vector3(0.0001, 0, 0), new THREE.Vector3(1, 0, 0.1))
    .angleTo(new THREE.Quaternion(0, -Math.sin(angle / 2), 0, Math.cos(angle / 2))) < 1e-7);
  assert.throws(() => ogreDirectionRotation(new THREE.Vector3(1e100, 0, 0), new THREE.Vector3(1e100, 0, 0)), { code: 'E_FORMAT' });
});

test('OGRE relative antiparallel threshold selects both orthogonal axes and the ordinary arc outside it', () => {
  for (const [from, to] of [
    [new THREE.Vector3(0, 0, -2), new THREE.Vector3(0.001, 0, 1)],
    [new THREE.Vector3(2, 0, 0), new THREE.Vector3(-1, 0, 0.001)]
  ]) assert.ok(ogreDirectionRotation(from, to).equals(new THREE.Quaternion(0, 1, 0, 0)));
  const angle = Math.atan(0.002), expected = new THREE.Quaternion(0, -Math.cos(angle / 2), 0, Math.sin(angle / 2));
  assert.ok(ogreDirectionRotation(new THREE.Vector3(0, 0, -2), new THREE.Vector3(0.002, 0, 1)).angleTo(expected) < 1e-7);
});

test('OGRE explicit half-turn fallback preserves each supplied axis and treats zero as generated', () => {
  const from = new THREE.Vector3(0, 0, -1), to = new THREE.Vector3(0, 0, 7);
  for (const axis of [new THREE.Vector3(2, 0, 0), new THREE.Vector3(0, -3, 0), new THREE.Vector3(0, 0, 4)]) {
    const before = axis.clone(), expected = new THREE.Quaternion(axis.x, axis.y, axis.z, 0).normalize();
    assert.ok(ogreDirectionRotation(from, to, axis).equals(expected)); assert.ok(axis.equals(before));
  }
  assert.ok(ogreDirectionRotation(from, to, new THREE.Vector3()).equals(new THREE.Quaternion(0, 1, 0, 0)));
  assert.ok(ogreDirectionRotation(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0))
    .angleTo(new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2)) < 1e-7);
  for (const invalid of [null, {}, new THREE.Vector3('1', 0, 0), new THREE.Vector3(NaN, 0, 0), new THREE.Vector3(1e40, 0, 0)]) {
    assert.throws(() => ogreDirectionRotation(from, to, invalid), { code: 'E_FORMAT' });
  }
});
