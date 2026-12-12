import { registerManagerView } from './manager-view.js';
import * as THREE from 'three';
import { OgreMaxError, attr, check, cloneXMLData, metadata } from './xml.js';
import { registerSpatialScene } from './spatial-index.js';
import { claimResourceGraph } from './resource-ownership.js';
import { registerTerrainWorldQueries } from './terrain-world-query.js';
import { registerBspWorld } from './bsp-world.js';

const categories = new Set(['generic', 'exteriorclose', 'exteriorfar', 'exteriorrealfar', 'interior']);
/** Exact factory name exported by OgreMax's Standard Terrain choice. @internal */
export const terrainSceneManagerName = 'TerrainSceneManager';
/** Exact OGRE factory name for Quake III BSP world geometry. @internal */
export const bspSceneManagerName = 'BspSceneManager';
const octreeManagers = new Set(['OctreeSceneManager', terrainSceneManagerName]);
const acceptedScenes = new WeakSet();
const preparedScenes = new WeakMap();

/**
 * Instantiate a resolved manager after CPU preflight, before RTT/resource work.
 * Consume this same scene during graph assembly rather than invoking its factory
 * twice. Initial factory background/environment/override resources are owned by
 * the operation so a subsequent dependency failure can release them.
 * @param {object} description - Operation-owned preflight descriptor.
 * @param {object} context - Resource allocation ledger.
 * @returns {void}
 * @internal
 */
export function prepareSceneManager(description, context) {
  const scene = createSceneManager(description, context);
  for (const resource of [scene.background, scene.environment, scene.overrideMaterial]) {
    if (resource?.isTexture || resource?.isMaterial) context.own ? context.own(resource) : context.allocated?.add(resource);
  }
  preparedScenes.set(description, scene);
}

/**
 * Resolve source category versus exact named-factory selection before resources.
 * Categories are case-insensitive; unknown names are exact, with no trimming or
 * prototype-object lookup. The factory registry is an operation-owned Map.
 * Native categories use a Three.js graph; non-generic categories additionally
 * install live query octree broad phases. DefaultSceneManager and
 * OctreeSceneManager and TerrainSceneManager are exact native factory names.
 * Both octree-derived managers retain the sphere/AABB final predicate and
 * SceneNode/Entity attachment query policy when an application factory
 * supplies candidate selection. TerrainSceneManager
 * also selects legacy world-geometry XML assembly, with resource decoding
 * handled by the terrain adapter. Decoded heightfields enable the optional
 * ray world-fragment query independently of the broad phase. BspSceneManager
 * selects an adapter-backed BSP level for the same source terrain setter.
 * @param {Element} node - Scene XML root.
 * @param {object} context - Operation policy and diagnostics.
 * @returns {object} Resolved descriptor, including a trusted optional factory.
 * @throws {OgreMaxError} E_UNSUPPORTED for an unregistered strict request.
 * @internal
 */
export function readSceneManager(node, context) {
  const requested = attr(node, 'sceneManager', 'generic'), lower = requested.toLowerCase();
  const category = categories.has(lower) ? lower : 'named';
  const key = category === 'named' ? requested : category;
  const factory = context.sceneManagerFactories?.get(key);
  const octree = octreeManagers.has(requested);
  const spatial = (category !== 'generic' && category !== 'named') || octree;
  const native = category !== 'named' || requested === 'DefaultSceneManager' || octree || requested === bspSceneManagerName;
  const descriptor = { requested, category, id: attr(node, 'id'), factory, spatial };
  if (factory || native) return descriptor;
  const diagnostic = { code: 'E_UNSUPPORTED', path: 'scene/@sceneManager', requested, category, source: metadata(node) };
  if (context.strict) throw new OgreMaxError(diagnostic.code, `Scene manager ${JSON.stringify(requested)} is not implemented`, diagnostic);
  context.diagnostics.push(diagnostic);
  return { ...descriptor, spatial: false };
}

