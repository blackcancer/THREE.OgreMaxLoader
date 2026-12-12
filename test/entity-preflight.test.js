import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { validateEntities } from '../src/entity-preflight.js';
import { validateEntityDescription } from '../src/entity-description.js';
import { scene } from '../src/scene.js';
import { context, xml, transport, meshXML, submesh, skeletonXML, weights } from './helpers.js';
import { sceneAttachmentParts, sceneAttachmentSource } from '../src/scene-attachments.js';

const wrap = (reader, definition, effects = '') => reader === 'scene'
  ? `<scene>${effects}<nodes><node>${definition}</node></nodes></scene>` : `<model><node>${definition}</node></model>`;

test('entity family rejects malformed public descriptions before targets, archives, material and mesh effects', async t => {
  const requests = transport(t, { 'body.mesh.xml': meshXML('', submesh()) });
  let targetsDisposed = 0;
  const disposeTarget = THREE.RenderTarget.prototype.dispose;
  t.mock.method(THREE.RenderTarget.prototype, 'dispose', function() { targetsDisposed++; disposeTarget.call(this); });
  const failures = [
    'visible="mistake"', 'castShadows="mistake"', 'receiveShadows="mistake"',
    'queryFlags="4294967296"', 'visibilityFlags="-1"', 'queryFlags="0.5"',
    'renderQueue="main+256"', 'renderQueuePriority="65536"', 'renderingDistance="-1"',
    'renderingDistance="NaN"', '<position x="1oops"/>', '<rotation qx="NaN" qy="0" qz="0" qw="1"/>',
    '<scale factor="NaN"/>', '<vertexBuffer usage="mistake"/>', '<indexBuffer useShadow="mistake"/>',
    '<subentities><subentity index="1"/></subentities>', '<subentities><subentity index="-1"/></subentities>',
    '<subentities><subentity renderQueuePriority="65536"/></subentities>',
    '<customParameters><customParameter x="1e40"/></customParameters>',
    '<noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks>',
    '<userData><property name="count" type="int" data="1.5"/></userData>',
    '<userData><property name="count" type="mistake" data="1"/></userData>'
  ];
  let rejected = 0, retries = 0;
  for (const reader of ['scene', 'model']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const failure of failures) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.lightingMode = mode;
    const borrowed = new THREE.MeshBasicMaterial({ color: 'red' }); let disposed = 0, mounts = 0;
    borrowed.addEventListener('dispose', () => disposed++); loader.materials.set('borrowed', borrowed);
    loader.adapters.resourceLocation = () => { mounts++; throw new Error('Unexpected resource effect'); };
    const definition = failure.startsWith('<') ? `<entity meshFile="body.mesh" material="borrowed">${failure}</entity>` : `<entity meshFile="body.mesh" material="borrowed" ${failure}/>`;
    const source = xml(wrap(reader, definition, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>')), original = source.toString(), before = requests.length;
    assert.throws(() => loader.parse(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), failure); rejected++;
    await assert.rejects(loader.parseAsync(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), failure); rejected++;
    assert.equal(requests.length, before); assert.equal(mounts, 0); assert.equal(disposed, 0); assert.equal(targetsDisposed, 0); assert.equal(source.toString(), original);
    const result = await loader.parseAsync(wrap(reader, '<entity name="body" meshFile="body.mesh" material="borrowed" queryFlags="2147483648"><vertexBuffer usage="dynamic"/><userData><property name="count" type="int" data="2"/></userData></entity>'));
    const entity = result.getObjectByName('body'); assert.equal(entity.userData.count, 2); assert.equal(entity.userData.ogreQueryFlags, 2147483648);
    let surfaces = 0; entity.traverse(object => { if (object.geometry) { surfaces++; assert.equal(object.geometry.attributes.position.usage, THREE.DynamicDrawUsage); assert.equal(object.material, borrowed); } });
    assert.equal(surfaces, 1); assert.equal(disposed, 0); retries++;
  }
  assert.equal(rejected, 704); assert.equal(retries, 352);
});

test('entity grammar diagnoses nested human errors exactly once and strict validation precedes resource effects', async t => {
  const requests = transport(t, { 'body.mesh.xml': meshXML('', submesh()) });
  const definition = '<entity name="body" meshFile="body.mesh" typo="1"><position typo="1"/><rotation><axis typo="1"/><angle typo="1"/></rotation><scale typo="1"/><vertexBuffer typo="1"/><subentities typo="1"><subentity index="0" typo="1"/></subentities><boneAttachments typo="1"/><userData><property name="count" type="int" data="2" typo="1"/></userData></entity>';
  const paths = ['entity/@typo', 'position/@typo', 'axis/@typo', 'angle/@typo', 'scale/@typo', 'vertexBuffer/@typo', 'subentities/@typo', 'subentity/@typo', 'boneAttachments/@typo', 'property/@typo'].sort();
  for (const reader of ['scene', 'model']) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(), source = wrap(reader, definition);
    const result = asynchronous ? await loader.parseAsync(source) : loader.parse(source)[reader];
    assert.equal(result.getObjectByName('body').userData.count, 2);
    assert.deepEqual(loader.diagnostics.map(entry => entry.path).sort(), paths);
    loader.strict = true; const before = requests.length;
    assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' }); await assert.rejects(loader.parseAsync(source), { code: 'E_UNSUPPORTED' });
    assert.equal(requests.length, before);
  }
});

