import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { materialXML, fixture } from './helpers.js';
import { materialScript, DotMaterialError } from '../src/material.js';
import { DotMaterialLoader, getOgreMaterialTechnique } from '../OgreMaxLoader.js';

test('material parser handles compact braces, comments, quotes and truncated blocks', () => {
  assert.equal(materialScript('material "a b" /* comment */\n{ technique { pass { diffuse 1 0 0\n} } } // end')[0].args[0], 'a b');
  assert.equal(materialScript('/* multiline\n comment */\nmaterial t\r\n{ technique { pass {} } }')[0].command, 'material');
  for (const source of ['}', '{', 'material a {', '"unclosed']) assert.throws(() => materialScript(source), { code: 'E_FORMAT' });
  assert.equal(new DotMaterialError('E_IO', 'bad').name, 'DotMaterialError');
});

test('diffuse alpha, five-field specular and explicit blend factors match OGRE', async () => {
  const loader = new DotMaterialLoader();
  const [m] = loader.parse(materialXML('diffuse 0.2 0.3 0.4 0.5\nspecular 0.1 0.2 0.3 1 10\nambient 0.5 0.5 0.5 1\nemissive 1 0 0\nscene_blend one one_minus_src_alpha'));
  assert.equal(m.opacity, 0.5); assert.equal(m.shininess, 10); assert.equal(m.transparent, false);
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

test('OGRE separate RGB/alpha blending maps both syntaxes and ordered operations', () => {
  const loader = new DotMaterialLoader();
  const [presets] = loader.parse(materialXML('lighting off\ndiffuse 1 0 0 0.5\nseparate_scene_blend add modulate\nseparate_scene_blend_op subtract reverse_subtract'));
  assert.equal(presets.blending, THREE.CustomBlending);
  assert.equal(presets.blendSrc, THREE.OneFactor);
  assert.equal(presets.blendDst, THREE.OneFactor);
  assert.equal(presets.blendSrcAlpha, THREE.DstColorFactor);
  assert.equal(presets.blendDstAlpha, THREE.ZeroFactor);
  assert.equal(presets.blendEquation, THREE.SubtractEquation);
  assert.equal(presets.blendEquationAlpha, THREE.ReverseSubtractEquation);
  assert.equal(presets.transparent, false);
  const [explicit] = loader.parse(materialXML('separate_scene_blend one one_minus_dest_alpha src_alpha one_minus_src_alpha\nseparate_scene_blend_op max min'));
  assert.deepEqual([explicit.blendSrc, explicit.blendDst, explicit.blendSrcAlpha, explicit.blendDstAlpha],
    [THREE.OneFactor, THREE.OneMinusDstAlphaFactor, THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor]);
  assert.deepEqual([explicit.blendEquation, explicit.blendEquationAlpha], [THREE.MaxEquation, THREE.MinEquation]);
  const [replacement] = loader.parse(materialXML('separate_scene_blend add modulate\nscene_blend replace\nseparate_scene_blend_op min max\nscene_blend_op add'));
  assert.equal(replacement.blendSrcAlpha, null);
  assert.equal(replacement.blendDstAlpha, null);
  assert.equal(replacement.blendEquationAlpha, null);
  assert.equal(replacement.transparent, false);
  const [opaque] = loader.parse(materialXML('separate_scene_blend replace replace'));
  assert.equal(opaque.transparent, false);
  const [operationOnly] = loader.parse(materialXML('separate_scene_blend_op reverse_subtract add'));
  assert.equal(operationOnly.blending, THREE.CustomBlending);
  assert.deepEqual([operationOnly.blendSrc, operationOnly.blendDst], [THREE.OneFactor, THREE.ZeroFactor]);
  for (const directive of [
    'scene_blend', 'scene_blend add add add', 'scene_blend __proto__',
    'separate_scene_blend', 'separate_scene_blend add', 'separate_scene_blend add add add',
    'separate_scene_blend add nope', 'separate_scene_blend one zero __proto__ zero',
    'separate_scene_blend_op', 'separate_scene_blend_op add',
    'separate_scene_blend_op add add add', 'separate_scene_blend_op add nope',
    'scene_blend_op add add', 'scene_blend_op __proto__'
  ]) assert.throws(() => loader.parse(materialXML(directive)), { code: 'E_FORMAT' }, directive);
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

test('OGRE filtering maps all independent min/mag/mip options and rejects human mistakes', () => {
  const loader = new DotMaterialLoader();
  const expectedMin = {
    point: [THREE.NearestFilter, THREE.NearestMipmapNearestFilter, THREE.NearestMipmapLinearFilter],
    linear: [THREE.LinearFilter, THREE.LinearMipmapNearestFilter, THREE.LinearMipmapLinearFilter],
    anisotropic: [THREE.LinearFilter, THREE.LinearMipmapNearestFilter, THREE.LinearMipmapLinearFilter]
  };
  for (const [min, values] of Object.entries(expectedMin)) {
    for (const [index, mip] of ['none', 'point', 'linear'].entries()) {
      for (const [mag, expectedMag] of [['point', THREE.NearestFilter], ['linear', THREE.LinearFilter], ['anisotropic', THREE.LinearFilter]]) {
        const [material] = loader.parse(materialXML(`texture_unit { texture test.png\nfiltering ${min} ${mag} ${mip} }`));
        assert.equal(material.map.minFilter, values[index], `${min}/${mag}/${mip} min`);
        assert.equal(material.map.magFilter, expectedMag, `${min}/${mag}/${mip} mag`);
      }
    }
  }
  for (const [preset, min, mag] of [
    ['none', THREE.NearestFilter, THREE.NearestFilter],
    ['bilinear', THREE.LinearMipmapNearestFilter, THREE.LinearFilter],
    ['trilinear', THREE.LinearMipmapLinearFilter, THREE.LinearFilter],
    ['anisotropic', THREE.LinearMipmapLinearFilter, THREE.LinearFilter]
  ]) {
    const [material] = loader.parse(materialXML(`texture_unit { texture test.png\nfiltering ${preset} }`));
    assert.equal(material.map.minFilter, min, preset);
    assert.equal(material.map.magFilter, mag, preset);
  }
  const [defaultMaterial] = loader.parse(materialXML('texture_unit { texture test.png }'));
  assert.equal(defaultMaterial.map.minFilter, THREE.LinearMipmapNearestFilter, 'OGRE defaults to bilinear');
  for (const filter of ['', 'linear', 'linear point', 'linear point none extra', 'nearesst point none',
    'linear nearesst none', 'linear point nearesst', '__proto__', 'linear __proto__ point']) {
    assert.throws(() => loader.parse(materialXML(`texture_unit { texture test.png\nfiltering ${filter} }`)),
      { code: 'E_FORMAT' }, filter);
  }
});

test('unsupported syntax yields diagnostics or stable errors instead of implicit success', () => {
  const loader = new DotMaterialLoader();
  const [material] = loader.parse('vertex_program x {}\nmaterial test { technique { pass { unknown value } } technique second { pass {} } }');
  assert.equal(loader.diagnostics.length, 2);
  assert.ok(getOgreMaterialTechnique(material, 1));
  loader.strict = true;
  assert.throws(() => loader.parse(materialXML('unknown value')), { code: 'E_UNSUPPORTED' });
  for (const command of ['diffuse 1 2', 'diffuse no 0 0', 'scene_blend invalid invalid', 'scene_blend_op nope', 'depth_func nope', 'cull_hardware nope', 'alpha_rejection less 1', 'texture_unit { texture }', 'texture_unit {\ntexture a\ntex_coord_set 9\n}', 'texture_unit {\ntexture a\ntex_address_mode border\n}', 'texture_unit {\ntexture a\nfiltering custom\n}']) assert.throws(() => loader.parse(materialXML(command)), command);
  for (const source of ['material x : y {}', 'material x {}', 'material x { technique {} }']) assert.throws(() => loader.parse(source));
  assert.equal(loader.texturePath, ''); loader.texturePath = '/t/'; assert.equal(loader.texturePath, '/t/');
  assert.throws(() => { loader.texturePath = 1; }, { code: 'E_RUNTIME' });
});
