import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ogreReflectionMatrix, prepareOgreReflection, applyOgreReflectionCamera } from '../src/reflection-matrix.js';
import { OgrePerspectiveCamera, OgreOrthographicCamera, ogreCameraWorldOrientation } from '../src/camera.js';

test('raw OGRE reflection preserves nonunit coefficients and all cross terms without mutating the plane', () => {
  const plane = new THREE.Plane(new THREE.Vector3(1, 2, 3), -4);
  const matrix = ogreReflectionMatrix(plane);
  assert.deepEqual(matrix.elements, [-1, -4, -6, 0, -4, -7, -12, 0, -6, -12, -17, 0, 8, 16, 24, 1]);
  assert.deepEqual(plane.normal.toArray(), [1, 2, 3]); assert.equal(plane.constant, -4);
  assert.deepEqual(ogreReflectionMatrix(new THREE.Plane(new THREE.Vector3(0, 0, 1), -2)).elements,
    [1, -0, -0, 0, -0, 1, -0, 0, -0, -0, -1, 0, 0, 0, 4, 1]);
});

test('prepared raw view uses view times reflection and distinguishes source eye from inverse-view origin', () => {
  const view = new THREE.Matrix4().makeTranslation(0, 0, -5), projection = new THREE.Matrix4();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 2), -1);
  const prepared = prepareOgreReflection(view, projection, plane);
  assert.equal(prepared.view.elements[10], -7); assert.equal(prepared.view.elements[14], -1);
  assert.equal(prepared.world.elements[10], -1 / 7); assert.equal(prepared.world.elements[14], -1 / 7);
  assert.deepEqual(prepared.sourceEye.toArray(), [0, 0, -31]);
  assert.equal(prepared.textureProjection.elements[10], -3.5); assert.equal(prepared.textureProjection.elements[14], 0);
  assert.deepEqual(prepared.clippingPlane.normal.toArray(), [0, 0, 1]); assert.equal(prepared.clippingPlane.constant, -0.5);
  assert.equal(view.elements[14], -5); assert.ok(projection.equals(new THREE.Matrix4()));
  assert.deepEqual(plane.normal.toArray(), [0, 0, 2]); assert.equal(plane.constant, -1);
});

test('raw reflection rejects malformed coefficients and arithmetic overflow', () => {
  for (const value of [undefined, {}, new THREE.Plane(null), new THREE.Plane({}), new THREE.Plane(new THREE.Vector3()),
    new THREE.Plane(new THREE.Vector3('1', 0, 0)), new THREE.Plane(new THREE.Vector3(Infinity, 0, 0)),
    new THREE.Plane(new THREE.Vector3(1e40, 0, 0)), new THREE.Plane(new THREE.Vector3(1, 0, 0), '1'),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), Infinity), new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e40),
    new THREE.Plane(new THREE.Vector3(1e30, 0, 0), 0) ]) assert.throws(() => ogreReflectionMatrix(value), { code: 'E_FORMAT' });
});

test('raw oblique reflection preserves noncommuting view composition and orthographic texture coordinates', () => {
  // A quarter-turn source view, with an independent translated origin. Every
  // expected coefficient below is obtained by row multiplication, not lookAt.
  const view = new THREE.Matrix4().set(0, 0, 1, -5, 0, 1, 0, -2, -1, 0, 0, 3, 0, 0, 0, 1);
  const projection = new THREE.Matrix4().set(2, 0, 0, 1, 0, 3, 0, -2, 0, 0, -4, 0.5, 0, 0, 0, 1);
  const plane = new THREE.Plane(new THREE.Vector3(1, 2, 3), -4);
  const prepared = prepareOgreReflection(view, projection, plane);
  assert.deepEqual(prepared.view.elements, [-6, -4, 1, 0, -12, -7, 4, 0, -17, -12, 6, 0, 19, 14, -5, 1]);
  assert.deepEqual(prepared.textureProjection.elements, [-6, -6, -2, 0, -12, -10.5, -8, 0, -17, -18, -12, 0, 20, 20.5, 10.75, 1]);
  assert.deepEqual(prepared.sourceEye.toArray(), [-33, -70, -103]);
  assert.notDeepEqual(prepared.reflection.clone().multiply(view).elements, prepared.view.elements);
  const product = prepared.view.clone().multiply(prepared.world), identity = new THREE.Matrix4();
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(product.elements[i] - identity.elements[i]) < 1e-12);
  assert.notEqual(prepared.clippingPlane, plane); assert.notEqual(prepared.clippingPlane.normal, plane.normal);
  assert.deepEqual(plane.normal.toArray(), [1, 2, 3]); assert.equal(plane.constant, -4);
});

