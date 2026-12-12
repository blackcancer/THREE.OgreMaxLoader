import * as THREE from 'three';
import { check } from './xml.js';
import { hasOgreFarZero, ogreCameraWorldPosition } from './camera.js';
import { intersectsShadowPlanes } from './shadow-bounds.js';

const worlds = new WeakMap();
const round = Math.fround;
const floatEpsilon = 2 ** -23;
const finiteFloat = value => Number.isFinite(value) && Number.isFinite(round(value));
const finiteVector = vector => vector?.isVector3 && [vector.x, vector.y, vector.z].every(finiteFloat);
const packedIndex = (index, length) => Number.isSafeInteger(index) && index >= 0 && index < length;

/**
 * Snapshot a dense decoder sequence as independent records. Sparse inputs must
 * reach the element validator rather than silently dropping a slot.
 * @param {Array} input - Adapter-owned sequence.
 * @param {function(*, number):*} read - Element validator and copier.
 * @returns {Array} Loader-owned records in source order.
 * @throws {OgreMaxError} E_ADAPTER for a missing/malformed sequence or element.
 * @internal
 */
function readArray(input, read) {
  check(Array.isArray(input), 'Expected a BSP decoder array', 'E_ADAPTER');
  return Array.from(input, read);
}

/**
 * Copy a Quake III split or brush plane with normalized source coefficients.
 * Interpreted as normal.dot(point) + constant, so a file distance is negated.
 * @param {THREE.Plane} input - Adapter's source-space plane.
 * @returns {THREE.Plane} Private Float32 coefficients.
 * @throws {OgreMaxError} E_ADAPTER for invalid coefficients or a nonunit normal.
 * @internal
 */
function readPlane(input) {
  check(input?.isPlane && finiteVector(input.normal) && finiteFloat(input.constant)
    && Math.abs(input.normal.lengthSq() - 1) <= 1e-4, 'Invalid BSP plane', 'E_ADAPTER');
  return new THREE.Plane(new THREE.Vector3(...input.normal.toArray().map(round)), round(input.constant));
}

/**
 * One leaf of a decoded BSP world in source coordinate space.
 * @typedef {object} OgreBspLeaf
 * @property {number} cluster PVS cluster index, or -1 for the outside cluster.
 * @property {THREE.Box3} bounds Source-space leaf bounds.
 * @property {THREE.Object3D[]} surfaces Draw roots referenced by the leaf.
 * @property {number[]} [brushes] Indices of solid brushes referenced by the leaf.
 */

/**
 * Decoded OGRE/Quake III world geometry associated with a fresh Three.js graph.
 * The root is node 0, or leaf 0 for a single-leaf level with no internal nodes.
 * Nonnegative child indices address nodes; a negative index encodes -1 - leaf.
 * Brush planes point out of solid space. Static draw roots are disjoint but may
 * be listed in several leaves. The same draw root is submitted at most once.
 * @typedef {object} OgreBspLevel
 * @property {Array<{plane: THREE.Plane, front: number, back: number}>} nodes Split table.
 * @property {OgreBspLeaf[]} leaves Source leaf records, in scan order.
 * @property {Array<THREE.Plane[]>} [brushes] Solid convex brush plane lists.
 * @property {{clusters:number,bytesPerCluster:number,data:Uint8Array}} visibility Packed PVS. Bit k%8, byte k>>3 indicates visibility of cluster k.
 * @property {THREE.Object3D[]} [alwaysVisible] Unpartitioned draw roots such as an adapted sky. Their own visibility and native culling rules still apply.
 */

/**
 * Validate decoded resources before graph publication. Copy numeric data and
 * PVS bytes, retaining only trusted draw-object identity. Check every child,
 * reject cycles or split-node sharing, and require every drawable to belong
 * to a declared leaf surface or an explicit unpartitioned draw root.
 * @param {OgreBspLevel} level - Application decoder result.
 * @param {THREE.Object3D} object - Fresh, operation-owned world graph.
 * @returns {object} Private level state, including validated draw associations.
 * @throws {OgreMaxError} E_ADAPTER for malformed or foreign decoder data.
 * @internal
 */
