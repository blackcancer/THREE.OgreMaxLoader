import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { meshXML } from './helpers.js';

test('public XML animation clocks use source Float32 for TRS collisions and every clip length', async () => {
  for (const kind of ['ogremax', 'dotscene', 'model', 'skeleton', 'pose', 'morph']) for (const strict of [false, true]) for (const reverse of [false, true]) for (const duration of [1 + 2 ** -25, 0.3, 1e-100]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
    const rows = [[1 + 2 ** -25, 2], [1, 1]]; if (reverse) rows.reverse();
    const keys = rows.map(([time, value]) => `<keyframe time="${time}">${kind === 'pose' ? `<poseref poseindex="0" influence="${value}"/>` : kind === 'morph' ? [[0, 0], [1, 0], [0, 1]].map(([x, y]) => `<position x="${x + value}" y="${y}" z="0"/>`).join('') : `<${kind === 'skeleton' ? 'translate' : 'position'} x="${value}"/>`}</keyframe>`).join('');
    const tracked = ['skeleton', 'pose', 'morph'].includes(kind);
    const animation = `<animation name="clock" length="${duration}"${tracked ? '' : ' enable="true" interpolationMode="linear"'}>${tracked ? `<tracks><track ${kind === 'skeleton' ? 'bone="target"' : `target="submesh" type="${kind}"`}><keyframes>${keys}</keyframes></track></tracks>` : keys}</animation>`;
    const animations = `<animations>${animation}</animations>`;
    const source = kind === 'skeleton' ? `<skeleton><bones><bone id="0" name="target"><position x="0"/></bone></bones>${animations}</skeleton>`
      : kind === 'pose' || kind === 'morph' ? meshXML(`${kind === 'pose' ? '<poses><pose target="submesh"><poseoffset index="0" x="1" y="0" z="0"/></pose></poses>' : ''}${animations}`)
      : kind === 'model' ? `<model>${animations}</model>` : `<scene><nodes><node name="target">${animations}</node></nodes></scene>`;
    const resultKey = kind === 'skeleton' ? 'skeleton' : kind === 'pose' || kind === 'morph' ? 'mesh' : kind === 'model' ? 'model' : 'scene';
    for (const data of [loader.parse(source)[resultKey], await loader.parseAsync(source)]) {
      const root = kind === 'skeleton' ? new THREE.Group() : data;
      if (kind === 'skeleton') { root.add(...data.roots); root.animations = data.animations; }
      const clip = root.animations[0]; assert.equal(clip.duration, Math.fround(duration));
      assert.deepEqual(Array.from(clip.tracks[0].times), [1, 1]); assert.ok(clip.tracks[0].times instanceof Float32Array);
      const mixer = tracked ? new THREE.AnimationMixer(root) : root.userData.ogreAnimationMixer;
      const action = tracked ? mixer.clipAction(clip).play() : root.userData.ogreAnimationActions.get(clip.uuid); action.paused = true;
      for (const time of [0, clip.duration, 0]) {
        action.time = time;
        if (tracked) mixer.update(0); else root.userData.updateOgre(0);
        const target = kind === 'model' ? root : kind === 'pose' || kind === 'morph' ? root.getObjectByProperty('isMesh', true) : root.getObjectByName('target');
        const x = target.isMesh ? target.getVertexPosition(0, new THREE.Vector3()).x : target.position.x;
        assert.equal(x, reverse ? 1 : 2);
      }
      assert.deepEqual(loader.diagnostics, []);
    }
    for (const [before, after, code] of [[`length="${duration}"`, 'length="1e100"', 'E_RANGE'], [`length="${duration}"`, 'length="-1e-100"', 'E_FORMAT'], ['time="1"', 'time="1e100"', 'E_RANGE']]) {
      const invalid = source.replace(before, after);
      assert.throws(() => loader.parse(invalid), { code }); await assert.rejects(loader.parseAsync(invalid), { code });
    }
    assert.equal((await loader.parseAsync(source)).animations.length, 1);
  }
});
