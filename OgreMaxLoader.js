/**
 * @fileoverview Ogre XML conversion and asynchronous dependency loading for Three.js.
 * @author Blackcancer <init-sys-rev@hotmail.com>
 * @version 2.0.0-alpha.9
 * @license CC-BY-3.0
 * @see ./LICENSE for the project licence and third-party notices.
 * @module OgreMaxLoader
 */
import * as THREE from 'three';
import { selectSceneLoad, defaultLighting, OgreMaxLoadOptions } from './src/load-options.js';
import { retainModelData, inheritModelData } from './src/object-data.js';
import { bindMaterialUserData, bindUserDataCompanion, parseOgreUserData, readUserDataCompanion } from './src/separate-user-data.js';
import { readOgreUserDataTypes, resolveOgreUserDataTypes } from './src/user-data-types.js';
export { getOgreMaterialUserData, parseOgreUserData } from './src/separate-user-data.js';
export { parseOgreUserDataTypes } from './src/user-data-types.js';
export { OgreMaxLoadOptions } from './src/load-options.js';
export { applyOgreAttenuation } from './src/light-attenuation.js';
export { applyOgreRectLighting } from './src/rect-light.js';
export { applyOgreNativeSpotLighting } from './src/native-spot.js';
export { bindOgreCustomParameters } from './src/custom-parameters.js';
export { getOgreBatchInstance } from './src/batch-bounds.js';
export { OgreQueryType, queryOgreScene, getOgreQueryBounds, getOgreZoneMembership, getOgrePortalConnection, findOgreZoneForPoint } from './src/scene-queries.js';
import { markModelChild } from './src/object-names.js';
export { getOgreMovablePlane, getOgreShadowOptimalPlane } from './src/scene-planes.js';
export { getOgreObjectByName } from './src/object-names.js';
export { materialTechnique as getOgreMaterialTechnique } from './src/material-library.js';
export { prepareOgreStencilShadowVolumes, createOgreStencilCountingMaterials } from './src/stencil-volumes.js';
export { renderOgreStencilShadowMask } from './src/stencil-renderer.js';
export { renderOgreStencilModulativeScene, renderOgreStencilAdditiveScene } from './src/stencil-scene.js';
export { prepareOgreStencilIlluminationMaterials } from './src/stencil-illumination.js';
export { createOgreStencilLightScope } from './src/illumination-lights.js';
export { renderOgreStencilAccumulation } from './src/stencil-accumulation.js';
export { renderOgreScene } from './src/scene-renderer.js';
export { getOgreShadowTexture, getOgreShadowCascades } from './src/shadow-storage.js';
export { disposeOgreResources } from './src/resource-lifecycle.js';
export { withOgreRestoredContextCleanup } from './src/context-recovery.js';
export { OgreMeshAnimationMixer, OgreSkeletonAnimationMixer } from './src/skeleton-mixer.js';
import { bindResourceLifecycle, installOwnedCallback, withResourceLifecycle } from './src/resource-lifecycle.js';
import { OgreMaxError, attr, bool, check, child, children, ownedDocumentRoot as documentRoot, integer, number, required } from './src/xml.js';
import { validateOgreDocument } from './src/xml-validation.js';
export { inspectOgreXML } from './src/xml-validation.js';
import { mesh } from './src/geometry.js';
import { readMeshLODValues, generatedMeshLOD, meshLODContainer, integrateManualMeshLODs, registerMeshLODAttachment, manualMeshLODResources } from './src/mesh-lod.js';
import { skeleton, assembleSkeletonAnimations, bindSkeleton, sourceSkeletonBone, setMeshSkeletonBlendMode } from './src/skeleton.js';
import { rememberNodeInitialState } from './src/node-initial-state.js';
import { OgreSceneNode } from './src/ogre-node.js';
import { scene, modelScene } from './src/scene.js';
import { selectModelAttachments } from './src/model-attachments.js';
import { sceneXMLGraph } from './src/scene-xml-graph.js';

import { attachmentXML } from './src/attachment-xml.js';
import { meshMaterial } from './src/mesh-material.js';
import { DotMaterialError, materials } from './src/material.js';
import { resolveExportDirectories } from './src/export-directories.js';
import { openOgreDocument } from './src/binary-xml.js';
import { beginResources, resolveURL, baseURL, companionURL, notify } from './src/resources.js';
import { installDotSceneOctree } from './src/dotscene-octree.js';
import { adapterRequest, selectAdapter, invokeAdapter, externalObject } from './src/adapters.js';
import { buildBatch } from './src/batches.js';
import { mergeStaticGroup } from './src/static-batch.js';
import { mergeInstanceManager } from './src/instance-manager.js';
import { drawableFlags, renderQueue, usesOgreMaxVersion } from './src/render-flags.js';
import { renderTextures, readRenderTextureValues } from './src/render-textures.js';
import { installMaterialPasses, syncMaterialPasses } from './src/material-passes.js';
import { applyFog } from './src/fog.js';
import { registerSchemeRuntime, disposeSchemeRuntime } from './src/scheme-runtime.js';
import { bspSceneManagerName, prepareSceneManager, terrainSceneManagerName } from './src/scene-manager.js';
import { bindBspWorld, prepareBspDraws } from './src/bsp-world.js';
import { shadowMaterialNames } from './src/shadow-camera-xml.js';
import { bindTerrainWorldQueries } from './src/terrain-world-query.js';
import { validateExternalXML, applyParticleDrawableFlags } from './src/external-xml.js';
import { resourceName } from './src/resource-locations.js';
import { installAnimationStates, disposeAnimationStates } from './src/scene-animations.js';
/**
 * Install source-aware XML node playback on an assembled graph loaded with
 * createAnimationStates=false. Live owned installations are idempotent; after
 * disposeOgreAnimations, installation creates fresh clocks without moving the
 * graph. Source initial states survive manual edits and disposal. Native resource
 * clips are not auto-scheduled. Update through graph.userData.updateOgre(delta),
 * not by directly updating the exposed native mixer. Non-Object3D values and
 * graphs without XML node clips are no-ops. Binding/sampler preflight publishes
 * no hooks on failure; arbitrary native clip/method corruption is not covered.
 * @name installOgreAnimationStates
 * @function
 * @memberof module:OgreMaxLoader
 * @param {THREE.Object3D|object} root - Fully assembled scene/model/mesh or skeleton data.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for missing/unsupported XML node bindings.
 * @throws {Error} Original sampler construction error before controller publication.
 * @see installAnimationStates
 * @example
 * loader.createAnimationStates = false;
 * const graph = await loader.load('level.scene');
 * installOgreAnimationStates(graph);
 * graph.userData.updateOgre(deltaSeconds);
 * graph.userData.disposeOgreAnimations();
 */
export { installAnimationStates as installOgreAnimationStates } from './src/scene-animations.js';
import { aliasTargetLinks, transplantTargetLinks, withTargetRollback } from './src/target-lifecycle.js';
import { applyModelNamespace, adoptModelAnimations, rebuildModelAnimations, validateObjectNamespaces } from './src/model-namespace.js';
import { rebuildSceneAnimations } from './src/animation-library.js';
import { applyOgreAttenuation } from './src/light-attenuation.js';
import { applyOgreRectLighting } from './src/rect-light.js';
import { applyOgreNativeSpotLighting } from './src/native-spot.js';
import { hasLightContributionOverride } from './src/light-contributions.js';
import { bindOgreCustomParameters } from './src/custom-parameters.js';
import { applyBufferPolicies } from './src/buffer-usage.js';
import { resolveExternalItem } from './src/external-items.js';
import { skyDefinitions } from './src/sky.js';
import { usesSkyNodes } from './src/sky-orientation.js';
import { validateEnvironments } from './src/environment-xml.js';
import { validateLights } from './src/light-xml.js';
import { validateDrawables } from './src/drawable-xml.js';
import { validateCameras } from './src/camera-preflight.js';
import { validateEntities } from './src/entity-preflight.js';
import { validateNodeAnimations } from './src/node-animation-xml.js';
import { validateSceneStructure } from './src/scene-structure.js';
import { readSceneAuxiliary } from './src/scene-auxiliary.js';

/** Constructed model-resource identities; userData and XML cannot certify a model. @internal */
const modelResources = new WeakSet();
/** Constructed XML mesh/skeleton identities, independent of copied application metadata. @internal */
const meshResources = new WeakSet(), skeletonResources = new WeakSet();

export { OgreMaxError, DotMaterialError };
export { renderAtDistance } from './src/render-distance.js';
export { updateOgreBillboards } from './src/billboards.js';
export { updateOgreTerrain, disposeOgreTerrain } from './src/terrain-runtime.js';
export { updateOgreTransparency } from './src/extremes.js';
export { skeletonBlender } from './src/skeleton-blend.js';
export { prepareOgreSkinnedMaterial } from './src/material-passes.js';
export { combineFlags, getOgreFlagName } from './src/render-flags.js';
export { getOgrePose } from './src/mesh-poses.js';
export { getOgreSubMesh } from './src/submesh-names.js';

/**
 * @typedef {object} OgreStencilVolumePolicy
 * @property {'finite'|'infinite'} extrusion Requested source extrusion mode.
 * @property {'object'|'world'} extrusionSpace Source object-space normalization
 * or explicit uniform world-distance policy for finite endpoints.
 * @property {number} extrusionDistance Converted output-unit extrusion limit.
 * @property {number} maxTriangles Per-light returned-shell triangle safety budget.
 * @property {number} farDistance Converted source far distance; zero is unlimited.
 * @property {number} range Positional range or Infinity for directional/unlimited.
 * @property {number} layers Receiving camera layer mask for caster selection.
 * @property {function(THREE.Object3D):number} casterDistance Lazy shared source
 * caster-query/range policy: zero skips, positive values cap extrusion distance.
 * Geometry need not be CPU-readable unless the adapter requests this policy.
 */
/**
 * @typedef {object} OgreStencilVolumeRequest
 * @property {THREE.Scene} root Borrowed live source graph before phase bindings.
 * @property {THREE.Light} light Current selected shadow source.
 * @property {THREE.Camera} camera Receiving view, possibly a raw reflection clone.
 * @property {OgreStencilVolumePolicy} policy Frozen output-unit policy snapshot.
 */
/**
 * @typedef {object} OgreStencilVolumeEntry
 * @property {THREE.BufferGeometry} geometry Fresh independently owned closed
 * oriented triangle shell. Positions are world-space vec3 or homogeneous vec4;
 * numeric/index/near/far closure preflight occurs before framebuffer draws.
 * @property {THREE.Object3D} [object] Optional borrowed source identity.
 * @property {?number} [instance] Optional nonnegative native instance index;
 * null retains the native non-instanced volume convention.
 */
/**
 * @typedef {object} OgreStencilVolumeResult
 * @property {OgreStencilVolumeEntry[]} volumes Distinct owned shells; empty means
 * no contribution. No async results or additional ownership callbacks are used.
 */
