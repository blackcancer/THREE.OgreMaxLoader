import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, OgreMaxLoadOptions as O } from '../OgreMaxLoader.js';
import { readLoadOptions, selectSceneLoad, defaultLighting } from '../src/load-options.js';
import { Resources } from '../src/resources.js';
import { combineFlags } from '../src/render-flags.js';
import { xml, transport, meshXML, context } from './helpers.js';

const cases = [
  ['SKIP_ENVIRONMENT', '<environment><fog density="bad"/><shadows technique="stenciladditive"/><skyBox material="missing"/></environment>'],
  ['SKIP_SHADOWS', '<environment><colourBackground r="1"/><shadows technique="stenciladditive"/></environment>'],
  ['SKIP_SKY', '<environment><colourBackground r="1"/><skyBox material="missing"/><skyDome material="missing"/><skyPlane material="missing"/></environment>'],
  ['SKIP_NODES', '<nodes><modelInstance/><node name="bad"><entity meshFile="missing"/><camera fov="bad"/></node></nodes>'],
  ['SKIP_EXTERNALS', '<externals><item type="material"><file name="missing.material"/></item><item/></externals>'],
  ['SKIP_TERRAIN', '<terrain dataFile="missing.dat"><position x="bad"/></terrain><terrainGroup><terrain dataFile="missing"/></terrainGroup>'],
  ['SKIP_OCTREE', '<octree><unknown/></octree>'],
  ['SKIP_SCENE_LIGHT', '<light name="bad" power="bad"/>'],
  ['SKIP_SCENE_CAMERA', '<camera name="bad" fov="bad"/>'],
  ['SKIP_QUERY_FLAG_ALIASES', '<queryFlags><queryFlag name="x" bit="32"/></queryFlags>'],
  ['SKIP_VISIBILITY_FLAG_ALIASES', '<visibilityFlags><visibilityFlag name="x" bit="32"/></visibilityFlags>'],
  ['SKIP_RESOURCE_LOCATIONS', '<resourceLocations><resourceLocation name="missing.zip" type="Zip"/></resourceLocations>']
];
const run = async (loader, method, source, files) => {
  if (method === 'parse') return loader.parse(source).scene;
  if (method === 'parseAsync') return loader.parseAsync(source, 'policy.scene');
  files['policy.scene'] = source; return loader.load('policy.scene');
};

test('all loading bits are immutable, validated before I/O, and compatible contexts snapshot defaults', async t => {
  const requests = transport(t, {});
  assert.equal(Object.isFrozen(O), true); assert.equal(Object.keys(O).length, 17);
  assert.equal(readLoadOptions(undefined), 0); assert.equal(readLoadOptions(65535), 65535);
  for (const bad of [null, false, true, '', '1', [], {}, NaN, Infinity, -1, .5, 65536, 0x100000000]) {
    const loader = new OgreMaxLoader(); loader.loadOptions = bad;
    assert.throws(() => loader.parse('<scene/>'), { code: 'E_FORMAT' });
    await assert.rejects(loader.parseAsync('<scene/>'), { code: 'E_FORMAT' });
    await assert.rejects(loader.load('never.scene'), { code: 'E_FORMAT' });
  }
  assert.deepEqual(requests, []);
  const legacy = new Resources({ ...context(), materials: new Map() });
  assert.equal(legacy.loadOptions, 0); assert.equal(legacy.createAnimationStates, true);
  const loader = new OgreMaxLoader(); loader.loadOptions = O.NO_ANIMATION_STATES;
  const snapshot = new Resources(loader); loader.loadOptions = 0;
  assert.equal(snapshot.loadOptions, O.NO_ANIMATION_STATES); assert.equal(snapshot.createAnimationStates, false);
  loader.createAnimationStates = false; assert.equal(new Resources(loader).createAnimationStates, false);
  loader.loadOptions = O.NO_ANIMATION_STATES; loader.createAnimationStates = null;
  assert.throws(() => new Resources(loader), { code: 'E_FORMAT' });
});

test('twelve skip families select before parsing or dependency effects across 144 public configurations', async t => {
  const files = {}, requests = transport(t, files);
  for (const [name, content] of cases) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const method of ['parse', 'parseAsync', 'load']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.loadOptions = O[name];
    let effects = 0; loader.adapters = { resourceLocation: () => { effects++; throw new Error('unexpected archive'); }, terrain: () => { effects++; throw new Error('unexpected terrain'); }, externalItem: () => { effects++; throw new Error('unexpected external'); } };
    const source = `<scene>${content}<nodes><node name="kept"/></nodes></scene>`;
    const before = requests.length, graph = await run(loader, method, source, files);
    assert.equal(requests.length - before, +(method === 'load')); assert.equal(effects, 0);
    assert.deepEqual(loader.diagnostics, []); assert.equal(graph.getObjectByName('bad'), undefined);
    assert.equal(!!graph.getObjectByName('kept'), name !== 'SKIP_NODES');
    assert.equal(graph.fog, null); assert.equal(graph.getObjectByName('ogreSky'), undefined);
    if (['SKIP_SHADOWS', 'SKIP_SKY'].includes(name)) assert.equal(graph.background.r, 1);
    if (name === 'SKIP_ENVIRONMENT') assert.equal(graph.background, null);
  }
});

