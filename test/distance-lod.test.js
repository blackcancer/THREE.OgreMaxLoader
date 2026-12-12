import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { meshXML } from './helpers.js';

const source = strategy => meshXML(`<levelofdetail ${strategy === undefined ? '' : `strategy="${strategy}"`}><lodgenerated value="2"/><lodgenerated value="4"/></levelofdetail>`);

test('mesh XML distance strategies distinguish world box, sphere, aliases, bias and LOD camera', async () => {
  const loader = new OgreMaxLoader(), camera = new THREE.PerspectiveCamera(); camera.position.set(0, 0, 2); camera.updateMatrixWorld();
  for (const strategy of ['Distance', 'distance_box', 'distance_sphere', 'default', undefined]) {
    const lod = await loader.parseAsync(source(strategy)); lod.updateMatrixWorld();
    assert.equal(typeof lod.coverage, 'function');
    const sphere = ['distance_sphere', 'default', undefined].includes(strategy);
    // OgreXMLConverter 1.12.10 writes M_MESH_BOUNDS radius 1 for the
    // helper triangle. Its furthest vertex is one unit from the origin.
    assert.equal(lod.userData.ogreLodRadius, 1);
    assert.equal(lod.coverage(camera), sphere ? 3 : 4);
    lod.update(camera); assert.equal(lod.getCurrentLevel(), sphere ? 0 : 1);
    // Bias moves both strategies into the second level. Box equality
    // is checked at the unbiased threshold above, independently of radius.
    camera.userData.ogreLodBias = 0.4; lod.update(camera); assert.equal(lod.getCurrentLevel(), 1);
    const alternate = new THREE.PerspectiveCamera(); alternate.position.z = 10; alternate.updateMatrixWorld();
    camera.userData.ogreLodCamera = alternate; lod.update(camera); assert.equal(lod.getCurrentLevel(), 2);
    delete camera.userData.ogreLodCamera; delete camera.userData.ogreLodBias;
    const copy = lod.clone(); copy.updateMatrixWorld(); assert.equal(copy.coverage(camera), lod.coverage(camera));
    copy.update(camera); assert.equal(copy.getCurrentLevel(), sphere ? 0 : 1);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.1, 0.1, 2), new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObject(copy, true); assert.equal(hits.length, 1); assert.equal(hits[0].object.parent, copy.levels[copy.getCurrentLevel()].object);
  }
  for (const invalid of ['notdistance', 'distance_typo', 'constructor', '']) await assert.rejects(loader.parseAsync(source(invalid)), { code: 'E_UNSUPPORTED' });
  const pixel = await loader.parseAsync(meshXML('<levelofdetail strategy="PixelCount"><lodgenerated value="100"/><lodgenerated value="10"/></levelofdetail>'));
  assert.equal(pixel.userData.ogreLodStrategy, 'pixel_count');
});

test('distance mesh LOD transforms bounds and preserves selection across invalid runtime edits and recovery', async () => {
  const loader = new OgreMaxLoader(), camera = new THREE.PerspectiveCamera();
  const box = await loader.parseAsync(source('distance_box'));
  box.position.x = 10; box.rotation.z = Math.PI / 2; box.scale.set(2, 3, 1); box.updateMatrixWorld();
  camera.position.set(12, 1, 2); camera.updateMatrixWorld();
  // The transformed box spans x=7..10, y=0..2, z=0: nearest (10,1,0).
  assert.ok(Math.abs(box.coverage(camera) - 8) < 1e-12);
  const sphere = await loader.parseAsync(source('distance_sphere'));
  sphere.userData.ogreLodRadius = 2; sphere.scale.set(2, 3, 1); sphere.updateMatrixWorld();
  camera.position.set(0, 0, 2); camera.updateMatrixWorld();
  assert.equal(sphere.coverage(camera), 0, 'sphere-interior distance clamps to zero');
  camera.position.z = 10; camera.updateMatrixWorld(); assert.equal(sphere.coverage(camera), 64);
  camera.zoom = 9; camera.updateProjectionMatrix(); assert.equal(sphere.coverage(camera), 64);
  for (const lod of [box, sphere]) {
    lod.update(camera); const selected = lod.getCurrentLevel(), visibility = lod.levels.map(level => level.object.visible);
    const reject = action => {
      action(); assert.throws(() => lod.update(camera), error => error.code === 'E_FORMAT' || error.code === 'E_UNSUPPORTED');
      assert.equal(lod.getCurrentLevel(), selected); assert.deepEqual(lod.levels.map(level => level.object.visible), visibility);
    };
    for (const bias of [0, -1, NaN, Infinity, Number.MIN_VALUE]) reject(() => { camera.userData.ogreLodBias = bias; });
    delete camera.userData.ogreLodBias;
    reject(() => { camera.userData.ogreLodCamera = {}; }); delete camera.userData.ogreLodCamera;
    for (const threshold of [Infinity, NaN, -1, 1e200]) reject(() => { lod.levels[1].distance = threshold; }); lod.levels[1].distance = 2;
    lod.update(camera); assert.equal(lod.getCurrentLevel(), selected);
    for (const invalidCamera of [null, undefined, {}, new THREE.Object3D()]) assert.throws(() => lod.coverage(invalidCamera), { code: 'E_FORMAT' });
  }
  const originalBounds = box.userData.ogreLodBounds;
  for (const bounds of [undefined, {}, { min: [] }, { min: [0, 0, 0] }, { min: [0, 0, 0], max: [] }, { min: [NaN, 0, 0], max: [1, 1, 1] }, { min: [2, 2, 2], max: [1, 1, 1] }]) {
    box.userData.ogreLodBounds = bounds; assert.throws(() => box.update(camera), { code: 'E_FORMAT' });
  }
  box.userData.ogreLodBounds = originalBounds;
  box.scale.x = Infinity; box.updateMatrixWorld(); assert.throws(() => box.update(camera), { code: 'E_FORMAT' });
  box.scale.x = 2; box.updateMatrixWorld(); box.update(camera);
  for (const radius of [NaN, Infinity, -1, 1e200]) { sphere.userData.ogreLodRadius = radius; assert.throws(() => sphere.update(camera), { code: 'E_FORMAT' }); }
  sphere.userData.ogreLodRadius = 2;
  sphere.userData.ogreLodStrategy = 'unknown'; assert.throws(() => sphere.update(camera), { code: 'E_UNSUPPORTED' }); sphere.userData.ogreLodStrategy = 'distance_sphere';
  camera.position.z = 1e200; camera.updateMatrixWorld(); assert.throws(() => sphere.update(camera), { code: 'E_FORMAT' });
  camera.position.z = 10; camera.updateMatrixWorld(); sphere.update(camera); assert.equal(sphere.getCurrentLevel(), 2);
});
