import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreObjectByName, installOgreAnimationStates } from '../OgreMaxLoader.js';
import { Resources } from '../src/resources.js';
import { scene } from '../src/scene.js';
import { transport, meshXML, submesh, weights, skeletonXML, xml, context } from './helpers.js';

const animation = (name = 'move', enable = true, length = 1, keys = true) => `<animations><animation name="${name}" length="${length}" interpolationMode="linear" enable="${enable}" loop="false">${keys ? '<keyframe time="0"/><keyframe time="1"><translation x="2"/></keyframe>' : ''}</animation></animations>`;
const body = (enable = true, length = 1, keys = true) => `<node name="moving"><position x="3"/>${animation('move', enable, length, keys)}</node>`;
const noController = root => {
  assert.equal(root.userData.ogreAnimationMixer, undefined);
  assert.equal(root.userData.ogreAnimationActions, undefined);
  assert.equal(root.userData.disposeOgreAnimations, undefined);
};

test('library-only scene/model loading retains clips and source poses across all public entry points and state kinds', async t => {
  const files = {}; transport(t, files);
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const entry of ['parse', 'parseAsync', 'load']) for (const kind of ['enabled', 'disabled', 'empty', 'zero']) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = false; loader.sceneDialect = dialect; loader.strict = strict;
    const content = body(kind !== 'disabled', kind === 'zero' ? 0 : 1, !['zero', 'empty'].includes(kind));
    const source = `<${reader}>${reader === 'scene' ? `<nodes>${content}</nodes>` : content}</${reader}>`;
    files[`policy.${reader}`] = source;
    const root = entry === 'parse' ? loader.parse(source)[reader] : entry === 'parseAsync' ? await loader.parseAsync(source) : await loader.load(`policy.${reader}`);
    const moving = getOgreObjectByName(root, 'moving', 'node'); noController(root);
    assert.equal(root.animations.length, 1); assert.equal(root.animations[0].ogreState.enable, kind !== 'disabled');
    assert.equal(moving.position.x, 3); root.userData.updateOgre(0.5); assert.equal(moving.position.x, 3);
    assert.throws(() => root.userData.updateOgre(-1), { code: 'E_FORMAT' }); assert.equal(moving.position.x, 3);
    installOgreAnimationStates(root); assert.equal(moving.position.x, 3);
    const action = [...root.userData.ogreAnimationActions.values()][0]; assert.equal(action.time, 0);
    root.userData.updateOgre(0.5);
    const initial = reader === 'scene' && dialect === 'dotscene' ? 3 : 0;
    assert.equal(moving.position.x, kind === 'disabled' ? 3 : initial + (kind === 'enabled' ? 1 : 0));
    root.userData.disposeOgreAnimations();
  }
});

test('NO_ANIMATION_STATES removes only the OgreMax model-first duplicate-state error, not DotScene duplicate animations', async t => {
  transport(t, { 'inner.model': `<model>${animation()}</model>`, 'nested.model': '<model><node name="nested" modelName="inner.model"/></model>' });
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const prefix of ['A', '', 'constructor']) for (const nested of [false, true]) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = false; loader.strict = strict; loader.sceneDialect = dialect;
    const name = `${prefix}move`;
    const source = `<scene><nodes><modelInstance name="${prefix}" modelName="${nested ? 'nested' : 'inner'}.model"/><node name="sceneNode">${animation(name)}</node></nodes></scene>`;
    if (dialect === 'dotscene') { await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' }); continue; }
    const root = await loader.parseAsync(source); noController(root);
    assert.equal(root.animations.length, 1); assert.equal(root.animations[0].tracks.length, 6);
    const sceneNode = getOgreObjectByName(root, 'sceneNode', 'node'); assert.equal(sceneNode.position.x, 0);
    installOgreAnimationStates(root); root.userData.updateOgre(0.5);
    assert.equal(sceneNode.position.x, 1);
    assert.equal(getOgreObjectByName(root, `${prefix}${nested ? 'nested' : ''}`, 'node').position.x, 1);
    root.userData.disposeOgreAnimations();
    loader.createAnimationStates = true; await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' });
    const corrected = await loader.parseAsync(source.replace(`name="${name}"`, 'name="independent"'));
    assert.equal(corrected.animations.length, 2); corrected.userData.disposeOgreAnimations();
  }
});

