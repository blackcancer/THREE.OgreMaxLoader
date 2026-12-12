import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Reconstruct the BillboardSet creation box and its origin-centred radius.
 * OGRE grows the box by the larger default dimension at each pivot, before
 * assigning per-billboard sizes. Empty sets have zero radius.
 * @param {THREE.Group} set - XML set with current local pivot positions.
 * @returns {{box:THREE.Box3,radius:number}} Independent local bounds.
 * @throws {OgreMaxError} Invalid dimensions or pivot coordinates.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreBillboardSet.cpp#L156
 * @internal
 */
export function billboardLocalBounds(set) {
  const dimensions = set.userData.ogreBillboardQueryDimensions;
  check(Array.isArray(dimensions) && dimensions.length === 2 && dimensions.every(value => Number.isFinite(value) && value > 0), 'Invalid billboard query dimensions');
  const box = new THREE.Box3();
  for (const quad of set.children) {
    check(quad.position?.isVector3 && quad.position.toArray().every(Number.isFinite), 'Invalid billboard query position');
    box.expandByPoint(quad.position);
  }
  if (box.isEmpty()) return { box, radius: 0 };
  box.expandByScalar(Math.max(...dimensions));
  const radius = new THREE.Vector3(...['x', 'y', 'z'].map(axis => Math.max(Math.abs(box.min[axis]), Math.abs(box.max[axis])))).length();
  check(Number.isFinite(radius), 'Invalid local query radius');
  return { box, radius };
}
