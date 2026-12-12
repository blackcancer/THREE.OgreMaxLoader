import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lispsmWarp } from '../src/lispsm-shadow.js';
import { focusedProjection } from '../src/focused-shadow.js';
import { scene } from '../src/scene.js';
import { shadows } from '../src/shadows.js';
import { xml, context } from './helpers.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const body = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-5, -1].map(z => new THREE.Vector3(x, y, z))));
const nearest = new THREE.Vector3(0, 0, -2);
const direction = new THREE.Vector3(1, 0, 0);
const view = () => new THREE.PerspectiveCamera(60, 1, 1, 9);

test('LiSPSM default simple NOpt has a hand-derived matrix and flattens near camera/light alignment', () => {
  const camera = view(), matrix = new THREE.Matrix4();
  const snapshots = [camera.projectionMatrix.elements.slice(), body.map(p => p.toArray()), nearest.toArray(), direction.toArray()];
  const actual = lispsmWarp(camera, matrix, body, nearest, direction);
  // NOpt=(2+sqrt(1*9))*0.1=0.5; body depth=4; centre Z=-0.5.
  const expected = new THREE.Matrix4().set(0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, -1.25, -1.75, 0, 0, -1, -0.5);
  actual.elements.forEach((v, i) => close(v, expected.elements[i]));
  close(new THREE.Vector3(0, 0, -1).applyMatrix4(actual).z, -1);
  close(new THREE.Vector3(0, 0, -5).applyMatrix4(actual).z, 1);
  for (const z of [-1, 1]) close(lispsmWarp(camera, matrix, body, nearest, new THREE.Vector3(0, 0, z)).elements[0], 10.5);
  for (const angle of [0.451, 0.451 - 1e-5, 0.451 + 1e-5]) {
    const light = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
    const cosine = Math.cos(angle), threshold = Math.cos(0.451);
    const tweak = cosine >= threshold ? 1 + 20 * (cosine - threshold) / (1 - threshold) : 1;
    close(lispsmWarp(camera, matrix, body, nearest, light).elements[0], 0.5 * tweak);
  }
  assert.deepEqual([camera.projectionMatrix.elements, body.map(p => p.toArray()), nearest.toArray(), direction.toArray()], snapshots);
  assert.ok(matrix.equals(new THREE.Matrix4()));
});

test('source LiSPSM retains raw direction magnitude in the pinned alignment tweak', () => {
  const camera = view(), light = new THREE.Vector3(0, 0, -2);
  const threshold = Math.cos(0.451), expectedTweak = 1 + 20 * (2 - threshold) / (1 - threshold);
  const source = lispsmWarp(camera, new THREE.Matrix4(), body, nearest, light, true);
  close(source.elements[0], 0.5 * expectedTweak);
  const normalized = lispsmWarp(camera, new THREE.Matrix4(), body, nearest, light);
  close(normalized.elements[0], 10.5);
  assert.deepEqual(light.toArray(), [0, 0, -2]);
  assert.throws(() => lispsmWarp(camera, new THREE.Matrix4(), body, nearest, light, 'true'), { code: 'E_FORMAT' });
});

test('LiSPSM warp fits the body to the clip cube and retains identity/native fallbacks', () => {
  const camera = view();
  const lightView = new THREE.Matrix4().makeRotationX(0.7);
  const lightProjection = new THREE.Matrix4().makeScale(0.5, 0.25, 0.1);
  const uniform = focusedProjection(camera, lightView, lightProjection, body, body);
  const warped = focusedProjection(camera, lightView, lightProjection, body, body,
    (space, point) => lispsmWarp(camera, space, body, point, direction));
  assert.ok(warped && !warped.equals(uniform));
  const clip = body.map(p => p.clone().applyMatrix4(warped.clone().multiply(lightView)));
  for (const axis of ['x', 'y', 'z']) {
    close(Math.min(...clip.map(p => p[axis])), -1); close(Math.max(...clip.map(p => p[axis])), 1);
  }
  assert.ok(lispsmWarp(camera, new THREE.Matrix4(), [], nearest, direction).equals(new THREE.Matrix4()));
  camera.far = Infinity;
  assert.ok(lispsmWarp(camera, new THREE.Matrix4(), body, nearest, direction).equals(new THREE.Matrix4()));
  assert.equal(focusedProjection(camera, lightView, lightProjection, body, body, () => null), null);
  assert.throws(() => focusedProjection(camera, lightView, lightProjection, body, body, 42), /warp/);
  for (const bad of [{}, new THREE.Matrix4().multiplyScalar(Infinity)]) {
    assert.throws(() => focusedProjection(camera, lightView, lightProjection, body, body, () => bad), /warp/);
  }
  assert.equal(lispsmWarp(view(), new THREE.Matrix4(), [nearest], nearest, direction), null);
  assert.equal(lispsmWarp(view(), new THREE.Matrix4().multiplyScalar(0), body, nearest, direction), null);
  assert.equal(lispsmWarp(view(), new THREE.Matrix4(), body, new THREE.Vector3(1e308, 0, -1e308), direction), null);
});