test('owned controller installation is idempotent, disposal preserves TRS/world caches and reinstall is fresh without wrapper accumulation', async () => {
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const automatic of [false, true]) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = automatic; loader.sceneDialect = dialect;
    const root = await loader.parseAsync(`<${reader}>${reader === 'scene' ? `<nodes>${body()}</nodes>` : body()}</${reader}>`);
    installOgreAnimationStates(root); const moving = getOgreObjectByName(root, 'moving', 'node');
    const mixer = root.userData.ogreAnimationMixer, actions = root.userData.ogreAnimationActions, update = root.userData.updateOgre;
    const action = [...actions.values()][0]; action.setEffectiveWeight(0.5); root.userData.updateOgre(0.5);
    installOgreAnimationStates(root); assert.equal(root.userData.ogreAnimationMixer, mixer); assert.equal(root.userData.ogreAnimationActions, actions); assert.equal(root.userData.updateOgre, update); assert.equal(action.time, 0.5);
    moving.scale.set(2, 3, 4); moving.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7); root.updateMatrixWorld(true);
    const position = moving.position.clone(), scale = moving.scale.clone(), quaternion = moving.quaternion.clone(), world = moving.matrixWorld.clone();
    const dispose = root.userData.disposeOgreAnimations; dispose(); dispose();
    assert.ok(moving.position.equals(position)); assert.ok(moving.scale.equals(scale)); assert.ok(moving.quaternion.equals(quaternion)); assert.ok(moving.matrixWorld.equals(world));
    assert.equal(mixer.stats.actions.inUse, 0); assert.equal(mixer.stats.bindings.inUse, 0);
    const downstream = root.userData.updateOgre; update(0.5); assert.ok(moving.position.equals(position));
    for (let cycle = 0; cycle < 3; cycle++) {
      installOgreAnimationStates(root); assert.notEqual(root.userData.ogreAnimationMixer, mixer); assert.ok(moving.position.equals(position));
      const fresh = [...root.userData.ogreAnimationActions.values()][0]; assert.equal(fresh.time, 0); assert.equal(fresh.weight, 1);
      dispose(); assert.equal(fresh.isScheduled(), true); root.userData.updateOgre(0.5);
      assert.equal(moving.position.x, reader === 'scene' && dialect === 'dotscene' ? 4 : 1);
      root.userData.disposeOgreAnimations(); assert.equal(root.userData.updateOgre, downstream);
      moving.position.copy(position);
    }
  }
});

test('manual install preflights missing/invalid bindings and samplers without publishing controller side effects, then retries', () => {
  const root = new THREE.Group(), target = new THREE.Group(); root.add(target);
  let updates = 0; const update = () => updates++; root.userData.updateOgre = update;
  const clip = new THREE.AnimationClip('manual', 1, []); clip.ogreState = { enable: true, loop: false }; clip.ogreInterpolation = { rotation: 'linear' };
  clip.ogreEmptyNodeTargets = ['missing']; root.animations = [clip];
  assert.throws(() => installOgreAnimationStates(root), { code: 'E_FORMAT' }); noController(root); assert.equal(root.userData.updateOgre, update);
  clip.ogreEmptyNodeTargets = []; clip.tracks = [new THREE.NumberKeyframeTrack(`${target.uuid}.visible`, [0], [1])];
  assert.throws(() => installOgreAnimationStates(root), { code: 'E_FORMAT' }); noController(root); assert.equal(root.userData.updateOgre, update);
  const track = new THREE.VectorKeyframeTrack(`${target.uuid}.position`, [0, 1], [0, 0, 0, 2, 0, 0]); clip.tracks = [track];
  const original = track.createInterpolant, failure = new Error('sampler failure'); track.createInterpolant = () => { throw failure; };
  assert.throws(() => installOgreAnimationStates(root), error => error === failure); noController(root); assert.equal(root.userData.updateOgre, update);
  track.createInterpolant = original; installOgreAnimationStates(root); root.userData.updateOgre(0.5); assert.equal(updates, 1); assert.equal(target.position.x, 1);
  root.userData.disposeOgreAnimations(); assert.equal(root.userData.updateOgre, update); root.userData.updateOgre(); assert.equal(updates, 2);
});

