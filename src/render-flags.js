import { attr, bool, check, children, integer, number } from './xml.js';

/**
 * Decode both flag vectors in document order. The published 2008 reader
 * replaces each vector. The 2.6.3 Viewer uses the current query count as
 * the insertion index for BOTH vectors. A visibility block therefore keeps
 * the prefix before that index, padding absent rows with default aliases.
 * Query blocks append, including after a visibility block. Load options
 * remove skipped containers before this step. No padding is shared by rows.
 *
 * The result owns two plain declaration arrays and independent unsigned mask
 * Maps. Duplicate names resolve to the last row in the Map. Duplicate bits
 * resolve to the first row in getOgreFlagName. Numeric masks remain numeric.
 * @param {Element} node - Scene XML root.
 * @param {object} [context] - Snapshotted dialect and fallback exporter version.
 * @returns {object} Validated fields ready for atomic publication in userData.
 * @throws {OgreMaxError} For unexpected children or indices outside 0 through 31.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1405-L1446
 * @internal
 */
export function readFlagAliases(node, context) {
  const version = attr(node, 'ogreMaxVersion') || context?.ogreMaxVersion;
  const late = usesOgreMaxVersion({ sceneDialect: context?.sceneDialect, ogreMaxVersion: version }, 6, 3);
  const query = [], visibility = [];
  for (const container of children(node)) {
    if (container.tagName !== 'queryFlags' && container.tagName !== 'visibilityFlags') continue;
    const isQuery = container.tagName === 'queryFlags';
    const declarations = isQuery ? query : visibility;
    const offset = late ? query.length : 0;
    if (declarations.length > offset) declarations.length = offset;
    while (declarations.length < offset) declarations.push({ name: '', bit: 0 });
    for (const entry of children(container)) {
      check(entry.tagName === (isQuery ? 'queryFlag' : 'visibilityFlag'), `Unexpected flag element: ${entry.tagName}`);
      const name = attr(entry, 'name'), bit = integer(entry, 'bit');
      check(bit <= 31, 'Flag bit exceeds 31', 'E_RANGE');
      declarations.push({ name, bit });
    }
  }
  const tables = {};
  for (const [prefix, declarations] of [['ogreQueryFlag', query], ['ogreVisibilityFlag', visibility]]) {
    tables[`${prefix}Declarations`] = declarations;
    tables[`${prefix}Aliases`] = new Map(declarations.map(({ name, bit }) => [name, (2 ** bit) >>> 0]));
  }
  return tables;
}

/**
 * Publish independent alias tables after both namespaces validate.
 * @param {Element} node - Scene XML root.
 * @param {THREE.Scene} scene - Destination scene.
 * @param {object} [context] - Source dialect and exporter version.
 * @returns {void}
 * @throws {OgreMaxError} For unexpected elements or invalid bit indices.
 */
export function flagAliases(node, scene, context) {
  Object.assign(scene.userData, readFlagAliases(node, context));
}

/**
 * Look up the first name assigned to a bit in the ordered XML alias vector,
 * following OgreMax FlagAliases::GetBitName. An empty string is a valid name.
 * Return undefined only for an unassigned bit. Read declaration arrays so
 * lookup also works on native clones and JSON-restored scenes.
 * @param {THREE.Scene} scene - Loaded scene with ordered flag declarations.
 * @param {'query'|'visibility'} kind - Exact namespace.
 * @param {number} bit - Zero-based integer bit index from 0 through 31.
 * @returns {string|undefined} First matching name or undefined for no match.
 * @throws {OgreMaxError} For an invalid namespace, index or declaration table.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxTypes.hpp#L924-L957
 * @example
 * const name = getOgreFlagName(scene, 'query', 31);
 * if (name !== undefined) console.log(name);
 */
export function getOgreFlagName(scene, kind, bit) {
  check(kind === 'query' || kind === 'visibility', 'Invalid flag namespace');
  check(Number.isInteger(bit) && bit >= 0 && bit <= 31, 'Invalid flag bit index', 'E_RANGE');
  const rows = scene?.userData?.[kind === 'query' ? 'ogreQueryFlagDeclarations' : 'ogreVisibilityFlagDeclarations'];
  check(scene?.isScene && Array.isArray(rows), 'Missing scene flag declarations');
  for (const row of rows) {
    check(typeof row?.name === 'string' && Number.isInteger(row.bit) && row.bit >= 0 && row.bit <= 31,
      'Malformed scene flag declaration');
    if (row.bit === bit) return row.name;
  }
  return undefined;
}

