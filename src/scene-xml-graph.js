import { children } from './xml.js';

const movables = ['entity', 'light', 'camera', 'particleSystem', 'billboardSet', 'plane'];
const nodes = ['node', 'modelInstance'];
const edges = new Map([
  ['scene', ['nodes', 'light', 'camera', 'staticGeometries', 'instancedGeometries']],
  ['model', [...nodes, ...movables, 'boneAttachment']],
  ['nodes', nodes], ['node', [...nodes, ...movables]], ['modelInstance', [...nodes, ...movables]],
  ['entity', ['boneAttachments']], ['boneAttachments', ['boneAttachment']], ['boneAttachment', movables],
  ['staticGeometries', ['staticGeometry']], ['instancedGeometries', ['instancedGeometry']],
  ['staticGeometry', ['entities']], ['instancedGeometry', ['entities']], ['entities', ['entity']]
]);

/**
 * Walk only structural owners that can create OgreMax scene/model objects.
 * Unknown XML, application data, external descriptors, animation keys and
 * resource descriptions are opaque: a familiar descendant name does not grant
 * it scene effects. The default walk selects final attachment/manager/entity
 * containers, matching construction. Temporary manager entities never expose
 * their ignored attachments. Diagnostic attachment walks can include replaced
 * containers without giving their payloads dependency effects. XML order and
 * identity are retained; no recursion, DOM mutation, allocations or I/O occur.
 * A direct model boneAttachment remains an existing standalone-helper extension;
 * accepting it here does not add it to the model converter's grammar.
 * @param {Element} root - Scene, model, synthetic scene or structural subtree.
 * @param {boolean} [allAttachments=false] - Visit replaced ordinary attachment blocks.
 * @yields {{node:Element,batchMember:boolean}} Recognized owner and temporary-entity scope.
 * @returns {Generator<object,void,unknown>} Single-use source-order iterator.
 * @internal
 */
export function* sceneXMLGraph(root, allAttachments = false) {
  const stack = root ? [{ node: root, batchMember: false }] : [];
  while (stack.length) {
    const entry = stack.pop(), { node, batchMember } = entry;
    yield entry;
    if (batchMember && node.nodeName === 'entity') continue;
    const allowed = edges.get(node.nodeName);
    if (!allowed) continue;
    let parts = children(node).filter(part => allowed.includes(part.nodeName));
    const selected = node.nodeName === 'scene' ? ['staticGeometries', 'instancedGeometries']
      : ['staticGeometry', 'instancedGeometry'].includes(node.nodeName) ? ['entities']
        : node.nodeName === 'entity' && !allAttachments ? ['boneAttachments'] : [];
    for (const tag of selected) {
      const last = parts.filter(part => part.nodeName === tag).at(-1);
      parts = parts.filter(part => part.nodeName !== tag || part === last);
    }
    for (const part of parts.reverse()) stack.push({ node: part,
      batchMember: batchMember || ['staticGeometry', 'instancedGeometry'].includes(node.nodeName) });
  }
}

/**
 * Enumerate recognized attachment owners for grammar/slot-selection copies.
 * Replaced ordinary containers are included for human-error diagnostics; opaque
 * lookalikes and ignored geometry-manager attachments remain untouched.
 * @param {Element} root - Source or independently cloned structural root.
 * @returns {Element[]} Attachment identities in document order.
 * @internal
 */
export function attachmentElements(root) {
  return Array.from(sceneXMLGraph(root, true), entry => entry.node).filter(node => node.nodeName === 'boneAttachment');
}
