import * as THREE from 'three';
import { check } from './xml.js';
import { ogreCameraWorldPosition } from './camera.js';

/**
 * Distance test for the segment swept by an object and the capsule swept by
 * a quad centre. Endpoints also cover stationary objects and stationary doors.
 * The interior minimum is only relevant for two nonparallel segments.
 * @param {THREE.Vector3} a - Previous object position.
 * @param {THREE.Vector3} b - Current object position.
 * @param {THREE.Vector3} c - Previous centre of the opening.
 * @param {THREE.Vector3} d - Current centre of the opening.
 * @param {number} radius - Current portal radius in world units.
 * @returns {boolean} Whether the swept segments approach within the radius.
 * @internal
 */
export function sweptContact(a, b, c, d, radius) {
  const u = b.clone().sub(a), v = d.clone().sub(c), w = a.clone().sub(c);
  const uu = u.lengthSq(), vv = v.lengthSq(), uv = u.dot(v), uw = u.dot(w), vw = v.dot(w);
  const det = u.clone().cross(v).lengthSq();
  const close = (s, t) => w.clone().addScaledVector(u, s).addScaledVector(v, -t).lengthSq() <= radius * radius;
  const unit = value => Math.max(0, Math.min(1, value));
  if (close(0, vv ? unit(vw / vv) : 0) || close(1, vv ? unit((vw + uv) / vv) : 0) ||
    close(uu ? unit(-uw / uu) : 0, 0) || close(uu ? unit((uv - uw) / uu) : 0, 1)) return true;
  if (!det) return false;
  const s = (uv * vw - vv * uw) / det, t = (uu * vw - uv * uw) / det;
  return s > 0 && s < 1 && t > 0 && t < 1 && close(s, t);
}

/**
 * Evaluate a movable against one enabled directed portal. A box includes its
 * boundary and a sphere uses strict containment, following OGRE 1.7.4.
 * Quad crossing uses previous and current signed sides and the source X
 * half-extent guard. Merely touching a portal permits visiting the next zone.
 * @param {object} link - Current world-space portal.
 * @param {object} previous - Previous snapshot of the same portal.
 * @param {THREE.Vector3} before - Previous object origin.
 * @param {THREE.Vector3} now - Current object origin.
 * @param {THREE.Box3} bounds - World-space object envelope.
 * @returns {string} One of cross, back, touch or none.
 * @internal
 */
function contact(link, previous, before, now, bounds) {
  if (!link.enabled || link.anti) return 'none';
  const { box, sphere, center, face, outward } = link;
  if (box) {
    if (box.containsPoint(now) === outward) return 'cross';
    return box.intersectsBox(bounds) && !box.containsBox(bounds) ? 'touch' : 'none';
  }
  if (sphere) {
    const delta = sphere.radius ** 2 - now.distanceToSquared(center);
    if ((delta > 0) === outward) return 'cross';
    return Math.sqrt(Math.abs(delta)) <= sphere.radius ? 'touch' : 'none';
  }
  const back = face.distanceToPoint(now) < 0, radius = center.distanceTo(link.corners[0]);
  if (back && previous.face.distanceToPoint(before) >= 0 && (bounds.max.x - bounds.min.x) / 2 < radius &&
    sweptContact(before, now, previous.center, center, radius)) return 'cross';
  if (!bounds.intersectsSphere(new THREE.Sphere(center, radius)) || !bounds.intersectsPlane(face)) return 'none';
  return back ? 'back' : 'touch';
}

/**
 * Stage a home-zone update and derive visiting zones from live bounds.
 * The initial assignment seeds the first observation. Changing that assignment
 * explicitly relocates the object and resets its movement history. Opening
 * snapshots are shared by all objects in one operation. An invalid callback
 * elsewhere in the operation cannot leave a partially advanced history.
 * @param {WeakMap} history - Last accepted observation per object.
 * @param {Map} graph - Current directed links by source zone.
 * @param {Map} links - Current quad snapshots by stable adapter identifier.
 * @param {Map} pending - Staged assignments for this operation.
 * @param {THREE.Object3D} object - Current movable, camera or light.
 * @param {THREE.Box3|undefined} box - Object envelope, omitted for point origins.
 * @param {string[]} names - Initial home and explicit visitor names.
 * @returns {Set<string>} Updated home first, then visiting zones.
 * @throws {OgreMaxError} E_RANGE for a nonfinite origin.
 * @internal
 */
export function trackPortalMotion(history, graph, links, pending, object, box, names) {
  const now = object.isCamera ? ogreCameraWorldPosition(object) : object.getWorldPosition(new THREE.Vector3());
  check(now.toArray().every(n => Number.isFinite(Math.fround(n))), 'Invalid PCZ object position', 'E_RANGE');
  const bounds = !box || box.isEmpty() || object.isCamera || object.isLight ? new THREE.Box3(now, now) : box;
  const last = history.get(object);
  const prior = last?.seed === names[0] ? last : undefined;
  let home = prior?.home ?? names[0], allowBack = false;
  const tested = new Map(), visited = new Set();
  const classify = link => {
    if (!tested.has(link)) {
      const old = prior?.links.get(link.id);
      const previous = old?.from === link.from && old.to === link.to && old.enabled ? old : link;
      tested.set(link, contact(link, previous, prior?.position ?? now, now, bounds));
    }
    return tested.get(link);
  };
  while (!visited.has(home)) {
    visited.add(home);
    const next = graph.get(home).links.find(link => !visited.has(link.to) &&
      (classify(link) === 'cross' || (allowBack && classify(link) === 'back')));
    if (!next) break;
    allowBack = classify(next) === 'cross';
    home = next.to;
  }
  const result = new Set([home]);
  pending.set(object, { seed: names[0], home, position: now, links, zones: result });
  if (object.isCamera || object.isLight) return result;
  for (const key of names.slice(1)) result.add(key);
  for (const key of result) for (const link of graph.get(key).links) {
    if (!result.has(link.to) && classify(link) !== 'none') result.add(link.to);
  }
  return result;
}
