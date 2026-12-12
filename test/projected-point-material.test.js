import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { materialVariantOf } from '../src/material-variants.js';
import { projectedPointCasterMaterial, projectedPointReceiverMaterial, setProjectedPointMatrix } from '../src/projected-point-material.js';

test('projected point receivers follow live renderer matrix order and preserve source compile/cache hooks', () => {
  const source = new THREE.MeshPhongMaterial();
  let calls = 0;
  source.onBeforeCompile = function (shader, renderer) { calls++; assert.equal(this.isMeshPhongMaterial, true); assert.equal(renderer, 42); shader.uniforms.source = { value: 7 }; };
  source.customProgramCacheKey = function () { return `caller:${this.type}`; };
  const callerHook = source.onBeforeCompile, callerKey = source.customProgramCacheKey;
  const before = THREE.ShaderChunk.shadowmap_pars_fragment;
  const variant = projectedPointReceiverMaterial(source);
  assert.notEqual(variant, source); assert.ok(materialVariantOf(variant, source));
  assert.equal(variant.customProgramCacheKey(), 'caller:MeshPhongMaterial:ogre-projected-point-receiver');
  const native = new THREE.Matrix4(), planar = new THREE.Matrix4();
  setProjectedPointMatrix(planar, true);
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: { pointShadowMatrix: { value: [native, planar] } } };
  variant.onBeforeCompile(shader, 42);
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0, 1]);
  shader.uniforms.pointShadowMatrix.value = [planar, native, planar.clone()];
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [1, 0, 0]);
  assert.ok(shader.fragmentShader.includes('getOgrePointShadow( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]'));
  assert.ok(shader.fragmentShader.includes('return getPointShadow(shadowMap'));
  assert.equal(shader.uniforms.source.value, 7);
  setProjectedPointMatrix(planar, false);
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0, 0, 0]);
  assert.equal(source.onBeforeCompile, callerHook); assert.equal(source.customProgramCacheKey, callerKey);
  assert.equal(THREE.ShaderChunk.shadowmap_pars_fragment, before); assert.equal(calls, 1);
});

test('projected point receivers adapt shadow-mask chunks without inventing shadows for unlit/custom programs', () => {
  const shadow = projectedPointReceiverMaterial(new THREE.ShadowMaterial());
  const shader = { fragmentShader: THREE.ShaderLib.shadow.fragmentShader, uniforms: {} };
  shadow.onBeforeCompile(shader, {});
  assert.ok(shader.fragmentShader.includes('getOgrePointShadow( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]'));
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, []);
  shader.uniforms.pointShadowMatrix = { value: [] };
  assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, []);
  const plain = { fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', uniforms: {} };
  projectedPointReceiverMaterial(new THREE.MeshBasicMaterial()).onBeforeCompile(plain, {});
  assert.deepEqual(plain.uniforms, {}); assert.equal(plain.fragmentShader, 'void main(){gl_FragColor=vec4(1.);}');
  for (const invalid of [null, {}]) assert.throws(() => projectedPointReceiverMaterial(invalid), { code: 'E_ADAPTER' });
  for (const [matrix, value] of [[null, true], [{}, true], [new THREE.Matrix4(), 1]]) assert.throws(() => setProjectedPointMatrix(matrix, value), { code: 'E_FORMAT' });
});

