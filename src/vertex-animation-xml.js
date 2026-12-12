import { attr, children, unsupported, unsupportedAttributes } from './xml.js';

/**
 * Shared pinned-DTD field vocabulary for poses and vertex animations.
 * Whole-mesh preflight reuses these owners; standalone animation validation
 * retains its existing public-module contract. Required values, cardinality
 * and target-dependent constraints remain the responsibility of morphs().
 * @type {Object<string,Array<Array<string>>>}
 */
export const vertexAnimationVocabulary = {
  poses: [[], ['pose']],
  pose: [['target', 'index', 'name'], ['poseoffset']],
  poseoffset: [['index', 'x', 'y', 'z', 'nx', 'ny', 'nz'], []],
  animations: [[], ['animation']],
  animation: [['name', 'length'], ['baseinfo', 'tracks']],
  baseinfo: [['baseanimationname', 'basekeyframetime'], []],
  tracks: [[], ['track']],
  track: [['target', 'index', 'type'], ['keyframes']],
  keyframes: [[], ['keyframe']],
  keyframe: [['time'], ['position', 'normal', 'poseref']],
  position: [['x', 'y', 'z'], []],
  normal: [['x', 'y', 'z'], []],
  poseref: [['poseindex', 'influence'], []]
};

/**
 * Narrow the union of allowed keyframe children to the owning track's
 * actual payload. OGRE advances position and normal siblings independently,
 * so grouped and interleaved streams are equally valid. Unused payloads are
 * diagnosed once at their root. Invalid or absent track types retain the
 * union until the converter reports the type error.
 * @param {Element} owner - Current mesh or animation XML element.
 * @param {string[]} elements - Base vocabulary for this element.
 * @returns {string[]} Applicable child names in the current context.
 * @internal
 */
export function vertexPayload(owner, elements) {
  if (owner.nodeName !== 'keyframe') return elements;
  const type = attr(owner.parentNode?.parentNode, 'type');
  if (type === 'pose') return ['poseref'];
  if (type === 'morph') return ['position', 'normal'];
  return elements;
}

/**
 * Validate field spelling throughout mesh poses and vertex-animation XML.
 * Every direct poses/animations container is checked, including repetitions
 * ignored by the source's first-container reader. Known edges are traversed
 * iteratively in XML order; unknown children produce one diagnostic and are not interpreted
 * as vocabulary owners, even when their names match JavaScript prototypes.
 * Leaves reject unknown nested elements. The input DOM is never modified.
 *
 * This is a vocabulary check, not a validating DTD parser: cardinality, child
 * order and required/numeric values are separate
 * conversion checks. Pose and morph keys use distinct child vocabularies.
 * Call before geometry/material allocation so strict spelling
 * failures cannot allocate mesh resources. Permissive diagnostics retain the
 * existing source-reader behavior and do not imply unknown fields are supported.
 * @param {Element} node - Mesh root whose direct animation containers are checked.
 * @param {object} context - Loader validation policy.
 * @param {object[]} context.diagnostics - Mutable output for unsupported-field records.
 * @param {boolean} context.strict - Whether unknown fields reject immediately.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown attributes/children in strict mode.
 */
export function validateVertexAnimationXML(node, context) {
  const pending = children(node).filter(part => ['poses', 'animations'].includes(part.nodeName)).reverse();
  while (pending.length) {
    const owner = pending.pop();
    const [attributes, allowed] = vertexAnimationVocabulary[owner.nodeName];
    const elements = vertexPayload(owner, allowed);
    unsupportedAttributes(owner, attributes, context.diagnostics, context.strict);
    unsupported(owner, elements, context.diagnostics, context.strict);
    for (const part of children(owner).reverse()) if (elements.includes(part.nodeName)) pending.push(part);
  }
}
