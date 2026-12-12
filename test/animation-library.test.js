import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreObjectByName } from '../OgreMaxLoader.js';
import { recordSceneAnimation, recordSceneModel, rebuildSceneAnimations } from '../src/animation-library.js';
import { readNodeAnimationValues } from '../src/node-animation-xml.js';
import { xml, transport, meshXML, submesh, weights, skeletonXML } from './helpers.js';

const animation = (name, length = 2, x = 4, flags = '') => `<animations><animation name="${name}" length="${length}" interpolationMode="linear" ${flags}><keyframe time="0"/><keyframe time="${length}"><translation x="${x}"/></keyframe></animation></animations>`;

test('scene-first animation names suppress later model tracks while scene declarations retain first settings and append targets', async t => {
  transport(t, { 'part.model': `<model>${animation('shared', 9, 90, 'enable="false" loop="false"')}<node name="modelChild"/></model>` });
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const prefix of ['A', '__proto__']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.lightingMode = mode;
    const name = prefix + 'shared', later = dialect === 'ogremax' ? `<node name="later">${animation(name, 7, 14, 'enable="false" loop="false"')}</node>` : '';
    const source = `<scene><nodes><node name="first">${animation(name, 2, 4, 'enable="true" loop="true"')}</node><modelInstance name="${prefix}" modelName="part.model"/>${later}</nodes></scene>`;
    const document = xml(source), snapshot = document.toString(), root = await loader.parseAsync(document.ownerDocument, 'host.scene');
    assert.equal(document.toString(), snapshot); assert.equal(root.animations.length, 1);
    const clip = root.animations[0], action = [...root.userData.ogreAnimationActions.values()][0];
    assert.equal(clip.name, name); assert.equal(clip.duration, 2); assert.equal(clip.ogreState.enable, true); assert.equal(clip.ogreState.loop, true);
    assert.equal(clip.tracks.length, dialect === 'ogremax' ? 6 : 3);
    root.userData.updateOgre(0.5);
    assert.equal(getOgreObjectByName(root, 'first', 'node').position.x, 1);
    assert.equal(getOgreObjectByName(root, prefix, 'node').position.x, 0);
    if (later) assert.equal(getOgreObjectByName(root, 'later', 'node').position.x, 1);
    assert.equal(action.time, 0.5); root.userData.disposeOgreAnimations();
  }
});

test('model-first then scene same-name state creation rejects across sibling/host/child/repeated-container positions with owned cleanup and borrowed retry', async t => {
  transport(t, { 'part.model': `<model>${animation('shared', 1, 2, 'enable="true" loop="false"')}<plane name="body"><normal z="1"/></plane></model>` });
  const owned = new Set(); t.mock.method(THREE.Material.prototype, 'dispose', function() { assert.ok(!owned.has(this)); owned.add(this); });
  const node = `<node name="later">${animation('Ashared')}</node>`;
  const declarations = [
    `<nodes><modelInstance name="A" modelName="part.model"/>${node}</nodes>`,
    `<nodes><modelInstance name="A" modelName="part.model">${animation('Ashared')}</modelInstance></nodes>`,
    `<nodes><modelInstance name="A" modelName="part.model">${node}</modelInstance></nodes>`,
    `<nodes><modelInstance name="A" modelName="part.model"/></nodes><nodes>${node}</nodes>`
  ];
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const source of declarations) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict;
    const borrowed = new THREE.MeshBasicMaterial(); loader.materials.set('borrowed', borrowed); let disposed = 0;
    borrowed.addEventListener('dispose', () => disposed++);
    const original = await loader.parseAsync('<scene><nodes><node name="safe"><plane name="safe" material="borrowed"><normal z="1"/></plane></node></nodes></scene>');
    const previousDisposals = owned.size;
    const structural = dialect === 'dotscene' && source === declarations[3];
    if (structural) await assert.rejects(loader.parseAsync(`<scene>${source}</scene>`, 'host.scene'), { code: 'E_XML' });
    else await assert.rejects(loader.parseAsync(`<scene>${source}</scene>`, 'host.scene'), error => error.code === 'E_FORMAT' && /state conflicts with model/.test(error.message));
    assert.equal(owned.size, previousDisposals + (structural ? 0 : 1), 'Early structure allocates nothing; failed library assembly releases its owned default material once');
    assert.ok(!owned.has(borrowed));
    assert.equal(getOgreObjectByName(original, 'safe').material, borrowed); assert.equal(disposed, 0);
    const corrected = await loader.parseAsync(`<scene><nodes><modelInstance name="A" modelName="part.model"/><node name="later">${animation('different', 2, 4, 'enable="true" loop="false"')}</node></nodes></scene>`, 'host.scene');
    assert.deepEqual(corrected.animations.map(clip => clip.name), ['Ashared', 'different']);
    corrected.userData.updateOgre(0.5); assert.equal(getOgreObjectByName(corrected, 'A', 'node').position.x, 1); assert.equal(disposed, 0);
    corrected.userData.disposeOgreAnimations();
  }
});

