import * as THREE from 'three';
import { assertResourceAlive, withResourceLifecycle, bindResourceLifecycle } from './resource-lifecycle.js';
import { disposeSceneRenderer } from './scene-renderer.js';
import { disposeTargetLinks } from './target-lifecycle.js';
import { disposeSpatialScene } from './spatial-index.js';
import { bspSceneManagerName, createSceneManager } from './scene-manager.js';
import { rememberSceneLight } from './load-options.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { attr, bool, check, child, children, cloneXMLData, color, integer, number, required, rotation, transform, unsupported, unsupportedAttributes, vector } from './xml.js';
import { nodeAnimation } from './scene-animations.js';
import { billboards, updateBillboardBounds, updateBillboardSort } from './billboards.js';
import { updateOgreTransparency } from './extremes.js';
import { fog, applyFog } from './fog.js';
import { syncMaterialPasses } from './material-passes.js';
import { sky, skyDefinitions } from './sky.js';
import { usesSkyNodes } from './sky-orientation.js';
import { objectData } from './object-data.js';
import { readMovableMask, renderFlags } from './render-flags.js';
import { coordinateFrame, OgrePerspectiveCamera, OgreOrthographicCamera, ogreWorldOrientation, ogreWorldPosition, ogreFixedYawOrientation } from './camera.js';
import { OgreSceneNode } from './ogre-node.js';
import { ogreDirectionRotation } from './direction-rotation.js';
import { shadows } from './shadows.js';
import { terrainGroup, readTerrainPageValues } from './terrain.js';
import { bindTerrainWorldQueries } from './terrain-world-query.js';
import { assertManagerView } from './manager-view.js';
import { bindBspWorld } from './bsp-world.js';
import { validateExternalXML, readParticleValues, applyExternalValues } from './external-xml.js';
import { updateOgreTerrain, bindTerrainRuntime } from './terrain-runtime.js';
import { bufferPolicies, applyBufferPolicies } from './buffer-usage.js';
import { externalItems } from './external-items.js';
import { validatePlaneXML } from './plane-xml.js';
import { validateEntityDescription, validateBatchEntityDescription } from './entity-description.js';
import { validateCameraXML } from './camera-xml.js';
import { validateEnvironments, validateEnvironmentXML } from './environment-xml.js';
import { validateLightXML, validateLights } from './light-xml.js';
import { validateDrawables, drawableContext } from './drawable-xml.js';
import { validateCameras } from './camera-preflight.js';
import { validateEntities } from './entity-preflight.js';
import { attachmentPoses, sceneAttachmentSource } from './scene-attachments.js';
import { readSceneAuxiliary } from './scene-auxiliary.js';
import { readNodeAnimations, validateNodeAnimations } from './node-animation-xml.js';
import { wrappedModelRoots, validateSceneStructure, readNodeValues } from './scene-structure.js';
import { readTargetValues } from './target-values.js';
import { registerTargetLinks, applyTargetLinks, withTargetRollback } from './target-lifecycle.js';
import { nameMovable, findOgreObject, isModelChild } from './object-names.js';
import { withBackgroundAlpha } from './scene-background.js';
import { rememberModelName, rememberModelAnimations } from './model-namespace.js';
import { recordSceneAnimation, recordSceneModel } from './animation-library.js';
import { rememberNodeInitialState } from './node-initial-state.js';
import { OgreDirectionalLight, OgreSpotLight, legacyLightTypes } from './target-light.js';
import { readLightValues } from './light-values.js';
export { billboards };

/** XML movable identities survive model adoption without relying on editable userData. @internal */
const movables = new WeakSet();

/**
 * Apply OgreMax SetNodeVisibility at source scene-node boundaries. A local
 * setter touches only attached movables. A cascade also reaches child nodes,
 * setting the bridge's descendant group flags only in scoped mode. Neither
 * operation descends through a movable into bones, template graphs, native
 * drawable parts, pass layers, LOD levels or camera/light helpers.
 *
 * The scene reader creates an anonymous child node for a referenced model.
 * Its children are flattened onto the host during Three.js adoption, so
 * exclude those direct imports from local scene setters. The model reader
 * reuses its own node for nested references and applies its local setter last.
 * @param {THREE.Object3D} owner - Source scene node or model root.
 * @param {string} visibility - Validated lower-case source mode.
 * @param {boolean} movableOnly - Keep node groups traversable for source RTT setters.
 * @returns {void}
 * @see https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSceneNode.cpp
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp
 * @internal
 */
function setNodeVisibility(owner, visibility, movableOnly) {
  if (!['visible', 'hidden', 'treevisible', 'treehidden'].includes(visibility)) return;
  const visible = visibility.endsWith('visible'), cascade = visibility.startsWith('tree');
  const pending = [owner];
  while (pending.length) {
    for (const child of pending.pop().children) {
      if (!cascade && isModelChild(owner, child)) continue;
      if (movables.has(child)) child.visible = visible;
      else if (cascade && child instanceof OgreSceneNode) {
        if (!movableOnly) child.visible = visible;
        pending.push(child);
      }
    }
  }
}

/**
 * Wrap an OgreMax model root as a scene node without mutating the source document.
 * Models use the same node/object XML vocabulary as scenes.
 * @param {Element} node - model root.
 * @returns {Element} Detached scene element owning a copied model node.
 */
export function modelScene(node) {
  const document = node.ownerDocument;
  const result = document.createElement('scene'), nodes = document.createElement('nodes'), model = document.createElement('node');
  for (const attribute of Array.from(node.attributes)) model.setAttribute(attribute.name, attribute.value);
  for (const content of Array.from(node.childNodes)) model.appendChild(content.cloneNode(true));
  wrappedModelRoots.add(model);
  nodes.appendChild(model); result.appendChild(nodes);
  return result;
}

