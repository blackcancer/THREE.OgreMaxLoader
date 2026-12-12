import * as THREE from 'three';
import { attr, bool, check, children, transform, transformVector, transformScale, unsupported, unsupportedAttributes, number, cloneXMLData } from './xml.js';
import { objectData } from './object-data.js';
import { readMovableMask, renderFlags } from './render-flags.js';
import { transformGrammar } from './scene-structure.js';
import { readTerrainPageValues, readTerrainGroupValues, readTerrainWorld } from './terrain.js';
import { bspSceneManagerName, terrainSceneManagerName } from './scene-manager.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

/**
 * Loader-owned external XML values; optional particle fields are absent on terrain.
 * Resource adapters receive copied references/source metadata, not this identity.
 * @typedef {object} OgreExternalDescription
 * @property {'terrain'|'particleSystem'} kind - Decoded source family.
 * @property {string} name - Holder source name or family fallback.
 * @property {string} reference - Effective dataFile/file/template, preserving empty values.
 * @property {boolean} [grouped] - Terrain grid-page ownership.
 * @property {number} [order] - Standalone terrain queue-major order, if explicit.
 * @property {number[]} quaternion - Final scalar quaternion components x/y/z/w.
 * @property {number[]} [position] - Particle source position before parent transforms.
 * @property {number[]} [scale] - Particle source scale, including valid zero components.
 * @property {boolean} [visible] - Particle holder visibility, not a drawable override.
 * @property {boolean} [castShadow] - Particle holder's resolved shadow setting.
 * @property {boolean} [receiveShadow] - Particle holder's resolved receipt setting.
 * @property {number} [renderOrder] - Particle holder queue/priority.
 * @property {number} [layerMask] - Particle holder native visibility mask.
 * @property {object} userData - Owned metadata, typed properties, masks, notes and parameters.
 * @property {object} [flags] - Drawable application policy with absent-field distinctions.
 * @property {boolean} [flags.cast] - Explicit cast override; absent preserves adapted setting.
 * @property {boolean} [flags.receive] - Explicit receipt override.
 * @property {number} [flags.visibility] - Explicit source mask, including a cleared mask.
 * @property {number} [flags.query] - Explicit source query mask, including a cleared mask.
 */

/**
 * Decode an XML particle holder independently of its external template graph.
 * Shared TRS/flags/data readers remain authoritative; all replaced transforms
 * validate before effects. Nested field mistakes diagnose once or fail strictly.
 * Float32 position/scale overflow rejects, while zero scale remains valid.
 * Sync parsing may retain an empty unresolved template; async assembly requires
 * one. An explicit file overrides template, including an empty file attribute.
 * @param {Element} node - Particle-system definition.
 * @param {object} context - Source dialect/diagnostic policy.
 * @param {boolean} [requireReference=false] - Async assembly reference policy.
 * @returns {OgreExternalDescription} Owned name/reference/TRS/flags/application-data values.
 * @throws {OgreMaxError} Invalid grammar, TRS, flags, data or required reference.
 * @internal
 */
export function readParticleValues(node, context, requireReference = false) {
  unsupported(node, ['position', 'rotation', 'scale', 'userData', 'userDataReference', 'noteTracks', 'customParameters'], context.diagnostics, context.strict);
  unsupportedAttributes(node, ['name', 'id', 'file', 'template', 'visible', 'receiveShadows', 'queryFlags', 'visibilityFlags', 'renderQueue', 'renderQueuePriority', 'renderingDistance'], context.diagnostics, context.strict);
  transformGrammar(node, context);
  // OgreMax replaces whole vectors, but invalid overwritten values still reject.
  // DotScene's first-child selection intentionally does not create extra setters.
  if ((context.sceneDialect || 'ogremax') === 'ogremax') for (const part of children(node)) {
    if (!['position', 'translate', 'translation', 'scale'].includes(part.nodeName)) continue;
    if (part.nodeName === 'scale') transformScale(part);
    else transformVector(part);
  }
  const holder = new THREE.Object3D();
  transform(node, holder, context.sceneDialect || 'ogremax');
  check([...holder.position.toArray(), ...holder.scale.toArray()].every(value => Number.isFinite(Math.fround(value))),
    'Particle transform overflows Float32', 'E_RANGE');
  holder.visible = bool(node, 'visible', true, context);
  objectData(node, holder, context); renderFlags(node, holder, context);
  holder.userData.ogreParticleDistance = holder.userData.ogreRenderingDistance;
  check(Number.isFinite(Math.fround(holder.userData.ogreRenderingDistance)), 'Particle distance overflows Float32', 'E_RANGE');
  const reference = attr(node, 'file', attr(node, 'template'));
  check(!requireReference || reference.length > 0, 'Missing particle template');
  return { kind: 'particleSystem', name: attr(node, 'name', 'particleSystem'), reference,
    position: holder.position.toArray(), quaternion: holder.quaternion.toArray(), scale: holder.scale.toArray(),
    visible: holder.visible, castShadow: holder.castShadow, receiveShadow: holder.receiveShadow,
    renderOrder: holder.renderOrder, layerMask: holder.layers.mask, userData: holder.userData,
    flags: { cast: node.hasAttribute('castShadows') ? holder.castShadow : undefined,
      receive: node.hasAttribute('receiveShadows') ? holder.receiveShadow : undefined,
      visibility: readMovableMask(node, 'visibilityFlags', context), query: readMovableMask(node, 'queryFlags', context) } };
}

