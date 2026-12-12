import * as THREE from 'three';
import { assertResourceAlive } from './resource-lifecycle.js';
import { check } from './xml.js';

const batches = new WeakMap();

/**
 * Return the live controller for one explicit OGRE 1.7 batch instance.
 * The manager is the named instancedGeometry Group in a loaded scene. Its
 * source placements affect every copy. Edit the returned Object3D's position,
 * quaternion, scale or visibility to control just this copy. The controller
 * owns the render levels and is also the object in scene query results.
 * Lookup uses creation order and ignores display names and child reordering.
 * @param {THREE.Group} manager - Original XML instancedGeometry group.
 * @param {number} [index=0] - Initial batch zero or one-based additional copy.
 * @returns {THREE.Object3D|undefined} Borrowed object, absent for grid mode,
 * empty managers, detached copies or indices beyond the XML batchCount.
 * @throws {OgreMaxError} E_FORMAT for a different object type, E_RANGE for
 * noninteger or out-of-domain indices, E_RUNTIME after the scene is disposed.
 */
export function getOgreBatchInstance(manager, index = 0) {
  check(manager?.isGroup && manager.userData.ogre?.tag === 'instancedGeometry', 'Expected an XML instancedGeometry manager');
  assertResourceAlive(manager);
  check(Number.isInteger(index) && index >= 0 && index < 65536, 'Invalid batch instance index', 'E_RANGE');
  const owner = batches.get(manager)?.[index];
  return owner?.parent === manager ? owner : undefined;
}

const cells = new WeakMap(), drawOwners = new WeakMap(), managers = new WeakSet();

/**
 * Bind a resolved XML cell to its stable query identity. Ordinary draws stay
 * under their source transforms so application matrix edits remain effective.
 * A region LOD already has a common ancestor and needs no additional group.
 * Private member arrays never enter serializable Three.js userData.
 * @param {THREE.Group} root - Named XML geometry manager.
 * @param {string} key - Signed x:y:z cell key or decimal batch index.
 * @param {object} region - Manager-local centre and full-detail box.
 * @param {THREE.Object3D[]} sources - Unmerged placements for live bounds.
 * @param {THREE.Object3D[]} draws - Final primary surfaces for view filtering.
 * @param {THREE.LOD} [controller] - Existing region-level detail controller.
 * @returns {void}
 * @internal
 */
export function bindBatchCell(root, key, region, sources, draws, controller) {
  const tag = root.userData.ogre?.tag;
  if (tag !== 'staticGeometry' && tag !== 'instancedGeometry') return;
  const owner = controller ?? new THREE.Group();
  if (!controller) {
    owner.name = root.name + ':region:' + key;
    owner.position.copy(region.centre);
    root.add(owner);
  }
  if (region.index !== undefined) {
    if (!batches.has(root)) batches.set(root, []);
    batches.get(root)[region.index] = owner;
    owner.userData.ogreBatchInstance = region.index;
  }
  owner.userData.ogreBatchRegion = key;
  managers.add(root);
  cells.set(owner, { root, sources, draws, centre: region.centre, bounds: region.bounds,
    moving: tag === 'instancedGeometry' });
  for (const draw of draws) drawOwners.set(draw, owner);
}

/**
 * Identify temporary XML entities and native bucket draws already represented
 * by an explicit cell. Standalone queries rooted inside a source remain valid.
 * @param {THREE.Object3D} object - Current graph item.
 * @returns {boolean} Whether to skip this subtree during manager enumeration.
 * @internal
 */
export function batchImplementation(object) {
  return managers.has(object.parent) && (object.userData.ogreBatchMember || drawOwners.has(object));
}

/**
 * Resolve a native bucket to its query owner for stencil extrusion.
 * @param {THREE.Object3D} draw - Native primary draw.
 * @returns {THREE.Object3D|undefined} Ordinary cell group, if any.
 * @internal
 */
export function batchOwner(draw) { return drawOwners.get(draw); }

/**
 * Expand hidden manager records to the visible primary draws they control.
 * LOD controllers hide all levels directly. Never restore an already hidden
 * draw as visible when the view ends.
 * @param {THREE.Object3D[]} hidden - BSP or PCZ visibility decisions.
 * @returns {THREE.Object3D[]} Unique visible targets.
 * @internal
 */
export function batchVisibilityTargets(hidden) {
  const targets = new Set(hidden);
  for (const owner of hidden) {
    for (const draw of cells.get(owner)?.draws ?? []) if (draw.visible) targets.add(draw);
  }
  return Array.from(targets);
}

/**
 * Compose a placement in a manager or detail stage without inverting
 * world matrices. This retains local coordinates below a zero scale or
 * a large translated batch, even when world-space subtraction loses bits.
 * Detached sources have no relative placement in this batch.
 * @param {THREE.Object3D} root - Manager or detail stage.
 * @param {THREE.Object3D} source - Current source with updated matrices.
 * @returns {THREE.Matrix4|undefined} Owned transform if still attached.
 * @internal
 */
export function batchFrame(root, source) {
  const frame = new THREE.Matrix4();
  let parent = source;
  while (parent && parent !== root) { frame.premultiply(parent.matrix); parent = parent.parent; }
  return parent ? frame : undefined;
}

/**
 * Measure full-detail placements relative to the original cell centre.
 * The current source matrices remain authoritative before the next render,
 * including invisible members and repeated instances. A collapsed manager
 * scale cannot be inverted, so compose the descendant path in local space.
 * @param {THREE.Object3D} owner - Potential region owner.
 * @returns {{box:THREE.Box3,radius:number}|undefined} Detached cell-local bounds.
 * @throws {OgreMaxError} E_RANGE for bad capacity, placement or vertex data.
 * @internal
 */
export function batchCellBounds(owner) {
  const cell = cells.get(owner);
  if (!cell) return;
  const { root, centre, sources, moving, bounds } = cell;
  const box = moving ? new THREE.Box3() : bounds.clone();
  if (moving) {
    const point = new THREE.Vector3(), matrix = new THREE.Matrix4();
    for (const source of sources) {
      const frame = batchFrame(root, source);
      if (!frame) continue;
      const count = source.isInstancedMesh ? source.count : 1;
      check(Number.isSafeInteger(count) && count >= 0 && (!source.isInstancedMesh || count <= source.instanceMatrix.count),
        'Invalid region instance count', 'E_RANGE');
      const positions = source.geometry?.getAttribute('position');
      check(positions?.itemSize === 3 && positions.count > 0, 'Invalid region positions', 'E_RANGE');
      for (let index = 0; index < count; index++) {
        if (source.isInstancedMesh) { source.getMatrixAt(index, matrix); matrix.premultiply(frame); }
        else matrix.copy(frame);
        check(matrix.elements.every(value => Number.isFinite(Math.fround(value))), 'Invalid region transform', 'E_RANGE');
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
          box.expandByPoint(point);
        }
      }
    }
  }
  if (box.isEmpty()) return { box, radius: 0 };
  box.translate(centre.clone().negate());
  const radius = Math.hypot(...['x', 'y', 'z'].map(axis => Math.max(Math.abs(box.min[axis]), Math.abs(box.max[axis]))));
  check(Number.isFinite(Math.fround(radius)), 'Invalid region bounds', 'E_RANGE');
  return { box, radius };
}
