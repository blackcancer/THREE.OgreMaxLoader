import * as THREE from 'three';
import { SkinnedLine } from './skinned-line.js';
import { SkinnedPoints } from './skinned-points.js';
import { VertexSkinnedMesh } from './vertex-drawable.js';
import { prepareSkeletonBlender } from './skeleton-blend.js';
import { withResourceLifecycle } from './resource-lifecycle.js';
import { attr, check, child, children, integer, number, required, transform } from './xml.js';
import { configureInterpolation, interpolation, inverseQuaternion, sourceInterpolant } from './interpolation.js';
import { OgreBone } from './ogre-node.js';
import { animationBaseTime, animationReal, animationLength, resourceClockTrack } from './animation-base-time.js';
import { validateSkeletonXML } from './skeleton-xml.js';

/** Original entity skeleton identity, never inferred from alternate LOD children. @internal */
const meshSkeletons = new WeakMap();
const meshSkeletonStates = new WeakMap();
/** Local XML clips and their source-handle lookup, kept apart from baked Three.js tracks. @internal */
const skeletonAnimationSources = new WeakMap();

/**
 * Associate a resource LOD wrapper with its original entity skeleton. Alternate
 * manual resources keep independent records; copied metadata cannot select them.
 * @param {THREE.Object3D} wrapper - Original constructed LOD resource.
 * @param {THREE.Object3D} source - Original bound base resource.
 * @returns {void}
 * @internal
 */
export function aliasMeshSkeleton(wrapper, source) {
  const skeleton = meshSkeletons.get(source);
  if (skeleton) meshSkeletons.set(wrapper, skeleton);
  const states = meshSkeletonStates.get(source);
  if (states) meshSkeletonStates.set(wrapper, states);
}

/**
 * Read original decoded skeleton state planning, never public userData helpers.
 * Internal LOD assembly uses this identity to copy matching state without
 * confusing generated views, alternate bones or application metadata with the
 * main entity resource. Native clones do not acquire this record.
 * @param {THREE.Object3D} root - Original resource or registered LOD wrapper.
 * @returns {object|undefined} Original clips and rest-preserving pose planner.
 * @internal
 */
export function meshSkeletonState(root) { return meshSkeletonStates.get(root); }

/**
 * Apply a preflighted entity blend policy to its original main skeleton instance.
 * A private mutable policy is read by the rest-preserving planner on each
 * evaluation, including an already composed manual-LOD family planner and the
 * optional OgreMeshAnimationMixer. Generated views share that original instance;
 * alternate manual resources retain their independently decoded policies.
 * No clips, tracks, borrowed skeleton resources, rest poses or bone transforms
 * are changed. Missing main skeletons are a source no-op. Public metadata is
 * informational only; copying/editing it cannot change this private policy.
 * Plain THREE.AnimationMixer retains native blending, as before; source ordered
 * cumulative semantics require the existing explicit source helper/Ogre mixer.
 * @param {THREE.Object3D} root - Original decoded entity mesh/LOD wrapper.
 * @param {string|undefined} mode - Average/cumulative, or preserve resource mode.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for an invalid policy, E_RUNTIME for an override after unload.
 * @internal
 */
export function setMeshSkeletonBlendMode(root, mode) {
  if (mode === undefined) return;
  check(['average', 'cumulative'].includes(mode), 'Invalid entity skeleton blend policy');
  withResourceLifecycle(root, () => {
    const state = meshSkeletonStates.get(root);
    if (!state) return;
    state.blendPolicy.mode = mode;
    root.userData.ogreSkeletonBlendMode = mode;
  });
}

/**
 * Replace an assembled resource's private pose planner with its complete LOD
 * family planner, retaining original skeletal state names. Base resources keep
 * their own planner; public copied helpers never define controller ownership.
 * @param {THREE.Object3D} root - Registered original resource wrapper.
 * @param {Function} prepare - Validates all family poses and returns one commit.
 * @returns {void}
 * @internal
 */