/**
 * Build scene objects and placeholders for entities awaiting external meshes.
 * Source metadata is preserved. Optional coordinate conversion resides on a parent group.
 * Environment grammar/scalars validate before scene allocation; public loaders
 * run that preflight before render targets, resource mounting and dependencies.
 * Only the first environment contributes effects, matching the source reader;
 * later ignored blocks remain typo/numeric/application-data validated.
 * Entity descriptions preflight as a family before population; public loaders
 * run this CPU stage before RTT/archive/material/dependency effects. Policies
 * reuse source identities, including partitioned attachment snapshots, while
 * actual holder application data is independently decoded. Selected temporary
 * geometry-manager entities use the reduced source decoder, not ordinary flags.
 * Node animations share a CPU description stage before public resource effects,
 * preserving scene XML block order versus model final-vector/parent-first rules.
 * Scene/root/node/target descriptions likewise preflight selected TRS, data,
 * visibility, aliases, explicit source-name collisions and binding input before
 * public resource effects. Only graph name resolution and world math remain
 * deferred. Optional unit conversion rejects a nonpositive/nonfinite Float32
 * scale; that local portability guard is not an OGRE numeric restriction.
 * Dynamic tracking is updated through scene.userData.updateOgre().
 * OgreMax target position, offset and local-direction children follow XML
 * last-write order; the DotScene dialect retains first-child selection.
 * Explicit static/instanced manager collections and their entity lists follow
 * OgreMax's last-block selection. All blocks are still spelling-validated,
 * including those ignored by the reader, so human errors are diagnosed.
 * Scene attributes accept the union of the pinned OgreMax and DotScene root
 * vocabularies; unknown root and nodes-container fields are diagnosed before
 * omitted values can silently select defaults.
 * Animation creation uses this document's scene/model source marker: OgreMax
 * scenes append repeated same-name tracks and retain first parameters; models
 * retain their first same-name declaration. Ignored model keys still validate.
 * Scene-manager categories and exact named factories resolve before construction.
 * Backed categories/named Octree provide native query indexing; an unregistered
 * request diagnoses or rejects strictly instead of silently claiming that plugin.
 * OgreMax processes repeated `nodes` blocks in XML order, so root transforms
 * use the last value of each field and every contained node is loaded. The
 * DotScene DTD permits only one `nodes` block.
 * `unitsPerMeter` preserves OgreMax's zero value for an unspecified unit;
 * optional coordinate conversion uses a neutral scale of one in that case.
 * An explicit `modelInstance` requires a nonempty `modelFile` or legacy
 * `modelName`. Ordinary nodes may omit both and remain local scene nodes.
 * Real `node` and `modelInstance` attributes are checked against the DotScene
 * node fields and the OgreMax model reference and visibility extensions. The
 * synthetic model-root wrapper is exempt because it carries model metadata.
 * Target binding records transplant with reused model roots and retained root
 * references. One-shot looks apply before effective tracking; repeated tracks
 * keep only their final setter on each object. Failed finalization retains old
 * bindings/callbacks; failed frame updates restore owned target orientations.
 * Real node `isTarget` is available as a typed `userData.ogreIsTarget` flag;
 * no undocumented target-selection behavior is inferred from it.
 * @param {Element} node - Scene root.
 * @param {object} context - Conversion policy and material resolver.
 * @param {WeakMap<Element, object[]>} [environmentPrevalidated] - OgreMax sky animation descriptions checked before I/O.
 * @param {WeakSet<Element>} [lightsPrevalidated] - Loader-preflighted light identities; new attachments still validate.
 * @param {WeakSet<Element>} [drawablesPrevalidated] - Loader-preflighted plane/billboard identities; deferred definitions still validate.
 * @param {WeakSet<Element>} [camerasPrevalidated] - Loader-preflighted camera identities; deferred definitions still validate.
 * @param {WeakMap<Element, object>} [entitiesPrevalidated] - Entity policies validated before external effects; deferred identities still decode.
 * @param {WeakMap<Element, object[]>} [animationsPrevalidated] - CPU node descriptions; model vector replacement is selected before clip allocation.
 * @param {object} [structurePrevalidated] - Owned CPU root/node/target descriptions validated before external effects.
 * @param {WeakMap<Element, object>} [externalPrevalidated] - Owned terrain/particle CPU descriptions.
 * @param {object} [auxiliaryPrevalidated] - Owned root location/external-item/manager CPU descriptions.
 * @returns {{root: THREE.Scene, sourceFrame: THREE.Object3D, entities: object[], models: object[], externalObjects: object[], externalItems: object[], batches: object[], populate: function(Element,THREE.Object3D):void, populateMovables: function(Element[],THREE.Object3D):void, finalize: function():void}}
 * Scene graph, source coordinate frame, deferred XML/external/batch queues,
 * attachment population and finalization hooks.
 * @throws {OgreMaxError} For invalid axes, units, targets or unsupported strict conversion.
 */
