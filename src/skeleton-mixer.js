import { createActivationTracker, compareActivation, releaseActivation, sampleTime } from './animation-order.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { meshSkeletonState } from './skeleton.js';
import { meshVertexState } from './vertex-state.js';
import { capturePoseNormals } from './pose-normals.js';
import { animationReal } from './animation-base-time.js';
import { installActionClock } from './action-clock.js';
import { captureAnimationEvaluation, deferAnimationEvents } from './animation-transaction.js';
import { assertResourceAlive, withResourceLifecycle, attemptResourceRestore, registerResourceCleanup } from './resource-lifecycle.js';

/** Private original-resource ownership and prepared action identities. @internal */
const controllers = new WeakMap();

/**
 * Snapshot graph TRS, live morph arrays and unique source pose-normal streams
 * before native evaluation or disposal.
 * Native actions can write both skeleton and same-name vertex tracks. Restoring
 * values in place preserves shared generated-LOD/pass deformation references.
 * Every component/cache restore is attempted; secondary failures do not replace
 * the original evaluation error. Arbitrary graph/application effects are outside
 * this transaction, as are action creation/uncaching during overridden methods.
 * @param {THREE.Object3D} root - Original mesh resource graph.
 * @returns {Function} Restore values and refresh world caches.
 * @internal
 */
function capturePose(root) {
  const restoreNormals = capturePoseNormals(root);
  const poses = [];
  root.traverse(object => poses.push({ object, position: object.position.clone(),
    quaternion: object.quaternion.clone(), scale: object.scale.clone(),
    influences: object.morphTargetInfluences?.slice() }));
  return () => {
    attemptResourceRestore(root, restoreNormals);
    for (const { object, position, quaternion, scale, influences } of poses) {
      attemptResourceRestore(root, () => object.position.copy(position));
      attemptResourceRestore(root, () => object.quaternion.copy(quaternion));
      attemptResourceRestore(root, () => object.scale.copy(scale));
      if (influences) for (let i = 0; i < influences.length; i++) {
        attemptResourceRestore(root, () => { object.morphTargetInfluences[i] = influences[i]; });
      }
    }
    for (const { object } of poses) attemptResourceRestore(root, () => object.updateWorldMatrix(true, false));
  };
}

/**
 * Three.js-compatible action clock with source XML skeleton/vertex composition.
 * Native actions retain scheduling, looping, fades, crossfades and warps, while
 * final bone poses use XML average/cumulative weights, ordered rotations and
 * linked-resource scale rules. Original manual LOD skeletons are planned before
 * any source pose commits; generated views share the sole original skeleton.
 * This optional mixer does not patch THREE.AnimationMixer or schedule clips
 * automatically, and must not drive bones concurrently with another evaluator.
 * Vertex poses accumulate unnormalized state weights; morph streams use the last
 * enabled nonempty target track, independent of its weight. Sparse absolute pose
 * normals finalize by accumulated length before skinning without changing native
 * base/delta buffers. They join rollback and share original generated LOD/pass
 * views. Each source resource
 * retains its own sampling duration in same-name skeletal/vertex and manual-LOD
 * families. XML node animation states retain their separate scene controller.
 * Actions accept only original resource clips (or their exact names), the same
 * local root and normal native blend mode. Other mixers, arbitrary clones and
 * additive conversions are not silently certified as original XML resources.
 * Rejected updates restore graph poses, native clocks/buffers/fade/warp pools and
 * suppress loop/finish notifications. Successful listener errors are post-commit.
 * Resource unload disposes the controller; explicit dispose preserves live pose.
 * @extends THREE.AnimationMixer
 */
export class OgreMeshAnimationMixer extends THREE.AnimationMixer {
  /**
   * @param {THREE.Object3D} root - Original decoded animated mesh or LOD wrapper.
   * @throws {OgreMaxError} E_RUNTIME for missing original state or unloaded data.
   */
  constructor(root) {
    check(root?.isObject3D && (meshSkeletonState(root) || meshVertexState(root)), 'Mixer requires an original animated mesh resource', 'E_RUNTIME');
    assertResourceAlive(root);
    super(root);
    controllers.set(this, { root, state: meshSkeletonState(root), vertices: meshVertexState(root), clips: new Set(root.animations),
      actions: new Map(), prepared: new WeakSet(), trackActivation: createActivationTracker(),
      evaluating: false, disposed: false, commits: 0 });
    registerResourceCleanup(root, () => this.dispose());
  }

