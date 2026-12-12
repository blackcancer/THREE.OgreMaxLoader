import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TerrainQuadTree } from '../src/terrain-quadtree.js';

const visible = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(), 0)));
const leaf = (errors = [10, 20], x = 0) => ({ centre: new THREE.Vector3(x, 0, 0), bounds: new THREE.Box3(new THREE.Vector3(x - 1, -1, -1), new THREE.Vector3(x + 1, 1, 1)), radius: 2, attached: true, baseLod: 0, levels: errors, children: [] });

test('terrain quadtree uses strict transition thresholds, source half-radius and last-resort root LOD', () => {
  const node = leaf(), tree = new TerrainQuadTree(node);
  let states = tree.select(new THREE.Vector3(10, 0, 0), visible, 1, true);
  assert.equal(states.get(node).lod, 0); assert.equal(states.get(node).transition, 0.6);
  states = tree.select(new THREE.Vector3(11, 0, 0), visible, 1, true);
  assert.equal(states.get(node).lod, 1); assert.equal(states.get(node).transition, 0, 'root final level is unconditional fallback, including exact equality');
  states = tree.select(new THREE.Vector3(1e3, 0, 0), visible, 1, true);
  assert.equal(states.get(node).lod, 1); assert.equal(states.get(node).rendered, true);
  states = tree.select(new THREE.Vector3(), visible, 0, true);
  assert.equal(states.get(node).lod, 0); assert.equal(states.get(node).transition, 0, 'inside radius can select a zero-error level');
});

test('terrain quadtree selects children first and forces missing siblings to coarsest morph state', () => {
  const root = leaf([40]), children = [leaf([10], 0), leaf([10], 100), leaf([10], 100), leaf([10], 100)];
  root.children = children; root.maxDeltaChild = 0;
  const tree = new TerrainQuadTree(root), states = tree.select(new THREE.Vector3(5, 0, 0), visible, 1, true);
  assert.equal(states.get(root).lod, -1); assert.equal(states.get(root).rendered, true);
  assert.equal(states.get(children[0]).lod, 0); assert.equal(states.get(children[0]).rendered, true);
  for (const child of children.slice(1)) {
    assert.equal(states.get(child).lod, 0); assert.equal(states.get(child).transition, 1);
    assert.equal(states.get(child).morphTarget, 1);
    assert.equal(states.get(child).rendered, false, 'source forced setters do not rewrite self-or-child flag');
  }
  const far = tree.select(new THREE.Vector3(1e3, 0, 0), visible, 1, true);
  assert.equal(far.get(root).lod, 0); assert.equal(far.get(root).transition, 0);
  assert.ok(children.every(child => far.get(child).lod === -1));
});

test('terrain quadtree morph region uses preceding leaf level and largest child transition', () => {
  const root = leaf([10, 20, 30]), tree = new TerrainQuadTree(root);
  const states = tree.select(new THREE.Vector3(20, 0, 0), visible, 1, true);
  assert.equal(states.get(root).lod, 1); assert.equal(states.get(root).transition, 0.6); assert.equal(states.get(root).morphTarget, 2);
  const parent = leaf([20, 40]); parent.baseLod = 3;
  parent.children = Array.from({ length: 4 }, () => leaf([10])); parent.maxDeltaChild = 2;
  const nonleaf = new TerrainQuadTree(parent).select(new THREE.Vector3(20, 0, 0), visible, 1, true);
  assert.equal(nonleaf.get(parent).lod, 0); assert.equal(nonleaf.get(parent).transition, 0.6); assert.equal(nonleaf.get(parent).morphTarget, 4);
});