test('disposal preserves application hook replacements and old handles cannot release a later controller', () => {
  const root = new THREE.Group(); root.animations = [new THREE.AnimationClip('empty', 1, [])];
  root.animations[0].ogreState = { enable: true, loop: false }; root.animations[0].ogreEmptyNodeTargets = [root.uuid];
  installOgreAnimationStates(root); const firstUpdate = root.userData.updateOgre, firstDispose = root.userData.disposeOgreAnimations;
  firstDispose(); assert.equal(root.userData.updateOgre, undefined); firstUpdate(1);
  let calls = 0; const application = () => calls++; root.userData.updateOgre = application;
  installOgreAnimationStates(root); const secondDispose = root.userData.disposeOgreAnimations, secondMixer = root.userData.ogreAnimationMixer;
  firstDispose(); assert.equal(secondMixer.stats.actions.inUse, 1);
  const replacement = () => calls += 10; root.userData.updateOgre = replacement; secondDispose(); assert.equal(root.userData.updateOgre, replacement);
  root.userData.updateOgre(); assert.equal(calls, 10);
  installOgreAnimationStates(root); root.userData.updateOgre(0.5); assert.equal(calls, 20); root.userData.disposeOgreAnimations(); assert.equal(root.userData.updateOgre, replacement);
  for (const value of [undefined, null, {}, new THREE.Group()]) installOgreAnimationStates(value);
});

test('library-only option validates before I/O and does not bypass malformed XML or borrowed resource ownership', async t => {
  transport(t, {});
  const borrowed = new THREE.MeshBasicMaterial(); let disposals = 0; borrowed.addEventListener('dispose', () => disposals++);
  for (const value of [null, 0, 1, '', 'false', [], {}, NaN]) for (const entry of ['parse', 'parseAsync', 'load']) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = value; loader.materials.set('borrowed', borrowed);
    if (entry === 'parse') assert.throws(() => loader.parse('<scene/>'), { code: 'E_FORMAT' });
    else await assert.rejects(loader[entry](entry === 'load' ? 'must-not-fetch.scene' : '<scene/>'), { code: 'E_FORMAT' });
  }
  for (const reader of ['scene', 'model']) for (const strict of [false, true]) for (const malformed of ['length="-1"', 'enable="yes"', 'loop="yes"', 'length="Infinity"', 'interpolationMode="typo"']) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = false; loader.strict = strict; loader.materials.set('borrowed', borrowed);
    const content = `<node>${animation().replace(malformed.split('=')[0] + '="' + ({ length: '1', enable: 'true', loop: 'false', interpolationMode: 'linear' })[malformed.split('=')[0]] + '"', malformed)}<entity meshFile="must-not-fetch.mesh"/></node>`;
    const source = `<${reader}>${reader === 'scene' ? `<nodes>${content}</nodes>` : content}</${reader}>`;
    assert.throws(() => loader.parse(source), error => ['E_FORMAT', 'E_RANGE'].includes(error.code));
    await assert.rejects(loader.parseAsync(source), error => ['E_FORMAT', 'E_RANGE'].includes(error.code));
  }
  const legacy = new OgreMaxLoader(); delete legacy.createAnimationStates; assert.equal(new Resources(legacy).createAnimationStates, true);
  assert.equal(disposals, 0);
});

test('per-operation policy snapshot survives asynchronous loader mutation and concurrent nested-model assembly', async t => {
  transport(t, { 'inner.model': `<model>${animation()}</model>`, 'nested.model': '<model><node name="nested" modelName="inner.model"/></model>', 'root.scene': '<scene><nodes><modelInstance name="A" modelName="nested.model"/></nodes></scene>' });
  const loader = new OgreMaxLoader(); loader.createAnimationStates = false;
  const library = loader.load('root.scene'); loader.createAnimationStates = true;
  const automatic = loader.load('root.scene'); loader.createAnimationStates = 'invalid after snapshot';
  const [first, second] = await Promise.all([library, automatic]); noController(first);
  assert.notEqual(first.animations[0], second.animations[0]); assert.equal(first.animations[0].name, 'Amove');
  second.userData.updateOgre(0.5); assert.equal(getOgreObjectByName(second, 'Anested', 'node').position.x, 1); assert.equal(getOgreObjectByName(first, 'Anested', 'node').position.x, 0);
  installOgreAnimationStates(first); first.userData.updateOgre(0.25); assert.equal(getOgreObjectByName(first, 'Anested', 'node').position.x, 0.5);
  assert.equal([...second.userData.ogreAnimationActions.values()][0].time, 0.5); first.userData.disposeOgreAnimations(); second.userData.disposeOgreAnimations();
});

