import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { registerTerrainMorph, updateTerrainMorph } from '../src/terrain-morph.js';

const geometry = () => {
  const result = new THREE.PlaneGeometry(2, 2);
  result.setAttribute('ogreTerrainDelta', new THREE.Float32BufferAttribute(Array(result.attributes.position.count).fill([2, 0]).flat(), 2));
  return result;
};
const shader = () => ({ uniforms: {}, vertexShader: '#include <project_vertex>\n#include <logdepthbuf_vertex>' });

test('terrain morph rejects GPU-incompatible delta storage before material allocation and accepts per-vertex float inputs', () => {
  const values = [2, 0, 2, 0, 2, 0, 2, 0];
  const forcedInteger = new THREE.Float32BufferAttribute(values, 2); forcedInteger.gpuType = THREE.IntType;
  for (const attribute of [
    new THREE.BufferAttribute(new Float64Array(values), 2),
    new THREE.Int32BufferAttribute(values, 2), new THREE.Uint32BufferAttribute(values, 2),
    forcedInteger, new THREE.InstancedBufferAttribute(new Float32Array(values), 2),
    new THREE.InterleavedBufferAttribute(new THREE.InstancedInterleavedBuffer(new Float32Array(values), 2), 2, 0)
  ]) {
    const mesh = new THREE.Mesh(geometry()), context = { allocated: new Set() };
    mesh.geometry.setAttribute('ogreTerrainDelta', attribute);
    assert.throws(() => registerTerrainMorph(mesh, context), { code: 'E_ADAPTER' });
    assert.equal(context.allocated.size, 0);
  }
  for (const attribute of [
    new THREE.Float32BufferAttribute(values, 2),
    new THREE.Float16BufferAttribute(values.map(THREE.DataUtils.toHalfFloat), 2),
    new THREE.Int8BufferAttribute(values, 2), new THREE.Uint8BufferAttribute(values, 2),
    new THREE.Uint8ClampedBufferAttribute(values, 2), new THREE.Int16BufferAttribute(values, 2),
    new THREE.Uint16BufferAttribute(values, 2),
    new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(values), 2), 2, 0)
  ]) {
    const mesh = new THREE.Mesh(geometry()), context = { allocated: new Set() };
    mesh.geometry.setAttribute('ogreTerrainDelta', attribute);
    const before = Array.from(attribute.array);
    const record = registerTerrainMorph(mesh, context); updateTerrainMorph(mesh);
    const program = shader(); mesh.material.onBeforeCompile(program, {});
    assert.equal(program.uniforms.ogreTerrainMorph, record);
    assert.deepEqual(Array.from(attribute.array), before, 'registration does not rewrite adapter storage');
  }
});

test('XML terrain rejects incompatible GPU storage with exact rollback and permits a corrected retry', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  const borrowed = new THREE.MeshBasicMaterial(); loader.materials.set('borrowedDelta', borrowed);
  let borrowedDisposed = 0; borrowed.addEventListener('dispose', () => borrowedDisposed++);
  let invalid = true; const disposed = [], attempts = [];
  loader.adapters.terrain = () => {
    const object = new THREE.Group(), objects = [];
    for (let i = 0; i < 3; i++) {
      const decoded = geometry(), index = disposed.length; disposed.push(0);
      decoded.addEventListener('dispose', () => disposed[index]++);
      if (invalid) decoded.setAttribute('ogreTerrainDelta', new THREE.BufferAttribute(new Float64Array([2, 0, 2, 0, 2, 0, 2, 0]), 2));
      const mesh = new THREE.Mesh(decoded, borrowed); objects.push(mesh); object.add(mesh);
    }
    attempts.push(objects);
    return { object, terrainTree: { morph: true, root: {
      centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
      radius: 2, attached: true, baseLod: 0, levels: [1, 2, 3], children: [], objects
    } } };
  };
  const xml = '<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="2"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>';
  await assert.rejects(loader.parseAsync(xml), { code: 'E_ADAPTER' });
  assert.deepEqual(disposed, [1, 1, 1]); assert.equal(borrowedDisposed, 0);
  assert.ok(attempts[0].every(mesh => mesh.material === borrowed));
  invalid = false; const root = await loader.parseAsync(xml);
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100); camera.position.z = 20; camera.userData.ogreViewport = { height: 40 };
  root.updateMatrixWorld(true); camera.updateMatrixWorld(true); root.onBeforeRender({}, root, camera);
  assert.deepEqual(disposed, [1, 1, 1, 0, 0, 0]); assert.equal(borrowedDisposed, 0);
  assert.deepEqual(attempts[1].map(mesh => mesh.visible), [false, true, false]);
  const program = shader(); attempts[1][1].material.onBeforeCompile(program, {});
  assert.ok(Math.abs(program.uniforms.ogreTerrainMorph.value.x - 0.6) < 1e-12);
});