export function scene(node, context, environmentPrevalidated, lightsPrevalidated, drawablesPrevalidated, camerasPrevalidated, entitiesPrevalidated, animationsPrevalidated, structurePrevalidated, externalPrevalidated, auxiliaryPrevalidated) {
  const checkedEnvironment = environmentPrevalidated || validateEnvironments(node, context);
  const dialect = context.sceneDialect || 'ogremax';
  const structure = structurePrevalidated || validateSceneStructure(node, context);
  const nodeCollections = children(node, 'nodes');
  const cameraReader = nodeCollections.some(collection => children(collection).some(source => wrappedModelRoots.has(source))) ? 'model' : 'scene';
  const checkedLights = lightsPrevalidated || validateLights(node, context, cameraReader);
  const checkedDrawables = drawablesPrevalidated || validateDrawables(node, context);
  const checkedCameras = camerasPrevalidated || validateCameras(node, context, cameraReader);
  const checkedEntities = entitiesPrevalidated || validateEntities(node, context, cameraReader === 'model');
  const checkedAnimations = animationsPrevalidated || validateNodeAnimations(node, context, cameraReader);
  const checkedExternals = externalPrevalidated || validateExternalXML(node, context);
  const auxiliary = auxiliaryPrevalidated || readSceneAuxiliary(node, context);
  const result = cameraReader === 'model' ? new THREE.Scene() : createSceneManager(structure.root.manager, context);
  bindResourceLifecycle(result, context, false);
  for (const resource of [result.background, result.environment, result.overrideMaterial]) {
    if (resource?.isTexture || resource?.isMaterial) context.allocated?.add(resource);
  }
  const managerBeforeRender = result.onBeforeRender;
  // Scene.onBeforeRender runs after world-matrix updates but before Three.js
  // collects/sorts render items. It also sees sets moved in from XML models.
  result.onBeforeRender = (renderer, renderedScene, camera) => {
    assertResourceAlive(result);
    assertManagerView(result);
    managerBeforeRender.call(result, renderer, renderedScene, camera);
    result.traverse(object => {
      if (object.userData.ogreBillboardSort) updateBillboardSort(object, camera);
      if (object.userData.ogreBillboardQueryDimensions) updateBillboardBounds(object, camera);
    });
    if (camera?.isCamera) {
      updateOgreTerrain(result, camera, renderer);
      updateOgreTransparency(result, camera);
    } else syncMaterialPasses(result);
  };
  const ownedBeforeRender = result.onBeforeRender;
  context.onDispose?.(() => {
    disposeSceneRenderer(result);
    disposeTargetLinks(result); disposeSpatialScene(result);
    if (result.onBeforeRender === ownedBeforeRender) result.onBeforeRender = managerBeforeRender;
  });
  objectData(node, result, { strict: context.strict, sceneDialect: dialect, diagnostics: [] });
  bindTerrainRuntime(result, context);
  Object.assign(result.userData, structure.root.aliases);
  const root = new OgreSceneNode();
  root.position.copy(structure.root.root.position); root.quaternion.copy(structure.root.root.quaternion); root.scale.copy(structure.root.root.scale);
  root.name = 'nodes';
  result.add(root);
  const { axis, units, conversionUnits, spatialDeclarations } = structure.root;
  if (spatialDeclarations.length) result.userData.ogreSpatialDeclarations = cloneXMLData(spatialDeclarations);
  result.up.set(+(axis === 'x'), +(axis === 'y'), +(axis === 'z'));
  result.userData.ogreUnitsPerMeter = units;
  result.userData.ogreUnitConversion = context.convertCoordinates ? conversionUnits : 1;
  let sourceFrame = result;
  if (context.convertCoordinates) {
    const conversion = new THREE.Group();
    conversion.name = 'ogreCoordinates';
    conversion.quaternion.setFromUnitVectors(result.up, new THREE.Vector3(0, 1, 0));
    conversion.scale.setScalar(1 / conversionUnits);
    conversion.userData.ogreUnitScale = 1 / conversionUnits;
    result.add(conversion);
    conversion.add(root);
    sourceFrame = conversion;
    result.up.set(0, 1, 0);
  }
  const entities = [];
  const models = [];
  const externalObjects = [];
  const targetLinks = [];
  const movableNames = new Set();
  registerTargetLinks(result, targetLinks);
  /**
   * Name and attach one logical source movable, separate from node namespaces.
   * Scene-reader nonempty names must be unique across its created movables.
   * Model parameter names are retained privately for the one outer instance
   * namespace pass. Public model assembly checks cross-resource namespaces
   * before target binding; this construction helper does not preflight I/O.
   * @param {Element} source - Movable declaration, unchanged.
   * @param {THREE.Object3D} object - Native movable or logical resource holder.
   * @param {THREE.Object3D} parent - XML node/bone owner.
   * @returns {void}
   * @throws {OgreMaxError} For duplicate effective scene movable names.
   */
  function attachMovable(source, object, parent) {
    if (cameraReader === 'scene' && object.isLight) rememberSceneLight(result);
    nameMovable(source, object, parent, cameraReader, dialect);
    movables.add(object);
    if (cameraReader === 'model') rememberModelName(source, object);
    if (cameraReader === 'scene' && object.name) {
      check(!movableNames.has(object.name), `Duplicate movable name ${object.name}`);
      movableNames.add(object.name);
    }
    parent.add(object);
  }
  const visibilityRules = [];
  const dotInitialNodes = new WeakSet();
  const batches = [];
  const itemEntries = externalItems(node, sourceFrame, result, context, auxiliary.externalItems);
  result.userData.ogreExternalUserData = auxiliary.externalUserData;
  /**
   * Create and populate a recursive scene node.
   * @param {Element} source - Source node.
   * @param {THREE.Object3D} parent - Destination parent.
   * @param {object} [staged] - Grouped page description already decoded with its owner.
   * @returns {THREE.Group}
   */
  function visit(source, parent) {
    const description = structure.nodes.get(source) || readNodeValues(source, context);
    structure.nodes.set(source, description);
    for (const target of children(source).filter(part => ['lookTarget', 'trackTarget'].includes(part.nodeName))) {
      if (!structure.targets.has(target)) structure.targets.set(target, readTargetValues(target, context));
    }
    const { modelFile, modelRoot, isTarget, visibility } = description;
    const object = new OgreSceneNode();
    object.position.copy(description.holder.position); object.quaternion.copy(description.holder.quaternion); object.scale.copy(description.holder.scale);
    object.name = attr(source, 'name');
    if (cameraReader === 'model') rememberModelName(source, object);
    // OgreMax SetNodeVisibility toggles attached movables, not the SceneNode
    // itself. Its parser treats "true"/"false" as the default/no-op mode;
    // setting this Group invisible would incorrectly cull nested child nodes.
    objectData(source, object, { strict: context.strict, diagnostics: [] });
    if (!modelRoot) object.userData.ogreIsTarget = isTarget;
    parent.add(object);
    if (modelFile) {
      const entry = { modelFile, parent: object }; models.push(entry);
      if (cameraReader === 'scene') recordSceneModel(result, entry);
    }
    contents(source, object);
    if (cameraReader === 'model' || dialect === 'ogremax') rememberNodeInitialState(object,
      cameraReader === 'model' ? checkedAnimations.get(source).length > 0 : children(source, 'animations').length > 0);
    visibilityRules.push({ object, visibility });
    return object;
  }
  /**
   * Populate a node or bone attachment. Newly encountered entities are appended to
   * the same queue, so nested attachments participate in asynchronous dependency loading.
   * @param {Element} source - Node or boneAttachment element.
   * @param {THREE.Object3D} parent - Already transformed destination parent.
   * @returns {void}
   * @throws {OgreMaxError} For invalid child data or unsupported strict content.
   */
  function contents(source, parent) {
    if (!structure.nodes.has(source)) unsupported(source, ['node', 'modelInstance', 'entity', 'particleSystem', 'light', 'camera', 'plane', 'billboardSet', 'position', 'rotation', 'scale', 'userData', 'userDataReference', 'noteTracks', 'customParameters', 'animations', 'lookTarget', 'trackTarget'], context.diagnostics, context.strict);
    const animations = checkedAnimations.get(source) || readNodeAnimations(source, context, cameraReader);
    if (source) checkedAnimations.set(source, animations);
    if (cameraReader === 'model') rememberModelAnimations(parent, animations);
    // Model CreateNode installs the final parent vector before child creation;
    // scene LoadNode instead processes each animation block at its XML position.
    if (cameraReader === 'model') for (const animation of animations) nodeAnimation(result, undefined, parent, dialect, cameraReader, animation);
    populateMovables(children(source), parent, animations);
  }
  /**
   * Instantiate already selected children without rescanning an attachment.
   * @param {Element[]} nodes - Original children in source order.
   * @param {THREE.Object3D} parent - Transformed node or bone anchor.
   * @param {object[]} [animations] - Node animations, absent for attachments.
   * @returns {void}
   * @internal
   */
  function populateMovables(nodes, parent, animations = []) {
    for (const n of nodes) {
      switch (n.nodeName) {
        case 'node': visit(n, parent); break;
        case 'modelInstance': visit(n, parent); break;
        case 'particleSystem': external(n, parent); break;
        case 'entity': {
          const batchMember = ['staticGeometry', 'instancedGeometry'].includes(parent.userData.ogre?.tag);
          const original = sceneAttachmentSource(n);
          const entityContext = drawableContext(context, checkedEntities, original);
          const description = checkedEntities.get(original) || (batchMember ? validateBatchEntityDescription(n, entityContext) : validateEntityDescription(n, entityContext));
          const holder = transform(n, new THREE.Group(), dialect);
          holder.name = attr(n, 'name');
          holder.visible = batchMember ? true : bool(n, 'visible', true, context);
          // Both cached and newly deferred descriptions already checked data.
          // Decode onto the real holder, preserving strictness without emitting
          // duplicate diagnostics or sharing its preflight holder's mutable data.
          objectData(n, holder, { strict: context.strict, diagnostics: [] });
          if (batchMember) holder.userData.ogreBatchMember = true;
          if (description.skeletonBlendMode !== undefined) holder.userData.ogreSkeletonBlendMode = description.skeletonBlendMode;
          // OGRE applies renderingDistance once to the Entity's mesh radius,
          // not separately to every SubEntity. Static/instanced manager entries
          // are temporary entities; their ordinary movable flags are not read.
          holder.userData.ogreEntityDistance = batchMember ? 0 : number(n, 'renderingDistance');
          holder.userData.ogreQueryFlags = (batchMember ? undefined : readMovableMask(n, 'queryFlags', context)) ?? 0xffffffff;
          check(holder.userData.ogreEntityDistance >= 0, 'Negative rendering distance');
          attachMovable(n, holder, parent);
          entities.push({ node: n, parent: holder, batchMember,
            attachments: batchMember ? [] : description.attachments ?? attachmentPoses(n, dialect, cameraReader === 'model'),
            bufferPolicies: description.bufferPolicies,
            skeletonBlendMode: description.skeletonBlendMode,
            overrides: description.overrides, manualOverrides: description.manualOverrides });
          break;
        }
        case 'light': attachMovable(n, light(n, context, checkedLights.has(n), cameraReader), parent); break;
        case 'camera': addCamera(n, parent); break;
        case 'plane': attachMovable(n, plane(n, context, drawableContext(context, checkedDrawables, n)), parent); break;
        case 'billboardSet': attachMovable(n, billboards(n, context, drawableContext(context, checkedDrawables, n)), parent); break;
        case 'lookTarget':
        case 'trackTarget': targetLinks.push({ node: n, object: parent }); break;
        case 'animations':
          if (cameraReader === 'scene') for (const animation of animations.filter(value => value.source.parentNode === n)) {
            recordSceneAnimation(result, parent, animation, dialect);
            nodeAnimation(result, undefined, parent, dialect, cameraReader, animation);
          }
          break;
      }
    }
  }
  /**
   * Register an external-resource holder without executing adapters during sync parse.
   * Particle XML flags are validated here; their drawable effects are installed
   * after the non-XML template adapter returns its graph.
   * Legacy terrain uses its last explicit rotation. OgreMax 2.x terrain uses
   * the scene up axis, and group pages use their independent grid placement.
   * @param {Element} source - terrain or particleSystem descriptor.
   * @param {THREE.Object3D} parent - Destination parent.
   * @returns {THREE.Object3D} Deferred external-resource holder.
   */
  function external(source, parent, staged) {
    const description = staged ?? checkedExternals.get(source) ?? (source.nodeName === 'terrain'
      ? readTerrainPageValues(source, context, Boolean(parent.userData.ogreTerrain)) : readParticleValues(source, context));
    const holder = new THREE.Group();
    applyExternalValues(description, holder);
    if (source.nodeName === 'particleSystem') attachMovable(source, holder, parent);
    else parent.add(holder);
    // OgreMax's standalone terrain with no dataFile does not call
    // setWorldGeometry, so there is no binary resource to adapt.
    if (source.nodeName !== 'terrain' || description.grouped || description.reference) externalObjects.push({ node: source, parent: holder, description });
    return holder;
  }
  /**
   * Attach a camera and defer its XML look/track targets until all nodes exist.
   * The shared target resolver handles world/parent/local coordinates and updates.
   * @param {Element} source - Camera XML, including optional target children.
   * @param {THREE.Object3D} parent - Scene or model attachment parent.
   * @returns {void}
   */
  function addCamera(source, parent) {
    const object = camera(source, dialect, drawableContext(context, checkedCameras, source), cameraReader);
    attachMovable(source, object, parent);
    for (const target of children(source)) {
      if (['lookTarget', 'trackTarget'].includes(target.nodeName)) targetLinks.push({ node: target, object });
    }
  }
  const world = checkedExternals.get(node);
  const bsp = world?.manager === bspSceneManagerName;
  environment(child(node, 'environment'), result, context, context.convertCoordinates ? conversionUnits : 1, checkedEnvironment, sourceFrame);
  for (const part of children(node)) {
    if (part.nodeName === 'nodes') {
      for (const n of children(part)) if (['node', 'modelInstance'].includes(n.nodeName)) visit(n, root);
    } else if (bsp && dialect === 'ogremax' && part.nodeName === 'terrain') {
      // The source setter also orients an already registered user node named
      // Terrain, even for an empty file. BSP itself creates no such node.
      const owner = findOgreObject(root, 'Terrain', 'node', false);
      if (owner) {
        owner.quaternion.identity();
        if (axis !== 'y') owner.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      }
    }
  }
  // OgreMax's null MovableObjectOwner leaves root lights/cameras unattached:
  // their source coordinates do not inherit nodes-container TRS. DotScene
  // also leaves root lights unattached, but creates an identity child of its
  // attach node for root/environment cameras. Source-level adapter items use
  // the same conversion-only frame, not the nodes root's unrelated setters.
  for (const n of children(node, 'light')) attachMovable(n, light(n, context, checkedLights.has(n), cameraReader), sourceFrame);
  for (const n of children(node, 'camera')) addCamera(n, dialect === 'dotscene' ? root : sourceFrame);
  for (const n of children(child(node, 'environment'), 'camera')) addCamera(n, dialect === 'dotscene' ? root : sourceFrame);
  // World geometry belongs to the scene manager. The DotScene TerrainGroup
  // likewise starts at world origin, even when it is recorded on the attach node.
  if (world) {
    const { steps, placement, manager } = world;
    if (placement) {
      const holder = bsp ? new THREE.Group() : new OgreSceneNode();
      applyExternalValues(placement, holder);
      sourceFrame.add(holder);
      if (bsp) bindBspWorld(result, holder);
      else {
        holder.userData.ogreTerrainWorldNode = true;
        bindTerrainWorldQueries(result, holder);
      }
      for (const [index, step] of steps.entries()) {
        externalObjects.push({ ...step, parent: holder, worldManager: manager, superseded: index < steps.length - 1 });
      }
    }
  } else for (const n of children(node, 'terrain')) external(n, sourceFrame);
  for (const n of children(node, 'terrainGroup')) terrainGroup(n, sourceFrame, external, context, checkedExternals.get(n));
  for (const { source, holder } of auxiliary.managers) {
    root.add(holder);
    contents(children(source, 'entities').at(-1), holder);
    batches.push({ node: source, parent: holder });
  }
  /**
   * Check that a target path can be composed directly in source space.
   * Manual matrices and external targets require the output-space fallback.
   * @param {THREE.Object3D} object - Controlled movable or referenced node.
   * @param {THREE.Object3D} frame - Active source conversion ancestor.
   * @returns {boolean} Whether all intervening local poses are available.
   */
  function inSourceFrame(object, frame) {
    for (let part = object; part; part = part.parent) {
      if (part === frame) return true;
      if (!part.matrixAutoUpdate) return false;
    }
    return false;
  }
  const updates = [];
  /**
   * Resolve look/track references after graph construction, including attachments.
   * An explicit look position wins over nodeName; track offsets are expressed
   * in source world space for scene nodes and historical OGRE cameras.
   * Modern cameras follow the target's transformed local offset. World
   * points, offsets and camera fixed yaw use the active XML axis/unit frame.
   * OGRE cameras always look at world-space
   * positions with their native -Z; only scene nodes use relativeTo and
   * localDirection. Re-running replaces tracking callbacks instead of
   * accumulating duplicates; a failed rebind retains prior reference/callback
   * records. Repeated tracks retain their final setter. All one-shot looks
   * precede effective tracking; dependency template setters wait for final
   * reused-root assembly.
   * Node parent/local look positions define directions without inherited scale.
   * Nodes use OGRE's default non-fixed-yaw shortest arc from the current pose,
   * retaining roll, using current local Y for near-opposite aims, and leaving
   * orientation unchanged when the requested direction is zero. OgreMax cameras
   * use the fixed-world-Y source basis, retaining vertical nonunit quaternions
   * and coincident no-ops; DotScene retains native lookAt/up compatibility.
   * @param {boolean} [applyTargets=true] - Dependency models bind local names but defer setters until host assembly.
   * @returns {void}
   * @throws {OgreMaxError} For missing targets or invalid direction/coordinate space.
   */
  function finalize(applyTargets = true) {
    result.updateMatrixWorld(true);
    applyFog(result, context.allocated);
    for (const { object, visibility } of visibilityRules) {
      setNodeVisibility(object, visibility, dialect === 'ogremax' && (context.configuration?.renderTextureVisibility ?? 'scoped') !== 'scoped');
    }
    const previousUpdates = updates.slice();
    updates.length = 0;
    try {
      withTargetRollback(result, () => {
        for (const link of targetLinks) {
          const cameraTarget = link.object.isCamera;
          const { tracking, name, space, explicit, offset, localDirection } = structure.targets.get(link.node) || readTargetValues(link.node, cameraTarget ? { ...context, diagnostics: [] } : context, Boolean(cameraTarget));
          link.target = name ? findOgreObject(result, name, 'node', false, 'E_RANGE') : null;
          check(!name || link.target || explicit, `Unknown target ${name}`, 'E_RANGE');
          const update = () => {
            const target = link.target;
            // Work directly in source coordinates when possible. A round
            // trip through the axis quaternion turns an exactly vertical
            // aim into a tiny horizontal vector and changes fixed-yaw roll.
            const frame = coordinateFrame(link.object);
            const local = frame && dialect === 'ogremax' && inSourceFrame(link.object, frame)
              && (explicit || inSourceFrame(target, frame)) ? frame : null;
            const outside = local ? null : frame;
            const worldTrack = tracking && (!cameraTarget || link.object.userData.ogreUnscaledOffset === true);
            let position;
            if (explicit) {
              position = outside && (cameraTarget || space === 'world') ? ogreWorldPosition(outside, explicit) : explicit.clone();
            } else if (worldTrack) {
              const delta = outside ? offset.clone().multiplyScalar(outside.userData.ogreUnitScale)
                .applyQuaternion(ogreWorldOrientation(outside)) : offset;
              position = ogreWorldPosition(target, undefined, local).add(delta);
            } else position = ogreWorldPosition(target, offset, local);
            if (!cameraTarget) {
              // SceneNode::lookAt subtracts the origin in the requested space;
              // setDirection rotates into parent space without applying scale.
              const direction = position.clone();
              if (!explicit || space === 'world') {
                direction.sub(ogreWorldPosition(link.object, undefined, local)).applyQuaternion(ogreWorldOrientation(link.object.parent, local).invert());
              } else if (space === 'parent') direction.sub(link.object.position);
              else direction.applyQuaternion(link.object.quaternion);
              check(Number.isFinite(direction.lengthSq()), 'Target direction overflows');
              if (direction.lengthSq() === 0) return;
              direction.normalize();
              const currentDirection = localDirection.clone().applyQuaternion(link.object.quaternion);
              if (currentDirection.clone().add(direction).lengthSq() < 0.00005) {
                link.object.quaternion.multiply(new THREE.Quaternion(0, 1, 0, 0));
              } else {
                link.object.quaternion.premultiply(ogreDirectionRotation(currentDirection, direction));
              }
              return;
            }
            const worldPosition = ogreWorldPosition(link.object, undefined, local);
            let quaternion;
            if (dialect === 'ogremax') {
              const direction = position.clone().sub(worldPosition);
              check(Number.isFinite(direction.lengthSq()), 'Camera target direction overflows');
              if (direction.lengthSq() === 0) return;
              if (outside) {
                const axes = ogreWorldOrientation(outside);
                quaternion = ogreFixedYawOrientation(direction.applyQuaternion(axes.clone().invert())).premultiply(axes);
              } else quaternion = ogreFixedYawOrientation(direction);
            } else quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(worldPosition, position, link.object.up));
            quaternion.premultiply(ogreWorldOrientation(link.object.parent, local).invert());
            link.object.quaternion.copy(quaternion);
          };
          link.update = update;
          if (tracking) updates.push(() => { if (link.activeTracking) update(); });
        }
        applyTargetLinks(result, applyTargets);
      });
      // DotScene's initial pose is its loaded/aimed pose, not the pose at a
      // delayed manual controller installation. Rebinding cannot recapture it.
      if (dialect === 'dotscene' && applyTargets) for (const { object } of visibilityRules) {
        if (dotInitialNodes.has(object)) continue;
        rememberNodeInitialState(object, false); dotInitialNodes.add(object);
      }
    } catch (error) {
      updates.splice(0, updates.length, ...previousUpdates);
      throw error;
    }
  }
  if (!context.deferTargets) finalize();
  result.userData.updateOgre = (delta = 0) => {
    check(Number.isFinite(delta) && delta >= 0, 'Invalid update delta');
    withResourceLifecycle(result, () => withTargetRollback(result, () => { for (const update of updates) update(); }));
  };
  const ownedUpdate = result.userData.updateOgre;
  context.onDispose?.(() => { if (result.userData.updateOgre === ownedUpdate) delete result.userData.updateOgre; });
  return { root: result, sourceFrame, entities, models, externalObjects, externalItems: itemEntries, batches, populate: contents, populateMovables, finalize };
}

