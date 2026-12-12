import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context } from './helpers.js';
import { billboards, updateBillboardBounds, updateBillboardSort } from '../src/billboards.js';
import { scene } from '../src/scene.js';
import { OgreMaxLoader, updateOgreBillboards } from '../OgreMaxLoader.js';

test('OgreMax repeated billboard fields apply every setter and select the final values', () => {
  const definition = `<billboardSet type="perpendicularCommon" width="4" height="2">
    <commonDirection z="1"/><commonDirection x="1"/>
    <commonUpVector x="1"/><commonUpVector y="1"/>
    <billboard rotation="3.141592653589793">
      <position x="100"/><position x="2" y="3" z="4"/>
      <rotation axisX="0" axisY="0" axisZ="1" angle="0"/>
      <rotation axisX="0" axisY="0" axisZ="1" angle="1.5707963267948966"/>
      <colourDiffuse r="1" a="0.25"/><colourDiffuse g="1" a="0.75"/>
      <texCoordRectangle left="0" right="0.5" top="0" bottom="1"/>
      <texCoordRectangle left="0.5" right="1" top="0" bottom="0.5"/>
    </billboard></billboardSet>`;
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 5; camera.updateMatrixWorld();
  for (const dialect of ['ogremax', 'dotscene']) {
    const set = billboards(xml(definition), { ...context(), sceneDialect: dialect, strict: true });
    const quad = set.children[0];
    set.updateMatrixWorld(true); quad.onBeforeRender(null, null, camera);
    if (dialect === 'ogremax') {
      assert.deepEqual(quad.position.toArray(), [2, 3, 4]);
      assert.deepEqual(quad.material.color.toArray(), [1, 1, 1]);
      assert.equal(quad.material.opacity, 1);
      assert.equal(quad.geometry.attributes.color.normalized, true);
      assert.deepEqual(Array.from(quad.geometry.attributes.color.array), Array.from({ length: 4 }, () => [0, 255, 0, 191]).flat());
      assert.deepEqual(new THREE.Vector3().setFromMatrixColumn(quad.matrixWorld, 2).normalize().toArray(), [1, 0, 0]);
      const angle = Math.fround(Math.PI / 2);
      // Initial X is commonUp × direction = -Z. Vertex spin is about -X.
      assert.ok(new THREE.Vector3().setFromMatrixColumn(quad.matrixWorld, 0).normalize()
        .distanceTo(new THREE.Vector3(0, -Math.sin(angle), -Math.cos(angle))) < 1e-6);
      assert.equal(quad.geometry.attributes.uv.getX(0), 0.5);
      assert.equal(quad.geometry.attributes.uv.getX(1), 1);
      assert.equal(quad.geometry.attributes.uv.getY(2), 0.5);
    } else {
      assert.deepEqual(quad.position.toArray(), [100, 0, 0]);
      assert.deepEqual(quad.material.color.toArray(), [1, 0, 0]);
      assert.equal(quad.material.opacity, 0.25);
      assert.deepEqual(new THREE.Vector3().setFromMatrixColumn(quad.matrixWorld, 2).normalize().toArray(), [0, 0, 1]);
      assert.equal(quad.geometry.attributes.uv.getX(0), 0);
      assert.equal(quad.geometry.attributes.uv.getX(1), 0.5);
      assert.equal(quad.geometry.attributes.uv.getY(2), 1);
    }
  }
  for (const fields of [
    '<position x="oops"/><position/>',
    '<rotation axisX="0" angle="oops"/><rotation angle="0"/>',
    '<colourDiffuse a="2"/><colourDiffuse a="1"/>',
    '<texCoordRectangle right="oops"/><texCoordRectangle right="1" bottom="1"/>'
  ]) assert.throws(() => billboards(xml(`<billboardSet><billboard>${fields}</billboard></billboardSet>`), context()));
  for (const name of ['commonDirection', 'commonUpVector']) {
    assert.throws(() => billboards(xml(`<billboardSet><${name} x="oops"/><${name} y="1"/><billboard/></billboardSet>`), context()), { code: 'E_FORMAT' });
  }
});

