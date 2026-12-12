import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, transport } from './helpers.js';
import { transformTracks } from '../src/skeleton.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { interpolateQuaternion } from '../src/interpolation.js';
import { installAnimationStates } from '../src/scene-animations.js';

const near = (actual, expected, epsilon = 1e-6) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const keys = (points, times = points.map((_, i) => i)) => points.map((x, i) => `<keyframe time="${times[i]}"><translation x="${x}"/></keyframe>`).join('');
const animation = (body, attributes = '') => {
  for (const [name, value] of [['interpolationMode', 'linear'], ['enable', 'false'], ['loop', 'false']]) {
    if (!attributes.includes(`${name}=`)) attributes += ` ${name}="${value}"`;
  }
  return `<animation name="move" length="8" ${attributes}>${body}</animation>`;
};
const node = (body, name = 'node', attributes = '') => `<node name="${name}"><animations>${animation(body, attributes)}</animations></node>`;

test('TRS key insertion sorts signed timestamps stably and exact duplicate times select the first source key', () => {
  const target = new THREE.Object3D();
  const rows = [[1, 4], [-1, -4], [0.5, 2], [0, 0], [0.5, 6], [2, 8]];
  const source = `<animation interpolationMode="linear">${rows.map(([time, x]) => `<keyframe time="${time}"><position x="${x}"/><scale x="${1 + x / 10}"/></keyframe>`).join('')}</animation>`;
  const node = xml(source), original = node.toString();
  const tracks = transformTracks(node, target, 1, false), track = tracks[0];
  assert.deepEqual(Array.from(track.times), [-1, 0, 0.5, 0.5, 1, 2]);
  assert.deepEqual(Array.from(track.values).filter((_, i) => i % 3 === 0), [-4, 0, 2, 6, 4, 8]);
  assert.equal(node.toString(), original);
  for (const copy of [track, track.clone()]) {
    const sampler = copy.createInterpolant();
    for (const [time, expected] of [[-2, -4], [-1, -4], [-0.5, -2], [0, 0], [0.25, 1], [0.5, 2], [0.75, 5], [1, 4], [2, 8], [3, 8], [0.5, 2]]) near(sampler.evaluate(time)[0], expected);
  }
  const repeated = transformTracks(xml('<animation><keyframe time="0"><position x="1"/></keyframe><keyframe time="0"><position x="2"/></keyframe></animation>'), target, 0, false)[0].createInterpolant();
  near(repeated.evaluate(-1)[0], 1); near(repeated.evaluate(0)[0], 1); near(repeated.evaluate(1)[0], 2);
  const spline = transformTracks(xml(source.replace('linear', 'spline')), target, 1, false)[0].createInterpolant();
  near(spline.evaluate(0.5)[0], 2); near(spline.evaluate(0.75)[0], 5); near(spline.evaluate(0.625)[0], 5.78125);
  const cloned = track.clone(); cloned.values[6] = 10;
  near(cloned.createInterpolant().evaluate(0.5)[0], 10); near(track.createInterpolant().evaluate(0.5)[0], 2);
});

test('OGRE spline vectors use value-space tangents for open/closed and nonuniform key times', () => {
  const target = new THREE.Object3D();
  const tracks = transformTracks(xml(animation(keys([0, 2, 8, 10], [0, 1, 4, 8]), 'interpolationMode="spline"')), target, 8, false);
  const curve = tracks[0].createInterpolant();
  near(curve.evaluate(0.25)[0], 0.265625);
  near(curve.evaluate(0.5)[0], 0.625);
  near(curve.evaluate(1.75)[0], 3.3125);
  near(curve.evaluate(-1)[0], 0); near(curve.evaluate(99)[0], 10);
  const closed = transformTracks(xml(animation(keys([0, 2, 8, 0]), 'interpolationMode="spline"')), target, 8, false)[0].createInterpolant();
  near(closed.evaluate(0.5)[0], 0.125);
  const firstDerivative = (closed.evaluate(0.0001)[0] - 0) / 0.0001;
  const lastDerivative = (0 - closed.evaluate(2.9999)[0]) / 0.0001;
  near(firstDerivative, -3, 0.002); near(lastDerivative, -3, 0.003);
  const single = transformTracks(xml(animation(keys([7]), 'interpolationMode="spline"')), target, 8, false);
  near(single[0].createInterpolant().evaluate(4)[0], 7);
  near(single[1].createInterpolant().evaluate(4)[3], 1);
});

