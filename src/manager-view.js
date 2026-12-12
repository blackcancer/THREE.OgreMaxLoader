import { batchVisibilityTargets } from './batch-bounds.js';
import { check } from './xml.js';
import { attemptResourceRestore } from './resource-lifecycle.js';
import { bspHidden } from './bsp-world.js';
import { portalHidden, preparePortalZones } from './portal-zones.js';

const views = new WeakMap();

/**
 * Share scoped viewport handling across BSP and portal-connected zones.
 * Registration ends with the owning load, including rollback.
 * @param {THREE.Scene} scene - Fresh manager scene.
 * @param {object} context - Owning resource operation.
 * @param {object} [definition] - Application portalZones, omitted for BSP.
 * @returns {void}
 * @internal
 */
export function registerManagerView(scene, context, definition) {
  const portals = definition === undefined ? undefined : preparePortalZones(definition);
  views.set(scene, { portals, scopes: 0, hidden: [] });
  context?.onDispose?.(() => views.delete(scene));
}

/**
 * Require managed rendering so suspended views can recover source visibility.
 * @param {THREE.Scene} scene - Imported scene.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for direct renderer entry.
 * @internal
 */
export function assertManagerView(scene) {
  const world = views.get(scene);
  check(!world || world.scopes > 0, 'Spatial scenes require renderOgreScene or an XML render texture update', 'E_RUNTIME');
}

/**
 * Expose a suspended spatial view's source flags for an independently scoped view.
 * The outer flags resume even if the nested operation or its cleanup fails.
 * @param {THREE.Scene} scene - Imported scene for the independent view.
 * @param {function():*} work - Synchronous render or RTT preparation and draw.
 * @returns {*} Original work result.
 * @throws {*} Original work failure or first restoration failure.
 * @internal
 */
export function withManagerSource(scene, work) {
  const world = views.get(scene);
  if (!world?.hidden.length) return work();
  const hidden = world.hidden;
  world.hidden = [];
  return withVisibility(scene, hidden, true, work, () => { world.hidden = hidden; });
}

/**
 * Apply a private subset of visible flags, without replacing an earlier draw
 * failure with a restoration failure. Every applied flag is restored.
 * @param {THREE.Scene} scene - Diagnostics owner.
 * @param {THREE.Object3D[]} objects - Fresh subset of source-visible objects.
 * @param {boolean} visible - Temporary value, opposite the original.
 * @param {function():*} work - Scoped draw or nested source operation.
 * @param {function():void} finish - Restore scope bookkeeping.
 * @returns {*} Work result.
 * @throws {*} Original work or first restoration failure.
 * @internal
 */
function withVisibility(scene, objects, visible, work, finish) {
  let count = 0, failed = false, failure, value;
  try {
    for (const object of objects) { count++; object.visible = visible; }
    value = work();
  } catch (error) { failed = true; failure = error; }
  for (let index = count - 1; index >= 0; index--) {
    const restore = () => { objects[index].visible = !visible; };
    if (failed) attemptResourceRestore(scene, restore);
    else try { restore(); } catch (error) { failed = true; failure = error; }
  }
  finish();
  if (failed) throw failure;
  return value;
}

/**
 * Scope manager visibility to one ordinary, reflected, cube or stencil view.
 * Both managers retain application visibility and native camera layers.
 * @param {THREE.Scene} scene - Imported graph.
 * @param {THREE.Camera} camera - Current single camera.
 * @param {function():object[]} records - Lazy live movable bounds.
 * @param {function():*} draw - Native or multipass draw.
 * @returns {*} Original draw result.
 * @throws {*} First selection, draw or restoration failure.
 * @internal
 */
export function withManagerView(scene, camera, records, draw) {
  const world = views.get(scene);
  if (!world) return draw();
  check(camera?.isCamera && !camera.isArrayCamera, 'Spatial rendering requires a single camera', 'E_UNSUPPORTED');
  camera.updateWorldMatrix(true, false);
  const hidden = batchVisibilityTargets(world.portals ? portalHidden(world.portals, scene, camera, records()) : bspHidden(scene, camera, records()));
  const previous = world.hidden;
  world.hidden = hidden; world.scopes++;
  return withVisibility(scene, hidden, false, draw, () => { world.scopes--; world.hidden = previous; });
}

/**
 * Return the private PCZ manager configuration for source spatial predicates.
 * @param {THREE.Scene} scene - Current query scope.
 * @returns {object|undefined} Live configuration only on the owning scene.
 * @internal
 */
export function portalConfiguration(scene) { return views.get(scene)?.portals; }
