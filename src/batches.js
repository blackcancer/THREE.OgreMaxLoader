import { batchFrame, bindBatchCell } from './batch-bounds.js';
import * as THREE from 'three';
import { attr, bool, check } from './xml.js';
import { renderFlags, renderQueue } from './render-flags.js';
import { mergeStaticGroup } from './static-batch.js';
import { mergeExplicitInstanceRegion } from './instance-manager.js';
import { bakeDrawableDirections } from './pose-normals.js';
import { applyStaticTransform } from './static-transform.js';
import { registerVertexMirror } from './vertex-state.js';
import { shareDrawableSkin } from './drawable-skin.js';
import { buildBatchLODs } from './batch-lod.js';
import { readBatchRegionValues } from './batch-region.js';

/**
 * Pick the OGRE cell with the greatest overlap on one axis. Intersection
 * volume separates into axis overlaps, so each axis can be maximized without
 * enumerating up to 1024³ candidate cells. Ties go to the lower index, as in
 * StaticGeometry::getRegion and InstancedGeometry::getBatchInstance.
 * @param {number} min - Transformed geometry minimum.
 * @param {number} max - Transformed geometry maximum.
 * @param {number} origin - XML region origin component.
 * @param {number} size - XML region dimension component.
 * @returns {number} Signed OGRE cell coordinate.
 * @throws {OgreMaxError} When geometry falls outside OGRE's ten-bit grid.
 */
function regionCoordinate(min, max, origin, size) {
  const first = Math.floor((min - origin) / size);
  const last = Math.floor((max - origin) / size);
  check(Number.isFinite(first) && Number.isFinite(last) && first >= -512 && last <= 511, 'Batch region coordinate exceeds OGRE grid', 'E_RANGE');
  let best = first, bestOverlap = -1;
  for (const candidate of [first, Math.min(first + 1, last), last]) {
    const overlap = min === max ? 1 : Math.max(0, Math.min(max, origin + (candidate + 1) * size) - Math.max(min, origin + candidate * size));
    if (overlap > bestOverlap) { best = candidate; bestOverlap = overlap; }
  }
  return best;
}

/**
 * Finalize an OgreMax static or instanced geometry group after resolving entities.
 * Static vertices are baked in their parent space. Instanced surfaces retain per-instance
 * transforms and expose instanceMatrix for later application updates. Region origin
 * and dimensions select spatial cells. Animated point/line snapshots use the
 * native Mesh vertex evaluator when their primitive class lacks that method;
 * this preserves absolute/relative morph assembly and original vertex IDs.
 * Skinned drawables retain their own evaluator, including bone deformation.
 * Cells use OGRE's ten-bit grid, never an additional object
 * translation. The OgreMax reader explicitly overrides OGRE's constructor
 * default: omitted dimensions are one million units per axis for both managers.
 * Repeated origin/dimensions setters use their final XML value. Each cell
 * retains its combined source-space bounds for distance
 * and whole-region frustum filtering. Compatible static triangle surfaces in
 * one cell and material bucket share a native draw.
 * Explicit managers default to casting shadows and apply that flag to generated
 * drawables. They default to OGRE's main render queue (50). Entity-derived
 * synthetic batches instead keep each source entity's shadow and queue flags.
 * Ordinary entity flags on explicit manager members have no effect; OgreMax
 * only reads their mesh, transform and subentity material overrides.
 * Only instanced managers use batchCount (additional copies after the first).
 * Original XML mesh LODs become region-level camera controllers with ordinal
 * maximum thresholds and repeated last geometry; manual resources contribute
 * highest detail only. Implicit entity batches keep their own LOD boundaries.
 * Static freezing preserves explicitly managed matrices. Fresh geometry enters
 * the operation ledger before snapshot conversion, so late failures drain it once.
 * @param {Element} node - staticGeometry or instancedGeometry definition.
 * @param {THREE.Group} root - Resolved group.
 * @param {object} context - Resource transaction.
 * @param {number} [batchIndex] - Internal OGRE 1.7 level bucket. Presence
 * suppresses further replication and spatial subdivision for that stage.
 * @param {WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>} [snapshots] -
 * Per-manager immutable base mesh snapshots shared by repeated native instances.
 * @returns {function():void|null} Live explicit-instance updater for native placements and merged draws.
 * @throws {OgreMaxError} For invalid region dimensions, out-of-grid geometry or excessive instance counts.
 */