test('terrain morph owns independent material variants, preserves source hooks and injects source clip-Y operation', () => {
  const source = new THREE.MeshBasicMaterial(); let calls = 0;
  source.onBeforeCompile = function(program) { calls++; assert.notEqual(this, source); program.uniforms.previous = { value: 4 }; };
  source.customProgramCacheKey = () => 'caller-key';
  const context = { allocated: new Set() }, root = new THREE.Group();
  const meshes = [new THREE.Mesh(geometry(), source), new THREE.Mesh(geometry(), source)]; root.add(...meshes);
  const records = meshes.map(mesh => registerTerrainMorph(mesh, context));
  records[0].value.set(0.6, 2); records[1].value.set(1, 1);
  updateTerrainMorph(root);
  assert.notEqual(meshes[0].material, source); assert.notEqual(meshes[0].material, meshes[1].material);
  for (let i = 0; i < 2; i++) {
    const program = shader(); meshes[i].material.onBeforeCompile(program, {});
    assert.equal(program.uniforms.ogreTerrainMorph, records[i]); assert.equal(program.uniforms.previous.value, 4);
    assert.ok(program.vertexShader.includes('gl_Position.y += ogreTerrainDelta.x'));
    assert.ok(program.vertexShader.indexOf('gl_Position.y +=') < program.vertexShader.indexOf('logdepthbuf_vertex'));
    assert.equal(meshes[i].material.customProgramCacheKey(), 'caller-key|ogre-terrain-morph:clip-y:v1');
  }
  assert.equal(calls, 2); assert.equal(context.allocated.size, 2); assert.equal(source.customProgramCacheKey(), 'caller-key');
  const first = meshes[0].material; updateTerrainMorph(root); assert.equal(meshes[0].material, first); assert.equal(context.allocated.size, 2);
  meshes[0].material = source; updateTerrainMorph(root); assert.equal(meshes[0].material, first);
});

test('terrain morph supports compatible shader/material arrays while collisions and invalid streams fail', () => {
  const compatible = new THREE.ShaderMaterial({ vertexShader: '#include <project_vertex>', uniforms: { caller: { value: 3 } }, glslVersion: THREE.GLSL3 });
  const mesh = new THREE.Mesh(geometry(), [compatible, new THREE.MeshBasicMaterial()]), context = { allocated: new Set() };
  const record = registerTerrainMorph(mesh, context); updateTerrainMorph(mesh);
  assert.equal(mesh.material[0].uniforms.ogreTerrainMorph, record); assert.equal(compatible.uniforms.ogreTerrainMorph, undefined);
  const program = shader(); program.uniforms.ogreTerrainMorph = record;
  mesh.material[0].onBeforeCompile(program, {}); assert.ok(program.vertexShader.startsWith('in vec2 ogreTerrainDelta;'));
  for (const original of [null, new THREE.ShaderMaterial({ vertexShader: 'void main(){}' }), new THREE.ShaderMaterial({ vertexShader: '#include <project_vertex>', uniforms: { ogreTerrainMorph: { value: 3 } } })]) {
    const invalid = new THREE.Mesh(geometry(), original); registerTerrainMorph(invalid, context);
    assert.throws(() => updateTerrainMorph(invalid), { code: 'E_ADAPTER' }); assert.equal(invalid.material, original);
  }
  for (const delta of [undefined, new THREE.Float32BufferAttribute([1, 0], 2), new THREE.Float32BufferAttribute(Array(12).fill(0), 3), new THREE.Float32BufferAttribute([NaN, 0, 1, 0, 1, 0, 1, 0], 2), new THREE.Float32BufferAttribute([1, -1, 1, 0, 1, 0, 1, 0], 2), new THREE.Float32BufferAttribute([1, 0.5, 1, 0, 1, 0, 1, 0], 2), new THREE.Float32BufferAttribute(Array(8).fill(0), 2, true)]) {
    const invalid = new THREE.Mesh(geometry()); if (delta) invalid.geometry.setAttribute('ogreTerrainDelta', delta); else invalid.geometry.deleteAttribute('ogreTerrainDelta');
    assert.throws(() => registerTerrainMorph(invalid, context), { code: 'E_ADAPTER' });
  }
  assert.throws(() => registerTerrainMorph(new THREE.Mesh(), context), { code: 'E_ADAPTER' });
  assert.throws(() => registerTerrainMorph(new THREE.Mesh(geometry()), {}), { code: 'E_ADAPTER' });
});

