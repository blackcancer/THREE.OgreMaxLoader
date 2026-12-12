import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { installActionClock, installAnimationFinishHandling } from '../src/action-clock.js';
import './helpers.js';

test('invalid active XML state inputs reject before another action can dispatch finish events', async () => {
  for (const kind of ['ogremax', 'dotscene', 'model']) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
    const animation = name => `<animation name="${name}" length="1" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"/><keyframe time="1"><position x="1"/></keyframe></animation>`;
    const body = `<animations>${animation('first')}${animation('second')}</animations>`;
    const xml = kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`;
    for (const root of [loader.parse(xml)[kind === 'model' ? 'model' : 'scene'], await loader.parseAsync(xml)]) {
      const [first, second] = root.userData.ogreAnimationActions.values(), mixer = root.userData.ogreAnimationMixer;
      const target = kind === 'model' ? root : root.getObjectByName('target');
      let events = 0; mixer.addEventListener('finished', () => { events++; });
      for (const [field, invalid, code] of [['time', NaN, 'E_RANGE'], ['time', Infinity, 'E_RANGE'], ['time', 1e100, 'E_RANGE'], ['weight', NaN, 'E_FORMAT'], ['weight', Infinity, 'E_FORMAT'], ['weight', -1, 'E_FORMAT']]) {
        second[field] = invalid; target.position.x = 7;
        assert.throws(() => root.userData.updateOgre(1), { code });
        assert.equal(events, 0); assert.equal(first.time, 0); assert.equal(mixer.time, 0); assert.equal(target.position.x, 7);
        second[field] = field === 'time' ? 0 : 1;
      }
      second.time = NaN; second.weight = NaN; second.enabled = false;
      root.userData.updateOgre(0.25); assert.equal(first.time, 0.25); assert.equal(events, 0);
      second.enabled = true; second.stop(); root.userData.updateOgre(0.25); assert.equal(first.time, 0.5);
      second.time = 0; second.weight = 1; second.play(); root.userData.updateOgre(0.5);
      assert.equal(events, 1); assert.equal(target.position.x, 1.5);
      root.userData.updateOgre(0.5); assert.equal(events, 2); assert.equal(target.position.x, 2);
    }
  }
});

test('finish handling is instance-owned, preserves native extensions and cleans up without replacing application dispatchers', () => {
  const mixer = new THREE.AnimationMixer(new THREE.Group());
  const make = name => mixer.clipAction(new THREE.AnimationClip(name, 1, []));
  const owned = make('owned'), repeated = make('repeat'), foreign = make('foreign');
  owned.setLoop(THREE.LoopOnce, Infinity); owned.clampWhenFinished = true;
  const dispatch = mixer.dispatchEvent, cleanup = installAnimationFinishHandling(mixer, new Map([[owned.getClip().uuid, owned], [repeated.getClip().uuid, repeated]]));
  for (const action of [owned, repeated, foreign]) { action.paused = true; mixer.dispatchEvent({ type: 'finished', action }); assert.equal(action.paused, action !== owned); }
  owned.clampWhenFinished = false; owned.paused = true; mixer.dispatchEvent({ type: 'finished', action: owned }); assert.equal(owned.paused, true);
  mixer.dispatchEvent({ type: 'loop', action: owned }); mixer.dispatchEvent({ type: 'finished' });
  cleanup(); assert.equal(mixer.dispatchEvent, dispatch); cleanup();
  const cleanupOverride = installAnimationFinishHandling(mixer, new Map([[owned.getClip().uuid, owned]])), handler = mixer.dispatchEvent;
  const custom = function(event) { return handler.call(this, event); }; mixer.dispatchEvent = custom;
  cleanupOverride(); assert.equal(mixer.dispatchEvent, custom);
  owned.clampWhenFinished = true; owned.paused = true; mixer.dispatchEvent({ type: 'finished', action: owned }); assert.equal(owned.paused, true);
  installActionClock(owned); owned._loopCount = 0; owned.clampWhenFinished = false;
  assert.equal(owned._updateTime(1.5), 1); assert.equal(owned.enabled, false);
});

test('nonloop XML actions hold enabled endpoints and reverse without reset while honoring listener pauses', async () => {
  for (const kind of ['ogremax', 'dotscene', 'model']) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
    const body = '<animations><animation name="once" length="1" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><position x="0"/></keyframe><keyframe time="1"><position x="1"/></keyframe></animation></animations>';
    const source = kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`;
    for (const root of [loader.parse(source)[kind === 'model' ? 'model' : 'scene'], await loader.parseAsync(source)]) {
      const action = root.userData.ogreAnimationActions.get(root.animations[0].uuid), mixer = root.userData.ogreAnimationMixer, target = kind === 'model' ? root : root.getObjectByName('target');
      const events = []; let pause = false;
      mixer.addEventListener('finished', event => { events.push([event.action.time, event.action.paused]); if (pause) event.action.paused = true; });
      root.userData.updateOgre(1); assert.equal(action.enabled, true); assert.equal(action.paused, false); assert.equal(target.position.x, 1);
      root.userData.updateOgre(0.5); assert.equal(action.time, 1); assert.deepEqual(events, [[1, false]]);
      action.setEffectiveTimeScale(-1); root.userData.updateOgre(0.25); assert.equal(action.time, 0.75); assert.equal(target.position.x, 0.75);
      root.userData.updateOgre(1); assert.equal(action.time, 0); assert.equal(action.paused, false);
      root.userData.updateOgre(0.25); assert.deepEqual(events, [[1, false], [0, false]]);
      pause = true; action.setEffectiveTimeScale(1); root.userData.updateOgre(2); assert.equal(action.paused, true);
      root.userData.updateOgre(0.25); assert.equal(action.time, 1); assert.equal(events.length, 3);
      action.paused = false; action.setEffectiveTimeScale(-1); root.userData.updateOgre(0.25); assert.equal(target.position.x, 0.75);
    }
  }
});

