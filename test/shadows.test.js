import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { scene } from '../src/scene.js';
import { shadows } from '../src/shadows.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { pointShadowCamera } from '../src/point-shadow.js';
import { focusedSpotBodies } from '../src/focused-shadow.js';
import { xml, context, transport } from './helpers.js';

const pointSetup = '<shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowTextures size="512"/><shadowCameraSetup type="planeoptimal"/></shadows>';

test('nested XML point/spot shadow positions use independent OGRE component composition, not sheared Three.js matrices', async () => {
  const loader = new OgreMaxLoader(); loader.lightingMode = 'three';
  const view = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 10); view.position.z = 5;
  // Avoid closest-LVS ties: the source algorithm selects the first strict maximum.
  // Symmetric views are qualified separately by rendered shadow-mask equivalence.
  view.lookAt(0.2, 0.3, 0);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const type of ['point', 'spot']) for (const setup of ['uniform', 'uniformfocused', 'lispsm', 'planeoptimal']) {
    const environment = `<environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="${setup}"/></shadows></environment>`;
    const surfaces = '<node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane width="0.4" height="0.4"><normal z="1"/></plane></node>';
    const fields = '<lightAttenuation range="100"/><lightRange inner="1" outer="1.4"/>';
    const nested = await loader.parseAsync(`<scene>${environment}<nodes><node name="outer"><position x="2" y="-6" z="6"/><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 2}"/><scale x="2" y="1" z="1"/><node name="inner"><position x="1"/><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 2}"/><scale x="1" y="3" z="1"/><light name="light" type="${type}"><position x="1" z="4"/><normal x="4" y="2"/>${fields}</light></node></node>${surfaces}</nodes></scene>`);
    // Use source Real inputs for the analytic flat control as well. Keep the
    // original tolerances so a wrong order or parent-scale term remains visible.
    const angle = Math.fround(Math.PI / 2);
    const rotateZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
    const rotateY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const orientation = rotateZ.clone().multiply(rotateY);
    const base = new THREE.Vector3(2, -6, 6);
    const translated = new THREE.Vector3(2, 0, 0).applyQuaternion(rotateZ);
    const relative = new THREE.Vector3(2, 0, 4).applyQuaternion(orientation);
    const expected = base.clone().add(translated).add(relative);
    const normal = new THREE.Vector3(4, 2, 0).applyQuaternion(orientation);
    const flat = await loader.parseAsync(`<scene>${environment}<light name="light" type="${type}"><position/><normal x="${normal.x}" y="${normal.y}" z="${normal.z}"/>${fields}</light><nodes>${surfaces}</nodes></scene>`);
    const light = nested.getObjectByName('light'), reference = flat.getObjectByName('light');
    // Rz90 * ((2,1,1)*(1,0,0)) + (2,-6,6) = (2,-4,6).
    // Rz90*Ry90 * ((2,3,1)*(1,0,4)) = (0,4,-2).
    nested.updateWorldMatrix(true, true);
    assert.ok(light.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 1e-10);
    const outer = nested.getObjectByName('outer'), inner = nested.getObjectByName('inner');
    const naive = light.position.clone().applyMatrix4(outer.matrix.clone().multiply(inner.matrix));
    const sheared = new THREE.Vector3(1, 0, 4).multiply(new THREE.Vector3(1, 3, 1))
      .applyQuaternion(rotateY).add(new THREE.Vector3(1, 0, 0)).multiply(new THREE.Vector3(2, 1, 1))
      .applyQuaternion(rotateZ).add(base);
    assert.ok(naive.distanceTo(sheared) < 1e-10);
    assert.ok(naive.distanceTo(light.getWorldPosition(new THREE.Vector3())) > 4);
    for (const moved of [false, true]) {
      if (moved) { inner.position.x = 2; expected.add(translated); }
      reference.position.copy(expected);
      nested.userData.configureOgreShadows(renderer, view); flat.userData.configureOgreShadows(renderer, view);
      light.shadow.updateMatrices(light); reference.shadow.updateMatrices(reference);
      assert.ok(light.getWorldPosition(new THREE.Vector3()).distanceTo(expected) < 1e-10);
      light.shadow.matrix.elements.forEach((value, i) => assert.ok(Math.abs(value - reference.shadow.matrix.elements[i]) < 1e-7, `${type}/${setup}/${moved}: ${i}; source=${JSON.stringify(light.shadow.matrix.elements)}; flat=${JSON.stringify(reference.shadow.matrix.elements)}`));
      assert.ok(light.position.equals(new THREE.Vector3(1, 0, 4)), 'Configuration must not rewrite the source light position');
    }
  }
});

test('public XML spot clips convert source range, refit finite/infinite transitions and preserve owned state on invalid intervals', async () => {
  const loader = new OgreMaxLoader(); loader.convertCoordinates = true; loader.lightingMode = 'three';
  const view = new THREE.PerspectiveCamera(60, 1, 0.2, 100); view.position.z = 6;
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  for (const setup of ['uniform', 'uniformfocused', 'lispsm']) {
    const root = await loader.parseAsync(`<scene upAxis="y" unitsPerMeter="1000"><environment><shadows technique="textureadditive" farDistance="50000"><shadowCameraSetup type="${setup}"/></shadows></environment><light name="spot" type="spot"><position x="2000" z="4000"/><normal x="-2" z="-4"/><lightAttenuation range="40000"/></light><nodes><node><plane width="4000" height="4000" castShadows="false"><normal z="1"/></plane></node><node><position z="1000"/><plane width="1000" height="1000"><normal z="1"/></plane></node></nodes></scene>`);
    const light = root.getObjectByName('spot'), native = light.shadow.updateMatrices;
    assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
    assert.equal(light.shadow.updateMatrices, native);
    root.userData.configureOgreShadows(renderer, view);
    assert.equal(light.shadow.camera.near, 0.2); assert.equal(light.shadow.camera.far, 40);
    // Keep the light origin inside the view when its source sphere shrinks.
    view.position.x = 2;
    light.userData.ogreAttenuation.range = 0;
    root.userData.configureOgreShadows(renderer, view);
    assert.equal(light.shadow.camera.far, Infinity);
    const projection = light.shadow.camera.projectionMatrix.clone(), hook = light.shadow.updateMatrices;
    assert.ok(projection.elements.every(Number.isFinite));
    const inverse = projection.clone().multiply(light.shadow.camera.projectionMatrixInverse);
    inverse.elements.forEach((value, i) => assert.ok(Math.abs(value - new THREE.Matrix4().elements[i]) < 1e-7));
    light.userData.ogreAttenuation.range = 200;
    assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_RANGE' });
    assert.equal(light.shadow.updateMatrices, hook); assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
    light.userData.ogreAttenuation.range = 40000;
    view.near = 0.3; view.updateProjectionMatrix();
    root.userData.configureOgreShadows(renderer, view);
    assert.equal(light.shadow.camera.near, 0.3); assert.equal(light.shadow.camera.far, 40);
    shadows(xml('<shadows technique="none"/>'), root, context());
    root.userData.configureOgreShadows(renderer);
    assert.equal(light.shadow.updateMatrices, native); assert.equal(light.shadow.camera.near, 0.5); assert.equal(light.shadow.camera.far, 500);
    view.position.x = 0; view.near = 0.2; view.updateProjectionMatrix();
  }
});

