import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreSubMesh } from '../OgreMaxLoader.js';
import { submeshNames } from '../src/submesh-names.js';
import { xml, meshXML, submesh, context, transport, weights, skeletonXML } from './helpers.js';
import { mesh } from '../src/geometry.js';

test('XML submesh aliases preserve many-to-one, last destination, empty/prototype names and independent cloned lookups', async () => {
  const names = '<submeshnames><submeshname name="first" index="0"/><submeshname name="alias" index="0"/><submeshname name="first" index="1"/><submeshname name="" index="1"/><submeshname name="__proto__" index="0"/><submeshname name="constructor" index="1"/></submeshnames><submeshnames><submeshname name="ignored" index="0"/></submeshnames>';
  const source = meshXML(names, submesh() + submesh());
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      for (const object of [root, root.clone(), new THREE.ObjectLoader().parse(root.toJSON())]) {
        for (const [name, index] of [['first', 1], ['alias', 0], ['', 1], ['__proto__', 0], ['constructor', 1]]) assert.equal(getOgreSubMesh(object, name), object.children[index]);
        assert.throws(() => getOgreSubMesh(object, 'ignored'), { code: 'E_FORMAT' });
        assert.throws(() => getOgreSubMesh(object, 'toString'), { code: 'E_FORMAT' });
        assert.throws(() => getOgreSubMesh(object, 'First'), { code: 'E_FORMAT' });
      }
      const copy = root.clone(); copy.userData.ogreSubMeshNames.alias = 1;
      assert.equal(getOgreSubMesh(copy, 'alias'), copy.children[1]); assert.equal(getOgreSubMesh(root, 'alias'), root.children[0]);
      for (const invalid of [undefined, null, NaN, Infinity, -1, 0.5, '0', 65536]) {
        copy.userData.ogreSubMeshNames.alias = invalid;
        assert.throws(() => getOgreSubMesh(copy, 'alias'), { code: 'E_RANGE' });
      }
      const lod = new THREE.LOD(); lod.addLevel(root, 0); lod.addLevel(root.clone(), 10);
      assert.equal(getOgreSubMesh(lod, 'first'), root.children[1]);
      assert.throws(() => getOgreSubMesh(new THREE.LOD(), 'first'), { code: 'E_FORMAT' });
      copy.remove(copy.children[0]); assert.throws(() => getOgreSubMesh(copy, '__proto__'), { code: 'E_RANGE' });
    }
  }
  for (const [root, name] of [[null, 'x'], [{}, 'x'], [new THREE.Group(), 1], [new THREE.Group(), 'x']]) assert.throws(() => getOgreSubMesh(root, name), { code: 'E_FORMAT' });
});

test('submesh name vocabulary validates ignored containers before allocation and rejects human index errors', async () => {
  for (const [block, path] of [
    ['<submeshnames typo="1"><submeshname name="ok" index="0"/></submeshnames>', 'submeshnames/@typo'],
    ['<submeshnames><submeshname name="ok" index="0" typo="1"/></submeshnames>', 'submeshname/@typo'],
    ['<submeshnames><submeshname name="ok" index="0"><nested/></submeshname></submeshnames>', 'submeshname/nested'],
    ['<submeshnames><submeshname name="ok" index="0"/><constructor/></submeshnames>', 'submeshnames/constructor']
  ]) {
    const source = meshXML('<submeshnames><submeshname name="kept" index="0"/></submeshnames>' + block);
    const node = xml(source), original = node.toString(), ctx = context();
    const result = submeshNames(node, 1, ctx); assert.deepEqual(result.aliases, { kept: 0 });
    assert.ok(ctx.diagnostics.some(record => record.path === path)); assert.equal(node.toString(), original);
    const allocation = { ...context(), strict: true, allocated: new Set() };
    assert.throws(() => mesh(node, allocation), { code: 'E_UNSUPPORTED' }); assert.equal(allocation.allocated.size, 0);
    for (const strict of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = strict;
      if (strict) { assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' }); await assert.rejects(loader.parseAsync(source), { code: 'E_UNSUPPORTED' }); }
      else { assert.equal(getOgreSubMesh(loader.parse(source).mesh, 'kept').userData.materialSlot, 0); assert.equal(getOgreSubMesh(await loader.parseAsync(source), 'kept').userData.materialSlot, 0); }
    }
  }
  for (const [entry, code] of [['index="0"', 'E_XML'], ['name="bad"', 'E_FORMAT'], ['name="bad" index="-1"', 'E_RANGE'], ['name="bad" index="1.5"', 'E_RANGE'], ['name="bad" index="1"', 'E_RANGE'], ['name="bad" index="NaN"', 'E_FORMAT'], ['name="bad" index="65536"', 'E_RANGE'], ['name="bad" index="9007199254740992"', 'E_RANGE']]) {
    for (const later of [false, true]) {
      const source = meshXML(`${later ? '<submeshnames/>' : ''}<submeshnames><submeshname ${entry}/></submeshnames>`);
      for (const strict of [false, true]) {
        const loader = new OgreMaxLoader(); loader.strict = strict;
        assert.throws(() => loader.parse(source), { code }); await assert.rejects(loader.parseAsync(source), { code });
      }
    }
  }
  assert.deepEqual(submeshNames(xml('<mesh/>'), 0, context()).aliases, {});
  assert.deepEqual(submeshNames(xml('<mesh><submeshnames><submeshname name="limit" index="65535"/></submeshnames></mesh>'), 65536, context()).aliases, { limit: 65535 });
  assert.throws(() => submeshNames(xml('<mesh><submeshnames><submeshname name="excess" index="65536"/></submeshnames></mesh>'), 65537, context()), { code: 'E_RANGE' });
});

test('public skeleton-bound and generated LOD submeshes retain aliases through replacement and clone', async t => {
  transport(t, { 'body.skeleton.xml': skeletonXML() });
  const names = '<submeshnames><submeshname name="skin" index="0"/><submeshname name="alias" index="0"/><submeshname name="other" index="1"/></submeshnames>';
  const levels = '<levelofdetail strategy="Distance" numlevels="2"><lodgenerated value="10"><lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="1" v3="2"/></lodfacelist></lodgenerated></levelofdetail>';
  for (const strict of [false, true]) for (const lod of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const root = await loader.parseAsync(meshXML(names + '<skeletonlink name="body.skeleton"/>' + (lod ? levels : ''), submesh(weights) + submesh(weights)), 'body.mesh');
    for (const current of [root, root.clone()]) {
      const skin = getOgreSubMesh(current, 'skin'); assert.ok(skin.isSkinnedMesh);
      assert.equal(getOgreSubMesh(current, 'alias'), skin); assert.notEqual(getOgreSubMesh(current, 'other'), skin);
      assert.equal(skin.userData.materialSlot, 0);
      if (lod) assert.equal(skin, current.levels[0].object.children.find(object => object.userData.materialSlot === 0));
      else assert.equal(skin, current.children.find(object => object.userData.materialSlot === 0));
    }
  }
});
