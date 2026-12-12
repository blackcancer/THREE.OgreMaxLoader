import { attr, check, children, cloneXMLData, documentRoot, metadata, unsupported, unsupportedAttributes } from './xml.js';
import { baseURL, resolveURL } from './resources.js';
import { resourceName } from './resource-locations.js';
import { materialResources } from './material-library.js';
import { originalMaterial } from './material-variants.js';

const externalFields = ['type', 'name', 'id', 'userDataReference'];
const recordFields = [...externalFields, '__name', '__id', '__userDataReference'];
const movableTags = new Set(['entity', 'light', 'camera', 'plane', 'particleSystem', 'billboardSet', 'staticGeometry', 'instancedGeometry']);
const otherObjectTags = new Set(['item', 'terrain', 'skyBox', 'skyDome', 'skyPlane']);
const ownerTypes = ['object', 'node', 'material', 'scene', 'model', 'external', 'terrain', 'skyBox', 'skyDome', 'skyPlane'];
const anonymousOwners = new Set(['terrain', 'skyBox', 'skyDome', 'skyPlane']);
const userDataOwners = [...ownerTypes, 'externalUserData'];
const materialDocuments = new WeakMap();

/**
 * @typedef {object} OgreSeparateUserData
 * @property {string} type - Source owner category or an explicit application type.
 * @property {string} name - Original exported name before instance renaming.
 * @property {string} id - Opaque source identifier, possibly empty.
 * @property {string} userDataReference - Opaque reference, possibly empty.
 * @property {string} userData - Direct text or CDATA, with XML line normalization.
 * @property {object} source - Detached XML metadata, including original field spelling.
 * @property {boolean} [independent] - Record from an externalUserData block whose type is application data.
 */

/**
 * @typedef {object} OgreUserDataDocument
 * @property {OgreSeparateUserData[]} records - Source-order records including duplicates.
 * @property {object[]} diagnostics - Unsupported fields reported in permissive mode.
 */

/**
 * Decode the separate runtime data emitted by OgreMax. A userData root may
 * carry the document owner's text and contain object, node and other owner
 * entries. A model or scene sidecar uses this same root. An externalUserData
 * block may occur inside this wrapper or as a separate document element.
 * Independent external records preserve their application-defined
 * type/name/id/userDataReference without gaining a graph owner.
 * Support adjacent TinyXML document elements in
 * string input by parsing inside a private envelope using the normal XML parser.
 * An XML declaration is validated separately before moving past it. Comments
 * and CDATA can contain XML-looking input. The parser never interprets payloads
 * as loader directives. Caller DOM and previously returned records are untouched.
 * @param {string|XMLDocument} xml - Sidecar contents or a well-formed XMLDocument.
 * @param {object} [options] - Unknown field policy.
 * @param {boolean} [options.strict=false] - Reject unsupported XML fields.
 * @param {object[]} [options.diagnostics] - Optional destination for permissive diagnostics.
 * @returns {OgreUserDataDocument} Independently decoded records and diagnostics.
 * @throws {OgreMaxError} E_XML for malformed documents/DTD, or E_UNSUPPORTED in strict mode.
 * @see https://xiazai.zol.com.cn/detail/46/457689.shtml
 */