export function readBspLevel(level, object) {
  check(level && typeof level === 'object', 'BSP terrain adapter must return bspLevel', 'E_ADAPTER');
  const { clusters, bytesPerCluster, data } = level.visibility ?? {};
  check(Number.isSafeInteger(clusters) && clusters >= 0 && Number.isSafeInteger(bytesPerCluster)
    && bytesPerCluster >= Math.ceil(clusters / 8) && data instanceof Uint8Array
    && data.length === clusters * bytesPerCluster, 'Invalid BSP visibility table', 'E_ADAPTER');
  const brushes = readArray(level.brushes ?? [], input => {
    const planes = readArray(input, readPlane);
    check(planes.length >= 4, 'Invalid BSP solid brush', 'E_ADAPTER');
    return planes;
  });
  const graph = new Set(), surfaces = new Set();
  object.traverse(entry => graph.add(entry));
  const surface = entry => {
    check(graph.has(entry), 'BSP draw association must belong to the adapted world graph', 'E_ADAPTER');
    return entry;
  };
  const leaves = readArray(level.leaves, entry => {
    const { bounds, cluster } = entry ?? {};
    check(cluster === -1 || packedIndex(cluster, clusters), 'Invalid BSP leaf cluster', 'E_ADAPTER');
    check(bounds?.isBox3 && finiteVector(bounds.min) && finiteVector(bounds.max) && !bounds.isEmpty(),
      'Invalid BSP leaf bounds', 'E_ADAPTER');
    return { cluster, bounds: new THREE.Box3(new THREE.Vector3(...bounds.min.toArray().map(round)),
      new THREE.Vector3(...bounds.max.toArray().map(round))), surfaces: readArray(entry.surfaces, item => {
      const target = surface(item); surfaces.add(target); return target;
    }), brushes: readArray(entry.brushes ?? [], index => {
      check(packedIndex(index, brushes.length), 'Invalid BSP brush index', 'E_ADAPTER');
      return index;
    }) };
  });
  const nodeCount = level.nodes?.length;
  const parents = new Set();
  const readChild = index => {
    if (Number.isInteger(index) && packedIndex(-1 - index, leaves.length)) return index;
    check(packedIndex(index, nodeCount) && index !== 0 && !parents.has(index), 'Invalid BSP split child', 'E_ADAPTER');
    parents.add(index);
    return index;
  };
  const nodes = readArray(level.nodes, entry => ({ plane: readPlane(entry?.plane), front: readChild(entry.front), back: readChild(entry.back) }));
  check(leaves.length > 0 && (nodes.length > 0 || leaves.length === 1), 'BSP level has no valid root', 'E_ADAPTER');
  const root = nodes.length ? 0 : -1;
  const pending = [root];
  let visited = 0;
  while (pending.length) {
    const index = pending.pop();
    if (index < 0) continue;
    const { front, back } = nodes[index];
    visited++;
    pending.push(front, back);
  }
  check(visited === nodes.length, 'BSP split table contains disconnected or cyclic nodes', 'E_ADAPTER');
  const unpartitioned = new Set(readArray(level.alwaysVisible ?? [], surface));
  const stack = [{ object, covered: false }];
  while (stack.length) {
    const { object: entry, covered } = stack.pop();
    const listed = surfaces.has(entry), always = unpartitioned.has(entry);
    check(!(listed && always) && (!covered || !listed && !always), 'Overlapping BSP surface draw roots', 'E_ADAPTER');
    const owned = covered || listed || always;
    if (entry.geometry || entry.material) check(owned, 'Missing BSP surface draw association', 'E_ADAPTER');
    for (const child of entry.children) stack.push({ object: child, covered: owned });
  }
  return { root, nodes, leaves, surfaces, brushes, unpartitioned, bytesPerCluster, visibility: new Uint8Array(data) };
}

