import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml } from './helpers.js';
import { objectData } from '../src/object-data.js';
import { bindOgreCustomParameters } from '../src/custom-parameters.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { cloneMaterial } from '../src/material-variants.js';

const program = mapping => {
  const material = new THREE.ShaderMaterial({ uniforms: { tint: { value: [0, 0, 0, 0] } } });
  material.userData.ogreCustomParameterUniforms = mapping;
  return material;
};

test('material variants isolate mapped records while retaining live application uniforms and sampler values', () => {
  for (const Type of [THREE.ShaderMaterial, THREE.RawShaderMaterial]) {
    const texture = new THREE.Texture();
    const source = new Type({ uniforms: { tint: { value: [1, 0, 0, 1] }, sampler: { value: texture }, time: { value: 0 } } });
    source.userData.ogreCustomParameterUniforms = { tint: 3 };
    const variant = cloneMaterial(source), second = cloneMaterial(variant);
    assert.notEqual(variant.uniforms, source.uniforms);
    assert.notEqual(variant.uniforms.tint, source.uniforms.tint);
    assert.notEqual(second.uniforms.tint, variant.uniforms.tint);
    assert.equal(variant.uniforms.tint.value, source.uniforms.tint.value);
    assert.equal(variant.uniforms.sampler, source.uniforms.sampler);
    assert.equal(variant.uniforms.time, source.uniforms.time);
    variant.uniforms.tint.value = [0, 1, 0, 1]; second.uniforms.tint.value = [0, 0, 1, 1];
    assert.deepEqual(source.uniforms.tint.value, [1, 0, 0, 1]);
    assert.deepEqual(variant.uniforms.tint.value, [0, 1, 0, 1]);
    source.uniforms.time.value = 7;
    assert.equal(variant.uniforms.time.value, 7); assert.equal(second.uniforms.time.value, 7);
    assert.equal(second.uniforms.sampler.value, texture);
    texture.dispose(); source.dispose(); variant.dispose(); second.dispose();
  }
});

test('public XML billboard quads inherit their set parameters per draw, never outer-node values', async () => {
  const loader = new OgreMaxLoader(), material = program({ tint: 3 }); loader.materials.set('adapted', material);
  const root = await loader.parseAsync('<scene><nodes><node><customParameters><customParameter id="3" z="1"/></customParameters>'
    + '<billboardSet name="red" material="adapted"><customParameters><customParameter id="3" x="1"/></customParameters><billboard/><billboard/></billboardSet>'
    + '<billboardSet name="green" material="adapted"><customParameters><customParameter id="3" z="1"/></customParameters><customParameters><customParameter id="3" y="1"/></customParameters><billboard/></billboardSet>'
    + '</node></nodes></scene>');
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 5; camera.rotation.y = 0.3; root.updateWorldMatrix(true, true); camera.updateMatrixWorld();
  const red = root.getObjectByName('red'), green = root.getObjectByName('green');
  for (const quad of [...red.children, ...green.children]) {
    assert.ok(quad.isMesh); assert.notEqual(quad.material, material);
    quad.onBeforeRender(null, root, camera, quad.geometry, quad.material);
    assert.deepEqual(quad.material.uniforms.tint.value, quad.parent === red ? [1, 0, 0, 0] : [0, 1, 0, 0]);
    assert.ok(new THREE.Vector3().setFromMatrixColumn(quad.matrixWorld, 2).normalize().distanceTo(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).normalize()) < 1e-10);
  }
  red.userData.ogreCustomParameters[3] = [0, 0, 1, 1];
  red.children[0].onBeforeRender(null, root, camera, red.children[0].geometry, red.children[0].material);
  assert.deepEqual(red.children[0].material.uniforms.tint.value, [0, 0, 1, 1]);
  assert.deepEqual(material.uniforms.tint.value, [0, 0, 0, 0], 'Billboard-owned variants must not mutate the adapter source');
  delete green.userData.ogreCustomParameters[3];
  assert.throws(() => green.children[0].onBeforeRender(null, root, camera, green.children[0].geometry, green.children[0].material), { code: 'E_ADAPTER' });
  assert.throws(() => loader.parse('<scene><nodes><node><customParameters><customParameter id="3" x="1"/></customParameters><billboardSet material="adapted"><billboard/></billboardSet></node></nodes></scene>'), { code: 'E_ADAPTER' });
});

