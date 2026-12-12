import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { updateOgreTransparency } from '../src/extremes.js';
import { mesh } from '../src/geometry.js';
import { xml, meshXML, context } from './helpers.js';

function transparent(name, x, z, extremes) {
  const object = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }));
  object.name = name;
  object.position.set(x, 0, z);
  object.renderOrder = 50 * 65536;
  if (extremes) object.userData.extremes = extremes;
  return object;
}

test('XML extrema use the nearest transformed point, not the owner origin, for transparent order', () => {
  const source = meshXML('<extremes><submesh_extremes index="0"><position x="0" y="0" z="3"/><position x="0" y="0" z="-1"/></submesh_extremes></extremes>');
  const imported = mesh(xml(source), context()).objects[0];
  imported.material.transparent = true;
  imported.material.opacity = 0.5;
  imported.renderOrder = 50 * 65536;
  const scene = new THREE.Scene(); scene.add(imported);
  const ordinary = transparent('ordinary', 0, -2); scene.add(ordinary);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 10;
  updateOgreTransparency(scene, camera);
  assert.ok(imported.renderOrder > ordinary.renderOrder, 'nearest XML point at z=3 makes imported surface nearer than z=-2');
  assert.deepEqual(imported.userData.extremes, [[0, 0, 3], [0, 0, -1]]);
  imported.position.z = -10;
  updateOgreTransparency(scene, camera);
  assert.ok(imported.renderOrder < ordinary.renderOrder, 'farthest changed world position sorts first');
  imported.position.z = 15;
  updateOgreTransparency(scene, camera);
  assert.ok(imported.renderOrder > ordinary.renderOrder, 'nearest point, not farthest point, controls order after motion');
});

test('transparent sort preserves queues, source ties, billboard order and depth-mode projection', () => {
  const scene = new THREE.Scene();
  const a = transparent('a', 0, -2);
  const b = transparent('b', 3, -1);
  b.material = [new THREE.MeshBasicMaterial(), b.material];
  const tie = transparent('tie', 0, -2);
  const background = transparent('background', 0, 100); background.renderOrder = 0;
  const billboard = transparent('billboard', 0, -10); billboard.userData.ogreBillboardPivotRadius = 1; billboard.renderOrder += 0.25;
  const opaque = transparent('opaque', 0, -10); opaque.material.transparent = false;
  const empty = new THREE.Group();
  scene.add(a, b, tie, background, billboard, opaque, empty);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 10;
  updateOgreTransparency(scene, camera);
  assert.ok(a.renderOrder < tie.renderOrder && tie.renderOrder < b.renderOrder);
  assert.equal(Math.floor(a.renderOrder), 50 * 65536);
  assert.equal(background.renderOrder, 0.5);
  assert.equal(billboard.renderOrder, 50 * 65536 + 0.25);
  assert.equal(opaque.renderOrder, 50 * 65536);
  camera.userData.ogreSortMode = 'depth';
  updateOgreTransparency(scene, camera);
  assert.ok(a.renderOrder < tie.renderOrder && tie.renderOrder < b.renderOrder);
  assert.throws(() => updateOgreTransparency(null, camera), { code: 'E_RUNTIME' });
  assert.throws(() => updateOgreTransparency(scene, null), { code: 'E_RUNTIME' });
  camera.userData.ogreSortMode = 'typo';
  assert.throws(() => updateOgreTransparency(scene, camera), { code: 'E_RUNTIME' });
});

test('extremity sorting follows rotated and scaled XML parents for both camera sort modes', () => {
  const scene = new THREE.Scene();
  const parent = new THREE.Group(); parent.rotation.y = Math.PI / 2; parent.scale.set(2, 1, 1); scene.add(parent);
  const source = transparent('source', 0, 0, [[1, 0, 0], [4, 0, 0]]); parent.add(source);
  const other = transparent('other', 0, -1); scene.add(other);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 10;
  updateOgreTransparency(scene, camera);
  assert.ok(source.renderOrder < other.renderOrder, 'rotated/scaled first source point lands at z=-2');
  camera.userData.ogreSortMode = 'depth';
  updateOgreTransparency(scene, camera);
  assert.ok(source.renderOrder < other.renderOrder);
});
