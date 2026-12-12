import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shadowRenderableBounds } from '../src/shadow-bounds.js';
import { SkinnedLine } from '../src/skinned-line.js';
import { shadows } from '../src/shadows.js';
import { xml, context } from './helpers.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const triangle = () => new THREE.BufferGeometry().setAttribute('position',
  new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));

test('focused bounds sample only the current renderable, not children or stale instance boxes', () => {
  const geometry = triangle();
  const instances = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 2);
  instances.position.z = -5;
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-2, 0, 0));
  instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 0));
  instances.updateWorldMatrix(true, false);
  const first = shadowRenderableBounds(instances);
  near(first.min.x, -3); near(first.max.x, 3); near(first.min.z, -5);
  instances.computeBoundingBox();
  const cached = instances.boundingBox.clone();
  instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(6, 0, 0));
  const moved = shadowRenderableBounds(instances);
  near(moved.min.x, -3); near(moved.max.x, 7);
  assert.deepEqual(instances.boundingBox, cached, 'Focus must not rewrite application-owned caches');
  const child = new THREE.Mesh(triangle()); child.position.x = 100; instances.add(child);
  instances.updateWorldMatrix(true, true);
  near(shadowRenderableBounds(instances).max.x, 7);
  instances.count = 0;
  assert.ok(shadowRenderableBounds(instances).isEmpty());
});

test('focused bounds follow skeletal and morph poses and include line/point vertices', () => {
  const geometry = triangle();
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const bone = new THREE.Bone();
  const skinned = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  skinned.add(bone); skinned.bind(new THREE.Skeleton([bone]));
  skinned.updateWorldMatrix(true, true);
  near(shadowRenderableBounds(skinned).max.x, 1);
  bone.position.x = 3; skinned.updateWorldMatrix(true, true);
  near(shadowRenderableBounds(skinned).max.x, 4);
  const lineBone = new THREE.Bone();
  const skinnedLine = new SkinnedLine(geometry, new THREE.LineBasicMaterial());
  skinnedLine.add(lineBone); skinnedLine.bind(new THREE.Skeleton([lineBone]));
  lineBone.position.x = -2; skinnedLine.updateWorldMatrix(true, true);
  near(shadowRenderableBounds(skinnedLine).max.x, -1);
  const morphGeometry = triangle();
  morphGeometry.morphAttributes.position = [new THREE.Float32BufferAttribute([-1, 0, 0, 4, 0, 0, 0, 1, 0], 3)];
  const morph = new THREE.Mesh(morphGeometry, new THREE.MeshBasicMaterial());
  morph.updateMorphTargets(); morph.morphTargetInfluences[0] = 1;
  morph.updateWorldMatrix(true, false);
  near(shadowRenderableBounds(morph).max.x, 4);
  morph.morphTargetInfluences[0] = 0;
  near(shadowRenderableBounds(morph).max.x, 1);
  const line = new THREE.LineSegments(triangle()); line.position.y = 2; line.updateWorldMatrix(true, false);
  near(shadowRenderableBounds(line).max.y, 3);
  const empty = new THREE.Points(new THREE.BufferGeometry()); empty.updateWorldMatrix(true, false);
  assert.ok(shadowRenderableBounds(empty).isEmpty());
});

test('focused bounds validate human errors and transform overflow', () => {
  assert.throws(() => shadowRenderableBounds({}), /BufferGeometry/);
  const mesh = new THREE.InstancedMesh(triangle(), new THREE.MeshBasicMaterial(), 1);
  mesh.count = -1;
  assert.throws(() => shadowRenderableBounds(mesh), /instance count/);
  mesh.count = 1;
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(Infinity, 0, 0));
  assert.throws(() => shadowRenderableBounds(mesh), /transform/);
  const invalid = new THREE.Mesh(triangle());
  invalid.geometry.attributes.position.setX(0, NaN);
  assert.throws(() => shadowRenderableBounds(invalid), /vertex/);
});

test('XML focused projection recomputes after instance movement without cached-box refresh', () => {
  const root = new THREE.Scene();
  const light = new THREE.DirectionalLight(); light.position.set(3, 5, 10); light.castShadow = true;
  const receiver = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1);
  receiver.receiveShadow = true;
  receiver.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-1, 0, -6));
  receiver.computeBoundingBox();
  root.add(light, receiver);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 30);
  const renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096 } };
  shadows(xml('<shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/></shadows>'), root, context());
  root.userData.configureOgreShadows(renderer, camera);
  light.shadow.updateMatrices(light);
  const before = light.shadow.camera.projectionMatrix.clone();
  receiver.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, -6));
  root.userData.configureOgreShadows(renderer, camera);
  light.shadow.updateMatrices(light);
  assert.notDeepEqual(before.elements, light.shadow.camera.projectionMatrix.elements);
  near(receiver.boundingBox.max.x, -0.5);
});
