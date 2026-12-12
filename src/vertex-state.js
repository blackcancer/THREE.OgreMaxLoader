import { sourceMorphGeometry } from './morph-view.js';
import { check } from './xml.js';
import { animationBaseTime } from './animation-base-time.js';
import { preparePoseNormals, hasPoseNormals } from './pose-normals.js';

/** Original XML resource vertex planners; copied userData cannot confer ownership. @internal */
const resources = new WeakMap();
/** Original animated batch stand-ins; never inferred from copied metadata. @internal */
const mirrors = new WeakMap();

/**
 * Register a loader-created animated batch draw sharing its source deformation.
 * The original drawable is hidden for batching, not disabled as a source
 * SubEntity. Its vertex state remains active while an attached stand-in is
 * visible. Operation teardown removes only this private relationship.
 * @param {THREE.Object3D} source - Original animated source drawable.
 * @param {THREE.Object3D} mirror - Loader-created draw sharing geometry/influences.
 * @param {object} context - Loading operation's teardown registry.
 * @returns {void}
 * @throws {*} Original teardown registration failure before mirror publication.
 * @internal
 */
export function registerVertexMirror(source, mirror, context) {
  const entries = mirrors.get(source) ?? new Set();
  context.onDispose?.(() => { entries.delete(mirror); if (!entries.size) mirrors.delete(source); });
  entries.add(mirror); mirrors.set(source, entries);
}

/**
 * Read actual source/stand-in flags without confusing internal batch hiding with
 * XML SubEntity visibility. Detached mirrors do not keep a hidden source active.
 * Validate every original stand-in flag, including currently hidden draws.
 * @param {THREE.Object3D} object - Original source binding resolved by UUID.
 * @returns {boolean} Whether dedicated source vertex animation should apply.
 * @throws {OgreMaxError} Invalid original/stand-in boolean visibility.
 * @internal
 */
function vertexVisible(object) {
  check(typeof object.visible === 'boolean', 'Invalid vertex source visibility');
  let visible = object.visible;
  for (const mirror of mirrors.get(object) ?? []) {
    check(typeof mirror.visible === 'boolean', 'Invalid vertex mirror visibility');
    visible ||= !!mirror.parent && mirror.visible;
  }
  return visible;
}

/**
 * Record decoded source vertex clips after baseinfo and dormant/empty filtering.
 * Track factories retain duplicate-key/pose-reference interpolation. Bind by UUID
 * at evaluation time so later native skinning replacement keeps the same target;
 * generated LOD/pass views continue sharing the live influence arrays.
 * @param {THREE.Object3D} root - Original decoded mesh resource.
 * @param {THREE.AnimationClip[]} clips - Original vertex-only source clips.
 * @param {Map<THREE.Object3D,string>} types - Explicit XML pose/morph target types.
 * @returns {void}
 * @throws {OgreMaxError} Invalid decoded vertex binding; the registered planner
 * rejects malformed states, missing live targets and Float32 sample overflow
 * before publishing any influence. Planning itself never changes live arrays.
 * @internal
 */