test('XML spot uniform/focused/LiSPSM controllers follow source orientation and restore native hooks', async () => {
  const loader = new OgreMaxLoader(); loader.lightingMode = 'three';
  const view = new THREE.PerspectiveCamera(60, 1, 0.1, 100); view.position.z = 6;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const setup of ['uniform', 'uniformfocused', 'lispsm']) {
    const root = await loader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="${setup}"/></shadows></environment><nodes><node><position z="4"/><light name="spot" type="spot"><normal x="-2" z="-4"/><lightRange inner="1" outer="1.4"/></light></node><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position z="1"/><plane width="1" height="1"><normal z="1"/></plane></node></nodes></scene>`);
    const light = root.getObjectByName('spot'), native = light.shadow.updateMatrices;
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    const reference = light.shadow.matrix.clone(), projection = light.shadow.camera.projectionMatrix.clone();
    light.parent.scale.set(2, 3, 4); light.rotation.x = 0.7;
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    light.shadow.matrix.elements.forEach((value, i) => assert.ok(Math.abs(value - reference.elements[i]) < 1e-7, `${setup}: ${i}`));
    const owned = light.shadow.updateMatrices;
    light.userData.ogreLightDirection = [0, 0, 0];
    assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_FORMAT' });
    assert.equal(light.shadow.updateMatrices, owned); assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
    light.userData.ogreLightDirection = [-2, 0, -4];
    light.parent.rotation.y = 0.2;
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    assert.ok(!light.shadow.matrix.equals(reference));
    shadows(xml('<shadows technique="none"/>'), root, context());
    root.userData.configureOgreShadows(renderer);
    assert.equal(light.shadow.updateMatrices, native);
  }
});

test('XML directional projections use parent orientation without inheriting parent scale or light-local rotation', async () => {
  const loader = new OgreMaxLoader(); loader.lightingMode = 'three';
  const view = new THREE.PerspectiveCamera(60, 1, 0.1, 100); view.position.z = 6;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const setup of ['uniform', 'uniformfocused', 'lispsm', 'planeoptimal']) {
    const fixture = `<scene><environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="${setup}"/></shadows></environment><nodes><node><rotation axisX="0" axisY="1" axisZ="0" angle="0.3"/><light name="sun" type="directional"><normal x="-2" y="-1" z="-4"/></light></node><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position z="1"/><plane width="1" height="1"><normal z="1"/></plane></node></nodes></scene>`;
    const root = await loader.parseAsync(fixture), light = root.getObjectByName('sun');
    const originalNormal = light.userData.ogreLightDirection.slice(), originalTarget = light.target.position.clone();
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    const reference = light.shadow.matrix.clone();
    light.parent.scale.set(2, 3, 4); light.rotation.x = 0.7;
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    light.shadow.matrix.elements.forEach((value, index) => assert.ok(Math.abs(value - reference.elements[index]) < 1e-7, `${setup}: matrix element ${index}`));
    assert.deepEqual(light.userData.ogreLightDirection, originalNormal); assert.ok(light.target.position.equals(originalTarget));
    const hook = light.shadow.updateMatrices, projection = light.shadow.camera.projectionMatrix.clone(), rendererState = { ...renderer.shadowMap };
    light.userData.ogreLightDirection = [0, 0, 0];
    assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_FORMAT' });
    assert.equal(light.shadow.updateMatrices, hook); assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
    assert.deepEqual(renderer.shadowMap, rendererState);
    light.userData.ogreLightDirection = originalNormal;
    light.parent.rotation.y = 0.6;
    root.userData.configureOgreShadows(renderer, view); light.shadow.updateMatrices(light);
    assert.ok(!light.shadow.matrix.equals(reference), `${setup}: parent orientation must remain effective`);
  }
});

test('public XML point LiSPSM warps the positional body, honors raw normals and preserves state on invalid directions', async () => {
  const loader = new OgreMaxLoader(); loader.lightingMode = 'three';
  const fixture = '<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="lispsm"/></shadows></environment><light name="point" type="point"><position x="2" z="4"/><lightAttenuation range="100"/></light><nodes><node><plane name="receiver" width="4" height="3" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane name="caster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>';
  const complex = 'useSimpleOptimalAdjust="false" optimalAdjustFactor="2"';
  const root = await loader.parseAsync(fixture.replace('type="lispsm"', 'type="lispsm" ' + complex)), light = root.getObjectByName('point');
  const nativeHook = light.shadow.updateMatrices;
  const sourceReceiver = root.getObjectByName('receiver').material;
  const sourceDistance = root.getObjectByName('caster').customDistanceMaterial;
  const view = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 10); view.position.z = 5;
  const viewProjection = view.projectionMatrix.clone();
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  root.userData.configureOgreShadows(renderer, view);
  const projection = light.shadow.camera.projectionMatrix.clone();
  const implicit = await loader.parseAsync(fixture.replace('type="lispsm"', complex));
  implicit.userData.configureOgreShadows(renderer, view);
  assert.ok(implicit.getObjectByName('point').shadow.camera.projectionMatrix.equals(projection));
  const focused = await loader.parseAsync(fixture.replace('type="lispsm"', 'type="uniformfocused"'));
  focused.userData.configureOgreShadows(renderer, view);
  assert.ok(!projection.equals(focused.getObjectByName('point').shadow.camera.projectionMatrix));
  const simple = await loader.parseAsync(fixture);
  simple.userData.configureOgreShadows(renderer, view);
  assert.ok(simple.getObjectByName('point').shadow.camera.projectionMatrix.equals(focused.getObjectByName('point').shadow.camera.projectionMatrix));
  const uniform = pointShadowCamera(light, view, 0.6);
  const empty = await loader.parseAsync(fixture.replace('type="lispsm"', 'type=""'));
  empty.userData.configureOgreShadows(renderer, view);
  assert.ok(empty.getObjectByName('point').shadow.camera.projectionMatrix.equals(uniform.projectionMatrix));
  assert.ok(light.shadow.camera.matrixWorldInverse.equals(uniform.matrixWorldInverse));
  const sourceBounds = new THREE.Box3(new THREE.Vector3(-2, -1.5, 0), new THREE.Vector3(2, 1.5, 5));
  const frustum = new THREE.Frustum().setFromProjectionMatrix(uniform.projectionMatrix.clone().multiply(uniform.matrixWorldInverse));
  const { bodyB } = focusedSpotBodies(view, sourceBounds, frustum, new THREE.Vector3(2, 0, 4));
  assert.ok(bodyB.length >= 4);
  const clip = bodyB.map(p => p.clone().applyMatrix4(light.shadow.camera.matrixWorldInverse).applyMatrix4(projection));
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(Math.min(...clip.map(p => p[axis])) + 1) < 1e-7);
    assert.ok(Math.abs(Math.max(...clip.map(p => p[axis])) - 1) < 1e-7);
  }
  assert.ok(view.projectionMatrix.equals(viewProjection));
  const receiver = root.getObjectByName('receiver'), caster = root.getObjectByName('caster');
  const hook = light.shadow.updateMatrices, receiverMaterial = receiver.material, distanceMaterial = caster.customDistanceMaterial;
  light.userData.ogrePointDirection = [0, 0, 0];
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_FORMAT' });
  assert.equal(light.shadow.updateMatrices, hook); assert.ok(light.shadow.camera.projectionMatrix.equals(projection));
  assert.equal(receiver.material, receiverMaterial); assert.equal(caster.customDistanceMaterial, distanceMaterial);
  light.userData.ogrePointDirection = [0, 0, -2];
  root.userData.configureOgreShadows(renderer, view);
  const rawProjection = light.shadow.camera.projectionMatrix.clone();
  assert.ok(!rawProjection.equals(projection), 'Raw nonunit normal changes source alignment without changing light position');
  light.userData.ogrePointDirection = [1, 0, 0];
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(!light.shadow.camera.projectionMatrix.equals(rawProjection));
  light.userData.ogrePointDirection = [0, 0, -1];
  receiver.scale.x = 0.5;
  root.userData.configureOgreShadows(renderer, view);
  const movedBounds = light.shadow.camera.projectionMatrix.clone();
  assert.ok(!movedBounds.equals(projection));
  view.position.x = 1;
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(!light.shadow.camera.projectionMatrix.equals(movedBounds));
  shadows(xml('<shadows technique="none"/>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.equal(light.shadow.getViewportCount(), 6); assert.equal(light.shadow.updateMatrices, nativeHook);
  assert.equal(receiver.material, sourceReceiver); assert.equal(caster.customDistanceMaterial, sourceDistance);
});

test('public XML point uniformfocused fits the source positional body and refreshes moved views and bounds', async () => {
  const loader = new OgreMaxLoader(); loader.lightingMode = 'three';
  const root = await loader.parseAsync('<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows></environment><light name="point" type="point"><position x="2" z="4"/><lightAttenuation range="100"/></light><nodes><node><plane name="receiver" width="4" height="3" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane name="caster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>');
  const light = root.getObjectByName('point'), nativeHook = light.shadow.updateMatrices;
  const view = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 10); view.position.z = 5;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 512 } };
  root.userData.configureOgreShadows(renderer, view);
  const camera = light.shadow.camera, focused = camera.projectionMatrix.clone();
  const uniform = pointShadowCamera(light, view, 0.6);
  assert.ok(!focused.equals(uniform.projectionMatrix));
  assert.ok(camera.matrixWorldInverse.equals(uniform.matrixWorldInverse));
  const sourceBounds = new THREE.Box3(new THREE.Vector3(-2, -1.5, 0), new THREE.Vector3(2, 1.5, 5));
  const sourceFrustum = new THREE.Frustum().setFromProjectionMatrix(uniform.projectionMatrix.clone().multiply(uniform.matrixWorldInverse));
  const { bodyB } = focusedSpotBodies(view, sourceBounds, sourceFrustum, new THREE.Vector3(2, 0, 4));
  assert.ok(bodyB.length >= 4);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const point of bodyB) {
    const clip = point.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(focused);
    min.min(clip); max.max(clip);
  }
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(min[axis] + 1) < 1e-7); assert.ok(Math.abs(max[axis] - 1) < 1e-7);
  }
  camera.updateProjectionMatrix(); light.shadow.updateMatrices(light);
  assert.ok(camera.projectionMatrix.equals(focused), 'Native point update cannot replace the fitted matrix');
  const caster = root.getObjectByName('caster'), receiver = root.getObjectByName('receiver');
  const configuredHook = light.shadow.updateMatrices, casterMaterial = caster.customDistanceMaterial, receiverMaterial = receiver.material;
  caster.scale.x = Infinity;
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), /Nonfinite focused shadow transform/);
  assert.equal(light.shadow.updateMatrices, configuredHook);
  assert.ok(camera.projectionMatrix.equals(focused));
  assert.equal(caster.customDistanceMaterial, casterMaterial); assert.equal(receiver.material, receiverMaterial);
  caster.scale.x = 1;
  root.getObjectByName('caster').parent.position.z = -1;
  root.userData.configureOgreShadows(renderer, view);
  const changedBounds = camera.projectionMatrix.clone();
  assert.ok(!changedBounds.equals(focused), 'Changed geometry bounds must alter the fitted projection without a view change');
  view.position.x = 1;
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(!camera.projectionMatrix.equals(changedBounds), 'A moved active view must refit independently');
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(camera.projectionMatrix.equals(pointShadowCamera(light, view, 0.6).projectionMatrix));
  assert.equal(light.shadow.getViewportCount(), 1);
  shadows(xml('<shadows technique="none"><shadowTextures size="128"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.equal(light.shadow.getViewportCount(), 6); assert.equal(light.shadow.updateMatrices, nativeHook);
});

test('public XML uniform point camera uses source clipping and units and requires the active view', async () => {
  const loader = new OgreMaxLoader(); loader.convertCoordinates = true;
  const root = await loader.parseAsync('<scene upAxis="y" unitsPerMeter="1000"><environment><shadows technique="textureadditive" farDistance="20000"><shadowTextures size="512" offset="0.25"/></shadows></environment><light name="point" type="point"><position x="2000" z="4000"/><lightAttenuation range="40000"/></light></scene>');
  const point = root.getObjectByName('point'), nativeHook = point.shadow.updateMatrices;
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 512 } };
  const view = new THREE.PerspectiveCamera(60, 1, 0.1, 100); view.position.z = 5;
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  assert.equal(renderer.shadowMap.enabled, false); assert.equal(point.shadow.updateMatrices, nativeHook);
  root.userData.configureOgreShadows(renderer, view);
  const camera = point.shadow.camera;
  assert.equal(camera.fov, 120); assert.equal(camera.near, 0.1); assert.equal(camera.far, 40);
  assert.deepEqual(camera.position.toArray(), [2, 0, 4]);
  const expected = new THREE.Vector3(-2, 0, -4).normalize();
  camera.getWorldDirection(new THREE.Vector3()).toArray().forEach((v, i) => assert.ok(Math.abs(v - expected.toArray()[i]) < 1e-8));
  assert.equal(point.shadow.getViewportCount(), 1);
  view.scale.setScalar(2);
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(camera.near, 0.2); assert.equal(camera.far, 40);
  shadows(xml('<shadows technique="none"><shadowTextures size="128"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.equal(point.shadow.getViewportCount(), 6); assert.equal(point.shadow.updateMatrices, nativeHook);
  assert.equal(camera.fov, 90); assert.equal(camera.near, 0.5); assert.equal(camera.far, 500);
});

test('public XML point planeoptimal prepares owned materials, square maps and native restoration', async () => {
  const loader = new OgreMaxLoader(); loader.convertCoordinates = false; loader.lightingMode = 'three';
  const root = await loader.parseAsync(`<scene><environment>${pointSetup}</environment><light name="point" type="point"><position x="2" z="4"/></light><nodes><node><plane name="receiver" width="4" height="3" castShadows="false"><normal z="1"/></plane></node><node><position z="1"/><plane name="caster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
  const point = root.getObjectByName('point'), receiver = root.getObjectByName('receiver'), caster = root.getObjectByName('caster');
  const source = receiver.material, nativeHook = point.shadow.updateMatrices;
  const nativeDistance = new THREE.MeshDistanceMaterial(); caster.customDistanceMaterial = nativeDistance;
  point.shadow.map = new THREE.WebGLRenderTarget(2048, 1024);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 512 } };
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(point.shadow.getViewportCount(), 1);
  assert.deepEqual([point.shadow.map.width, point.shadow.map.height], [512, 512]);
  assert.notEqual(receiver.material, source);
  assert.notEqual(caster.customDistanceMaterial, nativeDistance);
  assert.ok(caster.customDistanceMaterial.isMeshDistanceMaterial);
  const appliedMaterial = receiver.material, appliedDistance = caster.customDistanceMaterial;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(receiver.material, appliedMaterial); assert.equal(caster.customDistanceMaterial, appliedDistance);
  shadows(xml('<shadows technique="none"/>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer), { code: 'E_RANGE' });
  assert.equal(point.shadow.getViewportCount(), 1); assert.equal(renderer.shadowMap.enabled, true);
  assert.equal(receiver.material, appliedMaterial); assert.equal(caster.customDistanceMaterial, appliedDistance);
  renderer.capabilities.maxTextureSize = 4096;
  root.userData.configureOgreShadows(renderer);
  assert.equal(point.shadow.getViewportCount(), 6); assert.equal(point.shadow.updateMatrices, nativeHook);
  assert.deepEqual([point.shadow.map.width, point.shadow.map.height], [2048, 1024]);
  assert.equal(receiver.material, source); assert.equal(caster.customDistanceMaterial, nativeDistance);
  point.shadow.map.dispose();
});

