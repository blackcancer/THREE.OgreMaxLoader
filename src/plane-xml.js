import { children, unsupported, unsupportedAttributes } from './xml.js';

/**
 * Validate plane field names before material or geometry allocation.
 * Accepted source fields follow OgreMaxScene/Model::LoadPlane, including raw
 * normal/upVector, buffer policies and shared application data. Queue priority
 * remains a project compatibility extension. A plane is a movable attached to
 * its owner, not a scene node: position/rotation/scale children are not setters
 * here; placement belongs to a parent node or bone attachment.
 * Every vector occurrence is structurally checked, including replaced ones and
 * those not selected by the DotScene first-child compatibility path. Numeric
 * conversion and buffer/data validation remain in their existing shared stages.
 * Permissive diagnostics retain complete offending source; unknown names do
 * not acquire rendering effects. Strict mode rejects before allocating geometry.
 * @param {Element} plane - Source plane element, never mutated.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for strict field-name mistakes.
 */
export function validatePlaneXML(plane, context) {
  unsupportedAttributes(plane, ['name', 'id', 'queryFlags', 'visibilityFlags', 'visible', 'distance', 'width', 'height', 'xSegments', 'ySegments', 'numTexCoordSets', 'uTile', 'vTile', 'material', 'normals', 'movablePlane', 'castShadows', 'receiveShadows', 'renderQueue', 'renderQueuePriority', 'renderingDistance'], context.diagnostics, context.strict);
  unsupported(plane, ['normal', 'upVector', 'vertexBuffer', 'indexBuffer', 'userDataReference', 'userData', 'noteTracks', 'customParameters'], context.diagnostics, context.strict);
  for (const vector of [...children(plane, 'normal'), ...children(plane, 'upVector')]) {
    unsupportedAttributes(vector, ['x', 'y', 'z'], context.diagnostics, context.strict);
    unsupported(vector, [], context.diagnostics, context.strict);
  }
}
