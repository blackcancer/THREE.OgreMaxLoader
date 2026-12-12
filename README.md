# OgreMax XML Loader for Three.js

**2.0.0-alpha.9** is a development build of the OGRE/OgreMax XML loader. It converts static and skinned
meshes, skeleton and vertex animations, and common scene elements to Three.js
objects. **Complete OgreMax format coverage is not yet achieved.** See the
[compatibility matrix](docs/COMPATIBILITY.md) for implemented behavior, known gaps,
source references and test limits.

Recovered later-reader XML now includes independent external application records,
entity skeleton blend policies and cylinder/capsule descriptors with strict
preflight and typed dependency guards. Focused/LiSPSM controls and child-plane
precedence now drive native shadows. PSSM draws and samples split atlases
for directional, spot and projected-point lights. The vertex projection path
passed 1,008 exact comparisons with native single-map rendering.
[PSSM projection and limits](docs/SHADOWS.md#pssm-vertex-projection-development-2026-12-11)
[Per-light shadow budgets](docs/SHADOWS.md#per-light-shadow-texture-budgets)
can count individual PSSM splits. `getOgreShadowCascades(light, renderer)`
returns the completed grid, matrices and receiver intervals for adapters.
[Texture shadow fitting](docs/SHADOWS.md#texture-shadows-and-mesh-detail) uses the current mesh detail and bone attachments from the first draw.
Texture shadows publish R16F or R32F depth, or R8 luminance according to
`useDepthTexture`. [Source renderer selection](docs/SHADOWS.md#source-depth-precision)
uses `sourceRenderSystem.name` to choose depth precision. Compatible WebGL1
devices use RGBA16F or RGBA32F. The packed depth fallback also filters inclined
receivers per texel on WebGL2 and compatible WebGL1 devices.
[Depth filtering and device limits](docs/SHADOWS.md#packed-depth-filtering-and-device-limits)
`getOgreShadowTexture(light, renderer)` exposes the generated map to custom
receivers. Failed caster passes invalidate their updated maps until the next
successful draw. See [shadow map lifecycle](docs/SHADOWS.md#shadow-map-lifecycle).

The exported `TerrainSceneManager` choice creates a named terrain
node and applies XML orientation and world queue rules to adapter-decoded
resources. `BspSceneManager` uses the root terrain reference to load adapter-decoded
world geometry with per-view visibility and solid-brush queries. Versioned portal
and octree payload grammar remains open.
[Terrain](docs/TERRAIN.md#standalone-terrain-and-scene-managers) · [BSP scene manager](docs/SCENE-MANAGERS.md#bsp-world-geometry) · [Current XML inventory](docs/XML-COVERAGE.md)

The [consolidated XML development map](docs/XML-COVERAGE.md) covers scene, model,
mesh and skeleton together, with current evidence and a finite list of remaining
V2 blockers. It distinguishes real native effects, explicit non-XML adapters,
source no-ops and explicit [native/conversion pixel policies](docs/PIXEL-FORMATS.md),
without claiming unavailable desktop precision or untested GPU capabilities.

All ten mesh primitive operations, including adjacency, now have native assembly
with generated LOD, deformation and batch/RTT integration.
[Camera controls](docs/LOD.md#camera-controls) configure distance cutoffs,
alternate observers and reference viewport scaling. See the
[source encoding and external-program boundaries](docs/PRIMITIVE-TOPOLOGIES.md).

Successful results can be explicitly unloaded with `disposeOgreResources(result)`
(or a graph's `userData.disposeOgreResources()`). Borrowed inputs survive; owned
controllers and recorded resources, including detached objects, are released.
See [resource lifetime and boundaries](docs/RESOURCE-LIFECYCLE.md).

After context loss, refresh XML targets on the restored device. The
[recovery example](docs/RESOURCE-LIFECYCLE.md#restored-webgl-contexts)
also covers caller-owned textures and `withOgreRestoredContextCleanup`.

## Install and verify locally

```bash
npm ci
npm run coverage
npm run docs
npx playwright install chromium
npm run test:browser
```

The package is private and is not presented as an already-published npm package.
The tested Three.js peer version is **0.160.0**. Node.js 20.11+ is used for development
tools. Browser applications provide Three.js through their bundler or import map.
For an unbundled browser import map, map both `three` and `three/addons/` to the
same Three.js installation; static geometry consolidation uses its official
`BufferGeometryUtils` addon.

Coverage thresholds are **100% lines, branches, statements and functions** across
all production JavaScript. HTML reports are generated in `coverage/`; JSDoc is
generated in `docs/api/`. Browser test output is in `test-results/`.

## Usage

```js
import * as THREE from 'three';
import { OgreMaxLoader, updateOgreBillboards, updateOgreTransparency } from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
loader.setPath('/models/');
loader.materialProfile = 'starmade'; // only for assets following this profile

const imported = await loader.load('PlayerMdl.scene');
const scene = new THREE.Scene();
scene.add(imported);
scene.background = imported.background;

// Animations address the actual imported objects, including all submeshes.
const mixer = new THREE.AnimationMixer(imported);
mixer.clipAction(imported.animations[0]).play();
```

Imported point and spot lights use OGRE distance and cone attenuation by default
after the scene and its dependencies have been assembled. Set
`loader.lightingMode = 'three'` before loading to keep native Three.js falloff.
The returned root exposes `userData.restoreOgreLighting()` when XML lighting
was activated. Restore it before replacing materials or rebuilding the graph;
`applyOgreAttenuation(root)` can then apply the conversion again. Calling that
helper on an already converted root returns the existing restore function.

In the animation loop, call `mixer.update(deltaSeconds)`. If track targets are used,
also call `imported.userData.updateOgre()` after updating object transforms.

Set `loader.billboardMode = 'ogre1.8'` before loading to use a minimum
twenty-slot pool, shared set rendering distance and source individual
culling radii. See [billboard visibility and shadows](docs/BILLBOARDS.md#set-visibility-and-shadow-views)
for the default behavior and frustum limits.

An imported scene rendered directly refreshes XML billboard sorting and group
frustum bounds and transparent mesh-extreme ordering automatically.
When it is nested in a caller-created scene, as in the example above, or when a
`.model` is imported, call `updateOgreBillboards(scene, camera)` immediately
before each `renderer.render(scene, camera)`; the camera and moved parent
transforms affect the ordering; live billboard position/scale edits also need
the bounds refreshed:

```js
updateOgreBillboards(scene, camera);
updateOgreTransparency(scene, camera);
renderer.render(scene, camera);
```

The runnable [example](exemple/index.html) uses the bundled PlayerMdl resources.
For scenes with XML render textures, call
`imported.userData.updateOgreRenderTextures(renderer, undefined, camera)` before
the main render. An explicit camera in the XML takes precedence over the
application camera. [Render-target lifecycle and bindings](docs/RENDER-TEXTURES.md).
Serve the repository over HTTP; opening it directly through `file://` is not supported.

## API

Use `renderOgreScene(renderer, scene, camera)` after updating animations to
render [large XML pose and morph sets](docs/MESH-XML-INVENTORY.md#simultaneous-vertex-influences).
A direct Three.js r160 WebGL1 draw can omit contributions beyond eight
position targets or four targets with normals.

For source-weighted mesh playback, `OgreMeshAnimationMixer` accepts the original
loaded animated mesh/LOD resource and retains native clipAction, fades/loops/warps
while applying XML bone composition, unnormalized pose accumulation and
last-enabled morph selection. `OgreSkeletonAnimationMixer` retains its skeletal
constructor contract and uses the same combined evaluator. Both are optional,
not global patches or replacements for the scene's XML node controller.
Source pose normals finalize before skinning and follow generated LOD/pass
streams, material schemes and baked geometry snapshots without altering native
base/delta data; ordinary native mixing remains unchanged until source update.
Animated batch stand-ins retain source pose visibility and the original skin
binding across independent placements, generated LODs and additional passes.
Frozen skeletal geometry also bakes tangents while preserving handedness.
Static geometry bakes normals, tangents and explicit binormals with the source
inverse-scale/rotation rule; finite planning and temporary-resource cleanup are
shared by explicit managers and entity/@static consolidation.
Transparent billboard sets and additional passes retain contiguous source
ordering within XML queue priorities, including enclosing application scenes
updated through `updateOgreBillboards`.
See [source-aware mesh playback and limits](docs/SKELETON-BLENDING.md#source-aware-threejs-action-mixer).

| API | Contract |
| --- | --- |
| `load(url, onLoad?, onProgress?, onError?)` | Promise resolving to a Scene, mesh Group/LOD, model Group, or skeleton data. Waits for required textures. |
| `parse(xml)` | Synchronous, no I/O. Returns `{ scene }`, `{ mesh }`, `{ model }`, or `{ skeleton }`. Mesh generated LODs are assembled; manual levels are empty Groups marked `userData.ogreDeferredLOD.meshname`. Entity/model/skeleton/material/texture dependencies remain unresolved. |
| `parseAsync(xml, sourceURL)` | Resolve dependencies for an in-memory document and return the assembled object. Manual mesh LOD wrappers expose combined native clips/source skeleton helpers and camera-selected attachment filtering; see [LOD integration and limits](docs/LOD.md#manual-animation-and-attachment-integration). |
| `getOgrePose(meshRoot, key)` | Find the first exact XML name or a global numeric pose index. Returns the local slot and live primary draws. [Pose identity](docs/MESH-XML-INVENTORY.md#pose-identity-and-animation-channels) |
| `prepareOgreSkinnedMaterial(draw, material)` | Create a caller-owned replacement for an already bound skinned drawable. Loader-selected materials are prepared automatically. [WebGL1 requirements](docs/SKINNED-LINES.md#webgl1-skeletal-rendering) |
| `getOgreFlagName(scene, kind, bit)` | First name for a query or visibility bit, including after native clone or JSON restoration. [Versioned aliases](docs/FLAGS.md#alias-declarations) |
| `combineFlags(aliases, names)` | Combine scene alias Map entries into an unsigned mask for camera layers or scene queries. |
| `getOgreSubMesh(meshRoot, name)` | Exported XML alias lookup, including many-to-one aliases and repeated-name last destinations. Accepts cloned/JSON-restored mesh roots or loaded LOD wrappers (full-detail level). Uses source indices, not cosmetic object names. Pass the specific mesh root, not a containing scene/model. |
| `updateOgreBillboards(root, camera)` | Refresh camera-dependent XML billboard sorting and group bounds before rendering a model or imported scene nested in an application graph; imported scenes rendered directly do this automatically. |
| `queryOgreScene(root, query, options)` | Query movable bounds using XML masks. Legacy terrain ray queries can also return a surface point from adapter-decoded heights. [Query contract](docs/SCENE-QUERIES.md) |
| `OgreQueryType` | [Factory type bits and registry order](docs/SCENE-QUERIES.md#factory-type-bits-and-ordering) for spatial queries. |
| `findOgreZoneForPoint(scene, point)` | Find the smallest [PCZ enclosure](docs/SCENE-MANAGERS.md#enclosures-and-sky-selection) around a world point. |
| `getOgreBatchInstance(manager, index = 0)` | Get a live OGRE 1.7 batch controller by creation index. Returns undefined for grid managers and absent copies. |
| `getOgrePortalConnection(scene, id)` | Inspect an accepted [moving PCZ connection](docs/SCENE-MANAGERS.md#moving-portals) without advancing traversal. |
| `getOgreZoneMembership(scene, owner)` | Read the last tracked home and visitor zones without advancing motion. |
| `getOgreQueryBounds(root)` | Obtain owned movable bound records, including source camera/light origins, billboard defaults, imported base Mesh bounds and [explicit geometry regions](docs/SCENE-QUERIES.md#explicit-geometry-regions). |
| `updateOgreTransparency(root, camera)` | Refresh transparent-object ordering from XML submesh extremes (nearest transformed point) and source-default squared camera distance before rendering an externally nested graph; imported scenes rendered directly do this automatically. `camera.userData.ogreSortMode = 'depth'` selects OGRE's squared view-axis alternative. [Secondary views](docs/MESH-XML-INVENTORY.md#transparent-extrema-and-secondary-views) restore the enclosing draw order. |
| `exportDirectories` | Optional [OgreMax export folders](docs/RESOURCE-LOCATIONS.md#ogremax-export-directories) relative to the entry document. |
| `materialLibraries` | Search shared scripts on demand. See the [Maya scene example](docs/RESOURCE-LOCATIONS.md#shared-scripts-and-maya-exports) with optional TGA and TIFF decoding. |
| `materialFiles` | Map exact material names to separately exported scripts. |
| `texturePath` | Explicit native texture directory. Defaults to the Bitmap export folder or the script directory. |
| `materialProfile` | `'ogre'` by default. Unlit passes add [secondary vertex RGB](docs/MESH-XML-INVENTORY.md#secondary-vertex-colour) after texturing. `'starmade'` enables _nrm and emissive-unit conventions. |
| `materials` | Caller-owned Map of material names to Three.js materials. |
| `discoverUserData` | Defaults to `false`. Load listed sibling `.userdata.xml` files from catalogues and archives. Explicit registrations take priority. |
| `userDataFiles` | Map of resolved scene, model or material URLs to required `.userdata.xml` companions. See [separate user-data exports](docs/EXTERNAL-XML.md#separate-user-data-exports). |
| `sceneManagerFactories` | Operation-local Map of trusted synchronous category/exact-name factories returning fresh Three.js scenes; [manager contracts](docs/SCENE-MANAGERS.md) and [PCZ traversal, motion and lighting](docs/SCENE-MANAGERS.md#portal-connected-zones). |
| `resourceMode` | `'auto'`, `'native'`, or `'adapter'` selection for external-resource conversion. |
| `resourceIndex` | HTTP directory catalogues for XML resourceLocations; see [storage lookup](docs/RESOURCE-LOCATIONS.md). |
| `adapters` | Explicit [binary mesh and skeleton conversion](docs/ADAPTERS.md#binary-mesh-and-skeleton-conversion), material scripts, terrain, particles, octrees, external items and storage/archive contents; see [adapter contracts](docs/ADAPTERS.md). |
| `convertCoordinates` | False preserves source units/up-axis. True converts scenes to Y-up metres through a parent transform. |
| `spatialDeclarationMode` | `'validate'` by default. `'ogremax'` preserves ignored OgreMax spatial data with warnings. DotScene octree XML uses a [separate binary adapter](docs/ADAPTERS.md#dotscene-octree-binary). |
| `sceneDialect` | `'ogremax'` (default) or `'dotscene'` source semantics for animation defaults, rotation decoding, repeated fields and billboard dimensions/rectangles; see [animations](docs/ANIMATIONS.md) and [billboard field rules](docs/BILLBOARDS.md). |
| `movablePositionMode` | `'scaled'` (default) includes the parent scale in camera and light offsets. Select `'ogre1.8'` for [OGRE 1.7/1.8 placement](docs/SCENE-FRAMES.md#camera-and-light-offsets) and [camera tracking](docs/CAMERAS.md#tracking-and-coordinate-conversion), including directional shadow ties. |
| `instanceBatchMode` | `'grid'` (default) retains spatial cells. Use `'ogre1.7'` for one full initial batch and independent additional copies. [Example](docs/SCENE-QUERIES.md#ogre-17-batch-instances) |
| `modelRootMode` | `'flat'` (default) binds model root motion to the scene host. Use `'ogremax'` for independent model motion, aiming and cube captures. [Model ownership](docs/MODEL-NAMES.md#scene-model-transform-ownership) |
| `sceneBooleanMode` | `'canonical'` (default) accepts true and false. Set `'ogremax'` for 1, 0, yes, no and empty attribute defaults in OgreMax scene and model settings. [Boolean handling](docs/XML-COVERAGE.md#scene-and-model-booleans) |
| `ogreMaxVersion` | Exporter version for OgreMax XML without a declared version. Empty uses legacy compatibility defaults. Referenced models can inherit their source document's version. [Versioned flags and ordering](docs/FLAGS.md#versioned-movable-masks) |
| `sourceRenderSystem` | Select [legacy OpenGL texture formats](docs/PIXEL-FORMATS.md#ogre-18-opengl-render-textures) with `textureBackend: 'ogre1.8-gl'`. Optional renderer name, [source windows and capabilities](docs/PIXEL-FORMATS.md#source-render-windows) for omitted XML pixel formats and [shadow size selection](docs/SHADOWS.md#source-shadow-texture-size). |
| `lightingMode` | `'ogre'` (default) activates imported point/spot distance and cone attenuation; `'three'` keeps native falloff. See [lighting contract](docs/LIGHTING.md). |
| `meshSchema` | `current` (default) or `ogre1.7` for structural validation. The mesh reader supports [legacy texture aliases](docs/MESH-XML-INVENTORY.md#submesh-texture-aliases) in both modes, including indexed shader slots such as `uniform:images[1]`. |
| `xmlValidation` | `off` (default), `warn` or `error` for [offline mesh, skeleton and DotScene validation](docs/XML-VALIDATION.md). Use `inspectOgreXML(xml)` for a standalone report. |
| `strict` | Reject reported unsupported features instead of collecting diagnostics. Not complete schema validation. |
| `diagnostics` | Unsupported-feature and callback-exception details from the last completed operation. |

`DotMaterialLoader` exposes `load`, `parse`, `texturePath`, `materialProfile`,
`strict` and `diagnostics`. Its synchronous `parse` creates texture placeholders
with source URLs in `texture.userData.url`; use `load` to fetch the images.
Its asynchronous `load` also supports `resourceMode`, a material adapter,
`resourceIndex`, `discoverUserData` and `userDataFiles`. `OgreMaxLoader.parse(sceneXML, userDataXML)` pairs the data in
memory. `parseOgreUserData(userDataXML)` reads a companion by itself.
Load a `.userdatatypes.xml` library with `OgreMaxLoader.load` to resolve its
includes, enums and classes. `parseOgreUserDataTypes` reads local definitions
in memory. [Custom data types](docs/EXTERNAL-XML.md#custom-user-data-type-definitions)
Native material conversion now retains all techniques and named schemes for XML
render-texture bindings. `getOgreMaterialTechnique(material, index)` resolves a
declared technique independently of the ordinary Default surface. RTT scheme
updates stage the selected technique's pass stream and restore it afterwards.
This development follow-up awaits tests and full renderer qualification; see
[render texture contracts](docs/RENDER-TEXTURES.md#material-programs-and-schemes).

`setPath`, `setWithCredentials`, `setRequestHeader`, `setCrossOrigin` and
`LoadingManager.setURLModifier` follow Three.js loader conventions. Request headers
and credentials apply to text requests; browser image requests use crossOrigin
rather than arbitrary request headers.

Callbacks are observers. A callback exception becomes an `E_CALLBACK` diagnostic
and cannot turn success into resource failure. Progress reports per-request bytes,
not a global percentage. If callbacks are used, still consume the returned promise:

```js
loader.load('level.scene', onLoad, onProgress, onError).catch(handleFailure);
```

Stable exported errors: `OgreMaxError`, `DotMaterialError`. Important codes are
`E_IO`, `E_XML`, `E_FORMAT`, `E_RANGE`, `E_UNSUPPORTED`, `E_RUNTIME` and `E_ADAPTER`.

Use `getOgreMovablePlane(scene, name)` and `getOgreShadowOptimalPlane(scene)`
to edit reflection and shadow equations in XML units before a view update.
[Live plane equations and conversion](docs/PLANES.md#live-reflection-and-shadow-equations)

`getOgreObjectByName(root, name, namespace = 'movable')` distinguishes XML node,
movable and camera namespaces, including legal same-labelled owners/children.
The camera namespace also includes detached cube faces on live scenes.
The default OGRE profile combines [ordered texture units](docs/RENDER-TEXTURES.md#ordered-texture-units)
in a mesh pass. A scene can bind 2D views, cube reflections and WebGL2
[volume textures](docs/RENDER-TEXTURES.md#mesh-uvw-and-volume-textures) by XML
index, including units reserved without a filename in the material script.
Use `tex_coord_set 0` through `tex_coord_set 7` to select an XML mesh stream.
Two units can [sample the same capture](docs/RENDER-TEXTURES.md#independent-sampling-of-a-shared-capture)
with different point or linear filters and address modes.

Program adapters can map XML texture units to individual uniforms or to
array entries such as `uniform:views[0]`. Managed frames check the actual
linked sampler type before upload. See [sampler bindings](docs/RENDER-TEXTURES.md#indexed-program-samplers).

Set [`loader.renderTextureClipping = 'ogremax'`](docs/RENDER-TEXTURES.md#mirror-depth)
before loading a scene to clip perspective reflections through the projection
matrix, including shaders that omit Three.js clipping chunks.

Set [`loader.renderTextureVisibility`](docs/RENDER-TEXTURES.md#source-visibility-policies)
to `ogremax2008` or `ogremax2011` for the readers' persistent visibility
changes. The default `scoped` mode restores flags after each capture.
Use `loader.renderTextureCamera` to supply a view before XML lookup.
[Camera selection and face orientations](docs/RENDER-TEXTURES.md#named-cube-cameras-and-application-views)
Scene empty-name defaults, duplicate guards, typed RTT references, nonrecursive
reference hiding and clone/JSON lookup limits are documented in
[object naming and bindings](docs/OBJECT-NAMES.md).
Nested models use one outer namespace, including empty movable/animation names;
model animation creation replays referenced roots and children before host
declarations. See [model namespace contracts](docs/MODEL-NAMES.md).
Scene/model node libraries replay XML creation order; scene-first names suppress
later model tracks, while model-first scene declarations reject duplicate state
creation. See [animation library interactions](docs/ANIMATION-LIBRARY.md) for
errors, recovery and native resource clips. Set `createAnimationStates = false`
for library-only loading (OgreMax `NO_ANIMATION_STATES`); exported
`installOgreAnimationStates(graph)` installs source-aware playback later.
Idempotent installation, pose-preserving disposal/reinstall, per-operation
configuration and DotScene extension rules are documented in
[animation loading and lifecycle](docs/ANIMATION-POLICY.md).
The frozen `OgreMaxLoadOptions` constants expose all sixteen historical scene
loading bits through operation-local `loadOptions`: selected dependency families,
external callbacks versus registry storage and source default lighting. Selection
does not waive unimplemented XML. See [loading policy](docs/LOAD-OPTIONS.md) and
the additional `npm run test:browser:loading` WebGL recipe.
Scene-level lights, OgreMax cameras and external holders use the coordinate
conversion frame without nodes-container TRS; DotScene cameras retain nodes
ownership. Scene-reader light creation suppresses default lighting, unlike model
or adapter creation. Scene bone light/camera skip masks follow source null-node
ownership. See [scene frames](docs/SCENE-FRAMES.md) and the additional
`npm run test:browser:frames` recipe (864 imported/native frame pairs).
Loaded node TRS remains unchanged until an explicit animation update. OgreMax
scene/model initial-state rules select identity or a host snapshot, distinct
from the loaded pose; call `updateOgre(0)` for the first zero-time frame. See
[initial-state contracts](docs/NODE-INITIAL-STATE.md).

Texture shadow receipt now respects source technique first-pass collections,
including blended depth-writing solids and mixed material slots. Native material
conversion preserves diffuse alpha without implicit blending. The additional
`npm run test:browser:receivers` recipe and remaining stencil/queue/caster/material
boundaries are documented in [receiver partition](docs/SHADOW-RECEIVERS.md).

Stencil volume geometry, two-pass counting materials and a framebuffer
counting/modulation primitive and modulative queue controller are available as
development helpers. Explicit perspective infinite extrusion and per-fragment
far closure are implemented but unqualified. XML stencil techniques now select
real frame routes. Both techniques draw into the selected XML texture
attachment and retain colour/depth when requested. Orthographic infinity,
unrestricted clipping and broader source/controller combinations remain open.
See [stencil development status](docs/STENCIL-SHADOWS.md).
Current source-selection development additionally shares imported Mesh/entity
bounds, external view/light caster wedges, squared-radius far filtering and
object-space finite extrusion with positional scale inflation. Native-route
WebGL diagnostics retain off-view shadows and remove them at the source cutoff,
including nested mirrored RTTs; complete plugin/batch/skeleton/device equivalence
and the postponed regression/coverage qualification remain open.
The additive frame controller now combines ambient/per-light/decal queues,
reversible light selection, owned HDR depth/stencil accumulation and final colour
output. XML scenes use exported `renderOgreScene(renderer, scene, camera)` or
`scene.userData.renderOgreScene(renderer, camera)`, not a single native render.
The standalone HDR frame normally copies colour only. Compatible WebGL2 depth
targets can request depth transfer. XML RTTs use the same queue controller
directly in their own attachments.
New tests and coverage are
currently deferred; these additions are not a qualified V2 release.

Scene/root/node/target descriptions validate selected structure, data, units,
aliases and binding input before public resource effects; graph references still
resolve after population. OgreMax and DotScene selection/default rules remain
distinct. See [structural contracts and limits](docs/SCENE-STRUCTURE.md).
Model instance target roots/references are rebound after adoption; repeated
trackers use their last setter. Late controller failures restore owned target
orientations and XML animation poses/clocks, but not application/adapter state
or dispatched events. See [target lifecycle](docs/TARGET-LIFECYCLE.md).

Entity/plane hardware-buffer hints, repeated XML defaults and observed GPU update
boundaries are documented in [buffer policy rules](docs/BUFFER-USAGE.md).
Ordinary versus manager entity validation and deferred mesh policy reuse are
documented in [entity description rules](docs/ENTITIES.md).
Their shared CPU decoders now preflight selected entity descriptions before
public scene RTT/archive/material/mesh effects, including nested application
data and bone attachment transforms. Both parse paths reject malformed active
transforms before requesting a mesh. Bone names resolve after skeleton loading. Reduced temporary-manager rules remain
distinct; resource-dependent errors and unrelated XML families validate separately.

Node animation descriptions also preflight before scene resource effects, with
source OgreMax clock/mode defaults and repeated model-vector carry/reset/order.
DotScene required fields remain distinct; see [node XML rules](docs/ANIMATIONS.md#node-xml-description-stage).

## Migration from 1.1.1

- Planes and billboards now share CPU decoders with preflight before RTT/archive/
  material dependencies, preserving source setter selection and borrowed materials.
  Checked definitions emit diagnostics once; deferred definitions still validate.
  Material-dependent opacity and other families retain separate guards; see
  [drawable XML scope](docs/DRAWABLE-XML.md).
- OgreMax planes without upVector now use source +Z when nonparallel to their
  normal, preserving the source skew basis and UV orientation. Explicit parallel
  bases reject before allocation. A normal parallel to the omitted default keeps
  the established automatic-frame extension, marked ogrePlaneDefaultUpFallback;
  supply an explicit valid up vector for source geometry. DotScene is unchanged.
  See [plane defaults and limits](docs/PLANES.md).
- OgreMax models use source light defaults +Z and castShadows=false; scenes retain
  -Z/true. A model camera without normal applies its default -Z after rotation,
  while explicit zero retains rotation. Model numeric preflight always uses
  OgreMax, independent of the host scene dialect. See the constructor/default
  table in [lighting scope](docs/LIGHTING.md).
- Camera constructor values, TRS, flags and application data now share a CPU-only
  decoder before native camera allocation and public target/archive/material/
  dependency effects. Recognized owners and deferred validation retain exact-once
  diagnostics; graph references and DotScene target numbers still validate later.
  See [camera-family preflight and limits](docs/CAMERAS.md#shared-camera-family-preflight).
- Model spots retain source inner40°/outer30°/falloff1 defaults. Explicit inverted
  cones are valid rather than sorted or rejected; OGRE-mode rendering preserves
  the source signed cosine equation, including off-axis illumination. Native-mode
  reversed/equal imported cones have explicit local smoothing; shadow/controller
  combinations remain unqualified;
  see [lighting scope](docs/LIGHTING.md).
- Native imported spot material variants preserve ordinary lights, native falloff
  and global shaders while defining reversed/equal cone boundaries. The exported
  applyOgreNativeSpotLighting helper supports reapplication; per-draw masks follow
  visibility/layers/shadow-map priority, and ordered restore preserves material/
  array edits. See [lighting scope](docs/LIGHTING.md) for numerical/lifecycle limits.
- Imported rectangular lights use local Standard/Physical variants that repair
  axial LTC rendering in both lighting modes. The exported applyOgreRectLighting
  helper permits explicit reapplication; restoreOgreLighting removes owned layers
  in order and preserves application material/array edits. Native-only graphs
  and global shaders are unchanged; see [lighting scope](docs/LIGHTING.md).
- Light numeric constructor values and flags now preflight before scene resources
  through a shared decoder. GPU-overflow power/RGB/radiance and underflow/overflow
  rectangle sizes reject; empty attenuation/cone tokens still inherit source
  state. Rectangle normal normalization accepts tiny/large finite magnitudes.
  The native r160 exactly axial LTC limitation is corrected locally as described above.
- XML directional/spot illumination uses the source owner orientation without
  inherited scale or light-local rotation. Live aiming edits
  `light.userData.ogreLightDirection`, not the owned native target position.
  This also applies in Three.js falloff mode. Native application lights retain
  ordinary target aiming; light/scene clones own their imported targets once.
  Light/transform grammar and data preflight before scene dependencies; see
  [lighting scope and remaining gates](docs/LIGHTING.md).
- The module imports `three` from the application; it no longer imports its own CDN copy
  or enables the global Three.js cache.
- Meshes consistently have Group roots, even with one submesh. Static objects are
  Mesh, not unbound SkinnedMesh. Weighted triangle objects become SkinnedMesh only
  after skeleton validation and binding.
- Missing mesh `usesharedvertices` selects dedicated geometry, matching OGRE's
  reader despite the DTD's true default. Set it explicitly to `true` when a
  submesh must borrow shared positions and root bone assignments.
- Shared data with no rendered consumer retains converted geometry JSON and
  animation records in `userData.ogreDormantSharedVertexData`. Its live clips are
  no-ops for that target; this adds no renderable or missing native binding.
  Dynamically attaching consumers/rebuilding controllers is not yet qualified.
- Animations are available at the imported root. Bind a separate AnimationMixer
  there for skeleton/vertex clips without XML node states; XML node states use
  their owned actions and `updateOgre`.
- OgreMax scene/model node keys are deltas from each node's initial pose;
  skeleton keys remain relative to their rest pose. Model-instance root TRS
  comes from the instance node.
- XML-enabled node animations advance through `updateOgre(deltaSeconds)`; do not
  play the same node action through a second mixer. OgreMax defaults to enabled,
  looping spline animations; `sceneDialect = 'dotscene'` selects DotScene defaults.
- The OgreMax `materialFile` entity attribute denotes a material name, despite its
  spelling; material scripts are loaded through externals or companion resolution.
- The old implicit StarMade material interpretation is now an explicit profile.
- Overrides apply to actual renderables per entity, including nested mesh groups.
- Same-basename companion material files remain supported. Explicit material
  externals and caller material maps avoid relying on that convention.
- More than four positive bone influences discard the smallest weights, removing
  earliest equal ties and preserving retained XML order. Repeated vertex/bone
  pairs are valid independent slots. Float32 normalization follows OGRE's epsilon;
  malformed numbers, negative/zero-only weights and missing resources reject.
- An omitted XML bone `weight` contributes zero, following the OGRE reader
  rather than its DTD default one. Explicit empty/malformed weights reject;
  selected nonempty blocks still require positive influence at every vertex.
- Shared submeshes take bone assignments from the mesh root; nonempty private
  assignments reject rather than overriding those weights. Empty XML containers
  are no-ops and do not create skin buffers or require a skeleton.
- Explicit zero-vertex geometries and meshes with no submeshes are valid source
  resources, not parse errors. They emit no geometry. Empty pose/morph targets
  validate normally, retain `ogreEmptyVertexAnimations` data, and omit native
  bindings/GPU channels; empty LOD bases retain source null bounds and radius zero.
  A zero-count sharedgeometry does not establish a mesh animation target.
- Environment fields preflight before archives, render targets and dependencies,
  including overwritten/disabled data. Only the first environment affects the
  scene. OgreMax sky rotations use the last setter; explicit empty fog mode
  preserves its previous mode, unlike an absent mode. Standard sky shaders retain
  original near clipping in both projections; see [environment scope](docs/ENVIRONMENT.md).

## Licence

Project code is distributed under **Creative Commons Attribution 3.0 Unported
(CC-BY-3.0)**, preserving the licence already present in [LICENSE](LICENSE).
The source header and package metadata now use the same licence identifier.
The legal text is unchanged; this update does not relicense the project.

The copied OGRE schemas retain their upstream MIT licence, reproduced in
[docs/reference/LICENSE](docs/reference/LICENSE). Dependencies retain their own licences.

See [CHANGELOG](CHANGELOG.md) and [compatibility details](docs/COMPATIBILITY.md).