test('LiSPSM validates malformed and degenerate camera, matrix, geometry and light inputs', () => {
  const args = [view(), new THREE.Matrix4(), body, nearest, direction];
  for (const [i, invalid] of [
    [0, [null, {}, Object.assign(view(), { near: 0 }), Object.assign(view(), { near: Infinity }), Object.assign(view(), { far: 0 }), Object.assign(view(), { far: NaN }), Object.assign(view(), { far: '9' })]],
    [1, [null, {}, new THREE.Matrix4().multiplyScalar(Infinity)]],
    [2, [null, {}, [null], [{}], [new THREE.Vector3(NaN, 0, 0)]]],
    [3, [null, {}, new THREE.Vector3(Infinity, 0, 0)]],
    [4, [null, {}, new THREE.Vector3(NaN, 0, 0), new THREE.Vector3(), new THREE.Vector3(1.7e308, 1.7e308, 0)]]
  ]) for (const value of invalid) {
    const input = args.slice(); input[i] = value;
    assert.throws(() => lispsmWarp(...input), { code: 'E_FORMAT' });
  }
  for (const scale of [0, Infinity]) {
    const camera = view(); camera.scale.setScalar(scale);
    assert.throws(() => lispsmWarp(camera, new THREE.Matrix4(), body, nearest, direction), { code: 'E_FORMAT' });
  }
  for (const invalidate of [camera => { camera.scale.x = 0; }, camera => { camera.position.x = Infinity; }, camera => { camera.scale.x = 1e200; camera.scale.y = 1e200; }]) {
    const camera = view(); invalidate(camera);
    assert.throws(() => lispsmWarp(camera, new THREE.Matrix4(), body, nearest, direction), { code: 'E_FORMAT' });
  }
});

