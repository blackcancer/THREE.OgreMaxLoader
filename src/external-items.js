import * as THREE from 'three';
import { attr, check, children, integer, metadata, number, required, transform, transformVector, unsupported, unsupportedAttributes } from './xml.js';
import { objectData } from './object-data.js';
import { adapterRequest, invokeAdapter, selectAdapter } from './adapters.js';
import { OgreMaxLoadOptions } from './load-options.js';
import { claimResourceGraph } from './resource-ownership.js';
import { transformGrammar } from './scene-structure.js';

/**
 * Maximum padded external bound size. OgreMax uses a signed face count and
 * missing faces are default triangles. Limit the number of synthesized faces
 * before allocating their JavaScript vectors while allowing supplied faces to
 * size the descriptor from the input itself.
 * @type {number}
 * @internal
 */
const maximumPaddedFaces = 65536;

/**
 * @typedef {object} OgreExternalItemEntry
 * @property {Element} node - Source `item` element.
 * @property {object} descriptor - Parsed application-facing XML fields.
 * @property {THREE.Group} holder - Source-space transform and adapter parent.
 */

/**
 * Parse the optional OgreMax bounding volume attached to an external item.
 * The published readers recognize sphere, box, cylinder, capsule and mesh faces;
 * the returned value is application data, not a Three.js culling bound.
 * Repeated volumes update the same descriptor: a positive faceCount resizes
 * the face array, while each faces block writes again from index zero.
 * The later reader's height setter writes size.x (default zero) before child
 * size setters, on every volume including replacements. Existing y/z values
 * survive unless a size child replaces the whole vector. Earlier descriptors
 * are never mutated while decoding a replacement. Types are lowercase
 * case-insensitive without trimming. Radius, height and XYZ use finite
 * Float32 source values. Face counts must fit the source int and cannot
 * synthesize an unbounded number of default triangles. Fields beyond a
 * faces block's selected count keep the source reader's no-op behavior.
 * @param {Element|undefined} source - `boundingVolume` element.
 * @param {{diagnostics: object[], strict: boolean}} context - Validation policy.
 * @param {{type: string, radius: number, size: THREE.Vector3, faces: THREE.Vector3[][]}} [previous] - Earlier volume on the same item.
 * @returns {{type: string, radius: number, size: THREE.Vector3, faces: THREE.Vector3[][]}|undefined}
 * Parsed geometry descriptor, or undefined if absent.
 * @throws {OgreMaxError} For unknown types, invalid fields or excessive padding.
 */
