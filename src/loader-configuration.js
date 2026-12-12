import { snapshotSourceRenderSystem } from './source-render-system.js';
import { snapshotExportDirectories } from './export-directories.js';
import { check } from './xml.js';
import { ogreMaxVersionPattern } from './render-flags.js';

/**
 * @typedef {object} OgreLoaderConfiguration
 * @property {'auto'|'native'|'adapter'} resourceMode External-resource selection.
 * @property {object} sourceRenderSystem Reduced OGRE window and texture capabilities.
 * @property {'world'|'ogremax'} renderTextureClipping Mirror depth policy.
 * @property {'scoped'|'ogremax2008'|'ogremax2011'} renderTextureVisibility Source visibility lifecycle.
 * @property {Function|null} renderTextureCamera Synchronous per-target view selection.
 * @property {'native'|'convert'} renderTextureFormatPolicy XML pixel replacement.
 * @property {boolean} strict Unsupported-field policy at operation entry.
 * @property {boolean} convertCoordinates Source scene axis/unit conversion.
 * @property {'ogremax'|'dotscene'} sceneDialect Top-level scene numeric/setter policy.
 * @property {'current'|'ogre1.7'} meshSchema Mesh DTD revision.
 * @property {'off'|'warn'|'error'} xmlValidation Reference grammar policy.
 * @property {'canonical'|'ogremax'} sceneBooleanMode Scene/model boolean spellings.
 * @property {'validate'|'ogremax'} spatialDeclarationMode OgreMax no-op handling.
 * @property {'conservative'|'ogre1.8'} billboardMode Billboard pool and visibility rules.
 * @property {'scaled'|'ogre1.8'} movablePositionMode Local camera and light offset policy.
 * @property {'grid'|'ogre1.7'} instanceBatchMode Explicit instanced geometry partition.
 * @property {'flat'|'ogremax'} modelRootMode Scene model transform ownership.
 * @property {string} ogreMaxVersion Fallback exporter version for XML without source metadata.
 * @property {'ogre'|'three'} lightingMode Imported illumination policy.
 * @property {'ogre'|'starmade'} materialProfile Non-XML texture naming profile.
 * @property {object} exportDirectories Optional export folders relative to entry.
 * @property {string[]} materialLibraries Shared scripts in lookup order.
 * @property {Map<string,string>} materialFiles Exact names mapped to individual scripts.
 * @property {string} path Top-level transport base.
 * @property {string} texturePath Explicit image base, or containing script directory.
 * @property {THREE.LoadingManager|undefined} manager Borrowed manager identity.
 * @property {THREE.TextureLoader|object|undefined} textureLoader Borrowed transport identity.
 * @property {string|undefined} crossOrigin Image request policy.
 * @property {boolean|undefined} withCredentials Text/binary request policy.
 * @property {object} requestHeader Detached frozen header record, never diagnostics.
 * @property {object} adapters Detached frozen own named callback record.
 * @property {object} stencilFactories Detached frozen runtime factory record.
 * @property {Map} resourceIndex Detached catalogue membership; data objects shared.
 * @property {Map<string,function>} sceneManagerFactories Detached registrations.
 * @property {boolean} discoverUserData Search known catalogues for sibling data files.
 * @property {Map<string,string>} userDataFiles Detached companion registrations by source URL.
 * @property {number|undefined} loadOptions Source load mask, validated by Resources.
 * @property {boolean|undefined} createAnimationStates Initial node-state policy.
 * @internal
 */

/**
 * Capture loader policies once, before callbacks or the first asynchronous wait.
 * Membership of adapter/header/factory/catalogue collections is detached from
 * the caller. Catalogue arrays/maps are copied; binary payloads, materials,
 * managers, callbacks and transports retain explicitly shared object identity.
 * No caller collection/object is frozen or rewritten. Application services may
 * have live internals: this is configuration isolation, not arbitrary JavaScript
 * or GPU object cloning. Header contents are never emitted in errors/metadata.
 * @param {THREE.Loader|object} loader - Public loading configuration.
 * @returns {OgreLoaderConfiguration} Frozen policy descriptor with owned collections.
 * @throws {OgreMaxError} E_RUNTIME for malformed fields, E_ADAPTER for adapter
 * registrations, E_FACTORY for scene/stencil factories, E_FORMAT for source modes,
 * E_RANGE for source window dimensions or colour depth outside the accepted range.
 * @internal
 */
