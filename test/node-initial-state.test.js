import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreObjectByName } from '../OgreMaxLoader.js';
import { transport } from './helpers.js';
import { rememberNodeInitialState, nodeInitialState } from '../src/node-initial-state.js';

const animation = (name = 'move', enabled = true) => `<animations><animation name="${name}" length="1" interpolationMode="linear" enable="${enabled}" loop="false"><keyframe time="0"/><keyframe time="1"><translation x="2"/><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale x="2" y="3" z="4"/></keyframe></animation></animations>`;
const pose = '<position x="3" y="4" z="5"/><rotation angle="1"><axis x="1"/></rotation><scale x="2" y="2" z="2"/>';
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

test('OgreMax animated nodes use identity initial TRS while DotScene retains declared TRS, without changing initially disabled poses', async () => {
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const asynchronous of [false, true]) for (const enabled of [false, true]) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict;
    const body = `<node name="moving">${pose}${animation('move', enabled)}</node>`, source = reader === 'scene' ? `<scene><nodes>${body}</nodes></scene>` : `<model>${body}</model>`;
    const root = asynchronous ? await loader.parseAsync(source) : loader.parse(source)[reader];
    const moving = getOgreObjectByName(root, 'moving', 'node');
    assert.deepEqual(moving.position.toArray(), [3, 4, 5]); assert.deepEqual(moving.scale.toArray(), [2, 2, 2]);
    root.userData.updateOgre(0.5);
    const identity = reader === 'model' || dialect === 'ogremax';
    if (!enabled) { assert.deepEqual(moving.position.toArray(), [3, 4, 5]); assert.deepEqual(moving.scale.toArray(), [2, 2, 2]); }
    else {
      assert.deepEqual(moving.position.toArray(), identity ? [1, 0, 0] : [4, 4, 5]);
      assert.deepEqual(moving.scale.toArray(), identity ? [1.5, 2, 2.5] : [3, 4, 5]);
      const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4);
      if (!identity) expected.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1));
      near(moving.quaternion.angleTo(expected), 0);
    }
    root.userData.disposeOgreAnimations();
  }
});

test('scene empty animation containers reset reused model initial state, while model empty vectors retain owner TRS', async t => {
  transport(t, {
    'inner.model': `<model>${animation()}</model>`,
    'plain.model': '<model><node name="nested" modelName="inner.model"><position x="3"/></node></model>',
    'empty.model': '<model><node name="nested" modelName="inner.model"><position x="3"/><animations/></node></model>',
    'ignored.model': `<model><node name="nested" modelName="inner.model"><position x="3"/>${animation()}</node></model>`
  });
  for (const strict of [false, true]) for (const container of ['', '<animations/>']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const root = await loader.parseAsync(`<scene><nodes><modelInstance name="A" modelName="inner.model"><position x="3"/>${container}</modelInstance></nodes></scene>`, 'host.scene');
    root.userData.updateOgre(0.5); assert.equal(getOgreObjectByName(root, 'A', 'node').position.x, container ? 1 : 4); root.userData.disposeOgreAnimations();
  }
  for (const file of ['plain.model', 'empty.model', 'ignored.model']) {
    const root = await new OgreMaxLoader().parseAsync(`<scene><nodes><modelInstance name="A" modelName="${file}"/></nodes></scene>`, 'host.scene');
    root.userData.updateOgre(0.5); assert.equal(getOgreObjectByName(root, 'Anested', 'node').position.x, file === 'ignored.model' ? 1 : 4); root.userData.disposeOgreAnimations();
  }
});

test('initial state is fixed before OgreMax one-shot target finalization and is not silently captured from the aimed pose', async t => {
  transport(t, { 'empty.model': '<model><animations><animation name="empty" length="1" enable="true" loop="false"/></animations></model>' });
  const root = await new OgreMaxLoader().parseAsync('<scene><nodes><modelInstance name="A" modelName="empty.model"><lookTarget><position x="5"/></lookTarget></modelInstance></nodes></scene>', 'host.scene');
  const owner = getOgreObjectByName(root, 'A', 'node'); assert.ok(!owner.quaternion.equals(new THREE.Quaternion()));
  root.userData.updateOgre(0); assert.deepEqual(owner.quaternion.toArray(), [0, 0, 0, 1]); root.userData.disposeOgreAnimations();
});

