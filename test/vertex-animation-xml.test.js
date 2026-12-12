import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { xml, meshXML, submesh, context } from './helpers.js';
import { mesh } from '../src/geometry.js';

const poses = '<poses><pose target="submesh" index="0" name="rise"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
const poseTrack = '<track target="submesh" index="0" type="pose"><keyframes><keyframe time="0"><poseref poseindex="0" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="0" influence="1"/></keyframe></keyframes></track>';
const vertices = '<position x="0" y="0" z="0"/><normal x="0" y="0" z="1"/><position x="1" y="0" z="0"/><normal x="0" y="0" z="1"/><position x="0" y="1" z="0"/><normal x="0" y="0" z="1"/>';
const morphTrack = `<track target="submesh" index="1" type="morph"><keyframes><keyframe time="0">${vertices}</keyframe><keyframe time="1">${vertices.replace('z="0"', 'z="2"')}</keyframe></keyframes></track>`;
const animation = `<animations><animation name="mixed" length="1"><baseinfo baseanimationname="mixed" basekeyframetime="0.5"/><tracks>${poseTrack}${morphTrack}</tracks></animation></animations>`;
const source = extra => meshXML(extra, submesh() + submesh());
const fields = ['poses', 'pose', 'poseoffset', 'animations', 'animation', 'baseinfo', 'tracks', 'track', 'keyframes', 'keyframe', 'position', 'normal', 'poseref'];

test('mesh vertex-animation vocabulary diagnoses unknown attributes and children at every DTD element before allocation', () => {
  const body = poses + animation;
  for (const tag of fields) for (const kind of ['attribute', 'child']) {
    const value = kind === 'attribute'
      ? body.replace(new RegExp(`<${tag}(?=[\\s>])`), `<${tag} misspelled="1"`)
      : body.replace(new RegExp(`<${tag}(?=[\\s>])([^>]*?)(/?)>`), (_, attributes, selfClosing) => `<${tag}${attributes}><toString/>${selfClosing ? `</${tag}>` : ''}`);
    const tolerant = context();
    mesh(xml(source(value)), tolerant);
    assert.deepEqual(tolerant.diagnostics.map(item => item.path), [`${tag}/${kind === 'attribute' ? '@misspelled' : 'toString'}`], `${tag}/${kind}`);
    const strict = { ...context(), strict: true, allocated: new Set() };
    assert.throws(() => mesh(xml(source(value)), strict), { code: 'E_UNSUPPORTED' });
    assert.equal(strict.allocated.size, 0, 'grammar failure precedes geometry/material allocation');
  }
});

test('mesh vertex-animation spelling checks also inspect ignored repeated containers and preserve valid animation behavior', () => {
  const clean = source(poses + animation);
  const strict = { ...context(), strict: true };
  const data = mesh(xml(clean), strict); assert.deepEqual(strict.diagnostics, []);
  const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play(); mixer.update(0.5);
  const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 0);
  data.objects[1].getVertexPosition(0, v); assert.equal(v.z, 1);
  for (const repeated of [poses.replace('<poseoffset ', '<poseoffset typo="1" '), animation.replace('<keyframes>', '<keyframes typo="1">')]) {
    const tolerant = context(); const node = xml(source(poses + animation + repeated));
    const parsed = mesh(node, tolerant);
    assert.equal(parsed.root.animations.length, 1);
    assert.equal(tolerant.diagnostics.length, 1);
    assert.equal(parsed.root.userData.ogre.children.filter(item => item.tag === node.lastChild.nodeName).length, 2);
    assert.throws(() => mesh(node, { ...context(), strict: true, allocated: new Set() }), { code: 'E_UNSUPPORTED' });
  }
  for (const untouched of [source(''), source('<poses/><animations/>')]) {
    assert.equal(mesh(xml(untouched), { ...context(), strict: true }).root.animations.length, 0);
  }
});

test('public mesh parsing rejects misspelled vertex-animation fields in strict mode and retains permissive diagnostics', async () => {
  for (const tag of fields) {
    const markup = source((poses + animation).replace(new RegExp(`<${tag}(?=[\\s>])`), `<${tag} lenght="1"`));
    const loader = new OgreMaxLoader(); loader.strict = true;
    assert.throws(() => loader.parse(markup), { code: 'E_UNSUPPORTED' });
    await assert.rejects(loader.parseAsync(markup), { code: 'E_UNSUPPORTED' });
    loader.strict = false;
    for (const root of [loader.parse(markup).mesh, await loader.parseAsync(markup)]) {
      assert.equal(root.animations.length, 1);
      assert.deepEqual(loader.diagnostics.map(item => item.path), [`${tag}/@lenght`]);
    }
  }
});

test('vertex-animation diagnostics retain XML order and DOM ownership; misspelled required values still fail conversion', () => {
  const node = xml(source(poses.replace('<poseoffset ', '<poseoffset typo="1" ') + animation.replace('<normal ', '<normal typo="1" ') + '<poses typo="1"/>'));
  const snapshot = node.toString(), tolerant = context();
  mesh(node, tolerant);
  assert.deepEqual(tolerant.diagnostics.map(item => item.path), ['poseoffset/@typo', 'normal/@typo', 'poses/@typo']);
  assert.equal(node.toString(), snapshot, 'validation and conversion do not mutate the caller DOM');
  for (const [before, after, code] of [
    ['target="submesh"', 'targte="submesh"', 'E_XML'],
    ['x="0" y="0" z="2"', 'xx="0" y="0" z="2"', 'E_FORMAT'],
    ['time="0"', 'tme="0"', 'E_FORMAT'],
    ['poseindex="0"', 'poseidnex="0"', 'E_FORMAT']
  ]) {
    const malformed = xml(source((poses + animation).replace(before, after))), warning = context();
    assert.throws(() => mesh(malformed, warning), { code });
    assert.equal(warning.diagnostics.length, 1);
    assert.throws(() => mesh(malformed, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  const missingLength = xml(source((poses + animation).replace('length="1"', 'lenght="1"')));
  const lengthWarning = context();
  assert.equal(mesh(missingLength, lengthWarning).root.animations[0].duration, 0);
  assert.deepEqual(lengthWarning.diagnostics.map(item => item.path), ['animation/@lenght']);
  assert.throws(() => mesh(missingLength, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  const misplaced = source(poses + animation.replace('<baseinfo baseanimationname="mixed" basekeyframetime="0.5"/>', '<baseinfo baseanimationname="mixed" basekeyframetime="0.5"><track type="ignored"/></baseinfo>'));
  const warning = context(); mesh(xml(misplaced), warning);
  assert.deepEqual(warning.diagnostics.map(item => item.path), ['baseinfo/track'], 'misplaced known names are not traversed as supported owners');
});
