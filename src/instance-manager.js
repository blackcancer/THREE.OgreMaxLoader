import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { check } from './xml.js';
import { customParameterDrawLocal } from './custom-parameters.js';
import { withResourceLifecycle, attemptResourceRestore } from './resource-lifecycle.js';

/**
 * Validate a live instance source before reading matrices or cloning its data.
 * @param {THREE.InstancedMesh} source - Original loader-created instance source.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for invalid count/capacity, attributes,
 * triangle indices or changed partial/grouped draw ranges.
 * @internal
 */
function validateInstanceSource(source) {
  check(Number.isInteger(source.count) && source.count >= 0 && source.instanceMatrix?.itemSize === 16
    && source.count <= source.instanceMatrix.count, 'Invalid live instance count/capacity', 'E_RUNTIME');
  const position = source.geometry?.getAttribute('position');
  check(position?.itemSize === 3 && Number.isInteger(position.count) && Object.values(source.geometry.attributes).every(attribute =>
    !attribute.isInterleavedBufferAttribute && attribute.count === position.count), 'Invalid live instance geometry', 'E_RUNTIME');
  const index = source.geometry.index;
  check(!index || (index.itemSize === 1 && index.count % 3 === 0 && index.array.every(value =>
    Number.isInteger(value) && value >= 0 && value < position.count)), 'Invalid live instance indices', 'E_RUNTIME');
  check(source.geometry.groups.length === 0 && source.geometry.drawRange.start === 0 && source.geometry.drawRange.count === Infinity,
    'Changed instance draw ranges cannot share a draw', 'E_RUNTIME');
}

/**
 * Reject matrices which native Float32 instance attributes cannot represent.
 * @param {THREE.Matrix4} matrix - Combined region-local instance transform.
 * @returns {void}
 * @throws {OgreMaxError} E_RANGE on non-finite/Float32-overflowing transforms.
 * @internal
 */
function validateInstanceMatrix(matrix) {
  check(matrix.elements.every(value => Number.isFinite(Math.fround(value))), 'Instance transform overflows Float32', 'E_RANGE');
}

/**
 * Determine whether two resolved DotScene instances may use the same native draw.
 * A manager references one XML mesh; its submeshes, materials and render states
 * still form distinct draws. Distance-limited objects stay independent so that
 * application distance filtering can cull them separately.
 * @param {THREE.InstancedMesh} left - Existing draw member.
 * @param {THREE.InstancedMesh} right - Candidate draw member.
 * @returns {boolean} Whether their geometry and render state are equivalent.
 */
function compatible(left, right) {
  return left.userData.materialSlot === right.userData.materialSlot &&
    left.material === right.material && left.castShadow === right.castShadow &&
    left.receiveShadow === right.receiveShadow && left.layers.mask === right.layers.mask &&
    left.renderOrder === right.renderOrder && left.frustumCulled === right.frustumCulled &&
    left.userData.ogreQueryFlags === right.userData.ogreQueryFlags &&
    left.userData.ogreRenderingDistance === right.userData.ogreRenderingDistance;
}

/**
 * Build one or more shared Three.js draws for a named DotScene instance manager.
 * Original entity holders remain in the scene for names, user data and animation;
 * only their single-instance renderables are hidden. The returned updater copies
 * each live source world transform into the shared InstancedMesh, compacts hidden
 * entities, and invalidates bounds for correct raycasting after movement.
 * Invoke the updater after animation or visibility changes when inspecting
 * instance matrices outside renderer.render(). A scene onBeforeRender hook also
 * invokes it before Three.js performs frustum and shadow selection.
 * Uniform-mapped custom-parameter libraries stay as source-local native draws,
 * including additional passes and alternate schemes. Instance-local vec4 values
 * cannot share one uniform draw; no per-instance shader interface is invented.
 * @param {THREE.Scene} root - Resolved scene graph.
 * @param {string} name - DotScene manager name.
 * @param {object[]} entities - Entries using this name; each has an XML `node`
 * and a resolved `parent` Three.js Group holding its renderables.
 * @param {object} context - Resource transaction with retain(Object3D).
 * @returns {function():void} Idempotent updater for every merged draw.
 */