test('raw view preflight rejects singular and overflowing matrices without changing inputs', () => {
  const unit = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), identity = new THREE.Matrix4();
  for (const invalid of [undefined, {}, new THREE.Matrix4().makeScale(Infinity, 1, 1), new THREE.Matrix4().makeScale(1e40, 1, 1)]) {
    assert.throws(() => prepareOgreReflection(invalid, identity, unit), { code: 'E_FORMAT' });
    assert.throws(() => prepareOgreReflection(identity, invalid, unit), { code: 'E_FORMAT' });
  }
  assert.throws(() => prepareOgreReflection(identity, identity, new THREE.Plane(new THREE.Vector3(0.5, 0.5, 0), 0)), { code: 'E_FORMAT' });
  assert.throws(() => prepareOgreReflection(new THREE.Matrix4().makeScale(1e30, 1, 1), identity, new THREE.Plane(new THREE.Vector3(1e5, 0, 0), 0)), { code: 'E_FORMAT' });
  assert.throws(() => prepareOgreReflection(new THREE.Matrix4().makeScale(1e-40, 1, 1), identity, unit), { code: 'E_FORMAT' });
  assert.throws(() => prepareOgreReflection(identity, new THREE.Matrix4().makeScale(1e30, 1, 1), new THREE.Plane(new THREE.Vector3(1e5, 0, 0), 0)), { code: 'E_FORMAT' });
  // V has an inverse origin at x=1e40. R scales x by approximately -2e20,
  // so OGRE's reflected source eye overflows although inverse(VR) stays finite.
  const distantView = new THREE.Matrix4().makeScale(1e-20, 1, 1).setPosition(-1e20, 0, 0);
  const originalView = distantView.clone();
  assert.throws(() => prepareOgreReflection(distantView, identity, new THREE.Plane(new THREE.Vector3(1e10, 0, 0), 0)),
    { code: 'E_FORMAT', message: '[E_FORMAT] Reflection source eye overflows float32' });
  assert.ok(distantView.equals(originalView));
  assert.ok(identity.equals(new THREE.Matrix4()));
});

test('owned raw reflection cameras preserve view and OGRE eye across both native update paths', () => {
  for (const source of [new OgrePerspectiveCamera(60, 1, 0.2, 80), new OgreOrthographicCamera(-2, 2, 2, -2, 0.2, 80)]) {
    source.position.z = 5; source.layers.set(3); source.updateWorldMatrix(true, false);
    const before = source.matrixWorld.clone(), target = source.clone(false);
    const prepared = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, new THREE.Plane(new THREE.Vector3(0, 0, 2), -1));
    assert.equal(applyOgreReflectionCamera(source, target, prepared), target);
    assert.deepEqual(target.position.toArray(), [0, 0, -31]);
    assert.equal(target.matrixWorld.elements[14], -31);
    assert.ok(target.matrixWorldInverse.equals(prepared.view));
    assert.equal(target.near, 0.2); assert.equal(target.far, 80); assert.equal(target.layers.mask, 8);
    assert.ok(target.projectionMatrix.equals(source.projectionMatrix));
    assert.ok(target.projectionMatrixInverse.equals(source.projectionMatrixInverse));
    assert.equal(target.matrixAutoUpdate, false); assert.equal(target.matrixWorldAutoUpdate, false);
    target.position.set(8, 9, 10); target.matrixWorld.identity();
    target.updateMatrixWorld(true); target.updateWorldMatrix(true, true);
    assert.deepEqual(target.getWorldPosition(new THREE.Vector3()).toArray(), [0, 0, -31]);
    assert.ok(target.matrixWorldInverse.equals(prepared.view)); assert.equal(target.matrixWorldNeedsUpdate, false);
    assert.ok(source.matrixWorld.equals(before)); assert.equal(source.position.z, 5);
    assert.equal(prepared.world.elements[14], -1 / 7);
  }
});

