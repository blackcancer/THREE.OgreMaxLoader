import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { modulativeShadowMaterial } from '../src/modulative-shadow.js';
import { shadows } from '../src/shadows.js';
import { xml, context } from './helpers.js';

test('modulative shader removes additive masking and multiplies colored faded masks', () => {
  const uniforms = { ogreShadowColour: { value: new THREE.Color(0) }, ogreShadowFade: { value: new THREE.Vector2(1, 2) } };
  for (const [source, library] of [[new THREE.MeshPhongMaterial(), 'phong'], [new THREE.MeshStandardMaterial(), 'standard'], [new THREE.MeshLambertMaterial(), 'lambert'], [new THREE.MeshToonMaterial(), 'toon']]) {
    const material = modulativeShadowMaterial(source, uniforms);
    const shader = { fragmentShader: THREE.ShaderLib[library].fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.ogreShadowFade, uniforms.ogreShadowFade);
    assert.ok(shader.fragmentShader.includes('outgoingLight *= ogreShadowMask()'));
    assert.ok(!shader.fragmentShader.includes('directLight.color *= '));
    assert.ok(material.customProgramCacheKey().endsWith(':ogre-modulative'));
    for (const fragmentShader of ['', '#include <lights_fragment_begin>']) assert.throws(() => material.onBeforeCompile({ fragmentShader, uniforms: {} }, {}));
  }
  assert.throws(() => modulativeShadowMaterial(new THREE.MeshBasicMaterial(), uniforms));
});

test('XML modulative configuration owns cached variants and restores original materials', () => {
  const root = new THREE.Scene(), source = new THREE.MeshPhongMaterial();
  const a = new THREE.Mesh(undefined, source), b = new THREE.Mesh(undefined, [source]);
  a.receiveShadow = b.receiveShadow = true; root.add(a, b);
  const camera = new THREE.PerspectiveCamera();
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const allocated = new Set();
  for (const settings of [context(), { ...context(), allocated }]) {
    shadows(xml('<shadows technique="texturemodulative" farDistance="10"><colourShadow r="0.2" g="0.3" b="0.4"/><shadowTextures fadeStart="0.5" fadeEnd="0.9"/></shadows>'), root, settings);
    assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
    root.userData.configureOgreShadows(renderer, camera);
    const variant = a.material;
    assert.notEqual(variant, source); assert.equal(b.material[0], variant);
    root.userData.configureOgreShadows(renderer, camera);
    assert.equal(a.material, variant);
    shadows(xml('<shadows/>'), root, context());
    root.userData.configureOgreShadows(renderer);
    assert.equal(a.material, source); assert.equal(b.material[0], source);
  }
  assert.equal(allocated.size, 1);
  for (const options of ['<shadowTextures fadeStart="1" fadeEnd="0"/>', '<shadowTextures offset="-2"/>']) {
    assert.throws(() => {
      shadows(xml(`<shadows technique="texturemodulative">${options}</shadows>`), root, context());
      root.userData.configureOgreShadows(renderer, camera);
    });
  }
  a.material = new THREE.MeshBasicMaterial();
  shadows(xml('<shadows technique="texturemodulative"/>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer, camera), /Unsupported lit material/);
  root.remove(a); b.receiveShadow = false;
  root.userData.configureOgreShadows(renderer, camera);
  b.receiveShadow = b.castShadow = true;
  shadows(xml('<shadows technique="texturemodulative" selfShadow="false"/>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  const variant = b.material[0];
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(b.material[0], variant);
  for (const Material of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial, THREE.MeshToonMaterial]) {
    const fresh = new THREE.Scene(), receiver = new THREE.Mesh(undefined, new Material());
    receiver.receiveShadow = true; fresh.add(receiver);
    shadows(xml('<shadows technique="texturemodulative"/>'), fresh, context());
    fresh.userData.configureOgreShadows(renderer, camera);
    assert.ok(receiver.material instanceof Material);
  }
});

test('sparse XML shadow colours use OgreMax zero defaults in the live shader uniform', () => {
  const root = new THREE.Scene();
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial());
  receiver.receiveShadow = true; root.add(receiver);
  shadows(xml('<shadows technique="texturemodulative"><colourShadow r="1"/></shadows>'), root, context());
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } }, new THREE.PerspectiveCamera());
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  receiver.material.onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogreShadowColour.value.toArray(), [1, 0, 0]);
});

test('application material replacement survives automatic shadow reconfiguration', () => {
  const root = new THREE.Scene(), mesh = new THREE.Mesh(undefined, new THREE.MeshPhongMaterial());
  mesh.receiveShadow = true; root.add(mesh);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } }, camera = new THREE.PerspectiveCamera();
  shadows(xml('<shadows technique="texturemodulative"/>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  const replacement = new THREE.MeshLambertMaterial({ color: 0x00ff00 });
  mesh.material = replacement;
  root.onBeforeRender(renderer, root, camera, null);
  assert.ok(mesh.material.isMeshLambertMaterial);
  assert.equal(mesh.material.color.getHex(), 0x00ff00);
  const array = [new THREE.MeshStandardMaterial()]; mesh.material = array;
  root.onBeforeRender(renderer, root, camera, null);
  assert.ok(mesh.material[0].isMeshStandardMaterial);
  shadows(xml('<shadows/>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.material, array);
});

test('in-place submaterial replacement, append and removal preserve application choices', () => {
  const root = new THREE.Scene(), first = new THREE.MeshPhongMaterial(), second = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(undefined, [first, second]); mesh.receiveShadow = true; root.add(mesh);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } }, camera = new THREE.PerspectiveCamera();
  shadows(xml('<shadows technique="texturemodulative"/>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  const replacement = new THREE.MeshLambertMaterial(), appended = new THREE.MeshToonMaterial();
  mesh.material[1] = replacement;
  root.userData.configureOgreShadows(renderer, camera);
  mesh.material.push(appended);
  root.userData.configureOgreShadows(renderer, camera);
  mesh.material.pop();
  root.userData.configureOgreShadows(renderer, camera);
  shadows(xml('<shadows/>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.deepEqual(mesh.material, [first, replacement]);
});

test('reordered shadow material arrays unwrap variants instead of stacking shader hooks', () => {
  const root = new THREE.Scene(), a = new THREE.MeshPhongMaterial(), b = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(undefined, [a, b]); mesh.receiveShadow = true; root.add(mesh);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } }, camera = new THREE.PerspectiveCamera();
  shadows(xml('<shadows technique="texturemodulative"/>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  const variants = mesh.material.slice();
  mesh.material.reverse();
  root.userData.configureOgreShadows(renderer, camera);
  assert.deepEqual(mesh.material, [variants[1], variants[0]]);
  mesh.material.push(mesh.material[0]);
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(mesh.material[0], mesh.material[2]);
  shadows(xml('<shadows/>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.deepEqual(mesh.material, [b, a, b]);
});