export function mergeInstanceManager(root, name, entities, context) {
  const candidates = [];
  for (const entity of entities) entity.parent.traverse(object => {
    // Native resource LODs must retain their own selection/visibility boundary.
    for (let parent = object.parent; parent && parent !== entity.parent; parent = parent.parent) if (parent.isLOD) return;
    if (object.isInstancedMesh && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay && (object.visible || !entity.parent.visible) && object.count === 1 &&
        !Array.isArray(object.material) && !customParameterDrawLocal(object.material) && !(object.userData.ogreRenderingDistance > 0)) candidates.push(object);
  });
  const batches = [];
  for (const object of candidates) {
    let members = batches.find(batch => compatible(batch[0], object));
    if (!members) { members = []; batches.push(members); }
    members.push(object);
  }
  const merged = [];
  for (const members of batches) {
    if (members.length < 2) continue;
    const first = members[0];
    const mesh = new THREE.InstancedMesh(first.geometry, first.material, members.length);
    mesh.name = `instanced:${name}:${first.userData.materialSlot}`;
    mesh.userData = {
      ogreBatch: name,
      materialSlot: first.userData.materialSlot,
      ogreQueryFlags: first.userData.ogreQueryFlags,
      ogreRenderingDistance: first.userData.ogreRenderingDistance,
      ogreInstanceSources: []
    };
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.layers.mask = first.layers.mask;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = false;
    for (const source of members) source.visible = false;
    root.add(mesh);
    context.retain(mesh);
    merged.push({ mesh, members });
  }
  /** Refresh world-space matrices and active instance counts. @returns {void} */
  return function updateInstances() {
    root.updateMatrixWorld(true);
    for (const { mesh, members } of merged) {
      let count = 0;
      const names = [];
      for (const source of members) {
        let active = true, holder = source;
        for (let ancestor = source.parent; ancestor; ancestor = ancestor.parent) {
          if (!ancestor.visible) active = false;
          if (ancestor.userData.ogreDotSceneBatch?.kind === 'instanced') holder = ancestor;
        }
        if (!active) continue;
        const local = new THREE.Matrix4();
        source.getMatrixAt(0, local);
        mesh.setMatrixAt(count, new THREE.Matrix4().multiplyMatrices(source.matrixWorld, local));
        names.push(holder.name);
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.userData.ogreInstanceSources = names;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingBox = null;
      mesh.boundingSphere = null;
    }
  };
}

/**
 * Compare the complete drawable vertex/index data of two explicit manager
 * members. Separate XML mesh loads do not share BufferGeometry identities,
 * even when they reference the same mesh file. An exact comparison avoids
 * instancing unlike shapes under a single Three.js geometry.
 * @param {THREE.BufferGeometry} left - First source geometry.
 * @param {THREE.BufferGeometry} right - Candidate source geometry.
 * @returns {boolean} Whether one native instance geometry can draw both.
 */
function identicalGeometry(left, right) {
  // The bucket has already checked the vertex/index format. Compare payloads
  // only; unlike shapes need one concatenated draw with independent transforms.
  const names = Object.keys(left.attributes);
  for (const name of [...names, ...(left.index ? ['index'] : [])]) {
    const a = name === 'index' ? left.index : left.attributes[name];
    const b = name === 'index' ? right.index : right.attributes[name];
    if (a.array.length !== b.array.length) return false;
    for (let i = 0; i < a.array.length; i++) if (a.array[i] !== b.array[i]) return false;
  }
  return true;
}

/**
 * OGRE GeometryBucket compatibility: one material bucket can contain distinct
 * shapes when the vertex/index formats agree. Three.js mergeGeometries has the
 * same attribute-layout requirements. Partial draw ranges, material groups and
 * interleaved attributes are excluded by the caller.
 * @param {THREE.BufferGeometry} left - Existing bucket layout.
 * @param {THREE.BufferGeometry} right - Candidate layout.
 * @returns {boolean} Whether their triangle data can share one native draw.
 */
function compatibleLayout(left, right) {
  if (Boolean(left.index) !== Boolean(right.index)) return false;
  if (left.index && left.index.array.constructor !== right.index.array.constructor) return false;
  const names = Object.keys(left.attributes);
  if (names.length !== Object.keys(right.attributes).length) return false;
  for (const name of names) {
    const a = left.attributes[name], b = right.attributes[name];
    if (!b || a.itemSize !== b.itemSize || a.normalized !== b.normalized ||
        a.gpuType !== b.gpuType || a.usage !== b.usage ||
        a.array.constructor !== b.array.constructor) return false;
  }
  return true;
}

/**
 * Test explicit manager render-state compatibility without requiring the same
 * submesh ordinal. OGRE keys the inner bucket by material and vertex layout,
 * not by the temporary source Entity's submesh slot.
 * @param {THREE.InstancedMesh} left - Existing member.
 * @param {THREE.InstancedMesh} right - Candidate member.
 * @returns {boolean} Whether their render states may be shared.
 */
function compatibleExplicit(left, right) {
  return left.material === right.material && left.castShadow === right.castShadow &&
    left.receiveShadow === right.receiveShadow && left.layers.mask === right.layers.mask &&
    left.renderOrder === right.renderOrder && left.frustumCulled === right.frustumCulled &&
    left.userData.ogreQueryFlags === right.userData.ogreQueryFlags &&
    left.userData.ogreRenderingDistance === right.userData.ogreRenderingDistance;
}

/**
 * Build a single draw for unlike shapes in one OGRE geometry bucket. The XML
 * manager's duplicate instances and any later source matrix edits are baked
 * into one dynamic BufferGeometry. An unchanged source snapshot costs no GPU
 * reallocation. This keeps the independent transforms that a fixed merged
 * InstancedMesh base geometry could not express.
 * Plans validate and allocate without changing live geometry, signatures, bounds
 * or visibility. Region publication follows only after all buckets plan. Loader
 * teardown captures only this controller's created geometry, not a caller's
 * replacement binding. Retired geometry leaves the operation ledger once.
 * @param {THREE.Group} root - Explicit manager root.
 * @param {string} regionKey - OGRE region key.
 * @param {THREE.InstancedMesh[]} members - Compatible but unlike source shapes.
 * @param {object} context - Resource transaction with retain(Object3D), and
 * optional onDispose(Function)/release(BufferGeometry) lifetime tracking.
 * @param {number} ordinal - Distinguishes material/layout buckets in one region.
 * @returns {{mesh:THREE.Mesh,prepare:Function}} Shared draw and two-phase planner.
 */
function mixedGeometryBucket(root, regionKey, members, context, ordinal) {
  const first = members[0];
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), first.material);
  mesh.name = `${root.name}:mixed:${regionKey}:${ordinal}`;
  mesh.userData = {
    ogreBatch: first.userData.ogreBatch,
    ogreBatchRegion: regionKey,
    materialSlot: first.userData.materialSlot,
    ogreQueryFlags: first.userData.ogreQueryFlags,
    ogreRenderingDistance: first.userData.ogreRenderingDistance,
    ogreInstanceSources: []
  };
  mesh.castShadow = first.castShadow;
  mesh.receiveShadow = first.receiveShadow;
  mesh.layers.mask = first.layers.mask;
  mesh.renderOrder = first.renderOrder;
  mesh.frustumCulled = first.frustumCulled;
  let snapshot = [], activeCount = 0, currentRadius = 0;
  let ownedGeometry = mesh.geometry;
  const released = new WeakSet();
  /**
   * Retire one privately created geometry at most once, before callbacks run.
   * @param {THREE.BufferGeometry} geometry - Owned original/rebuilt allocation.
   * @returns {void}
   * @throws {*} Original destructor failure after retirement.
   */
  const retire = geometry => {
    if (released.has(geometry)) return;
    released.add(geometry);
    if (context.release) context.release(geometry); else geometry.dispose();
  };
  context.onDispose?.(() => retire(ownedGeometry));
  /**
   * Rebuild after visibility, matrix, geometry binding or GPU dirty-version edits.
   * @param {number} baseRadius - Unmoved cell radius.
   * @returns {{radius:number,commit:Function,discard:Function}} Unpublished plan.
   * @throws {*} Invalid sources or clone/transform/merge/temporary-cleanup failure.
   */
  function prepare(baseRadius) {
    const inverse = root.matrixWorld.clone().invert();
    const signature = [], parts = [], names = [];
    for (const source of members) {
      validateInstanceSource(source);
      let active = true;
      for (let parent = source.parent; parent && parent !== root; parent = parent.parent) {
        check(typeof parent.visible === 'boolean', 'Invalid instance holder visibility', 'E_RUNTIME');
        if (!parent.visible) active = false;
      }
      signature.push(active ? 1 : 0, source.count);
      const index = source.geometry.index;
      signature.push(source.geometry, index, index?.array, index?.version, index?.usage, index?.gpuType);
      for (const [name, attribute] of Object.entries(source.geometry.attributes)) {
        signature.push(name, attribute, attribute.array, attribute.version, attribute.count, attribute.itemSize, attribute.normalized, attribute.gpuType, attribute.usage);
      }
      if (!active) continue;
      const parentTransform = new THREE.Matrix4().multiplyMatrices(inverse, source.matrixWorld);
      for (let i = 0; i < source.count; i++) {
        const local = new THREE.Matrix4();
        source.getMatrixAt(i, local);
        local.premultiply(parentTransform);
        validateInstanceMatrix(local);
        signature.push(...local.elements);
        parts.push({ source, local });
        names.push(source.name);
      }
    }
    const changed = signature.length !== snapshot.length || signature.some((value, i) => value !== snapshot[i]);
    let geometry, radius = changed ? baseRadius : currentRadius;
    if (changed && parts.length) {
      const transformed = []; let failure, failed = false;
      try {
        for (const { source, local } of parts) {
          check(compatibleLayout(first.geometry, source.geometry), 'Changed instance layouts cannot share a draw', 'E_RUNTIME');
          const copy = source.geometry.clone(); transformed.push(copy); copy.applyMatrix4(local);
          check(Object.values(copy.attributes).every(attribute => attribute.array.every(value => Number.isFinite(Math.fround(value)))),
            'Instance geometry overflows Float32', 'E_RANGE');
        }
        geometry = mergeGeometries(transformed);
        check(geometry, 'Cannot merge compatible instance geometry', 'E_FORMAT');
        for (const [name, attribute] of Object.entries(geometry.attributes)) attribute.setUsage(first.geometry.attributes[name].usage);
        if (geometry.index) geometry.index.setUsage(first.geometry.index.usage);
        const position = geometry.attributes.position, vertex = new THREE.Vector3();
        const centre = new THREE.Vector3().fromArray(root.userData.ogreBatchRegions[regionKey].centre);
        for (let i = 0; i < position.count; i++) {
          vertex.fromBufferAttribute(position, i); radius = Math.max(radius, centre.distanceTo(vertex));
        }
        check(Number.isFinite(radius), 'Invalid instance region radius', 'E_RANGE');
      } catch (error) { failure = error; failed = true; }
      finally {
        for (const copy of transformed) {
          try { copy.dispose(); } catch (error) { if (!failed) { failure = error; failed = true; } }
        }
      }
      if (failed) { attemptResourceRestore(root, () => geometry?.dispose()); throw failure; }
    }
    let finished = false;
    return { radius,
      /** Release an unpublished allocation once. @returns {void} @throws {*} Destructor failure. */
      discard() { if (!finished) { finished = true; geometry?.dispose(); } },
      /** Publish this plan once. @returns {Function|undefined} Deferred old-geometry retirement. */
      commit() {
        if (finished) return; finished = true;
        if (!changed) return;
        const previous = ownedGeometry, wasEmpty = activeCount === 0;
        if (geometry) { mesh.geometry = geometry; ownedGeometry = geometry; }
        snapshot = signature; activeCount = parts.length; currentRadius = radius;
        mesh.visible = activeCount > 0 && (mesh.visible || wasEmpty);
        mesh.userData.ogreInstanceSources = names;
        return geometry ? () => retire(previous) : undefined;
      }
    };
  }
  const initial = prepare(root.userData.ogreBatchRegions[regionKey].radius); initial.commit()?.();
  for (const source of members) source.visible = false;
  root.add(mesh);
  context.retain(mesh);
  return { mesh, prepare };
}

