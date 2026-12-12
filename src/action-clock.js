import { recordSample } from './animation-order.js';
import * as THREE from 'three';
import { animationReal } from './animation-base-time.js';

/** Private event identities normalized before deferred publication. @internal */
const preparedFinishEvents = new WeakSet();

/**
 * Apply the source endpoint enable/pause rule exactly once for an event.
 * Deferred notifications may reach the normal finish dispatcher after downstream
 * callbacks explicitly pause an action. Private event identity prevents that
 * later publication from clearing the application's intentional pause again.
 * Native foreign actions and non-finish events are not changed.
 * @param {object} event - Native notification or private deferred copy.
 * @param {Set<THREE.AnimationAction>} owned - XML actions owned by this mixer.
 * @returns {void}
 * @internal
 */
export function prepareAnimationFinish(event, owned) {
  if (event.type !== 'finished' || preparedFinishEvents.has(event)) return;
  if (owned.has(event.action) && event.action.loop === THREE.LoopOnce && event.action.clampWhenFinished) {
    event.action.paused = false;
    preparedFinishEvents.add(event);
  }
}

/**
 * Install default source Float32 accumulation on one owned XML node action.
 * The pinned Three.js r160 action still owns scheduling, scaled delta, loop/finish
 * events and transition weights. Its instance-local time-step hook rounds the
 * previous time, scaled increment and sum before native processing. Infinite
 * Repeat uses source fmod rather than native quotient subtraction, avoiding
 * large-clock cancellation; negative remainders add the duration in Float32.
 * Paused/zero increments retain native explicit-seek behavior. Finite repeats
 * and PingPong remain native extensions, with rounded time/results only.
 * A clamped nonloop endpoint already reached by native processing holds without
 * re-emitting finished. The paired instance finish handler removes native auto-
 * pause before listeners, keeping source enable state and allowing reverse motion.
 * No prototype or unrelated mixer is changed. Install once on a newly created
 * owned action; uncache/disposal remains native. Whole event/fade rollback and
 * rebuilding arbitrary cloned controllers require separate qualification.
 * @param {THREE.AnimationAction} action - Newly created owned XML node action.
 * @returns {void}
 * @throws {OgreMaxError} E_RANGE when source time, increment or sum overflows.
 */
export function installActionClock(action) {
  const update = action._updateTime;
  action._updateTime = function(delta) {
    const start = animationReal(this.time), step = animationReal(delta);
    const sum = animationReal(start + step);
    this.time = start;
    const duration = this.getClip().duration;
    if (this.loop === THREE.LoopOnce && this.clampWhenFinished && this._loopCount >= 0
      && ((start === duration && sum >= duration) || (start === 0 && sum <= 0))) return recordSample(this, start);
    const result = update.call(this, sum - start);
    if (this.loop === THREE.LoopRepeat && this.repetitions === Infinity && sum !== start && duration > 0) {
      let time = animationReal(sum % duration);
      if (time < 0) time = animationReal(time + duration);
      this.time = time;
      return recordSample(this, time);
    }
    this.time = animationReal(this.time);
    return recordSample(this, animationReal(result));
  };
}

/**
 * Keep owned nonloop XML states enabled and unpaused at their clamped endpoint.
 * OGRE setTimePosition clamps without changing enable state or introducing pause.
 * The instance dispatcher clears only Three's automatic clamp pause before
 * listeners run, so a listener's explicit pause/disable remains authoritative.
 * Native extension events/foreign actions pass through unchanged. Repeated hold
 * updates are suppressed by the owned clock, avoiding repeated finished events.
 * Install once after creating all XML actions. Disposal clears ownership and
 * restores the original dispatcher only if the application has not replaced it.
 * @param {THREE.AnimationMixer} mixer - Owned XML node mixer.
 * @param {Map<string,THREE.AnimationAction>} actions - Owned actions by clip UUID.
 * @returns {function():void} Idempotent cleanup without altering application overrides.
 */
export function installAnimationFinishHandling(mixer, actions) {
  const owned = new Set(actions.values()), dispatch = mixer.dispatchEvent;
  const handler = function(event) {
    prepareAnimationFinish(event, owned);
    return dispatch.call(this, event);
  };
  mixer.dispatchEvent = handler;
  return () => {
    owned.clear();
    if (mixer.dispatchEvent === handler) mixer.dispatchEvent = dispatch;
  };
}
