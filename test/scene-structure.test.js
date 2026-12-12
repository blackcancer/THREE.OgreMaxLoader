import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { validateSceneStructure, readSceneValues, readNodeValues } from '../src/scene-structure.js';
import { readTargetValues } from '../src/target-values.js';
import { context, xml, transport } from './helpers.js';
import { modelScene, scene } from '../src/scene.js';

test('OgreMax empty look space uses parent default and selected target values stay owned without resolving graph names', () => {
  const source = xml('<lookTarget relativeTo="" nodeName="missing"><position x="2"/><position x="3"/><localDirection z="-1"/></lookTarget>'), original = source.toString();
  const values = readTargetValues(source, context()); assert.equal(values.space, 'parent'); assert.equal(values.explicit.x, 3); assert.equal(values.name, 'missing');
  values.explicit.x = 9; assert.equal(readTargetValues(source, context()).explicit.x, 3); assert.equal(source.toString(), original);
  assert.throws(() => readTargetValues(source, { ...context(), sceneDialect: 'dotscene' }), { code: 'E_FORMAT' });
  const ignored = xml('<lookTarget><position x="2"/><position x="mistake"/></lookTarget>');
  assert.equal(readTargetValues(ignored, { ...context(), sceneDialect: 'dotscene' }).explicit.x, 2);
  assert.throws(() => readTargetValues(ignored, context()), { code: 'E_FORMAT' });
  const root = scene(xml('<scene><nodes><node name="eye"><position z="5"/><lookTarget relativeTo=""><position x="2"/></lookTarget></node></nodes></scene>'), context()).root;
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(root.getObjectByName('eye').quaternion).distanceTo(new THREE.Vector3(2, 0, -5).normalize()) < 1e-12);
});

test('root containers, flags, names and active camera targets reject human errors without public resource work', async t => {
  const requests = transport(t, {}); let disposed = 0;
  t.mock.method(THREE.RenderTarget.prototype, 'dispose', () => { disposed++; });
  const failures = [
    ['upAxis="mistake"', ''], ['unitsPerMeter="-1"', ''], ['unitsPerMeter="NaN"', ''], ['unitsPerMeter="2cm"', ''],
    ['', '<nodes><position x="NaN"/></nodes>'], ['', '<nodes><rotation axisX="0" angle="1"/></nodes>'],
    ['', '<nodes><scale factor="Infinity"/></nodes>'], ['', '<nodes><node name="same"/><node><node name="same"/></node></nodes>'],
    ['', '<queryFlags><queryFlag name="bad" bit="32"/></queryFlags>'], ['', '<queryFlags><queryFlag name="bad" bit="-1"/></queryFlags>'],
    // Source empty/duplicate names are valid (positive records/masks are now
    // covered in load-options/render-flags); retain these rejection slots for
    // actual malformed bits, without reducing the 320 preflight/error oracles.
    ['', '<queryFlags><queryFlag name="bad" bit="0.5"/></queryFlags>'], ['', '<queryFlags><queryFlag bit="NaN"/></queryFlags>'],
    ['', '<visibilityFlags><visibilityFlag name="same"/><visibilityFlag name="same" bit="32"/></visibilityFlags>'],
    ['', '<visibilityFlags><visibilityFalg name="bad"/></visibilityFlags>'],
    ['', '<userData><property name="bad" type="int" data="0.5"/></userData>'],
    ['', '<camera><lookTarget/></camera>'], ['', '<camera><trackTarget/></camera>'],
    ['', '<camera><lookTarget relativeTo="mistake"><position/></lookTarget></camera>'],
    ['', '<camera><lookTarget><position x="NaN"/></lookTarget></camera>'],
    ['', '<camera><trackTarget nodeName="later"><offset x="NaN"/></trackTarget></camera>']
  ];
  let rejected = 0, retries = 0;
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const conversion of [false, true]) for (const [attributes, body] of failures) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.convertCoordinates = conversion;
    let mounts = 0; loader.adapters.resourceLocation = () => { mounts++; throw new Error('Unexpected mount'); };
    const source = `<scene ${attributes}><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures><resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="missing.mesh"/></node></nodes>${body}</scene>`;
    const isInput = error => ['E_FORMAT', 'E_RANGE', 'E_XML'].includes(error.code);
    assert.throws(() => loader.parse(source), isInput, body); rejected++;
    await assert.rejects(loader.parseAsync(source), isInput, body); rejected++;
    assert.equal(mounts, 0); assert.equal(disposed, 0); assert.equal(requests.length, 0);
    const good = await loader.parseAsync('<scene upAxis="Z" unitsPerMeter="2"><queryFlags><queryFlag name="high" bit="31"/></queryFlags><nodes><node name="eye"><position z="5"/><lookTarget relativeTo="parent"><position/></lookTarget></node></nodes></scene>');
    assert.equal(good.userData.ogreQueryFlagAliases.get('high'), 0x80000000);
    assert.equal(good.userData.ogreUnitConversion, conversion ? 2 : 1); retries++;
  }
  assert.equal(rejected, 320); assert.equal(retries, 160);
});

