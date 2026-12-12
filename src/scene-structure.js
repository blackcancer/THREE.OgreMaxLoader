import { readSpatialDeclarations } from './spatial-xml.js';
import * as THREE from 'three';
import { attr, bool, check, children, number, rotation, transform, transformScale, transformVector, unsupported, unsupportedAttributes } from './xml.js';
import { objectData } from './object-data.js';
import { readFlagAliases } from './render-flags.js';
import { readTargetValues } from './target-values.js';
import { readSceneManager, terrainSceneManagerName } from './scene-manager.js';

/** Private synthetic model-root identities; XML metadata cannot counterfeit them. @internal */
export const wrappedModelRoots = new WeakSet();
const nodeContent = ['node', 'modelInstance', 'entity', 'particleSystem', 'light', 'camera', 'plane', 'billboardSet', 'position', 'rotation', 'scale', 'userData', 'userDataReference', 'noteTracks', 'customParameters', 'animations', 'lookTarget', 'trackTarget'];
const translations = ['position', 'translate', 'translation'], rotations = ['rotation', 'rotate'];
const rotationFields = ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'];
const edges = Object.assign(Object.create(null), { scene: ['nodes'], nodes: ['node', 'modelInstance'], node: ['node', 'modelInstance'], modelInstance: ['node', 'modelInstance'] });

/**
 * Check direct transform spelling independently of dialect numeric selection.
 * Existing canonical/alias/shared rotation forms are retained; unknown fields
 * diagnose or reject, never creating a new setter. No DOM changes occur.
 * @param {Element} owner - Owner of transform children, including scene nodes
 * and external items.
 * @param {object} context - Strict/diagnostic policy.
 * @returns {void}
 * @throws {OgreMaxError} For strict grammar mistakes.
 * @internal
 */
export function transformGrammar(owner, context) {
  for (const part of children(owner).filter(node => [...translations, ...rotations, 'scale'].includes(node.nodeName))) {
    const rotation = rotations.includes(part.nodeName);
    unsupportedAttributes(part, rotation ? rotationFields : part.nodeName === 'scale' ? ['x', 'y', 'z', 'factor'] : ['x', 'y', 'z'], context.diagnostics, context.strict);
    unsupported(part, rotation ? ['axis', 'angle'] : [], context.diagnostics, context.strict);
    for (const leaf of children(part).filter(node => rotation && ['axis', 'angle'].includes(node.nodeName))) {
      unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], context.diagnostics, context.strict);
      unsupported(leaf, [], context.diagnostics, context.strict);
    }
  }
}

/**
 * Resolve scene-manager categories and registered exact-name factories without
 * constructing them during preflight. Unknown requests still fail strictly or
 * retain explicit diagnostics once, before resource effects.
 * @param {Element} node - Scene root.
 * @param {object} context - Strict/diagnostic policy.
 * @returns {object} Operation-owned manager selection descriptor.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict unimplemented requests.
 * @internal
 */
function sceneManager(node, context) { return readSceneManager(node, context); }

/**
 * Decode root structure, selected container TRS, units, data and flag aliases.
 * Repeated OgreMax nodes containers fold setters across XML order; DotScene
 * permits one and retains first-family numeric selection. All spelling validates.
 * Optional coordinate conversion requires a positive finite Float32 scale;
 * unspecified zero units keep neutral scale one. Without conversion, units are
 * descriptive metadata and are not used to allocate or transform resources.
 * Spatial declarations follow readSpatialDeclarations. Only the DotScene
 * dialect decodes historical octree geometry descriptors.
 * @param {Element} node - Scene or synthetic model scene; never mutated.
 * @param {object} context - Dialect, conversion and diagnostic policy.
 * @returns {{axis: string, units: number, conversionUnits: number, root: THREE.Group, manager: object, aliases: object, spatialDeclarations: object[]}}
 * Owned CPU root pose and validated metadata values; no Scene/resources allocated.
 * @throws {OgreMaxError} Root/container/alias/data/unit errors or unsupported manager.
 * @internal
 */
