import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { skeleton } from '../src/skeleton.js';
import { xml, context, transport, skeletonXML } from './helpers.js';

const source = `<skeleton blendmode="average"><bones><bone id="0" name="root"><position x="0" y="0" z="0"/><rotation angle="0"><axis x="0" y="0" z="1"/></rotation><scale factor="1"/></bone><bone id="1" name="tip"><position x="1"/></bone></bones><bonehierarchy><boneparent bone="tip" parent="root"/></bonehierarchy><animations><animation name="move" length="1" interpolationMode="linear" rotationInterpolationMode="spherical"><baseinfo basekeyframetime="0.5"/><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="0"/><rotate angle="0"><axis z="1"/></rotate><scale factor="1"/></keyframe><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations><animationlinks><animationlink skeletonName="source.skeleton" scale="1"/></animationlinks></skeleton>`;
const fields = ['skeleton', 'bones', 'bone', 'position', 'rotation', 'axis', 'scale', 'bonehierarchy', 'boneparent', 'animations', 'animation', 'baseinfo', 'tracks', 'track', 'keyframes', 'keyframe', 'translate', 'rotate', 'animationlinks', 'animationlink'];
const inject = (markup, tag, child) => child
  ? markup.replace(new RegExp(`<${tag}(?=[\\s>])([^>]*?)(/?)>`), (_, attrs, closed) => `<${tag}${attrs}><toString><bone misspelled="1"/></toString>${closed ? `</${tag}>` : ''}`)
  : markup.replace(new RegExp(`<${tag}(?=[\\s>])`), `<${tag} misspelled="1"`);

