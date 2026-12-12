# Consolidated XML development pass — 2026-12-12

This is the current cross-family inventory, not a release certificate. The
package remains private at `2.0.0-alpha.9`. Historical qualification notes linked
below describe individual evidence scopes; their older “missing” rows must not
be read as a second current backlog. Existing tests pass 707/707 with source-based
fixture and expectation updates. New regression coverage remains deferred during
development. Release still requires 100% per-file line and branch coverage.
[Existing suite follow-up](#existing-suite-follow-up)

[Billboard sets](BILLBOARDS.md#set-visibility-and-shadow-views) now share
source bounds across queries, managed distance filtering and focused shadow
views in the optional OGRE 1.8 mode. Both modes orient texture shadow casters
and receiver overlays per view. Group frustum testing remains conservative.

[Source render texture profiles](PIXEL-FORMATS.md#ogre-18-opengl-render-textures)
now include OGRE 1.8 OpenGL normalized packed colours, alpha and luminance
semantics, and round-up of active allocation dimensions. The default GL3+
profile retains its integer sampler contract. Device substitutions and
destination-dependent blend factors remain subject to the documented limits.

## Source boundary

The XML contract combines the published
[OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx),
[model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx) and
[shared utilities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
(Derek Nedelman, 2008), with OGRE revision
`5cccbeec824798629931cfd9184bde729610e30d`:
[DotScene DTD](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/misc/dotscene.dtd),
[mesh DTD](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogremeshxml.dtd),
[skeleton DTD](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogreskeletonxml.dtd)
and their readers. The small original repository DTDs are not an exhaustive
OgreMax specification. DTD requiredness/defaults and the actual reader differ;
this loader keeps documented reader-compatible defaults and deliberate malformed
input guards rather than imposing a newly invented universal DTD validator.

The Internet follow-up recovered original scene/model/utility readers bearing
the **2010 AND Entertainment** copyright, mirrored at a pinned revision:
[scene reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp),
[model reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxModel.cpp),
[utilities](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxUtilities.cpp).
Their copyright year is not an exporter version, and a repository mirror does
not establish that its copy is an unmodified official release. Comparison with
the published 2008 readers revealed concrete XML development gaps, not just
missing release evidence. External data, blend policy, bounds and focused/LiSPSM
controls, PSSM split projections and texture-shadow storage are now integrated.

The recovered original exporter manual dates two corrected XML spellings.
Version 1.6.23 changed model references from `modelName` to `modelFile`.
Version 1.6.9 corrected the plural `texture_coords_dimensions_N` spelling.
The loader supports both spellings in each family. The 2010 reader defines
the precedence for model references. The loader gives the corrected spelling
precedence for UV dimensions. The same change history confirms PSSM controls in
2.3.2 and support for OGRE 1.7.x mesh and skeleton XML in 2.4.7.
[Archived original change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)

OgreMax light types, camera projection types and look-target coordinate spaces
follow the reader's case-insensitive comparisons. The XML attribute names remain
case-sensitive. [Later reader utilities](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxUtilities.cpp)

The archived version 2.4.1 notes describe `affectDiffuse`, `affectSpecular` and
`ambientOnly`. Five public 2.4.3–2.6.4 exports confirm them as light attributes
and exposed exported zero-width spot cones. All five now parse in both modes
without diagnostics. The General page describes separate export of scene,
object and material user data. The recovered 2.6.3 writer now informs the native
companion loader and source binding. Optional catalogue discovery covers
scene, model and material siblings. Development checks exercised 140 discovery
and override cases, 35 URL chains and 32 owner assertions in each of Chromium
and Firefox over HTTP. These temporary checks are outside the coverage gate. [Separate user data](EXTERNAL-XML.md#separate-user-data-exports)
[Light integration](LIGHTING.md#later-exporter-light-contributions-and-rotation)
[Archived change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[Archived General settings](https://web.archive.org/web/20140330144344/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/scene-settings-dialog-page-general.html)

The OGRE skeleton reader and runtime confirm that `baseinfo` can name a
clip from a linked animation library. That path now resolves transitive
links, retargets by handle and samples relative keys before applying the
destination's link scale. It has CPU, skinned draw, bone-attachment and
XML render-texture checks. Three public mesh/skeleton pairs also passed
strict assembly. [Linked animation behavior and evidence](SKELETON-XML-INVENTORY.md#linked-base-animations)

Six public scene exports confirm the indentation used around application
CDATA. This exposed lost values despite a successful strict parse. The
loader now publishes exact payloads, and distinguishes each scene-root's
first text/reference blocks from node and object setter order. The
archived manual confirms the separate XML option and its historical
`node` to `object` rename. It also distinguishes exporter class definition
files from the data attached to application objects.
[Application-data contract and evidence](EXTERNAL-XML.md#user-text-in-scene-model-and-external-records)

A public mirror of the 2011 scene/model reader adds material overrides for
manual LODs, orthographic window width and height, local light direction
rotation, node note tracks and the RTT `colourBackground` spelling. Node
note tracks are already decoded by the common application-data reader. The
other fields now reach their Three.js consumers. The manual dates orthographic
window export to 2.3.6 and manual LOD materials to 2.3.8.
[2011 scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)
[Manual LOD material overrides](LOD.md#entity-materials-for-manual-levels)
[Camera window](CAMERAS.md)
[RTT alias](RENDER-TEXTURES.md#later-reader-background-alias)

The 2008, 2009 and 2011 readers and the pinned DotScene implementation
place terrain independently of nodes-container transforms. The Three.js
loader now follows that world frame, including scene conversion and the
standalone Z-up default. Two further public OgreMax 2.4.3 TankWar scenes
passed strict and permissive deferred parsing. Those scenes contain no terrain
declarations. The terrain rendering checks use independently placed fixtures.
[Terrain placement](TERRAIN.md#world-frame-and-legacy-orientation)
[Camp_1 export](https://github.com/hackerlank/TankWar/blob/4ae7860a9d5087519db67d46edd0b02b4786f1b6/debug/Media/map/Camp_1/Camp_1.scene)
[Camp_2 export](https://github.com/hackerlank/TankWar/blob/4ae7860a9d5087519db67d46edd0b02b4786f1b6/debug/Media/map/Camp_2/camp_map.scene)

The OgreMax exporter’s Standard Terrain choice now creates a named
`TerrainSceneManager` graph. Versioned orientation, repeated world-geometry
loading, inherited queue, and references to its `Terrain` node are handled by
the XML loader. The external files use the application terrain adapter.
[Terrain policy and WebGL verification](TERRAIN.md#standalone-terrain-and-scene-managers)

Three original SDK examples and nine additional public OgreMax 2.2.6–2.6.1
exports were checked. The SDK files exposed the `renderPlane/@w` spelling,
an unnamed mirror camera and a cube bound to the second material texture unit.
The loader now renders both cases. The three SDK examples pass strict asynchronous
assembly with non-XML assets supplied through the application's resource path.
The nine additional files pass 18 strict/permissive deferred parses and contain
no nonempty spatial declarations.
[SDK render evidence](RENDER-TEXTURES.md#ogremax-sdk-scene-verification)
[AaEngine scenes](https://github.com/RazielXT/AaEngine/tree/19c9d70ae30d7c7944a8684034921189298a869c/data/scene/scenes)
[El Rayo de Zeus export](https://github.com/peplopez/El-Rayo-de-Zeus/blob/dc6f0a98f65381e8280d837062a28dc5c9b3662a/Exes/media/scenes/laberinto.scene)
[StarMade ground exports](https://github.com/Schine/server/tree/33737d46beb64df5c70f07029670639a50d31707/starmade/StarMade/data/models/ground)
[StarMade Pipe Tee export](https://github.com/Schine/server/blob/33737d46beb64df5c70f07029670639a50d31707/starmade/StarMade/data/models/lod/Pipe/Pipe_Tee.scene)

[Flag aliases](FLAGS.md#alias-declarations) now follow the Viewer 2.6.3
query-count insertion rule for both vectors. The 2008 block replacement
policy remains available on older and versionless documents. Reverse bit
lookup reads the first matching declaration, including default rows.

The recovered 2.6.3 x64 Viewer resolves cube reference names and RTT
visibility lists through entity lookup and the entity's parent scene node.
The three paths call the same entity accessor at `0x1400a8810`. The loader
applies that selection from declared 2.6.3, the verified binary version,
with compatibility fallback for existing node references. Shadow texture
material discovery now uses the same technique and final child as the
renderer. [RTT bindings](RENDER-TEXTURES.md) · [2.6.3 archive](https://xiazai.zol.com.cn/detail/46/457689.shtml)

An inventory of tag and attribute literals in the three 2011 reader files found
217 distinct names in common with the loader sources. That check compares
spellings. The source handler comparisons and behavior checks establish the
specific effects described here.
[2011 model reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxModel.cpp)
[2011 XML utilities](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp)

| Later-reader contract | Source meaning | Current implementation/gap |
| --- | --- | --- |
| `externalUserData/userData` | Independent records: type/name/id/reference and direct text | CPU preflight and owned scene registry implemented; all records safely append rather than reproducing the source's external-item-count resize bug |
| Entity `skeletonAnimationBlendMode` in scene/model | Case-insensitive average/cumulative; empty means average | Main-instance policy implemented in source helper/Ogre mixer; generated views share it, manual resources remain independent. Plain Three.js mixing retains its native contract |
| External `boundingVolume` cylinder/capsule and `height` | Additional descriptor types; height sets size.x before child size setters | Source-order adapter-facing descriptors implemented, including repeated volumes. This is not automatic collider generation |
| Shadows `useDepthTexture` | Read from shadows when shadowTextures is encountered and defaults to selfShadow | [R16F or R32F depth](SHADOWS.md#source-depth-precision) or R8 luminance mask publication and per-light sampling. Device conversion and program adapter limits are documented in the shadow storage contract. |
| Focused/LiSPSM settings | Aggressive focus, simple optimal adjustment, adjustment factor and light-direction threshold | Shared immutable CPU policy feeds actual point/spot focus and all-family simple/geometric NOpt. Explicit empty type means uniform; recovered reader simple factor is zero |
| Setup-child optimal plane | Later reader passes the setup child to plane decoding | Child coefficients now define the plane as a whole; the documented older outer-plane form remains when no child coefficient is supplied |
| PSSM setup | Split count/near/far/reduction/padding and aggressive focus | Immutable preflight, detached padded viewing slices, all-family focused/LiSPSM projections, actual atlas viewports and standard receiver selection implemented, including dynamic mixed-count programs; explicit Three.js allocation conversion and pixel/device qualification limits remain |

Before implementation, fifteen strict public-input probes confirmed the rejection
boundaries. Three-family integration now passes 555 CPU checks/68 successful public parses
and 1,920 exact GPU comparisons (1,776 nonempty). Shadow controls add 736 CPU checks,
90 public configurations and 864 exact nonempty GPU controls (432 public XML RTTs),
plus 432 actual caster-removal shadow witnesses.
PSSM adds 8,849 CPU controls and actual caster-removal GPU witnesses; see
[split rendering and remaining limits](SHADOWS.md#pssm-split-rendering-development-2026-10-07).
[Texture-shadow storage](SHADOWS.md#texture-shadow-storage-development-2026-12-11)
uses the native caster atlas and publishes the selected scalar format. See
[shadow controls](SHADOWS.md#later-reader-camera-controls-development-2026-10-07),
[entity-policy evidence](ENTITIES.md#entity-skeleton-blend-policy-later-reader-integration)
and [external-data/bounds contract](EXTERNAL-XML.md#independent-external-application-records-and-bounds).
This is a source-token comparison followed by handler inspection, not proof that
every semantic difference between reader editions has been exhausted. The later
utility's unprefixed pixel names already use the current optional-PF_ decoder;
those names are not an additional missing pixel family.
The later setup handler maps an empty setup type to uniform. The implementation
and test now follow that mapping. A separate complex LiSPSM fixture asserts
nonzero warp. [Later scene reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)

Six actual published exports identify versions 2.6.1, 2.6.2 and 2.6.3. Four are
from the author's [StarMade assets](https://github.com/Schine/server/tree/33737d46beb64df5c70f07029670639a50d31707/starmade/StarMade/data/models)
(`3Dlogo`, `fnTube`, `Pipe`, `cylinder`); two are from
[OpenRTS](https://github.com/methusalah/OpenRTS/tree/6066640f8ef2fa18b1de3e0dd213e4871b4b8543/core/assets/models)
(`alien/infantry01`, `human/missile01`). All pass public synchronous deferred
parsing in strict/permissive and coordinate-conversion on/off modes: 24 parses,
96 assertions, zero transport calls, successful original-result disposal.
This does not qualify their binary mesh rendering. None contains octree/portal
payloads or the later-reader missing families. Template generators that merely
write an ogreMaxVersion string are not authentic exporter-version evidence.

The archived exporter manual was recovered. A complete 2.6.1 exporter package
or schema and a nonempty spatial export are still missing. The 2010 portal
handler is unfinished. That reader lacks octree dispatch. The spatial grammar
remains unverified. [Spatial source record](SCENE-MANAGERS.md#source-selection-and-runtime-factory-boundary)
All 32 pixel-format names enumerated by the published utilities are accepted.
Native storage and explicit device alternatives now follow the
[pixel-format policy](PIXEL-FORMATS.md), with capability/fidelity limits below.

## Current implementation map

| Family | Implemented XML effects | Current implementation/evidence |
| --- | --- | --- |
| Scene structure | Root metadata, axes/optional units conversion, repeated node containers, recursive nodes/model instances, visibility, transforms, names and flags | `scene-structure.js`, `scene-xml-graph.js`, `scene.js`; [structure](SCENE-STRUCTURE.md), [names](OBJECT-NAMES.md), [flags](FLAGS.md) |
| Model structure | Model-specific namespaces, animation-vector replacement, nested instances, final movable attachment slots, deferred sync versus complete async resources | `model-attachments.js`, `model-namespace.js`, `model-descriptions.js`; [models](MODEL-NAMES.md), [initial state](NODE-INITIAL-STATE.md) |
| Entities/attachments | Per-entity material/slot overrides, render/shadow/query flags, hardware-buffer usage, final attachment containers, synchronous and asynchronous TRS validation, scene setter-time versus model final-slot attachment creation | `entity-description.js`, `entity-preflight.js`, `attachment-xml.js`, `scene-attachments.js`; [entities](ENTITIES.md), [buffers](BUFFER-USAGE.md) |
| Cameras/lights/targets | Source camera projection/clip/eye/orientation policies, point/directional/spot/rect lighting, attenuation, one-shot and tracked targeting | `camera-preflight.js`, `camera-xml.js`, `light-xml.js`, `target-lifecycle.js`; [cameras](CAMERAS.md), [lighting](LIGHTING.md) |
| Planes/billboards | Source plane coefficients/tessellation/UV streams, movable planes, billboard modes/origins/rotation/colour/rectangles/pools/culling/sort | `plane-xml.js`, `drawable-xml.js`, `billboards.js`; [planes](PLANES.md), [billboards](BILLBOARDS.md) |
| Environment/shadows | Fog, colours, main-view and RTT background alpha, clipping, three sky families and shared sky-node animations. Stencil and texture modes with five texture camera setups including PSSM | `environment-xml.js`, `scene-background.js`, `sky.js`, `shadows.js`, `stencil-runtime.js`, `pssm-shadow.js`. [Environment fields](ENVIRONMENT.md#grammar-and-effects) and [shadows](SHADOWS.md) |
| Scene/model animations/data | Source clocks/TRS/interpolation/initial state, notes, text/references, typed properties, custom vec4 values, duplicate/replacement rules | `node-animation-xml.js`, `scene-animations.js`, `object-data.js`; [animations](ANIMATIONS.md), [library](ANIMATION-LIBRARY.md) |
| Mesh streams/topology | Dedicated/shared/empty streams, eight UV channels and declared component types, packed colours, tangents/binormals, index widths, all ten operations, submesh aliases/extremes | `mesh-xml.js`, `geometry.js`, `primitive-topology.js`; [mesh inventory](MESH-XML-INVENTORY.md), [topologies](PRIMITIVE-TOPOLOGIES.md) |
| Mesh animation/detail | Pose/morph tracks and normals, source handles/baseinfo, generated/manual LODs and source strategies, native point/line/triangle deformation and current-pose picking | `vertex-animation-xml.js`, `mesh-lod.js`, `vertex-drawable.js`, `deformed-raycast.js`; [LOD](LOD.md), [picking](SKINNED-LINES.md) |
| Skeleton | Bone handles/names/rest TRS/hierarchy, skin assignments, animation/baseinfo/links, source blend modes and mesh binding | `skeleton-xml.js`, `skeleton.js`, `skeleton-blend.js`; [skeleton inventory](SKELETON-XML-INVENTORY.md) |
| Geometry managers | Explicit static/instanced managers, selected final entity vectors, source cell dimensions/origins, shadow/queue/distance/detail policy and batch instances | `batches.js`, `static-batch.js`, `instance-manager.js`, `batch-lod.js`; [batch/detail evidence](LOD.md) |
| Scene managers | Exact/category selection, native octree query envelopes, named octree Entity attachment and SceneNode query rules, terrain and BSP world file setters, factory-provided PCZ traversal and zoned queries. BSP leaf visibility and ray/brush intersections use adapter-decoded data | `scene-manager.js`, `scene-queries.js`, `terrain-world-query.js`, `bsp-world.js`. [Scene manager contracts](SCENE-MANAGERS.md) |
| Render textures | 1D/2D/cube/volume carriers, cameras/reflection, schemes/material binding, hidden/exclusive lists, repeated-value policy, updates/clears/state restoration, native colour/depth capture and explicit device alternatives | `render-textures.js`, `render-samplers.js`, `pixel-storage.js`, `depth-texture-slices.js`, `colour-texture-slices.js`; [RTT](RENDER-TEXTURES.md), [formats](PIXEL-FORMATS.md) |
| External resources | XML locations/archives/catalogues, independent external application records, external item transforms/all five bound types/data, terrain standalone/grid/tuning and particle holder flags | `resource-locations.js`, `external-user-data.js`, `external-items.js`, `external-xml.js`, `terrain.js`; [external records/bounds](EXTERNAL-XML.md), [adapters](ADAPTERS.md), [terrain](TERRAIN.md) |
| Spatial declarations | OgreMax preserves empty no-ops and offers explicit inert reader behavior for populated blocks. DotScene decodes historical octree nodes, meshes, material and geometry records with binary adaptation. | `spatial-xml.js`, `dotscene-octree.js`; populated OgreMax exporter grammar remains unverified. [Spatial source record](SCENE-MANAGERS.md#spatial-declarations-and-dialect-selection) |
| User-data libraries | Standalone custom XML types, relative/transitive includes, class/enum inheritance, typed defaults and editor metadata | `user-data-types.js`; original OgreMax example plus development assembly checks. [Custom user-data definitions](EXTERNAL-XML.md#custom-user-data-type-definitions) |

## Grouped corrections in this pass

The later-reader external-record, entity-blend and cylindrical/capsule-bound
families are implemented together with CPU preflight, publication, adapter,
source-mixer and manual/generated LOD consumers. Standalone resource policies
and independent concurrent entity instances remain distinct. The later shadow
fields drive camera fitting, cascade rendering and scalar storage.

All five public loading families now capture operation-entry configuration before
callbacks or I/O, including detached adapter/factory/catalogue registrations,
transport/header policies and material-library membership. Referenced documents
restore their parent's source dialect/coordinate scope after success or failure.
Borrowed services/materials/payload internals remain shared, not deep-cloned.
See [the complete isolation contract](RESOURCE-LIFECYCLE.md#configuration-isolation-across-all-document-families).

Replaced model movables now use the shared CPU description readers for all six
families and nested selected attachment descriptions. They do not construct
disposable primitives/materials, native cameras/lights, scene controllers or LTC
resources merely to validate an object that will never be created. Grammar, data,
flags, model defaults, target input and attachment transforms still validate;
opaque subtrees do not acquire effects. See [model description validation](MODEL-NAMES.md#resource-free-replaced-descriptions).

`sceneXMLGraph()` now defines recognized structural ownership in one iterative,
prototype-safe traversal. Active discovery selects final ordinary attachment
containers and final explicit manager/entity vectors. Temporary manager entities
never expose their ignored attachments. Diagnostic walks can inspect replaced
ordinary attachment containers without turning opaque/application-data lookalikes
into scene definitions. Original XML order/identity is preserved.

Material discovery previously used unrestricted descendant searches. A plane,
billboard or entity inside unknown XML or an inactive attachment block could
cause companion-script I/O even though construction ignored it. Discovery now
uses active ownership. Attachment grammar copies/slot selection likewise leave
opaque lookalikes untouched. Light preflight now includes attachment lights;
camera, drawable, entity, particle and animation preflights share the graph.

Synchronous model parsing now applies the same model attachment-slot selection
as async assembly, without starting I/O. Actual constructed model resources have
private identity registration; a user property named `ogreModel` cannot certify
a scene returned for a model reference. The public metadata flag remains useful
for inspection, not authorization.

Typed-property `name` and `data` CDATA attributes must exist but may contain empty
strings. Empty numeric/boolean data still rejects, as do missing attributes.
Literal empty/prototype-like keys remain own properties without prototype writes.

`scene-auxiliary.js` completes the root CPU stage: all resource-location spellings,
names/recursion flags and external-item transforms/bounds/data validate before
the first mount/material/adapter/factory/target effect. Source-selected manager
holders validate once and are reused during construction. Archive catalogues and
external output ownership still require the later adapter result. The shared
`batch-region.js` decoder is used by preflight, native construction and region
LOD: count/default/final-setter behavior remains common, and Float32
origin/dimension portability failures reject before resources are opened.

## Native colour storage versus promoted conversions

The pinned
[GL3+ pixel mapping](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusPixelFormat.cpp)
and
[texture swizzles](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusTexture.cpp)
are separate from legacy GL/CPU-memory interpretations.

- `FLOAT16/32_R` and `FLOAT16/32_GR` use native Red/RG attachments, not luminance.
- `A4R4G4B4` and `A1R5G5B5` use native RGBA4/RGB5_A1 storage, retaining native
  per-fragment quantization and destination blending.
- `L8`, `A8` and `BYTE_LA` capture native R8/RG8 values and publish the GL3+
  sampled view into named RGBA8 outputs. L8 replicates red; A8 exposes red as
  alpha with zero RGB; BYTE_LA replicates red and exposes green as alpha. This
  follows GPU storage/swizzling, not an assumption that fragment alpha is stored.
- Independent private captures retain depth/stencil/blend history per face/layer;
  fresh/resized captures initialize to the XML clear value, including when
  `clearEveryFrame=false`. This is an explicit initialization policy, not proof
  about undefined initial OGRE framebuffer contents.
- Volume constructors now explicitly retain both selected component type and
  channel format after r160 replaces their Texture object.

Known WebGL1 Red/RG/volume/conversion requests and unavailable floating-storage
or filtering extensions reject before selected clears. WebGL2 half-float R/RG/
RGBA can use `EXT_color_buffer_half_float`; Float32 additionally enables
`EXT_float_blend` when available. Facades without device queries retain their
own device contract. Program-specific unsupported float blending and actual
framebuffer completeness are not guaranteed by CPU enum recognition.

The grouped pixel-storage implementation replaces the old silent promotions:
RGB8 now has native destination alpha one; L16/SHORT use normalized 16-bit
captures when available; packed 10:10:10:2 remains unsigned integer through
publication. Native-only mode rejects substitutions; conversion mode exposes
component-type device alternatives. Unavailable desktop low-bit/RGB-float/
normalized-RGB storage is not relabelled native. Integer GPU programs remain
the approved non-XML adapter contract. The source
[texture manager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusTextureManager.cpp)
also selects device-dependent alternatives; no universal backend substitution
is inferred from the XML name alone. A real EXT_texture_norm16 rendering witness
is still unavailable: the current GPU tests its replacement, not native short
precision. See [format implementation/evidence](PIXEL-FORMATS.md).

## Integrated development verification

The environment vocabulary assertion includes the newly supported
`shadows/@useDepthTexture` field. The coverage thresholds still apply.

| Current check | Result and scope |
| --- | --- |
| Recognized/opaque graph, final containers, malformed attached movables, no unwanted I/O | 212 transient assertions pass; no transport requests |
| Combined scene/model/mesh/skeleton assembly | 264 assertions pass over all four roots, sync/async and strict/permissive, both configured dialects; 16 non-XML adapter calls and 40 resource accesses. Fixtures combine eight UV streams, colours/tangents, poses, skinning, linked skeletons, generated detail, models, attachments, planes, billboards, targets, flags, data, terrain/particles, archives and managers |
| Empty CDATA and false model certification | 324 assertions pass, including missing/empty typed values and prototype-like keys |
| Empty spatial no-ops versus unknown payloads | 48 assertions pass, including strict/permissive sync/async |
| All published pixel enums | 32 names × four target kinds × two policies × two public paths: 512 conversions pass. This is enum/allocation validation, **not** original-storage fidelity for promoted formats |
| Float extension preflight | 88 assertions pass, including half-only R/RG/RGBA devices versus missing Float32 capabilities |
| Root archives/externals/managers before effects | 260 assertions pass; invalid input invokes no I/O, adapters or manager factories. Valid strict/permissive inputs retain single diagnostics/description use, both dialects and source final-region/count rules |
| Colour storage on real Chromium WebGL2 | 704 updates / 1,760 exact independently rendered face/layer comparisons pass across eleven native/converted formats, all four kinds, opaque/blended rendering, clear/no-clear history, motion, hiding and resize; GL error zero |
| Cross-family topology/deformation/detail/batch replay | 1,920 exact nonempty ordinary/RTT frames, 960 RTT frames, 240 animation witnesses, 6,300 native-control pick probes, 240 clones and 2,100 clone picks pass after the graph change |
| Grouped remaining pixel formats | 2,232 CPU assertions plus 150 pre-clear guards pass; 896 GPU updates/2,240 exact slices and 64 unsigned updates/160 slices pass. Earlier 704 updates/1,760 slices replay; two contexts retain independent history in 32 exact frames. Firefox/Mesa verifies native normalized-short storage with 1,184 comparisons. [Native normalized rendering](PIXEL-FORMATS.md#native-normalized-16-bit-rendering) |
| Configuration isolation across five families | 281 assertions pass across five concurrent pairs versus unchanged baselines; 101 additional checks cover 46 invalid configurations without I/O, four failing scopes and captured-manager failure notification |
| Resource-free replaced model descriptions | 217 checks / 109 cases pass across six families, 36 slot-replacement pairs, selected nested attachments, invalid values, data/prototype keys and both strict policies; native resource/effect methods forbidden during preflight. Invalid cases agree with actual construction controls |
| Source-default/precision discrepancy controls | 31 checks pass for mesh required/default fields, strict typo rejection, empty-name skeleton hierarchy, missing-name resolution, source Float32 node/light/camera/clone values and two retained material diagnostics |
| Later-reader three-family CPU integration | 555 checks / 68 successful public parses, 16 external-item adapter calls / 104 resource requests pass; records/masks/text/copy/JSON, repeated cylindrical/capsule bounds, malformed preflight, nested models, concurrent entity isolation, main/manual policies, source/Ogre mixer and unload; 24 wrong-family dependencies reject and corrected retries pass, including metadata spoofing |
| Later-reader entity blend on real Chromium | 1,920 exact independently rendered comparisons, 1,776 nonempty, 6,416 pose/frame checks pass across main/generated/manual LOD, five weight/rest/recovery states, both projections/dialects/strict/coordinate policies, GL0 and no browser errors |
| Later-reader shadow controls | 736 CPU checks / 90 public configurations and 864 exact nonempty WebGL comparisons (432 ordinary public XML RTTs), plus 432 actual caster-removal shadow witnesses. Both projections/strict/coordinate policies, all three light families, nine setup policies and cold/reallocated maps; GL0. Geometry kernels independently checked numerically, shared with detached GPU controls; RTT controls use the active source-family view |
| Existing suite, October shadow replay | 674/707, 33 failures and zero skips. Two new first discrepancies concerned explicit empty shadow setup and the later reader's zero simple factor. |
| Existing suite, December reconciliation | 707/707 and zero skips. Existing expected values and fixtures were aligned with source contracts and loader resource ownership. Coverage remains a release gate. |
| JSDoc/modules/whitespace | Build/import/diff checks pass; formal coverage remains deferred |

Transient commands are development probes, not durable formal regression coverage.
The suite logs for this pass are `/tmp/ogre-xml-integrated-pass.log`,
`/tmp/ogre-xml-development-final.log` and the final replay
`/tmp/ogre-xml-complete-pass-final.log` and current
`/tmp/ogre-pixel-storage-final-suite.log` and
`/tmp/ogre-configuration-suite.log`. The resource-free description replay is
`/tmp/ogre-model-description-full-suite.log`; the earlier later-reader replay is
`/tmp/ogre-later-reader-full-suite.log`; the October shadow replay is
`/tmp/ogre-shadow-settings-final.log` (674/707, 33 failures, no skips).
Those temporary files may not survive.

## Existing suite follow-up

The December suite retains 707 tests with zero skips. Expected values and
fixtures now exercise the supported behavior for the October discrepancies.
Numeric tolerances and the coverage command were retained.

- Shadow tests distinguish absent and empty setup types, simple factor zero,
  explicit complex warp and setup-child plane precedence. Source Float32
  angles feed independent expected transforms for nodes, lights, skeletons,
  cameras and terrain. [OgreMax reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
- Mesh tests verify both packed vertex byte values and their normalized
  accessors. Mesh and skeleton animation fixtures check omitted-value defaults,
  missing bone references and strict typo rejection.
  [Mesh serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
  [Skeleton serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp)
- Scene and rendering tests check supported manager queries, capsule/cylinder
  descriptors, billboard attributes and material ownership, queue 90, invalid
  batch regions, unsigned integer render textures and scalar cube/volume depth.
  Missing required names have distinct fixtures from unknown fields.
  [Scene managers](SCENE-MANAGERS.md) [Billboards](BILLBOARDS.md)
  [Pixel formats](PIXEL-FORMATS.md) [Render textures](RENDER-TEXTURES.md)
- Resource tests exercise the material library Map, matching TextureLoader
  callback identity, prohibition of allocations after disposal, catalogue
  snapshot timing and allocation-free description validation.
  [Resource lifecycle](RESOURCE-LIFECYCLE.md)

## Observed existing-suite discrepancies, not a global waiver

The 2026-10-07 replay had 33 failures. This table records each first failing
assertion in that historical replay, before the December updates. Test numbers
refer to the October suite order.

| Current failing tests | Observed discrepancy / evidence to carry into formal qualification |
| --- | --- |
| 46, 50 — geometry streams/packed UV | Raw attribute arrays now contain RGBA8 bytes rather than normalized float storage; normalized GPU/accessor semantics and source quantization are documented in [billboard/mesh colour](BILLBOARDS.md). The original float-array and alpha expectations remain unchanged |
| 91 — vertex-animation spelling | Four required-field mutations still reject; the absent animation `length` uses the source zero default with a typo diagnostic. Strict mode rejects all five mutations. The 31-check recipe confirms this distinction; it is not a waiver for missing pose components/time/pose index |
| 105, 156, 173, 192, 221, 275, 544, 556 — skeleton/node/camera/light/terrain rotations | Assertions use ideal double-precision quarter-turns at 1e-10/1e-12. Source rotation inputs now round to Float32, leaving finite nonzero components around 1e-8. Independent rounded-angle node/light/camera/clone controls pass; full assertions still need source-aware qualification, not arbitrary wider tolerances |
| 113 — skeleton spelling | Empty source bone names are valid lookup keys. Missing original name/reference therefore reaches an unresolved hierarchy name (`E_RANGE`) rather than the old required-attribute `E_XML`. Positive empty-name hierarchy and unresolved-name controls pass |
| 148 — material syntax | Two unsupported diagnostics remain; a second native technique is now retained rather than counted as an unsupported third diagnostic. Independent returned-library/diagnostic count passes; the subsequent malformed-script cases remain to replay formally |
| 157, 158 — scene managers | Native supported categories now construct query-enabled managers; old unconditional rejection expectations are no longer the implementation contract. Exact-name missing factories remain a distinct unsupported case. See [manager boundaries](SCENE-MANAGERS.md) |
| 216 — external bounds | The old malformed-input list expects `type="capsule"` with omitted radius/height to reject. The later reader recognizes this type and zero defaults, now implemented. Other malformed numeric/grammar cases remain distinct; formal assertions were not changed |
| 225, 523 — LiSPSM defaults | First discrepancies now concern explicit empty type equating to LiSPSM and simple-mode raw normal magnitude changing a zero-factor warp. The recovered later reader instead uses uniform for empty and zero adjustment in simple mode; direct helper constructor defaults remain. Formal unreached assertions still need qualification |
| 234 — shadow plane fields | First discrepancy now expects child `planeD` to reject. The recovered later reader reads plane coefficients on the setup child; child precedence/outer compatibility have CPU controls. The later stencil/device assertions are not qualified by this change |
| 250 — shadow material discovery | Its adapter returns the same owned caster material across independent operations. The ownership guard rejects the second transfer; use fresh output or an explicit borrowed library. Discovery assertions preceding that transfer pass |
| 305, 315 — billboards | OgreMax vertex RGBA no longer overwrites the supplied material colour/opacity. DotScene keeps its separate material-colour compatibility route; [RGBA semantics](BILLBOARDS.md) and shader ownership must be tested independently |
| 325 — sky | Late sky queue is encoded source queue 90, not the old arbitrary 1000000 order; scoped late-opaque rendering is documented in [environment](ENVIRONMENT.md) |
| 352 — batch declarations | A zero final region dimension now fails shared CPU preflight instead of surviving as a permissive placeholder; positive region/final-setter semantics remain separate |
| 383 — RTT pixel formats | Packed 10-bit GL3+ output is unsigned integer, not the old FloatType carrier; [pixel policy](PIXEL-FORMATS.md) exposes conversion/native device decisions explicitly |
| 384 — RTT depth | Cube/volume depth now have implemented scalar publication; the old unsupported-shape assertion fails. See [depth limits](RENDER-TEXTURES.md), not universal depth/backend equivalence |
| 385 — RTT grammar | A malformed hidden-object fixture omits required `name`, so CPU decoding fails before its expected permissive typo-only outcome; strict grammar and required names need separate valid fixtures |
| 434 — resource locations | Catalogue configured after transaction creation no longer changes that transaction. Membership is captured at entry; [configuration isolation](RESOURCE-LIFECYCLE.md) is explicit |
| 443 — material adapters | Initial `materials: []` is not the required borrowed `Map`; earlier adapter/barrier mode assertions pass |
| 474 — image completion | Callback returns a different Texture from the transport's returned placeholder, contrary to the pinned native TextureLoader identity contract |
| 495 — disposal | Fixture requests new material allocation after transaction disposal; the closed-operation guard rejects instead of reviving resources |
| 594 — billboard limits | Source position now rounds to Float32 instead of preserving 1.0000000001 in OgreMax; DotScene retains the unrounded compatibility value. Width/height/rectangle rules are independent and must not be blanket-quantized |
| 666 — replaced descriptions | CPU-only validation now creates/disposes zero geometry/material resources. Old exact temporary-allocation counts remain unchanged; 217 independent checks forbid native resource/effect methods instead |

Default/reference behavior was rechecked against pinned
[XMLMeshSerializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp),
[XMLSkeletonSerializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp)
and [StringConverter](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreStringConverter.h).
When the browser cache could not retrieve the pinned files, direct read-only raw
source retrieval succeeded; no source revision or default was silently changed.

## Scene and model booleans

The default `sceneBooleanMode = 'canonical'` accepts case-insensitive true
and false. Use `loader.sceneBooleanMode = 'ogremax'` before loading scenes
or models whose settings contain 1, 0, yes, no or empty attributes.
The loader captures the mode once for each operation, including references
and replaced model attachment descriptions. Empty attributes use the field
default, including dependent defaults such as shadow texture depth selection.

The OgreMax reader treats most nonempty words as true. This loader accepts
only the listed words and digits. It recognizes yes and no case-insensitively
and raises `E_FORMAT` for unexpected text in both strict and permissive modes.
DotScene settings, mesh flags and typed application properties retain their
own grammars. Node `visibility` selects a visibility mode and is distinct
from movable `visible`.
[OgreMaxUtilities boolean and visibility readers](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)

Development checks exercised 54 scene/model loads across the three entry
points and 14 typo rejections before dependency requests. Additional probes
covered a referenced model, a changed loader policy during an asynchronous
operation, resource recursion, particle overrides and clamped animation.
Chromium WebGL1 and WebGL2 and Firefox WebGL2 each matched 336 pixel samples
across 168 main, automatic and manual frames, including retained colour.

## Scene model ownership

[Independent model roots](MODEL-NAMES.md#scene-model-transform-ownership)
implement the scene reader's anonymous child for animations and target links.
[Visibility](SCENE-STRUCTURE.md#node-and-model-visibility) and
[render textures](RENDER-TEXTURES.md#model-visibility-during-capture) follow
model attachment boundaries in both graph modes.
[Source visibility policies](RENDER-TEXTURES.md#source-visibility-policies)
implement initial, pre-draw and post-draw list setters with distinct
2008 node and 2011 entity lookup, including movable plane owners.

## Simultaneous pose and morph rendering

On 2026-12-12 temporary Chromium and Firefox probes reproduced missing
WebGL1 displacement for nine equal weights. After [scoped vertex sampling](MESH-XML-INVENTORY.md#simultaneous-vertex-influences),
WebGL1 and WebGL2 pose draws, WebGL1 normal mixing and absolute key interpolation
passed 3,920 frames and 11,760 pixel comparisons in total. Cases included
shared and dedicated streams, generated levels, skeletons and up to 258 slots.
A separate WebGL1 run passed 324 texture and shadow checks. CPU probes exercised
signed weights, nested restoration, invalid lengths, nonfinite values, overflow
and simultaneous draw and cleanup failures. Durable regression coverage remains
outstanding.

[Offline XML validation](XML-VALIDATION.md) now checks the pinned mesh,
skeleton and DotScene declarations, including order and cardinality. The
option is independent of strict reader checks and leaves OgreMax-specific
scene and model grammar unchanged.

[Mesh and skeleton adapters](ADAPTERS.md#binary-mesh-and-skeleton-conversion)
now bridge OGRE binary references to the XML readers. The bundled 2.6.1
PlayerMdl scene has Node conversion and animated browser comparison evidence.
An additional 25 local scene samples passed synchronous strict XML parsing
with OgreMax boolean and spatial policies. An asynchronous replay used
synthetic triangle meshes matching each referenced material slot count.
All 25 graphs updated with finite world matrices. The 3,418 entity declarations
needed 3,294 converter calls across these independent loads. These are counts
of inputs, including repeated scenes. Only the PlayerMdl comparison above
used the model's actual converted geometry.

[Split export directories](RESOURCE-LOCATIONS.md#ogremax-export-directories)
and exact material script mappings have textured animation comparisons
across the original XML and binary round trip. The example now uses managed
rendering and checks covered [update teardown](RESOURCE-LIFECYCLE.md#scene-and-model-updates).

## Ordered XML material slots

[Layered material passes](RENDER-TEXTURES.md#ordered-texture-units) preserve the
source indices even when XML supplies the only texture name. Temporary
development probes on 2026-12-12 compared 15 extended operations with CPU
values and checked nine pairs of UV, projected and cube captures. Chromium
and Firefox each passed WebGL 1 and 2, including directional and point
light draws. The bundled PlayerMdl images loaded with the default profile
and direct versus binary-converted XML frames agreed. These comparisons
do not establish pixel parity with an OGRE viewer.

[Volume input checks](RENDER-TEXTURES.md#mesh-uvw-and-volume-textures) use
all eight channels and preserve W in cutout shadows. Named captures can supply
several units with different UV transforms and
[independent filters and addressing](RENDER-TEXTURES.md#independent-sampling-of-a-shared-capture).
Unsigned targets require a typed program. Shared capture interpolation is
qualified for level-zero point and linear reads. Multi-tap anisotropy and
application-specific shader behaviour remain outside these checks.

[Secondary vertex colour](MESH-XML-INVENTORY.md#secondary-vertex-colour)
now contributes to converted unlit OGRE passes in the main view and XML
camera captures. Temporary checks cover texture replacement and shadow
modulation independently of secondary alpha.

[Camera and light offsets](SCENE-FRAMES.md#camera-and-light-offsets)
have development evidence for scaled and historical OGRE placement, including
bone owners and camera children. [Named light ordering](SHADOWS.md#named-light-order)
covers source map ordering and Real precision at the shadow budget boundary.

The [mesh LOD reference](LOD.md#camera-controls) documents converted source
distances, dynamic instance boxes, observer cameras and the converter radius.
Temporary checks covered 6,510 CPU assertions and 912 WebGL checks across
Chromium and Firefox, both context versions, main, 2D and reflected draws.
These counts include graphics error checks and exclude permanent coverage.

[Texture shadows and mesh detail](SHADOWS.md#texture-shadows-and-mesh-detail)
now share current-view level and attachment selection across light budgets,
focused projections, cascades and custom receiver passes.

## OGRE 1.7 mesh substitutions

[Submesh texture aliases](MESH-XML-INVENTORY.md#submesh-texture-aliases)
cover both legacy elements missing from the current DTD. Comparing the
1.7.4 mesh and skeleton DTDs against the pinned revisions identified no
other historical element or attribute names absent from the newer tables.
This comparison concerns vocabulary. The optional schema selector retains
the distinct order, enumeration and cardinality rules. Substitutions retain
unchanged texture identities across passes and schemes. Adapter slots can
address individual sampler array elements. XML render target assignments
follow the source pass across derived materials and take precedence over
conflicting image aliases.

## Source renderer compatibility

[Source window defaults](PIXEL-FORMATS.md#source-render-windows) govern the
implicit colour format across all target shapes. [Shadow resolution](SHADOWS.md#source-shadow-texture-size)
uses the same immutable window snapshot and independent OGRE capabilities.
Device validation covers the actual allocation of colour and depth publications.

## Maya 2.6.4 scene integration

[Two full circuit exports](RESOURCE-LOCATIONS.md#shared-scripts-and-maya-exports)
exercise shared scripts, manual RGB and alpha layers, XML mesh references
and TGA, TIFF and PNG images. [Verification scope](V2-RELEASE-GATES.md#maya-circuits)

## Device recovery

[Browser checks](V2-RELEASE-GATES.md#device-recovery) exercise managed
context restoration across the XML target formats and uniform and PSSM
texture shadows. [Application cleanup](RESOURCE-LIFECYCLE.md#restored-webgl-contexts)
covers borrowed resources separately.

## Remaining V2 blockers

[Perspective mirror depth](RENDER-TEXTURES.md#mirror-depth) is available
through a load-time option. The default retains Three.js world clipping.
Permanent regression coverage for oblique depth remains open.

[Live plane equations](PLANES.md#live-reflection-and-shadow-equations)
have development evidence for scene placement, source distance conversion,
shared reflection equations and plane-optimal shadow updates.

[Named cube cameras and application views](RENDER-TEXTURES.md#named-cube-cameras-and-application-views)
have development evidence for XML order, source axes, callback precedence,
dependent targets and native face storage in both WebGL versions.

Named 2D reflections now share the first detached equation for each source
name, and a movable plane takes precedence throughout the scene. The implicit
RTT scheme selects Default, including for adapted materials. Native fragment
samplers carry independent projections per bound slot.
[Render texture behavior](RENDER-TEXTURES.md#material-programs-and-schemes)

Versioned movable masks and render queues have been corrected for later
OgreMax exports. The loader applies explicit zero masks, keeps extra material
passes inside their priority and retains ordinary entity materials under
queue-only overrides. Versionless standalone models can select their exporter
version explicitly. The scope includes scene/model entry points, referenced
models, particles, explicit managers, billboards and manual LODs.
Five targeted Node checks cover mixed versions, omitted/empty masks, mask
overflow, inherited model policy and priority limits. Chromium verifies 56
expected screen and XML render-texture pixels with zero WebGL errors.
[Source and Three.js behavior](FLAGS.md#versioned-movable-masks)

[Pose name and index isolation](MESH-XML-INVENTORY.md#pose-identity-and-animation-channels)
and [WebGL1 skeletal rendering](SKINNED-LINES.md#webgl1-skeletal-rendering)
have development evidence for animated triangles, lines, points and shadow casters.

[Transparent mesh and billboard ordering](MESH-XML-INVENTORY.md#transparent-extrema-and-secondary-views)
now has Float32 comparisons, animated mesh and multipass composition checks,
and isolated draw order for nested views and all four XML target shapes.

1. Qualify remaining colour-storage device and program combinations. Native
   normalized 16-bit colour now has browser evidence in Firefox/Mesa for
   R16, RG16, RGBA16 and the RGB alternative, including per-fragment blending.
   The RGB565 device alternative has blending and framebuffer checks in
   Chromium WebGL1 and WebGL2. Cube/volume depth publications now obey the
   native-only option and preserve independent device histories.
   Compact-byte, normalized-short and floating alternatives have independent
   framebuffer comparisons. WebGL1 R/RG can select matching RGBA precision.
   Float colour or filter capability gaps can select BYTE_RGBA in conversion
   mode. The Float32 blend guard checks the active native draw. PF_DEPTH
   can publish on WebGL1 cubemaps and use half-float or byte storage without
   Float32 attachments. The packed unsigned path checks active program
   outputs and reproduces independent Chromium and Firefox attachment
   results for all four target types. XML additive stencil draws now run in
   the active attachment and retain colour and depth on uncleared frames.
   Compact/float/depth paths and adapted unsigned stencil passes have browser
   evidence. Unsigned modulative passes sample an integer colour snapshot
   and apply the shadow factors under the native stencil test.
   Float32 modulative passes work without native float blending on WebGL2
   and on WebGL1 with a renderable RGBA32F image. The GPU snapshot keeps
   Float32 precision and applies the original stencil test to the destination.
   WebGL1 verification covers all four Float32 XML names on 1D, 2D and cube
   targets, including the compact-format device substitutions.
   GLSL3 output compatibility now has WebGL2 checks for 38 format names and
   aliases across the four target shapes in Chromium and Firefox, including
   mismatches and corrected retries. Conditional macro writers also passed
   unsigned stencil and reflection checks. Other drivers and combinations
   with application-specific programs remain outside these observations.
   Input verification covers scalar and indexed program bindings. Temporary
   Chromium and Firefox probes on 2026-12-12 each passed 1,831 WebGL2 checks
   across 38 names and four target shapes plus 88 WebGL1 checks. They exercise
   active sampler types, incomplete arrays, restoration, feedback rejection,
   chained targets and independent projection records. Sixty invalid binding
   cases passed both parse paths across the two strictness settings.
   [Indexed program samplers](RENDER-TEXTURES.md#indexed-program-samplers)
   [Adapted output checks](PIXEL-FORMATS.md#adapted-glsl3-output-verification)
   [Compact colour on WebGL1](PIXEL-FORMATS.md#compact-colour-on-webgl1)
   [Floating storage](PIXEL-FORMATS.md#floating-storage-and-publication)
   [Depth storage](PIXEL-FORMATS.md#depth-storage-and-publication)
   [Integer GPU programs](PIXEL-FORMATS.md#integer-gpu-programs)
   [Native normalized rendering](PIXEL-FORMATS.md#native-normalized-16-bit-rendering)
2. Qualify the remaining shadow device and renderer combinations.
   [Per-type shadow budgets](SHADOWS.md#per-light-shadow-texture-budgets)
   now support partial PSSM allocations, view-dependent redistribution and
   completed per-renderer layout snapshots for adapter shaders.
   [Shadow map lifecycle](SHADOWS.md#shadow-map-lifecycle) covers XML value
   ranges, failed updates, retries and viewport recovery on WebGL1 and WebGL2.
   [Line and point texture shadows](SHADOWS.md#line-and-point-texture-shadows)
   now preserve topology, skinning, point size, sprite alpha, missing normals
   and line gaps across named overlays and automatic modulation.
   [Unlit surfaces and cutout casters](SHADOWS.md#unlit-surfaces-and-cutout-casters)
   include direct Three.js group selection, diffuse and mesh vertex alpha,
   caster and receiver teardown, strict RGBA8 alpha comparisons, per-view fade
   validation and single custom overlays across technique passes.
   [Packed-depth filtering and atlas limits](SHADOWS.md#packed-depth-filtering-and-device-limits)
   have main and XML target evidence for WebGL1 with derivatives and
   WebGL2 with and without floating colour support. Devices without
   high-precision fragment derivatives retain central packed comparisons.
   [WebGL1 half-float depth](SHADOWS.md#webgl1-half-float-shadow-depth)
   preserves binary16 precision with RGBA16F when the required extensions
   and fragment precision are available. The packed fallback remains active
   on other WebGL1 devices.
   [Binary32 shadows](SHADOWS.md#source-depth-precision) follow the 2011
   renderer-name test. Scalar R32F, converted RGBA32F and packed depth
   preserve full-precision filtering on supported receivers.
   R16F PCF now bases each depth comparison on its sampled texel on the receiver
   plane, including projected point lights and PSSM. Publication and
   reception use the same binary16 conversion.
   The packed PSSM path has comparisons on both sides of each interior split
   boundary. XML render textures now produce independent shadows from their
   first frame. [Per-view texture shadows](SHADOWS.md#texture-shadows-in-xml-render-textures)
   XML perspective stencil frames also use the source infinite far plane,
   including reflected and cube targets. Orthographic far-zero culling keeps
   its finite depth mapping. Both XML stencil techniques retain far closure
   on WebGL1 standard-depth views without `EXT_frag_depth`, including reflected
   views and the supported XML target types.
   [Stencil viewport rule](STENCIL-SHADOWS.md#perspective-viewport-far-override)
   Point and spot stencil phases use OGRE's screen scissor, including finite
   attenuation, offscreen rejection and clipped pixel edges.
   [Stencil light scissor](STENCIL-SHADOWS.md#point-and-spot-light-scissor)
   Stencil caster selection applies the active manager's box or sphere query
   and source far-zero exterior wedges. Source comparison covers 190,080
   eligibility decisions. OgreMax finite views use the OGRE 1.7/1.8 hardware
   formula and expose the software formula as an override. Unit conversion,
   independent instance transforms and explicit distance caps have vertex and
   rendered-pixel development evidence.
   [Stencil caster selection](STENCIL-SHADOWS.md#source-caster-selection-and-finite-extrusion)
   Texture shadow budgets and focused bounds now use the active camera layers.
   Source attenuation ranges use the same converted radius in both lighting modes.
   [Receiver-plane PCF](SHADOWS.md#r16f-filtering-on-sloped-receivers)
   [Scalar storage](SHADOWS.md#texture-shadow-storage-development-2026-12-11)
   [PSSM results](SHADOWS.md#pssm-vertex-projection-development-2026-12-11)
3. Establish any nonempty exporter-specific spatial grammar from a versioned
   primary schema/reader or exported samples. Empty 2008 stubs, the unfinished
   2010 portal reader and six simple 2.6.x exports do not establish spatial
   payload support or full exporter compatibility. The 2011 mirror also has
   an unfinished portal handler. The recovered 2.6.3 x64 viewer recognizes
   the portal tag with no runtime action. The 87 extracted HTML pages of
   the official 2.6.3 help yield no spatial payload description. The light
   settings page documents `ambientOnly` and both channel controls as extra
   data. Three.js mapping is covered separately from Viewer pixel comparison.
   The Maya and 3ds Max 2.6.3 writers agree on the separate-data structure.
   Node, Chromium and Firefox checks now cover the anonymous terrain/sky
   owner tags and references present only in companions. Original nonempty
   companions beyond these writer traces remain to be verified.
   [Spatial records](SCENE-MANAGERS.md#source-selection-and-runtime-factory-boundary)
   [Light data](LIGHTING.md#later-exporter-light-contributions-and-rotation)
   [Separate user data](EXTERNAL-XML.md#separate-user-data-exports)
   TerrainSceneManager world fragments use adapter-decoded heightfields and
   now match the 1.7.4 Float32 tile walk in independent C++ comparisons.
   The exact BspSceneManager applies root world setters to adapter-decoded
   levels, with leaf PVS, main/RTT visibility and solid-brush queries. Every
   one of 2,310 Float32 ray sequences matched a C++ source oracle on the OGRE
   SDK BSP. [PCZ traversal](SCENE-MANAGERS.md#portal-connected-zones)
   now consumes explicit application topology for managed views and queries.
   Motion, visitor assignments, light propagation and sky zones are opt-in.
   [Moving portal transfers](SCENE-MANAGERS.md#moving-portals) apply to
   directed connections and antiportals supplied by the PCZ factory.
   [DotScene octree slots](ADAPTERS.md#dotscene-octree-binary) resolve
   missing materials after binary geometry validation.
   [Enclosures and sky selection](SCENE-MANAGERS.md#enclosures-and-sky-selection)
   cover automatic initial membership and dynamic world boxes. The shared
   [query filters](SCENE-QUERIES.md#factory-type-bits-and-ordering) support
   OGRE factory masks, registry order, attachment tests and node exclusion.
   [Region queries](SCENE-QUERIES.md#explicit-geometry-regions) group temporary
   entities and draw buckets by rendering cell. The optional
   [OGRE 1.7 partition](SCENE-QUERIES.md#ogre-17-batch-instances) now supports
   one initial batch and independently addressable copies.
   Exporter-specific portal payloads and wider
   specialized-manager combinations still need evidence and qualification.
   [Terrain ray queries](SCENE-QUERIES.md#terrain-world-fragments)
   [BSP implementation and verification](SCENE-MANAGERS.md#bsp-world-geometry)
4. Add durable edge, error and limit regressions and reach the existing 100%
   per-file line and branch gates.
5. Run final integrated release/browser verification, update the final version
   and release documentation, then commit/push as `InitSysRev-Agent`.

Arbitrary non-XML program translation and binary decoding remain the approved
explicit adapter option. Neither infinite renderer-combination enumeration nor
reproduction of the entire OGRE engine is claimed as XML support.
