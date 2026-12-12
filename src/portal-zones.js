import { trackPortalMotion } from './portal-motion.js';
import { lightSelectionRange, targetLightDirection } from './light-direction.js';
import * as THREE from 'three';
import { check, OgreMaxError } from './xml.js';
import { hasOgreFarZero, ogreCameraWorldDirection, ogreCameraWorldPosition } from './camera.js';
import { intersectsShadowPlanes } from './shadow-bounds.js';

const zoneName = value => typeof value === 'string' && value.trim().length > 0;
const finite = point => point instanceof THREE.Vector3 && point.toArray().every(n => Number.isFinite(Math.fround(n)));

/**
 * Validate a factory-supplied directed connection. Coordinates are in the
 * Three.js world frame after any source conversion. Four corners wind toward
 * the source zone. Reversing the winding produces the return connection.
 * A double-sided antiportal can obscure a more distant opening in this zone.
 * @param {object} value - Application portal descriptor, never modified.
 * @param {Set<string>} zones - Validated names for this manager.
 * @param {number} index - Stable fallback slot for unnamed dynamic links.
 * @returns {object} Detached shape with centre, plane and zone references.
 * @throws {OgreMaxError} E_FACTORY for invalid topology or geometry.
 * @internal
 */
function portal(value, zones, index) {
  const { from, to, enabled = true, anti = false, corners, box, sphere } = value ?? {};
  check(zones.has(from) && (anti ? to === undefined : zones.has(to) && to !== from) &&
    typeof enabled === 'boolean' && typeof anti === 'boolean', 'Invalid PCZ portal endpoints or flags', 'E_FACTORY');
  check([corners, box, sphere].filter(field => field !== undefined).length === 1,
    'PCZ portal requires exactly one shape', 'E_FACTORY');
  const { id = index, outward = true } = value;
  check((value.id === undefined || zoneName(id)) && typeof outward === 'boolean' &&
    (corners === undefined || value.outward === undefined), 'Invalid PCZ identifier or volume orientation', 'E_FACTORY');
  const result = { from, to, enabled, anti, id, outward };
  if (box !== undefined) {
    check(!anti && box instanceof THREE.Box3 && finite(box.min) && finite(box.max) && !box.isEmpty(),
      'Invalid PCZ box portal', 'E_FACTORY');
    return { ...result, box: box.clone(), center: box.getCenter(new THREE.Vector3()) };
  }
  if (sphere !== undefined) {
    check(!anti && sphere instanceof THREE.Sphere && finite(sphere.center) && typeof sphere.radius === 'number' &&
      Number.isFinite(Math.fround(sphere.radius)) && sphere.radius > 0, 'Invalid PCZ sphere portal', 'E_FACTORY');
    return { ...result, sphere: sphere.clone(), center: sphere.center.clone() };
  }
  check(Array.isArray(corners) && corners.length === 4 && Array.from(corners).every(finite),
    'PCZ quad requires four finite world corners', 'E_FACTORY');
  const points = corners.map(point => point.clone());
  const face = new THREE.Plane().setFromCoplanarPoints(points[0], points[1], points[2]);
  const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(0.25);
  const radius = Math.max(...points.map(point => point.distanceTo(center)));
  check(face.normal.lengthSq() > 0 && Math.abs(face.distanceToPoint(points[3])) <= radius * 1e-6 &&
    points.every((point, i) => points[(i + 1) % 4].clone().sub(point)
      .cross(points[(i + 2) % 4].clone().sub(point)).dot(face.normal) > 0),
  'PCZ quad must be planar, convex and consistently wound', 'E_FACTORY');
  return { ...result, corners: points, face, center };
}

/**
 * Read a dense, ordered list of directed links, validating disabled entries too.
 * @param {object[]} values - Adapter result for this view.
 * @param {Set<string>} zones - Fixed zone names.
 * @returns {object[]} Independent links in declaration order.
 * @throws {OgreMaxError} E_FACTORY for non-synchronous or invalid data.
 * @internal
 */