/**
 * Create a native point, directional, spot or rectangular light.
 * Spotlight angles are full cone angles in radians (default inner 30°, outer 40°).
 * The nonnegative falloff exponent defaults to 2; equal cones form a hard edge.
 * OGRE distance coefficients, spot exponents and the independent specular
 * colour (black by default) are retained for the owned lighting material layer.
 * Later exporter flags control diffuse, specular or ambient contribution.
 * A zero-width cone illuminates no receiver and never creates a shadow projection.
 * Sparse colour elements default their omitted RGB channels to zero, matching
 * OgreMax's published LoadColor reader; an absent diffuse element retains OGRE's
 * white light default. Both reader `quadric` and DotScene DTD `quadratic`
 * attenuation spellings are accepted; contradictory values are rejected.
 * OgreMax repeated colour blocks replace whole colours; repeated cone and
 * attenuation blocks update only explicitly supplied components in XML order.
 * Point/directional/spot normals retain raw magnitude in cloneable metadata
 * (ogrePointDirection for points, ogreLightDirection otherwise; default -Z).
 * Source XML rotations fold into the direction before it is stored. LiSPSM
 * uses the parent orientation independently of parent scale, subsequent
 * application edits to the light's quaternion and shadow-camera aim.
 * Zero, malformed and overflowing normals fail even if later overwritten.
 * Rectangular lights initialize Three.js's WebGL LTC uniforms once and use the
 * last XML normal as their local -Z facing direction; PBR materials are needed
 * for their native illumination, and shadow casting remains unsupported there.
 * @param {Element} node - Light definition.
 * @param {object} [context] - Scene diagnostics and strict XML validation policy.
 * @param {boolean} [prevalidated=false] - Light XML spelling/transforms/data already checked.
 * @param {'scene'|'model'} [sourceReader='scene'] - OgreMax models default to +Z and castShadows=false; explicit XML wins.
 * @returns {THREE.Light}
 * OgreMax power and the powerScale compatibility alias set native intensity.
 * Directional/spot targets update from the source direction through both native
 * matrix APIs, excluding inherited scale/light-local rotation. Extreme raw
 * normals normalize without overflow for native aiming, retaining magnitude
 * separately for source shadows. Clones own exactly one independent target.
 * Edit userData.ogreLightDirection for live source aiming, not target.position;
 * lightingMode='three' changes falloff, not XML coordinate interpretation.
 * @throws {OgreMaxError} For unknown types, contradictory powers, negative range
 * or power, nonpositive rectangle dimensions, invalid cone angles or a negative,
 * nonfinite or non-float32-representable spotlight exponent.
 */
