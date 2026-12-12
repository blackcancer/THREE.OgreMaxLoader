import { createActivationTracker, compareActivation, releaseActivation, sampleTime } from './animation-order.js';
import * as THREE from 'three';
import { assertResourceAlive, withResourceLifecycle, attemptResourceRestore } from './resource-lifecycle.js';
import { check } from './xml.js';
import { interpolateQuaternion, configureInterpolation, sourceInterpolant } from './interpolation.js';
import { animationReal } from './animation-base-time.js';
import { readNodeAnimationValues } from './node-animation-xml.js';
import { installActionClock, installAnimationFinishHandling } from './action-clock.js';
import { nodeInitialState } from './node-initial-state.js';
import { captureAnimationEvaluation, deferAnimationEvents } from './animation-transaction.js';

/** Installed controller ownership; application userData cannot counterfeit it. @internal */
const controllers = new WeakMap();
const disposers = new WeakMap();

/**
 * Dispose the privately registered current controller, never copied userData.
 * @param {THREE.Object3D|object} root - Owned graph identity.
 * @returns {void}
 * @throws {*} Original controller teardown failure.
 * @internal
 */
export function disposeAnimationStates(root) { disposers.get(root)?.(); }
/** First successful controller initial poses, retained across disposal/reinstall. @internal */
const controllerInitialStates = new WeakMap();

/**
 * Add one node's tracks to the scene's named animation. OgreMax permits the same
 * animation name on multiple nodes or multiple tracks on the same node. Scene
 * declarations append tracks while first duration/interpolation/state parameters
 * remain effective. Model creation keeps only the first same-name declaration.
 * Its owner decoder first resolves repeated model vectors, including per-slot
 * setting/key-family carry, and creates parent tracks before child nodes. Scene
 * declarations instead arrive at their original XML positions.
 * Clip duration converts to finite default source Float32, rejecting explicit
 * negative values before underflow and preserving valid zero-length clips.
 * OgreMax absent name/length/key time are empty/zero/zero; empty interpolation
 * retains default/previous model-slot settings. DotScene keeps required fields.
 * Every later declaration still validates numbers/modes/flags, including model
 * tracks ignored by source creation. DotScene creates every named animation anew
 * and rejects any duplicate scene-wide name, even identical declarations.
 * Zero-key declarations keep their node UUID in owned clip metadata instead of
 * generating empty native bindings; source initial-state reset still needs that
 * target. Model-instance root UUIDs are retargeted before state installation.
 * @param {THREE.Scene} root - Scene owning the shared animation library.
 * @param {Element|undefined} node - Animation element; optional with a decoded description.
 * @param {THREE.Object3D} target - Node receiving TRS deltas from its initial pose.
 * @param {'ogremax'|'dotscene'} dialect - Default state and interpolation dialect.
 * @param {'scene'|'model'} [sourceReader='scene'] - Published creation rule.
 * @param {object} [decoded] - CPU description already decoded/grammar-validated by the owner workflow.
 * @returns {void}
 * @throws {OgreMaxError} For invalid length, modes, state flags or duplicate DotScene names.
 */
export function nodeAnimation(root, node, target, dialect, sourceReader = 'scene', decoded) {
  const values = decoded || readNodeAnimationValues(node, { diagnostics: [], strict: false, sceneDialect: dialect });
  const { name, duration, settings, state } = values;
  const ogremax = dialect === 'ogremax';
  let clip = root.animations.find(value => value.name === name);
  if (clip) {
    check(ogremax, `Duplicate scene animation name ${name}`);
    if (sourceReader === 'model') {
      return;
    }
  } else {
    clip = new THREE.AnimationClip(name, duration, []);
    clip.ogreState = state;
    clip.ogreInterpolation = settings;
    root.animations.push(clip);
  }
  const rows = values.rows.slice().sort((a, b) => a.time - b.time), times = rows.map(row => row.time);
  const tracks = rows.length ? ['position', 'quaternion', 'scale'].map(property => {
    const Track = property === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    return configureInterpolation(new Track(`${target.uuid}.${property}`, times, rows.flatMap(row => row[property])), times, clip.ogreInterpolation);
  }) : [];
  clip.tracks.push(...tracks);
  if (tracks.length === 0) {
    clip.ogreEmptyNodeTargets ??= [];
    clip.ogreEmptyNodeTargets.push(target.uuid);
  }
}

