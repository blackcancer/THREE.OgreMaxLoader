import * as THREE from 'three';
import { OgreMaxError, check } from './xml.js';

/** Runtime spatial policies; source metadata cannot counterfeit registrations. @internal */
const policies = new WeakMap();
/** The named octree and terrain managers use source sphere/AABB queries. @internal */
const sphereBoxes = new WeakSet();

/**
 * Register a native octree broad phase or a trusted manager's candidate selector.
 * @param {THREE.Scene} root - Fresh manager graph.
 * @param {function|undefined} [select] - Optional synchronous subset selector.
 * @param {'sphere'|'box'} [sphereBounds='sphere'] - Final source sphere-query
 * envelope. OctreeSceneManager and TerrainSceneManager use boxes. The generic
 * bridge uses spheres.
 * @returns {void}
 * @internal
 */
export function registerSpatialScene(root, select, sphereBounds = 'sphere') {
  check(['sphere', 'box'].includes(sphereBounds), 'Invalid spatial sphere-bound policy', 'E_FACTORY');
  policies.set(root, select || null);
  if (sphereBounds === 'box') sphereBoxes.add(root); else sphereBoxes.delete(root);
}

/**
 * Read the privately registered source sphere predicate, never XML/userData flags.
 * @param {THREE.Object3D} root - Current query scope.
 * @returns {boolean} True only for a registered sphere/AABB source policy.
 * @internal
 */
export function spatialSphereUsesBox(root) { return sphereBoxes.has(root); }

/**
 * Release a manager's private query-selector registration during unload.
 * @param {THREE.Scene} root - Imported manager scene.
 * @returns {void}
 * @internal
 */
export function disposeSpatialScene(root) { policies.delete(root); sphereBoxes.delete(root); }

/**
 * Build a bounded-depth octree from current movable envelopes.
 * Objects crossing a split remain in the parent; no record is duplicated.
 * Envelopes contain both box and sphere query bounds. Degenerate, empty and
 * extreme envelopes stay conservative rather than losing valid query hits.
 * @param {object[]} records - Validated current movable bounds.
 * @returns {object|null} Independent root cell; no graph/resource mutation.
 * @internal
 */
function octree(records) {
  const entries = records.map((record, index) => {
    const box = record.box.clone();
    box.union(record.sphere.getBoundingBox(new THREE.Box3()));
    return { record, index, box };
  });
  if (!entries.length) return null;
  const bounds = new THREE.Box3();
  for (const entry of entries) bounds.union(entry.box);
  const build = (box, rows, depth) => {
    const node = { box, rows, children: [] };
    if (rows.length <= 16 || depth >= 12 || ![...box.min, ...box.max].every(Number.isFinite)) return node;
    const center = new THREE.Vector3(...['x', 'y', 'z'].map(axis => box.min[axis] / 2 + box.max[axis] / 2));
    if (['x', 'y', 'z'].every(axis => center[axis] === box.min[axis] || center[axis] === box.max[axis])) return node;
    const cells = Array.from({ length: 8 }, () => []), retained = [];
    for (const row of rows) {
      let slot = 0, crosses = false;
      for (const [index, axis] of ['x', 'y', 'z'].entries()) {
        if (row.box.max[axis] <= center[axis]) continue;
        if (row.box.min[axis] >= center[axis]) slot |= 1 << index;
        else { crosses = true; break; }
      }
      if (crosses) retained.push(row); else cells[slot].push(row);
    }
    node.rows = retained;
    for (const [slot, rows] of cells.entries()) {
      if (!rows.length) continue;
      const min = box.min.clone(), max = box.max.clone();
      for (const [index, axis] of ['x', 'y', 'z'].entries()) {
        if (slot & (1 << index)) min[axis] = center[axis]; else max[axis] = center[axis];
      }
      node.children.push(build(new THREE.Box3(min, max), rows, depth + 1));
    }
    return node;
  };
  return build(bounds, entries, 0);
}

/**
 * Conservatively reject octree cells for supported query shapes.
 * Plane-volume/intersection and numerically extreme cases deliberately retain
 * cells; final source query predicates still decide every actual result.
 * @param {THREE.Box3} box - Cell envelope.
 * @param {object} query - Already validated public query.
 * @returns {boolean} Whether the cell may contain a hit.
 * @internal
 */
function intersects(box, query) {
  if (![...box.min, ...box.max].every(Number.isFinite)) return true;
  if (query.type === 'box') return box.intersectsBox(query.box);
  if (query.type === 'sphere') return query.sphere.intersectsBox(box);
  if (query.type !== 'ray') return true;
  let near = 0, far = Infinity;
  for (const axis of ['x', 'y', 'z']) {
    const origin = query.ray.origin[axis], direction = query.ray.direction[axis];
    if (direction === 0) { if (origin < box.min[axis] || origin > box.max[axis]) return false; continue; }
    const a = (box.min[axis] - origin) / direction, b = (box.max[axis] - origin) / direction;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
    if (near > far) return false;
  }
  return true;
}

/**
 * Select broad-phase candidates without changing the public query's predicates.
 * Rebuild native cells from each call's validated live bounds: movement, skin/
 * LOD/instance edits and caller graph additions cannot leave a stale persistent
 * index. Results retain graph order. A custom manager may return only original
 * record identities, once each; invalid/async output rejects before final query
 * evaluation. It is responsible for conservative selection, never final hits.
 * Sparse results reject as invalid identities; native Array.every must not let
 * holes masquerade as an intentional empty selection.
 * @param {THREE.Object3D} root - Query scope.
 * @param {object[]} records - Mask/type-filtered current bound records.
 * @param {object} query - Validated shape.
 * @returns {object[]} Candidates in their original graph order.
 * @throws {OgreMaxError} E_FACTORY for malformed custom manager output.
 * @internal
 */
export function spatialCandidates(root, records, query) {
  if (!policies.has(root)) return records;
  const select = policies.get(root);
  if (select) {
    const views = records.map(record => Object.freeze({ ...record, box: record.box.clone(), sphere: record.sphere.clone() }));
    const request = { ...query };
    for (const key of ['ray', 'box', 'sphere']) if (query[key]) request[key] = query[key].clone();
    if (query.volumes) request.volumes = query.volumes.map(volume => ({ ...volume, planes: volume.planes.map(plane => plane.clone()) }));
    let result;
    try { result = select(Object.freeze(views), Object.freeze(request)); }
    catch (cause) { throw new OgreMaxError('E_FACTORY', 'Scene manager query selector failed', { cause }); }
    if (typeof result?.then === 'function') {
      Promise.resolve(result).catch(() => {});
      check(false, 'Scene manager query selectors must be synchronous', 'E_FACTORY');
    }
    const known = new Set(views);
    check(Array.isArray(result) && Array.from(result).every(record => known.has(record)) && new Set(result).size === result.length,
      'Scene manager returned invalid query candidates', 'E_FACTORY');
    const selected = new Set(result);
    return records.filter((record, index) => selected.has(views[index]));
  }
  if (query.type === 'intersection' || query.type === 'volumes') return records;
  const tree = octree(records), stack = tree ? [tree] : [], selected = [];
  while (stack.length) {
    const node = stack.pop();
    if (!intersects(node.box, query)) continue;
    for (const row of node.rows) if (intersects(row.box, query)) selected.push(row);
    for (const child of node.children) stack.push(child);
  }
  selected.sort((a, b) => a.index - b.index);
  return selected.map(row => row.record);
}