export function registerMeshVertexState(root, clips, types) {
  if (!types.size) return;
  const targets = Array.from(types, ([object, type]) => ({ uuid: object.uuid, type,
    shared: !!object.userData.usesharedvertices, hasNormals: hasPoseNormals(object.geometry)
  })).filter(target => root.getObjectByProperty('uuid', target.uuid));
  const library = clips.map(clip => ({ name: clip.name, duration: clip.duration,
    tracks: clip.tracks.map(track => {
      const match = /^(.*)\.morphTargetInfluences\[(\d+)\]$/.exec(track.name);
      check(match, 'Invalid source vertex track');
      return { track, uuid: match[1], slot: Number(match[2]), name: track.name };
    }) }));
  const prepare = states => {
    check(Array.isArray(states), 'Expected vertex animation states');
    const selected = Array.from(states).map(state => {
      check(state && typeof state === 'object', 'Invalid vertex animation state');
      const clip = library.find(clip => clip.name === state.name);
      check(clip, `Unknown vertex animation ${state.name}`);
      check(Number.isFinite(state.time) && state.time >= 0 && Number.isFinite(state.weight)
        && state.weight >= 0 && Number.isFinite(Math.fround(state.weight)), 'Invalid vertex animation time/weight');
      return { clip, time: animationBaseTime(state.time, clip.duration), weight: Math.fround(state.weight) };
    });
    const pending = new Map();
    for (const target of targets) {
      const object = root.getObjectByProperty('uuid', target.uuid);
      check(object?.geometry, 'Missing original vertex animation target', 'E_RUNTIME');
      const geometry = sourceMorphGeometry(object.geometry);
      check(!target.hasNormals || hasPoseNormals(geometry), 'Missing original pose normal source', 'E_RUNTIME');
      const count = geometry.morphAttributes.position?.length ?? 0;
      const influences = object.morphTargetInfluences;
      check(count === 0 || (Array.isArray(influences) && influences.length === count), 'Invalid live vertex influence binding');
      pending.set(target.uuid, { ...target, object, influences, values: Array(count).fill(0),
        visible: vertexVisible(object),
        normals: target.type === 'pose' ? preparePoseNormals(geometry) : undefined });
    }
    for (const state of selected) {
      const replaced = new Set();
      for (const { track, uuid, slot, name } of state.clip.tracks) {
        const target = pending.get(uuid);
        check(target && track.name === name && slot < target.values.length, 'Invalid source vertex animation binding');
        if (!target.shared && !target.visible) continue;
        const sample = track.createInterpolant().evaluate(state.time)[0];
        check(Number.isFinite(Math.fround(sample)), 'Vertex animation sample overflows Float32', 'E_RANGE');
        if (target.type === 'morph') {
          // Morph buffers replace the whole vertex stream, independent of weight.
          // An empty later XML track has no scalar tracks and replaces nothing.
          if (!replaced.has(uuid)) { target.values.fill(0); replaced.add(uuid); }
          target.values[slot] = sample;
        } else {
          const contribution = Math.fround(sample * state.weight);
          const value = Math.fround(target.values[slot] + contribution);
          check(Number.isFinite(contribution) && Number.isFinite(value), 'Vertex pose accumulation overflows Float32', 'E_RANGE');
          target.values[slot] = value;
          target.normals?.add(slot, contribution);
        }
      }
    }
    const normalCommits = Array.from(pending.values(), target => target.normals?.finish()).filter(Boolean);
    return () => {
      for (const { influences, values } of pending.values()) {
        for (let slot = 0; slot < values.length; slot++) influences[slot] = values[slot];
      }
      for (const commit of normalCommits) commit();
    };
  };
  resources.set(root, { animations: library, prepare });
}

/**
 * Read original source vertex state identity, not serialized public metadata.
 * @param {THREE.Object3D} root - Original mesh or registered LOD wrapper.
 * @returns {object|undefined} Original names and transactional pose planner.
 * @internal
 */
export function meshVertexState(root) { return resources.get(root); }

/**
 * Associate a generated-LOD wrapper with the base vertex resource planner.
 * @param {THREE.Object3D} wrapper - Original entity LOD wrapper.
 * @param {THREE.Object3D} source - Original decoded base mesh.
 * @returns {void}
 * @internal
 */
export function aliasMeshVertexState(wrapper, source) {
  if (resources.has(source)) resources.set(wrapper, resources.get(source));
}

/**
 * Register complete original skeletal-LOD vertex-family planning, including a
 * base without vertex tracks whose matching alternate state has vertex tracks.
 * This does not grant independent native clones resource ownership.
 * @param {THREE.Object3D} root - Original assembled LOD resource.
 * @param {object[]} animations - Source state names accepted by this family.
 * @param {Function} prepare - Plans every matching source before one commit.
 * @returns {void}
 * @internal
 */
export function registerMeshVertexPlanner(root, animations, prepare) { resources.set(root, { animations, prepare }); }
