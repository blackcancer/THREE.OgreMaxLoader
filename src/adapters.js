import { OgreMaxError, attr, check, metadata, required, cloneXMLData } from './xml.js';
import { baseURL, resolveURL } from './resources.js';
import { registerTerrainComposite } from './terrain-composite.js';
import { registerTerrainLOD } from './terrain-lod.js';
import { claimResourceGraph } from './resource-ownership.js';
import { readTerrainHeightfield } from './terrain-world-query.js';
import { bspSceneManagerName, terrainSceneManagerName } from './scene-manager.js';
import { readBspLevel } from './bsp-world.js';

/**
 * Create a per-operation adapter request. Only application-supplied JavaScript
 * callbacks run; XML or script text is never evaluated as executable JavaScript.
 * own(resource) immediately registers disposable private allocations for rollback;
 * borrow(resource) declares shared caller-owned allocations before adoption.
 * Helpers seal after operation success/failure; text/binary work must be awaited
 * by the adapter and tracked textures join the operation completion barrier.
 * @param {string} url - Document URL, also the base of relative resource references.
 * @param {object} context - Resource transaction.
 * @returns {object} URL, manager, tracked I/O and explicit ownership helpers.
 */
export function adapterRequest(url, context) {
  const directory = baseURL(url);
  return {
    url, manager: (context.configuration ?? context.loader).manager,
    resolve: reference => resolveURL(reference, directory),
    readText: async reference => (await context.locations.open(reference, directory)).data,
    readBinary: async reference => {
      const { data } = await context.locations.open(reference, directory, 'arraybuffer');
      check(data instanceof ArrayBuffer, 'Invalid binary adapter resource', 'E_IO');
      return data;
    },
    texture: reference => context.textureResource(reference, context.exportBases?.bitmap ?? directory),
    own: resource => context.own(resource),
    borrow: resource => context.borrow(resource)
  };
}

/**
 * Select an explicit adapter according to resourceMode.
 * Native mode bypasses adapters. Adapter mode requires one for every encountered
 * external resource; auto prefers a configured adapter and otherwise permits native.
 * @param {string} kind - Adapter key (mesh, skeleton, material, terrain, particleSystem,
 * externalItem, octree or resourceLocation).
 * @param {object} context - Resource transaction and loader configuration.
 * @returns {function|undefined} Application callback or native-conversion selection.
 * @throws {OgreMaxError} E_ADAPTER for missing required or nonfunction adapters.
 */
export function selectAdapter(kind, context) {
  const configuration = context.configuration ?? context.loader;
  const mode = configuration.resourceMode;
  if (mode === 'native') return undefined;
  const adapter = configuration.adapters?.[kind];
  check(adapter === undefined || typeof adapter === 'function', `Invalid ${kind} adapter`, 'E_ADAPTER');
  check(mode !== 'adapter' || adapter, `Missing ${kind} adapter`, 'E_ADAPTER');
  return adapter;
}

/**
 * Invoke an application converter and preserve a rejected exception as cause.
 * @param {function} adapter - Trusted application callback.
 * @param {object} request - Resource request.
 * @param {string} kind - Diagnostic resource kind.
 * @returns {Promise<object|string>} Adapter output, including converted XML text.
 * @throws {OgreMaxError} E_ADAPTER wrapping the original failure.
 */
export async function invokeAdapter(adapter, request, kind) {
  try { return await adapter(request); }
  catch (cause) { throw new OgreMaxError('E_ADAPTER', `${kind} adapter failed`, { cause }); }
}

/**
 * Resolve non-XML terrain or particle-template resources into owned Three.js graphs.
 * The callback must create a fresh, unattached graph for each invocation and may
 * return {object, update}; update(deltaSeconds) participates in updateOgre(delta).
 * Allocations on a returned graph are retained for rollback of later dependency errors.
 * A grouped terrain may return terrainComposite resource descriptors; an explicit
 * XML composite distance requires them. The loader, not an adapter callback,
 * selects their material techniques using the default source distance strategy.
 * terrainTree additionally binds decoded height-error levels to Mesh objects;
 * explicit pixel-error tuning requires it. Non-morphing geometry selection is
 * loader-owned; morphing descriptors require decoded vertex-delta attributes,
 * with owned material variants carrying the source transition/target parameters.
 * A legacy TerrainSceneManager adapter may also return a decoded
 * terrainHeightfield for world-fragment queries. BspSceneManager requires
 * bspLevel containing the decoded tree, PVS, draw associations and solid brushes.
 * @param {string} kind - terrain or particleSystem.
 * @param {Element} node - XML descriptor, whose TRS and data belong to the holder.
 * @param {string} url - Scene/model URL.
 * @param {object} context - Resource transaction.
 * @param {object} [terrainGroup] - Validated page sample/world dimensions, when
 * this terrain belongs to an XML group, plus an explicit compositeMapDistance.
 * A frozen copy is supplied to the adapter.
 * @param {object} [description] - Shared loader-owned XML values; prevents DOM rereads.
 * @param {object} [applicationData] - Resolved holder data after companion binding.
 * @param {string} [worldManager] - Exact owner of a root world geometry setter.
 * @returns {Promise<{object: THREE.Object3D, update: function|undefined, heightfield: object|undefined, bspLevel: object|undefined}>} Owned graph and validated decoded data.
 * @throws {OgreMaxError} E_ADAPTER for missing adapters, invalid outputs or failures.
 */
export async function externalObject(kind, node, url, context, terrainGroup, description, applicationData = description?.userData, worldManager) {
  const reference = description ? description.reference : kind === 'terrain' ? required(node, 'dataFile') : attr(node, 'file', attr(node, 'template'));
  check(reference.length > 0, 'Missing particle template');
  const adapter = selectAdapter(kind, context);
  check(adapter, `No native ${kind} converter; configure an explicit adapter`, 'E_ADAPTER');
  const result = await invokeAdapter(adapter, {
    ...adapterRequest(url, context), reference, source: description ? cloneXMLData(description.userData.ogre) : metadata(node),
    userData: applicationData?.ogreText,
    userDataReference: applicationData?.ogreUserDataReference,
    userDataRecords: cloneXMLData(applicationData?.ogreUserDataRecords ?? []),
    terrainGroup: terrainGroup ? Object.freeze({ ...terrainGroup }) : undefined,
    ...(worldManager ? { sceneManager: worldManager, renderOrder: description.order } : {})
  }, kind);
  const object = result?.isObject3D ? result : result?.object;
  claimResourceGraph(object, `${kind} adapter`);
  context.retain(object);
  const bsp = worldManager === bspSceneManagerName;
  if (kind === 'terrain' && !bsp) {
    registerTerrainComposite(object, result.isObject3D ? undefined : result.terrainComposite, terrainGroup, context);
    registerTerrainLOD(object, result.isObject3D ? undefined : result.terrainTree, terrainGroup, context);
  }
  const update = result.isObject3D ? undefined : result.update;
  check(update === undefined || typeof update === 'function', 'Adapter update must be a function', 'E_ADAPTER');
  const decoded = worldManager === terrainSceneManagerName && !result.isObject3D ? result.terrainHeightfield : undefined;
  const heightfield = decoded === undefined ? undefined : readTerrainHeightfield(decoded);
  const bspLevel = bsp ? readBspLevel(result.bspLevel, object) : undefined;
  return { object, update, heightfield, bspLevel };
}