/**
 * Consolidate explicit `instancedGeometry` members in one OGRE region and
 * material/layout bucket. Identical source shapes use native InstancedMesh;
 * unlike shapes use one dynamic concatenated Mesh. Every source instance
 * matrix remains authoritative, so source-holder motion and visibility can be
 * reflected without conflating cells. The shared region bound expands only
 * while a member lies beyond its initial cell bounds.
 * Libraries with renderable-local custom uniforms remain independent draws;
 * merging them would erase XML member scope in both identical and mixed shapes.
 * Publication is atomic within this region, not across manager regions. Native
 * identical-shape buckets reject layout/payload divergence; mixed buckets observe
 * source binding and needsUpdate versions. Callers editing arrays in place must
 * mark attributes/indices dirty. Temporary allocations drain on failure; owned
 * replacement geometry drains on unload even after detachment. A destructor
 * failure after publication retains the new state and cannot repeat retirement.
 * @param {THREE.Group} root - Explicit manager group.
 * @param {string} regionKey - OGRE ten-bit region identifier.
 * @param {object} context - Resource transaction with retain(Object3D).
 * @returns {function():void|null} Live matrix and culling updater, or null without any mesh placements.
 * @throws {*} Invalid source geometry, preparation, cleanup or retirement failure.
 */