/**
 * Place prelit BSP surfaces at OGRE's fixed dispatch point, immediately after
 * the early skies. The XML world queue ID is a filter in the native manager,
 * not the dispatch point. Adapter-owned sky/unpartitioned draws keep their
 * supplied order. Native static world geometry does not participate in shadow
 * casting or receipt; Three.js variants inherit those cleared flags.
 * @param {THREE.Object3D} object - Fresh adapted world graph.
 * @param {object} level - Validated draw associations.
 * @returns {void}
 * @internal
 */
export function prepareBspDraws(object, level) {
  object.traverse(entry => {
    entry.castShadow = false; entry.receiveShadow = false;
    if (entry.isGroup && !level.unpartitioned.has(entry)) entry.renderOrder = 0;
  });
  for (const root of level.surfaces) root.traverse(entry => {
    entry.renderOrder = entry.isGroup ? 0 : 6 * 65536;
  });
}

/**
 * Register private BSP state for one selected scene. With no world file the
 * state stays empty, as with OGRE's null level. Unload releases all associations.
 * @param {THREE.Scene} scene - Fresh scene selecting the exact BSP manager.
 * @param {object} [context] - Resource transaction owning teardown.
 * @returns {void}
 * @internal
 */
export function registerBspWorld(scene, context) {
  worlds.set(scene, { holder: undefined, level: undefined });
  context?.onDispose?.(() => worlds.delete(scene));
}

/**
 * Bind the deferred XML holder or its final, validated world data after loading.
 * @param {THREE.Scene} scene - Registered BSP scene.
 * @param {THREE.Object3D} holder - Internal world holder in the conversion frame.
 * @param {object} [level] - Decoded and validated BSP data (absent on parse()).
 * @returns {void}
 * @internal
 */
export function bindBspWorld(scene, holder, level) {
  const world = worlds.get(scene);
  world.holder = holder;
  world.level = level;
}

/**
 * Report whether source-level BSP ray policy is installed on this query root.
 * @param {THREE.Object3D} scene - Query scope.
 * @returns {boolean} True for a live BSP manager registration.
 * @internal
 */
export function hasBspWorld(scene) { return worlds.has(scene); }

/**
 * Resolve the live inverse frame. The adapter supplies the level in source
 * world coordinates. A detached holder represents a removed level.
 * @param {THREE.Scene} scene - BSP scene.
 * @param {object} world - Registered holder and level.
 * @returns {THREE.Matrix4|null} World-to-level matrix for an attached holder.
 * @throws {OgreMaxError} E_RANGE for cyclic, singular or nonfinite frames.
 * @internal
 */
function inverseFrame(scene, world) {
  const { holder } = world;
  if (!holder) return null;
  const seen = new Set();
  let parent = holder;
  while (parent && parent !== scene) {
    check(!seen.has(parent), 'Cyclic BSP world parent chain', 'E_RANGE');
    seen.add(parent); parent = parent.parent;
  }
  if (!parent) return null;
  holder.updateWorldMatrix(true, false);
  const frame = holder.matrixWorld;
  const determinant = frame.determinant();
  check(Number.isFinite(determinant) && determinant !== 0 && frame.elements.every(Number.isFinite),
    'BSP world requires an invertible transform', 'E_RANGE');
  return frame.clone().invert();
}

/**
 * Evaluate the split/brush dot products in OGRE Real (Float32) order.
 * @param {THREE.Vector3} left - Plane normal.
 * @param {THREE.Vector3} right - Local source position or direction.
 * @returns {number} Float32 dot product.
 * @internal
 */
function dot(left, right) {
  return round(round(round(left.x * right.x) + round(left.y * right.y)) + round(left.z * right.z));
}

