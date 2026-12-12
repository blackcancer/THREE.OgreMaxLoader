import { check } from './xml.js';

const f = Math.fround;

/**
 * Compare valid XML names in the byte order of an OGRE UTF-8 String map.
 * UTF-8 preserves scalar order. Native UTF-16 string comparisons instead
 * place supplementary characters ahead of U+E000 through U+FFFF.
 * @param {string} a - First name.
 * @param {string} b - Second name.
 * @returns {number} Negative, zero or positive in source map order.
 * @internal
 */
export function compareOgreNames(a, b) {
  for (let i = 0; i < a.length && i < b.length;) {
    const x = a.codePointAt(i), y = b.codePointAt(i);
    if (x !== y) return x - y;
    i += x > 0xffff ? 2 : 1;
  }
  return a.length - b.length;
}

/**
 * Reconstruct the scene manager's ordered traversal before stable shadow
 * selection. Only named imported lights occupy map slots. Anonymous and
 * application lights keep their original slots because no source key exists.
 * Re-evaluate after visibility filtering for each main or secondary view.
 * @param {THREE.Light[]} lights - Fresh per-view list, reordered in place.
 * @returns {void}
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp#L2517
 * @internal
 */
export function orderSceneLights(lights) {
  const named = [], slots = [];
  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    if (light.userData.ogre?.tag !== 'light' || typeof light.name !== 'string' || !light.name) continue;
    named.push(light);
    slots.push(i);
  }
  named.sort((left, right) => compareOgreNames(left.name, right.name));
  for (let i = 0; i < slots.length; i++) lights[slots[i]] = named[i];
}

/**
 * Compute the shadow budget key at OGRE Real precision in source units.
 * The current engine gives directional lights a negative key. 1.7/1.8
 * assigns zero, allowing a co-located point source to tie a directional.
 * Positional keys round components before subtraction and each arithmetic
 * operation thereafter. A native application light keeps JS precision.
 * @param {THREE.Light} light - Eligible point, spot or directional light.
 * @param {THREE.Vector3} eye - Active view's derived world position.
 * @param {THREE.Vector3|null} position - World light origin or null for directional.
 * @param {number} units - Source units per output unit.
 * @returns {number} Sort key for stable ascending texture selection.
 * @throws {OgreMaxError} E_RANGE if the source distance is unrepresentable.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp#L503
 * @internal
 */
export function shadowDistanceKey(light, eye, position, units) {
  if (light.isDirectionalLight) return light.userData.ogreUnscaledOffset === true ? 0 : -1;
  if (light.userData.ogre?.tag !== 'light') return position.distanceToSquared(eye) * units * units;
  const x = f(f(eye.x * units) - f(position.x * units));
  const y = f(f(eye.y * units) - f(position.y * units));
  const z = f(f(eye.z * units) - f(position.z * units));
  const key = f(f(f(x * x) + f(y * y)) + f(z * z));
  check(Number.isFinite(key), 'Shadow light distance overflows Float32', 'E_RANGE');
  return key;
}

/**
 * Allocate shadow maps in stable light order, before changing native lights.
 * In source mode each rendered iteration consumes one texture, including
 * the final partially allocated light. The next light restarts at split zero.
 * The default packs every PSSM split into one budget unit for each light.
 * Non-integrated techniques use OGRE's single iteration in source mode.
 * @param {Array<{light:THREE.Light,distance:number}>} eligible - Sorted visible shadow casters.
 * @param {number} count - Global XML texture count, including zero.
 * @param {number} splits - XML splitCount for PSSM, one for other camera setups.
 * @param {boolean} integrated - Whether the scene uses an integrated technique.
 * @param {object} [quotas] - Per-type source limits, absent for atlas budgeting.
 * @returns {{tiles:Map<THREE.Light,number>,capacity:number}} Ordered granted iterations and largest active atlas.
 * @throws {OgreMaxError} E_RANGE if an active source iteration would exceed the split array.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L6256-L6320
 * @internal
 */
export function allocateShadowTiles(eligible, count, splits, integrated, quotas) {
  const tiles = new Map();
  let capacity = 0, remaining = count;
  for (const { light } of eligible) {
    if (!remaining) break;
    const type = light.isDirectionalLight ? 'directional' : light.isSpotLight ? 'spot' : 'point';
    const requested = integrated && splits > 1 ? quotas?.[type] ?? 1 : 1;
    const granted = quotas ? Math.min(remaining, requested) : splits;
    check(granted <= splits, 'Shadow texture iterations exceed PSSM splitCount', 'E_RANGE');
    tiles.set(light, granted);
    capacity = Math.max(capacity, granted);
    remaining -= quotas ? granted : 1;
  }
  return { tiles, capacity };
}
