import { check } from './xml.js';

const operations = new Set(['point_list', 'line_list', 'line_strip', 'triangle_list',
  'triangle_strip', 'triangle_fan', 'line_list_adj', 'line_strip_adj',
  'triangle_list_adj', 'triangle_strip_adj']);

/**
 * Validate one of the ten operations declared by the pinned OGRE XML mesh DTD.
 * Names are case-sensitive, as in XMLMeshSerializer; unknown strings do not
 * silently fall back to triangles. Patch operations are not part of that DTD.
 * Adjacency describes primitive assembly, not an automatic geometry-program
 * translator. External geometry programs still require explicit adaptation.
 * @param {string} operation - Source operationtype, with its default resolved.
 * @returns {string} Validated source spelling, never changed or normalized.
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown/non-string operations.
 * @internal
 */
export function primitiveOperation(operation) {
  check(operations.has(operation), `Unsupported topology ${operation}`, 'E_UNSUPPORTED');
  return operation;
}

/**
 * Determine whether source non-indexed assembly needs a native index carrier.
 * Three.js meshes render lists, not fans/strips/adjacency; an explicit empty
 * carrier also prevents an incomplete adjacency primitive drawing all vertices.
 * Ordinary points/lists/line strips retain native non-indexed rendering.
 * @param {string} operation - Source operationtype.
 * @returns {boolean} True for triangle strips/fans and all adjacency operations.
 * @throws {OgreMaxError} E_UNSUPPORTED for an unknown operation.
 * @internal
 */
export function primitiveNeedsIndex(operation) {
  primitiveOperation(operation);
  return operation === 'triangle_strip' || operation === 'triangle_fan' || operation.endsWith('_adj');
}

/**
 * Assemble source indices into native Three.js primitives without a geometry
 * shader. This is the OpenGL-defined no-geometry-stage adjacency behavior, not
 * guessed triangulation: adjacent vertices are not rasterized. Line-list groups
 * use their middle pair; line strips omit the two end neighbours. Triangle lists
 * select alternating vertices of each complete six-vertex group. Adjacency strips
 * select alternating vertices of complete pairs, then preserve strip winding.
 * Incomplete source groups/tails produce no extra primitive; degenerate triangles
 * remain in order. No source vertex/attribute is removed or reindexed in storage.
 * Original vertex IDs therefore remain valid for skinning, poses and morphs.
 * No array is mutated or returned by alias. Actual vertex-range validation is
 * the XML reader's responsibility; this helper additionally rejects sparse,
 * fractional, negative, nonfinite or beyond-uint32 index inputs before assembly.
 * @param {number[]|Uint16Array|Uint32Array} indices - Source index/vertex sequence.
 * @param {string} operation - Validated or unvalidated source operationtype.
 * @returns {number[]} Owned native index sequence in draw order.
 * @throws {OgreMaxError} E_FORMAT for invalid container, E_RANGE for invalid IDs,
 * E_UNSUPPORTED for an unknown operation.
 * @see https://registry.khronos.org/OpenGL/specs/gl/glspec43.core.pdf
 * @internal
 */
export function primitiveIndices(indices, operation) {
  primitiveOperation(operation);
  check(Array.isArray(indices) || indices instanceof Uint16Array || indices instanceof Uint32Array,
    'Primitive indices require an array', 'E_FORMAT');
  for (const index of indices) check(Number.isSafeInteger(index) && index >= 0 && index <= 0xffffffff,
    'Invalid source primitive index', 'E_RANGE');
  const result = [];
  if (operation === 'line_list_adj' || operation === 'triangle_list_adj') {
    const width = operation === 'line_list_adj' ? 4 : 6;
    for (let offset = 0; offset + width <= indices.length; offset += width) {
      if (width === 4) result.push(indices[offset + 1], indices[offset + 2]);
      else result.push(indices[offset], indices[offset + 2], indices[offset + 4]);
    }
    return result;
  }
  if (operation === 'line_strip_adj') return indices.length < 4 ? [] : Array.from(indices).slice(1, -1);
  if (operation === 'triangle_strip_adj') {
    if (indices.length < 6) return [];
    const primary = [];
    for (let offset = 0; offset + 1 < indices.length; offset += 2) primary.push(indices[offset]);
    return primitiveIndices(primary, 'triangle_strip');
  }
  if (operation === 'triangle_strip' || operation === 'triangle_fan') {
    for (let offset = 2; offset < indices.length; offset++) {
      if (operation === 'triangle_fan') result.push(indices[0], indices[offset - 1], indices[offset]);
      else if (offset % 2) result.push(indices[offset - 1], indices[offset - 2], indices[offset]);
      else result.push(indices[offset - 2], indices[offset - 1], indices[offset]);
    }
    return result;
  }
  return Array.from(indices);
}

/**
 * Retain source assembly data independently of a native converted index buffer.
 * Null means a source non-indexed draw, not an empty indexed draw. All vertex
 * attributes retain source order, including neighbours and ignored trailing
 * vertices; these IDs plus the raw sequence expose inputs to explicit external
 * program adaptation. Data is plain JSON and survives native buffer JSON.
 * Replace the userData envelope instead of mutating one shared by native
 * BufferGeometry.copy/clone. The stored sequence is a detached owned array;
 * source and generated-LOD descriptions cannot alias each other's indices.
 * This records inputs, not a portable GPU/controller or geometry-program compiler.
 * @param {THREE.BufferGeometry} geometry - Owned source/generated geometry.
 * @param {string} operation - Source operationtype.
 * @param {number[]|null} indices - Validated raw indexed sequence, or null.
 * @returns {void}
 * @internal
 */
export function retainPrimitiveSource(geometry, operation, indices) {
  geometry.userData = { ...geometry.userData, ogrePrimitiveTopology: {
    operation, indices: indices === null ? null : Array.from(indices)
  } };
}