test('XML point material arrays preserve caller edits, custom caster overrides and no-receiver cases', () => {
  const root = new THREE.Scene(), point = new THREE.PointLight(); point.position.z = 4; point.castShadow = true; root.add(point);
  const ctx = { ...context(), allocated: new Set() };
  const original = [new THREE.MeshPhongMaterial(), new THREE.MeshStandardMaterial()];
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), original); receiver.receiveShadow = true; root.add(receiver);
  const caster = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); caster.castShadow = true; root.add(caster);
  const adapterDepth = new THREE.MeshDepthMaterial(), adapterDistance = new THREE.MeshDistanceMaterial();
  adapterDepth.userData.ogreDistanceMaterial = adapterDistance;
  ctx.material = () => adapterDepth;
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml(pointSetup.replace('size="512"', 'size="512" shadowCasterMaterial="caster"')), root, ctx);
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(caster.customDepthMaterial, adapterDepth);
  assert.notEqual(caster.customDistanceMaterial, adapterDistance);
  const first = receiver.material[0], replacement = new THREE.MeshLambertMaterial();
  receiver.material[1] = replacement;
  const distanceReplacement = new THREE.MeshDistanceMaterial(); caster.customDistanceMaterial = distanceReplacement;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(receiver.material[0], first); assert.notEqual(receiver.material[1], replacement);
  shadows(xml('<shadows technique="none"/>'), root, ctx); root.userData.configureOgreShadows(renderer);
  assert.deepEqual(receiver.material, [original[0], replacement]);
  assert.equal(caster.customDistanceMaterial, distanceReplacement);
  assert.equal(caster.customDepthMaterial, undefined);
  shadows(xml(pointSetup), root, ctx); receiver.receiveShadow = false;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(receiver.material[0], original[0]);
  assert.notEqual(caster.customDistanceMaterial, distanceReplacement);
  point.castShadow = false;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(caster.customDistanceMaterial, distanceReplacement);
  assert.equal(point.shadow.getViewportCount(), 6);
});

test('point preparation failures roll back new variants and preserve renderer, hooks and source materials', () => {
  for (const track of [true, false]) {
    const root = new THREE.Scene(), point = new THREE.PointLight(); point.position.z = 4; point.castShadow = true; root.add(point);
    const caster = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial()); caster.castShadow = true; root.add(caster);
    const good = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial()); good.receiveShadow = true; root.add(good);
    const bad = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial()); bad.receiveShadow = true; root.add(bad);
    const source = good.material, clone = bad.material.clone;
    bad.material.clone = () => { throw new Error('clone failure'); };
    const ctx = context(), allocations = [], disposed = [];
    if (track) {
      ctx.allocated = new Set();
      ctx.allocated.add = function (material) { allocations.push(material); material.addEventListener('dispose', () => disposed.push(material)); return Set.prototype.add.call(this, material); };
    }
    const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap }, capabilities: { maxTextureSize: 4096 } };
    const view = new THREE.PerspectiveCamera(); view.position.z = 5;
    const native = point.shadow.updateMatrices;
    shadows(xml(pointSetup), root, ctx);
    assert.throws(() => root.userData.configureOgreShadows(renderer, view), /clone failure/);
    assert.equal(renderer.shadowMap.enabled, false); assert.equal(renderer.shadowMap.type, THREE.BasicShadowMap);
    assert.equal(point.shadow.updateMatrices, native); assert.equal(point.shadow.getViewportCount(), 6);
    assert.equal(good.material, source); assert.equal(caster.customDistanceMaterial, undefined);
    if (track) { assert.equal(ctx.allocated.size, 0); assert.equal(allocations.length, 3); assert.deepEqual(disposed, allocations.slice().reverse()); }
    bad.material.clone = clone;
    root.userData.configureOgreShadows(renderer, view);
    assert.notEqual(good.material, source); assert.ok(caster.customDistanceMaterial.isMeshDistanceMaterial);
    if (track) assert.equal(ctx.allocated.size, 4);
    const before = good.material;
    for (const invalid of [new THREE.ShaderMaterial(), null, {}]) {
      caster.customDistanceMaterial = invalid;
      assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_ADAPTER' });
      assert.equal(good.material, before); assert.equal(caster.customDistanceMaterial, invalid);
    }
  }
});

test('projected point shadow overlays and modulative receiver composition retain live native sampling', () => {
  for (const overlay of [false, true]) {
    const root = new THREE.Scene(), point = new THREE.PointLight(); point.position.z = 4; point.castShadow = true; root.add(point);
    const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial()); receiver.receiveShadow = true; root.add(receiver);
    const ctx = context(); ctx.material = () => new THREE.ShadowMaterial();
    const view = new THREE.PerspectiveCamera(); view.position.z = 5;
    const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
    const setup = pointSetup.replace('textureadditive', 'texturemodulative').replace('size="512"', overlay ? 'size="512" shadowReceiverMaterial="mask"' : 'size="512"');
    shadows(xml(setup), root, ctx); root.userData.configureOgreShadows(renderer, view);
    const material = overlay ? receiver.children[0].material : receiver.material;
    const shader = { uniforms: { pointShadowMatrix: { value: [point.shadow.matrix] } }, fragmentShader: '#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>\n#include <shadowmask_pars_fragment>\n#include <opaque_fragment>' };
    material.onBeforeCompile(shader, {});
    assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [1]);
    assert.ok(shader.fragmentShader.includes('getOgrePointShadow( UNROLLED_LOOP_INDEX'));
    if (overlay) { assert.equal(receiver.receiveShadow, false); assert.equal(material.depthFunc, THREE.EqualDepth); }
    point.castShadow = false;
    root.userData.configureOgreShadows(renderer, view);
    assert.deepEqual(shader.uniforms.ogrePointShadowModes.value, [0]);
    if (overlay) assert.notEqual(receiver.children[0].material, material);
  }
});

test('point shadow preflight accounts for retained and unselected native atlas extents', () => {
  const root = new THREE.Scene(), point = new THREE.PointLight(); point.position.z = 4; point.castShadow = true; root.add(point);
  const view = new THREE.PerspectiveCamera(); view.position.z = -5;
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 512 } };
  shadows(xml(pointSetup), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_RANGE' });
  assert.equal(point.shadow.getViewportCount(), 6); assert.equal(renderer.shadowMap.enabled, false);
  view.position.z = 5;
  root.userData.configureOgreShadows(renderer, view);
  const retained = point.shadow.camera.projectionMatrix.clone();
  view.position.z = -5;
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(point.shadow.camera.projectionMatrix.equals(retained));
  assert.equal(point.shadow.getViewportCount(), 1);
  const second = new THREE.PointLight(); second.position.z = 4; second.castShadow = true; root.add(second);
  shadows(xml(pointSetup.replace('size="512"', 'size="512" count="1"')), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_RANGE' });
  assert.equal(second.castShadow, true, 'Atlas preflight precedes texture-budget suppression');
  assert.equal(point.shadow.getViewportCount(), 1); assert.equal(second.shadow.getViewportCount(), 6);
});

test('failed point overlay preparation disposes only new resources and keeps a previous configured view intact', () => {
  const root = new THREE.Scene(), point = new THREE.PointLight(); point.position.z = 4; point.castShadow = true; root.add(point);
  const first = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial()); first.receiveShadow = true; root.add(first);
  const adapter = new THREE.ShadowMaterial(), ctx = { ...context(), allocated: new Set(), material: () => adapter };
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } }, view = new THREE.PerspectiveCamera(); view.position.z = 5;
  shadows(xml(pointSetup.replace('size="512"', 'size="512" shadowReceiverMaterial="mask"')), root, ctx);
  root.userData.configureOgreShadows(renderer, view);
  const existing = first.children[0], existingMaterial = existing.material, existingHook = point.shadow.updateMatrices;
  const allocations = [...ctx.allocated];
  const next = new THREE.Mesh(new THREE.PlaneGeometry(), [new THREE.MeshPhongMaterial(), new THREE.MeshPhongMaterial()]); next.receiveShadow = true;
  next.geometry.clearGroups(); next.geometry.addGroup(0, 3, 0); next.geometry.addGroup(3, 3, 1); root.add(next);
  const clone = adapter.clone;
  let calls = 0, disposed = 0;
  adapter.clone = function () {
    if (++calls === 2) throw new Error('second overlay clone');
    const material = clone.call(this); material.addEventListener('dispose', () => disposed++); return material;
  };
  view.position.x = 1;
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), /second overlay clone/);
  assert.equal(disposed, 1); assert.deepEqual([...ctx.allocated], allocations);
  assert.equal(first.children[0], existing); assert.equal(existing.material, existingMaterial);
  assert.equal(point.shadow.updateMatrices, existingHook); assert.equal(next.children.length, 0);
  assert.equal(next.receiveShadow, true);
  adapter.clone = clone;
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(first.children[0], existing); assert.equal(next.children.length, 1);
});

