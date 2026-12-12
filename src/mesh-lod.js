import { registerMorphGeometry } from './morph-view.js';
import * as THREE from 'three';
import { attr, bool, check, children, integer, number, required, cloneXMLData } from './xml.js';
import { sourceFaces } from './geometry.js';
import { primitiveIndices, primitiveNeedsIndex, retainPrimitiveSource } from './primitive-topology.js';
import { PixelLOD, setLODSelectionHandler } from './pixel-lod.js';
import { DistanceLOD } from './distance-lod.js';
import { aliasMeshSkeleton, meshSkeletonState, registerMeshSkeletonPlanner, sourceSkeletonBone } from './skeleton.js';
import { resourceClockTrack } from './animation-base-time.js';
import { aliasMeshVertexState, meshVertexState, registerMeshVertexPlanner } from './vertex-state.js';
import { aliasPoseNormals } from './pose-normals.js';
import { shareDrawableSkin } from './drawable-skin.js';
import { assertResourceAlive, attemptResourceRestore, withResourceLifecycle } from './resource-lifecycle.js';

/** Original manual resources and entity attachments, never inferred from copies. @internal */
const families = new WeakMap();

/**
 * Snapshot native mesh LOD selection and original attachment controller state
 * for a nested view. Restore the exact level index, level visibility and private
 * suppression bookkeeping without calling update with a now-different camera.
 * Every captured field is attempted despite a setter failure; the first thrown
 * value, including undefined, is reported after the complete restore. Levels,
 * graph parenting, animation clocks and geometry are not rebuilt or rolled back.
 * Newly introduced objects and arbitrary application callbacks remain outside
 * this CPU scope. Native LOD clones receive selection restoration, not fabricated
 * original-resource attachment ownership.
 * @param {THREE.Object3D} root - Suspended parent graph.
 * @param {boolean} [single=false] - Capture only this controller for a temporary
 * visibility preflight. Descendants are captured as they become visible.
 * @returns {Function} Idempotent synchronous selection/controller restoration.
 * @internal
 */
export function captureMeshLODState(root, single = false) {
  const restores = [];
  const capture = object => {
    if (!object.isLOD) return;
    const current = object._currentLevel;
    restores.push(() => { object._currentLevel = current; });
    for (const level of object.levels) {
      const visible = level.object.visible;
      restores.push(() => { level.object.visible = visible; });
    }
    for (const entry of families.get(object)?.attachments ?? []) {
      const hidden = entry.hidden, visible = entry.visible, anchorVisible = entry.anchor.visible;
      restores.push(() => { entry.hidden = hidden; });
      restores.push(() => { entry.visible = visible; });
      restores.push(() => { entry.anchor.visible = anchorVisible; });
    }
  };
  if (single) capture(root);
  else if (typeof root?.traverse === 'function') root.traverse(capture);
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    let failed = false, failure;
    for (const restore of restores) {
      try { restore(); } catch (cause) { if (!failed) { failed = true; failure = cause; } }
    }
    if (failed) throw failure;
  };
}

/**
 * Select camera-dependent native mesh LODs before a multi-pass queue/caster plan.
 * Native WebGLRenderer selects during projectObject, too late for a controller
 * that has already filtered visible source geometry. Parents select before their
 * visible children; layer checks and autoUpdate=false retain native ownership.
 * World/camera matrices must already be current. A later update failure restores
 * all tracked level/attachment states while preserving its primary thrown value;
 * arbitrary application update side effects are not rolled back.
 * @param {THREE.Object3D} root - Prepared visible source graph.
 * @param {THREE.Camera} camera - Current frame camera.
 * @returns {void}
 * @throws {*} Original selection error after all tracked restoration attempts.
 * @internal
 */
export function selectMeshLODs(root, camera) {
  const restore = captureMeshLODState(root);
  try {
    root.traverseVisible(object => {
      if (object.isLOD && object.autoUpdate === true && object.layers.test(camera.layers)) object.update(camera);
    });
  } catch (cause) { attemptResourceRestore(root, restore); throw cause; }
}

/**
 * Create the shared sync/async LOD controller with source base-resource bounds.
 * Empty resources preserve OGRE null-box endpoints/radius. The single base bone
 * forest and its clips/state helper remain authoritative for generated levels.
 * No manual reference is fetched here and no generated level is allocated.
 * @param {object} data - Decoded base resource and primary submeshes.
 * @param {object} values - Validated LOD description.
 * @param {object} context - Owning operation teardown registry.
 * @returns {THREE.LOD} Native guarded distance/pixel controller containing base.
 * @internal
 */
