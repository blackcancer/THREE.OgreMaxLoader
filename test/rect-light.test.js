import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { applyOgreRectLighting } from '../src/rect-light.js';
import { applyOgreAttenuation } from '../src/light-attenuation.js';
import { light } from '../src/scene.js';
import { context, xml } from './helpers.js';

test('rectangular LTC correction owns local variants, hooks, shared arrays and idempotent restoration without global shader changes', () => {
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
  const root = new THREE.Scene(); root.add(light(xml('<light type="rect"/>'), context()));
  const source = new THREE.MeshStandardMaterial(), physical = new THREE.MeshPhysicalMaterial(), unlit = new THREE.MeshBasicMaterial(); let calls = 0, renders = 0;
  source.onBeforeRender = function() { assert.notEqual(this, source); renders++; };
  source.onBeforeCompile = function(shader) { assert.notEqual(this, source); calls++; shader.fragmentShader += '\n// caller'; }; source.customProgramCacheKey = () => 'caller';
  const shared = new THREE.Mesh(undefined, source), array = [source, physical, unlit, null]; const mesh = new THREE.Mesh(undefined, array); root.add(mesh, shared);
  const restore = applyOgreRectLighting(root); assert.equal(applyOgreRectLighting(root), restore); assert.equal(root.userData.restoreOgreLighting, restore);
  assert.equal(mesh.material[0], shared.material); assert.notEqual(shared.material, source); assert.equal(mesh.material[2], unlit); assert.equal(mesh.material[3], null);
  assert.equal(shared.material.customProgramCacheKey(), 'caller:ogre-rect-ltc');
  shared.material.onBeforeRender(); assert.equal(renders, 1);
  for (const fragmentShader of [THREE.ShaderLib.standard.fragmentShader, chunk]) {
    const shader = { fragmentShader }; shared.material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /ogreLtcTangent/); assert.match(shader.fragmentShader, /\/\/ caller/); assert.equal(shader.fragmentShader.includes('T1 = normalize( V - N * dot( V, N ) );'), false);
  }
  assert.equal(calls, 2); assert.equal(THREE.ShaderChunk.lights_physical_pars_fragment, chunk);
  let disposed = 0; shared.material.addEventListener('dispose', () => disposed++); mesh.material[1].addEventListener('dispose', () => disposed++);
  restore(); restore(); assert.equal(mesh.material, array); assert.equal(shared.material, source); assert.equal(disposed, 2);
  const again = applyOgreRectLighting(root); assert.notEqual(again, restore); again(); assert.equal(shared.material, source);
});

test('rectangle restoration preserves application material replacements and in-place array edits', () => {
  for (const change of ['replace', 'reorder', 'append', 'truncate']) {
    const root = new THREE.Scene(); root.add(light(xml('<light type="rect"/>')));
    const a = new THREE.MeshStandardMaterial(), b = new THREE.MeshPhysicalMaterial(), replacement = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(undefined, [a, b]); root.add(mesh); const restore = applyOgreRectLighting(root);
    if (change === 'replace') mesh.material = replacement;
    if (change === 'reorder') mesh.material.reverse();
    if (change === 'append') mesh.material.push(replacement);
    if (change === 'truncate') mesh.material.pop();
    restore(); assert.deepEqual(mesh.material, change === 'replace' ? replacement : change === 'reorder' ? [b, a] : change === 'append' ? [a, b, replacement] : [a]);
  }
});

test('rectangular correction rejects incompatible shaders and prepares materials atomically on later clone/cache failures', t => {
  const root = new THREE.Scene(); root.add(light(xml('<light type="rect"/>')));
  const first = new THREE.MeshStandardMaterial(), later = new THREE.MeshPhysicalMaterial(); const a = new THREE.Mesh(undefined, first), b = new THREE.Mesh(undefined, later); root.add(a, b);
  let disposed = 0; const clone = first.clone;
  t.mock.method(first, 'clone', function() { const variant = clone.call(this); variant.addEventListener('dispose', () => disposed++); return variant; });
  t.mock.method(later, 'customProgramCacheKey', () => { throw new Error('cache failure'); });
  assert.throws(() => applyOgreRectLighting(root), /cache failure/); assert.equal(a.material, first); assert.equal(b.material, later); assert.equal(disposed, 1);
  t.mock.restoreAll(); const restore = applyOgreRectLighting(root);
  for (const fragmentShader of [undefined, '', 'void main(){}', THREE.ShaderChunk.lights_physical_pars_fragment.repeat(2)]) assert.throws(() => a.material.onBeforeCompile({ fragmentShader }, {}), { code: 'E_UNSUPPORTED' });
  restore();
});

test('rectangle activation composes attenuation first and restoration removes both layers in public modes', async () => {
  for (const mode of ['ogre', 'three']) for (const async of [false, true]) {
    const loader = new OgreMaxLoader(); loader.lightingMode = mode;
    const source = new THREE.MeshStandardMaterial(); loader.materials.set('lit', source);
    const text = '<scene><light name="rectangle" type="rect"/><light name="point" power="0"/><nodes><node><plane name="receiver" material="lit"><normal z="1"/></plane></node></nodes></scene>';
    const root = async ? await loader.parseAsync(text) : loader.parse(text).scene, mesh = root.getObjectByName('receiver');
    const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; mesh.material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /ogreLtcTangent/); assert.equal(shader.fragmentShader.includes('OGRE_LIGHTING_BEGIN'), mode === 'ogre');
    root.userData.restoreOgreLighting(); assert.equal(mesh.material, source); assert.equal(root.getObjectByName('point').decay, 2);
    if (mode === 'ogre') { applyOgreAttenuation(root); applyOgreRectLighting(root); root.userData.restoreOgreLighting(); assert.equal(mesh.material, source); }
  }
});

test('native-only and non-PBR graphs are not mistaken for imported rectangular shader support', () => {
  for (const value of [undefined, {}]) assert.throws(() => applyOgreRectLighting(value), { code: 'E_FORMAT' });
  const root = new THREE.Scene(), native = new THREE.RectAreaLight(); root.add(native, new THREE.PointLight(), new THREE.Mesh()); assert.equal(applyOgreRectLighting(root), undefined);
  native.userData.ogre = { tag: 'foreign' }; assert.equal(applyOgreRectLighting(root), undefined);
  root.add(light(xml('<light type="rect"/>'))); const basic = root.children.find(child => child.isMesh).material;
  const restore = applyOgreRectLighting(root); restore(); assert.equal(root.children.find(child => child.isMesh).material, basic);
});

test('public rectangular activation failure disposes the newly prepared attenuation layer and preserves borrowed materials', async t => {
  for (const point of [true, false]) {
    const loader = new OgreMaxLoader(), source = new THREE.MeshStandardMaterial(); loader.materials.set('lit', source);
    const clone = source.clone; let disposed = 0, sourceDisposed = 0;
    source.addEventListener('dispose', () => sourceDisposed++);
    t.mock.method(source, 'clone', function() { const variant = clone.call(this); variant.addEventListener('dispose', () => disposed++); variant.clone = () => { throw new Error('rect layer failure'); }; return variant; });
    if (!point) t.mock.method(source, 'customProgramCacheKey', () => { throw new Error('rect layer failure'); });
    await assert.rejects(loader.parseAsync(`<scene><light type="rect"/>${point ? '<light/>' : ''}<nodes><node><plane material="lit"><normal z="1"/></plane></node></nodes></scene>`), /rect layer failure/);
    assert.equal(disposed, 1); assert.equal(sourceDisposed, 0);
  }
});