test('XML LiSPSM defaults to unwarped focus and explicit complex adjustment refits directional and spot views', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = view(); camera.position.z = 6; camera.updateMatrixWorld();
  for (const type of ['directional', 'spot']) {
    const fixture = `<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="LiSpSm"/></shadows></environment><light name="light" type="${type}"><position x="3" y="4" z="8"/><normal x="-3" y="-4" z="-8"/></light><nodes><node><plane width="4" height="4"><normal z="1"/></plane></node><node><position z="1"/><plane width="1" height="1"><normal z="1"/></plane></node></nodes></scene>`;
    const complex = ' useSimpleOptimalAdjust="false" optimalAdjustFactor="2"';
    const root = scene(xml(fixture.replace('type="LiSpSm"', 'type="LiSpSm"' + complex)), { ...context(), strict: true }).root;
    const light = root.getObjectByName('light');
    root.userData.configureOgreShadows(renderer, camera); light.shadow.updateMatrices(light);
    const projection = light.shadow.camera.projectionMatrix.clone();
    assert.ok(projection.elements.every(Number.isFinite));
    const sourceNormal = light.userData.ogreLightDirection.slice(), target = light.target.position.clone();
    const normalized = new THREE.Vector3(...sourceNormal).normalize();
    light.userData.ogreLightDirection = normalized.toArray();
    root.userData.configureOgreShadows(renderer, camera);
    assert.ok(!light.shadow.camera.projectionMatrix.equals(projection), 'Source normal magnitude affects alignment, not just its angle');
    assert.ok(light.target.position.equals(target), 'Alignment calculation must not rewrite the light target');
    const normalizedProjection = light.shadow.camera.projectionMatrix.clone(), beforeRenderer = { ...renderer.shadowMap };
    light.userData.ogreLightDirection = [0, 0, 0];
    assert.throws(() => root.userData.configureOgreShadows(renderer, camera), { code: 'E_FORMAT' });
    assert.ok(light.shadow.camera.projectionMatrix.equals(normalizedProjection));
    assert.deepEqual(renderer.shadowMap, beforeRenderer);
    light.userData.ogreLightDirection = sourceNormal;
    root.userData.configureOgreShadows(renderer, camera);
    assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
    const implicit = scene(xml(fixture.replace(' type="LiSpSm"', '')), context()).root;
    implicit.userData.configureOgreShadows(renderer, camera);
    const simple = scene(xml(fixture.replace('type="LiSpSm"', 'type="LiSpSm" optimalAdjustFactor="2"')), context()).root;
    simple.userData.configureOgreShadows(renderer, camera);
    const uniform = scene(xml(fixture.replace('LiSpSm', 'uniformfocused')), context()).root;
    uniform.userData.configureOgreShadows(renderer, camera);
    const focused = uniform.getObjectByName('light').shadow.camera.projectionMatrix;
    // LoadShadowCameraSetup in the later reader sets the factor to zero in
    // simple mode. Omitting type selects LiSPSM with the same simple policy.
    assert.ok(focused.equals(implicit.getObjectByName('light').shadow.camera.projectionMatrix));
    assert.ok(focused.equals(simple.getObjectByName('light').shadow.camera.projectionMatrix));
    assert.ok(!projection.equals(focused));
    const native = scene(xml(fixture.replace('LiSpSm', 'uniform')), context()).root;
    native.userData.configureOgreShadows(renderer, camera);
    native.getObjectByName('light').shadow.updateMatrices(native.getObjectByName('light'));
    assert.ok(!projection.equals(native.getObjectByName('light').shadow.camera.projectionMatrix));
    shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform"/></shadows>'), root, context());
    root.userData.configureOgreShadows(renderer, camera); light.shadow.updateMatrices(light);
    assert.ok(light.shadow.camera.projectionMatrix.equals(native.getObjectByName('light').shadow.camera.projectionMatrix));
    shadows(xml(`<shadows technique="textureadditive"><shadowCameraSetup ${complex}/></shadows>`), root, context());
    root.userData.configureOgreShadows(renderer, camera); light.shadow.updateMatrices(light);
    assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
    const movedView = camera.clone(); movedView.position.x = 0.4; movedView.lookAt(0, 0, 0); movedView.updateMatrixWorld();
    root.onBeforeRender(renderer, root, movedView);
    assert.ok(!projection.equals(light.shadow.camera.projectionMatrix), 'LiSPSM must refit for the next active view');
    shadows(xml('<shadows technique="none"/>'), root, context());
    root.userData.configureOgreShadows(renderer, camera);
    assert.equal(renderer.shadowMap.enabled, false);
    const empty = scene(xml(fixture.replace('LiSpSm', '')), context()).root;
    empty.userData.configureOgreShadows(renderer, camera);
    const emptyLight = empty.getObjectByName('light');
    emptyLight.shadow.updateMatrices(emptyLight);
    assert.ok(emptyLight.shadow.camera.projectionMatrix.equals(native.getObjectByName('light').shadow.camera.projectionMatrix), 'Explicit empty setup type selects uniform');
  }
});

test('XML point LiSPSM requires a view and retains source uniform fallback for an empty focus body', () => {
  const root = scene(xml('<scene><environment><shadows technique="textureadditive"><shadowCameraSetup/></shadows></environment><light type="point"/></scene>'), context()).root;
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  assert.equal(renderer.shadowMap.enabled, false);
  root.userData.configureOgreShadows(renderer, view());
  assert.equal(renderer.shadowMap.enabled, true);
  let light; root.traverse(child => { if (child.isPointLight) light = child; });
  assert.equal(light.shadow.getViewportCount(), 1); assert.equal(light.shadow.camera.fov, 120);
});