test('scene XML child/block order precedes or follows model libraries independently of asynchronous dependency completion', async t => {
  const requests = transport(t, { 'part.model': `<model>${animation('shared', 1, 2)}</model>` });
  const before = `<node name="parent">${animation('Ashared', 2, 4, 'enable="true" loop="false"')}<modelInstance name="A" modelName="part.model"/></node>`;
  const after = `<node name="parent"><modelInstance name="A" modelName="part.model"/>${animation('Ashared')}</node>`;
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const root = await loader.parseAsync(`<scene><nodes>${before}</nodes></scene>`, 'host.scene');
    root.userData.updateOgre(0.5); assert.equal(getOgreObjectByName(root, 'parent', 'node').position.x, 1);
    assert.equal(getOgreObjectByName(root, 'A', 'node').position.x, 0); root.userData.disposeOgreAnimations();
    await assert.rejects(loader.parseAsync(`<scene><nodes>${after}</nodes></scene>`, 'host.scene'), { code: 'E_FORMAT' });
  }
  assert.equal(requests.length, 4);
});

test('empty/prototype model names and zero-key states follow the same shared library rule and source target reset', async t => {
  transport(t, { 'empty.model': '<model><animations><animation name="" length="0" enable="true" loop="false"/></animations></model>' });
  for (const prefix of ['', '__proto__']) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const root = await loader.parseAsync(`<scene><nodes><node name="first"><animations><animation name="${prefix}" length="0" enable="true" loop="false"/></animations></node><modelInstance name="${prefix}" modelName="empty.model"/></nodes></scene>`, 'host.scene');
    assert.equal(root.animations.length, 1); assert.equal(root.animations[0].name, prefix);
    const first = getOgreObjectByName(root, 'first', 'node'); first.position.x = 9; root.userData.updateOgre(0.5); assert.equal(first.position.x, 0);
    root.userData.disposeOgreAnimations();
    await assert.rejects(loader.parseAsync(`<scene><nodes><modelInstance name="${prefix}" modelName="empty.model"/><node name="last"><animations><animation name="${prefix}" length="0"/></animations></node></nodes></scene>`, 'host.scene'), { code: 'E_FORMAT' });
  }
});

test('replay retains native resource clips, ignores later model names and leaves graphs without recorded streams unchanged', () => {
  const root = new THREE.Scene(), untouched = new THREE.AnimationClip('untouched', 1, []); root.animations = [untouched];
  rebuildSceneAnimations(root); assert.equal(root.animations[0], untouched);
  const first = new THREE.AnimationClip('shared', 1, []), later = new THREE.AnimationClip('shared', 9, []);
  first.ogreState = later.ogreState = { enable: true, loop: true };
  recordSceneModel(root, { parent: root, animations: [first, untouched] }); recordSceneModel(root, { parent: root, animations: [later] });
  rebuildSceneAnimations(root); assert.deepEqual(root.animations, [first, untouched]);
  const sceneFirst = new THREE.Scene(), target = new THREE.Group(); sceneFirst.add(target);
  const value = readNodeAnimationValues(xml('<animation name="shared" length="2"/>'), { sceneDialect: 'ogremax', diagnostics: [], strict: true });
  recordSceneAnimation(sceneFirst, target, value, 'ogremax'); recordSceneModel(sceneFirst, { parent: sceneFirst, animations: [first] });
  rebuildSceneAnimations(sceneFirst); assert.equal(sceneFirst.animations.length, 1); assert.equal(sceneFirst.animations[0].duration, 2);
});

