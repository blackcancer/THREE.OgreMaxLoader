import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context, transport, meshXML } from './helpers.js';
import { bufferPolicies, applyBufferPolicies } from '../src/buffer-usage.js';
import { plane } from '../src/scene.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';

test('OgreMax buffer policy parser uses source defaults, five usage values and strict validation', () => {
  const missing = bufferPolicies(xml('<entity/>'), context());
  assert.deepEqual(missing, { vertex: undefined, index: undefined });
  const expected = new Map([
    ['static', THREE.StaticDrawUsage],
    ['dynamic', THREE.DynamicDrawUsage],
    ['writeonly', THREE.StaticDrawUsage],
    ['staticwriteonly', THREE.StaticDrawUsage],
    ['dynamicwriteonly', THREE.DynamicDrawUsage]
  ]);
  for (const [usage, threeUsage] of expected) {
    const policies = bufferPolicies(xml(`<entity><vertexBuffer usage="${usage.toUpperCase()}" useShadow="false"/><indexBuffer usage="${usage}"/></entity>`), context());
    assert.deepEqual(policies.vertex, { usage, useShadow: false, threeUsage });
    assert.deepEqual(policies.index, { usage, useShadow: true, threeUsage });
  }
  assert.deepEqual(bufferPolicies(xml('<plane><vertexBuffer/></plane>'), context()).vertex,
    { usage: 'staticwriteonly', useShadow: true, threeUsage: THREE.StaticDrawUsage });
  for (const source of ['<vertexBuffer usage="sometimes"/>', '<indexBuffer useShadow="yes"/>']) {
    assert.throws(() => bufferPolicies(xml(`<entity>${source}</entity>`), context()), { code: 'E_FORMAT' });
  }
  const tolerated = context();
  bufferPolicies(xml('<entity><vertexBuffer useShdow="false"><typo/></vertexBuffer></entity>'), tolerated);
  assert.equal(tolerated.diagnostics.length, 2);
  const strict = context(); strict.strict = true;
  assert.throws(() => bufferPolicies(xml('<entity><vertexBuffer useShdow="false"/></entity>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => bufferPolicies(xml('<entity><vertexBuffer><typo/></vertexBuffer></entity>'), strict), { code: 'E_UNSUPPORTED' });
});

test('buffer hints affect vertex, morph and index attributes without inventing a GPU shadow copy', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute([1, 0, 0], 3)];
  geometry.setIndex([0]);
  const policies = bufferPolicies(xml('<entity><vertexBuffer usage="dynamic" useShadow="false"/><indexBuffer usage="static"/></entity>'), context());
  assert.equal(applyBufferPolicies(geometry, policies), geometry);
  assert.equal(geometry.attributes.position.usage, THREE.DynamicDrawUsage);
  assert.equal(geometry.morphAttributes.position[0].usage, THREE.DynamicDrawUsage);
  assert.equal(geometry.index.usage, THREE.StaticDrawUsage);
  assert.deepEqual(geometry.userData.ogreBufferUsage, {
    vertex: { usage: 'dynamic', useShadow: false }, index: { usage: 'static', useShadow: true }
  });
  applyBufferPolicies(geometry, bufferPolicies(xml('<entity><indexBuffer usage="dynamicwriteonly"/></entity>'), context()));
  assert.equal(geometry.index.usage, THREE.DynamicDrawUsage);
  assert.equal(geometry.attributes.position.usage, THREE.DynamicDrawUsage);
  assert.equal(geometry.userData.ogreBufferUsage.vertex, undefined);
  applyBufferPolicies(geometry, bufferPolicies(xml('<entity><vertexBuffer usage="static"/></entity>'), context()));
  assert.equal(geometry.attributes.position.usage, THREE.StaticDrawUsage);
  assert.equal(geometry.userData.ogreBufferUsage.index, undefined);
  const empty = new THREE.BufferGeometry();
  applyBufferPolicies(empty, bufferPolicies(xml('<plane><indexBuffer/></plane>'), context()));
  assert.deepEqual(empty.userData.ogreBufferUsage.index, { usage: 'staticwriteonly', useShadow: true });
  const untouched = new THREE.BufferGeometry();
  applyBufferPolicies(untouched, bufferPolicies(xml('<entity/>'), context()));
  assert.equal(untouched.userData.ogreBufferUsage, undefined);
});

test('OgreMax repeated buffer setters replace and reset independently while validating every block', () => {
  const source = xml('<entity><vertexBuffer usage="static" useShadow="false"/><indexBuffer usage="static"/><vertexBuffer usage="DYNAMICWRITEONLY"/><indexBuffer usage="dynamic" useShadow="false"/></entity>');
  const policies = bufferPolicies(source, context());
  assert.deepEqual(policies.vertex, { usage: 'dynamicwriteonly', useShadow: true, threeUsage: THREE.DynamicDrawUsage });
  assert.deepEqual(policies.index, { usage: 'dynamic', useShadow: false, threeUsage: THREE.DynamicDrawUsage });
  const reset = bufferPolicies(xml('<plane><vertexBuffer usage="dynamic" useShadow="false"/><indexBuffer usage="dynamic" useShadow="false"/><vertexBuffer usage="" useShadow=""/><indexBuffer/></plane>'), context());
  for (const policy of Object.values(reset)) assert.deepEqual(policy, { usage: 'staticwriteonly', useShadow: true, threeUsage: THREE.StaticDrawUsage });
  const dotScene = { ...context(), sceneDialect: 'dotscene' };
  const first = bufferPolicies(source, dotScene);
  assert.equal(first.vertex.usage, 'static'); assert.equal(first.vertex.useShadow, false);
  assert.equal(first.index.usage, 'static'); assert.equal(first.index.useShadow, true);
  for (const [tag, attribute] of [['vertexBuffer', 'usage="frequent"'], ['indexBuffer', 'useShadow="yes"']]) {
    assert.throws(() => bufferPolicies(xml(`<entity><${tag} ${attribute}/><${tag}/></entity>`), context()), { code: 'E_FORMAT' });
    assert.throws(() => bufferPolicies(xml(`<entity><${tag}/><${tag} ${attribute}/></entity>`), context()), { code: 'E_FORMAT' });
  }
  const typo = xml('<plane><vertexBuffer usage="dynamic"/><vertexBuffer usgae="static"><wrong/></vertexBuffer></plane>');
  const warning = context();
  assert.equal(bufferPolicies(typo, warning).vertex.usage, 'staticwriteonly');
  assert.deepEqual(warning.diagnostics.map(item => item.path), ['vertexBuffer/@usgae', 'vertexBuffer/wrong']);
  assert.throws(() => bufferPolicies(typo, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
});

test('scene and model entity/plane buffers receive the final repeated policies with independent mesh ownership', async t => {
  transport(t, { 'shared.mesh.xml': meshXML() });
  const policies = '<vertexBuffer usage="static"/><vertexBuffer usage="dynamic" useShadow="false"/><indexBuffer usage="static"/><indexBuffer usage="dynamicwriteonly"/>';
  for (const dialect of ['scene', 'model']) {
    const content = `<entity name="dynamic" meshFile="shared.mesh">${policies}</entity><entity name="static" meshFile="shared.mesh"><vertexBuffer usage="dynamic"/><vertexBuffer/></entity><plane name="plane"><normal z="1"/>${policies}</plane>`;
    const document = dialect === 'scene' ? `<scene><nodes><node>${content}</node></nodes></scene>` : `<model>${content}</model>`;
    const loader = new OgreMaxLoader(); loader.strict = true;
    const root = await loader.parseAsync(document, 'shared.scene');
    const dynamic = root.getObjectByName('dynamic').children[0].children[0].geometry;
    const fixed = root.getObjectByName('static').children[0].children[0].geometry;
    for (const geometry of [dynamic, root.getObjectByName('plane').geometry]) {
      assert.equal(geometry.attributes.position.usage, THREE.DynamicDrawUsage);
      assert.equal(geometry.index.usage, THREE.DynamicDrawUsage);
      assert.equal(geometry.userData.ogreBufferUsage.vertex.useShadow, false);
      assert.equal(geometry.userData.ogreBufferUsage.index.usage, 'dynamicwriteonly');
    }
    assert.notEqual(dynamic, fixed);
    assert.equal(fixed.attributes.position.usage, THREE.StaticDrawUsage);
    await assert.rejects(loader.parseAsync(document.replace('usage="static"', 'usage="frequent"'), 'shared.scene'), { code: 'E_FORMAT' });
  }
});

test('plane XML applies buffer policies before rendering', () => {
  const source = xml('<plane><normal z="1"/><vertexBuffer usage="dynamicwriteonly" useShadow="false"/><indexBuffer usage="dynamic"/></plane>');
  const object = plane(source, context());
  assert.equal(object.geometry.attributes.position.usage, THREE.DynamicDrawUsage);
  assert.equal(object.geometry.index.usage, THREE.DynamicDrawUsage);
  assert.equal(object.geometry.userData.ogreBufferUsage.vertex.useShadow, false);
});

test('entities sharing a source XML mesh retain independent buffer policies', async t => {
  transport(t, { 'shared.mesh.xml': meshXML() });
  const scene = `<scene><nodes><node><entity name="dynamic" meshFile="shared.mesh"><vertexBuffer usage="dynamic"/><indexBuffer usage="dynamicwriteonly"/></entity><entity name="static" meshFile="shared.mesh"><vertexBuffer usage="static" useShadow="false"/><indexBuffer usage="staticwriteonly"/></entity></node></nodes></scene>`;
  const root = await new OgreMaxLoader().parseAsync(scene, 'example.scene');
  const dynamic = root.getObjectByName('dynamic').children[0].children[0].geometry;
  const staticGeometry = root.getObjectByName('static').children[0].children[0].geometry;
  assert.notEqual(dynamic, staticGeometry);
  assert.equal(dynamic.attributes.position.usage, THREE.DynamicDrawUsage);
  assert.equal(dynamic.index.usage, THREE.DynamicDrawUsage);
  assert.equal(staticGeometry.attributes.position.usage, THREE.StaticDrawUsage);
  assert.equal(staticGeometry.index.usage, THREE.StaticDrawUsage);
  assert.equal(staticGeometry.userData.ogreBufferUsage.vertex.useShadow, false);
  await assert.rejects(new OgreMaxLoader().parseAsync(scene.replace('usage="dynamic"', 'usage="frequent"'), 'example.scene'), /Unknown vertexBuffer usage/);
});
