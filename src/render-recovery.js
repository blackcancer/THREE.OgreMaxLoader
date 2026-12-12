import { check } from './xml.js';

const scopes = new WeakMap();
const callbacks = new WeakMap();
const beforeHooks = ['onBeforeRender', 'onBeforeShadow'];
const afterHooks = ['onAfterRender', 'onAfterShadow'];

/**
 * Determine whether a render is already using the scoped draw hooks.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @returns {boolean} True inside a guarded native render invocation.
 * @internal
 */
export function inRenderRecovery(renderer) {
  return Boolean(scopes.get(renderer)?.frames.length);
}

/**
 * Report a deferred failure only for the innermost active native draw.
 * A shadow pass can return normally while recovery is suppressing draws
 * after a caster callback failed. Such a pass cannot publish an atlas.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the current frame.
 * @returns {boolean} Whether a failure is pending on this frame.
 * @internal
 */
export function renderFrameFailed(renderer) {
  return scopes.get(renderer)?.frames.at(-1)?.failed === true;
}

/**
 * Resolve the underlying scene/object callback through temporary recovery guards.
 * A nested viewport can restore its own callback while the parent render still
 * owns the recovery scope. Unrelated application replacements remain distinct.
 * @param {Function} callback - Current render hook.
 * @returns {Function} Underlying callback identity.
 * @internal
 */
export function originalRenderCallback(callback) {
  while (callbacks.has(callback)) callback = callbacks.get(callback).original;
  return callback;
}

/**
 * Defer an intercepted failure until the current native render has unwound.
 * A separate flag preserves thrown undefined/null and the first failure identity.
 * @param {object} frame - Current synchronous render frame.
 * @param {*} error - Original thrown value, not necessarily an Error.
 * @returns {void}
 */
function fail(frame, error) {
  if (!frame.failed) { frame.failed = true; frame.error = error; }
}

/**
 * Defer an error from a loader-owned pass called within native rendering so
 * Three.js can finish unwinding its frame. Propagate directly outside a scope.
 * @param {THREE.WebGLRenderer} renderer - Renderer running the pass.
 * @param {*} error - Original synchronous failure.
 * @returns {void}
 * @throws {*} Original failure if there is no active recovery frame.
 * @internal
 */
export function reportRenderFailure(renderer, error) {
  const frame = scopes.get(renderer)?.frames.at(-1);
  if (!frame) throw error;
  fail(frame, error);
}

/**
 * Replace an owned hook while retaining its exact original property descriptor.
 * Configurable accessors are overridden, not assigned through an application
 * setter. Nonconfigurable properties must be writable data properties. Foreign
 * replacements are not undone when this scope ends.
 * @param {object} scope - Owned restoration registry.
 * @param {object} owner - Hook owner.
 * @param {string} key - Hook property.
 * @param {Function} wrapper - Temporary replacement.
 * @returns {void}
 * @throws {*} Unwritable property or descriptor restoration error.
 */
function replace(scope, owner, key, wrapper) {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  Object.defineProperty(owner, key, descriptor?.configurable === false ? { value: wrapper } :
    { value: wrapper, writable: true, configurable: true, enumerable: descriptor?.enumerable ?? true });
  scope.restores.push(() => {
    if (owner[key] !== wrapper) return;
    if (descriptor) Object.defineProperty(owner, key, descriptor);
    else delete owner[key];
  });
}

/**
 * Install a temporary callback boundary without replacing the application hook.
 * After hooks still run following failure, allowing paired application cleanup.
 * Scene before hooks run before r160 pushes its private stacks: their errors must
 * propagate immediately, not enter the draw-error escrow. Successful before hooks
 * refresh discovery to include generated passes and replaced material slots.
 * @param {object} scope - Renderer-local callback registry and nested frames.
 * @param {object} owner - Object3D or Material owning the callback.
 * @param {string} key - Native callback property.
 * @returns {void}
 * @throws {*} Installation errors or a scene-before callback's original failure.
 */
function guard(scope, owner, key) {
  let original = owner[key];
  if (typeof original !== 'function') return;
  const installed = callbacks.get(original);
  if (installed?.scope === scope && installed.owner === owner && installed.key === key) return;
  // A second renderer may synchronously render the same graph. Its wrapper must
  // call the application hook, not the first renderer's active failure boundary.
  original = originalRenderCallback(original);
  const wrapper = function (...args) {
    const frame = scope.frames[scope.frames.length - 1];
    if (!frame) return original.apply(this, args);
    if (owner.isScene && key === 'onBeforeRender') {
      const result = original.apply(this, args);
      discover(scope, frame.scene);
      return result;
    }
    const after = afterHooks.includes(key);
    if (frame.failed && !after) return;
    try {
      const result = original.apply(this, args);
      if (!after && owner.isObject3D) discoverMaterials(scope, owner);
      return result;
    } catch (error) { fail(frame, error); }
  };
  replace(scope, owner, key, wrapper);
  callbacks.set(wrapper, { scope, owner, key, original });
}

/**
 * Guard the current material slots after an object's before hook changes them.
 * This constant-size refresh avoids traversing the full scene for every draw.
 * @param {object} scope - Renderer-local recovery registry.
 * @param {THREE.Object3D} object - Renderable material owner.
 * @returns {void}
 * @throws {*} Material access or hook installation failure.
 */
