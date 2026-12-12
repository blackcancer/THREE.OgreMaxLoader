import { batchImplementation, batchCellBounds } from './batch-bounds.js';
import { compareOgreNames } from './light-order.js';
import { portalConfiguration } from './manager-view.js';
import { portalQuery, portalZoneAt } from './portal-zones.js';
import * as THREE from 'three';
import { spatialCandidates, spatialSphereUsesBox } from './spatial-index.js';
import { check } from './xml.js';
import { withResourceLifecycle } from './resource-lifecycle.js';
import { queryTerrainWorldFragment } from './terrain-world-query.js';
import { bspWorldHolder, hasBspWorld, queryBspWorld } from './bsp-world.js';

const kinds = ['entity', 'camera', 'light', 'billboardSet', 'particleSystem', 'terrain'];
const defaultKinds = ['entity'];
const finiteVector = value => value?.isVector3 && value.toArray().every(Number.isFinite);
const maskValue = value => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

/**
 * OGRE 1.7.4 SceneManager query-type bits. Combine values with unsigned
 * bitwise OR, e.g. (OgreQueryType.ENTITY | OgreQueryType.WORLD_GEOMETRY) >>> 0.
 * A queryTypeMask filters factory classes independently of XML queryFlags.
 * User factories can supply their own bits below FRUSTUM in the owner's
 * userData.ogreQueryTypeFlags. A zero value matches no direct candidates.
 * @enum {number}
 * @readonly
 * @see https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz
 */
export const OgreQueryType = Object.freeze({
  WORLD_GEOMETRY: 0x80000000,
  ENTITY: 0x40000000,
  FX: 0x20000000,
  STATIC_GEOMETRY: 0x10000000,
  LIGHT: 0x08000000,
  FRUSTUM: 0x04000000,
  ALL: 0xffffffff
});

const factoryBits = {
  entity: OgreQueryType.ENTITY, camera: OgreQueryType.FRUSTUM, light: OgreQueryType.LIGHT,
  billboardSet: OgreQueryType.FX, particleSystem: OgreQueryType.FX, terrain: OgreQueryType.WORLD_GEOMETRY
};

/**
 * Resolve factory bits for an existing graph-bound owner. Explicit batch
 * members and merged draws inherit the region's class. OGRE 1.7.4's
 * BatchInstance has no factory and uses MovableObject's all-bits fallback.
 * Synthetic per-entity batches keep the source Entity type.
 * @param {THREE.Object3D} object - Current movable owner.
 * @param {string} type - Bridge kind from the XML or native drawable.
 * @param {number|undefined} batch - Enclosing explicit manager's type.
 * @returns {number} Validated unsigned query type flags.
 * @throws {OgreMaxError} E_RANGE for an invalid application flag.
 * @internal
 */
function queryTypeFlags(object, type, batch) {
  const override = object.userData.ogreQueryTypeFlags;
  if (override === undefined) return type === 'entity' && batch !== undefined ? batch : factoryBits[type];
  check(maskValue(override), 'Invalid movable query type flags', 'E_RANGE');
  return override;
}

const factories = { billboardSet: 'BillboardSet', entity: 'Entity', light: 'Light', particleSystem: 'ParticleSystem' };

/**
 * Reconstruct the UTF-8 map traversal used by Root, SceneManager and Entity.
 * Named imported objects occupy source slots. Keep anonymous draws, native
 * additions and kinds outside the OGRE movable registry in graph order.
 * @param {object[]} records - Independent records with live owners.
 * @param {boolean} [children=false] - Sort an Entity child map by name alone.
 * @returns {object[]} Shallow copy with named slots in registry order.
 * @internal
 */
function registryOrder(records, children = false) {
  const slots = [], named = [], sorted = records.slice();
  for (const [index, record] of records.entries()) {
    const { object, type } = record;
    if (!object.userData.ogre || !factories[type] || typeof object.name !== 'string' || !object.name) continue;
    slots.push(index); named.push(record);
  }
  named.sort((a, b) => (!children && compareOgreNames(factories[a.type], factories[b.type])) ||
    compareOgreNames(a.object.name, b.object.name));
  for (const [index, slot] of slots.entries()) sorted[slot] = named[index];
  return sorted;
}

/**
 * Map a descendant frame into an owner's frame, retaining singular source scales.
 * Normal derived transforms use current world matrices; the singular fallback
 * composes the local path because inversion cannot recover collapsed axes.
 * @param {THREE.Object3D} owner - Ancestor bound owner.
 * @param {THREE.Object3D} object - Descendant frame owner, possibly the owner itself.
 * @returns {THREE.Matrix4} Detached relative transform.
 * @internal
 */
function relativeFrame(owner, object) {
  if (owner.matrixWorld.determinant() !== 0) return owner.matrixWorld.clone().invert().multiply(object.matrixWorld);
  const result = new THREE.Matrix4();
  for (let current = object; current !== owner; current = current.parent) result.premultiply(current.matrix);
  return result;
}

/**
 * Accumulate undeformed positions in an owner's local frame without using or
 * mutating geometry bounds. Bones/attachment trees are excluded from an entity's
 * base mesh; attachments contribute separately to its box, never its mesh radius.
 * Full-detail LOD is authoritative for source Mesh bounds, not the visible level.
 * Native instanced drawables expand each current instance as a bridge extension.
 * @param {THREE.Object3D} owner - Bound owner with updated world matrices.
 * @returns {{box: THREE.Box3, radius: number}} Owned local base bounds/radius.
 * @throws {OgreMaxError} Invalid positions, instance counts or transforms.
 * @internal
 */
