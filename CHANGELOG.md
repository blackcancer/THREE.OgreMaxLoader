# Changelog

*All notable changes to ******OgreMaxLoader****** are documented in this file.*

This project follows **[Semantic Versioning](https://semver.org)** and the
**[Keep a Changelog](https://keepachangelog.com)** format.

---

## [Unreleased]

## [2.0.0-alpha.9] – 2026-12-12

Private development build.

- Add opt-in OgreMax perspective mirror clipping for XML render textures,
  projected samplers, shadow cascades and infinite stencil views.
- Support OGRE per-light shadow texture budgets, partial PSSM atlases
  and independent assignments in XML render-texture views.
- Expose completed PSSM matrices, tile viewports and receiver intervals
  through `getOgreShadowCascades(light, renderer)`.

## [2.0.0-alpha.8] – 2026-12-12

Private development build.

- Add `sourceRenderSystem.textureBackend = 'ogre1.8-gl'` for normalized
  packed RGB10_A2, source alpha, luminance and opaque RGB render targets.
  Preserve GL3+ as the default for existing shaders.
- Apply source power-of-two allocation to active XML texture dimensions.
  Preserve declared dimensions in the camera callback.
- Refresh WebGL1 captures when their component type changes under the
  same RGBA token and check WebGL2 component classes before rendering.

- Align OgreMax billboards with texture shadow cameras and custom receiver
  passes. Restore caller matrices after failed shadow submissions.
- Add optional `billboardMode = 'ogre1.8'` for initial pool capacity, shared
  rendering distance, focused shadow bounds and individual culling radii.
- Restore XML shadow publication after WebGL context loss. Isolate shadow
  atlas clears and preserve caller write masks across render textures.
- Guard managed unload and resize against stale GPU handles. Add
  `withOgreRestoredContextCleanup` for caller-owned resources.

## [2.0.0-alpha.7] – 2026-12-12

Private development build.

- Load shared material libraries on demand across nested documents.
  Preserve image-free RGB and alpha units in Maya 2.6.4 exports.
- Add an optional TIFF and TGA example transport for direct and mounted
  resources. Release the request cache when a load completes.

- Select Float32 shadow depth for source renderer names without `GL`.
  Preserve the selected precision across WebGL2 and compatible WebGL1
  publications, projected receivers and cascades.

- Add `renderTextureVisibility` modes for the 2008 and 2011 OgreMax readers.
  Resolve scene nodes or entity owners, apply capture visibility per face
  and roll back failed targets. Existing scenes keep scoped visibility.

## [2.0.0-alpha.6] – 2026-12-12

Private development build. Stable release qualification is still open.

- Keep unchanged submesh texture units live across material variants.
  Support indexed adapter samplers and apply XML render targets to derived
  passes without requesting images hidden by the target.

- Transfer moving PCZ portals and antiportals between zones with the optional
  `trackPortals` setting. Inspect accepted endpoints with `getOgrePortalConnection`.
- Resolve DotScene octree material slots through the scene library, mapped
  scripts and the scene companion. Validate all decoder slots before requesting
  missing scripts and reject nonfinite binary16 attributes.

- Reproduce source window colour depth and shadow resolution rules through
  `sourceRenderSystem`. Check the actual precision of newly allocated XML
  render textures, including depth captures and packed 16-bit colour.

## [2.0.0-alpha.5] – 2026-12-12

Private development build. Stable release qualification is still open.

- Apply OGRE 1.7 mesh texture aliases across techniques, passes, generated
  detail levels and explicit adapter bindings. Select `meshSchema = 'ogre1.7'`
  to validate against the historical mesh DTD. Preserve typed image uploads
  through deferred texture resolution and resource-location fallback.

- Preserve binary16 shadow depth on high-precision WebGL1 devices with
  renderable half-float textures. Adapted receivers can check
  [the published storage format](docs/SHADOWS.md#webgl1-half-float-shadow-depth)
  before choosing scalar or packed depth sampling.

## [2.0.0-alpha.4] – 2026-12-12

Private development checkpoint. The stable release gates remain open.

### Added

- Select `instanceBatchMode = 'ogre1.7'` for one complete initial batch and
  independent XML `batchCount` copies. Access live controllers with
  [getOgreBatchInstance](docs/SCENE-QUERIES.md#ogre-17-batch-instances).
  Each copy owns its transform, visibility, LOD and query identity.

### Fixed

- Preserve manager-local placements under collapsed ancestor scales and
  large world translations. Reuse native mesh buffers across batch copies.

- Return one query owner per explicit static or instanced rendering cell.
  Use the XML manager mask and full-detail bounds across LODs, PCZ and BSP
  views and stencil selection. Applications selecting temporary entities
  should use the manager and `object.userData.ogreBatchRegion` instead.
- Refresh unmerged instance culling spheres after holder or matrix edits.
  [Region semantics and differences from OGRE 1.7.4](docs/SCENE-QUERIES.md#explicit-geometry-regions)

## [2.0.0-alpha.3] – 2026-12-12

Private development checkpoint. Permanent regression coverage and the
[stable release checks](docs/V2-RELEASE-GATES.md) remain open.

### Added

- Configure PCZ enclosures and the outdoor sky zone. Resolve a world point
  with `findOgreZoneForPoint` and exclude a single node from spatial queries.
- Filter by `OgreQueryType` independently of XML query flags. Select source
  factory/name order with `registryOrder`.

- Configure a perspective LOD reference view and per-camera distance cutoffs.
  Meshes, instances and reflections follow live observer changes. Distance
  thresholds keep XML units after conversion. Base radii now use the furthest
  source vertex, and moving instances refresh box distances.

- Select `movablePositionMode = 'ogre1.8'` for historical OGRE camera and
  light positions under scaled scene nodes, model instances and bones.

### Fixed

- Apply PCZ enclosure and bone-attachment predicates to spatial queries.
  Keep XML skies out of BSP and PCZ movable filtering.
- Fit texture shadows and assign light slots using the active mesh level.
  Keep custom receiver bounds stable across frames and sample deformed
  vertices once per configuration across lights and PSSM splits.
- Convert world look positions, tracking offsets and the camera yaw axis
  with the scene. Honor historical source-world camera offsets in OGRE 1.8 mode.
- Resolve XML shadow texture ties in OGRE name order at Float32 precision.
  Use the source name order for automatic stencil light traversal.
- Update children after their camera's final view is known. Keep application
  children out of reflection and cascade camera copies on Three.js r160.

## [2.0.0-alpha.2] – 2026-12-12

Development checkpoint for the XML loader, Three.js rendering and explicit
external resource adapters. The [release gates](docs/V2-RELEASE-GATES.md)
remain open, including permanent regressions and per-file coverage.

### Fixed

- Apply mesh XML `colour_specular` RGB after texturing in converted unlit
  OGRE passes. Preserve opacity and alpha rejection across shadow and
  camera views.

- Preserve per-unit point and linear filters, wrapping and explicit borders
  when several units read one XML render target. Respect reversed cubemap
  axes at texel boundaries and ignore unused V coordinates on 1D captures.

- Sample WebGL2 volume targets from the XML mesh U, V and W coordinates,
  including alpha-tested depth and point shadow draws. Use all eight UV sets
  in the default material profile. Preserve distinct channel and transform
  settings when several units sample the same XML target. Resolve explicit
  XML assignments before requesting an obsolete script image.
- Apply centred texture scaling, scrolling and rotation in OGRE order.

- Preserve XML texture unit indices across converted material passes. Combine
  2D captures, projected reflections and cube reflections in script order,
  including separate alpha operations and units populated from XML alone.

- Protect the complete scene update during external callbacks. Remove owned
  model and instance hooks on unload and retain application replacements.

- Reject invalid XML shadow texture sizes, counts and overflowing source
  scalars before loading resources. Invalidate incomplete shadow maps, retry
  failed updates and preserve the application viewport and scissor.

- Validate bone attachment transforms in both parse paths before loading
  dependencies. Reuse checked movable elements during skeleton binding and
  avoid repeatedly copying nested XML and previous transforms.

### Added

- Resolve separate OgreMax export folders and on-demand material scripts
  across nested models, binary and XML meshes, skeletons and images.
  Update the PlayerMdl example to use managed rendering and release resources.

- Load OGRE binary meshes and skeletons via explicit XML converters.
  Reuse conversions across independent instances, manual LODs and linked
  animations. Include a Node example using OgreXMLConverter.

- Inspect mesh, skeleton and DotScene XML offline with `inspectOgreXML`.
  Opt into `xmlValidation` warnings or errors across linked documents for
  ordering, cardinality, attribute and ID mistakes.

- Traverse portal-connected zones supplied by a PCZSceneManager factory.
  Support directed quad, box and sphere portals, antiportals, visitor zones,
  nested render textures and spatial queries with an optional start zone.
  Enable automatic home changes and visitors with `trackMotion`, inspect
  them with `getOgreZoneMembership` and select lights with `filterLights`.

- Bind XML texture units to sampler array elements, including independent
  reflection matrices. Managed frames now validate active XML sampler inputs
  and reject direct feedback before Three.js uploads the textures.

- Decode historical DotScene octree XML and assemble Three.js meshes with
  the octree binary adapter. Preserve spatial declarations in document order
  and expose the OgreMax reader's inert behavior through spatialDeclarationMode.
- Expose `getOgreMovablePlane` and `getOgreShadowOptimalPlane`. Convert
  movable reflection offsets to output units and follow scene placement for
  plane-optimal shadows. Validate live equations before reflection draws.
- Correct self-shadowing on inclined receivers in the packed RGBA8 fallback
  for WebGL2 and high-precision WebGL1 with fragment derivatives. Check
  viewport dimensions and depth renderbuffer limits for XML targets and
  shadow atlases before allocating their attachments.
- Resolve named cube face cameras across XML render targets. Support
  synchronous application camera selection with `renderTextureCamera`,
  moving dependencies and orthographic far-zero transfer to cube views.
- Export `getOgreFlagName` and `combineFlags`. Apply the verified 2.6.3
  query-count insertion rule to ordered query and visibility alias blocks,
  including defaults, duplicates and load-option filtering.
- Support texture shadows on XML point lists, line lists and line strips.
  Preserve skeletal deformation, point size, sprite alpha and dashed gaps.
  Skip the normal offset when a primitive has no usable normal.
- Preserve simultaneous XML poses and absolute morph frames beyond native
  WebGL budgets in scoped main, shadow and render texture views. Keep normal
  animation and skinning active and restore original buffers on failure.
- Add `getOgrePose` for name and global-index lookup. Protect numeric animation
  bindings from conflicting pose names and diagnose cross-type keyframe fields.
- Support WebGL1 bone sampling for XML skinned draws and shadow casters on
  float vertex texture devices. Add `prepareOgreSkinnedMaterial` for runtime
  replacements and support weighted dashed lines.

- Restore transparent submesh, billboard and material pass ranks after nested
  renders and XML texture views, including failed draws. Evaluate XML extrema
  and billboard sort keys with Float32 arithmetic and reject overflowing points.

- Add opt-in `discoverUserData` for scene, model and material companions
  listed in HTTP catalogues or mounted archives. Explicit registrations win.
- Preserve URL queries and fragments through scene dispatch, mesh and skeleton
  XML lookup, material derivation and recursive resource resolution.

- Add `modelRootMode = 'ogremax'` for independent model root animation,
  tracking and cube capture positions inside OgreMax scenes.

- Add `sceneBooleanMode = 'ogremax'` for scene and model boolean aliases,
  including referenced models and empty attributes that inherit field defaults.

### Fixed

- Match grouped XML cutout shadows between native Three.js and texture
  views. Include diffuse opacity and vertex alpha for both alpha comparisons.
- Release grouped shadow callbacks, restore caster and receiver material
  bindings and light flags on unload, and reject stale configuration calls.

- Support modulative texture shadows on converted OGRE passes with lighting
  off. Preserve receiver tint, alpha rejection and view-dependent fading.
- Apply custom shadow receivers once per primary drawable. Share caster
  exclusion across passes and skip missing grouped pass slots.
- Reject fade intervals that overflow or collapse at GPU precision.
- Match strict byte alpha thresholds in surface and shadow draws, including
  grouped caster textures, projected point lights and XML render textures.

- Dispose fog material variants when scene target resolution fails during
  synchronous or asynchronous loading.
- Apply node visibility to logical movables, preserving particle template
  children, bone attachments and drawable state. Entity and billboard holders
  can now restore draws that were initially hidden in XML.
- Respect scene model boundaries in visibility setters and render-texture
  lists. Apply exclusive capture visibility after node setters in both loaders.
- Preserve referenced model root data with and without companions. Keep
  instance values, source notes, shader parameters and nested records distinct.
- Keep XML properties in `ogreProperties` when their flat names collide with
  controller, mesh or factory fields. Copy deep extension metadata iteratively.
- Reject fractional XML indices and integer values even if JavaScript would
  round them to a safe integer or underflow them to zero.
- Validate GLSL3 output types against XML render-texture attachments, including
  macros, conditional declarations and arrays. Reject mismatched colour writers
  before the draw and reuse validation across cached Three.js programs.

- Compose XML node, bone and vertex animations in OGRE activation order,
  including repeated enables, rollback and stop/play. Preserve the native
  reflected sample time during ping-pong playback.
- Share detached reflection plane equations by OgreMax reference name, select
  the Default scheme for unnamed render-texture views, and preserve independent
  projections for multiple native texture units and adapted program samplers.
- Keep render textures readable when an OGRE material requests mip filtering
  on a single-level target. Projected alpha cutouts now preserve the sampled
  alpha through additive stencil lighting.
- Preserve the XML environment background's alpha in the main view and stencil
  frames. Render textures continue to resolve their own inherited or explicit
  clear colour and alpha.

- Use the OGRE 1.7/1.8 hardware extrusion formula for finite OgreMax XML
  stencil shadows. Preserve signed per-instance distances, source units and
  explicit caps, and expose the historical software formula as an override.

- Apply the active scene manager's caster query for XML point, spot and
  directional stencil shadows. Preserve source query radii, bone attachment
  filtering and far-zero exterior wedges in reflected views.

- Render XML additive and modulative stencil shadows on WebGL1 without
  `EXT_frag_depth` under standard depth. Split crossing volume triangles at the
  far plane and retain the original camera, depth interpolation and winding.

- Modulate XML stencil shadows on Float32 render textures without
  `EXT_float_blend`. Snapshot the active color image on WebGL1 and WebGL2 and
  preserve its precision, HDR samples, alpha and depth. Disable unused blending
  for depth-only and stencil-only draws.

- Apply XML modulative stencil shadows to the packed unsigned colour formats.
  Snapshot the active colour attachment on the GPU, multiply and round RGB
  under the native stencil test, and keep destination alpha and depth.

- Apply the named octree managers' query order and filters to bone-mounted
  movables, SceneNode volume lists, and intersection pairs. Diagnose character
  data in unimplemented spatial declarations alongside attributes and children.
- Include the Entity's derived scale when assigning movables to BSP leaves.

- Allocate texture-shadow maps only to lights admitted by the active camera
  layers and source attenuation sphere. Apply the same drawable layers to
  focused/LiSPSM/PSSM fitting, including XML render-texture views.
- Apply OGRE's projected attenuation sphere to point/spot stencil counts and
  additive light draws, including Float32 tangent decisions, pixel truncation,
  offset viewports, caller clipping and out-of-view rejection.
- Use OGRE's adjusted infinite perspective depth for XML stencil frames and
  far-zero cameras, including cube views. Match the source far-zero culling
  policy for light and caster selection. Restore the caller's camera after
  drawing and keep the orthographic finite projection rule.
- Render XML additive stencil passes directly in the requested RTT attachment.
  Preserve colour and depth across uncleared updates, write native PF_DEPTH
  without a depth blit, and isolate retained depth/stencil per volume layer.
- Complete each additive priority before the next and render nonreceiving solids
  at full illumination. Accept compatible adapted unsigned programs on stencil
  targets, with a shader multiplication path for unsigned stencil modulation.
- Validate unsigned render-texture output on the draw selected by Three.js,
  including the linked fragment output at location zero. Honour active
  geometry slots, camera layers and overrides. Allow depth-only materials
  and the native GL blend bypass on integer attachments.
  [Integer GPU programs](docs/PIXEL-FORMATS.md#integer-gpu-programs)

- Bind OgreMax companion records for unnamed sky and terrain owners and
  restore references omitted from the main XML. Preserve nested independent
  application data and carry model root references into instances with
  explicit host precedence. External adapters receive detached records.
  [Separate user data](docs/EXTERNAL-XML.md#separate-user-data-exports)

- Match the legacy terrain query's Float32 height interpolation, one-unit
  stepping and ordered tile handoffs. Terminate stalled rays and preserve
  the source downward-ray `-1` height sentinel.
  [Terrain world fragments](docs/SCENE-QUERIES.md#terrain-world-fragments)

- Match the OgreMax `PF_DEPTH` alias to native 16-bit depth storage.
  Stencil views use packed depth24/stencil8. Cube and volume targets keep
  their captured depth and select Float32, HalfFloat or byte RGBA
  publication per context. Cubemaps can use WebGL1 with depth textures.
  [Depth storage](docs/PIXEL-FORMATS.md#depth-storage-and-publication)

- Resolve all eight floating render-texture formats against the current
  WebGL device. WebGL1 can use RGBA of matching precision for R/RG, and
  unsupported floating publication falls back to `BYTE_RGBA` in conversion
  mode. Preserve the named texture and independent renderer histories.
  Report unsupported Float32 blending at the affected draw.
  [Floating render textures](docs/PIXEL-FORMATS.md#floating-storage-and-publication)

- Apply the explicit `BYTE_RGBA` fallback to compact-byte render textures on
  WebGL1. Retain the source R8/RG8 sampled views on WebGL2 and independent
  history across devices. WebGL1 can also capture normalized-short
  alternatives on devices with float publication support.
  [Render-texture pixel formats](docs/PIXEL-FORMATS.md#compact-colour-on-webgl1)

- Render the two 5-6-5 texture formats through an explicit WebGL RGB565
  attachment, including quantization during blending. Apply native-only
  policy to cube and volume depth substitutions. Track independent depth
  histories per renderer and restore the caller's depth/stencil clear values.
  [Render-texture pixel formats](docs/PIXEL-FORMATS.md)

- Read DotScene's `density`, `start`, `end`, `colour` and numeric fog modes
  alongside its DTD forms. Render textures use the same background selection
  as the DotScene scene. [Environment settings](docs/ENVIRONMENT.md)

- Resolve OgreMax 2.6.3 cubemap and RTT visibility entity names through their
  attachment nodes. Apply visibility to direct movables and restore it after
  the target draw. Blank target format/type attributes use source defaults.
  [RTT bindings](docs/RENDER-TEXTURES.md)

- Match shadow material discovery to the active technique. Stencil and disabled
  techniques avoid unused material requests. An empty technique selects no
  shadows. [Shadow settings](docs/SHADOWS.md)

- Apply the OgreMax 2.x terrain orientation from the scene up axis, while
  retaining explicit rotation setters for older exports. An empty render queue
  has the same effect as an omitted queue. Accept the full signed 16-bit range
  for DotScene terrain group slots.
  [Terrain XML and sources](docs/TERRAIN.md#standalone-terrain-and-scene-managers)

- Evaluate R16F shadow comparisons at each sampled texel on the receiver plane.
  Correct the depth for the renderer's subpixel precision in ordinary and
  cascaded views, including XML render textures. WebGL1 projected point and
  PSSM receivers and OGRE's light attenuation use constant-index uniform
  lookups on WebGL1.
  [Scalar shadow filtering](docs/SHADOWS.md#r16f-filtering-on-sloped-receivers)

- Apply explicit zero query and visibility masks from OgreMax 2.4.4 and later
  across scenes, model instances, attachments and adapted particles. Preserve
  queue ordering at the uint16 priority limit and retain the current entity
  material when a later OgreMax subentity only changes its render queue.
  [Versioned flags and ordering](docs/FLAGS.md#versioned-movable-masks)

- Render texture shadows from each XML render-texture viewport, including the
  first frame. The main view retains its projection, atlas, material variants
  and renderer shadow settings while the target renders and releases its maps.
  [Render-texture shadows](docs/SHADOWS.md#texture-shadows-in-xml-render-textures)

- Place standalone terrain and grid pages in the scene's world frame,
  independently of the XML nodes container. Standalone OgreMax terrain
  defaults to the expected Z-up basis when it has no explicit rotation.
  [Terrain placement](docs/TERRAIN.md#world-frame-and-legacy-orientation)
- Validate external-item transform spelling and bound geometry before opening
  resources. Preserve source Float32 coordinates, reject excessive missing
  face padding and keep earlier bound values intact when a replacement fails.
  [External bounds](docs/EXTERNAL-XML.md#external-bounds)

- Resolve `submeshnames/submesh` name/index records found in public XML
  meshes alongside the standard `submeshname` spelling. Both forms use the
  same alias lookup, range checks and XML order. Alias records never create
  geometry. [Submesh naming](docs/MESH-XML-INVENTORY.md#submesh-naming-entries)

- Clear XML render textures with linear RGB and independent alpha after binding
  their framebuffer. Preserve normalized 16-bit channels through the
  publication sampler. Firefox with Mesa confirmed the native R16/RG16/RGBA16
  paths for 1D, 2D, cube and volume targets, including blended frames and
  resize. [Pixel formats](docs/PIXEL-FORMATS.md#native-normalized-16-bit-rendering)

- Resolve skeleton `baseinfo` through direct and transitive XML
  `animationlinks`. Retarget relative keys by bone handle, retain the first
  scale on duplicate links, and apply the outer link scale only at playback.
  Synchronous parsing reports local clips that need linked bases.
  [Linked skeleton animations](docs/SKELETON-XML-INVENTORY.md#linked-base-animations)

- Compare OgreMax R16F shadow depths at the precision of the published atlas.
  Casters and biased receivers now use round-to-nearest binary16, including
  ties and subnormals. Chromium checks confirm that correcting self-shadowing
  on the visible caster preserves its separately measured projected shadow.
  The animated and grouped receiver fixtures use depth-resolvable surfaces
  while retaining the original pixel assertions.
  [Shadow storage](docs/SHADOWS.md#texture-shadow-storage-development-2026-12-11)

### Added

- Load root BSP world geometry with the exact `BspSceneManager` selection.
  Resolve ordered `terrain/@dataFile` references through the terrain adapter.
  Use the decoded potentially visible sets and live movable bounds for main
  and XML render-texture views. Expose brush intersections and bounded world
  regions through `queryOgreScene`.
  [BSP scene manager and verification](docs/SCENE-MANAGERS.md#bsp-world-geometry)

- Query legacy `TerrainSceneManager` world intersections against the adapter's
  decoded heightfield. Ray queries can return a world-space surface fragment
  alongside movable bounds, using source vertical interpolation and oblique
  terrain steps. [World fragments](docs/SCENE-QUERIES.md#terrain-world-fragments)

- Recreate the exporter’s `TerrainSceneManager` selection with a named
  `Terrain` node, octree queries and adapter-backed world geometry. Repeated
  files replace the visible terrain in XML order and inherit the world queue.
  [Manager contract](docs/SCENE-MANAGERS.md#source-selection-and-runtime-factory-boundary)

- Read OgreMax custom user-data type libraries, including transitive includes,
  multiple inheritance, typed defaults and editor metadata. Provide companion
  application data to terrain and particle adapters and retain independent
  external records.
  [Custom user-data definitions](docs/EXTERNAL-XML.md#custom-user-data-type-definitions)

- Read OgreMax `.userdata.xml` for scenes, models and material libraries,
  with source-identity matching, scoped model instances and standalone parsing.
  Accept the `node` root written by the OgreMax model exporter.
  [Data files and source evidence](docs/EXTERNAL-XML.md#separate-user-data-exports)

- Load scene node animations on OgreMax sky boxes, domes and planes. The final
  animation block supplies tracks and the shared scene library honours its
  source creation order. Preserve rotation and scale when rendering a sky
  centred on the active camera, including XML render-texture cameras.
  OgreMax 2.x uses its own construction basis and independently enabled
  sky families for both static and animated skies.
  [Sky animations](docs/ENVIRONMENT.md#sky-node-animations)

- Preserve OgreMax scene, model, movable and external application data inside
  indented CDATA, including multiline note text. Source scene roots select the
  first text and reference blocks. Six public exports now yield their 141
  application-data payloads in both strict and permissive modes.
- Accept literal XML declaration syntax inside application CDATA while
  enforcing the document-level DTD rule for both strings and parsed DOMs.
- Recovered render-texture settings from the public OgreMax SDK examples.
  Camera-less targets can use the current view, detached planes accept
  `renderPlane/@w` and follow scene coordinates, and cubemaps update their six
  face clips from the selected camera. XML target bindings reach additional
  material passes and preserve the base map of native reflective materials.
- Repeated manual LOD material overrides retain untouched slots. Nested manual
  mesh resources keep their own submesh materials. Generated draw passes no
  longer create duplicate XML object names.
- Browser fixtures read packed unsigned render textures as integers and
  isolate horizontal camera-parent scaling with explicit Y/Z scale components.
  Skeleton fixtures select blend mode on each entity to exercise the reader's
  instance policy. Projection fixtures explicitly light the caster's visible
  surface and retain the separate projected-shadow measurement.
- Recovered 2011 and later XML features. Light contribution flags now drive
  diffuse, specular and ambient illumination, and exported zero-width spots
  produce an empty beam. Light rotations use source order. Entity manual LODs
  have independent materials, later orthographic cameras accept separate width
  and height, and render textures accept `colourBackground`. Five real
  exports parse in strict mode with zero diagnostics.
- Load model references through `modelFile` with a `modelName` fallback.
  Accept the early OgreMax `texture_coords_dimensions_N` spelling for mesh UV
  dimensions. The archived original exporter manual dates both spelling changes.
- Accept case-insensitive OgreMax light types, camera projections and
  look-target coordinate spaces, matching the reference reader.
- Texture shadow storage selection through OgreMax `shadows/@useDepthTexture`
  and the source `selfShadow` default. The native caster atlas feeds WebGL2
  R16F normalized-depth or R8 luminance publication for uniform and PSSM
  maps. Built-in receivers use the published scalar maps per light and
  custom programs can access them with `getOgreShadowTexture`. Format
  fallback follows the operation's `renderTextureFormatPolicy`.
  Development checks verified 120 storage configurations, WebGL1 and WebGL2
  paths, failure recovery and teardown. See [shadow storage](docs/SHADOWS.md#texture-shadow-storage-development-2026-12-11).
- PSSM camera slices retain the prepared raw reflected view and its separate
  eye/orientation matrix. Reflected XML render textures were exercised with
  directional, spot and point lights in both projections and scalar formats.
- PSSM receivers now project homogeneous shadow coordinates at vertices on
  WebGL2 devices with sufficient capacity. A fragment projection path covers
  devices with tighter shader limits. Screen and XML render-texture comparisons
  matched 1,008 native single-map buffers, including near split boundaries.
  The existing suite passes 707/707
  after source-based updates to expected values and fixtures.
  [Projection and verification](docs/SHADOWS.md#pssm-vertex-projection-development-2026-12-11)

- Integrated PSSM XML split/focus policy through Float32 preflight, detached
  padded view slices, all-family source focused/LiSPSM cameras, native atlas
  drawing and owned deformation-aware receivers. Per-viewport camera identities
  fix Three.js r160's stale projection-uniform cache; allocation resets and
  still-owned camera/layout/projection restoration are handled. Native spot
  lighting now composes with modulative masks without double additive sampling.
  Dynamic per-light layouts support mixed counts with capacity-keyed owned
  programs. 8,849 transient CPU controls and 26/26 existing targeted tests pass.
  Expanded GPU/RTT runs produce 1,296 shadow witnesses; their exact native
  comparisons are 848/864 and 424/432, not PASS. Depth tiles match byte for byte
  in traced boundary cases; fragment/native vertex arithmetic differs by one
  pixel. Independent fragment controls pass four boundary cases and 16 mixed-
  count scenes; a current 27-case replay remains 26/27 exact. Full suite 674/707,
  33 failures/no skips remains nonconforming. Atlas budgeting is an explicit
  Three.js conversion; pixel precision and broader device/RTT qualification
  remain open. This entry predates scalar shadow storage.
  See [PSSM status](docs/SHADOWS.md#pssm-split-rendering-development-2026-10-07).

- Integrated recovered later-reader shadow-camera controls: immutable preflight,
  aggressive/relaxed positional bodies, configurable simple/geometric LiSPSM
  NOpt and alignment threshold, source empty-type/default semantics and child
  optimal-plane precedence with the older outer-plane compatibility form.
  736 transient CPU checks/90 public configurations and 864 exact nonempty GPU
  controls pass (432 public XML RTTs), plus 432 actual shadow witnesses, including
  native map reallocation. The existing projected-point browser recipe passes.
  Existing suite 674/707, 33 failures remains nonconforming, without changing
  assertions/gates. Depth shadow storage remained open; PSSM is superseded by
  the integration above. Source copyright
  does not certify an exporter version. See [shadow policy](docs/SHADOWS.md).

- Integrated later OgreMax external application records, entity skeleton blend
  policy and cylinder/capsule bounding descriptors. Shared CPU preflight feeds
  owned record publication, explicit item adapters and private main-instance
  source/Ogre-mixer evaluation; generated views share policy while manual LODs
  and concurrent entities remain independent. 555 transient checks/68 successful public
  parses and 1,920 exact WebGL comparisons (1,776 nonempty, GL0) pass. Existing
  assertions remain unchanged: full suite 676/707, 31 failures, including an
  earlier capsule-rejection expectation. Later shadow options/PSSM remain open;
  formal coverage and final V2 are not certified. See [entity integration](docs/ENTITIES.md)
  and [external records/bounds](docs/EXTERNAL-XML.md).
  XML-family identities also reject wrong entity/LOD meshes and binding/linked
  skeletons before attachment/adoption, independently of public metadata;
  24 malformed dependency cases and all corrected retries pass.

- Versioned Internet source inventory: original 2010 OgreMax scene/model/
  utility readers and six published 2.6.1–2.6.3 exports. The exports pass 24
  public deferred parses/96 assertions without transport. Fifteen strict probes
  expose still-unimplemented external data, entity blend policy, cylinder/capsule
  bounds and shadow options/PSSM. These are development blockers, not new support
  claims; full exporter documentation/spatial grammar remains unresolved.
  See [sources and gaps](docs/XML-COVERAGE.md#source-boundary).

- Resource-free model description validation for all six movable families and
  nested selected attachments. Shared CPU readers replace throwaway scenes,
  lights/cameras, LTC initialization, geometry/material allocations and their
  interruptible cleanup while retaining grammar/data/flags/model defaults and
  final-slot selection. 217 checks / 109 cases (36 ordered replacement pairs)
  pass with native resource/effect methods forbidden; invalid cases match actual
  constructor controls. Four-root CPU and 1,920-frame integrated WebGL replays
  pass. A 31-check source-default/precision recipe and a consolidated ledger now
  identify the first discrepancy of all 30 existing failing tests; no assertion
  or coverage gate changed. Full suite remains 677/707, not a release PASS.
  See [model descriptions](docs/MODEL-NAMES.md#resource-free-replaced-descriptions)
  and [current discrepancies](docs/XML-COVERAGE.md#observed-existing-suite-discrepancies-not-a-global-waiver).

- Operation-entry configuration isolation across scene/model/mesh/skeleton and
  material loading, including nested source-scope restoration, manager/transport
  policies, adapter/factory registrations and detached catalogue membership.
  Borrowed service/material/payload identities remain shared. Invalid policies
  and registration typos reject before I/O. Concurrent-pair recipes pass 281
  assertions; failure/configuration guards pass 101 checks. Four-root CPU and
  1,920-frame integrated WebGL recipes replay successfully. The unchanged suite
  is 677/707, 30 failures, including a catalogue configured after transaction
  creation; no assertion or gate weakened. Formal coverage remains deferred and
  final V2 is not released. See [operation contract](docs/RESOURCE-LIFECYCLE.md).

- Grouped remaining XML pixel-storage implementation: native RGB8 preserves
  implicit destination alpha, L16/SHORT use normalized 16-bit captures when
  available, and packed 10:10:10:2 stays unsigned integer through publication.
  Snapshotted native/conversion policy exposes component-type device alternatives
  rather than silently claiming promoted precision. Per-renderer native identity
  preserves independent history across context switches; binding/component/FBO
  guards and integer-program rejection run before clear. 2,232+150 transient CPU
  checks pass; WebGL2 recipes pass 896 updates/2,240 exact slices, 64 unsigned
  updates/160 slices, the earlier 704-update/1,760-slice replay and 32 independent
  two-context frames, GL0. Native normalized-short GPU witness is unavailable.
  Unchanged full suite is 678/707, 29 failures, including the source integer type
  now contradicting an old float assertion; no gate/assertion weakened. Formal
  coverage and final V2 release remain open. See [format policy](docs/PIXEL-FORMATS.md).

- Consolidated four-family XML development pass: source-order structural
  traversal shared by movable/entity/animation preflights, active-only material
  discovery and attachment selection, synchronous model-slot parity, private
  model-resource identity and valid empty CDATA user properties. Unknown and
  inactive descendants cannot acquire dependency effects. Empty published
  octree/portal stubs retain source no-op semantics without inventing a payload
  grammar. Native float R/RG and packed RGBA4/RGB5_A1 RTT storage, plus independent
  R8/RG8 luminance/alpha capture/publication, cover all four target kinds with
  dimension/extension guards and per-slice histories. Root locations/external
  descriptions/manager regions now validate before effects and reuse their
  staged CPU values. 1,708 transient CPU
  assertions/conversions, 704 colour updates/1,760 exact face-layer comparisons
  and the 1,920-frame cross-family topology/deformation replay pass. Existing
  suite remains nonconforming at 679/707 (baseline 680; the zero-region placeholder
  now rejects earlier, without changing its old assertion); promoted-format fidelity, nonempty
  exporter-specific spatial grammar, durable regressions/coverage and final
  release remain open. See [current XML map](docs/XML-COVERAGE.md).

- Current-pose picking across native triangle, line and point mesh families,
  including weighted variants and generated/instance views. Owned CPU-only
  snapshots fix visible animated triangles rejected by stale rest/previous-pose
  bounds, retain native face/group/UV/threshold/distance semantics and avoid
  applying morphs/bones twice. Cleanup stages original-identity hits and preserves
  earlier errors without disposing borrowed source geometry. Clone/copy retains
  independent morph values and literal prototype-like target names, including
  named Three.js PropertyBinding updates. Transient CPU diagnostics and 1,920
  exact nonempty WebGL frames (960 public XML RTT), 240 animation witnesses and
  6,300 native-control picking probes pass, plus 240 native clones and 2,100
  independent clone picks. Full unchanged suite remains 680/707
  with 27 failures; formal tests/coverage and complete V2 qualification remain
  open. See docs/SKINNED-LINES.md for precise scope and numerical boundaries.

- All ten mesh operations now assemble natively, including four adjacency
  topologies, source empty-face semantics and raw generated-LOD triples. Original
  neighbors/attributes/IDs and independently owned raw topology remain available
  for external program adaptation. Animated point/line static snapshots use a
  valid native vertex evaluator.29,927+185 transient CPU cases and2,184 exact
  WebGL comparisons pass (2,032 nonempty;1,092 public XML RTT frames, GL0).
  Final unchanged suite680/707 retains27 failures/no skips; JSDoc builds.
  No formal tests/gates weakened. Source indexed-dialect/program boundaries and
  incomplete V2 qualification are detailed in docs/PRIMITIVE-TOPOLOGIES.md.

- Integrated source camera eye/raw direction/clip units across all four XML
  texture-shadow setups, focused volumes, plane-optimal unprojection, light
  selection and modulative fading. Near-singular reflection carriers no longer
  substitute for an invertible view. Directional focused/LiSPSM projections now
  survive native first-map allocation and reallocation, with owned orthographic
  parameter restoration.18,136 transient CPU checks and834 exact nonempty WebGL
  comparisons pass, including90 ordinary XML RTT frames and84 shadow witnesses;
  existing point-shadow browser recipe passes. Full suite remains680/707 with27
  failures; no formal assertions/gates changed. See docs/SHADOWS.md for boundaries.

- Source billboard colours now share the mesh/colour-UV RGBA8 packer and reach
  every quad vertex without replacing pass colour/opacity or inferring blending
  from XML alpha. Supplied ShaderMaterial/RawShaderMaterial flags remain intact
  across coloured drawable passes/RTT; generated billboard buffers retain pivot,
  UV and RGBA through native geometry JSON. DotScene stays separate.1,965
  transient CPU checks and2,880 exact WebGL controls pass (2,497 nonempty, GL0),
  including blending/rejection, extra passes/schemes and adapted programs. Full
  unchanged suite680/707 remains nonconforming; JSDoc builds. Formal coverage
  and final full-format/V2 qualification remain deferred/open.

- Integrated billboard source geometry and camera frames across all five modes:
  raw vector magnitudes, selective axis normalization, scale-independent camera
  orientation, source negative-normal vertex spin, raw quaternion-to-angle,
  Float32 vector/sort keys and conservative camera-aware culling. DotScene stays
  separate; source camera eye access also serves sky, transparency, LOD and
  distance filtering.2,737 transient CPU checks and1,440 exact WebGL comparisons
  pass (1,308 nonempty; ordinary/vertical/reflected XML RTT, extra passes/schemes,
  GL0). Unchanged full suite682/707 remains nonconforming; JSDoc builds. New
  formal tests/coverage and final V2 qualification remain deferred/open.

- Source-aware skyBox/skyDome construction now retains raw OgreMax quaternion
  geometry, dome plane skew/offsets and general-inverse UV projection while
  preserving native unit holders and separate DotScene policies. Degenerate dome
  preflight rejects before material/I/O effects. RTT sky techniques share
  scope-owned variants across faces, fixing opaque sorting without changing
  transparency; nested/repeated scopes preserve cleanup and restoration.
  1,796 transient CPU checks and384 exact nonempty ordinary/RTT WebGL comparisons
  pass (GL0); unchanged full suite remains684/707 with23 failures, JSDoc builds.
  Formal tests/coverage and final V2 qualification remain deferred/open.

- Integrated source rotation decoding and animation semantics across scenes,
  models and skeletons: Float32 inputs, source axis magnitudes, Euler matrix
  representative signs, raw keys, source nlerp/spherical/SQUAD normalization
  timing and general-inverse baseinfo. Private source factories retain magnitude
  for weighted application; native Three.js quaternion samplers return unit
  rotations, including cloned tracks.3,170 transient CPU checks and4,032 exact
  nonempty WebGL comparisons pass (GL0), with256 transform frames replayed.
  Final unchanged full suite684/707 remains nonconforming; no assertion or
  coverage gate was weakened. Final V2 and formal coverage remain open.

- Source transform XYZ now uses default Float32 values and present OgreMax scale
  setters default omitted components to zero, independently of absent-family
  identity. Root/node/model/manager/attachment consumers share staging; malformed
  input preserves destination TRS, and light/particle preflight rejects overflow
  before resource effects. DotScene ordinary defaults and skeleton component/
  factor policies remain separate; node-key compatibility retains its prior
  radian/order rules.74 transient CPU checks and288 exact nonempty WebGL frames
  pass, plus192 regional LOD frames replayed; existing suite remains691/707 with
  no changed oracles. Full coverage and final V2 qualification remain open.

- Pixel XML LODs now use the effective reference camera and source near-coincident
  Float32 boundary. Public ordinary/RTT/stencil frames provide physical viewport
  dimensions privately, preserving explicit metadata and nested scopes without
  double pixel-ratio conversion. Dense ordered threshold, metric and visibility
  validation precedes selection. Nested public frames restore suspended mesh/
  region/attachment/terrain state on success or failure. 52 transient CPU checks,
  replayed64 regional checks and896 exact nonempty native-control WebGL frames
  pass (GL0); full suite remains691/707, with final coverage/release gates open.

- Integrated sky families now preserve camera/depth/near-clipping effects across
  additional passes and RTT schemes, including nested restoration. Source early5/
  late90 queues replace sky sentinels in ordinary/stencil rendering; late opaque
  skies follow native main transparents without enabling blending. Cube direction
  attributes, raw plane offsets, source vertex limits, finite geometry/camera
  guards and failure cleanup accompany independent material-clone validation.
  35 transient CPU checks and144 exact nonempty WebGL frames pass; full existing
  suite remains691/707, with15 preceding failures and one unchanged obsolete sky
  order assertion. New formal coverage and final release remain deferred.

- Explicit XML geometry managers now build region-level mesh LOD buckets rather
  than flattening every detail into simultaneous geometry. Four camera strategies,
  source ordinal threshold maxima, repeated last geometry and manual highest-
  detail policy share original animated bindings and complete pass installation.
  Implicit entity batching preserves resource LOD boundaries. Static freezing
  preserves explicitly controlled matrices, and snapshot/temporary cleanup uses
  once-only ownership even for undefined/zero failures.64 transient CPU checks,
  192 exact XML/native selection frames,240 animated pass/shadow frames (GL0)
  48 implicit LOD frames and34/34 existing regressions pass; remaining release/
  coverage gates stay open.

- Explicit XML instance regions now publish native and mixed-shape draws only
  after every bucket prepares successfully. Dirty geometry versions invalidate
  mixed caches; failed rebuilding permits retry. Replaced/detached owned geometry
  releases once, all temporary cleanup is attempted and original thrown values
  survive. Runtime unload/reentrant updates reject during preparation. Sixteen
  transient CPU checks,48 exact XML/native GPU frames (GL0) and31/31 existing
  batching tests pass. Full replay remains692/707 with15 unresolved/unqualified
  failures; formal coverage and remaining release gates are unchanged.

- Resource disposal now settles in-flight text/binary/image observations even
  when transports never complete, retains cancelled texture barrier identities
  and rejects late microtask publication. Native transports are not falsely
  advertised as aborted. Rectangular lighting now releases retained variants
  once and drains throwing cleanup paths without replacing preparation errors;
  disabled Group shadows can remove a Scene-only route. Thirteen transient CPU
  checks and72 exact native XML lighting frames pass (GL0). Full existing replay
  improves to692/707 from689/707 with no assertion changes;15 failures and final
  formal coverage remain unresolved/unqualified, not a release PASS.

- Static snapshots now transform normals, tangents and explicit binormals by
  the source inverse-scale/rotation rule while retaining tangent handedness.
  Explicit XML managers and entity/@static consolidation share finite planning;
  deformation/transform failures release snapshots, and consolidation drains all
  temporary geometries while preserving the first error. Fourteen transient CPU
  checks and32 exact public XML shader controls pass (GL0); targeted regressions
  pass48/48. Full existing CPU replay is689/707 with18 unresolved/unqualified
  failures, not a release PASS. Formal tests/coverage remain deferred; broader
  animated binormal/instancing/RTT/device/exporter and source precision stay open.

- Transparent billboard sets and additional mesh/line/point passes now compose
  as source renderable streams within the same XML queue/priority. Set-origin
  depth, internal order, pass-major quad submission, primary extrema and runtime
  quad queue overrides coexist without cross-object interleaving or extra-pass
  priority drift. Direct scenes and the enclosing-scene billboard helper share
  final preparation. Twelve transient CPU checks and128 exact native WebGL
  controls pass (GL0); existing targeted regressions52/53 retain one material
  diagnostic-count failure. Native draws remain separate; complete RTT/device/
  exporter parity and final formal coverage are not claimed.

- Animated batch stand-ins now retain dedicated source pose evaluation despite
  internal source hiding. Independent skeletal placements, generated LODs and
  extra passes share the original bind frame. Frozen skeletal snapshots bake
  normals and tangents together, retain handedness and reject invalid/overflowing
  directions before publication. Twenty-four transient CPU edge checks,240 public
  XML animated-batch frames and96 frozen normal-map/shadow frames pass exactly,
  GL0; prior880 normal controls still pass. Existing selected regressions88/90
  retain two loader failures. New formal tests/coverage remain deferred; private
  2.0.0-alpha.1 is not the final V2 release.

- Source pose normals now accumulate sparse absolute rows, supplement base
  normals by vector length and normalize before skinning. Owned inactive/live
  normal streams preserve ordinary native mixing until source evaluation and
  share original generated LOD/passes, independent manual-LOD plans and rollback.
  Native primary/additional/scheme materials retain borrowed hooks/resources;
  static/instance geometry snapshots bake normals with positions and deactivate
  stale copied overrides. Sixty transient CPU checks,880 exact whole-frame native
  GPU controls and existing33/33 batch/skinned drawable tests pass (GL0). Prior640
  vertex-position controls still pass. Expanded existing subset124/132 retains
  eight failures, unchanged oracles. Arbitrary programs/device/clone/full-format
  qualification and final formal coverage remain open.

- Optional OgreMeshAnimationMixer integrates XML pose/morph and skeletal states
  with source-specific weights, last-enabled nonempty morph replacement (also
  weight zero), resource-local durations, dedicated/shared visibility and atomic
  manual-LOD family planning. Original generated/pass influence arrays remain
  live. OgreSkeletonAnimationMixer retains its constructor API and composes both
  animation kinds. Sixty-six transient CPU checks and640 independent whole-frame
  native controls pass; the prior192 skeletal controls remain passing (GL0).
  Source software pose normals have the follow-up above; clone/device/full-format parity and formal
  coverage remain open; this is not the final V2 release.

- Optional OgreSkeletonAnimationMixer joins XML average/cumulative and linked
  skeletal composition to Three.js action clocks, fades, warps and ordered
  rotations, including private manual-LOD family planning. Rejected updates/seeks
  restore pose/clock/transition pools and suppress events; successful listener
  errors retain committed state. Late CPU controller teardown keeps sealed GPU
  ownership closed; local disposal preserves pose and stale activation rejects.
  Sparse explicit state arrays reject. Twenty-one transient CPU case groups and192
  analytic native GPU controls pass, GL0. Vertex blending has the follow-up above;
  masks, cloning/full equivalence and new formal coverage remain open.

- Unified drawable-specific material preparation across normal loading,
  additional passes and RTT techniques. Vertex colours and native skinned-point
  programs now follow each actual drawable; dense/shared slots, nested scheme
  restoration and borrowed callbacks/resources are preserved. Fresh variants
  drain on failed preparation and unused composition clones retire locally.
  Nineteen transient CPU checks,80 whole-frame independent native scheme controls
  and80 public XML RTT controls pass;192 animated-drawable controls replay with
  GL0. New formal tests
  and final100% per-file coverage remain deferred, not waived.

- Scoped XML custom uniforms are resampled immediately before native GPU upload,
  preserving drawable values after material callbacks launch nested renders.
  Synchronous parse now prepares available material passes/colours/fog and uses
  supplied named mesh materials without dependency I/O. Eight reproduced failures
  are fixed;32 native-control frames and six synchronous zero-I/O library cases
  pass, including extra passes, distinct renderers and caught child errors, GL0.
  Unscoped nested native rendering and full V2 qualification remain open.

- XML custom uniforms now survive static/instanced entity grouping, live vector
  replacement and additional/alternate shader passes. Mapped libraries retain
  per-member native draws; unmapped libraries keep merging. Binding validates the
  whole graph before new hooks, rejects malformed slots, rebinds copied callbacks
  by owner and protects active/disposed resource lifetimes.14 CPU and separate
  lifecycle diagnostics,64 native-control Chromium frames and existing38/38
  parameter/batch tests pass, GL0. Full V2 and new coverage remain open.

- Integrated skeletal drawable conversion preserves native flags, transforms,
  hooks, children, shadow materials and live morph state across triangles, lines
  and points. Dense point material arrays retain slot/alias identity, private
  shader lineage defeats forged public markers, and coloured additional passes
  now prepare every slot. Late construction failures preserve source graphs and
  drain fresh variants.18 transient CPU cases and192 independently controlled
  whole-frame Chromium comparisons pass, GL0. Existing selected replay51/52
  retains its old precision assertion; new tests/coverage and full V2 remain open.

- Source-compatible packed mesh colours: diffuse/specular and colour UVs share
  Float32/truncated RGBA8 conversion, native normalized-byte storage and strict
  decimal/range validation. Ordinary integer UVs remain unnormalized. C++768
  threshold/neighbour, CPU600 malformed no-I/O/single-cleanup and clone/JSON/
  eight-channel/static/instance checks pass.720 exact-RGBA Chromium native controls
  pass across shared/dedicated geometry, generated LOD and GPU skinning, GL0.
  Existing geometry/empty/batch replay is59/61 with two unchanged raw-Float32
  assertions; new regressions/coverage and full source/device/V2 remain open.

- Integrated spatial query/source-manager runtime: named OctreeSceneManager
  uses source sphere/AABB final predicates (including custom broad phases);
  selected ray faces no longer lose moved flat surfaces to a redundant plane-
  coordinate roundoff test. Public bound/query scopes reject stale graphs and
  active unload; shape snapshots isolate callback edits, and sparse selector/type
  arrays reject. CPU6,720 manager/dialect/family/mask/motion operations, selector
  failure/retry/lifecycle diagnostics and210 exact-RGBA Chromium native-control
  frames pass, GL0; existing query/shadow-bound tests pass14/14 unchanged. JSDoc,
  inventories and credits updated. Portal/octree XML grammar and complete plugin/
  source/device/format qualification remain open; new tests/coverage deferred.

- Non-destructive adapter helper sealing and native attachment ownership:
  repeated own() after publication rejects without freeing a live allocation;
  fresh late allocations still drain. Target colour/depth and skeleton bone
  textures claim atomically with their parent, preventing foreign release and
  partial claims; separately borrowed attachments require borrowing their owner.
  Default materials use that same path. CPU public/cross-operation/late/error
  diagnostics and six Chromium skin+RTT load/unload frames pass, GL0, native
  textures4->1. Retroactive borrowing, released attachments and late wrappers
  aliasing published attachments reject without destructive side effects.
  Existing adapter/RTT/terrain replay remains55/58, with unchanged assertions;
  new tests/coverage and complete V2 qualification remain open.

- Integrated animated LOD shadow casters and shared mesh animation states:
  same-name vertex/skeleton animations now expose one native action, retaining
  skeletal state duration and each vertex resource's sampling clock even through
  manual LOD assembly and clone chains. Public volume preparation rejects stale
  imported graphs and guards active sampling against unload; returned snapshots
  retain independent ownership. CPU clock/lifecycle diagnostics and 144 Chromium
  real point-light shadow frames pass against independent projected-caster
  controls, including generated/manual levels, both stencil techniques, both
  projections, nested draws and child-error recovery. Existing selected tests
  remain15/15; loader replay remains51/53 with two unchanged lifecycle failures.
  JSDoc, inventories and credits updated; new tests/coverage and full V2
  qualification remain deferred/open, not claimed complete.

- Integrated mesh LOD frame isolation and stencil preparation: suspended ancestor
  selections/visibility/private attachment state restore after nested dispatcher
  or native draws. Both stencil techniques now select current-camera levels
  before queue/caster plans, fixing geometry disappearing after view changes.
  CPU rollback/retry/ownership checks and 248 Chromium native-control frames pass,
  including nested independent renderers sharing one graph;
  fixtures without casting lights do not establish full shadow-volume parity.
  Original renderer argument passthrough is preserved for non-graph discovery;
  unchanged clipping/distance/pixel tests pass9/9. JSDoc/credits updated; new
  tests/coverage and complete V2/controller/device qualification remain open.

- Integrated manual LOD animation/attachment runtime: native main clips carry
  independent alternate tracks on one action clock; source helpers plan matching
  independent skeleton poses before publication. Source subset-name rules,
  alternate durations, wrong-resource rejection/retry and missing-bone filtering
  are connected to selection and operation unload. CPU limit/retry/visibility
  checks and 64 Chromium frames match independent native controls with GL0.
  Existing blend/distance/pixel tests pass7/7; loader stays51/53 with prior errors.
  JSDoc updated; new tests/coverage and full weighted/clone/frame/device V2
  qualification remain deferred. See docs/LOD.md.

- Integrated sync/async mesh LOD assembly: complete selected-level validation
  before dependency requests, source Float32 thresholds and retained index width.
  Generated levels share live deformation without duplicated bones or stale
  material-pass geometry; attachments stay on the original entity skeleton and
  visible across level switches. Explicit zero-face lists use non-indexed draws
  following OGRE; omitted lists retain the documented safe bridge extension.
  Synchronous manual references are explicit deferred holders. CPU diagnostics,
  24 Chromium frames against independent native controls and JSDoc pass. Existing
  loader replay51/53 retains two unrelated failures; no oracles changed. New
  tests/coverage, manual animation-state synchronization, clone/rehydration and
  complete V2 qualification remain open. See docs/LOD.md.

- Integrated mesh/skeleton source defaults: empty animation/bone names, omitted
  lengths and skeletal key times, Float32 TRS/link scales and all-link validation
  before dependency work. Whole-mesh influence mapping validates before bone
  attachment or source-buffer remapping, retaining late-error retry. CPU and
  eight Chromium zero-duration named/unnamed pose/skinning controls pass; existing
  geometry/blend tests pass29/29, skeleton/shared-animation replay16/17 retains a
  failing legacy double-angle precision assertion. No oracles changed; new tests,
  coverage and complete V2 qualification remain deferred.

- Integrated XML animation/target failure recovery now attempts every native
  state field, binding, sampler buffer, pose component and world-cache refresh.
  Secondary restore/diagnostic failures preserve the primary error and do not
  stop later objects. Source-pose sampler caches join mixer/fade/warp snapshots;
  deferred event dispatch restores original property descriptors. CPU transition/
  event/retry diagnostics, eight Chromium cases with independent native controls
  and 17 existing animation/target tests pass. New tests/coverage and full source/
  transition/clone/device qualification remain deferred.

- Integrated terrain/particle XML staging before factories, RTTs, archives,
  dependencies and adapters, including malformed overwritten fields, grid limits,
  masks and application data. Caller XMLDocument inputs are isolated from callback
  edits; metadata copying preserves literal prototype keys. Published OgreMax
  source comparison corrects particle default queue ownership and preserves
  resource query defaults for zero masks. CPU/Chromium diagnostics and the 17
  existing terrain tests pass; new tests/coverage and full V2 qualification remain
  deferred. See docs/EXTERNAL-XML.md for source versus bridge-extension boundaries.

- Integrated successful-operation unload through disposeOgreResources for XML
  graphs/keyed results and material libraries. Private runtime controllers/hooks,
  lighting variants, lazy native shadow maps, RTT/depth captures and recorded
  resources share teardown before GPU drain, including detached objects. Borrowed
  resources and caller replacements survive; active loader scopes reject unload,
  stale helpers reject reuse and every cleanup is attempted despite errors.
  CPU/Chromium unload/reload and existing terrain/multipass diagnostics pass;
  new automated tests, clone/streaming and full source/device qualification deferred.

- Shared native-render recovery for dispatched XML scenes, RTT captures and depth
  publication: synchronous object/material/shadow hooks, shader compilation,
  buffer draws and clears retain the first thrown value until r160 completes its
  normal stack cleanup. Nested failures remain independently catchable. Paired
  after hooks still run; exact callback descriptors return, foreign replacements
  survive, and manual shadow updates are dirtied for retry. CPU and Chromium
  failure/retry, nested, shadow and multipass diagnostics pass. Arbitrary native
  collection/resolve failures, pixels and callback side effects are not rolled
  back; new automated tests and full qualification remain deferred.

- Grouped terrain-controller development: XML LOD/composite/morph selection now
  shares rollback of owned slots/uniforms/caches and rejected-frame variants.
  Exported/bound updateOgreTerrain and disposeOgreTerrain provide explicit CPU
  updates and controller teardown, preserving decoded resources and later caller
  edits. Secondary cleanup errors no longer replace primary update failures;
  unused composite GPU resources follow the operation ledger. Targeted CPU and
  Chromium combined-scene diagnostics pass; new tests/coverage and full
  source/device/streaming/clone/unload qualification remain open.

- Native PF_DEPTH cube/volume development: original scene depth is captured per
  face/layer in private 2D attachments and published as raw Float32 red-channel
  data for ordinary cube/3D samplers. This is explicit storage conversion, not
  native depth-format/comparison sampling. Capability guards, independent
  clear-disabled history, resize initialization, removed-layer cleanup and
  rollback/teardown are integrated. CPU lifecycle and Chromium depth/stencil-route/
  persistence/recovery diagnostics pass; new tests and full qualification deferred.

- Grouped render-target XML development: shared CPU descriptions validate all
  dimensions/formats/flags and repeated colour/plane/object/material blocks before
  manager factories, allocations, archive mounting or dependency requests. The
  selected values feed discovery and binding without callback-time DOM rereads.
  Live GPU limits reject the selected RTT batch before its first output clear;
  resized 3D targets render their current layer count. CPU malformed/replacement/
  resize diagnostics and Chromium volume/cube/recovery/mirror rendering pass.
  New automated tests/coverage and full format/device qualification remain deferred.

- Grouped resource-lifecycle development: scene/material loads, adapter graph
  adoption, native shader/UBO resources, late factory results, mounted image URLs
  and RTT disposal share rollback ownership. Every registered cleanup is attempted
  at most once; secondary failures no longer mask the initial loading error.
  Explicit adapter own/borrow helpers protect shared inputs and reject silent
  cross-operation reuse. Successful decoder helpers seal, and the texture barrier
  includes requests added during settlement. Targeted CPU and existing Chromium
  diagnostics pass; whole-scene teardown and final automated coverage remain open.

- Transversal material-pass development: planes, billboard quads, decoded external
  drawables and final batch outputs receive complete selected streams. Generated
  layers are not rebaked/reinstanced as separate members. Live instance/morph
  state and primary draw-time facing are shared, without duplicate native shadow
  casters/ray hits. Billboard colour/alpha follows each RTT scheme layer with
  scoped ownership. Invalid libraries retain old owner shells; scheme cleanup
  attempts all releases and keeps initial errors. CPU/Chromium diagnostics are
  recorded; new automated tests and coverage remain deferred.

- Grouped converted-material illumination development: source-order technique
  compilation now connects ambient-only passes, black depth seeding, direct-light
  splits, cutout-alpha retention and multiplicative decals to stencil additive
  frames and RTT scheme peers. Later untextured decal-phase passes are omitted.
  Standard-profile Phong defaults now match OGRE black specular/zero shininess;
  StarMade and ordinary Three materials retain generic BRDF splitting. Strict
  alpha rejection now distinguishes equality and the zero threshold. Advanced
  scripts/programs and strict alpha-to-coverage still require explicit adaptation.
  New tests/coverage remain deferred; diagnostic rendering is not release qualification.

- Integrated stencil source selection/extrusion development: retained full-detail
  Mesh/entity bounds and attachment boxes, origin-centred sphere/directional AABB
  queries, external frustum/light wedges and squared-distance-minus-radius far
  filtering replace tight live world-AABB eligibility. Raw source direction
  magnitude informs queries; finite endpoints normalize in object space with
  inverse-column distance conversion and positional max/min scale inflation.
  Explicit world-distance extrusion remains available; singular object-space
  transforms contribute no closed volume. Lazy policy callbacks preserve the
  custom GPU adapter boundary. Eight native XML WebGL diagnostics combine both
  techniques/projections, useful off-view casters, far cutoff and nested mirror
  RTTs with expected pixels/state restoration and GL0; four adapted mirror cases
  retain their pixels with shared policy. CPU boundary/irrelevant-caster/anisotropic
  diagnostics supplement development. New regression tests/coverage remain deferred;
  plugin, skeleton/batch, numerical/device and full source parity are not claimed.
- Integrated mirror/clipping/custom-program development: surface clips remain
  active while closed stencil shells count unclipped in conservative z-fail;
  reflected modulation uses a neutral camera and validates the authoritative view.
  Operation-captured volume/illumination adapters feed XML frames and RTTs, with
  distinct fresh geometry/buffer ownership, per-light budgets and synchronous/
  late-result rollback. Plain nested shader structs/arrays restore descriptors,
  sparse holes, aliases/cycles, native math and typed/DataView bytes without getter
  invocation. Actual r160 Chromium/SwiftShader diagnostics combine both XML
  stencil techniques/projections with nested mirror RTTs: expected shadow/light/
  clipped probes, parent state restoration, exactly-once shell release and GL
  error zero. Targeted CPU ownership/uniform/snapshot diagnostics and JSDoc checks
  supplement development only; regression tests/coverage remain deferred and full
  v2 format/device/custom-program qualification is not claimed.
- Grouped nested-frame/RTT isolation development (tests deferred): private frame
  stacks replace the same-scene lock. Independent outputs expose original
  materials, light intensities and scene hooks before RTT scheme/visibility work;
  parent bindings, native pose/model-view/normal/projection matrices and explicit
  shader math/typed/numeric uniform values restore. Read-only pose refs copy in
  place. Distance scopes establish independent camera bases without dropping the
  new frame's own filter. Outputs/temporary receiving attachments reserve per
  renderer across scenes, rejecting feedback before RTT clears. Main/RTT clipping
  clients share native cache tracking. Cleanup attempts every tracked step and
  preserves the first operation failure. Syntax/import/JSDoc and CPU isolation
  diagnostics only; geometry/bone palettes, nested uniform structs, source/device
  parity and actual WebGL qualification remain open. No new tests or coverage
  exclusions added, and no release qualification claimed.
  The same lot also snapshots native instance matrices/colours/counts, morph
  weights, bone matrices/poses and geometry/object culling bounds, plus private
  terrain LOD cache maps/morph vectors. An initially missing native bone texture
  retains Skeleton ownership. Instance arrays re-upload via an invisible no-draw
  native refresh before a suspended draw resumes, including caught callback
  failures after successful CPU restoration. Versions advance rather than roll
  back GPU caches; actual upload timing/pixels remain unqualified.
- Grouped XML/runtime/RTT stencil integration (development, tests deferred):
  stenciladditive/stencilmodulative select real frame controllers through private
  scene routes and exported/bound renderOgreScene. A single native render rejects
  instead of silently omitting shadows. Source distance filtering and converted
  retained shadow far distance are wired; texture-only settings stay inactive.
  XML RTTs use the same route and provision stencil, including packed PF_DEPTH.
  Compatible single-sample WebGL2 targets can receive explicit additive depth
  transfer. Source hook/registration rollback and reflected work callbacks retain
  graph identities. Syntax/import/JSDoc and CPU wiring diagnostics only; mirror
  clipping, orthographic infinity, nested same-graph frames, full source/device
  parity and new CPU/WebGL qualification remain open.
- Complete additive frame development lot (tests deferred): a shared numeric
  queue controller orchestrates ambient, every visible direct light with optional
  stencil receipt, manual decals, ordinary transparent collections and unshadowed
  queues. Shadow selection does not remove non-shadow-casting direct illumination.
  Mixed material slots, source scene hooks and reversible light/material bindings
  use one frame transaction. Owned floating RGBA/depth/stencil accumulation checks
  extensions/completeness and retains physical viewport/scissor coordinates;
  canvas output applies one global native tone/colour conversion, linear RTTs copy
  radiance. Output copies colour only, not destination depth/stencil. All owned
  resources release and renderer state restores after errors. Syntax/import/JSDoc
  checks only; XML/RTT activation, source heuristic/device parity and qualification
  remain open. This does not change the private alpha version or release gates.
- Additive illumination development (tests deferred): owned ambient/direct BRDF
  variants, direct/indirect clearcoat and sheen splitting, emissive/fog/environment
  contribution partitioning and additive RGB with preserved framebuffer alpha.
  Native/manual/unlit draws require linear accumulation; automatic lit splitting
  rejects incompatible blend/depth/stencil/transmission policies. Converted
  illumination_stage assignments follow all-or-none technique semantics.
  Reversible intensity scopes select ambient or one direct light without changing
  parenting, visibility, layers or native light-array identities. Synchronous
  explicit material factories enforce fresh ownership and clean rejected late
  outputs. JSDoc/syntax/import checks only; complete additive queue rendering,
  HDR target/compositor and XML/RTT integration remain open.
- Stencil closure development (tests deferred): explicit homogeneous infinite
  directional/positional extrusion, W=1 source caps/W=0 endpoints and four-channel
  position streams without misleading finite bounds. Optional raw fragment-depth
  counting preserves far closure without changing the receiving projection or
  interpolating a vertex-only depth clamp. Native perspective logarithmic depth
  reconstructs physical distance through world W; finite orthographic depth stays
  projected. WebGL2/EXT_frag_depth, depth-range/coefficient/W/numeric checks guard
  usage. Mask/scene controllers forward the mode; infinite streams auto-select
  z-fail and still reject orthographic infinity pending a correct representation.
  Syntax/JSDoc only, no GPU/format-completeness or V2 release claim.
- Modulative stencil scene-controller development (tests deferred): numeric
  source queue/priority orchestration, mixed-slot receiving/nonreceiving/
  transparent phases, ordinary early/late sky/background/overlay queues,
  once-per-frame scene hooks and per-light clear/count/modulate. Queue-only
  variants retain effective blending, deformation and shader/callback resources;
  source-aware transparent sorting and recursion guards are staged. Finite
  positional range spheres and remaining-world-AABB-range caster distances cap
  extrusion. All light clip plans validate before owned colour draws; bindings,
  hooks, frame state and owned resources restore/release on errors. XML remains
  gated on full additive/infinite/source-distance/RTT/attachment integration.
- Stencil framebuffer development lot (tests deferred): per-volume conservative
  auto/z-pass/z-fail selection, triangle/range/camera/closure validation before
  effects, active eight-bit attachment checks, ordered native counting renders
  and raw NotEqual-zero full-screen RGB modulation preserving destination alpha
  and depth. Fixed-function/raster/framebuffer/renderer settings restore and
  owned draw resources release even on errors; borrowed volume graphs remain
  untouched. Stencil contents are intentionally cleared/accumulated, not saved.
  XML techniques still reject pending full queue/controller/additive/infinite
  closure integration and qualification.
- Stencil development foundation (not complete XML support; tests deferred):
  finite world-space caster volume preparation with exact seam welding, oriented
  silhouette adjacency, direct light/dark caps and current skin/morph/instances.
  Negative/singular transforms, draw ranges/groups, topology/numeric/budget guards
  and atomic owned geometry allocation are handled. New public preparation and
  counting-material helpers provide source z-pass/z-fail operations. Disposers
  preserve source resources and attempt all owned releases. XML stencil types
  still reject pending camera-safe closure/compositing/queue/framebuffer work.
- Scene-manager development lot (tests deferred): source category/exact-name
  selection, operation-local validated factory Maps, fresh synchronous Scenes
  and optional conservative query selectors. CPU preflight remains resource-free;
  managers instantiate once before RTT/resource work, with retained callbacks and
  initial resource ownership. Models do not invoke factories. Native non-generic
  categories and named OctreeSceneManager add live ray/box/sphere octree candidates,
  retaining exact predicates/order/masks and conservative numeric boundaries.
  Selector views isolate input bounds and reject duplicates/foreign/async records.
  Syntax/JSDoc checks only; portal/BSP/octree XML and complete plugin behavior
  remain open. Earlier generic-only rejection tests are not a current PASS.
- Scheme runtime integration (development, tests deferred): alternative RTT
  surfaces now receive scoped OGRE/native spot/rectangular lighting, XML fog and
  explicit custom-parameter uniforms. Private shader lineage survives loader
  variants without trusting XML metadata. Material-only facades preserve attached
  lights and the main graph restorer. Scoped shadow snapshots restore caster/
  receiver flags, depth bindings, ownership records and overlay attachments;
  newly created variants leave caches and allocation ledgers while existing
  resources survive. Cleanup proceeds through all layers and restores framebuffer
  state even on disposal errors. Full rendering/lifecycle qualification remains.

- Material technique/RTT development lot (tests deferred): native conversion now
  retains every technique/pass, named schemes, source indices and LOD descriptors.
  Private weak libraries preserve resource identity without cyclic userData.
  New getOgreMaterialTechnique exposes explicit lookup. XML RTT bindings resolve
  nonzero techniques and apply to later-activated scheme surfaces. Scoped scheme
  streams support differing pass counts and grouped slots with exception cleanup.
  Pass children use identity TRS, shared deformation/instance data and retained
  hooks rather than doubling owner transforms. Resource rollback covers alternate
  techniques/passes while full supplied libraries remain borrowed. Syntax/JSDoc
  checks only; renderer/ownership/error/LOD/device/program qualification remains.

- Animation evaluation transactions (development, qualification deferred): owned
  updates now restore r160 fade/warp pools, action scheduling/effective fields,
  interpolation state and native property buffers on rejection. Loop/finish events
  publish after frame commit rather than leaking from a rejected update; listener
  failures occur after commit. Recursive evaluation rejects, private finish-event
  provenance preserves downstream application pauses, and dispatcher overrides
  remain application-owned. Complete callback/cache/clone behavior remains open.
  New tests/coverage are deferred at the user's request; prior green results do
  not qualify this added production code. Existing release gates are unchanged.

- Scene ownership/fallback follow-up: source-level lights, OgreMax root cameras
  and external holders no longer inherit nodes-container TRS; DotScene cameras
  retain nodes ownership. Source scene light creation disables fallback, even
  for invisible/zero-power lights; model/adapters do not execute that reader path.
  This corrects the earlier utility-only fallback description below. Scene bone
  light/camera skip selection follows null-node ownership while ordinary node
  and model objects remain. Seven CPU regressions and 864 imported/864 native
  WebGL frames qualify transforms/tracking/provenance/skipped errors/retention/
  retry, with exact pixels and draw counts. Current CPU suite: 707 tests, 89
  production files at unchanged per-file 100% lines/branches thresholds. Source
  notices and scene-frame documentation updated; full V2 blockers remain open.

- Scene loading-policy batch: all sixteen historical OgreMaxScene loading bits
  are available as frozen OgreMaxLoadOptions constants and operation-local
  loadOptions. Owned scene selection precedes preflight/dependencies; nested
  models remain intact and the no-animation-state bit propagates. NO_EXTERNALS
  preserves adapters/updates/material scripts while suppressing public storage.
  Source default lighting follows reserved-name, black-ambient, axis and scene
  frame rules. Alias vectors now replace full blocks, retain empty/duplicate
  records and publish both dictionaries atomically after validation. Eleven CPU
  regressions cover 144 skip/72 alias configurations, 256 overwritten malformed
  alias rejections, invalid masks, DOM/ownership, errors/retry and concurrency;
  test:browser:loading adds 488 imported/488 native controls with analytic pixels,
  alias replacement/reset/retained/retry frames and exact draw counts. Legacy
  empty/duplicate-name rejection fixtures are source-corrected with positive
  record/mask assertions; malformed-bit replacements preserve all 320 structural
  rejection oracles and all bit/error/namespace/queue/raycast checks remain.
  JSDoc/source/licence/inventory updated, coverage thresholds unchanged; skipped
  spatial/stencil/terrain/versioned gaps are not converted into release support.

- Material/texture-shadow receiver batch: source RGB destination dependence,
  first-pass depth/colour collection selection and diffuse alpha without implicit
  blending. Private technique identities survive variants and batch reparenting;
  non-integrated shadows partition objects/material slots while integrated
  shader-owned receipt remains. Custom overlays accept blended solids, skip
  transparent slots and roll back owned placeholder/variant allocation failures.
  Ten CPU regressions cover 800 factor/depth cases, script ordering, mixed slots,
  errors/retry, 32 public configurations and ordinary/static/instance assembly.
  New `test:browser:receivers` adds 432 imported/432 independent native frames,
  exact shadow/culling draw counts, per-draw hook preservation, explicit OGRE
  lighting-scope rebinding and RGBA blend controls. The variant factory now keeps
  onBeforeRender callbacks that native Material.copy loses. Two legacy collection
  expectations are source-corrected without dropping colour/factor/equation
  assertions. JSDoc/source/licence/inventory updated; thresholds unchanged and
  stencil/general queue/caster/shader/versioned V2 gates remain open.

- Animation loading/controller lifecycle batch: operation-local
  `createAnimationStates = false` reproduces OgreMax NO_ANIMATION_STATES across
  nested models, retaining validated clips/initial states and no-state library
  collision rules. Public `installOgreAnimationStates` is idempotent, preflights
  bindings/samplers, and supports pose-preserving disposal/fresh reinstall with
  retained source snapshots and application hooks. Native skeletal resources
  remain independent. Ten CPU regressions include 96 loading configurations,
  64 invalid-option/XML rejections, concurrent policy changes, errors/retry and
  real skinned playback. 320 imported/320 native WebGL frames qualify ten phases
  across 32 configurations. JSDoc/source/licence/inventory updated; coverage
  thresholds unchanged and full V2 release blockers remain open.

- Node animation initial-state batch: private source snapshots distinguish scene
  animation blocks, selected model vectors and reused host TRS before OgreMax
  target finalization. Identity recording leaves live TRS untouched; installation
  no longer evaluates key zero. Seven CPU regressions cover 32 combinations,
  empty/reset/growth/ignored vectors, targets, copied state, zero weights, disabled
  edits and complete owned pose/clock/matrix rollback. 448 imported/448 native
  WebGL frames qualify initial/update/lifecycle rotation and scale at centre/edge
  pixels. Legacy TRS-rest values are source-corrected with weighting, ordering,
  rollback, recovery and draw assertions retained. Source/JSDoc/licence/inventory
  updated; native interop/options/creation-order/versioned V2 gates remain open.

- Scene/model animation-library batch: private XML creation events replay after
  dependency assembly and before mixer installation. Scene-first names suppress
  model tracks; model-first scene declarations reject OGRE's duplicate-state
  error, including disabled/empty states. Native skeletal clips remain separate.
  Seven CPU regressions cover original targets/settings/DOM, sixteen rejection/
  retry pairs, exact-once owned cleanup, preserved borrowed resources, prototype
  names, native playback and load observer/error identity. 192 imported/192 native
  WebGL frames qualify retained rendering and renamed recovery. JSDoc/source/
  licence/inventory updated; source initial-state identity, state-loading options,
  broader creation/lifecycle/versioned parity and final V2 release remain open.

- Model namespace/creation-order batch: private source records apply one outer
  baseName to nested nodes, movables and node clips, including empty names;
  bones, resources and adapters retain their own labels. Referenced root/child
  animations precede host declarations with first-name creation and actual-owner
  UUIDs. Assembled node/movable collisions reject in both policies with borrowed
  ownership preserved. Seven CPU regressions cover 48 two-instance configurations,
  eight rejection/retry pairs, actual skinned resource identities/playback and standalone/load
  entry paths. 192 imported/192 native WebGL frames qualify source-time poses.
  Existing prefix labels are corrected without removing pose/rollback oracles.
  Source/JSDoc/licence/inventory notes updated; scene/model interleaving, special
  factories, deep-reference grammar and full V2 closure remain open.

- Scene names/typed bindings/RTT visibility batch: six movable families use the
  OgreMax named-owner fallback; cross-category duplicates reject without disposing
  borrowed materials. Public `getOgreObjectByName` and internal target/RTT bindings
  distinguish node, camera and logical movable namespaces. Reflection/cube
  reference hiding affects direct movable peers, not child nodes. Six CPU
  regressions include 192 constructor combinations, actual cube node identity,
  owned cleanup/retry and independent native clone/JSON lookup. 32 imported and
  32 independent native WebGL frames qualify masking and restored rendering.
  One existing positive fixture gains explicit plane/billboard names to avoid
  a source-forbidden inherited-name collision; its original assertions remain.
  JSDoc/source/licence/inventory notes updated. Model transitive naming and
  controller/global resource/versioned parity remain open; no final V2 claim.

- Target/model/animation lifecycle batch: private binding ownership transplants
  reused model roots and root references, including nested prefixed instances.
  Dependency setters wait for final assembly; looks precede effective tracking,
  repeated trackers replace stale callbacks and host setters override template
  roots. Late failures restore owned target orientations/bindings, prior rebind
  callbacks and XML animation pose/action/mixer clocks plus descendant caches.
  Seven CPU regressions and 64 imported/64 independent native WebGL frames
  qualify root/local/loop/error/retry/override semantics and synchronous adapter
  error identity. Existing model-target/repeated-DotScene-block extensions are
  distinguished from source grammar. Source docs/JSDoc/licence/inventory updated;
  events, fade/warp pools, application state, native clones and full V2 closure
  remain open. Existing coverage thresholds and regression oracles retained.

- Scene/root/node/target XML batch: shared owned CPU descriptions precede public
  RTT/archive/material/mesh effects. Source empty look space, root/container TRS,
  application data, aliases, node visibility/model references/source names and
  selected target values/input share validation. Optional units have an explicit
  local Float32 reciprocal guard. Six CPU regressions qualify 896 malformed
  rejections/448 retries and twenty spelling paths; the older camera matrix now
  includes both DotScene target families, with 704 rejections/352 retries.
  Existing late RTT-cleanup assertions remain beside new early-allocation guards.
  160 imported WebGL frames/96 native controls qualify root conversion, repeated
  containers, live targets and rejected/corrected borrowed reuse. Full JSDoc and
  source/licence/inventory notes added; resource/name/controller/versioned complete
  parity remains open. No final V2 release or publication claim.

- Node-animation XML batch: shared CPU decoding now validates nested grammar,
  selected clocks/TRS/modes/flags and DotScene duplicate names before public scene
  RTT/archive/material/mesh effects. Source OgreMax absent names/clocks and empty
  interpolation tokens use defaults. Repeated model vectors resize/carry/drop/reset
  by slot, with parent-first creation; scene blocks retain XML position. Six CPU
  regressions qualify 704 malformed rejections/352 retries, ownership, eight
  spelling paths, source/dialect/default/selection and deferred boundaries.
  160 imported WebGL frames plus 64 native controls qualify source poses,
  rejection/retained rendering and corrected borrowed reuse. The empty-name
  negative oracle was reassigned to the existing DotScene nonempty-name guard with positive
  OgreMax proofs, not globally suppressed. JSDoc/inventory/notices updated;
  controller/device/resource/model-reference/versioned completeness stays open.

- Entity-family input staging: ordinary descriptions and selected temporary
  static/instanced members validate before public RTT/archive/material/mesh
  effects through shared CPU decoders. Nested field spelling/application data,
  original attachment identities, exactly-once/strict/deferred diagnostics and
  source policy reuse preserve distinct reduced manager semantics. Seven CPU
  regressions qualify 704 malformed rejections/352 retries and ownership/source
  boundaries; 144 WebGL pixels/frames qualify masks/overrides/data rejection,
  retained rendering and corrected borrowed/dynamic-buffer reuse over 48
  reader/projection/mode/dialect configurations. No whole-file atomicity or final
  V2 claim: resource/runtime/numeric/all-version gates remain open. JSDoc and
  entity/inventory/release documentation now describe this staging contract.

- Generic XML query implementation batch: exported queryOgreScene and
  getOgreQueryBounds implement ray/box/sphere/plane-volume/intersection families
  with movable-level XML masks, source default light/effect exclusions and owned
  bounds. Source Entity/quad aggregation, attachment boxes versus base radius,
  parent camera/light bounds, billboard default expansion and source ray-face/
  parameter/signed-zero rules replace triangle-only selection assumptions. Mesh
  base metadata includes shared vertices without renderable consumers and survives
  clone/serialized JSON. Ten CPU regressions and 320 WebGL pixels/frames qualify
  five families, modes/readers/projections/dialects, hidden/mask isolation, shape
  boundaries, ownership, malformed input and corrected recovery. Named types,
  graph order and general maxResults are documented bridge choices, not factory
  API parity. Specialized payload/batch/skeleton-box/projection/numeric/controller
  and portal/octree/versioned format gates remain open; no V2 release claim.
- Camera-family validation batch: a shared CPU-only reader decodes projection,
  clipping, source scene/model orientation, TRS, flags and application data before
  native camera allocation and public RTT/archive/material/dependency effects.
  Recognized root/node/model/bone/first-environment traversal preserves opaque/
  inactive boundaries; warnings emit once and deferred/strict validation stays
  active. Five CPU regressions qualify 688 rejected operations/344 corrected retries
  across 22 malformed families, ownership/DOM/resources, defaults/infinite clips/
  clones and dialect selection. 96 WebGL pixels/frames qualify imported views,
  rejection/unchanged rendering/corrected borrowed-material reuse. Target names/
  DotScene target numbers still validate later; combined numeric/controller and
  versioned XML completeness remain release gates. Official exporter documentation
  links were recovered from the OGRE wiki but their unavailable contents do not
  establish OgreMax 2.6.1 grammar. No final V2 release claim is made.
- Billboard Float32 limits: default/selected dimensions remain positive finite,
  selected positions and rotated UV corners reject overflow before resources.
  Seven extra malformed families extend the matrix to 1056 rejections/528 retries.
  Positive tests qualify Float32 min/max, unquantized accepted values and ignored/
  replaced source setters versus DotScene. Combined transforms/radiance remain open.
- Drawable XML preflight batch: planes/billboards share CPU-only decoders before
  public RTT/archive/material/dependency effects, with no geometry/material or
  borrowed resolver work during validation. Prototype-safe recognized owner edges
  preserve opaque/inactive/manager boundaries. Checked identities emit warnings
  once through a read-through resource context; strict and deferred validation
  remain active. Combined Float32 plane corner overflow rejects earlier, while
  resource-dependent opacity retains later cleanup. Five CPU regressions qualify
  832 malformed operations/416 retries across 26 families/policies/modes/dialects/
  readers, ownership/DOM/resources, diagnostics and stage boundaries. 48 WebGL
  pixels/frames qualify rejection/retained rendering/corrected material reuse.
  Former late-error cleanup oracles now require no allocation; genuine resource
  failures remain tested. Full XML/GPU/resource/controller closure stays open.
- Plane constructor/default basis batch: published PlaneParameters confirms
  normal zero/upVector +Z for both readers. Valid omitted-up geometry now follows
  the source +Z/skew basis and UV orientation; explicit degenerate bases reject
  before geometry/material allocation. The established source-invalid omitted-
  parallel automatic-frame extension remains, now explicitly marked in userData.
  Five CPU regressions qualify independent vertices/normals/UVs, signed/oblique
  normals, defaults, DOM/clones, pre-allocation/retry, modes/policies/readers,
  nested host isolation and replaced description no-I/O. 336 pixels/84 draws
  qualify both readers/projections/modes and four-colour UV quadrants, with a
  distinct DotScene control. Existing parallel-basis rollback now requires no
  geometry allocation instead of a late disposal. Wider format/RTT/controller/
  shader/device equivalence remains open; source-invalid fallback is not parity.
- Native spotlight rendering/lifecycle batch: imported reversed/equal smoothstep
  edges receive documented portable smoothing on shared owned lit-material
  variants, retaining native distance/colour/specular and all ordinary spots.
  No light properties or global shader chunks change. Per-draw masks track
  visible/layer-selected shadow/map-priority ordering; hooks/cache keys compose.
  Public rectangle layering and later failure cleanup preserve borrowed resources;
  ordered restoration respects replacement/in-place array edits. The exported
  applyOgreNativeSpotLighting supports reapplication. Seven CPU regressions and
  840 new WebGL pixels/draws qualify materials/projections/readers, inverse/equal/
  collapsed/default/empty boundaries, mixed-colour masks and live cone mutation/recovery.
  This closes the recorded native undefined-cone rendering gap for these cases;
  shadow footprint and wider mapped/shader/device/controller parity remain open.
- Model spotlight/rendering batch: source inner40°/outer30°/falloff1 defaults
  replace borrowed scene defaults, and explicit inverted cones are accepted
  without sorting. Local OGRE attenuation preserves RTShader's signed cosine
  ratio without an outer cutoff; exponent-zero zero-ratio remains a documented
  local guard. Three CPU regressions qualify modes/policies/readers/defaults/
  clones/empty fields, DOM ownership and malformed pre-I/O/retry behavior. An
  independent C++ Float32 witness and 344 new WebGL pixels/draws qualify four
  materials, five exponents, scene/model boundary/default/+Z cases. Native-mode
  reversed smoothstep is addressed by the follow-up above; shadow footprint and controller/shader/version
  combinations remain release gaps, not a full-format PASS.
- Model constructor-contract batch: published OgreMaxTypes.hpp confirms model
  light +Z/no-shadow and camera default -Z after stored rotation. Explicit reader
  identity now preserves these defaults without leaking into host scenes; models
  force OgreMax before numeric preflight/material dependencies. Four CPU tests
  and 16 WebGL pixels/draws cover modes/policies/projections, explicit/zero/omitted
  values, direct/public/cloned/nested roots and no-I/O/DOM/retry. The prior unverified
  no-normal camera oracle is corrected against source. Model spot inner40°/outer30°/
  falloff1 is also confirmed and implemented in the follow-up batch above.
- Rectangular LTC rendering batch: local Standard/Physical variants repair the
  axial zero-tangent basis without global shader mutation. Both lighting modes
  activate the correction; explicit applyOgreRectLighting supports reapplication.
  Caller hooks/cache keys and attenuation compose; ordered idempotent restoration
  preserves material replacements and in-place array edits. Preparation/public
  failures dispose owned variants/layers, not borrowed materials. Six CPU tests
  and 100 WebGL pixels/draws cover modes/projections/PBR families, facing/power,
  both fallback axes, isolation/failure cleanup and lifecycle boundaries. The
  previous native/imported axial pair now proves the correction; arbitrary
  shader/shadow/device/clone combinations and format completeness remain open.
- Numeric light batch: a shared CPU-only decoder now validates constructor
  parameters and shared flags before scene resources, with finite GPU power/RGB/
  radiance and positive GPU rectangle dimension guards. Scaled-component rect
  normalization supports tiny/large raw normals. Empty carry-over, explicit zero
  range, reader selection and independently owned values are retained. Three CPU
  regressions cover 384 rejected operations/192 retries across policies/modes/
  dialects and numeric/ownership cases. Thirty-six WebGL pixels/draws qualify
  facing/magnitude/power recovery; two native/imported axial witnesses explicitly
  record the native r160 LTC failure, now contrasted with the correction above.
- Light-family batch: 15 light/transform XML owners preflight spelling, all
  repeated transform numbers and application data before scene dependency work.
  Native directional/spot illumination now shares OGRE's scale-free direction
  with shadows, including singular/negative scales and light-local rotations.
  Clone targets are owned once with independent shadow/data resources; extreme
  raw normals normalize safely and unrepresentable world targets reject/recover.
  Eight CPU regressions and 576 WebGL pixels/draws cover policies/entry points,
  no-I/O/DOM/retry, all four lit material families, both modes/dialects, live
  updates and cloned-light reattachment against independent native witnesses.
  Live XML aiming uses ogreLightDirection rather than target.position; native
  application lights remain target-driven. JSON/controller/shadow/versioned
  completeness and activation/deferred-resource preflight remain open.
- Environment-family batch: 25 XML owners now preflight before RTT allocation,
  archive mounting and material/dependency discovery, including ignored containers
  and replaced/disabled declarations. The source first-container effect remains.
  OgreMax sky rotations now retain last setters (DotScene first), and empty fog
  mode inherits prior state instead of rejecting. Orthographic sky behind-camera
  faces no longer reappear after far-depth remapping: original view-near clipping
  is preserved with camera-local uniforms and incompatible shader shapes reject.
  Seven CPU regressions and 112 WebGL pixels/88 frames qualify grammar/source
  fields, public modes/policies, no-I/O/DOM/retry, camera/rotation/clipping and fog
  equations/reset. Broad renderer/lifecycle/exporter-version parity stays open.
- Empty-mesh conversion/runtime batch: explicit zero-vertex geometry and
  absent/empty submesh containers now follow the source reader. Six topologies
  and both index policies retain native empty geometry, aliases and clones/JSON.
  Zero-vertex pose/morph data validates fully before retaining owned track records
  and removing native bindings/GPU channels; no zero-height morph texture is
  uploaded. Source null LOD bounds/radius qualify four built-in strategies and
  manual/generated levels. Five CPU regressions and 464 WebGL pixels/232 frames
  cover public policies/loading, malformed-input/no-I/O failures, corrected retry,
  data ownership, independent visible animation/rest and LOD transitions. Source
  empty-resource rejection oracles were corrected; actual human-error guards
  remain. Complete batch/shadow/controller/version compatibility stays open.
- Omitted XML bone weights now contribute zero as in the source reader, rather
  than the DTD default one. Explicit invalid weights and zero-only/underassigned
  vertices still reject. Two CPU regressions and 48 WebGL pixels/24 draws cover
  public modes/policies, shared/dedicated data, legacy tags, immutable DOM,
  atomic attribute preservation, rejection before dependency I/O, corrected retry,
  ignored-bone isolation and actual skinning/rest recovery. JSDoc, migration and
  source evidence distinguish the reader's defaults from the DTD.
- Source XML bone-assignment ownership: shared submeshes reject private entries
  instead of overriding root weights. Empty root/private containers are no-ops,
  and empty shared private blocks cannot hide root weights. Two CPU regressions
  and 48 WebGL pixels/24 draws cover public loading/policies, empty/absent cases,
  pre-skeleton-I/O rejection, DOM preservation, error/retry and native/skinned
  rest/motion/recovery. Nonempty invalid/zero-only influences still reject.
- Shared pose/morph targets without rendered consumers now convert and validate
  normally, retaining source handle-zero geometry JSON and owned animation records
  in `ogreDormantSharedVertexData`. Dormant bindings do not enter live clips or add
  draws/deform dedicated data. Three CPU regressions and 32 WebGL pixels/16 draws
  qualify public modes, reference/baseinfo/type/count validation and retry, metadata
  ownership and independent active pose recovery. Absolute morph positions/normals
  now reject Float32 overflow before channel insertion. Dynamic consumer rebuilding
  and complete controller/LOD/batch/shadow compatibility remain separate gates.
- Omitted mesh usesharedvertices now selects dedicated data, matching the OGRE
  reader rather than its DTD. Existing shared fixtures declare true explicitly.
  Two CPU regressions and 48 WebGL pixels/24 draws qualify public loading modes,
  omission/explicit flags, geometry/root-weight isolation, clone/DOM ownership,
  malformed flags, missing geometry, pose motion and failure/rest recovery.
- Whole-mesh XML spelling preflight for all 38 pinned DTD owners and explicit
  existing extensions, before allocation/dependency I/O. Four CPU regressions
  compare every owner/field/child edge to the DTD and cover public policies,
  ignored blocks, prototype/misplaced fields, exact-once source-order diagnostics,
  immutable DOM and standalone helpers. Existing WebGL assertions remain intact.
  Cardinality/order, ignored numeric/enum values and version completeness remain
  separate release gates; this is not a format-completeness declaration.
- XML bone assignments now preserve repeated slots and retained source order,
  removing earliest lowest-weight ties. Float32 conversion/sums and epsilon-aware
  normalization follow OGRE; sum overflow rejects before attribute replacement.
  Two CPU regressions, an independent C++ probe and 48 WebGL pixels/24 draws cover
  direct/public loading modes, shared/dedicated skinning, rounding/tolerance,
  malformed inputs, ownership, failure/retry and rest recovery. Broader packed
  weights, software/hardware and renderer combinations remain separate gates.
- Source XML submesh alias tables and public `getOgreSubMesh` lookup, preserving
  many-to-one aliases, repeated-name last destinations and empty/prototype names.
  All containers validate before allocation while only the first applies.
  Three CPU regressions qualify public loading/policies, malformed data/ushort
  limits, clone/JSON ownership, skeleton replacements and generated LOD; 12 WebGL
  pixels/six two-draw frames qualify named materials and clone independence.
- Active XML action times/weights now preflight before mixer advancement, avoiding
  earlier finish events on invalid later states. One CPU regression and 48 WebGL
  pixels/24 draws cover all readers, public loading policies, malformed inputs,
  inactive-state isolation and corrected recovery. Arbitrary callback/fade/warp
  failures and full event rollback remain separate gates.
- Nonloop XML states now keep enabled/unpaused endpoints and can reverse without
  reset, matching OGRE. Held endpoints do not repeat finish events; listener pauses
  remain authoritative. Instance finish handling isolates foreign actions and
  respects application dispatch overrides during cleanup. Two CPU regressions and
  84 WebGL pixels/42 draws qualify public readers/modes, holds, reverse and listener
  pause/resume. Nested events, callback disposal and general lifecycle remain gates.
- Owned XML scene/model actions now accumulate source Float32 times and use signed
  fmod for infinite loops, preserving reverse and unchanged-rounding behavior.
  Failed updates restore owned poses, action clock fields and mixer time/index.
  Three CPU regressions and an independent C++ probe qualify public readers/modes,
  tick loops, seeks, long remainders, overflow/rollback/retry and prototype isolation;
  120 WebGL pixels/60 draws qualify loop/clamp/reverse, recovery and disposal in
  both projections. Native events/fades, mesh/skeleton clocks and general controller
  rebuilding remain separate gates.
- Explicit skeleton state evaluation now wraps supplied absolute Float32 times
  strictly beyond positive duration, retaining equality endpoints and avoiding
  zero-duration division. All states validate before pose commit, including zero
  weights; caller inputs remain unchanged. Two CPU regressions and 288 WebGL pixels/
  96 two-draw frames qualify weighted local/linked skinning and attachments across
  public policies, blend modes, projections, durations, overflow and recovery.
  Native mixer accumulation/AnimationState clocks and fades remain separate gates.
- Imported scene/model/skeleton timestamps and every XML clip length now use
  finite default source Float32, matching mesh key insertion. Positive underflow
  remains a zero-length clip; negative raw lengths reject instead of native auto-fit.
  Two CPU regressions cover all public families/modes, collisions, decimal/large
  values, signed zero, errors/retry and native motion; 288 WebGL pixels/144 draws
  qualify orders/projections/underflow and skinning. Runtime action accumulation
  and general source arithmetic remain separate open gates.
- Mesh pose/morph keys now sort signed/repeated source Float32 times stably,
  including tokens that round to the same time. First-equal sampling retains
  source-order jumps and baseinfo identity; pose trim preserves duplicate rows
  by index. Three CPU regressions cover native/public modes, negative/exact baseinfo,
  rounding, clone/trim/DOM ownership and errors/retry; 192 WebGL pixels/96 draws
  qualify motion and recovery in both orders/projections. Runtime timing and broader
  renderer/lifecycle precision remain open.
- TRS keys now accept signed and unordered timestamps with stable source-order
  duplicates. Exact timestamps select the first equal key, while later sampling
  starts from the last duplicate. Two CPU regressions and an independent C++
  probe cover insertion, arrays/DOM/clones, spline/spherical transforms, public
  modes and errors; 480 WebGL pixels/200 frames qualify source-order jumps,
  skinning/attachments, baseinfo and recovery in both projections.
- Scene/model and skeleton TRS keys may now exceed clip duration without changing
  its playback bounds. Shared scenes retain the first duration; skeleton baseinfo
  still interpolates later keys. Three CPU regressions cover public modes, zero/
  positive lengths, clones, endpoints, recovery and malformed times; 192 WebGL pixels/
  80 frames qualify scenes/models, skinning and bone attachments in both projections.
  Wider Float32 arithmetic and renderer/lifecycle parity remain open.
- DotScene animation names now enforce source scene-wide uniqueness rather than
  accepting compatible shared clips. Identical declarations reject too. A CPU
  regression covers public modes, XML orders, unusual names and retry/playback;
  12 WebGL pixels/six draws prove retry, stop and restart in both projections.
- Shared OgreMax scene animation declarations now append tracks in XML order,
  including repeated same-node bindings, while first clip/state parameters remain
  effective. Models instead keep the first declaration only. Malformed ignored
  fields still reject. Three CPU tests cover orders, weighted TRS/rotation,
  sampler settings, public sync/async errors and instance independence; 96 WebGL
  pixels/48 draws qualify scene/model differences and state recovery in both
  projections. Key insertion and clone/controller/version parity
  remain gates; valid OgreMax duplicate/conflict test oracles were source-corrected.
- Empty scene/model node animations now retain source state/target identity
  without empty native TRS bindings. Enabled tracks still reset their node at
  zero weight; disabled edits and disposed controllers remain untouched. Model
  root targets retarget before installation, independently of children. Three
  CPU tests cover dialects/durations/modes, public sync/async, errors/rollback,
  shared empty/keyed order and model isolation. 192 WebGL pixels/96 draws qualify
  reset, restart and disposal in both projections/dialects/durations. General
  clone/JSON/controller and same-name declaration parity remain gates.
- Zero-keyframe skeleton tracks now remain source no-ops with duration/target
  identity but no empty native TRS buffers. Baseinfo still checks source targets
  and rejects unsampleable zero-key references explicitly. Three CPU tests cover
  durations, identity/errors/order, native playback/clone, average/cumulative
  mixing, linked empty clips and public sync/async retry. 216 WebGL pixels/72
  two-draw frames qualify skinning/attachments under native and source-state
  playback, reset and recovery in both projections/durations/modes. Broader linked
  identity/base dependencies, scene empty keys and lifecycle/render cases remain gates.
- Skeleton rest and key TRS now select source first canonical blocks instead
  of generic scene last-write transforms; local aliases fall back only without
  canonical fields. Malformed ignored repeats still reject and DOM ownership is
  preserved. Two CPU tests cover rest/key motion, rotation/scale, baseinfo,
  endpoints/cursor recovery and public strict/permissive sync/async retry.
  Sixty WebGL pixels/20 two-draw frames qualify native skinning and bone-attached
  geometry in both projections. Wider defaults/precision and lifecycle/render
  combinations remain gates.
- Skeleton animation names and per-clip bone targets now reject source-invalid
  duplicate identities instead of aliasing clips or native bindings. Two CPU
  tests cover both XML orders, distinct/prototype-like identities, native motion,
  public strict/permissive sync/async rejection/retry, action switching and
  independent buffers. Linked-source precedence and broader lifecycle remain
  separate qualification.
- Skeleton XML now preflights attribute/child spelling on all twenty DTD owners,
  including ignored repeated containers, before construction and linked I/O.
  Public sync/async and transitive dependencies share strict/permissive policy;
  local transform/interpolation extensions remain explicitly accepted. Five
  CPU tests cover every owner, source diagnostics, DOM ownership, required-value
  typos, motion/recovery and transitive failure/retry. DTD cardinality/order,
  duplicate identity, ignored numeric data and wider lifecycle remain gates.
- Mesh and skeleton baseinfo accept source omitted-time zero defaults and
  absent/empty self-reference names, despite stricter DTD requiredness. Explicit
  malformed/empty numeric tokens still reject instead of silently defaulting.
  One CPU regression covers both XML orders, public strict/permissive sync/async,
  immutable references, native motion/scale, errors and retry. 192 WebGL pixels/
  96 draws qualify pose defaults, motion, endpoints and recovery; broader
  quaternion/skinning/controller and precision cases remain gates.
- Repeated XML pose references now preserve ordered first-match interpolation
  and per-entry baseinfo subtraction instead of last-write weights. Native
  clone/trim retain list ownership/alignment, and optimization retains interval
  multiplicity. Four CPU tests cover motion, endpoints, cursor recovery,
  lifecycle, malformed inputs/overflow and public sync/async retry. 120 WebGL
  pixels/60 draws qualify self/external/no baseinfo in both XML orders and
  projections. Weighted/normal/deformation combinations, serialization and
  wider precision remain gates; this is not complete animation parity.
- Mesh pose and skeleton baseinfo now use source Float32 reference-time wrapping
  instead of rejecting times beyond clip duration. Equality preserves the
  endpoint, negative times sample the first key, and zero duration never divides.
  Float32 overflow rejects explicitly. Four CPU tests cover limits/errors, pose
  self/external/order and immutable references, skeleton position/scale, zero
  duration and public sync/async retry. An independent C++ probe and 64 WebGL
  pixels/32 draws qualify numeric rules and rendered displacement in both
  projections. Double-Real/clock precision and broader
  renderer/controller interactions remain gates.
- Pose retained-offset semantics now follow Float32 `1e-6f` filtering, ignored
  duplicate preservation and source normal-mode consistency; malformed and
  overflowing fields still reject, including normal-delta overflow. All source
  poses must retain normals to enable pose normal animation, even when unused,
  empty, discarded or targeting another geometry. Absolute morph normals remain
  independent. Three CPU tests cover orders/sparse data, cutoff/signed zero,
  overwrite, mode/numeric errors and public sync/async recovery. An independent
  C++ cutoff probe and 72 WebGL pixels/60 frames qualify limits, interpolation,
  both projections, global disable, morph independence and recovery. Historical
  readers, weighted blending, hardware precision and wider combinations remain gates.
- DTD-valid zero-keyframe vertex tracks now remain source no-ops while retaining
  target/type identity and clip duration. Empty morph tracks report no normals
  to the source name-ordered policy; empty GPU channels are removed to prevent
  Three.js r160 zero-depth texture uploads. Unsampleable zero-key pose bases
  reject explicitly; corrected reference targets allow public retry. Two CPU
  tests cover duration/geometry, targets/conflicts/duplicates, XML/policy order,
  clip switches and strict/permissive sync/async recovery. Thirty-six WebGL
  pixels/draws prove both projections and policy switching without GL errors.
  Broader clocks/lifecycle, blending, LOD/skin/batch/shadows remain gates.
- Complete direct field-spelling checks for the 13 mesh pose/vertex-animation
  owners, including ignored repeated containers and leaf children, before
  geometry/material allocation. Unknown fields diagnose permissively or reject
  strictly. Four CPU tests cover attribute/child matrices, prototype-like names,
  misplaced known children, allocation suppression, valid mixed animation,
  public sync/async paths, diagnostic order, DOM ownership and required-value
  misspellings. Both WebGL suites remain green. This does not close DTD order/
  cardinality, ignored numeric blocks or full format/source-version gates.
- Vertex baseinfo now retains XML pose-target identity even without native
  influence tracks. Missing base targets reject; matching tracks with empty
  reference lists sample zero. Base names/numbers validate for morph-only and
  empty clips instead of silently bypassing errors. Two CPU tests cover orders,
  missing/empty targets, invalid names/times and public strict/permissive sync/
  async failure/retry. The WebGL matrix expands to 288 pixels/72 two-draw frames
  including empty matching references. Native time wrapping/defaults and wider
  lifecycle combinations remain release gates.
- Sparse pose baseinfo now subtracts sampled weights only from explicitly
  present pose references, matching VertexPoseKeyFrame rather than rebasing
  zero-filled absent keys. Explicit zero and absence remain distinct; base-only
  poses are not inserted and reference clips remain unchanged. One CPU
  regression covers self/external references, both orders, interpolation,
  endpoints and recovery. The pose/morph WebGL matrix now has 192 pixels and
  48 two-draw frames including absent/zero keys and self/external baseinfo.
  Missing reference target tracks and wider controller/lifecycle remain gates.
- Pose/morph tracks now coexist on distinct vertex-data targets, including
  shared versus dedicated geometry, while same-target mixtures still reject
  across clips in either order. Unused poses cannot pollute absolute slots;
  baseinfo rebases only pose weights. One CPU regression covers isolation,
  malformed unused poses, cross-target references and conflicts. Forty-eight
  WebGL pixels/12 two-draw frames qualify both orders, rebasing and recovery.
  Sparse reference slots, weighted blending and wider lifecycle remain gates.
- Absolute vertex morph normals now use source all-keyframe inclusion and the
  final UTF-8-name-ordered target policy rather than XML insertion order. Dense
  GPU normal arrays retain independent base-normal slots for position-only clips
  instead of missing attributes. Duplicate animation names/target handles reject.
  Two CPU tests cover mixed/full/position-only/point layouts, inactive invalid
  fields, independent storage, XML/Unicode order and duplicates; 21 WebGL pixel/
  draw assertions prove normal/time/clip/policy recovery. Broader blending,
  pose/software/LOD/skin/batch/shadow combinations remain release gates.
- Mesh distance LOD now distinguishes source world-AABB and sphere-corrected
  squared distances, camera bias and alternate LOD camera. Distance/PixelCount
  aliases and the pinned sphere default (also when absent) are supported;
  arbitrary strategy substrings no longer masquerade as distance support.
  Two CPU tests qualify bounds, aliases/defaults, equality, clone/raycast and
  numeric failure/recovery. Fifty WebGL pixels/draws prove selection and recovery
  in both projections; two pixels qualify legacy PixelCount. Custom/reference
  view, source precision, animation/batch/shadow combinations remain gates.
- Scene-manager request qualification from the published Scene/Utilities reader:
  non-generic categories and named plugins now diagnose explicitly or fail
  strictly before scene construction, instead of silently selecting generic.
  Two CPU tests cover case/defaults, ten unsupported families, source retention
  and sync/async rejection without mesh requests. The prior vocabulary fixture's
  named Octree false-positive is replaced by backed generic plus explicit
  unsupported tests. Spatial XML and named factory implementations remain gates;
  historical reader TODOs are not a format-completeness waiver.
- Terrain GPU delta validation now rejects Float64, 32-bit integer pointers,
  explicit IntType and instanced streams before upload/material allocation.
  Two CPU tests cover six incompatible/eight accepted layouts, unchanged input
  storage, exact-once XML failure cleanup, borrowed-material preservation and
  corrected retry. WebGL morph/composite/shadow fixtures now use Float16 and
  padded/offset interleaved Float32; eight additional pixels/two draws qualify
  Uint16 fallback in both projections. Wider hardware/storage cases remain gates.
- Default terrain caster separation is render-qualified under XML textureadditive
  shadows: 24 surface and 24 packed-depth pixels prove visible morph alongside
  stable default directional casting across both projections and finite/zero/
  recovery LOD. Six paired colour/caster counts prove one selected level in each
  pass. Native OGRE derives caster programs separately; no speculative morph
  injection into borrowed/custom depth or distance programs is performed. Named
  caster/point-distance/receiver/focused/stencil interactions remain gates.
- Terrain morphing now binds decoded vec2 delta/LOD-threshold streams to owned
  material variants using the source clip-Y operation after projection. Meshes
  own independent transition/target records; borrowed hooks/uniforms stay intact,
  and selected composite techniques reuse compatible variants. Five CPU tests
  cover streams, hook/cache/GLSL3/array composition, active versus commented
  projection stages, reserved identifiers/non-text shaders, compiler/planning failure and
  XML finite/zero/composite recovery. Twenty-four WebGL pixels/six draws prove
  perspective/orthographic movement, exact-threshold controls and recovery.
  Another 24 WebGL pixels/six draws prove composite/detail/composite selection
  with fixed LOD/morph, compensated viewport/bias and restored variant identity
  in both projections, without changing the borrowed composite hook/colour.
  Seams, shadow/depth/clone/live-edit and broader shader/controller combinations
  remain release gates; arbitrary program translation remains adapter-owned.
- Terrain zero/negative pixel-error limits now follow source selection rather
  than reject. Zero creates positive Infinity, skips zero-delta NaN thresholds
  and uses source NaN morph clamp/cache rules; signed zero normalizes as an int.
  Two kernel CPU tests and one public XML test cover signed bounds, cache/state
  limits and finite recovery; twelve WebGL pixel/draw assertions prove selected
  geometry and zero-delta distractor suppression. An independent C++17 expression
  probe is included. Morph shader/seams and broader native precision remain gates.
- Positive XML `tuningMaxPixelError` now selects decoded non-morphing terrain
  geometry before collection, using source viewport/FOV/bias and page-frame
  frustum/distance. Direct groups share the final source error; imported
  orthographic cameras retain FOV radians. Every page validates before cache/
  visibility commit. Four CPU tests cover malformed XML/descriptors, camera and
  converted/global/hidden state plus runtime rollback. Ten WebGL pixels and draw
  counts prove errors 2/4, viewport/bias/distance and one selected geometry.
  Zero/negative errors and morphing reject explicitly pending implementation;
  shader/seam/streaming and wider lifecycle combinations remain release gates.
- Internal source-order terrain quadtree selection kernel: children-first LOD,
  strict thresholds, root fallback, forced sibling quartets, half-radius distance,
  last-quarter morph and default float-epsilon cache behavior. Seven CPU tests
  cover positive state transitions, cull/attachment distinctions, ownership,
  malformed/cyclic/shared/sparse topology, rollback/recovery and a depth-2,000
  tree with 8,001 nodes using iterative traversal. XML/render/shader binding,
  pixel-error factor limits, streaming/ray-box and seams remain open gates;
  `tuningMaxPixelError` is not claimed supported by this prerequisite kernel.
- XML `tuningCompositeMapDistance` now selects decoded terrain detail/composite
  materials before render collection, using OGRE default sphere-distance squared
  minus radius squared, bias and equality rules. Explicit tuning requires binary
  resource descriptors rather than delegating XML decisions to callbacks. Five
  CPU tests cover signed limits, descriptors, translated/converted pages, LOD
  camera, atomic overflow/recovery and unused-material rollback; twelve WebGL
  pixels qualify thresholds 4/6/zero and bias. Custom strategies, clone/shadow/
  controller combinations and pixel-error quadtree/seam LOD remain release gates.
- Standalone terrain rotation spelling checks now include all repeated blocks,
  shared rotation attributes and nested axis/angle fields. Eight typo families
  cover both dialects, strict sync/async rejection before adapters, exact-once
  diagnostics, source retention and positive rotation forms. Primary-source
  terrain tuning requirements now distinguish decoded binary data from the
  still-missing XML material/quadtree controller; tuning is not claimed supported.
- Terrain holders now ignore unsupported generic transforms and visibility
  after permissive diagnostics, rather than accidentally applying them.
  Standalone rotations follow source radians and last-write/reset order under
  either scene dialect; DotScene pages retain grid-only placement. Two CPU tests
  cover sync/async paths, metadata, strict errors and overwritten malformed
  rotation rejection before adapters. Six WebGL pixels verify actual geometry
  placement/orientation and an outside-scale control. Terrain tuning and full
  LOD/seam/lifecycle qualification remain open release gates.
- Camera XML grammar now validates scalar, direct-child and nested transform/
  clipping/target names before projection construction, retaining documented
  legacy extensions. All OgreMax target vectors parse even in replaced model
  cameras, without resolving references. Finalization avoids duplicate warnings.
  Two CPU tests cover 23 both-dialect typo/prototype-name families, strict
  constructor suppression, positive extensions, sync/async roots, replaced
  descriptions without dependency I/O and exact-once diagnostics. Full JSDoc
  distinguishes numeric/dialect and application-data allocation boundaries.
- OgreMax camera look/track targets now share the source fixed-world-Y frame with
  explicit normals, retaining vertical nonunit quaternions and coincident no-ops.
  Parent orientation is removed without normalizing camera magnitude. Overflow
  errors preserve the prior pose and can recover. Two CPU tests cover projections/
  signs, rotated scaled parents, helper ownership, sync/async scene/model paths
  and overflow recovery; forty-eight WebGL pixels prove vertical target placement
  and coincident tracking. DotScene keeps native lookAt/up compatibility. Complete
  JSDoc states the remaining controller/clone/source-version/precision boundaries.
- Singular reflection orientation carriers now have real WebGL shader evidence:
  eight X/Z-mirror samples verify raw camera magnitude, diagonal, determinant
  and separately invertible view for both vertical signs/projections. CPU hook
  assertions retain singular state and recover on the same owned camera. A public
  runtime failure/retry/live-plane test proves exact renderer hook/raster/clipping/
  visibility restoration and unchanged source. Other material/controller and
  nested-reflection combinations remain explicit qualification gates.
- Reflection controllers now compose imported camera raw local orientation with
  parent-node orientation rather than decomposing its inverse view, and retain
  quaternion magnitude through the source reflection arc. Two CPU tests cover
  signs/projections, rotated scaled parents, source preservation, independent
  results, singular carrier versus invertible view and native compatibility.
  Four XML WebGL shader pixels verify raw magnitude and world coefficients.
  Native cameras keep their previous normalized reflection carrier. JSDoc and
  contracts retain singular-rendering/nested/controller qualification boundaries.
- Exactly vertical OgreMax camera normals now preserve the source degenerate
  basis quaternion, including its X-axis trace tie and nonunit magnitude.
  Camera views use source transposed rotation after parent-quaternion composition;
  matrixWorld is its mathematical inverse for native unprojection/rays. Both
  signs/projections, sync/async roots, parent motion/scale/rotation, cloning and
  live replacement have CPU assertions. Sixteen scene/model WebGL samples
  distinguish source axes and depth from an incorrect inverse rotation. JSDoc
  and camera documentation retain precision/controller/version qualification gaps.
- Nonvertical explicit OgreMax camera normals now rebuild OGRE's fixed-Y
  right/up/back frame instead of introducing shortest-arc roll. Independent CPU
  axes cover scene/model creation, prior roll, reversed/nonunit/tiny and
  near-vertical directions; four WebGL pixels verify hand-positioned right/up
  markers. DotScene remains distinct. The subsequent vertical-view qualification
  above replaces the initial legacy vertical fallback; precision remains open.
- OgreMax camera creation now distinguishes scene XML setter order from model
  stored-field order. Models apply only their final explicit direction after
  rotation, independent of XML interleaving. Source zero directions are no-ops:
  scenes retain their preceding setter, models retain stored rotation. DotScene
  keeps its zero-direction error. CPU sync/async, nested model and malformed/
  nonfinite overwritten-vector cases plus six WebGL pixels qualify these paths.
  JSDoc and camera documentation explicitly retain unresolved fixed-yaw/up-axis
  behavior, model constructor defaults and broader controller/version gates.
- Ordinary scene/model entities now share early description validation with
  replaced model entities. Flags/TRS/buffers and sparse subentity vectors are
  checked before that entity's mesh is opened; returned policies are reused to
  avoid duplicate diagnostics. Ten malformed families in both roots, sync
  rejection, no mesh request before errors, exact-once warnings and DotScene
  rotation semantics have assertions. Named static/instanced references and
  reduced explicit-manager semantics remain unchanged. JSDoc and an entity
  contract distinguish this from whole-file no-I/O and remaining format gaps.
- Plane field names now have source-derived scalar/direct-child/vector validation
  before geometry/material allocation. Seven malformed families in both dialects,
  replaced vectors and public scene/model/replaced-description loads have strict
  and permissive assertions, including no geometry allocation on strict failure.
  Direct plane position/rotation/scale are diagnosed, not invented as source
  setters. The WebGL model-attachment nearer distractor uses source distance=-1
  instead of an ignored position child. JSDoc and plane documentation state the
  source vocabulary and remaining omitted-vector/default qualification gap.
- Repeated OgreMax entity/plane vertex/index policies now select the last block
  independently, resetting omitted or empty usage/shadow fields to source defaults
  and validating every overwritten block. DotScene's first-child compatibility
  extension remains distinct. Two CPU tests cover reset/error/typo/ownership cases
  in scene/model roots. Observed GL DYNAMIC_DRAW allocations, vertex/index
  bufferSubData updates and four rendered pixels prove ordinary plane edits after
  first upload. JSDoc and a dedicated policy contract distinguish native hints
  from OGRE shadow-copy/access restrictions and unqualified batch/LOD paths.
- Replaced OgreMax model movables now pass real description conversion before
  being discarded, without mesh/material/template I/O, adapters, target/bone
  resolution or borrowed-material access. Deferred entities validate flags,
  transforms, data, buffers, nested descriptions and subentity vectors; the
  actual loader shares the extracted vector parser. All six positive families,
  ten malformed descriptions, three strict/permissive typo cases and exact
  temporary cleanup have assertions. Billboard geometry/material ownership is
  registered immediately to cover late conversion failures. Source-version and
  field inventory remain release gates; these checks cover implemented converters.
- Bone attachment grammar is checked before dependency discovery. Name/bone,
  TRS attributes and nested rotation axis/angle fields have strict/permissive
  spelling diagnostics; unsupported direct node/modelInstance/animation content
  cannot create objects or request materials/meshes/models permissively. Deep
  copies preserve source ownership and process inner attachments before outer
  replacement. Twenty public scene/model mistake cases prove early strict
  rejection without I/O and permissive stale-resource suppression; unit tests
  cover diagnostics, source preservation and nested selection. Historical field
  and exporter-version completeness remains open; JSDoc states that boundary.
- OgreMax scene bone attachments now snapshot cumulative position/rotation/scale
  at each movable's XML position. Later setters cannot move earlier movables;
  consecutive movables with no setter share their snapshot. Trailing malformed
  setters still reject, and empty attachments preserve their final transform.
  CPU ownership/placement/rotation/scale/motion/error assertions and two rendered
  pixels at hand-derived positions qualify the source behavior. Model and
  DotScene transform semantics remain separate. The helper has complete JSDoc.
- OgreMax model bone attachments now create only their final movable, as the
  reference model reader specifies; scene attachments retain their distinct
  multi-object behavior. Selection happens before dependency discovery and does
  not mutate source XML. All six movable families, empty slots, preserved
  transforms, stale-resource suppression and strict/permissive attribute typos
  have CPU assertions; a model-instance WebGL pixel detects an overwritten
  closer surface. Cross-controller lifecycle and source-version completeness
  remain explicit compatibility gaps. Full JSDoc accompanies the helper.
- XML RTT clipping now returns to the outer camera after nested renders in object
  or material callbacks. Shared scopes snapshot world planes/local policy and
  refresh native clipping through an empty scene before the parent resumes its
  buffer draw, without editing materials or dependency code. Flags, counters and
  render/buffer methods return even after refresh errors; uninterrupted draws add
  no refresh. Six CPU tests and eight XML WebGL pixels qualify camera projection
  and temporary zero-plane nesting, including an outside-plane closer distractor.
  Native setup/target-maintenance overhead and limits for shader-build nesting,
  local clipping, multisampling/transmission and private-stack recovery are explicit.
- RTT updates now snapshot actual physical WebGL viewport/scissor state separately
  from Three.js logical settings and target defaults. Short-lived binding hooks
  restore native current caches and GL state without editing borrowed targets,
  including post-binding manual overrides and pixel-ratio conversion. Four unit
  tests, unavailable-context RTT rejection/recovery and WebGL ratio-2 success/
  failure state assertions plus four blue/black clear pixels qualify this path.
  Missing/invalid state rejects before RTT mutations; binding errors restore hooks
  but cannot promise GPU restoration after context loss. JSDoc and state contracts
  describe the three synchronous GL reads per target update.
- Reflection winding now follows each buffer draw's actual camera rather than
  leaking across the whole render callback. Shared scopes/reference counts keep
  ordinary nested cameras uninverted and compose reflected controllers once;
  all original hooks return even after nested render/draw failures. Five CPU
  tests plus two public XML WebGL pixels qualify nesting, same-camera re-entry
  and argument forwarding. RTT restoration now reapplies logical viewport/scissor
  before binding the previous target, preventing canvas-sized state from breaking
  an outer RTT; CPU success/failure and the preserved outer WebGL pixel prove it.
  Object/material callback clipping and physical post-binding overrides are
  separately qualified by their entries above, not by winding isolation alone.
- Reflected cameras now expose OGRE's separate derived orientation instead of
  the raw inverse-view basis. Direction rotation accepts the source's explicit
  half-turn fallback axis, so a rolled camera preserves its world up. CPU oblique,
  rolled/live and rotated/nonuniform-parent assertions plus a public XML oblique
  WebGL shader callback qualify these cases. Malformed fallback axes reject
  without changing input vectors. Raw view and shader eye remain independent;
  broader billboard/shadow/controller and cloned-scene combinations stay open.
- Raw OGRE reflection preparation now retains all nonunit cross terms and
  view-times-reflection composition, with independent inverse-view, texture
  projection, reflected source-eye and normalized clipping outputs. Hand-derived
  oblique/orthographic matrix tests, input preservation, singularity and separate
  float32 overflow cases qualify the math. Private perspective/orthographic camera
  clones now preserve raw views across native updates and retain the source eye
  for Three.js shader uniforms. XML RTT draws reverse face winding without
  material mutation and restore renderer hooks even on failure. Forced shadow
  updates are suspended and restored with auto-update. Six public-loader WebGL
  pixels prove nonunit view depth, shader eye, face selection, lateral orientation
  and live unit-normal recovery. Oblique/orthographic rendered views, derived
  orientation, cloning and broader controller/material interactions remain open.
- Movable XML reflection planes now derive their equation from current orientation
  and position without inherited scale, matching OGRE MovablePlane. Live coefficient
  edits are read on every RTT update. CPU rotation/scale/mutation cases, malformed
  coefficient and renderer-restoration/recovery tests plus four red/red/green/green
  WebGL RTT pixels qualify these unit-normal movable-plane cases. The raw-matrix
  integration above adds nonunit axis-aligned qualification, not full RTT parity.
- OgreMax planes now retain raw-normal distance translation and movable-plane
  coefficients, independently normalized skew up vectors and the direct source
  normal stream. DotScene keeps its separate unit-distance/orthogonal basis path.
  The source 65536-vertex tessellation limit is enforced before allocation.
  CPU exact-limit, malformed/overwritten overflow and combined-vertex rollback
  tests plus eight scene/model WebGL pixels qualify these paths. JSDoc, plane
  contract and OGRE MIT credits are updated; omitted vector defaults and wider
  movable-plane/material/RTT combinations remain open.
- Nonunit node XML `localDirection` now uses the pinned OGRE direction-rotation
  formula with its magnitude-sensitive absolute parallel epsilon and relative
  antiparallel fallback, rather than Three.js's different unit-vector thresholds.
  Both-dialect public XML regressions, two fallback axes, threshold-side,
  overflow/underflow and tracking-transition tests qualify these paths; three
  distant-marker WebGL pixels prove their rendering. JSDoc and OGRE MIT credits
  are updated; bit-exact float execution is not claimed.
- Node `lookTarget` parent/local directions no longer inherit nonuniform scale.
  Source-default non-fixed-yaw shortest-arc aiming preserves roll, keeps the
  current orientation for coincident targets and uses OGRE's near-opposite
  0.00005 squared-sum/current-local-Y half-turn. CPU regressions reproduce the
  previous scale/roll defects and qualify threshold sides, malformed vectors
  and dynamic overflow preservation/recovery. Three WebGL marker/roll pixels
  qualify the rendering; camera target orientation stays on its distinct path.
- Node XML `trackTarget/offset` now remains world-space, matching pinned
  `SceneNode::_autoTrack`; camera offsets retain target-local rotation/scale,
  matching `Camera::_autoTrack`. A new failing regression reproduced the
  previously shared local-offset behavior. Both-dialect CPU fixtures and six
  WebGL pixels qualify distinct node/camera aims through target rotation,
  nonuniform scale and translation. Earlier node-offset expectations were
  corrected against the source, not removed; nested position assertions remain.
- Billboard XML custom parameters now bind to each quad's adapted shader
  uniforms, retaining facing callbacks and live set-local updates without
  inheriting arbitrary parent-node values. Material variants isolate mapped
  uniform records from the application source while keeping other uniforms
  and samplers live. CPU tests and shared-material red/green to blue/green WebGL
  pixels qualify this binding. XML float32 overflow and malformed per-draw
  vectors/mappings fail explicitly before any mapped uniforms are replaced.
- Nested XML point/spot light positions now have source-component qualification
  across all four shadow setups. A hand-computed two-level rotated/nonuniform
  hierarchy resolves to (2,0,4), versus the naive sheared-matrix (2,4,5), and
  parent motion resolves to (2,2,4) without rewriting light-local position.
  Public-loader CPU matrices match independently flattened scenes for an
  asymmetric view; eight paired WebGL ShadowMaterial cases verify exact shadow
  pixels before/after motion in a symmetric view. Closest-LVS ties can change
  map orientation without changing these pixels; arbitrary tie/precision,
  application-native/manual ancestry and illumination cases remain unqualified.
- XML spot uniform/focused/LiSPSM clipping now follows the active view near and
  converted source attenuation range independently of shadow coverage. Range
  zero uses OGRE's finite infinite-depth coefficients and a valid inverse.
  Hand-matrix, orthographic/scaled-view, unit, malformed/boundary and public
  loader finite/infinite/refit/rollback/restoration tests qualify these cases.
  Six paired ShadowMaterial WebGL fixtures verify finite/infinite clips and exact
  black/white mask pixels. XML spots now require an active view; native application
  spots without a source view retain r160 clips. Zero-range illumination parity,
  roll, sheared source position and broader clipping-edge pixels remain open.
- Spot XML uniform/focused/LiSPSM cameras now use detached source-parent-derived
  orientation, with owned projected hooks protecting them from native target
  updates. Native application spots retain target-based hooks. CPU assertions
  qualify source matrices, parent scale/local rotation independence, effective
  parent rotation, prepare/commit separation, disabling/restoration and malformed
  cone/size/clip/transform limits. Three paired WebGL ShadowMaterial fixtures
  preserve exact black/white shadow-mask pixels; the caster is hidden only in the
  main view. Native cone illumination and roll remain distinct qualification work;
  source clipping has since been integrated in the entry above.
- Directional XML shadow aiming now uses source parent orientation instead of
  a target vector distorted by inherited scale/light-local rotation. Uniform
  camera aiming, focused caster extrusion and plane-optimal homogeneous direction
  share this rule; native non-XML lights keep target-based direction. Four public
  loader CPU cases verify matrix invariance, effective parent rotation, unchanged
  source normals/targets and invalid-direction state preservation. Four paired
  WebGL fixtures retain dark/lit shadow pixels before/after nonuniform scale and
  local light rotation. Native illumination and spot aiming remain separate work.
- Directional/spot XML LiSPSM alignment now uses OGRE's raw normal and parent
  orientation instead of a normalized target vector. Default -Z, repeated-field
  dialects, clone independence, malformed/zero/overflow normals, parent scale/
  local rotation independence, raw-versus-unit projection changes and failure
  preservation have CPU assertions. Native non-XML lights keep target-driven
  unit alignment. Existing nonunit-normal directional/spot WebGL shadow pixels
  still pass. This does not close all light-aiming or visible-bound combinations.
- XML point `lispsm`, including omitted/empty setup types, now applies the source
  default warp to positional B/LVS bodies. Point normals retain raw magnitude
  and derive direction from parent orientation independently of camera aim or
  scale. Hand-matrix, clone/dialect/malformed-input and public-loader CPU tests
  qualify clip extrema, raw-normal changes, receiver/view refits, rollback and
  native/material restoration. Four XML WebGL cases prove moving-caster pixels,
  mixed native-light reordering, square maps and no GL errors. Broader material,
  deformation, axis and technique combinations remain unqualified.
- XML point `uniformfocused` now starts from the source 120-degree camera and
  applies OGRE's positional B/LVS clipping and oriented unit-cube fit. Public
  loader CPU assertions check clip extrema, unchanged view, separate geometry/
  camera refits, empty fallback, setup restoration and invalid-transform/aim
  preparation without replacing owned state. A public XML WebGL fixture proves
  moving plain-caster shadows and reordered mixed native/projected lights,
  square map allocation and no GL errors. Broader point LiSPSM, axis,
  material/deformation/technique/clip-boundary render cases remain open.
- XML point `uniform`, including the default without a camera-setup child, now
  uses OGRE's view-oriented 120-degree perspective and a square projected map,
  replacing native cube projection. Source attenuation range supplies clipping
  separately from XML coverage; zero range uses pinned infinite-depth math.
  CPU tests prove hand-derived matrix/aims, clipping, units, typed/malformed
  inputs, numerical limits and owned camera-parameter restoration across setup
  changes. Public-loader tests qualify active-view preflight and unit conversion.
  WebGL pixels prove moving explicit/default uniform shadows with mixed native
  lights; the infinite-depth case uses native lighting because OGRE zero range
  suppresses illumination. Broader point LiSPSM/axis/deformation/
  material/technique rendering combinations remain open.
- XML point `planeoptimal` now configures a square projected map and owned
  receiver/distance-caster materials. Atlas checks use planned extents, including
  larger native restoration; material preparation failures dispose only new
  variants and leave renderer/camera/material state intact. CPU tests qualify
  source arrays/edits, default/adapted casters, custom overrides, overlay and
  modulative hook composition, retry/rollback and selected/retained atlas limits.
  A public `parseAsync` WebGL fixture imports a moving point caster with OGRE
  attenuation/colour conversion and proves projected/native shadow pixels across
  light-order changes. The fixture exposed and fixes attenuation shadow-factor
  redeclaration when Three.js unrolls several light iterations. Point
  LiSPSM combinations and broader deformation/material/technique
  rendering combinations remain open.
- Production plane-optimal shadow preparation now accepts point lights, with
  a single square viewport, projected-matrix marker and saved native layout
  identities. Detached planned/restored extents allow atlas-limit preflight.
  CPU tests cover view changes, prepare/commit separation, small footprints,
  projection/bias matrices and application hook/layout replacements. The mixed
  projected/native WebGL recipe now uses this controller and proves native
  six-view restoration without GL errors. XML binding, material/map allocation
  and rollback have since been integrated above; broader combinations remain open.
- Internal projected-point material variants now distinguish projected clip
  depth from native radial cube depth without changing Three.js global chunks
  or caller materials. Receiver modes follow actual renderer matrix ordering;
  caster mode follows the active distance-material light. CPU tests qualify
  hooks/cache keys, live reorder/restoration, clone identity, pre-expanded
  lighting/mask loops and incompatible shader adapters. `test:browser:point`
  renders a moving projected point shadow alongside a native point shadow,
  reverses light order and restores the native atlas, with asserted red/green
  pixels and no GL errors. This prepares the point rendering path; XML point
  LiSPSM projection is now integrated above, as are uniformfocused and planeoptimal.
- XML `lispsm`, including omitted or empty camera-setup types, now applies
  OGRE's default simple optimal-distance warp to directional/spot shadows.
  A hand-derived matrix, alignment-threshold limits, clip-cube fitting,
  active-view/setup restoration and malformed/overflow cases have CPU tests;
  static directional and spot WebGL fixtures each prove dark/lit pixels for
  explicit, omitted and empty setup types.
  Infinite view far uses a documented unwarped focus fallback. Point-light
  sampling and dynamic/material/horizon rendering combinations remain open.
- XML `planeoptimal` now configures directional and spot shadow cameras from
  OGRE's constrained homography and ordered footprint. CPU tests reproduce the
  source's affine depth constraints for points at infinity, active-view changes,
  native setup restoration (including disabling without a camera), small-footprint
  retention and six up-axis/unit conversion cases. Static directional and spot
  WebGL scenes each prove dark caster and lit receiver pixels. Point-light
  sampling, other materials and dynamic/horizon rendering remain release work.
- Plane-optimal preparation now includes OGRE's ordered forward plane
  footprint, with finite hits, parallel rays and backward-neighbour directions
  at infinity. CPU fixtures qualify corner order, invisible/on-plane views,
  horizon crossings, parent transforms, off-axis/orthographic source behavior
  and overflow diagnostics. This underlies the camera integration above.
- A source-derived plane-optimal world-to-clip projection kernel preserves
  screen X/Y on the receiver plane and OGRE's plane/near depth constraints.
  CPU tests cover directional/positional rays, tilted/translated planes,
  world-unit changes, homogeneous sign, invalid inputs and numerical limits.
  The kernel now underlies the directional/spot XML integration above; it does
  not replace the unimplemented point-light shadow sampling path.
- OgreMax billboard repeats now apply the final position, rotation, colour,
  texture rectangle and common axes while checking malformed earlier values.
  Individual dimensions override only as a nonzero width/height pair; zero
  pool size preserves OGRE's initial 20 slots. Zero-area rectangles use default
  UVs and inverted extents mirror the texture. CPU boundary/dialect fixtures
  and ten WebGL scene/model pixels qualify these source-derived rules; the
  field inventory and remaining renderer differences are in `docs/BILLBOARDS.md`.
- Mesh `<faces>` and generated-LOD `<lodfacelist>` now validate direct XML
  attributes, children and face-index field names. Permissive diagnostics and
  strict errors cover human misspellings; malformed required indices still
  fail even in permissive mode. Public-loader LOD and valid-triangle regression
  tests preserve the existing topology behavior.
- Non-integrated additive and modulative `shadowReceiverMaterial` names now
  accept an explicitly adapted `THREE.ShaderMaterial` as a separate projected
  receiver pass. Companion-script preflight, CPU ownership/restoration and
  WebGL shadow pixels cover both modes. An explicit modulative program owns its
  fade and tint instead of receiving the automatic wrapper; integrated modes
  still leave sampling to the base material. OGRE GPU-program translation and
  transparent/multipass receiver geometry remain outside this qualified subset.
- Nested OgreMax model references loaded twice now have CPU and WebGL
  regressions for independent animated leaves, template-root transform
  omission and shared resource-text fetches. A `modelInstance` with a missing,
  empty or misspelled `modelName` now fails with `E_XML` instead of silently
  leaving an empty scene node.
- Real scene/model `node` and `modelInstance` attributes now diagnose or reject
  human misspellings of the pinned DotScene and OgreMax field names; `isTarget`
  must be a valid boolean. A wrapped model root retains its own exporter
  metadata rather than being mistaken for an ordinary node.
- DotScene `node/@isTarget` now exposes a typed `userData.ogreIsTarget` value,
  including the DTD's true default. Explicit false survives cloning and does
  not silently invalidate a named look target; no unverified target-filtering
  behavior is inferred from the field.
- `texturemodulativeintegrated` now configures native shadow maps without
  installing an automatic receiver shader, paralleling the existing integrated
  additive path. Integrated modes ignore `shadowReceiverMaterial` (and avoid
  fetching an unused companion script); a receiver's own material controls
  shadow sampling. CPU lifecycle and WebGL Phong/Basic pixels verify this
  subset. OGRE caster-colour textures and arbitrary shader equivalence remain
  unimplemented, so this is not a full technique-parity claim.
- A companion OGRE material script containing `content_type shadow` can now be
  resolved through the explicit material adapter while keeping the returned
  ShaderMaterial intact in integrated mode. A real WebGL fixture uses Three.js
  shadow chunks to distinguish projected dark and unshadowed lit pixels. Native
  translation of that OGRE material-script directive remains unsupported.
- Shadow XML now recognizes source-defined `planeX/Y/Z/D` on the outer
  `<shadows>` element, including strict-mode use with `uniform` camera setup.
  Finite-number and wrong-level cases are tested; directional/spot planeoptimal
  is implemented as described above. Point planeoptimal and stencil remain
  explicitly unsupported.
- XML mesh `submesh_extremes` now participates in transparent-object sorting:
  the nearest transformed extreme selects source-matched squared camera
  distance, while queue/priority and billboard-set ordering remain independent.
  Imported Scenes refresh automatically; `updateOgreTransparency(root, camera)`
  refreshes models nested in an application Scene. CPU boundary/motion tests and
  front/back WebGL pixels qualify the basic path.
- Repeated mesh `submesh_extremes` entries now have source-verified final-vector
  overwrite tests, including empty clears. Only the first root `extremes` block
  affects rendering, while every block is checked for unknown fields, invalid
  numeric points and out-of-range submesh indices; six typo variants exercise
  strict errors and permissive diagnostics.
- `PF_DEPTH` render-texture XML now creates an actual `DepthTexture` for 1D/2D
  targets, exposes it to named material bindings, and rejects unsupported cube/3D
  depth targets explicitly. CPU bindings and a moving-plane WebGL depth pixel
  regression distinguish this from a colour-texture placeholder.
- Render-texture XML now accepts the OgreMax reader's `PF_L16`, `PF_A4L4`,
  `PF_SHORT_GR/RGB/RGBA` and both packed 10:10:10:2 colour formats. Where
  eight-bit RGBA would lose precision, storage is promoted to float RGBA;
  non-colour and misspelled formats still fail. CPU cases cover every new name.
- Ordinary imported movables now default to OgreMax's `main` render queue
  (50) instead of Three.js order zero when XML omits `renderQueue`. CPU
  priority/inheritance checks and paired translucent WebGL pixels distinguish
  omitted `main` from explicit `background` while matching explicit `main`.
- Shadow material dependency preflight now follows each active `shadows`
  block's final `shadowTextures` names. Cleared caster/receiver names and
  disabled techniques no longer fetch a stale companion script; active
  earlier or later sibling blocks still resolve their own names.
- Material dependency discovery now traverses every repeated `<externals>`
  and `<renderTextures>` container. For each render target it reads only the
  final `<materials>` block, so overwritten names do not spuriously request
  a scene companion script. Public-loader tests cover late explicit material
  files, late RTT bindings and no stale dependency I/O.
- The DotScene DTD's `subentity/@renderQueue` and
  `@renderQueuePriority` are now accepted in strict mode and validated even
  in overwritten blocks. CPU range/typo tests and reversed translucent
  WebGL pixels qualify their Three.js ordering effect.
- Repeated entity `<subentities>` blocks now follow the OgreMax reader's
  resizable override vector: retained slots survive, shrunk slots disappear,
  and an empty final block resets all overrides. Repeated `<boneAttachments>`
  blocks now select the final block. CPU tests cover duplicate indices,
  malformed sparse indices, surplus valid XML slots, empty resets and
  strict/permissive typos. Surplus slots beyond the mesh are ignored, as in
  the reader, without fetching a companion material script for unused names.
  DTD-optional empty material names and sparse vector slots now select the
  OGRE default material instead of failing or retaining the mesh material.
- Missing or explicit-zero OgreMax `unitsPerMeter` now retains the reader's
  unspecified-unit value `0` instead of inventing `1` or rejecting valid XML.
  Optional Three.js coordinate conversion uses a neutral scale of one for
  that case; CPU transforms/fog and two WebGL pixels qualify the result.
- Repeated OgreMax `<nodes>` blocks now load every child and apply root
  position/rotation/scale setters in XML order, as the published reader does.
  DotScene rejects repeated blocks per its DTD; malformed earlier transforms
  still fail even when a later block would overwrite them.
- Scene-root attributes now validate the union of the pinned OgreMax and
  DotScene vocabularies; unknown `scene` and `nodes` fields produce diagnostics
  or strict errors instead of silently selecting axis/unit/transform defaults.
  Both dialects have valid-exporter and typo regressions.
- Repeated `externals` containers now retain every item in source order and
  deliver each non-material descriptor to its adapter. Container typos are
  diagnosed or rejected in strict mode, including later XML blocks.
- Repeated `renderTextures` containers now create every named target in XML
  order, reject duplicate names across blocks and validate later blocks.
  Default target clear colours use the final repeated environment
  `colourBackground`, matching the loaded scene background.
- All repeated `resourceLocations` blocks now participate in dependency
  search and material discovery. Container and entry typos produce diagnostics
  or strict errors; a public loader fixture resolves a mesh from the second
  block.
- Explicit static/instanced managers now select the final repeated collection
  and final `entities` block, matching the published OgreMax reader rather than
  creating extra geometry. Discarded blocks are still checked for misspelled
  manager, region and entity-list fields; public-loader tests ensure discarded
  mesh references are never fetched.
- Imported perspective and orthographic XML cameras now omit inherited parent
  scale from their view matrices while keeping scaled position and rotation.
  Rotated/nonuniform CPU and moving-parent WebGL tests qualify this behavior.
- XML `lookTarget` and `trackTarget` now compose parent quaternions without
  decomposing sheared matrices. Nested-scale camera and node tests cover fixed
  and moving targets; red/green WebGL pixels prove the camera aim.
- XML camera views and target links now resolve derived positions using OGRE's
  separate parent scale/orientation rule. A nested rotated/nonuniform-scale
  regression checks camera position, target-local offsets and both target kinds.
- XML scene nodes now compose OGRE-derived world matrices without inherited
  shear; nested-surface CPU and WebGL tests cover changed parent scales and
  both Three.js world-update paths. Explicit manual matrices remain supported.
  Nested XML nodes inherit an application-supplied manual matrix as a transform
  boundary instead of silently resetting its placement.
- Skeleton bones and `boneAttachment` anchors now share that OGRE-derived
  transform rule. A public-loader fixture checks nested nonuniform scale,
  rotation, attached surfaces and changes to bone scale and anchor position.
- DotScene `entity/@static` and `@instanced` batch references now have
  source-derived nested-scale tests: CPU matrices and WebGL pixels distinguish
  frozen static geometry from live shared instances after parent motion.
- Explicit OgreMax static and instanced managers now use the reader's
  1,000,000-unit default region dimensions, which override OGRE's 1000-unit
  constructors. CPU grid-boundary cases and WebGL draw counts/pixels verify
  same-cell merging when XML omits `dimensions`. Repeated `origin` and
  `dimensions` children apply their final setter in XML order.
- OGRE material scripts now support separate RGB/alpha blend factors and
  equations, including named presets, explicit factors and directive
  replacement order; malformed-input tests and an alpha-channel WebGL pixel
  regression qualify this subset.
- Material texture units now apply OGRE's bilinear default and all explicit
  minification/magnification/mipmap filter combinations. Boundary/typo tests
  and distinct nearest/linear WebGL pixels qualify this sampling subset.
- Mesh geometry streams now diagnose unknown XML attributes and nested elements
  against the pinned OGRE DTD, or reject them in strict mode. A complete valid
  stream and fourteen typo fixtures exercise every hierarchy level.
- Adapted particle systems now apply OgreMax XML shadow reception, query and
  visibility masks, render queue and shared-system rendering distance to their
  Three.js drawables. CPU/invalid-input tests and WebGL mask/distance pixels
  qualify this XML side of the non-XML template adapter. Explicit shader-uniform
  mappings also receive the particle's own XML customParameter values.
- XML rectangular lights now initialize Three.js's LTC uniform data and use
  their `normal` for PBR illumination; repeated and malformed direction tests
  plus forward/backward WebGL pixels qualify this native subset.
- `shadowTextures/@shadowReceiverMaterial` can now resolve an explicitly adapted
  `THREE.ShadowMaterial` and draw a real second shadow-only pass over opaque
  Mesh receivers for additive texture shadows. Morphing, skinned and instanced
  receivers share their source deformation state; two-position WebGL pixels
  verify the moving projected shadow. The original material is preserved,
  repeated XML names and reconfiguration are handled, and WebGL pixels also
  distinguish the shadowed region from an unshadowed neighbour.
- Clones of configured receiver meshes added to the imported scene now recover
  their owned shadow pass on reconfiguration and restore `receiveShadow` when
  that XML setting is removed, including when an inherited overlay was deleted.
- Adapted additive shadow receivers now preserve opaque multi-material geometry
  groups, including per-slot side/visibility and in-place material-array edits.
  CPU lifecycle and two-region WebGL pixels verify the split receiver.
- Malformed multi-material receiver groups (missing, overlapping, incomplete or
  out-of-range) now fail before renderer mutation; boundary tests also preserve
  valid out-of-order groups and non-indexed geometry.
- Repeated OgreMax `lookTarget`/`trackTarget` position, offset and local-direction
  vectors now use their final XML values, including after a tracked target moves.
  DotScene retains first-child selection; malformed overwritten vectors fail.
  Numeric orientation and red/green WebGL regressions cover both target paths.
- Repeated OgreMax plane `normal` and `upVector` children now use the final XML
  values, while DotScene retains its first-child dialect. Earlier malformed
  vectors fail explicitly; mesh-basis assertions and paired WebGL pixels verify
  both orientation changes.
- XML Entity `renderingDistance` now uses one source base-mesh radius for every
  converted submesh, matching OGRE's entity-level cutoff while leaving attached
  movables independent. CPU boundary/morph/scale tests and two-colour WebGL
  pixels/draw counts verify near/far behavior and visibility restoration.
- Source `<customParameter>` XML is now parsed explicitly alongside the
  previously accepted `<parameter>` alias. Shared application-data validation
  catches misspelled user properties, references, custom vectors and note
  tracks across scenes and movables; unknown custom child tags no longer bind.
  Sixteen malformed-field fixtures exercise diagnostic and strict policies.
- Public `updateOgreBillboards(root, camera)` for XML models or imported Scenes
  nested beneath caller-created Three.js Scenes, where the imported Scene's
  automatic pre-render hook does not fire. CPU moved-parent tests and front/back
  transparent WebGL pixels qualify the explicit integration path.
- Source-grounded billboard XML field validation: unknown set, individual
  billboard, axis, rotation, colour and texture-rectangle names now emit
  diagnostics or strict errors; positive and human-typo fixtures cover both
  policies without claiming complete nested application-data validation.
- Source-derived OgreMax billboard-set `sort` ordering, refreshed per camera
  before Three.js builds the render list: directional sorting for ordinary
  sets and distance sorting for accurate/perpendicular sets. Unsorted XML
  order is retained; camera-reversal, tie, malformed-boolean and transparent
  WebGL pixel regressions qualify the implemented case.
- OgreMax billboard-set `cullIndividual` now selects conservative per-quad or
  aggregate set frustum bounds, with pivot-aware geometry, malformed-input
  checks and WebGL offscreen/moved-set draw-call assertions. Physical distance
  bounds remain independent of the inflated frustum bounds.
- Mesh XML pose-normal offsets now reject incomplete `nx`/`ny`/`nz` triples
  instead of silently dropping `ny` or `nz`; missing and empty components have
  explicit human-error regressions.
- OgreMax `entity/subentities/subentity` now honors the source reader's
  default `index=0` and XML-order last-write-wins override behavior, with
  two-slot, invalid-index, typo-diagnostic and WebGL material-colour tests.
- XML render textures now snapshot the OgreMax environment background and
  alpha, or opaque black by default, independent of the renderer's clear
  colour and later Scene changes; CPU and WebGL pixel regressions verify both.
- Render-texture XML now validates the source field names through target,
  colour, plane, material and object-list children. Sixteen typo regressions
  cover lenient diagnostics and strict rejection; unknown targets and object
  references are no longer acted upon.
- Repeated render-texture colour, plane, material and object-list blocks now
  follow OgreMax's last-block-wins XML order, including empty-list resets.
  Sparse XML background/ambient RGB channels now default to zero as the source
  `LoadColor` reader does; CPU and blue WebGL pixel tests qualify the behavior.
- Explicit sparse `colourDiffuse` fog/billboard and `colourShadow` XML now use
  OgreMax's zero defaults for omitted RGB channels while absent colour elements
  retain their prior defaults. CPU/shader and WebGL pixel tests cover the cases.
- Source-order OgreMax sky replacement: the final skyBox/skyDome/skyPlane wins,
  and `enable="false"` clears earlier skies without loading an unused material.
  CPU and red/blue/black WebGL pixel regressions qualify the transition.
- Source-derived OgreMax named `renderQueue+offset` syntax for movables and
  static/instanced groups, with `max` clamping, priority composition and
  malformed/overflow regression tests.
- OgreMax `externals/item` descriptors now preserve transforms, application data
  and sphere/box/mesh bounding volumes; non-material items require an explicit
  application adapter instead of being silently ignored. Malformed-volume,
  adapter-output and independent update tests exercise the XML boundary.
- OgreMax entity/plane `vertexBuffer` and `indexBuffer` usage policies: the five
  source values, default `staticwriteonly`, default `useShadow=true`, strict
  validation, independent Three.js vertex/morph/index draw hints and preserved
  OGRE readback intent. Tests cover malformed values and two entities sharing
  one source XML mesh; exact OGRE shadow-copy semantics remain unavailable in WebGL.
- CPU and WebGL qualification of DotScene static/instanced groups with a simple
  additive second material pass and independently animated source nodes. A
  two-submesh regression preserves each pass's source slot so equal pass
  materials cannot substitute one submesh's geometry for another's.
- DotScene named instance managers now consolidate compatible entities of one
  XML mesh into shared Three.js draws, tracking independent node transforms and
  visibility before rendering; incompatible materials/flags remain separate and
  a conflicting mesh reference fails explicitly. CPU and WebGL regressions cover
  draw counts, pixels, activation of initially hidden members and malformed input.
- OGRE-weighted simultaneous XML node actions: additive translations,
  ordered quaternion composition and multiplicative scales from each node's
  initial pose, preserving independent model-instance weights. Numeric, overflow
  rollback and WebGL pixel regressions distinguish this from Three.js action
  normalization; the owned Three.js actions still provide clocks and fades.
- Source-derived sparse light colours (omitted RGB channels are zero), the
  DotScene `quadratic`/OgreMax `quadric` attenuation aliases with conflict
  checks, and nested light-field diagnostics/strict errors. CPU and WebGL
  regressions cover sparse diffuse/specular pixels and misspelled fields.
- Independent XML diffuse and specular light colours with OGRE's black default
  specular, on Phong/Standard point, spot and directional lighting. WebGL pixel
  regressions cover colour isolation, directional sorting, native lights and
  additive/modulative shadow masking; CPU tests cover edge values and clones.
- Automatic default OGRE distance/spot attenuation after synchronous and
  asynchronous scene/model assembly, with converted scene units, an explicit
  Three.js mode, idempotent restoration and failed-load rollback tests.
- Transactional disposal of prepared lighting material variants when an
  application shader-key callback fails before activation.
- Source-derived OGRE spotlight defaults and angular falloff exponent in the
  explicit lighting path, including defined coincident-cone and zero-exponent
  boundaries, float32 validation and preservation of native application lights.
- Numeric and four-material WebGL spotlight falloff regressions, including
  mixed XML/native lights and distinct per-light exponents.
- Attenuation/modulative-shadow composition in both activation orders, with
  reversible owned material layers and idempotent attenuation restoration.
- CPU and WebGL regressions for repeated combined lighting activation, rendering,
  restoration and reactivation without duplicate or stale shader effects.
- Explicit blocking per-file coverage thresholds for lines, branches, functions
  and statements, retaining the full existing production-source scope.
- Explicit applyOgreAttenuation scene conversion with XML coefficients, unit
  conversion, owned shader variants and reversible native light/material state.
- WebGL linear-radiance checks for constant, linear and quadratic attenuation
  and range cutoff; numerical, multiple-light and ownership regressions.
- Reordering and duplication of modulative material-array entries without
  stacking shader variants, with original-material restoration regressions.
- In-place submaterial replacement and array length-change handling during
  modulative shadow updates, restoring application materials when disabled.
- Material replacement detection during automatic modulative shadow updates,
  preserving application-selected single materials and replacement arrays.
- Multi-light WebGL modulative composition checks with fixed illumination and
  zero/one/two shadow maps, asserting decoded linear-radiance ratios.
- Explicit v2 release gates separating missing XML behavior, renderer differences,
  unqualified combinations and code coverage; refreshed compatibility matrix.
- Native Lambert/Toon modulative shadow variants and actual Standard/Lambert/Toon
  WebGL black/white-mask qualification, preserving each lighting model.
- Initial native texturemodulative Phong/Standard shader path with XML shadow
  colour, per-view linear fading, cached owned variants and material restoration.
- WebGL black, white, gray and fully faded modulative shadow pixel assertions,
  explicitly checking that additive masks are not applied a second time.
- Prevalidated directional shadow configuration preventing invalid later lights
  from mutating earlier maps, renderer flags, receiver flags or scene hooks.
- Explicit XML uniform shadow-camera selection with case-insensitive names and
  truthful errors for unimplemented camera setups; directional/spot implicit
  LiSPSM is now implemented as described above.
- Validated XML fadeStart/fadeEnd acceptance for additive shadows, preserving
  OGRE's explicit no-fade behavior rather than introducing modulative fog.
- XML shadow farDistance driving directional projection coverage and offset,
  with source-unit conversion, zero fallback and invalid-distance regressions.
- World-space camera near distance for directional shadows under scaled or
  rotated parents, with anisotropic and singular-scale regression tests.
- Directional shadow extrusion converted from scene source units, preserving
  output-camera near distances, with centimetre conversion and invalid-unit tests.
- View-relative OGRE directional shadow projection, XML texture offset and
  light-space texel stabilization, with matrix and existing WebGL regressions.
- OGRE spotlight shadow-camera cone expansion and 175-degree projection cap,
  with matrix and illumination-cone preservation regression tests.
- Opt-in automatic per-view shadow configuration through a chained scene hook,
  preserving application callbacks and refreshing selection after camera motion.
- Camera-frustum shadow-budget filtering using world-space light attenuation
  spheres, with tangent boundaries, parent transforms and moving-camera tests.
- Shadow texture count budgets with directional/distance priority, reversible
  light selection, camera movement tests and zero-budget WebGL illumination checks.
- XML selfShadow caster/receiver exclusion with reversible configuration,
  original receiver-flag preservation and WebGL shadow pixel regressions.
- Browser pixel assertions for XML average/cumulative skeleton blending, reset
  and underweight states on skinned line lists, strips and point lists.
- OGRE numeric bone-handle binding for linked animations, with renamed bones,
  sparse IDs, misleading name matches and missing-ID regression coverage.
- Linked skeleton state blending with OGRE outer-link scale semantics, retained
  quaternion interpolation, local-name priority and zero/negative-scale tests.
- Transactional skeleton blending with Float32 overflow checks and regression
  tests ensuring malformed states and tracks preserve the previous bone pose.
- Explicit XML skeleton average/cumulative state evaluation, with global weight
  normalization, weighted rotation composition and multiplicative scale tests.
- Real-WebGL weighted point-list qualification with asynchronous XML resources,
  native PointsMaterial shader compilation and bone-motion pixel assertions.
- Weighted XML point binding, native PointsMaterial skinning chunks, cloned
  material hooks, multipass adaptation and current-pose point raycasting tests.
- Asynchronous scene/mesh/skeleton WebGL qualification for both skinned line
  topologies, with bone-motion pixel assertions and native line materials.
- Weighted XML line-list/line-strip binding with native skinned-line topology,
  clone-safe skeleton state and posed raycasting with temporary-buffer cleanup.
- Rendering-distance thresholds converted with XML scene units independently of
  ordinary object scale, with centimetre-to-metre cutoff regression coverage.
- Fog unit conversion preserving linear ranges and exponential optical density
  alongside source geometry scaling, with scale and overflow regressions.
- OgreMax linear-fog ranges scaled by environment far clipping, distinct from
  DotScene absolute ranges, with numeric, invalid-scale and WebGL pixel tests.
- DotScene environment-camera loading with dialect defaults and forward target
  references, including strict-mode regression coverage.
- Orthographic far-zero WebGL depth-ordering and effective far-plane regression
  with overlapping XML geometry at large distances.
- OGRE orthographic far-zero approximation with finite native raycasting,
  numeric depth-coefficient tests and near-zero/overflow rejection.
- OgreMax absent/empty clipping distinction and source orthographic defaults,
  with partial-attribute and DotScene compatibility regression tests.
- WebGL renderingDistance regression covering near/far/near pixels and restored
  application visibility after each render.
- Live morph/skinned vertex bounds for distance filtering and native frustum
  culling, with per-instance spheres and shared-geometry isolation tests.
- Camera-facing billboard distance bounds under nonuniform parent scales,
  preventing premature culling before the per-camera facing matrix is applied.
- Scoped renderAtDistance API implementing XML renderingDistance cutoffs with
  bounding-radius allowance, nested-camera handling and exception-safe visibility.
- Native visibility/query masks and render queues on XML planes and billboard
  quads, with real ray-intersection filtering regressions.
- Frozen validated terrain-group dimensions in binary adapter requests and
  regression coverage for page placement under axis/unit conversion.
- Multi-page terrain WebGL regression validating XML grid placement, negative
  coordinates and the OGRE terrain Y-to-negative-Z conversion with pixel samples.
- Terrain-group XML page assembly on the OGRE X/-Z grid, binary page adapters,
  duplicate slot rejection and grid-size/coordinate/overflow boundary tests.
- Shadow atlas device-limit validation before renderer mutation and resizing of
  previously allocated targets, including point-light 4-by-2 atlas regressions.
- Browser pixel regression for XML additive directional shadows versus disabled
  shadows, using an explicit double-sided planar caster and actual shadow maps.
- Initial additive texture-shadow renderer configuration and map-size/device-limit
  validation. Other OGRE shadow techniques/settings remain unfinished, not emulated.
- Plane failure rollback and immediate default-material ownership, with tests
  proving missing-material/orientation cleanup and preservation of caller materials.
- Early mesh geometry/material ownership registration and disposal-once tests
  for malformed later submeshes in synchronous and asynchronous parsing.
- Synchronous parse failure rollback for registered resources, with an actual
  render-target disposal regression and successful loader reuse after failure.
- OgreMax light power and movable masks, powerScale alias consistency checks,
  nonnegative power/range validation and positive rectangular-source dimensions.
- Real-WebGL infinite-camera regression covering distant geometry and repeated
  finite/infinite projection transitions with pixel assertions and GL error checks.
- Perspective XML far="0" conversion to an infinite projection with finite
  matrix coefficients, inverse projection, zoom, native cloning and transition tests.
- Source-backed OgreMax camera defaults (90-degree vertical FOV, aspect 1.33),
  separated from the existing DotScene fallback through sceneDialect.
- Camera look/track target resolution at scene and nested-node scope, including
  forward references, transformed parents, continuous tracking and missing-target errors.
- OgreMax camera projection type and local normal direction support, with
  conflicting projection, degenerate field-of-view/width and near-plane checks.
- Real-WebGL near/far pixel-LOD qualification and recursive raycasting guards
  that exclude inactive levels, including native clone installation.
- Native pixel-count and screen-ratio XML LOD selection using OGRE projection
  formulas, descending thresholds, camera viewport validation and clone tests.
- LOD validation rejects nonpositive, repeated or descending distance thresholds
  and duplicate generated submesh replacements instead of silently reordering data.
- Correct native triangle expansion for nonindexed strips and fans, including
  incomplete primitives and alternating strip winding regression tests.
- XML query/visibility flag aliases with unsigned 32-bit composition, independent
  namespaces and validation of duplicate names, unknown aliases and invalid bits.
- OGRE vector splines and normalized-linear/spherical/SQUAD rotation interpolation,
  including closed endpoints, irregular key times and clone-safe double-precision times.
- XML node animation states, loop/clamp/zero-duration handling, multi-node named clips
  and final-graph model-instance bindings with independent native AnimationActions.
- Explicit OgreMax versus DotScene animation defaults through sceneDialect, with
  source-backed documentation and numeric/real-WebGL animation tests.
- XML resource-location lookup, recursive HTTP catalogues, automatic material-script
  discovery and raw archive storage adapters; all XML still uses the native parsers.
- Typed in-memory archive reads, browser image decoding with temporary URL cleanup,
  asynchronous texture search and tests for failure/disposal races and unsafe names.
- Native XML render targets, cubemap faces and volume layers, reflected cameras,
  projective materials, visibility lists, material schemes and exception-safe updates.
- Explicit RTT lifecycle and external GPU-program binding documentation, with real
  WebGL pixel tests for planar reflections and all six cubemap faces.
- Static/instanced geometry groups, including animated fallback instances,
  parent-local baking, multipass preservation and boundary/error tests.
- Render queues/priorities, unsigned visibility/query masks and independent ray queries.
- Material variants preserve resource identity, shader hooks and live program
  uniforms without mutating caller-owned materials or serializing runtime references.
- Configurable native/adapter/auto external-resource conversion, with explicit
  material/terrain/particle adapters, cached binary reads and typed failure handling.
- Adapter contracts, ownership rules and frame updates documented in docs/ADAPTERS.md.
- Rendered sky boxes, projected sky domes and bowed sky planes, using the OGRE
  geometry formulae and camera-relative placement beyond the camera far plane.
- All five billboard orientation modes, origin selection, vertex/UV rotation,
  texture rectangles, per-billboard alpha, dimensions and pool validation.
- Exact OGRE linear, exponential and exponential-squared fog shader equations.
- XML model resources and recursive model instances with independent animations.
- Typed object data: references, free text, properties, note tracks and custom
  parameter vectors, including prototype-safe property handling.
- CPU and real-WebGL tests for the new scene features, including pixel-level fog
  comparisons and rendering checks for every sky and billboard mode.

### Fixed

- Nested movable objects and dependencies in bone attachments.
- Generated skeletal/morph LOD state sharing and submesh selection when bones
  precede renderable children; generated indices no longer affect the base mesh.
- Plane up-vector orientation, zero-to-eight UV sets, normal and shadow flags.
- OgreMax node visibility enums distinguish attached objects from descendant nodes.
- Scene animation keys use the reference reader's absolute transform convention.
- The misleading entity `materialFile` attribute resolves a material name, matching
  the OgreMax reference reader's setMaterialName call, rather than fetching a file.

This work is not yet a complete-format release. Publication remains pending the
remaining feature work and qualification; the alpha.1 entry below is historical.

## [2.0.0-alpha.1] – 2026-09-11

### Added

- A local npm test/package setup, 100% line/branch/function/statement coverage gates,
  JSDoc generation and a GitHub Actions qualification workflow.
- Tests of the actual modules, including malformed human inputs, float32/index and
  influence boundaries, reproducible numeric mutations, concurrent loads, resource
  failures, callbacks, rollback ownership and isolated animation state.
- Chromium/WebGL smoke tests with real XML/image requests and the bundled PlayerMdl.
- Separate UV streams/dimensions, colours/tangents, static primitive topologies,
  sparse pose/morph attributes, baseinfo, animation links and distance LOD.
- Scene cameras/lights, fog/background, planes, point billboards, node animations,
  look/track targets and bone-attachment anchors.
- Pinned official OGRE schema references and an explicit compatibility/gap matrix.

### Fixed

- Single-outcome promise loading and a required texture completion barrier.
- Static Mesh versus bound SkinnedMesh construction and multi-submesh skeleton roots.
- Per-entity overrides, stale material passes and untextured materials.
- Index/stream/influence validation, rest-scale composition and source material alpha,
  shininess, blending and selected sampling/render-state conversion.
- Dependency URL resolution, text-request credentials/headers and configured paths.

### Changed

- Production code is separated into documented geometry, skeleton, scene, material,
  resource and XML modules, importing the application's Three.js peer dependency.
- All mesh results have Group/LOD roots. StarMade classification is an explicit profile.
- No global cache activation; synchronous parsing performs no resource I/O.
- README claims now match qualified behavior. Complete OgreMax feature coverage is
  still outstanding; this version must not be advertised as a complete implementation.
- Harmonized LICENSE, the source header and package metadata on the existing
  CC-BY-3.0 project licence, preserving its legal text. Added the separate upstream
  MIT notice for the copied OGRE reference schemas.

### Validation

- 43 passing tests, including 80 seeded geometry variations and explicit human-error
  cases; 100% lines, branches, statements and functions across all production code.
- JSDoc generation succeeds without warnings or errors.
- Chromium/SwiftShader renders both static XML and the bundled animated PlayerMdl
  with no GL error; PlayerMdl loads its textures and 55 animation clips.
- Three.js 0.160.0 is qualified locally. The added CI workflow is configured for
  Node.js 20 and 22; remote CI results are separate from these local validations.

---

## \[1.1.1] – 2026-05-20

### Fixed
- Scoped dotScene transform parsing to direct child transform nodes only. Container `<nodes>` elements no longer inherit descendant `<node>` transforms, fixing doubled rotations on nested scene imports such as StarMade Light Rod LODs.
- Aligned material texture-unit classification with the StarMade/Open Ogre pipeline: `_nrm` texture units are treated as normal maps, and `colour_op_ex add src_texture src_current` marks emissive maps instead of assigning emissive output by texture order.

---

## \[1.1] – 2025-06-13

### Added
- Support for both `<vertexboneassignment>` **and** `<boneassignment>` tags – skinning now works with any Ogre exporter.
- Automatic switch to 32-bit indices (`use32bitindexes`) when a mesh exceeds 65,535 vertices.
- New primitive types `line_list` / `line_strip`; corresponding objects are imported as `THREE.Line`.
- Geometry groups created via `geom.addGroup`, and the `materialSlot` is stored in `userData` for multi-material models.
- Full emissive-map handling: second `texture_unit` parsed, `emissiveMap` assigned, default white emissive colour and `emissiveIntensity`, `flipY` disabled.
- Cleaner console output: grouped logs (`#logStart` / `#logEnd`) and a summary table of loaded materials.

### Changed
- Shared-geometry handling fixed: `sharedGeom` is no longer shadowed, preventing zeroed vertex positions.
- Removed implicit vertical flip: `texture.flipY` is now set to **false** for all Ogre imports.
- Default fallback material is now `MeshStandardMaterial` (skinning, morph targets and transparency enabled).
- Sub-meshes set `frustumCulled = false` to prevent unexpected disappearance at screen edges.

### Fixed
- Invisible meshes: `skinIndex` and `skinWeight` buffers are correctly populated (vertices no longer collapse to the origin).
- Vertical texture offset resolved through unified `flipY` management.
- Reliable material reassignment in multi-object scenes after loading.

### Removed
- Repository cleanup: obsolete `install.sh` script and `test/` folder deleted.

---

## \[1.0] – 2025‑06‑11

### Added

* Complete rewrite in **ES2023** module syntax.
* Replaced deprecated `THREE.Geometry` with **`BufferGeometry`** and typed attributes (`position`, `normal`, `uv`, `skinIndex`, `skinWeight`).
* Robust error handling via custom `OgreMaxError` class (`E_IO`, `E_XML`, `E_FORMAT`, `E_RUNTIME`).
* Internal caches converted to `Map` / `WeakMap` for safer key management.
* Promise‑based `load()` API while preserving callback compatibility.

### Changed

* Public class renamed from `XMLOgreLoader` to **`OgreMaxLoader`**.
* Removed legacy synchronous methods `loadSync()`; use `await loader.load()` instead.
* Progress callback now receives `(loaded, total)` byte values (aligns with Three.js `FileLoader`).
* Quaternion parsing now supports **axis‑angle**, **explicit quaternion**, and **Euler fallback** representations.

### Fixed

* Incorrect material assignment when `submeshname` indices were sparse.
* Up‑axis conversion now correctly handles `x` and `z` cases.
* Several edge‑cases where missing XML nodes produced `TypeError` rather than clean fallback.

---

## \[0.2] – 2018‑04‑15

> *Maintenance release preparing the ground for BufferGeometry.*

### Added

* Support for Three.js r100+ loader utilities (`LoaderUtils.extractUrlBase`).
* Basic caching layer to avoid re‑parsing identical meshes.

### Changed

* Internal manager switched from events (`onStart`…) to callbacks matching latest Three.js pattern.

### Fixed

* Skeleton root bone offset when `boneparent` order differed from `<bone id>`. 

---

## \[0.1.0‑rev00001] – 2014‑12‑09

### Added

* Initial public release by **Blackcancer**.
* Basic support for Ogre XML models.
* Handled file types: `.scene`, `.mesh`, `.skeleton`, `.material`.
* Basic bone hierarchy support.
* *Animations: work in progress.*

---

© 2014‑2025 – Original author Blackcancer · Modern rewrite [init-sys-rev@hotmail.com](mailto:init-sys-rev@hotmail.com)
Licensed under **Creative Commons BY 3.0**.