test('linear rotations use nlerp, spherical uses slerp, and spline rotations use SQUAD', () => {
  const target = new THREE.Object3D();
  const rotationKeys = angles => angles.map((angle, i) => `<keyframe time="${i}"><rotation angle="${angle}"><axis z="1"/></rotation></keyframe>`).join('');
  const evaluate = (angles, attributes, time) => new THREE.Quaternion().fromArray(transformTracks(xml(animation(rotationKeys(angles), attributes)), target, 8, false)[1].createInterpolant().evaluate(time));
  const nlerp = evaluate([0, 2 * Math.PI / 3], '', 0.25);
  near(2 * Math.atan2(nlerp.z, nlerp.w), 2 * Math.atan2(Math.sqrt(3), 7));
  const slerp = evaluate([0, 2 * Math.PI / 3], 'rotationInterpolationMode="spherical"', 0.25);
  near(2 * Math.atan2(slerp.z, slerp.w), Math.PI / 6);
  assert.ok(nlerp.angleTo(slerp) > 0.03);
  const shortest = evaluate([0, 4 * Math.PI / 3], '', 0.25);
  near(2 * Math.atan2(shortest.z, shortest.w), -2 * Math.atan2(Math.sqrt(3), 7));
  const spline = evaluate([0, Math.PI / 2, Math.PI], 'interpolationMode="spline"', 0.5);
  near(2 * Math.atan2(spline.z, spline.w), THREE.MathUtils.degToRad(39.375));
  const closed = evaluate([0, Math.PI / 2, Math.PI, 0], 'interpolationMode="spline" rotationInterpolationMode="spherical"', 0.5);
  near(2 * Math.atan2(closed.z, closed.w), THREE.MathUtils.degToRad(28.125));
  const identity = new THREE.Quaternion(), negative = new THREE.Quaternion(0, 0, 0, -1);
  assert.deepEqual(interpolateQuaternion(identity, negative, 0.5, true, false).toArray(), identity.toArray());
  near(evaluate([0, 0.00001], 'rotationInterpolationMode="spherical"', 0.5).length(), 1);
  for (const time of [0.1, 0.4, 1.2, 1.7, 2.9]) near(evaluate([0, 0.00001, 0.00002, 0], 'interpolationMode="spline"', time).length(), 1);
});

test('track clones sample their own data and large timestamps retain source Float32 collisions', () => {
  const target = new THREE.Object3D();
  const original = transformTracks(xml(animation(keys([0, 2]))), target, 8, false)[0];
  const copy = original.clone(); copy.values[3] = 10;
  near(copy.createInterpolant().evaluate(0.5)[0], 5); near(original.createInterpolant().evaluate(0.5)[0], 1);
  const large = transformTracks(xml(`<animation>${keys([0, 10], [16777216, 16777217])}</animation>`), target, 16777218, false)[0];
  assert.ok(large.times instanceof Float32Array);
  assert.deepEqual(Array.from(large.times), [16777216, 16777216]);
  near(large.createInterpolant().evaluate(16777216)[0], 0);
  near(large.clone().createInterpolant().evaluate(16777216.5)[0], 10);
  assert.equal(large.optimize(), large);
  for (const attributes of ['interpolationMode="typo"', 'rotationInterpolationMode="spline"']) assert.throws(() => transformTracks(xml(animation(keys([0, 1]), attributes)), target, 8, false));
  assert.throws(() => transformTracks(xml(animation(keys([0, 1e40]))), target, 8, false), { code: 'E_RANGE' });
});

