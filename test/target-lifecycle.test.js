import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { ogreWorldPosition, ogreWorldOrientation } from '../src/camera.js';
import { context, xml, transport } from './helpers.js';
import { scene } from '../src/scene.js';

const forward = object => new THREE.Vector3(0, 0, -1).applyQuaternion(ogreWorldOrientation(object)).normalize();
const aimsAt = (object, target) => assert.ok(forward(object).distanceTo(ogreWorldPosition(target).sub(ogreWorldPosition(object)).normalize()) < 1e-11);

test('ordered tracking rollback restores all earlier cameras/nodes and matrix caches before corrected retry', async () => {
  for (const dialect of ['ogremax', 'dotscene']) for (const mode of ['ogre', 'three']) for (const projection of ['perspective', 'orthographic']) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = dialect; loader.lightingMode = mode;
    const source = `<scene><nodes><node name="a"><position x="1"/></node><node name="b"><position x="-1"/></node><node name="first"><position z="5"/><trackTarget nodeName="a"/><camera name="firstCamera" type="${projection}"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="a"/></camera></node><node name="last"><position z="5"/><trackTarget nodeName="b"/><camera name="lastCamera" type="${projection}"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="b"/></camera></node></nodes></scene>`;
    const root = asynchronous ? await loader.parseAsync(source) : loader.parse(source).scene;
    root.updateMatrixWorld(true);
    const controlled = ['first', 'firstCamera', 'last', 'lastCamera'].map(name => root.getObjectByName(name));
    const before = controlled.map(object => ({ q: object.quaternion.clone(), matrix: object.matrixWorld.clone() }));
    root.getObjectByName('a').position.x = 3; root.getObjectByName('b').position.x = 1e308;
    assert.throws(() => root.userData.updateOgre(0.5), { code: 'E_FORMAT' });
    controlled.forEach((object, index) => { assert.ok(object.quaternion.equals(before[index].q)); assert.ok(object.matrixWorld.equals(before[index].matrix)); });
    assert.equal(root.getObjectByName('b').position.x, 1e308, 'Caller target edit is not silently reverted');
    root.getObjectByName('b').position.x = -3; root.userData.updateOgre(0.5);
    for (const name of ['first', 'firstCamera']) aimsAt(root.getObjectByName(name), root.getObjectByName('a'));
    for (const name of ['last', 'lastCamera']) aimsAt(root.getObjectByName(name), root.getObjectByName('b'));
  }
});

test('animation clock, action and poses roll back when a later tracking controller rejects, including inherited camera matrices', async () => {
  const animation = '<animations><animation name="slide" length="1" interpolationMode="linear" enable="true" loop="true"><keyframe time="0"/><keyframe time="1"><translation x="2"/></keyframe></animation></animations>';
  for (const kind of ['scene', 'model']) for (const mode of ['ogre', 'three']) for (const projection of ['perspective', 'orthographic']) {
    const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode;
    const body = `<node name="moving">${animation}<camera name="eye" type="${projection}"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="anchor"/></camera></node><node name="anchor"/><node name="bad"/><node name="last"><position z="5"/><trackTarget nodeName="bad"/></node>`;
    const root = await loader.parseAsync(kind === 'scene' ? `<scene><nodes>${body}</nodes></scene>` : `<model>${body}</model>`);
    root.userData.updateOgre(0); root.updateMatrixWorld(true);
    const moving = root.getObjectByName('moving'), eye = root.getObjectByName('eye'), last = root.getObjectByName('last');
    const action = [...root.userData.ogreAnimationActions.values()][0], mixer = root.userData.ogreAnimationMixer;
    const initial = { position: moving.position.clone(), q: eye.quaternion.clone(), matrix: eye.matrixWorld.clone(), last: last.quaternion.clone(), time: action.time, mixer: mixer.time, index: mixer._accuIndex, enabled: action.enabled, paused: action.paused, loops: action._loopCount };
    root.getObjectByName('bad').position.x = 1e308;
    assert.throws(() => root.userData.updateOgre(0.5), { code: 'E_FORMAT' });
    assert.ok(moving.position.equals(initial.position)); assert.ok(eye.quaternion.equals(initial.q)); assert.ok(eye.matrixWorld.equals(initial.matrix)); assert.ok(last.quaternion.equals(initial.last));
    assert.equal(action.time, initial.time); assert.equal(mixer.time, initial.mixer); assert.equal(mixer._accuIndex, initial.index);
    assert.equal(action.enabled, initial.enabled); assert.equal(action.paused, initial.paused); assert.equal(action._loopCount, initial.loops);
    root.getObjectByName('bad').position.x = -2; root.userData.updateOgre(0.5);
    assert.equal(action.time, 0.5); assert.equal(moving.position.x, 1); aimsAt(eye, root.getObjectByName('anchor')); aimsAt(last, root.getObjectByName('bad'));
    root.userData.disposeOgreAnimations(); const stoppedTime = action.time;
    root.userData.updateOgre(0.5); assert.equal(action.time, stoppedTime);
  }
});