test('invalid adapter vectors fail during binding and per draw without replacing a previously valid uniform', () => {
  const material = program({ tint: 0 }), root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); root.add(mesh);
  mesh.userData.ogreCustomParameters = { 0: [1, 2, 3, 4] };
  assert.equal(bindOgreCustomParameters(root), 1);
  mesh.onBeforeRender(null, root, null, mesh.geometry, material);
  const valid = material.uniforms.tint.value;
  for (const value of [undefined, null, 'oops', { length: 4 }, [], Array(4), [1, , 3, 4], [1, 2, 3], [1, 2, 3, 4, 5], [1, 2, 3, '4'], [NaN, 0, 0, 0], [Infinity, 0, 0, 0], [1e40, 0, 0, 0]]) {
    mesh.userData.ogreCustomParameters[0] = value;
    assert.throws(() => bindOgreCustomParameters(root), { code: 'E_ADAPTER' });
    assert.throws(() => mesh.onBeforeRender(null, root, null, mesh.geometry, material), { code: 'E_ADAPTER' });
    assert.equal(material.uniforms.tint.value, valid);
  }
});

test('per-draw adapter changes are revalidated atomically across all declared uniforms', () => {
  const material = program({ tint: 0, other: 1 }); material.uniforms.other = { value: [0, 0, 0, 0] };
  const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); root.add(mesh);
  mesh.userData.ogreCustomParameters = { 0: [1, 0, 0, 1], 1: [0, 1, 0, 1] };
  assert.equal(bindOgreCustomParameters(root), 1);
  mesh.onBeforeRender(null, root, null, mesh.geometry, material);
  const tint = material.uniforms.tint.value, other = material.uniforms.other.value;
  material.uniformsNeedUpdate = false;
  mesh.userData.ogreCustomParameters[0] = [0, 0, 1, 1];
  delete mesh.userData.ogreCustomParameters[1];
  assert.throws(() => mesh.onBeforeRender(null, root, null, mesh.geometry, material), { code: 'E_ADAPTER' });
  assert.equal(material.uniforms.tint.value, tint); assert.equal(material.uniforms.other.value, other); assert.equal(material.uniformsNeedUpdate, false);
  mesh.userData.ogreCustomParameters[1] = other;
  delete material.uniforms.other;
  assert.throws(() => mesh.onBeforeRender(null, root, null, mesh.geometry, material), { code: 'E_ADAPTER' });
  assert.equal(material.uniforms.tint.value, tint);
  for (const mapping of [null, [], 0, { tint: -1 }, { '': 0 }]) {
    material.userData.ogreCustomParameterUniforms = mapping;
    assert.throws(() => mesh.onBeforeRender(null, root, null, mesh.geometry, material), { code: 'E_ADAPTER' });
    assert.equal(material.uniforms.tint.value, tint);
  }
});

test('XML custom IDs update a shared ShaderMaterial per draw without losing callbacks', () => {
  const loader = new OgreMaxLoader();
  const material = program({ tint: 3 });
  loader.materials.set('adapted', material);
  const root = loader.parse('<scene><nodes>'
    + '<node><plane name="red" material="adapted"><normal z="1"/><customParameters><customParameter id="3" x="1"/></customParameters></plane></node>'
    + '<node><plane name="green" material="adapted"><normal z="1"/><customParameters><customParameter id="3" y="1"/></customParameters></plane></node>'
    + '</nodes></scene>').scene;
  const red = root.getObjectByName('red'), green = root.getObjectByName('green');
  assert.equal(red.material, material); assert.equal(green.material, material);
  let calls = 0;
  red.onBeforeRender = () => calls++;
  assert.equal(bindOgreCustomParameters(root), 1);
  assert.equal(bindOgreCustomParameters(root), 0);
  red.onBeforeRender(null, root, null, red.geometry, material);
  assert.deepEqual(material.uniforms.tint.value, [1, 0, 0, 0]);
  assert.equal(material.uniformsNeedUpdate, true); assert.equal(calls, 1);
  material.uniformsNeedUpdate = false;
  green.onBeforeRender(null, root, null, green.geometry, material);
  assert.deepEqual(material.uniforms.tint.value, [0, 1, 0, 0]);
  assert.equal(material.uniformsNeedUpdate, true);
  const clone = green.clone(false); root.add(clone);
  assert.equal(bindOgreCustomParameters(root), 1);
  clone.onBeforeRender(null, root, null, clone.geometry, material);
  assert.deepEqual(material.uniforms.tint.value, [0, 1, 0, 0]);
});