export function baseBounds(owner) {
  const box = new THREE.Box3();
  const stack = [owner], point = new THREE.Vector3(), instance = new THREE.Matrix4();
  let squared = 0;
  while (stack.length) {
    const object = stack.pop();
    if (!object) continue;
    if (object !== owner && (object.isBone || kinds.includes(object.userData.ogre?.tag))) continue;
    if (object.userData.ogrePass || object.userData.ogreShadowReceiverOverlay) continue;
    const imported = object.userData.ogreMeshQueryBounds;
    if (imported) {
      check(typeof imported.empty === 'boolean' && Number.isFinite(imported.radius) && imported.radius >= 0, 'Invalid imported query bounds');
      const matrix = relativeFrame(owner, object);
      if (!imported.empty) {
        check(Array.isArray(imported.min) && imported.min.length === 3 && imported.min.every(Number.isFinite)
          && Array.isArray(imported.max) && imported.max.length === 3 && imported.max.every(Number.isFinite), 'Invalid imported query box');
        const importedBox = new THREE.Box3(new THREE.Vector3().fromArray(imported.min), new THREE.Vector3().fromArray(imported.max));
        check(!importedBox.isEmpty(), 'Inverted imported query box');
        box.union(importedBox.applyMatrix4(matrix));
      }
      const radius = imported.radius * matrix.getMaxScaleOnAxis() + new THREE.Vector3().setFromMatrixPosition(matrix).length();
      squared = Math.max(squared, radius * radius);
      continue;
    }
    if (object.isLOD) { stack.push(object.levels[0]?.object); continue; }
    const positions = object.geometry?.getAttribute('position');
    if (positions) {
      const count = object.isInstancedMesh ? object.count : 1;
      check(Number.isSafeInteger(count) && count >= 0 && (!object.isInstancedMesh || count <= object.instanceMatrix.count), 'Invalid query instance count', 'E_RANGE');
      for (let index = 0; index < count; index++) {
        const matrix = relativeFrame(owner, object);
        if (object.isInstancedMesh) { object.getMatrixAt(index, instance); matrix.multiply(instance); }
        check(matrix.elements.every(Number.isFinite), 'Invalid query transform');
        for (let vertex = 0; vertex < positions.count; vertex++) {
          point.fromBufferAttribute(positions, vertex).applyMatrix4(matrix);
          check(finiteVector(point), 'Invalid query vertex');
          box.expandByPoint(point); squared = Math.max(squared, point.lengthSq());
        }
      }
    }
    stack.push(...object.children);
  }
  check(Number.isFinite(squared), 'Query radius overflows');
  return { box, radius: Math.sqrt(squared) };
}

/**
 * Collect movable-level generic OGRE query bounds from a current Three.js graph.
 * XML Entity/mesh and billboard groups are single movables, not one result per
 * native submesh/quad; attachments are independent results and enlarge an owning
 * Entity box but not its base mesh sphere. Base positions intentionally ignore
 * morph/skin deformation, matching the default Entity Mesh-bound policy.
 * Source spheres are centred at the owner/parent origin, not box centres.
 * Cameras use parent-transformed source frustum boxes and near*1.5 spheres;
 * lights have source zero-extent parent-origin bounds regardless of attenuation.
 * Billboards expand centres by the set's default maximum dimension, even if an
 * individual billboard overrides it. Visibility/layers do not affect queries.
 * Native drawables and adapted terrain/particles use base geometry as an explicit
 * bridge. Explicit managers return one entity per ogreBatchRegion, using
 * live full-detail instance placements and the manager query mask.
 * Specialized payload bounds, skeleton-box
 * overrides and arbitrary graph-controller/device parity remain separate gates.
 * Only matrix caches may update; no geometry/material bounds or XML are changed.
 * @param {THREE.Object3D} root - Query graph scope; detached outsiders are excluded.
 * @returns {Array<{object: THREE.Object3D, type: string, queryFlags: number, typeFlags: number, box: THREE.Box3, sphere: THREE.Sphere}>}
 * Owned bounds with live object references, in graph order.
 * @throws {OgreMaxError} For invalid masks, transforms, vertices or source bounds.
 * E_RUNTIME rejects disposed imported operations and unload during bound work.
 */
export function getOgreQueryBounds(root) {
  return withResourceLifecycle(root, () => collectQueryBounds(root, false));
}

/**
 * @typedef {object} OgreShadowCasterBounds
 * @property {object[]} bounds - Current movable bound records.
 * @property {Map<THREE.Object3D,THREE.Object3D>} [attachments] - Bone attachment
 * to Entity owner associations for the named octree and PCZ managers.
 * @internal
 */

/**
 * Collect only movable caster-bound records without evaluating unrelated camera
 * query projections. Entity base spheres still ignore deformation/attachments;
 * entity boxes retain movable attachment contributions and imported Mesh bounds.
 * This is shared source query geometry, not a new GPU visibility transaction.
 * @param {THREE.Object3D} root - Updated imported/native graph.
 * @returns {OgreShadowCasterBounds} Bound records and attachment associations.
 * Generic sphere query radii use the graph's effective output units.
 * @throws {OgreMaxError} Invalid source bounds or E_RUNTIME for disposed/active
 * imported operation lifetime violations, as for public query-bound collection.
 * @internal
 */
export function getOgreShadowCasterBounds(root) {
  return withResourceLifecycle(root, () => {
    const attachments = (spatialSphereUsesBox(root) || portalConfiguration(root)) ? new Map() : undefined;
    return { bounds: collectQueryBounds(root, true, false, attachments), attachments };
  });
}

