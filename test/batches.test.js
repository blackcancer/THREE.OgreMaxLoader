import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, transport, meshXML, submesh, weights, skeletonXML, context } from './helpers.js';
import { OgreMaxLoader, renderAtDistance } from '../OgreMaxLoader.js';
import { buildBatch } from '../src/batches.js';
import { mergeStaticGroup } from '../src/static-batch.js';
import { scene as parseScene } from '../src/scene.js';

test('explicit batch manager XML validates all fields and selects the last repeated blocks', () => {
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const valid = `<scene><${container}><${tag} name="first" batchCount="1" castShadows="false" renderingDistance="2" renderQueue="main" queryFlags="3" visibilityFlags="7"><origin x="1" y="2" z="3"/><dimensions x="4" y="5" z="6"/><entities/></${tag}></${container}><${container}><${tag} name="second"><entities><entity name="a" meshFile="a.mesh"/></entities><entities><entity name="b" meshFile="b.mesh"/></entities></${tag}></${container}></scene>`;
    const accepted = context();
    const parsed = parseScene(xml(valid), accepted);
    assert.deepEqual(parsed.batches.map(batch => batch.parent.name), ['second']);
    assert.deepEqual(parsed.entities.map(entry => entry.parent.name), ['b']);
    assert.deepEqual(accepted.diagnostics, []);
    const variants = [
      [`<${container} typo="1">`, `${container}/@typo`],
      [`<${container}><${tag === 'staticGeometry' ? 'staticGeometery' : 'instancedGeometery'}/>`, `${container}/${tag === 'staticGeometry' ? 'staticGeometery' : 'instancedGeometery'}`],
      [`<${tag} name="bad" castShadow="true"/>`, `${tag}/@castShadow`],
      [`<${tag} name="bad"><dimentions/></${tag}>`, `${tag}/dimentions`],
      [`<${tag} name="bad"><origin xx="1"/></${tag}>`, 'origin/@xx'],
      [`<${tag} name="bad"><dimensions x="2" y="3" z="4"><x/></dimensions></${tag}>`, 'dimensions/x'],
      [`<${tag} name="bad"><entities typo="1"/></${tag}>`, 'entities/@typo'],
      [`<${tag} name="bad"><entities><entitty/></entities></${tag}>`, 'entities/entitty']
    ];
    for (const [fragment, path] of variants) {
      const input = fragment.startsWith(`<${container}`)
        ? `<scene>${fragment}</${container}></scene>`
        : `<scene><${container}>${fragment}</${container}></scene>`;
      const permissive = context();
      parseScene(xml(input), permissive);
      assert.ok(permissive.diagnostics.some(entry => entry.path === path), `${tag}: ${path}`);
      const strict = { ...context(), strict: true };
      assert.throws(() => parseScene(xml(input), strict), { code: 'E_UNSUPPORTED' }, `${tag}: ${path}`);
    }
    assert.throws(() => parseScene(xml(`<scene><${container}><${tag} name="empty"><dimensions/></${tag}></${container}></scene>`), context()), { code: 'E_FORMAT' });
    const ignoredTypo = `<scene><${container}><${tag} name="ignored" castShadow="true"/></${container}><${container}><${tag} name="selected"/></${container}></scene>`;
    const permissive = context();
    parseScene(xml(ignoredTypo), permissive);
    assert.equal(permissive.diagnostics[0].path, `${tag}/@castShadow`);
    assert.throws(() => parseScene(xml(ignoredTypo), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

test('public loader uses the final manager and entity blocks without fetching discarded meshes', async t => {
  const requests = transport(t, { 'tri.mesh.xml': meshXML() });
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const input = `<scene><${container}><${tag} name="first"><entities><entity name="a" meshFile="discarded.mesh"/></entities></${tag}></${container}><${container}><${tag} name="second"><entities><entity name="b" meshFile="discarded.mesh"/></entities><entities><entity name="c" meshFile="tri.mesh"/></entities></${tag}></${container}></scene>`;
    const loaded = await new OgreMaxLoader().parseAsync(input, 'batch.scene');
    assert.equal(loaded.getObjectByName('first'), undefined);
    assert.equal(loaded.getObjectByName('a'), undefined);
    assert.equal(loaded.getObjectByName('b'), undefined);
    const group = loaded.getObjectByName('second');
    assert.ok(group.getObjectByName('c'));
    const visible = [];
    group.traverseVisible(object => { if (object.geometry) visible.push(object); });
    assert.ok(visible.length > 0, `${tag}: selected manager must contain resolved geometry`);
  }
  assert.ok(!requests.some(request => request.url.includes('discarded.mesh')));
});

test('scene batches resolve and bake skinned entities through the public loader', async t => {
  transport(t, { 'a.mesh.xml': meshXML('<skeletonlink name="a.skeleton"/>', submesh(weights)), 'a.skeleton.xml': skeletonXML() });
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const scene = await new OgreMaxLoader().parseAsync(`<scene><${container}><${tag} name="batch"><entities><entity name="entity" meshFile="a.mesh"/></entities></${tag}></${container}></scene>`, 'test.scene');
    let draws = 0;
    scene.traverseVisible(object => {
      if (!object.geometry) return;
      draws++;
      assert.equal(Boolean(object.isSkinnedMesh), tag === 'instancedGeometry');
      assert.equal(object.geometry.attributes.position.getX(1), 1);
    });
    assert.equal(draws, 1);
  }
});

test('explicit geometry managers use only the temporary entity fields read by OgreMax', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  const chosen = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  loader.materials.set('chosen', chosen);
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const scene = await loader.parseAsync(`<scene><${container}><${tag} name="batch"><entities><entity name="member" meshFile="tri.mesh" visible="false" castShadows="false" receiveShadows="false" renderingDistance="-5" renderQueue="queue9" visibilityFlags="7" queryFlags="3" material="not-loaded"><position x="2"/><subentities><subentity index="0" materialName="chosen" renderQueue="queue8"/></subentities></entity></entities></${tag}></${container}></scene>`, 'batch.scene');
    const group = scene.getObjectByName('batch');
    const member = scene.getObjectByName('member');
    const visible = [];
    group.traverseVisible(object => { if (object.geometry) visible.push(object); });
    assert.equal(member.visible, true, `${tag} must ignore ordinary entity visibility`);
    assert.equal(visible.length, 1);
    const drawable = visible[0];
    assert.equal(drawable.castShadow, true, `${tag} must use the manager's default shadow flag`);
    assert.equal(drawable.receiveShadow, true);
    assert.equal(drawable.material, chosen, 'subentity material override remains active');
    assert.equal(drawable.renderOrder, 50 * 65536, 'neither temporary entity nor subentity queue changes the manager queue');
    assert.equal(drawable.layers.mask, 1);
    assert.equal(drawable.userData.ogreQueryFlags, 0xffffffff);
    assert.equal(drawable.userData.ogreRenderingDistance, 0);
    assert.equal(drawable.getWorldPosition(new THREE.Vector3()).x, 2, 'position child is still read');
  }
});