test('OgreMax billboard dimensions override together and a zero pool retains OGRE capacity', () => {
  for (const [attributes, expected] of [
    ['width="3"', [4, 6]], ['height="2"', [4, 6]],
    ['width="0" height="2"', [4, 6]], ['width="3" height="0"', [4, 6]],
    ['width="3" height="2"', [3, 2]]
  ]) {
    const quad = billboards(xml(`<billboardSet width="4" height="6"><billboard ${attributes}/></billboardSet>`), context()).children[0];
    assert.deepEqual(quad.scale.toArray(), [...expected, 1]);
  }
  const dot = billboards(xml('<billboardSet width="4" height="6"><billboard width="3"/></billboardSet>'), { ...context(), sceneDialect: 'dotscene' });
  assert.deepEqual(dot.children[0].scale.toArray(), [3, 6, 1]);
  const make = (attributes, count) => billboards(xml(`<billboardSet ${attributes}>${'<billboard/>'.repeat(count)}</billboardSet>`), context());
  assert.equal(make('autoExtendPool="false" poolSize="0"', 20).children.length, 20);
  assert.throws(() => make('autoExtendPool="false" poolSize="0"', 21), { code: 'E_RANGE' });
  assert.equal(make('autoExtendPool="false" poolSize="2"', 2).children.length, 2);
  assert.throws(() => make('autoExtendPool="false" poolSize="2"', 3), { code: 'E_RANGE' });
  assert.equal(make('autoExtendPool="true" poolSize="2"', 3).children.length, 3);
  assert.throws(() => make('autoExtendPool="true" poolSize="-1"', 1), { code: 'E_RANGE' });
  assert.throws(() => make('autoExtendPool="true" poolSize="4294967296"', 1), { code: 'E_RANGE' });
  assert.equal(make('autoExtendPool="false" poolSize="4294967295"', 1).children.length, 1);
  assert.throws(() => make('width="oops"', 0), { code: 'E_FORMAT' });
  assert.throws(() => billboards(xml('<billboardSet width="oops"><billboard width="3" height="2"/></billboardSet>'), context()), { code: 'E_FORMAT' });
  assert.throws(() => billboards(xml('<billboardSet><billboard width="-1" height="0"/></billboardSet>'), context()), { code: 'E_RANGE' });
});

test('OgreMax zero-area rectangles use the default UVs while inverted rectangles mirror the texture', () => {
  const build = fields => billboards(xml(`<billboardSet><billboard>${fields}</billboard></billboardSet>`), { ...context(), strict: true }).children[0].geometry.attributes.uv;
  const original = Array.from(build('').array);
  for (const rectangle of [
    '<texCoordRectangle/>', '<texCoordRectangle bottom="0.5"/>',
    '<texCoordRectangle left="0.5" right="0.5" bottom="1"/>',
    '<texCoordRectangle right="1" top="0.5" bottom="0.5"/>'
  ]) {
    assert.deepEqual(Array.from(build(rectangle).array), original);
    assert.deepEqual(Array.from(build(`<texCoordRectangle left="0.5" right="1" bottom="1"/>${rectangle}`).array), original, 'a final zero-area rectangle clears an earlier custom rectangle');
  }
  const mirror = build('<texCoordRectangle left="1" right="0" top="1" bottom="0"/>');
  assert.deepEqual([mirror.getX(0), mirror.getY(0), mirror.getX(3), mirror.getY(3)], [1, 1, 0, 0]);
  assert.throws(() => billboards(xml('<billboardSet><billboard><texCoordRectangle left="1" right="0"/></billboard></billboardSet>'), { ...context(), sceneDialect: 'dotscene' }), /Inverted billboard texture rectangle/);
});

test('public billboard updater sorts an XML model under a caller-created Scene after parent motion', () => {
  const loader = new OgreMaxLoader();
  loader.materials.set('white', new THREE.MeshBasicMaterial());
  const model = loader.parse('<model><billboardSet material="white" sort="true" accurateFacing="true"><billboard><position z="1"/></billboard><billboard><position z="-1"/></billboard></billboardSet></model>').model;
  const application = new THREE.Scene(), parent = new THREE.Group();
  application.add(parent); parent.add(model);
  let set;
  model.traverse(object => { if (object.userData.ogreBillboardSort) set = object; });
  assert.ok(set);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 5; camera.updateMatrixWorld();
  updateOgreBillboards(model, camera);
  assert.ok(set.children[1].renderOrder < set.children[0].renderOrder);
  parent.position.z = 10;
  updateOgreBillboards(model, camera);
  assert.ok(set.children[0].renderOrder < set.children[1].renderOrder);
  parent.position.z = -10;
  updateOgreBillboards(application, camera);
  assert.ok(set.children[1].renderOrder < set.children[0].renderOrder);
  updateOgreBillboards(new THREE.Scene(), camera);
  assert.throws(() => updateOgreBillboards(null, camera), { code: 'E_RUNTIME' });
  assert.throws(() => updateOgreBillboards(model, null), { code: 'E_RUNTIME' });
});