test('camera source orientation composes raw imported locals but preserves native camera semantics', () => {
  const parent = new THREE.Group(); parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); parent.scale.set(2, 3, 4);
  for (const value of [new OgrePerspectiveCamera(), new OgreOrthographicCamera()]) {
    value.quaternion.set(0.5, 0, 0, 0.5); parent.add(value); parent.updateMatrixWorld(true);
    const orientation = ogreCameraWorldOrientation(value);
    assert.ok(orientation.toArray().every(component => Math.abs(component - Math.SQRT1_2 * 0.5) < 1e-12));
    assert.ok(Math.abs(orientation.lengthSq() - 0.5) < 1e-12);
    orientation.identity(); assert.deepEqual(value.quaternion.toArray(), [0.5, 0, 0, 0.5], 'result is independent');
  }
  for (const value of [new THREE.PerspectiveCamera(), new THREE.OrthographicCamera()]) {
    value.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4); parent.add(value); parent.updateMatrixWorld(true);
    const expected = value.getWorldQuaternion(new THREE.Quaternion());
    const orientation = ogreCameraWorldOrientation(value);
    // Native decomposition under rotated nonuniform scale itself returns a
    // nonunit quaternion. Preserve that exact value, not an assumed unit one.
    assert.ok(orientation.equals(expected)); assert.equal(orientation.lengthSq(), expected.lengthSq());
    assert.ok(Math.abs(orientation.lengthSq() - 1) > 1e-6);
    assert.notEqual(orientation, value.quaternion);
    const prepared = prepareOgreReflection(value.matrixWorldInverse, value.projectionMatrix, new THREE.Plane(new THREE.Vector3(1, 0, 0), 0));
    const reflected = value.clone(false); applyOgreReflectionCamera(value, reflected, prepared);
    assert.ok(Math.abs(reflected.quaternion.lengthSq() - 1) < 1e-12, 'native reflection retains its normalized compatibility carrier');
  }
});

test('reflections retain source vertical camera quaternion magnitude rather than decomposing its inverse view', () => {
  for (const source of [new OgrePerspectiveCamera(), new OgreOrthographicCamera()]) {
    for (const sign of [-1, 1]) {
      source.quaternion.set(0.5, 0, 0, sign * 0.5); source.position.set(3, 5, 7); source.updateWorldMatrix(true, false);
      const original = { quaternion: source.quaternion.clone(), view: source.matrixWorldInverse.clone(), world: source.matrixWorld.clone() };
      const prepared = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, new THREE.Plane(new THREE.Vector3(1, 0, 0), 0));
      const target = source.clone(false); applyOgreReflectionCamera(source, target, prepared);
      assert.deepEqual(target.quaternion.toArray(), [0.5, 0, 0, sign * 0.5], 'unchanged forward retains raw source orientation');
      assert.deepEqual(target.position.toArray(), [-3, 5, 7]);
      const carrier = new THREE.Matrix4().set(1, 0, 0, -3, 0, 0.5, -sign * 0.5, 5, 0, sign * 0.5, 0.5, 7, 0, 0, 0, 1);
      assert.deepEqual(target.matrixWorld.elements, carrier.elements);
      assert.ok(target.matrixWorldInverse.equals(prepared.view));
      target.updateWorldMatrix(true, false); target.updateMatrixWorld(true);
      assert.deepEqual(target.matrixWorld.elements, carrier.elements);
      assert.ok(source.quaternion.equals(original.quaternion)); assert.ok(source.matrixWorldInverse.equals(original.view)); assert.ok(source.matrixWorld.equals(original.world));
      // Flipping Z gives a +sign*pi/2 X arc; multiplying the raw source
      // quaternion yields (+sqrt(1/2),0,0,0) for either source sign.
      const verticalMirror = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, new THREE.Plane(new THREE.Vector3(0, 0, 1), 0));
      applyOgreReflectionCamera(source, target, verticalMirror);
      assert.ok(Math.abs(target.quaternion.lengthSq() - 0.5) < 1e-12, 'reflection arc multiplication does not normalize source magnitude');
      assert.ok(Math.abs(target.quaternion.x - Math.SQRT1_2) < 1e-12);
      assert.ok(Math.abs(target.quaternion.w) < 1e-12);
      assert.ok(Math.abs(target.matrixWorld.determinant()) < 1e-12, 'source eye carrier can be singular while reflected view is invertible');
      assert.ok(Math.abs(target.matrixWorldInverse.determinant()) > 0.4);
      target.matrixWorld.identity(); target.updateMatrixWorld(true); target.updateWorldMatrix(true, true);
      assert.ok(Math.abs(target.matrixWorld.determinant()) < 1e-12, 'native updates preserve the singular carrier');
      assert.ok(target.matrixWorldInverse.equals(verticalMirror.view));
      applyOgreReflectionCamera(source, target, prepared);
      assert.deepEqual(target.quaternion.toArray(), [0.5, 0, 0, sign * 0.5]);
      assert.ok(Math.abs(target.matrixWorld.determinant() - 0.5) < 1e-12, 'same owned camera recovers to non-rigid nonsingular carrier');
      assert.ok(target.matrixWorldInverse.equals(prepared.view));
    }
  }
});

