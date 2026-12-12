import { attachmentPoses } from './scene-attachments.js';
import { validateEntityDescription, validateBatchEntityDescription } from './entity-description.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

/**
 * Decode ordinary and selected manager entity descriptions before resource effects.
 * Recognized node/model owners and the source-selected final boneAttachments
 * block are traversed without resolving meshes, materials, bones or targets.
 * Replaced model slots are selected/validated by the preceding model workflow.
 * Opaque subtrees do not gain effects. Selected explicit geometry-manager
 * temporary entities use their reduced decoder, never ordinary movable flags.
 * Every ordinary entity/container field name still validates through the shared
 * decoder, including replaced blocks; ignored attachment
 * payload scalars do not acquire active setters. Newly deferred definitions are
 * decoded by scene population rather than trusting a cached unrelated identity.
 * Only CPU holders and owned description/data values are created. No geometry,
 * material, camera, target, archive or adapter is allocated or invoked.
 * @param {Element} root - Scene or synthetic model scene; never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @param {boolean} [model=false] - Apply final model transforms to selected slots.
 * @returns {WeakMap<Element, {attachments: (object[]|undefined), bufferPolicies: object|null, overrides: Element[], manualOverrides: (Element[][]|undefined), skeletonBlendMode:(string|undefined)}>} Checked
 * identities with policy/override values reused by population; not a DOM cache
 * across separate calls or a guarantee against application DOM mutation.
 * @throws {OgreMaxError} Shared entity grammar/TRS/flag/buffer/data failures.
 * Resource-dependent bone, mesh, material and renderer errors remain later.
 * @internal
 */
export function validateEntities(root, context, model = false) {
  const checked = new WeakMap();
  for (const { node, batchMember } of sceneXMLGraph(root)) {
    if (node.nodeName !== 'entity') continue;
    const value = batchMember ? validateBatchEntityDescription(node, context) : validateEntityDescription(node, context);
    if (!batchMember) value.attachments = attachmentPoses(node, context.sceneDialect, model);
    checked.set(node, value);
  }
  return checked;
}