test('all twenty skeleton XML owners diagnose unknown attributes and nested children before conversion', () => {
  for (const tag of fields) for (const child of [false, true]) {
    const node = xml(inject(source, tag, child)), snapshot = node.toString(), tolerant = context();
    const data = skeleton(node, tolerant);
    assert.equal(data.skeleton.bones.length, 2);
    assert.deepEqual(tolerant.diagnostics.map(item => item.path), [`${tag}/${child ? 'toString' : '@misspelled'}`]);
    assert.equal(node.toString(), snapshot);
    assert.throws(() => skeleton(node, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  const early = source.replace('name="root"', 'name=""').replace('<animationlinks>', '<animationlinks misspelled="1">');
  assert.throws(() => skeleton(xml(early), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' }, 'structural preflight precedes bone construction/name conversion');
});

test('skeleton spelling preflight checks ignored repeated blocks and keeps positive native motion and local extensions', () => {
  const node = xml(source), clean = context();
  const data = skeleton(node, { ...clean, strict: true }); assert.deepEqual(clean.diagnostics, []);
  const root = new THREE.Group(); root.add(...data.roots);
  const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(data.animations[0]); action.play(); action.paused = true;
  for (const [time, x] of [[0, -1], [0.5, 0], [1, 1], [0.5, 0]]) { action.time = time; mixer.update(0); assert.equal(data.skeleton.bones[0].position.x, x); }
  for (const repeated of ['<bones><bone typo="1"/></bones>', '<bonehierarchy><boneparent typo="1"/></bonehierarchy>', '<animations><animation><tracks><track><keyframes typo="1"/></track></tracks></animation></animations>', '<animationlinks><animationlink typo="1"/></animationlinks>']) {
    const warning = context(), repeatedSource = source.replace('</skeleton>', repeated + '</skeleton>');
    assert.equal(skeleton(xml(repeatedSource), warning).skeleton.bones.length, 2);
    assert.equal(warning.diagnostics.length, 1);
    assert.throws(() => skeleton(xml(repeatedSource), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  const extensions = skeletonXML('<animations><animation name="local" length="0" interpolationMode="spline"><tracks><track bone="root"><keyframes><keyframe time="0"><translation x="2"/><rotation><axis z="1"/><angle value="0"/></rotation></keyframe></keyframes></track></tracks></animation></animations>', '<bone name="root"><translate x="1"/><rotate axisX="0" axisY="0" axisZ="1" angle="0"/><rotation qx="0" qy="0" qz="0" qw="1"/><rotation angleX="0" order="zxy"/></bone>');
  const local = context(); assert.equal(skeleton(xml(extensions), { ...local, strict: true }).animations[0].tracks[0].values[0], 3); assert.deepEqual(local.diagnostics, []);
  for (const tag of ['translation', 'angle']) for (const child of [false, true]) {
    const warning = context(); skeleton(xml(inject(extensions, tag, child)), warning);
    assert.deepEqual(warning.diagnostics.map(item => item.path), [`${tag}/${child ? 'toString' : '@misspelled'}`]);
    assert.throws(() => skeleton(xml(inject(extensions, tag, child)), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

test('public sync and async skeleton parsing propagate strict spelling checks and preserve permissive diagnostics', async t => {
  const requests = transport(t, { 'source.skeleton.xml': skeletonXML() });
  for (const tag of fields) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const markup = inject(source, tag, false), count = requests.length;
    assert.throws(() => loader.parse(markup), { code: 'E_UNSUPPORTED' });
    await assert.rejects(loader.parseAsync(markup), { code: 'E_UNSUPPORTED' });
    assert.equal(requests.length, count, 'strict structural failure cannot fetch animation links');
    loader.strict = false;
    for (const data of [loader.parse(markup).skeleton, await loader.parseAsync(markup)]) {
      assert.equal(data.animations.length, 1);
      assert.deepEqual(loader.diagnostics.map(item => item.path), [`${tag}/@misspelled`]);
    }
    loader.strict = true; assert.equal((await loader.parseAsync(source)).skeleton.bones.length, 2); assert.deepEqual(loader.diagnostics, []);
  }
});

test('linked skeleton dependencies inherit spelling policy and reject before transitive I/O then recover', async t => {
  const resources = { 'bad.skeleton.xml': inject(source, 'keyframe', false), 'source.skeleton.xml': skeletonXML() };
  const requests = transport(t, resources), loader = new OgreMaxLoader(); loader.strict = true;
  const root = skeletonXML('<animationlinks><animationlink skeletonName="bad.skeleton"/></animationlinks>');
  await assert.rejects(loader.parseAsync(root), { code: 'E_UNSUPPORTED' });
  assert.deepEqual(requests.map(item => item.url), ['bad.skeleton.xml']);
  loader.strict = false;
  const linked = await loader.parseAsync(root);
  assert.equal(linked.animations.length, 1);
  assert.deepEqual(Array.from(linked.animations[0].tracks[0].values), [-1, 0, 0, 1, 0, 0]);
  assert.deepEqual(loader.diagnostics.map(item => item.path), ['keyframe/@misspelled']);
  assert.deepEqual(requests.map(item => item.url), ['bad.skeleton.xml', 'bad.skeleton.xml', 'source.skeleton.xml']);
  resources['bad.skeleton.xml'] = source; loader.strict = true;
  assert.equal((await loader.parseAsync(root)).animations.length, 1); assert.deepEqual(loader.diagnostics, []);
});

test('skeleton spelling errors preserve source diagnostics and required-value failures without interpreting misplaced owners', () => {
  const warning = context();
  const ordered = source.replace('<bone id=', '<bone first="1" id=').replace('<keyframe time=', '<keyframe second="1" time=').replace('</skeleton>', '<bones third="1"/></skeleton>');
  skeleton(xml(ordered), warning);
  assert.deepEqual(warning.diagnostics.map(item => item.path), ['bone/@first', 'keyframe/@second', 'bones/@third']);
  assert.equal(warning.diagnostics[0].source.attributes.first, '1');
  for (const [before, after] of [['name="root"', 'nmae="root"'], ['bone="root"', 'bnoe="root"'], ['parent="root"', 'parnet="root"']]) {
    const malformed = source.replace(before, after), tolerant = context();
    assert.throws(() => skeleton(xml(malformed), tolerant), { code: 'E_RANGE' }); assert.equal(tolerant.diagnostics.length, 1);
    assert.throws(() => skeleton(xml(malformed), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  for (const [before, after, path, duration] of [
    ['length="1"', 'lenght="1"', 'animation/@lenght', 0],
    ['time="0"', 'tiem="0"', 'keyframe/@tiem', 1]
  ]) {
    const markup = source.replace(before, after), tolerant = context();
    const [clip] = skeleton(xml(markup), tolerant).animations;
    assert.equal(clip.duration, duration);
    assert.deepEqual(Array.from(clip.tracks[0].times), [0, 1]);
    assert.deepEqual(tolerant.diagnostics.map(item => item.path), [path]);
    assert.throws(() => skeleton(xml(markup), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  const misplaced = source.replace('<baseinfo basekeyframetime="0.5"/>', '<baseinfo basekeyframetime="0.5"><track typo="1"/></baseinfo>');
  const tolerant = context(); skeleton(xml(misplaced), tolerant); assert.deepEqual(tolerant.diagnostics.map(item => item.path), ['baseinfo/track']);
});
