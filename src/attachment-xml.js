import { children, unsupported, unsupportedAttributes } from './xml.js';
import { attachmentElements } from './scene-xml-graph.js';

const contentNames = ['position', 'rotation', 'scale', 'entity', 'light', 'camera', 'particleSystem', 'billboardSet', 'plane'];
const transformFields = {
  position: ['x', 'y', 'z'],
  scale: ['x', 'y', 'z', 'factor'],
  rotation: ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w']
};

/**
 * Validate a bone attachment's own XML grammar before movable selection.
 * The OgreMax readers accept name/bone, direct TRS and six movable families;
 * nodes, model instances, animations and targeting blocks are not attachment
 * content. Strict mode rejects unknown names. Permissive mode records their
 * complete source and removes unsupported direct children from a deep copy,
 * preventing an unknown node from creating objects or fetching dependencies.
 * Direct transform attributes and nested rotation axis/angle fields are checked
 * for spelling. Existing shared rotation forms and scale factor remain accepted
 * compatibility forms. Numeric values, required bone resolution and movable
 * descriptions are validated by their respective conversion stages.
 * @param {Element} attachment - Source boneAttachment; never mutated.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @returns {Element} Independent source copy containing supported content only.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict structural mistakes.
 */
export function attachmentContent(attachment, context) {
  return sanitizeAttachment(attachment.cloneNode(true), context);
}

/**
 * Strip unsupported children only on a private working copy.
 * @param {Element} attachment - Owned attachment subtree.
 * @param {object} context - Diagnostic policy.
 * @returns {Element} The same element with validated grammar.
 * @internal
 */
function sanitizeAttachment(attachment, context) {
  unsupportedAttributes(attachment, ['name', 'bone'], context.diagnostics, context.strict);
  unsupported(attachment, contentNames, context.diagnostics, context.strict);
  for (const part of children(attachment)) {
    if (!contentNames.includes(part.nodeName)) {
      attachment.removeChild(part);
      continue;
    }
    const fields = transformFields[part.nodeName];
    if (!fields) continue;
    unsupportedAttributes(part, fields, context.diagnostics, context.strict);
    const leaves = part.nodeName === 'rotation' ? ['axis', 'angle'] : [];
    unsupported(part, leaves, context.diagnostics, context.strict);
    for (const leaf of children(part).filter(node => leaves.includes(node.nodeName))) {
      unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], context.diagnostics, context.strict);
      unsupported(leaf, [], context.diagnostics, context.strict);
    }
  }
  return attachment;
}

/**
 * Copy a scene or model and validate its attachment grammar before any I/O.
 * Sanitize each attachment in the same private tree, descendants first.
 * Nested entities keep their identities throughout validation. Unknown attachment content cannot
 * contribute material names or model/mesh references during later discovery.
 * Required bone resolution and movable resource validity remain runtime stages.
 * @param {Element} root - Parsed scene or model root, never mutated.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @returns {Element} Independent root with validated attachment structure.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict structural mistakes.
 */
export function attachmentXML(root, context) {
  const copy = root.cloneNode(true);
  for (const source of attachmentElements(copy).reverse()) {
    sanitizeAttachment(source, context);
  }
  return copy;
}
