import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context, transport } from './helpers.js';
import { boundingVolume, externalItems } from '../src/external-items.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';

const meshVolume = '<boundingVolume type="mesh" faceCount="1"><size x="4" y="5" z="6"/><faces><face><vertex x="0"/><vertex x="1"/><vertex y="1"/></face></faces></boundingVolume>';
const sceneXML = item => `<scene><externals>${item}</externals></scene>`;

test('repeated externals containers deliver every XML item to its adapter', async () => {
  const input = '<scene><externals><item name="first" type="physics"><file name="first.dat"/></item></externals><externals><item name="second" type="physics"><file name="second.dat"/></item></externals></scene>';
  const loader = new OgreMaxLoader(); loader.strict = true;
  const received = [];
  loader.adapters.externalItem = request => { received.push(request.reference); return new THREE.Group(); };
  const root = await loader.parseAsync(input, 'items.scene');
  assert.deepEqual(root.userData.ogreExternalItems.map(item => item.name), ['first', 'second']);
  assert.deepEqual(received, ['first.dat', 'second.dat']);
  assert.equal(root.getObjectByName('first').children.length, 1);
  assert.equal(root.getObjectByName('second').children.length, 1);
  assert.deepEqual(loader.diagnostics, []);
  for (const [fragment, path] of [
    ['<externals typo="1"/>', 'externals/@typo'],
    ['<externals><itme type="physics"/></externals>', 'externals/itme']
  ]) {
    const source = `<scene><externals/>${fragment}</scene>`;
    const permissive = new OgreMaxLoader(); permissive.parse(source);
    assert.ok(permissive.diagnostics.some(entry => entry.path === path), path);
    const strict = new OgreMaxLoader(); strict.strict = true;
    assert.throws(() => strict.parse(source), { code: 'E_UNSUPPORTED' }, path);
  }
});