test('projected distance casters read each active light and retain native radial/morph/alpha shader paths', () => {
  const source = new THREE.MeshDistanceMaterial();
  let calls = 0; source.onBeforeCompile = function (shader) { calls++; shader.uniforms.caller = { value: 2 }; };
  source.customProgramCacheKey = function () { return this.type; };
  const variant = projectedPointCasterMaterial(source);
  assert.ok(materialVariantOf(variant, source));
  assert.equal(variant.customProgramCacheKey(), 'MeshDistanceMaterial:ogre-projected-point-caster');
  const light = new THREE.PointLight(), properties = { light };
  const renderer = { properties: { get: material => { assert.equal(material, variant); return properties; } } };
  const shader = { vertexShader: THREE.ShaderLib.distanceRGBA.vertexShader, fragmentShader: THREE.ShaderLib.distanceRGBA.fragmentShader, uniforms: {} };
  variant.onBeforeCompile(shader, renderer);
  assert.equal(shader.uniforms.ogreProjectedCaster.value, false);
  setProjectedPointMatrix(light.shadow.matrix, true);
  assert.equal(shader.uniforms.ogreProjectedCaster.value, true);
  properties.light = new THREE.PointLight();
  assert.equal(shader.uniforms.ogreProjectedCaster.value, false);
  delete properties.light; assert.equal(shader.uniforms.ogreProjectedCaster.value, false);
  properties.light = {}; assert.equal(shader.uniforms.ogreProjectedCaster.value, false);
  assert.ok(shader.vertexShader.includes('#include <skinning_vertex>') && shader.vertexShader.includes('#include <morphtarget_vertex>'));
  assert.ok(shader.fragmentShader.includes('#include <alphatest_fragment>') && shader.fragmentShader.includes('float dist = length( vWorldPosition - referencePosition );'));
  assert.ok(shader.fragmentShader.includes('0.5 * ogreProjectedZW.x / ogreProjectedZW.y + 0.5'));
  assert.equal(calls, 1); assert.equal(shader.uniforms.caller.value, 2);
  const noRenderer = { vertexShader: THREE.ShaderLib.distanceRGBA.vertexShader, fragmentShader: THREE.ShaderLib.distanceRGBA.fragmentShader, uniforms: {} };
  variant.onBeforeCompile(noRenderer); assert.equal(noRenderer.uniforms.ogreProjectedCaster.value, false);
  const emptyRenderer = { vertexShader: THREE.ShaderLib.distanceRGBA.vertexShader, fragmentShader: THREE.ShaderLib.distanceRGBA.fragmentShader, uniforms: {} };
  variant.onBeforeCompile(emptyRenderer, {}); assert.equal(emptyRenderer.uniforms.ogreProjectedCaster.value, false);
});

test('projected distance casters reject incompatible adapters rather than silently packing wrong depth', () => {
  for (const source of [null, {}, new THREE.MeshDepthMaterial()]) assert.throws(() => projectedPointCasterMaterial(source), { code: 'E_ADAPTER' });
  const material = projectedPointCasterMaterial(new THREE.MeshDistanceMaterial());
  for (const shader of [
    { vertexShader: 'void main(){}', fragmentShader: THREE.ShaderLib.distanceRGBA.fragmentShader, uniforms: {} },
    { vertexShader: THREE.ShaderLib.distanceRGBA.vertexShader, fragmentShader: 'void main(){}', uniforms: {} }
  ]) assert.throws(() => material.onBeforeCompile(shader, {}), { code: 'E_ADAPTER' });
});

test('projected point variants distinguish caller compile hooks in their default program cache keys', () => {
  for (const [Constructor, derive] of [[THREE.MeshPhongMaterial, projectedPointReceiverMaterial], [THREE.MeshDistanceMaterial, projectedPointCasterMaterial]]) {
    const first = new Constructor(), second = new Constructor();
    first.onBeforeCompile = shader => { shader.uniforms.first = { value: 1 }; };
    second.onBeforeCompile = shader => { shader.uniforms.second = { value: 2 }; };
    const firstKey = first.customProgramCacheKey(), secondKey = second.customProgramCacheKey();
    assert.notEqual(firstKey, secondKey);
    const a = derive(first), b = derive(second);
    assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
    assert.ok(a.customProgramCacheKey().startsWith(firstKey) && b.customProgramCacheKey().startsWith(secondKey));
  }
});

test('projected point receivers preserve already-expanded caller lighting and shadow-mask loops', () => {
  const source = new THREE.MeshPhongMaterial();
  source.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + THREE.ShaderChunk.shadowmask_pars_fragment);
  };
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  projectedPointReceiverMaterial(source).onBeforeCompile(shader, {});
  assert.ok(!shader.fragmentShader.includes('getPointShadow( pointShadowMap[ i ]'));
  assert.equal(shader.fragmentShader.match(/getOgrePointShadow\( UNROLLED_LOOP_INDEX/g).length, 2);
  assert.ok(shader.fragmentShader.includes('return getPointShadow(shadowMap'));
});
