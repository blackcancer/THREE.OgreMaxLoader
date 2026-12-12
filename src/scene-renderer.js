import { captureViewOrder } from './view-order.js';
import { check } from './xml.js';
import { renderAtDistance } from './render-distance.js';
import { withStencilSource } from './stencil-context.js';
import { withCameraClipping } from './camera-clipping.js';
import { assertResourceAlive, attemptResourceRestore, withResourceLifecycle } from './resource-lifecycle.js';
import { withLODViewport } from './lod-viewport.js';
import { captureMeshLODState } from './mesh-lod.js';
import { captureTerrainLOD } from './terrain-lod.js';
import { withManagerView } from './manager-view.js';
import { getManagerMovableBounds } from './scene-queries.js';
import { renderOgreBackground } from './scene-background.js';

const renderers = new WeakMap(), guards = new WeakMap(), active = new WeakMap();
const originals = new WeakMap(), entries = new WeakMap();
const restoring = new WeakSet();

/**
 * Remove the private frame route and still-owned public guard/entry on unload.
 * Application replacements survive; no native renderer or source resource is freed.
 * @param {THREE.Scene} root - Imported scene identity.
 * @returns {void}
 * @internal
 */
export function disposeSceneRenderer(root) {
  renderers.delete(root);
  if (root.onBeforeRender === guards.get(root)) root.onBeforeRender = originals.get(root);
  if (root.userData.renderOgreScene === entries.get(root)) delete root.userData.renderOgreScene;
  guards.delete(root); originals.delete(root); entries.delete(root);
}

/**
 * Read the graph's private multi-pass registration, never serialized userData.
 * @param {THREE.Scene} root - Current imported scene identity.
 * @returns {Function|undefined} Registered synchronous renderer.
 * @internal
 */
export function sceneRenderer(root) { return renderers.get(root); }

/**
 * Snapshot renderer registration/public entry/guard for XML block rollback.
 * Does not snapshot arbitrary scene mutations or borrowed resources.
 * @param {THREE.Scene} root - Graph whose environment is being folded.
 * @returns {Function} Idempotent restoration of the captured registration.
 * @internal
 */
export function captureSceneRenderer(root) {
  const previous = renderers.get(root), guard = guards.get(root), before = root.onBeforeRender;
  const original = originals.get(root), ownedEntry = entries.get(root);
  const had = Object.hasOwn(root.userData, 'renderOgreScene'), entry = root.userData.renderOgreScene;
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    if (previous) renderers.set(root, previous); else renderers.delete(root);
    if (guard) guards.set(root, guard); else guards.delete(root);
    if (original) originals.set(root, original); else originals.delete(root);
    if (ownedEntry) entries.set(root, ownedEntry); else entries.delete(root);
    root.onBeforeRender = before;
    if (had) root.userData.renderOgreScene = entry; else delete root.userData.renderOgreScene;
  };
}

/**
 * Install/remove a private complete-frame route. A native render of a registered
 * multi-pass scene rejects before source hooks instead of silently omitting its
 * shadows. The guard allows internal native phase draws only while the public
 * dispatcher is active. Native scenes without a route keep normal render support.
 * Public entry functions/registrations are not portable through JSON or native
 * Scene.clone; deserialize/clone runtime rebuilding remains a separate contract.
 * Removing a route accepts an Object3D without installing a Scene-only guard;
 * this keeps disabled shadow configuration valid for application Group roots.
 * Installing a complete frame still requires a native Scene.
 * @param {THREE.Object3D} root - Borrowed imported graph.
 * @param {Function|undefined} render - Complete synchronous frame implementation.
 * @returns {void}
 * @internal
 */
export function registerSceneRenderer(root, render) {
  check(root?.isObject3D && (render === undefined || root.isScene && typeof render === 'function'), 'Invalid scene renderer registration');
  if (!render) { renderers.delete(root); return; }
  renderers.set(root, render);
  if (!guards.has(root)) {
    const before = root.onBeforeRender;
    const guard = function (...args) {
      check(!renderers.has(root) || (active.get(root) ?? 0) > 0,
        'XML stencil scenes require renderOgreScene rather than a single native render', 'E_RUNTIME');
      return before.apply(this, args);
    };
    guards.set(root, guard); root.onBeforeRender = guard;
    originals.set(root, before);
  }
  root.userData.renderOgreScene = (renderer, camera, options) => renderOgreScene(renderer, root, camera, options);
  entries.set(root, root.userData.renderOgreScene);
}

