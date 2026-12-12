/** Per-action order and native sample, independent of r160 pool swaps. @internal */
const entries = new WeakMap();

/**
 * Track XML state activation for one mixer. OGRE removes and appends even
 * an already enabled state on setEnabled(true). Native play only activates
 * a newly scheduled action. Stopped actions remain outside composition.
 * Weak keys allow native uncache to release actions between frames.
 * @returns {function(THREE.AnimationAction):void} Install once per owned action.
 * @internal
 */
export function createActivationTracker() {
  let sequence = 0;
  return action => {
    const descriptor = Object.getOwnPropertyDescriptor(action, 'enabled');
    const play = action.play;
    const entry = { rank: 0, sample: 0 };
    entries.set(action, entry);
    let enabled = action.enabled;
    const get = () => enabled;
    const set = value => {
      enabled = value;
      if (value === true && action.isScheduled()) entry.rank = ++sequence;
    };
    Object.defineProperty(action, 'enabled', { configurable: true, enumerable: true, get, set });
    const activate = function() {
      const fresh = !this.isScheduled();
      const result = play.call(this);
      if (fresh && this === action) entry.rank = ++sequence;
      return result;
    };
    const ownPlay = Object.hasOwn(action, 'play');
    action.play = activate;
    entry.release = () => {
      const current = Object.getOwnPropertyDescriptor(action, 'enabled');
      if (current?.get === get && current.set === set) {
        Object.defineProperty(action, 'enabled', { ...descriptor, value: enabled });
      }
      if (action.play === activate) {
        if (ownPlay) action.play = play;
        else delete action.play;
      }
    };
  };
}

/**
 * Remove owned accessors while preserving application replacements.
 * @param {THREE.AnimationAction} action - Previously prepared XML action.
 * @returns {void}
 * @internal
 */
export function releaseActivation(action) {
  entries.get(action)?.release();
  entries.delete(action);
}

/**
 * Capture order before native rollback writes enabled flags in pool order.
 * @param {THREE.AnimationAction[]} actions - Current pool, possibly including foreign actions.
 * @returns {function():void} Restore original relative order and samples.
 * @internal
 */
export function captureActivation(actions) {
  const snapshot = actions.map(action => entries.get(action)).filter(Boolean)
    .map(entry => [entry, entry.rank, entry.sample]);
  return () => {
    for (const [entry, rank, sample] of snapshot) {
      entry.rank = rank;
      entry.sample = sample;
    }
  };
}

/**
 * Compare participating XML states by last activation.
 * @param {THREE.AnimationAction} left - First owned action.
 * @param {THREE.AnimationAction} right - Second owned action.
 * @returns {number} Signed difference in activation ranks.
 * @internal
 */
export function compareActivation(left, right) {
  return entries.get(left).rank - entries.get(right).rank;
}

/**
 * Remember the exact interpolant time, including reflected ping-pong endpoints
 * where the native loop counter may still identify the preceding half-cycle.
 * @param {THREE.AnimationAction} action - Owned XML action.
 * @param {number} time - Native sampler input after source clock rounding.
 * @returns {number} Unchanged sampler input.
 * @internal
 */
export function recordSample(action, time) {
  const entry = entries.get(action);
  if (entry) entry.sample = time;
  return time;
}

/**
 * Read the last native sample during the current mixer evaluation.
 * @param {THREE.AnimationAction} action - Active, enabled XML action.
 * @returns {number} Local interpolation time in seconds.
 * @internal
 */
export function sampleTime(action) {
  return entries.get(action).sample;
}