  /**
   * Create/reuse an unscheduled native action and prepare its source Real clock.
   * Zero-duration clips freeze time without disabling their rest/key evaluation.
   * Recreated actions after native uncaching receive their own preparation.
   * @param {THREE.AnimationClip|string} clip - Original resource clip or exact name.
   * @param {THREE.Object3D} [optionalRoot] - Only this mixer's original root.
   * @param {number} [blendMode=THREE.NormalAnimationBlendMode] - Native normal mode.
   * @returns {THREE.AnimationAction} Caller-controlled native action.
   * @throws {OgreMaxError} E_RUNTIME for foreign/root/additive/disposed bindings.
   */
  clipAction(clip, optionalRoot, blendMode = THREE.NormalAnimationBlendMode) {
    const owner = controllers.get(this);
    check(!owner.disposed && !owner.evaluating, 'Mesh mixer cannot create actions now', 'E_RUNTIME');
    return withResourceLifecycle(owner.root, () => {
      const selected = typeof clip === 'string' ? [...owner.clips].find(value => value.name === clip) : clip;
      check(owner.clips.has(selected) && (optionalRoot === undefined || optionalRoot === owner.root)
        && blendMode === THREE.NormalAnimationBlendMode && selected.blendMode === THREE.NormalAnimationBlendMode,
      'Mesh mixer requires an original normal-mode clip/root', 'E_RUNTIME');
      const action = super.clipAction(selected, optionalRoot, blendMode);
      if (!owner.prepared.has(action)) {
        installActionClock(action); owner.prepared.add(action);
        const play = action.play;
        action.play = function() {
          check(!owner.disposed && !owner.evaluating && owner.actions.get(selected.uuid) === this,
            'Mesh action cannot activate now', 'E_RUNTIME');
          return withResourceLifecycle(owner.root, () => play.call(this));
        };
        owner.trackActivation(action);
        action.clampWhenFinished = true;
        if (selected.duration === 0) action.timeScale = 0;
      }
      const previous = owner.actions.get(selected.uuid);
      if (previous && previous !== action) releaseActivation(previous);
      owner.actions.set(selected.uuid, action);
      return action;
    });
  }

  /**
   * Advance native clocks/transitions and publish source bone/vertex composition.
   * Signed delta supports reverse playback; active times/raw/effective weights
   * and native mixer scale validate before source publication. Source animation
   * states follow activation order, independent of native action pool swaps.
   * Fresh play and each scheduled enabled=true assignment append the state.
   * @param {number} delta - Finite source Float32 elapsed seconds, possibly negative.
   * @returns {OgreMeshAnimationMixer} This mixer.
   * @throws {*} Validation/evaluation failure after owned rollback attempts.
   */
  update(delta) {
    const owner = controllers.get(this);
    check(!owner.disposed && !owner.evaluating, 'Mesh mixer cannot update now', 'E_RUNTIME');
    return withResourceLifecycle(owner.root, () => {
      check([delta, this.time, this.timeScale].every(Number.isFinite), 'Invalid mesh mixer clock');
      const step = animationReal(delta); animationReal(this.time); animationReal(this.timeScale);
      for (const action of this._actions.slice(0, this._nActiveActions)) {
        check(owner.prepared.has(action) && owner.actions.get(action.getClip().uuid) === action,
          'Foreign or replaced action in mesh mixer', 'E_RUNTIME');
        check(typeof action.enabled === 'boolean' && typeof action.paused === 'boolean'
          && typeof action.clampWhenFinished === 'boolean', 'Invalid mesh action flags');
        if (!action.enabled) continue;
        check([action.time, action.timeScale].every(Number.isFinite), 'Invalid mesh action clock');
        check([THREE.LoopOnce, THREE.LoopRepeat, THREE.LoopPingPong].includes(action.loop)
          && (action.repetitions === Infinity || (Number.isInteger(action.repetitions) && action.repetitions >= 0)),
        'Invalid mesh action loop/repetition');
        animationReal(action.time); animationReal(action.timeScale);
        check(Number.isFinite(action.weight) && Number.isFinite(Math.fround(action.weight))
          && action.weight >= 0, 'Invalid mesh action weight');
      }
      const restoreEvaluation = captureAnimationEvaluation(this), restorePose = capturePose(owner.root);
      const notifications = deferAnimationEvents(this, owner.actions);
      owner.evaluating = true;
      try {
        super.update(step);
        const states = this._actions.slice(0, this._nActiveActions)
          .filter(action => action.enabled)
          .sort(compareActivation)
          .map(action => ({ name: action.getClip().name,
            time: sampleTime(action),
            weight: action.getEffectiveWeight() }));
        const commits = [];
        for (const resource of [owner.state, owner.vertices]) {
          if (!resource) continue;
          const available = new Set(resource.animations.map(clip => clip.name));
          commits.push(resource.prepare(states.filter(state => available.has(state.name))));
        }
        for (const commit of commits) commit();
        owner.root.updateMatrixWorld(true);
      } catch (error) {
        attemptResourceRestore(owner.root, restoreEvaluation); restorePose();
        attemptResourceRestore(owner.root, notifications.restore);
        throw error;
      } finally { owner.evaluating = false; }
      owner.commits++;
      notifications.restore(); notifications.publish();
      return this;
    });
  }