test('CPU entity descriptions own policies and preflight only recognized selected attachment payloads', t => {
  t.mock.method(THREE.BufferGeometry.prototype, 'setAttribute', () => { throw new Error('Geometry allocated'); });
  t.mock.method(THREE.Material.prototype, 'clone', () => { throw new Error('Material allocated'); });
  const ctx = { ...context(), material: () => { throw new Error('Resource resolved'); }, allocated: new Set() };
  const source = xml('<scene><nodes><node><entity name="body"><vertexBuffer usage="dynamic"/><subentities><subentity index="0" materialName="external"/></subentities><boneAttachments><boneAttachment><entity visible="mistake"/></boneAttachment></boneAttachments><boneAttachments><boneAttachment><entity name="nested" queryFlags="2147483648"/></boneAttachment></boneAttachments></entity></node></nodes></scene>');
  const original = source.toString(), entity = source.getElementsByTagName('entity')[0], nested = source.getElementsByTagName('entity')[2], checked = validateEntities(source, ctx);
  assert.equal(checked.has(entity), true); assert.equal(checked.has(nested), true); assert.equal(checked.has(source.getElementsByTagName('entity')[1]), false);
  assert.equal(checked.get(entity).bufferPolicies.vertex.usage, 'dynamic'); assert.equal(checked.get(entity).overrides[0].getAttribute('materialName'), 'external');
  checked.get(entity).bufferPolicies.vertex.usage = 'local';
  assert.equal(validateEntityDescription(entity, ctx).bufferPolicies.vertex.usage, 'dynamic');
  assert.equal(source.toString(), original); assert.equal(ctx.allocated.size, 0);
  for (const owner of ['opaque', '__proto__', 'constructor', 'environment', 'staticGeometry', 'instancedGeometry']) {
    const ignored = xml(`<${owner}><node><entity visible="mistake"/></node><entity visible="mistake"/></${owner}>`);
    assert.equal(validateEntities(ignored, ctx).has(ignored.firstChild.firstChild), false);
  }
  const both = xml('<scene><nodes><modelInstance><entity/></modelInstance><node><node><entity/></node></node></nodes></scene>');
  const identities = Array.from(both.getElementsByTagName('entity'));
  assert.equal(identities.every(node => validateEntities(both, ctx).has(node)), true);
  const data = scene(xml('<scene/>'), ctx), destination = new THREE.Group();
  assert.throws(() => data.populate(xml('<boneAttachment><entity queryFlags="4294967296"/></boneAttachment>'), destination), { code: 'E_RANGE' });
  assert.equal(destination.children.length, 0);
  data.populate(xml('<boneAttachment><entity name="late" typo="1"><userData><property name="count" type="int" data="2" typo="1"/></userData></entity></boneAttachment>'), destination);
  assert.equal(destination.children[0].name, 'late'); assert.equal(ctx.diagnostics.filter(entry => entry.path === 'entity/@typo').length, 1);
  assert.equal(ctx.diagnostics.filter(entry => entry.path === 'property/@typo').length, 1); assert.equal(destination.children[0].userData.count, 2);
});