/** @param {THREE.Plane} plane Source plane. @param {THREE.Vector3} point Local point. @returns {number} Signed Float32 plane distance. @internal */
function planeDistance(plane, point) { return round(dot(plane.normal, point) + plane.constant); }

/**
 * Traverse all split leaves intersecting a movable's source origin sphere.
 * Tangency stays on the origin's side. Signed zero belongs to the front.
 * @param {object} level - Private BSP table.
 * @param {THREE.Vector3} origin - Local source movable position.
 * @param {number} radius - Source bounding radius.
 * @param {function(number):boolean} test - Leaf index predicate.
 * @returns {boolean} True on the first selected leaf.
 * @internal
 */
function someLeaf(level, origin, radius, test) {
  const pending = [level.root];
  while (pending.length) {
    const index = pending.pop();
    if (index < 0) {
      if (test(-1 - index)) return true;
      continue;
    }
    const { plane, front, back } = level.nodes[index];
    const side = planeDistance(plane, origin);
    if (Math.abs(side) < radius) pending.push(back, front);
    else pending.push(side < 0 ? back : front);
  }
  return false;
}

/**
 * Select leaf PVS and frustum membership in the level frame. The outside
 * cluster sees all non-solid clusters; no view submits cluster -1 geometry.
 * @param {object} world - Live registered BSP level and holder.
 * @param {THREE.Camera} camera - Ordinary or reflected renderer view.
 * @param {THREE.Matrix4} inverse - World-to-level transform.
 * @returns {Set<number>} Visible leaf indices.
 * @throws {OgreMaxError} E_RANGE for an invalid source camera frame.
 * @internal
 */
function visibleLeaves(world, camera, inverse) {
  const { level, holder } = world;
  const point = ogreCameraWorldPosition(camera).applyMatrix4(inverse);
  check(finiteVector(point), 'Invalid BSP source view position', 'E_RANGE');
  point.set(...point.toArray().map(round));
  let cluster;
  someLeaf(level, point, 0, index => { cluster = level.leaves[index].cluster; return true; });
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(holder.matrixWorld);
  check(matrix.elements.every(Number.isFinite), 'Invalid BSP source view projection', 'E_RANGE');
  let planes = new THREE.Frustum().setFromProjectionMatrix(matrix, camera.coordinateSystem).planes;
  if (hasOgreFarZero(camera)) planes = planes.filter((_, index) => index !== 4);
  check(planes.every(plane => [plane.normal.x, plane.normal.y, plane.normal.z, plane.constant].every(Number.isFinite)),
    'Invalid BSP view frustum', 'E_RANGE');
  const visible = new Set();
  for (const [index, leaf] of level.leaves.entries()) {
    const target = leaf.cluster;
    if (target < 0) continue;
    const offset = cluster * level.bytesPerCluster + Math.floor(target / 8);
    const pvs = cluster < 0 || (level.visibility[offset] & (1 << (target % 8))) !== 0;
    if (pvs && intersectsShadowPlanes(leaf.bounds, planes)) visible.add(index);
  }
  return visible;
}

/**
 * Read the private world holder for excluding static geometry from movable
 * bounds. World brushes are queried by the level traversal instead.
 * @param {THREE.Object3D} scene - Scene query scope.
 * @returns {THREE.Object3D|undefined} Current BSP holder if registered.
 * @internal
 */
export function bspWorldHolder(scene) { return worlds.get(scene)?.holder; }

/**
 * Convert a current movable envelope to the source point and radius used by
 * BspLevel::tagNodesWithMovable. OGRE Entity::getBoundingRadius includes its
 * largest derived scene scale. Evaluate that scale in the level frame so the
 * optional loader axis/unit conversion does not change leaf membership.
 * Billboard sets and the other native movable bounds retain their local radius.
 * @param {object} record - Live movable bounds from the shared query collector.
 * @param {THREE.Matrix4} inverse - World-to-level matrix.
 * @returns {{origin:THREE.Vector3,radius:number}} Float32 source membership bound.
 * @throws {OgreMaxError} E_RANGE for invalid source-space values.
 * @internal
 */