/**
 * Combine named XML flags into an unsigned 32-bit mask.
 * Assign the result to camera.layers.mask for visibility or to
 * raycaster.params.OgreMax.queryMask for selection. An empty list selects nothing.
 * @param {Map<string, number>} aliases - Scene query or visibility dictionary.
 * @param {string[]} names - Case-sensitive alias names; repetitions are harmless.
 * @returns {number} Unsigned mask, including an unsigned bit-31 result.
 * @throws {OgreMaxError} For invalid arguments, unknown names or invalid map values.
 */
export function combineFlags(aliases, names) {
  check(aliases instanceof Map && Array.isArray(names), 'Expected flag dictionary and name array');
  let mask = 0;
  for (const name of names) {
    check(typeof name === 'string' && aliases.has(name), `Unknown flag alias: ${String(name)}`);
    const value = aliases.get(name);
    check(Number.isInteger(value) && value >= 0 && value <= 0xffffffff, 'Invalid alias mask');
    mask |= value;
  }
  return mask >>> 0;
}

/** OGRE render queue names mapped to numeric groups. */
const queues = { background: 0, skiesearly: 5, queue1: 10, queue2: 20, worldgeometry1: 25, queue3: 30, queue4: 40, main: 50, queue6: 60, queue7: 70, worldgeometry2: 75, queue8: 80, queue9: 90, skieslate: 95, overlay: 100, max: 105 };

/**
 * Map an OGRE queue and priority to stable Three.js renderOrder. OgreMax also
 * accepts a named queue plus an unsigned offset (for example `main+5`), capped
 * at its `max` queue. The versioned late OgreMax reader adds in one byte
 * before the cap. Compatibility input applies the cap before overflow.
 * Supplied offsets must fit one byte in either case.
 * @param {Element} node - Movable-object or subentity definition.
 * @param {number} [fallback=3276800] - Inherited render order when no queue is
 * specified; the reader defaults to OGRE's main queue (50).
 * @param {object} [context] - Source dialect and exporter version.
 * @returns {number} Queue-major ordering value.
 * @throws {OgreMaxError} For an invalid queue or priority.
 */
export function renderQueue(node, fallback = 50 * 65536, context) {
  const value = attr(node, 'renderQueue');
  if (!value && !node.hasAttribute('renderQueuePriority')) return fallback;
  const offset = /^([^+]+)\+\s*(\d+)\s*$/.exec(value);
  let queue;
  if (offset) {
    const name = offset[1].trim().toLowerCase();
    check(Object.hasOwn(queues, name), `Invalid render queue ${value}`);
    const amount = Number(offset[2]);
    check(Number.isSafeInteger(amount) && amount <= 255, 'Render queue offset exceeds one byte', 'E_RANGE');
    const sum = queues[name] + amount;
    queue = Math.min(usesOgreMaxVersion(context, 4, 4) ? sum % 256 : sum, queues.max);
  } else {
    queue = Object.hasOwn(queues, value.toLowerCase()) ? queues[value.toLowerCase()] : integer(node, 'renderQueue', Math.floor(fallback / 65536));
  }
  const priority = integer(node, 'renderQueuePriority');
  check(queue <= 255 && priority <= 65535, 'Render queue or priority exceeds its unsigned range', 'E_RANGE');
  return queue * 65536 + priority;
}

/** Dotted OgreMax exporter version with up to four components. @internal */
export const ogreMaxVersionPattern = /^\d+(?:\.\d+){0,3}$/;

/**
 * Select the versioned OgreMax reader behavior for one resource operation.
 * The exporter version is independent of formatVersion and minOgreVersion.
 * Versionless resources without a versioned scene owner use the historical
 * compatibility behavior. DotScene retains its own field policies.
 * @param {object} [context] - Source dialect and exporter version.
 * @param {number} minor - First OgreMax 2.x minor version with the feature.
 * @param {number} [patch=0] - First patch version within that minor version.
 * @returns {boolean} Whether the declared exporter version uses the feature.
 * @internal
 */