export function registerMeshSkeletonPlanner(root, prepare) {
  const state = meshSkeletonStates.get(root);
  check(state && typeof prepare === 'function', 'Missing original skeleton planner', 'E_RUNTIME');
  meshSkeletonStates.set(root, { ...state, prepare });
}

/**
 * Resolve an attachment in the main entity skeleton, not the last same-named
 * bone encountered in a generated/manual LOD graph. Empty source names remain
 * valid. No skeleton on the main resource means no attachment target, even if
 * an alternate manual mesh happens to contain that bone. Native clones do not
 * acquire entity skeleton ownership from copied metadata.
 * @param {THREE.Object3D} root - Original mesh or constructed resource LOD.
 * @param {string} name - Exact source bone name.
 * @returns {THREE.Bone|undefined} Main skeleton bone or unresolved target.
 * @internal
 */
export function sourceSkeletonBone(root, name) { return meshSkeletons.get(root)?.bones.find(bone => bone.name === name); }

const transformScalars = Object.assign(Object.create(null), {
  position: ['x', 'y', 'z'], translate: ['x', 'y', 'z'], translation: ['x', 'y', 'z'],
  scale: ['factor', 'x', 'y', 'z'], rotation: ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ'],
  rotate: ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ']
});

/**
 * Copy recognized skeleton TRS blocks and convert supplied scalars to the pinned
 * reader's default Float32 Real before quaternion/vector arithmetic. Ignored
 * repeats still validate; opaque/unknown fields never gain numeric semantics.
 * Malformed tokens and finite-double/Float32 overflow reject before construction.
 * Underflow and signed zero remain source values. Bone rest orientations
 * normalize at node publication; keys retain source magnitude through sampling
 * and rebasing. Arithmetic is not bit-identical OGRE Float32 quaternion math.
 * @param {Element} node - Bone/keyframe owner, never mutated.
 * @returns {Element} Owned transform-only wrapper with rounded scalar tokens.
 * @throws {OgreMaxError} Invalid or overflowing recognized numeric values.
 * @internal
 */
function sourceSkeletonTransform(node) {
  const copy = node.cloneNode(false);
  const round = (element, fields) => {
    for (const field of fields) if (element.hasAttribute(field)) {
      const value = Math.fround(number(element, field));
      check(Number.isFinite(value), 'Skeleton transform scalar overflows Float32', 'E_RANGE');
      element.setAttribute(field, Object.is(value, -0) ? '-0' : String(value));
    }
  };
  for (const part of children(node)) {
    if (!Object.hasOwn(transformScalars, part.nodeName)) continue;
    const owned = part.cloneNode(true); round(owned, transformScalars[part.nodeName]);
    if (['rotation', 'rotate'].includes(part.nodeName)) for (const leaf of children(owned)) {
      if (leaf.nodeName === 'axis') round(leaf, ['x', 'y', 'z']);
      else if (leaf.nodeName === 'angle') round(leaf, ['value']);
    }
    copy.appendChild(owned);
  }
  return copy;
}

/**
 * Apply the skeleton reader's first canonical transform block per family.
 * Bone rest uses position/rotation; keys use translate/rotate; both use scale.
 * Existing local aliases remain fallback forms when the canonical block is
 * absent, with the first alias selected. The generic reader validates every
 * repeated transform before source selection so malformed ignored entries cannot
 * hide behind a valid first block. Unknown content remains vocabulary policy.
 * Selection uses an owned shallow wrapper and deep copies, never editing the
 * caller DOM. Uniform factor takes priority over selected scale components.
 * Scene-node transforms do not use this helper and retain last-write semantics.
 * Rest publication normalizes orientations; key publication retains magnitude.
 * @param {Element} node - Bone or skeleton keyframe transform owner.
 * @param {THREE.Object3D} object - Destination, reset to selected local TRS.
 * @param {boolean} [keyframe=false] - Select key rather than rest canonical names.
 * @returns {THREE.Object3D} The destination object.
 * @throws {OgreMaxError} For malformed transform numbers or rotations, including ignored repeats.
 */
