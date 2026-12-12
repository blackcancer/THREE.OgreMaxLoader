import { attemptResourceRestore } from './resource-lifecycle.js';

/** Innermost active secondary view per drawable. @internal */
const scopes = new WeakMap();

/**
 * Assign a camera-dependent rank, recording the prior value only at the first
 * loader write in a secondary view. Ordinary main-view ranking stays observable.
 * @param {THREE.Object3D} object - Quad, pass shell or transparent primary.
 * @param {number} order - Source priority plus the in-queue rank.
 * @returns {void}
 * @internal
 */
export function setViewOrder(object, order) {
  const scope = scopes.get(object);
  if (scope && !scope.changed) {
    scope.previous = object.renderOrder;
    scope.changed = true;
  }
  object.renderOrder = order;
}

/**
 * Isolate loader-generated draw ranks for a nested frame or XML viewport.
 * Track by object identity so detached pass shells are recovered too. Nested
 * frames restore the suspended writer before touching any native property.
 * Application changes on objects the loader never ranked are left alone.
 * @param {THREE.Scene} root - View graph with the current material scheme.
 * @returns {function():void} Idempotent synchronous cleanup in stack order.
 * @throws {*} The first failed restoration after all remaining writes have
 * been attempted. Secondary failures go to the owning operation diagnostics.
 * @internal
 */
export function captureViewOrder(root) {
  const records = [];
  root.traverse(object => {
    if (object.material) records.push({ object, outer: scopes.get(object), changed: false });
  });
  for (const record of records) scopes.set(record.object, record);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    for (const { object, outer } of records) {
      if (outer) scopes.set(object, outer);
      else scopes.delete(object);
    }
    let failed = false, failure;
    for (const { object, changed, previous } of records) {
      if (!changed) continue;
      try { object.renderOrder = previous; }
      catch (cause) {
        if (!failed) { failed = true; failure = cause; }
        else attemptResourceRestore(root, () => { throw cause; });
      }
    }
    if (failed) throw failure;
  };
}
