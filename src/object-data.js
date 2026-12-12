import { attr, bool, check, children, integer, metadata, number, ogreDirectText, signedInteger, unsupported, unsupportedAttributes } from './xml.js';

/**
 * Validate application-data fields shared by scenes, nodes and movables. OGRE's
 * reader uses `customParameter`; the older local `parameter` spelling remains
 * accepted as a compatibility alias. Raw userData/note text is unrestricted.
 * @param {Element} node - Parent object whose data children are inspected.
 * @param {object} [context] - Optional diagnostics and strict policy.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED in strict mode for unknown fields.
 */
function validateApplicationData(node, context) {
  if (!context?.diagnostics) return;
  const diagnostics = context.diagnostics, strict = context.strict;
  for (const reference of children(node, 'userDataReference')) {
    unsupportedAttributes(reference, ['id'], diagnostics, strict);
    unsupported(reference, [], diagnostics, strict);
  }
  for (const data of children(node, 'userData')) {
    unsupportedAttributes(data, [], diagnostics, strict);
    unsupported(data, ['property'], diagnostics, strict);
    for (const property of children(data, 'property')) {
      unsupportedAttributes(property, ['name', 'type', 'data'], diagnostics, strict);
      unsupported(property, [], diagnostics, strict);
    }
  }
  for (const custom of children(node, 'customParameters')) {
    unsupportedAttributes(custom, [], diagnostics, strict);
    unsupported(custom, ['customParameter', 'parameter'], diagnostics, strict);
    for (const parameter of children(custom)) {
      if (!['customParameter', 'parameter'].includes(parameter.nodeName)) continue;
      unsupportedAttributes(parameter, ['id', 'x', 'y', 'z', 'w'], diagnostics, strict);
      unsupported(parameter, [], diagnostics, strict);
    }
  }
  for (const tracks of children(node, 'noteTracks')) {
    unsupportedAttributes(tracks, [], diagnostics, strict);
    unsupported(tracks, ['noteTrack'], diagnostics, strict);
    for (const track of children(tracks, 'noteTrack')) {
      unsupportedAttributes(track, ['name'], diagnostics, strict);
      unsupported(track, ['note'], diagnostics, strict);
      for (const note of children(track, 'note')) {
        unsupportedAttributes(note, ['time'], diagnostics, strict);
        unsupported(note, [], diagnostics, strict);
      }
    }
  }
}

/**
 * Compatibility aliases must not configure the loader. Reserve the loader
 * namespace, its public callbacks and mesh slot/topology keys. Other names
 * remain available directly unless already owned by a scene factory.
 * @param {string} name - Case-sensitive application property name.
 * @returns {boolean} Whether the flat userData slot belongs to the runtime.
 * @internal
 */
function runtimeField(name) {
  return /^(?:ogre|(?:apply|configure|dispose|render|restore|update)Ogre)(?:[A-Z]|$)/.test(name)
    || ['materialName', 'materialSlot', 'operationType', 'usesharedvertices', 'extremes'].includes(name);
}

/**
 * Publish flat aliases only after final duplicate selection. Existing slots
 * (including non-configurable factory values) are never replaced. Defining
 * data descriptors keeps special keys such as __proto__ inert.
 * @param {object} data - Destination Three.js userData.
 * @param {object} properties - Source name/value dictionary.
 * @returns {void}
 * @internal
 */
function exposeProperties(data, properties) {
  for (const [name, value] of Object.entries(properties)) {
    if (runtimeField(name) || Object.hasOwn(data, name)) continue;
    Object.defineProperty(data, name, { value, enumerable: true, configurable: true, writable: true });
  }
}

/**
 * Retain a referenced model root's application values when its children
 * move onto the instance holder. Keep each source's original identity,
 * notes, custom parameters and companion records distinct from the host.
 * Root-to-root references form a chain in immediate-to-inner order.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxModel.cpp
 * @param {THREE.Object3D} holder - Instance node in its owning scene/model.
 * @param {THREE.Object3D} model - Privately loaded model before adoption.
 * @returns {void}
 * @internal
 */
export function retainModelData(holder, model) {
  const data = model.userData;
  if (!data.ogreSeparateUserData && !data.ogreModelUserData && data.ogreText === undefined &&
      data.ogreUserDataReference === undefined && !data.ogreNoteTracks && !data.ogreCustomParameters &&
      !data.ogreId && !Object.keys(data.ogreProperties).length) return;
  holder.userData.ogreModelUserData = {
    name: data.ogre.attributes.name ?? '', id: data.ogreId,
    records: data.ogreSeparateUserData ?? [], unmatched: data.ogreUnmatchedUserData ?? [],
    materials: data.ogreMaterialUserData ?? [], external: data.ogreExternalUserData ?? [],
    rootRecords: data.ogreUserDataRecords ?? [], rootText: data.ogreText,
    rootReference: data.ogreUserDataReference, properties: data.ogreProperties,
    noteTracks: data.ogreNoteTracks, customParameters: data.ogreCustomParameters,
    customParameterEntries: data.ogreCustomParameterEntries, nested: data.ogreModelUserData
  };
}

