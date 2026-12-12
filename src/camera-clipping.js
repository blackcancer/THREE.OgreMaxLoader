import { withRenderSamplers } from './render-samplers.js';
import { withMorphView } from './morph-view.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { withRenderRecovery } from './render-recovery.js';
import { captureMeshLODState } from './mesh-lod.js';
import { attemptResourceRestore } from './resource-lifecycle.js';
import { selectCasterSlot } from './shadow-alpha.js';
import { applyOgreCustomParameterDraw } from './custom-parameters.js';

const scopes = new WeakMap();
// Native render work is synchronous; graph state is shared across renderers even
// though clipping/GPU state belongs to one renderer. Track suspended graph views
// across active clients without holding a process-wide renderer registration.
const renderContexts = [];
const refreshScene = new THREE.Scene();
refreshScene.name = 'OgreMaxClippingRefresh';
refreshScene.matrixWorldAutoUpdate = false;

/**
 * Refresh r160's private global clipping projection through its native render path.
 * An empty background-free scene draws nothing; automatic clears, shadow updates
 * and statistics resets are suspended. It invokes no application scene callbacks.
 * Native renderScene rebuilds global clipping in the requested camera and also
 * restores its global/local plane counts. No borrowed shader/material is edited.
 * Raster/framebuffer selection is not changed. Original public flags, plane-array
 * identity and render counters return even if this native refresh throws.
 * @param {THREE.WebGLRenderer} renderer - RTT renderer with XR already disabled.
 * @param {object} scope - Original native render method and active render stack.
 * @param {object} context - Parent world-plane snapshot and local clipping policy.
 * @param {THREE.Camera} camera - Camera of the immediately following buffer draw.
 * @returns {void}
 * @throws {Error} Original native refresh error after public-state restoration.
 */
function refreshClipping(renderer, scope, context, camera) {
  const previous = { planes: renderer.clippingPlanes, local: renderer.localClippingEnabled, clear: renderer.autoClear,
    autoReset: renderer.info.autoReset, counters: { ...renderer.info.render },
    shadow: renderer.shadowMap.autoUpdate, shadowNeedsUpdate: renderer.shadowMap.needsUpdate };
  renderer.clippingPlanes = context.planes; renderer.localClippingEnabled = context.local;
  renderer.autoClear = false; renderer.info.autoReset = false;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
  try { scope.render.call(renderer, refreshScene, camera); } finally {
    renderer.clippingPlanes = previous.planes; renderer.localClippingEnabled = previous.local;
    renderer.autoClear = previous.clear; renderer.info.autoReset = previous.autoReset;
    Object.assign(renderer.info.render, previous.counters);
    renderer.shadowMap.autoUpdate = previous.shadow; renderer.shadowMap.needsUpdate = previous.shadowNeedsUpdate;
  }
}

/**
 * Isolate camera-space clipping caches around synchronous XML RTT render work.
 * Three.js r160 projects global world planes once per renderScene, not per object.
 * A nested render in an object/material callback can leave that shared projection
 * belonging to its camera after the callback restores the public plane array.
 * Track render contexts and mark the parent dirty on a nested return. Immediately
 * before its next buffer draw, refresh through an empty native render with the
 * parent's captured world planes and the draw camera. One refresh suffices until
 * another nested render; ordinary uninterrupted draws incur no refresh render.
 * The helper does not modify dependency sources or shader programs. The
 * refresh has CPU/native-render overhead but no geometry, clear or shadow draws.
 * Nested helper clients share one scope; still-owned original render/buffer methods
 * return when the outer client exits, including errors; foreign replacements are
 * preserved. Method receivers, arguments and
 * return values are retained. World planes are snapshotted at each render entry;
 * callers remain responsible for restoring their framebuffer/public state and
 * for intentionally changing clipping policy during callbacks. Async is not awaited.
 * Intercepted synchronous callbacks/draw errors additionally use render recovery
 * to let r160 unwind its private stacks before rethrowing. Arbitrary native errors
 * outside those boundaries and GPU context loss remain outside that guarantee.
 * Nested native/dispatcher renders also snapshot suspended ancestors' mesh LOD
 * indices, level visibility and original attachment suppression bookkeeping.
 * These CPU selections restore before the parent resumes, including errors;
 * graph changes, animation clocks and application callback side effects do not.
 * Graph ancestry also spans synchronous scoped renderers sharing one graph;
 * clipping stacks remain renderer-local. Reentry during tracked LOD restoration
 * rejects before native work, preventing unstable recursive field restoration.
 * XML-mapped custom uniforms are resampled at the final buffer boundary after
 * object/material hooks, including nested renders and caught child failures.
 * This restores the actual draw owner's values and forces native shader upload;
 * unmapped uniforms and arbitrary callback side effects remain application-owned.
 * @param {THREE.WebGLRenderer} renderer - r160 RTT renderer, XR disabled by caller.
 * @param {Function} work - Synchronous render work, including reflected winding.
 * @returns {*} Work return value.
 * @throws {OgreMaxError} E_RUNTIME for missing hooks/state or invalid global planes.
 * @throws {Error} Original work/refresh error after restoring owned methods/state.
 */