test('entity submeshes inherit only entity parameters and adapters must declare valid uniforms', () => {
  const root = new THREE.Group();
  const node = objectData(xml('<node><customParameters><customParameter id="7" x="9"/></customParameters></node>'), new THREE.Group());
  root.add(node);
  const entity = objectData(xml('<entity><customParameters><customParameter id="7" z="4"/></customParameters></entity>'), new THREE.Group());
  node.add(entity);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), program({ tint: 7 })); entity.add(mesh);
  assert.equal(bindOgreCustomParameters(root), 1);
  mesh.onBeforeRender(null, root, null, mesh.geometry, mesh.material);
  assert.deepEqual(mesh.material.uniforms.tint.value, [0, 0, 4, 0]);
  const missing = new THREE.Mesh(new THREE.BufferGeometry(), program({ tint: 7 })); node.add(missing);
  assert.throws(() => bindOgreCustomParameters(root), { code: 'E_ADAPTER' });
  node.remove(missing);
  const invalid = [
    new THREE.MeshBasicMaterial(), program(null), program([]), program({ tint: -1 }),
    program({ '': 7 }), program({ tint: 1.5 }), program({ absent: 7 })
  ];
  invalid[0].userData.ogreCustomParameterUniforms = { tint: 7 };
  for (const material of invalid) {
    mesh.material = material;
    assert.throws(() => bindOgreCustomParameters(root), { code: 'E_ADAPTER' });
  }
  mesh.material = program({ tint: 7 });
  mesh.material.uniforms.tint = {};
  assert.throws(() => bindOgreCustomParameters(root), { code: 'E_ADAPTER' });
  mesh.material = [program({ tint: 7 }), program({ absent: 7 })];
  assert.throws(() => bindOgreCustomParameters(root), { code: 'E_ADAPTER' });
});

test('binding handles material groups, empty declarations and changed XML values', () => {
  const root = new THREE.Group();
  const entity = objectData(xml('<entity><customParameters><customParameter id="0" w="1"/></customParameters></entity>'), new THREE.Group());
  root.add(entity);
  const bound = program({ tint: 0 });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), [program({}), bound]); entity.add(mesh);
  assert.equal(bindOgreCustomParameters(root), 1);
  mesh.onBeforeRender(null, root, null, mesh.geometry, mesh.material[0]);
  assert.equal(mesh.material[0].uniformsNeedUpdate, false);
  mesh.onBeforeRender(null, root, null, mesh.geometry, bound);
  assert.deepEqual(bound.uniforms.tint.value, [0, 0, 0, 1]);
  entity.userData.ogreCustomParameters[0] = [1, 2, 3, 4];
  mesh.onBeforeRender(null, root, null, mesh.geometry, bound);
  assert.deepEqual(bound.uniforms.tint.value, [1, 2, 3, 4]);
  mesh.onBeforeRender(null, root, null, mesh.geometry, new THREE.MeshBasicMaterial());
  delete entity.userData.ogreCustomParameters[0];
  assert.throws(() => mesh.onBeforeRender(null, root, null, mesh.geometry, bound), { code: 'E_ADAPTER' });
  entity.userData.ogreCustomParameters[0] = [0, 0, 0, 1];
  const plain = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()); root.add(plain);
  assert.equal(bindOgreCustomParameters(root), 0);
});