export function snapshotLoaderConfiguration(loader) {
  const sourceRenderSystem = snapshotSourceRenderSystem(loader.sourceRenderSystem);
  const renderTextureClipping = loader.renderTextureClipping ?? 'world';
  check(['world', 'ogremax'].includes(renderTextureClipping), 'Invalid renderTextureClipping', 'E_FORMAT');
  const renderTextureVisibility = loader.renderTextureVisibility ?? 'scoped';
  check(['scoped', 'ogremax2008', 'ogremax2011'].includes(renderTextureVisibility), 'Invalid renderTextureVisibility', 'E_FORMAT');
  const renderTextureCamera = loader.renderTextureCamera ?? null;
  check(renderTextureCamera === null || typeof renderTextureCamera === 'function', 'Invalid renderTextureCamera callback', 'E_RUNTIME');
  const resourceMode = loader.resourceMode ?? 'auto', renderTextureFormatPolicy = loader.renderTextureFormatPolicy ?? 'convert';
  check(['auto', 'native', 'adapter'].includes(resourceMode), 'Unknown resourceMode', 'E_ADAPTER');
  check(['native', 'convert'].includes(renderTextureFormatPolicy), 'Invalid renderTextureFormatPolicy', 'E_RUNTIME');
  const strict = loader.strict ?? false, convertCoordinates = loader.convertCoordinates ?? false;
  check(typeof strict === 'boolean' && typeof convertCoordinates === 'boolean', 'Loader strict/coordinate policies must be booleans', 'E_RUNTIME');
  const sceneDialect = loader.sceneDialect ?? 'ogremax', lightingMode = loader.lightingMode ?? 'ogre', materialProfile = loader.materialProfile ?? 'ogre';
  check(['ogremax', 'dotscene'].includes(sceneDialect), 'Unknown scene dialect', 'E_FORMAT');
  const meshSchema = loader.meshSchema ?? 'current';
  check(['current', 'ogre1.7'].includes(meshSchema), 'Invalid meshSchema', 'E_FORMAT');
  const xmlValidation = loader.xmlValidation ?? 'off';
  check(['off', 'warn', 'error'].includes(xmlValidation), 'Invalid xmlValidation', 'E_FORMAT');
  const sceneBooleanMode = loader.sceneBooleanMode ?? 'canonical';
  check(['canonical', 'ogremax'].includes(sceneBooleanMode), 'Invalid sceneBooleanMode', 'E_FORMAT');
  const spatialDeclarationMode = loader.spatialDeclarationMode ?? 'validate';
  check(['validate', 'ogremax'].includes(spatialDeclarationMode), 'Invalid spatialDeclarationMode', 'E_FORMAT');
  const billboardMode = loader.billboardMode ?? 'conservative';
  check(['conservative', 'ogre1.8'].includes(billboardMode), 'Invalid billboardMode', 'E_FORMAT');
  const movablePositionMode = loader.movablePositionMode ?? 'scaled';
  check(['scaled', 'ogre1.8'].includes(movablePositionMode), 'Invalid movablePositionMode', 'E_FORMAT');
  const instanceBatchMode = loader.instanceBatchMode === undefined ? 'grid' : loader.instanceBatchMode;
  check(['grid', 'ogre1.7'].includes(instanceBatchMode), 'Invalid instanceBatchMode', 'E_FORMAT');
  const modelRootMode = loader.modelRootMode ?? 'flat';
  check(['flat', 'ogremax'].includes(modelRootMode), 'Invalid modelRootMode', 'E_FORMAT');
  const ogreMaxVersion = loader.ogreMaxVersion ?? '';
  check(typeof ogreMaxVersion === 'string' && (!ogreMaxVersion || ogreMaxVersionPattern.test(ogreMaxVersion)),
    'Invalid OgreMax exporter version', 'E_FORMAT');
  check(['ogre', 'three'].includes(lightingMode), 'Unknown lightingMode', 'E_FORMAT');
  check(['ogre', 'starmade'].includes(materialProfile), 'Unknown materialProfile', 'E_FORMAT');
  const path = loader.path ?? '', texturePath = loader.texturePath ?? '';
  check(typeof path === 'string' && typeof texturePath === 'string', 'Loader paths must be strings', 'E_RUNTIME');
  const headers = loader.requestHeader ?? {}, adapters = loader.adapters ?? {}, stencil = loader.stencilFactories ?? {};
  check(headers && typeof headers === 'object' && !Array.isArray(headers), 'Request headers must be a record', 'E_RUNTIME');
  check(adapters && typeof adapters === 'object' && !Array.isArray(adapters), 'Adapters must be a record', 'E_ADAPTER');
  const adapterRecord = Object.create(null);
  for (const key of Object.keys(adapters)) {
    check(['mesh', 'skeleton', 'material', 'terrain', 'particleSystem', 'externalItem', 'resourceLocation', 'octree'].includes(key), 'Unknown adapter registration', 'E_ADAPTER');
    const callback = adapters[key];
    check(callback === undefined || typeof callback === 'function', 'Invalid adapter registration', 'E_ADAPTER');
    adapterRecord[key] = callback;
  }
  check(stencil && typeof stencil === 'object' && !Array.isArray(stencil), 'Invalid stencil factory configuration', 'E_FACTORY');
  const stencilRecord = Object.create(null);
  for (const key of Object.keys(stencil)) {
    check(['volume', 'illumination'].includes(key), 'Invalid stencil factory configuration', 'E_FACTORY');
    const factory = stencil[key];
    check(factory === undefined || typeof factory === 'function', 'Invalid stencil factory configuration', 'E_FACTORY');
    stencilRecord[key] = factory;
  }
  const sourceIndex = loader.resourceIndex, sourceFactories = loader.sceneManagerFactories;
  check(sourceIndex === undefined || sourceIndex instanceof Map, 'resourceIndex must be a Map', 'E_RUNTIME');
  check(sourceFactories === undefined || sourceFactories instanceof Map, 'sceneManagerFactories must be a Map', 'E_FACTORY');
  const resourceIndex = new Map();
  for (const [name, catalogue] of sourceIndex ?? []) resourceIndex.set(name, catalogue instanceof Map ? new Map(catalogue)
    : Array.isArray(catalogue) ? Object.freeze(catalogue.slice()) : catalogue);
  const sceneManagerFactories = new Map(sourceFactories);
  for (const [name, factory] of sceneManagerFactories) check(typeof name === 'string' && name.length > 0 && typeof factory === 'function',
    'Invalid scene manager factory registration', 'E_FACTORY');
  const discoverUserData = loader.discoverUserData ?? false;
  check(typeof discoverUserData === 'boolean', 'discoverUserData must be a boolean', 'E_RUNTIME');
  const companionFiles = loader.userDataFiles;
  check(companionFiles === undefined || companionFiles instanceof Map, 'userDataFiles must be a Map', 'E_RUNTIME');
  const userDataFiles = new Map(companionFiles);
  for (const [owner, companion] of userDataFiles) {
    check(typeof owner === 'string' && owner.length > 0 && typeof companion === 'string' && companion.length > 0,
      'User data source and file must be nonempty strings', 'E_RUNTIME');
  }
  return Object.freeze({ ...snapshotExportDirectories(loader), sourceRenderSystem, resourceMode, renderTextureFormatPolicy, renderTextureVisibility, renderTextureClipping, renderTextureCamera, strict, convertCoordinates, sceneDialect, meshSchema, xmlValidation, sceneBooleanMode, spatialDeclarationMode, movablePositionMode, billboardMode, instanceBatchMode, modelRootMode, ogreMaxVersion, lightingMode, materialProfile,
    path, texturePath, manager: loader.manager, textureLoader: loader.textureLoader, crossOrigin: loader.crossOrigin,
    withCredentials: loader.withCredentials, requestHeader: Object.freeze({ ...headers }),
    adapters: Object.freeze(adapterRecord), stencilFactories: Object.freeze(resourceMode === 'native' ? Object.create(null) : stencilRecord),
    resourceIndex, sceneManagerFactories, discoverUserData, userDataFiles, loadOptions: loader.loadOptions, createAnimationStates: loader.createAnimationStates });
}