test('DotScene entity static/instanced group references change runtime objects and transforms', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const source = `<scene><nodes>
    <node name="moving"><position x="2"/><entity name="wallA" meshFile="tri.mesh" static="walls" castShadows="false" visibilityFlags="5" queryFlags="3" renderingDistance="20"/></node>
    <node name="other"><position x="-2"/><entity name="wallB" meshFile="tri.mesh" static="walls"/></node>
    <node name="animated"><position x="1"/><entity name="actorA" meshFile="tri.mesh" instanced="actors"/></node>
    <node name="alsoInstanced"><entity name="actorB" meshFile="tri.mesh" static="walls" instanced="actors"/></node>
  </nodes></scene>`;
  const loaded = await new OgreMaxLoader().parseAsync(source, 'batches.scene');
  const staticBatch = loaded.children.find(o => o.userData.ogreDotSceneBatch?.kind === 'static');
  assert.ok(staticBatch);
  assert.equal(staticBatch.userData.ogreDotSceneBatch.name, 'walls');
  const staticMeshes = [];
  staticBatch.traverseVisible(o => { if (o.isMesh) staticMeshes.push(o); });
  assert.equal(staticMeshes.length, 2);
  staticMeshes.sort((a, b) => a.getWorldPosition(new THREE.Vector3()).x - b.getWorldPosition(new THREE.Vector3()).x);
  assert.deepEqual(staticMeshes.map(o => o.getWorldPosition(new THREE.Vector3()).x), [-2, 2]);
  const belongsTo = (object, name) => {
    for (let parent = object.parent; parent; parent = parent.parent) if (parent.name === name) return true;
    return false;
  };
  const wallA = staticMeshes.find(o => belongsTo(o, 'wallA'));
  assert.equal(wallA.castShadow, false);
  assert.equal(wallA.layers.mask, 5);
  assert.equal(wallA.userData.ogreQueryFlags, 3);
  assert.equal(wallA.userData.ogreRenderingDistance, 20);
  loaded.getObjectByName('moving').position.x = 8;
  loaded.updateMatrixWorld(true);
  assert.equal(wallA.getWorldPosition(new THREE.Vector3()).x, 2, 'static group freezes the source node world transform');
  const instances = [];
  loaded.traverseVisible(o => { if (o.isInstancedMesh && o.userData.ogreBatch === 'actors') instances.push(o); });
  assert.equal(instances.length, 2);
  assert.ok(instances.every(o => o.count === 1));
  const actorA = instances.find(o => belongsTo(o, 'actorA'));
  loaded.getObjectByName('animated').position.x = 4;
  loaded.updateMatrixWorld(true);
  assert.equal(actorA.getWorldPosition(new THREE.Vector3()).x, 4, 'instanced entity follows its source node');
});

test('nested nonuniform XML transforms freeze static batches but move shared instances in OGRE space', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('paint', new THREE.MeshBasicMaterial());
  const angle = Math.PI / 4;
  const source = `<scene><nodes><node name="outer"><rotation axisX="0" axisY="0" axisZ="1" angle="${angle}"/><scale x="2" y="1" z="1"/>
    <node name="inner"><rotation axisX="0" axisY="1" axisZ="0" angle="${angle}"/><scale x="1" y="3" z="1"/>
      <node name="first"><position x="2" z="1"/><entity name="staticA" meshFile="tri.mesh" material="paint" static="walls"/><entity name="actorA" meshFile="tri.mesh" material="paint" instanced="actors"/></node>
      <node name="second"><position x="3" z="1"/><entity name="staticB" meshFile="tri.mesh" material="paint" static="walls"/><entity name="actorB" meshFile="tri.mesh" material="paint" instanced="actors"/></node>
    </node></node></nodes></scene>`;
  const loaded = await loader.parseAsync(source, 'nested-batches.scene');
  const outer = loaded.getObjectByName('outer'), inner = loaded.getObjectByName('inner');
  const expected = x => {
    const orientation = outer.quaternion.clone().multiply(inner.quaternion);
    const scale = outer.scale.clone().multiply(inner.scale);
    return inner.position.clone().multiply(outer.scale).applyQuaternion(outer.quaternion)
      .add(new THREE.Vector3(x, 0, 1).multiply(scale).applyQuaternion(orientation));
  };
  const frozen = [expected(2), expected(3)];
  const merged = loaded.children.find(object => object.userData.ogreDotSceneBatch?.kind === 'static')
    .children.find(object => object.userData.ogreStaticSources);
  const shared = loaded.children.find(object => object.isInstancedMesh && object.userData.ogreBatch === 'actors');
  assert.ok(merged && shared);
  const vertices = () => {
    loaded.updateMatrixWorld(true);
    const points = [];
    const positions = merged.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(merged.matrixWorld));
    return points;
  };
  const instances = () => {
    const matrix = new THREE.Matrix4();
    return Array.from({ length: shared.count }, (_, i) => {
      shared.getMatrixAt(i, matrix);
      return new THREE.Vector3().applyMatrix4(matrix).applyMatrix4(shared.matrixWorld);
    });
  };
  const matches = (points, targets) => targets.every(target => points.some(point => point.distanceTo(target) < 1e-5));
  assert.ok(matches(vertices(), frozen), 'static vertices are baked at source-derived positions');
  assert.ok(matches(instances(), frozen), 'shared instances start at source-derived positions');
  outer.scale.x = 3; inner.position.x = 1;
  loaded.userData.updateOgre();
  assert.ok(matches(vertices(), frozen), 'static vertices remain frozen after parent motion');
  assert.ok(matches(instances(), [expected(2), expected(3)]), 'shared instance matrices follow live OGRE transforms');
});