function readLinks(values, zones) {
  if (values instanceof Promise) values.catch(() => {});
  check(Array.isArray(values), 'PCZ portals must be a synchronous array', 'E_FACTORY');
  const links = Array.from(values, (item, index) => portal(item, zones, index));
  check(new Set(links.map(link => link.id)).size === links.length, 'Duplicate PCZ portal identifier', 'E_FACTORY');
  return links;
}

/**
 * Prepare application PCZ topology for a scene manager selected by XML.
 * Static links are copied before dependency loading. A synchronous provider
 * can instead derive moving openings from the current graph on every view.
 * The application supplies membership because the published OgreMax portal
 * handler does not populate zones. Unassigned objects use the default zone.
 * @param {object} definition - Factory portalZones record.
 * @param {string[]} definition.zones - Unique nonblank zone identifiers.
 * @param {string} definition.defaultZone - Home for unassigned objects.
 * @param {function(THREE.Object3D,THREE.Scene):*} definition.zoneOf - Home name,
 * or home followed by visitor zones for a movable. Cameras use one home.
 * @param {Array|function(THREE.Scene,THREE.Camera):Array} definition.portals - World shapes.
 * @param {boolean} [definition.trackMotion=false] - Track home transitions and automatic visitors.
 * @param {boolean} [definition.filterLights=false] - Apply PCZ light propagation and frustum selection.
 * @returns {object} Per-scene traversal configuration.
 * @throws {OgreMaxError} E_FACTORY for invalid names, providers or static links.
 * @internal
 */
export function preparePortalZones(definition) {
  const { zones: names, defaultZone, zoneOf, portals } = definition ?? {};
  check(Array.isArray(names) && Array.from(names).every(zoneName) && new Set(names).size === names.length &&
    names.includes(defaultZone) && typeof zoneOf === 'function', 'Invalid PCZ zones or membership callback', 'E_FACTORY');
  const { trackMotion = false, filterLights = false } = definition;
  check(typeof trackMotion === 'boolean' && typeof filterLights === 'boolean', 'Invalid PCZ motion or lighting policy', 'E_FACTORY');
  const zones = new Set(names);
  const links = typeof portals === 'function' ? portals : readLinks(portals, zones);
  return { zones, defaultZone, zoneOf, links, filterLights, history: trackMotion ? new WeakMap() : undefined };
}

/**
 * Construct the inward-facing portal wedge for this view. Perspective sides
 * pass through the eye, orthographic sides follow the camera direction.
 * The opening plane excludes objects between the eye and the opening.
 * @param {object} link - Validated quad or volume link.
 * @param {object} view - Current camera frame.
 * @param {THREE.Plane[]} previous - Earlier portal clipping planes.
 * @returns {THREE.Plane[]} Additional inward planes. Volume links do not narrow the view.
 * @internal
 */
function wedge(link, view, previous) {
  if (!link.corners) return [];
  const points = link.corners, result = [];
  for (let i = 0; i < 4; i++) {
    const a = points[i], b = points[(i + 1) % 4];
    if (previous.some(plane => plane.distanceToPoint(a) < 0 && plane.distanceToPoint(b) < 0)) continue;
    const origin = view.orthographic ? b.clone().add(view.direction) : view.eye;
    const side = new THREE.Plane().setFromCoplanarPoints(origin, b, a);
    if (!side.normal.lengthSq()) continue;
    if (side.distanceToPoint(link.center) < 0) side.negate();
    result.push(side);
  }
  const face = link.face.clone();
  if (face.distanceToPoint(view.eye) >= 0) face.negate();
  if (result.length) result.push(face);
  return result;
}

/**
 * Test a link against the camera and the current chain of portal planes.
 * Quad links omit the near plane so they remain usable at the threshold.
 * @param {object} link - One directed opening or antiportal.
 * @param {object} view - Current camera including far-zero policy.
 * @param {THREE.Plane[]} extra - Accumulated portal planes.
 * @returns {boolean} Whether the link can contribute to this traversal.
 * @internal
 */
function inView(link, view, extra) {
  if (!link.enabled) return false;
  if (link.box) return intersectsShadowPlanes(link.box, view.planes) && intersectsShadowPlanes(link.box, extra);
  if (link.sphere) return [...view.planes, ...extra].every(p => p.distanceToPoint(link.center) >= -link.sphere.radius);
  if (!link.anti && link.face.distanceToPoint(view.eye) < 0) return false;
  return [...view.opening, ...extra].every(p => link.corners.some(point => p.distanceToPoint(point) >= 0));
}