test('selection owns its DOM, preserves opaque and nested families, and has no synthetic model filtering', () => {
  const source = xml('<scene><nodes><node><light/><camera/><userData><environment/></userData></node></nodes><light/><camera/><environment><shadows/><skyBox/><fog/></environment><constructor/><externals/><resourceLocations/></scene>');
  const serialized = source.toString();
  const copy = selectSceneLoad(source, O.SKIP_SCENE_LIGHT | O.SKIP_SCENE_CAMERA | O.SKIP_SKY | O.SKIP_EXTERNALS | O.SKIP_RESOURCE_LOCATIONS);
  assert.notEqual(copy, source); assert.equal(source.toString(), serialized);
  assert.equal(copy.getElementsByTagName('light').length, 1); assert.equal(copy.getElementsByTagName('camera').length, 1);
  assert.equal(copy.getElementsByTagName('environment').length, 2); assert.equal(copy.getElementsByTagName('shadows').length, 1);
  assert.equal(copy.getElementsByTagName('fog').length, 1); assert.equal(copy.getElementsByTagName('constructor').length, 1);
  assert.equal(copy.getElementsByTagName('skyBox').length, 0);
  assert.equal(selectSceneLoad(source, 0), source);
  for (const tag of ['model', 'mesh', 'skeleton']) { const node = xml(`<${tag}><nodes/></${tag}>`); assert.equal(selectSceneLoad(node, 65535), node); }
  const shadowOnly = selectSceneLoad(source, O.SKIP_SHADOWS);
  assert.equal(shadowOnly.getElementsByTagName('skyBox').length, 1); assert.equal(shadowOnly.getElementsByTagName('shadows').length, 0);
  const loader = new OgreMaxLoader(); loader.loadOptions = 65535; loader.strict = true;
  const graph = loader.parse('<scene><nodes><invalid/></nodes><environment><invalid/></environment><light power="bad"/><externals><invalid/></externals></scene>').scene;
  assert.ok(graph.getObjectByName('__defaultDirectionalLight')); assert.equal(graph.animations.length, 0);
  assert.deepEqual(graph.userData.ogreExternalItems, []); assert.deepEqual(loader.diagnostics, []);
});

test('scene-level light/camera masks preserve nested node and referenced model objects with state policy propagation', async t => {
  transport(t, { 'inner.model': '<model><light name="light"/><camera name="camera"/><animations><animation name="move" length="1"/></animations></model>' });
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict;
    loader.loadOptions = O.SKIP_SCENE_LIGHT | O.SKIP_SCENE_CAMERA | O.SKIP_ENVIRONMENT | O.NO_ANIMATION_STATES;
    const graph = await loader.parseAsync('<scene><light name="rootLight"/><camera name="rootCamera"/><nodes><node name="node"><light name="nestedLight"/><camera name="nestedCamera"/></node><modelInstance name="M" modelName="inner.model"/></nodes></scene>');
    for (const name of ['nestedLight', 'nestedCamera', 'Mlight', 'Mcamera']) assert.ok(graph.getObjectByName(name), name);
    for (const name of ['rootLight', 'rootCamera']) assert.equal(graph.getObjectByName(name), undefined);
    assert.equal(graph.animations.length, 1); assert.equal(graph.userData.ogreAnimationMixer, undefined);
    const model = await loader.parseAsync('<model><light name="retained"/><camera name="retainedCamera"/></model>');
    assert.ok(model.getObjectByName('retained')); assert.ok(model.getObjectByName('retainedCamera'));
    assert.ok(loader.parse('<model><light name="retained"/></model>').model.getObjectByName('retained'));
  }
});