export function light(node, context, prevalidated = false, sourceReader = 'scene') {
  if (!prevalidated) validateLightXML(node, context, sourceReader);
  const values = readLightValues(node, context?.sceneDialect, sourceReader, context);
  const { type, power, diffuse, specular, direction, attenuation, outer, inner, falloff } = values;
  const legacy = context?.configuration?.movablePositionMode === 'ogre1.8';
  const types = legacy ? legacyLightTypes : { point: THREE.PointLight, directional: OgreDirectionalLight, spot: OgreSpotLight, rect: THREE.RectAreaLight };
  const result = new types[type](new THREE.Color(...diffuse), power);
  if (type !== 'rect') {
    // OGRE Light owns a local direction independently of its shadow-camera
    // aim. Keep raw magnitude for source LiSPSM's alignment dot product and
    // a cloneable array for Three.js Object3D.copy/userData serialization.
    result.userData[type === 'point' ? 'ogrePointDirection' : 'ogreLightDirection'] = direction.toArray();
  }
  if (legacy) result.userData.ogreUnscaledOffset = true;
  result.userData.ogreSpecularColor = specular;
  result.name = attr(node, 'name');
  result.visible = bool(node, 'visible', true, context);
  result.castShadow = !(sourceReader === 'model' && context?.sceneDialect !== 'dotscene');
  transform(node, result, context?.sceneDialect);
  if (type === 'point' || type === 'spot' || values.hasDistance) result.distance = values.distance;
  result.userData.ogreAttenuation = attenuation;
  objectData(node, result);
  result.userData.ogreLightContributions = values.contributions;
  renderFlags(node, result, context);
  if (values.contributions.ambient || (type === 'spot' && outer === 0)) result.castShadow = false;
  if (type === 'spot') {
    result.angle = outer / 2;
    result.penumbra = outer > 0 ? 1 - inner / outer : 0;
    result.userData.ogreSpotFalloff = falloff;
  }
  if (type === 'rect') {
    result.width = values.width; result.height = values.height;
    if (values.areaDirection) result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), values.areaDirection);
    if (!THREE.UniformsLib.LTC_FLOAT_1) RectAreaLightUniformsLib.init();
  }
  if (result.target) {
    result.target.position.copy(direction);
    result.add(result.target);
  }
  return result;
}