test('shadow optimal-plane fields validate on both owners and select the setup child before the outer plane', () => {
  const root = new THREE.Scene();
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; root.add(sun);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const source = '<shadows technique="textureadditive" planeX="1" planeY="0" planeZ="-2" planeD="3.5"><shadowCameraSetup type="uniform"/></shadows>';
  const strict = { ...context(), strict: true };
  shadows(xml(source), root, strict);
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(renderer.shadowMap.enabled, true);
  assert.deepEqual(strict.diagnostics, []);
  const projection = sun.shadow.camera.projectionMatrix.clone();
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform"/></shadows>'), root, strict);
  root.userData.configureOgreShadows(renderer, camera);
  assert.ok(projection.equals(sun.shadow.camera.projectionMatrix), 'plane parameters are ignored by uniform setup');
  for (const field of ['planeX', 'planeY', 'planeZ', 'planeD']) {
    for (const value of ['NaN', 'Infinity', 'oops']) {
      assert.throws(() => shadows(xml(`<shadows technique="textureadditive" ${field}="${value}"><shadowCameraSetup type="uniform"/></shadows>`), root, strict), { code: 'E_FORMAT' });
    }
  }
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform" planeX="1"/></shadows>'), root, strict);
  root.userData.configureOgreShadows(renderer, camera);
  assert.ok(projection.equals(sun.shadow.camera.projectionMatrix));
  assert.throws(() => shadows(xml('<shadows><shadowCameraSetup type="uniform" planeX="NaN"/></shadows>'), root, strict), { code: 'E_FORMAT' });
  shadows(xml('<shadows technique="textureadditive" planeX="1"><shadowCameraSetup type="planeoptimal"/></shadows>'), root, strict);
  // The reader takes the plane from the child. An explicit degenerate child
  // plane therefore rejects even if a usable outer compatibility plane exists.
  assert.throws(() => shadows(xml('<shadows technique="textureadditive" planeX="1"><shadowCameraSetup type="planeoptimal" planeX="0" planeY="0" planeZ="0"/></shadows>'), root, strict), { code: 'E_FORMAT' });
  shadows(xml('<shadows technique="stenciladditive" planeX="1"/>'), root, strict);
  const stencil = root.userData.configureOgreShadows({ isWebGLRenderer: true }, camera);
  assert.equal(stencil.technique, 'stenciladditive');
});

test('sibling OgreMax shadow blocks reset local defaults but retain positive scene-manager far distance', () => {
  const root = scene(xml('<scene><environment><shadows technique="textureadditive" farDistance="20" selfShadow="false"><shadowTextures size="128" count="0"/><colourShadow r="1"/><shadowCameraSetup type="uniformfocused"/></shadows><shadows technique="textureadditive"/></environment><light name="sun" type="directional"/><light name="other" type="directional"/></scene>'), context()).root;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(renderer.shadowMap.enabled, true);
  assert.equal(root.getObjectByName('sun').shadow.mapSize.x, 512, 'second block resets texture size');
  assert.equal(root.getObjectByName('other').castShadow, true, 'second block resets texture count to two');
  assert.equal(root.getObjectByName('sun').shadow.camera.right, 20, 'positive far distance persists in OGRE SceneManager');
  const previous = root.userData.configureOgreShadows;
  assert.throws(() => shadows([
    xml('<shadows technique="textureadditive"><shadowTextures size="64"/></shadows>'),
    xml('<shadows technique="textureadditive"><shadowTextures size="0"/></shadows>')
  ], root, context()));
  assert.equal(root.userData.configureOgreShadows, previous, 'invalid later block must not replace the earlier configuration');
  shadows([], root, context());
  assert.equal(root.userData.configureOgreShadows, previous);
  const fresh = new THREE.Scene();
  assert.throws(() => shadows([xml('<shadows technique="textureadditive"/>'), xml('<shadows technique="bad"/>')], fresh, context()));
  assert.equal(Object.hasOwn(fresh.userData, 'configureOgreShadows'), false);
  shadows([xml('<shadows technique="textureadditive" farDistance="30"/>'), xml('<shadows technique="none" farDistance="50"/>'), xml('<shadows technique="textureadditive"/>')], fresh, context());
  const newSun = new THREE.DirectionalLight(); fresh.add(newSun);
  fresh.userData.configureOgreShadows(renderer, camera);
  assert.equal(newSun.shadow.camera.right, 30, 'disabled block must not install its positive far distance');
  shadows([xml('<shadows technique="textureadditive"/>'), xml('<shadows/>')], fresh, context());
  fresh.userData.configureOgreShadows(renderer);
  assert.equal(renderer.shadowMap.enabled, false, 'final omitted technique resets to none');
});

test('repeated shadow children fold texture fields and replace colour/setup in source order', () => {
  const root = new THREE.Scene();
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial());
  receiver.receiveShadow = true;
  const sun = new THREE.DirectionalLight(); sun.castShadow = true;
  root.add(receiver, sun);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  shadows(xml('<shadows technique="texturemodulative" farDistance="10"><shadowTextures size="128" count="0" fadeStart="0.2"/><colourShadow r="1"/><shadowTextures count="1" fadeEnd="0.8"/><colourShadow g="1"/><shadowCameraSetup type="uniformfocused"/><shadowCameraSetup type="uniform"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(sun.shadow.mapSize.x, 128);
  assert.equal(sun.castShadow, true, 'later texture count must replace zero');
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  receiver.material.onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogreShadowColour.value.toArray(), [0, 1, 0]);
  assert.ok(shader.uniforms.ogreShadowFade.value.x < shader.uniforms.ogreShadowFade.value.y);
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/><shadowCameraSetup type="uniform"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer);
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform"/><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  for (const invalid of [
    '<shadowTextures size="0"/><shadowTextures size="128"/>',
    '<shadowTextures count="-1"/><shadowTextures count="1"/>',
    '<shadowTextures offset="oops"/><shadowTextures offset="0.6"/>',
    '<colourShadow r="bad"/><colourShadow g="1"/>',
    '<shadowCameraSetup type="typo"/><shadowCameraSetup type="uniform"/>'
  ]) assert.throws(() => shadows(xml(`<shadows technique="texturemodulative">${invalid}</shadows>`), new THREE.Scene(), context()));
});

