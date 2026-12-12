import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { Resources, baseURL, resolveURL } from '../src/resources.js';
import { entryName, resourceName } from '../src/resource-locations.js';
import { adapterRequest } from '../src/adapters.js';
import { xml, transport, meshXML, submesh, skeletonXML, weights } from './helpers.js';

const locations = entries => xml(`<scene><resourceLocations>${entries}</resourceLocations></scene>`);
const location = (attributes = '', name = 'assets') => `<resourceLocation name="${name}" ${attributes}/>`;

test('filesystem location search retains actual dependency URLs, recursive materials and texture settings', async t => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  loader.resourceIndex.set('/world/assets/', ['geometry/a.mesh.xml', 'geometry/a.skeleton.xml', 'materials/shared.material', 'textures/diffuse.png']);
  const resources = {
    '/world/assets/geometry/a.mesh.xml': meshXML('<skeletonlink name="a.skeleton"/>', submesh(weights, 'material="test"')),
    '/world/assets/geometry/a.skeleton.xml': skeletonXML(),
    '/world/assets/materials/shared.material': 'material test { technique { pass { texture_unit {\ntexture diffuse.png\nscale 2 4\n} } } }'
  };
  const requests = transport(t, resources);
  const images = [];
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done, progress, fail) {
    images.push(url);
    const texture = new THREE.Texture();
    queueMicrotask(() => {
      if (url !== '/world/assets/textures/diffuse.png') { fail(Error('not found')); return; }
      texture.image = { width: 2, height: 2 }; done(texture);
    });
    return texture;
  });
  const root = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="assets" recursive="true"/></resourceLocations><nodes><node><entity meshFile="a.mesh"/></node></nodes></scene>', '/world/level.scene');
  let mesh; root.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  assert.ok(mesh); assert.equal(mesh.material.map.image.width, 2);
  assert.deepEqual(mesh.material.map.repeat.toArray(), [0.5, 0.25]);
  assert.equal(images.at(-1), '/world/assets/textures/diffuse.png');
  assert.ok(requests.some(r => r.url === '/world/assets/geometry/a.skeleton.xml'));
  assert.ok(!requests.some(r => /level\.material/.test(r.url)));
});

