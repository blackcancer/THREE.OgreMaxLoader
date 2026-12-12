import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, DotMaterialLoader } from '../OgreMaxLoader.js';
import { transparentShadowQueue, nonReceivingShadowMaterial } from '../src/shadow-receivers.js';
import { cloneMaterial } from '../src/material-variants.js';
import { shadows } from '../src/shadows.js';
import { xml, context, materialXML, transport, meshXML } from './helpers.js';

const renderer = () => ({ shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } });
const view = () => { const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); camera.position.z = 5; return camera; };
const geometry = () => { const result = new THREE.PlaneGeometry(); result.clearGroups(); result.addGroup(0, 3, 0); result.addGroup(3, 3, 1); return result; };
const configure = (root, technique, ctx = context(), custom = false) => {
  shadows(xml(`<shadows technique="${technique}"><shadowCameraSetup type="uniform"/>${custom ? '<shadowTextures shadowReceiverMaterial="provided"/>' : ''}</shadows>`), root, ctx);
  root.userData.configureOgreShadows(renderer(), view());
};

test('source RGB destination dependence and eight depth/colour combinations classify 800 factor cases independently of alpha/opacity', () => {
  const factors = [THREE.ZeroFactor, THREE.OneFactor, THREE.SrcColorFactor, THREE.OneMinusSrcColorFactor, THREE.DstColorFactor, THREE.OneMinusDstColorFactor, THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.DstAlphaFactor, THREE.OneMinusDstAlphaFactor];
  for (let source = 0; source < 10; source++) for (let destination = 0; destination < 10; destination++) for (let bits = 0; bits < 8; bits++) {
    const material = new THREE.MeshPhongMaterial({ blending: THREE.CustomBlending, blendSrc: factors[source], blendDst: factors[destination], depthWrite: !!(bits & 1), depthTest: !!(bits & 2), colorWrite: !!(bits & 4), opacity: 0.25 });
    material.blendSrcAlpha = THREE.OneFactor; material.blendDstAlpha = THREE.OneFactor;
    const dependent = destination !== 0 || [4, 5, 8, 9].includes(source);
    assert.equal(transparentShadowQueue(material), dependent && bits !== 7);
  }
  const native = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }); assert.equal(transparentShadowQueue(native), true);
  native.blending = THREE.NoBlending; assert.equal(transparentShadowQueue(native), false);
  native.userData.ogreTransparentSortingForced = true; assert.equal(transparentShadowQueue(native), true);
});

test('material scripts retain alpha without implicit blending and select one source first-pass collection regardless of directive order', () => {
  const loader = new DotMaterialLoader();
  for (const before of [false, true]) for (const depth of ['on', 'off']) for (const blend of ['replace', 'alpha_blend', 'src_alpha zero', 'dest_alpha zero']) {
    const alpha = 'diffuse 1 0 0 0.25', settings = `scene_blend ${blend}\ndepth_write ${depth}`;
    const [material] = loader.parse(materialXML(before ? `${alpha}\n${settings}` : `${settings}\n${alpha}`));
    assert.equal(material.opacity, 0.25);
    assert.equal(material.transparent, depth === 'off' && ['alpha_blend', 'dest_alpha zero'].includes(blend));
    assert.equal(transparentShadowQueue(material), material.transparent);
  }
  const [plain] = loader.parse(materialXML('diffuse 1 0 0 0.25')); assert.equal(plain.blending, THREE.NoBlending); assert.equal(plain.transparent, false);
  const [alphaOnly] = loader.parse(materialXML('separate_scene_blend replace add\ndepth_write off')); assert.equal(alphaOnly.transparent, false); assert.equal(alphaOnly.blendDstAlpha, THREE.OneFactor);
  for (const firstTransparent of [false, true]) {
    const solid = 'scene_blend replace\ndepth_write on', transparent = 'scene_blend alpha_blend\ndepth_write off';
    const [first] = loader.parse(materialXML(firstTransparent ? transparent : solid, `pass {\n${firstTransparent ? solid : transparent}\n}`));
    const second = first.userData.passes[0]; assert.equal(first.transparent, firstTransparent); assert.equal(second.transparent, firstTransparent);
    assert.equal(transparentShadowQueue(second), firstTransparent); assert.equal(transparentShadowQueue(cloneMaterial(second)), firstTransparent);
    first.depthTest = false; first.blending = THREE.CustomBlending; first.blendSrc = THREE.OneFactor; first.blendDst = THREE.OneFactor;
    assert.equal(transparentShadowQueue(second), true);
    const firstVariant = cloneMaterial(first); firstVariant.blendSrc = THREE.OneFactor; firstVariant.blendDst = THREE.ZeroFactor;
    assert.equal(transparentShadowQueue(firstVariant), false);
  }
});

