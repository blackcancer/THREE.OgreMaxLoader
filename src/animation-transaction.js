import { captureActivation } from './animation-order.js';
import { check } from './xml.js';
import { prepareAnimationFinish } from './action-clock.js';

const actionFields = ['time', 'timeScale', 'weight', 'enabled', 'paused', '_startTime',
  '_loopCount', '_effectiveWeight', '_effectiveTimeScale', '_weightInterpolant',
  '_timeScaleInterpolant', '_cacheIndex', '_byClipCacheIndex'];
const interpolantFields = ['_cachedIndex', '__cacheIndex', '_weightPrev', '_weightNext',
  '_offsetPrev', '_offsetNext'];

/**
 * Capture mutable r160 mixer evaluation state before an owned XML update.
 * Native fades/warps return interpolants to a swap-partitioned pool, change
 * action references and may persist a new timeScale. Saving only action.time
 * cannot restore a rejected frame. This snapshot retains pool ordering/indexes,
 * action scheduling/effective fields, interpolation endings/cache positions and
 * native binding accumulation buffers without replacing their identities.
 * Separate source-pose samplers join that snapshot. Restoration attempts every
 * captured field/buffer despite failures and throws its first error afterwards.
 * The scope is native evaluation of the existing mixer, not arbitrary callback
 * creation/uncaching of actions, changed track definitions or graph mutations.
 * No global prototypes or foreign mixers are patched. Implementation is tied
 * to the project's pinned Three.js r160 memory layout.
 * @param {THREE.AnimationMixer} mixer - Owned XML node-animation mixer.
 * @param {THREE.Interpolant[]} [extraInterpolants=[]] - Separate owned source-pose samplers.
 * @returns {function():void} Restore captured native evaluation state in place.
 * @throws {*} Original snapshot error; returned restoration throws its first assignment error after all attempts.
 * @internal
 */
export function captureAnimationEvaluation(mixer, extraInterpolants = []) {
  const restoreOrder = captureActivation(mixer._actions);
  const clock = { time: mixer.time, timeScale: mixer.timeScale, _accuIndex: mixer._accuIndex,
    _nActiveActions: mixer._nActiveActions, _nActiveBindings: mixer._nActiveBindings,
    _nActiveControlInterpolants: mixer._nActiveControlInterpolants };
  const pools = ['_actions', '_bindings', '_controlInterpolants'].map(key => [key, mixer[key].slice()]);
  const actions = mixer._actions.map(action => [action,
    Object.fromEntries(actionFields.map(key => [key, action[key]])),
    { ...action._interpolantSettings }]);
  const bindings = mixer._bindings.map(binding => [binding, {
    _cacheIndex: binding._cacheIndex, useCount: binding.useCount,
    referenceCount: binding.referenceCount, cumulativeWeight: binding.cumulativeWeight,
    cumulativeWeightAdditive: binding.cumulativeWeightAdditive
  }, binding.buffer.slice()]);
  const interpolants = new Set([...mixer._controlInterpolants, ...extraInterpolants]);
  for (const action of mixer._actions) for (const interpolant of action._interpolants) interpolants.add(interpolant);
  const samples = Array.from(interpolants, interpolant => [interpolant,
    Object.fromEntries(interpolantFields.filter(key => Object.hasOwn(interpolant, key))
      .map(key => [key, interpolant[key]])), interpolant.resultBuffer.slice()]);
  return () => {
    let failed = false, failure;
    const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    const assign = (object, state) => { for (const [key, value] of Object.entries(state)) attempt(() => { object[key] = value; }); };
    assign(mixer, clock);
    for (const [key, pool] of pools) {
      attempt(() => { mixer[key].length = pool.length; });
      for (let index = 0; index < pool.length; index++) attempt(() => { mixer[key][index] = pool[index]; });
    }
    for (const [action, state, settings] of actions) {
      assign(action, state); assign(action._interpolantSettings, settings);
    }
    restoreOrder();
    for (const [binding, state, buffer] of bindings) {
      assign(binding, state);
      for (let index = 0; index < buffer.length; index++) attempt(() => { binding.buffer[index] = buffer[index]; });
    }
    for (const [interpolant, state, buffer] of samples) {
      assign(interpolant, state);
      for (let index = 0; index < buffer.length; index++) attempt(() => { interpolant.resultBuffer[index] = buffer[index]; });
    }
    if (failed) throw failure;
  };
}

/**
 * Queue native loop/finish notifications until the owned frame commits.
 * Failure discards notifications, so retry cannot duplicate an externally
 * observed event for a frame that never became visible. The source endpoint
 * enable/pause adjustment still occurs during evaluation, before other actions.
 * On commit events retain generation order and the original dispatch receiver.
 * Listener errors propagate after commit, without rolling back already observed
 * state. Application dispatcher replacements made during evaluation are retained.
 * @param {THREE.AnimationMixer} mixer - Owned XML mixer.
 * @param {Map<string,THREE.AnimationAction>} actions - Source-owned actions.
 * @returns {{restore:function():void, publish:function():void}} Scoped event gate.
 * @throws {OgreMaxError} E_RUNTIME for a missing event dispatcher.
 * @internal
 */
export function deferAnimationEvents(mixer, actions) {
  const dispatch = mixer.dispatchEvent, events = [], owned = new Set(actions.values());
  const descriptor = Object.getOwnPropertyDescriptor(mixer, 'dispatchEvent');
  check(typeof dispatch === 'function', 'Invalid XML animation event dispatcher', 'E_RUNTIME');
  const collect = function(event) {
    const notification = { ...event };
    prepareAnimationFinish(notification, owned);
    events.push(notification);
  };
  mixer.dispatchEvent = collect;
  return {
    restore() {
      if (Object.getOwnPropertyDescriptor(mixer, 'dispatchEvent')?.value !== collect) return;
      if (descriptor) Object.defineProperty(mixer, 'dispatchEvent', descriptor);
      else delete mixer.dispatchEvent;
    },
    publish() { for (const event of events) dispatch.call(mixer, event); }
  };
}
