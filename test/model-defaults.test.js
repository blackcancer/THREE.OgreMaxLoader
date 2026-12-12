import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { camera, light } from '../src/scene.js';
import { readLightValues } from '../src/light-values.js';
import { context, xml, transport } from './helpers.js';

test('model camera creation applies omitted default direction after rotations, while scene cameras and explicit zero retain rotation', async () => {
  for (const strict of [false, true]) for (const type of ['perspective', 'orthographic']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const definition = `<camera name="view" type="${type}"><clipping near="0.1" far="20"/><rotation axisX="0" axisY="1" angle="0.7"/></camera>`;
    const parse = async text => async ? await loader.parseAsync(text) : Object.values(loader.parse(text))[0];
    const model = await parse(`<model>${definition}</model>`), scene = await parse(`<scene>${definition}</scene>`);
    assert.ok(model.getObjectByName('view').quaternion.equals(new THREE.Quaternion())); assert.ok(!scene.getObjectByName('view').quaternion.equals(new THREE.Quaternion()));
    const zero = await parse(`<model>${definition.replace('</camera>', '<normal/></camera>')}</model>`);
    assert.ok(zero.getObjectByName('view').quaternion.equals(scene.getObjectByName('view').quaternion));
    const clone = model.clone(); assert.ok(clone.getObjectByName('view').quaternion.equals(new THREE.Quaternion()));
  }
});

test('model light source defaults differ from scenes and explicit normals/shadow flags retain precedence without context leakage', async t => {
  const requests = transport(t, { 'child.model': '<model><light name="inner" type="directional"/></model>' });
  for (const type of ['point', 'directional', 'spot']) for (const mode of ['ogre', 'three']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(); loader.lightingMode = mode;
    const read = async text => async ? await loader.parseAsync(text) : Object.values(loader.parse(text))[0];
    const model = await read(`<model><light name="lamp" type="${type}"/></model>`), scene = await read(`<scene><light name="lamp" type="${type}"/></scene>`);
    const key = type === 'point' ? 'ogrePointDirection' : 'ogreLightDirection';
    assert.deepEqual(model.getObjectByName('lamp').userData[key], [0, 0, 1]); assert.equal(model.getObjectByName('lamp').castShadow, false);
    assert.deepEqual(scene.getObjectByName('lamp').userData[key], [0, 0, -1]); assert.equal(scene.getObjectByName('lamp').castShadow, true);
    const explicit = await read(`<model><light name="lamp" type="${type}" castShadows="true"><normal z="-2"/></light></model>`);
    assert.deepEqual(explicit.getObjectByName('lamp').userData[key], [0, 0, -2]); assert.equal(explicit.getObjectByName('lamp').castShadow, true);
  }
  const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene';
  const graph = await loader.parseAsync('<scene><nodes><node modelName="child.model"/></nodes><light name="outer" type="directional"/></scene>');
  assert.deepEqual(graph.getObjectByName('inner').userData.ogreLightDirection, [0, 0, 1]);
  assert.deepEqual(graph.getObjectByName('outer').userData.ogreLightDirection, [0, 0, -1]); assert.equal(graph.getObjectByName('outer').castShadow, true);
  assert.equal(requests.length, 1);
});

test('direct model readers validate source markers and preserve explicit/dialect defaults and DOM ownership', () => {
  const node = xml('<light/>'), before = node.toString();
  assert.deepEqual(readLightValues(node, 'ogremax', 'model').direction.toArray(), [0, 0, 1]); assert.equal(node.toString(), before);
  assert.deepEqual(readLightValues(node, 'dotscene', 'model').direction.toArray(), [0, 0, -1]);
  assert.throws(() => readLightValues(node, 'ogremax', 'invalid'), { code: 'E_FORMAT' });
  assert.deepEqual(light(node, undefined, false, 'model').userData.ogrePointDirection, [0, 0, 1]);
  assert.equal(light(xml('<light type="rect"/>'), context(), false, 'model').castShadow, false);
  const rotated = xml('<camera><rotation axisX="0" axisY="1" angle="0.7"/></camera>');
  assert.ok(!camera(rotated, 'dotscene', context(), 'model').quaternion.equals(new THREE.Quaternion()));
});

test('model preflight forces OgreMax repeated numeric selection before material dependencies even under a DotScene loader', async t => {
  const requests = transport(t, {});
  for (const strict of [false, true]) for (const content of [
    '<light><colourDiffuse r="1"/><colourDiffuse r="1e39"/></light>',
    '<light type="spot"><lightRange inner="0.1" outer="1"/><lightRange outer="0"/></light>'
  ]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = 'dotscene';
    const node = xml(`<model>${content}<entity meshFile="missing.mesh" materialFile="missingMaterial"/></model>`), original = node.toString();
    assert.throws(() => loader.parse(node.ownerDocument), { code: 'E_FORMAT' });
    await assert.rejects(loader.parseAsync(node.ownerDocument, 'source.model'), { code: 'E_FORMAT' });
    assert.equal(requests.length, 0); assert.equal(node.toString(), original);
    const fixed = await loader.parseAsync('<model><light name="fixed"/></model>'); assert.deepEqual(fixed.getObjectByName('fixed').userData.ogrePointDirection, [0, 0, 1]);
  }
});
