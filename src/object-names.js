import { attr, check } from './xml.js';

const nodes = new Set(['node', 'modelInstance']);
const movables = new Set(['entity', 'light', 'camera', 'plane', 'billboardSet', 'particleSystem']);

/** Flattened scene-model children and their source host. @internal */
const modelHosts = new WeakMap();

/**
 * Preserve the anonymous child boundary created by OgreMaxScene::LoadNode
 * without inserting a transform into the existing Three.js graph. Model
 * reader references reuse their host and do not call this helper.
 * @param {THREE.Object3D} host - Scene node receiving model content.
 * @param {THREE.Object3D} child - Direct model-root child just adopted.
 * @returns {void}
 * @internal
 */
export function markModelChild(host, child) {
  modelHosts.set(child, host);
}

/**
 * Test whether a direct child belongs to an adopted model's implicit node.
 * The recorded host must still match after application reparenting.
 * @param {THREE.Object3D} owner - Current scene-node parent.
 * @param {THREE.Object3D} child - Direct child to classify.
 * @returns {boolean} Whether local host visibility skips this child.
 * @internal
 */
export function isModelChild(owner, child) {
  return modelHosts.get(child) === owner;
}

/**
 * Recognize scene nodes and the named world-geometry node published by
 * TerrainSceneManager, including serialized or cloned graph instances.
 * @param {THREE.Object3D} object - Logical object in the assembled graph.
 * @returns {boolean} Whether the object owns a source scene-node name.
 * @internal
 */
export function isOgreNamedNode(object) {
  const { ogre, ogreTerrainWorldNode } = object.userData;
  return nodes.has(ogre?.tag) || (ogre?.tag === 'terrain' && ogreTerrainWorldNode === true);
}

/**
 * Identify logical name owners. Additional material draws copy the owning
 * movable's metadata and name. Exclude these draws before checking source
 * namespaces or falling back to native names.
 * @param {THREE.Object3D} object - Graph object being indexed.
 * @returns {boolean} Whether the object may own a source name.
 * @internal
 */
export function isOgreNameOwner(object) {
  return !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay;
}

/**
 * Apply OgreMaxScene's explicit/empty-name fallback to a real named node owner.
 * Scene and model readers differ: the source model constructor uses a parameter
 * name plus instance prefix, without this scene-parent fallback. This helper
 * retains constructor names until the separate model assembly namespace pass.
 * DotScene anonymous particle holder labels remain a
 * compatibility extension. Anonymous/generated source node names are not invented.
 * No source DOM is modified. The logical holder carries an entity/particle name,
 * not each resource/template submesh. Source/node namespaces remain separate.
 * @param {Element} source - Movable declaration.
 * @param {THREE.Object3D} object - Constructed movable or logical holder.
 * @param {THREE.Object3D} parent - Destination owner.
 * @param {'scene'|'model'} reader - Source constructor reader.
 * @param {'ogremax'|'dotscene'} dialect - Scene dialect.
 * @returns {void}
 * @internal
 */
export function nameMovable(source, object, parent, reader, dialect) {
  const explicit = attr(source, 'name');
  object.name = explicit || (reader === 'scene' && dialect === 'ogremax' && nodes.has(parent.userData.ogre?.tag) && parent.name ? parent.name : object.name);
}

/**
 * Select the direct logical movables of an OgreMax RTT reference node.
 * A movable plane uses its owning node. Child scene nodes are independent.
 * A model-root movable selects its imported peers, excluding the host's
 * own movables. A direct host reference selects only its local objects.
 * A native reference or world-geometry holder can be used as a single object.
 * @param {THREE.Object3D} reference - Bound source node or reflection movable.
 * @param {boolean} [modelScope] - Explicit logical model boundary on a stored source node.
 * @returns {THREE.Object3D[]} Fresh list of direct logical movables, possibly empty.
 * @internal
 */
export function renderReferenceObjects(reference, modelScope) {
  if (modelScope !== undefined && reference.userData.ogreTerrainWorldNode) return [reference];
  const owner = modelScope !== undefined || nodes.has(reference.userData.ogre?.tag) ? reference
    : nodes.has(reference.parent?.userData.ogre?.tag) ? reference.parent : null;
  if (!owner) return [reference];
  const imported = modelScope ?? (reference !== owner && isModelChild(owner, reference));
  return owner.children.filter(object => isOgreNameOwner(object) && movables.has(object.userData.ogre?.tag)
    && isModelChild(owner, object) === imported);
}

const cubeViews = new WeakMap();