/**
 * Apply decoded particle flags to an adapter drawable without parsing XML again.
 * Absent flags preserve resource defaults. An explicit modern zero mask clears
 * the corresponding adapter setting.
 * OgreMax always assigns the particle queue, defaulting to main (50); the bridge
 * priority extension is relative to that queue, never an adapter-selected queue.
 * Original drawable visibility and transforms remain untouched. An absent query
 * default initializes to OGRE's all-bits mask; distance always follows the XML.
 * @param {object} values - Shared particle description.
 * @param {THREE.Object3D} object - Fresh adapted drawable.
 * @returns {void}
 * @internal
 */
export function applyParticleDrawableFlags(values, object) {
  const flags = values.flags;
  if (flags.cast !== undefined) object.castShadow = flags.cast;
  if (flags.receive !== undefined) object.receiveShadow = flags.receive;
  object.renderOrder = values.renderOrder;
  if (flags.visibility !== undefined) object.layers.mask = flags.visibility;
  object.userData.ogreQueryFlags = flags.query ?? object.userData.ogreQueryFlags ?? 0xffffffff;
  object.userData.ogreRenderingDistance = values.userData.ogreRenderingDistance;
  const raycast = object.raycast;
  object.raycast = function (raycaster, intersections) {
    const mask = raycaster.params.OgreMax?.queryMask ?? 0xffffffff;
    if ((mask & this.userData.ogreQueryFlags) !== 0) raycast.call(this, raycaster, intersections);
  };
}

/**
 * Decode recognized terrain groups/pages and particle holders before factories,
 * RTTs, archives, dependencies or adapters. Only root terrain/group declarations
 * and recognized node/model/selected bone-attachment particle ownership gain
 * effects. Opaque/prototype nodes and ignored manager-member attachments do not.
 * Model replacement selection precedes this walk. Deferred definitions decode
 * during population rather than trusting an unrelated cached identity. Binary
 * adapters receive resource descriptions, never ownership of these XML choices.
 * @param {Element} root - Selected scene or synthetic model scene; never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @param {boolean} [requireReferences=false] - Async template completion policy.
 * @returns {WeakMap<Element, object>} Operation-local CPU descriptions by identity.
 * The scene root keys the world-geometry plan for the exact terrain/BSP managers.
 * @throws {OgreMaxError} Shared XML errors, before external effects.
 * @internal
 */
export function validateExternalXML(root, context, requireReferences = false) {
  const values = new WeakMap();
  if (root.nodeName === 'scene') {
    for (const node of children(root)) {
      if (node.nodeName === 'terrainGroup') {
        const group = readTerrainGroupValues(node, context);
        values.set(node, group);
        for (const page of group.pages) values.set(page.node, page.description);
      } else if (node.nodeName === 'terrain') values.set(node, readTerrainPageValues(node, context, false));
    }
    const manager = attr(root, 'sceneManager');
    if (manager === terrainSceneManagerName || manager === bspSceneManagerName) {
      values.set(root, { ...readTerrainWorld(root, values, manager === bspSceneManagerName), manager });
    }
  }
  for (const { node } of sceneXMLGraph(root)) {
    if (node.nodeName === 'particleSystem') values.set(node, readParticleValues(node, context, requireReferences));
  }
  return values;
}

/**
 * Apply staged holder values without rereading the source DOM. Clone application
 * data and define its properties without invoking __proto__ setters. The holder
 * keeps native raycast dispatch and only gains the decoded query-mask wrapper.
 * No binary graph, resource resolver or external allocation runs here.
 * @param {object} values - Shared terrain/particle CPU description.
 * @param {THREE.Object3D} holder - Fresh constructor-owned holder.
 * @returns {void}
 * @throws {*} Original data clone/property assignment failure.
 * @internal
 */
export function applyExternalValues(values, holder) {
  const data = cloneXMLData(values.userData);
  if (data.ogreProperties) data.ogreProperties = Object.assign(Object.create(null), data.ogreProperties);
  if (data.ogreCustomParameters) data.ogreCustomParameters = Object.assign(Object.create(null), data.ogreCustomParameters);
  for (const [name, value] of Object.entries(data)) Object.defineProperty(holder.userData, name,
    { value, enumerable: true, configurable: true, writable: true });
  holder.name = values.name; holder.quaternion.fromArray(values.quaternion);
  if (values.kind === 'terrain') {
    if (values.order !== undefined) holder.userData.ogreTerrainRenderOrder = values.order;
    return;
  }
  holder.position.fromArray(values.position); holder.scale.fromArray(values.scale);
  holder.visible = values.visible; holder.castShadow = values.castShadow; holder.receiveShadow = values.receiveShadow;
  holder.renderOrder = values.renderOrder; holder.layers.mask = values.layerMask;
  const raycast = holder.raycast;
  holder.raycast = function (raycaster, intersections) {
    const mask = raycaster.params.OgreMax?.queryMask ?? 0xffffffff;
    if ((mask & this.userData.ogreQueryFlags) !== 0) raycast.call(this, raycaster, intersections);
  };
}