test('invalid weight and late tracking failure restore current poses/clocks, then resumed identity-base animation remains correct', async () => {
  const source = `<scene><nodes><node name="moving">${pose}${animation()}<camera name="view"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="bad"/></camera></node><node name="bad"/></nodes></scene>`;
  const root = await new OgreMaxLoader().parseAsync(source), moving = getOgreObjectByName(root, 'moving', 'node'), bad = getOgreObjectByName(root, 'bad', 'node');
  const action = [...root.userData.ogreAnimationActions.values()][0], original = moving.position.clone();
  const originalQuaternion = moving.quaternion.clone(), originalScale = moving.scale.clone(); root.updateMatrixWorld(true); const originalMatrix = moving.matrixWorld.clone();
  action.weight = NaN; assert.throws(() => root.userData.updateOgre(0.5), { code: 'E_FORMAT' }); assert.ok(moving.position.equals(original)); assert.equal(action.time, 0);
  action.weight = 1; bad.position.x = 1e308; assert.throws(() => root.userData.updateOgre(0.5), { code: 'E_FORMAT' }); assert.ok(moving.position.equals(original)); assert.equal(action.time, 0);
  assert.ok(moving.quaternion.equals(originalQuaternion)); assert.ok(moving.scale.equals(originalScale)); assert.ok(moving.matrixWorld.equals(originalMatrix));
  bad.position.x = 0; root.userData.updateOgre(0.5); assert.deepEqual(moving.position.toArray(), [1, 0, 0]);
  root.userData.disposeOgreAnimations();
});

test('private initial-state snapshots own their components and native clone fallback does not reuse original state pointers', () => {
  const target = new THREE.Group(); target.position.set(3, 4, 5); target.scale.setScalar(2);
  rememberNodeInitialState(target, false); target.position.x = 99;
  const first = nodeInitialState(target); assert.deepEqual(first.position.toArray(), [3, 4, 5]);
  first.position.x = 88; first.scale.x = 77; first.quaternion.x = 66;
  const second = nodeInitialState(target); assert.deepEqual(second.position.toArray(), [3, 4, 5]); assert.deepEqual(second.scale.toArray(), [2, 2, 2]); assert.deepEqual(second.quaternion.toArray(), [0, 0, 0, 1]);
  const copy = target.clone(); assert.deepEqual(nodeInitialState(copy).position.toArray(), [99, 4, 5]);
  rememberNodeInitialState(target, true); assert.deepEqual(nodeInitialState(target).position.toArray(), [0, 0, 0]); assert.deepEqual(target.position.toArray(), [99, 4, 5]);
});

test('zero-weight/paused/disabled/stopped states use the source initial pose only while scheduled and enabled', async () => {
  for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
    const root = await loader.parseAsync(`<scene><nodes><node name="moving">${pose}${animation('move', false)}</node></nodes></scene>`);
    const moving = getOgreObjectByName(root, 'moving', 'node'), action = [...root.userData.ogreAnimationActions.values()][0];
    moving.position.x = 99; root.userData.updateOgre(0.5); assert.equal(moving.position.x, 99); assert.equal(action.time, 0);
    action.reset().play(); action.paused = true; action.setEffectiveWeight(0); root.userData.updateOgre(0);
    assert.equal(moving.position.x, dialect === 'ogremax' ? 0 : 3); assert.equal(moving.scale.x, dialect === 'ogremax' ? 1 : 2);
    action.enabled = false; moving.position.x = 88; root.userData.updateOgre(0); assert.equal(moving.position.x, 88);
    action.enabled = true; root.userData.updateOgre(0); assert.equal(moving.position.x, dialect === 'ogremax' ? 0 : 3);
    action.stop(); moving.position.x = 77; root.userData.updateOgre(0.5); assert.equal(moving.position.x, 77);
    root.userData.disposeOgreAnimations();
  }
});

test('model vector reset/growth and public load preserve source initial-state selection without eager clock evaluation', async t => {
  transport(t, {
    'inner.model': `<model>${animation()}</model>`,
    'reset.model': `<model><node name="nested" modelName="inner.model"><position x="3"/>${animation()}<animations/></node></model>`,
    'grow.model': `<model><node name="nested" modelName="inner.model"><position x="3"/><animations/>${animation('move', false)}</node></model>`,
    'bare.model': `<model><position x="100"/>${animation()}</model>`
  });
  for (const [file, expected] of [['reset.model', 4], ['grow.model', 1]]) {
    const root = await new OgreMaxLoader().parseAsync(`<scene><nodes><modelInstance name="A" modelName="${file}"/></nodes></scene>`, 'host.scene');
    const owner = getOgreObjectByName(root, 'Anested', 'node'); assert.equal(owner.position.x, 3);
    root.userData.updateOgre(0.5); assert.equal(owner.position.x, expected); root.userData.disposeOgreAnimations();
  }
  const bare = await new OgreMaxLoader().load('bare.model'), action = [...bare.userData.ogreAnimationActions.values()][0];
  assert.equal(bare.position.x, 100); assert.equal(action.time, 0); assert.equal(bare.userData.ogreAnimationMixer.time, 0);
  bare.userData.updateOgre(0.5); assert.equal(bare.position.x, 1); bare.userData.disposeOgreAnimations();
});
