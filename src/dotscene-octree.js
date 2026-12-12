import * as THREE from 'three';
import { adapterRequest, invokeAdapter, selectAdapter } from './adapters.js';
import { check, cloneXMLData } from './xml.js';

/**
 * Verify the adapter's triangle data against the XML without allocating
 * buffers from untrusted counts. Vertices are decoded in source world space.
 * @param {THREE.BufferGeometry} geometry - Complete indexed or unindexed draw.
 * @param {object} counts - Numeric octGeometry fields.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for incomplete or unsafe triangle data.
 * @internal
 */
function validateGeometry(geometry, counts) {
  check(geometry instanceof THREE.BufferGeometry && !geometry.isInstancedBufferGeometry, 'Expected octree BufferGeometry', 'E_ADAPTER');
  const positions = geometry.getAttribute('position'), index = geometry.getIndex();
  check(positions?.itemSize === 3 && positions.count === counts.vertTotal &&
    (index ? index.count : positions.count) === counts.triTotal * 3, 'Octree geometry count mismatch', 'E_ADAPTER');
  const scanned = new Set(), half = new Set();
  for (const field of Object.values(geometry.attributes)) {
    check((field?.isBufferAttribute || field?.isInterleavedBufferAttribute) && field.count === positions.count && Number.isSafeInteger(field.itemSize) && field.itemSize > 0,
      'Octree attribute count mismatch', 'E_ADAPTER');
    const data = field.isInterleavedBufferAttribute ? field.data.array : field.array;
    check(data instanceof Float32Array || data instanceof Uint8Array || data instanceof Uint8ClampedArray ||
      data instanceof Int8Array || data instanceof Uint16Array || data instanceof Int16Array ||
      data instanceof Uint32Array || data instanceof Int32Array, 'Unsupported octree attribute storage', 'E_ADAPTER');
    if (field.isInterleavedBufferAttribute) {
      check(Number.isSafeInteger(field.offset) && field.offset >= 0 && field.offset + field.itemSize <= field.data.stride &&
        data.length === field.data.stride * field.count, 'Invalid octree attribute stride', 'E_ADAPTER');
    } else check(data?.length === field.count * field.itemSize, 'Truncated octree attribute', 'E_ADAPTER');
    if (field.isFloat16BufferAttribute && !half.has(data)) {
      check(data instanceof Uint16Array && data.every(bits => (bits & 0x7c00) !== 0x7c00),
        'Invalid decoded octree half-float attribute', 'E_ADAPTER');
      half.add(data);
    }
    if (data instanceof Float32Array && !scanned.has(data)) {
      check(data.every(Number.isFinite), 'Invalid octree attribute data', 'E_ADAPTER');
      scanned.add(data);
    }
  }
  const draw = geometry.drawRange;
  check(draw?.start === 0 && draw.count >= counts.triTotal * 3, 'Incomplete octree draw range', 'E_ADAPTER');
  if (index) {
    check(index.isBufferAttribute && !index.isFloat16BufferAttribute && index.itemSize === 1 && !index.normalized && index.array?.length === index.count &&
      (index.array instanceof Uint8Array || index.array instanceof Uint16Array || index.array instanceof Uint32Array) &&
      index.array.every(value => value < positions.count), 'Invalid octree index', 'E_ADAPTER');
  }
}

/**
 * Resolve the one external binary through an explicit application decoder.
 * No offsets are dereferenced by XML parsing. One decoded geometry per
 * octMesh is required in document order. Optional matching material slots
 * override the loaded material library. The adapter may use request.texture
 * for octMaterial texture names. Return resources transfer before validation.
 * @param {object} description - Preflighted historical DotScene octree.
 * @param {THREE.Object3D} frame - Source world frame, outside the nodes TRS.
 * @param {string} url - Owning scene URL.
 * @param {object} context - Resource transaction and material library.
 * @param {function(string[]):Promise<void>} requireMaterials - Resolve only
 * missing material slots after every returned geometry and override validates.
 * @returns {Promise<void>} Resolves after graph assembly.
 * @throws {OgreMaxError} For unavailable decoders, bad data or missing materials.
 * @internal
 */
export async function installDotSceneOctree(description, frame, url, context, requireMaterials) {
  const { binFile, meshes } = description;
  if (!meshes.length) return;
  const adapter = selectAdapter('octree', context);
  check(adapter, 'DotScene octree binFile requires an octree adapter', 'E_ADAPTER');
  const result = await invokeAdapter(adapter, {
    ...adapterRequest(url, context), reference: binFile, source: cloneXMLData(description)
  }, 'octree');
  const { geometries, materials } = result ?? {};
  const resources = new Set();
  if (Array.isArray(geometries)) for (const geometry of geometries) {
    if (geometry instanceof THREE.BufferGeometry) resources.add(geometry);
  }
  let failure;
  for (const geometry of resources) {
    try { context.own(geometry); } catch (error) { failure ??= error; }
  }
  context.retainMaterials(materials);
  if (failure) throw failure;
  check(Array.isArray(geometries) && geometries.length === meshes.length &&
    (materials === undefined || (Array.isArray(materials) && materials.length === meshes.length)),
  'Expected one decoded octree slot per octMesh', 'E_ADAPTER');
  // Snapshot the decoder's slot choices before any asynchronous script loads.
  // Never look up or request the source material of a supplied override.
  const missing = [];
  const draws = meshes.map((record, index) => {
    const geometry = geometries[index], material = materials?.[index];
    validateGeometry(geometry, record.geometry);
    if (material == null) missing.push(record.material.name);
    else check(material instanceof THREE.Material, 'Invalid octree material', 'E_ADAPTER');
    return { geometry, material, record };
  });
  if (missing.length) await requireMaterials(missing);
  const group = new THREE.Group();
  group.userData.ogreOctreeFile = binFile;
  for (const [index, { geometry, material: override, record }] of draws.entries()) {
    const material = override ?? context.material(record.material.name);
    check(material instanceof THREE.Material, 'Invalid octree material', 'E_ADAPTER');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.ogreOctreeMesh = index;
    mesh.userData.ogreOctreeNode = record.owner;
    mesh.userData.materialName = record.material.name;
    group.add(mesh);
  }
  frame.add(group);
}