export function readSceneValues(node, context) {
  const dialect = context.sceneDialect || 'ogremax';
  unsupportedAttributes(node, ['formatVersion', 'id', 'upAxis', 'unitsPerMeter', 'unitType', 'minOgreVersion', 'ogreMaxVersion', 'author', 'application', 'sceneManager'], context.diagnostics, context.strict);
  const manager = sceneManager(node, context);
  unsupported(node, ['nodes', 'environment', 'externals', 'externalUserData', 'terrain', 'terrainGroup', 'light', 'camera', 'userData', 'userDataReference', 'noteTracks', 'customParameters', 'staticGeometries', 'instancedGeometries', 'renderTextures', 'resourceLocations', 'queryFlags', 'visibilityFlags', 'octree', 'portalConnectedZones'], context.diagnostics, context.strict);
  const spatialDeclarations = readSpatialDeclarations(node, context);
  if (spatialDeclarations.length) manager.spatialDeclarations = spatialDeclarations;
  const collections = children(node, 'nodes');
  check(dialect !== 'dotscene' || collections.length <= 1, 'DotScene permits only one nodes block', 'E_XML');
  for (const collection of collections) {
    unsupportedAttributes(collection, [], context.diagnostics, context.strict);
    unsupported(collection, ['node', 'modelInstance', ...translations, ...rotations, 'scale'], context.diagnostics, context.strict);
    transformGrammar(collection, context);
  }
  const root = transform(collections[0], new THREE.Group(), dialect);
  for (const collection of collections.slice(1)) for (const part of children(collection)) {
    if (translations.includes(part.nodeName)) root.position.copy(transformVector(part, 0, dialect));
    else if (rotations.includes(part.nodeName)) root.quaternion.copy(rotation(part, dialect));
    else if (part.nodeName === 'scale') root.scale.copy(transformScale(part, dialect));
  }
  const axis = attr(node, 'upAxis', 'y').toLowerCase(); check(['x', 'y', 'z'].includes(axis), 'Unknown up axis');
  const units = number(node, 'unitsPerMeter', 0); check(units >= 0, 'unitsPerMeter cannot be negative');
  const conversionUnits = units || 1, scale = 1 / conversionUnits;
  check(!context.convertCoordinates || (Number.isFinite(Math.fround(scale)) && Math.fround(scale) > 0), 'Unit conversion scale is outside finite positive Float32 range', 'E_RANGE');
  const holder = { userData: {} }; objectData(node, holder, context);
  for (const kind of ['query', 'visibility']) for (const block of children(node, `${kind}Flags`)) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    for (const entry of children(block)) {
      unsupportedAttributes(entry, ['name', 'bit'], context.diagnostics, context.strict);
      unsupported(entry, [], context.diagnostics, context.strict);
    }
  }
  const aliases = readFlagAliases(node, context);
  return { axis, units, conversionUnits, root, manager, aliases, spatialDeclarations };
}

/**
 * Decode one ordinary node/modelInstance or registered synthetic model root.
 * Resolve the file reference using the later reader's nonempty modelFile
 * precedence and modelName fallback. A modelInstance requires a reference.
 * The reference, visibility/isTarget, selected TRS and data validate without
 * a mesh/model resolver. Synthetic roots keep their existing
 * model-metadata attribute exemption; ordinary XML cannot claim that identity.
 * Node visibility is a movable/tree rule, not Group.visible. Targets are decoded
 * separately and bind only after the graph exists.
 * @param {Element} source - Source node, never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {{holder: THREE.Group, visibility: string, modelFile: string, modelRoot: boolean, isTarget: boolean|undefined}}
 * Owned CPU holder/data and source visibility/target values.
 * @throws {OgreMaxError} For required references, grammar/TRS/data or flags.
 * @see https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp
 * @internal
 */
export function readNodeValues(source, context) {
  const modelFile = attr(source, 'modelFile') || attr(source, 'modelName');
  check(source.nodeName !== 'modelInstance' || modelFile.length > 0, 'Missing modelFile or modelName', 'E_XML');
  const modelRoot = wrappedModelRoots.has(source);
  if (!modelRoot) unsupportedAttributes(source, ['name', 'id', 'isTarget', 'modelFile', 'modelName', 'visibility'], context.diagnostics, context.strict);
  unsupported(source, nodeContent, context.diagnostics, context.strict); transformGrammar(source, context);
  const isTarget = modelRoot ? undefined : bool(source, 'isTarget', true, context);
  const holder = transform(source, new THREE.Group(), context.sceneDialect || 'ogremax');
  const visibility = attr(source, 'visibility', '').toLowerCase();
  check(['', 'default', 'visible', 'hidden', 'treevisible', 'treehidden', 'true', 'false'].includes(visibility), 'Unknown node visibility');
  objectData(source, holder, context);
  return { holder, visibility, modelFile, modelRoot, isTarget };
}

/**
 * Preflight the recognized structural graph before targets/archives/dependencies.
 * Root fields, all nodes containers and recursive node/modelInstance owners use
 * the same CPU decoders as construction. Prototype/opaque/application-data/bone/
 * manager trees do not acquire node effects. Nonempty explicit node names cannot
 * collide within this source graph, including the Terrain manager's fixed node
 * name when a world geometry file is present. Target syntax and vectors validate
 * here. References and world-space transforms bind to the assembled graph.
 * @param {Element} root - Scene or synthetic model scene, never mutated.
 * @param {object} context - Conversion/dialect/diagnostic policy.
 * @returns {{root: ReturnType<readSceneValues>, nodes: WeakMap<Element, object>, targets: WeakMap<Element, object>}}
 * Owned root/node/target values by source identity, not a cross-call DOM cache.
 * @throws {OgreMaxError} Shared errors or duplicate source node names.
 * @internal
 */
export function validateSceneStructure(root, context) {
  const values = readSceneValues(root, context), nodes = new WeakMap(), targets = new WeakMap(), stack = [root], names = new Set();
  if (values.manager.requested === terrainSceneManagerName && children(root, 'terrain').some(terrain => attr(terrain, 'dataFile'))) {
    names.add('Terrain');
  }
  while (stack.length) {
    const owner = stack.pop();
    if (['node', 'modelInstance'].includes(owner.nodeName)) {
      const description = readNodeValues(owner, context); nodes.set(owner, description);
      const name = attr(owner, 'name');
      if (name && !description.modelRoot) { check(!names.has(name), `Duplicate scene node name ${name}`); names.add(name); }
      for (const target of children(owner).filter(node => ['lookTarget', 'trackTarget'].includes(node.nodeName))) targets.set(target, readTargetValues(target, context));
    }
    stack.push(...children(owner).filter(node => edges[owner.nodeName]?.includes(node.nodeName)).reverse());
  }
  return { root: values, nodes, targets };
}
