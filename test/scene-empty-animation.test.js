import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { installAnimationStates } from '../src/scene-animations.js';
import { transport } from './helpers.js';

const empty = (duration, enabled = true, loop = true, name = 'noop') => `<animations><animation name="${name}" length="${duration}" enable="${enabled}" loop="${loop}"/></animations>`;

test('empty XML node actions preserve source target reset, duration and enabled/disabled lifecycle in both dialects', async () => {
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const duration of [0, 1]) for (const enabled of [false, true]) for (const loop of [false, true]) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict;
    const source = `<scene><nodes><node name="target"><position x="1"/><scale x="2" y="2" z="2"/>${empty(duration, enabled, loop)}</node></nodes></scene>`;
    for (const root of [loader.parse(source).scene, await loader.parseAsync(source)]) {
      const node = root.getObjectByName('target'), clip = root.animations[0], action = root.userData.ogreAnimationActions.get(clip.uuid);
      const initialX = dialect === 'ogremax' ? 0 : 1, initialScale = dialect === 'ogremax' ? 1 : 2;
      assert.deepEqual(clip.tracks, []); assert.equal(clip.duration, duration); assert.equal(action.enabled, enabled);
      action.paused = true;
      node.position.x = 3; node.scale.setScalar(4); root.userData.updateOgre(0);
      assert.equal(node.position.x, enabled ? initialX : 3); assert.equal(node.scale.x, enabled ? initialScale : 4);
      action.reset().play(); action.paused = true; action.setEffectiveWeight(0);
      node.position.x = 8; root.userData.updateOgre(0); assert.equal(node.position.x, initialX, 'enabled zero-weight source tracks still reset their targets');
      action.enabled = false; node.position.x = 5; root.userData.updateOgre(0); assert.equal(node.position.x, 5);
      action.enabled = true; root.userData.updateOgre(0); assert.equal(node.position.x, initialX);
      for (const weight of [-1, NaN, Infinity]) {
        action.setEffectiveWeight(weight); node.position.x = 7;
        assert.throws(() => root.userData.updateOgre(0), { code: 'E_FORMAT' }); assert.equal(node.position.x, 7, 'invalid empty-action weights roll back target reset');
      }
      action.setEffectiveWeight(1); root.userData.updateOgre(0); assert.equal(node.position.x, initialX);
      root.userData.disposeOgreAnimations(); node.position.x = 6; root.userData.updateOgre(1); assert.equal(node.position.x, 6);
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('empty node declarations preserve shared active clips and reject malformed state fields and missing runtime targets', () => {
  const loader = new OgreMaxLoader();
  const quiet = `<node name="quiet"><position x="1"/>${empty(1)}</node>`;
  const moving = '<node name="moving"><animations><animation name="noop" length="1" enable="true" loop="true"><keyframe time="0"><translation x="2"/></keyframe></animation></animations></node>';
  for (const reverse of [false, true]) {
    const root = loader.parse(`<scene><nodes>${reverse ? moving + quiet : quiet + moving}</nodes></scene>`).scene;
    assert.equal(root.animations.length, 1); assert.equal(root.animations[0].tracks.length, 3);
    root.getObjectByName('quiet').position.x = 9; root.userData.updateOgre(0.5);
    assert.equal(root.getObjectByName('quiet').position.x, 0); assert.equal(root.getObjectByName('moving').position.x, 2);
  }
  for (const [before, after] of [['length="1"', 'length="-1"'], ['enable="true"', 'enable="yes"'], ['loop="true"', 'loop="yes"']]) {
    assert.throws(() => loader.parse(`<scene><nodes>${quiet.replace(before, after)}</nodes></scene>`));
  }
  assert.throws(() => loader.parse(`<scene><nodes>${quiet.replace('length="1"', 'length="1" interpolationMode="typo"')}</nodes></scene>`), { code: 'E_FORMAT' });
  // OgreMax reads name as an optional string. The DotScene path retains its
  // existing nonempty-name guard (stricter than the DTD's required CDATA).
  loader.sceneDialect = 'dotscene';
  assert.throws(() => loader.parse(`<scene><nodes>${quiet.replace('name="noop"', 'name=""')}</nodes></scene>`), { code: 'E_XML' });
  const root = new THREE.Group(), clip = new THREE.AnimationClip('missing', 1, []);
  clip.ogreState = { enable: true, loop: true }; clip.ogreEmptyNodeTargets = ['missing']; root.animations.push(clip);
  assert.throws(() => installAnimationStates(root), { code: 'E_FORMAT', message: '[E_FORMAT] Missing XML node animation target missing' });
});

test('empty model animations retarget root and child identities independently before installing states', async t => {
  transport(t, { 'empty.model': `<model>${empty(1)}<node name="child"><position x="2"/>${empty(1, true, true, 'childNoop')}</node></model>` });
  const loader = new OgreMaxLoader();
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="empty.model"/><modelInstance name="B" modelName="empty.model"/></nodes></scene>');
  assert.equal(root.animations.length, 4); assert.equal(root.userData.ogreAnimationActions.size, 4);
  const a = root.getObjectByName('A'), b = root.getObjectByName('B'), ac = root.getObjectByName('Achild'), bc = root.getObjectByName('Bchild');
  a.position.x = 9; b.position.x = 8; ac.position.x = 7; bc.position.x = 6;
  root.userData.updateOgre(0);
  assert.equal(a.position.x, 0); assert.equal(b.position.x, 0); assert.equal(ac.position.x, 0); assert.equal(bc.position.x, 0);
  const disabled = root.userData.ogreAnimationActions.get(root.animations.find(clip => clip.name === 'Bnoop').uuid); disabled.enabled = false;
  b.position.x = 4; a.position.x = 5; root.userData.updateOgre(0); assert.equal(b.position.x, 4); assert.equal(a.position.x, 0);
  const model = loader.parse(`<model>${empty(0)}</model>`).model; model.position.x = 3; model.userData.updateOgre(100); assert.equal(model.position.x, 0);
});
