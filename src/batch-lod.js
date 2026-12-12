import { batchFrame, bindBatchCell } from './batch-bounds.js';
import * as THREE from 'three';
import { check, cloneXMLData } from './xml.js';
import { readBatchRegionValues } from './batch-region.js';
import { meshBatchLODLevels } from './mesh-lod.js';
import { DistanceLOD } from './distance-lod.js';
import { PixelLOD } from './pixel-lod.js';
import { shareDrawableSkin } from './drawable-skin.js';
import { registerVertexMirror } from './vertex-state.js';
import { withResourceLifecycle } from './resource-lifecycle.js';

/**
 * @typedef {object} BatchLODResult
 * @property {Function|null} update Live instance refresh; static snapshots need none.
 * @internal
 */

/**
 * Enumerate primary surfaces only, excluding secondary passes and bone objects.
 * @param {THREE.Object3D} root - One original mesh detail level.
 * @returns {THREE.Object3D[]} Ordered primary surfaces.
 * @internal
 */
function surfaces(root) {
  const result = [];
  root.traverse(object => {
    if (object.geometry && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay) result.push(object);
  });
  return result;
}

/**
 * Build explicit XML geometry-manager LODs by region, never by flattening all
 * source levels into simultaneously visible draws. OGRE combines thresholds by
 * ordinal maximum, requires one strategy per region and repeats a member's last
 * available geometry. Manual mesh LODs contribute their highest detail only.
 * Base positions select regions/bounds; generated face lists cannot move cells.
 * Each detail bucket uses the existing static/instance builder and material
 * partitions. Source bones and vertex state stay original; animated stand-ins
 * share the original skin frame and morph arrays. Native Three.js LOD selection
 * and controller snapshots also apply to RTT/stencil views and raycasting.
 * @param {Element} node - Explicit staticGeometry/instancedGeometry XML.
 * @param {THREE.Group} root - Resolved manager graph with original mesh resources.
 * @param {object} context - Operation resource/teardown ledger.
 * @param {Function} build - Existing nonrecursive geometry-bucket builder.
 * @param {Function} coordinate - Source ten-bit axis region selector.
 * @param {number} [copies] - Total OGRE 1.7 instanced batches, including
 * the first. Each receives all members and an independent origin-centred
 * controller, including single-level managers. Omission selects grid cells.
 * @returns {BatchLODResult|undefined} Assembled manager, or no XML LOD.
 * @throws {*} Invalid region strategy, source level shape, transform or build.
 * @internal
 */