/**
 * @typedef {object} OgreStencilIlluminationRequest
 * @property {THREE.Material} material Borrowed live source material.
 * @property {boolean} shadowed Whether the solid queue receives stencil shadows.
 * @property {'none'|'ambient'|'per_light'|'decal'} manualStage Converted pass stage.
 */
/**
 * @typedef {object} OgreStencilIlluminationResult
 * @property {THREE.Material} [ambient] Fresh owned ambient/emissive stage.
 * @property {THREE.Material} [perLight] Fresh owned single direct-light stage,
 * including the adapter's correct additive/depth/stencil policy.
 * @property {THREE.Material} [decal] Fresh owned post-lighting decal stage.
 */
/**
 * @typedef {object} OgreStencilFactories
 * @property {function(OgreStencilVolumeRequest):OgreStencilVolumeResult} [volume]
 * Synchronous application conversion/adaptation of non-XML caster programs.
 * @property {function(OgreStencilIlluminationRequest):OgreStencilIlluminationResult} [illumination]
 * Synchronous owned illumination stages for non-native program behavior.
 */

/**
 * @typedef {object} ParsedOgreDocument
 * @property {THREE.Scene} [scene] Parsed scene with deferred entity placeholders.
 * @property {THREE.Group|THREE.LOD} [mesh] Mesh root or LOD controller; manual/skeleton/material dependencies remain deferred in synchronous parsing.
 * @property {THREE.Group} [model] OgreMax model root with deferred dependencies.
 * @property {SkeletonData} [skeleton] Parsed bone forest and animations.
 * @property {OgreUserDataTypes} [userDataTypes] Local custom data definitions with deferred includes.
 */
/**
 * @typedef {object} SkeletonLinkValue
 * @property {string} reference Nonempty external skeleton resource name.
 * @property {number} scale Finite source Float32 scale, default one; negative/zero scales remain valid.
 */
/**
 * @typedef {object} SkeletonData
 * @property {THREE.Skeleton} skeleton Sorted bones and inverse bind matrices.
 * @property {THREE.Bone[]} roots All roots of the bone forest.
 * @property {THREE.AnimationClip[]} animations Rest-composed animation clips.
 * @property {Element[]} links Deferred animationlink elements.
 * @property {SkeletonLinkValue[]} linkValues Unique source references and their first Float32 scales, validated before dependency work.
 * @property {string[]} deferredBaseAnimations Local clip names that need a linked base.
 * Synchronous parsing leaves them deferred. Asynchronous parsing resolves them
 * before publishing the animation library.
 * @property {string} blendmode Source blending policy.
 */
/**
 * @typedef {object} OgreDiagnostic
 * @property {string} code E_UNSUPPORTED, E_FORMAT_CONVERSION, E_CALLBACK,
 * E_DISPOSE or E_RESTORE. Format conversion records an explicit device alternative,
 * not malformed XML or a native-fidelity certificate.
 * @property {string} [path] Source element/directive path.
 * @property {object} [source] Preserved source subtree.
 * @property {*} [cause] Exception thrown by an observer, cleanup or restoration.
 */

/**
 * Choose a render texture's camera before XML name resolution.
 * @callback OgreRenderTextureCameraResolver
 * @param {object} request Frozen description with borrowed scene.
 * @param {THREE.Scene} request.scene Imported graph with resolved attachments.
 * @param {string} request.name Target name.
 * @param {string} request.cameraName Requested XML camera name, possibly empty.
 * @param {string} request.referenceName Requested render object name.
 * @param {string} request.kind Target kind, 1d, 2d, 3d or cubic.
 * @param {number} request.width Declared width.
 * @param {number} request.height Declared height.
 * @param {number} request.depth Declared layer count.
 * @param {string} request.scheme Material scheme.
 * @param {Function} request.getCamera Resolve a unique scene camera or an earlier cube face by exact name.
 * @returns {THREE.PerspectiveCamera|THREE.OrthographicCamera|null|undefined} Selected camera or fallback.
 */

/**
 * Load `.scene`, `.model`, `.mesh.xml` and `.skeleton.xml` resources.
 * `load` resolves only after all required XML, material and texture dependencies.
 * Each operation has its own state; concurrent calls cannot overwrite one another.
 * Configuration is captured at operation entry, before callbacks or I/O. Later
 * setter/registration changes affect subsequent operations only; borrowed
 * material, manager and transport objects retain their shared identity.
 * `parse` is synchronous and performs no I/O; use `parseAsync` for dependencies.
 * Mesh roots are consistently Groups, including meshes with a single submesh.
 * Read application properties through object.userData.ogreProperties.
 * The loader also publishes direct aliases for unoccupied, non-runtime names.
 * Instanced models supply missing text, references and typed properties after
 * the host companion is resolved. Instance-local ogreModelUserData retains
 * root values, structured notes and parameters, and nested model records.
 * See docs/EXTERNAL-XML.md for precedence and reserved names.
 * Set visibility on the logical entity or billboard-set holder to hide
 * or restore its draws. The node visibility attribute affects directly
 * attached movables. Tree modes also reach child nodes and referenced
 * scene models. Internal LOD, adapter and attachment visibility is retained.
 * Loaded scenes expose their targets in `scene.userData.ogreRenderTextures`.
 * Call `scene.userData.updateOgreRenderTextures(renderer, name, view)` to draw
 * them before the main frame. Omit name to update automatic targets. The
 * optional perspective or orthographic view supplies a camera for targets
 * whose XML omits it. Without a supplied view, non-cube targets use the unique
 * imported camera when available. A named 2D reflection follows its exported
 * movable plane or the first detached equation registered for that name.
 * Each target keeps its own projection, and a viewport without an explicit
 * material scheme selects Default. An XML texture-shadow technique fits and
 * renders local shadow maps for each render-texture view, including the first
 * update before any main frame. Those maps are released when the view ends.
 * Each view selects shadow-casting lights by its layers and the source
 * attenuation spheres, and fits focused maps to its layer-visible drawables.
 * Converted OGRE passes with lighting off retain their unlit surface colour
 * under XML texturemodulative shadows. An explicit receiver draws once per
 * primary mesh. Bare unlit application materials require a receiver adapter.
 * After scene.userData.configureOgreShadows(renderer, camera), grouped
 * cutouts select the active geometry slot in native renderer.render calls
 * and XML texture views. The native path wraps a writable onBeforeShadow
 * callback. Converted alpha tests include texture, diffuse and vertex alpha.
 * Unload restores owned callbacks, depth and distance materials, receiver
 * overlays and overridden shadow flags. Retained configure functions reject
 * after disposal with E_RUNTIME.
 * XML stencil passes draw in the viewport's selected colour and depth storage.
 * `clearEveryFrame="false"` retains both between updates, including separate
 * depth history per volume layer. Packed integer colour draws require compatible
 * adapted programs; fixed-function stencil colour modulation requires normalized
 * or floating colour storage.
 * XML stencil perspective frames use OGRE's infinite far projection by default,
 * including texture views. The source camera's projection and clipping values
 * restore after the frame. Orthographic cameras keep their source clip depth.
 * Positional stencil passes use the projected source attenuation sphere to
 * restrict the physical framebuffer area affected by each light.
 * `scene.userData.disposeOgreRenderTextures()`
 * releases the targets while the scene stays loaded.
 * Failed operations attempt every owned cleanup once and preserve the primary
 * failure; secondary cleanup failures are exposed as E_DISPOSE diagnostics.
 * Successful decoder helpers seal without disposing returned resources.
 * @extends THREE.Loader
 * @example
 * const loader = new OgreMaxLoader().setPath('/models/');
 * const object = await loader.load('robot.scene');
 * scene.add(object);
 */
export class OgreMaxLoader extends THREE.Loader {
  /**
   * Native conversion, explicit application adapters, or adapter-first auto selection.
   * Native mode rejects resources without a built-in converter.
   * @type {'auto'|'native'|'adapter'}
   */
  resourceMode = 'auto';

  /**
   * Optional OgreMax export folder layout. Relative root is based on the
   * entry scene directory. Other paths resolve from root or that directory.
   * Mesh XML defaults to mesh. Without an explicit root, unconfigured
   * families keep document-relative lookup. A supplied root is the default
   * for every remaining folder. texturePath overrides bitmap for native maps.
   * These are application settings, independent of XML resourceLocations.
   * @type {OgreExportDirectories}
   */
  exportDirectories = {};

  /**
   * Separate material scripts by exact OGRE material name. Paths resolve
   * from the material export directory or requesting document directory.
   * Scripts are loaded on demand, once per URL. Caller-provided materials
   * take precedence over catalogue lookup. An unmapped missing name uses
   * the historical same-basename companion. Captured at operation entry.
   * @type {Map<string,string>}
   */
  materialFiles = new Map();

  /**
   * Shared material scripts in search order for scenes whose meshes use
   * one exported library. After exact materialFiles mappings, load scripts
   * until all requested names resolve. Fall back to the document companion.
   * Resolve filenames against the material directory or entry directory.
   * Only asynchronous operations request scripts. An unreadable or malformed
   * requested library fails the operation. Snapshotted once per load.
   * @type {string[]}
   * @example
   * loader.exportDirectories = { meshXML: '../mesh/track1', material: '../material', bitmap: '../texture' };
   * loader.materialLibraries = ['track1.material'];
   */
  materialLibraries = [];

  /**
   * Render-texture and shadow-map device policy, snapshotted per operation.
   * 'convert' permits documented WebGL storage alternatives, including RGB565
   * for GL3+ RGB5, matching RGBA precision or BYTE_RGBA for unavailable
   * colour formats, and scalar Float32, HalfFloat or byte publication for
   * cube/volume depth. For useDepthTexture shadows, compatible highp
   * WebGL1 devices preserve the source depth in RGBA16F or RGBA32F. Fallback
   * uses Three.js packed RGBA8. getOgreShadowTexture exposes the published
   * image. Native shadow depth requires matching WebGL2 R16F or R32F.
   * Replacement metadata and diagnostics expose the selected storage.
   * 'native' rejects these substitutions before a target clear.
   * Application materials retain the same texture binding when a renderer
   * chooses a replacement. For a device-specific readback use the actual
   * GL attachment, since Three.js texture fields retain the XML declaration.
   * RGB8, normalized 16-bit and packed 10:10:10:2 use native captures
   * where available, preserving destination alpha, quantization and history.
   * In the default GL3+ profile, both packed 10:10:10:2 names produce
   * integer sampler textures. Colour draws to those textures require GLSL3
   * materials with an unsigned output at location zero. Supply those
   * materials through the application's GPU-program conversion or adapter.
   * For other colour attachments, adapted GLSL3 materials must write float
   * or a floating vector at location zero. WebGL2 checks the linked output
   * on first use of each program, including macros and array outputs.
   * An incompatible writer raises E_ADAPTER before that draw. Earlier
   * draws and clears on the same target may have already taken effect.
   * XML modulative stencil shadows multiply those rendered integer components
   * through an independent GPU copy, preserving alpha and depth.
   * On WebGL2 without EXT_float_blend, the same pass uses a native-channel
   * Float32 copy and overwrites just the stencil-selected pixels.
   * This is a JavaScript option, not an invented OgreMax XML attribute.
   * @type {'native'|'convert'}
   */
  renderTextureFormatPolicy = 'convert';