export function usesOgreMaxVersion(context, minor, patch = 0) {
  if (context?.sceneDialect === 'dotscene') return false;
  const version = context?.ogreMaxVersion?.trim();
  if (!version || !ogreMaxVersionPattern.test(version)) return false;
  const [major, currentMinor = 0, currentPatch = 0] = version.split('.').map(Number);
  return major > 2 || (major === 2 && (currentMinor > minor || (currentMinor === minor && currentPatch >= patch)));
}

/**
 * Read an optional uint32 movable-object mask. The 2.4.4 exporter introduced
 * clearing a mask by writing zero; the 2.6.3 reader invokes the setter for a
 * nonempty attribute even when the parsed value is zero. An empty attribute
 * takes the absent/default path in that reader. Older XML uses zero as the
 * default sentinel. Absent adapter settings stay distinct from an explicit clear.
 * @param {Element} node - Movable-object definition.
 * @param {'queryFlags'|'visibilityFlags'} name - Source mask attribute.
 * @param {object} [context] - Source dialect and exporter version.
 * @returns {number|undefined} Unsigned mask, or undefined for no source setter.
 * @throws {OgreMaxError} For invalid integers or values outside uint32.
 * @see https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html
 * @internal
 */
export function readMovableMask(node, name, context) {
  const clearable = usesOgreMaxVersion(context, 4, 4);
  if (clearable && attr(node, name) === '') return undefined;
  const value = integer(node, name);
  check(value <= 0xffffffff, 'Mask exceeds 32 bits', 'E_RANGE');
  return clearable ? value : value || undefined;
}

/**
 * Apply native visibility/shadow/layer/queue settings and preserve query masks.
 * Raycasting can opt into independent OGRE query masks using raycaster.params.OgreMax.
 * Distance settings are exposed for the scene runtime's camera-dependent update.
 * @param {Element} node - Movable-object definition.
 * @param {THREE.Object3D} object - Native render object or entity holder.
 * @param {object} [context] - Source dialect and exporter version.
 * @param {number} [fallbackOrder] - Established source order for a rebuilt
 * drawable. Pass zero explicitly when it represents the background queue.
 * @returns {void}
 * @throws {OgreMaxError} For invalid masks or distances.
 */
export function renderFlags(node, object, context, fallbackOrder = object.renderOrder || 50 * 65536) {
  object.visible = bool(node, 'visible', object.visible, context);
  drawableFlags(node, object, context, fallbackOrder);
}

/**
 * Apply the draw settings of an XML movable to a native implementation part.
 * Entities and billboard sets own visibility on their holder. Repeating the
 * source visible flag on each child would keep a hidden submesh or quad
 * culled after a node setter makes its owner visible. Child-local visibility
 * remains available to Three.js, LOD controllers and the application.
 * @param {Element} node - Movable-object definition.
 * @param {THREE.Object3D} object - Individual native drawable.
 * @param {object} [context] - Source dialect and exporter version.
 * @param {number} [fallbackOrder] - Established source queue and priority.
 * @returns {void}
 * @throws {OgreMaxError} For invalid flags, masks, distances or queues.
 * @internal
 */
export function drawableFlags(node, object, context, fallbackOrder = object.renderOrder || 50 * 65536) {
  object.castShadow = bool(node, 'castShadows', object.castShadow, context);
  object.receiveShadow = bool(node, 'receiveShadows', object.receiveShadow, context);
  object.renderOrder = renderQueue(node, fallbackOrder, context);
  const visibility = readMovableMask(node, 'visibilityFlags', context);
  if (visibility !== undefined) object.layers.mask = visibility;
  object.userData.ogreQueryFlags = readMovableMask(node, 'queryFlags', context) ?? 0xffffffff;
  const distance = number(node, 'renderingDistance');
  check(distance >= 0, 'Negative rendering distance');
  object.userData.ogreRenderingDistance = distance;
  const raycast = object.raycast;
  object.raycast = function(raycaster, intersections) {
    const mask = raycaster.params.OgreMax?.queryMask ?? 0xffffffff;
    if ((mask & this.userData.ogreQueryFlags) !== 0) raycast.call(this, raycaster, intersections);
  };
}