export function withCameraClipping(renderer, work) {
  check(typeof renderer?.render === 'function' && typeof renderer.renderBufferDirect === 'function' &&
    renderer.info?.render && renderer.shadowMap && typeof work === 'function', 'RTT requires native camera clipping state', 'E_RUNTIME');
  let scope = scopes.get(renderer);
  if (!scope) {
    scope = { render: renderer.render, buffer: renderer.renderBufferDirect, stack: [], clients: 0 };
    renderer.render = function (scene, camera) {
      check(!renderContexts.some(context => context.restoring), 'Cannot reenter rendering during LOD frame restoration', 'E_RUNTIME');
      check(Array.isArray(renderer.clippingPlanes) && renderer.clippingPlanes.every(plane => plane?.isPlane && typeof plane.clone === 'function'),
        'Invalid render clipping planes', 'E_RUNTIME');
      const context = { scene, planes: renderer.clippingPlanes.map(plane => plane.clone()), local: renderer.localClippingEnabled, dirty: false };
      const parentRoots = new Set(renderContexts.map(parent => parent.scene));
      const restores = Array.from(parentRoots, root => ({ root, restore: captureMeshLODState(root) }));
      scope.stack.push(context);
      renderContexts.push(context);
      let failed = false, failure, result;
      try { result = withMorphView(this, scene, () => scope.render.call(this, scene, camera)); } catch (cause) { failed = true; failure = cause; }
      finally {
        context.restoring = true;
        for (const { root, restore } of restores) {
          if (failed) attemptResourceRestore(root, restore);
          else try { restore(); } catch (cause) { failed = true; failure = cause; }
        }
        scope.stack.pop();
        renderContexts.pop();
        const parent = scope.stack[scope.stack.length - 1];
        if (parent) parent.dirty = true;
      }
      if (failed) throw failure;
      return result;
    };
    renderer.renderBufferDirect = function (camera, ...args) {
      const context = scope.stack[scope.stack.length - 1];
      if (context?.dirty) { refreshClipping(renderer, scope, context, camera); context.dirty = false; }
      // r160 arguments: camera, scene, geometry, material, object, group.
      selectCasterSlot(args[2], args[4], args[1], renderer);
      applyOgreCustomParameterDraw(args[3], args[2]);
      return withRenderSamplers(renderer, args[2], () => scope.buffer.call(this, camera, ...args));
    };
    scope.renderHook = renderer.render; scope.bufferHook = renderer.renderBufferDirect;
    scopes.set(renderer, scope);
  }
  scope.clients++;
  try { return withRenderRecovery(renderer, work); } finally {
    if (--scope.clients === 0) {
      if (renderer.render === scope.renderHook) renderer.render = scope.render;
      if (renderer.renderBufferDirect === scope.bufferHook) renderer.renderBufferDirect = scope.buffer;
      scopes.delete(renderer);
    }
  }
}
