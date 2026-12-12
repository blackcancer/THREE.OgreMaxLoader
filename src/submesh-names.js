import { attr, check, child, children, integer, unsupported, unsupportedAttributes } from './xml.js';
import { submeshNameElements } from './mesh-xml.js';

/**
 * Read source name-to-index aliases, retaining the first root container only.
 * OGRE nameSubMesh replaces a repeated name's destination but keeps distinct
 * names for the same index. Empty names are valid; absent names and invalid
 * indices reject deliberately as human errors. All repeated containers validate
 * before resource allocation, including those ignored by the source reader.
 * Both `submeshname` and the public export spelling `submesh` contribute
 * name/index records in the same XML order within this container.
 * Prototype-like names are ordinary keys, never inherited properties. Labels
 * retain the last selected XML name per index for cosmetic Object3D naming.
 * @param {Element} node - Immutable mesh XML root.
 * @param {number} count - Number of source submeshes.
 * @param {{strict:boolean,diagnostics:object[]}} context - Diagnostic policy.
 * @param {boolean} [prevalidated=false] - Whole-mesh spelling preflight already ran.
 * @returns {{aliases:Object<string,number>,labels:Map<number,string>}} Owned data.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict spelling errors, E_XML for
 * missing names, E_FORMAT for missing/malformed indices and E_RANGE for negative,
 * fractional, unsafe, out-of-range or over-ushort indices.
 */
export function submeshNames(node, count, context, prevalidated = false) {
  const first = child(node, 'submeshnames'), aliases = new Map(), labels = new Map();
  for (const block of children(node, 'submeshnames')) {
    if (!prevalidated) {
      unsupportedAttributes(block, [], context.diagnostics, context.strict);
      unsupported(block, submeshNameElements, context.diagnostics, context.strict);
    }
    for (const entry of children(block).filter(entry => submeshNameElements.includes(entry.nodeName))) {
      if (!prevalidated) {
        unsupportedAttributes(entry, ['name', 'index'], context.diagnostics, context.strict);
        unsupported(entry, [], context.diagnostics, context.strict);
      }
      check(entry.hasAttribute('name'), 'Missing submesh name', 'E_XML');
      const index = integer(entry, 'index', NaN), name = attr(entry, 'name');
      check(index < count && index <= 65535, 'Invalid submesh name index', 'E_RANGE');
      if (block === first) { aliases.set(name, index); labels.set(index, name); }
    }
  }
  return { aliases: Object.fromEntries(aliases), labels };
}

/**
 * Resolve an XML submesh alias without relying on cosmetic Object3D names.
 * Accept a parsed/loaded mesh root or its native clone. LOD roots resolve the
 * full-detail level, not the currently selected visual level. Aliases survive
 * Three.js userData cloning/JSON; the result is the current root's own renderable,
 * including a skeleton-bound replacement, never a captured original object.
 * A model/scene containing several meshes must pass the specific mesh root.
 * @param {THREE.Object3D} root - Mesh root or loaded LOD wrapper.
 * @param {string} name - Case-sensitive alias, including the empty string.
 * @returns {THREE.Object3D} Corresponding Mesh, Line or Points object.
 * @throws {OgreMaxError} E_FORMAT for an invalid root/name, absent table or unknown
 * alias; E_RANGE if application edits corrupt its ushort index or remove the
 * corresponding renderable.
 */
export function getOgreSubMesh(root, name) {
  check(root?.isObject3D && typeof name === 'string', 'Invalid submesh lookup');
  const mesh = root.isLOD ? root.levels[0]?.object : root;
  const aliases = mesh?.userData.ogreSubMeshNames;
  check(aliases && Object.hasOwn(aliases, name), `Unknown submesh alias ${name}`);
  const index = aliases[name];
  check(Number.isSafeInteger(index) && index >= 0 && index <= 65535, `Invalid submesh alias index ${name}`, 'E_RANGE');
  const result = mesh.children.find(object => object.userData.materialSlot === index);
  check(result, `Missing submesh alias target ${name}`, 'E_RANGE');
  return result;
}
