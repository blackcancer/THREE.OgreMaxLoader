import { compareOgreNames } from './light-order.js';
import { registerMorphGeometry } from './morph-view.js';
import * as THREE from 'three';
import { attr, bool, check, child, children, integer, metadata, number, required, unsupported, unsupportedAttributes } from './xml.js';
import { uvDimensionFields, validateMeshXML } from './mesh-xml.js';
import { animationBaseTime, animationLength } from './animation-base-time.js';
import { PoseInfluenceTrack } from './pose-influence-track.js';
import { configureInterpolation } from './interpolation.js';
import { submeshNames } from './submesh-names.js';
import { registerMeshVertexState } from './vertex-state.js';
import { registerPoseNormals } from './pose-normals.js';
import { packedRGBA } from './packed-colour.js';
import { primitiveOperation, primitiveIndices, primitiveNeedsIndex, retainPrimitiveSource } from './primitive-topology.js';
import { VertexLine, VertexMesh, VertexPoints } from './vertex-drawable.js';

const vertexFields = {
  position: ['x', 'y', 'z'], normal: ['x', 'y', 'z'],
  tangent: ['x', 'y', 'z', 'w'], binormal: ['x', 'y', 'z'],
  colour_diffuse: ['value'], colour_specular: ['value'],
  texcoord: ['u', 'v', 'w', 'x']
};

/**
 * Diagnose unknown mesh-stream XML fields using the pinned OGRE mesh DTD.
 * This checks spelling, not DTD cardinality or source-specific required fields.
 * @param {Element} node Geometry or sharedgeometry element.
 * @param {object} context Loader strictness and diagnostics.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown fields in strict mode.
 */
function validateStreamFields(node, context) {
  const { diagnostics, strict } = context;
  unsupportedAttributes(node, ['vertexcount'], diagnostics, strict);
  unsupported(node, ['vertexbuffer'], diagnostics, strict);
  const bufferFields = ['positions', 'normals', 'colours_diffuse', 'colours_specular',
    'texture_coords', 'tangents', 'tangent_dimensions', 'binormals',
    ...uvDimensionFields];
  for (const buffer of children(node, 'vertexbuffer')) {
    unsupportedAttributes(buffer, bufferFields, diagnostics, strict);
    unsupported(buffer, ['vertex'], diagnostics, strict);
    for (const vertex of children(buffer, 'vertex')) {
      unsupportedAttributes(vertex, [], diagnostics, strict);
      unsupported(vertex, Object.keys(vertexFields), diagnostics, strict);
      for (const semantic of children(vertex)) {
        if (!Object.hasOwn(vertexFields, semantic.nodeName)) continue;
        unsupportedAttributes(semantic, vertexFields[semantic.nodeName], diagnostics, strict);
        unsupported(semantic, [], diagnostics, strict);
      }
    }
  }
}

/**
 * Reproduce OGRE Bitwise::floatToHalf's round-to-nearest and subnormal flush,
 * then expose the value the GPU receives as a Three.js float attribute.
 * @param {number} value - Finite XML coordinate.
 * @returns {number} Quantized half-precision coordinate.
 * @throws {OgreMaxError} When the value becomes infinite in half precision.
 */
function ogreHalf(value) {
  const converted = Math.fround(value);
  check(Number.isFinite(converted), 'Half UV overflows Float32', 'E_RANGE');
  const bits = new DataView(new ArrayBuffer(4));
  bits.setFloat32(0, converted);
  const raw = bits.getUint32(0);
  const sign = (raw >>> 16) & 0x8000;
  const exponentMantissa = raw & 0x7fffffff;
  const half = exponentMantissa < (113 << 23) ? 0 : (exponentMantissa - (112 << 23) + (1 << 12)) >> 13;
  check(half < 0x7c00, 'Half UV overflows Float16', 'E_RANGE');
  return THREE.DataUtils.fromHalfFloat(sign | half);
}

/**
 * Decode one XML packed colour into logical RGBA8 native attribute bytes.
 * Diffuse/specular value and packed-colour UV u use the same source
 * parseColourValue/getAsABGR conversion. Omitted alpha is one. Source default
 * Real rounds both the parsed component and multiplication by 255 to Float32,
 * then truncates rather than rounding to the nearest byte. Endianness and the
 * historical ARGB/ABGR declaration spelling do not swap logical shader channels.
 * Strict decimal syntax and [0,1] range checks deliberately reject malformed or
 * undefined out-of-range integer casts; no silent clamp/HDR reinterpretation.
 * @param {Element|undefined} node - Selected colour or texcoord semantic.
 * @param {string} attribute - value for vertex colours, u for colour UVs.
 * @param {string} label - Semantic/type diagnostic context.
 * @returns {number[]} Four unsigned bytes in logical RGBA order.
 * @throws {OgreMaxError} Missing, malformed, nonfinite or out-of-range components.
 * @internal
 */
function packedColour(node, attribute, label) {
  const tokens = required(node, attribute).trim().split(/\s+/);
  check([3, 4].includes(tokens.length), `Invalid packed colour ${label}`);
  const values = tokens.map(token => {
    check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token), `Invalid packed colour component ${token}`);
    const value = Number(token);
    check(Number.isFinite(value) && value >= 0 && value <= 1,
      `Packed colour component out of range: ${token}`, 'E_RANGE');
    return value;
  });
  return packedRGBA(values, label);
}