export function parseOgreUserData(xml, { strict = false, diagnostics = [] } = {}) {
  const envelope = 'ogreMaxUserDataDocument';
  let document;
  if (typeof xml === 'string') {
    let text = xml.replace(/^\uFEFF/, '');
    const declaration = /^<\?xml[ \t\r\n][\s\S]*?\?>/.exec(text);
    if (declaration) {
      documentRoot(`${declaration[0]}<${envelope}/>`);
      text = text.slice(declaration[0].length);
    }
    document = documentRoot(`<${envelope}>${text}</${envelope}>`);
  } else {
    const root = documentRoot(xml);
    document = root.ownerDocument.createElement(envelope);
    document.appendChild(root.cloneNode(true));
  }
  check(!hasContainerText(document), 'Unexpected top-level user data text', 'E_XML');

  unsupported(document, ['userData', ...userDataOwners], diagnostics, strict);
  const records = [];
  for (const root of children(document)) {
    if (root.nodeName === 'userData') {
      readRecord(root, '', true);
      unsupported(root, userDataOwners, diagnostics, strict);
      for (const entry of children(root)) {
        if (ownerTypes.includes(entry.nodeName)) readRecord(entry, entry.nodeName);
        else if (entry.nodeName === 'externalUserData') readExternalRecords(entry);
      }
    } else if (root.nodeName === 'externalUserData') readExternalRecords(root);
    else if (ownerTypes.includes(root.nodeName)) readRecord(root, root.nodeName);
  }
  return { records, diagnostics };

  /**
   * Capture independent application records while retaining source order.
   * @param {Element} container - An externalUserData wrapper.
   * @returns {void}
   */
  function readExternalRecords(container) {
    unsupportedAttributes(container, [], diagnostics, strict);
    check(!hasContainerText(container), 'Unexpected externalUserData container text', 'E_XML');
    unsupported(container, ['userData'], diagnostics, strict);
    for (const entry of children(container, 'userData')) readRecord(entry, '', false, true);
  }

  /**
   * Capture an owner and its direct payload. Indentation around CDATA is XML
   * formatting. Plain XML text and consecutive CDATA fragments remain data.
   * @param {Element} node - Primary owner or child record.
   * @param {string} type - Inferred owner category, empty for an untyped root.
   * @param {boolean} [container=false] - Allow nested owners and ignore pure grouping elements.
   * @param {boolean} [independent=false] - Mark an external application record.
   * @returns {void}
   */
  function readRecord(node, type, container = false, independent = false) {
    unsupportedAttributes(node, independent ? externalFields : recordFields, diagnostics, strict);
    if (!container) unsupported(node, [], diagnostics, strict);
    const parts = Array.from(node.childNodes);
    const hasCDATA = parts.some(part => part.nodeType === 4);
    const direct = parts.filter(part => part.nodeType === 4 ||
      (part.nodeType === 3 && (!hasCDATA || /[^ \t\r\n]/.test(part.nodeValue))));
    if (container && !node.attributes.length && !hasCDATA &&
        !direct.some(part => /[^ \t\r\n]/.test(part.nodeValue))) return;
    records.push({
      type: attr(node, 'type', type), name: attr(node, 'name', independent ? '' : attr(node, '__name')),
      id: attr(node, 'id', independent ? '' : attr(node, '__id')),
      userDataReference: attr(node, 'userDataReference', independent ? '' : attr(node, '__userDataReference')),
      userData: direct.map(part => part.nodeValue).join(''), source: metadata(node),
      ...(independent ? { independent: true } : {})
    });
  }
}

/**
 * Detect text outside a data record. Grouping nodes and the transport envelope
 * permit indentation, comments, processing instructions and element children.
 * @param {Element} container - Separate data grouping node.
 * @returns {boolean} Whether a direct child contains unexpected payload text.
 * @internal
 */
function hasContainerText(container) {
  return Array.from(container.childNodes).some(node => node.nodeType === 4 ||
    (node.nodeType === 3 && /[^ \t\r\n]/.test(node.nodeValue)));
}

/**
 * Open an explicitly registered companion or discover a listed sibling in
 * the owner's directory. The exporter removes the final extension before
 * adding .userdata.xml. A transport .xml suffix on a scene or model is
 * stripped first. Discovery uses a fresh path without owner URL parameters.
 * Mounted archive paths and concurrent owners use the normal transaction
 * transport and cache. A listed file is a required dependency. Diagnostics
 * are part of the owning operation and malformed files reject transactionally.
 * @param {string} owner - Canonical scene, model or script URL.
 * @param {string} directory - Resource lookup base for the owner.
 * @param {Resources} context - Open load transaction.
 * @returns {Promise<OgreUserDataDocument|undefined>} Parsed sidecar, if configured.
 * @throws {OgreMaxError} E_ADAPTER, E_IO, E_XML or E_UNSUPPORTED.
 * @internal
 */