test('custom shadow caster XML binds adapted depth/distance materials and restores caller overrides', () => {
  const root = new THREE.Scene();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial()); mesh.castShadow = true;
  const light = new THREE.DirectionalLight(); light.castShadow = true;
  root.add(mesh, light);
  const sourceDepth = new THREE.MeshDepthMaterial(), depth = new THREE.MeshDepthMaterial();
  const distance = new THREE.MeshDistanceMaterial();
  mesh.customDepthMaterial = sourceDepth;
  const ctx = { ...context(), material: name => { assert.equal(name, 'caster'); return depth; } };
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  const xmlCaster = '<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows>';
  shadows(xml(xmlCaster), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.customDepthMaterial, depth);
  assert.equal(mesh.customDistanceMaterial, undefined);
  root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.customDepthMaterial, depth);
  shadows(xml('<shadows technique="none"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.customDepthMaterial, sourceDepth);
  assert.equal(renderer.shadowMap.enabled, false);
  shadows(xml(xmlCaster), root, ctx);
  root.userData.configureOgreShadows(renderer);
  const replacement = new THREE.MeshDepthMaterial(); mesh.customDepthMaterial = replacement;
  shadows(xml('<shadows technique="textureadditive"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.customDepthMaterial, replacement, 'application replacement survives reconfiguration');
  let resolutions = 0;
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/><shadowTextures/></shadows>'), root,
    { ...ctx, material: () => { resolutions++; return depth; } });
  root.userData.configureOgreShadows(renderer);
  assert.equal(resolutions, 0, 'omitted name in a later block clears the caster material');
  assert.equal(mesh.customDepthMaterial, replacement);
  depth.userData.ogreDistanceMaterial = distance;
  const point = new THREE.PointLight(); point.castShadow = true; root.remove(light); root.add(point);
  const camera = new THREE.PerspectiveCamera();
  shadows(xml(xmlCaster), root, ctx);
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(mesh.customDepthMaterial, depth);
  assert.notEqual(mesh.customDistanceMaterial, distance, 'Source distance caster is cloned for projected point depth');
  assert.ok(mesh.customDistanceMaterial.isMeshDistanceMaterial);
  shadows(xml('<shadows technique="textureadditive"><shadowTextures/></shadows>'), root, ctx);
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(mesh.customDepthMaterial, replacement);
  assert.ok(mesh.customDistanceMaterial.isMeshDistanceMaterial, 'Active point projection still requires a default projected caster');
  shadows(xml('<shadows technique="none"/>'), root, ctx); root.userData.configureOgreShadows(renderer);
  assert.equal(mesh.customDistanceMaterial, undefined);
});

test('shadow caster adapter rejects invalid payloads and unimplemented receiver passes before renderer mutation', () => {
  const root = new THREE.Scene();
  const point = new THREE.PointLight(); point.castShadow = true; root.add(point);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial()); mesh.castShadow = true; root.add(mesh);
  const depth = new THREE.MeshDepthMaterial(), renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  const caster = '<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows>';
  const ctx = { ...context(), material: () => depth };
  shadows(xml(caster), root, ctx);
  assert.throws(() => root.userData.configureOgreShadows(renderer), { code: 'E_ADAPTER' });
  assert.equal(renderer.shadowMap.enabled, false);
  assert.equal(mesh.customDepthMaterial, undefined);
  for (const material of [new THREE.MeshPhongMaterial(), Object.assign(new THREE.MeshDepthMaterial(), { userData: { ogreDistanceMaterial: new THREE.MeshBasicMaterial() } })]) {
    assert.throws(() => shadows(xml(caster), root, { ...ctx, material: () => material }), { code: 'E_ADAPTER' });
  }
  assert.throws(() => shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root, ctx), { code: 'E_ADAPTER' });
  assert.throws(() => shadows(xml('<shadows technique="texturemodulative"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root,
    { ...ctx, material: () => new THREE.ShaderMaterial() }), { code: 'E_ADAPTER' });
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/><shadowTextures/></shadows>'), root, ctx);
  assert.throws(() => shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster" typo="x"/></shadows>'), root, ctx), { code: 'E_UNSUPPORTED' });
  assert.throws(() => shadows(xml('<shadows technique="textureadditive" shadowCasterMaterial="caster"/>'), root, ctx), { code: 'E_UNSUPPORTED' });
});

test('adapted shadow receiver creates an owned second pass and restores base receivers', () => {
  const root = new THREE.Scene();
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  surface.receiveShadow = true; root.add(surface);
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; root.add(sun);
  const provided = new THREE.ShadowMaterial({ opacity: 0.7 }); provided.name = 'receiver';
  const names = [];
  const ctx = { ...context(), material: name => { names.push(name); return provided; } };
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const custom = '<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>';
  shadows(xml(custom), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.deepEqual(names, ['receiver']);
  assert.equal(surface.receiveShadow, false);
  assert.equal(surface.children.length, 1);
  const overlay = surface.children[0];
  assert.equal(overlay.isMesh, true);
  assert.equal(overlay.material.isShadowMaterial, true);
  assert.notEqual(overlay.material, provided, 'the application material stays caller-owned');
  assert.equal(overlay.material.opacity, 0.7);
  assert.equal(overlay.material.depthWrite, false);
  assert.equal(overlay.material.depthFunc, THREE.EqualDepth);
  assert.equal(overlay.geometry, surface.geometry);
  assert.equal(overlay.receiveShadow, true);
  assert.equal(overlay.castShadow, false);
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.children[0], overlay, 'per-frame configuration reuses the second pass');
  const replacement = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  surface.material = replacement;
  root.userData.configureOgreShadows(renderer);
  assert.notEqual(surface.children[0], overlay);
  assert.equal(surface.children[0].material.side, THREE.DoubleSide);
  shadows(xml('<shadows technique="none"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.children.length, 0);
  assert.equal(surface.receiveShadow, true);
  assert.equal(surface.material, replacement);
  assert.equal(renderer.shadowMap.enabled, false);
});

test('a configured receiver clone can reconfigure and release its inherited shadow pass', () => {
  const root = new THREE.Scene();
  const source = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  source.receiveShadow = true; root.add(source);
  const ctx = { ...context(), material: () => new THREE.ShadowMaterial() };
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const active = '<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>';
  shadows(xml(active), root, ctx);
  root.userData.configureOgreShadows(renderer);
  const clone = source.clone(); root.add(clone);
  assert.equal(clone.receiveShadow, false);
  assert.equal(clone.children.length, 1);
  assert.notEqual(clone.children[0], source.children[0]);
  const detachedClone = source.clone(); root.add(detachedClone);
  detachedClone.remove(detachedClone.children[0]);
  root.userData.configureOgreShadows(renderer);
  assert.equal(clone.children.length, 1, 'reconfiguration must not stack a second overlay');
  assert.equal(clone.children[0].receiveShadow, true);
  assert.equal(detachedClone.children.length, 1, 'metadata recovers a cloned source even if its overlay was removed');
  const inheritedOverlay = clone.children[0];
  clone.remove(inheritedOverlay);
  root.userData.configureOgreShadows(renderer);
  assert.equal(clone.children.length, 1, 'a removed cloned overlay is rebuilt from the retained source flag');
  assert.equal(clone.children[0], inheritedOverlay, 'the owned pass can be reattached without allocation');
  shadows(xml('<shadows technique="none"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(source.children.length, 0);
  assert.equal(clone.children.length, 0, 'the cloned overlay must be removed with the XML setting');
  assert.equal(detachedClone.children.length, 0);
  assert.equal(source.receiveShadow, true);
  assert.equal(clone.receiveShadow, true);
  assert.equal(detachedClone.receiveShadow, true);
});

test('adapted receiver preserves grouped materials and follows in-place material edits', () => {
  const root = new THREE.Scene();
  const geometry = new THREE.PlaneGeometry(2, 1);
  geometry.clearGroups();
  geometry.addGroup(0, 3, 0);
  geometry.addGroup(3, 3, 1);
  const left = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const right = new THREE.MeshBasicMaterial({ visible: false });
  const materials = [left, right];
  const surface = new THREE.Mesh(geometry, materials); surface.receiveShadow = true;
  root.add(surface);
  const ctx = { ...context(), material: () => new THREE.ShadowMaterial({ opacity: 0.5 }) };
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  const overlay = surface.children[0];
  assert.equal(overlay.geometry, geometry);
  assert.equal(overlay.material.length, 2);
  assert.deepEqual(overlay.geometry.groups.map(group => group.materialIndex), [0, 1]);
  assert.equal(overlay.material[0].side, THREE.DoubleSide);
  assert.equal(overlay.material[1].visible, false);
  assert.equal(overlay.material[0].depthFunc, THREE.EqualDepth);
  assert.equal(surface.material, materials);
  materials.reverse();
  right.visible = true;
  left.side = THREE.BackSide;
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.children[0], overlay);
  assert.equal(overlay.material[0].visible, true);
  assert.equal(overlay.material[1].side, THREE.BackSide);
  assert.equal(overlay.material[1].depthWrite, false);
  right.visible = false;
  left.visible = false;
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.children.length, 0);
  assert.equal(surface.receiveShadow, true);
  shadows(xml('<shadows technique="none"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.material, materials);
});

test('adapted receiver validates material-group partitions before changing renderer state', () => {
  const ctx = { ...context(), material: () => new THREE.ShadowMaterial() };
  const definition = '<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>';
  const make = () => {
    const geometry = new THREE.PlaneGeometry();
    geometry.clearGroups();
    return geometry;
  };
  const invalid = [
    new THREE.BufferGeometry(),
    make(),
    Object.assign(make(), { groups: [{ start: 0, count: 3, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 7, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 0.5, count: 6, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 1, count: 5, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 2.5, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 0, materialIndex: 0 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 6, materialIndex: 0.5 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 6, materialIndex: -1 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 6, materialIndex: 2 }] }),
    Object.assign(make(), { groups: [{ start: 0, count: 3, materialIndex: 0 }, { start: 2, count: 3, materialIndex: 1 }] })
  ];
  for (const geometry of invalid) {
    const root = new THREE.Scene();
    const surface = new THREE.Mesh(geometry, [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]);
    surface.receiveShadow = true; root.add(surface);
    const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
    shadows(xml(definition), root, ctx);
    assert.throws(() => root.userData.configureOgreShadows(renderer), { code: 'E_UNSUPPORTED' });
    assert.equal(renderer.shadowMap.enabled, false);
    assert.equal(surface.children.length, 0);
  }
  const root = new THREE.Scene();
  const geometry = make().toNonIndexed();
  geometry.addGroup(3, 3, 1);
  geometry.addGroup(0, 3, 0);
  const surface = new THREE.Mesh(geometry, [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]);
  surface.receiveShadow = true; root.add(surface);
  shadows(xml(definition), root, ctx);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.deepEqual(surface.children[0].geometry.groups.map(group => group.materialIndex), [1, 0], 'validation must not reorder draw groups');
});

test('custom receiver validates geometry and technique before renderer mutation', () => {
  const provided = new THREE.ShadowMaterial();
  const ctx = { ...context(), material: () => provided };
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  const definition = '<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>';
  // Blending with all depth/colour writes enabled remains a source solid;
  // validate malformed material arrays, not an incorrect blanket alpha ban.
  for (const material of [[new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial({ transparent: true })], [new THREE.MeshBasicMaterial(), null]]) {
    const root = new THREE.Scene();
    const object = new THREE.Mesh(new THREE.PlaneGeometry(), material); object.receiveShadow = true; root.add(object);
    shadows(xml(definition), root, ctx);
    assert.throws(() => root.userData.configureOgreShadows(renderer), { code: 'E_UNSUPPORTED' });
    assert.equal(renderer.shadowMap.enabled, false);
    assert.equal(object.children.length, 0);
  }
  const root = new THREE.Scene();
  const caster = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); caster.castShadow = caster.receiveShadow = true;
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); receiver.receiveShadow = true;
  root.add(caster, receiver);
  shadows(xml('<shadows technique="textureadditive" selfShadow="false"><shadowTextures shadowReceiverMaterial="receiver"/><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(caster.children.length, 0);
  assert.equal(receiver.children.length, 1);
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/><shadowTextures/></shadows>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(receiver.children.length, 0);
  assert.equal(receiver.receiveShadow, true);
});

test('non-integrated additive and modulative modes use an adapted shader receiver without wrapping the base material', () => {
  const root = new THREE.Scene();
  const base = new THREE.MeshBasicMaterial();
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(), base); surface.receiveShadow = true; root.add(surface);
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; root.add(sun);
  const program = new THREE.ShaderMaterial({ transparent: true, uniforms: { strength: { value: 0.7 } } });
  const names = [], ctx = { ...context(), material: name => { names.push(name); return program; } };
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const technique of ['textureadditive', 'texturemodulative']) {
    shadows(xml(`<shadows technique="${technique}"><shadowTextures shadowReceiverMaterial="program" fadeStart="1" fadeEnd="0"/></shadows>`), root, ctx);
    root.userData.configureOgreShadows(renderer);
    assert.equal(renderer.shadowMap.enabled, true);
    assert.equal(surface.material, base, 'application base is not replaced by an automatic modulative wrapper');
    assert.equal(surface.receiveShadow, false);
    assert.equal(surface.children.length, 1);
    const applied = surface.children[0].material;
    assert.equal(applied.isShaderMaterial, true);
    assert.notEqual(applied, program, 'adapted program remains caller-owned');
    assert.equal(applied.transparent, true);
    assert.equal(applied.depthWrite, false);
    assert.equal(applied.depthFunc, THREE.EqualDepth);
    assert.equal(applied.uniforms.strength.value, 0.7);
  }
  assert.deepEqual(names, ['program', 'program']);
  assert.equal(program.depthWrite, true);
  shadows(xml('<shadows technique="none"/>'), root, ctx);
  root.userData.configureOgreShadows(renderer);
  assert.equal(surface.children.length, 0);
  assert.equal(surface.material, base);
  assert.equal(surface.receiveShadow, true);
  assert.equal(renderer.shadowMap.enabled, false);
});

test('integrated shadow modes keep shader-owned receiver shading and discard automatic passes', () => {
  const root = new THREE.Scene();
  const original = new THREE.MeshPhongMaterial();
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), original);
  receiver.receiveShadow = true;
  const light = new THREE.DirectionalLight(); light.castShadow = true;
  root.add(receiver, light);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera();
  let adapterCalls = 0;
  const ctx = { ...context(), material: () => { adapterCalls++; return new THREE.ShadowMaterial(); } };
  shadows(xml('<shadows technique="texturemodulative"><shadowTextures/><colourShadow r="0.5"/></shadows>'), root, ctx);
  root.userData.configureOgreShadows(renderer, camera);
  assert.notEqual(receiver.material, original, 'automatic modulative uses an owned material variant');
  for (const technique of ['texturemodulativeintegrated', 'textureadditiveintegrated']) {
    shadows(xml(`<shadows technique="${technique}"><shadowTextures shadowReceiverMaterial="unused" fadeStart="1" fadeEnd="0"/><colourShadow r="0.5"/></shadows>`), root, ctx);
    root.userData.configureOgreShadows(renderer);
    assert.equal(renderer.shadowMap.enabled, true);
    assert.equal(light.castShadow, true);
    assert.equal(receiver.material, original, 'integrated mode restores the original shader');
    assert.equal(receiver.children.length, 0, 'integrated mode must not add a receiver pass');
    assert.equal(adapterCalls, 0, 'unused integrated receiver name must not invoke an adapter');
  }
});

test('custom receiver overlays share morph weights, skeletons and live instance matrices', () => {
  const root = new THREE.Scene();
  const sourceMaterial = new THREE.MeshBasicMaterial();
  const morphGeometry = new THREE.PlaneGeometry(1, 1);
  morphGeometry.morphTargetsRelative = true;
  morphGeometry.morphAttributes.position = [new THREE.Float32BufferAttribute(Array(morphGeometry.attributes.position.count).fill([1, 0, 0]).flat(), 3)];
  const morph = new THREE.Mesh(morphGeometry, sourceMaterial); morph.receiveShadow = true;
  morph.morphTargetInfluences[0] = 0.4;
  const skinGeometry = new THREE.PlaneGeometry(1, 1);
  skinGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(skinGeometry.attributes.position.count).fill([0, 0, 0, 0]).flat(), 4));
  skinGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(skinGeometry.attributes.position.count).fill([1, 0, 0, 0]).flat(), 4));
  const skin = new THREE.SkinnedMesh(skinGeometry, sourceMaterial);
  const bone = new THREE.Bone(); skin.add(bone); skin.bind(new THREE.Skeleton([bone])); skin.receiveShadow = true;
  const instances = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sourceMaterial, 2); instances.receiveShadow = true;
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0));
  instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 0));
  root.add(morph, skin, instances);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root,
    { ...context(), material: () => new THREE.ShadowMaterial() });
  root.userData.configureOgreShadows(renderer);
  const morphOverlay = morph.children[0], skinOverlay = skin.children.find(child => child.isSkinnedMesh), instanceOverlay = instances.children[0];
  assert.equal(morphOverlay.morphTargetInfluences, morph.morphTargetInfluences);
  assert.equal(skinOverlay.skeleton, skin.skeleton);
  assert.equal(skinOverlay.bindMode, skin.bindMode);
  assert.equal(instanceOverlay.instanceMatrix, instances.instanceMatrix);
  assert.equal(instanceOverlay.count, 2);
  assert.equal(morphOverlay.frustumCulled, false);
  assert.equal(skinOverlay.frustumCulled, false);
  assert.equal(instanceOverlay.frustumCulled, false);
  morph.morphTargetInfluences[0] = 0.9;
  bone.position.x = 0.5; root.updateWorldMatrix(true, true); skin.skeleton.update();
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 0, 0));
  root.userData.configureOgreShadows(renderer);
  assert.equal(morph.children[0], morphOverlay);
  assert.equal(skin.children.find(child => child.isSkinnedMesh), skinOverlay);
  assert.equal(instances.children[0], instanceOverlay);
  assert.equal(morphOverlay.morphTargetInfluences[0], 0.9);
  assert.ok(skinOverlay.getVertexPosition(0, new THREE.Vector3()).distanceTo(skin.getVertexPosition(0, new THREE.Vector3())) < 1e-12);
  const matrix = new THREE.Matrix4(); instanceOverlay.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[12], 3);
  instances.count = 1;
  root.userData.configureOgreShadows(renderer);
  assert.equal(instanceOverlay.count, 1);
  morph.morphTargetInfluences = [0.2];
  root.userData.configureOgreShadows(renderer);
  assert.equal(morphOverlay.morphTargetInfluences, morph.morphTargetInfluences);
});