/**
 * Run the scene manager's box or attenuation-sphere query for native shadow
 * casters. Named octree managers apply their regular box/attachment rules
 * before the stencil listener. The generic query uses the movable's base
 * radius at its derived origin. A source-frame unit conversion is applied to
 * that unscaled radius, independently of node scale.
 * @param {THREE.Scene} root - Manager owning the frame and candidate selector.
 * @param {OgreShadowCasterBounds} snapshot - Current bounds.
 * @param {{type:'box',box:THREE.Box3}|{type:'sphere',sphere:THREE.Sphere}} query
 * Current directional-box or attenuation-sphere query.
 * Native positional lights may publish a sphere with infinite radius.
 * @returns {object[]} Eligible query results carrying their world bounds.
 * @throws {OgreMaxError} E_FACTORY for invalid manager callback output.
 * @internal
 */
export function queryOgreShadowCasters(root, { bounds, attachments }, query) {
  const mask = 0xffffffff;
  const direct = bounds.filter(record => !attachments?.has(record.object) && (record.queryFlags & mask) !== 0);
  if (attachments) return executeNodeQuery(root, bounds, spatialCandidates(root, direct, query), attachments, query, mask);
  if (query.type === 'box') {
    return spatialCandidates(root, direct, query).filter(record => regionHit(record, query, true));
  }
  const source = direct.map(record => ({ object: record.object, type: record.type, queryFlags: record.queryFlags, typeFlags: record.typeFlags, box: record.box,
    sphere: new THREE.Sphere(record.sphere.center, record.sourceQueryRadius) }));
  const candidates = new Set(spatialCandidates(root, source, query)
    .filter(record => regionHit(record, query, false)).map(record => record.object));
  return direct.filter(record => candidates.has(record.object));
}

/**
 * Collect live BSP and PCZ movable envelopes with their unscaled source radius.
 * The BSP world holder and its static draws are handled by the BSP level.
 * @param {THREE.Scene} root - Imported spatial manager scene.
 * @returns {object[]} Owned per-movable bounds with source membership radius.
 * @throws {OgreMaxError} Invalid bounds or disposed operation.
 * @internal
 */
export function getManagerMovableBounds(root) {
  return withResourceLifecycle(root, () => {
    const attachments = portalConfiguration(root) ? new Map() : undefined;
    const records = collectQueryBounds(root, true, true, attachments);
    // A bone-mounted drawable shares the entity's zone. Its box is already
    // folded into the owner. Never hide it independently as a second node.
    return attachments?.size ? records.filter(record => !attachments.has(record.object)) : records;
  });
}

/**
 * Common current-graph bound collection for public queries and stencil casters.
 * @param {THREE.Object3D} root - Borrowed source graph.
 * @param {boolean} shadowOnly - Skip camera/light bounds, not their descendants.
 * @param {boolean} [bsp=false] - Retain source radius for BSP leaf membership.
 * @param {Map<THREE.Object3D, THREE.Object3D>} [attachments] - Destination
 * for bone-mounted movable to owning Entity associations.
 * @returns {object[]} Independent movable box/sphere records.
 * @internal
 */