/**
 * Build a perspective or orthographic camera with validated clipping.
 * fov uses radians. The later OgreMax orthographic window has independent
 * width and height in source units. Both type and projectionType are accepted
 * and conflicting values are errors.
 * A normal child supplies the local viewing direction (native camera axis -Z).
 * OgreMax scenes apply repeated rotation/normal children in XML order; the final
 * setter wins. Models store the final rotation and direction separately, then
 * apply only the final explicit direction after rotations during creation.
 * A zero OgreMax direction leaves the current orientation unchanged, as in
 * Camera::setDirection; DotScene retains its zero-direction validation error.
 * OgreMax directions use Math::lookRotation's fixed-Y basis rather than a
 * shortest-arc rotation. Exactly vertical directions preserve the source's
 * degenerate basis quaternion (X=0.5, W=sign(Y)/2), not a unit quarter-turn.
 * The camera class constructs its corresponding transposed source view.
 * DotScene retains shortest-arc compatibility.
 * Earlier values are still validated; absent model direction applies the source
 * CameraParameters -Z default after rotations. Explicit zero retains rotation. DotScene retains its
 * first-child compatibility path.
 * Repeated OgreMax clipping blocks likewise replace both near and far values;
 * omitted attributes in each block use the source defaults of 1 and 10000.
 * Camera visible/queryFlags/visibilityFlags describe the OGRE movable camera.
 * The viewport filter is independent. In particular visibilityFlags never changes
 * Three.js camera.layers, which controls what the camera can render.
 * Known camera/transform/clipping/target field names are checked before camera
 * construction. OgreMax target vectors are parsed even for replaced model
 * descriptions; actual reference resolution remains deferred. Application data
 * retains its separate validator. Legacy field extensions are documented.
 * Source fov radians remain in userData.ogreFovY for terrain LOD calculation,
 * including orthographic cameras whose Three.js projection has no fov field.
 * @param {Element} node - Camera definition.
 * @param {string} [dialect='ogremax'] - OgreMax reader defaults (90 degrees, 1.33)
 * or dotscene compatibility defaults (45 degrees, 1); the DotScene DTD leaves
 * these optional attributes unspecified. Explicit XML always takes precedence.
 * @param {object} [context] - Optional diagnostics and strict XML policy.
 * @param {'scene'|'model'} [sourceReader='scene'] - Source creation/setter order.
 * @returns {THREE.Camera}
 * @throws {OgreMaxError} For invalid projection, aspect ratio, clipping, target
 * vector numbers or strict unsupported camera fields.
 */
export function camera(node, dialect = 'ogremax', context, sourceReader = 'scene') {
  const values = readCameraValues(node, dialect, context, sourceReader);
  const { type, fov, aspect, width, height, near, far, holder } = values;
  const result = type === 'perspective'
    ? new OgrePerspectiveCamera(fov * 180 / Math.PI, aspect, near, far)
    : new OgreOrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, near, far);
  result.name = holder.name;
  result.userData = holder.userData;
  if (context?.configuration?.movablePositionMode === 'ogre1.8') result.userData.ogreUnscaledOffset = true;
  result.visible = holder.visible;
  result.position.copy(holder.position); result.quaternion.copy(holder.quaternion); result.scale.copy(holder.scale);
  return result;
}

/**
 * Decode camera projection, source-order orientation, flags and application data.
 * This is the single constructor-value reader used by conversion and public
 * preflight. A detached CPU Group owns its TRS/data; no camera, projection matrix,
 * geometry, material, target, archive or external resolver is constructed/called.
 * Source scene/model camera type comparisons are case-insensitive.
 * DotScene retains its existing selection/default rules.
 * Look/track references remain unresolved until graph finalization. The original
 * DOM and borrowed resources are never modified. Finite XML numbers do not
 * imply every combined projection/world/GPU operation is representable.
 * @param {Element} node - Immutable camera definition.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Numeric/selection dialect.
 * @param {object} [context] - Optional strict diagnostic policy.
 * @param {'scene'|'model'} [sourceReader='scene'] - Constructor/setter defaults.
 * @returns {{type: string, fov: number, aspect: number, width: number, height: number, near: number, far: number, holder: THREE.Group}}
 * Owned camera values, without a native Camera allocation.
 * @throws {OgreMaxError} Shared grammar, scalar, clipping, TRS, flag and data errors.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp
 * @internal
 */
