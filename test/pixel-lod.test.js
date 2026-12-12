import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { meshXML } from './helpers.js';

test('pixel XML LOD evaluates projection, viewport, scale, thresholds and native clones', async () => {
  const loader = new OgreMaxLoader();
  const source = strategy => meshXML(`<levelofdetail strategy="${strategy}"><lodgenerated value="0.1"/><lodgenerated value="0.01"/></levelofdetail>`);
  const lod = await loader.parseAsync(source('screen_ratio_pixel_count'));
  lod.userData.ogreLodRadius = 1;
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  camera.position.z = 10; camera.updateMatrixWorld(); lod.updateMatrixWorld();
  assert.ok(Math.abs(lod.coverage(camera) - Math.PI / 400) < 1e-12);
  lod.update(camera); assert.equal(lod.getCurrentLevel(), 2);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.1, 0.1, 10), new THREE.Vector3(0, 0, -1));
  const hits = raycaster.intersectObject(lod, true);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].object.parent, lod.levels[2].object);
  camera.position.z = 3; camera.updateMatrixWorld(); lod.update(camera);
  assert.equal(lod.getCurrentLevel(), 1);
  camera.position.z = 0; camera.updateMatrixWorld(); lod.update(camera);
  assert.equal(lod.getCurrentLevel(), 0);
  assert.equal(lod.coverage(camera), Infinity);
  const ortho = new THREE.OrthographicCamera(-5, 5, 5, -5);
  assert.ok(Math.abs(lod.coverage(ortho) - Math.PI / 100) < 1e-12);
  lod.scale.setScalar(2); lod.updateMatrixWorld();
  assert.ok(Math.abs(lod.coverage(ortho) - Math.PI / 25) < 1e-12);
  const copy = lod.clone(); copy.updateMatrixWorld(); copy.update(ortho);
  assert.equal(copy.coverage(ortho), lod.coverage(ortho));
  assert.throws(() => lod.coverage(new THREE.Camera()));
  const absolute = await loader.parseAsync(source('pixel_count'));
  absolute.userData.ogreLodRadius = 1; absolute.updateMatrixWorld();
  for (const viewport of [undefined, {}, { width: NaN }, { width: 1, height: NaN }, { width: 0, height: 1 }, { width: 1, height: 0 }]) {
    ortho.userData.ogreViewport = viewport;
    assert.throws(() => absolute.coverage(ortho));
  }
  ortho.userData.ogreViewport = { width: 100, height: 200 };
  assert.ok(Math.abs(absolute.coverage(ortho) - Math.PI * 200) < 1e-10);
  for (const value of ['0', '-1', '0.2']) await assert.rejects(loader.parseAsync(source('pixel_count').replace('value="0.01"', `value="${value}"`)));
});
