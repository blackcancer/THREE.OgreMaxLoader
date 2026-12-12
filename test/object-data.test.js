import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context } from './helpers.js';
import { objectData } from '../src/object-data.js';
import { scene } from '../src/scene.js';

test('XML custom vec4 components reject float32 overflow even in overwritten blocks', () => {
  for (const content of ['<customParameter x="1e40"/>', '<parameter w="-1e40"/>']) {
    const source = `<node><customParameters>${content}</customParameters><customParameters><customParameter x="1"/></customParameters></node>`;
    assert.throws(() => objectData(xml(source), new THREE.Group()), { code: 'E_FORMAT' });
  }
  const value = objectData(xml('<node><customParameters><customParameter x="3e38" y="-3e38" z="1e-40"/></customParameters></node>'), new THREE.Group());
  assert.deepEqual(value.userData.ogreCustomParameters[0], [3e38, -3e38, 1e-40, 0]);
});

test('application data is typed on movable objects and preserves reference, notes and custom parameters', () => {
  const data = '<userDataReference id="external"/><userData><![CDATA[hello]]><property name="__proto__" data="safe"/><property name="count" type="int" data="-2"/><property name="ogre" data="reserved"/></userData><customParameters><parameter id="4" x="1" y="2" z="3" w="4"/><customParameter id="5" x="-1"/><customParameter/></customParameters><noteTracks><noteTrack name="events"><note time="0"><![CDATA[start]]></note><note time="0">same time</note></noteTrack></noteTracks>';
  const root = scene(xml(`<scene>${data}<nodes><node><camera name="camera">${data}</camera><light name="light">${data}</light><entity name="entity">${data}</entity><plane name="plane"><normal z="1"/>${data}</plane><billboardSet name="billboards">${data}</billboardSet></node></nodes></scene>`), { ...context(), strict: true }).root;
  for (const object of [root, ...['camera', 'light', 'entity', 'plane', 'billboards'].map(name => root.getObjectByName(name))]) {
    assert.equal(object.userData.ogreUserDataReference, 'external');
    assert.equal(object.userData.count, -2); assert.equal(object.userData.__proto__, 'safe');
    assert.equal(Object.getPrototypeOf(object.userData), Object.prototype);
    assert.equal(object.userData.ogreProperties.ogre, 'reserved'); assert.equal(typeof object.userData.ogre, 'object');
    assert.equal(object.userData.ogreText, 'hello');
    assert.deepEqual(object.userData.ogreCustomParameters[4], [1, 2, 3, 4]);
    assert.deepEqual(object.userData.ogreCustomParameters[5], [-1, 0, 0, 0]);
    assert.deepEqual(object.userData.ogreCustomParameters[0], [0, 0, 0, 0]);
    assert.equal(object.userData.ogreCustomParameterEntries.length, 3);
    assert.deepEqual(object.userData.ogreNoteTracks[0].notes, [{ time: 0, text: 'start' }, { time: 0, text: 'same time' }]);
  }
  for (const content of [
    '<userData><property name="n" type="int" data="1.5"/></userData>',
    '<userData><property name="n" type="typo" data="1"/></userData>',
    '<customParameters><parameter id="-1"/></customParameters>',
    '<noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks>'
  ]) assert.throws(() => objectData(xml(`<node>${content}</node>`), new THREE.Group()));
});

test('repeated customParameters replace the source vector while duplicate IDs use last-write values', () => {
  const first = '<customParameters><customParameter id="1" x="2"/><parameter id="1" y="3"/><customParameter id="4" z="5"/></customParameters>';
  const next = '<customParameters><customParameter id="1" w="7"/><customParameter id="1" x="8"/></customParameters>';
  const object = objectData(xml(`<node>${first}${next}</node>`), new THREE.Group(), { ...context(), strict: true });
  assert.deepEqual(object.userData.ogreCustomParameterEntries, [
    { id: 1, value: [0, 0, 0, 7] }, { id: 1, value: [8, 0, 0, 0] }
  ]);
  assert.deepEqual(object.userData.ogreCustomParameters[1], [8, 0, 0, 0]);
  assert.equal(object.userData.ogreCustomParameters[4], undefined);
  const cleared = objectData(xml(`<node>${first}<customParameters/></node>`), new THREE.Group());
  assert.deepEqual(cleared.userData.ogreCustomParameterEntries, []);
  assert.deepEqual(Object.keys(cleared.userData.ogreCustomParameters), []);
  assert.throws(() => objectData(xml(`<node><customParameters><customParameter x="not-a-number"/></customParameters>${next}</node>`), new THREE.Group()));
  const root = scene(xml(`<scene><nodes><node name="marker">${first}${next}</node></nodes></scene>`), { ...context(), strict: true }).root;
  assert.deepEqual(root.getObjectByName('marker').userData.ogreCustomParameters[1], [8, 0, 0, 0]);
});