function discoverMaterials(scope, object) {
  for (const slot of [object.material, object.customDepthMaterial, object.customDistanceMaterial]) {
    for (const material of Array.isArray(slot) ? slot : [slot]) {
      if (material) guard(scope, material, 'onBeforeRender');
    }
  }
}

/**
 * Discover current graph callbacks, including shadow-only replacement materials.
 * Only native hooks are wrapped; shader compiler failures escape into the guarded
 * buffer draw instead, so a failed compiler never continues with a partial shader.
 * @param {object} scope - Active synchronous recovery scope.
 * @param {THREE.Object3D|object} scene - Renderer argument; non-graphs pass through
 * without discovery so the original renderer retains validation authority.
 * @returns {void}
 * @throws {*} Callback property/graph access or installation failure.
 */
function discover(scope, scene) {
  // Preserve the wrapped renderer's argument validation/passthrough contract.
  // Lightweight render clients need not provide an Object3D traversal at all.
  if (typeof scene?.traverse !== 'function') return;
  scene.traverse(object => {
    for (const key of [...beforeHooks, ...afterHooks]) guard(scope, object, key);
    discoverMaterials(scope, object);
  });
}

/**
 * Restore every owned callback/method, preserving later application replacements.
 * Reverse order also unwinds multiple replacements of the same callback property.
 * @param {object} scope - Registry containing owned restoration operations.
 * @returns {{failed: boolean, error: *}} First restoration failure, if any.
 */
function restore(scope) {
  const result = { failed: false, error: undefined };
  for (const undo of scope.restores.reverse()) {
    try { undo(); } catch (error) { fail(result, error); }
  }
  return result;
}

/**
 * Keep r160's private render stacks balanced after intercepted synchronous errors.
 * The renderer has no finally around native drawing. Temporarily escrow errors
 * from Object3D/Material draw hooks, shadow hooks, clear and renderBufferDirect
 * (including shader compiler callbacks); suppress later clears/draws and before
 * hooks in that frame, let native after hooks and cleanup finish, then throw the
 * original value. Nested renders have independent frames: a caller can catch a
 * nested failure and continue its parent. Shadow updates are dirtied for retry.
 * Scene-before failures propagate immediately because r160 invokes that hook
 * before pushing either private stack. All temporary method/hook descriptors
 * return when the outer client exits, unless the application replaced them.
 * This does not undo drawn pixels, GPU uploads, counters or callback side effects.
 * Exceptions outside these boundaries (collection, sorting, native target resolve,
 * cleanup, context loss), asynchronous hooks and saved native method calls remain
 * outside this guarantee. No dependency source/private renderer field is edited.
 * @param {THREE.WebGLRenderer} renderer - Pinned r160 synchronous renderer.
 * @param {Function} work - Scoped synchronous work; promises are not awaited.
 * @returns {*} Original work result.
 * @throws {OgreMaxError} E_RUNTIME for missing required methods or unwritable hooks.
 * @throws {*} Original work failure, otherwise the first restoration failure.
 */
export function withRenderRecovery(renderer, work) {
  check(typeof renderer?.render === 'function' && typeof renderer.renderBufferDirect === 'function' &&
    typeof work === 'function', 'Native render recovery requires synchronous draw hooks', 'E_RUNTIME');
  let scope = scopes.get(renderer);
  if (!scope) {
    scope = { frames: [], restores: [], clients: 0 };
    try {
      const render = renderer.render;
      const wrapper = function (scene, ...args) {
        discover(scope, scene);
        const frame = { scene, failed: false, error: undefined };
        scope.frames.push(frame);
        let result;
        try { result = render.call(this, scene, ...args); }
        catch (error) { fail(frame, error); }
        finally { scope.frames.pop(); }
        if (frame.failed) {
          if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
          // Native shadow rendering clears per-light flags even when guarded
          // callbacks suppressed their draw. Manual-update lights need retry too.
          try { scene.traverse(object => {
            if (object.castShadow && object.shadow) object.shadow.needsUpdate = true;
          }); } catch { /* The intercepted primary failure remains authoritative. */ }
          throw frame.error;
        }
        return result;
      };
      replace(scope, renderer, 'render', wrapper);
      for (const key of ['renderBufferDirect', 'clear']) {
        const original = renderer[key];
        if (typeof original !== 'function') continue;
        const wrapper = function (...args) {
          const frame = scope.frames[scope.frames.length - 1];
          if (!frame) return original.apply(this, args);
          if (frame.failed) return;
          try { return original.apply(this, args); }
          catch (error) { fail(frame, error); }
        };
        replace(scope, renderer, key, wrapper);
      }
      scopes.set(renderer, scope);
    } catch (error) { restore(scope); throw error; }
  }
  scope.clients++;
  const result = { failed: false, error: undefined };
  let value;
  try { value = work(); } catch (error) { fail(result, error); }
  finally {
    if (--scope.clients === 0) {
      scopes.delete(renderer);
      const cleanup = restore(scope);
      if (cleanup.failed) fail(result, cleanup.error);
    }
  }
  if (result.failed) throw result.error;
  return value;
}
