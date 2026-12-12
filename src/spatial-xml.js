import { OgreMaxError, attr, check, children, integer, metadata, cloneXMLData, number, required, unsupported, unsupportedAttributes } from './xml.js';

const sizes = ['width', 'height', 'depth'];
const positions = ['px', 'py', 'pz'];
const requiredCounts = ['binaryDataOffset', 'vertTotal', 'triTotal'];
const optionalCounts = ['normalTotal', 'colorTotal', 'texSets', 'texTotal'];
const nodeNames = new Set(['octNode', 'octnode']);

/**
 * Detect direct character data other than XML whitespace. Treat CDATA as
 * data and ignore formatting, processing instructions and comments.
 * @param {Element} node - Direct owner of the characters.
 * @returns {boolean} Whether a substantive text node exists.
 * @internal
 */
function hasText(node) {
  return Array.from(node.childNodes).some(part => (part.nodeType === 3 || part.nodeType === 4) && /[^\t\n\r ]/.test(part.nodeValue));
}

/**
 * Check a historical DotSceneOctree element before any binary access.
 * @param {Element} node - Current descriptor.
 * @param {string[]} fields - Accepted exact attribute names.
 * @param {string[]} tags - Accepted direct child names.
 * @param {object} context - Diagnostics and strictness.
 * @returns {Element[]} Known children in document order.
 * @throws {OgreMaxError} For unexpected character data or strict grammar errors.
 * @internal
 */
function fieldsOf(node, fields, tags, context) {
  unsupportedAttributes(node, fields, context.diagnostics, context.strict);
  unsupported(node, tags, context.diagnostics, context.strict);
  check(!hasText(node), 'Unexpected text in ' + node.nodeName, 'E_XML');
  return children(node).filter(part => tags.includes(part.nodeName));
}

/**
 * Read a mesh record. Offset and count values describe the external binary
 * payload, without assuming its byte order, indexing width or stream layout.
 * @param {Element} node - octMesh containing geometry then material.
 * @param {number} owner - Index into the flat octNode table.
 * @param {object} context - Grammar policy.
 * @returns {object} Owned record retaining omitted optional fields as absent.
 * @throws {OgreMaxError} For missing, repeated, reversed or malformed fields.
 * @internal
 */
function readMesh(node, owner, context) {
  const values = fieldsOf(node, [], ['octGeometry', 'octMaterial'], context);
  const [geometry, material] = values;
  check(values.length === 2 && geometry.nodeName === 'octGeometry' && material.nodeName === 'octMaterial',
    'octMesh requires one octGeometry followed by one octMaterial', 'E_XML');
  fieldsOf(geometry, [...requiredCounts, ...optionalCounts], [], context);
  fieldsOf(material, ['name', 'texture'], [], context);
  const counts = {};
  for (const field of requiredCounts) counts[field] = integer(geometry, field, NaN);
  for (const field of optionalCounts) if (geometry.hasAttribute(field)) counts[field] = integer(geometry, field);
  check(counts.triTotal <= Math.floor(Number.MAX_SAFE_INTEGER / 3) && (!counts.triTotal || counts.vertTotal >= 3),
    'Invalid octGeometry triangle or vertex count', 'E_RANGE');
  const name = required(material, 'name');
  check(name.trim(), 'Expected a nonblank octMaterial name', 'E_XML');
  return { owner, geometry: counts, material: { name, texture: attr(material, 'texture') } };
}

/**
 * Decode the historical DotSceneOctree DTD. Its root production uses octnode
 * and its type declaration uses octNode. Support both spellings. Positions
 * and sizes remain source descriptors, not invented local transformations.
 * An explicit stack preserves depth-first XML mesh order without recursion.
 * @param {Element} source - octree with a companion binFile.
 * @param {object} context - Grammar policy.
 * @returns {{binFile:string,nodes:object[],meshes:object[]}} Flat hierarchy.
 * @throws {OgreMaxError} For malformed XML, dimensions or count fields.
 * @see https://github.com/Sphinkie/LongForgottenEarth/blob/da715c92581286cc62238de65e3a505c8feb9268/tutorials/dotscene.dtd#L278-L310
 * @internal
 */
function readOctree(source, context) {
  const roots = fieldsOf(source, ['binFile'], [...nodeNames], context);
  const binFile = required(source, 'binFile');
  check(binFile.trim() && roots.length === 1, 'Expected one octree root and a binFile', 'E_XML');
  const nodes = [], meshes = [], stack = [{ part: roots[0], parent: -1 }];
  while (stack.length) {
    const { part, parent } = stack.pop();
    if (part.nodeName === 'octMesh') {
      meshes.push(readMesh(part, parent, context));
      continue;
    }
    const parts = fieldsOf(part, [...positions, ...sizes], [...nodeNames, 'octMesh'], context);
    const index = nodes.length, record = { parent };
    for (const field of [...positions, ...sizes]) {
      const value = number(part, field, NaN);
      check(Number.isFinite(Math.fround(value)) && (!sizes.includes(field) || value >= 0),
        'Invalid octNode ' + field, 'E_RANGE');
      record[field] = value;
    }
    nodes.push(record);
    let sawChild = false;
    for (const child of parts.reverse()) {
      if (nodeNames.has(child.nodeName)) sawChild = true;
      else check(!sawChild, 'octNode children must precede octMesh records', 'E_XML');
      stack.push({ part: child, parent: index });
    }
  }
  return { binFile, nodes, meshes };
}

/**
 * Preserve spatial blocks in XML order after load-option filtering. OgreMax
 * has no operational spatial payload reader in the recovered sources. Its
 * explicit compatibility policy records this no-op without executing data.
 * Only DotScene selects the separate converter grammar by binFile or node.
 * @param {Element} scene - Selected scene root.
 * @param {object} context - Operation configuration, diagnostics and dialect.
 * @returns {object[]} Owned declaration records for the loaded scene.
 * @throws {OgreMaxError} For strict unknown content or invalid DotScene fields.
 * @internal
 */
export function readSpatialDeclarations(scene, context) {
  const records = [];
  const count = children(scene, 'octree').length;
  for (const node of children(scene)) {
    const tag = node.nodeName;
    if (tag !== 'octree' && tag !== 'portalConnectedZones') continue;
    const elements = children(node);
    if (context.sceneDialect === 'dotscene' && tag === 'octree' &&
        (node.hasAttribute('binFile') || elements.some(part => nodeNames.has(part.nodeName)))) {
      check(count === 1, 'Duplicate DotScene octree', 'E_XML');
      records.push({ tag, mode: 'dotscene', ...readOctree(node, context) });
      continue;
    }
    const source = metadata(node);
    const populated = node.attributes.length || elements.length || hasText(node);
    if (populated && context.sceneDialect !== 'dotscene' && context.configuration?.spatialDeclarationMode === 'ogremax') {
      context.diagnostics.push({ code: 'W_IGNORED_SPATIAL', path: 'scene/' + tag, source: cloneXMLData(source) });
      records.push({ tag, mode: 'ignored', source });
      continue;
    }
    unsupportedAttributes(node, [], context.diagnostics, context.strict);
    unsupported(node, [], context.diagnostics, context.strict);
    if (hasText(node)) {
      const diagnostic = { code: 'E_UNSUPPORTED', path: 'scene/' + tag + '/text()', source: cloneXMLData(source) };
      if (context.strict) throw new OgreMaxError(diagnostic.code, diagnostic.path, diagnostic);
      context.diagnostics.push(diagnostic);
    }
    records.push({ tag, mode: populated ? 'unsupported' : 'empty', source });
  }
  return records;
}