export function meshLODContainer(data, values, context) {
  const lod = values.pixel ? new PixelLOD() : new DistanceLOD();
  // The XML serializer overrides the AABB corner radius with the furthest
  // source vertex. Reuse the reader's complete undeformed stream inventory.
  const bounds = data.root.userData.ogreMeshQueryBounds;
  lod.userData.ogreLodRadius = bounds.radius;
  lod.userData.ogreLodBoundsNull = bounds.empty;
  lod.userData.ogreLodStrategy = values.strategy;
  lod.userData.ogreLodBounds = bounds.empty
    ? { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] }
    : { min: [...bounds.min], max: [...bounds.max] };
  lod.addLevel(data.root, 0); lod.animations = data.root.animations;
  // Entity-owned bones/attachments must not disappear with the base draw level.
  // Fresh XML mesh resource roots are identity frames at this construction step.
  for (const child of [...data.root.children]) if (child.isBone) lod.add(child);
  aliasMeshSkeleton(lod, data.root);
  aliasMeshVertexState(lod, data.root);
  if (data.root.userData.applyOgreSkeletonAnimations) lod.userData.applyOgreSkeletonAnimations = data.root.userData.applyOgreSkeletonAnimations;
  const family = { manual: new Set(), attachments: [], manualSummary: values.levels.some(level => level.kind === 'manual') };
  families.set(lod, family);
  context.onDispose(() => {
    let failure, failed = false;
    for (const entry of family.attachments) {
      try {
        if (entry.hidden && entry.anchor.visible === false) entry.anchor.visible = entry.visible;
      } catch (cause) { if (!failed) { failed = true; failure = cause; } }
    }
    family.attachments.length = 0; family.manual.clear();
    if (failed) throw failure;
  });
  setLODSelectionHandler(lod, selected => {
    assertResourceAlive(lod);
    const active = lod.levels[selected]?.object;
    const manual = family.manual.has(active);
    const plans = family.attachments.map(entry => {
      check(typeof entry.anchor.visible === 'boolean', 'Invalid LOD attachment visibility', 'E_RUNTIME');
      return { entry, allowed: !manual || !!sourceSkeletonBone(active, entry.bone.name) };
    });
    return () => {
      for (const { entry, allowed } of plans) {
        if (!allowed && !entry.hidden) {
          entry.visible = entry.anchor.visible; entry.anchor.visible = false; entry.hidden = true;
        } else if (allowed && entry.hidden) {
          if (entry.anchor.visible === false) entry.anchor.visible = entry.visible;
          entry.hidden = false;
        }
      }
    };
  });
  return lod;
}

/**
 * Read original XML mesh levels for explicit geometry-manager construction.
 * Manual resources use only the highest detail, following OGRE's geometry
 * managers; their independent entity LOD controller is otherwise unchanged.
 * Copied/native application metadata cannot fabricate this resource identity.
 * @param {THREE.LOD} lod - Candidate original mesh resource controller.
 * @returns {object[]|undefined} Actual native level records, or no original binding.
 * @internal
 */
export function meshBatchLODLevels(lod) {
  const family = families.get(lod);
  return family ? (family.manualSummary ? lod.levels.slice(0, 1) : [...lod.levels]) : undefined;
}

/**
 * Return the private manual mesh instances in source level order. The base
 * and generated levels never consume a manual material index. Mesh instances
 * are returned directly so overrides remain local to the containing entity.
 * @param {THREE.Object3D} root Original loaded mesh or LOD controller.
 * @returns {THREE.Object3D[]} Manual meshes, or an empty array.
 * @internal
 */
export function manualMeshLODResources(root) {
  return [...(families.get(root)?.manual ?? [])];
}

/**
 * Register a main-skeleton attachment for camera-selected manual LOD filtering.
 * Its placement remains on the original bone; an alternate without that bone
 * suppresses drawing rather than reparenting the attachment to a different rest
 * pose. Returning to a compatible level restores the still-owned visibility.
 * @param {THREE.Object3D} root - Original entity mesh or LOD wrapper.
 * @param {THREE.Object3D} anchor - Fresh main-bone attachment anchor.
 * @param {THREE.Bone} bone - Original owning bone.
 * @returns {void}
 * @internal
 */
export function registerMeshLODAttachment(root, anchor, bone) {
  families.get(root)?.attachments.push({ anchor, bone, hidden: false });
}

/**
 * Integrate loaded manual resources with main entity animation ownership.
 * OGRE copyMatchingState requires alternate animation names to be a subset of
 * the main state set when both resources are skeletal. Validate that relationship
 * before exposing the graph. Native main clips gain independent alternate tracks
 * for the same action time/weight; explicit source skeleton helpers plan all
 * matching skeleton poses before any numeric publication. Alternate geometry,
 * bones, rest poses and clips remain independent; unknown source helper states
 * still reject. Non-skeletal pairs are not implicitly synchronized.
 * @param {THREE.LOD} lod - Fully assembled original resource controller.
 * @param {THREE.Object3D[]} manual - Original loaded manual level resources.
 * @returns {void}
 * @throws {OgreMaxError} Alternate animation absent from the main state set.
 * @internal
 */