test('XML quadtree morph parameters reach material variants and recover across finite/zero error', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  const source = new THREE.MeshBasicMaterial({ color: 0xff0000 }), composite = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  loader.materials.set('borrowed', source); loader.materials.set('composite', composite);
  let objects;
  loader.adapters.terrain = () => {
    const object = new THREE.Group(); objects = [0, 1, 2].map(() => new THREE.Mesh(geometry(), source)); object.add(...objects);
    return { object, terrainComposite: objects.map(mesh => ({ mesh, origin: object, radius: 2, detail: source, composite })), terrainTree: { morph: true, root: {
      centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
      radius: 2, attached: true, baseLod: 0, levels: [1, 2, 3], children: [], objects
    } } };
  };
  const root = await loader.parseAsync('<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="2" tuningCompositeMapDistance="4"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>');
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100); camera.position.z = 20; camera.userData.ogreViewport = { height: 40 };
  root.updateMatrixWorld(true); camera.updateMatrixWorld(true); root.onBeforeRender({}, root, camera);
  const program = shader(); objects[1].material.onBeforeCompile(program, {});
  assert.ok(Math.abs(program.uniforms.ogreTerrainMorph.value.x - 0.6) < 1e-12); assert.equal(program.uniforms.ogreTerrainMorph.value.y, 2);
  assert.deepEqual(objects.map(mesh => mesh.visible), [false, true, false]);
  const farVariant = objects[1].material;
  assert.equal(farVariant.color.getHex(), 0x00ff00); assert.notEqual(farVariant, composite);
  root.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = 0; root.onBeforeRender({}, root, camera);
  const zeroProgram = shader(); objects[0].material.onBeforeCompile(zeroProgram, {});
  assert.deepEqual(zeroProgram.uniforms.ogreTerrainMorph.value.toArray(), [1, 1]);
  root.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = 2; root.onBeforeRender({}, root, camera);
  assert.ok(Math.abs(program.uniforms.ogreTerrainMorph.value.x - 0.6) < 1e-12);
  assert.equal(objects[1].material, farVariant, 'composite selection recovers the same morph variant');
  camera.position.z = 3; camera.updateMatrixWorld(true); root.onBeforeRender({}, root, camera);
  assert.equal(objects[0].material.color.getHex(), 0xff0000); assert.notEqual(objects[0].material, source);
  assert.deepEqual(program.uniforms.ogreTerrainMorph.value.toArray(), [0, 1]);
  assert.equal(source.onBeforeCompile.toString().includes('ogreTerrain'), false);
});

test('terrain morph compiler failures preserve source and material planning failures preserve previous selections', () => {
  const context = { allocated: new Set() };
  for (const mutate of [
    program => { program.vertexShader = 'void main(){}'; },
    program => { program.vertexShader += '\n#include <project_vertex>'; },
    program => { program.vertexShader += '\nattribute vec2 ogreTerrainDelta;'; },
    program => { program.uniforms.ogreTerrainMorph = { value: new THREE.Vector2() }; }
  ]) {
    const source = new THREE.MeshBasicMaterial(); source.onBeforeCompile = mutate;
    const mesh = new THREE.Mesh(geometry(), source); registerTerrainMorph(mesh, context); updateTerrainMorph(mesh);
    const program = shader(); assert.throws(() => mesh.material.onBeforeCompile(program, {}), { code: 'E_ADAPTER' });
    assert.equal(source.onBeforeCompile, mutate); assert.equal(source.uniforms, undefined);
  }
  const root = new THREE.Group(), valid = new THREE.Mesh(geometry()), invalid = new THREE.Mesh(geometry(), new THREE.ShaderMaterial({ vertexShader: 'void main(){}' })); root.add(valid, invalid);
  registerTerrainMorph(valid, context); registerTerrainMorph(invalid, context);
  const material = valid.material; assert.throws(() => updateTerrainMorph(root), { code: 'E_ADAPTER' });
  assert.equal(valid.material, material, 'later material failure must not commit an earlier material replacement');
  assert.ok(context.allocated.size >= 5, 'created variants remain retained for cleanup even on failure');
});

test('terrain morph projection stage ignores commented includes and rejects real reserved identifiers', () => {
  const context = { allocated: new Set() };
  for (const value of [null, 3]) {
    const source = new THREE.ShaderMaterial(); source.vertexShader = value;
    const mesh = new THREE.Mesh(geometry(), source); registerTerrainMorph(mesh, context);
    assert.throws(() => updateTerrainMorph(mesh), { code: 'E_ADAPTER' });
  }
  for (const vertexShader of ['// #include <project_vertex>\nvoid main(){}', '/*\n#include <project_vertex>\n*/\nvoid main(){}']) {
    const source = new THREE.ShaderMaterial({ vertexShader }), mesh = new THREE.Mesh(geometry(), source);
    registerTerrainMorph(mesh, context);
    assert.throws(() => updateTerrainMorph(mesh), { code: 'E_ADAPTER' }, 'a comment must not masquerade as a projection stage');
  }
  const source = new THREE.ShaderMaterial({ vertexShader: '// ogreTerrainDelta\n/* #include <project_vertex> */\n#include <project_vertex>' });
  const mesh = new THREE.Mesh(geometry(), source); registerTerrainMorph(mesh, context); updateTerrainMorph(mesh);
  const program = { uniforms: {}, vertexShader: source.vertexShader }; mesh.material.onBeforeCompile(program, {});
  assert.equal(program.vertexShader.split('gl_Position.y +=').length, 2);
  assert.ok(program.vertexShader.indexOf('gl_Position.y +=') > program.vertexShader.indexOf('*/'));
  const reserved = new THREE.MeshBasicMaterial(); reserved.onBeforeCompile = program => { program.vertexShader = 'uniform vec2 ogreTerrainMorph;\n' + program.vertexShader; };
  const collision = new THREE.Mesh(geometry(), reserved); registerTerrainMorph(collision, context); updateTerrainMorph(collision);
  assert.throws(() => collision.material.onBeforeCompile(shader(), {}), { code: 'E_ADAPTER' });
});