test('NO_EXTERNALS keeps adapter and script dependency effects but removes only the descriptor registry', async t => {
  const requests = transport(t, { 'external.material': 'material red { technique { pass { diffuse 1 0 0 } } }' });
  for (const mask of [0, O.NO_EXTERNALS, O.SKIP_EXTERNALS | O.NO_EXTERNALS]) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.loadOptions = mask; loader.strict = strict;
    let calls = 0, updates = 0;
    loader.adapters.externalItem = request => { calls++; assert.equal(request.item.reference, 'data.bin'); return { object: new THREE.Group(), update: () => { updates++; } }; };
    const source = '<scene><externals><item type="application" name="object"><file name="data.bin"/></item><item type="material"><file name="external.material"/></item></externals></scene>';
    const before = requests.length, graph = await loader.parseAsync(source);
    const skipped = !!(mask & O.SKIP_EXTERNALS);
    assert.equal(calls, +!skipped); graph.userData.updateOgre(1); assert.equal(updates, +!skipped);
    assert.equal(!!graph.getObjectByName('object'), !skipped);
    assert.equal(graph.userData.ogreExternalItems.length, mask ? 0 : 2);
    assert.equal(requests.length - before, +!skipped);
    assert.equal(loader.parse(source).scene.userData.ogreExternalItems.length, mask ? 0 : 2);
  }
});

test('default lighting uses the reserved utility name only after source scene-light suppression and preserves nonblack ambient', async () => {
  for (const axis of ['x', 'y', 'z']) for (const convert of [false, true]) for (const method of ['parse', 'parseAsync']) for (const ambient of ['absent', 'black', 'coloured']) {
    const loader = new OgreMaxLoader(); loader.loadOptions = O.SET_DEFAULT_LIGHTING; loader.convertCoordinates = convert;
    const colours = ambient === 'absent' ? '' : `<environment><colourAmbient r="${ambient === 'black' ? 0 : .3}"/></environment>`;
    const source = `<scene upAxis="${axis}" unitsPerMeter="2">${colours}<nodes><position x="50"/><node name="__defaultDirectionalLight"/></nodes></scene>`;
    const graph = method === 'parse' ? loader.parse(source).scene : await loader.parseAsync(source);
    const lights = []; graph.traverse(object => { if (object.isLight) lights.push(object); });
    const directional = lights.find(object => object.name === '__defaultDirectionalLight');
    assert.ok(directional?.isDirectionalLight); assert.deepEqual(directional.position.toArray(), [-1, +(axis === 'y'), +(axis !== 'y')]);
    assert.deepEqual(directional.userData.ogreLightDirection, [1, -(axis === 'y'), -(axis !== 'y')]);
    assert.deepEqual(directional.userData.ogreSpecularColor, [.2, .2, .2]);
    assert.deepEqual(directional.color.toArray(), [.9, .9, .9]);
    assert.equal(directional.castShadow, true);
    assert.equal(directional.parent.name, convert ? 'ogreCoordinates' : '');
    assert.deepEqual(lights.find(object => object.isAmbientLight).color.toArray(), ambient === 'coloured' ? [.3, 0, 0] : [.2, .2, .2]);
    const count = lights.length; defaultLighting(graph, directional.parent, axis);
    const second = []; graph.traverse(object => { if (object.isLight) second.push(object); }); assert.equal(second.length, count);
  }
  const loader = new OgreMaxLoader(); loader.loadOptions = O.SET_DEFAULT_LIGHTING;
  const root = await loader.parseAsync('<scene><light name="__defaultDirectionalLight" type="point" visible="false"/></scene>');
  let count = 0; root.traverse(object => { if (object.isLight) count++; }); assert.equal(count, 1);
  assert.ok(root.getObjectByName('__defaultDirectionalLight').isPointLight);
  assert.equal(root.children.some(object => object.isAmbientLight), false);
});

test('unskipped malformed XML still rejects, error/retry retains borrowed resources, and filesystem bit changes no URL transport', async t => {
  const files = { 'shape.mesh.xml': meshXML() }, requests = transport(t, files);
  const loader = new OgreMaxLoader(); loader.strict = true; loader.loadOptions = O.NO_FILE_SYSTEM_CHECK;
  const borrowed = new THREE.MeshBasicMaterial(); loader.materials.set('red', borrowed); let disposals = 0; borrowed.addEventListener('dispose', () => { disposals++; });
  for (const content of ['<nodes><node><camera fov="bad"/></node></nodes>', '<environment><fog density="bad"/></environment>', '<queryFlags><queryFlag name="x" bit="32"/></queryFlags>']) {
    const before = requests.length; await assert.rejects(loader.parseAsync(`<scene>${content}</scene>`)); assert.equal(requests.length, before);
    assert.throws(() => loader.parse(`<scene>${content}</scene>`));
  }
  await assert.rejects(loader.parseAsync('<scene><constructor/></scene>'), { code: 'E_UNSUPPORTED' });
  const graph = await loader.parseAsync('<scene><nodes><node><entity meshFile="shape.mesh" material="red"/></node></nodes></scene>');
  assert.equal(requests.length, 1); assert.equal(requests[0].url, 'shape.mesh.xml');
  assert.equal(disposals, 0); let material; graph.traverse(object => { if (object.isMesh) material = object.material; }); assert.equal(material, borrowed);
});

