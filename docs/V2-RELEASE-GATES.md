# V2.0.0 release gates

## Mirror depth and shadow fitting

On 2026-12-12 temporary Node probes passed 2,702 assertions covering
off-centre lenses, raw nonunit planes, projection inverses, cascade corners,
camera reuse, invalid policy and singular eye placement. Chromium and Firefox
passed 384 WebGL1/2 checks across both policies, axial and tilted mirrors,
perspective and orthographic cameras, moving surfaces, depth pixels and
restoration. A custom shader sampled fragment depth without clipping chunks.

A separate WebGL2 scene passed 144 checks across those browsers for repeatable
nonblack captures, GL status and restored views in PSSM and both stencil
techniques. The receiver had casting disabled and the stencil shadow colour
was explicit. This exercise found an empty cascade whose far boundary
coincided with the mirror. The fitting guard retains that slot. Exact shadow
silhouettes, logarithmic fragment depth and permanent regressions remain
open for this option. See [mirror depth](RENDER-TEXTURES.md#mirror-depth).

## PSSM allocation and sampler layout

On 2026-12-12 temporary Node probes passed 51,224 checks of the allocation
loop, ordered visibility changes, capacity errors, async configuration
snapshots and invalid keys and values. The reference enumerated each
texture separately using the OGRE 1.8.1 iteration order.

| Browser scenario | Checks per browser and context |
| --- | ---: |
| Prefix projections, shadowed and uncovered pixels, both projection families, main and XML texture views | 438 |
| Directional depth at each partial or complete upper edge and 0.25 units on either side | 54 |
| Reassigned mixed-light allocations, per-view matrices and independent returned vectors, unload | 1,161 |
| Failed first and subsequent caster passes, retry, retained outer view and resize | 198 |

Chromium and Firefox ran each row on WebGL1 and WebGL2. A separate WebGL2
series passed 1,216 checks per browser with depth and mask publications,
five budgets and changing light visibility. The probes do not establish
all adapter shaders or oblique camera combinations. See [the budget contract](SHADOWS.md#per-light-shadow-texture-budgets).

## Source texture capabilities and attachment profiles

Temporary checks on 2026-12-12 compared OGRE 1.8.1 GLTexture, GLPixelFormat
and GLRenderTexture from the public tag with the source archive. Desktop
Mesa 25.2.8 compatibility GL provided attachment and clear-value probes.
Node completed 262,590 counted checks for initial sizes, shadow rounding,
invalid profiles, overflow, dialects and synchronous/asynchronous snapshots.

| Checks per browser on Chromium and Firefox | WebGL1 | WebGL2 |
| --- | ---: | ---: |
| Historical profile, sampler arrays, type rejection and rounded dimensions | 495 | 2,128 |
| Selected colour channels, retained frames and resize | 832 | 1,440 |
| Floating sampler reads including WebGL1 half-float images | 64 | — |
| Alpha blending, unavailable float blending and precision changes | 198 | 296 |

WebGL2 sampler checks cover all 38 accepted names and aliases across four
shapes. WebGL1 uses a 15-name subset and three shapes. Pixel checks use
15 selected names. WebGL1 half-float sampling uses a separate shader
because direct floating readback is device dependent. See [format limits](PIXEL-FORMATS.md#ogre-18-opengl-render-textures).
These development probes remain outside the permanent coverage report.

## Billboard visibility and texture shadows

Temporary checks on 2026-12-12 cover 3,543 capacity, distance, nested
visibility and restoration assertions, 32 sync/async scene and model cases
and eight replaced attachment cases. Models always use OgreMax semantics
even when the caller selects DotScene for scenes.

Chromium and Firefox each ran WebGL1 and WebGL2. Each browser/context
pair passed 504 caster checks plus 720 checks including custom receivers.
They exercise both pool modes, individual and grouped bounds, directional,
point and spot lights, both depth storage switches, main and XML texture
views, explicit caster failure, retry, and front/back transparent passes.
These checks inspect draw matrices, callback counts and WebGL errors.
They remain temporary evidence pending permanent regression coverage.
See [visibility and limits](BILLBOARDS.md#set-visibility-and-shadow-views).

## Device recovery

Temporary checks on 2026-12-12 used the browser's
[WEBGL_lose_context extension](https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_lose_context/restoreContext)
and the same loaded objects before and after restoration. The checks run
on Chromium and Firefox, with separate WebGL1 and WebGL2 contexts.

| Scenario | WebGL1 checks per browser | WebGL2 checks per browser |
| --- | ---: | ---: |
| Two restorations with two XML targets and indexed samplers, write masks and unload | 978 | 1,374 |
| Automatic shadow recovery, uniforms and three PSSM splits, managed teardown | 581 | 581 |
| Two recovery cycles with skinned cutout casters and borrowed texture cleanup | 117 | 117 |
| Empty atlas after caster removal with writes disabled and three clear depths | 108 | 108 |
| Retry after callback failure and suspended XML target updates | 264 | 264 |
| Lost-device calls, unloading before redraw, partial and full unload | 12 | 12 |
| Live volume target resize immediately after restoration | — | 12 |

The format checks use 36 names on WebGL1 across 1D, 2D and cube targets.
WebGL2 covers 38 names including packed unsigned output and adds volume
targets. WebGL1 A8 and BYTE_A use the previously documented RGBA alternative,
so clear alpha stays one when only red varies. The initial temporary probe
assumed WebGL2 alpha routing and failed 18 samples per WebGL1 browser. The
repeat checked the separate device contracts with the same XML.

The 72 shadow configurations per device combine directional, spot and
point lights, two projections, additive and modulative techniques, two
camera setups and three scalar formats. Each compares 225 red-channel
samples with and without a caster, in both the main view and an XML target,
before and after one restoration. A visible difference is required in both
views. Device recovery establishes repeatability within the same browser.
It does not establish parity with desktop OGRE or qualify other GPU drivers.

[Texture recovery](RENDER-TEXTURES.md#device-restoration) ·
[Shadow lifecycle](SHADOWS.md#atlas-clears-and-context-restoration) ·
[Disposal boundaries](RESOURCE-LIFECYCLE.md#restored-webgl-contexts)

## Maya circuits

Temporary strict loads of [two Maya exports](RESOURCE-LOCATIONS.md#shared-scripts-and-maya-exports)
on 2026-12-12 used 345 and 673 converted meshes, 11 and 17 material
names and the original scripts. Chromium and Firefox each passed 2,295
WebGL2 checks across both scenes. Checks included graph counts, image
availability and orientation settings, GL errors and colour diversity in
two 257 × 257 orthographic views per circuit. These checks do not establish
pixel equality with OGRE. Separate synthetic samples passed 20 checks per
browser per WebGL version including RGBA values, invalid operands and
blob image decoding. Nine additional checks per browser exercised mounted
TGA, TIFF and PNG files through the XML resource location adapter on WebGL2.
The third-party assets are external.

## Other development checks

On 2026-12-12 temporary [binary32 shadow](SHADOWS.md#source-depth-precision)
checks covered 1,540 CPU capability assertions and 38 source-name checks.
Chromium and Firefox each passed 48 scenes per WebGL version with uniform
or PSSM projections, all three light families, additive and modulative
shadows, two receiver slopes and two view projections. Self-reception
matched the unshadowed control at 225 pixels per main and XML texture view.
Each context also passed 98,364 checks including 98,304 atlas texels
compared with decoded packed depth at absolute error below 1.2e-7.
These checks include attachment rejection, two-light rollback and retry.
Another 96 checks per context verified native and conversion policies,
extension loss, mask storage and release. These checks are temporary.

On 2026-12-12 temporary [source visibility](RENDER-TEXTURES.md#source-visibility-policies)
probes passed 932 Node checks. Chromium and Firefox each passed 688 WebGL1
and 880 WebGL2 checks for overlapping lists, direct peers, manual updates,
failure recovery and RGBA8 or L8 publication. WebGL1 used the documented
BYTE_RGBA alternative. Each browser and API passed another 592 checks for
reparenting during draws, reference suppression and last-face rollback.
Model imports in both graph modes produced 328 frames, 1,640 matching
pixels and 432 cube face checks in each browser. These probes are outside
the permanent coverage report.

On 2026-12-12 temporary [submesh binding](MESH-XML-INVENTORY.md#submesh-texture-aliases)
probes passed 355 Node assertions for borrowed images, indexed records,
malformed slots and unload. Chromium and Firefox each passed 224 checks
per WebGL version with Canvas and typed images, reversed sampler indices,
native layers and XML captures. A second run with a conflicting alias on
the capture unit passed the same checks, including image request counts.
These development checks are outside the permanent coverage report.

On 2026-12-12 temporary [portal transfer](SCENE-MANAGERS.md#moving-portals)
checks covered 3,342 Node assertions and 1,280 checks per browser and WebGL
version in Chromium and Firefox. The probes exercised transferred homes
and destinations, antiportal occlusion, light selection, query traversal,
provider failures, nested selection and unload. Additional [DotScene octree
material](ADAPTERS.md#dotscene-octree-binary) probes covered 100 Node checks
and 648 checks per browser and WebGL version. These fixtures use application
topology and synthetic converter XML. Populated OgreMax spatial exports
remain unverified.

Temporary source-window probes on 2026-12-12 compared all 65,535 legal
shadow sizes across 12 capability and window combinations. Another 152
checks covered malformed settings, snapshots, effective sizes and device
limits. Chromium and Firefox each passed 1,680 WebGL1 and 2,310 WebGL2
packed or byte colour checks, including explicit overrides and resize.
Each browser also passed 378 allocation rejection, restoration and retry
checks and 664 depth comparisons across six contexts. The independent
stencil cubemap reference uses the OGRE far-zero depth row. The 192
shadow scenes across both browsers and APIs compared main and secondary
views for a 254-pixel request capped at 84 then reduced to 64.
[Source windows](PIXEL-FORMATS.md#source-render-windows)
[Shadow size](SHADOWS.md#source-shadow-texture-size)

On 2026-12-12 temporary [mesh alias](MESH-XML-INVENTORY.md#submesh-texture-aliases)
probes passed 160 checks per browser and WebGL version in Chromium and
Firefox. The probes compared Canvas and typed RGBA pixels for one or two
layers and passes, repeated aliases, distinct substitutions and defaults.
Node probes exercised both DTD revisions, duplicate precedence, generated
LOD, alternate schemes, missing images, shader uniforms, cyclic libraries
and borrowed resource disposal. Permanent coverage remains open.

The custom XML type loader resolves the three original OgreMax example files
through direct and in-memory public entry points. Node, Chromium and Firefox
agree on eight classes, three enums and their inherited fields. Maya and
3ds Max 2.6.3 writer traces agree on the separate runtime user-data structure.
[Custom types and companion evidence](EXTERNAL-XML.md#custom-user-data-type-definitions)

R16F reception evaluates its PCF taps on the receiver plane and accounts
for WebGL rasterization precision. Chromium and Firefox/Mesa checks cover
ordinary and cascaded directional, spot and projected point shadows in
main and XML render-texture views. WebGL1 point and PSSM uniform lookup
also has packed and RGBA8 luminance evidence.
[Sloped receivers and device paths](SHADOWS.md#r16f-filtering-on-sloped-receivers)

Separate OgreMax user data now has native XML decoding and source-identity
binding in scene, reused model and material loading. The original 2.6.3 writer
identifies the filename and record structure. Node and Chromium pass public
entry-point checks with reconstructed fixtures. Nonempty exports from the
other editions still require qualification. [Separate data](EXTERNAL-XML.md#separate-user-data-exports)

XML render textures now build shadow maps for their own viewport on the first
update, including when a screen draw is suspended. The viewport restores the
main shadow projection, textures, material variants and renderer state.
[Per-view texture shadows](SHADOWS.md#texture-shadows-in-xml-render-textures)

All three OgreMax sky types now share scene node animations. Development
verification passed 3,002 CPU checks, 384 exact nonempty Chromium frame
comparisons, including 192 XML render textures, and 32 more mixed-family
rendering controls. The OgreMax 2.0 change history
identifies the orientation transition and the period OGRE reader supplies
independent sky families.
[Sky animations](ENVIRONMENT.md#sky-node-animations)

Standalone and grouped terrains now use the source world frame and preserve
the documented Z-up behavior without inheriting the nodes-container TRS.
256 exact Chromium comparisons cover screen and XML render-texture output.
The external bound preflight also validates source Float32 range and sparse
face padding before adapters. [Terrain placement](TERRAIN.md#world-frame-and-legacy-orientation)
[External bounds](EXTERNAL-XML.md#external-bounds)

Firefox/Mesa exercised the native normalized 16-bit colour path through
1,184 independent WebGL comparisons across all four XML render-texture
types. This exposed and corrected a clear-colour defect affecting linear
RGB and alpha on offscreen framebuffers. The run covered blending, history,
resize and native RGB16 rejection with zero WebGL errors.
[Native normalized colour](PIXEL-FORMATS.md#native-normalized-16-bit-rendering)

Three additional public OgreMax 2.6.1 scene/mesh pairs revealed the
`submeshnames/submesh` alias spelling. Both naming forms now bind the
same geometry slot and keep context-specific validation. The 12 successful
assemblies retained material and axis/unit behavior.
[Submesh naming](MESH-XML-INVENTORY.md#submesh-naming-entries)

Skeleton `baseinfo` now resolves direct and transitive animation links
through OGRE handles. The development run passed 593 CPU assertions and
192 exact Chromium image comparisons with visible skinned geometry and a
bone attachment. Three public mesh/skeleton pairs passed strict and permissive
assembly. [Linked animation coverage](SKELETON-XML-INVENTORY.md#linked-base-animations)

Recovered 2010 reader contracts now have integrated external records, entity
blend policy and cylindrical/capsule bounds: 555 CPU checks/68 successful public parses and
1,920 exact GPU controls (1,776 nonempty) pass. Texture shadow storage now
publishes depth or luminance into scalar textures. PSSM draws and samples
all-family cascades with documented [allocation and qualification limits](SHADOWS.md#pssm-split-rendering-development-2026-10-07).
The December storage pass verified 120 WebGL combinations across light family,
technique, projection setup and XML defaults. WebGL1 conversion, mixed cascade
counts, normal and reflected XML render textures and GPU allocation recovery
also have targeted evidence. See [storage and reflection results](SHADOWS.md#texture-shadow-storage-development-2026-12-11).
Focused/LiSPSM tuning/defaults
and child-plane precedence are now integrated with 736 CPU checks/90 public
configurations and 864 exact nonempty GPU controls (432 public XML RTTs), plus
432 actual caster-removal shadow witnesses;
see the [current source inventory](XML-COVERAGE.md#source-boundary).
The vertex PSSM path passed 1,008 exact screen and XML render-texture comparisons
against Three.js single-map controls. These include 576 comparisons on both sides
of interior split boundaries with nonzero normal bias. Mixed scalar storage and
projection-mode transitions passed 78 additional checks.
[PSSM vertex projection](SHADOWS.md#pssm-vertex-projection-development-2026-12-11)

Five public 2.4.3–2.6.4 exports now pass strict deferred parsing without
diagnostics. The later light flags and zero-width spot cones have 594 rendered
frames of evidence. Manual LOD materials, orthographic window dimensions and
the render-texture background alias have independent native and XML RTT pixel
checks. [Later XML source boundary](XML-COVERAGE.md#source-boundary)

The original Mirror, DynamicEnvironmentMap and TextureShadows SDK scene XML
passes strict assembly with adapted dependencies. Chromium rendered the mirror
and all six cubemap faces, including a pixel check for the bound secondary
texture unit. The same run exercised detached scene-space planes, camera
fallbacks and nested LOD boundaries. [SDK results](RENDER-TEXTURES.md#ogremax-sdk-scene-verification)
The focused Chromium loading and frame suites also pass 2,704 pixel checks
with zero GL errors.
The broad browser diagnostic found seven assertions in skeleton sampling/blending
and directional or spot shadow pixels after correcting integer readback and
camera-parent scale. Explicit XML entity blend modes restored the original skeleton
assertions in an isolated Chromium replay of 288 frames and 72 blend samples.
The shadow projection lit control intersected the caster surface. Declaring
that surface as a non-receiver restored all 20 expected dark/lit sample pairs
with GL error zero. Independent caster-removal checks also restored lighting on
the centre of the shadow receiver.
The complete browser suite then passed with zero WebGL errors.

Six additional real files now retain all 141 indented application-data
payloads, verified across 24 public parses. This qualifies inline CDATA and
its selected application-facing fields. The historical DotSceneOctree DTD points to a
distinct .scene/.bin converter workflow. [User data](EXTERNAL-XML.md#separate-user-data-exports)
[Spatial source record](SCENE-MANAGERS.md#source-selection-and-runtime-factory-boundary)
The 707-test suite, JSDoc build and complete Chromium suite pass after the
shared XML parser update.

Scalar R16F casters and receivers now compare at the same binary16 precision.
Chromium verified 155 conversion samples, six repaired self-shadow pixels
and twelve retained projected shadows. The 72 cascaded configurations pass
144 exact screen/render-texture comparisons. Named animated, grouped and
adapted receiver fixtures retain their pixel and draw-count assertions with
resolvable depth separation. All five existing Chromium suites, all 707
unit tests and the JSDoc build pass with this change.
[Scalar storage](SHADOWS.md#texture-shadow-storage-development-2026-12-11)

The current existing suite passes 707/707 with zero skips after source-based
updates to expected values and fixtures. The 100% per-file line and branch
requirement remains open. The older counts below record historical replays.
[Suite reconciliation](XML-COVERAGE.md#existing-suite-follow-up)
Six genuine 2.6.x exports pass 24 deferred public parses/96 assertions, not
binary rendering or certification of every exporter extension.

Current cross-family development status is consolidated in
[XML-COVERAGE.md](XML-COVERAGE.md), including grouped corrections, all published
pixel enums, combined four-root assembly and remaining V2 blockers. The notes
below are chronological evidence, not an additional backlog of every historical
“unqualified” combination. The earlier XML consolidation replay was 677/707,
30 failures: baseline 27 plus the earlier rejection
of a zero-region placeholder and source integer storage replacing a packed-format
float assertion, and a catalogue configured after transaction creation. Five-family operation-entry configuration isolation
and dependency source-scope restoration pass the grouped development recipes;
see [the contract/evidence](RESOURCE-LIFECYCLE.md#configuration-isolation-across-all-document-families). The grouped
[pixel policy](PIXEL-FORMATS.md) is implemented, but native normalized-short GPU
evidence is unavailable. Final version/commit/push are not yet released.
Resource-free description validation now covers six movable families and nested
selected attachments without native allocations/controllers. The
[October discrepancy ledger](XML-COVERAGE.md#observed-existing-suite-discrepancies-not-a-global-waiver)
records the first failing assertions from that replay.

Development follow-up 2026-10-07: animated picking now evaluates current native
point/line/triangle and skeletal positions without stale rest/previous-pose
box/sphere rejection or double deformation. Independent clone values and literal
prototype-like morph names survive all drawable families. Transient CPU guards,
cleanup, grouped-material/UV/native-binding cases pass; 1,920 exact nonempty
WebGL frames (960 XML RTT), 240 animation witnesses and 6,300 independent picking
probes pass in the ten-topology/LOD/ordinary/static/instance fixture, with 240
native clones and 2,100 independent clone picking probes. The unchanged
suite remains 680/707 with 27 failures/no skips; formal regressions/coverage remain
deferred and complete spatial XML/device/controller/JSON/V2 gates remain open.
See [current picking scope](SKINNED-LINES.md#pointline-morph-picking-development--2026-10-07).

Development follow-up 2026-10-07: all ten mesh operations now have source-aware
assembly, including adjacency and generated LOD triples. Animated point/line
static snapshots no longer call a missing native method. 29,927+185 transient
CPU cases and2,184 exact WebGL comparisons pass (2,032 nonempty;1,092 public XML
RTT frames, GL0). Final unchanged suite680/707 retains27 failures/no skips.
JSDoc builds. Formal coverage remains deferred, and full exporter/spatial grammar,
external programs and final V2 are not qualified. See
[primitive source boundaries](PRIMITIVE-TOPOLOGIES.md).

Development follow-up 2026-10-07: all four texture-shadow setups now share
source camera eye/raw direction/output-unit clips, including focused volumes,
plane footprints, selection and fade. Directional focused/LiSPSM projections
survive native first allocation/reallocation with owned orthographic parameters.
18,136 transient CPU checks and834 exact nonempty WebGL controls pass;90 frames
use ordinary public XML RTT and84 baseline frames witness actual shadows.
Full suite remains680/707 with27 failures, no skips. Formal coverage, complete
versioned XML/spatial grammar, broader renderer/controllers and final V2 remain
open; see [shadow integration](SHADOWS.md#integrated-source-camera-frames-and-cold-allocation-development-2026-10-07).

Development follow-up 2026-10-07: source billboard RGBA8 shares mesh/colour-UV
packing and preserves each technique's material colour/opacity/blend state.
Supplied ShaderMaterial/RawShaderMaterial flags stay declared across coloured
base/extra/RTT passes. Final native buffers serialize pivot/UV/RGBA, not lost
procedural recipes.1,965 transient CPU checks and2,880 exact WebGL controls pass
(2,497 nonempty, GL0), including alpha blending/rejection and adapted programs.
Final unchanged full suite680/707 has27 failures/no skips; a further opacity
oracle and temporary-primitive disposal-count expectation need qualification.
No tests/gates changed. JSDoc builds; formal coverage, full exporter/spatial XML,
program/controller/device and final V2 release gates stay open. See
[source RGBA evidence](BILLBOARDS.md#source-rgba-streams-and-adapted-programs-development-2026-10-07).

Development follow-up 2026-10-07: all five billboard modes retain source raw
vector magnitudes, selective normalization, scale-independent camera frames,
negative-normal vertex spin, raw quaternion angle and Float32 vector/sort rules.
Camera-aware bounds cover group/individual culling; shared source eye access
serves sky/transparency/LOD/distance consumers.2,737 transient CPU checks and
1,440 exact ordinary/vertical/reflected XML RTT WebGL controls pass (1,308
nonempty, extra passes/alternate techniques, GL0). Full unchanged suite682/707
has25 failures, including two further preceding billboard-rule assertions;
no gate/assertion changed. JSDoc builds; formal coverage, material/program/
clone/device/versioned XML and final V2 gates remain open. See
[source billboard frames](BILLBOARDS.md#source-axes-camera-frames-and-vertex-spin-development-2026-10-07).

Development follow-up 2026-10-07: raw source skyBox/skyDome geometry, skewed dome
bases, raw offsets, general-inverse UV mapping and pre-I/O degenerate validation
are integrated. Scoped RTT material sharing fixes native opaque sorting across
the dome's faces while preserving nested/restored ownership.1,796 transient CPU
checks and384 exact nonempty ordinary/RTT native-control frames pass (GL0).
Final unchanged full suite remains684/707 with23 failures; JSDoc builds.
Formal coverage remains deferred; existing-suite, spatial XML grammar, broader
format/rendering and final release gates stay open. See
[raw sky construction](ENVIRONMENT.md#raw-sky-construction-and-scoped-techniques-development-2026-10-07).

Development follow-up 2026-10-07: integrated rotation decoding/source key
magnitudes, Euler matrix signs, quaternion interpolation/spline normalization
timing, general inverse/baseinfo and private source versus native unit-output
factories are implemented across scene/model/skeleton consumers.3,170 transient
CPU checks and4,032 exact nonempty native-control frames pass (GL0);256 prior
transform frames replay. Final unchanged full suite684/707 remains
nonconforming, including seven further source Float32 versus double-expectation
failures requiring qualification. No assertion/exclusion/gate changed. Broader
source/device/format and final formal coverage gates stay open. See
[integrated rotations](ANIMATIONS.md#integrated-source-rotations-development-2026-10-07).

Development follow-up 2026-10-07: source Float32 transform XYZ, present-scale
zero-component defaults, shared scene/model/root/key consumer decoding, staged
TRS publication and light/particle overflow preflight are integrated. DotScene
ordinary and skeleton defaults, and existing node-key rotation compatibility,
remain separate.74 transient CPU checks and288 exact nonempty Chromium/native
frames pass (GL0); regional LOD192 replay passes; full suite remains691/707 with
no changed assertions. Source rotation/composition/device/versioned format and
final coverage gates stay open. See [source transform rules](SCENE-STRUCTURE.md#source-transform-vectors-and-present-scale-defaults-development-2026-10-07).

Development follow-up 2026-10-07: pixel LOD reference-camera/near-coincident
semantics, private physical viewport scopes in public ordinary/RTT/stencil
frames, dense finite threshold guards and nested mesh/region/attachment/terrain
restoration are integrated. 52 transient CPU checks and896 exact nonempty WebGL
frames pass (GL0), with64 regional CPU checks replayed. Full suite691/707 remains
nonconforming; new formal coverage, versioned full XML inventory and remaining
runtime/source/release gates stay open. See [scoped LOD views](LOD.md#scoped-physical-views-and-nested-selection-development-2026-10-07).

Development follow-up 2026-10-07: sky families now carry depth/near/camera effects
through selected passes and scoped RTT schemes. Source queues5/90, native
late-opaque partition bridging, cube directions, raw plane offsets, source vertex
caps, finite placement and local failure cleanup are integrated. 35 transient CPU
checks and144 exact nonempty Chromium frames pass (ordinary, public XML RTT and
complete-frame stencil; GL0). Current full suite691/707 includes15 preceding
failures plus the unchanged legacy sky renderOrder1000000 oracle instead of
source90*65536. No new formal tests or exclusions; full format/shader/device/clone
qualification and final coverage remain open. See
[sky qualification](ENVIRONMENT.md#integrated-sky-families-and-source-queues-development-2026-10-07).

The private package is at **2.0.0-alpha.9**. The stable release gates remain open.
This document records blockers, not permission to reduce the requested scope.
No format-completeness percentage is currently justified.

Explicit static/instanced managers now build camera-selected regional mesh LODs
with source ordinal maxima, strategy checks, last-detail repetition and manual
highest-detail policy. Original animated state remains shared; implicit entity
consolidation retains resource LOD boundaries.64 transient CPU checks,192 exact
XML/native selection frames,240 animated direction/pass/shadow frames (GL0) and
48 implicit LOD frames and34/34 existing batch/distance/pixel regressions pass. Region material LOD,
broader precision/bounds-box/RTT/stencil/device/exporter combinations and final
formal coverage remain open. See [region LODs](LOD.md#explicit-geometry-manager-region-lods).

Explicit-instance regions now prepare native and mixed-shape buckets together,
preserve published state on late failure, observe geometry dirty versions and
release replaced/detached owned allocations once. Sixteen transient CPU checks,
48 exact nonempty XML/native GPU frames (GL0) and31/31 existing batching tests
pass. Full replay remains692/707 with15 unresolved/unqualified failures. This
does not close dynamic rebucketing, multi-region transactions, broader source/
directional/RTT/device/exporter qualification or deferred formal coverage. See
[atomic instance regions](RESOURCE-LIFECYCLE.md#atomic-explicit-instance-regions).

In-flight text/binary/image observations now reject immediately on operation
disposal, including never-completing transports and microtask publication races;
texture barrier identities remain observable. Native requests are not claimed
aborted. Rectangular variants now drain once through throwing cleanup paths;
disabled Group shadows can remove their route without a Scene-only guard.
Thirteen transient CPU checks and72 exact nonempty XML/native lighting frames
pass (GL0). Full existing replay improves from689/707 to692/707 without assertion
changes;15 failures still require resolution/qualification. Targeted existing
resource/rectangle/shadow/adapter tests69/72. Final formal coverage and broader
controller/transport/RTT/device/source/clone qualification remain open. See
[request cancellation and teardown](RESOURCE-LIFECYCLE.md#request-cancellation-and-lighting-teardown).

Static directional snapshots now use the source inverse-scale/rotation rule
for normals, tangents and explicit binormals, retaining handedness. Finite
planning and all-attempt cleanup cover explicit builders and static consolidation.
Fourteen transient CPU checks and32 exact nonempty public XML shader controls
pass, GL0; targeted existing regressions48/48. The full existing CPU replay is
689/707 with18 unresolved/unqualified failures; no global PASS or final coverage
is claimed. New formal tests remain deferred. Animated binormals, dynamic
instancing, custom programs, RTT/device/exporter and source precision still need
development/qualification. See
[static directions](MESH-XML-INVENTORY.md#static-geometry-directional-transforms).

Transparent cross-object composition now groups billboard sets by owner depth
and submits their quads pass-major without set interleaving. Additional drawable
passes share primary extrema/depth and source queue/priority. The direct scene
and application-enclosing billboard helper retain final ranks after geometry/
flag preparation. Twelve transient CPU checks and128 exact nonempty native
WebGL frames pass (GL0); existing targeted regressions52/53 retain one unchanged
material diagnostic-count failure. Native draws remain separate, and RTT/custom
program/device/exporter qualification and new formal coverage remain open.
Expanded replay with loader tests is103/106, retaining the material diagnostic
failure plus two known texture/disposal failures. See
[transparent set streams](BILLBOARDS.md#cross-object-transparent-ordering-development-new-tests-deferred).

Animated batches now preserve source pose visibility through attached stand-ins
and share original skin binding across independent placements, generated LODs
and extra passes. Direction snapshots bake skeletal tangents with normals and
retain handedness. Twenty-four transient CPU edge checks,240 public XML live
batch controls and96 frozen normal-map/shadow controls pass exactly (GL0);
prior880 normal controls still pass. The selected existing batch/skinned-drawable/
skeleton-blend/loader replay is88/90 with two unchanged loader failures. This
closes the observed integration defects, not full batch/device/exporter parity
or the deferred formal tests/100% coverage gate. See
[animated batch integration](SKELETON-BLENDING.md#animated-batch-views-and-directional-snapshots).

The optional exported OgreMeshAnimationMixer now joins private XML bone/vertex
composition to native action clocks/fades/warps and manual-LOD family planning;
OgreSkeletonAnimationMixer retains its skeletal constructor contract.
Failed evaluation/seeks restore clocks, poses and native transition pools/events;
successful listener failures retain committed clock/pose. Late CPU teardown
registration does not reopen sealed GPU allocation. Twenty-one transient CPU groups
and192 independent analytic native GPU controls pass (GL0); selected existing
regressions remain77/79 with two unchanged loader failures. Vertex follow-up adds
source unnormalized pose accumulation, last-enabled nonempty morph selection
independent of weight, own resource durations and atomic bone/vertex-family
publication. Sixty-six transient CPU checks and640 additional whole-frame native
controls pass across four drawable topologies, both projections, skeleton/no
skeleton, generated LODs and additional passes (GL0). Source software pose-normal
finalization now has the follow-up below. Bone masks/manual bones,
clone/source/device completeness and final
formal coverage remain open. The expanded existing subset is100/105, with two
packed-colour storage oracles, the default-zero animation-length oracle and two
loader failures; no oracle/gate was changed. See
[SKELETON-BLENDING.md](SKELETON-BLENDING.md#source-aware-threejs-action-mixer).

Pose normal finalization now accumulates private sparse absolute normals,
supplements by vector length and normalizes before skinning. Owned live vec4
streams remain inactive for ordinary native mixing until source update, share
original generated LOD/pass state, and join family rollback/GPU dirty restoration.
Material preparation covers primary/extra passes and schemes without borrowed
mutation; static/instance snapshots bake normal deformation with positions and
deactivate stale shader overrides. Sixty transient CPU checks and880 exact
whole-frame native GPU controls pass, including ordinary native mixing and posed
geometry snapshots (GL0). Prior640 vertex position controls still pass; existing
batch/skinned-line/point regressions33/33. Expanded existing mesh/material/RTT/
loader subset124/132 retains eight failures and unchanged oracles/gates. This
does not certify arbitrary GPU programs, full source/device/clone/RTT/tangent
combinations or final formal coverage. See
[normal integration and remaining limits](SKELETON-BLENDING.md#pose-normals-shader-families-and-baked-snapshots).

Drawable material families now share native preparation across normal loading,
all additional passes and RTT schemes: vertex colours and skinned-point programs
follow the actual drawable, not its ancestor. Dense grouped slots, repeated
bindings, private shader lineage and owned/borrowed resource boundaries survive
selection/restoration. Nineteen transient CPU checks,80 whole-frame independent
native scheme controls,80 public XML RTT controls and the192 animated-drawable
replay pass (GL0). Selected
existing regressions remain128/133, with the five pre-existing RTT/material/loader
failures unchanged. Formal regressions/coverage are deferred, not waived; this
does not close whole-format/program/device/clone qualification. See
[RENDER-TEXTURES.md](RENDER-TEXTURES.md#drawable-material-preparation-across-techniques).

Scoped XML rendering now reapplies custom parameter mappings at the final native
buffer boundary after material hooks. Eight reproduced nested-render failures
are fixed;32 controlled whole-frame Chromium cases pass with both dialects/
projections, base/extra passes, same/distinct renderers and caught child errors,
GL0, with explicit nested-count/nonempty-reference checks. Synchronous parse now
installs available material passes and honors supplied named mesh materials;
six scene/model/mesh library cases issue zero FileLoader requests. CPU final-
boundary atomic/return/unmapped checks pass. Unscoped native clients and full
source/device/clone qualification remain open; see
[ADAPTERS.md](ADAPTERS.md#final-gpu-binding-and-synchronous-material-passes).

XML entity grouping now retains renderable-local custom uniforms across static
and instanced draws, including additional/alternate technique programs. Mapped
libraries keep separate native draws rather than losing per-entity vectors in
one uniform. Whole-graph binding validation precedes new hooks, sparse/empty
slots reject, copied hooks rebind by owner, and active/disposed ownership is
guarded through application callbacks.14 CPU and separate lifecycle diagnostics,
64 whole-frame Chromium independent native controls and existing38/38 parameter/
batch tests pass, GL0. With material-parser tests the replay is44/45 with an
unchanged old diagnostic-count failure. New tests/coverage and complete program/
device/RTT/clone qualification remain open; see
[ADAPTERS.md](ADAPTERS.md#custom-uniforms-and-xml-entity-grouping--development-evidence).

Weighted drawable replacement now retains native state, live morph arrays,
children, hooks and shadow materials; point material arrays and vertex-coloured
additional passes work across slots. Private point shader lineage prevents public
metadata from skipping skinning. Construction failures preserve source graph and
influences and drain fresh variants.18 CPU diagnostics and192 whole-frame Chromium
native-control comparisons pass across four topologies, grouped/single slots,
extra passes, projections and combined morph/skin rest/motion/recovery, GL0.
Existing selected replay is51/52 with its unchanged source-Float32 versus double
angle expectation. Full clone/JSON/source/device qualification remains open;
see [SKINNED-LINES.md](SKINNED-LINES.md#integrated-drawable-and-material-binding).

Mesh colour conversion now shares source-quantized normalized RGBA8 across
diffuse/specular and colour-typed UVs, with decimal/range validation and source
Float32 multiplication/truncation.768 C++ threshold/neighbour cases,600 malformed
public no-dependency/single-cleanup operations and clone/JSON/four-buffer/eight-UV/
static/instance CPU checks pass.720 exact-RGBA Chromium controls cover ten colour
attributes, shared/dedicated geometry, generated LOD, GPU skinning and both
projections, GL0. Existing geometry/empty/batch replay is59/61 with unchanged raw-
Float32 colour assertions, not a release PASS. New tests/coverage, legacy/backend
declarations and complete program/shadow/device/source qualification remain open;
see [MESH-XML-INVENTORY.md](MESH-XML-INVENTORY.md#packed-colour-streams).

Spatial manager/query integration now retains named OctreeSceneManager's source
sphere/AABB final predicate, including a custom broad-phase factory. Ray face
tests match source's two-coordinate check, fixing moved flat-surface misses with
no epsilon. Public query/bound scopes protect original runtime ownership, shape
snapshots isolate callbacks, and sparse selector/type arrays reject. CPU6,720
operations and210 exact-RGBA Chromium native-control frames pass across seven
manager requests, both dialects/projections, five query families, bit31/hidden
movables and rest/motion/recovery; malformed/async/nested/unload cases also pass.
Existing query/shadow-bound tests pass14/14. These are development diagnostics,
not full manager/plugin/spatial XML support. The published portal/octree readers
remain unfinished and exporter grammar is still unestablished, not waived. New
regressions/coverage remain deferred; see [SCENE-MANAGERS.md](SCENE-MANAGERS.md#integrated-development-evidence).

Resource helper sealing now preserves published allocations when a saved adapter
repeats own() after completion. Native target colour/depth and skeleton bone
textures transfer atomically with their owner, including foreign-resource checks
before release; borrowed attachments require borrowing their native parent.
CPU public-adapter/cross-operation/late/throwing/idempotence diagnostics and six
Chromium skin+RTT sampling load/unload frames pass, GL0, native textures4->1.
Retroactive borrowing, attachment resurrection and fresh late parent aliases
reject without destroying published allocations. Existing adapter/RTT/terrain
replay remains55/58; its three unchanged failures are recorded in the lifecycle doc.
This closes reproduced premature/cross-operation destructor defects, not full
streaming/clone/JSON/late-application-replacement qualification. New regressions
and coverage remain deferred; see [RESOURCE-LIFECYCLE.md](RESOURCE-LIFECYCLE.md#non-destructive-sealed-helpers-and-native-attachments).

Animated caster/state integration now qualifies real point-light shadows across
generated/manual LODs, both stencil techniques/projections and nested error
recovery: 144 Chromium frames match independent projected-caster/native-lighting
controls, GL0. Same-name vertex/skeleton animations publish one action with
skeletal duration and separately resolved vertex resource time; repeated manual
assembly/clones do not double-wrap that time. Public volume preparation guards
live operation sampling and rejects disposed source graphs while independently
owned snapshots survive source unload. CPU lifecycle/clock checks and selected
existing tests pass15/15; loader replay remains51/53 with unchanged texture
completion/closed-transaction failures. New regressions/coverage are deferred,
and full weighted/clone/JSON/light/topology/device qualification remains open;
see [LOD.md](LOD.md#shared-animation-states-and-animated-shadow-casters).

Grouped mesh LOD frame integration now restores suspended ancestor indices,
level visibility and private attachment suppression across nested native/
dispatcher and stencil preparation scopes. Both stencil techniques now select
current-camera LODs before queue/caster plans; late numeric failures restore
tracked selections while autoUpdate/layer ownership remains intact. This fixes a
reproduced stale-plan disappearance even without nesting. CPU recovery and
248 Chromium manual/generated, projection, missing-bone, child-error frames pass,
including independent renderer contexts sharing the suspended XML graph;
fixtures without casting lights do not qualify full shadow-volume parity.
Unchanged clipping/distance/pixel replays pass9/9 after renderer passthrough
preservation for non-graph discovery. New tests/coverage and full source/clone/
device/controller qualification remain open; see
[LOD.md](LOD.md#nested-views-and-stencil-preparation).

Manual LOD development now combines native main-action tracks and explicit
source-helper pose planning across independent alternate skeletons. Source
subset-name compatibility and wrong XML resource types reject; alternate own
durations resolve copied clocks. Late numeric failures plan before all poses.
Camera selection suppresses main-bone attachments missing in the alternate,
restores owned visibility on return/unload and rejects stale owned updates.
CPU clock/name/retry/late-overflow/visibility/unload checks and 64 Chromium
present/missing-bone native/source near/far motion/rest frames match independent
controls with GL0. Existing blend/distance/pixel tests pass7/7; loader stays51/53.
New tests/coverage, full source weighted/precision/native clone/nested frame/
device qualification remain open; see [LOD.md](LOD.md#manual-animation-and-attachment-integration).

Integrated sync/async mesh LOD assembly now stages all selected levels before
dependencies and creates synchronous generated levels with explicit deferred
manual references. Generated skin/morph/pass views preserve original deformation,
index width and one bone forest. Original entity attachments remain outside
hidden draw levels; alternate manual bones cannot steal their identity. Explicit
zero-face lists follow source non-indexed drawing; omitted lists retain a stated
safe extension. CPU malformed/no-I/O/multipass/ownership diagnostics and 24
Chromium indexed/zero-face near/far rest/motion/recovery frames match native
controls with GL0. Existing loader tests are51/53, retaining texture callback
identity and closed-transaction allocation failures. No oracles changed. Manual
state/attachment integration is described above; native clones and complete
qualification remain open; see [LOD.md](LOD.md#integrated-mesh-resource-assembly).

Mesh/skeleton source-default development now accepts empty animation names and
omitted lengths, skeleton empty bone names/lookup keys and omitted key times.
Skeletal TRS/link scales round to default source Float32; ignored transform and
all selected link errors reject before linked I/O. Whole-mesh influence mapping
validates before skeletal graph/buffer changes. Eight Chromium named/unnamed
zero-duration pose/skinning cases match native controls and recover, GL0. Existing
geometry/blend tests pass29/29, skeleton/shared-animation replay is16/17: a
double-angle precision assertion remains unchanged and failing. Source defaults
are not DTD order/cardinality or complete precision/device/format qualification;
see [SKELETON-XML-INVENTORY.md](SKELETON-XML-INVENTORY.md).

Whole-operation unload development now links successful XML/material results to
their private ownership ledgers. Runtime teardown precedes resource drain: owned
animations, target/query/scheme/frame registrations, hooks, terrain, RTT/depth
captures and lighting variants detach; lazy native shadow maps and tracked
resources survive detachment from the graph but not operation unload. Borrowed
inputs and later caller replacements survive. Original result identity is required;
active loader runtime scopes reject unload, stale helpers reject after disposal,
and all cleanup attempts run despite errors. CPU/Chromium unload/reload diagnostics
and existing terrain/multipass controls pass. Automated coverage, native clone/
skinned rehydration, streaming, custom manager/adapter lifetime and full source/
device qualification remain open; see [RESOURCE-LIFECYCLE.md](RESOURCE-LIFECYCLE.md).
The five-file existing-test replay is not green (six contract assertions); no
oracles/exclusions were changed. Its failures are recorded in the lifecycle doc.

Shared native-render recovery now covers dispatched XML scenes, RTT captures and
depth publication through their common clipping scope. r160 invokes Scene's
before hook **before** pushing its private stacks; those failures propagate
immediately. Object/material/shadow callback and buffer/clear errors are deferred
until the native render completes its normal cleanup, preserving the first thrown
value, including undefined/null. After hooks still run. Nested frames are isolated;
method and callback descriptors return without undoing foreign replacements.
Targeted CPU descriptor/cleanup diagnostics and Chromium callbacks/compiler/
draw/clear/manual-shadow failure-retry diagnostics pass, with render-list depth
zero on subsequent top-level renders and GL0. This does not recover arbitrary
native collection/sort/resolve/cleanup exceptions, context loss, saved native calls
or asynchronous callbacks, and does not roll back pixels/uploads/application side
effects. Automated tests/coverage and complete source/device qualification remain
open; see [RENDER-TEXTURES.md](RENDER-TEXTURES.md#synchronous-native-render-errors).

Grouped terrain runtime development now combines XML geometry LOD, composite
techniques and morph programs in one CPU rollback transaction. Later rejection
restores visibility/material/uniform/cache state and releases fresh failed-frame
variants; initial errors survive secondary E_RESTORE diagnostics. Controller
teardown removes registrations, attempts all owned variants and restores only
still-owned slots, preserving decoded resources and later application edits.
Unused composite GPU resources now follow operation ownership. Targeted CPU
failure/retry/array/recursion/cleanup diagnostics and Chromium perspective/
orthographic combined XML scenes pass with GL0; explicit failed updates retain
their green outputs, corrected near views and detached controllers render red.
This is not native draw-exception recovery or compiler callback rollback. New
tests/coverage, seams/streaming/clones, whole-scene unload and full source/device/
cross-controller qualification remain open; see [TERRAIN.md](TERRAIN.md).

PF_DEPTH cube/volume development now captures original native scene depth in
independent 2D attachments and publishes scalar Float32 red-channel window depth
to named cube/volume textures, without a material override or XML adapter waiver.
This is ordinary samplerCube/sampler3D data, not native depth-format or hardware
comparison storage. WebGL2/float capability/storage/size checks precede updates;
clear-disabled history, resize initialization, removed-slice cleanup and complete
owned teardown are connected. CPU lifecycle/capability diagnostics and Chromium
orthographic-volume/perspective-cube, clear-disabled/resize/error-recovery cases
pass with GL0. Both XML stencil routes retain the sampled depth; two additional
closed-caster/point-light cases yield the nearer caster's expected volume/cube
window depth with GL0. Wider shadow-light/program/device/precision cases remain unqualified.
Four ordinary billboard/mirror diagnostics retain expected pixels. New tests and
coverage are still deferred, and the complete v2 objective remains open. The exact
storage contract and sources are recorded in [RENDER-TEXTURES.md](RENDER-TEXTURES.md).

Grouped RTT XML development now preflights dimensions/formats/flags, all repeated
colour/plane/list declarations and binding indices before scene-manager factories,
target allocations, archive mounts or dependency requests. One operation-local
CPU description supplies construction, binding and material discovery; opaque
unknown trees do not gain effects. Live device limits preflight the selected
target batch before the first clear, and resized volume targets render their live
layer count. Forty-five malformed public operations reject without manager/mount/
dependency effects, with load fetching only its root. CPU snapshot/replacement/
allocation/resize diagnostics and Chromium three-layer/cube/oversize/recovery
diagnostics pass with GL0; four prior billboard/mirror cases retain expected
pixels/output identities. This is development only: no new tests or coverage.
Full cube/volume depth equivalence, framebuffer/float-format equivalence, historical exporter
grammar, cloning and complete format/device qualification remain open. Sources
and exact limitations are recorded in [RENDER-TEXTURES.md](RENDER-TEXTURES.md).

Last qualified snapshot, before the new animation-transaction implementation:
707 Node tests pass across 89 production files; `npm run coverage` passes the
unchanged per-file 100% lines/branches/functions/statements gate for that snapshot.
`npm run test:browser`, `npm run test:browser:point`,
`npm run test:browser:receivers`, `npm run test:browser:loading` and
`npm run test:browser:frames` pass with GL error
zero, including explicit/omitted/empty/nonunit-normal point LiSPSM cases.
JSDoc generation passes. These are case-level evidence, not release readiness.

At the user's request, new tests and coverage work are deferred in favor of
development. The worktree now additionally contains animation evaluation rollback
for fade/warp pools, scheduling/effective fields, interpolation state and native
binding buffers, plus post-commit event publication and recursive-update rejection.
Targeted CPU/Chromium checks now exercise fade/warp pool returns, sampler/native
buffer rollback, deferred events and corrected retry in both dialects; eight
projection/loop combinations match independent native controls. Rollback attempts
all poses/cache refreshes despite secondary errors. This is development evidence,
not the deferred automated regression/coverage or complete transition qualification.
The historical 100% result is not a PASS for the current worktree (108 production
files before the converted illumination compiler, now 116 including shared
resource ownership, depth-slice conversion, terrain runtime and native render
recovery, successful-operation lifecycle, external XML staging and shared mesh
LOD assembly). Existing tests and
coverage thresholds remain intact for final delivery.

Resource-lifecycle development now connects public scene/material operations,
adapter ownership declarations, graph adoption, late factory results, mounted
image URLs and RTT disposal through an at-most-once rollback ledger. Cleanup
attempts all registered resources while preserving the primary failure and
publishing secondary E_DISPOSE diagnostics. Native material/uniform/group GPU
resources and target/skeleton attachments are distinguished from explicit borrowed
inputs; graphs and transferred resources cannot silently be reused across loads.
Successful decoder helpers seal and the texture barrier drains batches registered
while earlier batches settle. Targeted CPU diagnostics cover throwing/reentrant
cleanup, configuration observers, URL errors, cross-operation transfer/borrowing,
late factory/texture results and exactly-once mounted URL revocation. Four existing
Chromium billboard/mirror development diagnostics retain main/RTT pixels and
restored output identity with GL0/no reported browser errors. JSDoc generation and
diff checks pass. No automated tests or coverage qualification are added here.
Successful whole-scene unload now has the operation API/diagnostics above; full
qualification, cloning/controller rehydration, detached adapter work,
arbitrary custom allocations and all native LoadingManager callback failures remain
qualification/implementation gates; a throwing destructor guarantees an attempt,
not successful release. The entire requested v2 scope remains open.

Converted-material development now connects the supported fixed-function
automatic technique compiler to additive frame phases and per-drawable/slot RTT
scheme peers. Ambient-only passes, missing-ambient black depth seed, cutout alpha,
texture-only multiplicative decals and omission of later untextured passes follow
pinned Technique/Pass contracts. Generic Three and StarMade BRDF splitting and
complete manual/factory assignments remain separate paths. Strict alpha equality
and zero threshold are corrected. Iterated/programmed scripts, vertex-colour
tracking equivalence, complex texture operations, MSAA/alpha-to-coverage and full
source/device parity remain open. Sixteen targeted Chromium/SwiftShader frame
diagnostics cover explicit two-pass surfaces and a distinct two-pass Mirror
scheme across orthographic/perspective and modulative/additive XML routes, each
with nested RTT, far-distance inclusion/exclusion and state restoration (GL0,
no reported page errors). In additive mode the later untextured red pass is
omitted; the alternate RTT scheme renders green while the main retains its
original textured colour. Eighteen separate floating-target shader diagnostics
match strict/inclusive rejection for alpha and thresholds 0/128/255 (GL0).
CPU diagnostics also show a live first-pass peer changing the second pass's
classification without changing the original source colour. Syntax/import,
diff checks and JSDoc generation pass. These diagnostics are narrow development
evidence, not the postponed automated CPU/WebGL suite or release qualification.
No new tests or coverage are claimed.

Transversal pass installation now covers planes, billboard quads, decoded external
drawables and final batch outputs. Batch builders/mergers exclude generated
layers; final primaries receive complete streams afterwards. Live instance/morph
inputs and primary draw-time facing stay shared, with no duplicate native shadow
casters/ray hits. Billboard colour/alpha follows RTT schemes without repeated
alpha multiplication; scheme cleanup attempts every release and keeps initial
preparation errors. CPU diagnostics cover grouped absent slots, count/masks,
idempotency, invalid-library/scheme rollback and one-primary/one-layer static/
instanced outputs. Four Chromium billboard cases render two-pass main
RGB52/102/153 and three-pass mirror RGB78/153/230 over axial/oblique and both
projections, with equal main draw-time matrices, alpha/output restoration and GL0.
Eight earlier plane/stencil/mirror cases retain expected pixels with automatic
layers. Same-node mirror peers are intentionally hidden; the corrected billboard
control uses separate nodes. Native clone/JSON callbacks, exact queue/pass hashes,
arbitrary colour tracking and full controller/device parity remain open. Tests
and coverage remain deferred, not waived. See BILLBOARDS.md and PLANES.md.

2026-10-07 grouped integration accepts XML stencil techniques and installs actual
private complete-frame routes. renderOgreScene dispatches scenes and XML RTTs
through their selected controller with source distance filtering; a plain native
render rejects registered stencil scenes. RTTs provision stencil and packed
depth/stencil PF_DEPTH. Compatible single-sample WebGL2 targets can receive an
optional additive depth blit. Perspective XML defaults to homogeneous infinity/
far closure; orthographic views retain the finite bridge. Converted retained far
distance now uses shared source entity/base-radius queries, external view/light
wedges and positional scale inflation rather than live world-AABB eligibility.
Syntax/import/JSDoc and CPU wiring diagnostics are not rendering qualification.
Broader mirror qualification, complete nested-frame parity, orthographic infinity, custom shader/
caster combinations, clone/JSON rebuilding and full device/source parity remain
release gates. New tests are deferred, not replaced or relaxed.

Source-selection/extrusion development now shares imported full-detail Mesh and
movable attachment bounds, uses source query spheres/directional view-extrusion
AABBs, external face/light wedges and squared-distance-minus-radius far cutoffs.
Raw light magnitude informs the directional query; receiving clips do not remove
physical casters. Finite endpoints normalize in object space with minimum inverse
column scale; positional range additionally uses max/min world-column inflation.
Explicit world-space extrusion remains available; singular object-space casters
contribute no closed volume. Lazy policy callbacks let custom GPU adapters opt
into these CPU queries. Targeted CPU checks distinguish useful/irrelevant off-view
casters, far boundary/exclusion and anisotropic endpoints; four prior combined
XML mirror diagnostics retain their pixels/restoration/GL0 with the new policy.
Plugin traversal, skeleton-box overrides, exact native batch-region behavior,
numerical/device coverage and full source equivalence remain open. No new tests
or historical coverage PASS qualify this development.
Eight additional actual native-route XML diagnostics place a caster fully outside
the view while its shadow reaches the receiver. Both projections/techniques retain
that shadow for farDistance zero (RGB0 modulative/RGB16 additive versus lit RGB97)
and remove it for farDistance 7 (lit RGB97). Each also renders a nested and explicit
mirror RTT, restoring target/planes/local policy with GL0/no browser errors. No
adapter is used in these eight cases; the four adapted cases above also retain
their earlier expected pixels under the shared lazy selection policy.

The integrated clipping/custom-program lot now retains global/local surface clips
while counting closed unclipped volumes in conservative z-fail, uses an independent
screen camera under reflections and validates the authoritative reflected view.
Operation-captured volume/illumination factories feed XML frames and RTTs, with
fresh geometry/buffer ownership and synchronous/late-result rollback guards.
Plain nested shader structs/arrays and native math/typed views restore descriptors,
holes and shared/cyclic identities. Four actual Chromium/SwiftShader XML cases
combine modulative/additive, finite orthographic/homogeneous perspective, a mirror
RTT nested in a receiver callback and explicit RTT update. Pixel probes retain
ambient/shadow/light/clipped regions; outputs/plane identities/local policy restore,
three adapted shells release once per case, GL error zero/no browser errors.
Targeted CPU ownership/uniform/snapshot diagnostics also pass. This is development
evidence only: no new tests/coverage gate or full device/custom-program/mirror
equivalence qualification. The requested complete v2 scope remains open.

The subsequent nested-frame lot replaces the same-scene lock with private frames
and per-renderer attachment reservations. Independent targets expose source
material/light/hook state before RTT scheme/visibility preparation, then restore
parent bindings, native pose/camera/draw matrices and explicit shader math/typed/
numeric uniforms. Read-only references copy in place. Distance scopes recover the
unfiltered base for each new view but retain that view's own filter. Main/RTT
clipping clients track parent cache refresh. Cleanup attempts every tracked step
and preserves first errors. CPU diagnostics confirm these isolation/feedback/
visibility mechanics; no GPU or coverage qualification is inferred. Known native
instance/morph/palette inputs, terrain caches and culling bounds now snapshot;
instances request native no-draw upload refresh. New bone texture ownership stays
with Skeleton. Arbitrary vertex/index buffers, nested uniforms, callback mutations and full device/
output/error/retry parity remain required; complete-format readiness is unproven.

Additive preparation now includes ambient/direct BRDF variants, auxiliary
clearcoat/sheen splits, fog/emissive/environment partitioning, all-or-none manual
illumination stages and reversible ambient/per-light intensity selection. Owned
stage adapters reject borrowed/reused/async outputs; native/manual/unlit draws
guard linear accumulation. Automatic lit splitting requires opaque replacement
with depth read/write and no existing stencil policy; transmission/custom paths
require explicit factories. This is syntax/import/JSDoc-checked development only,
not a full additive scene controller or OGRE automatic texture/decal compiler.
The subsequent combined frame lot now provisions floating depth/stencil HDR
targets, orchestrates ambient/per-light/decal and ordinary transparent/unshadowed
queues, and performs final canvas tone/transfer or linear RTT radiance copying.
Original source scene hooks run once; light intensities, bindings, owned resources
and renderer settings restore. Destination depth/stencil are not copied and all
depth-dependent phases must be inside accumulation. Global postprocessing cannot
recover per-material toneMapped exclusions. This implementation is not yet
CPU/WebGL-qualified; complete XML/RTT activation, source heuristic and device
parity remain required. No old coverage result qualifies this new combined lot.

The next development lot converts all material techniques, retaining named
schemes, source technique/pass indices and highest-detail Default selection.
RTT bindings resolve nonzero techniques without requiring an adapter, and scheme
updates stage complete pass streams with grouped-slot and differing-count support.
Private libraries avoid cyclic userData and retain source identities through
variants. Alternative resources are owned for rollback; caller libraries remain
borrowed. Additional pass shells use identity local TRS and shared deformation/
instance buffers. These changes have syntax/JSDoc checks only; new tests and
CPU/WebGL qualification are deliberately pending. Device/LOD/program and full
lighting/shadow/custom-parameter scheme integration still require development
and qualification; no new format-completeness PASS follows.

The following development lot stages alternative scheme materials through scoped
OGRE/native spot/rectangular lighting, XML fog and custom-parameter bindings.
Private copied transform lineage prevents double shader composition for the same
graph. Real lights remain attached; ephemeral facades do not replace the main
lighting restorer. Scoped shadow state restores receiver/caster flags, material/
depth bindings, ownership records and overlay attachments; new shadow variants
leave their caches/allocation ledgers. Existing variants remain alive. Runtime
clones and callbacks restore in reverse order, with framebuffer restoration even
if a cleanup callback throws. These paths have syntax/JSDoc checks only. Full
GPU/material/scene/device/event/nested-render qualification remains pending.

Scene-manager development now resolves source categories versus exact factory
names, with operation-local synchronous factory registries and fresh owned scenes.
Factories instantiate once after CPU preflight and before RTT/resource work;
models do not create separate managers. Native non-generic categories/named
OctreeSceneManager use conservative live ray/box/sphere octree candidates before
the existing exact query predicates. Custom candidates receive independent
views and validate identities/duplicates/async failures. This lot has syntax/
JSDoc checks only; earlier generic-only rejection tests are historical evidence,
not a PASS for the changed categories. Plugin rendering/portals/BSP/octree XML
grammar and full versioned behavior remain open. See SCENE-MANAGERS.md.

Stencil development now provides owned finite volume preparation with exact
world-space seam welding, silhouette adjacency, direct light/dark caps, live
skin/morph/instance sampling and explicit topology/numeric/budget guards. Native
two-pass z-pass/z-fail counting materials follow source operations. CPU preparation
precedes geometry allocation; owned resources dispose without touching source
graphs. These are unqualified building blocks, not a complete XML renderer:
stenciladditive/stencilmodulative still reject until camera-safe algorithm/caps,
per-light selection/compositing/queue order and framebuffer transactions exist.
See STENCIL-SHADOWS.md; no renderer or format-completeness PASS follows.

The following stencil renderer lot counts prepared volumes in the active
framebuffer and draws source-style NotEqual-zero RGB modulation while preserving
alpha/depth. Conservative per-volume near-plane selection rejects unsafe z-pass
and far-clipped finite z-fail, with index/range/camera/clipping guards before
framebuffer effects. At most four count renders plus one full-screen modulation
restore renderer options, framebuffer raster and fixed-function GL state,
including channel masks/separate stencil faces, and release only owned resources.
Stencil contents intentionally change. New qualification remains deferred;
queue/controller integration, additive illumination splitting, infinite closure,
attachment provisioning and XML acceptance are still open.

Modulative scene-controller development now stages source queue/priority phases,
per-slot receiving/nonreceiving/transparent collections, no-shadow sky/overlay
queues and per-light stencil modulation. Queue-only variants retain effective
blending/deformation/callbacks; forced native transparency cannot add a double
side draw. Scene hooks run once, borrowed graph bindings/order/hooks restore,
all owned resources release and same-scene recursion rejects. Positional range
spheres cull off-view lights; world AABB remaining-range caster distances cap
finite extrusion. CPU light/volume/closure plans precede owned colour draws.
This is unqualified development, not enabled XML: native object-space scale
inflation, optimized clip/far-distance queries, pass-hash/unsorted transparency,
additive/infinite closure, attachment/RTT integration and full recipes remain open.

The next closure lot adds explicit finite/homogeneous-infinite extrusion with
W=1 light caps and W=0 directional/positional endpoints. Raw counting shaders
reconstruct original fragment depth, discard near-negative fragments and clamp
far depth without altering the view projection or interpolating a vertex-Z clamp.
Perspective logarithmic depth reconstructs physical distance through world W;
finite orthographic counting keeps projected depth. WebGL2/EXT_frag_depth and
canonical depth-range preflight guard closure use. Infinite streams select z-fail
conservatively and still reject orthographic infinity rather than collapsing
transverse offsets. Material options/scene forwarding, Float32/nonzero-W guards
and owned rollback are implemented with syntax/JSDoc checks only. Actual shader
output, precision/self-depth/MSAA and device/error/ownership recipes remain
unqualified; additive, orthographic infinity, XML/RTT/attachment integration and
the other full-format gates remain open.

The scene-frame follow-up separates conversion from nodes-container TRS:
scene lights and OgreMax root cameras/external holders do not inherit nodes TRS;
DotScene root/environment cameras do. Scene-reader light creation suppresses
fallback, unlike model/adapter construction; the reserved-name utility check
applies only afterwards. Scene bone lights/cameras follow null-node-owner skip
selection. Seven CPU regressions and 864 imported/864 independent native WebGL
frames qualify transforms, tracking, selection, malformed skipped fields,
provenance, retained rendering and retry. `test:browser:frames` is a fifth required
recipe. See SCENE-FRAMES.md for projection/query/grammar boundaries; this is not
full scene ownership, callback ordering or versioned-format closure.

The scene-loading batch exposes sixteen historical loading bits with per-operation
snapshots, owned pre-discovery scene selection, model isolation, no-state propagation
and external callbacks/updates/scripts without registry storage. Source default
lighting follows the creation-aware correction above, then reserved-name/black-ambient
and axis/frame rules. Source alias
vectors now replace complete blocks, retain empty/duplicate names as ordered
records and publish dictionaries atomically. Eleven CPU regressions and 488
imported/488 native WebGL frames qualify selection/effects, errors/retry/concurrency,
alias replacement/reset/retained pixels and source/native controls. Unsafe alias indices,
unskipped spatial/stencil/default-lit shadow/shader/observer/versioned parity remain
open. See LOAD-OPTIONS.md; skipping is not format support or a release waiver.

The material/receiver partition batch now applies source RGB destination
dependence, first technique-pass depth/colour collection selection, native
diffuse alpha without implicit blending and private first-pass identities across
ordinary/static/instanced/variant assembly. Non-integrated texture receipt skips
ineligible objects/slots; integrated shading is retained. Custom overlays accept
blended solids, skip transparent slots and preserve owned allocation rollback.
Ten CPU regressions include 800 factor/depth cases and 32 public configurations;
432 imported/432 native WebGL frames qualify mixed slots, moving/recovered
casters, depth changes, per-draw callback preservation, explicit lighting-scope
rebinding and exact RGBA. `test:browser:receivers` is an additional
required recipe. Stencil, transparent caster/unsorted/queue/illumination-stage/
other shader/all-version parity remain open; see SHADOW-RECEIVERS.md.

The animation loading/controller lifecycle batch now exposes operation-local
createAnimationStates, source NO_ANIMATION_STATES propagation/collision rules,
manual/idempotent source-aware installation, pose-preserving native disposal and
fresh reinstall with retained source snapshots and application-hook ownership.
Ten CPU regressions include 96 loading configurations, errors/retry, concurrent
nested loads, target/adapted effects and same-named skinned resource playback.
320 imported/320 native WebGL frames qualify ten lifecycle phases across 32
configurations. Other load options, native stop/uncache/events/fades/warps/clone,
spatial/stencil/terrain/device/versioned completeness remain open. See
ANIMATION-POLICY.md; this is not a full V2 release.

The initial-state batch now records source scene/model/host initial TRS privately
before OgreMax target finalization, without changing loaded/live TRS. Installing
states no longer evaluates zero time; the first explicit update does so. Seven
CPU regressions cover 32 constructor combinations, empty/vector/host rules,
ignored model declarations, zero weights, disabled/manual/disposed states,
snapshot ownership and complete pose/clock/matrix rollback. 448 imported/448
native WebGL frames qualify centre/edge rotation/scale pixels across 64 cases.
Earlier incompatible TRS-rest expectations are corrected from primary source,
with all nonrelated weighting/key/rollback/draw oracles retained. State-loading
options, broader object/callback ordering, native event/fade/warp/controller/
clone/adapters/versioned completeness remain open. See NODE-INITIAL-STATE.md.

The scene/model animation-library batch now replays XML creation slots before
state installation. Scene-first names suppress later model declarations;
model-first scene names reject source duplicate-state creation, including
disabled states. Seven CPU regressions qualify targets/settings, empty/prototype
names, native skeletal clips, sixteen rejection/retry pairs and observer/error
ownership. 192 imported/192 independent native WebGL frames qualify retained
and corrected rendering. Initial states have the follow-up above;
NO_ANIMATION_STATES has the follow-up above; other loading options and broader
lifecycle/versioned completeness remain open. See ANIMATION-LIBRARY.md. This is
not complete scene/resource creation order.

The model namespace/animation creation batch uses one outer baseName across
nested models, including empty names, and replays referenced roots/children
before host declarations. Late assembly rejects nonempty node/movable collisions
without conflating namespaces or renaming bones/resources/adapters. Seven CPU
regressions include 48 two-instance configurations and eight rejection/retries;
192 imported/192 native WebGL frames qualify source-time poses and separation.
The library follow-up above qualifies interleaving; special factory namespaces, deeper-reference
source grammar and controller/versioned completeness remain open. See MODEL-NAMES.md.

The scene-name/typed-binding/RTT-visibility batch covers six movable families,
source named-owner fallback and cross-category duplicate rejection; same-label
nodes/cameras/planes bind by category. Reference hiding affects direct peers,
not child nodes. Six CPU regressions include 192 constructor configurations,
borrowed/owned retry, cube node identity and independent clone/JSON lookup;
32 imported WebGL frames and 32 native controls qualify masking and restoration.
The follow-up above closes model transitive baseName/empty-prefix cases, but
special factory namespace interactions remain open.
See [OBJECT-NAMES.md](OBJECT-NAMES.md); this is not full format closure.

The target/model/animation lifecycle batch now transplants reused model roots
and root references, defers template setters to host assembly, applies looks
before effective tracking and keeps only the final tracker per object. Host
setters override template-root setters. Seven CPU regressions qualify nested
prefixes, source-frame directions, original errors, pose/action/mixer/matrix
rollback, retained rebind callbacks, replaced stale targets and corrected retry.
64 imported WebGL frames and 64 independent native controls qualify root/local
directions, late errors, resumed clocks and loop endpoints across 16 configurations.
This is scoped functional progress; model-target/repeated-DotScene-block bridge
extensions, native event/fade/warp effects, application/adapter mutations, source
pointer-total-order, clone/JSON and all-version contracts remain open. See
[TARGET-LIFECYCLE.md](TARGET-LIFECYCLE.md); no complete V2 claim follows.

The scene/root/node/target batch now preflights recognized structure before public
RTT/archive/material/mesh work, with source empty-look-space defaults, selected
target input, aliases/data/TRS/visibility/model-reference/source-name validation
and a local optional-unit Float32 reciprocal guard. Six CPU regressions qualify
896 malformed rejections/448 retries, twenty spelling paths, owned CPU/DOM/borrowed
state, deferred population, live tracking and preserved late-resource cleanup.
The camera matrix additionally covers previously deferred DotScene target-vector
families: 704 rejections/352 retries. Structural WebGL fixtures have 32
configurations, 160 imported frames and 96 native controls, including converted
versus model-unit geometry, repeated containers, live targets, failure/retry and
projection-dependent conservative culling. Source/global/generated/model naming,
all XML families/resources, controller/clone/device/versioned completeness remain
open; see [SCENE-STRUCTURE.md](SCENE-STRUCTURE.md). This does not close release gates.

Node animation descriptions now share CPU-only grammar/scalar/default decoding
before public scene RTT/archive/material/mesh effects. OgreMax absent clocks/names,
empty interpolation tokens, repeated model vector carry/reset/empty/growth and
parent-first versus scene XML creation order have source-backed corrections.
Six CPU regressions qualify 704 malformed rejections/352 retries, eight spelling
owners, independent data/DOM/borrowed/target ownership, opaque/prototype edges,
duplicate/deferred/direct handling and source selections. 160 imported WebGL
pixels/frames and 64 independent native controls qualify poses, three rejected
inputs, retained rendering and corrected borrowed reuse. Related controller/
resource/model-reference/numeric/device/all-version boundaries remain open;
this does not close the animation lifecycle rows below. See ANIMATIONS.md.

The entity-family input stage now validates ordinary descriptions and selected
temporary static/instanced members before target/archive/material/mesh effects.
Seven CPU regressions qualify 704 malformed rejections/352 retries, ten nested
spelling paths, borrowed/DOM/target ownership, exact-once/strict/deferred rules,
source selections/policies and real skinned attachment snapshot provenance.
144 WebGL pixels/frames over 48 configurations qualify masks/overrides/data
failure, previous rendering retention and corrected borrowed/dynamic-buffer
reuse in both readers/projections/modes/dialects. Other XML families, resource-
dependent failures, combined numeric/GPU limits, controllers and versioned grammar
remain open; this is not whole-document atomicity or final V2 readiness. See ENTITIES.md.

The generic query implementation batch now covers ray/box/sphere/plane-volume/
intersection selection using movable XML masks and owned source bounds. Ten CPU
regressions qualify aggregation, bit31/visibility/layers, signed ray faces/inside/
surface/t/zero, inclusive shapes/OR volumes/pairs, source default types, camera/
light parent frames, billboard default expansion, attachment boxes versus Mesh
radius/skin motion, instances/LOD/singular scales, unused shared vertices, clone/
serialized JSON, malformed inputs and recovery. 320 new WebGL pixels/frames qualify
five families across readers/projections/modes/dialects with rejection/retention/
mask changes/recovery and borrowed ownership. This partially qualifies the formerly
unqualified scene-query integration row below, not every payload/factory/callback/
batch-region/skeleton-box/projection/numeric policy or portal/octree manager.
See SCENE-QUERIES.md; versioned XML completeness remains open.

Camera-family staging now shares a CPU-only constructor decoder before public
RTT/archive/material/dependency effects. Five CPU regressions qualify owned values,
no native camera/resource work, 704 malformed sync/async rejections and 352 retries
across 22 families, policies/modes/dialects/readers, DOM/borrowed resources, exact-
once/strict diagnostics, recognized/opaque/prototype owners, deferred validation,
source defaults, infinite clips/clones and selected DotScene values. 96 WebGL
pixels/frames qualify imported views, rejection/retained rendering/corrected reuse.
Selected DotScene target numbers/input now preflight; graph references retain later validation. Unused
scalars, combined projection/world/GPU numeric limits, all-family atomicity and
versioned format/controller closure remain open. See CAMERAS.md.

Plane/billboard XML now uses shared CPU-only decoders before targets, archives
and material/dependency discovery. Five CPU regressions qualify zero geometry/
material/resolver effects, owned values, 1056 malformed sync/async rejections and
528 retries across 33 families/policies/modes/dialects/readers, caller DOM,
borrowed resources, exactly-once/strict diagnostics, resource prototypes, inactive/
opaque/prototype-named owners and uncached deferred attachments. Combined plane
corner overflow rejects before allocation; late resource-dependent opacity still
has cleanup coverage. 48 new WebGL pixels/frames prove prior rendering retention
and corrected borrowed-material reuse across readers/projections/modes. This is
local safety qualification, not full XML/GPU/resource/lifecycle closure. See DRAWABLE-XML.md.

The plane constructor/default batch now uses source +Z for an omitted OgreMax
upVector wherever it forms a nondegenerate source basis. Five CPU regressions
qualify independent vertices/normals/UVs, signed/oblique normals, explicit-default
equivalence, DOM/clones, invalid pre-allocation/retry, direct/public/nested readers
and replaced model descriptions without dependency I/O on failure. 336 pixels/
84 draws qualify both readers/projections/modes and UV quadrants with distinct
DotScene controls. The source-invalid omitted-parallel case deliberately keeps
the established automatic-frame extension, now marked ogrePlaneDefaultUpFallback;
it is not source parity or a global strict-format PASS. Other historical versions,
all material/device/controller/movable-plane/RTT combinations remain open. See PLANES.md.

The published OgreMaxTypes.hpp now independently proves model light +Z/no-shadow
defaults and camera -Z creation after rotation. Conversion/preflight use explicit
reader identity; models force OgreMax before dependency discovery. Four CPU
regressions and 16 pixels/draws qualify policies/modes/projections, direct/public
readers, explicit/zero/omitted values, clones, nested host isolation and malformed
repeated-value/no-I/O/DOM/retry. A formerly unverified no-normal camera oracle was
corrected against the constructor source. The same header also confirms model
spot defaults inner=40°, outer=30°, falloff=1: conversion now preserves them and
explicit inverted cones instead of sorting/rejecting source-valid angles. The
signed RTShader cosine equation has an independent C++ Float32 witness and 344
new scene/model WebGL pixels/draws over four lit material families, five exponents,
transition boundaries, empty/default fields and model +Z. Three new CPU tests
qualify defaults/clones/public readers and malformed no-I/O/retry behavior.
Native-mode undefined reversed/equal smoothstep now has explicit local portable
smoothing, not undefined-result parity. Seven CPU regressions qualify owned
variants, hooks/sharing/masks, visibility/layers/shadow-map priority, restoration,
unsupported compile/preparation/public cleanup and sync/async scene/model/LTC
composition. 752 new pixels/draws qualify four families, both projections/readers,
default/empty/inverse/equal/collapsed cone states; 88 more mixed-colour pixels/draws
qualify live ordering/white-map/visibility/layers/cone mutations/recovery and native preservation.
Inverted shadow footprints, arbitrary mapped patterns/shaders/devices/controllers
and version/default combinations stay open.
Zero-ratio exponent-zero and collapsed cones are explicit local numerical guards,
not source undefined-GLSL parity. See LIGHTING.md; format closure is still absent.

The rectangular LTC batch corrects the identified axial tangent singularity on
owned Standard/Physical material variants in both lighting modes. Six CPU tests
qualify sharing/arrays/hooks/global isolation, unsupported shader rejection,
preparation/public failure cleanup and ordered restoration/reapplication. One
hundred new pixels/draws qualify projections/modes/PBR families, view/facing/power
states and both GLSL perpendicular-axis choices. The imported/native pair now
proves corrected versus unchanged native illumination, retaining prior numeric
and direction matrices. Arbitrary shader/shadow/device/lifecycle combinations,
out-of-order restoration, clone/JSON controllers and source rectangular specular/
attenuation equivalence remain open. See LIGHTING.md; this is not format closure.

The numeric light batch centralizes constructor values in a CPU-only decoder
shared by preflight/conversion. Three CPU regressions cover 384 malformed sync/
async operations before scene resource effects and 192 corrected retries across
policies/dialects/modes, plus ownership, empty carry-over, explicit zero range and
normal/size/radiance limits. Thirty-six additional WebGL pixels/draws qualify rect
normal extremes, facing and power recovery. Two native/imported axial LTC pixels
record the original native failure, now contrasted with the imported correction above.
Activation/unit-conversion/deferred-attachment preflight, broader device/projection
and versioned XML completeness remain open. See LIGHTING.md.

The light-family batch qualifies 15 XML light/transform owners before public
scene dependency work, with application data and deferred attachment validation.
Native directional/spot illumination now uses OGRE's orientation-only direction,
matching source shadow setup instead of inheriting native target scale/rotation.
Eight CPU regressions and 576 WebGL pixels/draws cover strict/permissive sync/
async, no-I/O/DOM/retry, transform errors, singular/negative scales, numeric
limits/recovery, independent clone ownership and four lit families in both modes/
dialects over three live/clone states. Live XML aiming edits source metadata,
not target.position; native application lights retain their target behavior.
Activation/deferred-resource pre-I/O validation, JSON/controller rehydration, arbitrary
GPU programs, broader shadow/device combinations and versioned inventory remain
open. See LIGHTING.md; source-based cases do not establish complete parity.

The environment-family batch now defines/checks 25 owners before public RTT,
archive/material/dependency work. All direct containers and replaced/disabled
declarations validate, but only the first source environment applies effects.
Six CPU regressions qualify DTD/source fields, all owners, public policies/modes,
exact-once diagnostics, ignored numeric/data values, no-I/O/DOM/retry, last OgreMax
versus first DotScene sky rotations and explicit empty fog-mode inheritance.
The new WebGL matrix exposed an orthographic sky near-clipping defect: background
depth remapping now retains original view depth with camera-local uniforms, and
incompatible GPU-program shapes reject explicitly. A seventh CPU regression
qualifies those hooks/guards. 112 pixels/88 frames qualify both projections,
dialects/orders, camera motion/near recovery, three fog modes/reset and selected
environment isolation. Environment camera remains a separate compatibility
converter; arbitrary GPU programs, broader lifecycle/material/device/clipping
combinations and versioned XML inventory remain open. See ENVIRONMENT.md.

The empty-mesh conversion/runtime batch now spans source zero-vertex geometry,
absent/empty submesh containers, native aliases/clones/JSON, pose/morph validation
and GPU no-ops, dormant shared data, and manual/generated LOD selection. Five CPU
regressions cover public modes/policies, all six topologies/index policies,
counts/indices/weights/references, error/retry and ownership. Empty targets retain
owned track records without native bindings/zero-height GPU morph channels.
Zero-count shared data does not invent a source animation handle. Null LOD bounds
keep source constructor endpoints without transformation and radius zero; four
strategies and invalid-marker recovery have assertions. The WebGL batch qualifies
464 pixels/232 frames across two projections for visible-neighbor motion, active
pose/rest and manual/generated LOD transitions. The old empty-mesh/geometry
rejection oracles were corrected against the source importer, retaining invalid
counts/indices/geometry checks. Animated bounds, shader/batch/shadow combinations,
dynamic dormant rebinding, pixel singularities and version coverage remain open.

Omitted XML bone weights now follow the reader's parseReal zero fallback, not
the DTD's one default. Explicit malformed weights still reject deliberately;
nonempty zero-only/underassigned vertices remain guarded. Two CPU regressions
qualify direct/public loading modes, policies, root/private geometry and legacy
tag aliases, DOM/attribute ownership, dependency-free failures and corrected
native skinning/recovery. Forty-eight WebGL pixels/24 draws qualify absent-weight
bone isolation and valid motion/rest, including malformed retry in both
projections/layouts/tags. Packed-weight types, wider render/controller combinations
and exhaustive versioned format compatibility remain open.

Shared submeshes now reject private bone entries before skeleton dependency I/O,
following source ownership rather than silently overriding root weights. Empty
root/private blocks are unweighted no-ops; an empty shared private block cannot
hide valid root weights. Two CPU regressions qualify public modes, all empty/
absent combinations, malformed ownership, immutable DOM and corrected skinning.
Forty-eight WebGL pixels/24 draws qualify shared/dedicated native/skinned geometry,
error/retry and rest/motion/recovery across projections. Nonempty zero-only or
underassigned vertices still reject deliberately; broad ignored-data, skeleton/
LOD/batch/shadow/controller and version coverage remain open.

Shared vertex data with no consumer now validates/converts dormant pose/morph
targets and baseinfo rather than rejecting a valid source handle zero. Geometry
JSON and tracks with pose reference lists survive in owned plain metadata; live
clips exclude dormant bindings, with no graph object/draw or dedicated deformation.
Three CPU regressions cover public modes, immutable DOM, clone/JSON data, malformed
targets/types/counts/references/baseinfo, rebasing and retry, independent active
types and absolute Float32 position/normal overflow guards. Thirty-two WebGL
pixels/16 draws qualify dormant pose/morph, active pose and rest recovery across
projections. Dynamic consumer rebinding, full controller/clone/LOD/batch/shadow
and versioned format parity remain open; retained metadata is not a lifecycle pass.

Missing usesharedvertices now chooses dedicated data like the pinned reader's
false fallback, not the DTD's true default. Shared fixtures declare true explicitly.
Two CPU regressions qualify all public policies/string-document modes, shared
presence/absence, explicit flags, geometry/weight isolation, clone metadata,
DOM ownership, malformed flags, missing geometry and pose recovery. Forty-eight
WebGL pixels/24 draws qualify correct geometry, pose motion, rest and restart
in both projections. This does not close ignored numeric content, general shared
animation/LOD/batch/shadow or exporter-version/controller compatibility.

Whole-mesh vocabulary preflight now checks all 38 pinned DTD owners, fields and
child edges plus explicit compatibility extensions before allocation/dependency
I/O. A schema-comparison regression prevents missing owners/fields/edges. Three
further CPU regressions cover all owners' unknown fields, public strict modes,
source order/exact-once permissive diagnostics, ignored/misplaced/prototype-like
blocks, DOM ownership and standalone helpers. Existing WebGL suites retain their
positive assertions. This closes field-spelling preflight for the pinned grammar,
not cardinality/order, all ignored numeric/enum content, exporter-version coverage
or functional mesh/render/controller parity.

Repeated XML vertex/bone assignments now remain independent slots. Lowest
weights are removed first, earliest equal ties disappear and survivors retain
XML order. Float32 ranking/sums and epsilon-aware normalization follow source;
sum overflow rejects before attribute replacement. Two CPU regressions and an
independent C++ probe qualify rounded ties, tolerance/decimal boundaries, public
policies/loading modes, shared/dedicated weighted skinning, malformed inputs,
immutable DOM, overflow/retry and attribute ownership. Forty-eight WebGL pixels/
24 draws qualify duplicate/tie motion and rest recovery across projections and
layouts. Old duplicate rejection/sorted-slot assertions were corrected against
source; invalid IDs/numbers/negative/zero-only guards remain. Packed weight types,
software/hardware variants and broad LOD/batch/shadow/controller parity stay open.

XML submesh aliases now preserve source many-to-one and last-name destination
rules; first-container selection is separate from validation of all containers.
The public lookup returns current renderables from a mesh or full-detail LOD,
with clone/JSON-safe metadata. Three CPU regressions qualify public modes, empty/
prototype names, ignored blocks, malformed inputs, allocation suppression, ushort
limits, skeleton replacements and generated LOD cloning. Twelve WebGL pixels/six
two-draw frames qualify named materials and clone independence in both projections.
General skinned clone/controller, manual LOD/model/batch/shadow interactions remain
open; alias qualification is not complete mesh or versioned XML parity.

Active owned XML times/weights now preflight before mixer advancement, so an
invalid later state cannot trigger an earlier finish callback before rejection.
One CPU regression covers all readers/policies/public loading modes, malformed
inputs, unchanged events/clocks/poses, inactive isolation and corrected recovery.
Forty-eight WebGL pixels/24 draws qualify invalid time/weight and resumed endpoint
holds across projections/readers. Deliberate human-input validation does not
establish event rollback for callback mutations, fade/warp state or pose overflow;
those and broader controller lifecycle remain open.

Owned XML node actions now round previous time, scaled increment and sum to
source Float32 through an instance-local r160 hook. Infinite Repeat uses signed
fmod rather than native large-quotient subtraction; rounded unchanged positions
do not wrap anew. The update wrapper restores owned pose/action clock fields and
mixer time/index on error. Three CPU tests cover public readers/policies/modes,
tick loops/clamp/reverse, paused seeks, large times, unchanged sums, extension clock
results, prototype isolation, overflow/multi-action rollback and retry. An independent
C++ probe confirms numeric expressions; 120 WebGL pixels/60 draws qualify both
projections/readers, loop/clamp/reverse, error/restart/disposal. Native events/fade
pools, scheduled starts/warps, mesh/skeleton native clocks,
general cross-controller atomicity and clone/JSON rebuilding remain open.

Nonloop XML states now hold enabled/unpaused endpoints and reverse without reset,
matching source clamp/enable behavior. Native auto-pause clears before listeners;
explicit listener pauses/disable remain effective, and held endpoints do not emit
repeated finish events. Two CPU regressions cover public modes/readers, event
state/count, foreign actions/extensions, idempotent cleanup and application dispatch
overrides. 84 WebGL pixels/42 draws qualify both projections/readers and listener
pause/resume. Event rollback, nested dispatch/callback disposal, fades/warps and
general clone/controller lifecycle remain open; source-compatible endpoint state
does not close complete lifecycle or XML inventory.

Explicit skeleton evaluation now resolves supplied absolute times through the
source Float32 clip rule: equality keeps the endpoint, strictly beyond positive
duration wraps and zero duration never divides. Caller states stay unchanged;
all states resolve before any bone commit, including zero-weight states. Two CPU
tests cover direct/public modes, local/linked weighted clips, handles, endpoints,
large times, native skinning/attachments, overflow/atomic failure and recovery.
288 WebGL pixels/96 two-draw frames qualify both projections/modes/durations.
The existing base-time C++ probe covers the reused expressions. This is clip
application, not AnimationState loop/clamp or native mixer clock accumulation;
those clocks/fades, wider renderer/arithmetic and clone/controller parity stay open.

Shared OgreMax scene declarations now append source-ordered tracks, including
multiple tracks on one node, while first duration/interpolation/enable/loop
parameters remain effective. Model creation instead keeps the first same-name
declaration only, following its distinct published CreateInstance control flow.
Later ignored fields still validate malformed numbers/modes/flags/keys. Three
CPU tests qualify orders, weighted TRS/rotation, sampler settings, public modes/
errors and independent model instances. Former negative oracles for
valid OgreMax repeated declarations were corrected; DotScene/invalid-field
negative checks remain. Ninety-six WebGL pixels/48 draws qualify scene addition,
model first-only, weighting, disabled edits and restart in both projections.
DotScene now rejects all duplicate scene-wide animation names, including identical
parameters and different targets, following its unconditional factory call.
One CPU regression covers strict/permissive sync/async, XML orders, prototype-like
names, distinct-name playback and failure/retry/stop/restart. Twelve additional
WebGL pixels/six draws qualify valid recovery after rejection in both projections.
Beyond-duration TRS keys now retain full data without extending scene/model or
skeleton clip duration, including first-duration shared scenes and zero length.
Three CPU tests cover public modes, rest/baseinfo, clones, endpoints, recovery and
bad timestamps; 96 scene/model pixels/48 draws and 96 skeleton/attachment pixels/
32 two-draw frames qualify both projections. Signed/unordered/repeated TRS times
now sort stably and select first equal versus last repeated left endpoints.
Two CPU regressions cover public modes, XML orders, arrays/DOM/clones, all-equal
boundaries, spline/spherical TRS and malformed fields. An independent C++ probe
confirms insertion/search. The expanded WebGL matrix qualifies another 240
scene/model pixels/120 draws and 240 skinning/attachment pixels/80 two-draw frames
in both orders/projections/durations with baseinfo/recovery. Mesh pose/morph keys
now convert to source Float32 before stable sorting and retain first-equal/last-left
sampling for references and absolute GPU slots. Pose trim retains duplicate rows
by native indices, and baseinfo uses the shared source sampler. Three CPU tests
cover public modes/order/baseinfo (including signed reference intervals), native
vertices, rounding collisions, clone/trim/DOM ownership and errors/retry. The C++
probe also checks Float32 collisions. Another 192 WebGL pixels/96 draws qualify
signed pose/morph motion, duplicate jumps, baseinfo and recovery. Imported TRS
timestamps now round before stable insertion, and all XML clip lengths use
finite source Float32 with negative-input/overflow guards. Two CPU regressions
cover all public families/modes/orders, rounding/collisions, signed zero/underflow,
native motion and errors/retry; the C++ probe confirms these expressions. Another
288 WebGL pixels/144 draws qualify all six families, both projections/orders and
positive/underflow lengths, including skinning. Owned XML node accumulation is
qualified above; native mesh/skeleton mixers and global fade clocks remain doubles,
with wider runtime/controller qualification separate, as do
wider raw/influence/normal precision and general renderer/lifecycle combinations
remain open.
Broader model
initial-state/controller/clone/JSON, version completeness and precision remain open.

Empty scene/model node animations now follow source track/state creation without
empty native bindings. Their node UUIDs remain available for source initial-state
reset even at zero weight, and model-root identities retarget before installation.
Disabled/stopped actions preserve manual edits; invalid weights roll back; disposed
controllers no longer reset. Three CPU tests qualify both dialects, duration/
enable/loop modes, public strict/permissive sync/async, weight/state errors,
shared empty/keyed order, missing targets and independent model-root/child identity.
192 WebGL pixels/96 draws qualify visible reset, zero weight, disabled edits,
restart and disposal in both projections/dialects/durations. Native clone/JSON
metadata, general post-install controller cloning, broader same-name declaration
rules, model/render combinations and precision remain open.

Zero-keyframe skeleton tracks now follow source no-op application, preserving
duration and XML target identity without creating empty native bindings. Empty/
omitted key blocks follow the reader despite DTD requiredness. Baseinfo target
lookup still runs for empty current tracks: missing targets reject, zero-key
references reject explicitly rather than undefined interpolation, and keyed
references permit no-op current tracks. Three CPU tests cover durations, native
playback/clone, identity/error/XML-order checks, source average/cumulative mixing,
linked no-op clips and public strict/permissive sync/async retry. 216 WebGL pixels/
72 two-draw frames qualify skinning and bone attachments under native playback,
weighted/empty-only/recovery states in both projections/durations/modes. Broader
linked identity/base dependencies, raw/precision, LOD/batch/
shadow and controller/lifecycle combinations remain open.

Skeleton rest/key transforms now select the source first canonical block per
TRS family rather than generic scene last-write values. Selected scale factor
keeps precedence; local aliases are first-match fallback only without canonical
content. Repeated transforms still validate malformed fields and conversion
does not mutate caller DOM. Two CPU tests cover rest/key TRS, native motion/
rotation/scale, baseinfo, endpoint/cursor recovery, input ownership and public
strict/permissive sync/async error/retry. Sixty WebGL pixels/20 two-draw frames
qualify skinned triangles and bone attachments at rest and through key/baseinfo
motion in both projections. Broader raw/nonunit/default/Float32, hierarchy,
weighted/controller/LOD/batch/shadow combinations remain open.

All twenty skeleton DTD owners now preflight attribute/child spelling before
bone/skeleton/clip construction and linked dependency I/O. Existing transform/
interpolation extensions are listed separately, not represented as DTD fields.
Five CPU tests cover owner/leaf/prototype-name errors, ignored repeated blocks,
diagnostic order, DOM ownership, required-value typos, native motion/recovery,
public strict/permissive sync/async and transitive link policy/failure/retry.
Both WebGL suites retain their positive rendering evidence. DTD cardinality/
order, ignored numeric data, source defaults/version coverage
and broader lifecycle remain open; vocabulary closure is not full skeleton parity.

Skeleton animation names and per-clip bone handles now reject duplicates like
the pinned Skeleton/Animation factories. Two CPU tests cover both XML orders,
prototype-like names, distinct bone motion, reuse across clips, public strict/
permissive sync/async failure/retry, action switching and independent buffers.
Linked source precedence and broader order/render/lifecycle cases remain separate
qualification; these guards do not establish full skeleton compatibility.

Mesh and skeleton baseinfo now default omitted reference time to zero and keep
absent/empty base names as self references, following the source XML readers and
Animation::_applyBaseKeyFrame rather than DTD requiredness. Explicit malformed/
empty/nonfinite numeric tokens still reject deliberately instead of adopting
the source converter's silent fallback. One public CPU regression covers both
XML orders, strict/permissive sync/async, self/external immutable reference
values, native motion/scale, errors and retry. A formerly invalid omitted-time
skeleton fixture now follows verified source rules; malformed time remains a
negative case. 192 WebGL pixels/96 draws qualify pose motion, endpoints and
recovery in both projections and orders. Omission defaults are qualified for
these cases; broader quaternion/skinning/controllers and precision remain open.

Repeated XML pose references now retain source ordered multiplicity. Left entries
interpolate toward the first right match; absent-left poses interpolate every
right entry from zero, and exact-key sums retain endpoint jumps. Baseinfo
subtracts the first sampled reference from every explicit current entry, not
the aggregate. Native track clones/trims preserve independent/aligned lists;
optimization cannot discard scalar-equal but multiplicity-different keys.
Four CPU tests cover XML order/motion/baseinfo, boundary/cursor recovery,
native lifecycle, layout/numeric/overflow errors and public sync/async retry.
120 WebGL pixels/60 draws qualify both projections, orders and self/external/no
baseinfo. Arbitrary interpolation/JSON, weighted/deformation/normal/LOD/shadow
combinations and wider device/Float32 precision remain open. This does not close
the full animation or XML inventory gate.

Mesh pose and skeleton baseinfo now use source default Float32 Real reference
time: strictly beyond positive duration wraps, equality preserves endpoint,
negative time samples the first key and zero duration never divides. Invalid or
Float32-overflowing inputs reject rather than corrupting tracks. Four CPU tests
cover helpers, pose self/external/order and unchanged references, skeleton
position/scale, zero-duration references and public sync/async failure/retry.
An independent C++ expression probe confirms numeric rules. Sixty-four WebGL
pixels/32 draws qualify displacement and empty controls in both projections.
Double-Real/wider key-clock precision and broader renderer/
controller combinations remain open; this is not complete animation parity.

Pose offsets now follow Float32 retained-entry filtering at source `1e-6f`,
ignored-duplicate preservation and retained normal-mode consistency. All numbers
still validate; discarded zero normals need no base channel and delta overflow
rejects. Pose normal activation now requires every source pose to retain normals,
including unused/other-target/empty/discarded poses, without disabling separate
absolute morph normals. Three CPU tests cover orders, sparse data, cutoff/signed
zero/overwrite, mode errors, bad/overflowing fields and public sync/async retry.
An independent C++ expression probe confirms adjacent Float32 cutoff values.
Seventy-two WebGL pixels/60 frames qualify normal interpolation, projections,
global disable, separate morph independence and stop/restart recovery. Historical
serializer/attribute-presence variants, software/hardware, weighted/overweight,
FMA/device precision and broader renderer/controller combinations remain open.

Zero-keyframe pose/morph tracks now follow source no-op application rather than
rejecting a DTD-valid empty sequence. Target/type/duplicate identity and clip
duration survive; unused absolute pose slots and empty GPU channels are removed,
preventing Three.js r160's zero-depth morph texture error. Empty morph tracks
report no normals to the name-ordered target policy. Pose base targets without
keys reject explicitly instead of undefined interpolation; valid empty-reference
keys permit a no-op current track. Two CPU tests qualify durations, unchanged
geometry, invalid targets, duplicates/conflicts, policy/switches and public
strict/permissive sync/async failure/retry. Thirty-six WebGL pixels/draws qualify
both projections and policy switches with GL zero. Broader clock/lifecycle,
weighted/LOD/skin/batch/shadow combinations and precision remain open.

All 13 mesh pose/vertex-animation element owners now validate direct field
spellings before geometry/material allocation, including ignored repeated root
containers. Four CPU tests cover attributes/children, prototype-like names,
misplaced known children, strict allocation suppression, valid animation motion,
public sync/async modes, diagnostic order, DOM ownership and required-value typos.
Both WebGL suites retain their positive rendering evidence. DTD cardinality/order,
type-dependent mixed key content, ignored-block numeric checks and source-version
completeness remain open; this is vocabulary
qualification, not full XML or animation parity.

Pose/morph compatibility now follows per-target rather than whole-mesh type
exclusion. Distinct dedicated targets and shared-versus-dedicated data can animate
independently; same-target mixtures reject across clips in either XML order.
Unused pose definitions validate but cannot pollute absolute morph slots. Baseinfo
rebases pose tracks only. Source key presence now distinguishes absent references
from explicit zero; only explicit references subtract the sampled base, and
reference-only poses are not inserted. Two CPU tests cover orders, rebasing,
unused malformed poses, shared/dedicated motion, target mismatch, sparse keys,
interpolation/endpoints/recovery and unchanged reference clips. The extended
WebGL matrix has 288 pixels/72 two-draw frames for both orders, absent/zero keys,
self/external/empty references, motion and recovery. XML pose targets now survive
empty influence tracks: missing base targets reject, matching empty references
sample zero. Base names/numbers validate for morph-only and empty clips as well.
Two further CPU tests cover both orders, empty/missing targets, invalid inputs,
strict/permissive public sync/async rejection and corrected retry.
Wider time precision,
wider pose normals, weighted blending and LOD/skin/batch/shadow/controller
combinations remain open; this is not full vertex-animation parity.

Absolute morph normals now follow all-keyframe inclusion and the source target's
last UTF-8-name-ordered animation policy. Dense aligned GPU slots preserve base
normals for position-only clips, removing missing-attribute renderer failures.
Duplicate animation names/target handles reject. Two CPU tests cover layouts,
independent copies, XML/Unicode order, invalid inactive fields and duplicates;
21 WebGL pixels/draws qualify time/clip switches and policy recovery. Software/
hardware, wider pose consistency, mixed-type cases, weighted blending and LOD/skin/batch/
shadow combinations remain open; this is not full vertex-animation parity.

Mesh distance LOD now implements world AABB and sphere-corrected squared metrics,
source Distance/PixelCount aliases and pinned initial default/absent strategy.
Bias/alternate-camera selection, threshold equality, cloned guarded raycasting
and atomic invalid-input recovery have two CPU tests. Fifty WebGL pixels/draw
counts distinguish strategies/bias/alternate-camera/recovery in both projections;
two additional pixels qualify PixelCount. Custom/reference-view/Float32 precision,
animated bounds and wider frame/batch/shadow interactions remain open.

Explicit non-generic scene-manager requests no longer silently use the generic
graph. Source category versus named-factory semantics are retained in one
diagnostic; strict conversion rejects before scene construction. Two CPU tests
cover both dialects, ten unsupported families, defaults/case, source preservation
and public sync/async rejection without mesh requests. Generic runtime remains
backed; exterior/interior/named managers and portal/octree effects remain open.
The published 2008 TODOs do not close the versioned XML/functional requirements.

Decoded morphing trees now bind owned transition/target uniforms to native
material variants after LOD/composite selection. The source delta/LOD-threshold
operation is applied to clip-space Y after projection; geometry remains unchanged.
Seven CPU tests cover stream validation, independent/borrowed records, hooks/cache
keys, GLSL3/arrays, active versus commented stages, reserved identifiers/non-text
shaders, compiler/material-plan failure and public XML finite/zero plus
detail/composite recovery. Twenty-four WebGL pixels/six draws qualify perspective/
orthographic displacement, exact-threshold controls, zero morph and recovery.
An additional 24 WebGL pixels/six draws prove composite/detail/composite
switching with fixed geometry LOD/morph, compensated viewport/bias, independent
threshold-control vertices, recovered variant identity and unchanged borrowed
source hook/colour in both projections. Standard MeshBasicMaterial composition
is now render-qualified for this case; custom GLSL3/programs have CPU evidence
only. Default directional caster separation now has 24 surface plus 24
packed-depth WebGL pixels under XML textureadditive shadows, both projections
and finite/zero/recovery LOD. Independent counters qualify one level in each
colour/caster pass; the default caster does not inherit visible terrain morph.
Named caster/point-distance/receiver/focused/stencil cases remain open. Seam/
depth/clone/live-edit/deformation and wider controller/rollback qualification
remain open; this is not full terrain parity or release readiness.

GPU delta validation rejects Float64, 32-bit integer pointers, explicit IntType
and instanced storage before upload. Accepted floating-input arrays retain their
source storage; six invalid/eight valid CPU layouts and public XML disposal/retry
assertions qualify that boundary. Existing WebGL fixtures now render Float16 and
offset/padded interleaved Float32; eight extra pixels/two draws qualify Uint16
fallback. Arbitrary hardware/storage combinations remain unqualified.

Terrain pixel-error now retains finite signed and zero source behavior. Zero
error produces positive Infinity; zero-delta NaN thresholds skip selection, and the
source std::min(1, NaN) morph clamp returns 1. Infinite-factor cache comparisons
recompute rather than reusing NaN/Infinity incorrectly. Two kernel CPU tests
and one public XML CPU test cover repeated limits, signed zero/bounds and recovery.
Twelve WebGL pixel/draw assertions prove zero-delta suppression and negative/
signed-bound fallback followed by finite recovery. An independent C++17 expression
probe verifies the numeric rules, not whole native renderer parity. Wider morph shader/
seam/streaming and wider transform/controller/lifecycle gates remain open.

Internal TerrainQuadTree now plans source children-first LOD/morph state with
strict transition thresholds, root fallback, partial-quartet forced siblings,
default half-radius distance, last-quarter morph and float-Real epsilon caches.
Seven CPU tests include culling/unattached state, output/descriptor ownership,
invalid/cyclic/shared/sparse data, atomic overflow/recovery and 8,001 nodes at
depth 2,000 using iterative traversal. A new non-morphing XML/geometry binding
uses tuningMaxPixelError, physical viewport, FOV/bias and page-frame
eye/frustum. Four CPU tests cover integer/descriptor validation, converted units,
orthographic/LOD cameras, direct final-group global error, hidden meshes and
multi-page atomic cache/visibility rollback. Ten WebGL pixels and draw counts
qualify errors 2/4, distance/bias/viewport changes and exactly one selected LOD.
Wider morph/seam integration, numeric precision, streaming/ray-box behavior,
nonuniform/model/cross-scene globals and clone/shadow/controller combinations
remain gates. No terrain-wide support claim follows from those cases.

XML tuningCompositeMapDistance now controls decoded terrain material techniques
before render collection using the pinned default distance_sphere formula,
clamping sphere-interior distance, dividing by camera LOD bias and selecting the
composite at equality. Adapters supply resource/bound descriptors, not selection
callbacks; explicit thresholds cannot be silently ignored. Five CPU tests cover
signed int/descriptor validation, page translation, uniform conversion, alternate
LOD camera, atomic overflow/recovery and unused-material rollback. Twelve WebGL
pixels qualify bias and XML thresholds 4/6/zero. Custom strategies/reference view,
nonuniform frames, clone/shadow/material/controller interactions remain open.
Broader tuningMaxPixelError and decoded morph/seam support remain incomplete; this
qualification does not close the full terrain gate.

Terrain holders no longer apply unsupported generic transforms or visibility
in permissive mode. Standalone rotation processes every source block in OgreMax
radians, independently of the surrounding dialect; group pages retain grid-only
placement. Two added CPU tests cover sync/async roots in both dialects, preserved
metadata, strict errors, malformed overwritten rotations before adapter I/O and
empty-final reset. Six WebGL pixels qualify rotation and ignored-field effects
on adapted geometry. Broader composite/pixel-error tuning, seams, quadtree
LOD/morph behavior and source no-dataFile rotation lifecycle remain open.
An additional CPU test qualifies eight nested/overwritten rotation spelling
families in both dialects, strict sync/async pre-adapter rejection, exact-once
permissive diagnostics and positive quaternion/axis/Euler/nested forms. Primary
terrain tuning references and the required decoded-data/controller boundary are
now documented in TERRAIN.md; pixel-error qualification remains partial.

Camera grammar now checks scalar names, direct children and nested transform/
clipping/target fields before projection construction. Every repeated block is
checked structurally, including DotScene fields ignored by its numeric reader.
All OgreMax target vectors are parsed for malformed numbers without resolving
references, so replaced model cameras cannot hide malformed target descriptions.
Final target resolution avoids duplicate camera diagnostics. Two CPU tests cover
23 typo/unsupported/prototype-name families in both dialects, strict constructor
suppression, a positive extension/data fixture, public sync/async roots, replaced
model cameras with no dependency I/O and exact-once target warnings. Existing
WebGL camera/target pixels remain the rendering evidence. Historical exporter
version completeness, application-data pre-allocation, cross-field validation
and broader target/controller defaults remain open; see CAMERAS.md.

Camera look/track targets now share the fixed-world-Y orientation constructor
with explicit OgreMax normals. Vertical targets preserve the nonunit source
quaternion; coincident targets leave orientation unchanged. Parent orientation
is removed without normalizing the raw camera result, independently of scale.
Overflowing target differences fail before replacing orientation and recover on
later valid updates. Two added CPU tests cover both projections/signs, rotated
scaled parent motion, one-shot/coincident/tracked updates, helper input ownership,
sync/async scene/model paths and overflow preservation/recovery. Forty-eight
WebGL marker pixels qualify both roots/projections/signs, look/track targets and
coincident tracking. DotScene retains its native lookAt/up compatibility. More
controller ordering, custom fixed-yaw settings, clone and reflection/target
interactions and source-version/precision boundaries remain unqualified.

Reflection consumers now obtain imported camera orientation by composing its
normalized parent-node orientation with raw camera-local quaternion, not by
decomposing the inverse-view matrix. Source reflection-arc composition retains
that magnitude. Two CPU tests qualify both imported projections/signs, rotated
nonuniform parents, independent return values, unchanged sources and native
camera compatibility; native decomposition can be nonunit under shear, while
its existing reflection carrier remains normalized. X-mirror assertions retain
the non-rigid source carrier; Z-mirror assertions allow a singular eye carrier
with a separately invertible view. Eight XML WebGL shader pixels distinguish raw
quaternion magnitude, carrier diagonal/determinant and invertible view for both
signs/projections and X/Z mirrors, at source depth 4. Singular carrier update
hooks and recovery to a nonsingular carrier have CPU assertions. One added public
runtime test throws during singular rendering, proves renderer hook/raster/
clipping/visibility restoration, then retries and changes the live mirror using
the same private camera without changing its source. Further singular-carrier
material/consumer combinations, nested reflection sources, animated target
changes and broader billboard/shadow/controller consumers remain unqualified.

Model cameras now follow LoadCamera/CreateCamera's stored-field order rather
than scene XML setter order: only the final direction is applied after rotation.
Pinned OGRE Camera::setDirection leaves orientation unchanged for a zero vector.
Scene cameras retain their preceding setter, whereas a final model zero retains
the stored rotation. DotScene keeps its existing zero-direction error. Three
added CPU tests qualify sync/async loads, nested instances, both XML orders,
explicit/signed zero, empty normals and overwritten malformed/nonfinite numbers.
Six WebGL red/green samples distinguish source order and zero-vector behavior.
Explicit nonvertical normals also follow Math::lookRotation's fixed-Y basis,
rather than shortest arcs. One added CPU test checks independent right/up/back
axes, prior roll, reversed/nonunit/tiny and near-vertical directions in both
readers, while DotScene remains unchanged. Four WebGL marker pixels prove that
right/up offsets render at hand-derived coordinates in scenes and models.
Exactly vertical directions now retain source degenerate-basis quaternions,
without camera-local normalization. Camera view uses the source transposed
rotation, after multiplying parent orientation by the raw camera quaternion;
matrixWorld remains its mathematical inverse for native Three.js consumers.
Two added CPU tests and updated basis assertions qualify signs/projections,
sync/async scene/model paths, nonunit factors, parent translation/scale/rotation,
clone, live replacement, native unprojection and rays. Sixteen WebGL samples
distinguish source marker axes and depth 4 from inverse-rotation depth 8.
Other historical constructor defaults, float overflow/underflow and
broader target/controller/version combinations remain release blockers; this
does not establish complete camera parity.

Ordinary entities now share description validation with replaced model entities,
including field names, flags/TRS/buffers and sparse repeated subentity vectors.
Parsed policy/override results are reused during mesh creation, so diagnostics
are not duplicated. Two added tests cover ten malformed families in scene/model
roots, sync rejection, no mesh I/O before error, exact-once permissive warnings
and DotScene degree/ignored-order compatibility. Explicit manager members keep
their reduced source behavior and named static/instanced references remain
strings, not booleans. Both WebGL suites still qualify existing entity/batching
pixels. Resource mounts/material discovery may precede ordinary description
validation; this does not promise whole-document no-I/O. See ENTITIES.md for
that boundary and remaining exporter/LOD/material/controller qualification.

Plane scalar/direct-child/vector field names now follow LoadPlane's source
vocabulary and are validated before geometry/material creation. Unknown
position/rotation/scale children do not become plane setters; placement remains
on the owner and geometric normal offset uses distance. Two added tests cover
seven typo/unsupported families in both dialects, replaced vectors, strict
no-allocation and public scene/model/replaced-description paths. The model
attachment WebGL nearer distractor now uses actual source distance=-1 rather
than an ignored position child. Omitted normal/up defaults now have the source
constructor correction and 336-pixel matrix above; the marked omitted-parallel
fallback remains a local extension. Source-version completeness and broader
material/controller cases remain open.

Entity/plane buffer policies now follow every OgreMax setter, independently
selecting the final vertex/index block and resetting empty/omitted usage/shadow
fields to source defaults. Earlier invalid blocks still fail; the DotScene-only
compatibility extension keeps first-child selection. Two added CPU tests cover
repeats, resets, empty attributes, both error positions, typo diagnostics and
scene/model entity/plane geometry isolation. Real WebGL allocation calls prove
both final dynamic hints reach DYNAMIC_DRAW; vertex and index bufferSubData calls
and four red/black pixels prove post-upload position/index edits. GPU morph/skin,
LOD/batch combinations, other usage/device combinations, OGRE CPU shadow-copy
allocation and access restrictions remain unqualified; see BUFFER-USAGE.md.

Model bone attachments now select the final movable child before material and
mesh dependency discovery, following OgreMaxModel::LoadBoneAttachment. Empty
slots and transform children survive, and selection leaves the input DOM intact.
Two CPU tests qualify all six movable families, no stale resource requests,
strict/permissive attribute typos and model-versus-scene separation. The scene
reader creates every movable, so its existing multi-object test is retained.
A public model-instance WebGL pixel distinguishes the final red plane from an
overwritten closer blue plane. Scene attachment movables now snapshot cumulative
TRS at their XML position. Consecutive movables with no intervening setter share
an anchor; later setters cannot change earlier objects. The complete original
transform list is still validated, including malformed trailing setters. Two
additional CPU tests prove snapshot independence, cumulative state, empty slots,
live bone motion and errors; two hand-positioned WebGL samples distinguish red
and blue objects despite a final far-away setter. Model final-transform and
DotScene first-transform paths remain separate. Replaced model object description
validation is qualified for the implemented converters below; complete field/
source-version inventory and cross-controller attachment lifecycle remain open.
This is not complete bone-attachment parity.

Attachment grammar now validates name/bone and direct TRS/six movable families
on independent XML copies before material/model/mesh discovery. Unsupported
direct nodes/model instances/animations are rejected strictly or diagnosed and
removed permissively, preventing accidental object creation and dependency I/O.
Transform field and nested rotation axis/angle spelling mistakes are covered.
Three additional tests include twenty scene/model structural cases, strict
no-I/O assertions, permissive stale-material/mesh/model suppression, source
preservation and descendant-first nested-copy selection. That structural
qualification does not imply source-version completeness.

Replaced model movables now pass the real scene converters in an isolated CPU
scope before slot removal. No borrowed material resolver, mesh/material/template
I/O, adapter, target binding or bone lookup runs. Deferred entity descriptions
validate flags, TRS, application data, buffer policies, sparse repeated subentity
overrides and nested attachment descriptions. The same subentity-vector parser
is used by actual loader application. Three added tests cover ten malformed
replaced descriptions, three strict/permissive typo cases, positive conversion
for all six families, nested errors, source preservation and exact cleanup.
Billboard geometry/material ownership is now registered immediately, so success
and late conversion failures dispose every temporary resource once, never a
borrowed material. Renderer validation remains the public last-object WebGL
pixel; preflight does not prove all historical fields, mixed-representation
semantics or renderer/device behavior.

Raw reflection retains hand-derived nonunit/oblique and orthographic matrix
assertions, inverse-view versus reflected-source-eye distinction, input
preservation and singular/output-specific overflow tests. Owned camera hooks,
source-eye shader translation and reflected face winding now connect to XML RTT
rendering. Six public-loader pixels prove nonunit depth, eye, winding, lateral
orientation and live recovery; CPU tests prove hook and forced-shadow restoration.
Derived orientation now uses the source world-up fallback, with oblique,
rolled/live and rotated/scaled-parent CPU cases. An oblique XML WebGL shader
callback distinguishes derived forward from the inverse-view basis. Wider
oblique/orthographic rendered views, orientation-consumer interactions, cloning
and broader controller/material combinations remain open; see
[raw reflection integration](RENDER-TEXTURES.md#raw-reflection-view-and-shader-eye).

Camera-specific buffer winding now isolates ordinary nested cameras and composes
reflected controllers once, including same-camera re-entry. Five CPU winding
tests cover nested failures, buffer argument forwarding and exact hook restoration.
Logical viewport/scissor restoration now precedes framebuffer binding; CPU
success/failure tests distinguish canvas from target-owned settings. Two public
XML WebGL pixels qualify ordinary and reflected renders in a reflection's scene
callback, with the outer oblique pixel preserved. Object/material callback
clipping has the additional qualification below, not implied by winding alone.

Physical raster capture/restoration now also covers post-binding manual viewport/
scissor overrides without changing borrowed target defaults. Four unit tests and
one RTT rejection/recovery test cover independent snapshots, invalid/context-loss
samples, native vector-cache updates, face/mip forwarding and binding failures.
WebGL pixel-ratio-2 success/failure cases preserve logical and physical settings,
current viewport and default target properties; four blue/black clear pixels
prove the restored scissor mask. Context loss during binding cannot establish
successful GPU restoration and remains an explicit runtime error boundary.

Camera clipping scopes now refresh the parent projection after a nested render,
before its next buffer draw. Six CPU tests cover native setup/counter/flag
restoration, shared clients, plane counts/local policy and refresh errors. Eight
public XML pixels qualify object/material callbacks with inherited or empty
nested global planes; a closer outside-plane red distractor proves clipping
counts are restored. Refreshes use an empty native scene, with no geometry,
clear or shadow draws, but incur native setup and possible target maintenance.
Intentional mid-render policy edits, saved-native-function bypass, shader-build
callback nesting, wider local clipping, transmission/multisample interactions
and private render-list recovery after arbitrary native exceptions remain open.

Directional/spot alignment now also retains source normal magnitude and uses
parent orientation independently of target position, parent scale and local
light rotation. CPU raw/unit matrix, default/dialect/clone and invalid-direction
preservation assertions pass; existing nonunit-normal directional/spot WebGL
pixels pass unchanged. Native application lights retain target-derived unit
alignment. Native illumination, broader spot clip/roll cases and source-bound parity remain open.

Directional XML uniform aiming, focused caster extrusion and plane-optimal
homogeneous direction now also use the parent-rotated source normal. Four
public-loader CPU setup cases verify unchanged shadow matrices under nonuniform
parent scale/local light rotation, effective parent orientation, unchanged source
normal/target and invalid-direction preflight preserving configured state. Four
paired WebGL cases retain dark/lit shadow pixels under those transforms. This
closes directional shadow aiming for these cases, not native illumination,
broader spot clip/roll cases or full visible-bound equivalence.

Spot XML uniform/focused/LiSPSM orientation now uses a detached source-parent
direction and owned projected controller; native application spots retain their
target-based hook. CPU tests qualify matrix/parameter ownership, scale/local
rotation invariance, effective parent rotation, disabling and invalid-direction
preflight. Three paired WebGL ShadowMaterial cases preserve exact black/white
mask pixels before/after nonuniform parent scale/local light rotation; the caster
is hidden in the main view, not the shadow pass. This isolates camera projection
from native cone illumination. Source near/range/infinite clipping now has the
additional qualification below; roll, derived position under sheared ancestors
and native illumination remain unresolved.

Spot XML uniform/focused/LiSPSM clips now follow active-view world near and
converted attenuation range independently of shadow coverage. Zero range uses
pinned OGRE infinite-depth math, not a nonfinite Three.js perspective matrix.
Hand-matrix, orthographic/scaled-view, units, typed/limit and public-loader
finite/infinite/refit/rollback/restoration assertions pass. Six paired WebGL
ShadowMaterial cases verify finite/infinite camera fields and exact black/white
mask pixels under scale/local-rotation changes, without asserting zero-range
illumination parity. An active view is now required for XML spots; native lights
without one retain r160 clips. More axis/roll, clipping-edge/material/technique
and sheared source-position cases remain open.

Nested imported XML node transforms now have eight point/spot setup cases
qualifying light position against independent component arithmetic: two rotated,
nonuniform levels yield (2,0,4), not the naive sheared-matrix (2,4,5), then
(2,2,4) after moving the inner parent. CPU shadow matrices match independent
flattened scenes under an asymmetric view. Eight paired WebGL ShadowMaterial
cases verify exact black/white pixels and the moved shadow under a symmetric
view. Source local positions remain unchanged. The source's strict nearest-LVS
selection can choose a different tied vertex and map orientation after tiny
rounding differences; these pixel cases do not establish universal tie/precision
parity. Application-native/manual ancestry, more transform arrangements,
native illumination and shadow/controller ownership combinations remain open.

## Scope and evidence rules

Movable reflection equations now derive from current source coefficients,
orientation and position without inherited scale. CPU quarter-turn/scale,
normal/distance mutation, malformed type/string/zero/overflow and renderer
restoration/recovery cases pass. Four WebGL RTT pixels remain red through a
parent-scale change, then become green under coefficient/translation changes.
This qualifies unit-normal reflections; OGRE's nonunit raw reflection matrix
is not yet reproduced by the loader's normalized camera path.

Plane geometry now preserves source raw-normal distance translation, independently
normalized explicit up vectors without projection, and the direct source-normal
stream for skew frames. CPU positive/negative distance, skew buffer and exact
65536-vertex cases pass; excess tessellation and malformed/float32-overflow fields
fail, including overwritten vectors. Combined vertex overflow rolls back generated
geometry without disposing caller materials. Eight scene/model WebGL pixels qualify
occlusion, skew footprint and normal-stream cases. Omitted vector constructor
defaults, movable-plane lifecycle/RTT and broader material/precision combinations
remain open; see [plane contract](PLANES.md).

Node `lookTarget` parent/local directions now omit inherited scale, matching
pinned SceneNode::lookAt/setDirection. Source-default non-fixed-yaw shortest-arc
orientation retains current roll; coincident targets are no-ops and near-opposite
directions use the source 0.00005 squared-sum/current-local-Y rule. CPU tests
qualify scale independence, roll, zero direction, threshold sides and overflow
preservation/recovery; three WebGL pixels prove parent/local marker alignment
and roll. Camera view construction is unchanged. This closes those cases, not
cross-controller ordering, all angle/precision limits or post-install clones.

The ordinary node rotation path now uses pinned Vector3::getRotationTo length
products, float-Real absolute parallel epsilon and relative antiparallel fallback
instead of Three.js setFromUnitVectors. Both-dialect nonunit XML, both fallback
axes, threshold sides, product overflow/underflow and a tracking transition have
CPU assertions; three distant-marker WebGL pixels qualify the nonunit cases.
JavaScript arithmetic remains, so this does not claim bit-exact source float
execution, other OGRE Real configurations or exhaustive precision parity.

The requested release covers all OgreMax XML behavior in Three.js, comprehensive
JSDoc, robust malformed-input and boundary tests, 100% production lines/branches,
updated version/changelog/licence, and a verified commit and push.
Adapters are permitted for non-XML resources, not as substitutes for XML semantics.
The supplied audit describes defects at the old upstream commit; its proposed
architecture is background material, not an instruction overriding the request.

Evidence categories must remain separate:

- **Absent:** no implementation or explicit rejection of a valid feature.
- **Different:** data is parsed but its effect differs from the source renderer.
- **Unqualified:** implemented, but the relevant positive behavior is not proved.
- **Qualified case:** a concrete fixture and assertions verify a stated behavior.

A successful rejection test is not a qualified positive-format case. Metadata
retention is not functional support. Code coverage is a separate release gate.

## Remaining implementation and qualification work

The point rendering prerequisite now has internal projected/native caster and
receiver variants. CPU assertions qualify renderer matrix ordering, active
caster light, caller hooks/cache keys, pre-expanded loops and clone identity.
A separate `npm run test:browser:point` fixture renders moving green projected
and stationary red native point shadows, reverses their light order and restores
the native cube atlas without changing the asserted pixels or generating GL
errors. Its plane-optimal camera/viewport controller now comes from production:
CPU tests prove one-view prepare/commit separation, planned/restored atlas
extents, active-view changes, marker restoration and application ownership.
The WebGL recipe no longer duplicates that controller. XML point planeoptimal
now binds it with owned material variants and planned map sizing. Public loader
CPU tests prove square allocation/native restoration and preflight of larger
native atlas limits. Material-array edits, caller distance overrides, overlay
and modulative shader composition, invalid/null adapters and allocation rollback
with absent/present contexts have assertions. A later overlay clone failure
preserves a previous configured view and disposes only new resources. The
public `parseAsync` WebGL scene proves moving XML point shadows with OGRE
attenuation/colour conversion and reordered mixed native/projected lights.
That case also fixes locally scoped attenuation shadow factors under GLSL
loop unrolling. Broader point LiSPSM combinations, more
materials/deformations and broader lifecycle combinations remain open.

XML point uniform now follows source view-oriented 120-degree perspective,
including the setup-omitted default. Source range clips independently of XML
shadow coverage; zero range uses pinned infinite-depth coefficients. CPU tests
prove a hand matrix, targets, units, parented/orthographic views, vertical aims,
typed inputs, numerical limits and owned camera-parameter restoration. Public
loader tests qualify unit conversion, missing-view preflight and disabling.
Three WebGL cases prove moving-caster/mixed-native-light pixels and square maps
for explicit/default uniform XML under OGRE lighting and infinite depth under
the native-lighting option. The latter deliberately does not claim OGRE
zero-range illumination equivalence. Source axis/roll conversion, deforming
geometry and broader material/technique/view cases remain unqualified.

XML point uniformfocused now uses the source 120-degree default camera and
positional B/LVS construction before oriented unit-cube fitting. Public-loader
CPU assertions check explicit scene-body clip extrema, light-relative view,
camera update protection, separate moved-bound/view refits, empty fallback,
uniform/disabled restoration and transform/aim preflight preserving configured
state. A public XML WebGL case proves moving point-shadow pixels and mixed
native/projected light ordering with a square map and no GL errors. More
materials, deformations, axis/roll conversion and infinite/clipping-edge pixels
remain unqualified; this is not full projection/technique combination coverage.

Directional/spot XML LiSPSM now uses the pinned constructor defaults (simple
NOpt, adjustment 0.1, threshold 0.451 radians), including omitted/empty setup
types. A hand-derived matrix, alignment limits, fitting, actual setup/view
transitions and malformed/overflow cases have CPU assertions. Static directional
and spot WebGL scenes prove dark/lit pixels for explicit/omitted/empty setup
types. Point LiSPSM now has raw-direction/warp and public-loader clip-extrema, default-selection, receiver/view refit, rollback and restoration CPU assertions, plus four moving-caster/mixed-light WebGL cases;
dynamic geometry, more materials, camera-unit/orthographic/infinite-far pixels
and combined techniques are not yet qualified.

XML plane-optimal now connects its source-derived homography and ordered
footprint to directional, spot and point shadow cameras. CPU tests verify source
affine depth rows at infinity, active-view and setup-switch lifecycle,
small-footprint retention, disabling without a view and six axis/unit cases.
Static directional and spot WebGL scenes each prove dark/lit receiver pixels.
Public XML point WebGL pixels also prove a moving plain caster with a native
external point light. Deforming geometry, horizon rendering and broader
material/technique combinations remain unqualified.

The [billboard field ledger](BILLBOARDS.md) now identifies source defaults and
loader extensions separately. Repeated fields, joint individual dimensions,
zero pool size and default/mirrored rectangles have CPU boundary/dialect
assertions and ten positive WebGL scene/model pixels. The single-renderable
ordering, arbitrary shader/material and broader attachment/shadow gaps remain.

The non-integrated additive and modulative receiver XML name now also binds
an explicitly adapted transparent Three.js ShaderMaterial. CPU tests cover
companion-script lookup, ownership and restoration; WebGL pixels verify its
projected mask in both modes. This closes the adapter binding for that opaque
Mesh subset, **not** automatic OGRE GPU-program translation, arbitrary
transparent/multipass surfaces, or the shadow-technique/projection gaps below.

Mesh `<faces>` and generated LOD `<lodfacelist>` subtrees now check direct
container/face names and attributes against the pinned mesh DTD. Strict and
permissive human-typo tests, plus a public-loader generated-LOD fixture,
qualify spelling validation without claiming full DTD cardinality. Adjacency
assembly now has the separate evidence in [PRIMITIVE-TOPOLOGIES.md](PRIMITIVE-TOPOLOGIES.md).

| Area | Current blocker | Evidence required to close it |
| --- | --- | --- |
| Complete XML inventory | The pinned mesh (38 elements), skeleton (20) and DotScene (42) DTDs now have initial [mesh](MESH-XML-INVENTORY.md), [skeleton](SKELETON-XML-INVENTORY.md) and [scene](DOTSCENE-XML-INVENTORY.md) field ledgers, each checked for all attribute names/defaults. A first [OgreMax extension ledger](OGREMAX-XML-INVENTORY.md) records source-derived paths; `entity`/`plane` buffer policies now parse their five source values and defaults, with Three.js draw hints, but OGRE shadow/readback semantics differ. Scene axis/numeric-unit behavior now has a nine-case CPU matrix and paired WebGL pixels for all three axes; `unitType` remains descriptive. The ledger is **not** yet a field-complete OgreMax inventory. The light attenuation `quadric`/`quadratic` dialect difference is resolved | Element/attribute/default inventory tied to pinned DTDs and OgreMax readers, with a behavior/test mapping for every entry and explicit resolution of remaining dialect differences |
| Rotation dialects | OgreMax source `qx` → `axisX` → `angleX` precedence, radian values and six Euler axis orders now map to Three.js. DotScene `qw`/`x,y,z,w` forms and default-degree XYZ remain distinct. Six-order numeric tests, malformed/orphan cases, nested scene assertions and a rendered `zxy` plane qualify the core paths. Lax malformed source `order` values are rejected intentionally | Cross-object model/skeleton/billboard/attachment fixtures, non-default OGRE angle-unit policy if it is exposed, and complete field validation without silent fallbacks |
| Shadow techniques | XML stencil activation remains absent; combined additive HDR/modulative frame controllers are implemented but unqualified. Automatic modulative materials/combinations remain partial. Both integrated texture-mode names now configure native depth shadow maps without an automatic receiver pass. CPU lifecycle/preflight and companion-script adapter tests plus Phong/Basic and application ShaderMaterial WebGL pixels prove this boundary, but OGRE integrated caster colour texture, arbitrary shader programs, light-index sequencing and transparent/multipass combinations remain unqualified | Positive scene fixtures and renderer assertions for each documented technique, including transparent and multipass interactions |
| Shadow projections | Directional and spot uniformfocused have source-derived clipping, matrix and static WebGL pixel tests; spot setup-switch restoration is tested. Dynamic morph/skinned/instanced bounds follow current vertices/matrices in CPU tests; moved morph, skeletal and instance casters each have a two-position directional WebGL pixel regression. OGRE visible-bounds equivalence and other combinations remain unqualified. Outer `shadows/@planeX/Y/Z/D` are now recognized and finite-validated as in the reader, including under a uniform setup. Directional/spot planeoptimal now has source-derived homography, footprint and infinity-point depth assertions, setup-switch/active-view/axis/unit CPU cases and static dark/lit WebGL pixels. Directional/spot LiSPSM now has default simple-NOpt warp, hand-derived matrix/alignment CPU tests, active-view/setup restoration and static dark/lit WebGL pixels. Point planeoptimal now has owned material/map integration, CPU preparation rollback and public-loader moving-caster WebGL pixels with mixed native/projected light ordering. Point uniformfocused now has public-loader clip-extrema, bounds/view refit, fallback/restoration assertions and moving-caster/mixed-native-light WebGL pixels. Point LiSPSM now has raw-normal alignment, public-loader clip/default/refit/rollback/restoration CPU assertions and four explicit/omitted/empty/nonunit-normal moving-caster WebGL cases; point uniform now uses source 120-degree projection with CPU camera/clip/ownership assertions and explicit/default/infinite-depth WebGL cases; broader axis/material/deformation cases remain open | Source-derived bounds, camera/matrix and pixel tests for every light/setup combination, including units, dynamic geometry and clipping boundaries |
| Lighting | Imported point/spot distance and cone attenuation activate after assembly; separate diffuse/specular is qualified for point/spot/directional Phong/Standard pixels, including additive/modulative shadow cases. Repeated OgreMax light colours now fully replace RGB, while cone/attenuation fields carry omitted values and final normals win; CPU dialect/limit cases and paired WebGL spotlight pixels qualify this order. Rect-area lights, dynamic graph changes and other combinations remain unqualified | Prove remaining light families, mutation/clone lifecycle, materials and shadows against source semantics |
| Animation controllers | XML node multi-action TRS composition is implemented and qualified for weighted order, initial pose, instance isolation, overflow rollback and a rendered pixel; post-install cloning, transitions and cross-controller lifecycle remain unqualified | Source-derived tests for remaining transitions, linked sources, cloning and independent controller lifecycles, with numerical and rendered assertions |
| Geometry shading | Packed colour, half/integer UV and tangent/binormal streams have the source/CPU/WebGL evidence in the mesh ledger; complete program/material/device combinations remain unqualified. All ten operations now have [source assembly, generated LOD and animated batch/RTT evidence](PRIMITIVE-TOPOLOGIES.md): base line-adjacency faces are ignored, nonempty triangle-adjacency faces lack a pinned encoding, and external geometry programs remain adapter-owned. XML extremes drive nearest-point transparent ordering, but complex interleaving remains unqualified | Formal positive rendering regressions for every applicable vertex channel/type/dimension and topology; exporter-version evidence for any additional indexed dialect, and explicit program/controller/device qualification |
| DotScene entity batch references | `entity/@static` freezes world transforms and merges compatible same-material/flag/layout surfaces; `entity/@instanced` merges compatible entities of one mesh into native shared draws with live node transforms and visibility. CPU tests catch a distinct-submesh multipass collision and verify animated instance/static poses. WebGL pixels and draw counts qualify two static/two instanced entities with a simple additive second pass and linear node translation. Explicit static/instanced managers apply source-default `castShadows=true` and main render queue (50), accept overrides and restrict `batchCount` to instanced managers. Their temporary nested entities read mesh/TRS/subentity materials without accidentally applying ordinary entity flags or material overrides; synthetic `entity/@static` and `@instanced` batches still retain their source entity flags. Reversed background/main queues produce reversed translucent WebGL pixels for two explicit static managers. `origin`/`dimensions` assign submeshes to OGRE ten-bit cells by greatest bounding-box overlap; `renderAtDistance` filters all members with the cell's shared centre/radius. CPU tests cover shared/separate cells, ties, negative/degenerate bounds and grid limits. Native frustum checks use the same region sphere for every member. Compatible explicit static triangle surfaces merge per cell/material. Explicit instanced surfaces now merge per cell/material and compatible vertex/index layout. Identical shapes use native instancing; unlike shapes use one dynamically rebuilt draw with independent source matrices and visibility. CPU layout/ownership/motion/nested-distance cases and WebGL pixels/draw counts qualify both identical and mixed-shape cases, including movement. Full OGRE LOD, shader-instancing performance, shadow and multipass combinations remain unqualified | Source-matched mixed-geometry LOD/animation/shadow combinations and remaining pass-state/culling behavior |
| Scene/runtime combinations | DotScene terrain-group pages distinguish their grid-only XML dialect from OgreMax standalone terrain; the latter applies source `renderQueue` and rotation to adapted world geometry, with CPU assertions. A standalone terrain lacking `dataFile` produces an empty holder without requiring an adapter; group pages still require it. Source `lookTarget` explicit-position precedence and world-space node versus target-local camera `trackTarget` offsets have numeric moving-target tests and strict/permissive invalid-field cases. Camera targets use source-specific world-space aim and ignore `localDirection` for orientation, with nested-parent/rotated-target assertions and red/green WebGL pixels across target rotation. OgreMax camera `rotation`/`normal` source order has two-way CPU and WebGL red/green proof. Repeated camera clipping follows source last-write/reset semantics with CPU boundary and invalid-input tests. Camera movable flags are validated and kept separate from the Three.js viewport filter, with clone/malformed CPU and WebGL pixel evidence; scene-query integration is still unqualified. Node visibility retains source local/tree scope and treats `visibility="false"` as default, with hierarchy assertions and five WebGL pixel pairs. Repeated transforms follow OgreMax last-write versus DotScene first-child behavior, with CPU and two-dialect WebGL pixel evidence. Terrain tuning and portal/octree behavior remain unresolved; cross-controller target interactions and nested camera views remain unqualified | Source inventory first, then tests proving their actual defined effects; source TODOs cannot alone establish support |

| Billboard render-list parity | Internal direction/distance order and group/individual bounds retain their existing controls. Cross-object transparent sets now sort by owner depth, remain contiguous and submit quads pass-major alongside primary-extrema drawable streams within XML queue/priority. Twelve transient CPU checks and128 exact nonempty native WebGL frames qualify direct/enclosing-scene routes, two sets plus a surface, sort modes, passes, priorities, motion and camera reversal. Native draws remain separate; full RTT/custom shader/device/exporter equivalence and final formal tests remain open | Source-matched RTT/device/custom-material fixtures and the deferred complete formal suite; single-draw performance equivalence is not inferred from composition |
| Entity rendering distance | XML `entity/@renderingDistance` now filters all mesh subrenderables from one source base-mesh radius; CPU tests cover radius cutoff, scaling, static bounds despite morph pose, attachment independence and visibility restoration. A two-submesh WebGL scene checks colored pixels and draw counts on both sides of the threshold. The optional `renderAtDistance` integration path remains required | Qualify static/instanced batches, manual LOD substitutions, nested/secondary views and shadow-camera distance policy against OGRE |
| Materials and external boundary | Built-in material-script parser is partial; shader/material combinations remain unqualified. OgreMax `externals/item` XML retains typed descriptors and routes non-material payloads through explicit adapters; repeated `file` children select the final reference, including empty names. Material items now fetch only that final nonempty reference, with a no-stale-I/O integration test. Repeated `boundingVolume` blocks preserve source face-array resize, size retention and indexed face overwrite; repeated `noteTracks` blocks replace the structured array, including an empty final block. Repeated `userDataReference` accepts an empty final ID, while `userData` uses the first direct text node and retains previous text if absent. Final tracks, text and reference reach adapters. CPU/adapter tests cover sparse/surplus and invalid overwritten blocks. Arbitrary item-specific rendering and callback semantics remain application-defined. Named `shadowCasterMaterial` binds an adapted Three.js depth/distance material, with CPU lifecycle and a shadow-removal WebGL pixel. Named `shadowReceiverMaterial` binds an adapted ShadowMaterial or transparent ShaderMaterial second pass for opaque Mesh receivers under non-integrated additive and modulative shadows; CPU lifecycle/script-name tests, source-sharing assertions for morph/skin/instances, cloned-Mesh ownership recovery and moving projected WebGL pixels qualify this subset. Seven additional historical OgreMax RTT colour-format names now parse, with CPU allocation tests and four representative WebGL pixels; `PF_DEPTH` now uses a true 1D/2D depth texture with CPU binding and moving-plane WebGL pixels; cube/volume depth now has the documented scalar Float32 conversion with targeted diagnostics, not native comparison storage or full source/device qualification | Implement and render-qualify automatic OGRE GPU-program translation, transparent/batched surfaces, whole-scene/skinned clone lifecycle and unsupported techniques, plus remaining approved non-XML adapter contracts; verify all XML-side bindings and device-specific RTT formats |
| Validation and ownership | Billboard fields and shared nested application data/notes now produce diagnostics or strict errors, each with 16 typo fixtures. DotScene terrain group/page names, standalone `dataFile` and unknown page children are also validated in strict/permissive fixtures. Cross-field rotation validity, other XML families and partial allocation rollback are not exhaustively checked | Invalid/misspelled field fixtures, dependency failures and ownership/disposal assertions across all parsers |
| Three.js qualification | Only r160 is declared and tested | Keep the supported version range honest; broaden it only after running the complete relevant suite on additional versions |

The entity subentity path now applies the source reader's per-block vector
resize and `min(XML slots, mesh slots)` limit. Only effective slot names can
trigger companion-material I/O; DTD-optional empty names and sparse vector
slots use the OGRE default material. CPU tests cover duplicate/surplus slots,
empty resets and typo handling; the existing two-slot WebGL fixture still
passes. This closes those entity-field cases, not the remaining material,
animation, LOD or batch combinations.

The pinned DotScene DTD's subentity queue/priority attributes are now accepted
by strict validation and applied as a Three.js extension. CPU malformed and
priority cases plus reversed translucent WebGL pixels qualify this extension;
the historical OgreMax reader itself ignores these two fields. This does not
establish general transparent or multipass queue parity.

Material preflight now traverses every repeated `externals` and
`renderTextures` container. It selects each target's final `materials` block,
matching RTT binding, so overwritten material names cannot force stale
companion-script I/O. Public-loader tests prove a late explicit script and a
late RTT binding; this does not qualify arbitrary RTT/material combinations.

Shadow material preflight now selects each active sibling block's final
`shadowTextures` names. Cleared or disabled names no longer trigger stale
companion-script requests; active earlier/later sibling names still load.
Adapter and no-I/O tests qualify dependency selection only, not arbitrary
shadow techniques or programs.

The published queue parser defaults an omitted value to `main` (50). Imported
ordinary movables now use that group rather than Three.js order zero. CPU
fallback/priority cases and matched omitted-versus-explicit-main WebGL pixels
under a background translucent surface qualify the default. Multipass and
cross-object ordering remain separate work.

Two-level OgreMax `modelInstance` references now have a public-loader fixture
loaded twice: both instances share cached XML text but keep separate animated
leaf nodes and tracks. A six-pixel WebGL before/after matrix verifies that only
the selected leaf moves. Empty, missing and misspelled `modelName` on an
instance fail with `E_XML` rather than silently creating an empty holder.
Other nested reference types, cross-model target links and failure ownership
remain unqualified.

Real `node`/`modelInstance` attributes now check the pinned DotScene names plus
OgreMax `modelName`/`visibility`; permissive diagnostics and strict errors cover
five human misspellings in both dialects. `isTarget` requires a boolean token,
is retained as a typed flag (including the DTD true default), and survives
cloning; a false flag does not invent a prohibition on named target links.
Its renderer/target-selection effect remains unqualified. A synthetic model root is exempt
because it carries model-level exporter metadata, while its child nodes are
still validated.

XML rectangular lights now initialize the required Three.js LTC textures and
apply source `normal` direction. CPU dialect/invalid-input cases and paired
PBR WebGL pixels qualify forward versus backward illumination. Area-light
shadows, OGRE-specific attenuation/specular and combined transform semantics
remain open.

The XML side of adapted particle systems now propagates receiver, mask, query
and queue settings to drawable children and uses a shared system distance
bound. CPU malformed-field, raycast and near/far/layer WebGL pixel tests
qualify the static-geometry subset; dynamic emission bounds, attachment/shadow
combinations and non-XML script decoding remain distinct work.

OGRE material scripts now map `separate_scene_blend` and
`separate_scene_blend_op` to Three.js custom RGB/alpha blending. CPU tests cover
named and explicit factors, replacement order, default factors and malformed
tokens; a WebGL pixel test distinguishes the alpha equations while RGB stays
fixed. This narrows the material gap but does not qualify all OGRE pass states,
technique selection, GPU programs or arbitrary multipass interactions.
Texture units now honor OGRE's bilinear default and independent minification,
magnification and mipmap filter triples. All valid triples have CPU assertions;
invalid arities/tokens fail, and point versus linear magnification has distinct
WebGL pixels. Other texture-unit operations and resource formats remain open.

The mesh-loader path now checks the pinned mesh DTD's field names through the
`geometry`/`sharedgeometry` → `vertexbuffer` → `vertex` → semantic-leaf hierarchy.
A full valid stream and fourteen typo/unknown-child variants verify permissive
diagnostics and strict failures. This is spelling validation, not DTD cardinality
or a claim that all mesh XML behavior is complete.

Resource-location mounting now traverses every repeated `resourceLocations`
block in XML order. A public loader test resolves a mesh found only in the
second location, and strict/permissive tests cover unknown container and entry
fields. The published historical reader uses only the first root block; this
is a tolerant loader extension, not a source-parity claim. Archive adapter
payloads and cross-resource search behavior remain separate qualification work.

Repeated `renderTextures` containers now allocate all targets in source order,
with cross-container duplicate rejection and strict/permissive typo checks.
Their default clear colour/alpha snapshots the final repeated environment
background, as the scene does. A public loader fixture, CPU target assertions
and renderer-state assertions qualify these paths; advanced target/material
combinations remain open. The historical reader selects the first root block;
accepting later blocks here is a tolerant extension.

Repeated `externals` containers now contribute every item to scene descriptors
and explicit non-XML adapters. A public loader fixture verifies two separate
items reach their adapters in XML order; later-container typo fixtures cover
strict and permissive behavior. This does not imply native conversion of
arbitrary external item payloads.

Scene-root attributes now check the union of the pinned OgreMax and DotScene
DTD fields; `nodes` containers check their recognized children and have no
recognized attributes. Both dialects have positive exporter metadata and six
human-typo cases with strict/permissive assertions, preventing silent fallback
for misspelled axes, units and root transforms. This is field validation, not
proof of every scene-runtime combination.

The published OgreMax reader reports `unitsPerMeter=0` when omitted and accepts
an explicit zero. The loader now retains that source value while applying a
neutral conversion scale of one, avoiding nonfinite transforms, fog and shadow
distances. CPU metadata/position/environment cases and two WebGL red pixels
qualify this zero/unspecified path; negative or malformed values still fail.

Repeated OgreMax `nodes` blocks now follow published `LoadScene`/`LoadNodes`
control flow: all child nodes load, and later root position/rotation/scale
setters replace only their own fields. A public-loader fixture checks two
blocks, root transform and world positions, plus malformed overwritten values;
DotScene enforces its single-block DTD cardinality. Cross-family interleaving
and model-instance dependencies remain unqualified.

Nested nonuniformly scaled and rotated XML parents now use quaternion-chain
orientation for `lookTarget` and `trackTarget`, avoiding shear-derived
decomposition. Camera views and target links also use OGRE's separate derived
scale/orientation composition for positions and camera target-local offsets. A CPU
oracle demonstrates where Three.js matrix multiplication shears the position;
fixed/moving camera and node target tests and three WebGL centre pixels cover
the resulting aim. XML scene nodes now compose their derived world matrices
without shear; two Three.js update paths and moving-parent CPU cases plus two
WebGL centre pixels qualify an ordinary nested plane. A malformed-use edge
test verifies that a caller-supplied manual matrix remains a transform boundary
for nested XML nodes. Skeleton bones and `boneAttachment` anchors now use the
same transform rule; a two-bone public-loader CPU fixture checks nested
nonuniform scale, attachment placement and subsequent motion, while paired
WebGL centre pixels check the attached plane before/after bone scaling.
DotScene `entity/@static` and `@instanced` under two rotated/nonuniformly scaled
XML parents now have source-position CPU assertions and four WebGL pixels:
static vertices stay frozen while shared instances follow parent motion.
Explicit static and instanced XML managers now default to 1,000,000-unit
regions, matching the OgreMax reader's explicit override of OGRE's 1000-unit
constructors. CPU tests cover the cell boundary and both signed grid limits;
one WebGL draw per manager and four pixels show members 1400 units apart merge
when `dimensions` is omitted. Repeated `origin` and `dimensions` children use
the final setter; malformed overwritten values still fail.
Repeated manager containers and `entities` lists now select their final XML
block, as the published reader does. A public-loader test proves discarded
mesh references are not fetched; strict/permissive checks still diagnose
manager, container, origin, dimensions and entity-list typos in earlier blocks.
Other explicit-manager geometry combinations, shadow calculations and
externally nested application graphs are **not yet qualified** under these
transforms. OGRE's
optional full-transform build mode also remains unqualified. Cross-controller
and nested-viewport target interactions remain open.

Environment colour/clipping repeats now follow the source's last-write/reset
order, including the no-clipping near=0 default and final-far fog scaling.
CPU malformed/limit fixtures and ambient/background WebGL pixels qualify those
fields. Repeated fog now carries numeric/colour state but resets mode, with CPU
and paired WebGL evidence. Repeated shadow texture/colour/setup children now
follow source order with renderer-state and malformed-input CPU proof; repeated
outer shadow blocks now retain source defaults and positive far-distance state,
with CPU renderer-state/rollback proof and WebGL pixels for technique order and
far-distance inheritance. General custom shadow programs, stencil techniques and
broader multi-block WebGL interactions remain open.

The adapted additive receiver pass now preserves opaque multi-material geometry
groups. Per-slot side/visibility and in-place array edits have CPU lifecycle
tests; two regions have WebGL shadow pixels, including an invisible slot after
reconfiguration. Missing, overlapping, incomplete and out-of-range groups are
rejected before renderer mutation, while valid reordered/non-indexed groups
remain accepted. This does not qualify transparent, batched or arbitrary OGRE
receiver programs.

Repeated OgreMax plane normal/up-vector children now follow last-write source
order, distinct from DotScene first-child behavior. CPU basis/equation assertions,
malformed-overwritten cases and paired WebGL pixels qualify the final static
orientation. Dynamic movable planes and combined material/shadow behavior remain
unqualified.

Repeated OgreMax look/track target position, offset and local-direction children
now follow source last-write order, with DotScene's first-child behavior kept
separate. CPU orientation and malformed-overwritten fixtures plus moving-target
red/green WebGL pixels qualify those XML-side selections. Pinned OGRE distinguishes
scene-node world offsets from camera target-local offsets; this is now applied
explicitly. Both-dialect CPU rotation/nonuniform-scale/translation cases and six
red/green WebGL pixels qualify that distinction. Prior node-offset test oracles
were corrected against SceneNode::_autoTrack; camera expectations are unchanged.
Scaled-parent and
cross-controller target combinations remain open.

Shared `customParameters` retain the source vector in XML order across repeated
blocks and duplicate IDs; the effective lookup uses OGRE's last-write renderable
rule. Explicit ShaderMaterial/RawShaderMaterial uniform-to-ID mappings now bind
each imported renderable before its draw, including shared materials, with CPU
and red/green WebGL pixel proof. Billboard quads now inherit only their owning
set's vector, with live set mutation and preserved facing callbacks. Mapped
uniform records are isolated in material variants; application samplers and
unmapped uniforms remain live. CPU malformed/sparse/overflow and atomic-update
tests plus shared-material red/green to blue/green pixels qualify these cases.
Per-member custom uniforms in static/instanced entity compatibility groups now
retain independent native draws, including extra/alternate passes;64 independent
native controls and existing38/38 tests qualify that binding subset. Automatic
OGRE GPU-program translation, attribute-based shared-draw optimization and other
shader/RTT/clone/nested/device combinations remain open. Shared-draw performance
is not substituted for preservation of actual XML values.

## December 2026 GPU adapter checks

The [GLSL3 render-target matrix](PIXEL-FORMATS.md#adapted-glsl3-output-verification)
covers conditional output types and recovery across four XML target shapes.
The [terrain shader checks](TERRAIN.md) extend earlier CPU evidence with
Chromium and Firefox rendering for ShaderMaterial and RawShaderMaterial.
These development checks still need durable regressions.

## Final delivery gates

The Float32 modulative-stencil compatibility gap on WebGL1 is closed for
the XML 1D, 2D and cube targets with a complete RGBA32F attachment.
Chromium and Firefox each matched 84 XML samples and 879 exact RGBA
pixel comparisons for viewport/scissor boundaries and cube face isolation
with native float blending hidden from the loader. The current XML
inventory tracks the remaining material/device and exporter evidence.
[Float32 runtime verification](PIXEL-FORMATS.md#float32-stencil-modulation)

Standard-depth WebGL1 views can execute both XML stencil techniques without
fragment-depth support. The independent browser comparisons qualify the
bounded case with native near/side clipping and projected far closure.
[Stencil far-closure verification](STENCIL-SHADOWS.md#homogeneous-extrusion-and-far-depth-closure)
[Current inventory](XML-COVERAGE.md#remaining-v2-blockers)

| Gate | Required evidence |
| --- | --- |
| Functional completeness | No unresolved XML inventory entries; concrete positive behavior evidence, not only parser acceptance |
| Coverage | Fresh successful `npm run coverage`, all production sources included and no exclusions masking missing branches |
| Browser | Fresh successful `npm run test:browser`, `npm run test:browser:point`, `npm run test:browser:receivers`, `npm run test:browser:loading` and `npm run test:browser:frames`, with appropriate new fixtures and no shader/GL errors |
| Documentation | Successful `npm run docs`; compatibility, examples and JSDoc describe the implemented public contract accurately |
| Audit closure | Each original audit finding mapped to actual integration regressions, not the old reproduction script's intentionally incorrect outcomes |
| Release metadata | package and lockfile version 2.0.0; publication intent/private flag checked; final changelog and preserved licence/credits consistent |
| Git delivery | Review full diff, preserve unrelated user changes, commit, normal push to the intended remote/branch, then verify the remote commit hash |

The historical 100% report predates current production sources. Final
coverage requires a fresh run against the complete release worktree.