export async function readUserDataCompanion(owner, directory, context) {
  const files = context.configuration.userDataFiles;
  const reference = files.get(owner) ?? files.get(owner.split(/[?#]/)[0]);
  if (reference !== undefined) {
    // An explicit name can also address an in-memory sibling outside a mount.
    // Preserve the URL (including its suffix) for normal transport and caching.
    if (context.configuration.discoverUserData) {
      const target = resolveURL(reference, directory).split(/[?#]/)[0];
      context.locations.listedSibling(baseURL(target), resourceName(target));
    }
    const { data } = await context.locations.open(reference, directory);
    return parseOgreUserData(data, context);
  }
  if (!context.configuration.discoverUserData) return undefined;
  const name = resourceName(owner.split(/[?#]/)[0]);
  if (!name || name === '.' || name === '..') return undefined;
  const stem = name.replace(/\.(?:(?:scene|model)\.xml|[^.]*)$/i, '');
  const target = context.locations.listedSibling(directory, stem + '.userdata.xml');
  return target === undefined ? undefined : parseOgreUserData(await context.text(target), context);
}

/**
 * Associate an operation-owned sidecar with an assembled scene or model.
 * Names and IDs must match. A record's reference may supply the owner's
 * reference when the source document omits it and other fields identify it.
 * The exported sky and terrain categories also allow unique unnamed owners.
 * Source names remain usable after the model receives a Three.js namespace. Generic
 * object records select movable owners, with nodes included only when an
 * exact source identity resolves there and no movable matches. Ambiguous
 * records and records for skipped or absent objects remain visible on the
 * root. Independent external records join the root's external XML data.
 * Inline text has priority. Material records retain their source names
 * on the returned graph so shared or borrowed materials are never rewritten.
 * @param {THREE.Object3D} root - Scene/model with its XML objects and attachments.
 * @param {OgreUserDataDocument} document - Independently parsed companion.
 * @param {Set<THREE.Object3D>} [foreign] - Imported model subtrees owned by another XML source.
 * @param {OgreExternalItemEntry[]} [externals] - Selected source descriptors and holders.
 * @returns {void}
 * @internal
 */
export function bindUserDataCompanion(root, document, foreign = new Set(), externals = []) {
  const { records } = document;
  root.userData.ogreSeparateUserData = records;
  const targets = new Map(), byTag = new Map(), identities = new Map(), pending = [root];
  const model = root.userData.ogreModel === true;
  for (const { holder } of externals) if (!holder.parent) pending.push(holder);
  while (pending.length) {
    const object = pending.pop();
    if (foreign.has(object)) continue;
    for (const child of object.children) pending.push(child);
    const { ogre } = object.userData;
    if (!ogre) continue;
    const { tag, attributes: { name, id } } = ogre;
    const userDataReference = object.userData.ogreUserDataReference;
    identities.set(object, { tag, name, id });
    if (!byTag.has(tag)) byTag.set(tag, []);
    byTag.get(tag).push(object);
    for (const key of [name, id, userDataReference]) {
      if (!key) continue;
      if (!targets.has(key)) targets.set(key, new Set());
      targets.get(key).add(object);
    }
  }
  const unmatched = [], materialRecords = [], externalRecords = [];
  for (const record of records) {
    const { type, name, id, userDataReference } = record;
    if (record.independent) {
      externalRecords.push(record);
      continue;
    }
    if (type === 'material') {
      materialRecords.push(record);
      continue;
    }
    const documentOwner = (!type && record.source?.tag === 'userData') || type === (model ? 'model' : 'scene');
    const key = id || name || userDataReference;
    const singletonKind = anonymousOwners.has(type) && !id && !name;
    const choices = documentOwner ? [root] : singletonKind ? byTag.get(type) : targets.get(key);
    const candidates = Array.from(choices ?? []).filter(object => {
      const source = identities.get(object);
      if (!source) return false;
      const { tag } = source;
      const node = tag === 'node' || tag === 'modelInstance';
      const scoped = documentOwner || !type || tag === type || (type === 'node' && node) ||
        (type === 'object' && (movableTags.has(tag) || node || otherObjectTags.has(tag))) || (type === 'external' && tag === 'item');
      const currentReference = object.userData.ogreUserDataReference;
      return scoped && (!name || name === source.name) && (!id || id === source.id) &&
        (!userDataReference || userDataReference === currentReference ||
          (currentReference === undefined && (documentOwner || singletonKind || name || id)));
    });
    const exactReference = userDataReference ? candidates.filter(object => object.userData.ogreUserDataReference === userDataReference) : [];
    const compatible = exactReference.length ? exactReference : candidates;
    const movables = type === 'object' ? compatible.filter(object => movableTags.has(identities.get(object).tag)) : [];
    const matches = movables.length ? movables : compatible;
    const target = matches.length === 1 ? matches[0] : undefined;
    if (!target) {
      unmatched.push(record);
      continue;
    }
    (target.userData.ogreUserDataRecords ??= []).push(record);
    target.userData.ogreText ??= record.userData;
    if (userDataReference && target.userData.ogreUserDataReference === undefined) {
      target.userData.ogreUserDataReference = userDataReference;
      if (!targets.has(userDataReference)) targets.set(userDataReference, new Set());
      targets.get(userDataReference).add(target);
    }
  }
  root.userData.ogreUnmatchedUserData = unmatched;
  root.userData.ogreMaterialUserData = materialRecords;
  if (externalRecords.length) {
    root.userData.ogreExternalUserData = [...(root.userData.ogreExternalUserData ?? []), ...externalRecords];
  }
  for (const { descriptor, holder } of externals) {
    if (holder.userData.ogreUserDataRecords) {
      descriptor.userData = holder.userData.ogreText;
      descriptor.userDataReference = holder.userData.ogreUserDataReference ?? '';
      descriptor.userDataRecords = cloneXMLData(holder.userData.ogreUserDataRecords);
    }
  }
}

/**
 * Attach material application records to the owned variants of matching names.
 * The converted library array is also associated with all records, including
 * unmatched names and borrowed materials. Passes and alternate techniques
 * share the resource-level data even when their native names are generated.
 * @param {THREE.Material[]} materials - Selected OGRE materials.
 * @param {OgreUserDataDocument} document - Companion decoded for this script.
 * @param {Set<object>} borrowed - Caller-owned material/texture identities.
 * @returns {void}
 * @internal
 */
export function bindMaterialUserData(materials, document, borrowed) {
  materialDocuments.set(materials, document.records);
  const index = new Map();
  for (const record of document.records) {
    if (record.independent || record.type !== 'material' || !record.name) continue;
    if (!index.has(record.name)) index.set(record.name, []);
    index.get(record.name).push(record);
  }
  for (const material of materials) {
    const records = index.get(material.name);
    if (!records || borrowed.has(material)) continue;
    for (const member of materialResources(material)) {
      if (borrowed.has(member)) continue;
      member.userData.ogreUserDataRecords ??= records;
      member.userData.ogreText ??= records[0].userData;
    }
  }
}

/**
 * Read separate material data associated with a returned material library,
 * scene or model. The full ordered library list includes unmatched and
 * borrowed material names. Individual material instances expose their
 * script-level records, which native clones retain in userData. With a scene
 * or model owner, resolve its own records by the material's source name.
 * For an adopted model instance, pass the instance holder as the owner.
 * @param {THREE.Material[]|THREE.Material|string} value - Library, material or source name.
 * @param {THREE.Object3D} [owner] - Source graph to search for contextual records.
 * @returns {OgreSeparateUserData[]} Applied or preserved records, or an empty array.
 */
export function getOgreMaterialUserData(value, owner) {
  if (owner?.isObject3D) {
    const source = value?.isMaterial ? originalMaterial(value) : undefined;
    const name = typeof value === 'string' ? value : source?.userData.ogreOriginalMaterialName ?? source?.name;
    const records = owner.userData.ogreMaterialUserData ?? owner.userData.ogreModelUserData?.materials ?? [];
    return name ? records.filter(record => record.name === name) : [];
  }
  return materialDocuments.get(value) ?? value?.userData?.ogreUserDataRecords ?? [];
}