test('billboard XML reports misspelled fields and rejects them in strict mode', () => {
  const valid = '<billboardSet sort="true" accurateFacing="true" renderQueue="main" renderQueuePriority="1"><position x="1"/><rotation angle="0" axisX="0" axisY="0" axisZ="1"/><scale factor="2"/><commonDirection z="1"/><commonUpVector y="1"/><billboard id="one" width="2" rotation="0"><position z="1"/><direction y="1"/><rotation><axis z="1"/><angle value="0"/></rotation><colourDiffuse r="1" g="0" b="0" a="0.5"/><texCoordRectangle left="0" top="0" right="1" bottom="1"/></billboard></billboardSet>';
  const accepted = { ...context(), strict: true };
  billboards(xml(valid), accepted);
  assert.deepEqual(accepted.diagnostics, []);
  for (const [markup, path] of [
    ['<billboardSet srot="true"><billboard/></billboardSet>', 'billboardSet/@srot'],
    ['<billboardSet><commmonDirection/><billboard/></billboardSet>', 'billboardSet/commmonDirection'],
    ['<billboardSet><commonDirection yy="1"/><billboard/></billboardSet>', 'commonDirection/@yy'],
    ['<billboardSet><commonDirection><oops/></commonDirection><billboard/></billboardSet>', 'commonDirection/oops'],
    ['<billboardSet><scale ffactor="2"/><billboard/></billboardSet>', 'scale/@ffactor'],
    ['<billboardSet><scale><oops/></scale><billboard/></billboardSet>', 'scale/oops'],
    ['<billboardSet><rotation angl="0"/><billboard/></billboardSet>', 'rotation/@angl'],
    ['<billboardSet><rotation><axix/></rotation><billboard/></billboardSet>', 'rotation/axix'],
    ['<billboardSet><rotate><angle val="0"/></rotate><billboard/></billboardSet>', 'angle/@val'],
    ['<billboardSet><billboard heigth="2"/></billboardSet>', 'billboard/@heigth'],
    ['<billboardSet><billboard><postion z="1"/></billboard></billboardSet>', 'billboard/postion'],
    ['<billboardSet><billboard><position zz="1"/></billboard></billboardSet>', 'position/@zz'],
    ['<billboardSet><billboard><colourDiffuse alpha="0.5"/></billboard></billboardSet>', 'colourDiffuse/@alpha'],
    ['<billboardSet><billboard><rotation><axis zz="1"/></rotation></billboard></billboardSet>', 'axis/@zz'],
    ['<billboardSet><billboard><rotation><axis><oops/></axis></rotation></billboard></billboardSet>', 'axis/oops'],
    ['<billboardSet><billboard><texCoordRectangle><oops/></texCoordRectangle></billboard></billboardSet>', 'texCoordRectangle/oops']
  ]) {
    const lenient = context();
    billboards(xml(markup), lenient);
    assert.equal(lenient.diagnostics.length, 1, path);
    assert.equal(lenient.diagnostics[0].path, path);
    assert.throws(() => billboards(xml(markup), { ...context(), strict: true }), /E_UNSUPPORTED/);
  }
});

test('XML billboard sort preserves source order when disabled and orders both OGRE modes per camera', () => {
  const make = attributes => billboards(xml(`<billboardSet material="white" renderQueue="main" ${attributes}><billboard name="near"><position z="1"/></billboard><billboard name="far"><position z="-1"/></billboard><billboard name="tie"><position z="1"/></billboard></billboardSet>`), context());
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 5; camera.updateMatrixWorld();
  const source = make('sort="false"');
  assert.equal(source.userData.ogreBillboardSort, undefined);
  assert.ok(source.children[0].renderOrder < source.children[1].renderOrder);
  updateBillboardSort(source, camera);
  assert.ok(source.children[1].renderOrder < source.children[2].renderOrder);
  for (const attributes of ['sort="true"', 'sort="true" accurateFacing="true"', 'sort="true" type="perpendicularCommon"']) {
    const set = make(attributes);
    assert.equal(set.userData.ogreBillboardSort, attributes.includes('accurateFacing') || attributes.includes('perpendicular') ? 'distance' : 'direction');
    set.updateMatrixWorld(true);
    updateBillboardSort(set, camera);
    assert.ok(set.children[1].renderOrder < set.children[0].renderOrder);
    assert.ok(set.children[0].renderOrder < set.children[2].renderOrder);
    assert.ok(set.children.every(quad => Math.floor(quad.renderOrder) === 50 * 65536));
    camera.position.z = -5; camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    updateBillboardSort(set, camera);
    assert.ok(set.children[0].renderOrder < set.children[1].renderOrder);
    camera.position.z = 5; camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  }
  assert.throws(() => make('sort="yes"'), /Invalid boolean/);
});