export function integrateManualMeshLODs(lod, manual) {
  const family = families.get(lod);
  for (const object of manual) family.manual.add(object);
  if (!manual.length) return;
  const main = meshSkeletonState(lod);
  if (!main) return;
  const alternates = manual.map(root => ({ root, state: meshSkeletonState(root) })).filter(entry => entry.state);
  const mainVertex = meshVertexState(lod);
  const names = new Set(lod.animations.map(clip => clip.name));
  for (const { root } of alternates) for (const clip of root.animations) {
    check(names.has(clip.name), `Manual LOD animation is absent from main resource: ${clip.name}`, 'E_RANGE');
  }
  lod.animations = lod.animations.map(clip => {
    const tracks = [...clip.tracks];
    for (const { root } of alternates) {
      const alternate = root.animations.find(other => other.name === clip.name);
      if (alternate) tracks.push(...alternate.tracks.map(track => resourceClockTrack(track, alternate.duration)));
    }
    const result = new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
    for (const key of Object.keys(clip)) if (key.startsWith('ogre')) result[key] = clip[key];
    return result;
  });
  const prepare = states => {
    const commits = [main.prepare(states)];
    const visited = new Set([lod]);
    const plan = root => {
      if (visited.has(root)) return;
      visited.add(root);
      const state = meshSkeletonState(root);
      if (!state) return;
      const available = new Set(state.animations.map(clip => clip.name));
      commits.push(state.prepare(states.filter(entry => available.has(entry.name))));
      for (const nested of families.get(root)?.manual ?? []) plan(nested);
    };
    for (const { root } of alternates) plan(root);
    return () => { for (const commit of commits) commit(); };
  };
  registerMeshSkeletonPlanner(lod, prepare);
  lod.userData.applyOgreSkeletonAnimations = states => withResourceLifecycle(lod, () => prepare(states)());
  if (mainVertex || alternates.some(({ root }) => meshVertexState(root))) {
    const prepareVertices = states => {
      const commits = [], visited = new Set([lod]);
      const planState = state => {
        if (!state) return;
        const names = new Set(state.animations.map(clip => clip.name));
        commits.push(state.prepare(states.filter(entry => names.has(entry.name))));
      };
      planState(mainVertex);
      const plan = root => {
        if (visited.has(root) || !meshSkeletonState(root)) return;
        visited.add(root); planState(meshVertexState(root));
        for (const nested of families.get(root)?.manual ?? []) plan(nested);
      };
      for (const { root } of alternates) plan(root);
      return () => { for (const commit of commits) commit(); };
    };
    registerMeshVertexPlanner(lod, lod.animations, prepareVertices);
  }
}

/**
 * Decode every selected mesh LOD before skeleton/material/manual-LOD requests.
 * Shared mesh grammar preflight remains authoritative for spelling. Source Real
 * conversion precedes threshold arithmetic; legacy squared distances take a
 * rounded square root. Explicit malformed/negative/overflowing values reject.
 * Generated lists retain source submesh identities, validate all counts/indices
 * and assemble the raw triple records with the original submesh operation,
 * including strip/fan/adjacency winding and line/point families. A raw nonempty
 * list may assemble no complete primitive; its empty native index must not turn
 * into a non-indexed full-vertex draw. Zero source lists instead assemble the
 * sequential source vertices when the topology requires native conversion.
 * Raw sequences are retained independently for explicit program adaptation.
 * The base index-buffer width is preserved, including a uint32 buffer containing
 * only small indices. Explicit zero-face lists select non-indexed vertex draws,
 * as OGRE SubMesh::_getRenderOperation does; omitted lists retain the bridge's
 * safe base-topology extension rather than OGRE's null pointer slots.
 * This is CPU validation, not binary decoding or native graph construction.
 * @param {Element|undefined} node - Selected levelofdetail block.
 * @param {THREE.Object3D[]} objects - Ordered decoded primary submeshes.
 * @returns {object|undefined} Owned strategy, thresholds, references and face plans.
 * @throws {OgreMaxError} Invalid strategy, count, threshold, reference or face list.
 * @internal
 */
