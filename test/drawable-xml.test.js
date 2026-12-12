import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { validateDrawables, drawableContext } from '../src/drawable-xml.js';
import { readPlaneValues, scene } from '../src/scene.js';
import { readBillboardValues, billboards } from '../src/billboards.js';
import { context, xml, transport } from './helpers.js';

test('shared drawable decoders/preflight allocate no geometry/materials and never call resource services', t => {
  t.mock.method(THREE.BufferGeometry.prototype, 'setAttribute', () => { throw new Error('no geometry'); });
  t.mock.method(THREE.Material.prototype, 'clone', () => { throw new Error('no material'); });
  const ctx = { ...context(), material: () => { throw new Error('no resolver'); }, allocated: new Set() };
  const source = xml('<scene><nodes><node><plane material="missing" normals="false" movablePlane="false"><normal y="1"/></plane><billboardSet material="missing"><billboard><position x="1"/><colourDiffuse r="1"/></billboard></billboardSet></node></nodes></scene>'), original = source.toString();
  const checked = validateDrawables(source, ctx), p = source.getElementsByTagName('plane')[0], b = source.getElementsByTagName('billboardSet')[0];
  assert.equal(checked.has(p), true); assert.equal(checked.has(b), true); assert.equal(ctx.allocated.size, 0); assert.equal(source.toString(), original);
  const values = readPlaneValues(p, ctx); assert.equal(values.generateNormals, false); assert.equal(values.movablePlane, false);
  const records = readBillboardValues(b, ctx); assert.equal(records.records[0].position.x, 1); assert.equal(records.result.children.length, 0);
  records.records[0].position.x = 9; assert.equal(readBillboardValues(b, ctx).records[0].position.x, 1);
});

test('public malformed drawable matrices reject before RTT/archive/material effects with immutable DOM and corrected retries', async t => {
  const requests = transport(t, {}), borrowed = new THREE.MeshBasicMaterial(); let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
  const invalid = [
    '<plane width="0"><normal y="1"/></plane>', '<plane height="-1"><normal y="1"/></plane>', '<plane xSegments="0"><normal y="1"/></plane>',
    '<plane xSegments="65536"><normal y="1"/></plane>', '<plane numTexCoordSets="9"><normal y="1"/></plane>', '<plane width="1e40"><normal y="1"/></plane>',
    '<plane normals="mistake"><normal y="1"/></plane>', '<plane movablePlane="mistake"><normal y="1"/></plane>', '<plane><normal/><normal y="1"/></plane>',
    '<plane><normal y="1"/><upVector y="1"/></plane>', '<plane visible="mistake"><normal y="1"/></plane>', '<plane><normal y="1"/><vertexBuffer usage="mistake"/></plane>',
    '<billboardSet width="0"><billboard/></billboardSet>', '<billboardSet type="mistake"/>', '<billboardSet origin="mistake"/>', '<billboardSet rotationType="mistake"/>',
    '<billboardSet poolSize="-1"/>', '<billboardSet visible="mistake"/>', '<billboardSet queryFlags="4294967296"/>', '<billboardSet renderingDistance="-1"/>',
    '<billboardSet type="orientedcommon"><commonDirection/><billboard/></billboardSet>', '<billboardSet type="perpendicularcommon"><commonDirection y="1"/><billboard/></billboardSet>',
    '<billboardSet><billboard width="-1"/></billboardSet>', '<billboardSet><billboard><position x="NaN"/></billboard></billboardSet>',
    '<billboardSet><billboard><colourDiffuse a="2"/></billboard></billboardSet>', '<billboardSet><billboard><texCoordRectangle left="1oops"/></billboard></billboardSet>',
    '<billboardSet width="1e40"/>', '<billboardSet height="1e-50"/>',
    '<billboardSet><billboard width="1e40" height="1"/></billboardSet>', '<billboardSet><billboard width="1" height="1e-50"/></billboardSet>',
    '<billboardSet><billboard><position x="1e40"/></billboard></billboardSet>',
    '<billboardSet><billboard><texCoordRectangle left="-1e40" top="0" right="1" bottom="1"/></billboard></billboardSet>',
    '<billboardSet rotationType="texcoord"><billboard rotation="0.7853981633974483"><texCoordRectangle left="-3e38" top="-3e38" right="3e38" bottom="3e38"/></billboard></billboardSet>'
  ];
  for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const reader of ['scene', 'model']) for (const definition of invalid) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode; loader.sceneDialect = dialect; loader.materials.set('borrowed', borrowed);
    let mounted = 0; loader.adapters.resourceLocation = () => { mounted++; return new Map(); };
    const resource = '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures/>';
    const text = reader === 'scene' ? `<scene>${resource}<nodes><node>${definition}</node></nodes></scene>` : `<model><node>${definition}</node></model>`, dom = xml(text), original = dom.toString();
    assert.throws(() => loader.parse(dom.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), definition);
    await assert.rejects(loader.parseAsync(dom.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), definition);
    assert.equal(mounted, 0); assert.equal(requests.length, 0); assert.equal(dom.toString(), original); assert.equal(disposed, 0);
    const valid = '<plane name="recovered" material="borrowed"><normal y="1"/></plane><billboardSet material="borrowed"><billboard/></billboardSet>', corrected = reader === 'scene' ? `<scene><nodes><node>${valid}</node></nodes></scene>` : `<model><node>${valid}</node></model>`;
    assert.ok((await loader.parseAsync(corrected)).getObjectByName('recovered')); assert.equal(disposed, 0);
  }
});

