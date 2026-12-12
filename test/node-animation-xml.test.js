import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { readNodeAnimations, validateNodeAnimations } from '../src/node-animation-xml.js';
import { context, xml, transport } from './helpers.js';
import { scene } from '../src/scene.js';
import { nodeAnimation } from '../src/scene-animations.js';

const wrap = (reader, content, effects = '') => reader === 'scene'
  ? `<scene>${effects}<nodes><node name="moving">${content}</node></nodes></scene>` : `<model><node name="moving">${content}</node></model>`;

test('OgreMax missing clocks and empty interpolation fields use source zero/defaults without weakening explicit invalid values', async () => {
  for (const reader of ['scene', 'model']) for (const strict of [false, true]) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const text = wrap(reader, '<animations><animation name="zero" interpolationMode="" rotationInterpolationMode=""><keyframe><translation x="2"/></keyframe></animation></animations>');
    const result = asynchronous ? await loader.parseAsync(text) : loader.parse(text)[reader], clip = result.animations[0];
    assert.equal(clip.duration, 0); assert.deepEqual(clip.ogreInterpolation, { mode: 'spline', rotation: 'linear' });
    assert.deepEqual(Array.from(clip.tracks[0].times), [0]); result.userData.updateOgre(100);
    assert.equal(result.getObjectByName('moving').position.x, 2);
    for (const replacement of ['length=""', 'length="-1"', 'length="1e40"']) assert.throws(() => loader.parse(wrap(reader, `<animations><animation name="bad" ${replacement}/></animations>`)), error => ['E_FORMAT', 'E_RANGE'].includes(error.code));
  }
  const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene';
  for (const text of ['<animation name="zero"/>', '<animation name="zero" length="1"><keyframe/></animation>', '<animation name="zero" length="1" interpolationMode=""/>']) assert.throws(() => loader.parse(wrap('scene', `<animations>${text}</animations>`)), { code: 'E_FORMAT' });
});

test('model repeated animation vectors resize/reset and retain per-slot omitted key components, scenes append instead', () => {
  const content = '<animations><animation name="old" length="3" interpolationMode="linear" rotationInterpolationMode="spherical"><keyframe time="1"><translation x="2"/><scale x="2" y="3" z="4"/><rotation angle="0.5"><axis z="1"/></rotation></keyframe><keyframe time="2"><translation x="9"/></keyframe></animation><animation name="dropped" length="1"/></animations><animations><animation name="new"><keyframe/></animation></animations>';
  const loader = new OgreMaxLoader(), model = loader.parse(wrap('model', content)).model, clip = model.animations[0];
  assert.equal(model.animations.length, 1); assert.equal(clip.name, 'new'); assert.equal(clip.duration, 0);
  assert.deepEqual(clip.ogreInterpolation, { mode: 'linear', rotation: 'spherical' }); assert.deepEqual(Array.from(clip.tracks[0].times), [0]);
  model.userData.updateOgre(0); const moving = model.getObjectByName('moving');
  assert.equal(moving.position.x, 2); assert.deepEqual(moving.scale.toArray(), [2, 3, 4]); assert.ok(moving.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5)) < 1e-6);
  const scene = loader.parse(wrap('scene', content)).scene; assert.deepEqual(scene.animations.map(clip => clip.name), ['old', 'dropped', 'new']);
  const empty = loader.parse(wrap('model', content + '<animations/>')).model; assert.deepEqual(empty.animations, []);
  const rewritten = readNodeAnimations(xml(`<node>${content}<animations><animation name="rewrite" interpolationMode="" rotationInterpolationMode=""><keyframe><translation x="5"/><rotation angle="0"/><scale factor="1"/></keyframe><keyframe/></animation><animation name="grown"/></animations></node>`), context(), 'model');
  assert.deepEqual(rewritten.map(value => value.name), ['rewrite', 'grown']); assert.deepEqual(rewritten[0].rows[0].position, [5, 0, 0]);
  assert.deepEqual(rewritten[0].rows[0].quaternion, [0, 0, 0, 1]); assert.deepEqual(rewritten[0].rows[0].scale, [1, 1, 1]);
  assert.deepEqual(rewritten[0].rows[1].position, [0, 0, 0]); assert.deepEqual(rewritten[0].rows[1].scale, [1, 1, 1]);
  assert.deepEqual(rewritten[1].settings, { mode: 'spline', rotation: 'linear' });
  for (const failure of ['length="-1"', 'interpolationMode="mistake"']) assert.throws(() => readNodeAnimations(xml(`<node><animations><animation name="replaced" ${failure}/></animations><animations/></node>`), context(), 'model'), { code: 'E_FORMAT' });
});

