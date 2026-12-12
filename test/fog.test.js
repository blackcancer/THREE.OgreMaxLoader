import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml } from './helpers.js';
import { fog, applyFog } from '../src/fog.js';

test('repeated OgreMax fog blocks inherit numeric values and colour but reset mode', () => {
  const first = xml('<fog mode="exp" expDensity="0.02" linearStart="0.2" linearEnd="0.8"><colourDiffuse r="1"/></fog>');
  const linear = fog([first, xml('<fog mode="linear" linearEnd="0.9"><colourDiffuse b="1"/></fog>')], 100);
  assert.equal(linear.ogreMode, 'linear');
  assert.equal(linear.near, 20); assert.equal(linear.far, 90);
  assert.deepEqual(linear.color.toArray(), [0, 0, 1]);
  const inherited = fog([first, xml('<fog mode="exp2"/>')]);
  assert.equal(inherited.density, 0.02);
  assert.deepEqual(inherited.color.toArray(), [1, 0, 0]);
  assert.equal(fog([first, xml('<fog/>')]), null, 'missing mode resets the final effect to none');
  assert.equal(fog([]), null);
  const finalRange = fog([xml('<fog mode="linear" linearStart="2"/>'), xml('<fog mode="linear" linearEnd="3"/>')]);
  assert.equal(finalRange.near, 2); assert.equal(finalRange.far, 3);
  for (const firstBad of ['<fog mode="typo"/>', '<fog mode="linear" expDensity="-1"/>', '<fog mode="linear"><colourDiffuse b="oops"/></fog>']) {
    assert.throws(() => fog([xml(firstBad), xml('<fog mode="linear"/>')]));
  }
});

test('OGRE fog modes install exact equations without mutating shared application materials', () => {
  for (const scale of [0, -1, Infinity]) assert.throws(() => fog(xml('<fog mode="linear"/>'), scale));
  assert.throws(() => fog(xml('<fog mode="linear" linearEnd="1e308"/>'), 100));
  for (const units of [0, -1, Infinity]) assert.throws(() => fog(xml('<fog mode="exp"/>'), 1, units));
  assert.throws(() => fog(xml('<fog mode="exp" expDensity="1e308"/>'), 1, 100));
  const equations = { linear: 'clamp(', exp: 'exp(-fogDensity * vFogDepth)', exp2: 'exp(-fogDensity * fogDensity' };
  for (const mode of Object.keys(equations)) {
    const scene = new THREE.Scene(); scene.fog = fog(xml(`<fog mode="${mode}" linearStart="2" linearEnd="10" expDensity="0.2"/>`));
    const source = new THREE.MeshBasicMaterial(); let calls = 0;
    source.onBeforeCompile = () => calls++;
    const a = new THREE.Mesh(new THREE.PlaneGeometry(), source), b = new THREE.Mesh(a.geometry, [source]);
    scene.add(a, b); applyFog(scene);
    assert.notEqual(a.material, source); assert.equal(a.material, b.material[0]);
    const shader = { fragmentShader: '#include <fog_fragment>' };
    a.material.onBeforeCompile(shader, null);
    assert.equal(calls, 1); assert.ok(shader.fragmentShader.includes(equations[mode]));
    assert.ok(a.material.customProgramCacheKey().endsWith(`ogre-fog:${mode}`));
    const first = a.material; applyFog(scene); assert.equal(a.material, first);
    assert.equal(source.userData.ogreFogMode, undefined);
  }
  const scene = new THREE.Scene(); applyFog(scene);
  assert.equal(fog(undefined), null);
  assert.equal(fog(xml('<fog mode="none"/>')), null);
  assert.equal(fog(xml('<fog mode="exp" expDensity="0"/>')).density, 0);
  assert.deepEqual(fog(xml('<fog mode="linear"><colourDiffuse b="1"/></fog>')).color.toArray(), [0, 0, 1]);
  assert.deepEqual(fog(xml('<fog mode="linear"/>')).color.toArray(), [1, 1, 1]);
  for (const attributes of ['mode="typo"', 'mode="exp" expDensity="-1"', 'mode="linear" linearStart="2" linearEnd="2"', 'mode="linear" linearStart="-1"']) assert.throws(() => fog(xml(`<fog ${attributes}/>`)));
});