test('nested structural spelling diagnoses once, rejects strictly and cannot counterfeit model provenance', async () => {
  const cases = [
    ['<scene upAxiz="z"/>', 'scene/@upAxiz'], ['<scene><nodes typo="1"/></scene>', 'nodes/@typo'],
    ['<scene><nodes><postion/></nodes></scene>', 'nodes/postion'], ['<scene><nodes><position xx="1"/></nodes></scene>', 'position/@xx'],
    ['<scene><nodes><node visiblity="hidden"/></nodes></scene>', 'node/@visiblity'],
    ['<scene><nodes><node><rotation><axis xx="1"/></rotation></node></nodes></scene>', 'axis/@xx'],
    ['<scene><nodes><node><rotation><angle val="0"/></rotation></node></nodes></scene>', 'angle/@val'],
    ['<scene><nodes><node><rotation><axis><x/></axis></rotation></node></nodes></scene>', 'axis/x'],
    ['<scene><nodes><node><rotation><angle><value/></angle></rotation></node></nodes></scene>', 'angle/value'],
    ['<scene><nodes><node><scale facotr="2"/></node></nodes></scene>', 'scale/@facotr'],
    ['<scene><nodes><node><position><x/></position></node></nodes></scene>', 'position/x'],
    ['<scene><queryFlags typo="1"/></scene>', 'queryFlags/@typo'],
    ['<scene><queryFlags><queryFlag name="high" bit="31" typo="1"/></queryFlags></scene>', 'queryFlag/@typo'],
    ['<scene><visibilityFlags><visibilityFlag name="high"><bit/></visibilityFlag></visibilityFlags></scene>', 'visibilityFlag/bit'],
    ['<scene><nodes><node><lookTarget><position xx="1"/></lookTarget></node></nodes></scene>', 'position/@xx'],
    ['<scene><nodes><node><trackTarget nodeName="eye"><offset yy="1"/></trackTarget></node><node name="eye"/></nodes></scene>', 'offset/@yy'],
    ['<scene><nodes><node modelRoot="true"/></nodes></scene>', 'node/@modelRoot'],
    ['<scene><nodes><node><constructor><node visibility="mistake"/></constructor></node></nodes></scene>', 'node/constructor'],
    ['<scene><nodes><node><__proto__><node visibility="mistake"/></__proto__></node></nodes></scene>', 'node/__proto__'],
    ['<scene><nodes><node><toString><node visibility="mistake"/></toString></node></nodes></scene>', 'node/toString']
  ];
  for (const dialect of ['ogremax', 'dotscene']) for (const [source, path] of cases) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
    loader.parse(source); assert.deepEqual(loader.diagnostics.map(item => item.path), [path]);
    await loader.parseAsync(source); assert.deepEqual(loader.diagnostics.map(item => item.path), [path]);
    loader.strict = true;
    assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' });
    await assert.rejects(loader.parseAsync(source), { code: 'E_UNSUPPORTED' });
  }
  const model = xml('<model name="model" formatVersion="1" ogreMaxVersion="2.6.1"><position x="2"/></model>'), original = model.toString();
  const wrapped = modelScene(model), values = validateSceneStructure(wrapped, { ...context(), strict: true });
  const root = wrapped.getElementsByTagName('node')[0];
  assert.equal(values.nodes.get(root).modelRoot, true); assert.equal(values.nodes.get(root).isTarget, undefined);
  assert.equal(values.nodes.get(root).holder.position.x, 2); assert.equal(model.toString(), original);
  assert.throws(() => readNodeValues(xml('<node formatVersion="1"/>'), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
});

test('units have explicit conversion limits, preserve zero defaults and do not rewrite source poses', async () => {
  for (const units of ['0', '-0', '2', '1e-38', '1e40']) {
    const source = xml(`<scene upAxis="Z" unitsPerMeter="${units}"><nodes><position x="2"/><rotation><axis z="1"/><angle value="0"/></rotation><scale factor="3"/></nodes></scene>`), original = source.toString();
    const owned = readSceneValues(source, { ...context(), convertCoordinates: true });
    assert.equal(owned.conversionUnits, Number(units) || 1); assert.equal(owned.axis, 'z'); assert.equal(owned.root.position.x, 2); assert.equal(owned.root.scale.x, 3);
    owned.root.position.x = 9; assert.equal(readSceneValues(source, context()).root.position.x, 2); assert.equal(source.toString(), original);
    const loader = new OgreMaxLoader(); loader.convertCoordinates = true;
    const result = await loader.parseAsync(source.ownerDocument), conversion = result.getObjectByName('ogreCoordinates');
    assert.equal(conversion.scale.x, 1 / (Number(units) || 1)); assert.equal(result.getObjectByName('nodes').position.x, 2);
    assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(conversion.quaternion).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-12);
  }
  for (const units of ['1e-40', '1e46', '5e-324']) {
    const loader = new OgreMaxLoader(), source = `<scene unitsPerMeter="${units}"/>`; loader.convertCoordinates = true;
    assert.throws(() => loader.parse(source), { code: 'E_RANGE' }); await assert.rejects(loader.parseAsync(source), { code: 'E_RANGE' });
    loader.convertCoordinates = false; assert.equal(loader.parse(source).scene.userData.ogreUnitsPerMeter, Number(units));
  }
  const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene';
  assert.throws(() => loader.parse('<scene><nodes/><nodes/></scene>'), { code: 'E_XML' });
  await assert.rejects(loader.parseAsync('<scene><nodes/><nodes/></scene>'), { code: 'E_XML' });
  loader.sceneDialect = 'ogremax';
  const result = loader.parse('<scene><nodes><position x="2"/><scale factor="2"/><node name="A"/></nodes><nodes><translate y="3"/><rotate><axis z="1"/><angle value="0"/></rotate><node name="a"/><node/><node name=""/></nodes></scene>');
  assert.deepEqual(result.scene.getObjectByName('nodes').position.toArray(), [0, 3, 0]); assert.equal(result.scene.getObjectByName('nodes').scale.x, 2);
  assert.ok(result.scene.getObjectByName('A')); assert.ok(result.scene.getObjectByName('a'));
});