function collectQueryBounds(root, shadowOnly, bsp = false, attachments) {
  check(root?.isObject3D, 'Queries require an Object3D graph');
  root.updateWorldMatrix(true, true);
  const pending = [{ object: root, owned: false }], records = [], world = bspWorldHolder(root);
  const conversion = shadowOnly && !bsp
    ? root.children.find(child => Object.hasOwn(child.userData, 'ogreUnitScale')) : undefined;
  const sourceScale = conversion?.userData.ogreUnitScale ?? 1;
  const spatialView = portalConfiguration(root) || hasBspWorld(root);
  while (pending.length) {
    const { object, owned, batch } = pending.pop(), tag = object.userData.ogre?.tag;
    // Camera-relative sky surfaces are environment draws. Treating their
    // unpositioned vertices as movables can hide an outdoor sky in a PVS
    // or feed its individual faces to a zone membership callback.
    if (spatialView && ['skyPlane', 'skyDome', 'skyBox'].includes(tag)) continue;
    if (object !== root && batchImplementation(object)) continue;
    if (object === world || object.userData.ogrePass || object.userData.ogreShadowReceiverOverlay) continue;
    const cell = batchCellBounds(object);
    if (cell?.box.isEmpty()) continue;
    let type;
    if (cell) type = 'entity';
    else if (object.isCamera) type = 'camera';
    else if (object.isLight) type = 'light';
    else if (kinds.includes(tag)) type = tag;
    else if ((tag === 'mesh' && !owned) || ((object.geometry || object.isLOD) && !owned) || tag === 'plane') type = 'entity';
    const aggregate = Boolean(type && !['camera', 'light'].includes(type));
    const managerTag = cell ? object.parent?.userData.ogre?.tag : tag;
    const managerType = managerTag === 'staticGeometry' ? OgreQueryType.STATIC_GEOMETRY
      : managerTag === 'instancedGeometry' ? OgreQueryType.ALL : batch;
    pending.push(...object.children.slice().reverse().map(child => ({ object: child, owned: owned || aggregate, batch: managerType })));
    if (!type) continue;
    if (shadowOnly && ['camera', 'light'].includes(type)) continue;
    const queryFlags = object.userData.ogreQueryFlags ?? (cell && object.parent?.userData.ogreQueryFlags) ?? 0xffffffff;
    check(maskValue(queryFlags), 'Invalid movable query mask', 'E_RANGE');
    const frameOwner = ['camera', 'light'].includes(type) && object.parent ? object.parent : object;
    const frame = frameOwner.matrixWorld;
    check(frame.elements.every(Number.isFinite), 'Nonfinite query frame');
    let box = new THREE.Box3(), radius = 0;
    if (type === 'light') box.set(new THREE.Vector3(), new THREE.Vector3());
    else if (type === 'camera') {
      const sourceZero = object.userData.ogreQueryCameraFarZero;
      const far = object.far === Infinity || sourceZero === object.far ? 100000 : object.far;
      check(Number.isFinite(object.near) && object.near >= 0 && Number.isFinite(far) && far > 0
        && (object.far === Infinity || sourceZero === object.far || far > object.near)
        && Number.isFinite(object.zoom) && object.zoom > 0, 'Invalid query camera clips/zoom');
      let left, right, bottom, top;
      if (object.isPerspectiveCamera) {
        check(Number.isFinite(object.fov) && object.fov > 0 && object.fov < 180 && Number.isFinite(object.aspect) && object.aspect > 0, 'Invalid query perspective dimensions');
        const height = object.near * Math.tan(object.fov * Math.PI / 360) / object.zoom;
        left = -height * object.aspect; right = -left; bottom = -height; top = height;
        check(object.near > 0, 'Query perspective near must be positive');
        const ratio = Math.max(1, far / object.near);
        left *= ratio; right *= ratio; bottom *= ratio; top *= ratio;
      } else {
        check(object.isOrthographicCamera, 'Unsupported query camera', 'E_UNSUPPORTED');
        check([object.left, object.right, object.bottom, object.top].every(Number.isFinite) && object.right > object.left && object.top > object.bottom, 'Invalid query orthographic dimensions');
        const cx = (object.left + object.right) / 2, cy = (object.top + object.bottom) / 2;
        const dx = (object.right - object.left) / (2 * object.zoom), dy = (object.top - object.bottom) / (2 * object.zoom);
        left = cx - dx; right = cx + dx; bottom = cy - dy; top = cy + dy;
      }
      box.set(new THREE.Vector3(left, bottom, -far), new THREE.Vector3(right, top, 0));
      radius = object.near * 1.5;
    } else if (type === 'billboardSet') {
      const dimensions = object.userData.ogreBillboardQueryDimensions;
      check(Array.isArray(dimensions) && dimensions.length === 2 && dimensions.every(value => Number.isFinite(value) && value > 0), 'Invalid billboard query dimensions');
      for (const quad of object.children) { check(finiteVector(quad.position), 'Invalid billboard query position'); box.expandByPoint(quad.position); }
      if (!box.isEmpty()) {
        box.expandByScalar(Math.max(...dimensions));
        radius = new THREE.Vector3(...['x', 'y', 'z'].map(axis => Math.max(Math.abs(box.min[axis]), Math.abs(box.max[axis])))).length();
      }
    } else ({ box, radius } = cell ?? baseBounds(object));
    check(box.isEmpty() || (finiteVector(box.min) && finiteVector(box.max)), 'Invalid local query box');
    check(Number.isFinite(radius), 'Invalid local query radius');
    records.push({ object, type, queryFlags, typeFlags: queryTypeFlags(object, type, managerType), localBox: box, frame, frameOwner, radius });
  }
  // Records follow graph order, so the descendants already have final bounds
  // when their nearest movable owner absorbs them.
  const lookup = new Map(records.map(record => [record.object, record]));
  for (const record of records.slice().reverse()) {
    let parent = record.object.parent, bone = false;
    while (parent && !lookup.has(parent)) {
      bone ||= parent.isBone === true;
      parent = parent.parent;
    }
    const owner = lookup.get(parent);
    if (owner?.type !== 'entity') continue;
    owner.localBox.union(record.localBox.clone().applyMatrix4(relativeFrame(parent, record.frameOwner)));
    if (bone) attachments?.set(record.object, parent);
  }
  return records.map(({ object, type, queryFlags, typeFlags, localBox, frame, radius }) => {
    const box = localBox.clone().applyMatrix4(frame), center = new THREE.Vector3().setFromMatrixPosition(frame);
    const sphere = new THREE.Sphere(center, radius * frame.getMaxScaleOnAxis());
    check((box.isEmpty() || (finiteVector(box.min) && finiteVector(box.max))) && Number.isFinite(sphere.radius), 'World query bounds overflow');
    const record = { object, type, queryFlags, typeFlags, box, sphere, ...(bsp ? { sourceRadius: radius } : {}) };
    if (shadowOnly && !bsp) {
      let owner = object;
      if (conversion) while (owner.parent && owner.parent !== root) owner = owner.parent;
      record.sourceQueryRadius = radius * (owner === conversion ? sourceScale : 1);
    }
    return record;
  });
}

/**
 * Generic source ray/AABB face test. Returned distance is the ray parameter t,
 * not metric length if direction is nonunit. A strictly interior origin hits at
 * zero; an outward-facing surface origin does not hit, as in OgreMath.cpp.
 * Test only the other two coordinates for a selected face, as the source does:
 * recomputing its own plane coordinate can round outside a zero-thickness box.
 * @param {THREE.Ray} ray - Finite, nonzero direction; never normalized or changed.
 * @param {THREE.Box3} box - Owned finite/empty candidate box.
 * @returns {number|null} Closest forward face parameter, or no hit.
 * @internal
 */