test('DotScene static manager consolidates compatible entities but separates render flags', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('wall', new THREE.MeshBasicMaterial());
  const root = await loader.parseAsync('<scene><nodes><node><position x="-2"/><entity name="left" meshFile="tri.mesh" material="wall" static="walls"/></node><node><position x="2"/><entity name="right" meshFile="tri.mesh" material="wall" static="walls"/></node><node><position x="4"/><entity name="shadowless" meshFile="tri.mesh" material="wall" static="walls" castShadows="false"/></node></nodes></scene>');
  const group = root.children.find(o => o.userData.ogreDotSceneBatch?.name === 'walls');
  const visible = [];
  group.traverseVisible(o => { if (o.isMesh) visible.push(o); });
  assert.equal(visible.length, 2);
  const merged = visible.find(o => o.userData.ogreStaticSources);
  assert.deepEqual(merged.userData.ogreStaticSources, ['left', 'right']);
  assert.equal(merged.geometry.index.count, 6);
  assert.deepEqual([...new Set(Array.from(merged.geometry.attributes.position.array).filter((_, i) => i % 3 === 0))].sort((a, b) => a - b), [-2, -1, 2, 3]);
  assert.equal(visible.find(o => o !== merged).castShadow, false);
  assert.equal(root.getObjectByName('left').visible, true, 'source metadata remains inspectable without drawing twice');
});

test('DotScene instance manager shares a draw and follows node and visibility changes', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('actor', new THREE.MeshBasicMaterial());
  const root = await loader.parseAsync('<scene><nodes><node name="leftNode"><position x="-2"/><entity name="leftActor" meshFile="tri.mesh" material="actor" instanced="actors"/></node><node name="rightNode"><position x="2"/><entity name="rightActor" meshFile="tri.mesh" material="actor" instanced="actors"/></node></nodes></scene>');
  const instances = [];
  root.traverseVisible(object => { if (object.isInstancedMesh) instances.push(object); });
  assert.equal(instances.length, 1);
  const shared = instances[0], matrix = new THREE.Matrix4();
  assert.equal(shared.count, 2);
  assert.deepEqual(shared.userData.ogreInstanceSources, ['leftActor', 'rightActor']);
  assert.deepEqual([0, 1].map(i => { shared.getMatrixAt(i, matrix); return matrix.elements[12]; }), [-2, 2]);
  root.getObjectByName('rightNode').position.x = 4;
  root.onBeforeRender();
  shared.getMatrixAt(1, matrix); assert.equal(matrix.elements[12], 4);
  root.getObjectByName('leftNode').visible = false;
  root.userData.updateOgre();
  assert.equal(shared.count, 1);
  assert.deepEqual(shared.userData.ogreInstanceSources, ['rightActor']);
  shared.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 4);
  root.getObjectByName('leftNode').visible = true;
  root.userData.updateOgre();
  assert.equal(shared.count, 2);
});

test('DotScene instance manager rejects a second mesh under one manager name', async t => {
  transport(t, { 'a.mesh.xml': meshXML(), 'b.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  await assert.rejects(loader.parseAsync('<scene><nodes><node><entity meshFile="a.mesh" instanced="shared"/><entity meshFile="b.mesh" instanced="shared"/></node></nodes></scene>'), { code: 'E_FORMAT' });
});

test('instance manager keeps material and shadow batches separate while activating hidden XML members', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('red', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  loader.materials.set('blue', new THREE.MeshBasicMaterial({ color: 0x0000ff }));
  const root = await loader.parseAsync('<scene><nodes><node><entity name="a" meshFile="tri.mesh" material="red" instanced="group"/><entity name="b" meshFile="tri.mesh" material="red" instanced="group"/><entity name="hidden" meshFile="tri.mesh" material="red" instanced="group" visible="false"/><entity name="blue" meshFile="tri.mesh" material="blue" instanced="group"/><entity name="noShadow" meshFile="tri.mesh" material="red" instanced="group" castShadows="false"/></node></nodes></scene>');
  const visible = [];
  root.traverseVisible(object => { if (object.isInstancedMesh) visible.push(object); });
  assert.equal(visible.length, 3);
  const red = visible.find(object => object.material === loader.materials.get('red') && object.castShadow);
  assert.equal(red.count, 2);
  assert.equal(red.instanceMatrix.count, 3, 'hidden XML member remains allocated in the shared batch');
  assert.equal(visible.find(object => object.material === loader.materials.get('blue')).count, 1);
  assert.equal(visible.find(object => !object.castShadow).count, 1);
  root.getObjectByName('hidden').visible = true;
  root.userData.updateOgre();
  assert.equal(red.count, 3);
  assert.deepEqual(red.userData.ogreInstanceSources, ['a', 'b', 'hidden']);
});

test('multipass instancing keeps distinct submesh geometry in every pass', async t => {
  const second = '<submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="10" y="0" z="0"/></vertex><vertex><position x="11" y="0" z="0"/></vertex><vertex><position x="10" y="1" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh>';
  transport(t, { 'two.mesh.xml': meshXML('', submesh() + second) });
  const loader = new OgreMaxLoader();
  const firstPass = new THREE.MeshBasicMaterial(), secondPass = new THREE.MeshBasicMaterial();
  firstPass.userData.passes = [secondPass]; loader.materials.set('multi', firstPass);
  const root = await loader.parseAsync('<scene><nodes><node><entity name="one" meshFile="two.mesh" material="multi" instanced="actors"/><entity name="two" meshFile="two.mesh" material="multi" instanced="actors"/></node></nodes></scene>');
  const draws = [];
  root.traverseVisible(object => { if (object.isInstancedMesh) draws.push(object); });
  assert.equal(draws.length, 4, 'two submeshes times two material passes');
  assert.ok(draws.every(object => object.count === 2));
  assert.deepEqual(draws.map(object => [object.userData.materialSlot, object.geometry.attributes.position.getX(0)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[0, 0], [0, 0], [1, 10], [1, 10]]);
  assert.equal(draws.filter(object => object.material === secondPass).length, 2);
});

test('node animation advances shared instances while static XML members retain their baked pose', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('paint', new THREE.MeshBasicMaterial());
  const animation = '<animations><animation name="step" length="2" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><translation x="0"/></keyframe><keyframe time="2"><translation x="-1"/></keyframe></animation></animations>';
  const root = await loader.parseAsync(`<scene><nodes><node name="moving"><position x="1"/><entity name="actorA" meshFile="tri.mesh" material="paint" instanced="actors"/>${animation}</node><node name="other"><position x="2"/><entity name="actorB" meshFile="tri.mesh" material="paint" instanced="actors"/></node><node name="fixed"><position x="-1"/><entity name="wall" meshFile="tri.mesh" material="paint" static="walls"/>${animation.replace('name="step"', 'name="staticStep"')}</node></nodes></scene>`);
  const shared = root.children.find(object => object.isInstancedMesh && object.count === 2);
  const wall = root.getObjectByName('wall');
  const original = wall.getWorldPosition(new THREE.Vector3()).x;
  root.userData.updateOgre(1);
  const matrix = new THREE.Matrix4(); shared.getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[12] + 0.5) < 1e-6);
  shared.getMatrixAt(1, matrix); assert.equal(matrix.elements[12], 2);
  assert.equal(wall.getWorldPosition(new THREE.Vector3()).x, original);
});

