import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { meshXML } from './helpers.js';

test('mesh pose/morph times round before stable insertion so collided keys retain XML identity', async () => {
  for (const type of ['pose', 'morph']) for (const reverse of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const rows = [[1 + 2 ** -25, 2], [1, 1]]; if (reverse) rows.reverse();
    const keys = rows.map(([time, value]) => `<keyframe time="${time}">${type === 'pose' ? `<poseref poseindex="0" influence="${value}"/>` : [[0, 0], [1, 0], [0, 1]].map(([x, y]) => `<position x="${x + value}" y="${y}" z="0"/>`).join('')}</keyframe>`).join('');
    const source = meshXML(`${type === 'pose' ? '<poses><pose target="submesh"><poseoffset index="0" x="1" y="0" z="0"/></pose></poses>' : ''}<animations><animation name="rounded" length="1"><tracks><track target="submesh" type="${type}"><keyframes>${keys}</keyframes></track></tracks></animation></animations>`);
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      const clip = root.animations[0], object = root.getObjectByProperty('isMesh', true), mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip).play(); action.paused = true;
      assert.deepEqual(Array.from(clip.tracks[0].times), [1, 1]);
      const vertex = new THREE.Vector3();
      for (const time of [0, 1, 0, 1]) { action.time = time; mixer.update(0); object.getVertexPosition(0, vertex); assert.equal(vertex.x, reverse ? 1 : 2); }
    }
  }
});

test('mesh pose/morph signed repeated keys preserve native motion, source ordering, base sampling and failure recovery', async () => {
  const rows = [[1, 1], [-1, -1], [0.5, 0.5], [0, 0], [0.5, 1.5], [2, 2]];
  const poses = `<poses><pose target="submesh">${[0, 1, 2].map(index => `<poseoffset index="${index}" x="1" y="0" z="0"/>`).join('')}</pose></poses>`;
  for (const type of ['pose', 'morph']) for (const strict of [false, true]) for (const reverse of [false, true]) for (const baseTime of [undefined, 0.5, -0.5]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const keys = (reverse ? rows.slice().reverse() : rows).map(([time, value]) => `<keyframe time="${time}">${type === 'pose'
      ? `<poseref poseindex="0" influence="${value}"/>`
      : [[0, 0], [1, 0], [0, 1]].map(([x, y]) => `<position x="${x + value}" y="${y}" z="0"/>`).join('')}</keyframe>`).join('');
    const source = meshXML(`${type === 'pose' ? poses : ''}<animations><animation name="ordered" length="1">${baseTime !== undefined ? `<baseinfo basekeyframetime="${baseTime}"/>` : ''}<tracks><track target="submesh" type="${type}"><keyframes>${keys}</keyframes></track></tracks></animation></animations>`);
    const document = new DOMParser().parseFromString(source, 'application/xml'), before = document.toString();
    for (const root of [loader.parse(document).mesh, await loader.parseAsync(document)]) {
      assert.equal(document.toString(), before);
      const object = root.getObjectByProperty('isMesh', true), clip = root.animations[0], mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip).play(); action.paused = true;
      assert.equal(clip.duration, 1); assert.deepEqual(Array.from(clip.tracks[0].times), [-1, 0, 0.5, 0.5, 1, 2]);
      const offset = type === 'pose' && baseTime !== undefined ? (baseTime < 0 ? -0.5 : reverse ? 1.5 : 0.5) : 0;
      const vertex = new THREE.Vector3();
      for (const [time, expected] of [[-0.5, -0.5], [0, 0], [0.5, reverse ? 1.5 : 0.5], [0.75, reverse ? 0.75 : 1.25], [1, 1], [0.5, reverse ? 1.5 : 0.5]]) {
        action.time = time; mixer.update(0); object.getVertexPosition(0, vertex);
        assert.ok(Math.abs(vertex.x - (expected - offset)) < 1e-6, `${type}: ${time}: ${vertex.x}`);
      }
      const copied = clip.clone(); assert.notEqual(copied.tracks[0].times, clip.tracks[0].times);
      assert.deepEqual(Array.from(copied.tracks[0].createInterpolant().evaluate(0.5)), Array.from(clip.tracks[0].createInterpolant().evaluate(0.5)));
      assert.deepEqual(loader.diagnostics, []);
    }
    for (const [token, code] of [['bad', 'E_FORMAT'], ['NaN', 'E_FORMAT'], ['Infinity', 'E_FORMAT'], ['1e100', 'E_RANGE']]) {
      const invalid = source.replace('time="0.5"', `time="${token}"`);
      assert.throws(() => loader.parse(invalid), { code });
      await assert.rejects(loader.parseAsync(invalid), { code });
    }
    assert.equal((await loader.parseAsync(source)).animations.length, 1);
  }
});