function skeletonTransform(node, object, keyframe = false) {
  node = sourceSkeletonTransform(node);
  transform(node, new THREE.Object3D(), 'ogremax', 1, !keyframe);
  const selected = node.cloneNode(false);
  for (const [canonical, aliases] of [[keyframe ? 'translate' : 'position', ['position', 'translate', 'translation']], [keyframe ? 'rotate' : 'rotation', ['rotation', 'rotate']], ['scale', ['scale']]]) {
    const part = child(node, canonical) ?? children(node).find(part => aliases.includes(part.nodeName));
    if (part) selected.appendChild(part.cloneNode(true));
  }
  transform(selected, object, 'ogremax', 1, !keyframe);
  const scale = child(selected, 'scale');
  if (scale?.hasAttribute('factor')) object.scale.setScalar(number(scale, 'factor'));
  return object;
}

/**
 * Build a bone forest, inverse bind matrices and rest-relative animation clips.
 * Sparse IDs, implicit OGRE handles and multiple roots are supported;
 * names and IDs must be unique and handles remain below OGRE's 256-bone limit.
 * Bone/animation names default empty, animation lengths default zero and
 * skeletal key times default zero like the pinned reader. Empty names remain
 * valid lookup keys for hierarchy and tracks; duplicate empty names still fail.
 * Recognized rest/key transform scalars round to source Float32 before arithmetic,
 * including ignored repeats; finite-double overflow cannot hide in normalized axes.
 * All selected animation links decode nonempty resource references and finite
 * Float32 scales before any dependency is requested. Repeated resource names use
 * the first scale. Omitted scale is one; negative and zero scales remain valid.
 * Animation names and each clip's bone targets must also be unique, matching
 * OGRE's skeleton/animation factories instead of aliasing native bindings.
 * Clip lengths use finite default source Float32; explicit negative source
 * values reject before underflow rather than triggering native auto-fit.
 * Zero-keyframe skeleton tracks are source no-ops: clips retain duration and
 * source target identity without constructing empty native TRS tracks. Source
 * baseinfo still requires the matching reference target and a sampleable key.
 * Field-spelling preflight visits all known XML owners before construction,
 * including ignored repeated containers. Strict mode rejects unsupported fields;
 * permissive mode records source-preserving diagnostics without applying them.
 * Shared transform/interpolation extensions remain supported explicitly; this
 * preflight does not enforce DTD cardinality, requiredness or source ordering.
 * @param {Element} node - Skeleton root.
 * @param {{diagnostics: object[], strict: boolean}} [context] - Loader diagnostic
 * policy; omitted policy uses an independent permissive diagnostic list.
 * @returns {object} Bone forest, clip library and deferred link records.
 * @throws {OgreMaxError} For invalid hierarchy, names, IDs or animation data.
 */