test('static consolidation retains incompatible schemas, materials and primitive states separately', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const source = new THREE.BufferGeometry();
  source.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  source.setIndex([0, 1, 2]);
  const add = (geometry = source, paint = material) => { const object = new THREE.Mesh(geometry, paint); root.add(object); return object; };
  const plain = add();
  const differentMaterial = add(source, new THREE.MeshBasicMaterial());
  const differentFlags = add(); differentFlags.layers.mask = 2;
  const differentIndexing = add(source.toNonIndexed());
  const differentAttributes = source.clone(); differentAttributes.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  const differentSchema = add(differentAttributes);
  const differentType = source.clone(); differentType.setAttribute('position', new THREE.Int16BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const differentTypedArray = add(differentType);
  const differentMorphMode = source.clone(); differentMorphMode.morphTargetsRelative = true;
  const differentMorph = add(differentMorphMode);
  const hidden = add(); hidden.visible = false;
  const line = new THREE.Line(source, material); root.add(line);
  mergeStaticGroup(root, { retain() {} });
  assert.equal(root.children.filter(o => o.visible && o.isMesh).length, 7);
  assert.equal(root.children.filter(o => o.visible && o.isLine).length, 1);
  assert.ok([plain, differentMaterial, differentFlags, differentIndexing, differentSchema, differentTypedArray, differentMorph].every(o => o.visible));
});

test('static merge preserves world vertices through nonuniform ancestors and later group movement', () => {
  const world = new THREE.Group(); world.position.x = 3; world.rotation.z = Math.PI / 6; world.scale.set(2, 1, 1);
  const group = new THREE.Group(); world.add(group);
  group.userData.ogreDotSceneBatch = { name: 'legacy' };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  const material = new THREE.MeshBasicMaterial();
  const a = new THREE.Mesh(geometry, material), b = new THREE.Mesh(geometry, material);
  a.position.x = -1; b.position.x = 1; b.rotation.z = Math.PI / 4;
  group.add(a, b);
  world.updateMatrixWorld(true);
  const original = [a, b].flatMap(object => [0, 1, 2].map(i => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(object.matrixWorld).toArray()));
  assert.equal(mergeStaticGroup(group, { retain() {} }), 1);
  const merged = group.children.find(o => o.userData.ogreStaticSources);
  assert.equal(merged.userData.ogreBatch, 'legacy');
  world.updateMatrixWorld(true);
  const actual = Array.from({ length: 6 }, (_, i) => new THREE.Vector3().fromBufferAttribute(merged.geometry.attributes.position, i).applyMatrix4(merged.matrixWorld).toArray());
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(actual[i][j] - original[i][j]) < 1e-6);
  world.position.x += 2;
  world.updateMatrixWorld(true);
  const moved = new THREE.Vector3().fromBufferAttribute(merged.geometry.attributes.position, 0).applyMatrix4(merged.matrixWorld);
  assert.ok(Math.abs(moved.x - original[0][0] - 2) < 1e-6);
});

test('static batches bake parent-local transforms and retain multipass draws', () => {
  const root = new THREE.Group(), holder = new THREE.Group();
  root.add(holder); holder.position.x = 10;
  const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  source.position.x = 2; holder.add(source);
  const pass = new THREE.Mesh(source.geometry, source.material);
  source.add(pass);
  let retained;
  buildBatch(xml('<staticGeometry name="batch"><origin x="100"/><dimensions x="2" y="3" z="4"/></staticGeometry>'), root, { retain: value => { retained = value; } });
  assert.equal(retained, root);
  assert.equal(source.visible, false);
  assert.equal(pass.visible, false);
  assert.equal(holder.children.filter(o => o.visible && o.isMesh).length, 2);
  for (const mesh of holder.children.filter(o => o.visible && o.isMesh)) {
    assert.equal(mesh.geometry.attributes.position.getX(0), 2.5);
    assert.equal(mesh.matrixAutoUpdate, false);
  }
  assert.deepEqual(root.userData.ogreRegion.origin, [100, 0, 0]);
});

test('OgreMax named queue offsets reach static and instanced batch renderables', () => {
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    const root = new THREE.Group();
    const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    root.add(source);
    buildBatch(xml(`<${kind} name="offset" renderQueue="main+5"/>`), root, { retain() {} });
    const rendered = root.children.find(object => object !== source && object.visible && object.geometry);
    assert.ok(rendered);
    assert.equal(rendered.renderOrder, 55 * 65536);
  }
});

test('explicit batch managers own OGRE main/default and requested render queues', () => {
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    for (const [attribute, expected] of [['', 50], [' renderQueue="queue6"', 60], [' renderQueuePriority="7"', 50 + 7 / 65536]]) {
      const root = new THREE.Group();
      const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      source.renderOrder = 90 * 65536;
      root.add(source);
      buildBatch(xml(`<${kind}${attribute}/>`), root, { retain() {} });
      const actual = root.children.find(object => object !== source && object.visible && object.geometry);
      assert.equal(root.renderOrder, expected * 65536);
      assert.equal(actual.renderOrder, expected * 65536, `${kind}${attribute || ' default'} must govern its draw`);
    }
  }
  const synthetic = new THREE.Group();
  synthetic.userData.ogre = { tag: 'entity' };
  const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  source.renderOrder = 70 * 65536;
  synthetic.add(source);
  buildBatch(xml('<staticGeometry/>'), synthetic, { retain() {} });
  assert.equal(synthetic.children.find(object => object !== source && object.visible && object.geometry).renderOrder, 70 * 65536);
});

