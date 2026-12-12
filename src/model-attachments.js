import { children } from './xml.js';
import { attachmentXML } from './attachment-xml.js';
import { validateModelMovable } from './model-descriptions.js';
import { attachmentElements } from './scene-xml-graph.js';

/**
 * Copy an OgreMax model and resolve its single movable slot per bone attachment.
 * OgreMaxModel::LoadBoneAttachment replaces that slot in XML order, unlike the
 * scene reader which creates each movable immediately. Only the last entity,
 * light, camera, particle system, billboard set or plane remains eligible for
 * dependency loading. Transform children and empty attachments are preserved.
 * The caller's DOM is never modified. Attachment grammar is validated before
 * selection, including nested attachments in replaced descriptions. Replaced
 * movables also pass shared CPU description conversion without disposable
 * native allocations, controller construction or resource I/O. This
 * checks the implemented converters, not every historical exporter field.
 * @param {Element} model - Parsed OgreMax model root.
 * @param {{diagnostics: object[], strict: boolean}} [context] - Structural diagnostic policy; defaults to permissive recording.
 * @returns {Element} Independent deep copy with replaced movables removed.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict attachment grammar errors.
 */
export function selectModelAttachments(model, context = { diagnostics: [], strict: false }) {
  const copy = attachmentXML(model, context);
  // Resolve inner slots first so an outer replaced entity does not validate
  // already replaced inner movables a second time.
  for (const attachment of attachmentElements(copy).reverse()) {
    const objects = children(attachment).filter(node => ['entity', 'light', 'camera', 'particleSystem', 'billboardSet', 'plane'].includes(node.nodeName));
    for (const object of objects.slice(0, -1)) {
      validateModelMovable(object, context);
      attachment.removeChild(object);
    }
  }
  return copy;
}