export function skeleton(node, context = { diagnostics: [], strict: false }) {
  validateSkeletonXML(node, context);
  const links = children(child(node, 'animationlinks'), 'animationlink');
  const linkValues = new Map();
  for (const link of links) {
    const reference = required(link, 'skeletonName'), scale = Math.fround(number(link, 'scale', 1));
    check(Number.isFinite(scale), 'Linked animation transform overflow: source scale exceeds Float32', 'E_RANGE');
    if (!linkValues.has(reference)) linkValues.set(reference, { reference, scale });
  }
  let nextBoneHandle = 0;
  const bones = children(child(node, 'bones'), 'bone').map(n => {
    const bone = skeletonTransform(n, new OgreBone());
    bone.name = attr(n, 'name');
    const id = n.hasAttribute('id') ? integer(n, 'id', NaN) : nextBoneHandle;
    check(id < 256, `Bone handle ${id} exceeds OGRE's limit`, 'E_RANGE');
    bone.userData.index = id;
    nextBoneHandle = Math.max(nextBoneHandle, id + 1);
    return bone;
  });
  check(bones.length > 0, 'Missing bones', 'E_XML');
  check(new Set(bones.map(b => b.name)).size === bones.length, 'Duplicate bone name');
  check(new Set(bones.map(b => b.userData.index)).size === bones.length, 'Duplicate bone ID');
  const byName = new Map(bones.map(b => [b.name, b]));
  for (const relation of children(child(node, 'bonehierarchy'), 'boneparent')) {
    const bone = byName.get(attr(relation, 'bone'));
    const parent = byName.get(attr(relation, 'parent'));
    check(bone && parent, 'Unknown bone in hierarchy', 'E_RANGE');
    check(!bone.parent, 'Multiple parents for bone');
    for (let ancestor = parent; ancestor; ancestor = ancestor.parent) check(ancestor !== bone, 'Cycle in bone hierarchy');
    parent.add(bone);
  }
  const roots = bones.filter(b => !b.parent);
  for (const root of roots) root.updateMatrixWorld(true);
  bones.sort((a, b) => a.userData.index - b.userData.index);
  const result = new THREE.Skeleton(bones);
  const mode = attr(node, 'blendmode', 'average');
  check(['average', 'cumulative'].includes(mode), 'Unknown skeleton blend mode');
  const local = new Map();
  for (const animation of children(child(node, 'animations'), 'animation')) {
    const name = attr(animation, 'name');
    check(!local.has(name), 'Duplicate skeleton animation name');
    const length = animationLength(number(animation, 'length', 0));
    const modes = interpolation(animation);
    const info = child(animation, 'baseinfo');
    const base = info && { name: attr(info, 'baseanimationname') || name, time: animationReal(number(info, 'basekeyframetime')) };
    const targets = new Map();
    for (const track of children(child(animation, 'tracks'), 'track')) {
      const bone = byName.get(attr(track, 'bone'));
      check(bone, 'Unknown animation bone', 'E_RANGE');
      const handle = bone.userData.index;
      check(!targets.has(handle), 'Duplicate skeleton animation bone');
      targets.set(handle, keyTracks(child(track, 'keyframes'), bone, true, modes));
    }
    local.set(name, { name, length, targets, base, modes });
  }
  const data = { skeleton: result, animations: [], roots, links, linkValues: [...linkValues.values()],
    blendmode: mode, deferredBaseAnimations: [] };
  skeletonAnimationSources.set(data, { local });
  assembleSkeletonAnimations(data);
  return data;
}

/**
 * Rebase relative keys against one sample of the original source tracks.
 * Match targets by OGRE bone handle, including empty tracks. Remove the sampled
 * translation, premultiply the inverse rotation and divide by relative scale.
 * Work on owned clones so the same source keys can serve any number of bases.
 * @param {object} clip - Original XML clip description.
 * @param {object} reference - Original local or linked clip description.
 * @returns {Map<number, THREE.KeyframeTrack[]>} Relative tracks by source handle.
 * @throws {OgreMaxError} Invalid time, missing/empty base track, zero base scale
 * or Float32 overflow after rebasing.
 * @internal
 */
function rebaseAnimation(clip, reference) {
  const time = animationBaseTime(clip.base.time, reference.length);
  const targets = new Map();
  for (const [handle, source] of clip.targets) {
    const base = reference.targets.get(handle);
    check(base, 'Missing base animation track', 'E_RANGE');
    check(base.length > 0, 'Base animation track has no keyframes');
    const tracks = source.map((original, index) => {
      const track = original.clone(), sample = sourceInterpolant(base[index]).evaluate(time);
      if (index === 1) {
        const inverse = inverseQuaternion(new THREE.Quaternion().fromArray(sample));
        const rotation = new THREE.Quaternion();
        for (let i = 0; i < track.values.length; i += 4) {
          rotation.fromArray(track.values, i).premultiply(inverse).toArray(track.values, i);
        }
      } else for (let i = 0; i < track.values.length; i++) {
        const value = sample[i % 3];
        if (index === 0) track.values[i] -= value;
        else {
          check(value !== 0, 'Zero base scale');
          track.values[i] /= value;
        }
      }
      check(track.values.every(Number.isFinite), 'Rebased skeleton animation transform overflow', 'E_RANGE');
      return track;
    });
    targets.set(handle, tracks);
  }
  return targets;
}