test('batch manager shadow defaults and overrides reach actual drawables', () => {
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    for (const [attribute, expected] of [['', true], [' castShadows="true"', true], [' castShadows="false"', false]]) {
      const root = new THREE.Group();
      const source = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      source.castShadow = !expected;
      root.add(source);
      buildBatch(xml(`<${kind}${attribute}/>`), root, { retain() {} });
      const drawables = root.children.filter(object => object !== source && object.visible && object.geometry);
      assert.equal(drawables.length, 1);
      assert.equal(root.castShadow, expected);
      assert.equal(drawables[0].castShadow, expected, `${kind}${attribute || ' default'} must govern its generated drawable`);
    }
  }
});

test('batchCount belongs only to instanced geometry and cannot overflow it', () => {
  const staticRoot = new THREE.Group();
  staticRoot.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  buildBatch(xml('<staticGeometry batchCount="not-a-number"/>'), staticRoot, { retain() {} });
  assert.equal(staticRoot.children.filter(object => object.visible && object.geometry).length, 1);
  const instancedRoot = new THREE.Group();
  instancedRoot.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  buildBatch(xml('<instancedGeometry batchCount="2"/>'), instancedRoot, { retain() {} });
  assert.equal(instancedRoot.children.find(object => object.isInstancedMesh).count, 3);
  assert.throws(() => buildBatch(xml('<instancedGeometry batchCount="not-a-number"/>'), new THREE.Group(), { retain() {} }), { code: 'E_FORMAT' });
});

test('explicit managers assign largest-overlap OGRE cells and filter whole cells at one distance', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    const root = new THREE.Group();
    for (const [name, x] of [['first', 0], ['overlapTie', 1.5], ['separate', 4]]) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.name = name; mesh.position.x = x; root.add(mesh);
    }
    buildBatch(xml(`<${kind} renderingDistance="2"><dimensions x="2" y="2" z="2"/></${kind}>`), root, { retain() {} });
    const drawn = Object.fromEntries(root.children.filter(object => object.visible && object.geometry).map(object => [object.name, object]));
    assert.equal(drawn.first.userData.ogreBatchRegion, '0:0:0');
    assert.equal(drawn.overlapTie.userData.ogreBatchRegion, '0:0:0', 'equal cell overlap selects the lower index');
    assert.equal(drawn.separate.userData.ogreBatchRegion, '2:0:0');
    assert.deepEqual(root.userData.ogreBatchRegions['0:0:0'].centre, [1, 1, 1]);
    assert.ok(Math.abs(root.userData.ogreBatchRegions['0:0:0'].radius - Math.sqrt(4.25)) < 1e-12);
    const camera = new THREE.PerspectiveCamera(); camera.position.z = 4;
    renderAtDistance(root, { render() {
      assert.deepEqual([drawn.first.visible, drawn.overlapTie.visible, drawn.separate.visible], [true, true, false]);
    } }, camera);
    assert.ok(Object.values(drawn).every(object => object.visible));
    camera.position.z = 10;
    renderAtDistance(root, { render() {
      assert.ok(Object.values(drawn).every(object => !object.visible));
    } }, camera);
  }
});

test('explicit region members share a frustum bound even when one mesh is outside the view', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.4, -0.4, 0, 0.4, -0.4, 0, 0, 0.4, 0], 3));
  geometry.setIndex([0, 1, 2]);
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    const root = new THREE.Group();
    for (const x of [0, 4]) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.name = `x${x}`; mesh.position.x = x; root.add(mesh);
    }
    buildBatch(xml(`<${kind}><origin x="-1" y="-1" z="-1"/><dimensions x="10" y="10" z="10"/></${kind}>`), root, { retain() {} });
    assert.equal(geometry.boundingSphere, null, 'source geometry bounds must not be changed');
    const checkFrustum = (scene, camera, expected) => {
      scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const members = scene.children.filter(object => object.visible && object.geometry);
      assert.equal(members.length, 2);
      assert.deepEqual(members.map(object => frustum.intersectsObject(object)), expected);
      return members;
    };
    const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 200);
    camera.position.z = 5;
    const members = checkFrustum(root, camera, [true, true]);
    assert.equal(members[0].userData.ogreBatchRegion, members[1].userData.ogreBatchRegion);
    assert.ok(members.every(object => object.isInstancedMesh ? object.boundingSphere?.radius > 0 : object.geometry.boundingSphere?.radius > 0));
    checkFrustum(root.clone(true), camera, [true, true]);
    camera.position.x = 100; camera.lookAt(100, 0, 0);
    checkFrustum(root, camera, [false, false]);
  }
});

test('explicit static managers merge compatible material surfaces only inside their assigned region', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  const shared = new THREE.MeshBasicMaterial(), other = new THREE.MeshBasicMaterial();
  for (const [name, x, material] of [['first', 0, shared], ['second', 0.5, shared], ['separateCell', 4, shared], ['differentMaterial', 0.25, other]]) {
    const object = new THREE.Mesh(geometry, material);
    object.name = name; object.position.x = x; root.add(object);
  }
  let retained = 0;
  buildBatch(xml('<staticGeometry name="tiles"><origin x="-1" y="-1" z="-1"/><dimensions x="2" y="2" z="2"/></staticGeometry>'), root, { retain() { retained++; } });
  const visible = root.children.filter(object => object.visible && object.geometry);
  assert.equal(visible.length, 3, 'one shared-material pair and two incompatible buckets');
  const merged = visible.find(object => object.userData.ogreStaticSources);
  assert.deepEqual(merged.userData.ogreStaticSources, ['first', 'second']);
  assert.equal(merged.userData.ogreBatch, 'tiles');
  assert.equal(merged.userData.ogreBatchRegion, '0:0:0');
  assert.equal(merged.geometry.index.count, 6);
  assert.ok(merged.geometry.boundingSphere.equals(new THREE.Sphere(new THREE.Vector3().fromArray(root.userData.ogreBatchRegions['0:0:0'].centre), root.userData.ogreBatchRegions['0:0:0'].radius)));
  assert.equal(visible.find(object => object.name === 'separateCell').userData.ogreBatchRegion, '2:0:0');
  assert.equal(visible.find(object => object.name === 'differentMaterial').material, other);
  assert.equal(retained, 2, 'root and merged draw are owned by the resource transaction');
});

