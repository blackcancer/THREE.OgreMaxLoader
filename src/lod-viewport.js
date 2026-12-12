import { Vector4 } from 'three';
import { check } from './xml.js';

/** Active view providers; neither XML nor serialized camera metadata can install code. @internal */
const views = new WeakMap();

/**
 * Supply physical viewport dimensions to XML pixel LODs during one frame.
 * The provider is evaluated at selection time, after target/viewport setup;
 * renderer pixel ratio must not be applied again to getCurrentViewport().
 * Nested calls for the same camera restore the exact suspended provider, even
 * when work throws undefined. Explicit camera.userData.ogreViewport remains
 * authoritative and is never replaced. A separate LOD reference camera requires
 * its own active scope or explicit viewport, not the render camera's dimensions.
 * Missing renderer capability is checked only if an absolute pixel LOD needs it.
 * This does not retain renderer/camera associations after a frame or mutate
 * application metadata. Work must be synchronous, like native renderer.render.
 * @param {THREE.WebGLRenderer|object} renderer - Current native view owner.
 * @param {THREE.Camera} camera - Render camera identity.
 * @param {Function} work - Synchronous frame/queue operation.
 * @returns {*} Original work result.
 * @throws {*} Original work/viewport validation failure after scope restoration.
 * @internal
 */
export function withLODViewport(renderer, camera, work) {
  check(camera?.isCamera && typeof work === 'function', 'LOD viewport scope needs a Camera and synchronous work');
  const previous = views.get(camera);
  views.set(camera, () => {
    check(typeof renderer?.getCurrentViewport === 'function',
      'Absolute pixel LOD needs a physical renderer viewport', 'E_RUNTIME');
    const viewport = renderer.getCurrentViewport(new Vector4());
    return { width: viewport?.z, height: viewport?.w };
  });
  try { return work(); }
  finally { if (previous) views.set(camera, previous); else views.delete(camera); }
}

/**
 * Read explicit or currently scoped physical viewport dimensions.
 * Invalid explicit values reject instead of silently falling back to rendering
 * state; callers can correct them and retry. Direct LOD updates outside a frame
 * retain their documented explicit-dimensions contract.
 * @param {THREE.Camera} camera - Effective LOD reference camera.
 * @returns {{width:number,height:number}} Validated positive finite dimensions.
 * @throws {OgreMaxError} Invalid/missing dimensions or renderer capability.
 * @internal
 */
export function lodViewport(camera) {
  check(camera?.isCamera, 'LOD viewport requires a Camera');
  const explicit = camera.userData.ogreViewport;
  const viewport = explicit === undefined ? views.get(camera)?.() : explicit;
  check(viewport && Number.isFinite(viewport.width) && Number.isFinite(viewport.height)
    && viewport.width > 0 && viewport.height > 0
    && Number.isFinite(viewport.width * viewport.height),
  'Absolute pixel LOD requires positive finite physical viewport dimensions');
  return viewport;
}