/**
 * Install XML node animation states on the final public graph, after model-instance
 * UUID retargeting. A Three.js mixer owns action time, looping and fading, but
 * XML node transforms are composed from each node's source initial state with OGRE's
 * absolute action weights: translation adds, rotation multiplies in activation order,
 * and scale multiplies per axis. Three.js's normalized cross-action blend is not
 * used for the final XML pose. Disabled clips remain available for playback.
 * Exported publicly as installOgreAnimationStates for library-only loading.
 * Repeated installation of a live owned controller is a no-op: times, action
 * identity, caller settings and hooks survive. Disposal allows a fresh install
 * from the same private source initial states, without eagerly evaluating them.
 * Validate all node bindings/samplers before native action allocation; malformed
 * libraries leave an existing update hook and userData unchanged and may retry.
 * Disposal releases native bindings but preserves current animated TRS. It
 * restores the previous update hook only while still owning that property;
 * caller replacements are not overwritten. Old disposal handles cannot destroy
 * a reinstalled controller. Native resource clips are never auto-scheduled.
 * OgreMax scene animation blocks select identity initial state, even when empty;
 * model nodes do so only for nonempty effective vectors. Reused host nodes keep
 * their own final source initial-state rule. Snapshots precede OgreMax target
 * finalization; DotScene captures loaded/aimed TRS once, and unsnapshotted native
 * graphs retain first-install current TRS across reinstall. Installing
 * states does not evaluate key zero or change loaded TRS; the first updateOgre,
 * including delta zero, performs evaluation. No initial native finish event fires.
 * updateOgre(delta) advances the actions and applies this pose before tracking
 * and adapter updates. Actions are keyed by clip UUID, preserving independent
 * same-named model instances.
 * Empty XML node tracks have no samplers but still participate in target reset:
 * every scheduled/enabled action resets its targets before weighting, including
 * weight zero, as in SceneManager::_applySceneAnimations. Disabled/stopped actions
 * preserve manual edits. Empty model-root/child targets resolve on the final
 * graph, with the same missing-target and atomic weight-error guards as keyed
 * tracks. Native clip cloning/JSON does not preserve this custom state metadata;
 * general post-install clone/controller parity requires separate qualification.
 * Owned actions accumulate rounded Float32 previous time/increment/sum through
 * an instance-local r160 hook; infinite Repeat uses source signed fmod. Other
 * native mixers and prototype methods are unchanged. updateOgre failures restore
 * owned target poses, action time/enable/pause/loop/effective fields and mixer
 * time/accumulator index, fade/warp pools and native accumulation buffers.
 * Independent source-pose sampler caches/buffers also restore. Rollback attempts
 * every target component and world-cache refresh even after an earlier failure;
 * secondary E_RESTORE diagnostics preserve the original evaluation error.
 * Loop/finish events publish only after pose/controller commit; a rejected frame
 * emits none. Listener exceptions propagate after commit, without claiming to
 * undo effects already observed externally. Direct mixer.update remains native.
 * The same pose/clock transaction now includes downstream tracking/controller
 * callbacks. Target orientation/binding rollback is supplied by the imported
 * graph's controller owner; affected animated descendants refresh world caches
 * after restored TRS. Arbitrary adapter/application mutations and action-cache
 * changes made by callbacks are
 * not claimed transactional merely because an owned animation clock rolls back.
 * Nonloop XML states remain enabled/unpaused at clamped endpoints, matching
 * OGRE. A local finish dispatcher clears native auto-pause before callbacks;
 * listener-requested pauses/disable remain authoritative. Disposal clears that
 * ownership and restores the dispatcher without replacing application overrides.
 * Active owned state times and raw weights validate before mixer advancement,
 * preventing another action's finish callbacks on malformed input. Disabled or
 * unscheduled states are ignored. This preflight does not predict fades, warps,
 * callback mutations or overflow in composed transforms. Owned evaluation
 * rollback now includes native transitions; application effects remain outside
 * its guarantee. Recursive owned updates during evaluation reject E_RUNTIME.
 * @param {THREE.Object3D|object} root - Final scene/model/mesh or skeleton data.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for missing/unsupported XML node bindings;
 * sampler construction errors propagate unchanged before controller publication.
 */
