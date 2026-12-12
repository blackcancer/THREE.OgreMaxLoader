import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SkinnedLine } from '../src/skinned-line.js';
import { mesh } from '../src/geometry.js';
import { skeleton, bindSkeleton } from '../src/skeleton.js';
import { xml, meshXML, submesh, weights, skeletonXML, context } from './helpers.js';

test('XML weighted line lists/strips retain topology, clone binding and posed ray hits', t => {
  for (const type of ['line_list', 'line_strip']) {
    const data = mesh(xml(meshXML('', submesh(weights, `operationtype="${type}"`))), context());
    const skel = skeleton(xml(skeletonXML()));
    bindSkeleton(data.root, data.objects, skel);
    const line = data.objects[0];
    assert.ok(line.isSkinnedMesh && line.isLine && !line.isMesh);
    assert.equal(line.isLineSegments, type === 'line_list');
    line.geometry.setIndex([0, 1]);
    const copy = line.clone(false);
    assert.equal(copy.isLineSegments, line.isLineSegments);
    assert.equal(copy.skeleton, line.skeleton);
    new SkinnedLine().copy(line);
    skel.skeleton.bones[0].position.x = 10;
    data.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(10.5, 0, 5), new THREE.Vector3(0, 0, -1));
    ray.params.Line.threshold = 0.1;
    const hits = ray.intersectObject(line, false);
    assert.ok(hits.length > 0); assert.equal(hits[0].object, line);
    assert.equal(line.geometry.attributes.position.getX(0), 0);
    const previous = [{ object: 'previous' }]; line.raycast(ray, previous);
    assert.equal(previous[0].object, 'previous');
  }
  const line = new SkinnedLine(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  line.geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  let disposed = 0;
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', () => { disposed++; });
  t.mock.method(THREE.Line.prototype, 'raycast', () => { throw new Error('ray failure'); });
  assert.throws(() => line.raycast(new THREE.Raycaster(), []), /ray failure/);
  assert.equal(disposed, 1);
});
