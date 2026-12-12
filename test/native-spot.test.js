import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, applyOgreNativeSpotLighting } from '../OgreMaxLoader.js';
import { light } from '../src/scene.js';
import { xml } from './helpers.js';

const spot = () => light(xml('<light type="spot" castShadows="false"/>'));
const compile = material => {
  const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.phong.fragmentShader };
  material.onBeforeCompile(shader, {}); return shader;
};

test('native imported spot variants retain hooks, native light properties, shared arrays and global chunks', () => {
  const root = new THREE.Scene(), imported = spot(), native = new THREE.SpotLight(), source = new THREE.MeshPhongMaterial(), physical = new THREE.MeshPhysicalMaterial();
  native.castShadow = true;
  const chunks = { ...THREE.ShaderChunk }; const properties = [imported.angle, imported.penumbra, imported.decay, imported.distance];
  let calls = 0, renders = 0; source.customProgramCacheKey = () => 'caller';
  source.onBeforeCompile = function(shader) { assert.notEqual(this, source); shader.fragmentShader += '\n// caller'; calls++; };
  source.onBeforeRender = function() { assert.notEqual(this, source); renders++; };
  const basic = new THREE.MeshBasicMaterial(), array = [source, physical, basic, null], mesh = new THREE.Mesh(undefined, array), shared = new THREE.Mesh(undefined, source);
  root.add(imported, native, mesh, shared); const restore = applyOgreNativeSpotLighting(root);
  assert.equal(applyOgreNativeSpotLighting(root), restore); assert.equal(root.userData.restoreOgreLighting, restore);
  assert.notEqual(shared.material, source); assert.equal(mesh.material[0], shared.material); assert.equal(mesh.material[2], basic); assert.equal(mesh.material[3], null);
  const shader = compile(shared.material); assert.equal(calls, 1); assert.match(shader.fragmentShader, /ogreNativeCone/); assert.match(shader.fragmentShader, /\/\/ caller/);
  assert.deepEqual(shader.uniforms.ogreNativeSpotMask.value, [0, 1]);
  shared.material.onBeforeRender(null, root, new THREE.Camera()); assert.equal(renders, 1);
  assert.equal(shared.material.customProgramCacheKey(), 'caller:ogre-native-spot');
  assert.deepEqual([imported.angle, imported.penumbra, imported.decay, imported.distance], properties); assert.deepEqual(THREE.ShaderChunk, chunks);
  let disposed = 0; shared.material.addEventListener('dispose', () => disposed++); mesh.material[1].addEventListener('dispose', () => disposed++);
  restore(); restore(); assert.equal(disposed, 2); assert.equal(shared.material, source); assert.equal(mesh.material, array);
  applyOgreNativeSpotLighting(root)(); assert.equal(shared.material, source);
});

test('native spot masks follow visible hierarchy, layers, shadow/map sorting, external scenes and stable ties', () => {
  const root = new THREE.Group(), a = spot(), b = new THREE.SpotLight(), c = spot(), hidden = new THREE.Group(), material = new THREE.MeshLambertMaterial(), mesh = new THREE.Mesh(undefined, material);
  b.castShadow = false; hidden.visible = false; hidden.add(c); root.add(a, b, hidden, mesh);
  const restore = applyOgreNativeSpotLighting(root), shader = compile(mesh.material), mask = shader.uniforms.ogreNativeSpotMask.value;
  assert.deepEqual(mask, [1, 0]); mesh.material.onBeforeRender(); assert.deepEqual(mask, [1, 0]);
  b.map = new THREE.Texture(); mesh.material.onBeforeRender(null, root); assert.deepEqual(mask, [0, 1]);
  a.castShadow = true; mesh.material.onBeforeRender(null, root); assert.deepEqual(mask, [1, 0]);
  c.castShadow = true; c.map = new THREE.Texture(); hidden.visible = true; mesh.material.onBeforeRender(null, root); assert.deepEqual(mask, [1, 1, 0]);
  const camera = new THREE.Camera(); a.layers.set(1); mesh.material.onBeforeRender(null, root, camera); assert.deepEqual(mask, [1, 0]);
  const scene = new THREE.Scene(), external = new THREE.SpotLight(); external.castShadow = false; scene.add(external, root);
  c.visible = false; mesh.material.onBeforeRender(null, scene, camera); assert.deepEqual(mask, [0, 0]);
  b.visible = false; external.visible = false; mesh.material.onBeforeRender(null, scene, camera); assert.deepEqual(mask, []);
  restore();
});

