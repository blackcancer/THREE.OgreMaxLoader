import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyOgreAttenuation } from '../src/light-attenuation.js';
import { light } from '../src/scene.js';
import { shadows, shadowMaterialSource } from '../src/shadows.js';
import { xml, context } from './helpers.js';

test('attenuation shadow factors have local scopes when Three.js unrolls multiple light families', () => {
  const root = new THREE.Scene();
  const point = light(xml('<light type="point"/>'));
  const mesh = new THREE.Mesh(undefined, new THREE.MeshPhongMaterial());
  root.add(point, mesh);
  const restore = applyOgreAttenuation(root);
  const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.phong.fragmentShader };
  mesh.material.onBeforeCompile(shader, {});
  const factors = shader.fragmentShader.match(/\{ float ogreLightShadowFactor = [^\n]+;\n\s*directLight\.color \*= ogreLightShadowFactor;\n\s*ogreSpecularRadiance \*= ogreLightShadowFactor; \}/g);
  assert.equal(factors.length, 3, 'Point, spot and directional factors each have their own block scope');
  restore();
});

test('XML attenuation configures private shader selectors, converts units and restores ownership', () => {
  const root = new THREE.Scene();
  const point = light(xml('<light><lightAttenuation range="100" constant="2" linear="3" quadric="4"/></light>'));
  const spot = light(xml('<light type="spot"/>'));
  const ordinary = new THREE.PointLight(); root.add(point, spot, ordinary);
  const materials = [new THREE.MeshPhongMaterial(), new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial(), new THREE.MeshToonMaterial(), new THREE.MeshBasicMaterial()];
  const mesh = new THREE.Mesh(undefined, materials), shared = new THREE.Mesh(undefined, materials[0]);
  const plain = new THREE.Mesh(undefined, materials[4]); root.add(mesh, shared, plain);
  const originalDecay = point.decay;
  const restore = applyOgreAttenuation(root, 100);
  assert.equal(point.decay, -1); assert.equal(spot.decay, -2); assert.equal(ordinary.decay, 2);
  assert.equal(point.distance, 1);
  assert.equal(mesh.material[0], shared.material);
  assert.equal(plain.material, materials[4]);
  const shader = { fragmentShader: '#include <lights_pars_begin>', uniforms: {} };
  shared.material.onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogreAttenuation.value[0].toArray(), [2, 300, 40000, 0]);
  assert.deepEqual(shader.uniforms.ogreAttenuation.value[1].toArray(), [1, 0, 0, 2]);
  assert.ok(shared.material.customProgramCacheKey().endsWith(':ogre-lighting:2'));
  assert.throws(() => shared.material.onBeforeCompile({ fragmentShader: '', uniforms: {} }, {}));
  const replacement = new THREE.MeshPhongMaterial(); shared.material = replacement;
  restore(); restore();
  assert.equal(point.decay, originalDecay); assert.equal(point.distance, 100);
  assert.equal(mesh.material, materials); assert.equal(shared.material, replacement);
  applyOgreAttenuation(new THREE.Scene())();
  assert.throws(() => applyOgreAttenuation(root, 0));
  for (const values of [{ constant: -1 }, { constant: 0, linear: 0, quadric: 0 }, { linear: -1 }, { quadric: -1 }, { range: -1 }, { linear: 1e39 }]) {
    const before = { ...point.userData.ogreAttenuation };
    Object.assign(point.userData.ogreAttenuation, values);
    assert.throws(() => applyOgreAttenuation(root));
    point.userData.ogreAttenuation = before;
  }
});

test('attenuation and modulative shadows compose once in either activation order and can be reapplied', () => {
  assert.equal(shadowMaterialSource(new THREE.Group()), undefined);
  for (const shadowsFirst of [false, true]) {
    const root = new THREE.Scene(), source = new THREE.MeshPhongMaterial();
    const object = new THREE.Mesh(undefined, source); object.receiveShadow = true;
    const point = light(xml('<light><lightAttenuation range="100" linear="1"/></light>'));
    root.add(point, object);
    const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
    const camera = new THREE.PerspectiveCamera();
    shadows(xml('<shadows technique="texturemodulative"/>'), root, context());
    if (shadowsFirst) root.userData.configureOgreShadows(renderer, camera);
    const beforeFailure = object.material;
    assert.throws(() => applyOgreAttenuation(root, 0));
    assert.equal(object.material, beforeFailure);
    for (let cycle = 0; cycle < 2; cycle++) {
      const restore = applyOgreAttenuation(root);
      for (let frame = 0; frame < 3; frame++) {
        root.userData.configureOgreShadows(renderer, camera);
        const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.phong.fragmentShader };
        assert.doesNotThrow(() => object.material.onBeforeCompile(shader, renderer));
        assert.equal(shader.fragmentShader.split('vec3 ogreShadowMask()').length - 1, 1);
        assert.equal(shader.fragmentShader.split('uniform vec4 ogreAttenuation[').length - 1, 1);
        assert.equal(shader.fragmentShader.includes('ogreLightShadowFactor'), false);
      }
      restore(); restore();
      assert.equal(point.decay, 2);
      root.userData.configureOgreShadows(renderer, camera);
      const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.phong.fragmentShader };
      object.material.onBeforeCompile(shader, renderer);
      assert.equal(shader.fragmentShader.includes('ogreAttenuation'), false);
      assert.ok(shader.fragmentShader.includes('ogreShadowMask'));
      const currentShadowVariant = object.material;
      restore();
      assert.equal(object.material, currentShadowVariant, 'Repeated restoration must not disturb rebuilt shadows');
    }
    shadows(xml('<shadows technique="none"/>'), root, context());
    root.userData.configureOgreShadows(renderer, camera);
    assert.equal(object.material, source);
  }
});