test('repeated resourceLocations blocks resolve dependencies through the public loader', async t => {
  const requests = transport(t, { '/world/second/tri.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const root = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="first"/></resourceLocations><resourceLocations><resourceLocation name="second"/></resourceLocations><nodes><node><entity meshFile="tri.mesh"/></node></nodes></scene>', '/world/level.scene');
  const meshes = []; root.traverse(object => { if (object.isMesh) meshes.push(object); });
  assert.equal(meshes.length, 1);
  assert.ok(requests.some(request => request.url === '/world/first/tri.mesh.xml'));
  assert.ok(requests.some(request => request.url === '/world/second/tri.mesh.xml'));
  assert.deepEqual(loader.diagnostics, []);
});

test('resource location field typos are reported or rejected in strict mode', async () => {
  const variants = [
    ['<resourceLocations wrong="1"/>', 'resourceLocations/@wrong'],
    ['<resourceLocations><resouceLocation name="assets"/></resourceLocations>', 'resourceLocations/resouceLocation'],
    ['<resourceLocations><resourceLocation name="assets" recusive="true"/></resourceLocations>', 'resourceLocation/@recusive'],
    ['<resourceLocations><resourceLocation name="assets"><unexpected/></resourceLocation></resourceLocations>', 'resourceLocation/unexpected']
  ];
  for (const [fragment, path] of variants) {
    const source = xml(`<scene>${fragment}</scene>`);
    const permissive = new Resources(new OgreMaxLoader());
    await permissive.locations.mount(source, 'level.scene');
    assert.ok(permissive.diagnostics.some(entry => entry.path === path), path);
    const loader = new OgreMaxLoader(); loader.strict = true;
    const strict = new Resources(loader);
    await assert.rejects(strict.locations.mount(source, 'level.scene'), { code: 'E_UNSUPPORTED' }, path);
  }
});

test('archive adapters only provide file bytes; XML models, skinning and material discovery stay native', async t => {
  const requests = transport(t, { '/world/assets.zip': new Uint8Array([80, 75]).buffer });
  const loader = new OgreMaxLoader(); let calls = 0;
  loader.adapters.resourceLocation = async request => {
    calls++; assert.equal(request.type, 'Zip'); assert.equal(request.recursive, true);
    assert.deepEqual(Array.from(new Uint8Array(await request.readBinary('assets.zip'))), [80, 75]);
    return new Map([
      ['models/a.model', '<model><entity meshFile="a.mesh"/></model>'],
      ['models/a.mesh.xml', new TextEncoder().encode(meshXML('<skeletonlink name="a.skeleton"/>', submesh(weights, 'material="test"')))],
      ['models/a.skeleton.xml', new Blob([skeletonXML()])],
      ['materials/test.material', 'material test { technique { pass { diffuse 1 0 0 } } }']
    ]);
  };
  const source = '<scene><resourceLocations>' + location('type="Zip" recursive="true"', 'assets.zip').repeat(2) + '</resourceLocations><nodes><modelInstance name="instance" modelName="a.model"/></nodes></scene>';
  const root = await loader.parseAsync(source, '/world/level.scene');
  let mesh; root.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  assert.ok(mesh); assert.equal(mesh.material.color.r, 1); assert.equal(mesh.material.color.g, 0);
  assert.equal(calls, 1);
  assert.equal(requests.filter(r => r.url === '/world/assets.zip').length, 1);
  assert.ok(!requests.some(r => r.url.startsWith('ogre-resource:')));
});

test('location catalogues enforce recursion boundaries, deterministic order and explicit absolute URLs', async t => {
  const loader = new OgreMaxLoader();
  loader.resourceIndex.set('/world/assets/', ['top.material', 'nested/other.material', 'nested/a.xml', 'else/a.xml']);
  const context = new Resources(loader);
  loader.resourceIndex.set('/world/assets/', ['later.material']);
  const nonrecursive = await context.locations.mount(locations(location()), '/world/level.scene');
  assert.deepEqual(nonrecursive, ['/world/assets/top.material']);
  assert.deepEqual(context.locations.candidates('a.xml', '/world/'), ['/world/a.xml', '/world/assets/a.xml']);
  await context.locations.mount(locations(location('recursive="true"')), '/world/level.scene');
  assert.deepEqual(context.locations.candidates('a.xml', '/world/'), ['/world/a.xml', '/world/assets/a.xml', '/world/assets/nested/a.xml', '/world/assets/else/a.xml']);
  assert.equal(context.locations.candidates('a.xml?v=2#asset', '/world/').at(-1), '/world/assets/else/a.xml?v=2#asset');
  for (const reference of ['/absolute.xml', 'https://host/a.xml', '//cdn/a.xml']) assert.deepEqual(context.locations.candidates(reference), [reference]);
  assert.equal(entryName('folder\\file.xml'), 'folder/file.xml');
  assert.equal(resourceName('https://host/a.xml?next=/folder'), 'a.xml?next=/folder');
  assert.equal(baseURL('https://host/a.xml?next=/folder'), 'https://host/');
  assert.equal(resolveURL('a.xml', '/assets/?token=x'), '/assets/a.xml');
  const requests = transport(t, { '/world/assets/nested/a.xml': 'first', '/world/assets/else/a.xml': 'second' });
  assert.equal((await context.locations.open('a.xml', '/world/')).data, 'first');
  assert.ok(!requests.some(r => r.url === '/world/assets/else/a.xml'));
  await assert.rejects(context.locations.open('missing.xml', '/world/'), error => error.code === 'E_IO' && error.meta.attempts.length === 2);
  const failure = new Error('not a transport error');
  t.mock.method(context, 'request', () => { throw failure; });
  await assert.rejects(context.locations.open('a.xml'), error => error === failure);
});

test('storage adapters validate outputs, unsafe paths and unavailable native archive decoding', async () => {
  for (const name of ['', '../a', '/a', 'a/../b', 'a//b', 'a/', 'C:\\a', 'http://host/a', '%2e%2e/a', 'a?x', 'a\u0000b']) assert.throws(() => entryName(name));
  assert.throws(() => entryName(null));
  const loader = new OgreMaxLoader(), context = new Resources(loader);
  await assert.rejects(context.locations.mount(locations(location('recursive="true"')), 'level.scene'), { code: 'E_ADAPTER' });
  await assert.rejects(context.locations.mount(locations(location('type="Zip"')), 'level.scene'), { code: 'E_ADAPTER' });
  for (const output of [7, new Map([['a.xml', 3]]), ['a\\b', 'a/b']]) {
    loader.adapters.resourceLocation = () => output;
    await assert.rejects(new Resources(loader).locations.mount(locations(location()), 'level.scene'), { code: 'E_ADAPTER' });
  }
  loader.adapters.resourceLocation = () => ['nested/a.xml'];
  const listed = new Resources(loader); await listed.locations.mount(locations(location('recursive="true"')), 'level.scene');
  assert.ok(listed.locations.candidates('a.xml').includes('assets/nested/a.xml'));
  loader.resourceMode = 'native';
  await assert.rejects(new Resources(loader).locations.mount(locations(location('type="Zip"')), 'level.scene'), { code: 'E_ADAPTER' });
  loader.resourceMode = 'adapter'; delete loader.adapters.resourceLocation;
  await assert.rejects(new Resources(loader).locations.mount(locations(location()), 'level.scene'), { code: 'E_ADAPTER' });
});

test('mounted text, bytes, views and blobs preserve typed reads and do not reach the network', async () => {
  const loader = new OgreMaxLoader();
  const bytes = new Uint8Array([0, 65, 66, 0]);
  const entries = new Map([['text', 'AB'], ['buffer', bytes.slice(1, 3).buffer], ['view', new DataView(bytes.buffer, 1, 2)], ['blob', new Blob(['AB'])]]);
  loader.adapters.resourceLocation = () => entries;
  const context = new Resources(loader);
  await context.locations.mount(locations(location('type="Zip"')), 'level.scene');
  for (const name of entries.keys()) {
    assert.equal(await context.text(`ogre-resource://0/${name}`), 'AB');
    const result = await context.binary(`ogre-resource://0/${name}`);
    assert.deepEqual(Array.from(new Uint8Array(result)), [65, 66]);
    assert.equal(await context.binary(`ogre-resource://0/${name}`), result);
  }
  await assert.rejects(context.text('ogre-resource://0/missing'), { code: 'E_IO' });
  assert.equal(await context.text('ogre-resource://0/text?v=2#asset'), 'AB');
  assert.throws(() => context.locations.imageURL('ogre-resource://0/missing'), { code: 'E_IO' });
  const request = adapterRequest('ogre-resource://0/file.xml', context);
  assert.equal(await request.readText('text'), 'AB');
  assert.deepEqual(Array.from(new Uint8Array(await request.readBinary('view'))), [65, 66]);
});

test('archive images decode through tracked object URLs, preserve sampler configuration and revoke temporary URLs', async t => {
  const loader = new OgreMaxLoader();
  loader.adapters.resourceLocation = () => new Map([
    ['image.png', new Uint8Array([1, 2])], ['blob', new Blob([new Uint8Array([3])])], ['binary.unknown', new Uint8Array([4])]
  ]);
  const context = new Resources(loader); await context.locations.mount(locations(location('type="Zip"')), 'level.scene');
  const created = [], revoked = [];
  t.mock.method(URL, 'createObjectURL', blob => { created.push(blob); return `blob:test-${created.length}`; });
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done) {
    const texture = new THREE.Texture(); texture.image = { width: 1, height: 1 };
    queueMicrotask(() => done(texture)); return texture;
  });
  for (const name of ['image.png?v=2#asset', 'blob', 'binary.unknown']) {
    const texture = context.textureResource(`ogre-resource://0/${name}`);
    texture.repeat.set(2, 3);
    await Promise.all(context.pending);
    assert.equal(texture.image.width, 1); assert.deepEqual(texture.repeat.toArray(), [2, 3]);
  }
  assert.equal(created[0].type, 'image/png'); assert.equal(created[2].type, 'application/octet-stream');
  assert.deepEqual(revoked, ['blob:test-1', 'blob:test-2', 'blob:test-3']);
  const runtimeTexture = new THREE.Texture(); context.namedTextures.set('rt', runtimeTexture);
  assert.equal(context.textureResource('rt'), runtimeTexture);
});