test('node animation names merge tracks, XML enable/loop drive actual native actions, and disposal is idempotent', () => {
  const loader = new OgreMaxLoader();
  const scene = loader.parse(`<scene><nodes>${node(keys([0, 8], [0, 8]), 'a', 'enable="true"')}${node(keys([0, 16], [0, 8]), 'b', 'enable="true"')}</nodes></scene>`).scene;
  assert.equal(scene.animations.length, 1); assert.equal(scene.animations[0].tracks.length, 6);
  scene.userData.updateOgre(2);
  near(scene.getObjectByName('a').position.x, 2); near(scene.getObjectByName('b').position.x, 4);
  const action = scene.userData.ogreAnimationActions.get(scene.animations[0].uuid);
  assert.equal(action.loop, THREE.LoopOnce); assert.equal(action.enabled, true);
  scene.userData.updateOgre(20); near(scene.getObjectByName('a').position.x, 8); assert.equal(action.paused, false); assert.equal(action.enabled, true);
  scene.userData.disposeOgreAnimations(); scene.userData.disposeOgreAnimations();
  scene.getObjectByName('a').position.x = 123; scene.userData.updateOgre(); near(scene.getObjectByName('a').position.x, 123);
  assert.throws(() => scene.userData.updateOgre(-1)); assert.throws(() => scene.userData.updateOgre(NaN));
  const looping = loader.parse(`<scene><nodes>${node(keys([0, 8], [0, 8]), 'a', 'enable="true" loop="true"')}</nodes></scene>`).scene;
  looping.userData.updateOgre(10); near(looping.getObjectByName('a').position.x, 2);
  const disabled = loader.parse(`<scene><nodes>${node(keys([0, 8], [0, 8]))}</nodes></scene>`).scene;
  disabled.userData.updateOgre(2); near(disabled.getObjectByName('node').position.x, 0);
  const inactive = disabled.userData.ogreAnimationActions.get(disabled.animations[0].uuid);
  assert.equal(inactive.enabled, false); inactive.reset().play(); disabled.userData.updateOgre(2); near(disabled.getObjectByName('node').position.x, 2);
  const constant = loader.parse('<scene><nodes><node><animations><animation name="constant" length="0" enable="true" loop="true"><keyframe time="0"><translation x="7"/></keyframe></animation></animations></node></nodes></scene>').scene;
  constant.userData.updateOgre(100); assert.equal([...constant.userData.ogreAnimationActions.values()][0].time, 0);
  for (const attributes of ['length="-1"', 'enable="yes"', 'loop="yes"']) {
    const source = `<scene><nodes><node><animations><animation name="a" ${attributes.includes('length=') ? '' : 'length="8"'} ${attributes}><keyframe time="0"/></animation></animations></node></nodes></scene>`;
    assert.throws(() => loader.parse(source));
  }
  for (const replacement of ['length="4"', 'interpolationMode="spline"', 'rotationInterpolationMode="spherical"', 'enable="true"', 'loop="true"']) {
    const source = node(keys([0]), 'a') + node(keys([0]), 'b', replacement).replace('length="8" length="4"', 'length="4"');
    const shared = loader.parse(`<scene><nodes>${source}</nodes></scene>`).scene;
    assert.equal(shared.animations.length, 1); assert.equal(shared.animations[0].tracks.length, 6);
    assert.equal(shared.animations[0].duration, 8); assert.deepEqual(shared.animations[0].ogreState, { enable: false, loop: false });
    assert.deepEqual(shared.animations[0].ogreInterpolation, { mode: 'linear', rotation: 'linear' });
    loader.sceneDialect = 'dotscene'; assert.throws(() => loader.parse(`<scene><nodes>${source}</nodes></scene>`)); loader.sceneDialect = 'ogremax';
  }
  const repeated = `<scene><nodes><node><animations>${animation(keys([0]))}${animation(keys([0]))}</animations></node></nodes></scene>`;
  assert.equal(loader.parse(repeated).scene.animations[0].tracks.length, 6);
  loader.sceneDialect = 'dotscene'; assert.throws(() => loader.parse(repeated));
});