/**
 * Create one fresh manager scene through the preflight-resolved selection.
 * Factories are synchronous across parse/load/parseAsync. The frozen descriptor
 * includes a detached copy of spatialDeclarations when present. Callback
 * edits cannot alter XML validation, binary offsets or graph construction.
 * Return Scene or {scene, queryCandidates?, portalZones?}. A selector supplies a conservative
 * synchronous broad phase for public queries and native stencil caster
 * selection. A native unbounded positional caster query may have an infinite
 * sphere radius. Empty/unattached scenes cannot be reused between
 * operations. Existing scene callbacks are composed by the scene builder.
 * Known fresh native resources on rejected asynchronous results are transferred
 * to the closed transaction for cleanup; attached/reused graphs are not adopted.
 * @param {object} description - Resolved manager descriptor.
 * @param {object} [context] - Owning resource transaction for rollback registration.
 * @returns {THREE.Scene} Fresh scene, retaining manager identity metadata.
 * @throws {OgreMaxError} E_FACTORY for callback failures or invalid/reused graphs.
 * @internal
 */
export function createSceneManager(description, context) {
  if (preparedScenes.has(description)) {
    const scene = preparedScenes.get(description); preparedScenes.delete(description); return scene;
  }
  let output;
  if (description.factory) {
    const { requested, category, id, spatialDeclarations } = description;
    const request = { requested, category, id };
    if (spatialDeclarations) request.spatialDeclarations = cloneXMLData(spatialDeclarations);
    try { output = description.factory(Object.freeze(request)); }
    catch (cause) { throw new OgreMaxError('E_FACTORY', 'Scene manager factory failed', { cause, requested: description.requested }); }
  } else output = new THREE.Scene();
  if (typeof output?.then === 'function') {
    Promise.resolve(output).then(value => {
      const late = value?.isScene ? value : value?.scene;
      if (!late?.isScene || late.parent !== null || acceptedScenes.has(late)) return;
      try { claimResourceGraph(late, 'Scene manager factory'); } catch { return; }
      acceptedScenes.add(late);
      // Only known fresh detached graphs may transfer ownership. A closed
      // transaction drains all their resources even though registration rejects.
      try { context?.retain?.(late); } catch { /* The rejected async factory has no published graph. */ }
    }, () => {}).catch(() => {});
    check(false, 'Scene manager factories must be synchronous', 'E_FACTORY');
  }
  const scene = output?.isScene ? output : output?.scene;
  const select = output?.isScene ? undefined : output?.queryCandidates;
  check(scene?.isScene && scene.parent === null && Array.isArray(scene.children) && scene.children.length === 0
    && typeof scene.traverse === 'function' && typeof scene.updateWorldMatrix === 'function'
    && scene.userData && typeof scene.userData === 'object' && !acceptedScenes.has(scene),
    'Scene manager factory must return a fresh empty unattached Scene', 'E_FACTORY');
  acceptedScenes.add(scene);
  try { claimResourceGraph(scene, 'Scene manager factory'); }
  catch (cause) { throw new OgreMaxError('E_FACTORY', 'Scene manager factory returned a reused graph', { cause }); }
  context?.retain?.(scene);
  check(select === undefined || typeof select === 'function', 'Invalid scene manager query selector', 'E_FACTORY');
  if (select || description.spatial) registerSpatialScene(scene, select,
    octreeManagers.has(description.requested) ? 'box' : 'sphere');
  if (description.requested === terrainSceneManagerName) registerTerrainWorldQueries(scene, context);
  if (description.requested === bspSceneManagerName) {
    registerBspWorld(scene, context);
    registerManagerView(scene, context);
  }
  if (!output?.isScene && output?.portalZones !== undefined) {
    check(description.requested === 'PCZSceneManager', 'portalZones requires PCZSceneManager', 'E_FACTORY');
    registerManagerView(scene, context, output.portalZones);
  }
  scene.userData.ogreSceneManager = { requested: description.requested, category: description.category, id: description.id,
    implementation: description.factory ? 'factory' : description.requested === bspSceneManagerName ? 'adapter-world-bsp'
      : description.spatial ? 'native-query-octree' : 'native-generic' };
  return scene;
}