test('image lookup errors remain terminal, synchronous mistakes do not retry, and disposed operations stop searching', async t => {
  const loader = new OgreMaxLoader();
  const context = new Resources(loader); await context.locations.mount(locations(location()), 'level.scene');
  let requested = [];
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done, progress, fail) {
    requested.push(url); queueMicrotask(() => fail(Error('missing'))); return new THREE.Texture();
  });
  context.textureResource('missing.png');
  await assert.rejects(Promise.all(context.pending), error => error.code === 'E_IO' && error.meta.attempts.length === 2);
  assert.deepEqual(requested, ['missing.png', 'assets/missing.png']);
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => ({}));
  const bad = new Resources(loader); await bad.locations.mount(locations(location()), 'level.scene');
  bad.textureResource('bad.png'); await assert.rejects(Promise.all(bad.pending), { code: 'E_RUNTIME' });
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => { throw Error('synchronous failure'); });
  const throwing = new Resources(loader); await throwing.locations.mount(locations(location()), 'level.scene');
  throwing.textureResource('missing.png'); await assert.rejects(Promise.all(throwing.pending), { code: 'E_IO' });
  let complete; let disposalCount = 0;
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done) {
    const texture = new THREE.Texture(); texture.addEventListener('dispose', () => disposalCount++);
    complete = () => done(texture); return texture;
  });
  const cancelled = new Resources(loader); await cancelled.locations.mount(locations(location()), 'level.scene');
  cancelled.textureResource('late.png'); cancelled.dispose(); complete();
  await assert.rejects(Promise.all(cancelled.pending), { code: 'E_RUNTIME' });
  assert.equal(disposalCount, 1); assert.equal(cancelled.allocated.size, 0);
  assert.throws(() => cancelled.startTexture('late.png'), { code: 'E_RUNTIME' });
  loader.resourceIndex = {};
  assert.throws(() => new Resources(loader), { code: 'E_RUNTIME' });
});

test('material scripts found by catalogue and externals are parsed once, and malformed found XML never falls through', async t => {
  const loader = new OgreMaxLoader(); let converted = 0;
  loader.resourceIndex.set('assets/', ['shared.material']);
  loader.adapters.material = () => { converted++; const m = new THREE.MeshBasicMaterial(); m.name = 'test'; return [m]; };
  const requests = transport(t, { 'assets/shared.material': 'material', 'a.mesh.xml': '<wrong/>', 'assets/a.mesh.xml': meshXML() });
  await loader.parseAsync('<scene><resourceLocations><resourceLocation name="assets"/></resourceLocations><externals><item type="material"><file name="assets/shared.material"/></item></externals></scene>', 'level.scene');
  assert.equal(converted, 1); assert.equal(requests.filter(r => r.url === 'assets/shared.material').length, 1);
  await assert.rejects(loader.parseAsync('<scene><resourceLocations><resourceLocation name="assets"/></resourceLocations><nodes><node><entity meshFile="a.mesh"/></node></nodes></scene>', 'level.scene'), { code: 'E_XML' });
  assert.ok(!requests.some(r => r.url === 'assets/a.mesh.xml'));
});