test('node animation family rejects malformed public input before targets, archives, borrowed resolution and dependency work', async t => {
  const requests = transport(t, {}), disposeTarget = THREE.RenderTarget.prototype.dispose; let targetsDisposed = 0;
  t.mock.method(THREE.RenderTarget.prototype, 'dispose', function() { targetsDisposed++; disposeTarget.call(this); });
  const failures = [
    'length="-1"', 'length="NaN"', 'length="1e40"', 'length=""', 'enable="mistake"', 'loop="mistake"',
    'interpolationMode="mistake"', 'rotationInterpolationMode="mistake"',
    '<keyframe time="NaN"/>', '<keyframe time="1e40"/>', '<keyframe time=""/>',
    '<keyframe time="0"><translation x="1oops"/></keyframe>', '<keyframe time="0"><translation x="1e40"/></keyframe>',
    '<keyframe time="0"><rotation qx="NaN" qy="0" qz="0" qw="1"/></keyframe>',
    '<keyframe time="0"><rotation qx="0" qy="0" qz="0" qw="0"/></keyframe>', '<keyframe time="0"><rotation axisX="0" angle="1"/></keyframe>',
    '<keyframe time="0"><rotation angleX="1" order="mistake"/></keyframe>',
    '<keyframe time="0"><scale x="1e40"/></keyframe>', '<keyframe time="0"><scale x="NaN"/></keyframe>',
    '<keyframe time="0"><scale factor="mistake"/></keyframe>', '<keyframe time="0"><rotation angle="mistake"><axis z="1"/></rotation></keyframe>',
    '<keyframe time="0"><translation x="Infinity"/></keyframe>'
  ];
  let rejections = 0, retries = 0;
  for (const reader of ['scene', 'model']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const failure of failures) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.lightingMode = mode;
    const borrowed = new THREE.MeshBasicMaterial(); let mounts = 0, disposed = 0;
    loader.materials.set('borrowed', borrowed); borrowed.addEventListener('dispose', () => disposed++);
    loader.adapters.resourceLocation = () => { mounts++; throw new Error('Unexpected archive effects'); };
    const invalid = failure.startsWith('<') ? `<animation name="bad" length="1">${failure}</animation>` : `<animation name="bad" ${failure.includes('length=') ? '' : 'length="1"'} ${failure}/>`;
    const source = xml(wrap(reader, `<entity meshFile="missing.mesh"/><animations>${invalid}</animations>`, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>')), original = source.toString();
    assert.throws(() => loader.parse(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), failure); rejections++;
    await assert.rejects(loader.parseAsync(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), failure); rejections++;
    assert.equal(requests.length, 0); assert.equal(mounts, 0); assert.equal(targetsDisposed, 0); assert.equal(disposed, 0); assert.equal(source.toString(), original);
    const valid = wrap(reader, '<plane material="borrowed"><normal z="1"/></plane><animations><animation name="good" length="1" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><translation x="2"/></keyframe></animation></animations>');
    const result = await loader.parseAsync(valid); result.userData.updateOgre(0);
    assert.equal(result.getObjectByName('moving').position.x, 2); assert.equal(disposed, 0); retries++;
  }
  assert.equal(rejections, 704); assert.equal(retries, 352);
});

test('node animation spelling diagnostics emit once across all public readers and strict failures precede dependencies', async t => {
  const requests = transport(t, {});
  const content = '<animations typo="1"><animation name="move" length="1" typo="1"><keyframe time="0" typo="1"><translation typo="1"/><rotation typo="1"><axis typo="1"/><angle typo="1"/></rotation><scale typo="1"/></keyframe></animation></animations>';
  for (const reader of ['scene', 'model']) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(), source = wrap(reader, content);
    const result = asynchronous ? await loader.parseAsync(source) : loader.parse(source)[reader];
    assert.equal(result.animations.length, 1);
    assert.deepEqual(loader.diagnostics.map(entry => entry.path).sort(), ['animations/@typo', 'animation/@typo', 'keyframe/@typo', 'translation/@typo', 'rotation/@typo', 'axis/@typo', 'angle/@typo', 'scale/@typo'].sort());
    loader.strict = true; const invalid = wrap(reader, '<entity meshFile="missing"/>' + content);
    assert.throws(() => loader.parse(invalid), { code: 'E_UNSUPPORTED' }); await assert.rejects(loader.parseAsync(invalid), { code: 'E_UNSUPPORTED' });
    assert.equal(requests.length, 0);
  }
  for (const part of ['<unknown/>', '<keyframe time="0"><translation><unknown/></translation></keyframe>', '<keyframe time="0"><rotation><axis><unknown/></axis><angle><unknown/></angle><unknown/></rotation></keyframe>', '<keyframe time="0"><scale><unknown/></scale><unknown/></keyframe>']) {
    const owner = xml(`<node><animations><animation name="move" length="1">${part}</animation><unknown/></animations></node>`), original = owner.toString(), ctx = context();
    readNodeAnimations(owner, ctx); assert.ok(ctx.diagnostics.length > 0); assert.equal(owner.toString(), original);
    assert.throws(() => readNodeAnimations(owner, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

test('CPU node descriptions own arrays, preserve prototype/opaque boundaries and preflight duplicate DotScene names', t => {
  t.mock.method(THREE.KeyframeTrack.prototype, 'setInterpolation', () => { throw new Error('Native track allocated'); });
  t.mock.method(THREE.AnimationMixer.prototype, 'clipAction', () => { throw new Error('Mixer allocated'); });
  const ctx = { ...context(), material: () => { throw new Error('Resource resolved'); }, allocated: new Set() };
  const source = xml('<scene><nodes><node><animations><animation name="__proto__" length="1"><keyframe time="-1"><translation x="2"/></keyframe></animation></animations><modelInstance><animations><animation name="constructor" length="1"/></animations></modelInstance></node></nodes></scene>'), original = source.toString();
  const owner = source.firstChild.firstChild, checked = validateNodeAnimations(source, ctx), values = checked.get(owner);
  assert.equal(values[0].name, '__proto__'); assert.equal(checked.get(owner.lastChild)[0].name, 'constructor');
  values[0].rows[0].position[0] = 5; assert.equal(readNodeAnimations(owner, ctx)[0].rows[0].position[0], 2); assert.equal(source.toString(), original); assert.equal(ctx.allocated.size, 0);
  for (const tag of ['opaque', '__proto__', 'constructor', 'environment', 'entity', 'boneAttachment', 'staticGeometry']) {
    const root = xml(`<${tag}><node><animations><animation length="bad"/></animations></node></${tag}>`);
    assert.equal(validateNodeAnimations(root, ctx).has(root.firstChild), false);
  }
  const duplicates = xml('<scene><nodes><node><animations><animation name="same" length="1"/></animations></node><node><animations><animation name="same" length="1"/></animations></node></nodes></scene>');
  assert.throws(() => validateNodeAnimations(duplicates, { ...ctx, sceneDialect: 'dotscene' }), { code: 'E_FORMAT' });
});

test('node reader ordering preserves scene XML position and model parent-before-child creation, including empty names and deferred input', () => {
  const child = '<node name="child"><animations><animation name="same" length="2" enable="true"><keyframe time="0"><translation x="2"/></keyframe></animation></animations></node>', parent = '<animations><animation name="same" length="3" enable="true"><keyframe time="0"><translation x="3"/></keyframe></animation></animations>';
  const loader = new OgreMaxLoader();
  for (const reader of ['scene', 'model']) for (const reverse of [false, true]) {
    const result = loader.parse(wrap(reader, reverse ? parent + child : child + parent))[reader];
    assert.equal(result.animations[0].duration, reader === 'model' || reverse ? 3 : 2);
    result.userData.updateOgre(0); assert.equal(result.getObjectByName('moving').position.x, 3);
    assert.equal(result.getObjectByName('child').position.x, reader === 'model' ? 0 : 2);
  }
  const root = loader.parse(wrap('scene', '<animations><animation><keyframe><translation x="2"/></keyframe></animation></animations>')).scene;
  assert.equal(root.animations[0].name, ''); root.userData.updateOgre(0); assert.equal(root.getObjectByName('moving').position.x, 2);
  const data = scene(xml('<scene/>'), context()), owner = new THREE.Group();
  assert.throws(() => data.populate(xml('<node><animations><animation length="bad"/></animations></node>'), owner), { code: 'E_FORMAT' });
  data.populate(xml('<node><animations><animation name="late"/></animations></node>'), owner); assert.equal(data.root.animations[0].name, 'late');
  const direct = new THREE.Scene(); nodeAnimation(direct, xml('<animation name="direct"/>'), new THREE.Group(), 'ogremax'); assert.equal(direct.animations[0].duration, 0);
  const explicitEmpty = loader.parse(wrap('scene', '<animations><animation name="" length="0"/></animations>')).scene; assert.equal(explicitEmpty.animations[0].name, '');
});