export function buildBatch(node, root, context, batchIndex, snapshots) {
  const instanced = node.nodeName === 'instancedGeometry';
  const explicitManager = root.userData.ogre?.tag !== 'entity';
  const { count: total, dimensions, origin } = readBatchRegionValues(node);
  const count = batchIndex === undefined ? total : 1;
  // Explicit OgreMax managers own the shadow flag. Synthetic groups made from
  // entity/@static or @instanced keep each entity's independent shadow setting.
  let updateInstances = null;
  if (explicitManager) {
    root.castShadow = bool(node, 'castShadows', true, context);
    root.renderOrder = renderQueue(node, 50 * 65536, context);
    const copies = instanced && context.configuration?.instanceBatchMode === 'ogre1.7' ? total : undefined;
    const lod = batchIndex === undefined && buildBatchLODs(node, root, context, buildBatch, regionCoordinate, copies);
    if (lod) return lod.update;
  }
  // The OgreMax reader calls setRegionDimensions/setBatchInstanceDimensions
  // with one-million-unit defaults, overriding OGRE's 1000-unit constructors.
  root.userData.ogreRegion = { origin: origin.toArray(), dimensions: dimensions.toArray() };
  root.updateWorldMatrix(true, true);
  const objects = [], generated = [];
  root.traverse(object => { if (object.geometry && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay) objects.push(object); });
  /**
   * Preserve per-entity flags unless a batch XML attribute explicitly overrides them.
   * @param {THREE.Object3D} original - Source renderable.
   * @param {THREE.Object3D} replacement - Native baked/instanced renderable.
   * @returns {void}
   */
  function inheritFlags(original, replacement) {
    replacement.visible = explicitManager ? true : original.visible;
    replacement.castShadow = explicitManager ? root.castShadow : original.castShadow;
    replacement.receiveShadow = original.receiveShadow;
    replacement.layers.mask = original.layers.mask;
    renderFlags(node, replacement, context, explicitManager ? root.renderOrder : original.renderOrder);
    if (!explicitManager && !node.hasAttribute('queryFlags') && original.userData.ogreQueryFlags !== undefined) {
      replacement.userData.ogreQueryFlags = original.userData.ogreQueryFlags;
    }
    if (!explicitManager && !node.hasAttribute('renderingDistance') && original.userData.ogreRenderingDistance !== undefined) {
      replacement.userData.ogreRenderingDistance = original.userData.ogreRenderingDistance;
    }
  }
  for (const original of objects) {
    const transform = original.matrix.clone();
    let parent = original.parent;
    while (parent !== root && parent.geometry) {
      transform.premultiply(parent.matrix);
      parent = parent.parent;
    }
    if (instanced && (original.isSkinnedMesh || original.morphTargetInfluences?.length)) {
      for (let i = 0; i < count; i++) {
        const copy = original.clone(false);
        copy.morphTargetInfluences = original.morphTargetInfluences;
        shareDrawableSkin(copy, original);
        transform.decompose(copy.position, copy.quaternion, copy.scale);
        inheritFlags(original, copy);
        registerVertexMirror(original, copy, context);
        parent.add(copy); generated.push(copy);
      }
      original.visible = false;
      continue;
    }
    // Geometry with a baked primitive transform stays local. Native mesh
    // instances store placement on the draw and can reuse the same buffers.
    const cache = original.isMesh ? snapshots : undefined;
    let geometry = cache?.get(original.geometry);
    if (!geometry) {
      geometry = original.geometry.clone();
      check(geometry?.isBufferGeometry && geometry !== original.geometry, 'Batch snapshot clone must be independent', 'E_RUNTIME');
      if (context.own) context.own(geometry); else context.allocated?.add(geometry);
      try {
        bakeDrawableDirections(original, geometry);
        if (original.isSkinnedMesh || original.morphTargetInfluences?.length) {
          const position = geometry.attributes.position, vertex = new THREE.Vector3();
          const evaluate = original.getVertexPosition ?? THREE.Mesh.prototype.getVertexPosition;
          for (let i = 0; i < position.count; i++) { evaluate.call(original, i, vertex); position.setXYZ(i, vertex.x, vertex.y, vertex.z); }
          geometry.deleteAttribute('skinIndex'); geometry.deleteAttribute('skinWeight');
        }
        geometry.morphAttributes = {};
        if (!instanced || !original.isMesh) applyStaticTransform(geometry, transform);
      }
      catch (error) {
        try {
          if (context.release) context.release(geometry);
          else { context.allocated?.delete(geometry); geometry.dispose(); }
        } catch { /* Preserve snapshot/transform failure. */ }
        throw error;
      }
      cache?.set(original.geometry, geometry);
    }
    let replacement;
    if (instanced && original.isMesh) {
      replacement = new THREE.InstancedMesh(geometry, original.material, count);
      for (let i = 0; i < count; i++) replacement.setMatrixAt(i, transform);
      replacement.instanceMatrix.needsUpdate = true;
    } else {
      const Constructor = original.isPoints ? THREE.Points : original.isLineSegments ? THREE.LineSegments : original.isLine ? THREE.Line : THREE.Mesh;
      replacement = new Constructor(geometry, original.material);
    }
    replacement.name = original.name;
    replacement.userData = { ...original.userData, ogreBatch: attr(node, 'name') };
    inheritFlags(original, replacement);
    original.visible = false;
    parent.add(replacement); generated.push(replacement);
    if (instanced && !original.isMesh) {
      for (let i = 1; i < count; i++) {
        const copy = replacement.clone(false);
        parent.add(copy); generated.push(copy);
      }
    }
  }
  if (!instanced) root.traverse(object => {
    if (object !== root) { if (object.matrixAutoUpdate) object.updateMatrix(); object.matrixAutoUpdate = false; }
  });
  if (explicitManager) {
    root.updateWorldMatrix(true, true);
    const regions = new Map();
    const vertex = new THREE.Vector3(), instance = new THREE.Matrix4();
    for (const object of generated) {
      const positions = object.geometry.attributes.position;
      check(positions?.count > 0, 'Batch member has no positions');
      const local = batchFrame(root, object);
      if (object.isInstancedMesh) { object.getMatrixAt(0, instance); local.multiply(instance); }
      const bounds = new THREE.Box3().makeEmpty();
      for (let i = 0; i < positions.count; i++) bounds.expandByPoint(vertex.fromBufferAttribute(positions, i).applyMatrix4(local));
      const cell = batchIndex === undefined && ['x', 'y', 'z'].map(axis => regionCoordinate(bounds.min[axis], bounds.max[axis], origin[axis], dimensions[axis]));
      const key = cell ? cell.join(':') : String(batchIndex);
      let region = regions.get(key);
      if (!region) {
        const centre = !cell ? new THREE.Vector3() : new THREE.Vector3(...cell.map((index, axis) => origin.getComponent(axis) + (index + 0.5) * dimensions.getComponent(axis)));
        region = { centre, sources: [], draws: [], bounds: new THREE.Box3().makeEmpty() };
        regions.set(key, region);
      }
      region.bounds.union(bounds); region.sources.push(object);
      object.userData.ogreBatchRegion = key;
    }
    root.userData.ogreBatchRegions = Object.fromEntries(Array.from(regions, ([key, region]) => {
      const { min, max } = region.bounds, centre = region.centre;
      const radius = new THREE.Vector3(...['x', 'y', 'z'].map(axis => Math.max(Math.abs(min[axis] - centre[axis]), Math.abs(max[axis] - centre[axis])))).length();
      return [key, { centre: centre.toArray(), radius }];
    }));
    // Three.js culls each renderable separately. Give every member of a source
    // region the same world-space sphere, expressed in its own local space.
    // InstancedMesh has an object-level sphere; other r160 renderables use the
    // geometry sphere. Geometry was cloned above, so source meshes stay intact.
    const rootScale = root.matrixWorld.getMaxScaleOnAxis();
    for (const object of generated) {
      const region = root.userData.ogreBatchRegions[object.userData.ogreBatchRegion];
      const worldCentre = new THREE.Vector3().fromArray(region.centre).applyMatrix4(root.matrixWorld);
      const localCentre = worldCentre.applyMatrix4(object.matrixWorld.clone().invert());
      const scale = object.matrixWorld.getMaxScaleOnAxis();
      const sphere = new THREE.Sphere(localCentre, region.radius * rootScale / (scale || 1));
      if (object.isInstancedMesh) object.boundingSphere = sphere;
      else object.geometry.boundingSphere = sphere;
    }
    if (instanced) {
      const updates = [];
      for (const key of regions.keys()) {
        const update = mergeExplicitInstanceRegion(root, key, context);
        if (update) updates.push(update);
      }
      if (updates.length) updateInstances = () => { for (const update of updates) update(); };
    } else {
      for (const key of regions.keys()) mergeStaticGroup(root, context, object => object.userData.ogreBatchRegion === key);
      for (const object of root.children) {
        if (object.userData.ogreStaticSources && object.userData.ogreBatchRegion !== undefined) {
          const region = root.userData.ogreBatchRegions[object.userData.ogreBatchRegion];
          object.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(region.centre), region.radius);
        }
      }
    }
    root.traverse(object => {
      const region = regions.get(object.userData.ogreBatchRegion);
      if (region && object.visible && object.geometry && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay) region.draws.push(object);
    });
    for (const [key, region] of regions) bindBatchCell(root, key, region, region.sources, region.draws);
  }
  context.retain(root);
  return updateInstances;
}