  /**
   * Seek through the same validated source-pose transaction as update().
   * Native setTime resets all action times before update; the outer snapshot
   * ensures a rejected seek also restores those pre-reset clocks.
   * @param {number} time - Finite nonnegative absolute mixer seconds.
   * @returns {OgreMeshAnimationMixer} This mixer.
   * @throws {*} Invalid seek or evaluation failure after clock restoration.
   */
  setTime(time) {
    const owner = controllers.get(this);
    check(!owner.disposed && !owner.evaluating, 'Mesh mixer cannot seek now', 'E_RUNTIME');
    return withResourceLifecycle(owner.root, () => {
      check(Number.isFinite(time) && time >= 0, 'Invalid mesh mixer seek');
      const value = animationReal(time), restore = captureAnimationEvaluation(this), commits = owner.commits;
      try { return super.setTime(value); }
      catch (error) {
        if (owner.commits === commits) attemptResourceRestore(owner.root, restore);
        throw error;
      }
    });
  }

  /**
   * Release native action/binding caches without owning geometry or skeletons.
   * Idempotent after resource unload; active evaluation rejects reentrant release.
   * Every teardown is attempted and live TRS/morph values are preserved.
   * @returns {void}
   * @throws {*} First native teardown error after all cleanup attempts.
   */
  dispose() {
    const owner = controllers.get(this);
    if (owner.disposed) return;
    check(!owner.evaluating, 'Cannot dispose an active mesh mixer', 'E_RUNTIME');
    const restore = capturePose(owner.root); owner.disposed = true;
    let failed = false, failure;
    for (const release of [() => this.stopAllAction(), () => this.uncacheRoot(owner.root)]) {
      try { release(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    for (const action of owner.actions.values()) {
      try { releaseActivation(action); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    restore(); owner.actions.clear();
    if (failed) throw failure;
  }
}

/**
 * Skeletal-only constructor contract for the source-aware mesh mixer.
 * Retains the previously exported API while also composing any XML vertex
 * animation on that original skeletal resource through the shared planner.
 * @extends OgreMeshAnimationMixer
 */
export class OgreSkeletonAnimationMixer extends OgreMeshAnimationMixer {
  /**
   * @param {THREE.Object3D} root - Original decoded skeletal mesh/LOD resource.
   * @throws {OgreMaxError} E_RUNTIME for a non-skeletal or copied resource.
   */
  constructor(root) {
    check(root?.isObject3D && meshSkeletonState(root), 'Mixer requires an original skeletal mesh resource', 'E_RUNTIME');
    super(root);
  }
}
