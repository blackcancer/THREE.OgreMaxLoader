import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, geo, weights, meshXML, submesh, bone, skeletonXML, materialXML, transport } from './helpers.js';
import { number, documentRoot } from '../src/xml.js';
import { geometry, assignments } from '../src/geometry.js';
import { OgreMaxLoader, DotMaterialLoader } from '../OgreMaxLoader.js';
import { Resources } from '../src/resources.js';

test('human numeric mistakes reject; signed decimals, exponents and signed zero remain valid', () => {
  for (const token of ['', ' ', '1,5', '1.2.3', '12px', '1e', 'e4', '--1', '++1', 'NaN', 'Infinity', '-Infinity', '0x10', '0b10', '1_000', '1e309']) {
    assert.throws(() => number(xml(`<n value="${token}"/>`), 'value'), { code: 'E_FORMAT' }, token);
  }
  for (const [token, expected] of [[' +.5 ', 0.5], ['1.', 1], ['-0', -0], ['1E-3', 0.001], ['2e+2', 200], ['0003', 3]]) assert.ok(Object.is(number(xml(`<n v="${token}"/>`), 'v'), expected));
  for (const input of [undefined, {}, { documentElement: {} }, '<x/><y/>', '', ' ', '<x a="1" a="2"/>']) assert.throws(() => documentRoot(input), { code: 'E_XML' });
});

test('float32 overflow, empty geometry and exact influence boundaries are validated', () => {
  assert.throws(() => geometry(xml(geo.replace('x="1"', 'x="1e100"'))), /overflows Float32/);
  // The source reader explicitly returns for vertexcount zero; negative counts
  // remain deliberate human-input errors, not a reason to reject valid empties.
  assert.equal(geometry(xml('<geometry vertexcount="0"><vertexbuffer positions="true"/></geometry>')).attributes.position.count, 0);
  assert.throws(() => geometry(xml('<geometry vertexcount="-1"><vertexbuffer positions="true"/></geometry>')), { code: 'E_RANGE' });
  const four = '<boneassignments>' + [0, 1, 2].flatMap(v => [0, 1, 2, 65535].map(b => `<vertexboneassignment vertexindex="${v}" boneindex="${b}" weight="0.25"/>`)).join('') + '</boneassignments>';
  const g = geometry(xml(geo)); assignments(xml(four), g);
  assert.equal(g.attributes.skinIndex.getW(0), 65535); assert.equal(g.attributes.skinWeight.getW(0), 0.25);
  const fifth = four.replace('</boneassignments>', '<vertexboneassignment vertexindex="0" boneindex="3" weight="1"/></boneassignments>');
  const reduced = geometry(xml(geo)); assignments(xml(fifth), reduced);
  assert.deepEqual(Array.from(reduced.attributes.skinIndex.array.slice(0, 4)), [1, 2, 65535, 3]);
  assert.ok(Math.abs(reduced.attributes.skinWeight.getW(0) - 4 / 7) < 1e-6);
  const duplicate = weights.replace('</boneassignments>', '<vertexboneassignment vertexindex="0" boneindex="0" weight="1"/></boneassignments>');
  const repeated = geometry(xml(geo)); assignments(xml(duplicate), repeated);
  assert.deepEqual(Array.from(repeated.attributes.skinWeight.array.slice(0, 4)), [0.5, 0.5, 0, 0]);
  for (const token of ['1e100', '1e-100', '-1e-100']) assert.throws(() => assignments(xml(weights.replaceAll('weight="1"', `weight="${token}"`)), geometry(xml(geo))));
});

test('material human errors reject instead of silently disabling features', () => {
  const loader = new DotMaterialLoader();
  const bad = ['depth_check of', 'depth_write true', 'colour_write yes', 'lighting OFF', 'alpha_to_coverage 1', 'shading smoth', 'polygon_mode wire', 'diffuse 1 1 1 -0.1', 'diffuse 1 1 1 1.1', 'diffuse 1 1 1 1 7', 'specular 1 1 1 -1', 'ambient 1 1', 'alpha_rejection greater -1', 'alpha_rejection greater 256', 'diffuse 0x10 1 1', 'texture_unit {\ntexture a.png\nscale 0 1\n}', 'texture_unit {\ntexture a.png\nscroll 1\n}', 'texture_unit {\ntexture a.png\nmax_anisotropy 0\n}', 'texture_unit {\ntexture a.png\nmax_anisotropy 1.5\n}'];
  for (const directive of bad) assert.throws(() => loader.parse(materialXML(directive)), directive);
  assert.throws(() => loader.parse('material x { /* forgotten terminator'), { code: 'E_FORMAT' });
  assert.throws(() => loader.parse('material "bad\\q" { technique { pass {} } }'), { code: 'E_FORMAT' });
  for (const alpha of [0, 1]) assert.equal(loader.parse(materialXML(`diffuse 1 1 1 ${alpha}`))[0].opacity, alpha);
  assert.equal(loader.parse(materialXML('specular 0 0 0 0'))[0].shininess, 0);
});