test('model instances activate XML animation states only after UUID retargeting onto the final graph', async t => {
  transport(t, { 'a.model': `<model><animations>${animation(keys([0, 8], [0, 8]), 'enable="true"')}</animations></model>`,
    'a.scene': `<scene><nodes>${node(keys([0, 8], [0, 8]), 'a', 'enable="true"')}</nodes></scene>` });
  const loader = new OgreMaxLoader();
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="a.model"/><modelInstance name="B" modelName="a.model"/></nodes></scene>', 'level.scene');
  root.userData.updateOgre(2); near(root.getObjectByName('A').position.x, 2); near(root.getObjectByName('B').position.x, 2);
  assert.equal(root.userData.ogreAnimationActions.size, 2);
  const loaded = await loader.load('a.scene'); loaded.userData.updateOgre(2); near(loaded.getObjectByName('a').position.x, 2);
  const model = loader.parse(`<model><animations>${animation(keys([0, 8], [0, 8]), 'enable="true"')}</animations></model>`).model;
  model.userData.updateOgre(2); near(model.position.x, 2);
  const standalone = new THREE.Group(); standalone.animations = loaded.animations;
  // Retarget a node clip to a standalone native group, without a pre-existing update hook.
  for (const track of standalone.animations[0].tracks) track.name = `${standalone.uuid}.${track.name.split('.')[1]}`;
  installAnimationStates(standalone); standalone.userData.updateOgre(1); near(standalone.position.x, 1);
});

test('OgreMax and DotScene animation defaults remain distinct; XML models always use OgreMax defaults', async () => {
  const loader = new OgreMaxLoader();
  const body = '<animations><animation name="move" length="8"><keyframe time="0"/><keyframe time="8"><translation x="8"/></keyframe></animation></animations>';
  const source = `<scene><nodes><node name="a">${body}</node></nodes></scene>`;
  const ogremax = await loader.parseAsync(source);
  ogremax.userData.updateOgre(10);
  near(ogremax.getObjectByName('a').position.x, 1.625);
  assert.equal(ogremax.animations[0].ogreInterpolation.mode, 'spline');
  loader.sceneDialect = 'dotscene';
  const dotscene = await loader.parseAsync(source);
  dotscene.userData.updateOgre(10); near(dotscene.getObjectByName('a').position.x, 0);
  assert.equal(dotscene.animations[0].ogreInterpolation.mode, 'linear');
  assert.equal(dotscene.animations[0].ogreState.loop, false);
  for (const model of [loader.parse(`<model>${body}</model>`).model, await loader.parseAsync(`<model>${body}</model>`)]) {
    model.userData.updateOgre(2); near(model.position.x, 1.625);
  }
  loader.sceneDialect = 'typo'; assert.throws(() => loader.parse(source), { code: 'E_FORMAT' });
});

test('simultaneous XML node actions add weighted translations and compose scale/rotation from initial state', () => {
  const key = (name, x, scale, axis) => `<animation name="${name}" length="1" interpolationMode="linear" enable="true" loop="true"><keyframe time="0"><translation x="${x}"/><scale x="${scale}" y="${scale}" z="${scale}"/><rotation angle="${Math.PI / 2}"><axis ${axis}="1"/></rotation></keyframe></animation>`;
  const source = `<scene><nodes><node name="joint"><position x="10"/><rotation angle="${Math.PI / 3}"><axis y="1"/></rotation><scale factor="2"/><animations>${key('first', 2, 2, 'z')}${key('second', 4, 3, 'x')}</animations></node></nodes></scene>`;
  const root = new OgreMaxLoader().parse(source).scene;
  const target = root.getObjectByName('joint');
  const [first, second] = root.animations.map(clip => root.userData.ogreAnimationActions.get(clip.uuid));
  first.setEffectiveWeight(0.5); second.setEffectiveWeight(0.75);
  root.userData.updateOgre(0);
  // OgreMax SetIdentityInitialState stores identity, not the declared live TRS.
  near(target.position.x, 4);
  near(target.scale.x, 3.75);
  const quarterZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4);
  const weightedX = interpolateQuaternion(new THREE.Quaternion(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), 0.75, false, true);
  const expected = quarterZ.clone().multiply(weightedX);
  assert.ok(target.quaternion.angleTo(expected) < 1e-5);
  second.setEffectiveWeight(0);
  root.userData.updateOgre(0);
  near(target.position.x, 1); near(target.scale.x, 1.5);
  first.setEffectiveWeight(0); root.userData.updateOgre(0);
  near(target.position.x, 0); near(target.scale.x, 1);
  assert.ok(target.quaternion.angleTo(new THREE.Quaternion()) < 1e-5);
  first.setEffectiveWeight(1.5); root.userData.updateOgre(0);
  near(target.position.x, 3); near(target.scale.x, 2.5);
});