export function readCameraValues(node, dialect = 'ogremax', context, sourceReader = 'scene') {
  check(['ogremax', 'dotscene'].includes(dialect), 'Unknown camera dialect');
  check(['scene', 'model'].includes(sourceReader), 'Unknown camera source reader');
  validateCameraXML(node, context, dialect);
  const normalizeType = value => dialect === 'ogremax' ? value.toLowerCase() : value;
  const legacyType = normalizeType(attr(node, 'type', 'perspective'));
  const type = normalizeType(attr(node, 'projectionType', legacyType));
  check(!node.hasAttribute('type') || legacyType === type, 'Conflicting camera projection attributes');
  check(['perspective', 'orthographic'].includes(type), 'Unknown camera projection');
  const clips = dialect === 'ogremax' ? children(node, 'clipping') : [child(node, 'clipping')].filter(Boolean);
  let near, far, sourceFar;
  for (const clip of clips.length ? clips : [null]) {
    near = number(clip, 'near', dialect === 'ogremax' ? (clip ? 1 : 100) : 0.1);
    sourceFar = number(clip, 'far', dialect === 'ogremax' ? (clip ? 10000 : 100000) : 1000);
    // OGRE orthographic far=0 uses q=-1e-5/near, qn=-1-1e-5,
    // equivalent to a finite far=near*(1+2/1e-5). Keep native raycasting valid.
    far = sourceFar === 0 ? (type === 'perspective' ? Infinity : near * 200001) : sourceFar;
    check(near >= 0 && far > near, 'Invalid camera clipping');
    check(type !== 'orthographic' || Number.isFinite(far), 'Orthographic far distance overflows');
    check(type !== 'perspective' || near > 0, 'Perspective near clipping must be positive');
  }
  const aspect = number(node, 'aspectRatio', dialect === 'ogremax' ? 1.33 : 1);
  check(aspect > 0, 'Invalid camera aspect ratio');
  const explicitWindow = dialect === 'ogremax' && (node.hasAttribute('orthoHeight') || (node.hasAttribute('projectionType') && !node.hasAttribute('type')));
  const width = number(node, 'orthoWidth', explicitWindow ? 50 : dialect === 'ogremax' ? 1000 * aspect : 2);
  const height = number(node, 'orthoHeight', explicitWindow ? 50 : width / aspect);
  check([width, height].every(value => value > 0 && Number.isFinite(Math.fround(value))), 'Invalid orthographic window');
  const fov = number(node, 'fov', dialect === 'ogremax' ? Math.PI / 2 : Math.PI / 4);
  check(fov > 0 && fov < Math.PI, 'Camera fov must be between zero and pi radians');
  const result = new THREE.Group();
  result.name = attr(node, 'name');
  objectData(node, result, context);
  result.userData.ogreFovY = fov;
  // Converter-owned query state cannot be replaced by a typed-property alias.
  result.userData.ogreQueryCameraFarZero = sourceFar === 0 ? far : null;
  result.visible = bool(node, 'visible', true, context);
  result.userData.ogreQueryFlags = readMovableMask(node, 'queryFlags', context) ?? 0xffffffff;
  result.userData.ogreVisibilityFlags = readMovableMask(node, 'visibilityFlags', context) ?? 0xffffffff;
  transform(node, result, dialect);
  const modelDirection = dialect === 'ogremax' && sourceReader === 'model' ? children(node, 'normal').at(-1) : null;
  const orientationSources = dialect === 'ogremax'
    ? sourceReader === 'model'
      ? [...children(node).filter(part => ['rotation', 'rotate'].includes(part.nodeName)), ...children(node, 'normal')]
      : children(node)
    : [child(node, 'normal')];
  for (const part of orientationSources) {
    if (part?.nodeName === 'rotation' || part?.nodeName === 'rotate') result.quaternion.copy(rotation(part, dialect));
    else if (part?.nodeName === 'normal') {
      const direction = vector(part);
      if (modelDirection && part !== modelDirection) continue;
      if (dialect === 'ogremax' && direction.equals(new THREE.Vector3())) continue;
      check(direction.lengthSq() > 0, 'Camera viewing direction must not be zero');
      result.quaternion.copy(dialect === 'ogremax' ? ogreFixedYawOrientation(direction)
        : new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction.normalize()));
    }
  }
  if (dialect === 'ogremax' && sourceReader === 'model' && !modelDirection) result.quaternion.identity();
  return { type, fov, aspect, width, height, near, far, holder: result };
}

/**
 * Create an indexed plane with source-space normal/distance and tiled UVs.
 * An explicit upVector defines normalized source Y; DotScene projects it onto
 * the plane instead. OgreMax can therefore retain a skew frame.
 * numTexCoordSets creates zero to eight independent UV streams. Disabling normals
 * removes the normal stream. movablePlane exposes a local-space THREE.Plane equation.
 * OgreMax reads repeated normal/upVector children in XML order; the final
 * value of each field controls the generated mesh, while every occurrence is
 * validated. DotScene keeps its first-child reader behavior.
 * OgreMax preserves raw normal coefficients for distance translation and the
 * movable-plane equation. Its explicit upVector is normalized but not projected
 * onto the plane; generated normals remain the normalized source normal even
 * for a skew basis. DotScene retains the earlier orthogonal/unit-distance path.
 * Omitted OgreMax upVector is source +Z, not an automatic orthogonal frame.
 * A normal parallel to that omitted default is invalid in OGRE; the historical
 * local automatic frame remains a compatibility extension, explicitly marked
 * by userData.ogrePlaneDefaultUpFallback. Explicit parallel up vectors reject.
 * The source generator permits at most 65536 vertices; excess is rejected before
 * geometry allocation. Dimensions, tiles, vectors and translation must fit float32.
 * @param {Element} node - Plane definition.
 * The CPU-only decoder is shared by construction and public no-I/O preflight;
 * it creates no geometry/materials and never consults a resource resolver.
 * @param {object} context - Buffer policy, dialect and diagnostics.
 * @returns {object} Owned scalars/vectors/basis/buffer policy and stream flags.
 * @throws {OgreMaxError} E_RANGE for excess tessellation/UV counts; E_FORMAT for
 * invalid dimensions, vectors, a degenerate basis or float32 overflow, and
 * E_UNSUPPORTED for strict field-name errors before allocation. Material
 * resolution may also fail; allocated geometry belongs to the resource transaction.
 */
export function readPlaneValues(node, context) {
  validatePlaneXML(node, context);
  const policies = bufferPolicies(node, context);
  const width = number(node, 'width', 10), height = number(node, 'height', 10);
  const xSegments = integer(node, 'xSegments', 1), ySegments = integer(node, 'ySegments', 1);
  check(width > 0 && height > 0 && xSegments > 0 && ySegments > 0, 'Plane dimensions and segment counts must be positive');
  check((xSegments + 1) * (ySegments + 1) <= 65536, 'Plane tessellation exceeds 65536 vertices', 'E_RANGE');
  check([width, height].every(value => Number.isFinite(Math.fround(value))), 'Plane dimensions overflow float32');
  const uTile = number(node, 'uTile', 1), vTile = number(node, 'vTile', 1);
  check([uTile, vTile].every(value => Number.isFinite(Math.fround(value))), 'Plane tiles overflow float32');
  const sets = integer(node, 'numTexCoordSets', 1);
  const generateNormals = bool(node, 'normals', true, context), movablePlane = bool(node, 'movablePlane', true, context);
  check(sets <= 8, 'At most eight plane UV sets are supported', 'E_RANGE');
  const ogreMax = context.sceneDialect !== 'dotscene';
  const normals = ogreMax ? children(node, 'normal') : [child(node, 'normal')];
  let normal = new THREE.Vector3();
  for (const source of normals) {
    normal = vector(source);
    check(normal.toArray().some(value => Math.fround(value) !== 0) && normal.toArray().every(value => Number.isFinite(Math.fround(value))), 'Invalid plane normal');
  }
  check(normal.lengthSq() > 0, 'Zero plane normal');
  const rawNormal = normal.clone();
  normal.normalize();
  const upNodes = ogreMax ? children(node, 'upVector') : [child(node, 'upVector')];
  let upNode;
  for (const source of upNodes) {
    if (!source) continue;
    const up = vector(source);
    check(up.toArray().some(value => Math.fround(value) !== 0) && up.toArray().every(value => Number.isFinite(Math.fround(value))), 'Invalid plane up vector');
    upNode = source;
  }
  const distance = number(node, 'distance');
  check(Number.isFinite(Math.fround(distance)), 'Plane distance overflows float32');
  const position = (ogreMax ? rawNormal : normal).clone().multiplyScalar(-distance);
  check(position.toArray().every(value => Number.isFinite(Math.fround(value))), 'Plane translation overflows float32');
  const up = upNode ? vector(upNode).normalize() : ogreMax ? new THREE.Vector3(0, 0, 1) : null;
  const right = up ? new THREE.Vector3().crossVectors(up, normal) : null;
  const defaultUpFallback = ogreMax && !upNode && right.lengthSq() === 0;
  if (up && !defaultUpFallback) {
    check(right.lengthSq() > 0, 'Plane up vector must not be zero or parallel to its normal');
    right.normalize();
    if (!ogreMax) up.crossVectors(normal, right).normalize();
  }
  return { width, height, xSegments, ySegments, uTile, vTile, sets, ogreMax,
    normal, rawNormal, distance, position, up, right, defaultUpFallback, policies, generateNormals, movablePlane };
}