/**
 * Check full containment in an antiportal wedge. Partial overlap must preserve
 * the opening and antiportals never hide ordinary objects in their own zone.
 * @param {object} link - Farther candidate.
 * @param {THREE.Plane[]} planes - Nearer antiportal's inward planes.
 * @returns {boolean} True for fully obscured openings.
 * @internal
 */
function occluded(link, planes) {
  return planes.length > 0 && planes.every(plane => {
    if (link.sphere) return plane.distanceToPoint(link.center) >= link.sphere.radius;
    if (link.box) return !intersectsShadowPlanes(link.box, [plane.clone().negate()]);
    return link.corners.every(corner => plane.distanceToPoint(corner) >= 0);
  });
}

/**
 * Traverse the active camera's home zone with independent clipping per path.
 * A return to an ancestor only adds constraints and cannot reveal new objects.
 * Different paths to the same zone retain their distinct windows. Movables
 * visiting several zones are submitted once if any path reaches their AABB.
 * @param {object} config - Prepared PCZ manager.
 * @param {THREE.Scene} scene - Current imported graph.
 * @param {THREE.Camera} camera - Active main, reflected, cube or volume view.
 * @param {object[]} records - Live world-space movable envelopes.
 * @returns {THREE.Object3D[]} Visible flags to suppress for this view only.
 * @throws {OgreMaxError} E_FACTORY for invalid live data, E_RANGE for camera overflow.
 * @internal
 */
export function portalHidden(config, scene, camera, records) {
  const { graph, membership, commit } = topology(config, scene, camera);
  const [home] = membership(camera);
  for (const record of records) for (const key of membership(record.object, record.box)) graph.get(key).members.push(record);
  const eye = ogreCameraWorldPosition(camera), direction = ogreCameraWorldDirection(camera);
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  check(finite(eye) && finite(direction) && direction.lengthSq() && matrix.elements.every(Number.isFinite),
    'Invalid PCZ camera frame', 'E_RANGE');
  const frustum = new THREE.Frustum().setFromProjectionMatrix(matrix, camera.coordinateSystem);
  const planes = frustum.planes.filter((_, i) => i !== 4 || !hasOgreFarZero(camera));
  check(planes.every(plane => finite(plane.normal) && Number.isFinite(plane.constant)), 'Invalid PCZ camera frustum', 'E_RANGE');
  const opening = planes.filter(plane => plane !== frustum.planes[5]);
  if (camera.isPerspectiveCamera) opening.push(new THREE.Plane().setFromNormalAndCoplanarPoint(direction, eye));
  const view = { eye, direction, planes, opening, orthographic: camera.isOrthographicCamera };
  const visible = new Set(), path = new Set(), stack = [{ key: home, extra: [] }];
  while (stack.length) {
    const { key, extra, leave } = stack.pop();
    if (leave) { path.delete(key); continue; }
    // A prior unrestricted visit covers every narrower route. This also
    // bounds traversal of cyclic networks containing only volume portals.
    if (graph.get(key).unrestricted) continue;
    if (!extra.length) graph.get(key).unrestricted = true;
    path.add(key);
    stack.push({ key, leave: true });
    const zone = graph.get(key);
    zone.visible = true;
    for (const { object, box } of zone.members) {
      if (intersectsShadowPlanes(box, planes) && intersectsShadowPlanes(box, extra)) visible.add(object);
    }
    const candidates = zone.links.filter(link => inView(link, view, extra))
      .sort((a, b) => a.center.distanceToSquared(eye) - b.center.distanceToSquared(eye));
    const blockers = [];
    for (const link of candidates) {
      if (blockers.some(clip => occluded(link, clip))) continue;
      if (link.anti) blockers.push(wedge(link, view, []));
      else if (!path.has(link.to)) stack.push({ key: link.to, extra: extra.concat(wedge(link, view, extra)) });
    }
  }
  const hidden = records.filter(({ object }) => object.visible && !visible.has(object)).map(record => record.object);
  if (config.filterLights) scene.traverseVisible(light => {
    if (!light.isPointLight && !light.isSpotLight && !light.isDirectionalLight) return;
    const [zone] = membership(light);
    if (!affectsView(light, zone, graph, view, scene.userData.ogreUnitConversion ?? 1)) hidden.push(light);
  });
  commit();
  return hidden;
}