test('node action overflow rolls back the complete previously rendered pose', () => {
  const huge = name => `<animation name="${name}" length="1" enable="false" loop="true"><keyframe time="0"><scale x="1e30" y="1" z="1"/></keyframe></animation>`;
  const root = new OgreMaxLoader().parse(`<scene><nodes><node name="joint"><position x="3"/><animations>${huge('a')}${huge('b')}</animations></node></nodes></scene>`).scene;
  const target = root.getObjectByName('joint');
  const actions = root.animations.map(clip => root.userData.ogreAnimationActions.get(clip.uuid));
  actions[0].reset().play(); root.userData.updateOgre(0);
  const previous = { position: target.position.clone(), quaternion: target.quaternion.clone(), scale: target.scale.clone() };
  actions[1].reset().play();
  assert.throws(() => root.userData.updateOgre(0), { code: 'E_RANGE' });
  assert.ok(target.position.equals(previous.position));
  assert.ok(target.quaternion.equals(previous.quaternion));
  assert.ok(target.scale.equals(previous.scale));
  for (const weight of [-1, NaN]) {
    actions[1].setEffectiveWeight(weight);
    assert.throws(() => root.userData.updateOgre(0), { code: 'E_FORMAT' });
    assert.ok(target.position.equals(previous.position));
    assert.ok(target.scale.equals(previous.scale));
  }
});

test('model-instance node action mixtures retain independent weights and transforms', async t => {
  const key = (name, x) => `<animation name="${name}" length="1" enable="true" loop="true" interpolationMode="linear"><keyframe time="0"><translation x="${x}"/></keyframe></animation>`;
  transport(t, { 'dual.model': `<model><animations>${key('first', 2)}${key('second', 4)}</animations></model>` });
  const root = await new OgreMaxLoader().parseAsync('<scene><nodes><modelInstance name="A" modelName="dual.model"/><modelInstance name="B" modelName="dual.model"/></nodes></scene>', 'level.scene');
  for (const clip of root.animations) {
    const action = root.userData.ogreAnimationActions.get(clip.uuid);
    action.setEffectiveWeight(clip.name.startsWith('A') ? 0.5 : clip.name.endsWith('first') ? 1 : 0);
  }
  root.userData.updateOgre(0);
  near(root.getObjectByName('A').position.x, 3);
  near(root.getObjectByName('B').position.x, 2);
});

test('disabled XML states leave application-edited nodes untouched until reactivated', () => {
  const source = '<scene><nodes><node name="manual"><position x="3"/><animations><animation name="move" length="1" enable="false" loop="true" interpolationMode="linear"><keyframe time="0"><translation x="2"/></keyframe></animation></animations></node></nodes></scene>';
  const root = new OgreMaxLoader().parse(source).scene, target = root.getObjectByName('manual');
  const action = root.userData.ogreAnimationActions.get(root.animations[0].uuid);
  target.position.x = 7; root.userData.updateOgre(0);
  near(target.position.x, 7);
  action.reset().play(); root.userData.updateOgre(0);
  near(target.position.x, 2);
  action.stop(); target.position.x = 9; root.userData.updateOgre(0);
  near(target.position.x, 9);
});