function rayBox(ray, box) {
  if (box.isEmpty()) return null;
  if (['x', 'y', 'z'].every(axis => ray.origin[axis] > box.min[axis] && ray.origin[axis] < box.max[axis])) return 0;
  let closest = Infinity;
  for (const axis of ['x', 'y', 'z']) {
    const direction = ray.direction[axis], origin = ray.origin[axis];
    const side = direction > 0 && origin <= box.min[axis] ? box.min[axis]
      : direction < 0 && origin >= box.max[axis] ? box.max[axis] : undefined;
    if (side === undefined) continue;
    const t = (side - origin) / direction, hit = ray.direction.clone().multiplyScalar(t).add(ray.origin);
    if (finiteVector(hit) && ['x', 'y', 'z'].every(other => other === axis
      || hit[other] >= box.min[other] && hit[other] <= box.max[other])) closest = Math.min(closest, t);
  }
  return Number.isFinite(closest) ? closest : null;
}

/**
 * Test a finite movable AABB against one signed convex query volume.
 * Touching the accepted half-space counts as an intersection.
 * @param {object} volume - Validated snapshot of planes and outside sign.
 * @param {THREE.Box3} box - World-space movable or direct SceneNode bounds.
 * @returns {boolean} Whether the bounds hit every plane in the volume.
 * @internal
 */
function volumeBox(volume, box) {
  if (box.isEmpty()) return false;
  const center = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  return volume.planes.every(plane => {
    const distance = plane.distanceToPoint(center), extent = Math.abs(plane.normal.x) * half.x + Math.abs(plane.normal.y) * half.y + Math.abs(plane.normal.z) * half.z;
    return (volume.outside ?? 'negative') === 'negative' ? distance >= -extent : distance <= extent;
  });
}

/**
 * Return the exact geometric result for one eligible region/ray candidate.
 * @param {object} record - Owned bound record.
 * @param {object} query - Validated ray, box, sphere or volume query.
 * @param {boolean} sphereBoxes - Test the sphere against a movable AABB.
 * @param {object} [volume] - The first selected native octree volume, when known.
 * @returns {object|null} Native query result including ray distance when needed.
 * @internal
 */
function regionHit(record, query, sphereBoxes, volume) {
  if (query.type === 'ray') {
    const distance = rayBox(query.ray, record.box);
    return distance === null ? null : { ...record, distance };
  }
  if (query.type === 'box') return record.box.intersectsBox(query.box) ? record : null;
  if (query.type === 'sphere') {
    const hit = sphereBoxes ? query.sphere.intersectsBox(record.box) : record.sphere.intersectsSphere(query.sphere);
    return hit ? record : null;
  }
  return (volume ? volumeBox(volume, record.box) : query.volumes.some(value => volumeBox(value, record.box))) ? record : null;
}

/**
 * Retain direct SceneNode and Entity-child identities for octree and
 * portal managers. Source SceneNode boxes include direct movables even if their
 * query masks exclude them. Bone-mounted movables are visited through the
 * containing Entity instead of occupying independent octree cells.
 * @param {object[]} bounds - All current movable bounds in graph order.
 * @param {Map<THREE.Object3D, THREE.Object3D>} attachments - Bone ownership.
 * @param {boolean} nodeBounds - Whether to collect SceneNode AABBs.
 * @returns {{byOwner: Map, nodes: Map}} Attachment sets and node envelopes.
 * @internal
 */
function sceneQueryOwners(bounds, attachments, nodeBounds) {
  const byOwner = new Map(), nodes = new Map();
  for (const record of bounds) {
    const owner = attachments.get(record.object);
    if (owner) {
      if (!byOwner.has(owner)) byOwner.set(owner, []);
      byOwner.get(owner).push(record);
      continue;
    }
    if (nodeBounds) {
      const node = record.object.parent ?? record.object;
      if (!nodes.has(node)) nodes.set(node, new THREE.Box3());
      nodes.get(node).union(record.box);
    }
  }
  return { byOwner, nodes };
}

/**
 * Evaluate the shared query families of the octree and PCZ managers.
 * Direct region/ray results require both filters. A hit Entity can publish its
 * directly attached movables using only their query bits. Its box query
 * publishes them without another geometry test. The volume list consumes a
 * SceneNode at its first matching volume, regardless of filter results.
 * Intersection samples all outer movables, applying filters only to the
 * direct inner candidate and the child's query mask. Source visitation marks
 * pairs even if the inner candidate was filtered. The bridge deduplicates
 * reported pairs and uses graph order for outer candidates by default.
 * PCZ traversal additionally clips searches by enclosure and portal before
 * the first accepted volume or the directed pair visitation decision.
 * @param {THREE.Scene} root - Owning scene.
 * @param {object[]} bounds - Current movable records before filters.
 * @param {object[]} direct - Eligible direct records after broad phase.
 * @param {Map<THREE.Object3D, THREE.Object3D>} attachments - Bone ownership.
 * @param {object} query - Validated public shape.
 * @param {number} mask - Unsigned source query mask.
 * @param {string} [start] - PCZ start zone for non-intersection queries.
 * @param {boolean} [ordered=false] - Use the OGRE factory and child map order.
 * @returns {object[]} Independent bounded results in traversal order.
 * @internal
 */