test('explicit instanced regions share identical geometry draws and refresh live matrices', () => {
  const root = new THREE.Group(); root.name = 'actors'; root.position.x = 10;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  const material = new THREE.MeshBasicMaterial();
  const holders = [];
  for (const [name, x] of [['first', 0], ['second', 0.5]]) {
    const holder = new THREE.Group(); holder.position.x = x;
    const source = new THREE.Mesh(geometry.clone(), material); source.name = name;
    holder.add(source); root.add(holder); holders.push(holder);
  }
  let retained = 0;
  const update = buildBatch(xml('<instancedGeometry name="actors" batchCount="1" renderingDistance="6"><origin x="-1" y="-1" z="-1"/><dimensions x="4" y="4" z="4"/></instancedGeometry>'), root, { retain() { retained++; } });
  assert.equal(typeof update, 'function');
  const shared = root.children.find(object => object.userData.ogreInstanceSources);
  assert.ok(shared.isInstancedMesh);
  assert.equal(shared.count, 4);
  assert.equal(shared.userData.ogreBatchRegion, '0:0:0');
  assert.deepEqual(shared.userData.ogreInstanceSources, ['first', 'first', 'second', 'second']);
  assert.equal(retained, 2, 'merged draw and explicit manager are retained');
  const matrix = new THREE.Matrix4(); shared.getMatrixAt(2, matrix);
  assert.equal(matrix.elements[12], 0.5, 'instance transform is relative to manager root');
  const initialRadius = root.userData.ogreBatchRegions['0:0:0'].radius;
  assert.equal(initialRadius < 6, true);
  holders[1].position.x = 5;
  update(); shared.getMatrixAt(2, matrix);
  assert.equal(matrix.elements[12], 5, 'moving an entity refreshes its instances');
  assert.ok(root.userData.ogreBatchRegions['0:0:0'].radius >= 5);
  assert.equal(shared.boundingSphere.radius, root.userData.ogreBatchRegions['0:0:0'].radius);
  holders[1].position.x = 0.5; update();
  assert.equal(root.userData.ogreBatchRegions['0:0:0'].radius, initialRadius, 'region expansion must clear after the member returns');
  holders[0].visible = false; update();
  assert.equal(shared.count, 2);
  assert.deepEqual(shared.userData.ogreInstanceSources, ['second', 'second']);
  holders[1].visible = false; update();
  assert.equal(shared.count, 0); assert.equal(shared.visible, false);
  holders[0].visible = true; update();
  assert.equal(shared.count, 2); assert.equal(shared.visible, true);
});

test('explicit instancing does not conflate geometry, materials, states or regions', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  const red = new THREE.MeshBasicMaterial(), blue = new THREE.MeshBasicMaterial();
  for (const [name, x, material, receives, offset] of [
    ['first', 0, red, true, 0], ['second', 0.25, red, true, 0],
    ['differentGeometry', 0.1, red, true, 0.2], ['differentMaterial', 0.2, blue, true, 0],
    ['differentShadow', 0.3, red, false, 0], ['differentCell', 4, red, true, 0]
  ]) {
    const shape = geometry.clone();
    if (offset) shape.attributes.position.setX(1, 1 + offset);
    const source = new THREE.Mesh(shape, material); source.name = name; source.position.x = x;
    source.receiveShadow = receives; root.add(source);
  }
  buildBatch(xml('<instancedGeometry name="buckets"><origin x="-1" y="-1" z="-1"/><dimensions x="2" y="2" z="2"/></instancedGeometry>'), root, { retain() {} });
  const visible = root.children.filter(object => object.visible && object.geometry);
  assert.equal(visible.length, 4);
  const shared = visible.find(object => object.userData.ogreInstanceSources);
  assert.deepEqual(shared.userData.ogreInstanceSources, ['first', 'second', 'differentGeometry']);
  assert.equal(shared.isMesh, true);
  assert.equal(shared.geometry.index.count, 9, 'unlike shapes are one material-bucket draw');
  assert.ok(visible.some(object => object.name === 'differentMaterial'));
  assert.ok(visible.some(object => object.name === 'differentShadow'));
  assert.ok(visible.some(object => object.name === 'differentCell' && object.userData.ogreBatchRegion === '2:0:0'));
});

test('mixed OGRE geometry buckets keep independent transforms, copies and visibility in one draw', () => {
  const root = new THREE.Group(); root.position.x = 10;
  const material = new THREE.MeshBasicMaterial(), holders = [], sources = [];
  for (const [name, x, width] of [['wide', 0, 1], ['narrow', 0.5, 0.5]]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, width, 0, 0, 0, width, 0], 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geometry.setIndex([0, 1, 2]);
    const holder = new THREE.Group(); holder.position.x = x;
    const source = new THREE.Mesh(geometry, material); source.name = name;
    source.userData.materialSlot = sources.length;
    holder.add(source); root.add(holder); holders.push(holder); sources.push(source);
  }
  let retained = 0;
  const update = buildBatch(xml('<instancedGeometry name="mixed" batchCount="1"><origin x="-1" y="-1" z="-1"/><dimensions x="4" y="4" z="4"/></instancedGeometry>'), root, { retain() { retained++; } });
  const draw = root.children.find(object => object.userData.ogreInstanceSources);
  assert.ok(draw.isMesh && !draw.isInstancedMesh);
  assert.deepEqual(draw.userData.ogreInstanceSources, ['wide', 'wide', 'narrow', 'narrow']);
  assert.equal(draw.geometry.attributes.position.count, 12);
  assert.equal(draw.geometry.index.count, 12);
  assert.equal(retained, 2);
  assert.equal(draw.geometry.attributes.position.getX(6), 0.5);
  assert.equal(sources[1].geometry.attributes.position.getX(0), 0, 'source geometry remains unbaked');
  const initialGeometry = draw.geometry;
  const initialRadius = root.userData.ogreBatchRegions['0:0:0'].radius;
  update(); assert.equal(draw.geometry, initialGeometry, 'unchanged sources must not rebuild the GPU geometry');
  let disposed = 0; initialGeometry.addEventListener('dispose', () => { disposed++; });
  holders[1].position.x = 5; update();
  assert.equal(disposed, 1, 'replaced geometry is disposed once');
  assert.equal(draw.geometry.attributes.position.getX(6), 5);
  assert.ok(root.userData.ogreBatchRegions['0:0:0'].radius > initialRadius);
  holders[1].position.x = 0.5;
  const sourceInstance = holders[1].children.find(object => object.isInstancedMesh);
  sourceInstance.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 1, 0));
  update();
  assert.equal(draw.geometry.attributes.position.getY(9), 1, 'per-copy matrix edits survive mixed batching');
  holders[1].rotation.y = Math.PI / 2; update();
  assert.ok(Math.abs(draw.geometry.attributes.normal.getX(6) - 1) < 1e-6, 'moving normal frames are rebuilt with source rotation');
  holders[0].visible = false; update();
  assert.equal(draw.geometry.attributes.position.count, 6);
  assert.deepEqual(draw.userData.ogreInstanceSources, ['narrow', 'narrow']);
  holders[1].visible = false; update();
  assert.equal(draw.visible, false);
  holders[0].visible = true; update();
  assert.equal(draw.visible, true);
  assert.equal(draw.geometry.attributes.position.count, 6);
  assert.deepEqual(draw.userData.ogreInstanceSources, ['wide', 'wide']);
});

