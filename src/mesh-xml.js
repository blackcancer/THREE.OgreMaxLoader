import { check, required, children, unsupported, unsupportedAttributes } from './xml.js';
import { vertexAnimationVocabulary, vertexPayload } from './vertex-animation-xml.js';

/**
 * UV dimension attributes for each of the eight source channels. Early
 * OgreMax exports used the plural spelling corrected in exporter 1.6.9.
 * @type {string[]}
 * @see https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html
 * @internal
 */
export const uvDimensionFields = Object.freeze(Array.from({ length: 8 }, (_, index) =>
  [`texture_coord_dimensions_${index}`, `texture_coords_dimensions_${index}`]).flat());

/**
 * Submesh naming entries accepted under `submeshnames`. The OGRE reader
 * consumes all name/index records there. Public Logiscript meshes also use
 * `submesh` in that container. The alias has no geometry fields or children.
 * @type {string[]}
 * @internal
 */
export const submeshNameElements = Object.freeze(['submeshname', 'submesh']);

const submeshNameVocabulary = [['name', 'index'], []];

/**
 * Pinned mesh DTD vocabulary before track-specific keyframe filtering, plus explicit existing compatibility extensions:
 * mesh/submesh name, boneassignment alias and legacy fromdepthsquared LOD value.
 * Requiredness, cardinality, ordering and enum/numeric rules are not this table's
 * responsibility. Reused animation owners have the same fields in every context.
 * @type {Object<string,Array<Array<string>>>}
 */
export const meshVocabulary = {
  ...vertexAnimationVocabulary,
  mesh: [['name'], ['sharedgeometry', 'submeshes', 'skeletonlink', 'boneassignments', 'levelofdetail', 'submeshnames', 'poses', 'animations', 'extremes']],
  sharedgeometry: [['vertexcount'], ['vertexbuffer']],
  submeshes: [[], ['submesh']],
  submesh: [['name', 'material', 'usesharedvertices', 'use32bitindexes', 'operationtype'], ['faces', 'geometry', 'boneassignments']],
  geometry: [['vertexcount'], ['vertexbuffer']],
  vertexbuffer: [['positions', 'normals', 'colours_diffuse', 'colours_specular', 'texture_coords', 'tangents', 'tangent_dimensions', 'binormals', ...uvDimensionFields], ['vertex']],
  vertex: [[], ['position', 'normal', 'tangent', 'binormal', 'colour_diffuse', 'colour_specular', 'texcoord']],
  tangent: [['x', 'y', 'z', 'w'], []],
  binormal: [['x', 'y', 'z'], []],
  colour_diffuse: [['value'], []],
  colour_specular: [['value'], []],
  texcoord: [['u', 'v', 'w', 'x'], []],
  faces: [['count'], ['face']],
  face: [['v1', 'v2', 'v3'], []],
  skeletonlink: [['name'], []],
  boneassignments: [[], ['vertexboneassignment', 'boneassignment']],
  vertexboneassignment: [['vertexindex', 'boneindex', 'weight'], []],
  boneassignment: [['vertexindex', 'boneindex', 'weight'], []],
  levelofdetail: [['strategy', 'numlevels', 'manual'], ['lodmanual', 'lodgenerated']],
  lodmanual: [['value', 'fromdepthsquared', 'meshname'], []],
  lodgenerated: [['value', 'fromdepthsquared', 'meshname'], ['lodfacelist']],
  lodfacelist: [['submeshindex', 'numfaces'], ['face']],
  submeshnames: [[], submeshNameElements],
  submeshname: submeshNameVocabulary,
  extremes: [[], ['submesh_extremes']],
  submesh_extremes: [['index'], ['position']]
};

// Keep the pinned modern vocabulary independently auditable.
const readerVocabulary = {
  ...meshVocabulary,
  submesh: [meshVocabulary.submesh[0], ['textures', ...meshVocabulary.submesh[1]]],
  textures: [[], ['texture']],
  texture: [['alias', 'name'], []]
};

/**
 * Check all 38 DTD element owners and explicit extensions before mesh allocation.
 * Iterative traversal follows known direct child edges in XML order, including
 * ignored repeated blocks. Unknown children receive one source-preserving
 * diagnostic and are not interpreted or traversed, even prototype-like names.
 * Leaves reject nested elements. No caller DOM is mutated. Strict spelling
 * failures precede geometry/material construction and mesh dependency I/O;
 * permissive diagnostics do not imply unsupported fields acquire effects.
 * This is complete field-spelling preflight for the pinned grammar, not complete
 * format parity: required/enum/numeric/cardinality/order and rendering behavior
 * remain converter-specific checks and release qualification requirements.
 * @param {Element} node - Mesh XML root, never mutated.
 * @param {{diagnostics:object[],strict:boolean}} context - Diagnostic policy.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for strict attribute/child spelling errors.
 */
export function validateMeshXML(node, context) {
  const pending = [node];
  while (pending.length) {
    const owner = pending.pop();
    const [attributes, allowed] = owner.parentNode?.nodeName === 'submeshnames'
      ? submeshNameVocabulary : readerVocabulary[owner.nodeName];
    if (owner.nodeName === 'texture') {
      for (const key of attributes) check(required(owner, key).trim(), 'Blank texture ' + key, 'E_XML');
    }
    const elements = vertexPayload(owner, allowed);
    unsupportedAttributes(owner, attributes, context.diagnostics, context.strict);
    unsupported(owner, elements, context.diagnostics, context.strict);
    for (const part of children(owner).reverse()) if (elements.includes(part.nodeName)) pending.push(part);
  }
}