test('terrain quadtree retains source cull/attachment state and all-child selection semantics', () => {
  const root = leaf([20, 40]); root.children = Array.from({ length: 4 }, () => leaf()); root.maxDeltaChild = 0;
  const tree = new TerrainQuadTree(root);
  const states = tree.select(new THREE.Vector3(5, 0, 0), visible, 1, true);
  assert.equal(states.get(root).lod, -1); assert.ok(root.children.every(child => states.get(child).rendered));
  const outside = visible.clone(); outside.planes[0].set(new THREE.Vector3(1, 0, 0), -50);
  const culled = tree.select(new THREE.Vector3(5, 0, 0), outside, 2, true);
  assert.equal(culled.get(root).lod, -1); assert.equal(culled.get(root).rendered, false);
  assert.deepEqual(culled.get(root.children[0]), states.get(root.children[0]), 'early parent cull leaves descendant caches/states untouched');
  root.attached = false;
  const unloaded = new TerrainQuadTree(root).select(new THREE.Vector3(5, 0, 0), visible, 1, true);
  assert.equal(unloaded.get(root).lod, -1); assert.equal(unloaded.get(root).rendered, false);
  assert.ok(root.children.every(child => unloaded.get(child).lod === 0), 'children calculate before parent attachment check');
});

test('terrain quadtree snapshots protect decoder data, previous frames and source float-epsilon caches', () => {
  const root = leaf([10, 20, 30]), tree = new TerrainQuadTree(root);
  const originalBounds = root.bounds.clone(), originalCentre = root.centre.clone(), originalLevels = [...root.levels];
  const first = tree.select(new THREE.Vector3(20, 0, 0), visible, 1, true);
  assert.equal(first.get(root).transition, 0.6);
  first.get(root).levels[1].lastDistance = 1e9; first.get(root).transition = -1;
  root.levels[1] = 1e9; root.centre.x = 1e9; root.bounds.makeEmpty();
  const second = tree.select(new THREE.Vector3(20, 0, 0), visible, 1 + 2 ** -24, false);
  assert.equal(second.get(root).transition, 0.6, 'disabled morph retains prior parameters');
  assert.equal(second.get(root).levels[1].lastDistance, 20, 'factor within float epsilon reuses source cache');
  assert.equal(second.get(root).morphTarget, 2);
  assert.throws(() => tree.select(new THREE.Vector3(1e308, 0, 0), visible, 1, true));
  assert.throws(() => tree.select(new THREE.Vector3(20, 0, 0), visible, 1e308, true));
  const recovered = tree.select(new THREE.Vector3(20, 0, 0), visible, 1, true);
  const baselineNode = { ...root, levels: originalLevels, centre: originalCentre, bounds: originalBounds };
  const baseline = new TerrainQuadTree(baselineNode).select(new THREE.Vector3(20, 0, 0), visible, 1, true);
  assert.deepEqual(recovered.get(root), baseline.get(baselineNode), 'failed plans leave the last valid frame/cache intact');
  assert.equal(recovered.get(root).levels[1].lastDistance, 20); assert.equal(recovered.get(root).transition, 0.6);
});

test('terrain quadtree rejects malformed topology, sparse errors and invalid runtime inputs', () => {
  for (const override of [
    { centre: null }, { centre: new THREE.Vector3(NaN, 0, 0) }, { bounds: null }, { bounds: new THREE.Box3() },
    { bounds: new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(Infinity, 1, 1)) },
    { radius: NaN }, { radius: -1 }, { attached: 1 }, { baseLod: -1 }, { baseLod: 1.5 }, { baseLod: Number.MAX_SAFE_INTEGER },
    { levels: null }, { levels: [] }, { levels: Array(2) }, { levels: [10, -1] }, { levels: [20, 10] }, { levels: [NaN] },
    { children: null }, { children: [leaf()] }, { children: Array.from({ length: 4 }, () => leaf()), maxDeltaChild: 4 }
  ]) assert.throws(() => new TerrainQuadTree({ ...leaf(), ...override }), { code: 'E_ADAPTER' });
  assert.throws(() => new TerrainQuadTree(null), { code: 'E_ADAPTER' });
  const cycle = leaf(); cycle.children = [cycle, leaf(), leaf(), leaf()]; cycle.maxDeltaChild = 0;
  assert.throws(() => new TerrainQuadTree(cycle), { code: 'E_ADAPTER' });
  const shared = leaf(), parent = leaf(); parent.children = [shared, shared, leaf(), leaf()]; parent.maxDeltaChild = 0;
  assert.throws(() => new TerrainQuadTree(parent), { code: 'E_ADAPTER' });
  const tree = new TerrainQuadTree(leaf()), invalidFrustum = visible.clone(); invalidFrustum.planes[0].constant = NaN;
  for (const args of [
    [null, visible, 1, true], [new THREE.Vector3(Infinity, 0, 0), visible, 1, true],
    [new THREE.Vector3(), {}, 1, true], [new THREE.Vector3(), invalidFrustum, 1, true],
    [new THREE.Vector3(), visible, NaN, true], [new THREE.Vector3(), visible, -Infinity, true],
    [new THREE.Vector3(), visible, 1, 'true']
  ]) assert.throws(() => tree.select(...args));
});