/**
 * Compose relative XML keys with one destination bone's rest pose. Translation
 * and scale use the outer animation link's factor; rotations use the source
 * delta directly. This handles zero rest scale without dividing by the source
 * or destination bind scale. Cloned tracks keep their interpolation policy.
 * @param {THREE.KeyframeTrack[]} tracks - Relative position/rotation/scale tracks.
 * @param {THREE.Bone} bone - Destination bone resolved by OGRE handle.
 * @param {number} scale - Link's Float32 scale, or one for local playback.
 * @returns {THREE.KeyframeTrack[]} Independent UUID-bound native tracks.
 * @throws {OgreMaxError} E_RANGE if a native track value overflows Float32.
 * @internal
 */
function bindAnimationTracks(tracks, bone, scale) {
  return tracks.map((source, index) => {
    const track = source.clone();
    const property = ['position', 'quaternion', 'scale'][index];
    track.name = `${bone.uuid}.${property}`;
    const rest = bone[property];
    if (index === 1) {
      const rotation = new THREE.Quaternion();
      for (let i = 0; i < track.values.length; i += 4) rotation.fromArray(track.values, i).premultiply(rest).toArray(track.values, i);
    } else for (let i = 0; i < track.values.length; i++) {
      const value = track.values[i], component = rest.getComponent(i % 3);
      track.values[i] = index === 0 ? component + value * scale :
        component * (scale === 1 ? value : 1 + (value - 1) * scale);
    }
    check(track.values.every(Number.isFinite), 'Linked animation transform overflow', 'E_RANGE');
    return track;
  });
}

/**
 * Assemble local and linked animation libraries after all dependencies load.
 * Local names win, then the first linked skeleton that supplies a name wins.
 * Library entries keep the original relative keys for baseinfo and the
 * rebased relative keys for playback. Retargeting uses handles at each
 * destination and applies only the outer link's playback scale. Publish the
 * complete set after all base references and native track values validate.
 * With no dependencies supplied, parsing exposes unresolved local clip names
 * in deferredBaseAnimations and publishes the usable clips. A dependency can
 * carry a linked clip without the clip's handles existing in the dependency.
 * Those handles are checked when the clip is bound to the playing skeleton.
 * @param {object} data - Newly decoded skeleton.
 * @param {Array<{data: object, scale: number}>} [links] - Loaded sources in XML order.
 * Omit for dependency-free synchronous parsing. An empty array finalizes an
 * asynchronous parse without links.
 * @param {boolean} [linkSource=false] - Keep inherited clips unbound when this
 * skeleton supplies keys to another skeleton.
 * @returns {void}
 * @throws {OgreMaxError} For missing handles/references or invalid transforms.
 * @internal
 */