/**
 * Invoke a synchronous manager callback with the same failure contract as
 * the scene factory. Reject promises and consume any asynchronous rejection.
 * @param {Function} provider - Borrowed application callback.
 * @param {...*} args - Current scene, camera or movable references.
 * @returns {*} Synchronous callback result.
 * @throws {OgreMaxError} E_FACTORY with the application's thrown cause.
 * @internal
 */
function invoke(provider, ...args) {
  let result;
  try { result = provider(...args); }
  catch (cause) { throw new OgreMaxError('E_FACTORY', 'PCZ callback failed', { cause }); }
  if (typeof result?.then === 'function') {
    Promise.resolve(result).catch(() => {});
    check(false, 'PCZ callbacks must be synchronous', 'E_FACTORY');
  }
  return result;
}

/**
 * Snapshot live connections once per query or view. Zone membership callbacks
 * supply home first and any visiting zones afterwards. Camera-less operations
 * pass undefined to the dynamic portal provider.
 * @param {object} config - Prepared PCZ manager.
 * @param {THREE.Scene} scene - Current imported graph.
 * @param {THREE.Camera} [camera] - Active view, absent for spatial queries.
 * @returns {{graph:Map,membership:Function,commit:Function}} Validated links and membership reader.
 * @throws {OgreMaxError} E_FACTORY for invalid live connections or assignments.
 * @internal
 */
function topology(config, scene, camera) {
  const { zones, defaultZone, zoneOf, links } = config;
  const graph = new Map(Array.from(zones.keys(), key => [key, { links: [], members: [] }]));
  const pending = new Map(), snapshots = new Map();
  const membership = (object, box) => {
    const value = invoke(zoneOf, object, scene);
    const names = value === undefined ? [defaultZone] : Array.isArray(value) ? Array.from(value) : [value];
    check(names.length && names.every(key => graph.has(key)) && (!(object.isCamera || object.isLight) || names.length === 1),
      'Invalid PCZ membership for ' + object.name, 'E_FACTORY');
    return config.history ? trackPortalMotion(config.history, graph, snapshots, pending, object, box, names) : new Set(names);
  };
  const values = typeof links === 'function' ? readLinks(invoke(links, scene, camera), zones) : links;
  for (const link of values) {
    graph.get(link.from).links.push(link);
    if (config.history && link.face) snapshots.set(link.id, link);
  }
  const commit = () => {
    for (const [object, state] of pending) config.history.set(object, state);
  };
  return { graph, membership, commit };
}

/**
 * Test a portal with the OGRE 1.7.4 PortalBase query predicates. Rays are
 * two-sided. Sphere and box tests use the quad bounding sphere and plane.
 * The pinned plane-bounded volume overload returns false for every shape.
 * @param {object} link - Validated connection.
 * @param {object} query - Validated shape in world coordinates.
 * @returns {boolean} Whether a query can cross this connection.
 * @internal
 */
function crosses(link, query) {
  if (!link.enabled || link.anti || query.type === 'volumes') return false;
  const { box, sphere, face, corners, center } = link;
  if (query.type === 'ray') {
    const ray = query.ray.clone();
    ray.direction.normalize();
    if (box) return ray.intersectsBox(box);
    if (sphere) return ray.intersectsSphere(sphere);
    if (ray.direction.dot(face.normal) === 0) return false;
    const point = ray.intersectPlane(face, new THREE.Vector3());
    return !!point && corners.every((a, i) => corners[(i + 1) % 4].clone().sub(a)
      .cross(point.clone().sub(a)).dot(face.normal) >= 0);
  }
  const shape = query.type === 'sphere' ? query.sphere : query.box;
  if (box) return shape.intersectsBox(box);
  if (sphere) return shape.intersectsSphere(sphere);
  return shape.intersectsSphere(new THREE.Sphere(center, center.distanceTo(corners[0]))) && shape.intersectsPlane(face);
}