  /**
   * Source OGRE windows and renderer capabilities, captured at operation entry.
   * For absent or empty pixelFormat, a minimum source colour depth of 16 bits
   * selects A4R4G4B4. Other depths select A8R8G8B8. Explicit formats always win.
   * For XML depth shadows the reader checks the case-sensitive substring
   * GL in the source renderer name. OpenGL is the default. A Direct3D name
   * requests Float32 depth, independently of the destination WebGL version.
   * With hardwareRenderToTexture disabled, shadow texture size is capped by
   * the last window's shorter side (4096 without windows). Disabling
   * nonPowerOfTwoTextures rounds shadows down after that cap. It rounds
   * active OgreMax renderTexture dimensions up to the next power of two
   * before allocation. The camera resolver still sees the declared values.
   * The signed GLsizei limit applies before allocation and WebGL device
   * limits apply independently when the view is drawn.
   * Set textureBackend to 'ogre1.8-gl' for legacy OpenGL colour attachments.
   * This uses normalized packed 10:10:10:2, alpha from the fragment alpha
   * channel and luminance views for R and GR floats. The default 'gl3plus'
   * retains unsigned packed outputs and compact red/green views. The backend
   * choice is independent of the renderer name used for shadow precision.
   * Both settings leave DotScene render texture layout unchanged.
   * For OgreMax XML shadowTextures, set shadowTextureCountPerLightType
   * to {} to count individual shadow maps, one per light. For integrated
   * PSSM, supply positive integer directional, spot and point counts to
   * allocate multiple leading splits per light. Missing keys default to one.
   * Global XML count limits the total, so a light may receive fewer splits.
   * Iterations beyond splitCount raise E_RANGE before changing live lights.
   * Omit the option for full PSSM atlases per selected light. After rendering,
   * getOgreShadowCascades returns the published layout for custom shaders.
   * @see https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLPixelFormat.cpp#L184
   * @type {OgreSourceRenderSystem}
   * @example
   * loader.sourceRenderSystem = {
   *   name: 'Direct3D9 Rendering Subsystem',
   *   windows: [{ width: 800, height: 600, colourDepth: 16 }],
   *   hardwareRenderToTexture: false, nonPowerOfTwoTextures: false
   * };
   */
  sourceRenderSystem = {};

  /**
   * Optional equivalent of OgreMaxScene::Callback::GetRenderTextureCamera.
   * Called synchronously once per XML target at binding in document order,
   * for parse, parseAsync and load. Return a borrowed PerspectiveCamera or
   * OrthographicCamera to override even an unresolved XML name. Returning
   * null or undefined delegates to XML lookup and ordinary fallback views.
   * The chosen camera stays live and is never attached or disposed here.
   * Give it a name to prefix the generated cube face cameras. Exceptions
   * and invalid results (including promises) fail binding with E_ADAPTER.
   * The callback reference is captured at operation start.
   * @type {OgreRenderTextureCameraResolver|null}
   */
  renderTextureCamera = null;

  /**
   * Visibility policy for OgreMax render textures, captured at load entry.
   * The default scoped mode restores the pre-draw values. Use ogremax2008
   * for scene-node names or ogremax2011 for entity and plane owner names.
   * Both source modes hide both lists on load. A completed capture shows
   * direct hidden and suppressed reference peers, then hides exclusive peers.
   * Missing list and cube owners produce I_RENDER_OBJECT_MISSING diagnostics.
   * A failed capture restores its input flags. DotScene stays scoped.
   * @type {'scoped'|'ogremax2008'|'ogremax2011'}
   * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L769-L823
   */
  renderTextureVisibility = 'scoped';

  /**
   * Mirror clipping captured at load entry. The default world policy adds
   * a global Three.js plane for materials supporting clipping. The ogremax
   * policy changes perspective clip depth even for custom vertex shaders
   * using projectionMatrix. OGRE leaves orthographic depth unchanged and
   * adds no global plane. DotScene always uses world clipping.
   * @type {'world'|'ogremax'}
   * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreFrustum.cpp#L463-L500
   */
  renderTextureClipping = 'world';

  /**
   * Application-owned callbacks keyed by mesh, skeleton, material, terrain, particleSystem,
   * externalItem, resourceLocation or octree.
   * For binary .mesh and .skeleton URLs a matching adapter receives the
   * resolved url, kind and a transferable ArrayBuffer copy in bytes, plus
   * the common resource helpers. Return XML text for the matching family.
   * Each resolved binary converts once per operation. Separate references
   * build independent graphs from that text. Explicit .xml URLs bypass
   * binary adapters. Applies to load and dependencies of parseAsync,
   * including manual LODs, skeletons and linked animation libraries.
   * The DotScene octree adapter
   * receives the binFile as reference and a detached source record with flat
   * nodes and meshes tables. Return {geometries, materials?} in octMesh
   * order, using world-space BufferGeometry in XML units. Missing material
   * slots resolve by octMaterial name through the active material library,
   * materialFiles and the scene companion script, in that order. Supplied
   * material overrides bypass script resolution for their own slots.
   * The adapter can use readBinary(reference) and texture(name).
   * Object adapters return fresh owned Object3D graphs (optionally {object, update}).
   * Root BspSceneManager terrain requests include sceneManager, reference and
   * renderOrder. Return {object, bspLevel, update?} with decoded split planes,
   * leaf bounds, PVS, draw associations and optional solid brush planes. All
   * coordinates are in source world units. The loader owns visibility and query
   * traversal. Use renderOgreScene or the XML RTT updater for populated BSP scenes.
   * Material adapters return an array of named THREE.Material instances.
   * Storage adapters return file-name arrays or Maps of names to raw file contents.
   * Only own named registrations are captured at operation entry. Unknown names
   * or nonfunction registrations reject before I/O, including in native mode.
   * @type {Object<string,Function>}
   */
  adapters = {};
  /**
   * Optional synchronous stencil adapters, snapshotted for each load operation.
   * volume receives frozen {root,light,camera,policy} and returns fresh owned
   * closed world-space {volumes:[{geometry,object?,instance?}]}; illumination
   * receives frozen {material,shadowed,manualStage} and returns distinct owned
   * {ambient?,perLight?,decal?} materials. Borrowed resources are never transferred.
   * These callbacks adapt non-XML GPU program behavior, not executable XML text.
   * XML stencil frames and render textures inherit the captured factories.
   * Volume policies expose finiteExtrusionPolicy and finiteExtrusionCap. The
   * default finite OgreMax policy uses the historical hardware distance.
   * resourceMode='native' bypasses these configured adapters; explicit per-frame
   * volumeFactory/illuminationFactory still represents an intentional override.
   * Empty configuration retains native volumes and converted OGRE or generic
   * Three BRDF illumination paths. This does not imply
   * arbitrary GPU-program conversion, shader equivalence or release qualification.
   * @type {OgreStencilFactories}
   */
  stencilFactories = {};
  /**
   * Trusted synchronous scene-manager factories, snapshotted per load operation.
   * Category keys generic/interior/exteriorclose/exteriorfar/exteriorrealfar use
   * lowercase source categories; named factories use the exact XML name.
   * Each callback receives frozen {requested, category, id} plus a detached
   * spatialDeclarations array when present. It returns a fresh
   * empty unattached THREE.Scene or {scene, queryCandidates}. The optional query
   * selector returns a conservative subset of supplied live bound records for
   * public spatial queries and XML stencil caster discovery. Native positional
   * stencil lights with unlimited range use an infinite-radius query sphere.
   * Source masks and final predicates remain loader-owned. XML models do not
   * create separate managers. Async factories/reused graphs reject E_FACTORY.
   * Built-in non-generic categories and the named octree/terrain managers use
   * live octree candidate selection. The two exact octree manager names also
   * apply their source SceneNode and Entity attachment query rules, including
   * when a factory supplies a conservative candidate selector.
   * TerrainSceneManager applies the XML
   * world-geometry setters and loads its data through the terrain adapter.
   * BspSceneManager uses the same XML setter and adapter key with a BSP level.
   * For the exact PCZSceneManager key, return {scene, portalZones} to enable
   * managed portal traversal. The portalZones object supplies an array of
   * zone names in zones, a defaultZone name, zoneOf(object, scene) returning
   * the home name or [home, ...visitors], and portals. An undefined membership
   * uses the smallest enclosing zone, falling back to defaultZone. Supply
   * enclosures as a Map of zone names to world-space THREE.Box3 objects or
   * a synchronous (scene, camera) provider. With enclosures, zoneOf is
   * optional. findOgreZoneForPoint resolves a world point independently of
   * tracked membership. Set skyZone to the zone that must be visible to draw
   * XML skies. Cameras require a single home. portals is an array
   * or a synchronous (scene, camera) provider, with camera undefined for
   * queries. Each directed link has from, to, optional boolean enabled and
   * one world-space shape (four Vector3 corners wound toward from, Box3 box
   * or Sphere sphere). A quad with anti=true omits to and occludes farther
   * portals. Static shapes are copied. E_FACTORY rejects invalid data. Use
   * renderOgreScene or XML texture updates to scope visibility. Applications
   * own the topology independently of spatial XML diagnostics.
   * Set portalZones.trackMotion to true to derive home changes and visitors
   * from world motion. zoneOf then supplies a seed. Changing the seed resets
   * that object's history. Assign distinct string id values to links if the
   * provider reorders them. Box and sphere links enter by default and exit
   * with outward=false. Read the last assignment with getOgreZoneMembership.
   * Set portalZones.filterLights to true to select point, spot and directional
   * lights through reachable zones per view. Supply a single home per light.
   * Set portalZones.trackPortals to true for moving doors and antiportals
   * that traverse larger openings. Stable link IDs retain the last derived
   * home and destination while the supplied endpoints stay unchanged.
   * Inspect the accepted result with getOgrePortalConnection(scene, id).
   * All three options default to false.
   * @type {Map<string,function(object):THREE.Scene|object>}
   */
  sceneManagerFactories = new Map();
  /**
   * Optional HTTP storage catalogues, keyed by resolved directory URL (trailing /).
   * Entries are relative names, including subdirectories for recursive locations.
   * Configure before load/parseAsync: catalogue array/Map membership is copied
   * per operation. Raw archive payload objects remain shared, not deep-cloned.
   * With discoverUserData enabled the same catalogue can list companions
   * next to a scene or model outside mounted locations. Use ./ at the root.
   * @type {Map<string,string[]|Map<string,string|ArrayBuffer|ArrayBufferView|Blob>>}
   */
  resourceIndex = new Map();
  /**
   * Reject unknown elements instead of reporting diagnostics.
   * @type {boolean}
   */
  strict = false;
  /**
   * Convert source up-axis and units to Y-up metres when true.
   * @type {boolean}
   */
  convertCoordinates = false;
  /**
   * Scene default semantics: OgreMax enables looping spline node animations;
   * DotScene defaults to disabled, nonlooping linear node animations.
   * Also selects rotation decoding, repeated field setters and billboard
   * individual-dimension/texture-rectangle rules for the source dialect.
   * OgreMax accepts node animations on sky boxes, domes and planes. The final
   * block on each sky declaration uses the scene's shared animation library.
   * OgreMax 2.x enables each sky family independently and uses the source
   * up axis for box and dome construction.
   * Each draw centres the animated sky on its active camera and retains the
   * animated rotation and scale, including during XML render-texture updates.
   * Explicit XML attributes take precedence. XML models always use OgreMax defaults.
   * @type {'ogremax'|'dotscene'}
   */
  sceneDialect = 'ogremax';
  /**
   * Validate mesh, skeleton and DotScene XML against the bundled OGRE
   * declarations before filtering or assembly. Includes linked resources.
   * Use 'warn' to append E_SCHEMA diagnostics or 'error' to stop at the
   * first discrepancy. Independent of strict and captured at operation entry.
   * OgreMax scenes, models and companion files retain their reader grammar.
   * No external DTD is fetched and no source defaults are inserted.
   * @type {'off'|'warn'|'error'}
   * @default 'off'
   * @see inspectOgreXML
   */
  xmlValidation = 'off';