test('repeated user text and references follow OgreMax source order and preserve typed properties', () => {
  const fields = '<userDataReference id="old"/><userData>first<property name="count" type="int" data="1"/>later</userData>'
    + '<userDataReference id=""/><userData><property name="count" type="int" data="2"/></userData>';
  const object = objectData(xml(`<node>${fields}</node>`), new THREE.Group(), { ...context(), strict: true });
  assert.equal(object.userData.ogreUserDataReference, '');
  assert.equal(object.userData.ogreText, 'first');
  assert.equal(object.userData.count, 2);
  assert.equal(object.userData.ogreProperties.count, 2);
  const changed = objectData(xml('<node><userData>before</userData><userData><![CDATA[after]]></userData><userDataReference id="last"/></node>'), new THREE.Group());
  assert.equal(changed.userData.ogreText, 'after');
  assert.equal(changed.userData.ogreUserDataReference, 'last');
  const empty = objectData(xml('<node><userDataReference/></node>'), new THREE.Group());
  assert.equal(empty.userData.ogreUserDataReference, '');
  assert.throws(() => objectData(xml('<node><userData><property name="x" type="int" data="1.5"/></userData><userData>valid</userData></node>'), new THREE.Group()));
  const root = scene(xml(`<scene><nodes><node name="marker">${fields}</node></nodes></scene>`), { ...context(), strict: true }).root;
  assert.equal(root.getObjectByName('marker').userData.ogreText, 'first');
  assert.equal(root.getObjectByName('marker').userData.ogreUserDataReference, '');
});

test('application-data XML diagnoses nested human typos without binding unknown custom children', () => {
  for (const [content, path] of [
    ['<userDataReference id="x" iD="y"/>', 'userDataReference/@iD'],
    ['<userDataReference id="x"><oops/></userDataReference>', 'userDataReference/oops'],
    ['<userData bogus="1"/>', 'userData/@bogus'],
    ['<userData><proprety name="x" data="1"/></userData>', 'userData/proprety'],
    ['<userData><property name="x" data="1" typ="int"/></userData>', 'property/@typ'],
    ['<userData><property name="x" data="1"><oops/></property></userData>', 'property/oops'],
    ['<customParameters bogus="1"/>', 'customParameters/@bogus'],
    ['<customParameters><customParamter id="7"/></customParameters>', 'customParameters/customParamter'],
    ['<customParameters><customParameter id="1" q="1"/></customParameters>', 'customParameter/@q'],
    ['<customParameters><customParameter id="1"><oops/></customParameter></customParameters>', 'customParameter/oops'],
    ['<noteTracks bogus="1"/>', 'noteTracks/@bogus'],
    ['<noteTracks><notetrack/></noteTracks>', 'noteTracks/notetrack'],
    ['<noteTracks><noteTrack nam="x"/></noteTracks>', 'noteTrack/@nam'],
    ['<noteTracks><noteTrack><nore time="0"/></noteTrack></noteTracks>', 'noteTrack/nore'],
    ['<noteTracks><noteTrack><note tme="0"/></noteTrack></noteTracks>', 'note/@tme'],
    ['<noteTracks><noteTrack><note time="0"><oops/></note></noteTrack></noteTracks>', 'note/oops']
  ]) {
    const lenient = context();
    const object = objectData(xml(`<node>${content}</node>`), new THREE.Group(), lenient);
    assert.equal(lenient.diagnostics.length, 1, path);
    assert.equal(lenient.diagnostics[0].path, path);
    if (path === 'customParameters/customParamter') assert.deepEqual(Object.keys(object.userData.ogreCustomParameters), []);
    assert.throws(() => objectData(xml(`<node>${content}</node>`), new THREE.Group(), { ...context(), strict: true }), /E_UNSUPPORTED/);
  }
  const sceneContext = { ...context(), strict: true };
  assert.throws(() => scene(xml('<scene><nodes><node><light><noteTracks><noteTrack><note tme="1"/></noteTrack></noteTracks></light></node></nodes></scene>'), sceneContext), /E_UNSUPPORTED.*note\/@tme/);
});

test('repeated noteTracks blocks replace tracks in XML order and validate overwritten notes', () => {
  const first = '<noteTracks><noteTrack name="old"><note time="0">start</note></noteTrack><noteTrack name="removed"/></noteTracks>';
  const second = '<noteTracks><noteTrack name="new"><note time="2">end</note></noteTrack></noteTracks>';
  const parsed = objectData(xml(`<node>${first}${second}</node>`), new THREE.Group());
  assert.deepEqual(parsed.userData.ogreNoteTracks, [{ name: 'new', notes: [{ time: 2, text: 'end' }] }]);
  const cleared = objectData(xml(`<node>${first}<noteTracks/></node>`), new THREE.Group());
  assert.deepEqual(cleared.userData.ogreNoteTracks, []);
  assert.throws(() => objectData(xml(`<node><noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks>${second}</node>`), new THREE.Group()), /Negative note time/);
  const tolerant = context();
  objectData(xml(`<node><noteTracks><noteTrack><note tme="1"/></noteTrack></noteTracks>${second}</node>`), new THREE.Group(), tolerant);
  assert.equal(tolerant.diagnostics.length, 1);
  assert.throws(() => objectData(xml(`<node><noteTracks><noteTrack><note tme="1"/></noteTrack></noteTracks>${second}</node>`), new THREE.Group(), { ...context(), strict: true }), /E_UNSUPPORTED/);
  const root = scene(xml(`<scene><nodes><node name="marker">${first}${second}</node></nodes></scene>`), { ...context(), strict: true }).root;
  assert.deepEqual(root.getObjectByName('marker').userData.ogreNoteTracks, parsed.userData.ogreNoteTracks);
});