/**
 * Publish detached camera bindings after all targets have resolved.
 * @param {THREE.Object3D} root - Runtime owner.
 * @param {Map<string, THREE.Camera|null>} names - Null marks duplicate names.
 * @returns {Function} Release only this binding, preserving later rebindings.
 * @internal
 */
export function publishCubeViews(root, names) {
  cubeViews.set(root, names);
  return () => { if (cubeViews.get(root) === names) cubeViews.delete(root); };
}

/**
 * Resolve current graph names using known XML namespaces before native fallback.
 * Targets select nodes; RTT cameras select cameras; reflections select logical
 * movables. Versioned RTTs can select the entity namespace before using the
 * shared visibility lookup. Version-specific source modes restrict names
 * to imported scene nodes or source entity declarations including planes.
 * An entity lookup excludes untyped native objects.
 * Same-label nodes and movables are legal and never inherently ambiguous.
 * Untagged native graphs retain unique-name compatibility; resource submeshes,
 * opaque XML holders and prototype-shaped tags never become source namespace
 * entries. Typed entries take priority over identically named adapter descendants.
 * @param {THREE.Object3D} root - Current imported or native graph; never mutated.
 * @param {string} name - Exact case-sensitive name.
 * @param {'node'|'movable'|'camera'|'visibility'|'entity'|'renderEntity'|'renderNode'} namespace - Binding category.
 * @param {boolean} [required=true] - False allows an absent target with explicit position.
 * @param {string} [code='E_FORMAT'] - Caller binding error category.
 * @param {Map<string, THREE.Camera|null>} [faces] - Detached cameras available at this XML position.
 * @returns {THREE.Object3D|null} Unique typed/native object, or null when optional and absent.
 * @throws {OgreMaxError} For missing required or ambiguous names.
 * @internal
 */
export function findOgreObject(root, name, namespace, required = true, code = 'E_FORMAT', faces) {
  const nodeMatches = [], movableMatches = [], cameraMatches = [], entityMatches = [], nativeMatches = [];
  root.traverse(object => {
    if (object.name !== name || !isOgreNameOwner(object)) return;
    const tag = object.userData.ogre?.tag;
    if (isOgreNamedNode(object)) nodeMatches.push(object);
    else if (movables.has(tag)) {
      movableMatches.push(object);
      if (tag === 'camera') cameraMatches.push(object);
      if ((tag === 'entity' || namespace === 'renderEntity' && tag === 'plane') && !object.userData.ogreBatchMember) entityMatches.push(object);
    } else if (tag === undefined) nativeMatches.push(object);
  });
  if (namespace === 'camera' && faces?.has(name)) {
    const face = faces.get(name);
    check(face, `Missing or ambiguous camera name ${name}`, code);
    cameraMatches.push(face);
  }
  const sourceEntity = namespace === 'entity' || namespace === 'renderEntity';
  const typed = sourceEntity ? entityMatches : namespace === 'node' || namespace === 'renderNode' ? nodeMatches : namespace === 'camera' ? cameraMatches
    : namespace === 'visibility' && nodeMatches.length ? nodeMatches : movableMatches;
  const matches = typed.length || sourceEntity || namespace === 'renderNode' ? typed : nativeMatches;
  check(matches.length <= 1 && (!required || matches.length === 1), `Missing or ambiguous ${namespace} name ${name}`, code);
  return matches[0] || null;
}

/**
 * Look up the current graph by XML name without conflating node and movable
 * namespaces. Unlike native getObjectByName, a same-labelled owner and child
 * are unambiguous when a category is selected. Names and categories are case
 * sensitive; invalid, missing or duplicate entries reject instead of guessing.
 * Source metadata survives native clone/JSON graph reconstruction, so lookup
 * returns that graph's own objects, not captured original pointers. This does
 * not rehydrate runtime tracking/animation controllers. Native untagged graphs
 * retain unique-name compatibility; typed source entries take priority.
 * The camera category on a live scene also resolves detached cube views
 * at their last evaluated pose until render texture disposal.
 * @param {THREE.Object3D} root - Imported scene/model/mesh or native graph.
 * @param {string} name - Exact name, including empty names when uniquely assigned.
 * @param {'node'|'movable'|'camera'|'visibility'} [namespace='movable'] - XML binding category; visibility prefers a source node.
 * @returns {THREE.Object3D} Current unique matching object.
 * @throws {OgreMaxError} E_FORMAT for invalid arguments, missing or ambiguous matches.
 */
export function getOgreObjectByName(root, name, namespace = 'movable') {
  check(root?.isObject3D && typeof name === 'string' && ['node', 'movable', 'camera', 'visibility'].includes(namespace), 'Invalid OGRE name lookup');
  return findOgreObject(root, name, namespace, true, 'E_FORMAT', cubeViews.get(root));
}