function executeNodeQuery(root, bounds, direct, attachments, query, mask, start, ordered = false) {
  const portals = portalConfiguration(root);
  const search = portals && portalQuery(portals, root,
    query.type === 'intersection' ? bounds.filter(record => !attachments.has(record.object)) : direct,
    query, start, (box, shape) => regionHit({ box }, shape, true));
  const { byOwner, nodes } = sceneQueryOwners(bounds, attachments, query.type === 'volumes');
  if (ordered) for (const [owner, children] of byOwner) byOwner.set(owner, registryOrder(children, true));
  const results = [];
  if (query.type === 'intersection') {
    const seen = new Map(), order = new Map(bounds.map((record, index) => [record, index]));
    const add = (first, second) => {
      if (first === second || seen.get(first)?.has(second) || seen.get(second)?.has(first)) return;
      if (!seen.has(first)) seen.set(first, new Set());
      seen.get(first).add(second);
      results.push({ first, second });
    };
    const visited = new Map();
    for (const [index, first] of bounds.entries()) {
      if (first.box.isEmpty()) continue;
      let owner = first.object;
      while (attachments.has(owner)) owner = attachments.get(owner);
      const accepts = search?.({ type: 'box', box: first.box }, owner);
      // A reverse path may be the only route between two homes. Retain
      // the zone predicate instead of a quadratic set of candidate pairs.
      if (accepts) visited.set(first, accepts);
      const attached = attachments.has(first.object);
      for (const second of direct) {
        // Intersecting direct AABBs also intersect both owning node AABBs.
        // The earlier direction has already been visited even if filtered.
        if (first === second || !first.box.intersectsBox(second.box)) continue;
        if (accepts ? !accepts(second.object) || (!attached && visited.get(second)?.(first.object))
          : !attached && order.get(second) < index) continue;
        add(first, second);
        for (const child of byOwner.get(second.object) ?? []) {
          if ((child.queryFlags & mask) !== 0 && first.box.intersectsBox(child.box)) add(first, child);
        }
      }
    }
    return results;
  }
  const selectedVolumes = new Map();
  const allowed = query.type === 'volumes' ? undefined : search?.(query);
  const volumes = query.type === 'volumes' && search
    ? query.volumes.map(volume => search({ type: 'volumes', volumes: [volume] })) : undefined;
  for (const record of direct) {
    if (allowed && !allowed(record.object)) continue;
    let volume;
    if (query.type === 'volumes') {
      const node = record.object.parent ?? record.object;
      // A factory can split siblings across different home zones. In that
      // case each owner also needs a matching zone for the chosen volume.
      const key = volumes ? record.object : node;
      if (!selectedVolumes.has(key)) selectedVolumes.set(key, query.volumes.find((value, i) =>
        (!volumes || volumes[i](record.object)) && volumeBox(value, nodes.get(node))));
      volume = selectedVolumes.get(key);
      if (!volume) continue;
    }
    const hit = regionHit(record, query, true, volume);
    if (!hit) continue;
    results.push(hit);
    for (const child of byOwner.get(record.object) ?? []) {
      if ((child.queryFlags & mask) === 0) continue;
      const attached = query.type === 'box' ? child : regionHit(child, query, true, volume);
      if (attached) results.push(attached);
    }
  }
  return results;
}

/**
 * Execute generic OGRE query families using XML masks and movable bounds.
 * Ray/box/intersection/plane volumes use AABBs; sphere uses movable spheres,
 * intentionally allowing broad-phase false positives rather than triangle tests.
 * OctreeSceneManager, TerrainSceneManager and registered PCZ use the sphere/AABB
 * predicate. Category/custom managers retain the generic bridge policy.
 * Generic intersection pairs require both members to pass masks/types.
 * Exact octree and configured PCZ managers use inner-member filters and apply
 * parent Entity eligibility to bone-mounted movables. They consume the first
 * matching volume per SceneNode, while other managers OR the volumes.
 * All planes within a volume are ANDed, with source default outside=negative.
 * A movable is returned once even if several volumes hit. Boundaries are inclusive.
 * All inputs and candidate bounds validate before returning results. PCZ
 * enclosure and zone callbacks are synchronous. Tracked memberships advance
 * on zoned and intersection queries. No renderer is required.
 * Registered spatial scenes use a conservative live broad phase before these
 * exact source predicates; generic graph queries keep the ordinary scan.
 * The ray-only worldFragments option includes a TerrainSceneManager surface
 * hit independently of movable masks/types. The hit precedes movable results
 * in unsorted queries and participates in the same parameter-based sort/limit.
 * BspSceneManager ray and intersection queries traverse its decoded level.
 * Ray fragments can be a point (true) or a planeBoundedRegion; intersection
 * queries optionally return planeBoundedRegion fragments for movable/brush hits.
 * The query shape is snapshotted before custom selector callbacks. Their copied
 * request, or later caller edits, cannot change this invocation's final predicate.
 * Imported operation ownership remains active through bounds and selector work:
 * unload inside a callback rejects, and disposed imported graphs cannot be queried.
 * @param {THREE.Object3D} root - Current graph query scope.
 * @param {object} query - type ray/box/sphere/volumes/intersection and matching
 * ray: THREE.Ray, box: THREE.Box3, sphere: THREE.Sphere, or volumes: array of
 * {planes: THREE.Plane[], outside?: 'negative'|'positive'}.
 * @param {object} [options={}] - queryMask unsigned32 (default all), types named
 * movable filter (default entity, empty selects none), queryTypeMask unsigned32
 * factory bits (OgreQueryType). An explicit queryTypeMask searches all named
 * kinds unless types further restricts them. Both filters apply to direct
 * candidates, before the specialized attachment rules. registryOrder=true
 * selects OGRE factory/name ordering before masks and pair visitation.
 * Anonymous and native slots remain stable. sortByDistance boolean
 * (ray only, default false), maxResults nonnegative integer or Infinity, and
 * worldFragments false, true or 'planeBoundedRegion' (default false). The
 * string is supported by BSP ray/intersection queries. true on a BSP
 * intersection selects the same planes. Terrain only supports true for rays.
 * PCZ managers accept excludeNode (an Object3D in this graph) to omit a
 * single node's direct movables and their attachments. Its child nodes remain
 * eligible. Both excludeNode and startZone apply to ray, box, sphere and volume
 * queries. Omission searches all zones. Intersections start at each home.
 * @returns {object[]} Owned bound records, ray hits with distance, or intersection
 * pairs. A world ray hit has object, type 'terrain', distance and fragment of
 * type 'singleIntersection' with an independent world-space THREE.Vector3 point,
 * or 'planeBoundedRegion' with outward world planes. A BSP movable/brush
 * intersection has first and fragment fields.
 * @throws {OgreMaxError} E_FORMAT/E_RANGE for malformed arguments/bounds,
 * E_UNSUPPORTED for unknown query types or a manager without world fragments,
 * and E_ADAPTER if the selected terrain has no decoded heightfield.
 * E_RUNTIME rejects disposed imported graphs or unload during query callbacks.
 */
