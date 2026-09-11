import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixture, transport, meshXML, submesh, skeletonXML, bone, weights, materialXML } from './helpers.js';
import { OgreMaxLoader, DotMaterialLoader } from '../OgreMaxLoader.js';
import { Resources } from '../src/resources.js';

test('public parse contract, native static mesh, no global cache mutation', async () => {
  const loader = new OgreMaxLoader();
  assert.equal(loader.texturePath, ''); loader.texturePath = '/textures/'; assert.equal(loader.texturePath, '/textures/');
  assert.throws(() => { loader.texturePath = 4; });
  const value = loader.parse(meshXML()).mesh; assert.ok(value.isGroup); assert.equal(value.children[0].isSkinnedMesh, undefined);
  assert.ok(loader.parse('<scene/>').scene.isScene); assert.ok(loader.parse(skeletonXML()).skeleton.skeleton instanceof THREE.Skeleton);
  assert.throws(() => loader.parse('<bad/>'), { code: 'E_XML' });
  assert.ok((await loader.parseAsync(meshXML())).isGroup);
  await assert.rejects(loader.parseAsync('<bad/>'), { code: 'E_XML' });
  assert.equal(THREE.Cache.enabled, false);
});

test('loads paths, headers and credentials; callback exceptions do not change success', async t => {
  const requests = transport(t, { '/assets/a.mesh.xml': meshXML(), '/assets/b.scene': '<scene/>' });
  const loader = new OgreMaxLoader().setPath('/assets/').setWithCredentials(true).setRequestHeader({ Authorization: 'test' });
  let bytes = 0;
  const result = await loader.load('a.mesh.xml', () => { throw Error('observer'); }, loaded => { bytes = loaded; });
  assert.ok(result.isGroup); assert.ok(bytes > 0); assert.equal(loader.diagnostics[0].code, 'E_CALLBACK');
  assert.equal(requests[0].credentials, true); assert.equal(requests[0].headers.Authorization, 'test');
  assert.equal(loader.path, '/assets/');
  const pair = await Promise.all([loader.load('a.mesh.xml'), loader.load('b.scene')]); assert.ok(pair[0].isGroup); assert.ok(pair[1].isScene);
});

test('failed dependencies reject once, never call success, and allow reuse', async t => {
  transport(t, { 'bad.scene': '<scene><nodes><node><entity meshFile="missing.mesh"/></node></nodes></scene>', 'ok.scene': '<scene/>' });
  const loader = new OgreMaxLoader(); let successes = 0, errors = 0;
  await assert.rejects(loader.load('bad.scene', () => successes++, undefined, () => errors++), { code: 'E_IO' });
  assert.equal(successes, 0); assert.equal(errors, 1);
  assert.ok((await loader.load('ok.scene')).isScene);
});

test('per-entity overrides, nested groups, no diffuse texture requirement', async t => {
  const node = (name, color) => `<node name="${name}"><node><entity name="entity-${name}" meshFile="test.mesh"><subentities><subentity index="0" materialName="${color}"/></subentities></entity><entity meshFile="test.mesh" material="green"/></node></node>`;
  const sceneXML = `<scene><nodes>${node('a', 'red')}${node('b', 'blue')}</nodes></scene>`;
  const requests = transport(t, { 'test.scene': sceneXML, 'test.mesh.xml': meshXML('', submesh() + submesh()) });
  const loader = new OgreMaxLoader();
  for (const color of ['red', 'blue', 'green']) loader.materials.set(color, new THREE.MeshPhongMaterial({ color }));
  const scene = await loader.load('test.scene');
  for (const [name, color] of [['a', 'red'], ['b', 'blue']]) assert.equal(scene.getObjectByName(`entity-${name}`).children[0].children[0].material, loader.materials.get(color));
  assert.equal(requests.filter(r => r.url.endsWith('test.mesh.xml')).length, 1);
});

