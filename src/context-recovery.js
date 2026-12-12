import { check } from './xml.js';

const devices = new WeakMap();

/**
 * Separate a target's device history from its owner. Retaining a disposed
 * target must not retain the entire loaded scene through its dispose hook.
 * @param {object} owner - Private operation or target collection.
 * @returns {Map} Original renderer property stores.
 * @internal
 */
function deviceHistory(owner) {
  if (!devices.has(owner)) devices.set(owner, new Map());
  return devices.get(owner);
}

/**
 * Remember the first r160 property store that can register native disposal
 * callbacks for a loaded result. The renderer survives a lost context while
 * the property store and renderer subsystems are replaced. Each operation
 * can be rendered on multiple devices. Keep a weak key for the operation.
 * @param {object} owner - Private resource ledger or render texture controller.
 * @param {THREE.WebGLRenderer} renderer - Renderer entering a managed draw.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME while a device is lost.
 * @internal
 */
export function trackRenderDevice(owner, renderer) {
  if (!renderer.isWebGLRenderer || !renderer.properties) return;
  check(!renderer.getContext().isContextLost(), 'WebGL context is lost', 'E_RUNTIME');
  const stores = deviceHistory(owner);
  if (!stores.has(renderer)) stores.set(renderer, renderer.properties);
}

/**
 * Three r160 keeps dispose callbacks from earlier WebGL contexts on geometry,
 * textures and targets. Those callbacks must run to unregister themselves,
 * but deleting a lost generation's handles in the restored context raises
 * INVALID_OPERATION. During synchronous owned release only, forward live
 * handles and nulls, and skip obsolete handles using WebGL's type predicates.
 * Never consume a GL error. Preserve property descriptors and nested scopes.
 * @param {object} owner - Operation or controller seen by trackRenderDevice.
 * @param {Function} release - Synchronous cleanup, including user listeners.
 * @param {boolean} [final=true] - Forget device records after whole-owner release.
 * @returns {*} Original cleanup result.
 * @throws {*} Original release failure after restoring the native methods.
 * @internal
 */
export function releaseAfterRestore(owner, release, final = true) {
  const stores = devices.get(owner);
  if (!stores) return release();
  try { return withDeviceHistory(stores, release); }
  finally {
    if (final) {
      stores.clear();
      devices.delete(owner);
    }
  }
}

/**
 * Forward disposal while preserving the original native hook descriptors.
 * @param {Map} stores - Original renderer property stores.
 * @param {Function} release - One synchronous cleanup.
 * @returns {*} Cleanup result.
 * @internal
 */
function withDeviceHistory(stores, release) {
  const cleanups = [];
  try {
    for (const [renderer, properties] of stores) {
      if (properties === renderer.properties) continue;
      const gl = renderer.getContext();
      if (gl.isContextLost()) continue;
      for (const type of ['Texture', 'Framebuffer', 'Renderbuffer', 'Buffer', 'VertexArray']) {
        const key = 'delete' + type, original = gl[key], valid = gl['is' + type];
        if (!original || !valid) continue;
        const descriptor = Object.getOwnPropertyDescriptor(gl, key);
        if (descriptor && !descriptor.configurable && !descriptor.writable) continue;
        const guard = function (handle) {
          if (this !== gl || handle == null || valid.call(gl, handle)) return original.call(this, handle);
        };
        if (!Reflect.defineProperty(gl, key, descriptor && !descriptor.configurable
          ? { value: guard } : { value: guard, configurable: true, writable: true })) continue;
        cleanups.push(() => {
          if (gl[key] !== guard) return;
          if (descriptor) Reflect.defineProperty(gl, key, descriptor);
          else Reflect.deleteProperty(gl, key);
        });
      }
    }
    return release();
  } finally {
    for (const restore of cleanups.reverse()) restore();
  }
}

/**
 * A Three.js setSize() also dispatches dispose, outside the final resource
 * drain. Scope obsolete handle checks to this loader-created target. A clone
 * keeps Three's prototype method and receives no link to this owner.
 * @param {object} owner - Private controller or loader operation.
 * @param {THREE.WebGLRenderTarget} target - Newly allocated owned target.
 * @returns {void}
 * @internal
 */
export function protectTargetResize(owner, target) {
  const dispose = target.dispose, stores = deviceHistory(owner);
  Object.defineProperty(target, 'dispose', {
    configurable: true, writable: true,
    value: function (...args) {
      return withDeviceHistory(stores, () => dispose.apply(this, args));
    }
  });
}

/**
 * Run application-owned GPU cleanup after WebGL context restoration.
 * Three.js r160 retains native disposal listeners from the lost device on
 * previously uploaded textures, render targets and geometry. Supply every
 * renderer that lost its context while using these resources. The loader
 * automatically guards its own managed disposal. This helper never infers
 * ownership or disposes any resource itself.
 *
 * The callback must release resources synchronously. During that call only,
 * replaceable WebGL deletion methods skip handles that fail the active
 * context's type check. Renderer disposal and unrelated application rendering
 * should happen outside this scope. Never call this on an active draw stack.
 * @param {THREE.WebGLRenderer|THREE.WebGLRenderer[]} renderers - Restored devices.
 * @param {Function} release - Caller-owned synchronous cleanup.
 * @returns {*} The cleanup callback's result.
 * @throws {OgreMaxError} E_RUNTIME for invalid or still-lost devices or a missing callback.
 * @throws {*} The callback's own error after method restoration.
 * @example
 * withOgreRestoredContextCleanup(renderer, () => {
 *   borrowedMaterial.dispose();
 *   borrowedTexture.dispose();
 * });
 */
export function withOgreRestoredContextCleanup(renderers, release) {
  const devices = Array.isArray(renderers) ? renderers : [renderers];
  check(devices.length && typeof release === 'function', 'Expected restored renderers and a cleanup callback', 'E_RUNTIME');
  const stores = new Map();
  for (const renderer of devices) {
    check(renderer?.isWebGLRenderer && renderer.properties && typeof renderer.getContext === 'function' &&
      renderer.getContext()?.isContextLost?.() === false, 'Expected a restored WebGL renderer', 'E_RUNTIME');
    stores.set(renderer, null);
  }
  return withDeviceHistory(stores, release);
}