function movableSphere(record, inverse) {
  const origin = record.sphere.center.clone().applyMatrix4(inverse);
  const scale = record.type === 'entity' ? inverse.clone().multiply(record.object.matrixWorld).getMaxScaleOnAxis() : 1;
  const radius = round(record.sourceRadius * scale);
  check(finiteVector(origin) && Number.isFinite(radius), 'Invalid BSP movable envelope', 'E_RANGE');
  origin.set(...origin.toArray().map(round));
  return { origin, radius };
}

/**
 * Collect hidden static and movable objects for this BSP viewport.
 * @param {THREE.Scene} scene - Registered BSP manager.
 * @param {THREE.Camera} camera - Current view after world matrix updates.
 * @param {object[]} records - Live movable bounds.
 * @returns {THREE.Object3D[]} Borrowed objects to suppress during this draw.
 * @throws {OgreMaxError} E_ADAPTER for a deferred level, E_RANGE for bad frames.
 * @internal
 */
export function bspHidden(scene, camera, records) {
  const world = worlds.get(scene);
  const inverse = inverseFrame(scene, world), hidden = [];
  const level = inverse && world.level;
  check(!inverse || level, 'Load BSP world geometry before rendering', 'E_ADAPTER');
  const leaves = level ? visibleLeaves(world, camera, inverse) : new Set();
  if (level) {
    const visible = new Set();
    for (const index of leaves) for (const surface of level.leaves[index].surfaces) visible.add(surface);
    for (const surface of level.surfaces) if (surface.visible && !visible.has(surface)) hidden.push(surface);
  }
  for (const record of records) {
    if (!record.object.visible) continue;
    if (level && leaves.size) {
      const { origin, radius } = movableSphere(record, inverse);
      if (someLeaf(level, origin, radius, index => leaves.has(index))) continue;
    }
    hidden.push(record.object);
  }
  return hidden;
}

/**
 * Prepare finite Float32 BSP-local ray values while retaining the external
 * ray parameter through the world coordinate conversion.
 * @param {THREE.Ray} ray - Validated world query ray.
 * @param {THREE.Matrix4} inverse - World-to-level transform.
 * @returns {THREE.Ray} Independent source ray.
 * @throws {OgreMaxError} E_RANGE for overflow or an underflowing direction.
 * @internal
 */
function localRay(ray, inverse) {
  const origin = ray.origin.clone().applyMatrix4(inverse), direction = ray.direction.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse));
  check(finiteVector(origin) && finiteVector(direction), 'Invalid BSP local ray', 'E_RANGE');
  origin.set(...origin.toArray().map(round)); direction.set(...direction.toArray().map(round));
  check(direction.lengthSq() > 0, 'BSP local ray direction underflows Float32', 'E_RANGE');
  return new THREE.Ray(origin, direction);
}

/**
 * Match OGRE's convex-volume ray test with outward normals. A ray beginning
 * in or on the brush reports zero. The test deliberately preserves the source
 * parallel threshold and start/end plane handling at a tangent.
 * @param {THREE.Ray} ray - Current source ray segment.
 * @param {THREE.Plane[]} brush - Solid brush's outward planes.
 * @returns {number|null} Source ray parameter or no intersection.
 * @internal
 */
function brushDistance(ray, brush) {
  let inside = true, start = 0, end = Infinity;
  for (const plane of brush) {
    const side = planeDistance(plane, ray.origin), denominator = dot(plane.normal, ray.direction);
    const distance = Math.abs(denominator) < floatEpsilon ? -1 : round(-side / denominator);
    if (side > 0) {
      if (!(distance >= 0)) return null;
      inside = false;
      start = Math.max(start, distance);
    } else if (distance >= 0) end = Math.min(end, distance);
  }
  return inside ? 0 : start <= end ? start : null;
}