test('seeded valid numeric geometry cases remain finite and invalid mutations reject', () => {
  let state = 0x5eed;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
  const loader = new OgreMaxLoader();
  for (let i = 0; i < 80; i++) {
    const x = ((random() - 0.5) * 1e4).toExponential(8);
    const source = meshXML().replace('x="1"', `x="${x}"`);
    const data = loader.parse(source).mesh.children[0];
    assert.ok(data.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(Number.isFinite(data.geometry.boundingSphere.radius));
    const wrong = source.replace('v3="2"', `v3="${3 + Math.floor(random() * 1e6)}"`);
    assert.throws(() => loader.parse(wrong), { code: 'E_RANGE' });
  }
});

test('synchronous image transport failures preserve cause and caller-owned materials survive rollback', () => {
  const loader = new OgreMaxLoader(); const borrowed = new THREE.MeshPhongMaterial(); let disposed = 0;
  borrowed.addEventListener('dispose', () => disposed++); loader.materials.set('borrowed', borrowed);
  const context = new Resources(loader); context.retain(new THREE.Mesh(new THREE.BufferGeometry(), borrowed)); context.dispose(); context.dispose();
  assert.equal(disposed, 0);
  const cause = Error('image transport threw');
  loader.textureLoader = { setCrossOrigin() {}, load() { throw cause; } };
  assert.throws(() => new Resources(loader).texture('a.png'), error => error.code === 'E_IO' && error.meta.cause === cause);
  loader.textureLoader = { setCrossOrigin() {}, load() {} };
  assert.throws(() => new Resources(loader).texture('a.png'), { code: 'E_RUNTIME' });
});

test('late image errors and throwing error callbacks never trigger success or unhandled rejection', async t => {
  transport(t, { 'x.material': materialXML('texture_unit { texture a.png }\ntexture_unit { texture b.png }') });
  const loader = new DotMaterialLoader(); const failures = []; let success = 0, errors = 0;
  loader.textureLoader = { setCrossOrigin() {}, load(url, done, progress, fail) { failures.push(fail); return new THREE.Texture(); } };
  const unhandled = []; const observer = reason => unhandled.push(reason); process.on('unhandledRejection', observer);
  try {
    const pending = loader.load('x.material', () => success++, undefined, () => { errors++; throw Error('observer'); });
    await new Promise(resolve => setImmediate(resolve));
    failures[0](Error('first')); await assert.rejects(pending, { code: 'E_IO' });
    failures[1](Error('late')); await new Promise(resolve => setImmediate(resolve));
    assert.equal(success, 0); assert.equal(errors, 1); assert.deepEqual(unhandled, []);
  } finally { process.off('unhandledRejection', observer); }
});

test('separate animated entities never share bone state even when source URLs are cached', async t => {
  transport(t, {
    's.scene': '<scene><nodes><node><entity name="one" meshFile="s.mesh"/><entity name="two" meshFile="s.mesh"/></node></nodes></scene>',
    's.mesh.xml': meshXML('<skeletonlink name="s.skeleton"/>', submesh(weights)),
    's.skeleton.xml': skeletonXML('', bone())
  });
  const scene = await new OgreMaxLoader().load('s.scene');
  const one = scene.getObjectByName('one').getObjectByName('root');
  const two = scene.getObjectByName('two').getObjectByName('root');
  assert.notEqual(one, two); one.position.x = 99; assert.equal(two.position.x, 0);
});

test('entity overrides replace old passes instead of leaving stale draws behind', async t => {
  transport(t, { 'm.mesh.xml': meshXML('', submesh('', 'material="multi"')) });
  const loader = new OgreMaxLoader();
  const first = new THREE.MeshPhongMaterial(); first.userData.passes = [new THREE.MeshPhongMaterial()];
  loader.materials.set('multi', first); loader.materials.set('single', new THREE.MeshPhongMaterial());
  const scene = await loader.parseAsync('<scene><nodes><node><entity name="e" meshFile="m.mesh"><subentities><subentity index="0" materialName="single"/></subentities></entity></node></nodes></scene>', 's.scene');
  const mesh = scene.getObjectByName('e').children[0].children[0];
  assert.equal(mesh.material, loader.materials.get('single')); assert.equal(mesh.children.length, 0);
});

test('material assignment keeps vertex colour semantics without mutating caller materials', async () => {
  const loader = new OgreMaxLoader(); const material = new THREE.MeshPhongMaterial(); loader.materials.set('c', material);
  const source = meshXML('', submesh('', 'material="c"')).replace('positions="true"', 'positions="true" colours_diffuse="true"').replaceAll('</vertex>', '<colour_diffuse value="1 0 0 1"/></vertex>');
  const root = await loader.parseAsync(source);
  assert.equal(root.children[0].material.vertexColors, true); assert.equal(material.vertexColors, false);
});

test('throwing progress callbacks cannot change a successful load into a failed resource', async t => {
  transport(t, { 'ok.scene': '<scene/>' });
  const loader = new OgreMaxLoader();
  const scene = await loader.load('ok.scene', undefined, () => { throw Error('progress observer'); });
  assert.ok(scene.isScene); assert.equal(loader.diagnostics[0].code, 'E_CALLBACK');
});
