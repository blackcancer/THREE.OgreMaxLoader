import * as THREE from 'three';
import { check, children, integer, vector } from './xml.js';

/**
 * Decode source manager counts and final region setters without mesh resources.
 * Static managers ignore batchCount; instanced managers permit 1–65536 total
 * instances. Every origin/dimensions numeric token is checked; only final
 * dimensions are required positive. Finite positive Float32 dimensions and
 * finite Float32 origins are deliberate native-portability guards, not a claim
 * about every OGRE Real build. Owned vectors retain valid decoded values.
 * @param {Element} node - Static/instanced manager or synthetic entity batch.
 * @returns {{count:number,origin:THREE.Vector3,dimensions:THREE.Vector3}} Owned CPU values.
 * @throws {OgreMaxError} Invalid counts/regions, E_RANGE for Float32 portability.
 * @internal
 */
export function readBatchRegionValues(node) {
  const count = node.nodeName === 'instancedGeometry' ? integer(node, 'batchCount') + 1 : 1;
  check(count <= 65536, 'Batch instance count exceeds 65536', 'E_RANGE');
  let dimensions = new THREE.Vector3(1000000, 1000000, 1000000), origin = new THREE.Vector3();
  for (const source of children(node, 'dimensions')) dimensions = vector(source);
  for (const source of children(node, 'origin')) origin = vector(source);
  check(dimensions.toArray().every(value => value > 0), 'Invalid batch region dimensions');
  check(dimensions.toArray().every(value => Number.isFinite(Math.fround(value)) && Math.fround(value) > 0)
    && origin.toArray().every(value => Number.isFinite(Math.fround(value))), 'Batch region exceeds Float32 range', 'E_RANGE');
  return { count, dimensions, origin };
}