/**
 * Construct a plane from the shared CPU-only source/default/basis decoder.
 * Resource-dependent material resolution occurs only after that decoder passes.
 * Source skew, raw-distance, UV and compatibility fallback contracts are
 * documented on readPlaneValues; allocated geometry belongs to the transaction.
 * @param {Element} node - Plane XML definition.
 * @param {object} context - Material resolver, allocations and diagnostics.
 * @param {object} [xmlContext=context] - Already checked XML diagnostic context only; resource diagnostics use the original context.
 * @returns {THREE.Mesh} Owned geometry with borrowed resolved material.
 * @throws {OgreMaxError} Invalid XML, combined Float32 vertices or resource errors.
 */
export function plane(node, context, xmlContext = context) {
  const { width, height, xSegments, ySegments, uTile, vTile, sets, ogreMax,
    normal, rawNormal, distance, position, up, right, defaultUpFallback, policies, generateNormals, movablePlane } = readPlaneValues(node, xmlContext);
  const g = new THREE.PlaneGeometry(width, height, xSegments, ySegments);
  context.allocated?.add(g);
  if (up && !defaultUpFallback) {
    g.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, normal));
  } else g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal));
  if (ogreMax) for (let i = 0; i < g.attributes.normal.count; i++) g.attributes.normal.setXYZ(i, normal.x, normal.y, normal.z);
  g.translate(position.x, position.y, position.z);
  check(Array.from(g.attributes.position.array).every(Number.isFinite), 'Plane vertex position overflows float32');
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uTile, 1 - uv.getY(i) * vTile);
  for (let i = 1; i < sets; i++) g.setAttribute(`uv${i}`, uv.clone());
  if (sets === 0) g.deleteAttribute('uv');
  if (!generateNormals) g.deleteAttribute('normal');
  applyBufferPolicies(g, policies);
  const result = new THREE.Mesh(g, context.material(attr(node, 'material')));
  if (defaultUpFallback) result.userData.ogrePlaneDefaultUpFallback = true;
  result.name = attr(node, 'name');
  result.visible = bool(node, 'visible', true, xmlContext);
  result.castShadow = bool(node, 'castShadows', true, xmlContext);
  result.receiveShadow = bool(node, 'receiveShadows', true, xmlContext);
  if (movablePlane) result.userData.ogrePlane = new THREE.Plane(ogreMax ? rawNormal : normal, distance);
  objectData(node, result, xmlContext);
  renderFlags(node, result, xmlContext);
  return result;
}


/**
 * Apply ambient lighting, background, exact OGRE fog and camera-relative skies.
 * Material fog hooks are installed by scene finalization after dependency resolution.
 * OgreMax applies repeated ambient/background/clipping children in XML order;
 * each clipping block resets both distances and the final far value scales fog.
 * OgreMax 2.x allocates one sky node per family. Repeated declarations replace
 * drawable geometry and add tracks to the same node once that family has been
 * enabled. The last setter records the initial pose. Sky tracks enter the
 * shared library before node/model creation, in source declaration order.
 * @param {Element|undefined} node - Environment definition.
 * @param {THREE.Scene} result - Destination scene.
 * @param {object} context - Material resolution, strictness and diagnostics.
 * @param {number} [unitsPerMeter=1] - Active source-to-output unit conversion.
 * @param {WeakMap<Element, object[]>} [prevalidated] - Source-keyed sky animation rows from CPU preflight.
 * @param {THREE.Object3D} [sourceFrame=result] - Conversion-only frame, independent of the scene nodes container.
 * @returns {void}
 * @throws {OgreMaxError} For invalid sky/fog values or unsupported strict features.
 */
export function environment(node, result, context, unitsPerMeter = 1, prevalidated, sourceFrame = result) {
  const skyAnimations = prevalidated || validateEnvironmentXML(node, context);
  const ogremax = context.sceneDialect !== 'dotscene';
  const sources = name => ogremax ? children(node, name) : [child(node, name)].filter(Boolean);
  let ambient, background;
  for (const source of sources('colourAmbient')) ambient = color(source, 0);
  for (const source of sources('colourBackground')) background = withBackgroundAlpha(color(source, 0), number(source, 'a', 1));
  if (ambient) result.add(new THREE.AmbientLight(ambient));
  if (background) result.background = background;
  let near = ogremax ? 0 : 1, far = 10000;
  for (const clipping of sources('clipping')) {
    near = number(clipping, 'near', 1); far = number(clipping, 'far', 10000);
    check(near >= 0 && (far === 0 || far > near), 'Invalid environment clipping');
  }
  result.userData.ogreEnvironmentClipping = { near, far };
  result.fog = fog(children(node, 'fog'), ogremax ? far : 1, unitsPerMeter, !ogremax);
  shadows(ogremax ? children(node, 'shadows') : child(node, 'shadows'), result, context, unitsPerMeter, 0, true);
  const skyNodes = usesSkyNodes(node, context.sceneDialect, context.ogreMaxVersion);
  const objects = new Map();
  for (const definition of skyDefinitions(node, skyNodes)) {
    const object = sky(definition, context, true, skyNodes);
    (skyNodes ? sourceFrame : result).add(object);
    objects.set(definition.nodeName, object);
  }
  if (!skyNodes) return;
  const created = new Set();
  for (const definition of children(node)) {
    const type = definition.nodeName, object = objects.get(type);
    if (!object) continue;
    if (bool(definition, 'enable', true, context)) created.add(type);
    if (!created.has(type)) continue;
    const animations = skyAnimations.get(definition);
    rememberNodeInitialState(object, Boolean(animations));
    for (const animation of animations ?? []) {
      recordSceneAnimation(result, object, animation, 'ogremax');
      nodeAnimation(result, undefined, object, 'ogremax', 'scene', animation);
    }
  }
}