test('non-receiving material variants preserve source hooks/cache/uniform/resource identities without editing shared chunks', () => {
  const source = new THREE.ShaderMaterial({ uniforms: { tint: { value: new THREE.Color('red') }, map: { value: new THREE.Texture() } } });
  let called; source.onBeforeCompile = function(shader) { called = this; shader.fragmentShader += '\n// original hook'; }; source.customProgramCacheKey = function() { assert.equal(this.uniforms.map.value, source.uniforms.map.value); return 'caller'; };
  let renderOwner, renderArguments; source.onBeforeRender = function(...args) { renderOwner = this; renderArguments = args; };
  const chunk = THREE.ShaderChunk.lights_pars_begin, variant = nonReceivingShadowMaterial(source);
  assert.notEqual(variant, source); assert.equal(variant.uniforms.tint, source.uniforms.tint); assert.equal(variant.uniforms.map.value, source.uniforms.map.value); assert.equal(variant.customProgramCacheKey(), 'caller|ogre-no-shadow-receipt');
  for (const text of ['#include <lights_pars_begin>\nvoid main() {}', 'uniform bool receiveShadow;\nvoid main() {}', 'void main() {}']) {
    const shader = { fragmentShader: text, uniforms: {} }; variant.onBeforeCompile(shader, {});
    assert.equal(called, variant); assert.ok(shader.fragmentShader.endsWith('// original hook'));
    assert.equal(shader.fragmentShader.includes('const bool receiveShadow = false;'), text !== 'void main() {}');
  }
  assert.equal(THREE.ShaderChunk.lights_pars_begin, chunk); assert.equal(source.customProgramCacheKey(), 'caller');
  const args = [{ renderer: true }, { scene: true }, { camera: true }]; variant.onBeforeRender(...args); assert.equal(renderOwner, variant); assert.deepEqual(renderArguments, args); assert.equal(variant.onBeforeRender, source.onBeforeRender);
});

test('non-integrated shadows skip source transparent collections, keep depth-writing blended solids, and integrated/none restore receipt', () => {
  for (const technique of ['textureadditive', 'texturemodulative', 'textureadditiveintegrated', 'texturemodulativeintegrated', 'none']) for (const depthWrite of [false, true]) {
    const root = new THREE.Scene(), material = new THREE.MeshPhongMaterial({ transparent: true, depthWrite, opacity: 0.5 }), object = new THREE.Mesh(new THREE.PlaneGeometry(), material); object.receiveShadow = true; root.add(object);
    configure(root, technique);
    const skipped = !depthWrite && ['textureadditive', 'texturemodulative'].includes(technique);
    assert.equal(object.receiveShadow, !skipped); assert.equal(material.transparent, true); assert.equal(material.depthWrite, depthWrite); assert.equal(object.children.length, 0);
    if (skipped || technique !== 'texturemodulative') assert.equal(object.material, material);
    configure(root, 'none'); assert.equal(object.material, material); assert.equal(object.receiveShadow, true);
  }
});

test('mixed material slots partition native and adapted shadow receipt and respect runtime depth/material edits', () => {
  for (const custom of [false, true]) for (const technique of ['textureadditive', 'texturemodulative']) {
    const root = new THREE.Scene(), opaque = new THREE.MeshPhongMaterial(), transparent = new THREE.MeshPhongMaterial({ transparent: true, depthWrite: false });
    const source = [opaque, transparent], object = new THREE.Mesh(geometry(), source); object.receiveShadow = true; root.add(object);
    const provided = new THREE.ShadowMaterial(), ctx = { ...context(), material: () => provided, allocated: new Set() };
    configure(root, technique, ctx, custom);
    if (custom) { assert.equal(object.receiveShadow, false); assert.deepEqual(object.children[0].material.map(material => material.visible), [true, false]); assert.equal(object.material, source); }
    else {
      assert.equal(object.receiveShadow, true); assert.notEqual(object.material[1], transparent);
      const shader = { fragmentShader: '#include <lights_pars_begin>', uniforms: {} }; object.material[1].onBeforeCompile(shader, {}); assert.ok(shader.fragmentShader.includes('const bool receiveShadow = false;'));
    }
    const configured = object.material; root.userData.configureOgreShadows(renderer(), view());
    if (!custom) assert.equal(object.material[1], configured[1]);
    transparent.depthWrite = true; root.userData.configureOgreShadows(renderer(), view());
    if (custom) assert.deepEqual(object.children[0].material.map(material => material.visible), [true, true]);
    else assert.ok(!object.material[1].customProgramCacheKey().includes('ogre-no-shadow-receipt'));
    transparent.depthWrite = false; source[0] = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }); root.userData.configureOgreShadows(renderer(), view());
    assert.equal(object.receiveShadow, false); assert.equal(object.children.length, 0); assert.equal(object.material, source);
    configure(root, 'none'); assert.equal(object.receiveShadow, true); assert.equal(object.material, source); assert.equal(provided.visible, true);
  }
});

