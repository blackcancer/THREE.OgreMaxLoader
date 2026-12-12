import { findOgreObject, isModelChild, renderReferenceObjects } from './object-names.js';

/**
 * Resolve an OgreMax visibility owner once. The older reader names scene
 * nodes. The later one looks up an Entity (also created for XML planes)
 * and keeps its attachment node. Imported model roots can share a physical
 * host with local objects, so keep the logical boundary separately.
 * Unknown source names have no effect. Report them for authoring tools.
 * @param {THREE.Scene} root - Fully assembled scene.
 * @param {object} entry - Current XML target description.
 * @param {string} name - Exact scene node or entity key.
 * @returns {{node:THREE.Object3D,imported:boolean}|null} Stable source attachment.
 * @throws {OgreMaxError} For ambiguous source names.
 * @internal
 */
function lookup(root, entry, name) {
  const entity = entry.visibilityMode === 'ogremax2011';
  const object = findOgreObject(root, name, entity ? 'renderEntity' : 'renderNode', false);
  const node = entity ? object?.parent : object;
  if (!node) {
    entry.diagnostics?.push({ code: 'I_RENDER_OBJECT_MISSING', target: entry.name, name, namespace: entity ? 'entity' : 'node' });
    return null;
  }
  return { node, imported: entity && isModelChild(node, object) };
}

/**
 * Bind visibility lists to node identities. Cube position follows the
 * resolved node, or the camera and source origin if the name was absent.
 * A detached reflection plane has no owner to hide. Only the two target
 * kinds handled by the original readers have a render object.
 * @param {THREE.Scene} root - Assembled scene with typed XML names.
 * @param {object} entry - Mutable target binding.
 * @returns {void}
 * @throws {OgreMaxError} For ambiguous owners.
 * @internal
 */
export function bindSourceVisibility(root, entry) {
  const owners = names => [...new Set(names)].map(name => lookup(root, entry, name)).filter(Boolean);
  entry.hiddenOwners = owners(entry.hiddenNames);
  entry.exclusiveOwners = owners(entry.exclusiveNames);
  entry.referenceOwner = null;
  if (entry.kind === 'cubic' && entry.referenceName) {
    entry.referenceOwner = lookup(root, entry, entry.referenceName);
    entry.reference = entry.referenceOwner?.node ?? null;
  } else if (entry.kind === '2d' && entry.reference?.userData.ogrePlane) {
    const node = entry.reference.parent;
    if (node) entry.referenceOwner = { node, imported: isModelChild(node, entry.reference) };
  }
}

/**
 * Read direct attachments at the time of each target update. OGRE's
 * SceneNodeArray stores nodes, so a moved child no longer receives the
 * setter on its former parent. Child scene nodes are never hidden here.
 * @param {object} entry - Bound target with current owner lists.
 * @param {boolean} [initial=false] - Skip render-object suppression at load.
 * @returns {{hidden:Set<THREE.Object3D>,exclusive:Set<THREE.Object3D>}} Ordered unique objects per operation.
 * @internal
 */
export function sourceVisibility(entry, initial = false) {
  const expand = owners => new Set(owners.flatMap(({ node, imported }) => renderReferenceObjects(node, imported)));
  const hidden = expand(entry.hiddenOwners);
  if (!initial && entry.hideReference && entry.referenceOwner) {
    for (const object of expand([entry.referenceOwner])) hidden.add(object);
  }
  return { hidden, exclusive: expand(entry.exclusiveOwners) };
}
