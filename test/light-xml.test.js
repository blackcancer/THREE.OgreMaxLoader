import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { light as xmlLight } from '../src/scene.js';
import { lightVocabulary, validateLightXML, validateLights } from '../src/light-xml.js';
import { context, xml, transport } from './helpers.js';

test('all light and transform XML owners diagnose each typo once, preserving source and independent application-data validation', async t => {
  const requests = transport(t, {});
  for (const tag of Object.keys(lightVocabulary)) for (const spelling of ['attribute', 'child']) {
    const error = spelling === 'attribute' ? ' typo="1"' : '', body = spelling === 'child' ? '<constructor/>' : '';
    let source = `<${tag}${error}>${body}</${tag}>`;
    if (['axis', 'angle'].includes(tag)) source = `<rotation>${source}</rotation>`;
    if (tag !== 'light') source = `<light>${source}</light>`;
    // A valid axis/angle representation is unnecessary: strict spelling fails first.
    const node = xml(source), snapshot = node.toString();
    assert.throws(() => validateLightXML(node, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
    assert.equal(node.toString(), snapshot);
    if (tag === 'normal') source = source.replace('<normal', '<normal z="-1"');
    if (tag === 'lightRange') source = source.replace('<light>', '<light type="spot">');
    const loader = new OgreMaxLoader(); const scene = `<scene><nodes><node>${source}</node></nodes></scene>`;
    for (const operation of [() => loader.parse(scene), () => loader.parseAsync(scene)]) {
      await operation(); assert.deepEqual(loader.diagnostics.map(record => record.path), [`${tag}/${spelling === 'attribute' ? '@typo' : 'constructor'}`]);
    }
  }
  assert.equal(requests.length, 0);
  const data = xml('<light><userData typo="1"><property name="x" data="ok"/></userData></light>');
  const ctx = context(); xmlLight(data, ctx); assert.deepEqual(ctx.diagnostics.map(record => record.path), ['userData/@typo']);
  validateLightXML(data); validateLightXML(data, {});
  for (const invalid of [undefined, xml('<constructor/>')]) assert.throws(() => validateLightXML(invalid, context()), { code: 'E_FORMAT' });
  assert.ok(xmlLight(xml('<light/>')) instanceof THREE.PointLight);
});

test('known scene light grammar rejects before resources and ignores opaque foreign subtrees in public modes', async t => {
  const requests = transport(t, {});
  for (const location of ['root', 'node', 'modelInstance']) {
    const light = '<light><rotate><axis typo="1"/><angle value="0"/></rotate></light>';
    const body = location === 'root' ? light : `<nodes><${location}${location === 'modelInstance' ? ' modelName="unused.model"' : ''}>${light}</${location}></nodes>`;
    const source = `<scene>${body}<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="unused" camera="absent"/></renderTextures></scene>`;
    const loader = new OgreMaxLoader(); loader.strict = true; let mounts = 0;
    loader.adapters.resourceLocation = () => { mounts++; return new Map(); };
    assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' });
    await assert.rejects(loader.parseAsync(source), { code: 'E_UNSUPPORTED' }); assert.equal(mounts, 0); assert.equal(requests.length, 0);
    const fixed = await loader.parseAsync('<scene><light name="fixed"/></scene>'); assert.ok(fixed.getObjectByName('fixed').isPointLight);
  }
  const opaque = xml('<scene><foreign><light typo="1"/></foreign><nodes><node><light/></node></nodes></scene>'), ctx = { ...context(), strict: true };
  const checked = validateLights(opaque, ctx); assert.equal(checked.has(opaque.getElementsByTagName('light')[0]), false); assert.equal(checked.has(opaque.getElementsByTagName('light')[1]), true);
});

test('overwritten and dialect-ignored light transform errors validate before dependencies without mutating the DOM', async t => {
  const requests = transport(t, {});
  for (const dialect of ['ogremax', 'dotscene']) for (const content of [
    '<position x="bad"/><position x="1"/>', '<translation y="bad"/><position/>',
    '<rotate axisX="1" angle="bad"/><rotation/>', '<scale factor="bad"/><scale/>',
    '<userData><property name="x" type="int" data="1.5"/></userData>',
    '<noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks>'
  ]) {
    const node = xml(`<scene><nodes><node><light>${content}</light></node></nodes></scene>`), original = node.toString();
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
    assert.throws(() => loader.parse(node.ownerDocument), { code: 'E_FORMAT' }); await assert.rejects(loader.parseAsync(node.ownerDocument), { code: 'E_FORMAT' });
    assert.equal(node.toString(), original); assert.equal(requests.length, 0);
  }
  const full = xml('<light><normal z="-1"/><translate x="1"/><translation y="1"/><position z="1"/><scale x="1"/><rotation><axis x="1"/><angle value="0"/></rotation><rotate axisX="1" angle="0"/><colourDiffuse a="1"/><colourSpecular/><lightAttenuation/><lightRange/><lightSourceSize/></light>');
  validateLightXML(full, context());
});