export function queryOgreScene(root, query, options = {}) {
  return withResourceLifecycle(root, () => executeSceneQuery(root, query, options));
}

/**
 * Validate and execute one query under the public operation-liveness scope.
 * Selector callbacks receive copies and cannot rewrite the final shape by
 * mutating their request or the caller's original object through a closure.
 * Sparse type filters reject rather than silently selecting no movable records.
 * @param {THREE.Object3D} root - Current graph scope.
 * @param {object} query - Public query descriptor, never mutated here.
 * @param {object} options - Public mask/type/order/limit settings.
 * @returns {object[]} Current independent records or intersection pairs.
 * @throws {OgreMaxError} Invalid input, source bounds or selector output.
 * @internal
 */
function executeSceneQuery(root, query, options) {
  check(query && ['ray', 'box', 'sphere', 'volumes', 'intersection'].includes(query.type), 'Unknown scene query', 'E_UNSUPPORTED');
  check(options && typeof options === 'object' && !Array.isArray(options), 'Expected scene query options');
  const shapeFields = { ray: 'ray', box: 'box', sphere: 'sphere', volumes: 'volumes' };
  check(Object.keys(query).every(name => name === 'type' || name === shapeFields[query.type]), 'Unknown scene query field', 'E_UNSUPPORTED');
  const portals = portalConfiguration(root);
  const start = Object.hasOwn(options, 'startZone') ? options.startZone : undefined;
  const exclude = Object.hasOwn(options, 'excludeNode') ? options.excludeNode : undefined;
  check(Object.keys(options).every(name => ['queryMask', 'queryTypeMask', 'registryOrder', 'types', 'maxResults', 'sortByDistance', 'worldFragments'].includes(name)
    || (['startZone', 'excludeNode'].includes(name) && portals && query.type !== 'intersection')), 'Unknown scene query option', 'E_UNSUPPORTED');
  if (exclude !== undefined) {
    check(exclude instanceof THREE.Object3D, 'Invalid PCZ exclusion node', 'E_RANGE');
    let ancestor = exclude;
    while (ancestor && ancestor !== root) ancestor = ancestor.parent;
    check(ancestor === root, 'PCZ exclusion node belongs to a different graph', 'E_RANGE');
  }
  const { queryMask: mask = 0xffffffff, registryOrder: ordered = false, queryTypeMask, types = queryTypeMask === undefined ? defaultKinds : kinds,
    maxResults: maximum = Infinity,
    sortByDistance: sort = false, worldFragments = false } = options;
  check(typeof ordered === 'boolean', 'Invalid query registry ordering');
  check(maskValue(mask), 'Invalid scene query mask', 'E_RANGE');
  check(queryTypeMask === undefined || maskValue(queryTypeMask), 'Invalid scene query type mask', 'E_RANGE');
  check(Array.isArray(types) && Array.from(types).every(type => kinds.includes(type)), 'Invalid scene query types', 'E_UNSUPPORTED');
  check(maximum === Infinity || (Number.isSafeInteger(maximum) && maximum >= 0), 'Invalid scene query limit', 'E_RANGE');
  check(typeof sort === 'boolean' && (!sort || query.type === 'ray'), 'Distance sorting requires a ray query');
  const bsp = hasBspWorld(root), bspTraversal = bsp && ['ray', 'intersection'].includes(query.type);
  check((typeof worldFragments === 'boolean' && (!worldFragments || query.type === 'ray' || bspTraversal))
    || (worldFragments === 'planeBoundedRegion' && bspTraversal), 'Unsupported world fragment selection');
  if (query.type === 'ray') check(query.ray instanceof THREE.Ray, 'Expected a Ray');
  if (query.type === 'ray') check(finiteVector(query.ray.origin) && finiteVector(query.ray.direction) && query.ray.direction.lengthSq() > 0, 'Invalid scene query ray');
  if (query.type === 'box') check(query.box?.isBox3 && (query.box.isEmpty() || (finiteVector(query.box.min) && finiteVector(query.box.max))), 'Expected a finite/empty Box3');
  if (query.type === 'sphere') check(query.sphere?.isSphere && finiteVector(query.sphere.center) && Number.isFinite(query.sphere.radius) && query.sphere.radius >= 0, 'Expected a finite nonnegative Sphere');
  if (query.type === 'volumes') {
    check(Array.isArray(query.volumes), 'Expected plane volume list');
    for (const volume of query.volumes) {
      check(volume && Array.isArray(volume.planes) && ['negative', 'positive'].includes(volume.outside ?? 'negative'), 'Invalid plane query volume');
      for (const plane of volume.planes) check(plane?.isPlane && finiteVector(plane.normal) && plane.normal.lengthSq() > 0 && Number.isFinite(plane.constant), 'Invalid query volume plane');
    }
  }
  query = snapshotSceneQuery(query);
  const fragment = worldFragments && !bspTraversal ? queryTerrainWorldFragment(root, query.ray) : null;
  const sphereBoxes = spatialSphereUsesBox(root);
  const attachments = (sphereBoxes || portals) ? new Map() : undefined;
  const collected = collectQueryBounds(root, false, bspTraversal, attachments);
  const bounds = ordered ? registryOrder(collected) : collected;
  const candidates = spatialCandidates(root, bounds.filter(record => (!exclude || record.object.parent !== exclude) && !attachments?.has(record.object)
    && (record.queryFlags & mask) !== 0 && types.includes(record.type)
    && (queryTypeMask === undefined || (record.typeFlags & queryTypeMask) !== 0)), query);
  let results;
  if (attachments) results = executeNodeQuery(root, bounds, candidates, attachments, query, mask, start, ordered);
  else if (bspTraversal) results = queryBspWorld(root, query, candidates, worldFragments, rayBox);
  else if (query.type === 'intersection') {
    results = [];
    for (let first = 0; first < candidates.length; first++) for (let second = first + 1; second < candidates.length; second++) {
      if (candidates[first].box.intersectsBox(candidates[second].box)) results.push({ first: candidates[first], second: candidates[second] });
    }
  } else results = candidates.map(record => regionHit(record, query, false)).filter(Boolean);
  if (fragment) results.unshift(fragment);
  if (sort) results.sort((a, b) => a.distance - b.distance);
  return results.slice(0, maximum);
}