/**
 * Render an imported scene through its privately selected XML frame pipeline.
 * Without a multi-pass registration this performs ordinary native rendering;
 * source maximum-distance visibility filtering applies to both paths. Options
 * belong to the registered stencil controller, not arbitrary renderer settings.
 * Hidden distant objects restore even after errors. The route and renderer are
 * resolved per call; serialized metadata cannot manufacture executable policy.
 * Explicit RTT updates use this entry too; updates are not implicitly scheduled.
 * Update animations before entering the frame. XML poses and absolute morphs
 * beyond the native GPU budget use scoped CPU vertex buffers, including shadow
 * and texture draws. The original bindings return when the native draw exits.
 * BspSceneManager selects leaf visibility, static surfaces and movable bounds
 * per single-camera view. Population must finish via load/parseAsync before a BSP file can
 * render. Nested independent views see original visibility, and rejections
 * restore the caller's visible flags.
 * Nested distinct targets expose source bindings before distance/scheme work.
 * Native WebGL clients share clipping scope tracking so nested return cannot
 * leave the parent camera's clipping projection stale.
 * The imported solid background retains its XML alpha during the native
 * background clear. Replacing the Color selects native background behavior.
 * XML RTT updates apply their own resolved background.
 * Set camera.userData.ogreLodCamera to a live Camera to select geometry and
 * evaluate renderingDistance from another eye. On the effective camera,
 * ogreSortMode='depth' selects squared forward depth for sphere and pixel
 * metrics. ogreLodReferenceView={width,height,fovY} optionally scales distance
 * metrics using physical pixels and a vertical angle in radians. A separate
 * reference camera needs its own ogreViewport or active viewport scope.
 * Set ogreUseRenderingDistance=false on the draw camera to skip cutoff tests.
 * Absolute pixel-count XML LODs read the current physical renderer viewport
 * without application metadata writes. Explicit per-camera dimensions override
 * that scoped fallback; direct manual LOD updates still require dimensions.
 * Nested frames on the same scene restore suspended mesh/region/terrain LOD
 * selections and private attachment state, not just their viewport provider.
 * Every tracked restoration is attempted. A draw failure remains primary;
 * cleanup failures diagnose E_RESTORE, while cleanup-only failures propagate.
 * Reentry during tracked same-scene restoration rejects E_RUNTIME, preventing
 * application setters from recursively consuming a partially restored selection.
 * This does not undo arbitrary application graph mutations or framebuffer work.
 * @param {THREE.WebGLRenderer} renderer - Native renderer/current output.
 * @param {THREE.Scene} root - Loaded graph, with optional XML stencil route.
 * @param {THREE.Camera} camera - Active native view.
 * @param {object} [options={}] - Pipeline-specific explicit overrides.
 * @returns {*} Registered frame result or ordinary native render result.
 * @throws {OgreMaxError} Invalid inputs/options or unsupported pipeline policy.
 * @throws {*} Original synchronous preparation/render/restoration failure.
 */
export function renderOgreScene(renderer, root, camera, options = {}) {
  return renderSceneFrame(renderer, root, camera, options, false);
}

/**
 * Render an XML texture viewport into its already selected attachment.
 * Nested frames and XML viewports restore temporary transparent, pass and
 * billboard ranks on success and failure, including each cube face and layer. The
 * texture controller owns clearing and publication. Additive stencil uses the
 * viewport's native attachment, including its retained colour and depth.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the capture bound.
 * @param {THREE.Scene} root - Imported scene for this viewport.
 * @param {THREE.Camera} camera - Resolved texture camera.
 * @returns {*} Registered viewport or native draw result.
 * @throws {*} First draw or restoration failure.
 * @internal
 */
export function renderOgreSceneViewport(renderer, root, camera) {
  return renderSceneFrame(renderer, root, camera, {}, true);
}

/**
 * Dispatch one scoped scene draw, preserving pending source and renderer state.
 * @param {THREE.WebGLRenderer} renderer - Current native renderer.
 * @param {THREE.Scene} root - Imported scene.
 * @param {THREE.Camera} camera - Active view.
 * @param {object} options - Public controller overrides.
 * @param {boolean} viewport - Whether this draw belongs to an XML RTT.
 * @returns {*} Registered controller or native draw result.
 * @throws {*} Invalid arguments or the first draw/restoration failure.
 * @internal
 */
function renderSceneFrame(renderer, root, camera, options, viewport) {
  check(typeof renderer?.render === 'function' && root?.isScene && camera?.isCamera, 'Scene rendering needs renderer, Scene and Camera');
  check(!restoring.has(root), 'Cannot render a scene during tracked LOD restoration', 'E_RUNTIME');
  assertResourceAlive(root);
  check(options && typeof options === 'object' && !Array.isArray(options), 'Invalid scene render options');
  const route = renderers.get(root);
  check(route || Object.keys(options).length === 0, 'Native scene rendering has no stencil options');
  const count = active.get(root) ?? 0;
  const restores = count ? [captureMeshLODState(root), captureTerrainLOD(root)] : [];
  if (count || viewport) restores.push(captureViewOrder(root));
  active.set(root, count + 1);
  let failed = false, failure, value;
  try {
    const render = () => route ? route(renderer, camera, options, viewport)
      : withManagerView(root, camera, () => getManagerMovableBounds(root), () => renderOgreBackground(renderer, root, camera));
    const draw = () => withStencilSource(root, () => renderAtDistance(root, { render }, camera));
    // Track the outer native phases too, not only the nested RTT client, so its
    // camera-space clipping projection can refresh before the parent's next draw.
    value = withResourceLifecycle(root, () => withLODViewport(renderer, camera,
      () => renderer.isWebGLRenderer ? withCameraClipping(renderer, draw) : draw()), renderer);
  } catch (cause) { failed = true; failure = cause;
  } finally {
    if (restores.length) restoring.add(root);
    try {
      for (const restore of restores) {
        try { restore(); }
        catch (cause) {
          if (!failed) { failed = true; failure = cause; }
          else attemptResourceRestore(root, () => { throw cause; });
        }
      }
    } finally {
      restoring.delete(root);
      if (count) active.set(root, count); else active.delete(root);
    }
  }
  if (failed) throw failure;
  return value;
}