test('custom receiver rejects malformed dynamic sources before enabling shadows', () => {
  const skinned = new THREE.SkinnedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  const instanced = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 1);
  instanced.count = -1;
  const batched = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); batched.isBatchedMesh = true;
  const missingGeometry = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); missingGeometry.geometry = null;
  for (const object of [skinned, instanced, batched, missingGeometry]) {
    const root = new THREE.Scene(); object.receiveShadow = true; root.add(object);
    const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
    shadows(xml('<shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows>'), root,
      { ...context(), material: () => new THREE.ShadowMaterial() });
    assert.throws(() => root.userData.configureOgreShadows(renderer), { code: 'E_UNSUPPORTED' });
    assert.equal(renderer.shadowMap.enabled, false);
    assert.equal(object.children.length, 0);
  }
});

test('assembled scenes resolve custom shadow caster names from the material library', async () => {
  const loader = new OgreMaxLoader();
  const depth = new THREE.MeshDepthMaterial();
  loader.materials.set('caster', depth);
  const root = await loader.parseAsync('<scene><environment><shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows></environment><light type="directional"/></scene>');
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial());
  mesh.castShadow = true; root.add(mesh);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.equal(mesh.customDepthMaterial, depth);
});

test('a material adapter can supply the named shadow caster program from a companion script', async t => {
  transport(t, { 'scene.material': 'material caster { technique { pass {} } }' });
  const loader = new OgreMaxLoader(); loader.resourceMode = 'adapter';
  const depth = new THREE.MeshDepthMaterial(); depth.name = 'caster';
  loader.adapters.material = request => {
    assert.match(request.text, /material caster/);
    return [depth];
  };
  const root = await loader.parseAsync('<scene><environment><shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows></environment><light type="directional"/></scene>', 'scene.scene');
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial()); mesh.castShadow = true; root.add(mesh);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.equal(mesh.customDepthMaterial, depth);
});

test('shadow material preflight ignores cleared or inactive names but loads active sibling names', async t => {
  const requests = transport(t, { 'scene.material': 'material caster { technique { pass {} } }' });
  const loader = new OgreMaxLoader(); loader.resourceMode = 'adapter';
  loader.adapters.material = () => [Object.assign(new THREE.MeshDepthMaterial(), { name: 'caster' })];
  const parse = blocks => loader.parseAsync(`<scene><environment>${blocks}</environment></scene>`, 'scene.scene');
  await parse('<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="stale" shadowReceiverMaterial="staleReceiver"/><shadowTextures/></shadows>');
  await parse('<shadows technique="none"><shadowTextures shadowCasterMaterial="stale" shadowReceiverMaterial="staleReceiver"/></shadows>');
  assert.deepEqual(requests.map(request => request.url), []);
  const late = await parse('<shadows technique="textureadditive"><shadowTextures/></shadows><shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows>');
  assert.equal(typeof late.userData.configureOgreShadows, 'function');
  assert.deepEqual(requests.map(request => request.url), ['scene.material']);
  await parse('<shadows technique="textureadditive"><shadowTextures shadowCasterMaterial="caster"/></shadows><shadows technique="textureadditive"><shadowTextures/></shadows>');
  assert.deepEqual(requests.map(request => request.url), ['scene.material', 'scene.material']);
  for (const technique of ['textureadditiveintegrated', 'texturemodulativeintegrated']) {
    const integrated = await parse(`<shadows technique="${technique}"><shadowTextures shadowReceiverMaterial="unresolved"/></shadows>`);
    assert.equal(typeof integrated.userData.configureOgreShadows, 'function');
    assert.deepEqual(requests.map(request => request.url), ['scene.material', 'scene.material'], 'ignored receiver name must not fetch a companion material script');
  }
});

test('a material adapter resolves the XML shadow receiver name from a companion script', async t => {
  transport(t, { 'scene.material': 'material receiver { technique { pass {} } }' });
  const loader = new OgreMaxLoader(); loader.resourceMode = 'adapter';
  const receiver = new THREE.ShadowMaterial({ opacity: 0.6 }); receiver.name = 'receiver';
  loader.adapters.material = request => {
    assert.match(request.text, /material receiver/);
    return [receiver];
  };
  const root = await loader.parseAsync('<scene><environment><shadows technique="textureadditive"><shadowTextures shadowReceiverMaterial="receiver"/></shadows></environment><light type="directional"/></scene>', 'scene.scene');
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); surface.receiveShadow = true; root.add(surface);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.equal(surface.children[0].material.isShadowMaterial, true);
  assert.equal(surface.children[0].material.opacity, 0.6);
});

test('modulative receiver program preflight resolves an adapted companion script', async t => {
  const requests = transport(t, { 'scene.material': 'material receiver { technique { pass {} } }' });
  const loader = new OgreMaxLoader(); loader.resourceMode = 'adapter';
  const receiver = new THREE.ShaderMaterial({ transparent: true }); receiver.name = 'receiver';
  loader.adapters.material = () => [receiver];
  const root = await loader.parseAsync('<scene><environment><shadows technique="texturemodulative"><shadowTextures shadowReceiverMaterial="receiver"/></shadows></environment><light type="directional"/></scene>', 'scene.scene');
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); surface.receiveShadow = true; root.add(surface);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.deepEqual(requests.map(request => request.url), ['scene.material']);
  assert.equal(surface.children[0].material.isShaderMaterial, true);
  assert.equal(surface.material.isMeshBasicMaterial, true);
});

test('an integrated material adapter keeps its own shadow-sampling shader', async t => {
  const requests = transport(t, { 'scene.material': 'material adapted { technique { pass { texture_unit { content_type shadow } } } }' });
  const loader = new OgreMaxLoader(); loader.resourceMode = 'adapter';
  const adapted = new THREE.ShaderMaterial({ lights: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights]) });
  adapted.name = 'adapted';
  loader.adapters.material = request => {
    assert.match(request.text, /content_type shadow/);
    return [adapted];
  };
  const root = await loader.parseAsync('<scene><environment><shadows technique="texturemodulativeintegrated"><shadowTextures shadowReceiverMaterial="unused"/></shadows></environment><light type="directional"/><nodes><node><plane material="adapted" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>', 'scene.scene');
  let actual;
  root.traverse(object => { if (object.isMesh) actual = object; });
  assert.ok(actual);
  assert.equal(actual.material, adapted);
  root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 4096 } });
  assert.equal(actual.material, adapted, 'the integrated path must not wrap the adapter shader');
  assert.equal(actual.children.length, 0, 'no automatic receiver pass is added');
  assert.deepEqual(requests.map(request => request.url), ['scene.material'], 'unused receiver name must not cause another request');
});

test('XML additive shadows configure renderer maps and validate unsupported settings', () => {
  const make = source => scene(xml(`<scene><light type="directional"/><light type="rect"/><environment>${source}</environment></scene>`), context()).root;
  for (const technique of ['none', 'textureadditive', 'textureadditiveintegrated', 'texturemodulativeintegrated']) {
    const root = make(`<shadows technique="${technique}"><shadowTextures size="1024"/></shadows>`);
    const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 2048 } };
    root.userData.configureOgreShadows(renderer);
    assert.equal(renderer.shadowMap.enabled, technique !== 'none');
    assert.equal(renderer.shadowMap.type, THREE.PCFShadowMap);
    root.traverse(object => { if (object.shadow) assert.equal(object.shadow.mapSize.x, 1024); });
    assert.throws(() => root.userData.configureOgreShadows({}));
    assert.throws(() => root.userData.configureOgreShadows({ shadowMap: {} }));
    assert.throws(() => root.userData.configureOgreShadows({ shadowMap: {}, capabilities: { maxTextureSize: 512 } }));
  }
  assert.ok(make('<shadows/>').userData.configureOgreShadows);
  const sized = make('<shadows technique="textureadditive"><shadowTextures size="1024"/></shadows>');
  const point = new THREE.PointLight(); sized.add(point);
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 2048 } };
  assert.throws(() => sized.userData.configureOgreShadows(renderer), /atlas/);
  assert.equal(renderer.shadowMap.enabled, false);
  point.shadow.map = new THREE.WebGLRenderTarget(512, 512);
  renderer.capabilities.maxTextureSize = 4096;
  sized.userData.configureOgreShadows(renderer);
  assert.equal(point.shadow.map.width, 4096); assert.equal(point.shadow.map.height, 2048);
  sized.userData.configureOgreShadows(renderer);
  point.shadow.map.setSize(4096, 32);
  sized.userData.configureOgreShadows(renderer);
  assert.equal(point.shadow.map.height, 2048);
  for (const source of ['<shadows technique="bad"/>', '<shadows selfShadow="typo"/>', '<shadows><shadowTextures size="0"/></shadows>', '<shadows><shadowTextures count="-1"/></shadows>']) assert.throws(() => make(source));
});