test('spot falloff selects each imported light and validates metadata before mutation', () => {
  const root = new THREE.Scene(), source = new THREE.MeshPhongMaterial();
  const object = new THREE.Mesh(undefined, source);
  const spots = [0, 0.5, 3].map(falloff => light(xml(`<light type="spot"><lightRange falloff="${falloff}"/></light>`)));
  const ordinary = new THREE.SpotLight(); root.add(object, ...spots, ordinary);
  const restore = applyOgreAttenuation(root);
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  object.material.onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogreAttenuation.value.map(value => value.w), [0, 0.5, 3]);
  assert.deepEqual(spots.map(spot => spot.decay), [-1, -2, -3]);
  assert.equal(ordinary.decay, 2);
  assert.match(shader.fragmentShader, /pow\([\s\S]*ogreAttenuation\[int\(-spotLight.decay - 1.0\)\].w/);
  assert.match(shader.fragmentShader, /getSpotAttenuation\( spotLight.coneCos, spotLight.penumbraCos, angleCos \)/);
  restore();
  assert.equal(object.material, source);
  for (const invalid of [undefined, null, '2', {}, NaN, Infinity, -1, 1e39]) {
    spots[2].userData.ogreSpotFalloff = invalid;
    assert.throws(() => applyOgreAttenuation(root), { code: 'E_FORMAT' });
    assert.equal(object.material, source);
    assert.deepEqual(spots.map(spot => spot.decay), [2, 2, 2]);
  }
});

test('failed material-program preparation disposes variants without changing lights or sources', t => {
  const disposed = [];
  t.mock.method(THREE.Material.prototype, 'dispose', function() { disposed.push(this); });
  const root = new THREE.Scene();
  const point = light(xml('<light><lightAttenuation constant="2"/></light>'));
  const first = new THREE.MeshPhongMaterial(), second = new THREE.MeshPhongMaterial();
  second.customProgramCacheKey = () => { throw new Error('application shader key failed'); };
  const a = new THREE.Mesh(undefined, first), b = new THREE.Mesh(undefined, second);
  root.add(point, a, b);
  assert.throws(() => applyOgreAttenuation(root), /application shader key failed/);
  assert.equal(point.decay, 2);
  assert.equal(a.material, first); assert.equal(b.material, second);
  assert.equal(root.userData.restoreOgreLighting, undefined);
  assert.equal(disposed.length, 2);
  assert.ok(disposed.every(material => material !== first && material !== second));
  second.customProgramCacheKey = THREE.Material.prototype.customProgramCacheKey;
  const restore = applyOgreAttenuation(root);
  assert.equal(point.decay, -1);
  restore();
});

test('specular uniforms track intensity, visibility, camera layers and shadow-priority ordering', () => {
  const root = new THREE.Scene();
  root.userData.ogreUnitConversion = 10;
  const point = light(xml('<light><colourSpecular r="1" g="0" b="0"/></light>'));
  const imported = light(xml('<light type="directional"><colourSpecular r="0" g="0" b="1"/></light>'));
  const native = new THREE.DirectionalLight(0x00ff00, 2);
  imported.castShadow = true;
  native.map = { isTexture: true };
  const source = new THREE.MeshStandardMaterial();
  let called = 0;
  source.onBeforeRender = function() { called++; assert.equal(this, object.material); };
  const object = new THREE.Mesh(undefined, source);
  root.add(point, native, imported, object);
  const restore = applyOgreAttenuation(root);
  assert.equal(point.distance, 10000);
  const shader = { fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  object.material.onBeforeCompile(shader, {});
  const camera = new THREE.PerspectiveCamera();
  object.material.onBeforeRender({ useLegacyLights: true }, root, camera);
  assert.equal(called, 1);
  assert.ok(Math.abs(shader.uniforms.ogreSpecular.value[0].r - Math.PI) < 1e-12);
  assert.deepEqual(shader.uniforms.ogreDirectionalSpecular.value.map(c => c.toArray()), [[0, 0, Math.PI], [0, 2 * Math.PI, 0]]);
  imported.layers.set(1);
  point.intensity = 3;
  object.material.onBeforeRender({}, root, camera);
  assert.deepEqual(shader.uniforms.ogreDirectionalSpecular.value.map(c => c.toArray()), [[0, 2, 0]]);
  assert.deepEqual(shader.uniforms.ogreSpecular.value[0].toArray(), [3, 0, 0]);
  object.material.onBeforeRender({}, new THREE.Group(), camera);
  assert.deepEqual(shader.uniforms.ogreDirectionalSpecular.value.map(c => c.toArray()), [[0, 2, 0]]);
  imported.layers.set(0);
  native.visible = false;
  object.material.onBeforeRender({}, root, null);
  assert.deepEqual(shader.uniforms.ogreDirectionalSpecular.value.map(c => c.toArray()), [[0, 0, 1]]);
  assert.match(shader.fragmentShader, /ogreSpecularRadiance/);
  restore();
  assert.equal(object.material, source);
});