export function installAnimationStates(root) {
  assertResourceAlive(root);
  if (!root?.isObject3D) return;
  if (controllers.has(root)) return;
  const clips = root.animations.filter(clip => clip.ogreState);
  if (!clips.length) return;
  const initial = new Map();
  const retainedInitial = controllerInitialStates.get(root);
  const remember = uuid => {
    const target = root.getObjectByProperty('uuid', uuid);
    check(target, `Missing XML node animation target ${uuid}`);
    if (!initial.has(target)) initial.set(target, retainedInitial?.get(target) || nodeInitialState(target));
    return target;
  };
  const bindings = clips.map(clip => {
    const targets = new Set((clip.ogreEmptyNodeTargets ?? []).map(remember));
    const tracks = clip.tracks.map(track => {
      const [uuid, property] = track.name.split('.');
      check(['position', 'quaternion', 'scale'].includes(property), `Unknown XML node track ${track.name}`);
      const target = remember(uuid); targets.add(target);
      return { target, property, sampler: sourceInterpolant(track) };
    });
    return { clip, targets, tracks };
  });
  const mixer = new THREE.AnimationMixer(root), actions = new Map();
  const trackActivation = createActivationTracker();
  for (const binding of bindings) {
    const { clip } = binding, action = mixer.clipAction(clip);
    trackActivation(action);
    installActionClock(action);
    action.setLoop(clip.ogreState.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = true;
    if (clip.duration === 0) action.timeScale = 0;
    action.enabled = clip.ogreState.enable;
    if (action.enabled) action.play();
    actions.set(clip.uuid, action); binding.action = action;
  }
  const disposeFinishHandling = installAnimationFinishHandling(mixer, actions);
  const applyStates = previous => {
    const pending = new Map();
    const active = bindings.filter(({ action }) => action.enabled && action.isScheduled())
      .sort((a, b) => compareActivation(a.action, b.action));
    for (const { clip, action, targets, tracks } of active) {
      for (const target of targets) if (!pending.has(target)) {
        const pose = initial.get(target);
        pending.set(target, { position: pose.position.clone(), quaternion: pose.quaternion.clone(), scale: pose.scale.clone() });
      }
      const weight = action.getEffectiveWeight();
      check(Number.isFinite(weight) && weight >= 0, 'Invalid XML node action weight');
      if (weight === 0) continue;
      for (const { target, property, sampler } of tracks) {
        const value = sampler.evaluate(sampleTime(action)), pose = pending.get(target);
        if (property === 'position') pose.position.addScaledVector(new THREE.Vector3().fromArray(value), weight);
        else if (property === 'quaternion') {
          const rotation = interpolateQuaternion(new THREE.Quaternion(), new THREE.Quaternion().fromArray(value), weight,
            clip.ogreInterpolation.rotation === 'spherical', true);
          pose.quaternion.multiply(rotation).normalize();
        } else {
          pose.scale.multiply(new THREE.Vector3().fromArray(value).subScalar(1).multiplyScalar(weight).addScalar(1));
        }
      }
    }
    for (const pose of pending.values()) {
      check([...pose.position, ...pose.quaternion, ...pose.scale].every(value => Number.isFinite(Math.fround(value))), 'XML node animation transform overflow', 'E_RANGE');
    }
    for (const [target] of initial) {
      const pose = pending.get(target) || previous.get(target);
      target.position.copy(pose.position);
      target.quaternion.copy(pose.quaternion);
      target.scale.copy(pose.scale);
    }
  };
  const update = root.userData.updateOgre;
  let disposed = false;
  let evaluating = false;
  root.userData.ogreAnimationMixer = mixer;
  root.userData.ogreAnimationActions = actions;
  const updateOwned = (delta = 0) => withResourceLifecycle(root, () => {
    check(Number.isFinite(delta) && delta >= 0, 'Invalid update delta');
    check(!evaluating, 'Recursive XML animation update', 'E_RUNTIME');
    if (!disposed) {
      for (const action of actions.values()) {
        if (!action.enabled || !action.isScheduled()) continue;
        animationReal(action.time);
        check(Number.isFinite(action.weight) && action.weight >= 0, 'Invalid XML node action weight');
      }
      const restoreEvaluation = captureAnimationEvaluation(mixer, bindings.flatMap(binding => binding.tracks.map(track => track.sampler)));
      const previous = new Map(Array.from(initial.keys(), target => [target, {
        position: target.position.clone(), quaternion: target.quaternion.clone(), scale: target.scale.clone()
      }]));
      const notifications = deferAnimationEvents(mixer, actions);
      evaluating = true;
      try { mixer.update(animationReal(delta)); applyStates(previous); if (update) update(delta); }
      catch (error) {
        attemptResourceRestore(root, restoreEvaluation);
        for (const [target, pose] of previous) {
          attemptResourceRestore(root, () => target.position.copy(pose.position));
          attemptResourceRestore(root, () => target.quaternion.copy(pose.quaternion));
          attemptResourceRestore(root, () => target.scale.copy(pose.scale));
        }
        for (const target of previous.keys()) attemptResourceRestore(root, () => target.updateWorldMatrix(true, true));
        attemptResourceRestore(root, notifications.restore);
        throw error;
      } finally {
        evaluating = false;
      }
      notifications.restore();
      notifications.publish();
    }
    if (disposed && update) update(delta);
  });
  root.userData.updateOgre = updateOwned;
  controllerInitialStates.set(root, initial);
  controllers.set(root, updateOwned);
  root.userData.disposeOgreAnimations = () => {
    if (disposed) return;
    check(!evaluating, 'Cannot dispose XML animations during evaluation', 'E_RUNTIME');
    disposed = true; controllers.delete(root); disposers.delete(root);
    const poses = Array.from(initial.keys(), target => [target, target.position.clone(), target.quaternion.clone(), target.scale.clone()]);
    let failed = false, failure;
    const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    attempt(() => mixer.stopAllAction()); attempt(() => mixer.uncacheRoot(root)); attempt(disposeFinishHandling);
    for (const { action } of bindings) attempt(() => releaseActivation(action));
    for (const [target, position, quaternion, scale] of poses) {
      attempt(() => { target.position.copy(position); target.quaternion.copy(quaternion); target.scale.copy(scale); });
    }
    for (const [target] of poses) attempt(() => target.updateWorldMatrix(true, true));
    attempt(() => { if (root.userData.updateOgre === updateOwned) {
      if (update) root.userData.updateOgre = update;
      else delete root.userData.updateOgre;
    } });
    if (failed) throw failure;
  };
  disposers.set(root, root.userData.disposeOgreAnimations);
}