test('shadow texture budgets preserve illumination and prioritize nearest casting lights', () => {
  const root = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const sun = new THREE.DirectionalLight(), near = new THREE.PointLight(), far = new THREE.SpotLight(), hidden = new THREE.PointLight(), disabled = new THREE.PointLight();
  sun.castShadow = near.castShadow = far.castShadow = hidden.castShadow = true;
  hidden.visible = false; near.position.x = 2; far.position.x = 10;
  root.add(far, near, sun, hidden, disabled);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const configure = (count, technique = 'textureadditive') => shadows(xml(`<shadows technique="${technique}"><shadowTextures count="${count}"/></shadows>`), root, context());
  configure(2);
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  assert.equal(far.castShadow, true);
  root.userData.configureOgreShadows(renderer, camera);
  assert.deepEqual([sun.castShadow, near.castShadow, far.castShadow, hidden.castShadow, disabled.castShadow], [true, true, false, false, false]);
  assert.equal(far.intensity, 1); assert.equal(far.visible, true);
  camera.position.x = 9;
  root.userData.configureOgreShadows(renderer, camera);
  assert.deepEqual([near.castShadow, far.castShadow], [false, true]);
  configure(0);
  assert.throws(() => root.userData.configureOgreShadows(renderer, {}), /selection camera/);
  root.userData.configureOgreShadows(renderer);
  assert.ok([sun, near, far].every(light => !light.castShadow));
  configure(0, 'none'); root.userData.configureOgreShadows(renderer);
  assert.ok([sun, near, far, hidden].every(light => light.castShadow));
  configure(8); root.userData.configureOgreShadows(renderer, camera);
  assert.ok([sun, near, far].every(light => light.castShadow));
  root.remove(near, far);
  const other = new THREE.DirectionalLight(); other.castShadow = true; root.add(other);
  configure(1); root.userData.configureOgreShadows(renderer);
  assert.equal(sun.castShadow, true); assert.equal(other.castShadow, false);
});

test('shadow budgets use world-space attenuation spheres and the active camera frustum', () => {
  const root = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
  camera.position.z = 5;
  const offscreen = new THREE.PointLight(0xffffff, 1, 0.5);
  const touching = new THREE.SpotLight(0xffffff, 1, 1);
  offscreen.position.set(3, 0, 4);
  const parent = new THREE.Group(); parent.position.x = 3; parent.add(touching);
  offscreen.castShadow = touching.castShadow = true;
  root.add(offscreen, parent);
  shadows(xml('<shadows technique="textureadditive"><shadowTextures count="1"/></shadows>'), root, context());
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(offscreen.castShadow, false);
  assert.equal(touching.castShadow, true, 'A sphere tangent to the side plane remains visible');
  camera.position.x = 3;
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(offscreen.castShadow, true);
  assert.equal(touching.castShadow, false);
  camera.position.z = 30;
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(offscreen.castShadow, false);
  assert.equal(touching.castShadow, false);
});

test('configured scene refreshes shadow selection before each view without stacking hooks', () => {
  const root = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const a = new THREE.PointLight(), b = new THREE.PointLight();
  a.castShadow = b.castShadow = true; b.position.x = 10; root.add(a, b);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  let calls = 0;
  root.onBeforeRender = function (...args) {
    assert.equal(this, root); assert.deepEqual(args, [renderer, root, camera, null]); calls++;
  };
  const previous = root.onBeforeRender;
  shadows(xml('<shadows technique="textureadditive"><shadowTextures count="1"/></shadows>'), root, context());
  assert.equal(root.onBeforeRender, previous, 'Parsing alone must not change renderer behavior');
  root.userData.configureOgreShadows(renderer, camera);
  const hook = root.onBeforeRender;
  camera.position.x = 10;
  root.onBeforeRender(renderer, root, camera, null);
  assert.equal(a.castShadow, false); assert.equal(b.castShadow, true);
  camera.position.x = 0;
  root.onBeforeRender(renderer, root, camera, null);
  assert.equal(a.castShadow, true); assert.equal(b.castShadow, false);
  assert.equal(calls, 2); assert.equal(root.onBeforeRender, hook);
  const group = new THREE.Group(), original = group.onBeforeRender;
  shadows(xml('<shadows/>'), group, context());
  group.userData.configureOgreShadows(renderer);
  assert.equal(group.onBeforeRender, original);
});

test('spotlight shadow projection widens the cone and caps the field of view', () => {
  const root = new THREE.Scene(), light = new THREE.SpotLight(); root.add(light, light.target);
  light.position.z = 5;
  shadows(xml('<shadows technique="textureadditive"/>'), root, context());
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const [angle, expected] of [[Math.PI / 6, 72], [Math.PI / 2, 175]]) {
    light.angle = angle;
    root.userData.configureOgreShadows(renderer);
    light.shadow.updateMatrices(light);
    assert.ok(Math.abs(light.shadow.camera.fov - expected) < 1e-10);
    assert.equal(light.angle, angle, 'Shadow coverage must not alter the illumination cone');
    assert.ok(light.shadow.camera.projectionMatrix.elements.every(Number.isFinite));
  }
});

test('directional extrusion converts source units without rescaling an output-space camera near plane', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 100);
  for (const convertCoordinates of [false, true]) {
    const root = scene(xml('<scene unitsPerMeter="100"><environment><shadows technique="textureadditive"/></environment><light name="sun" type="directional"><position z="1"/><normal z="-1"/></light></scene>'), { ...context(), convertCoordinates }).root;
    root.userData.configureOgreShadows(renderer, camera);
    const light = root.getObjectByName('sun');
    light.shadow.updateMatrices(light);
    assert.ok(Math.abs(light.shadow.camera.position.z - ((convertCoordinates ? 100 : 10000) - 1.8)) < 1e-8);
    assert.equal(light.shadow.camera.right, 3);
    assert.equal(light.shadow.camera.near, 0.01);
  }
});

test('XML shadow far distance controls directional coverage and offset in source units', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  for (const convertCoordinates of [false, true]) {
    const root = scene(xml('<scene unitsPerMeter="100"><environment><shadows technique="textureadditive" farDistance="400"><shadowTextures offset="0.5"/></shadows></environment><light name="sun" type="directional"><position z="1"/><normal z="-1"/></light></scene>'), { ...context(), convertCoordinates }).root;
    root.userData.configureOgreShadows(renderer, camera);
    const light = root.getObjectByName('sun'); light.shadow.updateMatrices(light);
    assert.equal(light.shadow.camera.right, convertCoordinates ? 4 : 400);
    assert.equal(light.shadow.camera.position.z, convertCoordinates ? 98 : 9800);
    assert.equal(light.shadow.camera.near, 0.1);
  }
  assert.throws(() => shadows(xml('<shadows farDistance="-1"/>'), new THREE.Scene(), context()), /far distance/);
});

test('additive shadows accept finite fade parameters without applying modulative fog', () => {
  const root = new THREE.Scene(), light = new THREE.DirectionalLight(); root.add(light);
  const fog = new THREE.Fog(0xff0000, 1, 20); root.fog = fog;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const technique of ['textureadditive', 'textureadditiveintegrated']) {
    shadows(xml(`<shadows technique="${technique}"><shadowTextures fadeStart="0.1" fadeEnd="0.2"/></shadows>`), root, { ...context(), strict: true });
    root.userData.configureOgreShadows(renderer);
    assert.equal(root.fog, fog);
    assert.equal(light.shadow.mapSize.x, 512);
  }
  for (const attribute of ['fadeStart', 'fadeEnd']) {
    assert.throws(() => shadows(xml(`<shadows><shadowTextures ${attribute}="typo"/></shadows>`), root, context()));
  }
});

test('explicit XML uniform camera setup uses the implemented directional projection', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  for (const type of ['uniform', 'UnIfOrM']) {
    const root = scene(xml(`<scene><environment><shadows technique="textureadditive" farDistance="10"><shadowCameraSetup type="${type}"/></shadows></environment><light type="directional" name="sun"/></scene>`), { ...context(), strict: true }).root;
    root.userData.configureOgreShadows(renderer, camera);
    assert.equal(root.getObjectByName('sun').shadow.camera.right, 10);
  }
  for (const setup of ['<shadowCameraSetup type="typo"/>', '<shadowCameraSetup type="uniform" typo="1"/>']) {
    assert.throws(() => shadows(xml(`<shadows>${setup}</shadows>`), new THREE.Scene(), context()), { code: 'E_UNSUPPORTED' });
  }
});

test('XML planeoptimal configures directional and spot homographies, changes views and restores native setups', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, 0, 5); camera.updateMatrixWorld();
  for (const light of [new THREE.DirectionalLight(), new THREE.SpotLight()]) {
    camera.position.x = 0; camera.updateMatrixWorld();
    light.position.set(2, 1, 4); light.castShadow = true;
    const root = new THREE.Scene(); root.add(light, light.target);
    const initialHook = light.shadow.updateMatrices;
    const setup = '<shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="PlAnEoPtImAl"/></shadows>';
    const ctx = { ...context(), strict: true };
    shadows(xml(setup), root, ctx);
    root.userData.configureOgreShadows(renderer, camera);
    assert.deepEqual(ctx.diagnostics, []);
    const matrix = light.shadow.camera.projectionMatrix.clone();
    const source = light.matrixWorld.clone();
    light.shadow.updateMatrices(light);
    assert.ok(matrix.equals(light.shadow.camera.projectionMatrix));
    assert.ok(light.matrixWorld.equals(source));
    assert.ok(light.shadow.camera.matrixWorldInverse.equals(new THREE.Matrix4()));
    const expected = new THREE.Vector3(0.5, 0.25, 0).applyMatrix4(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
    const actual = new THREE.Vector3(0.5, 0.25, 0).applyMatrix4(matrix);
    assert.ok(Math.abs(actual.x - expected.x) < 1e-8 && Math.abs(actual.y - expected.y) < 1e-8);
    assert.ok(Math.abs(actual.z - 0.99) < 1e-8);
    camera.position.x = 0.5; camera.updateMatrixWorld();
    root.onBeforeRender(renderer, root, camera);
    assert.ok(!matrix.equals(light.shadow.camera.projectionMatrix));
    const retained = light.shadow.camera.projectionMatrix.clone();
    camera.position.z = -5; camera.updateMatrixWorld();
    root.userData.configureOgreShadows(renderer, camera);
    assert.ok(retained.equals(light.shadow.camera.projectionMatrix), 'An invisible footprint retains the previous camera immediately, before native shadow rendering');
    camera.position.z = 5; camera.updateMatrixWorld();
    for (const next of ['uniform', 'uniformfocused', 'lispsm', 'none']) {
      const planeHook = light.shadow.updateMatrices;
      shadows(xml(next === 'none' ? '<shadows technique="none"/>' : `<shadows technique="textureadditive"><shadowCameraSetup type="${next}"/></shadows>`), root, ctx);
      root.userData.configureOgreShadows(renderer, camera);
      light.shadow.updateMatrices(light);
      assert.notEqual(light.shadow.updateMatrices, planeHook, 'The destination setup must release the plane-optimal hook');
      if (light.isSpotLight) assert.equal(light.shadow.updateMatrices, initialHook);
      assert.ok(!light.shadow.camera.matrixWorldInverse.equals(new THREE.Matrix4()));
      shadows(xml(setup), root, ctx); root.userData.configureOgreShadows(renderer, camera);
    }
  }
});

