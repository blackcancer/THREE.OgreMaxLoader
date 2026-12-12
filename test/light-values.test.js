import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { light } from '../src/scene.js';
import { readLightValues } from '../src/light-values.js';
import { context, xml, transport } from './helpers.js';

test('light numeric semantics fail before resources in both policies, dialects and lighting modes with corrected retry', async t => {
  const requests = transport(t, {});
  const invalid = [
    '<light type="unknown"/>', '<light power="bad"/>', '<light power="1e39"/>', '<light power="-1"/>', '<light power="1" powerScale="2"/>',
    '<light visible="yes"/>', '<light castShadows="1"/>', '<light receiveShadows=""/>', '<light queryFlags="4294967296"/>',
    '<light visibilityFlags="-1"/>', '<light renderQueue="main+999"/>', '<light renderingDistance="-1"/>',
    '<light><colourDiffuse r="bad"/></light>', '<light><colourSpecular r="1e39"/></light>', '<light power="1e30"><colourDiffuse r="1e30"/></light>',
    '<light><lightAttenuation range="-1"/></light>', '<light><lightAttenuation linear="bad"/></light>', '<light><lightAttenuation quadric="1" quadratic="2"/></light>',
    '<light><normal/></light>', '<light type="spot"><lightRange inner="4" outer="1"/></light>', '<light type="spot"><lightRange falloff="1e39"/></light>',
    '<light type="rect"><lightSourceSize width="0"/></light>', '<light type="rect"><lightSourceSize height="1e39"/></light>', '<light type="rect"><normal/></light>'
  ];
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const mode of ['ogre', 'three']) for (const body of invalid) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.lightingMode = mode;
    let mounts = 0; loader.adapters.resourceLocation = () => { mounts++; return new Map(); };
    const source = `<scene>${body}<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="unused" camera="absent"/></renderTextures></scene>`;
    const document = xml(source).ownerDocument, before = document.toString();
    assert.throws(() => loader.parse(document), { name: 'OgreMaxError' });
    await assert.rejects(loader.parseAsync(document), { name: 'OgreMaxError' });
    assert.equal(mounts, 0); assert.equal(requests.length, 0); assert.equal(document.toString(), before);
    const corrected = await loader.parseAsync('<scene><light name="fixed" type="spot"/></scene>'); assert.equal(corrected.getObjectByName('fixed').userData.ogreSpotFalloff, 2);
  }
});

test('pure light values own their data, retain empty-token inheritance and explicit zero range on every native light family', () => {
  for (const type of ['point', 'directional', 'spot', 'rect']) {
    const node = xml(`<light type="${type}"><colourDiffuse r="0.5"/><normal z="-2"/><lightAttenuation range="2" linear="0.25" quadratic="0.5"/><lightAttenuation range="0" constant="" linear="" quadric="" quadratic=""/><lightRange outer="1" inner="0.25" falloff="0"/><lightRange outer="" inner="" falloff=""/></light>`), original = node.toString();
    const first = readLightValues(node), second = readLightValues(node);
    assert.deepEqual(first.attenuation, { range: 0, constant: 1, linear: 0.25, quadric: 0.5 });
    assert.notEqual(first.attenuation, second.attenuation); assert.notEqual(first.direction, second.direction); assert.notEqual(first.diffuse, second.diffuse);
    first.diffuse[0] = 3; first.direction.z = -3; first.attenuation.range = 3;
    assert.equal(second.diffuse[0], 0.5); assert.equal(second.direction.z, -2); assert.equal(second.attenuation.range, 0); assert.equal(node.toString(), original);
    const native = light(node, context()); assert.equal(Object.hasOwn(native, 'distance'), true); assert.equal(native.distance, 0);
    const noRange = light(xml(`<light type="${type}"/>`), context()); assert.equal(Object.hasOwn(noRange, 'distance'), ['point', 'spot'].includes(type));
    if (type === 'spot') { assert.equal(second.outer, 1); assert.equal(second.inner, 0.25); assert.equal(second.falloff, 0); }
    const dot = readLightValues(node, 'dotscene'); assert.equal(dot.distance, 2); assert.equal(dot.attenuation.range, 2);
  }
});

test('rectangle normals normalize without squared-length overflow or underflow and scalar limits reject before LTC initialization', () => {
  for (const magnitude of [1e-320, 1e308]) {
    const source = xml(`<light type="rect"><normal x="${magnitude}" z="${-magnitude}"/></light>`), before = source.toString();
    const result = light(source, context());
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(result.quaternion);
    assert.ok(direction.distanceTo(new THREE.Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2)) < 1e-4);
    assert.equal(source.toString(), before);
  }
  for (const source of ['<light power="1e39"/>', '<light type="rect"><lightSourceSize width="1e-320"/></light>', '<light type="rect"><lightSourceSize height="1e39"/></light>']) assert.throws(() => light(xml(source)), { code: 'E_FORMAT' });
});