test('instance clock hooks retain native extension results and source long/negative remainders', () => {
  const native = THREE.AnimationAction.prototype._updateTime;
  for (const [duration, loop, repetitions, step, stored, sampled] of [
    [1, THREE.LoopRepeat, 2, 1.25, 0.25, 0.25],
    [1, THREE.LoopPingPong, Infinity, 1.25, 0.25, 0.75],
    [0, THREE.LoopOnce, Infinity, 0.1, 0, 0]
  ]) {
    const mixer = new THREE.AnimationMixer(new THREE.Group()), action = mixer.clipAction(new THREE.AnimationClip('clock', duration, []));
    action.setLoop(loop, repetitions); action.clampWhenFinished = true; installActionClock(action);
    assert.equal(action._updateTime(step), sampled); assert.equal(action.time, stored);
  }
  const duration = Math.fround(0.3), mixer = new THREE.AnimationMixer(new THREE.Group()), action = mixer.clipAction(new THREE.AnimationClip('large', duration, []));
  installActionClock(action);
  for (const step of [3e38, -3e38]) {
    action.reset();
    let expected = Math.fround(Math.fround(step) % duration); if (expected < 0) expected = Math.fround(expected + duration);
    assert.equal(action._updateTime(step), expected); assert.equal(action.time, expected);
  }
  action.time = 3e38; const before = action.time;
  assert.throws(() => action._updateTime(3e38), { code: 'E_RANGE' }); assert.equal(action.time, before);
  action.time = duration; assert.equal(action._updateTime(1e-10), duration); assert.equal(action.time, duration, 'source setter skips wrapping when rounded position does not change');
  assert.equal(THREE.AnimationAction.prototype._updateTime, native);
});

test('owned XML node clocks round increments and sums before looping with independent native actions', async () => {
  for (const dialect of ['ogremax', 'dotscene', 'model']) for (const strict of [false, true]) for (const loop of [false, true]) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect === 'model' ? 'ogremax' : dialect; loader.strict = strict;
    const body = `<animations><animation name="clock" length="1" interpolationMode="linear" enable="true" loop="${loop}"><keyframe time="0"><position x="0"/></keyframe><keyframe time="1"><position x="1"/></keyframe></animation></animations>`;
    const source = dialect === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`;
    for (const scene of [loader.parse(source)[dialect === 'model' ? 'model' : 'scene'], await loader.parseAsync(source)]) {
      const action = scene.userData.ogreAnimationActions.get(scene.animations[0].uuid), target = dialect === 'model' ? scene : scene.getObjectByName('target');
      let expected = 0;
      for (let i = 0; i < 10; i++) {
        expected = Math.fround(expected + Math.fround(0.1));
        expected = loop ? Math.fround(expected % 1) : Math.min(1, expected);
        scene.userData.updateOgre(0.1); assert.equal(action.time, expected); assert.ok(Math.abs(target.position.x - expected) < 1e-7);
      }
      action.reset().play(); action.setEffectiveTimeScale(-1); scene.userData.updateOgre(0.1);
      assert.equal(action.time, loop ? Math.fround(1 - Math.fround(0.1)) : 0);
      action.reset().play(); action.setEffectiveTimeScale(1); action.paused = true; action.time = 0.3;
      scene.userData.updateOgre(0); assert.equal(action.time, Math.fround(0.3));
    }
  }
});

test('clock failures restore poses, mixer time and XML action time/state before retry', () => {
  const scene = new OgreMaxLoader().parse('<scene><nodes><node name="target"><animations><animation name="a" length="1" enable="true" interpolationMode="linear"><keyframe time="0"><position x="0"/></keyframe><keyframe time="1"><position x="1"/></keyframe></animation><animation name="b" length="1" enable="true" interpolationMode="linear"><keyframe time="0"/></animation></animations></node></nodes></scene>').scene;
  const actions = Array.from(scene.userData.ogreAnimationActions.values()), target = scene.getObjectByName('target'), mixer = scene.userData.ogreAnimationMixer;
  for (const invalid of [NaN, Infinity, 1e100]) {
    actions[1].time = invalid; target.position.x = 7;
    const previous = actions.map(action => [action.time, action.paused, action.enabled, action._loopCount]); const clock = mixer.time;
    assert.throws(() => scene.userData.updateOgre(0.1), { code: 'E_RANGE' });
    assert.equal(target.position.x, 7); assert.equal(mixer.time, clock);
    assert.deepEqual(actions.map(action => [action.time, action.paused, action.enabled, action._loopCount]), previous);
  }
  actions[1].time = 0; scene.userData.updateOgre(0.1); assert.equal(actions[0].time, Math.fround(0.1));
  const before = actions.map(action => action.time); assert.throws(() => scene.userData.updateOgre(1e100), { code: 'E_RANGE' }); assert.deepEqual(actions.map(action => action.time), before);
});
