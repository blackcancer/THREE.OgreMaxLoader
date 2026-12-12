import * as THREE from 'three';
import { children, required, unsupported, unsupportedAttributes } from './xml.js';
import { objectData } from './object-data.js';
import { renderFlags } from './render-flags.js';
import { readResourceLocations } from './resource-locations.js';
import { readExternalItems } from './external-items.js';
import { readExternalUserData } from './external-user-data.js';
import { readBatchRegionValues } from './batch-region.js';

/**
 * Stage root archive/external/geometry-manager XML before any resource effects.
 * Every manager/container field spelling validates; only the final collection
 * of each manager kind contributes source scalar/data values and holders.
 * Replaced manager payloads do not gain dependencies. Region/count portability
 * uses the same decoder as native batch construction. Holder flags/data are
 * decoded once, independently of member meshes. No material, geometry, target,
 * native manager factory, archive adapter or I/O is allocated/invoked.
 * Independent later-reader external user-data records decode here as opaque
 * owned values; repeated containers safely append without the source resize bug.
 * @param {Element} root - Selected scene or synthetic model scene, unchanged.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {{locations:object[],externalItems:object[],externalUserData:object[],managers:object[]}}
 * Operation-owned descriptions and CPU manager/external holders.
 * @throws {OgreMaxError} Invalid selected names/flags/data/regions or field spelling.
 * @internal
 */
export function readSceneAuxiliary(root, context) {
  const locations = readResourceLocations(root, context), externalItems = readExternalItems(root, context), managers = [];
  const externalUserData = readExternalUserData(root, context);
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const collections = children(root, container);
    for (const collection of collections) {
      unsupportedAttributes(collection, [], context.diagnostics, context.strict);
      unsupported(collection, [tag], context.diagnostics, context.strict);
      for (const source of children(collection, tag)) {
        unsupportedAttributes(source, ['name', 'id', 'batchCount', 'castShadows', 'visible', 'receiveShadows', 'renderQueue', 'renderQueuePriority', 'renderingDistance', 'visibilityFlags', 'queryFlags'], context.diagnostics, context.strict);
        unsupported(source, ['origin', 'dimensions', 'entities', 'userData', 'userDataReference', 'noteTracks', 'customParameters'], context.diagnostics, context.strict);
        for (const leafName of ['origin', 'dimensions']) for (const leaf of children(source, leafName)) {
          unsupportedAttributes(leaf, ['x', 'y', 'z'], context.diagnostics, context.strict);
          unsupported(leaf, [], context.diagnostics, context.strict);
        }
        for (const members of children(source, 'entities')) {
          unsupportedAttributes(members, [], context.diagnostics, context.strict);
          unsupported(members, ['entity'], context.diagnostics, context.strict);
        }
      }
    }
    for (const source of children(collections.at(-1), tag)) {
      const holder = new THREE.Group(); holder.name = required(source, 'name');
      objectData(source, holder, context); renderFlags(source, holder, context); readBatchRegionValues(source);
      managers.push({ source, holder });
    }
  }
  return { locations, externalItems, externalUserData, managers };
}
