import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { transport } from './helpers.js';

const clip = (body, attributes = '') => `<animation name="shared" length="1" interpolationMode="linear" enable="true" loop="true" ${attributes}>${body}</animation>`;
const key = (x, factor = 1, rotation = '') => `<keyframe time="0"><translation x="${x}"/><scale factor="${factor}"/>${rotation}</keyframe>`;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('public TRS conversion preserves signed unordered repeated keys, exact source order and recovery', async () => {
  for (const strict of [false, true]) for (const kind of ['ogremax', 'dotscene', 'model', 'skeleton']) for (const reverse of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
    const rows = [[1, 4], [-1, -4], [0.5, 2], [0, 0], [0.5, 6], [2, 8]];
    if (reverse) rows.reverse();
    const keys = rows.map(([time, x]) => `<keyframe time="${time}"><${kind === 'skeleton' ? 'translate' : 'position'} x="${x}"/><${kind === 'skeleton' ? 'rotate' : 'rotation'} angle="${x / 10}"><axis z="1"/></${kind === 'skeleton' ? 'rotate' : 'rotation'}><scale x="${1 + x / 10}"/></keyframe>`).join('');
    const animation = `<animation name="ordered" length="1" interpolationMode="linear" rotationInterpolationMode="spherical" enable="true" loop="false">${keys}</animation>`;
    const body = `<position x="5"/><animations>${animation}</animations>`;
    const source = kind === 'skeleton'
      ? `<skeleton><bones><bone id="0" name="target"><position x="5"/></bone></bones><animations>${animation.replace(' enable="true" loop="false"', '').replace(keys, `<tracks><track bone="target"><keyframes>${keys}</keyframes></track></tracks>`)}</animations></skeleton>`
      : kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`;
    for (const data of [loader.parse(source)[kind === 'skeleton' ? 'skeleton' : kind === 'model' ? 'model' : 'scene'], await loader.parseAsync(source)]) {
      const root = kind === 'skeleton' ? new THREE.Group() : data;
      if (kind === 'skeleton') { root.add(...data.roots); root.animations = data.animations; }
      const target = kind === 'model' ? root : root.getObjectByName('target'), clip = root.animations[0];
      const mixer = kind === 'skeleton' ? new THREE.AnimationMixer(root) : root.userData.ogreAnimationMixer;
      const action = kind === 'skeleton' ? mixer.clipAction(clip).play() : root.userData.ogreAnimationActions.get(clip.uuid);
      action.paused = true;
      assert.deepEqual(Array.from(clip.tracks[0].times), [-1, 0, 0.5, 0.5, 1, 2]);
      for (const [time, expected] of [[0, 0], [0.25, reverse ? 3 : 1], [0.5, reverse ? 6 : 2], [0.75, reverse ? 3 : 5], [1, 4], [0.5, reverse ? 6 : 2]]) {
        action.time = time;
        if (kind === 'skeleton') mixer.update(0); else root.userData.updateOgre(0);
        near(target.position.x, (kind === 'skeleton' || kind === 'dotscene' ? 5 : 0) + expected); near(target.scale.x, 1 + expected / 10);
        assert.ok(target.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), expected / 10)) < 1e-6);
      }
      assert.deepEqual(loader.diagnostics, []);
    }
    for (const replacement of ['time="bad"', 'time="NaN"', 'time="Infinity"']) {
      const invalid = source.replace('time="0.5"', replacement);
      assert.throws(() => loader.parse(invalid), { code: 'E_FORMAT' });
      await assert.rejects(loader.parseAsync(invalid), { code: 'E_FORMAT' });
    }
  }
});

test('scene animation keys beyond the first declared duration remain available without extending playback', async () => {
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const duration of [0, 1]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect;
    const keys = '<keyframe time="0"><position x="0"/></keyframe><keyframe time="2"><position x="4"/></keyframe>';
    const declarations = dialect === 'ogremax'
      ? `<animation name="bounds" length="${duration}" interpolationMode="linear" enable="true" loop="false"/><animation name="bounds" length="3">${keys}</animation>`
      : `<animation name="bounds" length="${duration}" interpolationMode="linear" enable="true" loop="false">${keys}</animation>`;
    const source = `<scene><nodes><node name="target"><position x="5"/><animations>${declarations}</animations></node></nodes></scene>`;
    for (const root of [loader.parse(source).scene, await loader.parseAsync(source)]) {
      const clip = root.animations[0], target = root.getObjectByName('target'), action = root.userData.ogreAnimationActions.get(clip.uuid);
      assert.equal(clip.duration, duration); assert.deepEqual(Array.from(clip.tracks[0].times), [0, 2]);
      near(clip.tracks[0].clone().createInterpolant().evaluate(2)[0], 4);
      for (const time of [0, duration / 2, duration, 0]) {
        action.paused = true; action.time = time; root.userData.updateOgre(0); near(target.position.x, (dialect === 'dotscene' ? 5 : 0) + 2 * time);
      }
      action.reset().play(); root.userData.updateOgre(3); near(target.position.x, (dialect === 'dotscene' ? 5 : 0) + 2 * duration);
      assert.equal(clip.duration, duration); assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('DotScene rejects every repeated scene animation name and recovers after failure', async () => {
  for (const strict of [false, true]) for (const name of ['shared', '__proto__', 'constructor']) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = 'dotscene';
    const first = clip('<keyframe time="0"><position x="1"/></keyframe>').replace('name="shared"', `name="${name}"`);
    const later = first.replace('x="1"', 'x="7"');
    for (const declarations of [first + first, first + later, later + first]) {
      for (const nodes of [
        `<node name="a"><animations>${declarations}</animations></node>`,
        `<node name="a"><animations>${first}</animations></node><node name="b"><animations>${later}</animations></node>`
      ]) {
        const source = `<scene><nodes>${nodes}</nodes></scene>`;
        assert.throws(() => loader.parse(source), { code: 'E_FORMAT', message: `[E_FORMAT] Duplicate scene animation name ${name}` });
        await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT', message: `[E_FORMAT] Duplicate scene animation name ${name}` });
      }
    }
    const source = `<scene><nodes><node name="a"><animations>${first}</animations></node><node name="b"><animations>${later.replace(`name="${name}"`, 'name="distinct"')}</animations></node></nodes></scene>`;
    for (const root of [loader.parse(source).scene, await loader.parseAsync(source)]) {
      assert.equal(root.animations.length, 2);
      root.userData.updateOgre(0);
      near(root.getObjectByName('a').position.x, 1); near(root.getObjectByName('b').position.x, 7);
      const action = root.userData.ogreAnimationActions.get(root.animations[0].uuid);
      action.stop(); root.getObjectByName('a').position.x = 4; root.userData.updateOgre(0);
      near(root.getObjectByName('a').position.x, 4);
      action.reset().play(); root.userData.updateOgre(0); near(root.getObjectByName('a').position.x, 1);
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('skeleton keys beyond clip duration retain rest-relative motion and baseinfo sampling', async () => {
  for (const strict of [false, true]) for (const duration of [0, 1]) for (const base of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = `<skeleton><bones><bone id="0" name="root"><position x="5"/></bone></bones><animations><animation name="bounds" length="${duration}">${base ? `<baseinfo basekeyframetime="${duration}"/>` : ''}<tracks><track bone="root"><keyframes><keyframe time="0"><translate x="0"/></keyframe><keyframe time="2"><translate x="4"/></keyframe></keyframes></track></tracks></animation></animations></skeleton>`;
    for (const data of [loader.parse(source).skeleton, await loader.parseAsync(source)]) {
      const root = new THREE.Group(); root.add(...data.roots);
      const clip = data.animations[0], target = data.skeleton.bones[0], mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip).play();
      const offset = base ? 2 * duration : 0;
      assert.equal(clip.duration, duration); assert.deepEqual(Array.from(clip.tracks[0].times), [0, 2]);
      near(clip.tracks[0].clone().createInterpolant().evaluate(2)[0], 9 - offset);
      action.paused = true;
      for (const time of [0, duration / 2, duration, 0]) { action.time = time; mixer.update(0); near(target.position.x, 5 + 2 * time - offset); }
      assert.equal(clip.duration, duration); assert.deepEqual(loader.diagnostics, []);
    }
    for (const token of ['bad', 'Infinity', 'NaN', '']) {
      const invalid = source.replace('time="2"', `time="${token}"`);
      assert.throws(() => loader.parse(invalid), { code: 'E_FORMAT' });
      await assert.rejects(loader.parseAsync(invalid), { code: 'E_FORMAT' });
    }
  }
});

test('model keys beyond duration preserve their full interpolation without length inflation', async () => {
  for (const strict of [false, true]) for (const duration of [0, 1]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = `<model><position x="5"/><animations><animation name="bounds" length="${duration}" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"><translation x="0"/></keyframe><keyframe time="2"><translation x="4"/></keyframe></animation></animations></model>`;
    for (const root of [loader.parse(source).model, await loader.parseAsync(source)]) {
      const clip = root.animations[0], action = root.userData.ogreAnimationActions.get(clip.uuid);
      assert.equal(clip.duration, duration); assert.deepEqual(Array.from(clip.tracks[0].times), [0, 2]);
      near(clip.tracks[0].clone().createInterpolant().evaluate(2)[0], 4);
      for (const time of [0, duration / 2, duration, 0]) { action.paused = true; action.time = time; root.userData.updateOgre(0); near(root.position.x, 2 * time); }
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('OgreMax shared scene animations retain first parameters and compose repeated same-node tracks in XML order', async () => {
  const first = clip(key(1, 2, '<rotation angle="1.5707963267948966"><axis z="1"/></rotation>'));
  const second = clip(key(2, 3, '<rotation angle="1.5707963267948966"><axis x="1"/></rotation>')).replace('length="1"', 'length="9"').replace('interpolationMode="linear"', 'interpolationMode="spline"').replace('enable="true"', 'enable="false"').replace('loop="true"', 'loop="false"');
  for (const strict of [false, true]) for (const reverse of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = `<scene><nodes><node name="target"><position x="4"/><animations>${reverse ? second + first : first + second}</animations></node></nodes></scene>`;
    for (const root of [loader.parse(source).scene, await loader.parseAsync(source)]) {
      const shared = root.animations[0], action = root.userData.ogreAnimationActions.get(shared.uuid), target = root.getObjectByName('target');
      assert.equal(root.animations.length, 1); assert.equal(shared.tracks.length, 6);
      assert.equal(shared.duration, reverse ? 9 : 1); assert.equal(shared.ogreInterpolation.mode, reverse ? 'spline' : 'linear');
      assert.equal(action.enabled, !reverse); assert.equal(action.loop, reverse ? THREE.LoopOnce : THREE.LoopRepeat);
      action.reset().play(); action.paused = true; action.setEffectiveWeight(0.5); root.userData.updateOgre(0);
      near(target.position.x, 1.5); near(target.scale.x, 3);
      const z = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4), x = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 4);
      assert.ok(target.quaternion.angleTo(reverse ? x.multiply(z) : z.multiply(x)) < 1e-6);
      action.setEffectiveWeight(1); root.userData.updateOgre(0); near(target.position.x, 3); near(target.scale.x, 6);
      action.setEffectiveWeight(0.5); root.userData.updateOgre(0); near(target.position.x, 1.5); near(target.scale.x, 3);
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('shared OgreMax tracks use first interpolation even when later settings differ; ignored declarations still validate errors', async () => {
  const first = clip('');
  const later = clip('<keyframe time="0"><translation x="0"/></keyframe><keyframe time="1"><translation x="4"/></keyframe>').replace('interpolationMode="linear"', 'interpolationMode="spline"');
  const source = `<scene><nodes><node name="a"><animations>${first}</animations></node><node name="b"><animations>${later}</animations></node></nodes></scene>`;
  const loader = new OgreMaxLoader(), root = loader.parse(source).scene;
  const action = root.userData.ogreAnimationActions.get(root.animations[0].uuid); action.paused = true; action.time = 0.25; root.userData.updateOgre(0);
  near(root.getObjectByName('b').position.x, 1); assert.equal(root.animations[0].tracks.length, 3);
  for (const strict of [false, true]) for (const replacement of [later.replace('length="1"', 'length="bad"'), later.replace('enable="true"', 'enable="yes"'), later.replace('interpolationMode="spline"', 'interpolationMode="bad"'), later.replace('x="4"', 'x="bad"')]) {
    loader.strict = strict;
    assert.throws(() => loader.parse(source.replace(later, replacement)), { code: 'E_FORMAT' });
    await assert.rejects(loader.parseAsync(source.replace(later, replacement)), { code: 'E_FORMAT' });
  }
});

test('OgreMax models retain only the first same-name declaration and instances stay independent', async t => {
  const first = clip(key(1)), later = clip(key(7)).replace('length="1"', 'length="4"');
  const model = `<model><animations>${first}</animations><node name="ignored"><animations>${later}</animations></node></model>`;
  transport(t, { 'shared.model': model });
  const loader = new OgreMaxLoader();
  for (const root of [loader.parse(model).model, await loader.parseAsync(model)]) {
    assert.equal(root.animations.length, 1); assert.equal(root.animations[0].tracks.length, 3);
    root.userData.updateOgre(0); near(root.position.x, 1); near(root.getObjectByName('ignored').position.x, 0);
  }
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="shared.model"/><modelInstance name="B" modelName="shared.model"/></nodes></scene>');
  root.userData.updateOgre(0); near(root.getObjectByName('A').position.x, 1); near(root.getObjectByName('B').position.x, 1);
  near(root.getObjectByName('Aignored').position.x, 0); near(root.getObjectByName('Bignored').position.x, 0);
  assert.equal(root.animations.length, 2);
  assert.throws(() => loader.parse(model.replace('x="7"', 'x="bad"')), { code: 'E_FORMAT' });
  await assert.rejects(loader.parseAsync(model.replace('x="7"', 'x="bad"')), { code: 'E_FORMAT' });
});