test('model root tracking and root references are transplanted through nested prefixed instances without stale template poses', async t => {
  const requests = transport(t, {
    'tracking.model': '<model name="template"><position x="100"/><trackTarget nodeName="anchor"/><node name="anchor"><position x="2" z="-5"/></node><node name="rootFollower"><position z="5"/><trackTarget nodeName="template"/></node></model>',
    'outer.model': '<model><node name="nested" modelName="tracking.model"><position x="1"/></node></model>'
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="outer.model"><position x="-3"/></modelInstance><modelInstance name="B" modelName="outer.model"><position x="3"/></modelInstance></nodes></scene>', 'host.scene');
  const a = root.getObjectByName('Anested'), b = root.getObjectByName('Bnested');
  assert.equal(a.position.x, 1); assert.equal(b.position.x, 1);
  // A root tracking its own descendant is intentionally sequential, not a
  // fixed-point solver: the source setter uses the descendant's pre-setter pose.
  const towards = (object, direction) => assert.ok(forward(object).distanceTo(direction.normalize()) < 1e-11);
  towards(a, new THREE.Vector3(2, 0, -5)); towards(b, new THREE.Vector3(2, 0, -5));
  aimsAt(root.getObjectByName('ArootFollower'), a); aimsAt(root.getObjectByName('BrootFollower'), b);
  root.getObjectByName('Aanchor').position.x = -2;
  const direction = (object, target) => ogreWorldPosition(target).sub(ogreWorldPosition(object));
  const aStep = direction(a, root.getObjectByName('Aanchor')), bStep = direction(b, root.getObjectByName('Banchor'));
  root.userData.updateOgre(); towards(a, aStep); towards(b, bStep);
  root.getObjectByName('Banchor').position.x = 1e308;
  const beforeA = a.quaternion.clone(), beforeB = b.quaternion.clone(); root.getObjectByName('Aanchor').position.x = 4;
  assert.throws(() => root.userData.updateOgre(), { code: 'E_FORMAT' }); assert.ok(a.quaternion.equals(beforeA)); assert.ok(b.quaternion.equals(beforeB));
  root.getObjectByName('Banchor').position.x = 2;
  const aRetry = direction(a, root.getObjectByName('Aanchor')), bRetry = direction(b, root.getObjectByName('Banchor'));
  root.userData.updateOgre(); towards(a, aRetry); towards(b, bRetry);
  assert.equal(requests.filter(request => request.url === 'tracking.model').length, 1); assert.equal(requests.filter(request => request.url === 'outer.model').length, 1);
});

test('one-shot local model look directives apply exactly once in the final host frame and finalize failure restores earlier targets', async t => {
  transport(t, { 'look.model': '<model><position x="100"/><lookTarget relativeTo="local"><position x="1"/></lookTarget><node name="child"><lookTarget relativeTo="local"><position x="1"/></lookTarget></node></model>' });
  const root = await new OgreMaxLoader().parseAsync('<scene><nodes><modelInstance name="A" modelName="look.model"/></nodes></scene>', 'host.scene');
  assert.ok(forward(root.getObjectByName('A')).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(root.getObjectByName('Achild').quaternion).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  const initial = root.getObjectByName('A').quaternion.clone(); root.userData.updateOgre(); assert.ok(root.getObjectByName('A').quaternion.equals(initial));
  const ctx = { ...context(), deferTargets: true }, data = scene(xml('<scene><nodes><node name="first"><lookTarget><position x="1"/></lookTarget></node><node><trackTarget nodeName="missing"/></node></nodes></scene>'), ctx);
  const first = data.root.getObjectByName('first'), prior = first.quaternion.clone();
  assert.throws(() => data.finalize(), { code: 'E_RANGE' }); assert.ok(first.quaternion.equals(prior));
});

test('failed re-finalization retains earlier binding callbacks and resumes source-ordered tracking', () => {
  const source = xml('<scene><nodes><node name="a"/><node name="b"/><node name="first"><position z="5"/><trackTarget nodeName="a"/></node><node name="last"><position z="5"/><trackTarget nodeName="b"/></node></nodes></scene>');
  const data = scene(source, context()), first = data.root.getObjectByName('first'), last = data.root.getObjectByName('last');
  const priorFirst = first.quaternion.clone(), priorLast = last.quaternion.clone();
  // The mutable final graph no longer has a reference by its old name; binding
  // failure must not discard the already-resolved object/callback identities.
  data.root.getObjectByName('b').name = 'renamed'; data.root.getObjectByName('a').position.x = 2;
  assert.throws(() => data.finalize(), { code: 'E_RANGE' });
  assert.ok(first.quaternion.equals(priorFirst)); assert.ok(last.quaternion.equals(priorLast));
  data.root.getObjectByName('renamed').position.x = -2; data.root.userData.updateOgre();
  aimsAt(first, data.root.getObjectByName('a')); aimsAt(last, data.root.getObjectByName('renamed'));
  data.root.getObjectByName('renamed').name = 'b'; data.finalize(); aimsAt(last, data.root.getObjectByName('b'));
});

test('repeated tracking setters replace stale targets while every one-shot look precedes effective tracking', async t => {
  transport(t, { 'repeat.model': '<model name="template"><trackTarget nodeName="old"/><node name="old"/><node name="chosen"/><node name="eye"><position z="5"/><trackTarget nodeName="old"/><trackTarget nodeName="chosen"/><camera name="view"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="old"/><trackTarget nodeName="chosen"/></camera></node></model>' });
  for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
    const root = await loader.parseAsync('<scene><nodes><node name="old"/><node name="chosen"/><node name="eye"><position z="5"/><trackTarget nodeName="old"/><trackTarget nodeName="chosen"/><lookTarget><position x="20"/></lookTarget><camera name="view"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="old"/><trackTarget nodeName="chosen"/><lookTarget><position x="20"/></lookTarget></camera></node><node name="hostTarget"><position x="1" z="-5"/></node><modelInstance name="I" modelName="repeat.model"><trackTarget nodeName="hostTarget"/></modelInstance></nodes></scene>');
    aimsAt(root.getObjectByName('eye'), root.getObjectByName('chosen')); aimsAt(root.getObjectByName('view'), root.getObjectByName('chosen'));
    aimsAt(root.getObjectByName('I'), root.getObjectByName('hostTarget'));
    root.getObjectByName('old').position.x = 1e308; root.getObjectByName('Iold').position.x = 1e308;
    root.getObjectByName('chosen').position.x = 2; root.getObjectByName('Ichosen').position.x = -2;
    assert.doesNotThrow(() => root.userData.updateOgre());
    for (const name of ['eye', 'view']) aimsAt(root.getObjectByName(name), root.getObjectByName('chosen'));
    for (const name of ['Ieye', 'Iview']) aimsAt(root.getObjectByName(name), root.getObjectByName('Ichosen'));
    aimsAt(root.getObjectByName('I'), root.getObjectByName('hostTarget'));
  }
});

test('a late synchronous external-controller error preserves its identity and rolls back owned animation/tracking state', async () => {
  const loader = new OgreMaxLoader(), failure = new Error('Application update failed'); let fail = true, calls = 0;
  loader.adapters.externalItem = () => ({ object: new THREE.Group(), update: () => { calls++; if (fail) throw failure; } });
  const root = await loader.parseAsync('<scene><externals><item name="external" type="custom"/></externals><nodes><node name="anchor"/><node name="moving"><animations><animation name="move" length="1" interpolationMode="linear"><keyframe time="0"/><keyframe time="1"><translation x="2"/></keyframe></animation></animations><camera name="view"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="anchor"/></camera></node></nodes></scene>');
  const moving = root.getObjectByName('moving'), view = root.getObjectByName('view'), action = [...root.userData.ogreAnimationActions.values()][0];
  const before = view.quaternion.clone();
  assert.throws(() => root.userData.updateOgre(0.5), error => error === failure);
  assert.equal(calls, 1); assert.equal(action.time, 0); assert.equal(root.userData.ogreAnimationMixer.time, 0); assert.equal(moving.position.x, 0); assert.ok(view.quaternion.equals(before));
  fail = false; root.userData.updateOgre(0.5);
  assert.equal(calls, 2); assert.equal(action.time, 0.5); assert.equal(moving.position.x, 1); aimsAt(view, root.getObjectByName('anchor'));
});