export function mergeExplicitInstanceRegion(root, regionKey, context) {
  const candidates = [], placements = [];
  root.traverseVisible(object => {
    if (!object.isInstancedMesh || object.userData.ogrePass || object.userData.ogreShadowReceiverOverlay ||
        object.userData.ogreBatchRegion !== regionKey) return;
    placements.push(object);
    if (!Array.isArray(object.material) && !customParameterDrawLocal(object.material) && object.geometry.groups.length === 0 &&
        object.geometry.drawRange.start === 0 && object.geometry.drawRange.count === Infinity &&
        Object.values(object.geometry.attributes).every(attribute => !attribute.isInterleavedBufferAttribute &&
          attribute.count === object.geometry.attributes.position.count)) candidates.push(object);
  });
  const buckets = [];
  for (const object of candidates) {
    let bucket = buckets.find(members => compatibleExplicit(members[0], object) &&
      compatibleLayout(members[0].geometry, object.geometry));
    if (!bucket) { bucket = []; buckets.push(bucket); }
    bucket.push(object);
  }
  const merged = [], mixed = [];
  const baseRadius = root.userData.ogreBatchRegions[regionKey].radius;
  for (const members of buckets) {
    if (members.length < 2) continue;
    if (!members.every(member => identicalGeometry(members[0].geometry, member.geometry))) {
      mixed.push(mixedGeometryBucket(root, regionKey, members, context, mixed.length));
      continue;
    }
    const first = members[0];
    const mesh = new THREE.InstancedMesh(first.geometry, first.material, members.reduce((n, member) => n + member.count, 0));
    mesh.name = `${root.name}:instanced:${regionKey}:${merged.length}`;
    mesh.userData = {
      ogreBatch: first.userData.ogreBatch,
      ogreBatchRegion: regionKey,
      materialSlot: first.userData.materialSlot,
      ogreQueryFlags: first.userData.ogreQueryFlags,
      ogreRenderingDistance: first.userData.ogreRenderingDistance,
      ogreInstanceSources: []
    };
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.layers.mask = first.layers.mask;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = first.frustumCulled;
    mesh.boundingSphere = new THREE.Sphere(
      new THREE.Vector3().fromArray(root.userData.ogreBatchRegions[regionKey].centre),
      root.userData.ogreBatchRegions[regionKey].radius
    );
    for (const source of members) source.visible = false;
    root.add(mesh);
    context.retain(mesh);
    merged.push({ mesh, members });
  }
  // Unmerged native draws keep a local sphere. Recompute it when the
  // holder or instance matrices change, including single-member cells.
  const independent = placements.filter(source => source.visible);
  if (!placements.length) return null;
  let updating = false;
  /**
   * Prepare every draw before publishing region matrices, names and bounds.
   * Failed preparation preserves the last published region and permits retry.
   * Destructors run only after all draws commit; their failures do not roll back
   * valid geometry or cause a retired allocation to be released twice.
   * @returns {void}
   * @throws {*} Invalid sources, reentrant update, preparation or retirement failure.
   */
  function update() { return withResourceLifecycle(root, () => {
    check(!updating, 'Cannot reenter an instance region update', 'E_RUNTIME');
    updating = true;
    const plans = [], nativePlans = [];
    try {
      root.updateWorldMatrix(true, true);
      const inverse = root.matrixWorld.clone().invert();
      const region = root.userData.ogreBatchRegions[regionKey];
      let radius = baseRadius;
      const centre = new THREE.Vector3().fromArray(region.centre);
      const standalone = [];
      for (const source of independent) {
        check(Number.isSafeInteger(source.count) && source.count >= 0 && source.count <= source.instanceMatrix.count,
          'Invalid live instance count/capacity', 'E_RUNTIME');
        const frame = inverse.clone().multiply(source.matrixWorld);
        validateInstanceMatrix(frame);
        const point = new THREE.Vector3(), local = new THREE.Matrix4();
        const position = source.geometry.getAttribute('position');
        check(position?.itemSize === 3 && position.count > 0, 'Invalid live instance geometry', 'E_RUNTIME');
        let localRadius = 0;
        for (let i = 0; i < source.count; i++) {
          source.getMatrixAt(i, local);
          validateInstanceMatrix(local);
          for (let j = 0; j < position.count; j++) {
            point.fromBufferAttribute(position, j).applyMatrix4(local);
            localRadius = Math.max(localRadius, point.length());
            point.applyMatrix4(frame);
            radius = Math.max(radius, centre.distanceTo(point));
          }
        }
        check(Number.isFinite(Math.fround(localRadius)) && Number.isFinite(Math.fround(radius)),
          'Instance geometry overflows Float32', 'E_RANGE');
        standalone.push({ source, frame, localRadius });
      }
      for (const { mesh, members } of merged) {
        const names = [], matrices = [];
        const geometry = mesh.geometry;
        for (const source of members) {
          validateInstanceSource(source);
          check(compatibleLayout(geometry, source.geometry) && identicalGeometry(geometry, source.geometry),
            'Changed instance shapes cannot share a native draw', 'E_RUNTIME');
          let active = true;
          for (let parent = source.parent; parent && parent !== root; parent = parent.parent) {
            check(typeof parent.visible === 'boolean', 'Invalid instance holder visibility', 'E_RUNTIME');
            if (!parent.visible) active = false;
          }
          if (!active) continue;
          const parentTransform = new THREE.Matrix4().multiplyMatrices(inverse, source.matrixWorld);
          for (let i = 0; i < source.count; i++) {
            const local = new THREE.Matrix4();
            source.getMatrixAt(i, local);
            local.premultiply(parentTransform);
            validateInstanceMatrix(local);
            matrices.push(local);
            names.push(source.name);
            {
              const position = geometry.attributes.position;
              const vertex = new THREE.Vector3();
              for (let j = 0; j < position.count; j++) {
                vertex.fromBufferAttribute(position, j).applyMatrix4(local);
                check([vertex.x, vertex.y, vertex.z].every(value => Number.isFinite(Math.fround(value))), 'Instance geometry overflows Float32', 'E_RANGE');
                radius = Math.max(radius, centre.distanceTo(vertex));
              }
            }
          }
        }
        check(matrices.length <= mesh.instanceMatrix.count, 'Instance draw capacity exceeded', 'E_RUNTIME');
        nativePlans.push({ mesh, matrices, names });
      }
      for (const bucket of mixed) { const plan = bucket.prepare(baseRadius); plans.push(plan); radius = Math.max(radius, plan.radius); }
      check(Number.isFinite(radius), 'Invalid instance region radius', 'E_RANGE');
      for (const { mesh, matrices, names } of nativePlans) {
        const wasEmpty = mesh.count === 0;
        matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
        mesh.count = matrices.length;
        // Preserve a caller's temporary distance/visibility filter when the
        // scene's onBeforeRender hook refreshes matrices a second time.
        mesh.visible = mesh.count > 0 && (mesh.visible || wasEmpty);
        mesh.userData.ogreInstanceSources = names;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.boundingBox = null;
      }
      const retirements = plans.map(plan => plan.commit()).filter(Boolean);
      region.radius = radius;
      for (const { source, frame, localRadius } of standalone) {
        const scale = source.matrixWorld.getMaxScaleOnAxis();
        const sphere = new THREE.Sphere(new THREE.Vector3(), localRadius);
        if (scale && frame.determinant() !== 0) {
          sphere.center.copy(centre).applyMatrix4(frame.invert());
          sphere.radius = radius * root.matrixWorld.getMaxScaleOnAxis() / scale;
        }
        source.boundingSphere = sphere;
        source.boundingBox = null;
      }
      for (const { mesh } of merged) mesh.boundingSphere.set(centre, region.radius);
      for (const { mesh } of mixed) mesh.geometry.boundingSphere = new THREE.Sphere(centre.clone(), region.radius);
      let failure, failed = false;
      for (const retire of retirements) {
        try { retire(); } catch (error) { if (!failed) { failure = error; failed = true; } }
      }
      if (failed) throw failure;
    } catch (error) {
      for (const plan of plans) attemptResourceRestore(root, () => plan.discard());
      throw error;
    } finally { updating = false; }
  }); }
  update();
  return update;
}