/**
 * Convert same-vertex streams into BufferGeometry attributes.
 * UV sets retain dimensions 1–4 as uv, uv1 … uv7; packed-colour UVs
 * read OGRE's space-delimited RGBA value from u and expose normalized RGBA8.
 * Diffuse and specular colours use that same packed conversion, preserving
 * source Float32/truncated bytes rather than unquantized Float32 components.
 * Half UVs reproduce OGRE's half-float rounding and subnormal flush.
 * Short and ubyte4 UVs retain OGRE's unnormalized integer shader values.
 * Three-component tangents gain handedness from normal/binormal when present,
 * otherwise +1; four-component tangents retain source w. Binormals and
 * specular colours use custom attributes. The normalized ogreSpecular
 * attribute retains all four channels. Converted unlit OGRE passes add its
 * RGB after texture evaluation and leave the primary alpha unchanged.
 * Explicit vertexcount zero follows the source reader's early return: streams
 * are not interpreted or required. A native empty position attribute preserves
 * renderer/clone/JSON compatibility, with empty bounds and a zero-radius sphere.
 * XML spelling preflight still applies. Negative/fractional/malformed counts
 * reject deliberately rather than reproducing the source's permissive fallback.
 * Without a declared count, the existing first-stream inference remains active.
 * @param {Element} node - geometry or sharedgeometry element.
 * @param {Set<object>} [allocated] - Transaction ownership set; registration occurs
 * before vertex validation so partially constructed geometries can be disposed.
 * @param {object} [context] - Loader diagnostics and strictness for XML field validation.
 * @returns {THREE.BufferGeometry}
 * @throws {OgreMaxError} For duplicate/missing semantics, count mismatches or invalid UV types.
 */