/**
 * Gather live movable records in the leaves touched by their source spheres.
 * Records remain ordered as encountered in the Three.js graph. A record can
 * belong to several leaves and is deduplicated by the final query traversal.
 * @param {object} level - Private BSP table.
 * @param {THREE.Matrix4} inverse - World-to-level frame.
 * @param {object[]} records - Mask/type-filtered movable bounds.
 * @returns {Array<object[]>} Movable records and envelopes grouped by leaf.
 * @internal
 */
function movableLeaves(level, inverse, records) {
  const leaves = level.leaves.map(() => []);
  for (const record of records) {
    const sphere = movableSphere(record, inverse), entry = { record, ...sphere };
    someLeaf(level, sphere.origin, sphere.radius, index => { leaves[index].push(entry); return false; });
  }
  return leaves;
}

/**
 * Publish a separate plane-bounded query fragment in the caller's world frame.
 * @param {THREE.Plane[]} brush - Validated local solid brush planes.
 * @param {THREE.Matrix4} frame - Active level-to-world transform.
 * @returns {{type:string,planes:THREE.Plane[]}} Independent outward world planes.
 * @internal
 */
function brushFragment(brush, frame) {
  const normal = new THREE.Matrix3().getNormalMatrix(frame);
  const planes = brush.map(plane => plane.clone().applyMatrix4(frame, normal));
  check(planes.every(plane => [plane.normal.x, plane.normal.y, plane.normal.z, plane.constant].every(Number.isFinite)),
    'BSP world fragment plane overflows', 'E_RANGE');
  return { type: 'planeBoundedRegion', planes };
}

/**
 * Execute the BSP ray and intersection query entry points of the exact manager.
 * A ray walks leaf segments front-to-back, reporting movables before brushes in
 * each leaf and stopping after the first leaf hit by solid geometry when world
 * fragments are requested. Intersection checks only pairs sharing a leaf and
 * optionally reports sphere/brush candidates. Deduplication is by source object
 * or brush identity, while sorting and maxResults remain the caller's policy.
 * @param {THREE.Scene} scene - Imported scene selecting BspSceneManager.
 * @param {object} query - Validated public ray or intersection query descriptor.
 * @param {object[]} records - Filtered current movable records with sourceRadius.
 * @param {boolean|'planeBoundedRegion'} fragments - Source world-fragment selection.
 * @param {function(THREE.Ray,THREE.Box3):(number|null)} rayBox - Shared OGRE AABB predicate.
 * @returns {object[]} Independent public query results in traversal order.
 * @throws {OgreMaxError} E_ADAPTER for a deferred level or E_RANGE for a bad transform.
 * @internal
 */