test('concurrent pending loads retain independent selection masks and no-state policies', async t => {
  let release; const barrier = new Promise(resolve => { release = resolve; });
  const source = '<scene><nodes><node name="moving"><animations><animation name="move" length="1"/></animations></node></nodes><camera name="view"/></scene>';
  const requests = transport(t, { 'first.scene': async () => { await barrier; return source; }, 'second.scene': source });
  const loader = new OgreMaxLoader(); loader.loadOptions = O.SKIP_SCENE_CAMERA | O.NO_ANIMATION_STATES | O.SET_DEFAULT_LIGHTING;
  const firstPromise = loader.load('first.scene'); await Promise.resolve();
  loader.loadOptions = O.SKIP_NODES; const second = await loader.load('second.scene'); release(); const first = await firstPromise;
  assert.equal(requests.length, 2); assert.ok(first.getObjectByName('moving')); assert.equal(first.getObjectByName('view'), undefined);
  assert.equal(first.animations.length, 1); assert.equal(first.userData.ogreAnimationMixer, undefined);
  assert.equal(second.getObjectByName('moving'), undefined); assert.ok(second.getObjectByName('view')); assert.equal(second.animations.length, 0);
  assert.ok(first.getObjectByName('__defaultDirectionalLight')); assert.equal(second.getObjectByName('__defaultDirectionalLight'), undefined);
});

test('public alias vectors replace rather than merge across 72 namespace/dialect/entry/reset configurations', async t => {
  const files = {}, requests = transport(t, files);
  for (const kind of ['query', 'visibility']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const method of ['parse', 'parseAsync', 'load']) for (const reset of ['empty', 'single', 'duplicate']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict;
    const suffix = reset === 'empty' ? '' : reset === 'single' ? `<${kind}Flag name="new" bit="31"/>` : `<${kind}Flag/><${kind}Flag name="new" bit="0"/><${kind}Flag name="new" bit="31"/>`;
    const source = `<scene><${kind}Flags><${kind}Flag name="old" bit="1"/></${kind}Flags><${kind}Flags>${suffix}</${kind}Flags><userData><![CDATA[<${kind}Flags><${kind}Flag name="opaque" bit="2"/></${kind}Flags>]]></userData></scene>`;
    const before = requests.length, graph = await run(loader, method, source, files), prefix = `ogre${kind === 'query' ? 'Query' : 'Visibility'}Flag`, map = graph.userData[`${prefix}Aliases`];
    assert.equal(requests.length - before, +(method === 'load')); assert.deepEqual(loader.diagnostics, []);
    assert.equal(map.has('old'), false); assert.equal(map.has('opaque'), false);
    assert.equal(graph.userData[`${prefix}Declarations`].length, reset === 'empty' ? 0 : reset === 'single' ? 1 : 3);
    if (reset !== 'empty') assert.equal(combineFlags(map, ['new']), 2147483648);
  }
});

test('malformed overwritten alias vectors reject before archives/adapters/dependencies and corrected retries retain borrowed material', async t => {
  const requests = transport(t, {});
  const borrowed = new THREE.MeshBasicMaterial(); let disposed = 0; borrowed.addEventListener('dispose', () => { disposed++; });
  for (const kind of ['query', 'visibility']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const bit of ['-1', '32', '1.5', 'Infinity', 'NaN', '', '1e309', '2oops']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.materials.set('red', borrowed);
    let calls = 0; loader.adapters.resourceLocation = () => { calls++; throw new Error('unexpected mount'); };
    const body = `<${kind}Flags><${kind}Flag name="x" bit="${bit}"/></${kind}Flags><${kind}Flags/>`;
    const source = `<scene>${body}<resourceLocations><resourceLocation name="missing.zip" type="Zip"/></resourceLocations><nodes><node><plane material="red"><normal z="1"/></plane></node></nodes></scene>`;
    await assert.rejects(loader.parseAsync(source)); assert.throws(() => loader.parse(source));
    assert.equal(calls, 0); assert.equal(requests.length, 0); assert.equal(disposed, 0);
    const corrected = await loader.parseAsync(`<scene>${body.replace(`bit="${bit}"`, 'bit="1"')}<nodes><node><plane material="red"><normal z="1"/></plane></node></nodes></scene>`);
    assert.equal(corrected.userData[`ogre${kind === 'query' ? 'Query' : 'Visibility'}FlagAliases`].size, 0);
    let actual; corrected.traverse(object => { if (object.isMesh) actual = object.material; }); assert.equal(actual, borrowed);
  }
});