/**
 * Apply PCZSceneManager::findNodesIn to the camera-independent query stream.
 * Without a starting zone all homes participate. Intersection queries use each
 * movable's own home and AABB, suppressing duplicates across visiting zones.
 * Masks and ordinary shape predicates remain with the shared query engine.
 * @param {object} config - Prepared PCZ manager.
 * @param {THREE.Scene} scene - Live query graph.
 * @param {object[]} records - Masked movable records in source order.
 * @param {object} query - Independent query snapshot.
 * @param {string} [start] - Optional starting zone for region queries.
 * @returns {object[]} Eligible records or intersecting record pairs.
 * @throws {OgreMaxError} For invalid starting zone or live factory output.
 * @internal
 */
export function portalCandidates(config, scene, records, query, start) {
  if (start === undefined && query.type !== 'intersection') return records;
  check(start === undefined || config.zones.has(start), 'Unknown PCZ query start zone', 'E_RANGE');
  const { graph, membership, commit } = topology(config, scene);
  const assignments = records.map(record => Array.from(membership(record.object, record.box)));
  commit();
  const reachable = (key, shape) => {
    const reached = new Set([key]);
    for (const zone of reached) for (const link of graph.get(zone).links) {
      if (!reached.has(link.to) && crosses(link, shape)) reached.add(link.to);
    }
    return reached;
  };
  if (query.type !== 'intersection') {
    const reached = reachable(start, query);
    return records.filter((_, index) => assignments[index].some(key => reached.has(key)));
  }
  const pairs = [], visited = new Set();
  for (const [i, first] of records.entries()) {
    if (first.box.isEmpty()) continue;
    const reached = reachable(assignments[i][0], { type: 'box', box: first.box });
    for (const [j, second] of records.entries()) {
      if (i === j || !first.box.intersectsBox(second.box) || !assignments[j].some(zone => reached.has(zone))) continue;
      const key = Math.min(i, j) + '/' + Math.max(i, j);
      if (visited.has(key)) continue;
      visited.add(key);
      pairs.push({ first, second });
    }
  }
  return pairs;
}

/**
 * Apply PCZLight zone reachability followed by the camera attenuation test.
 * Point and spot lights use centre distance. Directional lights test their
 * forward half-space. Successive openings clip against the light origin.
 * A light is submitted once when it affects any zone visible in this view.
 * @param {THREE.Light} light - Source point, spot or directional light.
 * @param {string} home - Current home zone.
 * @param {Map} graph - Directed zone graph with camera visibility flags.
 * @param {object} view - Current camera frustum.
 * @param {number} units - Source units per output unit.
 * @returns {boolean} True if the light belongs in this view's light list.
 * @throws {OgreMaxError} Invalid source range, light origin or direction.
 * @internal
 */
function affectsView(light, home, graph, view, units) {
  const eye = light.getWorldPosition(new THREE.Vector3());
  check(finite(eye), 'Invalid PCZ light origin', 'E_RANGE');
  const range = light.isDirectionalLight ? Infinity : lightSelectionRange(light, units);
  if (view.planes.some(plane => plane.distanceToPoint(eye) < -range)) return false;
  if (graph.get(home).visible) return true;
  const direction = light.isDirectionalLight ? targetLightDirection(light) : undefined;
  const source = { eye, planes: [], opening: [], orthographic: false };
  const reached = new Set([home]), stack = [{ key: home, index: 0, extra: [] }];
  while (stack.length) {
    const current = stack.at(-1), link = graph.get(current.key).links[current.index++];
    if (!link) { stack.pop(); continue; }
    if (link.anti || reached.has(link.to) || !inView(link, source, current.extra)) continue;
    if (link.face && link.face.distanceToPoint(eye) <= 0) continue;
    const delta = link.center.clone().sub(eye);
    if (direction ? delta.dot(direction) < 0 : delta.length() > range) continue;
    if (graph.get(link.to).visible) return true;
    reached.add(link.to);
    stack.push({ key: link.to, index: 0, extra: current.extra.concat(wedge(link, source, current.extra)) });
  }
  return false;
}