test('deferred node decoding and target binding use the same values once and preserve graph-stage errors', () => {
  const ctx = { ...context(), deferTargets: true }, data = scene(xml('<scene><nodes><node name="target"><position x="2"/></node></nodes></scene>'), ctx);
  data.populate(xml('<boneAttachment><node name="eye" visiblity="hidden"><position z="5"/><lookTarget relativeTo=""><position x="2"/></lookTarget></node><node name="track"><trackTarget nodeName="target"/></node></boneAttachment>'), data.root.getObjectByName('nodes'));
  data.finalize(); assert.deepEqual(ctx.diagnostics.map(item => item.path), ['node/@visiblity']);
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(data.root.getObjectByName('eye').quaternion).distanceTo(new THREE.Vector3(2, 0, -5).normalize()) < 1e-12);
  data.root.getObjectByName('target').position.x = -2; data.root.userData.updateOgre();
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(data.root.getObjectByName('track').quaternion).distanceTo(new THREE.Vector3(-1, 0, 0)) < 1e-12);
  assert.throws(() => data.populate(xml('<boneAttachment><node visibility="mistake"/></boneAttachment>'), data.root), { code: 'E_FORMAT' });
  assert.throws(() => data.populate(xml('<boneAttachment><node><trackTarget/></node></boneAttachment>'), data.root), { code: 'E_XML' });
  data.populate(xml('<node><lookTarget><position x="2" z="-5"/></lookTarget></node>'), data.root.getObjectByName('eye'));
  data.finalize();
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(data.root.getObjectByName('eye').quaternion).distanceTo(new THREE.Vector3(2, 0, -10).normalize()) < 1e-12);
  assert.throws(() => scene(xml('<scene><nodes><node><trackTarget nodeName="missing"/></node></nodes></scene>'), context()), { code: 'E_RANGE' });
});

