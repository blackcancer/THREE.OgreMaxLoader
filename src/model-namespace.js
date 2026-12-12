import { attr, check } from './xml.js';
import { nodeAnimation } from './scene-animations.js';
import { isOgreNamedNode, isOgreNameOwner } from './object-names.js';

const names = new WeakMap(), declarations = new WeakMap(), adopted = new WeakMap();
const movables = new Set(['entity', 'light', 'camera', 'plane', 'billboardSet', 'particleSystem']);

/**
 * Retain a model object's source parameter name independently of graph renames.
 * Empty names are significant: a model movable receives the instance base name,
 * not a generated label or its parent's name. Resource/adapter descendants are
 * not registered. The DOM and serializable application metadata are unchanged.
 * @param {Element} source - Selected model declaration.
 * @param {THREE.Object3D} object - Logical node or movable created from it.
 * @returns {void}
 * @internal
 */
export function rememberModelName(source, object) { names.set(object, attr(source, 'name')); }

/**
 * Retain validated model animation declarations on their actual source owner.
 * Repeated vector selection is already performed by the CPU decoder. These
 * records allow creation order to be reconstructed after nested dependencies.
 * @param {THREE.Object3D} owner - Actual model node.
 * @param {object[]} values - Selected, validated animation descriptions.
 * @returns {void}
 * @internal
 */
export function rememberModelAnimations(owner, values) { declarations.set(owner, values); }

/**
 * Transplant nested root declarations before the host node's declarations.
 * Source CreateInstance creates the referenced model before host objects,
 * animations and children. Source root TRS is intentionally not applied again.
 * @param {THREE.Object3D} model - Temporary referenced model root.
 * @param {THREE.Object3D} owner - Reused host node.
 * @returns {void}
 * @internal
 */
export function adoptModelAnimations(model, owner) {
  adopted.set(owner, { nested: adopted.get(model), values: declarations.get(model) || [], children: [...model.children] });
}

/**
 * Recreate the model node-animation library in assembled source creation order.
 * A single first same-name model declaration wins across nested references.
 * Mesh/skeleton resource clips remain distinct and are not prefixed or rebuilt.
 * Target UUIDs refer to adopted owners, including empty-track root metadata.
 * Runtime mixers have not been installed at this assembly stage.
 * @param {THREE.Object3D} root - Fully assembled model graph/library owner.
 * @returns {void}
 * @internal
 */
export function rebuildModelAnimations(root) {
  const resources = root.animations.filter(clip => !clip.ogreState);
  root.animations = [];
  /** Append one owner's selected vector. @param {THREE.Object3D} owner Actual target. @param {object[]} values Decoded declarations. @returns {void} */
  const append = (owner, values) => { for (const value of values) nodeAnimation(root, undefined, owner, 'ogremax', 'model', value); };
  /** Replay an adopted root before host declarations. @param {object} plan Owned declaration/child snapshot. @param {THREE.Object3D} owner Reused target. @returns {void} */
  const nested = (plan, owner) => {
    if (plan.nested) nested(plan.nested, owner);
    append(owner, plan.values);
    for (const child of plan.children) if (!plan.nested || !plan.nested.children.includes(child)) visit(child);
  };
  /** Visit a source node once in creation order. @param {THREE.Object3D} owner Actual graph owner. @returns {void} */
  const visit = owner => {
    const plan = adopted.get(owner);
    if (plan) nested(plan, owner);
    append(owner, declarations.get(owner) || []);
    for (const child of owner.children) if (!plan || !plan.children.includes(child)) visit(child);
  };
  visit(root);
  root.animations.push(...resources);
}

/**
 * Apply the one outer instance base name to every registered model parameter.
 * Nested node names do not stack prefixes. Empty names receive the base name.
 * Names of resource submeshes, bones and adapter-owned objects are left alone.
 * Node animation names share that base; native resource clips remain unchanged.
 * @param {THREE.Object3D} model - Independently built model graph.
 * @param {string} baseName - Source instance prefix, possibly empty.
 * @returns {void}
 * @internal
 */
export function applyModelNamespace(model, baseName) {
  model.traverse(object => { if (names.has(object)) object.name = baseName + names.get(object); });
  for (const clip of model.animations) if (clip.ogreState) clip.name = baseName + clip.name;
}

/**
 * Reject nonempty duplicate XML node or movable names after model assembly.
 * Nodes and movables occupy separate namespaces. Logical model/resource holders
 * retain their XML roles; bones, submeshes and untagged adapters are not entries.
 * Anonymous empty names remain the existing standalone compatibility policy.
 * This is a late graph check, not a pre-I/O or application-graph transaction.
 * @param {THREE.Object3D} root - Assembled scene/model graph.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for same-namespace duplicate names.
 * @internal
 */
export function validateObjectNamespaces(root) {
  const nodeNames = new Set(), movableNames = new Set();
  root.traverse(object => {
    if (!isOgreNameOwner(object)) return;
    const tag = object.userData.ogre?.tag;
    const isNode = isOgreNamedNode(object);
    const namespace = isNode ? nodeNames : movables.has(tag) ? movableNames : null;
    if (!namespace || !object.name) return;
    check(!namespace.has(object.name), `Duplicate assembled ${isNode ? 'node' : 'movable'} name ${object.name}`);
    namespace.add(object.name);
  });
}