test('scene render hook updates sorted sets, including XML model children moved into the scene', () => {
  const data = scene(xml('<scene><nodes><node><billboardSet sort="true"><billboard><position z="1"/></billboard><billboard><position z="-1"/></billboard></billboardSet></node></nodes></scene>'), context());
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 5; camera.updateMatrixWorld();
  const set = data.root.getObjectByProperty('type', 'Group').children[0].children[0];
  data.root.updateMatrixWorld(true);
  data.root.onBeforeRender(null, data.root, camera);
  assert.ok(set.children[1].renderOrder < set.children[0].renderOrder);
  camera.position.z = -5; camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  data.root.onBeforeRender(null, data.root, camera);
  assert.ok(set.children[0].renderOrder < set.children[1].renderOrder);
});

test('cullIndividual validates XML and gives pivoted billboards conservative bounds', () => {
  const normal = billboards(xml('<billboardSet><billboard/></billboardSet>'), context()).children[0];
  assert.equal(normal.frustumCulled, true);
  assert.ok(normal.geometry.boundingSphere.radius > 0);
  const individual = billboards(xml('<billboardSet cullIndividual="true" origin="topLeft" width="4" height="2"><billboard/></billboardSet>'), context()).children[0];
  assert.equal(individual.frustumCulled, true);
  assert.deepEqual(individual.geometry.boundingSphere.center.toArray(), [0, 0, 0]);
  assert.ok(individual.geometry.boundingSphere.radius >= Math.SQRT2);
  assert.throws(() => billboards(xml('<billboardSet cullIndividual="yes"><billboard/></billboardSet>'), context()), /Invalid boolean/);
});

test('group billboard bounds cull whole offscreen sets and refresh after runtime edits', () => {
  const set = billboards(xml('<billboardSet width="2" height="2"><billboard><position x="100"/></billboard><billboard><position x="102"/></billboard></billboardSet>'), context());
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 5; camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  set.updateMatrixWorld(true);
  assert.ok(set.children.every(quad => !frustum.intersectsObject(quad)));
  set.children[0].position.x = 0;
  set.children[1].position.x = 2;
  updateBillboardBounds(set);
  set.updateMatrixWorld(true);
  assert.ok(set.children.every(quad => frustum.intersectsObject(quad)));
  set.children[0].scale.x = 0;
  updateBillboardBounds(set);
  assert.equal(set.children[0].frustumCulled, false);
  set.children[0].scale.x = 2;
  updateBillboardBounds(set);
  assert.equal(set.children[0].frustumCulled, true);
  const individual = billboards(xml('<billboardSet cullIndividual="true"><billboard/></billboardSet>'), context());
  updateBillboardBounds(individual);
  assert.equal(individual.userData.ogreBillboardGroupCull, undefined);
  updateBillboardBounds(billboards(xml('<billboardSet/>'), context()));
});