  /**
   * Mesh DTD used by xmlValidation. The semantic reader accepts legacy
   * texture aliases regardless of the selected reference revision.
   * @type {'current'|'ogre1.7'}
   * @default 'current'
   */
  meshSchema = 'current';
  /**
   * Choose the accepted boolean spellings for OgreMax scenes and models.
   * Canonical mode accepts true and false, ignoring case. OgreMax mode adds
   * 1, 0, yes and no and treats an empty attribute as its field default.
   * Unknown tokens raise E_FORMAT in either mode, independently of strict.
   * The setting is captured at operation entry and applies to referenced
   * models. DotScene, mesh and typed property readers keep their own grammar.
   * @type {'canonical'|'ogremax'}
   * @default 'canonical'
   * @see https://chinese.drivehq.com/folder/p4906403/1245180384.aspx
   */
  sceneBooleanMode = 'canonical';

  /**
   * Control only OgreMax octree and portalConnectedZones payloads. The
   * default reports unknown fields and rejects them in strict mode. The
   * explicit OgreMax reader mode preserves populated declarations as inert
   * data with W_IGNORED_SPATIAL diagnostics even in strict mode. No resource
   * is requested from their contents. Scene.userData.ogreSpatialDeclarations
   * records declarations in XML order after SKIP_OCTREE filtering. DotScene
   * uses its separate octree/binFile grammar independently of this option.
   * @type {'validate'|'ogremax'}
   * @default 'validate'
   */
  spatialDeclarationMode = 'validate';

  /**
   * Choose the transform owner of models referenced by OgreMax scene nodes.
   * In flat mode, root animations and targets bind to the existing host.
   * OgreMax mode inserts an unnamed identity child so root motion and aiming
   * affect only the instance, leaving host objects and tracks independent.
   * Both modes ignore the template root transform. References inside a
   * model reuse their node. Standalone models and DotScene are unchanged.
   * Captured before dependency I/O. Invalid modes throw E_FORMAT.
   * @type {'flat'|'ogremax'}
   * @default 'flat'
   * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1964
   */
  modelRootMode = 'flat';