test('same-named skeletal resource clips remain outside the scene/model node library and retain independent native playback', async t => {
  transport(t, {
    'rig.model': '<model><entity name="actor" meshFile="rig.mesh"/></model>',
    'rig.mesh.xml': meshXML('<skeletonlink name="rig.skeleton"/>', submesh(weights)),
    'rig.skeleton.xml': skeletonXML('<animations><animation name="shared" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="0"/></keyframe><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>')
  });
  const root = await new OgreMaxLoader().parseAsync(`<scene><nodes><node name="first">${animation('shared', 2, 4, 'enable="true" loop="false"')}</node><modelInstance name="A" modelName="rig.model"/></nodes></scene>`, 'host.scene');
  assert.deepEqual(root.animations.map(clip => [clip.name, !!clip.ogreState]), [['shared', true], ['shared', false]]);
  let mesh; getOgreObjectByName(root, 'Aactor').traverse(object => { if (object.isSkinnedMesh) mesh = object; });
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[1]).play(); mixer.update(0.5);
  root.userData.updateOgre(0.5); root.updateMatrixWorld(true); mesh.skeleton.update();
  assert.equal(mesh.getVertexPosition(0, new THREE.Vector3()).x, 1); assert.equal(getOgreObjectByName(root, 'first', 'node').position.x, 1);
  mixer.stopAllAction(); mixer.uncacheRoot(root); root.userData.disposeOgreAnimations();
});

test('disabled model states still reject later same-name scene creation through load, with original errors and observer-safe retry', async t => {
  transport(t, {
    'part.model': '<model><plane name="body" material="borrowed"><normal z="1"/></plane><animations><animation name="shared" length="0" enable="false" loop="false"/></animations></model>',
    'bad.scene': `<scene><nodes><modelInstance name="A" modelName="part.model"/><node name="later">${animation('Ashared', 2, 4, 'enable="false" loop="true"')}</node></nodes></scene>`,
    'safe.scene': '<scene><nodes><modelInstance name="A" modelName="part.model"/></nodes></scene>'
  });
  const managerErrors = [], manager = new THREE.LoadingManager(); manager.onError = name => managerErrors.push(name);
  const loader = new OgreMaxLoader(manager); loader.strict = true; const material = new THREE.MeshBasicMaterial(); loader.materials.set('borrowed', material);
  let disposed = 0, successes = 0, errors = 0, observed; material.addEventListener('dispose', () => disposed++);
  await assert.rejects(loader.load('bad.scene', () => successes++, undefined, error => { observed = error; errors++; throw new Error('observer failure'); }), error => error === observed && error.code === 'E_FORMAT');
  assert.equal(successes, 0); assert.equal(errors, 1); assert.equal(disposed, 0);
  assert.equal(managerErrors.length, 1); assert.ok(managerErrors[0].startsWith('OgreMaxLoader:'));
  assert.equal(loader.diagnostics.filter(value => value.code === 'E_CALLBACK').length, 1);
  const corrected = await loader.load('safe.scene'); assert.equal(getOgreObjectByName(corrected, 'Abody').material, material);
  const action = [...corrected.userData.ogreAnimationActions.values()][0];
  assert.equal(action.enabled, false); assert.equal(action.isScheduled(), false);
  corrected.userData.updateOgre(1); assert.equal(action.time, 0); assert.equal(disposed, 0);
  corrected.userData.disposeOgreAnimations();
});