export function buildBatchLODs(node, root, context, build, coordinate, copies) {
  const resources = [];
  root.traverse(object => {
    if (!object.isLOD || !meshBatchLODLevels(object)) return;
    for (let parent = object.parent; parent && parent !== root; parent = parent.parent) if (meshBatchLODLevels(parent)) return;
    resources.push(object);
  });
  if (!resources.length && copies === undefined) return;
  root.updateWorldMatrix(true, true);
  const members = [], consumed = new Set();
  for (const resource of resources) {
    const levels = meshBatchLODLevels(resource).map(level => ({ distance: level.distance, objects: surfaces(level.object) }));
    const base = levels[0].objects;
    check(levels.every(level => level.objects.length === base.length), 'Batch LOD submesh counts differ', 'E_RUNTIME');
    for (let i = 0; i < base.length; i++) members.push({ base: base[i], resource,
      strategy: resource.userData.ogreLodStrategy, levels: levels.map(level => ({ distance: level.distance, object: level.objects[i] })) });
    resource.traverse(object => consumed.add(object));
  }
  for (const object of surfaces(root)) if (!consumed.has(object)) members.push({ base: object,
    strategy: 'distance_sphere', levels: [{ distance: 0, object }] });
  const { origin, dimensions } = readBatchRegionValues(node);
  const regions = new Map(), vertex = new THREE.Vector3();
  for (const member of members) {
    const transform = batchFrame(root, member.base), bounds = new THREE.Box3();
    const position = member.base.geometry.attributes.position;
    check(position?.count > 0, 'Batch member has no positions');
    for (let i = 0; i < position.count; i++) bounds.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(transform));
    const cell = copies === undefined && ['x', 'y', 'z'].map(axis => coordinate(bounds.min[axis], bounds.max[axis], origin[axis], dimensions[axis]));
    const key = cell ? cell.join(':') : '0';
    let region = regions.get(key);
    if (!region) {
      region = { key, strategy: member.strategy, members: [], bounds: new THREE.Box3(),
        centre: !cell ? new THREE.Vector3() : new THREE.Vector3(...cell.map((value, i) => origin.getComponent(i) + (value + .5) * dimensions.getComponent(i))) };
      regions.set(key, region);
    }
    check(region.strategy === member.strategy, 'Batch region LOD strategies differ', 'E_FORMAT');
    region.members.push(member); region.bounds.union(bounds);
  }
  // The XML reader builds once, then calls addBatchInstance for each
  // additional copy. Share source descriptors, never camera selection state.
  if (copies !== undefined && regions.size) {
    const initial = regions.get('0');
    for (let index = 0; index < copies; index++) {
      const key = String(index);
      regions.set(key, { ...initial, index, key });
    }
  }
  const updates = [], proxies = [], controllers = [];
  const snapshots = copies === undefined ? undefined : new WeakMap();
  root.userData.ogreRegion = { origin: origin.toArray(), dimensions: dimensions.toArray() };
  root.userData.ogreBatchRegions = {};
  for (const region of regions.values()) {
    const pixel = ['pixel_count', 'screen_ratio_pixel_count'].includes(region.strategy);
    const controller = pixel ? new PixelLOD() : new DistanceLOD();
    controller.name = region.index === undefined ? `${root.name}:lod:${region.key}` : `${root.name}:${region.key}`;
    controller.position.copy(region.centre);
    const min = region.bounds.min.clone().sub(region.centre), max = region.bounds.max.clone().sub(region.centre);
    const radius = new THREE.Vector3(...['x', 'y', 'z'].map(axis => Math.max(Math.abs(min[axis]), Math.abs(max[axis])))).length();
    controller.userData = { ogreBatchLOD: true, ogreLodStrategy: region.strategy, ogreLodRadius: radius,
      ogreLodBounds: { min: min.toArray(), max: max.toArray() } };
    root.userData.ogreBatchRegions[region.key] = { centre: region.centre.toArray(), radius };
    const count = Math.max(...region.members.map(member => member.levels.length));
    for (let ordinal = 0; ordinal < count; ordinal++) {
      const stage = new THREE.Group(); stage.name = `${controller.name}:${ordinal}`; root.add(stage);
      context.retain(stage);
      const firstProxy = proxies.length;
      let threshold = 0;
      for (const member of region.members) {
        const level = member.levels[Math.min(ordinal, member.levels.length - 1)], source = level.object;
        if (ordinal < member.levels.length && ordinal > 0) threshold = Math.max(threshold, pixel ? 1 / level.distance : level.distance);
        const view = Object.create(source); view.userData = {};
        const copy = source.clone.call(view, false);
        check(copy?.isObject3D && copy !== source && copy.parent === null, 'Batch LOD clone must be independent and unattached', 'E_RUNTIME');
        copy.userData = cloneXMLData(source.userData);
        copy.visible = true; copy.position.set(0, 0, 0); copy.quaternion.identity(); copy.scale.set(1, 1, 1); copy.updateMatrix();
        copy.morphTargetInfluences = source.morphTargetInfluences;
        shareDrawableSkin(copy, source);
        const holder = new THREE.Group(); holder.name = source.name;
        holder.matrixAutoUpdate = false; holder.matrix.copy(batchFrame(root, source)); holder.add(copy); stage.add(holder);
        proxies.push({ holder, source, stage, original: member.base, region, ordinal });
      }
      const update = build(node, stage, context, region.index, snapshots); if (update) updates.push(update);
      // The stage remains in manager-local coordinates after reparenting.
      stage.position.copy(region.centre).negate(); stage.updateMatrix();
      controller.addLevel(stage, ordinal ? (pixel ? 1 / threshold : threshold) : 0);
      for (const proxy of proxies.slice(firstProxy)) proxy.holder.traverse(object => {
        if (object.geometry && object.visible) registerVertexMirror(proxy.original, object, context);
      });
    }
    bindBatchCell(root, region.key, region, region.members.map(member => member.base), [], controller);
    controller.selectLevel(0); root.add(controller); controllers.push({ controller, region, baseRadius: radius }); context.retain(controller);
  }
  for (const resource of resources) { resource.autoUpdate = false; for (const level of resource.levels) level.object.visible = true; }
  for (const object of surfaces(root)) if (consumed.has(object)) object.visible = false;
  for (const member of members) member.base.visible = false;
  context.retain(root);
  const instanced = node.nodeName === 'instancedGeometry';
  let updating = false;
  /**
   * Refresh original placements/holder visibility and every detail bucket.
   * Validate all placement inputs before changing proxy bindings. Geometry bucket
   * publication is per detail-bucket region, not an atomic entire LOD-family/
   * multi-region rollback of callbacks or source hierarchy mutations. Reconcile
   * radii even after postcommit retirement errors, preserving the first failure.
   * @returns {void}
   * @throws {*} Disposed operation, invalid live placement/visibility or bucket failure.
   */
  const update = instanced ? () => withResourceLifecycle(root, () => {
    check(!updating, 'Cannot reenter a batch LOD update', 'E_RUNTIME');
    updating = true;
    try {
      root.updateWorldMatrix(true, true);
      // Preserve source cell ownership while moving instances expand the
      // box used by distance_box. Always restart from the original bounds
      // so returning to the cell retires the previous frame's expansion.
      const boxes = new Map();
      const placements = proxies.map(({ holder, source, region, ordinal }) => {
        const matrix = batchFrame(root, source);
        if (!matrix) return { holder, matrix: holder.matrix, visible: false };
        check(matrix.elements.every(value => Number.isFinite(Math.fround(value))), 'Batch LOD placement overflows Float32', 'E_RANGE');
        let visible = true;
        for (let parent = source.parent; parent && parent !== root; parent = parent.parent) {
          check(typeof parent.visible === 'boolean', 'Invalid batch LOD source visibility', 'E_RUNTIME');
          visible &&= parent.visible;
        }
        if (visible && ordinal === 0 && region.strategy === 'distance_box') {
          if (!boxes.has(region)) boxes.set(region, region.bounds.clone());
          const points = source.geometry.getAttribute('position'), box = boxes.get(region);
          for (let i = 0; i < points.count; i++) {
            vertex.fromBufferAttribute(points, i).applyMatrix4(matrix);
            check(vertex.toArray().every(value => Number.isFinite(Math.fround(value))), 'Batch LOD bounds overflow Float32', 'E_RANGE');
            box.expandByPoint(vertex);
          }
        }
        return { holder, matrix, visible };
      });
      for (const { holder, matrix, visible } of placements) { holder.matrix.copy(matrix); holder.visible = visible; }
      let failure, failed = false;
      try { for (const update of updates) update(); }
      catch (error) { failed = true; failure = error; }
      for (const { controller, region, baseRadius } of controllers) {
        try {
          if (!failed && region.strategy === 'distance_box') {
            const box = (boxes.get(region) ?? region.bounds.clone()).translate(region.centre.clone().negate());
            controller.userData.ogreLodBounds = { min: box.min.toArray(), max: box.max.toArray() };
          }
          let radius = baseRadius;
          for (const level of controller.levels) for (const value of Object.values(level.object.userData.ogreBatchRegions)) radius = Math.max(radius, value.radius);
          root.userData.ogreBatchRegions[region.key].radius = radius; controller.userData.ogreLodRadius = radius;
        } catch (error) { if (!failed) { failed = true; failure = error; } }
      }
      if (failed) throw failure;
    } finally { updating = false; }
  }) : null;
  return { update };
}