test('native spot restoration preserves replaced materials and in-place array edits', () => {
  for (const change of ['replace', 'reorder', 'append', 'truncate', 'slot']) {
    const root = new THREE.Scene(), a = new THREE.MeshToonMaterial(), b = new THREE.MeshStandardMaterial(), replacement = new THREE.MeshBasicMaterial(), mesh = new THREE.Mesh(undefined, [a, b]); root.add(spot(), mesh);
    const restore = applyOgreNativeSpotLighting(root);
    if (change === 'replace') mesh.material = replacement;
    if (change === 'reorder') mesh.material.reverse();
    if (change === 'append') mesh.material.push(replacement);
    if (change === 'truncate') mesh.material.pop();
    if (change === 'slot') mesh.material[0] = replacement;
    restore(); assert.deepEqual(mesh.material, change === 'replace' ? replacement : change === 'reorder' ? [b, a] : change === 'append' ? [a, b, replacement] : change === 'truncate' ? [a] : [replacement, b]);
  }
});

test('native spot preparation is atomic and rejects unsupported compile layouts explicitly', t => {
  const root = new THREE.Scene(), first = new THREE.MeshPhongMaterial(), later = new THREE.MeshStandardMaterial(), a = new THREE.Mesh(undefined, first), b = new THREE.Mesh(undefined, later); root.add(spot(), a, b);
  const clone = first.clone; let disposed = 0;
  t.mock.method(first, 'clone', function() { const variant = clone.call(this); variant.addEventListener('dispose', () => disposed++); return variant; });
  t.mock.method(later, 'customProgramCacheKey', () => { throw new Error('cache failure'); });
  assert.throws(() => applyOgreNativeSpotLighting(root), /cache failure/); assert.equal(disposed, 1); assert.equal(a.material, first); assert.equal(b.material, later);
  t.mock.restoreAll(); const restore = applyOgreNativeSpotLighting(root);
  for (const fragmentShader of [undefined, '', 'void main(){}', THREE.ShaderLib.phong.fragmentShader.repeat(2), THREE.ShaderLib.phong.fragmentShader + '\n#include <lights_fragment_begin>']) assert.throws(() => a.material.onBeforeCompile({ uniforms: {}, fragmentShader }, {}), { code: 'E_UNSUPPORTED' });
  const expanded = { uniforms: {}, fragmentShader: THREE.ShaderLib.phong.fragmentShader.replace('#include <lights_pars_begin>', THREE.ShaderChunk.lights_pars_begin).replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin) };
  a.material.onBeforeCompile(expanded, {}); assert.match(expanded.fragmentShader, /ogreNativeSpotMask\[i\]/); restore();
});

test('native-only, foreign-tag and unlit graphs retain their identities', () => {
  for (const value of [undefined, {}]) assert.throws(() => applyOgreNativeSpotLighting(value), { code: 'E_FORMAT' });
  const root = new THREE.Scene(), native = new THREE.SpotLight(), mesh = new THREE.Mesh(), material = mesh.material; root.add(native, new THREE.PointLight(), mesh);
  assert.equal(applyOgreNativeSpotLighting(root), undefined); native.userData.ogre = { tag: 'foreign' }; assert.equal(applyOgreNativeSpotLighting(root), undefined);
  root.add(spot()); applyOgreNativeSpotLighting(root)(); assert.equal(mesh.material, material);
});

test('public native spot and rectangle layers compose and restore borrowed materials in scene/model sync/async paths', async () => {
  for (const reader of ['scene', 'model']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(); loader.lightingMode = 'three'; const material = new THREE.MeshStandardMaterial(); loader.materials.set('lit', material);
    const plane = '<node><plane name="receiver" material="lit"><normal z="1"/></plane></node>', text = `<${reader}><light type="spot"/><light type="rect"/>${reader === 'scene' ? '<nodes>' + plane + '</nodes>' : plane}</${reader}>`;
    const root = async ? await loader.parseAsync(text) : loader.parse(text)[reader], mesh = root.getObjectByName('receiver');
    const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; mesh.material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /ogreNativeCone/); assert.match(shader.fragmentShader, /ogreLtcTangent/); root.userData.restoreOgreLighting(); assert.equal(mesh.material, material);
  }
});

test('native public later-layer failures release prepared spot variants but never borrowed resources', async t => {
  for (const withSpot of [true, false]) {
    const loader = new OgreMaxLoader(); loader.lightingMode = 'three'; const source = new THREE.MeshStandardMaterial(); loader.materials.set('lit', source);
    const clone = source.clone; let disposed = 0, sourceDisposed = 0; source.addEventListener('dispose', () => sourceDisposed++);
    t.mock.method(source, 'clone', function() { const variant = clone.call(this); variant.addEventListener('dispose', () => disposed++); variant.clone = () => { throw new Error('later layer failure'); }; return variant; });
    if (!withSpot) t.mock.method(source, 'customProgramCacheKey', () => { throw new Error('later layer failure'); });
    await assert.rejects(loader.parseAsync(`<scene>${withSpot ? '<light type="spot"/>' : ''}<light type="rect"/><nodes><node><plane material="lit"><normal z="1"/></plane></node></nodes></scene>`), /later layer failure/);
    assert.equal(disposed, 1); assert.equal(sourceDisposed, 0); t.mock.restoreAll();
  }
});