test('raw reflection installation rejects borrowed, attached and non-camera targets before modification', () => {
  const source = new THREE.PerspectiveCamera(), prepared = prepareOgreReflection(new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Plane());
  const attached = source.clone(false); new THREE.Group().add(attached);
  const withChild = source.clone(false); withChild.add(new THREE.Group());
  for (const target of [undefined, {}, source, attached, withChild]) {
    assert.throws(() => applyOgreReflectionCamera(source, target, prepared), { code: 'E_FORMAT' });
  }
  assert.equal(source.matrixAutoUpdate, true); assert.equal(attached.matrixAutoUpdate, true); assert.equal(withChild.matrixAutoUpdate, true);
});

test('oblique reflected orientation uses raw forward rather than inverse-view basis', () => {
  const source = new OgrePerspectiveCamera(); source.position.z = 5; source.updateWorldMatrix(true, false);
  const target = source.clone(false), plane = new THREE.Plane(new THREE.Vector3(1, 0, 1), -1);
  const prepared = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, plane);
  applyOgreReflectionCamera(source, target, prepared);
  const direction = target.getWorldDirection(new THREE.Vector3());
  assert.ok(Math.abs(direction.x - 2 / Math.sqrt(5)) < 1e-12); assert.equal(direction.y, 0);
  assert.ok(Math.abs(direction.z - 1 / Math.sqrt(5)) < 1e-12);
  assert.ok(target.getWorldQuaternion(new THREE.Quaternion()).angleTo(target.quaternion) < 1e-7);
  assert.ok(Math.abs(target.matrixWorld.determinant() - 1) < 1e-12);
  const wrong = new THREE.Vector3(0, 0, -1).transformDirection(prepared.world);
  assert.ok(wrong.z < 0); assert.ok(direction.z > 0);
  assert.ok(target.matrixWorldInverse.equals(prepared.view));
  assert.equal(source.position.z, 5); assert.ok(source.quaternion.equals(new THREE.Quaternion()));
});

test('reflected half-turn orientation preserves a rolled source world up and updates live', () => {
  const source = new OgreOrthographicCamera(); source.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  source.updateWorldMatrix(true, false); const target = source.clone(false);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 2), 0);
  applyOgreReflectionCamera(source, target, prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, plane));
  const direction = target.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(target.quaternion);
  assert.ok(direction.distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-12);
  assert.ok(up.distanceTo(new THREE.Vector3(-1, 0, 0)) < 1e-12);
  source.quaternion.identity(); source.updateWorldMatrix(true, false);
  plane.normal.set(1, 0, 0);
  applyOgreReflectionCamera(source, target, prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, plane));
  assert.ok(target.quaternion.equals(new THREE.Quaternion()));
  assert.ok(target.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-12);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(target.quaternion).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-12);
});

test('reflected orientation inherits world roll independently of a scaled parent', () => {
  const parent = new THREE.Group(), source = new OgrePerspectiveCamera(); parent.add(source);
  parent.position.set(1, 2, 3); parent.scale.set(2, 3, 4);
  parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  source.position.z = 5; source.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  source.updateWorldMatrix(true, false); const original = source.quaternion.clone(), target = source.clone(false);
  const prepared = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, new THREE.Plane(new THREE.Vector3(2, 0, 0), -1));
  applyOgreReflectionCamera(source, target, prepared);
  assert.ok(target.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(target.quaternion).distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-12);
  assert.ok(target.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(-143, 2, 3)) < 1e-10);
  assert.ok(target.matrixWorldInverse.equals(prepared.view)); assert.ok(source.quaternion.equals(original));
  assert.deepEqual(parent.scale.toArray(), [2, 3, 4]);
});