/**
 * Apply referenced model defaults after matching the host's own companion.
 * Each missing field is inherited independently. Explicit empty text or
 * references and false, zero or empty property values remain authoritative.
 * Model identity never participates in the host's source matching.
 * @param {THREE.Object3D} holder - Instance node after local companion binding.
 * @returns {void}
 * @internal
 */
export function inheritModelData(holder) {
  const data = holder.userData, model = data.ogreModelUserData;
  if (!model) return;
  if (model.rootText !== undefined) data.ogreText ??= model.rootText;
  if (model.rootReference !== undefined) data.ogreUserDataReference ??= model.rootReference;
  const inherited = Object.create(null);
  for (const [name, value] of Object.entries(model.properties)) {
    if (Object.hasOwn(data.ogreProperties, name)) continue;
    data.ogreProperties[name] = inherited[name] = value;
  }
  exposeProperties(data, inherited);
}

/**
 * Attach typed OgreMax application data to any Three.js scene object.
 * Raw XML remains in userData.ogre. Text, references, note tracks and shader custom
 * parameter vectors have separate keys; property names cannot pollute prototypes.
 * All property names remain accessible through userData.ogreProperties.
 * Flat aliases never override loader fields or an existing own property.
 * Scene roots select the first userData and userDataReference elements.
 * Other owners read repeated text and references in order. A reference can
 * clear its previous ID and a block without text leaves prior text intact.
 * Text selection discards indentation outside CDATA. Typed-property extensions
 * are parsed in order. Each customParameters or
 * noteTracks block replaces its preceding vector. Custom entries retain XML
 * order, while the lookup by ID reflects OGRE's last-write renderable value.
 * Property name/data attributes must exist, but CDATA string values and keys
 * may be empty. Missing attributes remain E_XML; empty numeric/boolean values
 * still fail their typed decoder rather than acquiring a default.
 * Custom components must be finite and not overflow float32, including entries
 * superseded by later blocks; valid values are retained without quantization.
 * @param {Element} node - Source scene, node or movable-object definition.
 * @param {THREE.Object3D} object - Destination object.
 * @param {object} [context] - Optional strict policy, source dialect and diagnostics collector.
 * @returns {THREE.Object3D} Same object, for construction chaining.
 * @throws {OgreMaxError} For invalid typed properties, note times, custom
 * parameter values or unknown nested fields under a strict context.
 */
export function objectData(node, object, context) {
  validateApplicationData(node, context);
  object.userData.ogre = metadata(node);
  object.userData.ogreId = attr(node, 'id');
  object.userData.ogreProperties = Object.create(null);
  const sceneRoot = node.nodeName === 'scene' && context?.sceneDialect !== 'dotscene';
  for (const [index, userData] of children(node, 'userData').entries()) {
    const text = ogreDirectText(userData);
    if ((!sceneRoot || index === 0) && text !== undefined) object.userData.ogreText = text;
    for (const p of children(userData, 'property')) {
      check(p.hasAttribute('name'), 'Missing name', 'E_XML');
      const name = attr(p, 'name'), type = attr(p, 'type', 'str');
      check(['str', 'string', 'bool', 'float', 'int'].includes(type), 'Unknown user property type');
      check(p.hasAttribute('data'), 'Missing data', 'E_XML');
      let value = attr(p, 'data');
      if (type === 'bool') value = bool(p, 'data');
      if (type === 'float') value = number(p, 'data');
      if (type === 'int') value = signedInteger(p, 'data', NaN, 'E_FORMAT');
      object.userData.ogreProperties[name] = value;
    }
  }
  exposeProperties(object.userData, object.userData.ogreProperties);
  const references = children(node, 'userDataReference');
  const reference = sceneRoot ? references[0] : references.at(-1);
  if (reference) object.userData.ogreUserDataReference = attr(reference, 'id');
  for (const custom of children(node, 'customParameters')) {
    const parameters = Object.create(null);
    const entries = [];
    for (const parameter of children(custom).filter(entry => ['customParameter', 'parameter'].includes(entry.nodeName))) {
      const id = integer(parameter, 'id');
      const value = ['x', 'y', 'z', 'w'].map(axis => number(parameter, axis));
      check(value.every(component => Number.isFinite(Math.fround(component))), 'Custom parameter component overflows float32');
      entries.push({ id, value });
      parameters[id] = value;
    }
    object.userData.ogreCustomParameterEntries = entries;
    object.userData.ogreCustomParameters = parameters;
  }
  for (const tracks of children(node, 'noteTracks')) {
    object.userData.ogreNoteTracks = children(tracks, 'noteTrack').map(track => ({
      name: attr(track, 'name'),
      notes: children(track, 'note').map(note => {
        const time = number(note, 'time'); check(time >= 0, 'Negative note time');
        return { time, text: ogreDirectText(note) ?? '' };
      })
    }));
  }
  return object;
}