export function queryBspWorld(scene, query, records, fragments, rayBox) {
  const world = worlds.get(scene), inverse = inverseFrame(scene, world);
  if (!inverse) return [];
  const { level, holder } = world;
  check(level, 'Load BSP world geometry before querying', 'E_ADAPTER');
  const byLeaf = movableLeaves(level, inverse, records);
  if (query.type === 'intersection') return intersectBsp(level, holder.matrixWorld, byLeaf, fragments);
  const ray = query.ray, local = localRay(ray, inverse), results = [], seen = new Set();
  const pending = [{ index: level.root, origin: local.origin, start: 0, length: Infinity }];
  while (pending.length) {
    const { index, origin, start, length } = pending.pop();
    if (index >= 0) {
      const { plane, front, back } = level.nodes[index];
      const side = planeDistance(plane, origin), slope = dot(plane.normal, local.direction);
      const split = Math.abs(slope) < floatEpsilon ? -1 : round(-side / slope);
      const first = side < 0 ? back : front, second = side < 0 ? front : back;
      if (split >= 0 && split < length && Number.isFinite(split)) {
        const point = new THREE.Vector3(...origin.toArray().map((value, axis) => round(value + round(local.direction.getComponent(axis) * split))));
        check(finiteVector(point), 'BSP split ray overflows Float32', 'E_RANGE');
        const next = round(start + split);
        check(Number.isFinite(next), 'BSP split ray distance overflows Float32', 'E_RANGE');
        pending.push({ index: second, origin: point, start: next, length: round(length - split) },
          { index: first, origin, start, length: split });
      } else pending.push({ index: first, origin, start, length });
      continue;
    }
    const leaf = -1 - index, worldRay = new THREE.Ray(ray.at(start, new THREE.Vector3()), ray.direction);
    for (const { record } of byLeaf[leaf]) {
      if (seen.has(record)) continue;
      const distance = rayBox(worldRay, record.box);
      if (distance === null || distance > length) continue;
      results.push({ ...publicBounds(record), distance: start + distance }); seen.add(record);
    }
    if (!fragments) continue;
    const segment = new THREE.Ray(origin, local.direction), hitBrushes = new Set();
    for (const brushIndex of level.leaves[leaf].brushes) {
      if (hitBrushes.has(brushIndex)) continue;
      const brush = level.brushes[brushIndex], t = brushDistance(segment, brush);
      if (t === null || t > length || !Number.isFinite(t)) continue;
      const distance = round(start + t);
      check(Number.isFinite(distance), 'BSP ray distance overflows Float32', 'E_RANGE');
      const point = ray.at(distance, new THREE.Vector3());
      check([point.x, point.y, point.z].every(Number.isFinite), 'BSP world intersection overflows', 'E_RANGE');
      const fragment = fragments === 'planeBoundedRegion' ? brushFragment(brush, holder.matrixWorld)
        : { type: 'singleIntersection', point };
      results.push({ object: holder, type: 'terrain', distance, fragment }); hitBrushes.add(brushIndex);
    }
    if (hitBrushes.size) break;
  }
  return results;
}

/** @param {object} record Internal movable envelope. @returns {object} Public movable envelope. @internal */
function publicBounds({ object, type, queryFlags, typeFlags, box, sphere }) { return { object, type, queryFlags, typeFlags, box, sphere }; }

/**
 * Use leaf membership plus source box/box and plane/sphere tests for intersection
 * pairs. Multiple leaves referencing the same movable or brush do not duplicate
 * results. Object pairs have the standard public first/second bounds fields.
 * @param {object} level - Private BSP table.
 * @param {THREE.Matrix4} frame - Active level-to-world transform.
 * @param {Array<object[]>} byLeaf - Live per-leaf movable memberships.
 * @param {boolean|string} fragments - Requested bounded-world regions.
 * @returns {object[]} Current pairs and optional movable/brush records.
 * @internal
 */
function intersectBsp(level, frame, byLeaf, fragments) {
  const results = [], pairs = new Map(), brushPairs = new Map();
  for (const [index, entries] of byLeaf.entries()) {
    for (let a = 0; a < entries.length; a++) {
      const { record: first, origin, radius } = entries[a];
      if (!pairs.has(first)) pairs.set(first, new Set());
      const matched = pairs.get(first);
      for (let b = a + 1; b < entries.length; b++) {
        const { record: second } = entries[b];
        if (matched.has(second) || !first.box.intersectsBox(second.box)) continue;
        results.push({ first: publicBounds(first), second: publicBounds(second) }); matched.add(second);
      }
      if (!fragments) continue;
      if (!brushPairs.has(first)) brushPairs.set(first, new Set());
      const hits = brushPairs.get(first);
      for (const id of level.leaves[index].brushes) {
        const brush = level.brushes[id];
        if (hits.has(id) || brush.some(plane => planeDistance(plane, origin) > radius)) continue;
        results.push({ first: publicBounds(first), fragment: brushFragment(brush, frame) }); hits.add(id);
      }
    }
  }
  return results;
}