test('all billboard modes create camera-specific finite orthogonal bases', () => {
  const camera = new THREE.PerspectiveCamera(); camera.position.set(3, 2, 5); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  for (const type of ['point', 'orientedCommon', 'orientedSelf', 'perpendicularCommon', 'perpendicularSelf']) {
    for (const accurate of [true, false]) {
      const root = billboards(xml(`<billboardSet type="${type}" accurateFacing="${accurate}" width="2" height="3"><commonDirection y="1"/><commonUpVector z="1"/><billboard><direction x="1"/></billboard></billboardSet>`), context());
      root.position.x = 7; root.rotation.z = 0.3; root.updateMatrixWorld(true);
      const q = root.children[0]; q.onBeforeRender(null, null, camera);
      assert.ok(q.matrixWorld.elements.every(Number.isFinite));
      const basis = root.matrixWorld.clone().invert().multiply(q.matrixWorld);
      const x = new THREE.Vector3().setFromMatrixColumn(basis, 0).normalize();
      const y = new THREE.Vector3().setFromMatrixColumn(basis, 1).normalize();
      const z = new THREE.Vector3().setFromMatrixColumn(basis, 2).normalize();
      assert.ok(Math.abs(x.dot(y)) < 1e-6); assert.ok(Math.abs(x.dot(z)) < 1e-6);
      const axis = type.endsWith('Self') ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      if (type.startsWith('oriented')) assert.ok(y.distanceTo(axis) < 1e-6);
      if (type.startsWith('perpendicular')) assert.ok(z.distanceTo(axis) < 1e-6);
    }
  }
  for (const direction of ['x="1"', 'z="1"']) {
    const root = billboards(xml(`<billboardSet type="orientedCommon"><commonDirection ${direction}/><billboard/></billboardSet>`), context());
    const camera = new THREE.PerspectiveCamera(); camera.position.set(direction.startsWith('x') ? 1 : 0, 0, direction.startsWith('z') ? 1 : 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    root.updateMatrixWorld(); root.children[0].onBeforeRender(null, null, camera);
    assert.ok(root.children[0].matrixWorld.elements.every(Number.isFinite));
  }
});

test('billboard origins, rotation, alpha, texture rectangles and zero-size inheritance', () => {
  const material = new THREE.MeshBasicMaterial({ color: 'white', map: new THREE.Texture() });
  const ctx = { ...context(), material: () => material };
  const root = billboards(xml('<billboardSet origin="topLeft" rotationType="texcoord" width="4" height="6"><billboard width="0" height="0" rotation="1.5707963267948966"><colourDiffuse r="0.2" a="0.5"/><texCoordRectangle left="0.25" right="0.75" top="0" bottom="0.5"/></billboard></billboardSet>'), ctx);
  const q = root.children[0];
  assert.equal(q.scale.x, 4); assert.equal(q.scale.y, 6);
  assert.equal(q.geometry.attributes.position.getX(0), 0); assert.equal(q.geometry.attributes.position.getY(0), 0);
  assert.equal(q.material.opacity, 1); assert.equal(q.material.transparent, false);
  assert.deepEqual(q.material.color.toArray(), [1, 1, 1]);
  assert.equal(q.geometry.attributes.color.normalized, true);
  assert.deepEqual(Array.from(q.geometry.attributes.color.array), Array.from({ length: 4 }, () => [51, 0, 0, 127]).flat());
  assert.equal(material.opacity, 1); assert.equal(q.material.map, material.map);
  assert.ok(Math.abs(q.geometry.attributes.uv.getX(0) - 0.75) < 1e-6);
  const nonSquare = billboards(xml('<billboardSet rotationType="texcoord"><billboard rotation="1.5707963267948966"><texCoordRectangle right="1" bottom="0.5"/></billboard></billboardSet>'), ctx).children[0].geometry.attributes.uv;
  assert.ok(Math.abs(nonSquare.getX(0) - 0.75) < 1e-6); assert.ok(Math.abs(nonSquare.getY(0) + 0.25) < 1e-6);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 4; camera.updateMatrixWorld();
  root.updateMatrixWorld(); q.onBeforeRender(null, null, camera);
  const rotated = billboards(xml('<billboardSet><billboard><rotation angle="1.5707963267948966"><axis z="1"/></rotation></billboard></billboardSet>'), ctx);
  rotated.updateMatrixWorld(); rotated.children[0].onBeforeRender(null, null, camera);
  assert.ok(Math.abs(rotated.children[0].matrixWorld.elements[0]) < 1e-6);
  assert.equal(billboards(xml('<billboardSet type="perpendicularSelf"><billboard/></billboardSet>'), ctx).children.length, 1);
  assert.equal(billboards(xml('<billboardSet autoExtendPool="false"><billboard/></billboardSet>'), ctx).children.length, 1);
});

test('billboard human errors and boundary failures reject deterministically', () => {
  for (const attrs of ['type="typo"', 'origin="constructor"', 'rotationType="typo"', 'width="-1"', 'height="-1"', 'autoExtendPool="false" poolSize="-1"']) {
    assert.throws(() => billboards(xml(`<billboardSet ${attrs}><billboard/></billboardSet>`), context()));
  }
  for (const content of [
    '<commonDirection/><billboard/>',
    '<commonDirection y="1"/><commonUpVector y="2"/><billboard/>',
    '<billboard><colourDiffuse a="2"/></billboard>'
  ]) assert.throws(() => billboards(xml(`<billboardSet type="perpendicularCommon">${content}</billboardSet>`), context()));
});