test('drawable preflight emits each typo once while construction keeps resource prototype methods and strict policy', async () => {
  const late = context(); late.material = function() { assert.equal(this, late); this.diagnostics.push({ path: 'late-resource' }); return new THREE.MeshBasicMaterial(); };
  scene(xml('<scene><nodes><node><plane><normal y="1"/></plane><billboardSet><billboard/></billboardSet></node></nodes></scene>'), late);
  assert.equal(late.diagnostics.filter(value => value.path === 'late-resource').length, 2);
  for (const reader of ['scene', 'model']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(), material = new THREE.MeshBasicMaterial(); loader.materials.set('owned', material);
    const definitions = '<plane material="owned" widht="1"><normal y="1"/></plane><billboardSet material="owned" widht="1"><billboard><colourDiffuse r="1" typo="1"/></billboard></billboardSet>', text = reader === 'scene' ? `<scene><nodes><node>${definitions}</node></nodes></scene>` : `<model><node>${definitions}</node></model>`;
    const root = async ? await loader.parseAsync(text) : loader.parse(text)[reader]; assert.ok(root.isObject3D);
    assert.equal(loader.diagnostics.filter(value => value.path === 'plane/@widht').length, 1); assert.equal(loader.diagnostics.filter(value => value.path === 'billboardSet/@widht').length, 1); assert.equal(loader.diagnostics.filter(value => value.path === 'colourDiffuse/@typo').length, 1);
    loader.strict = true; await assert.rejects(loader.parseAsync(text), { code: 'E_UNSUPPORTED' });
  }
});

test('opaque/ignored owner edges stay inactive and deferred attachments retain uncached validation', () => {
  const ctx = context(), source = xml('<scene><unknown><node><plane width="-1"/></node></unknown><plane width="-1"/><staticGeometries><staticGeometry><entities><entity><boneAttachments><boneAttachment><plane width="-1"/></boneAttachment></boneAttachments></entity></entities></staticGeometry></staticGeometries><nodes><node><entity meshFile="body.mesh"><boneAttachments><boneAttachment><plane><normal y="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
  const checked = validateDrawables(source, ctx), planes = Array.from(source.getElementsByTagName('plane')); assert.deepEqual(planes.map(p => checked.has(p)), [false, false, false, true]);
  const inactive = xml('<unknown><node><plane width="-1"/></node></unknown>'); assert.equal(validateDrawables(inactive, ctx).has(inactive.getElementsByTagName('plane')[0]), false);
  validateDrawables(xml('<constructor><node><plane width="-1"/></node></constructor>'), ctx);
  validateDrawables(xml('<scene><node><plane width="-1"/></node><entity><boneAttachments><boneAttachment><plane width="-1"/></boneAttachment></boneAttachments></entity></scene>'), ctx);
  assert.equal(drawableContext(ctx, checked, planes[0]), ctx); const isolated = drawableContext(ctx, checked, planes[3]); assert.notEqual(isolated, ctx); assert.equal(Object.getPrototypeOf(isolated), ctx); assert.equal(isolated.strict, ctx.strict);
  const data = scene(xml('<scene/>'), ctx); data.populate(xml('<boneAttachment><plane widht="1"><normal y="1"/></plane></boneAttachment>'), new THREE.Group()); assert.equal(ctx.diagnostics.filter(value => value.path === 'plane/@widht').length, 1);
});

test('material opacity remains a resource-dependent later guard and borrowed materials are never mutated', () => {
  const source = new THREE.MeshBasicMaterial(); source.opacity = 2; const node = xml('<billboardSet><billboard><colourDiffuse r="1" a="1"/></billboard></billboardSet>'), ctx = { ...context(), material: () => source, allocated: new Set() };
  assert.equal(readBillboardValues(node, ctx).records.length, 1); assert.throws(() => billboards(node, ctx), { code: 'E_FORMAT' }); assert.equal(source.opacity, 2); assert.equal(source.color.getHex(), 0xffffff);
  assert.equal(ctx.allocated.size, 2); for (const resource of ctx.allocated) { assert.notEqual(resource, source); resource.dispose(); }
});

test('billboard GPU limits preserve dialect-specific position precision and skip ignored setters', () => {
  for (const dialect of ['ogremax', 'dotscene']) for (const size of [Math.pow(2, -149), 3.4028234663852886e38, 1.0000000001]) {
    const ctx = { ...context(), sceneDialect: dialect }, node = xml(`<billboardSet width="${size}" height="${size}"><billboard><position x="${size}"/><texCoordRectangle left="0" top="0" right="${size}" bottom="${size}"/></billboard></billboardSet>`);
    const record = readBillboardValues(node, ctx).records[0];
    assert.equal(record.width, size); assert.equal(record.height, size); assert.equal(record.right, size);
    assert.equal(record.position.x, dialect === 'ogremax' ? Math.fround(size) : size);
    assert.ok(Math.fround(record.width) > 0 && Number.isFinite(Math.fround(record.width)));
  }
  const ignored = xml('<billboardSet><billboard width="1e40" height="0"><position x="2"/><position x="1"/><texCoordRectangle left="1e40" right="1e40" top="0" bottom="1"/></billboard></billboardSet>');
  const record = readBillboardValues(ignored, context()).records[0]; assert.equal(record.width, 10); assert.equal(record.position.x, 1); assert.equal(record.left, 0); assert.equal(record.right, 1);
  assert.throws(() => readBillboardValues(xml(ignored.toString().replace('position x="2"', 'position x="1e40"')), context()), { code: 'E_RANGE' });
  assert.throws(() => readBillboardValues(ignored, { ...context(), sceneDialect: 'dotscene' }), { code: 'E_FORMAT' });
  for (const node of [xml('<billboardSet width="1e-50"/>'), xml('<billboardSet width="1e40"/>')]) assert.throws(() => readBillboardValues(node, context()), { code: 'E_FORMAT' });
});