export function assembleSkeletonAnimations(data, links, linkSource = false) {
  const state = skeletonAnimationSources.get(data), originals = new Map(state.local), inherited = new Map();
  for (const link of links ?? []) {
    const { library } = skeletonAnimationSources.get(link.data);
    for (const [name, entry] of library) {
      if (originals.has(name)) continue;
      originals.set(name, entry.source);
      inherited.set(name, { ...entry, scale: link.scale });
    }
  }
  const library = new Map(), deferred = [];
  for (const [name, source] of state.local) {
    const reference = source.base && originals.get(source.base.name);
    if (source.base && !reference) {
      check(links === undefined && data.linkValues.length, 'Unknown base animation', 'E_RANGE');
      deferred.push(name);
      continue;
    }
    library.set(name, { source, targets: reference ? rebaseAnimation(source, reference) : source.targets });
  }
  for (const [name, entry] of inherited) library.set(name, entry);
  const bones = new Map(data.skeleton.bones.map(bone => [bone.userData.index, bone]));
  const animations = [];
  for (const { source, targets, scale } of library.values()) {
    if (linkSource && scale !== undefined) continue;
    const tracks = [], unscaled = [];
    for (const [handle, keys] of targets) {
      if (!keys.length) continue;
      const bone = bones.get(handle);
      check(bone, `Linked animation bone ID ${handle} missing`, 'E_RANGE');
      tracks.push(...bindAnimationTracks(keys, bone, scale ?? 1));
      if (scale !== undefined) unscaled.push(...bindAnimationTracks(keys, bone, 1));
    }
    const clip = new THREE.AnimationClip(source.name, source.length, tracks);
    clip.ogreInterpolation = source.modes;
    if (scale !== undefined) {
      clip.ogreLinkedScale = scale;
      clip.ogreUnscaledTracks = unscaled;
    }
    animations.push(clip);
  }
  state.library = library;
  data.animations = animations;
  data.deferredBaseAnimations = deferred;
}

/**
 * Create UUID-bound TRS tracks from timed XML keys.
 * XML scene-node tracks retain source deltas for the owned OGRE evaluator.
 * Relative skeleton translation adds rest; rotation premultiplies rest; scale
 * multiplies rest so native skinning tracks evaluate from the bind pose.
 * Tracks with zero keys return no native bindings, following source no-op
 * application. Skeleton/scene callers retain their source target identity.
 * Keys beyond the declared clip duration remain stored and influence interpolation
 * within its playback interval, as in AnimationTrack::createKeyFrame. Duration
 * belongs to the owning clip and must not truncate or rescale source timestamps.
 * Timestamps convert to default source Float32 before stable upper-bound insertion.
 * Skeleton key timestamps omitted in XML default to zero. The generic
 * node-track helper still requires explicit time when relative is false.
 * Repeated timestamps retain XML order and use the source-aware interpolant.
 * Quaternion keys preserve magnitude after rest multiplication. The native
 * factory normalizes final output, while owned source sampling retains it.
 * Sorting uses owned records and never rearranges the caller's DOM children.
 * @param {Element|undefined} node - Keyframes container or scene animation.
 * @param {THREE.Object3D} object - Target and rest transform.
 * @param {number} duration - Owning clip duration, not a maximum key timestamp.
 * @param {boolean} relative - Bake skeleton rest transforms into keys when true;
 * leave scene-node deltas unbaked when false.
 * @param {Element|undefined} [settings=node] - Animation interpolation settings owner.
 * @param {string} [defaultMode='linear'] - Source dialect's default interpolation.
 * @returns {THREE.KeyframeTrack[]}
 * @throws {OgreMaxError} For malformed/nonfinite timestamps or overflowing transforms.
 */
export function transformTracks(node, object, duration, relative, settings = node, defaultMode = 'linear') {
  const tracks = keyTracks(node, object, relative, interpolation(settings, defaultMode));
  return relative ? bindAnimationTracks(tracks, object, 1) : tracks;
}

/**
 * Decode native-shaped local keys before composing skeleton rest transforms.
 * Skeleton keys use the source Float32 decoder and allow an omitted time at
 * zero. The scene helper's existing transform defaults remain independent.
 * @param {Element|undefined} node - Owner of the keyframe elements.
 * @param {THREE.Object3D} object - Track naming target.
 * @param {boolean} relative - Select skeleton key semantics.
 * @param {{mode:string,rotation:string}} modes - Source interpolation.
 * @returns {THREE.KeyframeTrack[]} Relative keys with clone-safe sampling.
 * @throws {OgreMaxError} For malformed values or Float32 overflow.
 * @internal
 */