export function boundingVolume(source, context, previous) {
  if (!source) return undefined;
  unsupportedAttributes(source, ['type', 'radius', 'height', 'faceCount'], context.diagnostics, context.strict);
  unsupported(source, ['size', 'faces'], context.diagnostics, context.strict);
  const type = required(source, 'type').toLowerCase();
  check(['sphere', 'box', 'cylinder', 'capsule', 'mesh'].includes(type), `Unknown bounding volume ${type}`);
  const radiusValue = number(source, 'radius'), heightValue = number(source, 'height');
  check(radiusValue >= 0, 'Negative bounding volume radius');
  check(heightValue >= 0, 'Negative bounding volume height');
  const radius = Math.fround(radiusValue), height = Math.fround(heightValue);
  check(Number.isFinite(radius) && Number.isFinite(height), 'Bounding volume dimensions overflow Float32', 'E_RANGE');
  const faceCount = integer(source, 'faceCount', 0);
  check(faceCount <= 0x7fffffff, 'Bounding volume faceCount exceeds signed 32-bit range', 'E_RANGE');
  const volume = { type, radius, size: previous?.size.clone() ?? new THREE.Vector3(), faces: previous?.faces.slice() ?? [] };
  const fields = children(source);
  let suppliedFaces = volume.faces.length;
  for (const field of fields) if (field.nodeName === 'faces') {
    suppliedFaces = Math.max(suppliedFaces, children(field).length);
  }
  check(faceCount - suppliedFaces <= maximumPaddedFaces, 'Bounding volume declares too many missing faces', 'E_RANGE');
  volume.size.x = height;
  if (faceCount > 0) {
    volume.faces.length = faceCount;
    for (let index = 0; index < faceCount; index++) {
      volume.faces[index] ??= [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    }
  }
  for (const field of fields) {
    if (field.nodeName === 'size') {
      unsupportedAttributes(field, ['x', 'y', 'z'], context.diagnostics, context.strict);
      unsupported(field, [], context.diagnostics, context.strict);
      volume.size = transformVector(field);
    } else if (field.nodeName === 'faces') {
      unsupportedAttributes(field, [], context.diagnostics, context.strict);
      for (const [faceIndex, face] of children(field).entries()) {
        if (faceIndex >= faceCount) break;
        unsupportedAttributes(face, [], context.diagnostics, context.strict);
        const values = volume.faces[faceIndex].slice();
        for (const [vertexIndex, vertex] of children(face).entries()) {
          if (vertexIndex >= 3) break;
          unsupportedAttributes(vertex, ['x', 'y', 'z'], context.diagnostics, context.strict);
          unsupported(vertex, [], context.diagnostics, context.strict);
          values[vertexIndex] = transformVector(vertex);
        }
        volume.faces[faceIndex] = values;
      }
    }
  }
  return volume;
}

/**
 * Parse OgreMax `externals/item` XML without loading referenced payloads.
 * Material items remain script dependencies; other types receive transformed
 * holders so application adapters can return Three.js graphs beneath the
 * imported scene, using its conversion frame rather than the nodes TRS. Adapter
 * lights do not count as OgreMaxScene::LoadLight creation for fallback policy.
 * Every descriptor remains on scene userData for synchronous parse callers.
 * Repeated externals containers contribute all items
 * in XML order, with unknown container fields diagnosed or rejected.
 * Repeated file children follow LoadExternalItem's source order; the last name,
 * including an empty name, is passed to the non-XML adapter. Note tracks are
 * passed as structured source data after each block replaces the prior array.
 * Source user text and reference likewise reach the adapter descriptor.
 * NO_EXTERNALS leaves returned adapter entries/holders intact but publishes an
 * empty registry, matching the source callback-without-storage workflow. A
 * public loader's SKIP_EXTERNALS selection removes the whole family before this
 * decoder, so neither descriptors nor payload dependencies are constructed.
 * @param {Element} scene - Scene XML root.
 * @param {THREE.Group} parent - Scene source-coordinate root.
 * @param {THREE.Scene} result - Imported scene, receiving item descriptors.
 * @param {{diagnostics: object[], strict: boolean}} context - Validation policy.
 * @param {OgreExternalItemEntry[]} [prevalidated] - Owned staged holders/descriptors, avoiding repeated diagnostics.
 * @returns {OgreExternalItemEntry[]} All items in source order.
 * @throws {OgreMaxError} For missing types and malformed XML-side properties.
 */
export function externalItems(scene, parent, result, context, prevalidated) {
  const entries = prevalidated ?? readExternalItems(scene, context);
  for (const entry of entries) if (entry.descriptor.type !== 'material') parent.add(entry.holder);
  result.userData.ogreExternalItems = (context.loadOptions & OgreMaxLoadOptions.NO_EXTERNALS) ? [] : entries.map(entry => entry.descriptor);
  return entries;
}

/**
 * Stage complete external-item XML values before archives/materials/adapters.
 * Independent CPU holders and descriptors validate TRS, application data and
 * source bounding-volume setters without attaching any graph or opening files.
 * The caller reuses these exact owned values during scene construction, avoiding
 * duplicate diagnostics and unrelated DOM caching. Binary interpretation and
 * actual output-graph ownership remain adapter-stage responsibilities.
 * @param {Element} scene - Selected scene root, never modified.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {OgreExternalItemEntry[]} Owned descriptions/CPU holders in XML order.
 * @throws {OgreMaxError} Same XML errors as externalItems, before resource effects.
 * @internal
 */
export function readExternalItems(scene, context) {
  const sources = children(scene, 'externals').flatMap(container => {
    unsupportedAttributes(container, [], context.diagnostics, context.strict);
    unsupported(container, ['item'], context.diagnostics, context.strict);
    return children(container, 'item');
  });
  const entries = sources.map(node => {
    unsupportedAttributes(node, ['name', 'type'], context.diagnostics, context.strict);
    unsupported(node, ['file', 'position', 'rotation', 'scale', 'boundingVolume', 'userDataReference', 'userData', 'noteTracks'], context.diagnostics, context.strict);
    transformGrammar(node, context);
    const type = required(node, 'type');
    let reference = '';
    for (const file of children(node, 'file')) {
      unsupportedAttributes(file, ['name'], context.diagnostics, context.strict);
      unsupported(file, [], context.diagnostics, context.strict);
      reference = attr(file, 'name');
    }
    const holder = transform(node, new THREE.Group(), context.sceneDialect);
    holder.name = attr(node, 'name');
    objectData(node, holder, context);
    const descriptor = {
      name: holder.name, type, reference,
      position: holder.position.clone(), quaternion: holder.quaternion.clone(), scale: holder.scale.clone(),
      userData: holder.userData.ogreText ?? '',
      userDataReference: holder.userData.ogreUserDataReference ?? '',
      noteTracks: holder.userData.ogreNoteTracks ?? [],
      boundingVolume: undefined,
      source: metadata(node)
    };
    for (const volume of children(node, 'boundingVolume')) {
      descriptor.boundingVolume = boundingVolume(volume, context, descriptor.boundingVolume);
    }
    return { node, descriptor, holder };
  });
  return entries;
}

/**
 * Resolve a non-material external item through an explicit application adapter.
 * The referenced payload may be non-XML and is accessed only via request
 * helpers. The callback must return a fresh, unattached Three.js graph (or
 * `{object, update}`), mirroring the terrain/particle ownership contract.
 * @param {{descriptor: object, holder: THREE.Group}} entry - Parsed item.
 * @param {string} url - Containing scene URL.
 * @param {object} context - Resource transaction.
 * @returns {Promise<function|undefined>} Optional per-frame update callback.
 * @throws {OgreMaxError} E_ADAPTER when conversion is unavailable or invalid.
 */
export async function resolveExternalItem(entry, url, context) {
  const kind = 'externalItem';
  const adapter = selectAdapter(kind, context);
  check(adapter, 'No native external-item converter; configure an explicit adapter', 'E_ADAPTER');
  const output = await invokeAdapter(adapter, {
    ...adapterRequest(url, context), item: entry.descriptor,
    reference: entry.descriptor.reference, source: entry.descriptor.source
  }, kind);
  const object = output?.isObject3D ? output : output?.object;
  claimResourceGraph(object, 'externalItem adapter');
  context.retain(object);
  const update = output.isObject3D ? undefined : output.update;
  check(update === undefined || typeof update === 'function', 'Adapter update must be a function', 'E_ADAPTER');
  entry.holder.add(object);
  return update;
}
