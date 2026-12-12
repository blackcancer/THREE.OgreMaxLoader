import { trackRenderDevice, releaseAfterRestore } from './context-recovery.js';
import { check } from './xml.js';

const records = new WeakMap();

/**
 * Register a CPU controller created after successful loading with its original
 * operation's teardown. Unregistered application resources need explicit local
 * controller disposal; no ownership is inferred from copied userData.
 * @param {object} value - Original bound graph or dependency root.
 * @param {Function} cleanup - Idempotent controller release, not GPU ownership.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for an already unloaded operation.
 * @internal
 */
export function registerResourceCleanup(value, cleanup) {
  assertResourceAlive(value);
  records.get(value)?.context.onRuntimeDispose(cleanup);
}

/**
 * Attempt one independent rollback step without replacing its primary failure.
 * Secondary errors enter the privately bound operation's diagnostics. A throwing
 * diagnostic observer cannot abort remaining restoration. Unregistered native
 * graphs still attempt cleanup but have no operation diagnostic destination.
 * @param {object} value - Original registered graph or runtime result.
 * @param {Function} restore - Synchronous independent restoration step.
 * @returns {void}
 * @internal
 */
export function attemptResourceRestore(value, restore) {
  try { restore(); }
  catch (cause) {
    try { records.get(value)?.context.diagnostics?.push({ code: 'E_RESTORE', cause }); } catch { /* Preserve the original runtime failure. */ }
  }
}

/**
 * Associate an operation result with its private ownership ledger. Descendants
 * receive liveness protection, not authority to dispose their whole operation.
 * Bind once loading finishes, before invoking application completion observers.
 * Native clones/copied userData do not acquire ownership or disposal authority.
 * @param {object} value - Returned graph, data object or material array.
 * @param {object} context - Owning resource operation.
 * @param {boolean} [disposable=true] - False for internal dependency graphs.
 * @returns {void}
 * @internal
 */
export function bindResourceLifecycle(value, context, disposable = true) {
  if (!value || typeof value !== 'object') return;
  if (value.isObject3D) value.traverse(node => records.set(node, { context, disposable: false }));
  records.set(value, { context, disposable });
  if (value.isObject3D && disposable) value.userData.disposeOgreResources = () => disposeOgreResources(value);
}

/**
 * Reject runtime use after owned resources have been released. Unregistered
 * application objects remain valid; copied metadata does not create a record.
 * @param {object} value - Graph or result participating in loader runtime work.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for a disposed operation.
 * @internal
 */
export function assertResourceAlive(value) {
  check(!records.get(value)?.context.disposed, 'Ogre resources have been disposed', 'E_RUNTIME');
}

/**
 * Protect a synchronous owned runtime operation against reentrant whole unload.
 * Nested work shares the operation count; all exit paths release the count.
 * @param {object} value - Registered graph/result, or an application graph.
 * @param {Function} work - Synchronous runtime work. Promises are not awaited.
 * @param {THREE.WebGLRenderer} [renderer] - Native device for managed drawing.
 * @returns {*} Original work result.
 * @throws {*} Disposed-operation error or original runtime failure.
 * @internal
 */
export function withResourceLifecycle(value, work, renderer) {
  assertResourceAlive(value);
  const contexts = new Set();
  const collect = node => {
    const context = records.get(node)?.context;
    if (!context) return;
    check(!context.disposed, 'Ogre resources have been disposed', 'E_RUNTIME');
    contexts.add(context);
  };
  collect(value);
  if (value?.isObject3D) value.traverse(collect);
  if (renderer) for (const context of contexts) trackRenderDevice(context, renderer);
  for (const context of contexts) context.runtimeUsers = (context.runtimeUsers ?? 0) + 1;
  try { return work(); } finally { for (const context of contexts) context.runtimeUsers--; }
}

/**
 * Unload exactly one successful loader operation, including runtime controllers
 * and resources no longer attached to its returned graph. Ownership is recorded
 * during construction, never inferred from application edits at disposal time.
 * Borrowed libraries/resources survive. Every registered teardown and allocation
 * is attempted once; the first failure is thrown after the drain, secondary
 * failures enter E_DISPOSE diagnostics. Repeated unload is harmless, including
 * after failed cleanup. The graph is not detached from an application parent;
 * remove it before rendering again. ImageBitmap/custom private CPU resources need
 * an adapter's explicit own() disposable. Native clones are not independent owners.
 * @param {THREE.Object3D|object|THREE.Material[]} value - Exact returned result.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for unknown/copied/descendant results or active runtime work.
 * @throws {*} First teardown failure after every registered cleanup is attempted.
 */
export function disposeOgreResources(value) {
  const record = value && typeof value === 'object' ? records.get(value) : undefined;
  check(record?.disposable && record.context.completed, 'Disposal requires an original completed loader result', 'E_RUNTIME');
  const { context } = record;
  if (context.disposed) return;
  check(!context.runtimeUsers, 'Cannot unload during active Ogre runtime work', 'E_RUNTIME');
  releaseAfterRestore(context, () => context.dispose());
}

/**
 * Install one operation-owned callback over an existing scene hook or
 * userData slot. Restore its original descriptor in reverse installation
 * order. Application replacements and deliberate deletions survive unload.
 * @param {object} context - Open resource operation.
 * @param {object} owner - Scene or userData record receiving the callback.
 * @param {string} key - Callback field.
 * @param {Function} callback - Exact function owned by this scope.
 * @returns {void}
 * @throws {TypeError} If the destination cannot be written.
 * @internal
 */
export function installOwnedCallback(context, owner, key, callback) {
  const prior = Object.getOwnPropertyDescriptor(owner, key);
  owner[key] = callback;
  context.onDispose(() => {
    if (Object.getOwnPropertyDescriptor(owner, key)?.value !== callback) return;
    if (prior) Object.defineProperty(owner, key, prior);
    else delete owner[key];
  });
}
