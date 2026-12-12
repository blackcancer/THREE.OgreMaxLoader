import * as THREE from 'three';
import { check } from './xml.js';
import { interpolateQuaternion, sourceInterpolant } from './interpolation.js';
import { animationBaseTime } from './animation-base-time.js';

/**
 * Explicit OGRE skeleton-state evaluator over native Three.js clips and bones.
 * Supplied absolute times use Animation::_getTimeIndex's default Float32 rule:
 * strictly beyond a positive duration wraps, equality keeps its endpoint and
 * zero duration never divides. Applications still own clock accumulation; this
 * is clip application, not AnimationState's loop/clamp time-position setter.
 * The local state API retains its nonnegative-time guard. All supplied states
 * validate/resolve before any bone changes, including zero-weight states, and
 * caller state objects are never mutated. Source times may still clamp to keys
 * when the resolved time is outside the stored key range.
 * Average mode normalizes total weights above one, cumulative mode never does.
 * Evaluation is atomic: invalid states, tracks or non-finite GPU transforms
 * throw without changing any bone. Successful evaluation replaces all poses.
 * @param {object} data - Parsed skeleton data, including XML blendmode and clips.
 * @returns {function(object[]):void} Apply ordered {name,time,weight} states.
 */
export function skeletonBlender(data) {
  const prepare = prepareSkeletonBlender(data);
  return states => prepare(states)();
}

/**
 * Create a source-pose planner retaining original rest poses. Planning validates
 * and samples every state without changing bones; its returned synchronous
 * commit applies the complete pose. Mesh LOD families can plan every independent
 * skeleton before publishing any pose, so a late alternate-resource numeric
 * failure cannot partially animate the main resource. This does not roll back
 * arbitrary application overrides of native Vector/Quaternion copy methods.
 * @param {object} data - Original decoded skeleton and source clips.
 * @returns {function(object[]):Function} Plan states, returning a pose commit.
 * @throws {OgreMaxError} Invalid states, tracks or finite-float32 transforms.
 * @internal
 */
export function prepareSkeletonBlender(data) {
  const rest = new Map(data.skeleton.bones.map(bone => [bone.uuid, {
    bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone()
  }]));
  return states => {
    check(Array.isArray(states), 'Expected skeleton animation states');
    const prepared = Array.from(states).map(state => {
      check(state !== null && typeof state === 'object', 'Invalid skeleton animation state');
      const clip = data.animations.find(clip => clip.name === state.name);
      check(clip, `Unknown skeleton animation ${state.name}`);
      check(Number.isFinite(state.time) && state.time >= 0 && Number.isFinite(state.weight) && state.weight >= 0, 'Invalid skeleton animation time/weight');
      return { ...state, clip, time: animationBaseTime(state.time, clip.duration) };
    });
    const total = prepared.reduce((sum, state) => sum + state.weight, 0);
    check(Number.isFinite(total), 'Skeleton animation weights overflow');
    const factor = data.blendmode === 'average' && total > 1 ? 1 / total : 1;
    const pending = new Map(Array.from(rest, ([uuid, pose]) => [uuid, {
      position: pose.position.clone(), quaternion: pose.quaternion.clone(), scale: pose.scale.clone()
    }]));
    for (const state of prepared) {
      const weight = state.weight * factor;
      if (weight === 0) continue;
      const linkedScale = state.clip.ogreLinkedScale ?? 1;
      for (const track of state.clip.ogreUnscaledTracks || state.clip.tracks) {
        const [uuid, property] = track.name.split('.');
        const pose = rest.get(uuid);
        check(pose, 'Skeleton track targets an unknown bone');
        const target = pending.get(uuid);
        const sample = sourceInterpolant(track).evaluate(state.time);
        if (property === 'position') {
          target.position.addScaledVector(new THREE.Vector3().fromArray(sample).sub(pose.position), weight * linkedScale);
        } else if (property === 'quaternion') {
          const delta = pose.quaternion.clone().invert().multiply(new THREE.Quaternion().fromArray(sample));
          const rotation = interpolateQuaternion(new THREE.Quaternion(), delta, weight, state.clip.ogreInterpolation?.rotation === 'spherical', true);
          target.quaternion.multiply(rotation).normalize();
        } else {
          check(property === 'scale', 'Unknown skeleton track property');
          for (let i = 0; i < 3; i++) {
            const base = pose.scale.getComponent(i);
            const delta = base === 0 ? 1 : sample[i] / base;
            target.scale.setComponent(i, target.scale.getComponent(i) * (1 + (delta - 1) * (linkedScale === 1 ? weight : linkedScale)));
          }
        }
      }
    }
    for (const target of pending.values()) {
      check([...target.position, ...target.quaternion, ...target.scale].every(value => Number.isFinite(Math.fround(value))), 'Skeleton animation transform overflow');
    }
    return () => {
      for (const [uuid, target] of pending) {
        const { bone } = rest.get(uuid);
        bone.position.copy(target.position);
        bone.quaternion.copy(target.quaternion);
        bone.scale.copy(target.scale);
      }
    };
  };
}