export function geometry(node, allocated, context) {
  check(node, 'Missing geometry', 'E_XML');
  if (context) validateStreamFields(node, context);
  const result = new THREE.BufferGeometry();
  allocated?.add(result);
  const declaredCount = node.hasAttribute('vertexcount') ? integer(node, 'vertexcount') : undefined;
  if (declaredCount === 0) {
    result.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    result.computeBoundingBox();
    result.computeBoundingSphere();
    return result;
  }
  const buffers = children(node, 'vertexbuffer');
  check(buffers.length > 0, 'Missing vertexbuffer', 'E_XML');
  const count = integer(node, 'vertexcount', children(buffers[0], 'vertex').length);
  check(count > 0, 'Geometry must contain at least one vertex');
  let channel = 0;
  let tangentDimensions = 3;
  /**
   * Install one unique vertex semantic using the shader-visible OGRE storage type.
   * @param {string} name - Three.js attribute name.
   * @param {number} size - Components per vertex.
   * @param {number[]} values - Flattened data.
   * @param {'float'|'short'|'ubyte'|'colour'} [kind='float'] - GPU attribute storage;
   * colour uses normalized unsigned bytes, ubyte preserves unnormalized integers.
   * @returns {void}
   * @throws {OgreMaxError} For duplicate semantics.
   */
  function install(name, size, values, kind = 'float') {
    check(!result.hasAttribute(name), `Duplicate vertex semantic ${name}`);
    check(values.every(v => Number.isFinite(Math.fround(v))), `Vertex semantic ${name} overflows Float32`);
    const Attribute = kind === 'short' ? THREE.Int16BufferAttribute : ['ubyte', 'colour'].includes(kind) ? THREE.Uint8BufferAttribute : THREE.Float32BufferAttribute;
    result.setAttribute(name, new Attribute(values, size, kind === 'colour'));
  }
  for (const buffer of buffers) {
    const vertices = children(buffer, 'vertex');
    check(vertices.length === count, 'vertexcount does not match vertexbuffer');
    for (const [flag, tag, name, components] of [
      ['positions', 'position', 'position', 'xyz'], ['normals', 'normal', 'normal', 'xyz'],
      ['tangents', 'tangent', 'tangent', 'xyzw'], ['binormals', 'binormal', 'binormal', 'xyz']
    ]) {
      if (!bool(buffer, flag)) continue;
      if (tag === 'tangent') {
        tangentDimensions = integer(buffer, 'tangent_dimensions', 3);
        check(tangentDimensions === 3 || tangentDimensions === 4, `Invalid tangent_dimensions ${tangentDimensions}`);
      }
      const values = vertices.flatMap(v => {
        const n = child(v, tag);
        check(n, `Missing ${tag}`, 'E_XML');
        return [...components].map(k => k === 'w' && tangentDimensions === 3 ? 1 : number(n, k, k === 'w' ? 1 : NaN));
      });
      install(name, components.length, values);
    }
    for (const [flag, tag, name] of [
      ['colours_diffuse', 'colour_diffuse', 'color'], ['colours_specular', 'colour_specular', 'ogreSpecular']
    ]) {
      if (!bool(buffer, flag)) continue;
      const values = vertices.flatMap(v => packedColour(child(v, tag), 'value', tag));
      install(name, 4, values, 'colour');
    }
    const channels = integer(buffer, 'texture_coords');
    check(channel + channels <= 8, 'At most eight UV sets');
    for (let local = 0; local < channels; local++, channel++) {
      const type = attr(buffer, `texture_coord_dimensions_${local}`,
        attr(buffer, `texture_coords_dimensions_${local}`, '2'));
      const match = /^(?:(?:float|short|half)?([1-4])|ubyte4|colour(?:_argb|_abgr)?)$/.exec(type);
      check(match, `Invalid UV type ${type}`);
      const size = Number(match[1] || 4);
      const isPackedColour = type === 'colour' || type === 'colour_argb' || type === 'colour_abgr';
      const values = vertices.flatMap(v => {
        const coords = children(v, 'texcoord');
        check(coords.length === channels, 'Texture coordinate count mismatch');
        if (isPackedColour) return packedColour(coords[local], 'u', type);
        return [...'uvwx'].slice(0, size).map(k => {
          const value = number(coords[local], k, k === 'u' ? NaN : 0);
          if (type.startsWith('half')) return ogreHalf(value);
          if (type.startsWith('short') || type === 'ubyte4') {
            check(value >= 0 && value <= 1, `Integer UV component out of range: ${value}`, 'E_RANGE');
            const component = Math.fround(value);
            return type === 'ubyte4'
              ? Math.trunc(Math.fround(0.5 + Math.fround(255 * component)))
              : Math.trunc(Math.fround(65535 * component));
          }
          return value;
        });
      });
      // Short/ubyte integer streams stay unnormalized; colour declarations normalize bytes.
      const kind = isPackedColour ? 'colour' : type.startsWith('short') ? 'short' : type === 'ubyte4' ? 'ubyte' : 'float';
      install(channel === 0 ? 'uv' : `uv${channel}`, size, values, kind);
    }
  }
  if (tangentDimensions === 3 && result.hasAttribute('tangent') && result.hasAttribute('normal') && result.hasAttribute('binormal')) {
    const tangent = result.getAttribute('tangent');
    const normal = result.getAttribute('normal');
    const binormal = result.getAttribute('binormal');
    for (let i = 0; i < count; i++) {
      const parity = (normal.getY(i) * tangent.getZ(i) - normal.getZ(i) * tangent.getY(i)) * binormal.getX(i)
        + (normal.getZ(i) * tangent.getX(i) - normal.getX(i) * tangent.getZ(i)) * binormal.getY(i)
        + (normal.getX(i) * tangent.getY(i) - normal.getY(i) * tangent.getX(i)) * binormal.getZ(i);
      tangent.setW(i, parity < 0 ? -1 : 1);
    }
  }
  check(result.hasAttribute('position'), 'Missing positions', 'E_XML');
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/**
 * Validate topology-dependent indices and assemble native primitives.
 * The first strip/fan face supplies three indices; strip winding alternates.
 * @param {Element|undefined} node - faces or lodfacelist element.
 * @param {number} count - Vertex count.
 * @param {string} [operation='triangle_list'] - OGRE topology.
 * @param {object} [context] - Optional strict policy and diagnostics collector.
 * @returns {number[]}
 * @throws {OgreMaxError} For invalid indices, mismatched face counts or unknown
 * XML fields under strict validation.
 */
export function faces(node, count, operation = 'triangle_list', context) {
  return primitiveIndices(sourceFaces(node, count, operation, context), operation);
}

/**
 * Decode the raw XML face sequence before native primitive conversion.
 * Lists use their declared vertex arity; ordinary triangle strip/fan XML uses
 * a full first triangle and one v1 per later face. Generated LOD readers pass
 * triangle_list because their XML always stores raw triples, independently of
 * the submesh operation. Count and range checks precede typed-array conversion.
 * @param {Element|undefined} node - faces or lodfacelist element.
 * @param {number} count - Source vertex count.
 * @param {string} [operation='triangle_list'] - XML face-record encoding.
 * @param {object} [context] - Optional strict field policy/diagnostics.
 * @returns {number[]} Owned raw sequence, not expanded for native drawing.
 * @throws {OgreMaxError} Invalid fields, counts or indices.
 * @internal
 */
export function sourceFaces(node, count, operation = 'triangle_list', context) {
  if (context) {
    const { diagnostics, strict } = context;
    unsupportedAttributes(node, node?.nodeName === 'lodfacelist' ? ['submeshindex', 'numfaces'] : ['count'], diagnostics, strict);
    unsupported(node, ['face'], diagnostics, strict);
    for (const face of children(node, 'face')) {
      unsupportedAttributes(face, ['v1', 'v2', 'v3'], diagnostics, strict);
      unsupported(face, [], diagnostics, strict);
    }
  }
  const list = children(node, 'face');
  check(integer(node, 'count', integer(node, 'numfaces', list.length)) === list.length, 'Face count mismatch');
  const indices = [];
  for (const [i, face] of list.entries()) {
    let size = 1;
    if (operation === 'triangle_list' || (operation.startsWith('triangle_') && i === 0)) size = 3;
    if (operation === 'line_list') size = 2;
    for (let k = 1; k <= size; k++) {
      const index = integer(face, `v${k}`, NaN);
      check(index < count, `Face index ${index} exceeds vertex count ${count}`, 'E_RANGE');
      indices.push(index);
    }
  }
  return indices;
}

/**
 * Install four normalized influences per vertex, following OGRE rationalisation.
 * Zero weights are ignored. Repeated vertex/bone pairs remain independent slots,
 * as in the source multimap. Excess entries discard lowest weights, removing
 * earlier equal-weight entries first, then preserve retained XML order. Weights
 * convert to default Float32 before comparison, sum in Float32 and normalize
 * only outside source epsilon of one. An omitted weight is source zero, despite
 * the DTD's one default; it adds no positive influence. Explicit empty/malformed
 * weights still reject rather than silently using the source converter fallback.
 * Invalid IDs, absent positive weights and
 * sum overflow reject before replacing either attribute; no input DOM is changed.
 * @param {Element} node - Bone assignment block.
 * @param {THREE.BufferGeometry} geom - Mutable geometry with positions.
 * @returns {void}
 * @throws {OgreMaxError} For invalid indices, weights or influence counts.
 */
export function assignments(node, geom) {
  const count = geom.attributes.position.count;
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const influences = Array.from({ length: count }, () => []);
  for (const assignment of children(node)) {
    check(['vertexboneassignment', 'boneassignment'].includes(assignment.nodeName), 'Unknown bone assignment');
    const v = integer(assignment, 'vertexindex', NaN);
    const b = integer(assignment, 'boneindex', NaN);
    const value = number(assignment, 'weight', 0), w = Math.fround(value);
    check(v < count && b <= 65535 && value >= 0 && Number.isFinite(w), 'Invalid bone influence', 'E_RANGE');
    if (w === 0) continue;
    influences[v].push({ bone: b, weight: w });
  }
  for (let v = 0; v < count; v++) {
    const offset = v * 4;
    let retained = influences[v];
    if (retained.length > 4) {
      const removed = new Set(retained.slice().sort((a, b) => a.weight - b.weight).slice(0, retained.length - 4));
      retained = retained.filter(influence => !removed.has(influence));
    }
    const sum = retained.reduce((total, influence) => Math.fround(total + influence.weight), 0);
    check(sum > 0, `Vertex ${v} has no positive influence`);
    check(Number.isFinite(sum), `Vertex ${v} bone weights overflow float32`, 'E_RANGE');
    for (const [slot, influence] of retained.entries()) {
      indices[offset + slot] = influence.bone;
      weights[offset + slot] = Math.abs(sum - 1) <= 2 ** -23 ? influence.weight : influence.weight / sum;
    }
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
}

/**
 * Build renderables, vertex animations, names and deferred mesh dependencies.
 * Weighted objects remain Mesh until a validated skeleton is bound.
 * XML submesh names retain an owned name-to-index alias table in userData,
 * including many-to-one aliases and last-write destinations. Cosmetic names
 * select the last XML name per object; getOgreSubMesh performs source lookup.
 * All name containers validate before allocation, while only the first applies.
 * Whole-mesh spelling preflight visits every known DTD owner and existing
 * extension, including ignored repeated containers, before allocating resources.
 * Per-stream/name/face helpers need not emit these same diagnostics again.
 * A mesh with absent/empty submeshes is a valid empty source resource. Clips and
 * dormant shared targets still validate; no placeholder renderable is invented.
 * Omitted usesharedvertices selects dedicated geometry, matching the reader's
 * parseBool default false rather than the DTD's true default. Shared geometry
 * and root bone weights apply only to explicitly shared submeshes.
 * Shared submeshes cannot declare private bone entries: source SubMesh rejects
 * them instead of overriding root ownership. Empty XML bone containers are
 * no-ops, not an instruction to allocate all-zero skin attributes. Nonempty
 * selected containers still require valid positive influences at every vertex.
 * All ten source operations are recognized. Adjacency converts to the native
 * no-geometry-stage primitive stream without dropping source vertex attributes.
 * Source line-adjacency faces are ignored after human-error validation; nonempty
 * triangle-adjacency faces reject because the pinned reader has no XML encoding.
 * An empty base faces block selects source non-indexed drawing, including native
 * strip/fan/adjacency assembly. Explicit zero-vertex faces retain an empty native
 * index carrier for existing buffer consumers; source metadata still says null.
 * Drawables keep native dispatch/JSON types while evaluating live morph vertices
 * and bounds for CPU picking; generated/instanced views keep the same bridge.
 * Literal morph names, including __proto__, survive native dictionary creation.
 * @param {Element} node - Mesh root.
 * @param {object} context - Strictness and diagnostic output.
 * @returns {object}
 * @throws {OgreMaxError} For invalid geometry, topology or animation targets.
 */
export function mesh(node, context) {
  validateMeshXML(node, context);
  const subNodes = children(child(node, 'submeshes'), 'submesh');
  const names = submeshNames(node, subNodes.length, context, true);
  const sharedNode = child(node, 'sharedgeometry');
  const shared = sharedNode && geometry(sharedNode, context.allocated);
  const rootAssignments = child(node, 'boneassignments');
  const objects = subNodes.map((sub, index) => {
    const op = primitiveOperation(attr(sub, 'operationtype', 'triangle_list'));
    const useShared = bool(sub, 'usesharedvertices', false);
    check(!useShared || shared, 'Shared geometry missing');
    const ownAssignments = child(sub, 'boneassignments');
    check(!useShared || children(ownAssignments).length === 0, 'Shared submesh bone assignments belong on the mesh');
    const geom = useShared ? new THREE.BufferGeometry().copy(shared) : geometry(child(sub, 'geometry'), context.allocated);
    context.allocated?.add(geom);
    const indexNode = child(sub, 'faces');
    const wide = bool(sub, 'use32bitindexes');
    let raw = null;
    if (indexNode) {
      const adjacency = op.endsWith('_adj');
      // The pinned reader skips line-adjacency face blocks and cannot decode
      // nonempty triangle-adjacency XML faces. Do not invent six-field records.
      const values = sourceFaces(indexNode, geom.attributes.position.count,
        adjacency ? 'point_list' : op);
      check(!adjacency || !op.startsWith('triangle_') || values.length === 0,
        'Indexed triangle adjacency has no face encoding in the pinned XML reader', 'E_FORMAT');
      if (!adjacency && values.length) raw = values;
      if (adjacency) for (const face of children(indexNode, 'face')) for (const field of ['v2', 'v3']) {
        if (face.hasAttribute(field)) check(integer(face, field, NaN) < geom.attributes.position.count,
          'Ignored adjacency face index exceeds vertex count', 'E_RANGE');
      }
    }
    retainPrimitiveSource(geom, op, raw);
    if (raw !== null || primitiveNeedsIndex(op) || (indexNode && geom.attributes.position.count === 0)) {
      const values = primitiveIndices(raw ?? Array.from({ length: geom.attributes.position.count }, (_, i) => i), op);
      const Type = wide || values.some(v => v >= 65535) ? Uint32Array : Uint16Array;
      geom.setIndex(new THREE.BufferAttribute(new Type(values), 1));
    }
    const boneNode = useShared ? rootAssignments : ownAssignments;
    if (children(boneNode).length) assignments(boneNode, geom);
    let object;
    if (op === 'point_list') object = new VertexPoints(geom, new THREE.PointsMaterial());
    else if (op === 'line_list' || op === 'line_list_adj') object = new VertexLine(geom, new THREE.LineBasicMaterial());
    else if (op === 'line_strip' || op === 'line_strip_adj') object = new VertexLine(geom, new THREE.LineBasicMaterial(), false);
    else {
      if (!geom.hasAttribute('normal')) geom.computeVertexNormals();
      const material = new THREE.MeshPhongMaterial({ vertexColors: geom.hasAttribute('color') });
      object = new VertexMesh(geom, material);
    }
    object.name = attr(sub, 'name', `submesh_${index}`);
    object.userData = { materialSlot: index, materialName: attr(sub, 'material'), operationType: op, usesharedvertices: useShared };
    const aliases = new Map();
    for (const entry of children(child(sub, 'textures'), 'texture')) aliases.set(required(entry, 'alias'), required(entry, 'name'));
    if (aliases.size) object.userData.ogreTextureAliases = [...aliases].sort(([a], [b]) => compareOgreNames(a, b));
    context.allocated?.add(object.material);
    return object;
  });
  for (const [index, name] of names.labels) objects[index].name = name;
  const root = new THREE.Group();
  root.name = attr(node, 'name', 'mesh');
  root.userData.ogre = metadata(node);
  // Source XML Mesh bounds include every imported geometry block, including
  // shared vertices with no renderable consumer. Retain owned base bounds for
  // movable queries; deformation and attachment bounds are separate policies.
  const queryBox = new THREE.Box3(), queryVertex = new THREE.Vector3();
  let querySquaredRadius = 0;
  for (const geom of [shared, ...objects.map(object => object.geometry)].filter(Boolean)) {
    // geometry() already requires positions, including an empty zero-count
    // stream; unlike native/adapted query graphs, these are validated imports.
    const positions = geom.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      queryVertex.fromBufferAttribute(positions, index); queryBox.expandByPoint(queryVertex);
      querySquaredRadius = Math.max(querySquaredRadius, queryVertex.lengthSq());
    }
  }
  root.userData.ogreMeshQueryBounds = { empty: queryBox.isEmpty(),
    min: queryBox.isEmpty() ? null : queryBox.min.toArray(), max: queryBox.isEmpty() ? null : queryBox.max.toArray(), radius: Math.sqrt(querySquaredRadius) };
  root.userData.ogreSubMeshNames = names.aliases;
  for (const object of objects) root.add(object);
  /**
   * Convert sparse poses and absolute vertex frames to morph attributes and clips.
   * Pose keys store weights; morph keys interpolate one-hot influences.
   * baseinfo uses an immutable snapshot of the generated clips.
   * @param {Element} node - Mesh root.
   * @param {THREE.Group} root - Destination for clips.
   * @param {THREE.Object3D[]} objects - Mutable submesh objects.
   * @param {THREE.BufferGeometry|undefined} shared - Source shared vertex data.
   * @returns {void}
   * @throws {OgreMaxError} For invalid targets, references, frame sizes or times.
   */
  morphs(node, root, objects, shared);
  // OGRE selects the first root extremes block, then clears/replaces each
  // submesh vector on every matching entry. Validate later blocks too so
  // misspelled fields in manually edited XML are never silently ignored.
  for (const [blockIndex, block] of children(node, 'extremes').entries()) {
    for (const ext of children(block, 'submesh_extremes')) {
      const target = objects[integer(ext, 'index', NaN)];
      check(target, 'Invalid extremes index', 'E_RANGE');
      const points = children(ext, 'position').map(p => {
        const coordinates = ['x', 'y', 'z'].map(k => Math.fround(number(p, k, NaN)));
        check(coordinates.every(Number.isFinite), 'Extremity point overflows Float32', 'E_RANGE');
        return coordinates;
      });
      if (blockIndex === 0) target.userData.extremes = points;
    }
  }
  return { root, objects, skeletonLink: child(node, 'skeletonlink'), lod: child(node, 'levelofdetail') };
}

/**
 * Resolve shared-geometry or individual-submesh animation targets.
 * Shared mesh targets require positive-sized source data: the XML importer
 * does not create sharedVertexData for count zero. Empty dedicated vertex data
 * remains an existing submesh target and validates through the normal pipeline.
 * @param {Element} node - Pose/track XML.
 * @param {THREE.Object3D[]} objects - Ordered submesh renderables.
 * @param {THREE.Mesh|undefined} dormant - Validation-only shared-data carrier.
 * @returns {THREE.Object3D[]}
 * @throws {OgreMaxError} For missing or unknown targets.
 */
function targets(node, objects, dormant) {
  const type = required(node, 'target');
  check(['mesh', 'submesh'].includes(type), 'Invalid animation target');
  let result;
  if (type === 'mesh') {
    result = objects.filter(o => o.userData.usesharedvertices && o.geometry.attributes.position.count > 0);
    if (!result.length && dormant) result = [dormant];
  } else {
    const index = integer(node, 'index');
    check(index < 65535, 'Vertex animation target handle exceeds uint16', 'E_RANGE');
    const object = objects[index];
    check(!object?.userData.usesharedvertices, 'Shared vertex animation requires target="mesh"', 'E_RANGE');
    result = [object];
  }
  check(result.length && result.every(Boolean), 'Missing animation geometry', 'E_RANGE');
  return result;
}

/**
 * Evaluate a native Vector3f squared length with Float32 operation boundaries.
 * Finite components may overflow this comparison value, as in the source;
 * retained GPU components are validated independently before this calculation.
 * @param {number[]} values - Three finite Float32 components.
 * @returns {number} Float32 squared length, possibly positive Infinity.
 */
function poseSquaredLength(values) {
  return Math.fround(Math.fround(Math.fround(values[0] * values[0]) + Math.fround(values[1] * values[1])) + Math.fround(values[2] * values[2]));
}

/**
 * Convert sparse pose offsets and absolute vertex frames into native morph data.
 * Keep global XML names and vertex-data handles in root.userData.ogrePoses.
 * Native numeric names are reserved for per-target influence indices. Use
 * getOgrePose for exact first-name or global-index lookup, including duplicates.
 * Each XML keyframe has one position slot. A morph track animates normals only
 * when it has keys and every frame supplies a full normal stream, following the pinned OGRE
 * track query. Even inactive normal fields are parsed and cardinality-checked.
 * Every absolute position/normal converts to finite Float32 before channel
 * insertion; overflow rejects even on inactive or dormant normal data.
 * If another track enables the GPU normal channel, position-only slots carry
 * independent copies of base normals rather than leaving a sparse target array.
 * Normal-less base geometry uses the native default zero vector for those slots.
 * The source mesh's normal-enable flag is determined by its final animation for
 * each target in UTF-8 name order, not XML order. A final position-only/mixed
 * track disables the global normal channel for that geometry.
 * Animation names and per-animation target handles must be unique, like the
 * native mesh/animation factories; duplicates reject instead of aliasing clips.
 * Pose and morph tracks may coexist on distinct vertex-data targets, but never
 * on the same target, even across clips. Unused pose definitions are validated
 * before being removed from a target's absolute morph slot layout. Baseinfo
 * subtracts reference weights only from pose tracks, never absolute frames.
 * Rebasing preserves sparse source keys: only explicit pose references have
 * the sampled base influence subtracted. An explicit zero is distinct from an
 * absent reference, and poses occurring only in the base clip are not inserted.
 * Repeated references remain ordered lists, not last-write or pre-summed keys:
 * each left entry interpolates toward the first matching right entry; a pose
 * absent on the left interpolates every right entry from zero. Exact keys use
 * their own sums, retaining source multiplicity changes at the boundary.
 * Baseinfo subtracts the first sampled reference from each explicit entry.
 * Pose/morph key times convert to finite source Float32 and sort stably before
 * allocating reference rows or absolute GPU slots. Signed, unordered and repeated
 * times retain source first-equal/last-left sampling and XML-order identity, even
 * when distinct numeric tokens round to the same Real. Caller DOM stays intact.
 * Clip lengths also convert to finite source Float32 before track allocation;
 * absent mesh animation name/length select empty/zero like the pinned reader.
 * Duplicate empty names still fail; pose/morph key times remain required by
 * that reader and are not given the skeleton reader's omitted-time default.
 * negative raw lengths reject rather than invoking Three's automatic duration.
 * Native PoseInfluenceTrack copies preserve lists through cloning and trimming;
 * overflow rejects before replacing the scalar result or rebased track buffers.
 * XML pose-target identity is retained even when no native influence track is
 * needed: a named base clip must contain that target, but an empty matching
 * reference contributes zero. Every baseinfo name/time is parsed, including
 * morph-only and empty clips. Omitted time defaults to zero; an absent or empty
 * base name selects the current clip, following the XML reader rather than the
 * stricter DTD declaration. Explicit malformed/empty numeric tokens still reject.
 * Reference times follow default Float32 Real:
 * strictly beyond a positive base length wraps, equality retains the endpoint,
 * negative time remains unwrapped and samples signed key bounds; zero duration
 * never divides. Requests before the first key clamp to that first key.
 * Zero-keyframe tracks are source no-ops, retaining target/type identity without
 * generating native influence tracks. An empty morph track reports no normals
 * for the name-ordered global policy. Pose base sampling requires at least one
 * key on the reference target; the native undefined/asserting zero-key case is
 * reported explicitly instead of attempting interpolation or inventing a pose.
 * Empty absolute GPU channels are removed before native target initialization:
 * Three.js r160 must not upload a zero-depth morph texture for a source no-op.
 * Zero-vertex targets validate poses, keys, references and baseinfo normally,
 * then remove all GPU morph channels/native bindings. Owned serializable
 * ogreEmptyVertexAnimations records retain their clip/track data on the object;
 * live clips retain duration and other targets, without zero-height GPU uploads.
 * Pose::addVertex retains offsets only when position or supplied absolute-normal
 * squared length reaches the native 1e-6f cutoff. Discarded repeated indices do
 * not overwrite retained data. Normal declarations must remain consistent with
 * retained entries in source call order. All supplied values still validate.
 * Pose normal animation is enabled only if every source pose retains normals,
 * including unused poses and poses on other targets; absolute morph policies
 * remain independent. Native GPU normal deltas retain base normals on sparse
 * vertices. Original active pose targets additionally retain private absolute
 * sparse normal rows and an inactive live vec4 stream for source-aware normal
 * finalization before skinning. Native base/delta attributes remain unchanged.
 * Geometry data remains owned by the mesh; ordinary AnimationMixer drives native
 * coefficients, while OgreMeshAnimationMixer composes source states/normals.
 * Wider source/device, order and cloned-controller parity remain release gates.
 * Shared vertex data remains a valid source target even without a renderable
 * consumer. A material-free, unattached carrier validates/converts dormant
 * poses, morphs and baseinfo with the same rules as active data. Its geometry
 * JSON and per-clip native track records (including pose reference lists) are
 * retained in root.userData.ogreDormantSharedVertexData with source handle zero.
 * Those tracks are removed from live clips to avoid missing native bindings;
 * clips keep their source duration and no extra graph object/draw is introduced.
 * Metadata cloning/JSON is independent; dynamically adding consumers and
 * rebuilding dormant controllers remain separate lifecycle qualification.
 * @param {Element} node - Mesh XML owning poses and animations.
 * @param {THREE.Group} root - Owned mesh root receiving animation clips.
 * @param {THREE.Object3D[]} objects - Ordered owned submesh renderables.
 * @param {THREE.BufferGeometry|undefined} shared - Source shared vertex data.
 * @returns {void}
 * @throws {OgreMaxError} For invalid target, vertex count, normals, time or pose reference.
 */
export function morphs(node, root, objects, shared) {
  const dormant = shared && shared.attributes.position.count > 0 && !objects.some(object => object.userData.usesharedvertices) ? new THREE.Mesh(shared, null) : undefined;
  const morphNormalPolicies = new Map();
  const animationNames = new Set();
  const vertexTypes = new Map();
  const absolutePoseNormals = new Map();
  const poseTargetsByClip = new Map();
  const poseTracks = new WeakSet();
  const poses = children(child(node, 'poses'), 'pose');
  // Source pose indices span the entire mesh. Three.js influence indices
  // are local to a vertex-data handle, including all its shared consumers.
  const table = root.userData.ogrePoses = [];
  let allPosesIncludeNormals = poses.length > 0;
  const poseSlots = poses.map(pose => {
    const mapping = new Map();
    const consumers = targets(pose, objects, dormant);
    const targetHandle = attr(pose, 'target') === 'mesh' ? 0 : consumers[0].userData.materialSlot + 1;
    const slot = consumers[0].geometry.morphAttributes.position?.length ?? 0;
    const name = attr(pose, 'name');
    table.push({ name, targetHandle, slot });
    for (const object of consumers) {
      const g = object.geometry;
      const values = new Float32Array(g.attributes.position.array.length);
      const normalValues = new Float32Array(values.length);
      const absoluteNormals = new Float32Array(values.length);
      let hasNormals = false;
      let hasOffsets = false;
      for (const offset of children(pose, 'poseoffset')) {
        const index = integer(offset, 'index', NaN);
        check(index < g.attributes.position.count, 'Pose vertex out of range', 'E_RANGE');
        const normalFields = ['nx', 'ny', 'nz'];
        const normalPresence = normalFields.map(field => offset.hasAttribute(field));
        check(normalPresence.every(Boolean) || !normalPresence.some(Boolean), 'Pose normal requires nx, ny and nz together');
        const position = ['x', 'y', 'z'].map(k => Math.fround(number(offset, k, NaN)));
        check(position.every(Number.isFinite), 'Pose position overflows Float32', 'E_RANGE');
        let normal;
        if (normalPresence[0]) {
          normal = normalFields.map(k => Math.fround(number(offset, k, NaN)));
          check(normal.every(Number.isFinite), 'Pose normal overflows Float32', 'E_RANGE');
          check(!hasOffsets || hasNormals, 'Inconsistent pose normal declarations');
        } else check(!hasNormals, 'Inconsistent pose normal declarations');
        if (poseSquaredLength(position) < Math.fround(1e-6) && (!normal || poseSquaredLength(normal) < Math.fround(1e-6))) continue;
        hasOffsets = true;
        values.set(position, index * 3);
        if (normal) {
          hasNormals = true;
          check(g.hasAttribute('normal'), 'Pose normals require base normals');
          const delta = normal.map((value, c) => Math.fround(value - g.attributes.normal.array[index * 3 + c]));
          check(delta.every(Number.isFinite), 'Pose normal delta overflows Float32', 'E_RANGE');
          normalValues.set(delta, index * 3);
          absoluteNormals.set(normal, index * 3);
        }
      }
      allPosesIncludeNormals = allPosesIncludeNormals && hasNormals;
      g.morphTargetsRelative = true;
      g.morphAttributes.position ??= [];
      const attribute = new THREE.Float32BufferAttribute(values, 3);
      // PropertyBinding consults morphTargetDictionary even for numeric
      // indices. Keep each decimal key anchored to its own influence across
      // clone, updateMorphTargets and native ObjectLoader round trips.
      attribute.name = /^(0|[1-9]\d*)$/.test(name) ? String(slot) : name;
      mapping.set(object, slot);
      g.morphAttributes.position.push(attribute);
      if (!absolutePoseNormals.has(g)) absolutePoseNormals.set(g, []);
      absolutePoseNormals.get(g).push(absoluteNormals);
      if (hasNormals || g.morphAttributes.normal) {
        g.morphAttributes.normal ??= Array.from({ length: g.morphAttributes.position.length - 1 }, () => new THREE.Float32BufferAttribute(new Float32Array(values.length), 3));
        g.morphAttributes.normal.push(new THREE.Float32BufferAttribute(normalValues, 3));
      }
    }
    return mapping;
  });
  for (const anim of children(child(node, 'animations'), 'animation')) {
    const animationName = attr(anim, 'name');
    const duration = animationLength(number(anim, 'length', 0));
    check(!animationNames.has(animationName), 'Duplicate mesh vertex animation name');
    animationNames.add(animationName);
    const orderKey = Array.from(new TextEncoder().encode(animationName), byte => String.fromCharCode(byte)).join('');
    const tracks = [];
    const trackTargets = new Set();
    const poseTargets = new Map();
    for (const track of children(child(anim, 'tracks'), 'track')) {
      const type = required(track, 'type');
      check(['pose', 'morph'].includes(type), 'Unknown vertex animation type');
      const rows = children(child(track, 'keyframes'), 'keyframe').map(frame => ({ frame, time: Math.fround(number(frame, 'time', NaN)) }));
      check(rows.every(row => Number.isFinite(row.time)), 'Vertex animation time overflows Float32', 'E_RANGE');
      rows.sort((a, b) => a.time - b.time);
      const frames = rows.map(row => row.frame), times = rows.map(row => row.time);
      for (const object of targets(track, objects, dormant)) {
        check(!trackTargets.has(object), 'Duplicate mesh vertex animation target');
        trackTargets.add(object);
        const g = object.geometry;
        const previousType = vertexTypes.get(object);
        check(!previousType || previousType === type, 'Cannot mix pose and morph animations on the same geometry');
        if (!previousType && type === 'morph') g.morphAttributes = {};
        vertexTypes.set(object, type);
        if (type === 'pose') {
          poseTargets.set(object, frames.length);
          const weights = new Map();
          for (const [i, frame] of frames.entries()) for (const ref of children(frame, 'poseref')) {
            const index = integer(ref, 'poseindex', NaN);
            check(index <= 65535, 'Pose reference exceeds uint16', 'E_RANGE');
            const slot = poseSlots[index]?.get(object);
            check(slot !== undefined, 'Pose target mismatch', 'E_RANGE');
            if (!weights.has(slot)) {
              weights.set(slot, Array.from({ length: frames.length }, () => []));
            }
            weights.get(slot)[i].push(number(ref, 'influence', 1));
          }
          for (const [slot, values] of weights) {
            const name = `${object.uuid}.morphTargetInfluences[${slot}]`;
            const nativeTrack = new PoseInfluenceTrack(name, times, values);
            poseTracks.add(nativeTrack);
            tracks.push(nativeTrack);
          }
        } else {
          g.morphTargetsRelative = false;
          g.morphAttributes.position ??= [];
          const normalFrames = frames.map(frame => children(frame, 'normal'));
          const includesNormals = frames.length > 0 && normalFrames.every(normals => normals.length > 0);
          const previousPolicy = morphNormalPolicies.get(object);
          if (!previousPolicy || orderKey >= previousPolicy.orderKey) morphNormalPolicies.set(object, { orderKey, includesNormals });
          for (const [i, frame] of frames.entries()) {
            const positions = children(frame, 'position');
            check(positions.length === g.attributes.position.count, 'Morph vertex count mismatch');
            const slot = g.morphAttributes.position.length;
            const values = positions.flatMap(p => ['x', 'y', 'z'].map(k => Math.fround(number(p, k, NaN))));
            check(values.every(Number.isFinite), 'Morph position overflows Float32', 'E_RANGE');
            g.morphAttributes.position.push(new THREE.Float32BufferAttribute(values, 3));
            const normals = normalFrames[i];
            let normalAttribute;
            if (normals.length) {
              check(normals.length === positions.length, 'Morph normal count mismatch');
              const normalValues = normals.flatMap(p => ['x', 'y', 'z'].map(k => Math.fround(number(p, k, NaN))));
              check(normalValues.every(Number.isFinite), 'Morph normal overflows Float32', 'E_RANGE');
              normalAttribute = new THREE.Float32BufferAttribute(normalValues, 3);
            }
            if (includesNormals || g.morphAttributes.normal) {
              const base = g.attributes.normal ?? new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.array.length), 3);
              g.morphAttributes.normal ??= Array.from({ length: slot }, () => base.clone());
              g.morphAttributes.normal.push(includesNormals ? normalAttribute : base.clone());
            }
            tracks.push(configureInterpolation(new THREE.NumberKeyframeTrack(`${object.uuid}.morphTargetInfluences[${slot}]`, times, times.map((_, j) => +(i === j))), times, { mode: 'linear', rotation: 'linear' }));
          }
        }
      }
    }
    poseTargetsByClip.set(animationName, poseTargets);
    root.animations.push(new THREE.AnimationClip(animationName, duration, tracks));
  }
  const originalClips = new Map(root.animations.map(a => [a.name, a.clone()]));
  for (const anim of children(child(node, 'animations'), 'animation')) {
    const info = child(anim, 'baseinfo');
    if (!info) continue;
    const clip = root.animations.find(c => c.name === attr(anim, 'name'));
    const base = originalClips.get(attr(info, 'baseanimationname') || clip.name);
    check(base, 'Unknown pose base animation', 'E_RANGE');
    const time = animationBaseTime(number(info, 'basekeyframetime'), base.duration);
    const poseTargets = poseTargetsByClip.get(clip.name);
    if (!poseTargets.size) continue;
    const baseTargets = poseTargetsByClip.get(base.name);
    for (const object of poseTargets.keys()) {
      check(baseTargets.has(object), 'Missing pose base target', 'E_RANGE');
      check(baseTargets.get(object) > 0, 'Pose base target has no keyframes');
    }
    for (const track of clip.tracks) {
      if (!poseTracks.has(track)) continue;
      const reference = base.tracks.find(t => t.name === track.name);
      if (!reference) continue;
      track.subtractBase(reference.firstInfluenceAt(time));
    }
  }
  for (const object of dormant ? [...objects, dormant] : objects) {
    if (vertexTypes.get(object) === 'pose' && !allPosesIncludeNormals) delete object.geometry.morphAttributes.normal;
    if (morphNormalPolicies.get(object)?.includesNormals === false) delete object.geometry.morphAttributes.normal;
    if (object.geometry.morphAttributes.position?.length === 0) delete object.geometry.morphAttributes.position;
    if (object.geometry.attributes.position.count === 0) {
      const prefix = `${object.uuid}.`;
      object.userData.ogreEmptyVertexAnimations = root.animations.map(clip => {
        const selected = clip.tracks.filter(track => track.name.startsWith(prefix));
        clip.tracks = clip.tracks.filter(track => !track.name.startsWith(prefix));
        return { name: clip.name, duration: clip.duration, tracks: selected.map(track => ({
          ...THREE.KeyframeTrack.toJSON(track),
          ...(track instanceof PoseInfluenceTrack ? { references: track.references.map(row => row.slice()) } : {})
        })) };
      });
      object.geometry.morphAttributes = {};
    }
    registerMorphGeometry(object.geometry);
    object.updateMorphTargets();
    if (vertexTypes.get(object) === 'pose' && object.geometry.morphAttributes.normal
      && object !== dormant) registerPoseNormals(object.geometry, absolutePoseNormals.get(object.geometry));
  }
  if (dormant) {
    const animations = root.animations.map(clip => {
      const prefix = `${dormant.uuid}.`, selected = clip.tracks.filter(track => track.name.startsWith(prefix));
      clip.tracks = clip.tracks.filter(track => !track.name.startsWith(prefix));
      return { name: clip.name, duration: clip.duration, tracks: selected.map(track => ({
        ...THREE.KeyframeTrack.toJSON(track),
        ...(track instanceof PoseInfluenceTrack ? { references: track.references.map(row => row.slice()) } : {})
      })) };
    });
    root.userData.ogreDormantSharedVertexData = { targetHandle: 0, geometry: dormant.geometry.toJSON(), animations };
  }
  registerMeshVertexState(root, root.animations, vertexTypes);
}