test('library-only update and later manual playback retain live target/adapted effects and original downstream failure identity', async t => {
  transport(t, {});
  const loader = new OgreMaxLoader(); loader.createAnimationStates = false;
  let calls = 0, fail = false; const failure = new Error('adapter update');
  loader.adapters.particleSystem = () => ({ object: new THREE.Group(), update: () => { calls++; if (fail) throw failure; } });
  const root = await loader.parseAsync(`<scene><nodes>${body()}<node name="target"><position x="5"/></node><node name="tracker"><trackTarget nodeName="target"/><particleSystem name="particles" file="script"/></node></nodes></scene>`);
  const tracker = getOgreObjectByName(root, 'tracker', 'node'), target = getOgreObjectByName(root, 'target', 'node'), moving = getOgreObjectByName(root, 'moving', 'node');
  const orientation = tracker.quaternion.clone(); target.position.y = 5; root.userData.updateOgre(0.5); assert.equal(calls, 1); assert.ok(!tracker.quaternion.equals(orientation)); assert.equal(moving.position.x, 3);
  installOgreAnimationStates(root); const action = [...root.userData.ogreAnimationActions.values()][0]; fail = true;
  assert.throws(() => root.userData.updateOgre(0.5), error => error === failure); assert.equal(moving.position.x, 3); assert.equal(action.time, 0);
  fail = false; root.userData.updateOgre(0.5); assert.equal(moving.position.x, 1); assert.equal(calls, 3);
  root.userData.disposeOgreAnimations(); root.userData.updateOgre(0.5); assert.equal(moving.position.x, 1); assert.equal(calls, 4);
});

test('library-only and manually installed node controllers never schedule or dispose same-named native skeletal resources', async t => {
  transport(t, {
    'rig.model': '<model><entity name="actor" meshFile="rig.mesh"/></model>',
    'rig.mesh.xml': meshXML('<skeletonlink name="rig.skeleton"/>', submesh(weights)),
    'rig.skeleton.xml': skeletonXML('<animations><animation name="move" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="0"/></keyframe><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>')
  });
  for (const automatic of [false, true]) {
    const loader = new OgreMaxLoader(); loader.createAnimationStates = automatic;
    const root = await loader.parseAsync(`<scene><nodes>${body()}<modelInstance name="A" modelName="rig.model"/></nodes></scene>`);
    assert.deepEqual(root.animations.map(clip => [clip.name, !!clip.ogreState]), [['move', true], ['move', false]]);
    let mesh; getOgreObjectByName(root, 'Aactor').traverse(object => { if (object.isSkinnedMesh) mesh = object; });
    const resource = root.animations[1], mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(resource).play(); mixer.update(0.25);
    installOgreAnimationStates(root); assert.equal(root.userData.ogreAnimationActions.size, 1); root.userData.updateOgre(0.5);
    root.updateMatrixWorld(true); mesh.skeleton.update(); assert.equal(mesh.getVertexPosition(0, new THREE.Vector3()).x, 0.5); assert.equal(getOgreObjectByName(root, 'moving', 'node').position.x, 1);
    root.userData.disposeOgreAnimations(); assert.equal(action.isScheduled(), true); assert.equal(action.time, 0.25); assert.equal(root.animations[1], resource);
    mixer.update(0.25); root.updateMatrixWorld(true); mesh.skeleton.update(); assert.equal(mesh.getVertexPosition(0, new THREE.Vector3()).x, 1);
    mixer.stopAllAction(); mixer.uncacheRoot(root);
  }
});

test('delayed manual playback uses loaded source initial state, not later application edits or target rebind poses', async () => {
  for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.createAnimationStates = false;
    const root = await loader.parseAsync(`<scene><nodes>${body()}</nodes></scene>`), moving = getOgreObjectByName(root, 'moving', 'node');
    moving.position.x = 77; installOgreAnimationStates(root); assert.equal(moving.position.x, 77); root.userData.updateOgre(0.5);
    assert.equal(moving.position.x, dialect === 'dotscene' ? 4 : 1); root.userData.disposeOgreAnimations();
  }
  const policy = context(); policy.sceneDialect = 'dotscene'; policy.deferTargets = true;
  const data = scene(xml(`<scene><nodes>${body()}</nodes></scene>`), policy); data.finalize(false); data.finalize();
  const moving = getOgreObjectByName(data.root, 'moving', 'node'); moving.position.x = 77; data.finalize();
  installOgreAnimationStates(data.root); data.root.userData.updateOgre(0.5); assert.equal(moving.position.x, 4); data.root.userData.disposeOgreAnimations();
});