test('entity decoder preserves dialect selection, reset buffers, sparse/resized subentities and source mask defaults', () => {
  const source = xml('<entity queryFlags="0" visibilityFlags="0" static="manager" instanced="manager"><position x="2"/><position x="3"/><rotation angleX="0"/><scale factor="2"/><vertexBuffer usage="dynamic" useShadow="false"/><vertexBuffer/><indexBuffer/><subentities><subentity index="1" materialName="first"/><subentity index="1" materialName="last"/></subentities><subentities><subentity index="0" materialName="final"/></subentities><userData><property name="__proto__" type="int" data="2"/></userData></entity>');
  for (const dialect of ['ogremax', 'dotscene']) {
    const ctx = { ...context(), strict: true, sceneDialect: dialect }, description = validateEntityDescription(source, ctx);
    assert.equal(description.bufferPolicies.vertex.usage, dialect === 'ogremax' ? 'staticwriteonly' : 'dynamic');
    assert.equal(description.bufferPolicies.vertex.useShadow, dialect === 'ogremax'); assert.equal(description.bufferPolicies.index.useShadow, true);
    assert.equal(description.overrides.length, 1); assert.equal(description.overrides[0].getAttribute('materialName'), 'final');
    const root = scene(xml(`<scene><nodes><node>${source.toString()}</node></nodes></scene>`), ctx).root, entity = root.children[0].children[0].children[0];
    assert.equal(entity.position.x, dialect === 'ogremax' ? 3 : 2); assert.deepEqual(entity.scale.toArray(), [2, 2, 2]);
    assert.equal(entity.userData.ogreQueryFlags, 0xffffffff); assert.equal(entity.userData.ogreProperties.__proto__, 2); assert.equal({}.polluted, undefined);
  }
  const ignored = xml('<entity><position x="2"/><position x="mistake"/><vertexBuffer/><vertexBuffer usage="mistake"/></entity>');
  assert.doesNotThrow(() => validateEntityDescription(ignored, { ...context(), sceneDialect: 'dotscene' }));
  assert.throws(() => validateEntityDescription(ignored, context()), { code: 'E_FORMAT' });
});