export function readMeshLODValues(node, objects) {
  if (!node) return undefined;
  const requested = attr(node, 'strategy', 'default').toLowerCase();
  const strategy = requested === 'distance' ? 'distance_box' : requested === 'pixelcount' ? 'pixel_count'
    : requested === 'default' ? 'distance_sphere' : requested;
  const pixel = ['pixel_count', 'screen_ratio_pixel_count'].includes(strategy);
  check(pixel || ['distance_box', 'distance_sphere'].includes(strategy), 'Unknown LOD strategy', 'E_UNSUPPORTED');
  bool(node, 'manual');
  let previousDistance = 0;
  const levels = children(node).map(level => {
    check(['lodmanual', 'lodgenerated'].includes(level.nodeName), 'Unknown LOD element');
    const squared = !level.hasAttribute('value');
    const raw = number(level, squared ? 'fromdepthsquared' : 'value', NaN), real = Math.fround(raw);
    check(raw >= 0 && Number.isFinite(real), 'LOD threshold overflows source range', 'E_RANGE');
    const threshold = squared ? Math.fround(Math.sqrt(real)) : real;
    const distance = pixel ? 1 / threshold : threshold;
    check(Number.isFinite(distance) && distance > previousDistance, 'LOD distances must be positive and strictly increasing (pixel thresholds descending)', 'E_RANGE');
    previousDistance = distance;
    if (level.nodeName === 'lodmanual') return { kind: 'manual', distance, reference: required(level, 'meshname') };
    const used = new Set(), lists = children(level, 'lodfacelist').map(list => {
      const index = integer(list, 'submeshindex', NaN);
      check(!used.has(index), 'Duplicate LOD submesh index'); used.add(index);
      const object = objects[index]; check(object, 'Invalid LOD submesh', 'E_RANGE');
      const count = object.geometry.attributes.position.count;
      const sourceIndices = sourceFaces(list, count, 'triangle_list');
      const operation = object.userData.operationType ?? 'triangle_list';
      const indices = primitiveIndices(sourceIndices.length ? sourceIndices : Array.from({ length: count }, (_, i) => i), operation);
      const indexed = sourceIndices.length > 0 || primitiveNeedsIndex(operation);
      const uint32 = object.geometry.index?.array instanceof Uint32Array || indices.some(value => value >= 65535);
      return { index, indices, sourceIndices, indexed, operation, uint32 };
    });
    return { kind: 'generated', distance, lists };
  });
  check(integer(node, 'numlevels', levels.length + 1) === levels.length + 1, 'LOD level count mismatch');
  return { strategy, pixel, levels };
}

/**
 * Clone one owned XML shell without recursive bones, passes or JSON userData.
 * Native geometry/material/skeleton references stay shared. XML plain metadata
 * is independently copied; only the explicit skeleton-state helper is retained
 * on its original resource closure. This is not a general application clone API.
 * @param {THREE.Object3D} source - Fresh decoded XML shell.
 * @returns {THREE.Object3D} Independent native shell with owned metadata.
 * @internal
 */
function cloneShell(source) {
  const view = Object.create(source); view.userData = {};
  const result = source.clone.call(view, false);
  const data = { ...source.userData }; delete data.applyOgreSkeletonAnimations;
  result.userData = cloneXMLData(data);
  if (source.userData.applyOgreSkeletonAnimations) result.userData.applyOgreSkeletonAnimations = source.userData.applyOgreSkeletonAnimations;
  return result;
}

/**
 * Construct generated mesh LOD as drawable views of the original resource.
 * OGRE's generated face lists replace index data, not the skeleton/vertex state.
 * Never clone bone forests: attachments must resolve to the sole animated bones.
 * Morph arrays and skin skeletons remain live, while changed geometries/index
 * buffers are separately owned. Fresh pass shells are installed for every
 * primary, including submeshes without a replacement list; old source pass
 * children cannot retain stale geometry or become extra animated bone owners.
 * @param {object} data - Mesh root and ordered source primary objects.
 * @param {object} level - Validated generated LOD plan.
 * @param {object} context - Operation resource ledger.
 * @param {Function} configure - Loader's native pass-family configuration.
 * @returns {THREE.Group} Generated level sharing original deformation state.
 * @throws {*} Original native cloning, configuration or retention error.
 * @internal
 */
export function generatedMeshLOD(data, level, context, configure) {
  const root = cloneShell(data.root);
  const copies = data.objects.map(source => {
    const copy = cloneShell(source);
    shareDrawableSkin(copy, source);
    if (source.morphTargetInfluences) copy.morphTargetInfluences = source.morphTargetInfluences;
    root.add(copy); return copy;
  });
  for (const list of level.lists) {
    const copy = copies[list.index], geometry = copy.geometry.clone();
    context.allocated.add(geometry);
    aliasPoseNormals(geometry, copy.geometry);
    registerMorphGeometry(geometry);
    geometry.setIndex(list.indexed ? new THREE.BufferAttribute(new (list.uint32 ? Uint32Array : Uint16Array)(list.indices), 1) : null);
    retainPrimitiveSource(geometry, list.operation, list.sourceIndices.length ? list.sourceIndices : null);
    copy.geometry = geometry;
  }
  context.retain(root);
  for (const copy of copies) configure(copy);
  context.retain(root);
  return root;
}