test('external item XML retains source transforms, data and source-defined bounds', () => {
  const source = sceneXML(`<item name="bridge" type="physics"><file name="bridge.dat"/><position x="2"/><rotation angle="1.5707963267948966" axisX="0" axisY="0" axisZ="1"/><scale x="3" y="2" z="1"/>${meshVolume}<userDataReference id="ref"/><userData>text</userData><noteTracks><noteTrack name="cue"><note time="2">open</note></noteTrack></noteTracks></item>`);
  const imported = new OgreMaxLoader().parse(source).scene;
  const item = imported.userData.ogreExternalItems[0];
  const holder = imported.getObjectByName('bridge');
  assert.equal(item.type, 'physics'); assert.equal(item.reference, 'bridge.dat');
  assert.deepEqual(item.position.toArray(), [2, 0, 0]);
  assert.deepEqual(item.scale.toArray(), [3, 2, 1]);
  assert.ok(item.quaternion.angleTo(holder.quaternion) < 1e-12);
  assert.equal(item.boundingVolume.type, 'mesh');
  assert.deepEqual(item.boundingVolume.size.toArray(), [4, 5, 6]);
  assert.deepEqual(item.boundingVolume.faces[0].map(v => v.toArray()), [[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
  assert.equal(holder.userData.ogreUserDataReference, 'ref');
  assert.equal(holder.userData.ogreText, 'text');
  assert.equal(holder.userData.ogreNoteTracks[0].notes[0].text, 'open');
  assert.equal(holder.children.length, 0);
  assert.equal(item.source.tag, 'item');
  const material = new OgreMaxLoader().parse(sceneXML('<item name="library" type="material"><file name="m.material"/></item>')).scene;
  assert.equal(material.userData.ogreExternalItems[0].reference, 'm.material');
  assert.equal(material.getObjectByName('library'), undefined);
});

test('repeated external file children select the final reference and validate each XML leaf', async () => {
  const loader = new OgreMaxLoader();
  let received;
  loader.adapters.externalItem = request => {
    received = request.reference;
    return new THREE.Group();
  };
  const source = sceneXML('<item name="bridge" type="physics"><file name="old.dat"/><file name="new.dat"/></item>');
  assert.equal(loader.parse(source).scene.userData.ogreExternalItems[0].reference, 'new.dat');
  await loader.parseAsync(source, 'bridge.scene');
  assert.equal(received, 'new.dat');
  const emptyFinal = sceneXML('<item type="physics"><file name="old.dat"/><file/></item>');
  assert.equal(loader.parse(emptyFinal).scene.userData.ogreExternalItems[0].reference, '');
  await loader.parseAsync(emptyFinal, 'bridge.scene');
  assert.equal(received, '');
  const tolerant = new OgreMaxLoader();
  tolerant.parse(sceneXML('<item type="physics"><file typo="x"><unexpected/></file><file name="new.dat"/></item>'));
  assert.equal(tolerant.diagnostics.length, 2);
  const strict = new OgreMaxLoader(); strict.strict = true;
  for (const invalid of ['<file typo="x"/><file name="new.dat"/>', '<file><unexpected/></file><file name="new.dat"/>']) {
    assert.throws(() => strict.parse(sceneXML(`<item type="physics">${invalid}</item>`)), { code: 'E_UNSUPPORTED' });
  }
});

test('external bounding volume variants and malformed human input are checked', () => {
  const ctx = context();
  assert.equal(boundingVolume(undefined, ctx), undefined);
  assert.deepEqual(boundingVolume(xml('<boundingVolume type="SPHERE" radius="2"/>'), ctx).radius, 2);
  assert.equal(boundingVolume(xml('<boundingVolume type="box"><size x="2"/></boundingVolume>'), ctx).size.x, 2);
  for (const type of ['capsule', 'cylinder']) {
    const defaults = boundingVolume(xml(`<boundingVolume type="${type}"/>`), ctx);
    assert.equal(defaults.type, type);
    assert.equal(defaults.radius, 0);
    assert.equal(defaults.size.x, 0);
    assert.throws(() => boundingVolume(xml(`<boundingVolume type="${type}" height="-1"/>`), ctx));
  }
  for (const invalid of [
    '<boundingVolume/>', '<boundingVolume type="typo"/>',
    '<boundingVolume type="sphere" radius="-1"/>',
    '<boundingVolume type="mesh" faceCount="-1"/>',
    '<boundingVolume type="mesh" faceCount="1.5"/>',
    '<boundingVolume type="mesh" faceCount="abc"/>'
  ]) assert.throws(() => boundingVolume(xml(invalid), ctx));
  const tolerated = context();
  boundingVolume(xml('<boundingVolume type="box" typo="1"><extra/><size/></boundingVolume>'), tolerated);
  assert.equal(tolerated.diagnostics.length, 2);
  const strict = context(); strict.strict = true;
  assert.throws(() => boundingVolume(xml('<boundingVolume type="box" typo="1"/>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => boundingVolume(xml('<boundingVolume type="box"><extra/></boundingVolume>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => boundingVolume(xml('<boundingVolume type="mesh" faceCount="1"><faces><face><vertex extra="1"/><vertex/><vertex/></face></faces></boundingVolume>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => boundingVolume(xml('<boundingVolume type="mesh" faceCount="1"><faces typo="1"/></boundingVolume>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => boundingVolume(xml('<boundingVolume type="mesh" faceCount="1"><faces><face typo="1"/></faces></boundingVolume>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => boundingVolume(xml('<boundingVolume type="box"><size typo="1"/></boundingVolume>'), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => new OgreMaxLoader().parse(sceneXML('<item/>')), /Missing type/);
  const parent = new THREE.Group(), root = new THREE.Scene();
  const entries = externalItems(xml(sceneXML('<item name="x" type="other" typo="1"><unexpected/></item>')), parent, root, context());
  assert.equal(entries.length, 1);
  assert.equal(parent.children.length, 1);
  assert.throws(() => externalItems(xml(sceneXML('<item type="other" typo="1"/>')), new THREE.Group(), new THREE.Scene(), strict), { code: 'E_UNSUPPORTED' });
  assert.throws(() => externalItems(xml(sceneXML('<item type="other"><unexpected/></item>')), new THREE.Group(), new THREE.Scene(), strict), { code: 'E_UNSUPPORTED' });
});

test('repeated external bounds retain size and faces while each faces block rewrites from zero', async () => {
  const source = sceneXML('<item name="bounds" type="physics">'
    + '<boundingVolume type="mesh" radius="4" faceCount="2"><size x="2"/><faces>'
    + '<face><vertex x="1"/><vertex y="1"/><vertex z="1"/></face>'
    + '<face><vertex x="2"/></face></faces></boundingVolume>'
    + '<boundingVolume type="box" faceCount="2"><faces><face><vertex x="3"/></face></faces>'
    + '<size y="5"/><faces><face><vertex x="7"/><vertex y="8"/><vertex z="9"/><vertex x="99"/></face>'
    + '<face><vertex x="4"/></face><face><vertex x="99"/></face></faces></boundingVolume>'
    + '<boundingVolume type="sphere" radius="6"><size z="10"/></boundingVolume>'
    + '</item>');
  const loader = new OgreMaxLoader();
  let adapted;
  loader.adapters.externalItem = request => { adapted = request.item.boundingVolume; return new THREE.Group(); };
  const parsed = loader.parse(source).scene.userData.ogreExternalItems[0].boundingVolume;
  assert.equal(parsed.type, 'sphere'); assert.equal(parsed.radius, 6);
  assert.deepEqual(parsed.size.toArray(), [0, 0, 10]);
  assert.deepEqual(parsed.faces.map(face => face.map(vertex => vertex.toArray())), [
    [[7, 0, 0], [0, 8, 0], [0, 0, 9]],
    [[4, 0, 0], [0, 0, 0], [0, 0, 0]]
  ]);
  await loader.parseAsync(source, 'bounds.scene');
  assert.deepEqual(adapted.faces[0][0].toArray(), [7, 0, 0]);
  const padded = boundingVolume(xml('<boundingVolume type="mesh" faceCount="2"><faces><face><vertex x="5"/></face></faces></boundingVolume>'), context());
  assert.deepEqual(padded.faces[1].map(vertex => vertex.toArray()), [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  const strict = new OgreMaxLoader(); strict.strict = true;
  assert.throws(() => strict.parse(sceneXML('<item type="physics"><boundingVolume type="box" typo="x"/><boundingVolume type="sphere"/></item>')), { code: 'E_UNSUPPORTED' });
});

test('external adapters receive final structured note tracks including an empty replacement', async () => {
  const source = sceneXML('<item name="bridge" type="physics">'
    + '<noteTracks><noteTrack name="old"><note time="1">open</note></noteTrack></noteTracks>'
    + '<noteTracks><noteTrack name="final"><note time="2">close</note></noteTrack></noteTracks></item>');
  const loader = new OgreMaxLoader();
  let received;
  loader.adapters.externalItem = request => { received = request.item.noteTracks; return new THREE.Group(); };
  assert.deepEqual(loader.parse(source).scene.userData.ogreExternalItems[0].noteTracks, [{ name: 'final', notes: [{ time: 2, text: 'close' }] }]);
  await loader.parseAsync(source, 'bridge.scene');
  assert.deepEqual(received, [{ name: 'final', notes: [{ time: 2, text: 'close' }] }]);
  const cleared = sceneXML('<item type="physics"><noteTracks><noteTrack name="old"/></noteTracks><noteTracks/></item>');
  assert.deepEqual(loader.parse(cleared).scene.userData.ogreExternalItems[0].noteTracks, []);
  await loader.parseAsync(cleared, 'bridge.scene');
  assert.deepEqual(received, []);
  assert.throws(() => loader.parse(sceneXML('<item type="physics"><noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks><noteTracks/></item>')), /Negative note time/);
});

test('external adapters receive source-order user text and an explicitly cleared reference', async () => {
  const source = sceneXML('<item type="physics"><userDataReference id="old"/><userData>first</userData>'
    + '<userDataReference/><userData><property name="hint" data="later"/></userData></item>');
  const loader = new OgreMaxLoader();
  let received;
  loader.adapters.externalItem = request => { received = request.item; return new THREE.Group(); };
  const item = loader.parse(source).scene.userData.ogreExternalItems[0];
  assert.equal(item.userData, 'first'); assert.equal(item.userDataReference, '');
  await loader.parseAsync(source, 'data.scene');
  assert.equal(received.userData, 'first'); assert.equal(received.userDataReference, '');
  assert.equal(loader.parse(sceneXML('<item type="physics"/>')).scene.userData.ogreExternalItems[0].userData, '');
  assert.equal(loader.parse(sceneXML('<item type="physics"/>')).scene.userData.ogreExternalItems[0].userDataReference, '');
});

test('non-material external items require explicit adapters and join scene updates', async t => {
  transport(t, { 'bridge.dat': 'payload' });
  const source = sceneXML('<item name="bridge" type="physics"><file name="bridge.dat"/><position x="2"/></item>');
  const loader = new OgreMaxLoader(); let total = 0;
  await assert.rejects(loader.parseAsync(source, 'scene.scene'), { code: 'E_ADAPTER' });
  loader.adapters.externalItem = async request => {
    assert.equal(request.item.type, 'physics'); assert.equal(request.reference, 'bridge.dat');
    assert.equal(request.item.position.x, 2); assert.equal(request.source.tag, 'item');
    assert.equal(request.resolve('bridge.dat'), 'bridge.dat');
    assert.equal(await request.readText('bridge.dat'), 'payload');
    return { object: new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), update: dt => { total += dt; } };
  };
  const root = await loader.parseAsync(source, 'scene.scene');
  assert.equal(root.getObjectByName('bridge').children[0].isMesh, true);
  root.userData.updateOgre(0.5); assert.equal(total, 0.5);
  loader.resourceMode = 'native';
  await assert.rejects(loader.parseAsync(source, 'scene.scene'), { code: 'E_ADAPTER' });
  loader.resourceMode = 'adapter';
  const adapted = await loader.parseAsync(source, 'scene.scene');
  assert.equal(adapted.getObjectByName('bridge').children[0].isMesh, true);
  loader.adapters.externalItem = () => new THREE.Group();
  assert.equal((await loader.parseAsync(source, 'scene.scene')).getObjectByName('bridge').children[0].isGroup, true);
  loader.adapters.externalItem = () => ({ object: new THREE.Group(), update: 1 });
  await assert.rejects(loader.parseAsync(source, 'scene.scene'), { code: 'E_ADAPTER' });
  loader.adapters.externalItem = () => undefined;
  await assert.rejects(loader.parseAsync(source, 'scene.scene'), { code: 'E_ADAPTER' });
  loader.adapters.externalItem = () => { throw new Error('decoder'); };
  await assert.rejects(loader.parseAsync(source, 'scene.scene'), error => error.code === 'E_ADAPTER' && error.meta.cause.message === 'decoder');
});