function keyTracks(node, object, relative, modes) {
  const rows = children(node, 'keyframe').map(frame => ({ frame, time: animationReal(number(frame, 'time', relative ? 0 : NaN)) }));
  if (rows.length === 0) return [];
  rows.sort((a, b) => a.time - b.time);
  const times = rows.map(row => row.time);
  const values = { position: [], quaternion: [], scale: [] };
  for (const { frame } of rows) {
    const pose = relative ? skeletonTransform(frame, new THREE.Object3D(), true) : transform(frame, new THREE.Object3D(), 'ogremax', 1, false);
    for (const property of Object.keys(values)) values[property].push(...pose[property].toArray());
  }
  return Object.entries(values).map(([property, data]) => {
    check(data.every(value => Number.isFinite(Math.fround(value))), 'Animation value exceeds finite float32 range', 'E_RANGE');
    const Track = property === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    return configureInterpolation(new Track(`${object.uuid}.${property}`, times, data), times, modes);
  });
}

/**
 * Replace weighted triangles, lines and points with valid bound native skinned objects.
 * A single bone forest is attached to a common root and shared by all submeshes.
 * All influence mappings validate before attaching bones, remapping buffers or
 * replacing any renderable. A missing bone in a later submesh leaves the earlier
 * submesh's source handles and graph unchanged; valid zero-weight slots map zero.
 * Same-name vertex/skeleton animations publish one native action clip, with
 * skeletal state duration and both track sets. Vertex tracks resolve copied
 * action time using their own resource duration; distinct names stay separate.
 * Original skeleton clips remain private to the skeletal-only source helper.
 * Native transforms, flags, hooks, custom shadow materials, existing children
 * and live morph arrays survive replacement. Only draw dispatch and skeleton
 * binding change. Every replacement is constructed before source indices,
 * parenting or the public state helper are changed; construction failure drains
 * fresh point-material variants without disposing borrowed materials/textures.
 * Triangle picking evaluates current bone/morph positions rather than cached
 * native rest/previous-pose bounds; source culling/query bounds remain unchanged.
 * @param {THREE.Group} root - Mesh parent in bind pose.
 * @param {THREE.Object3D[]} objects - Mutable ordered renderables.
 * @param {object} data - Parsed skeleton, roots and clips.
 * @returns {void}
 * @throws {OgreMaxError} For invalid influence/slot layouts, missing bone
 * references or foreign-parent weighted drawables. Influence errors precede
 * parent-identity validation; no source buffer or graph is changed by either.
 */
