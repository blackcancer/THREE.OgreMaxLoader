import { children, unsupported, unsupportedAttributes } from './xml.js';

// Twenty DTD owners plus implemented shared-transform extensions. These names
// describe supported vocabulary, not DTD cardinality or source-reader defaults.
const vectors = ['x', 'y', 'z'];
const rotations = ['angle', 'qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angleX', 'angleY', 'angleZ', 'order'];
const transforms = ['position', 'translate', 'translation', 'rotation', 'rotate', 'scale'];
const vocabulary = {
  skeleton: [['blendmode'], ['bones', 'bonehierarchy', 'animations', 'animationlinks']],
  bones: [[], ['bone']],
  bone: [['id', 'name'], transforms],
  position: [vectors, []],
  rotation: [rotations, ['axis', 'angle']],
  axis: [vectors, []],
  bonehierarchy: [[], ['boneparent']],
  boneparent: [['bone', 'parent'], []],
  animations: [[], ['animation']],
  animation: [['name', 'length', 'interpolationMode', 'rotationInterpolationMode'], ['baseinfo', 'tracks']],
  baseinfo: [['baseanimationname', 'basekeyframetime'], []],
  tracks: [[], ['track']],
  track: [['bone'], ['keyframes']],
  keyframes: [[], ['keyframe']],
  keyframe: [['time'], transforms],
  translate: [vectors, []],
  rotate: [rotations, ['axis', 'angle']],
  scale: [['factor', ...vectors], []],
  animationlinks: [[], ['animationlink']],
  animationlink: [['skeletonName', 'scale'], []],
  translation: [vectors, []],
  angle: [['value'], []]
};

/**
 * Validate all skeleton XML field spellings before constructing a bone forest.
 * The twenty pinned DTD owners are checked alongside already implemented local
 * transform aliases, quaternion/Euler/attribute-axis rotations and interpolation
 * attributes. Known edges are visited iteratively in XML order, including every
 * repeated container even when conversion selects only the first one.
 * Unknown children produce one source-preserving diagnostic and their subtrees
 * are not interpreted as known owners, including JavaScript prototype names.
 * The input DOM is never modified; permissive conversion retains its existing
 * selected-container behavior and does not claim unsupported fields take effect.
 *
 * This is vocabulary preflight, not DTD validation: cardinality, child ordering,
 * required/numeric fields, duplicate identities and resource-link semantics are
 * separate conversion/runtime responsibilities. Strict failure precedes bone,
 * native skeleton and animation construction and linked-skeleton resource I/O.
 * @param {Element} node - Skeleton root owned by the caller.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown attributes/children in strict mode.
 */
export function validateSkeletonXML(node, context) {
  const pending = [node];
  while (pending.length) {
    const owner = pending.pop();
    const [attributes, elements] = vocabulary[owner.nodeName];
    unsupportedAttributes(owner, attributes, context.diagnostics, context.strict);
    unsupported(owner, elements, context.diagnostics, context.strict);
    for (const part of children(owner).reverse()) if (elements.includes(part.nodeName)) pending.push(part);
  }
}
