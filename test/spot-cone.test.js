import test from 'node:test';
import assert from 'node:assert/strict';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { light } from '../src/scene.js';
import { readLightValues } from '../src/light-values.js';
import { context, xml, transport } from './helpers.js';

test('model spot constructor retains inverted 40/30 degree defaults and falloff one while scenes and DotScene retain their defaults', async () => {
  for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode;
    const model = async ? await loader.parseAsync('<model><light name="spot" type="spot"/></model>') : loader.parse('<model><light name="spot" type="spot"/></model>').model;
    const spot = model.getObjectByName('spot');
    assert.ok(Math.abs(spot.angle - Math.PI / 12) < 1e-12); assert.ok(Math.abs(spot.penumbra + 1 / 3) < 1e-12); assert.equal(spot.userData.ogreSpotFalloff, 1);
    const clone = spot.clone(); assert.equal(clone.angle, spot.angle); assert.equal(clone.penumbra, spot.penumbra); assert.equal(clone.userData.ogreSpotFalloff, 1);
  }
  const defaults = readLightValues(xml('<light type="spot"/>'), 'dotscene', 'model'); assert.equal(defaults.falloff, 2); assert.ok(defaults.inner < defaults.outer);
});

test('source inverted cones are valid in scenes and models with repeated/empty updates and remain owned without DOM mutation', () => {
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) {
    const node = xml('<light type="spot"><lightRange inner="1" outer="0.5" falloff="0.5"/><lightRange inner="" outer="0.25" falloff=""/></light>'), original = node.toString();
    const values = readLightValues(node, dialect, reader); assert.equal(values.inner, 1); assert.equal(values.outer, dialect === 'dotscene' ? 0.5 : 0.25); assert.equal(values.falloff, 0.5);
    const spot = light(node, { ...context(), sceneDialect: dialect }, false, reader); assert.equal(spot.penumbra, 1 - values.inner / values.outer); assert.equal(node.toString(), original);
  }
  const inherited = readLightValues(xml('<light type="spot"><lightRange falloff=""/></light>'), 'ogremax', 'model'); assert.equal(inherited.falloff, 1); assert.ok(inherited.inner > inherited.outer);
});

test('invalid source cone scalars still reject before resources and corrected inverted cones retry under all public policies', async t => {
  const requests = transport(t, {});
  for (const strict of [false, true]) for (const inner of ['-1', '4', '1e39', 'NaN', '1oops']) {
    const loader = new OgreMaxLoader(); loader.strict = strict; let mounts = 0; loader.adapters.resourceLocation = () => { mounts++; return new Map(); };
    const source = `<scene><light type="spot"><lightRange inner="${inner}" outer="0.5"/></light><resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations></scene>`;
    assert.throws(() => loader.parse(source), { code: 'E_FORMAT' }); await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' }); assert.equal(mounts, 0); assert.equal(requests.length, 0);
    const corrected = await loader.parseAsync('<scene><light name="fixed" type="spot"><lightRange inner="1" outer="0.5"/></light></scene>'); assert.equal(corrected.getObjectByName('fixed').penumbra, -1);
  }
});
