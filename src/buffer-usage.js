import * as THREE from 'three';
import { attr, bool, check, children, unsupported, unsupportedAttributes } from './xml.js';

const usages = new Set(['static', 'dynamic', 'writeonly', 'staticwriteonly', 'dynamicwriteonly']);

/**
 * Parse OgreMax's entity/plane hardware-buffer policy elements. The published
 * reader applies every setter in XML order, resetting omitted or empty `usage`
 * to `staticwriteonly` and `useShadow` to true independently on every block.
 * Every OgreMax block is validated before replacement. The DotScene-compatible
 * extension retains first-child selection; these policy fields are not defined
 * by its pinned DTD. OGRE's shadow copy is a CPU-side buffer; Three.js retains the
 * typed arrays, so the flag is preserved for applications rather than used to
 * allocate a second copy. `writeonly` alone has no update-frequency guarantee
 * and is mapped to a static WebGL draw hint.
 * @param {Element} node - `entity` or `plane` XML element.
 * @param {{diagnostics: object[], strict: boolean}} context - XML policy.
 * @returns {{vertex: ({usage: string, useShadow: boolean, threeUsage: number}|undefined), index: ({usage: string, useShadow: boolean, threeUsage: number}|undefined)}}
 * Explicit vertex and index policies; absent children have no override.
 * @throws {OgreMaxError} For unknown usages, malformed booleans or unsupported
 * nested content in strict mode.
 */
export function bufferPolicies(node, context) {
  const parse = name => {
    const sources = children(node, name);
    const selected = context.sceneDialect === 'dotscene' ? sources.slice(0, 1) : sources;
    let policy;
    for (const source of selected) {
      unsupportedAttributes(source, ['usage', 'useShadow'], context.diagnostics, context.strict);
      unsupported(source, [], context.diagnostics, context.strict);
      const usage = (attr(source, 'usage') || 'staticwriteonly').toLowerCase();
      check(usages.has(usage), `Unknown ${name} usage ${usage}`);
      const useShadow = attr(source, 'useShadow') ? bool(source, 'useShadow', false, context) : true;
      policy = { usage, useShadow, threeUsage: usage.startsWith('dynamic') ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage };
    }
    return policy;
  };
  return { vertex: parse('vertexBuffer'), index: parse('indexBuffer') };
}

/**
 * Apply source update-frequency hints to a Three.js geometry before first GPU
 * use. The original OgreMax values remain in `geometry.userData.ogreBufferUsage`
 * because WebGL/Three.js does not recreate OGRE readback/shadow-buffer policy.
 * This changes attributes in place; callers must provide geometry owned by
 * this entity or plane, not a shared geometry belonging to another object.
 * @param {THREE.BufferGeometry} geometry - Imported geometry.
 * @param {ReturnType<bufferPolicies>} policies - Parsed source directives.
 * @returns {THREE.BufferGeometry} The same geometry.
 */
export function applyBufferPolicies(geometry, policies) {
  if (policies.vertex) {
    for (const attribute of Object.values(geometry.attributes)) attribute.setUsage(policies.vertex.threeUsage);
    for (const attributes of Object.values(geometry.morphAttributes)) {
      for (const attribute of attributes) attribute.setUsage(policies.vertex.threeUsage);
    }
  }
  if (policies.index && geometry.index) geometry.index.setUsage(policies.index.threeUsage);
  if (policies.vertex || policies.index) geometry.userData.ogreBufferUsage = {
    vertex: policies.vertex ? { usage: policies.vertex.usage, useShadow: policies.vertex.useShadow } : undefined,
    index: policies.index ? { usage: policies.index.usage, useShadow: policies.index.useShadow } : undefined
  };
  return geometry;
}