test('public scene loader installs live updates for merged explicit instance managers', async t => {
  transport(t, { 'tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  loader.materials.set('shared', new THREE.MeshBasicMaterial());
  const scene = await loader.parseAsync('<scene><instancedGeometries><instancedGeometry name="shared" batchCount="1" renderingDistance="2"><origin x="-1" y="-1" z="-1"/><dimensions x="2" y="2" z="2"/><entities><entity name="left" meshFile="tri.mesh"><subentities><subentity materialName="shared"/></subentities></entity><entity name="right" meshFile="tri.mesh"><position x="0.2"/><subentities><subentity materialName="shared"/></subentities></entity></entities></instancedGeometry></instancedGeometries></scene>', 'batch.scene');
  const merged = [];
  scene.traverse(object => { if (object.userData.ogreInstanceSources) merged.push(object); });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].count, 4);
  assert.equal(typeof scene.userData.updateOgreInstances, 'function');
  assert.deepEqual(merged[0].userData.ogreInstanceSources.length, 4);
  scene.userData.updateOgreInstances();
  assert.equal(merged[0].count, 4);
  const application = new THREE.Scene(); application.add(scene);
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 100;
  renderAtDistance(application, { render() { assert.equal(merged[0].visible, false); } }, camera);
  camera.position.z = 1;
  renderAtDistance(application, { render() { assert.equal(merged[0].visible, true); } }, camera);
  assert.equal(merged[0].visible, true);
});

test('explicit instance buckets reject incompatible layouts and merge unlike payloads', () => {
  const base = () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geometry.setIndex([0, 1, 2]);
    return geometry;
  };
  const variants = [
    ['index presence', g => g.setIndex(null)],
    ['index width', g => g.setIndex(new THREE.Uint32BufferAttribute([0, 1, 2], 1))],
    ['attribute count', g => g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))],
    ['attribute names', g => { g.setAttribute('uv', g.getAttribute('normal')); g.deleteAttribute('normal'); }],
    ['item size', g => g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 1, 0, 1], 2))],
    ['normalization', g => { g.getAttribute('normal').normalized = true; }],
    ['GPU type', g => { g.getAttribute('normal').gpuType = THREE.IntType; }],
    ['usage', g => g.getAttribute('normal').setUsage(THREE.DynamicDrawUsage)],
    ['typed array', g => g.setAttribute('normal', new THREE.BufferAttribute(new Float64Array(g.getAttribute('normal').array), 3))],
    ['array length', g => g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1], 3))],
    ['groups', g => g.addGroup(0, 3, 0)],
    ['draw start', g => g.setDrawRange(1, Infinity)],
    ['draw count', g => g.setDrawRange(0, 2)],
    ['interleaving', g => g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(g.getAttribute('normal').array), 3), 3, 0))]
  ];
  for (const [label, mutate] of variants) {
    const root = new THREE.Group(), material = new THREE.MeshBasicMaterial();
    const left = base(), right = base(); mutate(right);
    root.add(new THREE.Mesh(left, material), new THREE.Mesh(right, material));
    buildBatch(xml('<instancedGeometry/>'), root, { retain() {} });
    const visible = root.children.filter(object => object.visible && object.geometry);
    assert.equal(visible.length, 2, label);
  }
  const root = new THREE.Group(), material = new THREE.MeshBasicMaterial();
  for (let i = 0; i < 2; i++) { const geometry = base(); geometry.setIndex(null); root.add(new THREE.Mesh(geometry, material)); }
  buildBatch(xml('<instancedGeometry/>'), root, { retain() {} });
  assert.equal(root.children.filter(object => object.visible && object.geometry).length, 1, 'matching unindexed surfaces still share one draw');
  const mixed = new THREE.Group();
  for (let i = 0; i < 2; i++) { const geometry = base(); geometry.setIndex(null); if (i) geometry.getAttribute('normal').setZ(0, 0.5); mixed.add(new THREE.Mesh(geometry, material)); }
  buildBatch(xml('<instancedGeometry/>'), mixed, { retain() {} });
  const mixedDraw = mixed.children.find(object => object.visible && object.geometry);
  assert.equal(mixedDraw.isInstancedMesh, undefined, 'different payloads use one concatenated draw');
  assert.equal(mixedDraw.geometry.attributes.position.count, 6);
  const unequalLengths = new THREE.Group();
  const triangle = base(), quad = base();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  unequalLengths.add(new THREE.Mesh(triangle, material), new THREE.Mesh(quad, material));
  buildBatch(xml('<instancedGeometry/>'), unequalLengths, { retain() {} });
  const triangleAndQuad = unequalLengths.children.find(object => object.visible && object.geometry);
  assert.equal(triangleAndQuad.geometry.attributes.position.count, 7);
  assert.equal(triangleAndQuad.geometry.index.count, 9);
});