test('textures form a completion barrier and failures propagate', async t => {
  transport(t, { 'm.material': materialXML('texture_unit { texture a.png }') });
  const loader = new DotMaterialLoader();
  let finish, fail;
  loader.textureLoader = { setCrossOrigin() {}, load(url, done, progress, error) { finish = done; fail = error; return new THREE.Texture(); } };
  let completed = false;
  const pending = loader.load('m.material', () => { completed = true; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(completed, false);
  finish(new THREE.Texture()); assert.equal((await pending)[0].name, 'test'); assert.equal(completed, true);
  const failed = loader.load('m.material');
  await new Promise(resolve => setImmediate(resolve)); fail(Error('image'));
  await assert.rejects(failed, { code: 'E_IO' });
});

test('bundled PlayerMdl loads its skeleton, materials, animations and attachment', async t => {
  const resources = Object.fromEntries(await Promise.all(['PlayerMdl.scene', 'PlayerMdl.mesh.xml', 'PlayerMdl.skeleton.xml', 'PlayerMdl.material'].map(async name => [`/models/${name}`, await fixture(name)])));
  const requests = transport(t, resources);
  const loader = new OgreMaxLoader().setPath('/models/'); loader.materialProfile = 'starmade';
  loader.textureLoader = { setCrossOrigin() {}, load(url, done) { const texture = new THREE.Texture(); queueMicrotask(() => done(texture)); return texture; } };
  const result = await loader.load('PlayerMdl.scene');
  let skinned; result.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
  assert.ok(skinned.skeleton.bones.length > 1); assert.ok(result.animations.length > 0);
  assert.ok(result.getObjectByName('attachment:RootHeld'));
  assert.equal(skinned.material.shininess, 10); assert.ok(skinned.material.emissiveMap);
  const mixer = new THREE.AnimationMixer(result); const clip = THREE.AnimationClip.findByName(result.animations, 'StandESaluteA');
  assert.ok(clip); mixer.clipAction(clip).play(); mixer.update(0.5); result.updateMatrixWorld(true); skinned.skeleton.update();
  const p = new THREE.Vector3(); skinned.getVertexPosition(0, p); assert.ok(p.toArray().every(Number.isFinite));
  assert.equal(requests.length, 4);
});

test('mesh-only materials, explicit externals, multipass and generated LOD', async t => {
  transport(t, {
    'a.mesh.xml': meshXML('', submesh('', 'material="test"')),
    'a.material': materialXML('diffuse 1 0 0', 'pass { diffuse 0 1 0 }'),
    'a.scene': '<scene><externals><item type="material"><file name="a.material"/></item><item type="other"/></externals></scene>',
    './a.material': materialXML(),
    'manual.mesh.xml': meshXML()
  });
  const loader = new OgreMaxLoader();
  const result = await loader.load('a.mesh.xml'); assert.equal(result.children[0].children.length, 1);
  assert.ok((await loader.load('a.scene')).isScene);
  const lod = '<levelofdetail strategy="Distance" numlevels="3"><lodgenerated value="10"><lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="2" v3="1"/></lodfacelist></lodgenerated><lodmanual value="20" meshname="manual.mesh"/></levelofdetail>';
  const object = await loader.parseAsync(meshXML(lod), 'lod.mesh.xml'); assert.ok(object.isLOD); assert.equal(object.levels.length, 3);
  assert.deepEqual(Array.from(object.levels[1].object.children[0].geometry.index.array), [0, 2, 1]);
  for (const invalid of [lod.replace('Distance', 'PixelCount'), lod.replace('numlevels="3"', 'numlevels="4"'), lod.replace('submeshindex="0"', 'submeshindex="4"'), lod.replaceAll('lodgenerated', 'bad')]) await assert.rejects(loader.parseAsync(meshXML(invalid), 'lod.mesh.xml'));
});

test('skeleton links, dependency cycles and invalid entity targets', async t => {
  const animation = '<animations><animation name="move" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"/><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>';
  transport(t, {
    'linked.skeleton.xml': skeletonXML(animation),
    'cycle.skeleton.xml': skeletonXML('<animationlinks><animationlink skeletonName="cycle.skeleton"/></animationlinks>'),
    'a.mesh.xml': meshXML(),
    'skin.skeleton.xml': skeletonXML()
  });
  const loader = new OgreMaxLoader();
  const data = await loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="linked.skeleton" scale="2"/></animationlinks>'), 'root.skeleton.xml');
  assert.equal(data.animations[0].tracks[0].values[3], 4);
  await assert.rejects(loader.load('./cycle.skeleton.xml'));
  await assert.rejects(loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="linked.skeleton"/></animationlinks>', bone(0, 'other')), 'root.skeleton.xml'));
  loader.materials.set('test', new THREE.MeshPhongMaterial());
  for (const content of ['<subentities><subentity index="9" materialName="test"/></subentities>', '<boneAttachments><boneAttachment bone="nope"/></boneAttachments>']) await assert.rejects(loader.parseAsync(`<scene><nodes><node><entity meshFile="a.mesh">${content}</entity></node></nodes></scene>`, 'a.scene'));
  await assert.rejects(loader.parseAsync(meshXML('', submesh(weights))));
  const lod = '<levelofdetail><lodgenerated value="10"/></levelofdetail>';
  await assert.rejects(loader.parseAsync(meshXML('<skeletonlink name="skin.skeleton"/>' + lod, submesh(weights)), 'a.mesh.xml'));
});

test('resource disposal, caching and undefined progress totals', async t => {
  const loader = new OgreMaxLoader(); const resource = new Resources(loader);
  let disposed = 0; const geometry = new THREE.BufferGeometry(); geometry.addEventListener('dispose', () => disposed++);
  const root = new THREE.Group(); const mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial()); mesh.skeleton = new THREE.Skeleton([]); root.add(mesh);
  resource.retain(root); resource.dispose(); assert.equal(disposed, 1);
  assert.ok(resource.material('').isMaterial); assert.throws(() => resource.material('bad'));
  let total;
  t.mock.method(THREE.FileLoader.prototype, 'load', function(url, done, progress) { progress({ loaded: 2 }); done('ok'); });
  const ctx = new Resources(loader, (loaded, value) => { total = value; }); assert.equal(await ctx.text('a'), 'ok'); assert.equal(total, 0);
  assert.equal(ctx.text('a'), ctx.text('a'));
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done) { const texture = new THREE.Texture(); done(texture); return texture; });
  assert.ok(resource.texture('image.png').isTexture); await Promise.all(resource.pending);
});
