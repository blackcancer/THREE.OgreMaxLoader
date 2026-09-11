import * as THREE from 'three';
import { attr, check, child, children, integer, number, required, transform } from './xml.js';

/**
 * Build a bone forest, inverse bind matrices and rest-relative animation clips.
 * Sparse IDs and multiple roots are supported; names and IDs must be unique.
 * @param {Element} node - Skeleton root.
 * @returns {object}
 * @throws {OgreMaxError} For invalid hierarchy, names, IDs or animation data.
 */
export function skeleton(node) {
  const bones = children(child(node, 'bones'), 'bone').map(n => {
    const bone = transform(n, new THREE.Bone());
    bone.name = required(n, 'name');
    bone.userData.index = integer(n, 'id', NaN);
    return bone;
  });
  check(bones.length > 0, 'Missing bones', 'E_XML');
  check(new Set(bones.map(b => b.name)).size === bones.length, 'Duplicate bone name');
  check(new Set(bones.map(b => b.userData.index)).size === bones.length, 'Duplicate bone ID');
  const byName = new Map(bones.map(b => [b.name, b]));
  for (const relation of children(child(node, 'bonehierarchy'), 'boneparent')) {
    const bone = byName.get(required(relation, 'bone'));
    const parent = byName.get(required(relation, 'parent'));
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
  const animationNodes = children(child(node, 'animations'), 'animation');
  const animations = animationNodes.map(animation => {
    const length = number(animation, 'length', NaN);
    check(length >= 0, 'Negative animation length');
    const tracks = [];
    for (const track of children(child(animation, 'tracks'), 'track')) {
      const bone = byName.get(required(track, 'bone'));
      check(bone, 'Unknown animation bone', 'E_RANGE');
      tracks.push(...transformTracks(child(track, 'keyframes'), bone, length, true));
    }
    return new THREE.AnimationClip(required(animation, 'name'), length, tracks);
  });
  rebaseAnimations(animationNodes, animations, bones);
  return { skeleton: result, animations, roots, links: children(child(node, 'animationlinks'), 'animationlink'), blendmode: mode };
}

/**
 * Apply OGRE baseinfo once, using a snapshot of the original clips. Translation
 * offsets subtract; relative quaternions premultiply by the inverse base; scales
 * divide component-wise. Values are then recomposed with each bone's rest pose.
 * @param {Element[]} nodes Source animation elements aligned with clips.
 * @param {THREE.AnimationClip[]} clips Mutable generated clips.
 * @param {THREE.Bone[]} bones Bones providing rest transforms.
 * @returns {void}
 * @throws {OgreMaxError} Missing base animation/track or noninvertible scale.
 */
export function rebaseAnimations(nodes, clips, bones) {
  const originals = new Map(clips.map(clip => [clip.name, clip.clone()]));
  for (const [index, node] of nodes.entries()) {
    const info = child(node, 'baseinfo');
    if (!info) continue;
    const clip = clips[index];
    const base = originals.get(attr(info, 'baseanimationname', clip.name) || clip.name);
    check(base, 'Unknown base animation', 'E_RANGE');
    const time = number(info, 'basekeyframetime', NaN);
    check(time >= 0 && time <= base.duration, 'Invalid base keyframe time', 'E_RANGE');
    for (const track of clip.tracks) {
      const reference = base.tracks.find(t => t.name === track.name);
      check(reference, 'Missing base animation track', 'E_RANGE');
      const sample = reference.createInterpolant().evaluate(time);
      const [uuid, property] = track.name.split('.');
      const bone = bones.find(b => b.uuid === uuid);
      if (property === 'quaternion') {
        const rest = bone.quaternion;
        const delta = new THREE.Quaternion().fromArray(sample).premultiply(rest.clone().invert()).invert();
        for (let i = 0; i < track.values.length; i += 4) {
          new THREE.Quaternion().fromArray(track.values, i).premultiply(rest.clone().invert()).premultiply(delta).premultiply(rest).normalize().toArray(track.values, i);
        }
      } else for (let i = 0; i < track.values.length; i++) {
        const component = i % 3;
        const rest = bone[property].getComponent(component);
        if (property === 'position') track.values[i] += rest - sample[component];
        else { check(sample[component] !== 0, 'Zero base scale'); track.values[i] *= rest / sample[component]; }
      }
    }
  }
}

/**
 * Create UUID-bound TRS tracks from timed XML keys.
 * Relative translation adds rest; rotation premultiplies rest; scale multiplies rest.
 * @param {Element|undefined} node - Keyframes container or scene animation.
 * @param {THREE.Object3D} object - Target and rest transform.
 * @param {number} duration - Maximum key time in seconds.
 * @param {boolean} relative - Whether keys are relative to the rest pose.
 * @returns {THREE.KeyframeTrack[]}
 * @throws {OgreMaxError} For empty, unordered or out-of-duration keys.
 */
export function transformTracks(node, object, duration, relative) {
  const frames = children(node, 'keyframe');
  check(frames.length, 'Empty keyframes');
  const times = frames.map(f => number(f, 'time', NaN));
  check(times.every((t, i) => t >= 0 && t <= duration && (i === 0 || t > times[i - 1])), 'Invalid keyframe times');
  const values = { position: [], quaternion: [], scale: [] };
  for (const frame of frames) {
    const pose = transform(frame, new THREE.Object3D());
    if (relative) {
      pose.position.add(object.position);
      pose.quaternion.premultiply(object.quaternion).normalize();
      pose.scale.multiply(object.scale);
    }
    for (const property of Object.keys(values)) values[property].push(...pose[property].toArray());
  }
  return Object.entries(values).map(([property, data]) => {
    const Track = property === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    return new Track(`${object.uuid}.${property}`, times, data);
  });
}

/**
 * Replace weighted triangle Mesh objects with valid bound SkinnedMesh objects.
 * A single bone forest is attached to a common root and shared by all submeshes.
 * @param {THREE.Group} root - Mesh parent in bind pose.
 * @param {THREE.Object3D[]} objects - Mutable ordered renderables.
 * @param {object} data - Parsed skeleton, roots and clips.
 * @returns {void}
 * @throws {OgreMaxError} For nontriangle skinning or missing bone references.
 */
export function bindSkeleton(root, objects, data) {
  root.add(...data.roots);
  root.updateMatrixWorld(true);
  const ids = new Map(data.skeleton.bones.map((bone, i) => [bone.userData.index, i]));
  for (const [i, object] of objects.entries()) {
    const indices = object.geometry.getAttribute('skinIndex');
    if (!indices) continue;
    check(object.isMesh, 'Skinning is supported on triangle geometry only', 'E_UNSUPPORTED');
    const weights = object.geometry.getAttribute('skinWeight');
    for (let k = 0; k < indices.array.length; k++) {
      if (weights.array[k] === 0) { indices.array[k] = 0; continue; }
      const mapped = ids.get(indices.array[k]);
      check(mapped !== undefined, 'Influence references missing bone', 'E_RANGE');
      indices.array[k] = mapped;
    }
    const skinned = new THREE.SkinnedMesh(object.geometry, object.material);
    skinned.name = object.name;
    skinned.uuid = object.uuid; // vertex animation tracks retain their target
    skinned.userData = object.userData;
    skinned.bind(data.skeleton, root.matrixWorld);
    skinned.animations = data.animations;
    root.remove(object);
    root.add(skinned);
    objects[i] = skinned;
  }
  root.animations.push(...data.animations);
}
