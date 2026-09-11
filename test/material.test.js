import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { materialXML, fixture } from './helpers.js';
import { materialScript, DotMaterialError } from '../src/material.js';
import { DotMaterialLoader } from '../OgreMaxLoader.js';

test('material parser handles compact braces, comments, quotes and truncated blocks', () => {
  assert.equal(materialScript('material "a b" /* comment */\n{ technique { pass { diffuse 1 0 0\n} } } // end')[0].args[0], 'a b');
  assert.equal(materialScript('/* multiline\n comment */\nmaterial t\r\n{ technique { pass {} } }')[0].command, 'material');
  for (const source of ['}', '{', 'material a {', '"unclosed']) assert.throws(() => materialScript(source), { code: 'E_FORMAT' });
  assert.equal(new DotMaterialError('E_IO', 'bad').name, 'DotMaterialError');
});

test('diffuse alpha, five-field specular and explicit blend factors match OGRE', async () => {
  const loader = new DotMaterialLoader();
  const [m] = loader.parse(materialXML('diffuse 0.2 0.3 0.4 0.5\nspecular 0.1 0.2 0.3 1 10\nambient 0.5 0.5 0.5 1\nemissive 1 0 0\nscene_blend one one_minus_src_alpha'));
  assert.equal(m.opacity, 0.5); assert.equal(m.shininess, 10); assert.equal(m.transparent, true);
  assert.equal(m.blendSrc, THREE.OneFactor); assert.equal(m.blendDst, THREE.OneMinusSrcAlphaFactor);
  assert.equal(m.color.r, 0.2); assert.equal(m.emissive.r, 1);
  const [example] = loader.parse(await fixture('PlayerMdl.material'));
  assert.equal(example.shininess, 10); assert.ok(loader.diagnostics.length > 0);
  loader.materialProfile = 'starmade';
  const [starmade] = loader.parse(await fixture('PlayerMdl.material'), '/textures/');
  assert.equal(starmade.map.userData.url, '/textures/playertex.png'); assert.ok(starmade.emissiveMap);
  assert.equal(starmade.map.flipY, false); assert.equal(starmade.map.colorSpace, THREE.SRGBColorSpace);
});

test('material render states and multipass representation', () => {
  const loader = new DotMaterialLoader();
  const [m] = loader.parse(materialXML('depth_check off\ndepth_write off\ndepth_func greater_equal\ndepth_bias 2 3\ncolour_write off\ncull_hardware none\nshading flat\npolygon_mode wireframe\nalpha_rejection greater 128\nalpha_to_coverage on\nscene_blend add\nscene_blend_op reverse_subtract', 'pass { diffuse 0 1 0 }'));
  assert.equal(m.depthTest, false); assert.equal(m.depthWrite, false); assert.equal(m.depthFunc, THREE.GreaterEqualDepth);
  assert.equal(m.polygonOffsetUnits, -2); assert.equal(m.polygonOffsetFactor, -3); assert.equal(m.colorWrite, false);
  assert.equal(m.side, THREE.DoubleSide); assert.equal(m.flatShading, true); assert.equal(m.wireframe, true);
  assert.equal(m.alphaTest, 128 / 255); assert.equal(m.alphaToCoverage, true); assert.equal(m.blendEquation, THREE.ReverseSubtractEquation);
  assert.equal(m.userData.passes.length, 1);
  const [other] = loader.parse(materialXML('lighting off\ndiffuse vertexcolour\nspecular 0 0 0 4\nemissive 0 0 0\ndepth_check on\ndepth_write on\ndepth_bias 1\ncolour_write on\nshading gouraud\npolygon_mode solid\nalpha_to_coverage off\nscene_blend replace'));
  assert.equal(other.type, 'MeshBasicMaterial'); assert.equal(other.vertexColors, true); assert.equal(other.transparent, false);
  assert.equal(other.depthTest, true); assert.equal(other.depthWrite, true); assert.equal(other.polygonOffsetFactor, -0);
});

test('texture configuration preserves units, addressing, filtering and StarMade normals', () => {
  const loader = new DotMaterialLoader(); loader.materialProfile = 'starmade';
  const [m] = loader.parse(materialXML('texture_unit {\ntexture test_nrm.png\ntex_coord_set 1\ntex_address_mode mirror clamp\nscroll 0.1 0.2\nscale 2 4\nrotate 90\nmax_anisotropy 4\nfiltering bilinear\n}'));
  assert.equal(m.normalMap.colorSpace, THREE.NoColorSpace); assert.equal(m.normalMap.channel, 1);
  assert.equal(m.normalMap.wrapS, THREE.MirroredRepeatWrapping); assert.equal(m.normalMap.wrapT, THREE.ClampToEdgeWrapping);
  assert.equal(m.normalMap.repeat.x, 0.5); assert.equal(m.normalMap.repeat.y, 0.25); assert.equal(m.normalMap.rotation, Math.PI / 2);
  for (const filter of ['none', 'trilinear', 'anisotropic']) assert.ok(loader.parse(materialXML(`texture_unit {\ntexture a.png\nfiltering ${filter}\ntex_address_mode wrap\n}`))[0].map);
  loader.parse(materialXML('texture_unit {\ntexture a.png\nunknown a\n}\ntexture_unit { texture b.png }'));
  assert.equal(loader.diagnostics.length, 2);
  loader.parse(materialXML('texture_unit {}')); assert.equal(loader.diagnostics.length, 1);
});

test('unsupported syntax yields diagnostics or stable errors instead of implicit success', () => {
  const loader = new DotMaterialLoader();
  loader.parse('vertex_program x {}\nmaterial test { technique { pass { unknown value } } technique { pass {} } }');
  assert.equal(loader.diagnostics.length, 3);
  loader.strict = true;
  assert.throws(() => loader.parse(materialXML('unknown value')), { code: 'E_UNSUPPORTED' });
  for (const command of ['diffuse 1 2', 'diffuse no 0 0', 'scene_blend invalid invalid', 'scene_blend_op nope', 'depth_func nope', 'cull_hardware nope', 'alpha_rejection less 1', 'texture_unit { texture }', 'texture_unit {\ntexture a\ntex_coord_set 9\n}', 'texture_unit {\ntexture a\ntex_address_mode border\n}', 'texture_unit {\ntexture a\nfiltering custom\n}']) assert.throws(() => loader.parse(materialXML(command)), command);
  for (const source of ['material x : y {}', 'material x {}', 'material x { technique {} }']) assert.throws(() => loader.parse(source));
  assert.equal(loader.texturePath, ''); loader.texturePath = '/t/'; assert.equal(loader.texturePath, '/t/');
  assert.throws(() => { loader.texturePath = 1; }, { code: 'E_RUNTIME' });
});