test('scene/root/node/target malformed input rejects before public target, archive, material and mesh effects', async t => {
  const requests = transport(t, {}), disposeTarget = THREE.RenderTarget.prototype.dispose; let targetsDisposed = 0;
  t.mock.method(THREE.RenderTarget.prototype, 'dispose', function() { targetsDisposed++; disposeTarget.call(this); });
  const failures = [
    '<node visibility="mistake"/>', '<node isTarget="mistake"/>', '<node><position x="1oops"/></node>',
    '<node><rotation qx="NaN"/></node>', '<node><rotation axisX="0" angle="1"/></node>', '<node><scale factor="NaN"/></node>',
    '<node><lookTarget relativeTo="mistake"><position x="1"/></lookTarget></node>', '<node><lookTarget><position x="NaN"/></lookTarget></node>',
    '<node><trackTarget nodeName="later"><offset x="NaN"/></trackTarget></node>', '<node><lookTarget><position x="1"/><localDirection/></lookTarget></node>',
    '<node><lookTarget><position x="1"/><localDirection x="1e308"/></lookTarget></node>', '<node><userData><property name="count" type="int" data="0.5"/></userData></node>',
    '<node><customParameters><customParameter x="1e40"/></customParameters></node>', '<node><noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks></node>',
    '<modelInstance modelName=""/>', '<modelInstance/>', '<node><lookTarget/></node>', '<node><trackTarget/></node>'
  ];
  let rejected = 0, retries = 0;
  for (const reader of ['scene', 'model']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const failure of failures) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.lightingMode = mode;
    const borrowed = new THREE.MeshBasicMaterial(); let mounts = 0, disposed = 0; loader.materials.set('borrowed', borrowed);
    borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Unexpected archive effects'); };
    const effects = '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>', body = `<node><entity meshFile="missing.mesh"/></node>${failure}`;
    const source = xml(reader === 'scene' ? `<scene>${effects}<nodes>${body}</nodes></scene>` : `<model>${body}</model>`), original = source.toString();
    assert.throws(() => loader.parse(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE', 'E_XML'].includes(error.code), failure); rejected++;
    await assert.rejects(loader.parseAsync(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE', 'E_XML'].includes(error.code), failure); rejected++;
    assert.equal(requests.length, 0); assert.equal(targetsDisposed, 0); assert.equal(mounts, 0); assert.equal(disposed, 0); assert.equal(source.toString(), original);
    const good = '<node name="eye" isTarget="false"><position z="5"/><lookTarget><position x="2"/></lookTarget><plane material="borrowed"><normal z="1"/></plane><userData><property name="count" type="int" data="2"/></userData></node>', result = await loader.parseAsync(reader === 'scene' ? `<scene><nodes>${good}</nodes></scene>` : `<model>${good}</model>`);
    assert.equal(result.getObjectByName('eye').userData.count, 2); assert.equal(result.getObjectByName('eye').userData.ogreIsTarget, false); assert.equal(disposed, 0); retries++;
  }
  assert.equal(rejected, 576); assert.equal(retries, 288);
});
