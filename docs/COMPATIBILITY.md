# Compatibility and qualification

OgreMax render textures support [GL3+ and OGRE 1.8 OpenGL channel conventions](PIXEL-FORMATS.md#ogre-18-opengl-render-textures).
Choose the source profile before binding program outputs and samplers.
The XML spelling alone cannot distinguish normalized and unsigned 10-bit targets.

Recovered 2010 external data, entity blend policy and cylinder/capsule bounds
are now integrated, along with focused/LiSPSM controls and child-plane precedence.
PSSM split projections/atlas drawing/receiver selection are also integrated with
explicit [conversion and qualification limits](SHADOWS.md#pssm-split-rendering-development-2026-10-07).
Shadow storage selection publishes R16F or R32F depth or R8 luminance and uses the
selected format in standard Three.js receivers. Device alternatives are described
in the [shadow storage contract](SHADOWS.md#texture-shadow-storage-development-2026-12-11).
Current recipes pass 555 CPU checks and 1,920 exact GPU controls (1,776 nonempty).
Shadow controls additionally pass 736 CPU checks/90 configurations and 864 exact
nonempty WebGL controls (432 public XML RTTs), plus 432 actual shadow witnesses.
The existing suite passes 707/707 with zero skips after source-based updates
to its fixtures and expected values. The PSSM vertex path passes 1,008 exact
screen and XML render-texture comparisons against native single-map controls.
Thirteen real exports across 2.4.3–2.6.4 pass deferred parsing, including
light contribution flags and entity-specific manual LOD materials. The
inspected exports contain no populated spatial declaration.
[Suite evidence](XML-COVERAGE.md#existing-suite-follow-up)
[PSSM evidence](SHADOWS.md#pssm-vertex-projection-development-2026-12-11)

The current [consolidated XML pass](XML-COVERAGE.md) maps all four families,
groups source-ownership/preflight/dependency corrections, and separates native
colour storage from explicit device alternatives. Empty published
spatial stubs are source no-ops, not portal payload support. Older notes below
retain their historical evidence scope; V2 is not released. The earlier pixel-policy
replay was 677/707: the prior 27 failures plus the earlier zero-region rejection,
the packed 10-bit FloatType assertion now contradicted by source integer storage,
and a catalogue configured after transaction creation. Configuration is now
captured before callbacks/I/O across all loading families; see the
[isolation contract](RESOURCE-LIFECYCLE.md#configuration-isolation-across-all-document-families),
[format policy/evidence](PIXEL-FORMATS.md) and the consolidated map.
Firefox/Mesa now verifies the native normalized-short formats in WebGL2.
[Native normalized rendering](PIXEL-FORMATS.md#native-normalized-16-bit-rendering)
Replaced model descriptions now use resource-free CPU readers across all six
movable families and nested selected attachments.
[Description evidence](MODEL-NAMES.md#resource-free-replaced-descriptions)

Animated picking follow-up 2026-10-07: point/line morph selection and triangle
rest/previous-pose bound rejection are corrected through owned CPU snapshots.
Native drawing/face/UV/material-group behavior is retained without double skinning.
Morph initialization/copy preserves literal prototype-like names and independent
clone values. 1,920 exact nonempty ordinary/RTT frames and 6,300 picking probes
pass on the scoped ten-topology/LOD/batch fixture; 240 native clones and 2,100
clone picks also pass. Full suite remains 680/707,
not a release PASS. See [picking evidence and boundaries](SKINNED-LINES.md#pointline-morph-picking-development--2026-10-07).

Primitive follow-up 2026-10-07: all ten operations now assemble natively,
including adjacency, generated LOD triples and animated point/line static
snapshots. 2,184 exact ordinary/RTT WebGL comparisons pass (2,032 nonempty, GL0).
Full unchanged suite remains680/707 with27 failures. See [source boundaries and
CPU evidence](PRIMITIVE-TOPOLOGIES.md); this is not complete V2 qualification.

Integrated camera/shadow follow-up 2026-10-07: source eye/raw direction/clip
units now feed all four texture-shadow setups, focus fitting, plane footprints,
selection and fading. Directional focused/LiSPSM projections survive first-map
allocation/reallocation; orthographic ownership is retained.18,136 transient CPU
checks and834 exact nonempty WebGL controls pass, including90 ordinary XML RTT
frames and84 actual shadow witnesses. Full unchanged suite stays680/707 with27
failures. This is not full shadow/device/clone/XML qualification; see
[source frames and allocation](SHADOWS.md#integrated-source-camera-frames-and-cold-allocation-development-2026-10-07).

This development revision is **not a complete implementation of every OgreMax feature**.
100% code coverage means the implemented code was exercised; it does not mean the
entire source format or the OGRE rendering engine is reproduced.

The release-blocking work is tracked in [V2-RELEASE-GATES.md](V2-RELEASE-GATES.md).
Billboard source colours now publish normalized RGBA8 vertex data independently
of technique material colour/opacity/blend state. Supplied-program colour flags
remain intact across coloured base/extra/RTT passes; native buffer JSON preserves
pivot/UV/RGBA data.1,965 transient CPU checks and2,880 exact WebGL controls pass
(2,497 nonempty, GL0); full unchanged suite680/707 remains nonconforming. This
does not supply general GPU-program translation or controller clone/JSON rebuild.
See [source RGBA/program contract](BILLBOARDS.md#source-rgba-streams-and-adapted-programs-development-2026-10-07).
Billboard geometry/camera frames now retain source selective normalization,
axis magnitude, negative-normal vertex spin and Float32 vector/sort rules, with
camera-aware conservative culling and distinct DotScene compatibility.2,737
transient CPU checks and1,440 exact ordinary/vertical/reflected RTT WebGL controls
pass (1,308 nonempty, GL0); full unchanged suite682/707 remains nonconforming.
See [source billboard frames](BILLBOARDS.md#source-axes-camera-frames-and-vertex-spin-development-2026-10-07).
Legacy skyBox/skyDome construction preserves source quaternion geometry, skew,
offsets and general-inverse UVs, with pre-I/O degenerate-frame rejection. Scoped
RTT technique sharing fixes per-face opaque sorting and retains nested/repeated
restoration.1,796 transient CPU checks and384 ordinary/RTT WebGL frames qualify
this subset, not full format or formal coverage. See
[raw sky construction](ENVIRONMENT.md#raw-sky-construction-and-scoped-techniques-development-2026-10-07).
Source rotation decoding, raw scene/model/skeleton keys, Euler representative
signs, nlerp/spherical/SQUAD normalization timing, baseinfo and separate native
unit-output sampling are integrated.3,170 transient CPU checks and4,032 exact
nonempty WebGL frames pass (GL0), with256 transform frames replayed. The full
existing suite remains nonconforming (final replay684/707); no new formal
coverage or full format completeness is claimed. See
[integrated rotations](ANIMATIONS.md#integrated-source-rotations-development-2026-10-07).
OgreMax present-scale defaults now match whole-vector zero replacement, with
shared Float32 XYZ decoding and staged TRS publication across scene/model and
node-key consumers. DotScene/skeleton policies stay distinct.74 CPU checks and288
native-control WebGL comparisons qualify this subset; see
[source transform rules](SCENE-STRUCTURE.md#source-transform-vectors-and-present-scale-defaults-development-2026-10-07).
Pixel LODs now use reference cameras, and public ordinary/RTT/stencil frames
provide physical viewport dimensions privately. Same-scene nested frames restore
suspended detail/attachment/terrain state. 52 CPU checks and896 native-control
WebGL comparisons qualify this scoped integration, not full format completeness.
See [scoped LOD views](LOD.md#scoped-physical-views-and-nested-selection-development-2026-10-07).
Sky transforms now cover additional passes and scoped RTT schemes, with encoded
early5/late90 queues shared by ordinary/stencil rendering, raw plane offsets,
cube direction attributes and source tessellation limits. 35 transient CPU checks
and144 independent whole-frame WebGL comparisons qualify the documented subset,
not universal external shader/device/clone parity. See
[integrated sky families](ENVIRONMENT.md#integrated-sky-families-and-source-queues-development-2026-10-07).
Explicit geometry managers now preserve generated mesh LODs through region-level
camera controllers with combined thresholds and shared animation. Manual levels
use highest detail; implicit entity consolidation preserves native LOD boundaries.
64 transient CPU checks,192 selection frames,240 animated frames and48 implicit
LOD frames provide
scoped evidence, not full material-LOD/RTT/stencil/device/exporter qualification.
See [region detail construction](LOD.md#explicit-geometry-manager-region-lods).
Packed mesh diffuse/specular/colour-UV streams now use source-quantized normalized
RGBA8 native attributes, not raw unquantized Float32 colours. Native attribute
getters expose logical floating values; raw arrays expose bytes. C++/CPU and720
explicit-program WebGL frames qualify the scoped conversion; existing raw-array
oracles remain failing and new regression coverage is deferred. See
[MESH-XML-INVENTORY.md](MESH-XML-INVENTORY.md#packed-colour-streams).
Complete selected material pass streams now extend to planes, billboards and
decoded external/final batch drawables, sharing live draw state and facing without
duplicate native shadow casters/ray hits. Billboard tint/alpha is scoped across
RTT schemes; targeted diagnostics are described in [BILLBOARDS.md](BILLBOARDS.md).
This new development is not qualified by the historical coverage snapshot.
Stencil development now includes volume preparation, conservative finite
z-pass/z-fail selection, native framebuffer counting and NotEqual-zero RGB
modulation preserving alpha/depth. Fixed-function/raster settings and owned
resources restore on exit, but stencil contents intentionally change. These
unqualified primitives now have XML-selected frame routes. Queue/additive and
perspective infinite-closure development is assembled below, but full source
parity, orthographic infinity and XML/RTT attachment integration remain open.
The modulative controller now develops per-slot queue/priority phases, range-
bounded positional extrusion, once-per-frame hooks and queue-only variants with
preserved blend/deformation semantics. Source scale inflation/object-space finite
extrusion, base bounds, external caster wedges and squared-radius far cutoffs
are now implemented. Pass-hash/unsorted queues, plugin/batch/skeleton policies
and full controller/RTT/source equivalence still require qualification/work.
Explicit perspective homogeneous-infinite streams and raw far-depth closure are
implemented with native log-depth support. WebGL1 without fragment-depth writes
uses far-plane triangle splitting for standard-depth perspective and
orthographic stencil views. Orthographic homogeneous extrusion, multisample
precision and broader device output remain open.
See [stencil development](STENCIL-SHADOWS.md).
Additive development now prepares ambient/direct materials and reversible
light-intensity selection, including manual illumination-stage metadata and
explicit stage factories. Linear accumulation and incompatible native pass
policies are checked. Standard-profile converted fixed-function techniques now
compile source-order ambient/direct/decal phases with black depth seeding,
texture removal/cutout alpha retention and per-drawable/slot scheme peers. This
does not cover iterated GPU scripts, advanced texture combiners or all source
vertex-colour/device policies. Strict/inclusive alpha boundaries are distinct,
including threshold zero; strict alpha-to-coverage requires adaptation.
The combined frame controller now orchestrates illumination
queues in an owned HDR depth/stencil target and copies final colour with one
canvas tone/transfer conversion or linear RTT radiance copy. Destination depth/
stencil stay unchanged. This global output policy, source heuristic/device parity
and full XML/RTT parity remain unqualified or unfinished. XML techniques dispatch
through renderOgreScene; RTTs provision stencil attachments. Compatible WebGL2
packed depth targets support optional additive depth copying. Mirror clipping now
keeps surface planes while counting closed unclipped volumes in z-fail; reflected
screen draws use a neutral camera. Broader mirror qualification,
complete nested-frame parity and clone/JSON runtime rebuilding remain open.
Independent outputs expose source bindings before RTT scheme/visibility work,
then restore parent lights/materials, native pose/camera/draw matrices, explicit
uniform values and known instance/morph/bone inputs. Terrain caches and bounds
restore; instance refresh requests GPU upload without drawing. CPU diagnostics
do not qualify all GPU output, arbitrary buffers/custom uniform classes/callback mutations
or native-error recovery.
Plain nested uniform structs/arrays now restore descriptors, holes, aliases/cycles
and native math/typed bytes. Captured volume/illumination factories adapt non-XML
custom programs for XML frames/RTTs with explicit fresh ownership. Four targeted
WebGL diagnostics combine both techniques/projections with nested mirrored RTTs,
correct retained shadow/light/clipped pixels, restored state and GL error zero.
These do not replace the postponed regression/coverage qualification.
Scene-manager development now supports source category/exact-name selection,
operation-local synchronous factories and conservative live octree query
candidates for native spatial categories. Manager scenes are created once before
RTT/resource work after CPU preflight. The exact BSP manager loads decoded
world geometry through the terrain adapter, applies leaf visibility to
independent views and supports solid-brush queries. Populated spatial XML
and broader specialized manager behavior remain open.
[Scene manager contract](SCENE-MANAGERS.md)
Development follow-up (tests deferred): native material conversion now retains
all techniques and named schemes; XML RTT technique/pass bindings and scoped
scheme pass streams no longer rely solely on adapted technique libraries.
Alternative resources participate in ownership/rollback. This lot remains
unqualified, particularly for all lighting/shadow/program/device combinations;
see [render-texture development contract](RENDER-TEXTURES.md#material-programs-and-schemes).
The follow-up runtime integration now stages these surfaces through scoped
lighting/fog/custom uniforms and restores shadow material ownership/overlays.
This is additional unqualified implementation, not a new compatibility PASS.
Scene-level lights, OgreMax cameras and external holders now use the conversion
frame independently of nodes TRS; DotScene cameras retain nodes ownership.
Scene-reader light creation suppresses fallback; model/adapter creation does not.
Scene bone skip masks use null-node ownership. Seven CPU regressions and 864
imported/native WebGL pairs qualify these contracts, not every scene/runtime
combination. See [scene frames](SCENE-FRAMES.md).
The scene loading-policy batch exposes the sixteen historical loading bits with
operation-local selection before preflight/dependencies, nested model isolation,
library-only propagation and external callback/registry distinction. Source
default lighting uses creation eligibility followed by reserved-name/black-ambient and axis-specific
source frame. [Versioned alias vectors](FLAGS.md#alias-declarations) use the query count
from 2.6.3. Legacy alias vectors replace whole blocks, retain empty/duplicate
source records and publish both namespaces atomically; portable bit guards remain.
Eleven CPU regressions and 488 imported/488 native WebGL frames
qualify these cases, not unskipped spatial/stencil or complete exporter grammar.
See [loading policy](LOAD-OPTIONS.md).
Material/receiver selection now follows source RGB destination dependence and
first-pass depth/colour collection rules. Non-integrated texture receipt skips
transparent collections per object/slot; integrated shader receipt is unchanged.
Custom overlays accept blended solids and skip ineligible slots with owned
rollback/restoration. Ten CPU regressions and 432 imported/432 native WebGL
frames qualify these cases, not stencil or all transparent/multipass/queue/caster
semantics. See [shadow receiver partition](SHADOW-RECEIVERS.md).
The animation loading/lifecycle batch exposes library-only loading, propagates
its operation-local policy to models, distinguishes no-state collisions and
provides idempotent manual installation with pose-preserving disposal/reinstall.
Ten CPU regressions and 320 imported/320 native WebGL frames qualify loading,
errors/retry, resource isolation, snapshots and hook ownership. Other load
options, native action/event/fade/warp/clone/versioned parity remain open; see
[animation policy](ANIMATION-POLICY.md).
Node animation initial states now use source scene/model/host selection without
changing loaded TRS or eagerly evaluating states. Seven CPU regressions and
448 imported/448 independent native WebGL frames qualify reset, disabled edits,
weighted rotation/scale, rollback and initial/update phases. Existing expected
values are source-corrected, not excluded; see [initial states](NODE-INITIAL-STATE.md).
Scene/model animation libraries now replay source creation order, with scene-first
suppression and model-first scene duplicate-state errors. Seven CPU regressions
and 192 imported/192 native WebGL frames qualify ownership, retained rendering
and retry; initial states have the follow-up above, while broader lifecycle/options remain open. See
[animation libraries](ANIMATION-LIBRARY.md).
Model assembly now uses one outer prefix across nested references, including
empty names, and creates referenced root/child animations before host declarations.
Late namespaces reject model/host collisions. Seven CPU regressions and 192
imported/192 native WebGL frames qualify these cases; the library follow-up above
closes interleaving cases, not full-version parity. See [model names](MODEL-NAMES.md).
Scene movable names now use source named-owner fallback and cross-category
duplicate guards; typed bindings distinguish same-labelled nodes and movables.
RTT reference hiding selects direct peers without hiding child nodes. Six CPU
regressions and 32 imported/32 independent native WebGL frames qualify these
cases; special factory namespaces and controller
clone/JSON parity remain open. See [object names](OBJECT-NAMES.md).
Target/model/animation interactions now transplant root bindings, apply looks
before effective tracking and replace repeated trackers rather than accumulating
callbacks. Late errors restore owned orientations/bindings and animation pose/
clock/matrix state. Seven CPU regressions and 64 imported/64 independent native
WebGL frames qualify these cases; event/adapter/native-clone/all-version parity
remains open. See [target lifecycle](TARGET-LIFECYCLE.md).
Scene/root/node/target structure now shares CPU decoding before public resource
effects, including unit portability limits, flag/data spelling, explicit source
node-name collisions and active target input. Six structural regressions qualify
896 rejections/448 retries; 160 imported WebGL frames and 96 native controls
qualify rendered structure and live/recovered targets. This is scoped input and
case qualification, not whole-document or complete-version parity; see
[structural rules](SCENE-STRUCTURE.md).
Node animations now use source OgreMax omitted clock/name and empty-mode defaults,
repeated model vector carry/reset and parent-first versus scene XML order. Shared
CPU decoding precedes public scene resources; six CPU regressions, 160 imported
WebGL frames and 64 native controls qualify these cases. Unrelated input/resource/
controller/device/versioned boundaries remain open; see [node XML rules](ANIMATIONS.md#node-xml-description-stage).
Non-integrated additive and modulative XML receiver names can now use a
transparent ShaderMaterial adapter, with positive projected WebGL pixels;
native OGRE GPU-program conversion and unsupported receiver geometries remain open.
Camera and light offsets support the scaled default and the optional
[OGRE 1.7/1.8 transform](SCENE-FRAMES.md#camera-and-light-offsets). This
includes XML camera views, bone attachments and named shadow selection.
The table below is a feature-family summary, not an exhaustive XML inventory.
Its implemented column must not be read as a claim that every combination works.
Explicit non-generic `sceneManager` requests now diagnose (or fail strictly)
rather than silently substitute the generic graph; exterior/interior/named
factory and portal/octree compatibility remain release blockers.
The [mesh XML field inventory](MESH-XML-INVENTORY.md) records each pinned mesh
DTD element and attribute separately, including known differences from OGRE's reader.
The [skeleton XML field inventory](SKELETON-XML-INVENTORY.md) does the same for
the pinned skeleton DTD. The [DotScene field inventory](DOTSCENE-XML-INVENTORY.md)
records the pinned scene DTD; none of these ledgers is a global
format-completeness claim, and OgreMax extensions need separate qualification.

## References

Reviewed on 2026-09-11. The three schema snapshots in `reference/` are pinned to
OGRECave/ogre commit `5cccbeec824798629931cfd9184bde729610e30d`:

- [OGRE mesh XML schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogremeshxml.dtd)
- [OGRE skeleton XML schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogreskeletonxml.dtd)
- [OGRE DotScene schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/misc/dotscene.dtd)
- [XML mesh serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp): stream semantics and strip/fan index representation.
- [Animation track implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp): base translation subtraction, inverse base rotation and scale division.
- [DotScene loader implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp): scene elements and spotlight cone units.
- [Material scripts](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html): pass states, colours, blend factors, texture units.
- [DotScene overview](https://ogrecave.github.io/ogre/api/latest/dotscene_overview.html): scene/dependency separation and user properties.
- [Historical OgreMaxScene header](https://www.drivehq.com/folder/p4906403/1245194816.aspx): published author source mirrored on DriveHQ, used to identify OgreMax-specific features missing from the local DTDs. This 2008 header is not a versioned 2.6.1 specification.
- [OgreMaxScene reference reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx), [OgreMaxModel reader](https://www.drivehq.com/folder/p4906403/1245180364.aspx) and [OgreMaxUtilities](https://www.drivehq.com/folder/p4906403/1245180384.aspx), consulted 2026-09-12: model instances, visibility, attachment objects, sky fields and application data. Portions of this work provided by OgreMax (www.ogremax.com).
- [OGRE PrefabFactory](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePrefabFactory.cpp) and [SkyRenderer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkyRenderer.cpp): exact sky geometry and projected dome UV formulae.
- [BillboardSet reference](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_billboard_set.html): common/self axes and perpendicular versus camera-facing modes.

The historical OgreMax documentation URL returned HTTP 404. An archive lookup
timed out. Consequently the supplied OgreMax 2.6.1 PlayerMdl export is an integration
fixture, **not proof of compatibility with every OgreMax 2.6.1 export**.
Reference snapshots normalize trailing whitespace only; their schema content is unchanged.
The original `dtd/` files are retained for history; they are not authoritative validators.

## Conversion matrix

| Source feature | Implemented behavior | Qualification / remaining work |
| --- | --- | --- |
| Positions, normals, separate vertex streams | BufferGeometry attributes with count checks | Unit and browser rendering tests |
| Tangents, binormals, diffuse/specular vertex colours | `tangent_dimensions=3` ignores source `w` and derives Three.js parity from normal/binormal when available (otherwise +1); `tangent_dimensions=4` preserves source `w`; RGBA/custom attributes | Cross-stream positive/negative parity, width defaults/bounds and two shader pixels are tested; unlit OGRE passes add [secondary RGB](MESH-XML-INVENTORY.md#secondary-vertex-colour) after texturing. Custom shaders can read all four channels |
| Shared geometry | Source streams interpreted for each referencing submesh | Buffer copies currently remain; no global cache side effect |
| UV sets | Separate uv…uv7 attributes; 1–4 source components retained; `colour`, `colour_argb` and `colour_abgr` parse the OGRE RGBA string in `texcoord/@u` and expose quantized normalized RGBA; `half1`…`half4` reproduce OGRE half-float rounding/subnormal flush; `short1`…`short4` and `ubyte4` use quantized unnormalized signed-short/unsigned-byte GPU attributes; `u` is required, while the schema defaults omitted later components to zero | The OGRE profile accepts channels 0…7. [Volume sampling](RENDER-TEXTURES.md#mesh-uvw-and-volume-textures) uses UVW in WebGL2. StarMade retains channels 0…3. Four-component custom shader uses still need application tests |
| Index buffers | Finite nonnegative integer bounds; 32-bit switch by maximum index | Tests include the 65535 restart boundary |
| triangle_list, triangle_strip, triangle_fan | Native Mesh; strips/fans expanded with winding | CPU tests and actual static WebGL draw |
| line_list, line_strip, point_list | Native static and skinned line/point objects with posed raycasting | Real asynchronous scene/mesh/skeleton WebGL tests; [details](SKINNED-LINES.md) |
| Adjacency topologies | Source no-geometry-stage assembly into native lines/triangles; original neighbors/attributes/raw topology retained | [CPU/WebGL, LOD and batch evidence](PRIMITIVE-TOPOLOGIES.md). Pinned base line-adjacency faces are ignored after validation; nonempty triangle-adjacency faces lack an encoding and reject with E_FORMAT. Arbitrary external geometry programs remain adapter-owned |
| Submesh names and extremes | Named objects and source-like nearest-extreme transparent ordering, refreshed on imported Scene renders or with `updateOgreTransparency(root, camera)` for externally nested models | [Float32 ranking and view isolation](MESH-XML-INVENTORY.md#transparent-extrema-and-secondary-views) cover skinned motion, billboard sets, two-pass composition and camera reversal in Chromium and Firefox |
| Skeleton hierarchy | Sparse IDs, multiple roots, cycle/reference/name checks | Real multi-submesh skinning and isolated entity state |
| Bone assignments | Four largest positive influences retained and normalized; duplicates rejected | Matches OGRE rationalization; deterministic equal-weight ordering |
| Skeleton animations | Rest-relative position, quaternion and scale tracks | Mixer and CPU-deformation tests; PlayerMdl browser animation and [WebGL1 skeletal rendering](SKINNED-LINES.md#webgl1-skeletal-rendering) |
| Skeleton baseinfo and animationlinks | Base-pose sampling, numeric bone-ID linking, outer-link scale and name priority | Explicit average/cumulative evaluator; native AnimationMixer alone is not equivalent; [remaining work](SKELETON-BLENDING.md) |
| Pose / morph animations | Sparse offsets and absolute frames; position/normal attributes | CPU morph evaluation, pose baseinfo, invalid-target tests and [pose identity](MESH-XML-INVENTORY.md#pose-identity-and-animation-channels) in both mixers |
| LOD | Distance, pixel_count and screen_ratio_pixel_count; manual references and generated static/skinned/morph index lists | Base/generated levels share animation state; [pixel viewport contract](LOD.md) |
| Recursive nodes and entities | Multiple entities per node; per-entity overrides and shadows | Repeated URL text cached; animated state remains independent |
| Coordinate conventions | Source-preserving default; optional Y-up metre conversion. Missing or zero OgreMax `unitsPerMeter` remains source value zero and converts with neutral scale one | Parent transform avoids rewriting skeleton/geometry data; CPU metadata/transform/fog and zero-unit WebGL pixels are tested |
| XML rotations | OgreMax quaternion (`qx`), axis-angle (`axisX`) and six ordered Euler forms (`angleX`, radians); DotScene `qw`/`x,y,z,w` variants and default degree-based XYZ Euler. A supplied `sceneDialect` reaches nested nodes, cameras, lights, billboards and external holders | Six-order CPU comparisons, malformed-order/orphan-component cases, nested scene assertions and a WebGL `zxy` plane pixel test. OgreMax's lax malformed `order` strings are rejected deliberately; OGRE's process-global angle-unit override for DotScene is not modeled |
| Bone attachments | Named transform anchors, nested entities, cameras, lights, planes, billboards and particle holders | Dependency failures, inherited bone motion and resource ownership tested; non-XML particle templates use adapters |
| XML models and instances | model roots, modelName references and modelInstance nodes | Independent graphs and UUID-retargeted clips; template initial TRS ignored for instances as in reference reader |
| Background and ambient | Scene.background and AmbientLight | Nested Scene backgrounds must be copied to the rendering Scene |
| Cameras | Dialect defaults, environment cameras, directions, perspective infinity, OGRE orthographic far-zero approximation and scale-free view under scaled XML parents | Numeric tests cover both projections/clones and sheared-parent look/track targets; orthographic and target-aim WebGL pixels verify parent scale changes and moving targets. Cross-controller combinations and nested views remain; [details](CAMERAS.md) |
| Lights | Imported point/spot distance and cone falloff plus separate XML diffuse/specular colour activated after assembly; explicit Three.js mode and reversible variants | Point/spot/directional specular pixels qualified on Phong/Standard, including shadows, black default and zero-filled sparse colour elements. Both reader `quadric` and DTD `quadratic` attenuation spellings are accepted; unknown light fields receive diagnostics or strict errors. Rect-area lights, dynamic graph changes and arbitrary material/shadow combinations remain; [contract](LIGHTING.md) |
| Shadows | Additive textures; initial colored/faded modulative shaders and explicitly adapted projected receiver programs; integrated additive/modulative native depth maps without an automatic receiver pass; texture budgets, self-shadow policy, default directional and source 120-degree point uniform projections and directional/spot/point `uniformfocused`, directional/spot/point `lispsm` and directional/spot/point `planeoptimal` projections | Integrated Phong and Basic receiver pixels prove shader-owned sampling versus no automatic modulation. OGRE integrated caster colour/custom shader behavior is not equivalent. Static directional/spot focused, LiSPSM and plane-optimal paths have matrix and WebGL pixel tests; directional/spot XML LiSPSM now uses raw parent-derived normals with magnitude/clone/dialect/error-preservation CPU assertions and unchanged nonunit-normal WebGL pixels; Public XML point plane-optimal now has moving-caster/mixed-native-light pixels, atlas-limit restoration and material allocation rollback tests. Source point uniform now has camera/clip/unit/ownership assertions and explicit/default/infinite-depth WebGL cases. Point uniformfocused now has body-fit, bounds/view/refit/lifecycle assertions and moving-caster/mixed-native-light WebGL pixels. Point LiSPSM has raw-normal alignment and public-loader clip/default/refit/rollback/restoration assertions plus four moving-caster WebGL cases. Directional shadow aiming/extrusion/plane-optimal direction now ignores inherited scale/local light rotation, with four public-loader matrix/error-preservation cases and four paired WebGL shadow cases; spot uniform/focused/LiSPSM now has source-parent-derived orientation with owned pose/projection hooks, CPU lifecycle/error/matrix assertions and three paired ShadowMaterial black/white WebGL mask cases. Spot source near/range/infinite clips now have hand-matrix, unit/boundary and public-loader finite/infinite/lifecycle assertions plus six finite/infinite ShadowMaterial WebGL mask cases. Nested XML point/spot positions now have hand-derived two-level rotation/nonuniform-scale and moved-parent CPU checks across all four setups plus eight paired WebGL mask cases against independent flattened scenes. Native illumination, arbitrary tie/precision, native/manual ancestry and broader spot clip/roll/position cases remain separate. Broader point LiSPSM combinations, stencil, full dynamic/visibility-bound equivalence and advanced materials remain incomplete; [current status](SHADOWS.md) |
| Fog | Exact linear, exp and exp2 shader equations with native Three.js fog uniforms | Pixel comparisons against numeric equations; source materials are not mutated |
| Planes | Indexed geometry, source raw-normal distance and movable coefficients, source +Z omitted upVector / explicit normalized skew basis, direct source-normal stream, 0…8 UV streams and normal/shadow flags | CPU exact 65536-vertex limit, overflow/rollback and skew-basis cases; eight scene/model WebGL pixels plus five default/basis CPU regressions and 336 UV pixels/84 draws. Omitted-parallel source-invalid normals retain a marked automatic-frame extension, not parity. Movable-plane/RTT lifecycle, versions and broader materials remain open; [contract](PLANES.md) |
| Billboards | Five modes, origins, vertex/UV rotation, alpha, rectangles, accurate facing, aggregate/individual culling and per-camera sorting. OgreMax repeated setters retain final values, individual dimensions override together, zero pool size keeps 20 slots, and zero-area/mirrored rectangles follow the published reader. Imported Scenes refresh sorting/bounds; externally nested models use `updateOgreBillboards`. | CPU limits/dialect/malformed-input cases and ten scene/model WebGL pixels qualify the new source rules; existing camera-reversal, culling and transparent-overlap checks remain. The [field ledger](BILLBOARDS.md) distinguishes source rules from loader extensions. OGRE single-renderable cross-object ordering, arbitrary shader/material colour and broader attachment/shadow combinations remain unqualified. |
| SkyBox/SkyDome/SkyPlane | Camera-relative box, five projected dome faces and bowed plane. OgreMax 2.x enables each family independently and supports scene node animations. Versionless legacy scenes without sky animations select the final sky directive. | WebGL checks include rotation, scale, layered skies and XML render textures. Cube programs use the existing material adapter. [Sky node animations](ENVIRONMENT.md#sky-node-animations) |
| Node animations and targets | Linear/spline TRS tracks, nlerp/slerp/SQUAD rotations, XML states, source-matched look-position precedence, scale-free parent/local node aim and roll-preserving shortest arcs, source-world node offsets and [versioned camera tracking](CAMERAS.md#tracking-and-coordinate-conversion), and source-weighted multi-action TRS composition from initial pose | [Dialect defaults and lifecycle](ANIMATIONS.md); numeric target-rotation and camera-target WebGL pixel tests; parent-scaling, post-install cloning and cross-controller lifecycle remain |
| Node visibility | OgreMax `visibility` controls attached movables locally or recursively, without hiding the Three.js parent group; `true`/`false` fall back to source default. `node/@visible` has no visibility effect in the published reader | CPU hierarchy and five red/green WebGL pixel cases cover default, local hidden, tree hidden and tree visible; model-instance/attachment combinations remain |
| User data | Typed scene/node/movable properties, raw text, references, notes and source custom parameter vectors (legacy parameter alias). Explicit ShaderMaterial uniform-to-ID mappings apply per renderable, billboard set and live vector replacement. Mapped records are isolated in variants; unmapped uniforms remain live. Static/instanced entity groups retain separate native draws for mapped libraries, including extra passes and alternate schemes, preserving member scope instead of inventing instance attributes. Binding validates the entire graph before new callbacks and protects source liveness | Existing parameter/batch tests38/38 and64 independently controlled Chromium grouped-entity frames pass; see [adapter evidence](ADAPTERS.md#custom-uniforms-and-xml-entity-grouping--development-evidence). Source-version, arbitrary program, RTT/clone/nested callback and device qualification remain open; coverage deferred |
| Material syntax | Brace-aware AST, quotes, line/block comments, EOF validation | Inheritance/imports/variables are not implemented |
| OGRE mesh and skeleton binaries | Optional binary-to-XML adapters for direct and nested loads, LODs and linked skeletons | [Request contract and Node example](ADAPTERS.md#binary-mesh-and-skeleton-conversion). External decoder required |
| External conversion policy | native/adapter/auto modes and tracked binary/text/texture helpers; repeated `resourceLocations` blocks are mounted in source order with unknown-field diagnostics or strict errors | Application adapters cover non-XML resources; public mesh-resolution and malformed-field tests qualify the repeated-location path; see [contract](ADAPTERS.md) |
| Terrain and particles | XML terrain-group placement on the X/-Z grid, source-unit conversion and validated page slots; XML composite material threshold with loader-owned default sphere-distance/bias/equality selection; signed/zero XML pixel-error selects decoded LOD geometry from physical viewport/FOV/bias; decoded morph streams bind owned material variants with projected-Y movement and exact-threshold controls; adapted particles now apply XML receiver/mask/query/queue flags and shared rendering distance to returned drawables; non-XML payloads use adapters | Terrain wider morph shader/seams/streaming, numeric precision, custom composite strategies/clone/shadow/runtime combinations and dynamic particle bounds remain to qualify; binary/particle decoding via adapters is the approved boundary; [terrain](TERRAIN.md), [adapter contract](ADAPTERS.md) |
| Material techniques/passes | First technique; extra passes drawn as child objects | Technique selection diagnostics; arbitrary OGRE multipass ordering is not reproduced |
| Material colours/states | Diffuse alpha, RGB[A]+shininess, emissive, ordinary and separate RGB/alpha blend factors/equations, depth/culling | Named presets and explicit factor pairs, directive replacement order, malformed arities and an alpha-equation WebGL pixel are tested. Other OGRE pass states and arbitrary programs remain unsupported or unqualified; unsupported directives produce diagnostics or strict errors |
| Texture units | 2D maps, channels, wrapping, OGRE default bilinear and all named/three-option min/mag/mip filtering modes, scroll/scale/rotation | All 27 independent filter combinations and malformed tokens have CPU tests; nearest versus linear magnification has WebGL pixel proof. [Ordered mesh layers](RENDER-TEXTURES.md#ordered-texture-units) combine RGB and alpha with UV, projective, XML cube and WebGL2 volume inputs. [Shared XML captures](RENDER-TEXTURES.md#independent-sampling-of-a-shared-capture) support independent point/linear filters and planar or volume borders. Animated images, external cubic or volume scripts, hardware pass splitting and arbitrary GPU programs need adaptation |
| StarMade profile | Explicit _nrm normal maps and emissive additive texture units | Enabled in the bundled example, not a universal OGRE inference |
| Externals | Material file references; non-material `item` descriptors parse transforms, application data and sphere/box/mesh bounding volumes, then require an explicit external-item adapter for their payload | XML fields and malformed inputs have CPU tests; arbitrary non-XML item types have no native converter, and descriptor bounds are not automatically Three.js culling bounds |
| Static/instanced geometry groups | Baked static geometry and native mesh instances; DotScene `static` references freeze world transforms and merge compatible same-material/flag/layout surfaces into one draw. Named `instanced` references use one XML mesh per manager and merge compatible submesh/material/flag members into shared native draws that track source nodes and visibility (instanced takes precedence). In [OGRE 1.7 mode](SCENE-QUERIES.md#ogre-17-batch-instances), each batch copy has its own origin, LOD, visibility and query identity. In default grid mode, explicit `instancedGeometry` members with compatible vertex/index formats and material/state now share one draw per cell: identical shapes use native instancing, while mixed shapes use one dynamic geometry rebuilt after source motion or visibility changes. Skin/morph instances retain animation through repeated native objects | CPU layout, count, region, movement, visibility and nested-distance tests; WebGL pixels/draw counts qualify both identical and mixed-shape members in one draw, including independent motion. Material/mesh LOD, shader-instancing performance, shadow and multipass combinations and full manager configuration remain unqualified |
| Render queues and masks | Queue/priority order, visibility layers, query masks and explicit renderAtDistance helper. XML entities share one static base-mesh radius/cutoff across submeshes; directly filtered morph/skin meshes use live bounds | Boundary, units, two-submesh near/far WebGL pixels/draw counts and attachment-isolation CPU tests; batch/LOD and nested/shadow-view distance behavior remain; [contract](FLAGS.md) |
| Render textures | 1D/2D/3D/cubic targets, explicit or application-selected views, detached or movable reflection planes, material-pass bindings, schemes and transactional updates | [Contract and device requirements](RENDER-TEXTURES.md). [Original SDK scene verification](RENDER-TEXTURES.md#ogremax-sdk-scene-verification). [Float32 stencil modulation on WebGL1 and WebGL2](PIXEL-FORMATS.md#float32-stencil-modulation). |
| Resource locations | FileSystem URL search, recursive catalogues, material discovery and raw archive mounts | [Storage contract](RESOURCE-LOCATIONS.md); HTTP recursion requires an index/provider, binary archives require an adapter |
| Separate user data | `.userdata.xml` reader, scene/model association, named material records and standalone parsing | [2.6.3 writer and reconstructed runtime checks](EXTERNAL-XML.md#separate-user-data-exports). Cross-version exported fixtures remain open. |
| BSP world geometry | Root terrain file and queue setters, adapter-backed world placement and replacement, packed leaf visibility and solid-brush queries | 2,310 source-oracle ray sequences and two browser engines with ordinary and stencil XML views. The binary resource uses the explicit adapter. [BSP contract](SCENE-MANAGERS.md#bsp-world-geometry) |
| Portals and octrees | Empty declarations follow the inspected reader behavior and are retained in source metadata | [Spatial source record](SCENE-MANAGERS.md#source-selection-and-runtime-factory-boundary). A populated OgreMax payload and its intended behavior remain unverified. |

## Error and resource policy

Generic movable querying now has an explicit public bridge for five query families
and XML masks, independent of triangle raycasting/layers/visibility. Ten CPU tests
and 320 WebGL frames qualify the documented source-bound cases and recovery;
specialized payload/batch/factory/spatial-manager policies remain open. See
[query contract](SCENE-QUERIES.md).

- `load()` rejects once and never invokes its success callback after failure.
- `load()` and `parseAsync()` wait for required texture promises. Late image errors
  have immediate rejection handlers; there is no unhandled nested load promise.
- `parse()` performs no network I/O. Its scene entities and texture data are unresolved.
- Callback exceptions are recorded as `E_CALLBACK`; they do not replace resource errors.
- Resource text is cached per operation. Loader paths, headers and credentials are
  forwarded without mutating the caller's configured path.
- Failure rollback disposes registered created resources, not supplied materials.
  Network requests already started are not aborted. Full partial-allocation rollback
  during every synchronous parser exception remains a future refinement.
- `strict = true` rejects reported unsupported elements/directives. This is not DTD
  validation: currently not every unknown attribute or nested element is checked.

## Test scope

`npm run coverage` measures every production JS file under `src/` and the facade,
with blocking per-file 100% line, statement, branch and function thresholds
(`--check-coverage --per-file`). There are no ignore pragmas
and no production-source exclusions. Tests exercise the actual modules and Three.js.

Boundary/error tests include decimal/exponent syntax, NaN/infinities, float32 overflow,
negative/fractional indices, index promotion, missing/mismatched streams, zero/four/five
bone influences, duplicate weights/names/IDs, skeleton and resource cycles, invalid
key times, base poses, unknown references, human misspellings of material switches,
alpha boundaries, texture scaling by zero, premature EOF, malformed XML, concurrent
loads, late failures, callback exceptions, disposal ownership, and 80 seeded geometry
mutation cases. Unsupported cases are asserted as errors, not counted as rendered support.

`npm run test:browser` uses real HTTP requests, DOMParser, image decoding and WebGL
in Chromium/SwiftShader. It renders the supplied PlayerMdl, plays an animation, checks
visible pixels and GL errors, and also renders a static XML mesh. Additional pixel
assertions cover fog modes, billboards, skies, render textures, terrain pages,
camera clipping, LOD, rendering distances, skinned lines/points and shadow modes.
These are targeted feature checks, not an exhaustive cross-product. Its screenshot is
`test-results/PlayerMdl.png`. This is a smoke test, not a visual equivalence comparison
against the OGRE renderer. Three.js 0.160.0 is the currently qualified version.

## Entity input staging

Ordinary entity descriptions and selected temporary geometry-manager members
now preflight before public scene targets, archives, material scripts and mesh
dependencies. Source selected/replaced attachment semantics, reduced temporary
flags, buffer/subentity vectors and application-data ownership remain distinct.
Seven CPU regressions and 144 WebGL frames qualify rejected human errors,
retained rendering and corrected borrowed-material reuse. This input-family
guarantee does not extend to unrelated XML families or resource/GPU/runtime
failures; see [the entity contract](ENTITIES.md).