test('XML planeoptimal defaults follow source up axis and convert explicit plane distance with scene units', () => {
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  for (const axis of ['x', 'y', 'z']) for (const convertCoordinates of [false, true]) {
    const source = `<scene upAxis="${axis}" unitsPerMeter="1000"><environment><shadows technique="textureadditive" planeD="-1000"><shadowCameraSetup type="planeoptimal"/></shadows></environment><light name="sun" type="directional"><position ${axis}="4000"/><normal ${axis}="-1"/></light><nodes><node name="ogreCoordinates"><rotation axisX="1" angle="0.7"/></node></nodes></scene>`;
    const root = scene(xml(source), { ...context(), convertCoordinates }).root;
    const outputAxis = convertCoordinates ? 'y' : axis;
    const outputDistance = convertCoordinates ? 1 : 1000;
    const normal = new THREE.Vector3(); normal[outputAxis] = 1;
    const view = new THREE.PerspectiveCamera(60, 1, 0.1, 10000);
    view.position.copy(normal).multiplyScalar(outputDistance * 5);
    view.up.set(0, 0, 1); if (outputAxis === 'z') view.up.set(0, 1, 0);
    view.lookAt(normal.clone().multiplyScalar(outputDistance)); view.updateMatrixWorld();
    root.userData.configureOgreShadows(renderer, view);
    const projection = root.getObjectByName('sun').shadow.camera.projectionMatrix;
    const actual = normal.clone().multiplyScalar(outputDistance).applyMatrix4(projection);
    assert.ok(Math.abs(actual.z - 0.99) < 1e-8, `${axis}/${convertCoordinates} must use converted receiver plane`);
    assert.ok(Math.abs(actual.x) < 1e-8 && Math.abs(actual.y) < 1e-8);
  }
});

test('XML planeoptimal preflights invalid planes, missing views, point atlases and degenerate light incidence', () => {
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  const root = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.z = 5;
  const source = '<shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="planeoptimal"/></shadows>';
  assert.throws(() => shadows(xml(source.replace('planeZ="1"', 'planeZ="0"')), root, context()), { code: 'E_FORMAT' });
  shadows(xml(source), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  const point = new THREE.PointLight(); point.castShadow = true; root.add(point);
  assert.throws(() => root.userData.configureOgreShadows(renderer, camera), { code: 'E_RANGE' });
  root.remove(point);
  const sun = new THREE.DirectionalLight(); sun.position.set(1, 0, 0); sun.castShadow = true; root.add(sun);
  const oldMatrix = sun.shadow.camera.projectionMatrix.clone();
  assert.throws(() => root.userData.configureOgreShadows(renderer, camera), { code: 'E_RANGE' });
  assert.equal(renderer.shadowMap.enabled, false);
  assert.ok(sun.shadow.camera.projectionMatrix.equals(oldMatrix));
  const spot = new THREE.SpotLight(); spot.castShadow = true; root.add(spot);
  shadows(xml(source.replace('<shadowCameraSetup', '<shadowTextures count="0"/><shadowCameraSetup')), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  assert.equal(spot.castShadow, false, 'A zero budget need not project unselected spots');
});

test('XML planeoptimal releases directional projection when disabled without an active camera', () => {
  const root = new THREE.Scene();
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.position.z = 4; root.add(sun);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const view = new THREE.PerspectiveCamera(); view.position.z = 5;
  const projection = sun.shadow.camera.projectionMatrix.clone();
  const native = sun.shadow.updateMatrices;
  shadows(xml('<shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="planeoptimal"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, view);
  assert.ok(!sun.shadow.camera.projectionMatrix.equals(projection));
  shadows(xml('<shadows technique="none"/>'), root, context());
  root.userData.configureOgreShadows(renderer);
  assert.equal(sun.shadow.updateMatrices, native);
  assert.ok(sun.shadow.camera.projectionMatrix.equals(projection));
});

test('XML uniformfocused fits directional shadow clip space and follows the active view', () => {
  const root = new THREE.Scene();
  const light = new THREE.DirectionalLight(); light.position.set(4, 8, 10); light.castShadow = true;
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  receiver.position.z = -6; receiver.receiveShadow = true;
  const caster = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  caster.position.set(0, 1, -3); caster.castShadow = true;
  const emptyGeometry = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  root.add(light, receiver, caster, emptyGeometry);
  const view = new THREE.PerspectiveCamera(60, 1, 0.5, 30);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive" farDistance="20"><shadowCameraSetup type="UnIfOrMfOcUsEd"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, view);
  light.shadow.updateMatrices(light);
  const focused = light.shadow.camera.projectionMatrix.clone();
  assert.ok(focused.elements.every(Number.isFinite));
  const projectionView = focused.clone().multiply(light.shadow.camera.matrixWorldInverse);
  for (const point of [new THREE.Vector3(-1, -1, -7), new THREE.Vector3(1, 1, -5)]) {
    const clip = point.applyMatrix4(projectionView);
    assert.ok([...clip].every(value => Math.abs(value) <= 1.001));
  }
  shadows(xml('<shadows technique="textureadditive" farDistance="20"><shadowCameraSetup type="uniform"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, view);
  light.shadow.updateMatrices(light);
  assert.notDeepEqual(focused.elements, light.shadow.camera.projectionMatrix.elements);
  shadows(xml('<shadows technique="textureadditive" farDistance="20"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  view.position.x = 2;
  root.userData.configureOgreShadows(renderer, view);
  light.shadow.updateMatrices(light);
  assert.notDeepEqual(focused.elements, light.shadow.camera.projectionMatrix.elements);
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, view);
  light.shadow.updateMatrices(light);
  assert.ok(light.shadow.camera.projectionMatrix.elements.every(Number.isFinite));
});

test('XML uniformfocused fits spotlight shadow volume and restores uniform projection on switch', () => {
  const root = new THREE.Scene(), light = new THREE.SpotLight();
  light.position.set(2, 0, 4); light.angle = 0.7; light.castShadow = true;
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshPhongMaterial());
  receiver.receiveShadow = true;
  const caster = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.1), new THREE.MeshPhongMaterial());
  caster.position.set(0.5, 0, 1); caster.castShadow = true;
  root.add(light, receiver, caster);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 30); camera.position.z = 5;
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  light.shadow.updateMatrices(light);
  const focused = light.shadow.camera.projectionMatrix.clone();
  assert.ok(focused.elements.every(Number.isFinite));
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniform"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  light.shadow.updateMatrices(light);
  const uniform = light.shadow.camera.projectionMatrix.clone();
  assert.notDeepEqual(focused.elements, uniform.elements);
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  light.shadow.updateMatrices(light);
  assert.deepEqual(light.shadow.camera.projectionMatrix.elements, focused.elements);
});

test('point focused setup requires a view, keeps an empty-scene uniform fallback and preflights degenerate aims', () => {
  const root = new THREE.Scene(), light = new THREE.PointLight();
  light.castShadow = true; root.add(light);
  const renderer = { shadowMap: { enabled: false }, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer), /active camera/);
  assert.equal(renderer.shadowMap.enabled, false);
  assert.equal(light.shadow.mapSize.x, 512);
  const view = new THREE.PerspectiveCamera();
  root.userData.configureOgreShadows(renderer, view);
  assert.equal(light.shadow.getViewportCount(), 1);
  assert.ok(light.shadow.camera.projectionMatrix.equals(pointShadowCamera(light, view, 0.6).projectionMatrix));
  const retainedHook = light.shadow.updateMatrices, retainedProjection = light.shadow.camera.projectionMatrix.clone();
  shadows(xml('<shadows technique="textureadditive"><shadowTextures offset="0"/><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  assert.throws(() => root.userData.configureOgreShadows(renderer, view), { code: 'E_RANGE' });
  assert.equal(light.shadow.updateMatrices, retainedHook);
  assert.ok(light.shadow.camera.projectionMatrix.equals(retainedProjection));
});

test('invalid later shadow projection preserves renderer, maps and earlier light state', () => {
  const root = new THREE.Scene(), first = new THREE.DirectionalLight(), invalid = new THREE.DirectionalLight();
  invalid.position.set(0, 0, 0);
  first.castShadow = invalid.castShadow = true;
  const receiver = new THREE.Mesh(); receiver.castShadow = receiver.receiveShadow = true;
  root.add(first, invalid, receiver);
  first.shadow.map = new THREE.WebGLRenderTarget(32, 32);
  const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap }, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive" selfShadow="false"><shadowTextures size="1024" count="1"/></shadows>'), root, context());
  const camera = new THREE.PerspectiveCamera(), hook = root.onBeforeRender, matrixUpdate = first.shadow.updateMatrices;
  assert.throws(() => root.userData.configureOgreShadows(renderer, camera), /no direction/);
  assert.deepEqual(renderer.shadowMap, { enabled: false, type: THREE.BasicShadowMap });
  assert.equal(first.shadow.map.width, 32);
  assert.equal(first.shadow.mapSize.x, 512);
  assert.equal(first.shadow.camera.right, 5);
  assert.equal(first.shadow.updateMatrices, matrixUpdate);
  assert.equal(invalid.castShadow, true);
  assert.equal(receiver.receiveShadow, true);
  assert.equal(root.onBeforeRender, hook);
});

test('XML selfShadow excludes casters from receivers and restores owned overrides', () => {
  const root = new THREE.Scene();
  const caster = new THREE.Mesh(), receiver = new THREE.Mesh(), disabled = new THREE.Mesh();
  caster.castShadow = caster.receiveShadow = receiver.receiveShadow = disabled.castShadow = true;
  root.add(caster, receiver, disabled);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  const configure = (technique, selfShadow) => {
    shadows(xml(`<shadows technique="${technique}" selfShadow="${selfShadow}"/>`), root, context());
    root.userData.configureOgreShadows(renderer);
  };
  configure('textureadditive', false);
  assert.deepEqual([caster.receiveShadow, receiver.receiveShadow, disabled.receiveShadow], [false, true, false]);
  root.userData.configureOgreShadows(renderer);
  configure('textureadditive', true);
  assert.deepEqual([caster.receiveShadow, receiver.receiveShadow, disabled.receiveShadow], [true, true, false]);
  configure('textureadditive', false);
  caster.castShadow = false;
  root.userData.configureOgreShadows(renderer);
  assert.equal(caster.receiveShadow, true);
  caster.castShadow = true;
  root.userData.configureOgreShadows(renderer);
  configure('none', false);
  assert.equal(caster.receiveShadow, true);
});
