import { check } from './xml.js';
import { withResourceLifecycle } from './resource-lifecycle.js';
import { captureTerrainLOD, updateTerrainLOD, disposeTerrainLOD } from './terrain-lod.js';
import { captureTerrainComposite, updateTerrainComposite, disposeTerrainComposite } from './terrain-composite.js';
import { captureTerrainMorph, updateTerrainMorph, disposeTerrainMorph } from './terrain-morph.js';

const active = new Set(), contexts = new WeakMap();

/**
 * Detect overlapping live scene/page scopes through native parent identities.
 * Descendant teardown cannot bypass a parent's update guard (or vice versa).
 * Parent cycles reject rather than hanging while comparing scopes.
 * @param {THREE.Object3D} root - Requested terrain scope.
 * @returns {boolean} Whether an active scope is equal, ancestor or descendant.
 * @internal
 */
function scopeActive(root) {
  const contains = (parent, child) => {
    const seen = new Set();
    for (let node = child; node; node = node.parent) {
      check(!seen.has(node), 'Cyclic terrain parent chain', 'E_RUNTIME'); seen.add(node);
      if (node === parent) return true;
    }
    return false;
  };
  return Array.from(active).some(scope => contains(scope, root) || contains(root, scope));
}

/**
 * Update XML terrain geometry LOD, composite techniques and morph programs as
 * one owned transaction before render collection. A later stage's rejection
 * restores preceding visibility/material/uniform/cache state and discards only
 * variants created by this failed update. Application callback side effects and
 * shader compilation after collection are outside this CPU transaction. All
 * restorations are attempted; the primary error is preserved and secondary
 * failures enter the bound operation's E_RESTORE diagnostics.
 * @param {THREE.Object3D} root - Imported scene or registered page subtree.
 * @param {THREE.Camera} camera - Render camera, with optional source LOD camera.
 * @param {THREE.WebGLRenderer} renderer - Physical viewport provider.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for recursive/overlapping-scope updates.
 * @throws {*} Original planning/assignment error after rollback attempts.
 */
export function updateOgreTerrain(root, camera, renderer) {
  return withResourceLifecycle(root, () => updateTerrainRuntime(root, camera, renderer));
}

/**
 * Apply the guarded terrain transaction inside the operation's liveness scope.
 * @param {THREE.Object3D} root - Terrain scope.
 * @param {THREE.Camera} camera - Source view.
 * @param {THREE.WebGLRenderer} renderer - Viewport provider.
 * @returns {void}
 * @throws {*} Original update/rollback failure.
 * @internal
 */
function updateTerrainRuntime(root, camera, renderer) {
  check(root?.isObject3D && camera?.isCamera, 'Terrain update requires Object3D and Camera', 'E_RUNTIME');
  check(!scopeActive(root), 'Recursive or overlapping terrain update', 'E_RUNTIME');
  active.add(root);
  try {
    const restoreLOD = captureTerrainLOD(root), restoreComposite = captureTerrainComposite(root), restoreMorph = captureTerrainMorph(root);
    try { updateTerrainLOD(root, camera, renderer); updateTerrainComposite(root, camera); updateTerrainMorph(root); }
    catch (failure) {
      for (const restore of [restoreMorph, restoreComposite, restoreLOD]) {
        try { restore(); } catch (cause) { contexts.get(root)?.diagnostics?.push({ code: 'E_RESTORE', cause }); }
      }
      throw failure;
    }
  } finally { active.delete(root); }
}

/**
 * Detach all registered terrain controllers in a scope without freeing decoded
 * page geometry, textures or application materials. Morph variants release via
 * their operation ledger; material/visibility slots restore only while still
 * owned by these controllers. All three teardown stages run even on errors.
 * Rendering subsequently skips detached controllers; registration may be rebuilt
 * explicitly from decoded descriptors. This is not whole-scene unload/streaming.
 * @param {THREE.Object3D} root - Imported scene or controlled page subtree.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME during an active overlapping update/teardown.
 * @throws {*} First teardown failure after all remaining stages are attempted.
 */
export function disposeOgreTerrain(root) {
  check(root?.isObject3D && !scopeActive(root), 'Cannot dispose an invalid or active terrain scope', 'E_RUNTIME');
  active.add(root);
  let failed = false, failure;
  try {
    for (const dispose of [disposeTerrainMorph, disposeTerrainComposite, disposeTerrainLOD]) {
      try { dispose(root); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
  } finally { active.delete(root); }
  if (failed) throw failure;
}

/**
 * Bind operation-local diagnostic publication and convenient scene helpers.
 * Helpers close over native graph identity; serialized userData cannot reconstruct
 * registrations, controller ownership or executable XML authority.
 * @param {THREE.Scene} root - Fresh imported scene.
 * @param {object} context - Resource/diagnostic transaction.
 * @returns {void}
 * @internal
 */
export function bindTerrainRuntime(root, context) {
  contexts.set(root, context);
  root.userData.updateOgreTerrain = (camera, renderer) => updateOgreTerrain(root, camera, renderer);
  root.userData.disposeOgreTerrain = () => disposeOgreTerrain(root);
  context.onDispose?.(() => disposeOgreTerrain(root));
}