test('OGRE cell indexing handles negative origins, degenerate bounds and grid limits', () => {
  const point = x => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, 0], 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial());
  };
  const root = new THREE.Group();
  for (const x of [-1, 2, 1022]) root.add(point(x));
  buildBatch(xml('<staticGeometry><origin x="1"/><dimensions x="2" y="2" z="2"/></staticGeometry>'), root, { retain() {} });
  assert.deepEqual(root.children.filter(object => object.visible && object.geometry).map(object => object.userData.ogreBatchRegion), ['-1:0:0', '0:0:0', '510:0:0']);
  for (const x of [-1025, 1024]) {
    const invalid = new THREE.Group(); invalid.add(point(x));
    assert.throws(() => buildBatch(xml('<staticGeometry><dimensions x="2" y="2" z="2"/></staticGeometry>'), invalid, { retain() {} }), { code: 'E_RANGE' });
  }
  const spanning = new THREE.BufferGeometry();
  spanning.setAttribute('position', new THREE.Float32BufferAttribute([2.1, 0, 0, 8.1, 0, 0], 3));
  const wide = new THREE.Group(); wide.add(new THREE.Points(spanning, new THREE.PointsMaterial()));
  buildBatch(xml('<staticGeometry><dimensions x="2" y="2" z="2"/></staticGeometry>'), wide, { retain() {} });
  assert.equal(wide.children.find(object => object.visible && object.geometry).userData.ogreBatchRegion, '2:0:0', 'the first fully overlapped interior cell wins');
  const zeroRoot = new THREE.Group(), zeroHolder = new THREE.Group();
  zeroHolder.scale.setScalar(0); zeroHolder.add(point(1)); zeroRoot.add(zeroHolder);
  buildBatch(xml('<instancedGeometry><dimensions x="2" y="2" z="2"/></instancedGeometry>'), zeroRoot, { retain() {} });
  const collapsed = zeroHolder.children.find(object => object.visible && object.geometry);
  assert.ok(Number.isFinite(collapsed.geometry.boundingSphere.radius), 'zero-scale parents must not produce an infinite culling radius');
});

test('instanced batches preserve counts, primitive types and animated morph state', () => {
  const root = new THREE.Group();
  for (const Constructor of [THREE.Mesh, THREE.Points, THREE.Line, THREE.LineSegments]) {
    const object = new Constructor(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    object.position.x = 3; root.add(object);
  }
  const morphGeometry = new THREE.BoxGeometry();
  morphGeometry.morphAttributes.position = [morphGeometry.attributes.position.clone()];
  const morph = new THREE.Mesh(morphGeometry, new THREE.MeshBasicMaterial());
  morph.morphTargetInfluences[0] = 0.5; root.add(morph);
  buildBatch(xml('<instancedGeometry name="batch" batchCount="1"/>'), root, { retain() {} });
  const instances = root.children.find(o => o.isInstancedMesh);
  assert.equal(instances.count, 2);
  const matrix = new THREE.Matrix4(); instances.getMatrixAt(1, matrix);
  assert.equal(matrix.elements[12], 3);
  assert.equal(root.children.filter(o => o.visible && o.isPoints).length, 2);
  assert.equal(root.children.filter(o => o.visible && o.morphTargetInfluences?.length).length, 2);
  assert.ok(root.children.filter(o => o.visible && o.morphTargetInfluences?.length).every(o => o.morphTargetInfluences === morph.morphTargetInfluences));
  const staticRoot = new THREE.Group();
  const staticMorph = morph.clone(false);
  staticMorph.visible = true;
  staticRoot.add(staticMorph);
  const expected = staticMorph.getVertexPosition(0, new THREE.Vector3());
  buildBatch(xml('<staticGeometry/>'), staticRoot, { retain() {} });
  const baked = staticRoot.children.find(o => o.visible);
  assert.deepEqual(new THREE.Vector3().fromBufferAttribute(baked.geometry.attributes.position, 0).toArray(), expected.toArray());
  assert.deepEqual(root.userData.ogreRegion.dimensions, [1000000, 1000000, 1000000]);
  buildBatch(xml('<staticGeometry/>'), new THREE.Group(), { retain() {} });
  for (const source of ['<instancedGeometry batchCount="65536"/>', '<staticGeometry><dimensions x="0" y="1" z="1"/></staticGeometry>']) {
    assert.throws(() => buildBatch(xml(source), new THREE.Group(), { retain() {} }));
  }
});

test('explicit managers use OgreMax reader default million-unit cells when dimensions are absent', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    const root = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    for (const [name, x] of [['inside', 999999.5], ['outside', 1000000.5]]) {
      const object = new THREE.Mesh(geometry, material); object.name = name; object.position.x = x; root.add(object);
    }
    buildBatch(xml(`<${kind} name="defaults"/>`), root, { retain() {} });
    assert.deepEqual(root.userData.ogreRegion.dimensions, [1000000, 1000000, 1000000]);
    const draws = root.children.filter(object => object.visible && object.geometry);
    assert.deepEqual(draws.map(object => object.userData.ogreBatchRegion), ['0:0:0', '1:0:0']);
    assert.deepEqual(Object.keys(root.userData.ogreBatchRegions), ['0:0:0', '1:0:0']);
    for (const [x, cell] of [[-511999936, '-512:0:0'], [511999936, '511:0:0']]) {
      const edge = new THREE.Group();
      const member = new THREE.Mesh(geometry, material); member.position.x = x; edge.add(member);
      buildBatch(xml(`<${kind}/>`), edge, { retain() {} });
      assert.equal(edge.children.find(object => object.visible && object.geometry).userData.ogreBatchRegion, cell);
    }
    for (const x of [-512000032, 512000032]) {
      const edge = new THREE.Group();
      const member = new THREE.Mesh(geometry, material); member.position.x = x; edge.add(member);
      assert.throws(() => buildBatch(xml(`<${kind}/>`), edge, { retain() {} }), { code: 'E_RANGE' });
    }
  }
});

test('repeated manager origin and dimensions use the final XML setter', () => {
  for (const kind of ['staticGeometry', 'instancedGeometry']) {
    const source = `<${kind} name="ordered"><origin x="100"/><dimensions x="2" y="2" z="2"/><origin x="1"/><dimensions x="4" y="5" z="6"/></${kind}>`;
    const root = new THREE.Group();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([2, 0, 0], 3));
    root.add(new THREE.Points(geometry, new THREE.PointsMaterial()));
    buildBatch(xml(source), root, { retain() {} });
    assert.deepEqual(root.userData.ogreRegion, { origin: [1, 0, 0], dimensions: [4, 5, 6] });
    assert.equal(root.children.find(object => object.visible && object.geometry).userData.ogreBatchRegion, '0:0:0');
    for (const invalid of [`<${kind}><dimensions x="bad"/><dimensions x="4"/></${kind}>`, `<${kind}><origin x="bad"/><origin x="1"/></${kind}>`]) {
      assert.throws(() => buildBatch(xml(invalid), new THREE.Group(), { retain() {} }), { code: 'E_FORMAT' });
    }
  }
});