/**
 * Copy the already validated public shape before invoking a spatial selector.
 * Native copies preserve signed coordinates, empty boxes, nonunit ray direction
 * and plane orientation without normalizing or changing caller input. Plane
 * volumes keep their independent outside convention and source array ordering.
 * The snapshot stays private; spatialCandidates supplies a second callback copy.
 * @param {object} query - Validated ray/box/sphere/volumes/intersection descriptor.
 * @returns {object} Independent native shape for this invocation's predicates.
 * @internal
 */
function snapshotSceneQuery(query) {
  const result = { type: query.type };
  if (query.type === 'ray') result.ray = new THREE.Ray().copy(query.ray);
  else if (query.type === 'box') result.box = new THREE.Box3().copy(query.box);
  else if (query.type === 'sphere') result.sphere = new THREE.Sphere().copy(query.sphere);
  else if (query.type === 'volumes') result.volumes = query.volumes.map(volume => ({
    outside: volume.outside ?? 'negative', planes: volume.planes.map(plane => new THREE.Plane().copy(plane))
  }));
  return result;
}

/**
 * Inspect the most recent accepted endpoints of one tracked portal. The
 * returned record is detached. An antiportal has no destination. No provider
 * is invoked. Removed IDs stop resolving after the next successful selection.
 * @param {THREE.Scene} scene - Owner of the PCZ scene manager.
 * @param {string|number} id - Explicit portal ID or unnamed provider slot.
 * @returns {{from:string,to:(string|undefined),enabled:boolean,anti:boolean}|undefined}
 * Current connection or undefined when tracking is off or this ID is absent.
 * @throws {OgreMaxError} E_RUNTIME after the scene has been unloaded.
 */
export function getOgrePortalConnection(scene, id) {
  return withResourceLifecycle(scene, () => {
    const link = portalConfiguration(scene)?.transfers?.get(id)?.link;
    if (link) return { from: link.from, to: link.to, enabled: link.enabled, anti: link.anti };
  });
}

/**
 * Read the last accepted zone assignment without invoking the factory or
 * advancing movement. A managed view, zoned query or intersection query
 * must first observe the object with portalZones.trackMotion enabled.
 * For a camera or filtered light only the home zone is returned.
 * @param {THREE.Scene} scene - Imported scene that owns the PCZ manager.
 * @param {THREE.Object3D} object - Camera, light or movable owner.
 * @returns {string[]|undefined} Detached home-first zone list, or undefined
 *   when tracking is disabled or this object has no recorded assignment.
 * @throws {OgreMaxError} If the scene lifecycle disallows access.
 */
export function getOgreZoneMembership(scene, object) {
  return withResourceLifecycle(scene, () => {
    const state = portalConfiguration(scene)?.history?.get(object);
    return state && Array.from(state.zones);
  });
}

/**
 * Find the smallest PCZ enclosure containing a point in Three.js world units.
 * Includes boundary points, resolves equal volumes by OGRE name order and
 * falls back to defaultZone. A dynamic provider receives no camera. No
 * portal traversal, membership callback or motion history update occurs.
 * @param {THREE.Scene} scene - Scene with a registered portalZones factory.
 * @param {THREE.Vector3} point - Finite world point, never modified.
 * @returns {string} Containing zone or the configured default.
 * @throws {OgreMaxError} E_UNSUPPORTED without PCZ, E_RANGE for invalid points,
 * E_FACTORY for invalid provider output or E_RUNTIME after disposal.
 */
export function findOgreZoneForPoint(scene, point) {
  return withResourceLifecycle(scene, () => {
    const config = portalConfiguration(scene);
    check(config, 'Point zone lookup requires portalZones', 'E_UNSUPPORTED');
    check(finiteVector(point), 'Invalid PCZ world position', 'E_RANGE');
    const world = point.clone();
    scene.updateWorldMatrix(true, true);
    return portalZoneAt(config, scene, world);
  });
}