test('nested/replaced entity descriptions reject before parent mesh and material dependencies', async t => {
  const requests = transport(t, {});
  for (const reader of ['scene', 'model']) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader();
    const attached = '<entity meshFile="missing"><boneAttachments><boneAttachment bone="root"><entity meshFile="alsoMissing"><userData><property name="count" type="int" data="0.5"/></userData></entity><camera/></boneAttachment></boneAttachments></entity>';
    const text = wrap(reader, attached);
    if (asynchronous) await assert.rejects(loader.parseAsync(text), { code: 'E_FORMAT' });
    else assert.throws(() => loader.parse(text), { code: 'E_FORMAT' });
    assert.equal(requests.length, 0);
  }
  for (const spelling of ['<position typo="1"><unknown/></position>', '<rotation typo="1"><axis typo="1"><unknown/></axis><angle typo="1"><unknown/></angle></rotation>', '<scale typo="1"><unknown/></scale>', '<boneAttachments typo="1"><unknown/></boneAttachments>']) {
    const source = xml(`<entity>${spelling}</entity>`), original = source.toString(), ctx = context();
    validateEntityDescription(source, ctx); assert.ok(ctx.diagnostics.length >= 2); assert.equal(source.toString(), original);
    assert.throws(() => validateEntityDescription(source, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

test('temporary manager entity preflight retains reduced setters, selected collections and ignored ordinary flags', async t => {
  const requests = transport(t, { 'body.mesh.xml': meshXML('', submesh()) });
  for (const tag of ['staticGeometry', 'instancedGeometry']) {
    const container = tag === 'staticGeometry' ? 'staticGeometries' : 'instancedGeometries';
    const wrapManager = members => `<scene><${container}><${tag} name="manager"><entities>${members}</entities></${tag}></${container}></scene>`;
    const loader = new OgreMaxLoader();
    const malformed = '<entity meshFile="body.mesh"><subentities><subentity index="1"/></subentities></entity>';
    const before = requests.length;
    await assert.rejects(loader.parseAsync(wrapManager(malformed)), { code: 'E_RANGE' }); assert.equal(requests.length, before);
    assert.throws(() => loader.parse(wrapManager(malformed)), { code: 'E_RANGE' });
    const selected = '<entity name="member" meshFile="body.mesh" visible="mistake" queryFlags="mistake"><vertexBuffer usage="mistake"/><boneAttachments typo="1"><boneAttachment><entity visible="mistake"/></boneAttachment></boneAttachments><subentities><subentity index="0" typo="1"/></subentities></entity>';
    const result = await loader.parseAsync(wrapManager(selected)); assert.ok(result.getObjectByName('manager'));
    assert.deepEqual(loader.diagnostics.map(entry => entry.path).sort(), ['boneAttachments/@typo', 'subentity/@typo']);
    const ignored = xml(`<scene><${container}><${tag} name="ignored"><entities>${malformed}</entities></${tag}></${container}><${container}><${tag} name="active"><entities>${malformed}</entities><entities><entity/></entities></${tag}></${container}></scene>`);
    const entities = Array.from(ignored.getElementsByTagName('entity')), checked = validateEntities(ignored, context());
    assert.equal(checked.has(entities[0]), false); assert.equal(checked.has(entities[1]), false); assert.equal(checked.has(entities[2]), true);
  }
  const data = scene(xml('<scene/>'), context()), group = new THREE.Group(); group.userData.ogre = { tag: 'staticGeometry' };
  data.populate(xml('<entities><entity/></entities>'), group); assert.equal(data.entities[0].batchMember, true); assert.equal(data.entities[0].bufferPolicies, null);
});

test('scene attachment snapshots reuse original entity policy and diagnostics without trusting unrelated copies', async t => {
  transport(t, { 'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)), 'body.skeleton.xml': skeletonXML(), 'child.mesh.xml': meshXML() });
  const attachment = '<boneAttachment bone="root"><entity name="child" meshFile="child.mesh" typo="1"><vertexBuffer usage="dynamic" typo="1"/><userData><property name="count" type="int" data="2" typo="1"/></userData></entity><position x="2"/><entity name="second" meshFile="child.mesh"/></boneAttachment>';
  const loader = new OgreMaxLoader();
  const result = await loader.parseAsync(wrap('scene', `<entity meshFile="body.mesh"><boneAttachments>${attachment}</boneAttachments></entity>`));
  assert.deepEqual(loader.diagnostics.map(entry => entry.path).sort(), ['entity/@typo', 'vertexBuffer/@typo', 'property/@typo'].sort());
  assert.equal(result.getObjectByName('child').userData.count, 2); assert.equal(result.getObjectByName('second').parent.position.x, 2);
  const source = xml(attachment), original = source.firstChild, parts = sceneAttachmentParts(source), first = parts[0].firstChild;
  assert.equal(sceneAttachmentSource(first), original); assert.equal(sceneAttachmentSource(first.firstChild), original.firstChild);
  assert.equal(sceneAttachmentSource(sceneAttachmentParts(parts[0])[0].firstChild), original);
  const unrelated = original.cloneNode(true); assert.equal(sceneAttachmentSource(unrelated), unrelated);
});