export function bindSkeleton(root, objects, data) {
  const ids = new Map(data.skeleton.bones.map((bone, i) => [bone.userData.index, i]));
  const mappings = new Map();
  for (const object of objects) {
    const indices = object.geometry.getAttribute('skinIndex');
    if (!indices) continue;
    const slots = Array.isArray(object.material) ? Array.from(object.material) : [object.material];
    check(slots.length > 0 && slots.every(material => material?.isMaterial), 'Invalid weighted drawable material slots');
    const weights = object.geometry.getAttribute('skinWeight');
    check(weights && indices.itemSize === 4 && weights.itemSize === 4 && indices.count === weights.count,
      'Invalid skeleton influence attribute layout', 'E_RANGE');
    const mappedIndices = new Uint16Array(indices.array.length);
    for (let k = 0; k < indices.array.length; k++) {
      if (weights.array[k] === 0) continue;
      const mapped = ids.get(indices.array[k]);
      check(mapped !== undefined, 'Influence references missing bone', 'E_RANGE');
      mappedIndices[k] = mapped;
    }
    mappings.set(object, mappedIndices);
  }
  for (const object of mappings.keys()) check(object.parent === root, 'Weighted drawable must belong to its mesh root');
  const blendPolicy = { mode: data.blendmode };
  const prepare = prepareSkeletonBlender({ ...data, get blendmode() { return blendPolicy.mode; } });
  const replacements = new Map();
  try {
    for (const object of mappings.keys()) {
      const skinned = object.isPoints ? new SkinnedPoints(object.geometry, object.material) : object.isLine ? new SkinnedLine(object.geometry, object.material, !!object.isLineSegments) : new VertexSkinnedMesh(object.geometry, object.material);
      replacements.set(object, skinned);
      // Native Object3D.copy omits executable hooks and JSON-serializes userData.
      // Use an empty metadata view, then preserve the original runtime references.
      const view = Object.create(object); view.userData = {};
      THREE.Object3D.prototype.copy.call(skinned, view, false);
      skinned.uuid = object.uuid;
      skinned.userData = object.userData;
      for (const key of ['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow', 'customDepthMaterial', 'customDistanceMaterial']) skinned[key] = object[key];
      if (object.morphTargetInfluences) skinned.morphTargetInfluences = object.morphTargetInfluences;
      if (object.morphTargetDictionary) skinned.morphTargetDictionary = object.morphTargetDictionary;
    }
  } catch (cause) {
    const released = new Set();
    for (const [source, replacement] of replacements) {
      const borrowed = new Set(Array.isArray(source.material) ? source.material : [source.material]);
      for (const material of Array.isArray(replacement.material) ? replacement.material : [replacement.material]) {
        if (borrowed.has(material) || released.has(material)) continue;
        released.add(material);
        try { material.dispose(); } catch { /* Preserve the construction failure. */ }
      }
    }
    throw cause;
  }
  root.userData.applyOgreSkeletonAnimations = states => withResourceLifecycle(root, () => prepare(states)());
  root.add(...data.roots);
  root.updateMatrixWorld(true);
  for (const [i, object] of objects.entries()) {
    const mapping = mappings.get(object);
    if (!mapping) continue;
    object.geometry.getAttribute('skinIndex').array.set(mapping);
    const skinned = replacements.get(object);
    skinned.bind(data.skeleton, root.matrixWorld);
    skinned.animations = data.animations;
    for (const descendant of [...object.children]) skinned.add(descendant);
    const position = root.children.indexOf(object);
    root.remove(object); root.add(skinned);
    root.children.splice(root.children.indexOf(skinned), 1);
    root.children.splice(position, 0, skinned);
    objects[i] = skinned;
  }
  root.animations = combinedMeshClips(root.animations, data.animations);
  meshSkeletons.set(root, data.skeleton);
  meshSkeletonStates.set(root, { animations: data.animations, prepare, blendPolicy });
}

/**
 * Unite same-name mesh vertex and skeleton animations into one native state.
 * OGRE Mesh::_initAnimationState initializes skeletal states first, then only
 * creates a vertex state when the name is absent. The skeletal action duration
 * therefore wins collisions; the vertex resource still resolves copied time
 * using its own duration. Distinct names remain independent. Source clips and
 * tracks are never mutated, and original skeleton helper libraries stay separate.
 * @param {THREE.AnimationClip[]} vertices - Original mesh vertex resource clips.
 * @param {THREE.AnimationClip[]} skeletal - Original skeleton resource clips.
 * @returns {THREE.AnimationClip[]} Unique-name playable mesh state clips.
 * @internal
 */
function combinedMeshClips(vertices, skeletal) {
  const used = new Set();
  const clips = vertices.map(vertex => {
    const bone = skeletal.find(clip => clip.name === vertex.name);
    if (!bone) return vertex;
    used.add(bone.name);
    const clip = new THREE.AnimationClip(bone.name, bone.duration,
      [...bone.tracks, ...vertex.tracks.map(track => resourceClockTrack(track, vertex.duration))], bone.blendMode);
    for (const key of Object.keys(bone)) if (key.startsWith('ogre')) clip[key] = bone[key];
    return clip;
  });
  return clips.concat(skeletal.filter(clip => !used.has(clip.name)));
}