test('custom receiver accepts blended source solids but does not allocate an overlay for transparent collections or hidden eligible slots', () => {
  const provided = new THREE.ShadowMaterial();
  for (const depthWrite of [false, true]) {
    const root = new THREE.Scene(), source = new THREE.MeshBasicMaterial({ transparent: true, depthWrite }), object = new THREE.Mesh(new THREE.PlaneGeometry(), source); object.receiveShadow = true; root.add(object);
    const ctx = { ...context(), material: () => provided, allocated: new Set() }; configure(root, 'textureadditive', ctx, true);
    assert.equal(object.children.length, depthWrite ? 1 : 0); assert.equal(ctx.allocated.size, depthWrite ? 1 : 0);
    configure(root, 'none'); assert.equal(object.receiveShadow, true); assert.equal(object.material, source);
  }
  const root = new THREE.Scene(), hidden = new THREE.MeshBasicMaterial({ visible: false }), visible = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), object = new THREE.Mesh(geometry(), [hidden, visible]); object.receiveShadow = true; root.add(object);
  configure(root, 'textureadditive', { ...context(), material: () => provided }, true); assert.equal(object.children.length, 0);
});

test('late custom-receiver clone errors roll back newly allocated invisible slots without mutating borrowed materials, flags or renderer', () => {
  const provided = new THREE.ShadowMaterial(), failure = new Error('clone failed'), clone = provided.clone;
  const root = new THREE.Scene(), source = [new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), new THREE.MeshBasicMaterial()], object = new THREE.Mesh(geometry(), source); object.receiveShadow = true; root.add(object);
  const allocated = new Set(), ctx = { ...context(), material: () => provided, allocated }, target = renderer();
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="provided"/></shadows>'), root, ctx);
  provided.clone = () => { throw failure; };
  assert.throws(() => root.userData.configureOgreShadows(target), error => error === failure);
  assert.equal(allocated.size, 0); assert.equal(target.shadowMap.enabled, false); assert.equal(object.receiveShadow, true); assert.equal(object.material, source); assert.equal(object.children.length, 0);
  provided.clone = clone; root.userData.configureOgreShadows(target); assert.deepEqual(object.children[0].material.map(material => material.visible), [false, true]);
});

test('invalid material slots reject before shadow mutation and corrected retry restores source receiver policy', () => {
  const root = new THREE.Scene(), valid = new THREE.MeshPhongMaterial(), source = [valid, null], object = new THREE.Mesh(geometry(), source); object.receiveShadow = true; root.add(object);
  const target = renderer(); shadows(xml('<shadows technique="textureadditive"/>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(target), { code: 'E_UNSUPPORTED' }); assert.equal(target.shadowMap.enabled, false); assert.equal(object.material, source); assert.equal(object.receiveShadow, true);
  source[1] = new THREE.MeshPhongMaterial({ transparent: true, depthWrite: false }); root.userData.configureOgreShadows(target); assert.notEqual(object.material[1], source[1]);
});

test('public XML receiver partition applies across dialect/strict/light modes with borrowed identity and original caster flags preserved', async () => {
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const technique of ['textureadditive', 'texturemodulative', 'textureadditiveintegrated', 'texturemodulativeintegrated']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.lightingMode = mode;
    const material = new THREE.MeshPhongMaterial({ transparent: true, depthWrite: false }); loader.materials.set('borrowed', material); let disposed = 0; material.addEventListener('dispose', () => disposed++);
    const root = await loader.parseAsync(`<scene><environment><shadows technique="${technique}"><shadowCameraSetup type="uniform"/></shadows></environment><nodes><node><plane name="receiver" material="borrowed" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`), object = root.getObjectByName('receiver');
    root.userData.configureOgreShadows(renderer(), view()); assert.equal(object.receiveShadow, technique.endsWith('integrated')); assert.equal(object.castShadow, false); assert.equal(object.material, material); assert.equal(disposed, 0);
  }
});

test('private first-pass identities survive ordinary/static/instanced XML assembly and variant reparenting without metadata cycles', async t => {
  transport(t, { 'part.mesh.xml': meshXML() });
  const [material] = new DotMaterialLoader().parse(materialXML('scene_blend alpha_blend\ndepth_write off', 'pass {\nscene_blend replace\n}'));
  for (const kind of ['ordinary', 'staticGeometry', 'instancedGeometry']) {
    const loader = new OgreMaxLoader(); loader.materials.set('technique', material);
    const entities = '<entities><entity meshFile="part.mesh"><subentities><subentity index="0" materialName="technique"/></subentities></entity></entities>';
    const members = kind === 'ordinary' ? '<nodes><node><entity meshFile="part.mesh" material="technique"/></node></nodes>' : `<${kind === 'staticGeometry' ? 'staticGeometries' : 'instancedGeometries'}><${kind} name="batch">${entities}</${kind}></${kind === 'staticGeometry' ? 'staticGeometries' : 'instancedGeometries'}>`;
    const root = await loader.parseAsync(`<scene><environment><shadows technique="textureadditive"/></environment>${members}</scene>`);
    root.userData.configureOgreShadows(renderer()); let count = 0;
    root.traverse(object => { if (!object.isMesh) return; count++; assert.equal(object.receiveShadow, false, JSON.stringify({ kind, name: object.name, pass: object.userData.ogrePass, transparent: object.material.transparent, index: object.material.userData.ogrePassIndex, blend: object.material.blending })); assert.equal(transparentShadowQueue(object.material), true); });
    assert.ok(count >= 2); assert.doesNotThrow(() => JSON.stringify(material.userData));
  }
});