test('terrain quadtree handles deep finite decoded topology without recursive stack growth', () => {
  const root = leaf([1]); let cursor = root;
  for (let i = 0; i < 2000; i++) {
    const child = leaf([1]); cursor.children = [child, leaf([0]), leaf([0]), leaf([0])]; cursor.maxDeltaChild = 0; cursor = child;
  }
  const states = new TerrainQuadTree(root).select(new THREE.Vector3(), visible, 1, true);
  assert.equal(states.size, 8001); assert.equal(states.get(root).lod, -1); assert.equal(states.get(cursor).lod, 0);
});

test('terrain quadtree source zero-error infinity skips zero deltas and clamps undefined morph to one', () => {
  const root = leaf([0, 10, 20]), tree = new TerrainQuadTree(root);
  let states = tree.select(new THREE.Vector3(20, 0, 0), visible, Infinity, true);
  assert.equal(states.get(root).lod, 1, 'zero delta multiplied by infinity is NaN, so it cannot pass the threshold');
  assert.equal(states.get(root).transition, 1, 'source std::min(1, NaN) picks its first operand');
  assert.equal(states.get(root).morphTarget, 2);
  assert.ok(Number.isNaN(states.get(root).levels[0].lastDistance));
  assert.equal(states.get(root).levels[1].lastDistance, Infinity);
  states = tree.select(new THREE.Vector3(20, 0, 0), visible, Infinity, true);
  assert.equal(states.get(root).lod, 1); assert.equal(states.get(root).transition, 1);
  states = tree.select(new THREE.Vector3(10, 0, 0), visible, 1, true);
  assert.equal(states.get(root).lod, 1); assert.equal(states.get(root).transition, 0.6);
  assert.equal(states.get(root).levels[0].lastDistance, 0, 'finite factor replaces prior NaN cache');
  const allZero = leaf([0, 0]);
  assert.equal(new TerrainQuadTree(allZero).select(new THREE.Vector3(20, 0, 0), visible, Infinity, true).get(allZero).lod, 1, 'all-zero error levels use root fallback');
});

test('terrain quadtree negative factors preserve source strict comparison and parent morph interval behavior', () => {
  const root = leaf([10, 20]), tree = new TerrainQuadTree(root);
  let states = tree.select(new THREE.Vector3(10, 0, 0), visible, -1, true);
  assert.equal(states.get(root).lod, 1); assert.equal(states.get(root).transition, 0);
  assert.equal(states.get(root).levels[0].lastDistance, -10);
  states = tree.select(new THREE.Vector3(10, 0, 0), visible, 1, true);
  assert.equal(states.get(root).lod, 0); assert.equal(states.get(root).transition, 0.6);
  const zeroFirst = leaf([0, 10]);
  assert.equal(new TerrainQuadTree(zeroFirst).select(new THREE.Vector3(), visible, -1, true).get(zeroFirst).lod, 0, 'inside half-radius still selects a zero-delta threshold');
  const parent = leaf([10, 20]); parent.children = Array.from({ length: 4 }, () => leaf([0])); parent.maxDeltaChild = 0;
  const nonleaf = new TerrainQuadTree(parent).select(new THREE.Vector3(10, 0, 0), visible, Infinity, true);
  assert.equal(nonleaf.get(parent).lod, 0); assert.equal(nonleaf.get(parent).transition, 1, 'parent interval includes a child NaN transition');
});
