import * as THREE from 'three';
import { materialResources } from './material-library.js';
import { check } from './xml.js';

const acceptedGraphs = new WeakSet();
const owners = new WeakMap();

/**
 * Prevent a transferred resource from being silently disposed by a different
 * operation. Explicit initial borrowed libraries are checked by the caller
 * before this claim. Resources remain associated after rollback; a retry must
 * create fresh owned resources rather than resurrecting a disposed allocation.
 * Native target colour/depth attachments and skeleton bone textures transfer
 * together with their owner. Validate the whole current closure before claiming
 * any member, so a foreign attachment cannot leave a partially claimed parent.
 * @param {object} resource - Disposable native or explicitly registered resource.
 * @param {object} transaction - Owning operation identity.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for another operation's resource.
 * @internal
 */
export function claimResourceOwnership(resource, transaction) {
  const resources = [resource, ...ownedAttachments([resource])];
  for (const member of resources) check(!owners.has(member) || owners.get(member) === transaction,
    'Resource belongs to another operation; use fresh resources or an explicit borrowed library', 'E_ADAPTER');
  for (const member of resources) owners.set(member, transaction);
}

/**
 * Claim a fresh unattached native graph before transferring its resources.
 * Validate every node iteratively, including consistent parent pointers and no
 * repeated/cyclic or previously returned node. Rejected attached/reused graphs
 * are never adopted or disposed. Their creator retains responsibility for any
 * otherwise unreachable allocations on a malformed graph.
 * @param {THREE.Object3D} object - Trusted callback result candidate.
 * @param {string} kind - Adapter/factory diagnostic context.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for an unusable or reused graph.
 * @internal
 */
export function claimResourceGraph(object, kind) {
  check(object?.isObject3D && object.parent === null, `${kind} must return a fresh unattached Object3D`, 'E_ADAPTER');
  const pending = [object], nodes = new Set();
  while (pending.length) {
    const node = pending.pop();
    check(node?.isObject3D && Array.isArray(node.children) && !nodes.has(node) && !acceptedGraphs.has(node),
      `${kind} returned an invalid, cyclic or reused graph`, 'E_ADAPTER');
    nodes.add(node);
    for (const child of Array.from(node.children)) {
      check(child?.parent === node, `${kind} returned inconsistent child ownership`, 'E_ADAPTER'); pending.push(child);
    }
  }
  for (const node of nodes) acceptedGraphs.add(node);
}

/**
 * Enumerate a material library's native GPU resources. The GPU field/uniform
 * walk reads data descriptors without invoking getters; library metadata itself
 * follows materialResources' trusted application contract.
 * Direct texture fields and texture/target values in plain shader-uniform graphs
 * are included. Cycles, aliases and sparse arrays terminate by identity. Custom
 * class internals and arbitrary userData are not traversed: their adapter must
 * explicitly register ownership. Render-target attachments are released through
 * their target when that target is registered, rather than independently twice.
 * @param {THREE.Material} material - Native or adapted technique resource.
 * @returns {Set<object>} Materials, textures, uniform targets and native UBO groups.
 * @internal
 */
export function materialGPUResources(material) {
  const result = materialResources(material), pending = [], visited = new Set();
  for (const member of result) {
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(member))) {
      if (!Object.hasOwn(descriptor, 'value')) continue;
      const value = descriptor.value;
      if (value instanceof THREE.Texture || value instanceof THREE.WebGLRenderTarget) pending.push(value);
    }
    const uniforms = Object.getOwnPropertyDescriptor(member, 'uniforms')?.value;
    const groups = Object.getOwnPropertyDescriptor(member, 'uniformsGroups')?.value;
    if (uniforms) pending.push(uniforms);
    if (groups) pending.push(groups);
  }
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || visited.has(value)) continue;
    visited.add(value);
    if (value instanceof THREE.Texture || value instanceof THREE.WebGLRenderTarget) { result.add(value); continue; }
    if (value instanceof THREE.Uniform) { pending.push(Object.getOwnPropertyDescriptor(value, 'value')?.value); continue; }
    if (value instanceof THREE.UniformsGroup) { result.add(value); pending.push(Object.getOwnPropertyDescriptor(value, 'uniforms')?.value); continue; }
    if (!Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) continue;
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) if (Object.hasOwn(descriptor, 'value')) pending.push(descriptor.value);
  }
  return result;
}

/**
 * Find attachments whose lifecycle is owned by a registered target or skeleton.
 * This is a ledger-level identity rule, not a search through unrelated targets.
 * @param {Iterable<object>} resources - Known owned or borrowed resources.
 * @returns {Set<THREE.Texture>} Target colour/depth attachments and bone textures.
 * @internal
 */
export function ownedAttachments(resources) {
  const textures = new Set();
  for (const resource of resources) {
    if (resource instanceof THREE.WebGLRenderTarget) {
      for (const texture of Array.isArray(resource.texture) ? resource.texture : [resource.texture]) if (texture) textures.add(texture);
      if (resource.depthTexture) textures.add(resource.depthTexture);
    } else if (resource instanceof THREE.Skeleton && resource.boneTexture) textures.add(resource.boneTexture);
  }
  return textures;
}
