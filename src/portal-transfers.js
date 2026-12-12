import { compareOgreNames } from './light-order.js';
import { sweptContact } from './portal-motion.js';
import { check } from './xml.js';

/**
 * Match the PCZ radius used for competing portals and their swept capsules.
 * The first quad corner defines this value even for asymmetric openings.
 * @param {object} link - Validated world-space descriptor.
 * @returns {number} Radius in world units.
 * @internal
 */
function radius(link) {
  return link.sphere?.radius ?? link.center.distanceTo(link.box?.min ?? link.corners[0]);
}

/**
 * Test a smaller opening against a larger enabled one. The two swept
 * capsules must meet, including tangency. Only the quad form tests a
 * plane transition. The two volume forms use current containment.
 * @param {object} small - Moving portal or antiportal state.
 * @param {object} large - Candidate transport portal state.
 * @returns {boolean} Whether the smaller portal crosses the larger.
 * @internal
 */
function crossed(small, large) {
  const { link, previous } = large;
  const point = small.link.center;
  if (!link.enabled || small.radius >= large.radius ||
      !sweptContact(small.previous.center, point, previous.center, link.center, small.radius + large.radius)) return false;
  if (link.face) return link.face.distanceToPoint(point) < 0 && previous.face.distanceToPoint(small.previous.center) >= 0;
  if (link.box) return link.box.containsPoint(point) === link.outward;
  return (point.distanceToSquared(link.center) < large.radius ** 2) === link.outward;
}

/**
 * Prepare detached transitions for a single PCZ observation. Provider endpoints
 * are seeds. A new identifier, shape family, role or endpoint pair resets that
 * link's motion. Geometry-only changes retain previously transferred endpoints.
 * Each zone schedules home transfers, then appends them to destination lists.
 * Destination changes of moving doors take effect immediately in source order.
 * No pending record retains the previous frame after the next commit.
 * @param {Set<string>} zones - Validated manager zone names.
 * @param {object[]} links - Current validated provider result.
 * @param {Map} history - Last accepted portal snapshots, never mutated.
 * @returns {Map} Current endpoint records in zone and transfer order.
 * @throws {OgreMaxError} E_RANGE for a radius outside finite source precision.
 * @internal
 */
export function transferPortals(zones, links, history) {
  const groups = new Map([...zones].sort(compareOgreNames).map(key => [key, new Set()]));
  const states = new Map();
  for (const source of links) {
    const { id, from, to, anti } = source;
    const kind = source.face ? 'quad' : source.box ? 'box' : 'sphere';
    const old = history.get(id);
    const prior = old && old.from === from && old.to === to && old.kind === kind && old.link.anti === anti
      ? old.link : undefined;
    const link = prior ? { ...source, from: prior.from, to: prior.to } : { ...source };
    const moved = !!prior && (!prior.center.equals(link.center) || prior.outward !== link.outward ||
      (link.face ? !link.corners.every((p, i) => p.equals(prior.corners[i]))
        : link.box ? !link.box.equals(prior.box) : link.sphere.radius !== prior.sphere.radius));
    const size = radius(link);
    check(Number.isFinite(Math.fround(size)), 'PCZ portal radius exceeds Float32', 'E_RANGE');
    states.set(id, { from, to, kind, link, previous: prior ?? link, moved, radius: size });
  }
  // Existing lists retain their order even if the provider reorders named doors.
  for (const id of history.keys()) {
    const state = states.get(id);
    if (state && state.previous !== state.link) groups.get(state.link.from).add(state);
  }
  for (const state of states.values()) groups.get(state.link.from).add(state);
  for (const [zone, group] of groups) {
    const doors = [], blockers = [], pending = new Map();
    for (const item of group) (item.link.anti ? blockers : doors).push(item);
    if (!doors.some(item => item.moved) && !blockers.some(item => item.moved)) continue;
    for (const [index, a] of doors.entries()) {
      for (let j = index + 1; j < doors.length; j++) {
        const b = doors[j];
        if ((!a.moved && !b.moved) || b.link.to === zone || a.link.to === b.link.to) continue;
        const [small, large] = a.radius < b.radius ? [a, b] : [b, a];
        if (large.link.to !== zone && crossed(small, large)) pending.set(small, large.link.to);
      }
      for (const blocker of blockers) {
        if ((a.moved || blocker.moved) && crossed(blocker, a)) pending.set(blocker, a.link.to);
      }
      if (!a.moved || a.link.to === zone) continue;
      for (const candidate of groups.get(a.link.to)) {
        if (!candidate.link.anti && candidate.link.to !== zone && crossed(a, candidate)) {
          a.link.to = candidate.link.to;
          break;
        }
      }
    }
    for (const [item, destination] of pending) {
      group.delete(item);
      item.link.from = destination;
      groups.get(destination).add(item);
    }
  }
  const next = new Map();
  for (const group of groups.values()) for (const { from, to, kind, link } of group) {
    next.set(link.id, { from, to, kind, link });
  }
  return next;
}