  /**
   * Select the partition of explicit instancedGeometry managers. The default
   * grid keeps the loader's signed spatial cells and native duplicate matrices.
   * In ogre1.7 mode the entire manager forms one batch at its local origin.
   * Each additional XML batchCount copy has its own visibility, transform,
   * query identity and LOD selection. Use getOgreBatchInstance(manager, index)
   * to address the initial batch (0) or a copy. Source member placements and
   * animation stay shared. Static managers and entity attributes are unchanged.
   * The setting is captured before resource I/O. Invalid modes throw E_FORMAT.
   * @type {'grid'|'ogre1.7'}
   * @default 'grid'
   * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1111-L1164
   * @see https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz
   */
  instanceBatchMode = 'grid';
  /**
   * Select the parent transform applied to XML camera and light positions.
   * The default scales local offsets by the derived parent scale. For OGRE
   * 1.7.4 and 1.8.1, select 'ogre1.8' to rotate the local offset and add
   * the parent origin without stretching the offset. The scene's axis and
   * unit conversion still apply. Owner nodes and bones keep their scale.
   * In legacy mode the tracked camera adds its offset in source world
   * coordinates. The default transforms that offset in the target frame.
   * Node tracking always uses source world space. Legacy mode gives directional
   * lights and point lights at the camera equal shadow selection keys.
   * The default gives directional lights priority. The policy follows objects
   * through model instantiation and cloning, including XML render views.
   * Captured before resource I/O. Invalid modes throw E_FORMAT. Native
   * application cameras and lights are unaffected.
   * @type {'scaled'|'ogre1.8'}
   * @default 'scaled'
   * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp#L403
   * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp#L209
   */
  movablePositionMode = 'scaled';
  /**
   * Choose the OgreMax billboard pool and visibility rules before parsing.
   * The default enforces explicit small pools and filters individual quads by
   * their physical extent. OGRE 1.8 starts with twenty slots, applies distance
   * to the whole set and tests individual pivots using unscaled dimensions
   * when cullIndividual is enabled. DotScene retains its existing policy.
   * Captured before resource I/O. Invalid modes throw E_FORMAT.
   * @type {'conservative'|'ogre1.8'}
   * @default 'conservative'
   * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreBillboardSet.cpp
   */
  billboardMode = 'conservative';
  /**
   * Exporter version to use when its XML omits `ogreMaxVersion`.
   * This identifies the OgreMax exporter independently of the XML format
   * version and the minimum OGRE engine version. A model without its own
   * version uses its referencing document's version when available.
   * Empty selects the historical compatibility defaults for versionless input.
   * From 2.6.3, flag alias vectors use the viewer's query-count insertion
   * index. Access ordered names with getOgreFlagName and masks with combineFlags.
   * DotScene compatibility input keeps its own defaults. The value is
   * snapshotted for the duration of a load or parse operation.
   * @type {string}
   */
  ogreMaxVersion = '';
  /**
   * Create owned XML node-animation states after final assembly. Set false for
   * OgreMax's NO_ANIMATION_STATES workflow: clips/targets/initial states still
   * load and validate, including sky-node clips. updateOgre does not evaluate
   * node animations. The option propagates to referenced models and is
   * snapshotted per operation.
   * Native mesh/skeleton clips and external adapters are unaffected. Call
   * installOgreAnimationStates(result) later to install source-aware playback;
   * an ordinary Three.js mixer alone does not compose OgreMax node deltas.
   * This option is not an XML attribute and does not skip malformed animation
   * input. DotScene duplicate animation names remain errors in either mode.
   * @type {boolean}
   */
  createAnimationStates = true;
  /**
   * Operation-local OgreMaxScene loading mask, default zero (full loading).
   * Combine exported OgreMaxLoadOptions bits with OR. Selection occurs on an
   * owned DOM before parsing skipped scene families or discovering dependencies.
   * Nested model contents remain intact; NO_ANIMATION_STATES propagates and
   * takes precedence over createAnimationStates=true.
   * SKIP_SCENE_LIGHT/CAMERA also select scene bone attachments with null node
   * owners, but not ordinary node-owned or model-created movables. Source scene
   * light creation suppresses SET_DEFAULT_LIGHTING; otherwise the reserved-name
   * and black-ambient fallback applies. Model/adaptor lights do not clear it.
   * NO_EXTERNALS only removes
   * the public external registry; adapters still execute. NO_FILE_SYSTEM_CHECK
   * is inert because this loader uses URLs and never probes a local filesystem.
   * DotScene application is a bridge extension, not an XML grammar assertion.
   * Unknown bits, null, strings, fractional/negative/overflow masks reject before
   * I/O. Masks are not permission to claim unimplemented XML features supported.
   * @type {number}
   * @example
   * loader.loadOptions = OgreMaxLoadOptions.SKIP_SKY | OgreMaxLoadOptions.NO_EXTERNALS;
   */
  loadOptions = 0;
  /**
   * Explicit OgreMax user-data companions for scene, model and material URLs.
   * Keys are resolved owner URLs, with an optional query/fragment. An exact
   * URL wins over a key without the suffix. Values are required XML files,
   * resolved beside the owner or through its mounted resource locations.
   * The map is copied when loading begins. Empty registration makes no extra
   * requests by default. For synchronous parsing pass a second input.
   * @type {Map<string,string>}
   */
  userDataFiles = new Map();
  /**
   * Discover same-basename .userdata.xml companions in known catalogues.
   * Only a sibling of the resolved source is eligible. Explicit userDataFiles
   * entries take precedence. No unlisted network paths are probed. A listed
   * companion is required and malformed XML rejects the operation. The option
   * is captured at asynchronous operation entry. Synchronous parse uses only
   * the companion supplied by the caller.
   * @type {boolean}
   * @default false
   */
  discoverUserData = false;
  /**
   * Convert fixed-function OGRE texture units in source order. The default
   * profile combines colour and alpha independently. A scene assignment
   * resolves by material, technique, pass and textureUnit before image I/O.
   * On meshes with colour_specular, unlit OGRE passes add interpolated RGB
   * after texture evaluation. RGB is clamped to [0, 1] before fog and shadow modulation. Secondary
   * alpha remains available through geometry.attributes.ogreSpecular. It
   * affects neither alpha rejection nor opacity. Lit passes, custom shaders
   * and the StarMade profile retain their own colour handling.
   * Converted passes select XML UV sets 0 through 7 with tex_coord_set.
   * WebGL2 volume draws read the third component for depth. Shorter streams
   * supply zero for omitted components. Missing volume streams fail at draw.
   * A shared target retains independent per-unit addressing and point or
   * linear filtering. Rectangular captures accept tex_border_colour and
   * border addressing, including individual interpolation taps. WebGL1
   * needs fragment derivatives for emulated mixed min/mag filters.
   * Integer targets require a typed program adapter. StarMade opts into
   * normal and emissive map conventions and uses native channels 0 through 3.
   * @see https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html
   * @default 'ogre'
   * @type {'ogre'|'starmade'}
   */
  materialProfile = 'ogre';
  /**
   * XML lighting policy. The default applies OGRE distance and spot attenuation
   * after scene/model assembly; 'three' keeps native Three.js light falloff.
   * Imported native-mode reversed/equal cones receive portable local smoothing;
   * ordinary application lights and native ordered cones remain unchanged.
   * Both modes apply later exporter diffuse/specular masks and ambient-only
   * contribution. Standard-material programs use the selected mode's falloff.
   * Returned roots expose userData.restoreOgreLighting when conversion is active.
   * @type {'ogre'|'three'}
   */
  lightingMode = 'ogre';
  /**
   * Caller-owned material library. An adapter can declare per-pass
   * userData.ogreTextureAliases parallel to ogreTextureSlots. Each non-null
   * alias targets a texture property or a uniform:NAME sampler on a clone.
   * Submesh substitutions are case sensitive. parse() creates URL placeholders
   * and parseAsync()/load() resolve images through the resource operation.
   * @type {Map<string, THREE.Material>}
   */
  materials = new Map();
  /**
   * Optional injected texture transport. The resource loader passes the
   * logical URL as a fifth load() argument for extension detection when
   * the first argument is a mounted blob URL. See exemple/ogre-textures.mjs.
   * @type {THREE.TextureLoader|undefined}
   */
  textureLoader;
  #texturePath = '';
  /**
   * Diagnostics from the last completed operation.
   * @type {Array<object>}
   */
  diagnostics = [];
  /** @param {THREE.LoadingManager} [manager] Application loading manager. */
  constructor(manager) { super(manager); }
  /** @returns {string} Explicit texture directory, or the material directory. */
  get texturePath() { return this.#texturePath; }
  /**
   * Configure an explicit texture directory.
   * @param {string} value Texture base URL.
   * @throws {OgreMaxError} For nonstrings.
   */
  set texturePath(value) { check(typeof value === 'string', 'texturePath must be a string', 'E_RUNTIME'); this.#texturePath = value; }

  /**
   * Load a document and its dependencies. Resource errors reject exactly once.
   * Callback exceptions produce E_CALLBACK diagnostics without changing the outcome.
   * @param {string} url URL relative to setPath(), or an absolute URL.
   * @param {function((THREE.Object3D|object)):void} [onLoad] Completion observer.
   * @param {function(number,number):void} [onProgress] Per-request bytes and total.
   * @param {function(Error):void} [onError] Failure observer, called once.
   * @returns {Promise<THREE.Object3D|object>} Fully loaded scene, model, mesh,
   * skeleton, an OgreUserDataDocument for a .userdata.xml URL, or a resolved
   * OgreUserDataTypes library for a userDataTypes root.
   * @throws {OgreMaxError} E_IO, E_XML, E_FORMAT, E_RANGE or E_UNSUPPORTED.
   */
  async load(url, onLoad, onProgress, onError) {
    const context = beginResources(this, onProgress, onError);
    const sentinel = `OgreMaxLoader:${THREE.MathUtils.generateUUID()}`;
    notify(() => context.configuration.manager.itemStart(sentinel), undefined, context.diagnostics);
    let result;
    try {
      const resolved = resolveURL(url, context.configuration.path);
      result = /\.userdata\.xml$/i.test(resolved.split(/[?#]/)[0]) ? parseOgreUserData(await context.text(resolved), context) :
        await this._build((await openOgreDocument(resolved, context)).root, resolved, context, []);
      await context.waitTextures();
      context.onDispose(() => disposeAnimationStates(result));
      if (context.createAnimationStates) installAnimationStates(result);
      this._activateLighting(result, context);
      context.complete(result);
    } catch (error) {
      context.dispose(error);
      this.diagnostics = context.diagnostics;
      notify(onError, error, this.diagnostics);
      notify(() => context.configuration.manager.itemError(sentinel), undefined, context.diagnostics);
      notify(() => context.configuration.manager.itemEnd(sentinel), undefined, context.diagnostics);
      throw error;
    }
    this.diagnostics = context.diagnostics;
    notify(onLoad, result, this.diagnostics);
    notify(() => context.configuration.manager.itemEnd(sentinel), undefined, context.diagnostics);
    return result;
  }

  /**
   * Parse without I/O. DotScene octree descriptors remain on the scene under
   * userData.ogreSpatialDeclarations until a full parseAsync/load operation.
   * Unresolved meshes stay Mesh objects with skin attributes;
   * scene entities remain placeholders until parseAsync/load resolves dependencies.
   * Mesh XML generated LODs are built synchronously and share vertex/morph state.
   * Manual LODs remain empty Group levels with userData.ogreDeferredLOD.meshname;
   * use parseAsync/load for their resources, skeletons and material dependencies.
   * Skeleton clips with a linked base are reported in deferredBaseAnimations
   * until parseAsync/load resolves their references.
   * Already available material libraries install their full pass streams on
   * native drawables synchronously, with colour/fog preparation before custom
   * uniform binding. This performs no material-script or image dependency I/O.
   * @param {string|XMLDocument} xml XML source or parsed document. Exported
   * models may have a node root. The model root spelling is also accepted.
   * @param {string|XMLDocument} [userDataXML] Separate application data for a
   * scene or model. Standalone sidecars may be read with parseOgreUserData().
   * Custom data types are returned under userDataTypes with deferred includes.
   * @returns {ParsedOgreDocument} Keyed result.
   * @throws {OgreMaxError} Malformed documents or invalid geometry/animation data.
   */
  parse(xml, userDataXML) {
    const context = beginResources(this);
    try {
      context.convertCoordinates = context.configuration.convertCoordinates;
      const selected = selectSceneLoad(validateOgreDocument(documentRoot(xml), context), context.loadOptions);
      const node = selected.nodeName === 'scene' ? attachmentXML(selected, context) : selected;
      const family = node.nodeName === 'node' ? 'model' : node.nodeName;
      context.ogreMaxVersion = attr(node, 'ogreMaxVersion') || context.configuration.ogreMaxVersion;
      check(userDataXML === undefined || family === 'scene' || family === 'model',
        'Separate user data requires a scene or model owner', 'E_FORMAT');
      const sidecar = userDataXML === undefined ? undefined : parseOgreUserData(userDataXML, context);
      let result, targets;
      switch (family) {
        case 'mesh': {
          const data = mesh(node, context);
          // Dependency-free parsing can already use an explicit material
          // library. Unknown names retain the documented deferred fallback.
          for (const object of data.objects) {
            const name = object.userData.materialName;
            if (name && context.materials.has(name)) object.material = meshMaterial(object, context, true);
          }
          const values = readMeshLODValues(data.lod, data.objects);
          if (!values) result = { mesh: data.root };
          else {
            const lod = meshLODContainer(data, values, context);
            for (const level of values.levels) {
              let object;
              if (level.kind === 'generated') object = generatedMeshLOD(data, level, context, object => this._passes(object));
              else {
                object = new THREE.Group(); object.name = `lod:${level.reference}`;
                object.userData.ogreDeferredLOD = { meshname: level.reference };
              }
              lod.addLevel(object, level.distance);
            }
            result = { mesh: lod };
          }
          meshResources.add(data.root); meshResources.add(result.mesh);
          break;
        }
        case 'scene': {
          const structure = validateSceneStructure(node, context);
          const checkedEnvironment = validateEnvironments(node, context);
          const checkedLights = validateLights(node, context);
          const checkedDrawables = validateDrawables(node, context);
          const checkedCameras = validateCameras(node, context);
          const checkedEntities = validateEntities(node, context);
          const checkedAnimations = validateNodeAnimations(node, context);
          const checkedExternals = validateExternalXML(node, context);
          const auxiliary = readSceneAuxiliary(node, context);
          const textureValues = readRenderTextureValues(node, context);
          prepareSceneManager(structure.root.manager, context);
          targets = renderTextures(node, context, textureValues);
          const data = scene(node, context, checkedEnvironment, checkedLights, checkedDrawables, checkedCameras, checkedEntities, checkedAnimations, structure, checkedExternals, auxiliary);
          result = { scene: data.root };
          if (sidecar) bindUserDataCompanion(data.root, sidecar, undefined, data.externalItems);
          targets.bind(data.root, data.sourceFrame);
          break;
        }
        case 'model': {
          context.convertCoordinates = false;
          context.sceneDialect = 'ogremax';
          const data = scene(modelScene(selectModelAttachments(node, context)), context);
          const model = data.root.children[0].children[0];
          model.animations = data.root.animations;
          installOwnedCallback(context, model.userData, 'updateOgre', data.root.userData.updateOgre);
          aliasTargetLinks(model, data.root);
          model.userData.ogreModel = true;
          modelResources.add(model);
          applyModelNamespace(model, '');
          validateObjectNamespaces(model);
          if (sidecar) bindUserDataCompanion(model, sidecar);
          result = { model }; break;
        }
        case 'skeleton': result = { skeleton: skeleton(node, context) }; skeletonResources.add(result.skeleton); break;
        case 'userDataTypes': result = { userDataTypes: readOgreUserDataTypes(node, context) }; break;
        default: throw new OgreMaxError('E_XML', `Unknown root ${node.nodeName}`);
      }
      const value = result[family];
      if (value?.isObject3D) {
        const root = value, drawables = [];
        root.traverse(object => {
          if (object.geometry && object.material && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay) drawables.push(object);
        });
        const configurePass = targets ? material => targets.configureMaterial(material) : undefined;
        for (const drawable of drawables) this._passes(drawable, configurePass, targets ? context.allocated : undefined);
        applyFog(root, context.allocated);
        context.retain(root);
      }
      this.diagnostics = context.diagnostics;
      context.onDispose(() => disposeAnimationStates(value));
      if (context.createAnimationStates) installAnimationStates(value);
      this._activateLighting(value, context);
      context.complete(value);
      bindResourceLifecycle(result, context);
      return result;
    } catch (error) {
      context.dispose(error);
      this.diagnostics = context.diagnostics;
      throw error;
    }
  }

  /**
   * Parse XML in memory and fetch its dependencies.
   * DotScene octree geometry requires an octree adapter for the binary.
   * Synchronous parse only exposes the validated spatial descriptors.
   * Loaded manual mesh LODs retain independent geometry/bones, but the wrapper's
   * assembled clips drive matching skeletal alternate tracks on one native
   * action clock. Its source skeleton helper plans all matching poses before
   * publication. Use the returned wrapper's clips, not separately mixed base
   * clips. Incompatible alternate state names/non-mesh references reject.
   * Camera selection suppresses attachments absent from the alternate skeleton;
   * attachment placement remains on the original entity bones.
   * @param {string|XMLDocument} xml Source document.
   * @param {string} [url=''] Document URL for resolving relative dependencies.
   * A .userdata.xml URL selects the separate data reader. A userDataTypes
   * root resolves its include paths relative to their containing files.
   * @returns {Promise<THREE.Object3D|object>} Same assembled value as load().
   * @throws {OgreMaxError} Parsing, resource or conversion failure.
   */
  async parseAsync(xml, url = '') {
    const context = beginResources(this);
    try {
      check(typeof url === 'string', 'Document URL must be a string', 'E_RUNTIME');
      const result = /\.userdata\.xml$/i.test(url.split(/[?#]/)[0]) ? parseOgreUserData(xml, context) :
        await this._build(documentRoot(xml), url, context, []);
      await context.waitTextures();
      context.onDispose(() => disposeAnimationStates(result));
      if (context.createAnimationStates) installAnimationStates(result);
      this._activateLighting(result, context);
      context.complete(result);
      this.diagnostics = context.diagnostics;
      return result;
    } catch (error) { context.dispose(error); this.diagnostics = context.diagnostics; throw error; }
  }

  /**
   * Bind explicit OgreMax custom-parameter shader uniforms and apply imported
   * attenuation and XML light contributions to the fully assembled graph.
   * A scene's unit conversion is already recorded by scene(); models retain source
   * units. Dependency subtrees are not activated separately, so shared materials
   * and model instances are mapped exactly once for the returned graph.
   * @internal
   * @param {THREE.Object3D|object} root Built scene, model, mesh or skeleton data.
   * @param {Resources|object} context Operation policy and cleanup registrar;
   * legacy contexts without configuration use the loader's lighting mode.
   * @returns {void}
   * @throws {OgreMaxError} Invalid mode, custom uniform mapping or XML lighting coefficients.
   */
  _activateLighting(root, context) {
    const lightingMode = context?.configuration?.lightingMode ?? this.lightingMode;
    check(['ogre', 'three'].includes(lightingMode), 'Unknown lightingMode', 'E_FORMAT');
    if (!root?.isObject3D) return;
    if (root.isScene && (context?.loadOptions & OgreMaxLoadOptions.SET_DEFAULT_LIGHTING)) {
      const parent = root.children.find(object => object.userData.ogreUnitScale !== undefined) || root;
      defaultLighting(root, parent, (root.userData.ogre.attributes.upAxis || 'y').toLowerCase());
    }
    bindOgreCustomParameters(root, context);
    context.onDispose(() => disposeSchemeRuntime(root));
    if (lightingMode === 'three') {
      const restore = applyOgreNativeSpotLighting(root);
      if (restore) context.onDispose(restore);
      const restoreRect = applyOgreRectLighting(root);
      if (restoreRect) context.onDispose(restoreRect);
      registerSchemeRuntime(root, lightingMode);
      return;
    }
    let imported = false;
    root.traverse(object => {
      if (hasLightContributionOverride(object) || ((object.isPointLight || object.isSpotLight) && object.userData.ogreAttenuation)
        || (object.isDirectionalLight && object.userData.ogreSpecularColor)) imported = true;
    });
    const restore = imported ? applyOgreAttenuation(root) : undefined;
    if (restore) context.onDispose(restore);
    const restoreRect = applyOgreRectLighting(root);
    if (restoreRect) context.onDispose(restoreRect);
    registerSchemeRuntime(root, lightingMode);
  }

  /**
   * Build a resource, detecting dependency cycles along the current path.
   * Restore the parent's source dialect, version and coordinate scope on success or failure.
   * @internal
   * @param {Element} node XML root.
   * @param {string} url Canonical source URL.
   * @param {Resources} context Resource ownership and material library.
   * @param {string[]} ancestors Current dependency path.
   * @param {boolean} [linkSource=false] Read a skeleton as a linked key library.
   * @returns {Promise<THREE.Object3D|object>} Built resource.
   */
  async _build(node, url, context, ancestors, linkSource = false) {
    if (!ancestors.length) {
      context.exportBases = resolveExportDirectories(url, context.configuration);
      context.libraryBase = context.exportBases.material ?? baseURL(url);
      context.libraryQueue = context.configuration.materialLibraries.values();
    }
    validateOgreDocument(node, context, url);
    const previous = { sceneDialect: context.sceneDialect, convertCoordinates: context.convertCoordinates, ogreMaxVersion: context.ogreMaxVersion };
    try {
      const isModel = node.nodeName === 'model' || node.nodeName === 'node';
      context.sceneDialect = isModel ? 'ogremax' : context.configuration.sceneDialect;
      context.ogreMaxVersion = attr(node, 'ogreMaxVersion') ||
        (isModel && previous.ogreMaxVersion) || context.configuration.ogreMaxVersion;
      context.convertCoordinates = node.nodeName === 'scene' && context.configuration.convertCoordinates;
      return await this._buildScoped(node, url, context, ancestors, linkSource);
    }
    finally { Object.assign(context, previous); }
  }

  /**
   * Build one document inside the calling operation's temporary source scope.
   * Recursive _build restores the parent's dialect/coordinate policy on success
   * or failure, so a referenced model cannot alter later parent attachments.
   * Immutable configuration and shared ownership/transport remain operation-local.
   * Entity/manual-LOD mesh references and mesh/animation skeleton references
   * resolve only to privately recorded roots of their respective XML family.
   * Public/copied metadata cannot certify a resource type; wrong-family input
   * rejects E_FORMAT before graph attachment, bone binding or track adoption.
   * @internal
   * @param {Element} node XML root.
   * @param {string} url Canonical source URL.
   * @param {Resources} context Original resource transaction, never copied.
   * @param {string[]} ancestors Current dependency path.
   * @param {boolean} linkSource Read a skeleton as a linked key library.
   * @returns {Promise<THREE.Object3D|object>} Assembled document.
   * @throws {OgreMaxError} Invalid source, dependency, ownership or conversion.
   */
  async _buildScoped(node, url, context, ancestors, linkSource) {
    check(!ancestors.includes(url), `Cyclic dependency ${url}`);
    const lineage = [...ancestors, url];
    const directory = baseURL(url);
    if (node.nodeName === 'userDataTypes') return resolveOgreUserDataTypes(node, url, context);
    const loadChild = async (reference, family, animationSource = false) => {
      const { url: target, root: document } = await openOgreDocument(reference, context, directory, family);
      check(!animationSource || document.nodeName === 'skeleton',
        'Linked skeleton reference must resolve to skeleton XML', 'E_FORMAT');
      return this._build(document, target, context, lineage, animationSource);
    };
    if (node.nodeName === 'skeleton') {
      const data = skeleton(node, context);
      const links = [];
      for (const { reference, scale } of data.linkValues) {
        links.push({ data: await loadChild(reference, 'skeleton', true), scale });
      }
      if (links.length) assembleSkeletonAnimations(data, links, linkSource);
      skeletonResources.add(data);
      return data;
    }
    if (node.nodeName === 'mesh') {
      const data = mesh(node, context);
      meshResources.add(data.root);
      const lodValues = readMeshLODValues(data.lod, data.objects);
      context.retain(data.root);
      if (data.skeletonLink) {
        const linked = await loadChild(required(data.skeletonLink, 'name'), 'skeleton');
        check(skeletonResources.has(linked), 'Mesh skeleton reference must resolve to skeleton XML', 'E_FORMAT');
        bindSkeleton(data.root, data.objects, linked);
        context.retain(data.root);
      }
      else check(!data.objects.some(o => o.geometry.hasAttribute('skinIndex')), 'Bone assignments require skeletonlink');
      await this._requireMaterials(data.objects.map(o => o.userData.materialName), url, context);
      for (const object of data.objects) {
        if (object.userData.materialName) object.material = meshMaterial(object, context);
        this._passes(object, undefined, context.allocated);
      }
      if (!lodValues) return data.root;
      const lod = meshLODContainer(data, lodValues, context);
      const manual = [];
      for (const level of lodValues.levels) {
        let object;
        if (level.kind === 'manual') {
          object = await loadChild(level.reference, 'mesh');
          check(meshResources.has(object), 'Manual LOD resource must be mesh XML', 'E_FORMAT');
          manual.push(object);
        }
        else object = generatedMeshLOD(data, level, context, object => this._passes(object, undefined, context.allocated));
        lod.addLevel(object, level.distance);
      }
      integrateManualMeshLODs(lod, manual);
      meshResources.add(lod);
      return lod;
    }
    const isModel = node.nodeName === 'model' || node.nodeName === 'node';
    if (isModel) context.sceneDialect = 'ogremax';
    if (isModel) node = modelScene(selectModelAttachments(node, context));
    else node = attachmentXML(selectSceneLoad(node, context.loadOptions), context);
    check(node.nodeName === 'scene', `Unknown root ${node.nodeName}`, 'E_XML');
    context.convertCoordinates = !isModel && context.configuration.convertCoordinates;
    const structure = validateSceneStructure(node, context);
    const checkedEnvironment = validateEnvironments(node, context);
    const checkedLights = validateLights(node, context, isModel ? 'model' : 'scene');
    const checkedDrawables = validateDrawables(node, context);
    const checkedCameras = validateCameras(node, context, isModel ? 'model' : 'scene');
    const checkedEntities = validateEntities(node, context, isModel);
    const checkedAnimations = validateNodeAnimations(node, context, isModel ? 'model' : 'scene');
    const checkedExternals = validateExternalXML(node, context, true);
    const auxiliary = readSceneAuxiliary(node, context);
    const textureValues = readRenderTextureValues(node, context);
    if (!isModel) prepareSceneManager(structure.root.manager, context);
    const targets = renderTextures(node, context, textureValues);
    // XML resource locations also apply to the explicitly linked sidecar.
    const mountedScripts = await context.locations.mount(node, url, auxiliary.locations);
    const sidecar = await readUserDataCompanion(url, directory, context);
    for (const script of mountedScripts) await this._materials(script, context);
    const externals = children(node, 'externals').flatMap(container => children(container, 'item'));
    for (const item of externals) {
      if (attr(item, 'type') === 'material') {
        // LoadExternalItem overwrites item.file for every child in XML order.
        // An absent/empty final name is a valid empty reference, not a request
        // to load an earlier file or a companion script.
        const reference = attr(children(item, 'file').at(-1), 'name');
        if (reference) await this._materials(reference, context, context.exportBases.material ?? directory);
      }
    }
    const materialNames = [];
    const shadowBlocks = children(child(node, 'environment'), 'shadows');
    for (const shadow of context.sceneDialect === 'dotscene' ? shadowBlocks.slice(0, 1) : shadowBlocks) {
      const { casterName, receiverName } = shadowMaterialNames(shadow);
      materialNames.push(casterName, receiverName);
    }
    for (const target of textureValues) for (const binding of target.materials) materialNames.push(binding.name);
    for (const { node: element, batchMember } of sceneXMLGraph(node)) {
      if (element.nodeName === 'entity' && !batchMember) materialNames.push(attr(element, 'material', attr(element, 'materialFile')));
      else if (['plane', 'billboardSet'].includes(element.nodeName)) materialNames.push(attr(element, 'material'));
    }
    const environment = child(node, 'environment');
    for (const definition of skyDefinitions(environment, usesSkyNodes(environment, context.sceneDialect, context.ogreMaxVersion))) {
      if (bool(definition, 'enable', true, context)) materialNames.push(attr(definition, 'material'));
    }
    await this._requireMaterials(materialNames, url, context);
    context.sceneDialect = isModel ? 'ogremax' : context.configuration.sceneDialect;
    context.deferTargets = true;
    const data = scene(node, context, checkedEnvironment, checkedLights, checkedDrawables, checkedCameras, checkedEntities, checkedAnimations, structure, checkedExternals, auxiliary);
    context.retain(data.root);
    const modelUpdates = [];
    const imported = new Set();
    for (const instance of data.models) {
      const model = await loadChild(instance.modelFile, 'model');
      check(modelResources.has(model), 'Model reference must resolve to an OgreMax model');
      if (isModel) adoptModelAnimations(model, instance.parent);
      else applyModelNamespace(model, instance.parent.name);
      // OgreMaxScene creates an anonymous child with NO_INITIAL_TRANSFORMATION.
      // Nested OgreMaxModel references instead reuse the current model node.
      let owner = instance.parent;
      if (!isModel && context.sceneDialect === 'ogremax' && context.configuration.modelRootMode === 'ogremax') {
        owner = new OgreSceneNode();
        owner.userData.ogre = { tag: 'node', attributes: {} };
        rememberNodeInitialState(owner, true);
        instance.parent.add(owner);
        imported.add(owner);
      }
      for (const clip of model.animations) {
        if (clip.ogreEmptyNodeTargets) clip.ogreEmptyNodeTargets = clip.ogreEmptyNodeTargets.map(uuid => uuid === model.uuid ? owner.uuid : uuid);
        for (const track of clip.tracks) if (track.name.startsWith(`${model.uuid}.`)) track.name = owner.uuid + track.name.slice(model.uuid.length);
      }
      transplantTargetLinks(model, owner, data.root);
      const localChildren = [...owner.children];
      for (const child of [...model.children]) {
        owner.add(child);
        if (!isModel && owner === instance.parent) markModelChild(owner, child);
        imported.add(child);
      }
      retainModelData(instance.parent, model);
      if (isModel) for (const child of localChildren) { instance.parent.remove(child); instance.parent.add(child); }
      data.root.animations.push(...model.animations);
      instance.animations = model.animations;
      modelUpdates.push(model.userData.updateOgre);
    }
    for (const entity of data.entities) {
      const object = await loadChild(required(entity.node, 'meshFile'), 'mesh');
      check(meshResources.has(object), 'Entity mesh reference must resolve to mesh XML', 'E_FORMAT');
      if (!entity.batchMember) setMeshSkeletonBlendMode(object, entity.skeletonBlendMode);
      entity.parent.add(object);
      const renderables = [];
      object.traverse(o => { if (o.userData.materialSlot !== undefined && !o.userData.ogrePass) renderables.push(o); });
      const manualLevels = manualMeshLODResources(object);
      const manualDrawables = new Set();
      const manualMaterialChanges = [];
      for (const [levelIndex, level] of manualLevels.entries()) {
        const levelOverrides = entity.manualOverrides?.[levelIndex];
        const nestedManual = new Set();
        for (const alternate of manualMeshLODResources(level)) alternate.traverse(target => nestedManual.add(target));
        level.traverse(target => {
          if (target.userData.materialSlot === undefined || target.userData.ogrePass) return;
          manualDrawables.add(target);
          if (nestedManual.has(target)) return;
          const subentity = levelOverrides?.[target.userData.materialSlot];
          if (subentity) manualMaterialChanges.push({ target, subentity, materialName: attr(subentity, 'materialName') });
        });
      }
      for (const mesh of renderables) {
        // LoadStaticGeometryEntity/LoadInstancedGeometryEntity create a temporary
        // Entity and read only its mesh, TRS and subentity material overrides.
        if (entity.batchMember) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        } else {
          applyBufferPolicies(mesh.geometry, entity.bufferPolicies);
          mesh.castShadow = bool(entity.node, 'castShadows', true, context);
          mesh.receiveShadow = bool(entity.node, 'receiveShadows', true, context);
          drawableFlags(entity.node, mesh, context);
          const materialName = attr(entity.node, 'material', attr(entity.node, 'materialFile'));
          if (materialName && !manualDrawables.has(mesh)) mesh.material = context.material(materialName);
        }
      }
      const overrides = entity.overrides;
      const lateOrdinaryEntity = !entity.batchMember && usesOgreMaxVersion(context, 4, 4);
      const mainDrawables = renderables.filter(mesh => !manualDrawables.has(mesh));
      const overrideNames = [
        ...overrides.flatMap((sub, index) => mainDrawables.some(o => o.userData.materialSlot === index) ? [attr(sub, 'materialName')] : []),
        ...manualMaterialChanges.map(({ materialName }) => materialName)
      ];
      await this._requireMaterials(overrideNames, url, context);
      for (const [index, sub] of overrides.entries()) {
        const targets = mainDrawables.filter(o => o.userData.materialSlot === index);
        // OGRE applies min(XML override count, actual submesh count). A valid
        // XML slot beyond the mesh is retained while parsing, then ignored.
        if (!targets.length) continue;
        for (const target of targets) {
          const materialName = attr(sub, 'materialName');
          if (materialName || !lateOrdinaryEntity) target.material = context.material(materialName);
          if (sub && !entity.batchMember) target.renderOrder = renderQueue(sub, target.renderOrder, context);
        }
      }
      for (const { target, subentity, materialName } of manualMaterialChanges) {
        if (materialName) target.material = context.material(materialName);
        if (lateOrdinaryEntity) target.renderOrder = renderQueue(subentity, target.renderOrder, context);
      }
      for (const renderable of renderables) this._passes(renderable, undefined, context.allocated);
      for (const { attachment, position, quaternion, scale, movables } of entity.attachments) {
        const bone = sourceSkeletonBone(object, attr(attachment, 'bone'));
        check(bone?.isBone, 'Attachment references unknown bone', 'E_RANGE');
        const anchor = new OgreSceneNode();
        anchor.position.copy(position);
        anchor.quaternion.copy(quaternion);
        anchor.scale.copy(scale);
        anchor.name = attr(attachment, 'name', `attachment:${bone.name}`);
        bone.add(anchor);
        registerMeshLODAttachment(object, anchor, bone);
        data.populateMovables(movables, anchor);
        context.retain(anchor);
      }
      data.root.animations.push(...object.animations);
      entity.parent.animations = object.animations;
    }
    const model = isModel ? data.root.children[0].children[0] : undefined;
    if (model) model.userData.ogreModel = true;
    if (sidecar) bindUserDataCompanion(model ?? data.root, sidecar, imported, data.externalItems);
    for (const { parent } of data.models) inheritModelData(parent);
    for (const declaration of structure.root.spatialDeclarations) {
      if (declaration.mode === 'dotscene') {
        await installDotSceneOctree(declaration, data.sourceFrame, url, context,
          names => this._requireMaterials(names, url, context));
      }
    }
    const externalUpdates = [];
    for (const entry of data.externalObjects) {
      const converted = await externalObject(entry.node.nodeName, entry.node, url, context,
        entry.parent.parent.userData.ogreTerrain, entry.description,
        entry.superseded ? entry.description.userData : entry.parent.userData, entry.worldManager);
      if (entry.superseded) continue;
      if (entry.node.nodeName === 'particleSystem') {
        converted.object.traverse(object => {
          if (!object.geometry) return;
          applyParticleDrawableFlags(entry.description, object);
        });
      }
      if (converted.bspLevel) prepareBspDraws(converted.object, converted.bspLevel);
      else if (entry.parent.userData.ogreTerrainRenderOrder !== undefined) {
        const order = entry.parent.userData.ogreTerrainRenderOrder;
        // Three.js sorts Group order before drawable order. World geometry
        // must share the scene's group order to interleave with XML movables.
        converted.object.traverse(object => { object.renderOrder = entry.worldManager && object.isGroup ? 0 : order; });
      }
      entry.parent.add(converted.object);
      if (entry.worldManager === terrainSceneManagerName) bindTerrainWorldQueries(data.root, entry.parent, converted.heightfield);
      if (entry.worldManager === bspSceneManagerName) bindBspWorld(data.root, entry.parent, converted.bspLevel);
      if (converted.update) externalUpdates.push(converted.update);
    }
    for (const entry of data.externalItems) {
      if (entry.descriptor.type === 'material') continue;
      const updateItem = await resolveExternalItem(entry, url, context);
      if (updateItem) externalUpdates.push(updateItem);
    }
    if (isModel) rebuildModelAnimations(data.root);
    else rebuildSceneAnimations(data.root, context.createAnimationStates);
    if (!isModel || ancestors.length === 0) validateObjectNamespaces(data.root);
    // Node setters precede RTT exclusivity, as in synchronous assembly.
    data.finalize(!isModel || ancestors.length === 0);
    targets.bind(data.root, data.sourceFrame);
    const configurePass = material => targets.configureMaterial(material);
    installMaterialPasses(data.root, context.allocated, configurePass);
    // DotScene entity labels refer to OGRE geometry managers. Recreate their
    // runtime effect without requiring an application-owned OGRE manager.
    const staticGroups = new Map();
    const instanceManagers = new Map();
    data.root.updateMatrixWorld(true);
    for (const entity of data.entities) {
      const instancedName = attr(entity.node, 'instanced');
      if (instancedName) {
        const meshFile = required(entity.node, 'meshFile');
        let manager = instanceManagers.get(instancedName);
        if (!manager) { manager = { meshFile, entities: [] }; instanceManagers.set(instancedName, manager); }
        check(manager.meshFile === meshFile, `Instance manager ${instancedName} references multiple meshes`);
        manager.entities.push(entity);
        entity.parent.userData.ogreDotSceneBatch = { kind: 'instanced', name: instancedName };
        const definition = entity.node.ownerDocument.createElement('instancedGeometry');
        definition.setAttribute('name', instancedName);
        buildBatch(definition, entity.parent, context);
        continue;
      }
      const staticName = attr(entity.node, 'static');
      if (!staticName) continue;
      let group = staticGroups.get(staticName);
      if (!group) {
        group = new THREE.Group();
        group.name = `static:${staticName}`;
        group.userData.ogreDotSceneBatch = { kind: 'static', name: staticName };
        data.root.add(group);
        staticGroups.set(staticName, group);
      }
      // Freeze OGRE's derived world matrix before detaching the source node;
      // attach() would decompose it and can change a nonuniformly scaled pose.
      const world = entity.parent.matrixWorld.clone();
      group.add(entity.parent);
      entity.parent.matrix.copy(world);
      entity.parent.matrixAutoUpdate = false;
      group.updateMatrixWorld(true);
      const definition = entity.node.ownerDocument.createElement('staticGeometry');
      definition.setAttribute('name', staticName);
      buildBatch(definition, entity.parent, context);
    }
    for (const group of staticGroups.values()) mergeStaticGroup(group, context);
    const instanceUpdates = [];
    for (const [name, manager] of instanceManagers) instanceUpdates.push(mergeInstanceManager(data.root, name, manager.entities, context));
    for (const batch of data.batches) {
      const update = buildBatch(batch.node, batch.parent, context);
      if (update) instanceUpdates.push(update);
    }
    const updateInstances = () => { for (const updateInstance of instanceUpdates) updateInstance(); syncMaterialPasses(data.root); };
    updateInstances();
    // Batch builders consume primary geometry only. Recreate complete pass
    // streams on the final baked/instanced outputs, then configure new fog
    // variants before top-level lighting/custom-parameter activation.
    installMaterialPasses(data.root, context.allocated, configurePass);
    applyFog(data.root, context.allocated);
    if (instanceUpdates.length) {
      const beforeRender = data.root.onBeforeRender;
      installOwnedCallback(context, data.root, 'onBeforeRender', function (...args) {
        withResourceLifecycle(data.root, () => { beforeRender.apply(this, args); updateInstances(); });
      });
      installOwnedCallback(context, data.root.userData, 'updateOgreInstances',
        () => withResourceLifecycle(data.root, updateInstances));
    }
    context.retain(data.root);
    const update = data.root.userData.updateOgre;
    let updating = false;
    installOwnedCallback(context, data.root.userData, 'updateOgre', (delta = 0) => {
      check(Number.isFinite(delta) && delta >= 0, 'Invalid update delta');
      check(!updating, 'Recursive scene update', 'E_RUNTIME');
      withResourceLifecycle(data.root, () => {
        updating = true;
        try {
          withTargetRollback(data.root, () => {
            update();
            for (const updateModel of modelUpdates) updateModel(delta);
            for (const updateExternal of externalUpdates) updateExternal(delta);
            updateInstances();
          });
        } finally { updating = false; }
      });
    });
    if (isModel) {
      model.animations = data.root.animations;
      installOwnedCallback(context, model.userData, 'updateOgre', data.root.userData.updateOgre);
      aliasTargetLinks(model, data.root);
      modelResources.add(model);
      applyModelNamespace(model, '');
      return model;
    }
    return data.root;
  }

  /**
   * Refresh selected material passes after applying entity-specific overrides.
   * Each pass inherits the source submesh slot and flags so static/instance
   * managers cannot mistake distinct submesh geometry for identical draws.
   * @internal
   * All dense material slots are prepared independently; repeated identities
   * reuse their variant. Public shader metadata never certifies skinning.
   * @param {THREE.Mesh|THREE.Line|THREE.Points} object Primary draw object.
   * @param {function(THREE.Material):THREE.Material} [configure] - Apply the
   * scene's XML render-texture bindings to a later material pass.
   * @param {Set<THREE.Material>} [allocated] - Owning scene transaction ledger.
   * @returns {void}
   */
  _passes(object, configure, allocated) {
    installMaterialPasses(object, allocated, configure);
  }

  /**
   * Resolve explicitly catalogued scripts before falling back to the owner
   * companion. A script may satisfy several slots or future mesh references.
   * Never derive a path from an arbitrary XML material name.
   * @param {string[]} names - Referenced material names in source order.
   * @param {string} owner - Actual resolved scene, model or mesh URL.
   * @param {Resources} context - Live resource operation.
   * @returns {Promise<void>}
   * @throws {OgreMaxError} For missing mapped declarations or I/O errors.
   * @internal
   */
  async _requireMaterials(names, owner, context) {
    const directory = context.exportBases.material ?? baseURL(owner);
    const wanted = new Set(names.filter(Boolean));
    for (const name of wanted) {
      const script = context.configuration.materialFiles.get(name);
      if (script === undefined || context.materials.has(name)) continue;
      await this._materials(script, context, directory);
      check(context.materials.has(name), 'Mapped script does not define material ' + name, 'E_FORMAT');
    }
    while (names.some(name => name && !context.materials.has(name))) {
      const library = context.libraryQueue.next();
      if (library.done) {
        await this._materials(resourceName(companionURL(owner)), context, directory);
        break;
      }
      await this._materials(library.value, context, context.libraryBase, true);
    }
  }

  /**
   * Parse a material script into the operation's library and track image dependencies.
   * @internal
   * @param {string} reference Script URL or relative resource name.
   * @param {Resources} context Operation resource state.
   * @param {string} [directory=''] Containing scene/mesh directory.
   * @param {boolean} [preserveExisting=false] Keep previously resolved materials during library lookup.
   * @returns {Promise<void>}
   * @throws {OgreMaxError|DotMaterialError} Transport or script conversion error.
   */
  async _materials(reference, context, directory = '', preserveExisting = false) {
    const { url, data: text } = await context.locations.open(reference, directory);
    if (context.materialScripts.has(url)) return;
    const sidecar = await readUserDataCompanion(url, baseURL(url), context);
    const adapter = selectAdapter('material', context);
    const textureBase = context.configuration.texturePath || (context.exportBases.bitmap ?? baseURL(url));
    const list = adapter ? await invokeAdapter(adapter, { ...adapterRequest(url, context), text }, 'material') : materials(text, {
      strict: context.strict, diagnostics: context.diagnostics, profile: context.configuration.materialProfile, allocated: context.allocated,
      textureAssignments: context.textureAssignments,
      textureBase, texture: (name, alias) => alias ? context.aliasDefault(name, textureBase) : context.textureResource(name, textureBase)
    });
    context.retainMaterials(list);
    check(Array.isArray(list) && Array.from(list).every(material => material?.isMaterial && material.name), 'Material adapter must return named materials', 'E_ADAPTER');
    if (sidecar) bindMaterialUserData(list, sidecar, context.borrowed);
    for (const material of list) {
      if (!preserveExisting || !context.materials.has(material.name)) context.materials.set(material.name, material);
    }
    context.materialScripts.add(url);
  }
}

/**
 * OGRE material loader. Syntax parsing is independent of texture I/O.
 * All native techniques retain XML-addressable source indices and named schemes.
 * Default/highest-detail selection supplies each returned surface; selected
 * passes are available in material.userData.passes. GPU programs/device rules
 * remain explicit adaptation boundaries.
 * Configuration is captured before parsing/loading effects. Later changes to
 * policies, registrations or paths affect subsequent operations; injected
 * transport and material objects retain their borrowed identity.
 * @extends THREE.Loader
 */
export class DotMaterialLoader extends THREE.Loader {
  /**
   * Conversion policy for asynchronous loading.
   * @type {'auto'|'native'|'adapter'}
   */
  resourceMode = 'auto';
  /**
   * Required OgreMax sidecars by resolved script URL. Values resolve from
   * the script directory. Each asynchronous load captures its own map.
   * @type {Map<string,string>}
   */
  userDataFiles = new Map();
  /**
   * Discover same-basename .userdata.xml companions in known catalogues.
   * Only a sibling of the resolved source is eligible. Explicit userDataFiles
   * entries take precedence. No unlisted network paths are probed. A listed
   * companion is required and malformed XML rejects the operation. The option
   * is captured at asynchronous operation entry. Synchronous parse uses only
   * the companion supplied by the caller.
   * @type {boolean}
   * @default false
   */
  discoverUserData = false;
  /**
   * Known companion names indexed by resolved script directory, with a
   * trailing slash. Supply relative filenames as an array, or a Map of
   * filenames to in-memory contents. The catalogue is copied at load entry.
   * @type {Map<string,string[]|Map<string,string|ArrayBuffer|ArrayBufferView|Blob>>}
   */
  resourceIndex = new Map();
  /**
   * Optional material-script conversion adapter.
   * Own named callbacks are captured once; malformed/unknown registrations reject
   * before I/O even when native mode bypasses valid registrations.
   * @type {Object<string,function>}
   */
  adapters = {};
  /**
   * Reject unsupported directives when enabled.
   * @type {boolean}
   */
  strict = false;
  /**
   * Interpret texture units in script order. The default profile supports
   * colour_op, colour_op_ex, alpha_op_ex and tex_coord_set 0 through 7.
   * Static scale, scroll and rotation directives use a precomputed texture
   * matrix. Set matrixAutoUpdate to true to resume Three.js field updates.
   * The original slot order is exposed through material.userData.ogreTextureSlots.
   * The parallel ogreTextureAliases array records texture_alias or the unit
   * name, with null for anonymous units. Material set_texture_alias defaults
   * apply before OGRE 1.7 submesh replacements.
   * StarMade selects the emissive and normal map conventions instead.
   * @default 'ogre'
   * @type {'ogre'|'starmade'}
   */
  materialProfile = 'ogre';
  /**
   * Initial resource library.
   * @type {Map<string,THREE.Material>}
   */
  materials = new Map();
  /**
   * Conversion and callback diagnostics.
   * @type {Array<object>}
   */
  diagnostics = [];
  #texturePath = '';
  /** @param {THREE.LoadingManager} [manager] Application resource manager. */
  constructor(manager) { super(manager); this.textureLoader = new THREE.TextureLoader(this.manager); }
  /** @returns {string} Texture directory override. */
  get texturePath() { return this.#texturePath; }
  /**
   * Configure the directory for referenced textures.
   * @param {string} value Texture directory.
   * @throws {DotMaterialError} For nonstrings.
   */
  set texturePath(value) {
    if (typeof value !== 'string') throw new DotMaterialError('E_RUNTIME', 'texturePath must be a string');
    this.#texturePath = value;
  }
  /**
   * Parse without I/O. Textures are placeholders with source URLs in userData.url.
   * @param {string} text Material source.
   * @param {string} [texturePath=''] Base URL for texture placeholders.
   * @param {string|XMLDocument} [userDataXML] Separate material application data.
   * @returns {THREE.Material[]} Selected techniques and their passes.
   * @throws {OgreMaxError|DotMaterialError} Invalid or unsupported script.
   */
  parse(text, texturePath = '', userDataXML) {
    const context = beginResources(this);
    this.diagnostics = context.diagnostics;
    try {
      const sidecar = userDataXML === undefined ? undefined : parseOgreUserData(userDataXML, context);
      const list = materials(text, { textureBase: texturePath, strict: context.strict, diagnostics: context.diagnostics, profile: context.configuration.materialProfile,
        allocated: context.allocated, texture: name => {
          const texture = new THREE.Texture(); context.own(texture);
          texture.userData.url = resolveURL(name, texturePath); return texture;
        } });
      context.retainMaterials(list);
      if (sidecar) bindMaterialUserData(list, sidecar, context.borrowed);
      context.complete(list);
      return list;
    } catch (error) { context.dispose(error); throw error; }
  }
  /**
   * Load material text and wait for every referenced texture.
   * @param {string} url Script URL, relative to setPath().
   * @param {function(THREE.Material[]):void} [onLoad] Success observer.
   * @param {function(number,number):void} [onProgress] Per-request byte progress.
   * @param {function(Error):void} [onError] Failure observer.
   * @returns {Promise<THREE.Material[]>} Materials with loaded textures.
   * @throws {OgreMaxError|DotMaterialError} Resource or parsing error.
   */
  async load(url, onLoad, onProgress, onError) {
    const context = beginResources(this, onProgress, onError);
    let list;
    try {
      const resolved = resolveURL(url, context.configuration.path);
      const sidecar = await readUserDataCompanion(resolved, baseURL(resolved), context);
      const text = await context.text(resolved), adapter = selectAdapter('material', context);
      list = adapter ? await invokeAdapter(adapter, { ...adapterRequest(resolved, context), text }, 'material') : materials(text, { textureBase: context.configuration.texturePath || baseURL(resolved), strict: context.strict, diagnostics: context.diagnostics, profile: context.configuration.materialProfile, allocated: context.allocated, texture: name => context.texture(resolveURL(name, context.configuration.texturePath || baseURL(resolved))) });
      context.retainMaterials(list);
      check(Array.isArray(list) && Array.from(list).every(material => material?.isMaterial && material.name), 'Material adapter must return named materials', 'E_ADAPTER');
      if (sidecar) bindMaterialUserData(list, sidecar, context.borrowed);
      await context.waitTextures();
      context.complete(list);
    } catch (error) { context.dispose(error); this.diagnostics = context.diagnostics; notify(onError, error, context.diagnostics); throw error; }
    this.diagnostics = context.diagnostics;
    notify(onLoad, list, this.diagnostics);
    return list;
  }
}
