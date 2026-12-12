import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { skeleton } from '../src/skeleton.js';
import { skeletonBlender } from '../src/skeleton-blend.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { xml, skeletonXML, meshXML, submesh, weights, bone, transport } from './helpers.js';

test('public bound skeleton clocks wrap local and linked animation times before skinning and attachment updates', async t => {
  const files = {}; transport(t, files);
  for (const mode of ['average', 'cumulative']) for (const strict of [false, true]) for (const duration of [0, 1]) for (const linked of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const animation = `<animations><animation name="clock" length="${duration}"><tracks><track bone="${linked ? 'source' : 'root'}"><keyframes><keyframe time="0"><translate x="0"/></keyframe><keyframe time="1"><translate x="2"/></keyframe><keyframe time="2"><translate x="4"/></keyframe></keyframes></track></tracks></animation></animations>`;
    Object.assign(files, {
      'clock.mesh.xml': meshXML('<skeletonlink name="clock.skeleton"/>', submesh(weights)),
      'clock.skeleton.xml': skeletonXML(linked ? '<animationlinks><animationlink skeletonName="source.skeleton" scale="2"/></animationlinks>' : animation).replace('<skeleton>', `<skeleton blendmode="${mode}">`),
      'source.skeleton.xml': skeletonXML(animation, bone(0, 'source'))
    });
    const scene = await loader.parseAsync('<scene><nodes><node><entity meshFile="clock.mesh"><boneAttachments><boneAttachment bone="root"><plane name="attached" width="0.1" height="0.1"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
    let apply; scene.traverse(object => { if (object.userData.applyOgreSkeletonAnimations) apply = object.userData.applyOgreSkeletonAnimations; });
    const mesh = scene.getObjectByProperty('isSkinnedMesh', true), target = scene.getObjectByName('root'), attached = scene.getObjectByName('attached');
    const point = new THREE.Vector3();
    for (const [time, expected] of [[0.5, 1], [1, 2], [1.5, duration ? 1 : 3], [2, duration ? 0 : 4], [16777216.25, duration ? 0 : 4], [0.5, 1]]) {
      apply([{ name: 'clock', time, weight: 0.5 }]);
      const value = expected * (linked ? 2 : 1) * 0.5;
      scene.updateMatrixWorld(true); mesh.skeleton.update(); mesh.getVertexPosition(0, point);
      assert.equal(target.position.x, value); assert.equal(point.x, value); assert.equal(attached.getWorldPosition(point).x, value);
    }
    target.position.x = 7;
    assert.throws(() => apply([{ name: 'clock', time: 1e100, weight: 0 }]), { code: 'E_RANGE' }); assert.equal(target.position.x, 7);
    apply([{ name: 'clock', time: 1.5, weight: 1 }]); assert.equal(target.position.x, (duration ? 1 : 3) * (linked ? 2 : 1));
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('explicit skeleton samples source Float32 wrapped times atomically without changing caller states', () => {
  for (const mode of ['average', 'cumulative']) for (const duration of [0, 1]) {
    const keys = '<keyframe time="0"><translate x="0"/></keyframe><keyframe time="1"><translate x="2"/></keyframe><keyframe time="2"><translate x="4"/></keyframe>';
    const data = skeleton(xml(skeletonXML(`<animations><animation name="clock" length="${duration}"><tracks><track bone="root"><keyframes>${keys}</keyframes></track></tracks></animation></animations>`).replace('<skeleton>', `<skeleton blendmode="${mode}">`)));
    const apply = skeletonBlender(data), bone = data.skeleton.bones[0];
    for (const [time, positive, zero] of [[0, 0, 0], [0.5, 1, 1], [1, 2, 2], [1.5, 1, 3], [2, 0, 4], [16777216.25, 0, 4], [1 + 2 ** -25, 2, 2], [0.5, 1, 1]]) {
      const state = Object.freeze({ name: 'clock', time, weight: 1 });
      apply(Object.freeze([state])); assert.equal(bone.position.x, duration ? positive : zero); assert.equal(state.time, time);
    }
    bone.position.set(7, 8, 9);
    for (const states of [[{ name: 'clock', time: 1e100, weight: 1 }], [{ name: 'clock', time: 0.5, weight: 1 }, { name: 'clock', time: 1e100, weight: 0 }]]) {
      assert.throws(() => apply(states), { code: 'E_RANGE' }); assert.deepEqual(bone.position.toArray(), [7, 8, 9]);
    }
    apply([{ name: 'clock', time: 1.5, weight: 0.5 }]); assert.equal(bone.position.x, duration ? 0.5 : 1.5);
  }
});

test('XML average/cumulative states add offsets and multiply weighted scales and rotations', () => {
  const animation = name => `<animation name="${name}" length="1" rotationInterpolationMode="spherical"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="2"/><scale x="3"/><rotate angle="1"><axis z="1"/></rotate></keyframe></keyframes></track></tracks></animation>`;
  for (const mode of ['average', 'cumulative']) {
    const data = skeleton(xml(skeletonXML(`<animations>${animation('a')}${animation('b')}</animations>`).replace('<skeleton>', `<skeleton blendmode="${mode}">`)));
    const apply = skeletonBlender(data), bone = data.skeleton.bones[0];
    apply([{ name: 'a', time: 0, weight: 1 }, { name: 'b', time: 0, weight: 1 }]);
    assert.equal(bone.position.x, mode === 'average' ? 2 : 4);
    assert.equal(bone.scale.x, mode === 'average' ? 4 : 9);
    assert.ok(Math.abs(bone.quaternion.angleTo(new THREE.Quaternion()) - (mode === 'average' ? 1 : 2)) < 1e-6);
    apply([]); assert.equal(bone.position.x, 0);
    apply([{ name: 'a', time: 0, weight: 0 }]);
    for (const state of [[{ name: 'missing' }], [{ name: 'a', time: -1, weight: 1 }], [{ name: 'a', time: 0, weight: -1 }]]) assert.throws(() => apply(state));
    assert.throws(() => apply(null));
    assert.throws(() => apply([{ name: 'a', time: 0, weight: 1e308 }, { name: 'b', time: 0, weight: 1e308 }]));
    delete data.animations[0].ogreInterpolation;
    apply([{ name: 'a', time: 0.5, weight: 0.5 }]);
    const track = data.animations[0].tracks[0], original = track.name;
    track.name = 'missing.position'; assert.throws(() => apply([{ name: 'a', time: 0, weight: 1 }]));
    track.name = original.replace('.position', '.typo'); assert.throws(() => apply([{ name: 'a', time: 0, weight: 1 }]));
  }
  const data = skeleton(xml(skeletonXML()));
  data.skeleton.bones[0].scale.x = 0;
  data.animations.push(new THREE.AnimationClip('zero', 1, [new THREE.VectorKeyframeTrack(`${data.skeleton.bones[0].uuid}.scale`, [0], [0, 1, 1])]));
  skeletonBlender(data)([{ name: 'zero', time: 0, weight: 1 }]);
  assert.equal(data.skeleton.bones[0].scale.x, 0);
});

test('skeleton evaluation commits all bones only after successful validation', () => {
  const data = skeleton(xml(skeletonXML()));
  data.blendmode = 'cumulative';
  const bone = data.skeleton.bones[0];
  const track = new THREE.VectorKeyframeTrack(`${bone.uuid}.position`, [0], [2, 0, 0]);
  data.animations.push(new THREE.AnimationClip('move', 1, [track]));
  const apply = skeletonBlender(data);
  bone.position.set(7, 8, 9);
  bone.scale.set(2, 3, 4);
  bone.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
  const before = [bone.position.toArray(), bone.quaternion.toArray(), bone.scale.toArray()];
  const unchanged = () => assert.deepEqual([bone.position.toArray(), bone.quaternion.toArray(), bone.scale.toArray()], before);
  for (const state of [null, undefined, 'move', 42]) {
    assert.throws(() => apply([state]), /Invalid skeleton animation state/);
    unchanged();
  }
  for (const weight of [1e308, 1e39]) {
    assert.throws(() => apply([{ name: 'move', time: 0, weight }]), /transform overflow/);
    unchanged();
  }
  const invalid = track.clone();
  data.animations[0].tracks.push(invalid);
  for (const name of ['missing.position', `${bone.uuid}.typo`]) {
    invalid.name = name;
    assert.throws(() => apply([{ name: 'move', time: 0, weight: 1 }]));
    unchanged();
  }
  data.animations[0].tracks.pop();
  apply([{ name: 'move', time: 0, weight: 1 }]);
  assert.deepEqual(bone.position.toArray(), [2, 0, 0]);
});
