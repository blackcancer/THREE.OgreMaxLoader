import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml } from './helpers.js';
import * as x from '../src/xml.js';
import { resolveURL, xmlURL, companionURL, baseURL, notify } from '../src/resources.js';

test('XML attributes, finite numbers, counts and booleans', () => {
  const n = xml('<n a="2.5" i="3" t="TRUE" f="false" bad="oops" empty="" negative="-1"/>');
  assert.equal(x.attr(n, 'missing'), ''); assert.equal(x.attr(null, 'a', 'b'), 'b');
  assert.equal(x.number(n, 'a'), 2.5); assert.equal(x.number(null, 'x'), 0);
  assert.equal(x.integer(n, 'i'), 3); assert.equal(x.integer(null, 'x'), 0);
  assert.equal(x.bool(n, 't'), true); assert.equal(x.bool(n, 'f'), false); assert.equal(x.bool(null, 'x'), false);
  assert.equal(x.required(n, 'i'), '3');
  for (const attr of ['bad', 'empty']) assert.throws(() => x.number(n, attr), { code: 'E_FORMAT' });
  for (const attr of ['negative', 'a']) assert.throws(() => x.integer(n, attr), { code: 'E_RANGE' });
  assert.throws(() => x.bool(n, 'bad')); assert.throws(() => x.required(n, 'missing'), { code: 'E_XML' });
  assert.doesNotThrow(() => x.check(true, 'ok')); assert.throws(() => x.check(false, 'bad'));
  const error = new x.OgreMaxError('E_IO', 'failed', { url: 'a' }); assert.equal(error.meta.url, 'a');
});

test('direct children, metadata, transforms and rotation representations', () => {
  const n = xml('<n a="1">text<![CDATA[data]]><position x="1"/><node><position x="99"/></node></n>');
  assert.equal(x.children(n).length, 2); assert.equal(x.children(null).length, 0);
  assert.equal(x.children(n, 'position').length, 1); assert.equal(x.child(null, 'n'), undefined);
  assert.equal(x.metadata(n).text, 'textdata'); assert.equal(x.metadata(n).attributes.a, '1');
  assert.deepEqual(x.vector(null).toArray(), [0, 0, 0]); assert.deepEqual(x.color(null).toArray(), [1, 1, 1]);
  assert.deepEqual(x.transform(n, new THREE.Object3D()).position.toArray(), [1, 0, 0]);
  assert.deepEqual(x.transform(xml('<n><translate y="2"/><scale factor="2"/></n>'), new THREE.Object3D()).scale.toArray(), [2, 2, 2]);
  assert.equal(x.transform(xml('<n><translation x="4"/><rotate angleX="90"/></n>'), new THREE.Object3D()).position.x, 4);
  assert.deepEqual(x.rotation(null).toArray(), [0, 0, 0, 1]);
  assert.equal(x.rotation(xml('<r qx="0" qy="0" qz="0" qw="2"/>')).w, 1);
  assert.throws(() => x.rotation(xml('<r qx="0" qy="0" qz="0" qw="0"/>')));
  assert.throws(() => x.rotation(xml('<r qx="1"/>')));
  const axis = x.rotation(xml('<r axisX="0" axisY="0" axisZ="1" angle="1"/>'));
  assert.ok(Math.abs(axis.z - Math.sin(0.5)) < 1e-8);
  assert.ok(axis.equals(x.rotation(xml('<r><axis z="1"/><angle value="1"/></r>'))));
  assert.throws(() => x.rotation(xml('<r angle="1"/>')));
  assert.equal(x.rotation(xml('<r angle="0"/>')).w, 1);
  assert.ok(x.rotation(xml('<r angleZ="90"/>')).angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)) < 1e-6);
});

test('document validation, unknown element reporting, and strict mode', () => {
  assert.equal(x.documentRoot('<mesh/>').nodeName, 'mesh');
  const doc = new DOMParser().parseFromString('<scene/>', 'application/xml');
  assert.equal(x.documentRoot(doc).nodeName, 'scene');
  for (const value of ['<x>', '<x><y></x>', '<!DOCTYPE x><x/>', '<parsererror/>']) assert.throws(() => x.documentRoot(value), { code: 'E_XML' });
  assert.throws(() => x.documentRoot(null), { code: 'E_XML' });
  const Parser = globalThis.DOMParser;
  delete globalThis.DOMParser;
  assert.throws(() => x.documentRoot('<a/>'), { code: 'E_RUNTIME' });
  globalThis.DOMParser = Parser;
  const diagnostics = [];
  x.unsupported(xml('<n><yes/><no/></n>'), ['yes'], diagnostics, false);
  assert.equal(diagnostics[0].path, 'n/no');
  assert.throws(() => x.unsupported(xml('<n><no/></n>'), [], [], true), { code: 'E_UNSUPPORTED' });
});

test('URL resolution and callback error isolation', () => {
  assert.equal(resolveURL('file'), 'file');
  assert.equal(resolveURL('file', 'https://a/b/'), 'https://a/b/file');
  for (const absolute of ['https://a/a', '//host/a', '/root/a', 'data:text/plain,abc']) assert.equal(resolveURL(absolute, 'other/'), absolute);
  assert.equal(resolveURL('.././b', 'a/'), 'b'); assert.equal(resolveURL('../../b'), '../../b');
  assert.equal(xmlURL('a.mesh?token=1'), 'a.mesh.xml?token=1'); assert.equal(xmlURL('a.mesh.xml'), 'a.mesh.xml');
  assert.equal(companionURL('a.scene'), 'a.material'); assert.equal(baseURL('a/b.scene'), 'a/');
  const diagnostics = []; notify(undefined, 1, diagnostics); notify(() => { throw Error('callback'); }, 1, diagnostics);
  let value; notify(v => { value = v; }, 3, diagnostics); assert.equal(value, 3); assert.equal(diagnostics[0].code, 'E_CALLBACK');
});
