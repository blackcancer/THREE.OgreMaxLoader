# OgreMax XML extension inventory

Recovered 2010 external-data, entity blend-policy and cylinder/capsule bounds
are now integrated, as are later focused/LiSPSM controls/defaults and setup-child
plane precedence. PSSM now has actual all-family split projections/atlas sampling,
with explicit [conversion limits](SHADOWS.md#pssm-split-rendering-development-2026-10-07).
The recovered shadow depth-storage selection also drives scalar map publication
and sampling. See the [current source inventory](XML-COVERAGE.md#source-boundary).
Simple public exports identifying 2.6.x validate deferred parsing only, not
complete exporter compatibility. The historical 2008 inventory below does not
cover these later contracts.

The current [consolidated four-family map](XML-COVERAGE.md) takes precedence for
development status. Known empty octree/portal source stubs are now accepted as
no-ops. The exact BSP manager uses root terrain world setters, with adapter
decoding and loader-owned leaf visibility and brush queries. See
[BSP world geometry](SCENE-MANAGERS.md#bsp-world-geometry).
A nonempty octree or portal payload grammar remains unestablished. Native RTT
channel/packed storage and sampled-view conversions now use the explicit
[native/device conversion policy](PIXEL-FORMATS.md). Native normalized-short GPU
evidence remains unavailable. Older rows retain historical
scope and must not imply a corrected feature is still absent.

Mesh operation development 2026-10-07 now covers all ten source operations with
native assembly, generated LOD, deformation and manager/RTT integration. See
[primitive evidence and explicit external-program limits](PRIMITIVE-TOPOLOGIES.md).
This does not resolve the separate exporter/spatial XML grammar gates.

All four texture-shadow setups now consume source camera eye/raw direction and
output-unit clipping separately from inverse view. Focused volumes, plane-optimal
footprints, budget and fade consumers share that policy; directional focus/LiSPSM
survive first allocation/reallocation.18,136 transient CPU checks and834 exact
nonempty WebGL comparisons pass, including90 ordinary public XML RTT frames
and84 shadow witnesses. Full suite remains680/707 with27 failures; no complete
shadow/versioned grammar/XML qualification follows. See
[source frames/allocation](SHADOWS.md#integrated-source-camera-frames-and-cold-allocation-development-2026-10-07).

Billboard colourDiffuse now writes source normalized RGBA8 vertex data without
replacing technique material colour/opacity/blending. Shared packing validates
overwritten values before effects. Supplied-program flags stay declared across
coloured mesh/billboard passes/RTT; native buffer JSON preserves pivot/UV/RGBA.
1,965 transient CPU checks and2,880 exact WebGL controls pass (2,497 nonempty,
GL0); full unchanged suite680/707 remains nonconforming. This is source data and
native/adapted interface support, not a complete GPU-program/material compiler.
See [RGBA/program evidence](BILLBOARDS.md#source-rgba-streams-and-adapted-programs-development-2026-10-07).

Billboard source construction now retains all five modes' raw magnitudes and
selective normalization, scale-independent raw camera frames, negative-normal
vertex spin, quaternion-to-angle and Float32 vector/sort behavior. Camera-aware
bounds and shared source eye consumers integrate ordinary/reflected RTT, extra
passes and alternate techniques.2,737 transient CPU checks and1,440 exact WebGL
controls pass (1,308 nonempty, GL0); full suite682/707 is still nonconforming.
This updates geometry/camera evidence, not full material/clone/format closure.
See [billboard source frames](BILLBOARDS.md#source-axes-camera-frames-and-vertex-spin-development-2026-10-07).

Rotation decoding now distinguishes source raw keys from normalized node
orientations. Float32 scalars, supplied axis magnitudes, Euler matrix signs,+nlerp/spherical/SQUAD normalization timing, baseinfo and private source/native
factories are integrated across scene/model/skeleton readers.3,170 transient
CPU and4,032 exact nonempty GPU checks pass, GL0; the full existing suite remains
nonconforming and full versioned grammar/runtime qualification stays open. See
[rotation evidence and limits](ANIMATIONS.md#integrated-source-rotations-development-2026-10-07).

Source transform XYZ now uses default Float32 values and present scale setters
replace omitted components with zero, independently of absent identity or retained
model key families. Shared consumers/preflight and staged publication preserve
DotScene ordinary/skeleton defaults and prior node-key compatibility.74 CPU and288
native-control WebGL checks qualify this subset, not whole-format precision or
exporter-version closure. See [transform rules](SCENE-STRUCTURE.md#source-transform-vectors-and-present-scale-defaults-development-2026-10-07).

Pixel XML LODs now resolve reference-camera projection/position/viewport, source
near-coincident limits and privately scoped physical view dimensions during
public ordinary/RTT/stencil frames. Nested same-scene frames restore suspended
mesh/region/attachment/terrain state and reject restoration-time reentry. 52 CPU
checks and896 native-control WebGL comparisons qualify this integration, not the
whole exporter grammar. See [scoped views](LOD.md#scoped-physical-views-and-nested-selection-development-2026-10-07).

Explicit static/instanced managers now construct regional generated mesh LODs,
combine ordinal thresholds, repeat each member's last detail and retain manual
highest detail according to the separately cited OGRE sources. Animated bindings
stay original; implicit entity consolidation cannot escape resource LOD selection.
64 transient CPU checks,192 selection frames,240 animated frames and48 implicit
frames qualify this development, not complete material/RTT/stencil/device/exporter
parity or formal coverage. See [region LOD construction](LOD.md#explicit-geometry-manager-region-lods).

Terrain/particle descriptions now validate before external effects, isolate
caller-owned documents and apply source-correct particle queue/mask defaults.
[EXTERNAL-XML.md](EXTERNAL-XML.md) distinguishes the published OgreMax setters
from compatibility extensions and records current CPU/Chromium evidence without
claiming complete format or coverage qualification.

Development follow-up: render-target XML now shares CPU description staging for
dimensions, formats, flags, repeated colour/plane/list fields and binding indices,
before manager/resource effects. Allocation/binding/discovery consume the same
values; device-size validation precedes selected RTT output changes, and resized
3D targets render their current layers. Targeted CPU/Chromium diagnostics are
recorded in [RENDER-TEXTURES.md](RENDER-TEXTURES.md); no new tests/coverage or complete
versioned grammar qualification is inferred. Cube/volume PF_DEPTH now has the
documented native scalar conversion in RENDER-TEXTURES.md, with targeted CPU/GPU
diagnostics but no complete device/source qualification. Portal/octree grammar
remains unresolved rather than being silently delegated or omitted.

Scene ownership now separates nodes TRS from coordinate conversion for root
lights, OgreMax cameras and external holders; DotScene cameras inherit nodes TRS.
Scene light creation clears fallback eligibility, unlike model/adapter creation.
Scene bone skip masks follow null-node ownership. Seven CPU regressions and 864
imported/native WebGL pairs qualify these paths, not all factory/runtime/version
combinations. See [SCENE-FRAMES.md](SCENE-FRAMES.md).

The scene loading API now exposes sixteen source bits with owned DOM selection
before preflight/dependencies, nested/model isolation and operation-local no-state
propagation. NO_EXTERNALS removes only registry storage, preserving adapters and
scripts. Eligible source default lighting checks the reserved name/black ambient and uses
the historical axis-specific frame. [Versioned alias vectors](FLAGS.md#alias-declarations) use the query count
from 2.6.3. Legacy alias vectors replace complete blocks,
retain empty/duplicate source records and publish atomically. Eleven CPU regressions
and 488 imported/488 native WebGL frames qualify loading/vector behavior, not
missing unskipped XML. Unsafe alias-index and spatial/stencil/versioned gates remain open; see
[LOAD-OPTIONS.md](LOAD-OPTIONS.md).

XML texture-shadow receipt now distinguishes source solid/transparent technique
collections, including first-pass multipasses and mixed material slots. Native
material conversion retains diffuse alpha without implicit blending; custom
overlays accept blended solids and skip transparent collections. Ten CPU tests
and 432 imported/432 native WebGL frames qualify partition/retry/restoration and
RGBA controls. Stencil, caster/order/general shader/versioned completeness remain
open; see [SHADOW-RECEIVERS.md](SHADOW-RECEIVERS.md).

Animation loading/lifecycle now distinguishes automatic state creation from the
source NO_ANIMATION_STATES library-only workflow, including model-first scene
track appending without duplicate states. Ten CPU regressions and 320 imported/
320 native WebGL frames qualify manual/idempotent installation, snapshot/pose/
hook-preserving disposal/reinstall, nested policy isolation and native resources.
Other loading options/lifecycle/versioned XML remain open; see
[ANIMATION-POLICY.md](ANIMATION-POLICY.md).

Node animation initial states now follow scene-block/model-vector/host selection:
identity snapshots do not change loaded TRS and the first explicit update performs
evaluation. Seven CPU regressions and 448 imported/448 native WebGL frames qualify
loaded/active/disabled/weighted/disposed phases and snapshot/rollback ownership.
Source-corrected legacy values, clone/loading/creation-order limits and remaining
V2 gates are documented in [NODE-INITIAL-STATE.md](NODE-INITIAL-STATE.md).

Scene/model node libraries now replay XML creation order: scene-first animation
names suppress model tracks; model-first scene declarations reject the source
duplicate-state error. Seven CPU regressions and 192 imported/192 native WebGL
frames qualify ownership/retry and independent native resource clips. Source
initial states have the follow-up above; state-loading options and broader lifecycle/versioned
boundaries remain open; see [ANIMATION-LIBRARY.md](ANIMATION-LIBRARY.md).

Model transitive baseName/empty-name handling now matches the published reader;
referenced root and child node animations precede host declarations, preserving
first-name creation. Late assembly checks nonempty node/movable collisions.
Seven CPU regressions and 192 imported/192 native WebGL frames qualify this batch;
the follow-up above qualifies library interleaving; deeper-reference grammar and special factory
namespaces remain open. See [MODEL-NAMES.md](MODEL-NAMES.md).

Scene object naming now follows named-owner fallback for six movable families,
with cross-category duplicates rejected. Typed targets/RTT bindings distinguish
node/camera/movable namespaces; reference hiding affects direct peers, not child
nodes. Six CPU regressions include 192 constructor combinations and actual cube
node binding; 32 imported/32 native WebGL frames qualify visibility and restored
rendering. The follow-up model batch above qualifies transitive naming; unrelated
animation/resource namespace constraints remain open. See [OBJECT-NAMES.md](OBJECT-NAMES.md).

Target/model/animation lifecycle now transplants controlled/referenced model
roots onto instance nodes, defers template setters until assembly, applies looks
before the effective last tracker and restores owned poses/bindings/clocks after
late errors. Seven CPU regressions and 64 imported/64 independent native WebGL
frames qualify nested prefixes, root references, host overrides, replaced stale
targets, error/retry/loop states and failed rebind callbacks. Existing model-target
and repeated DotScene-block acceptance remains a bridge extension, not an export
grammar claim. Source total ordering, events, adapters, clones and versioned
completeness remain open; see [TARGET-LIFECYCLE.md](TARGET-LIFECYCLE.md).

The scene/root/node/target batch adds shared CPU preflight before public effects,
source empty-look-space defaults, selected DotScene target input, explicit source
node-name collision checks and local optional-unit portability guards. Six CPU
regressions qualify 896 rejections/448 retries and twenty spelling paths;
160 imported WebGL frames plus 96 native controls qualify conversion, repeated
containers, live tracking, rejection and corrected borrowed reuse. See
[SCENE-STRUCTURE.md](SCENE-STRUCTURE.md) for source evidence and unclosed boundaries.

The node-animation XML batch shares CPU description decoding before public
RTT/archive/material/mesh effects, diagnoses nested spelling once and retains
recognized/opaque owner boundaries. OgreMax absent name/length/key time and empty
mode strings now use source defaults, separately from DotScene requirements.
Repeated model vectors fold by slot with carry/shrink/growth/empty and model
parent-before-child creation; scene declarations keep their XML positions.
Six CPU regressions qualify 704 malformed rejections/352 retries, ownership,
defaults, selected/replaced/deferred rules and eight spelling owners. 160 imported
WebGL frames plus 64 native controls qualify source poses, failures and corrected
borrowed reuse across readers/projections/modes. This is input-stage/source-case
qualification, not controller/device/versioned grammar closure; see ANIMATIONS.md.

The entity-family staging batch now decodes ordinary descriptions and selected
temporary static/instanced members before public target/archive/material/mesh
effects. Seven CPU regressions qualify 704 rejected operations/352 retries across
22 malformed families, nested spelling/exact-once/strict diagnostics, CPU ownership,
selected/replaced/opaque/prototype owners, buffer/vector rules, ignored temporary
flags, deferred recovery and attachment snapshot provenance. 144 WebGL frames
qualify retained/recovered rendering over readers/projections/modes/dialects.
This closes this input stage, not whole-file/resource/runtime/versioned closure;
see ENTITIES.md and the release gates.

Generic XML-mask queries now implement five families and movable-level source
bounds rather than only retaining masks/raycasting triangles. Ten CPU regressions
qualify source defaults, aggregate identities, signed ray/boundary behavior,
parent camera/light frames, billboard expansion, attachment boxes/base radius,
unused shared vertices, clone/serialized JSON, malformed inputs and recovery.
320 WebGL frames qualify selection/error/retention/mask recovery in imported views.
This partially qualifies the camera query gap recorded below, not factory/payload/
batch/spatial-manager/all-version parity. See SCENE-QUERIES.md.

The camera-family decoder/preflight now validates selected constructor values,
TRS/flags/application data before public RTT/archive/material/dependency effects,
with no native camera/resource work. Five CPU regressions qualify 688 malformed
operations/344 retries across 22 families and reader/policy/mode/dialect variants,
ownership/DOM, exact-once/strict diagnostics, recognized/opaque/prototype owners,
deferred validation/defaults/infinite clips/clones. 96 WebGL pixels/frames qualify
imported views, retained rendering and corrected borrowed-material reuse.
DotScene target numbers/graph references retain later validation; combined numeric,
controller and versioned format limits remain open. See CAMERAS.md.

The shared [drawable preflight](DRAWABLE-XML.md) now decodes planes/billboards
before targets/archive/material/dependency effects, without geometry/material
allocation or borrowed resolvers. Five CPU regressions qualify 1056 malformed
operations/528 retries, values/DOM/resources, exactly-once/strict diagnostics,
prototype-safe owner edges and deferred validation. 48 further WebGL pixels/
frames qualify existing scene retention and corrected borrowed-material reuse.
Resource opacity, full GPU numerical/other-family preflight and format/lifecycle
equivalence remain open; this is not a complete inventory PASS.

PlaneParameters in the published model header now verifies omitted normal=zero
and upVector=+Z for both readers. Valid omitted-up bases use source +Z rather than
an automatic frame; explicit degenerate bases reject before allocation. Five CPU
regressions and 336 pixels/84 draws qualify vertices/normals/UVs, signed/oblique
directions, defaults/explicit equivalence, both readers/projections/modes, DotScene
isolation, DOM/clones, nested/replaced descriptions and invalid no-I/O/retry.
Normal parallel to an omitted +Z remains a marked local compatibility fallback,
not source parity. Broader version/material/controller/RTT cases remain open;
see PLANES.md for the source/default/extension ledger.

The newly found OgreMaxTypes.hpp proves distinct scene/model creation defaults.
Model light +Z/no-shadow and camera default -Z after rotation now have explicit
reader identity and corrected conversion, including early OgreMax preflight for
models loaded under DotScene. Four CPU regressions and 16 pixels/draws qualify
public/direct readers, overrides/zero, clones, host isolation and no-I/O/DOM/retry.
The same source confirms model spot defaults inner40°/outer30°/falloff1, now
decoded without sorting/rejecting inverted source cones. Three CPU regressions
qualify defaults/clones/readers/empty fields and invalid pre-I/O/retry behavior.
344 new WebGL pixels/draws qualify OGRE-mode signed cosine attenuation across
four materials, five exponents, scene/model boundaries/defaults/+Z. Native-mode
reversed/equal edges now have explicit local smoothing on owned material variants;
seven CPU regressions qualify sharing/hooks/masks/ordering/cleanup/restoration and
public scene/model/LTC composition. 752 cone and 88 mixed-spot pixels/draws qualify
four material families, both projections/readers, collapsed/default/empty bounds
and live masks/white-map/layers/cone mutations/recovery. Shadow footprints and wider mapped/shader/
controller/version cases remain open; not a full-defaults PASS. See LIGHTING.md.

The rectangular LTC batch repairs axial rendering with local Standard/Physical
variants, not global shader mutation. Six CPU regressions qualify preparation/
failure cleanup, sharing/hooks/arrays and ordered restoration; 100 new WebGL
pixels/draws qualify PBR families, modes, projections, view/facing/power states
and both fallback axes. The imported/native pair proves corrected versus native
darkness. Arbitrary shader/shadow/device/controller combinations remain open.

The numeric light batch now shares one decoder between preflight and native
construction, validating constructor values and shared flags before scene resource
effects. Three CPU regressions cover 384 rejected operations/192 corrected retries,
data ownership, empty inheritance, explicit zero range and numeric limits.
Thirty-six WebGL pixels/draws qualify rectangle extremes/facing/power recovery;
two native/imported axial witnesses now contrast native failure with the repair above.
This complements the source-direction matrix, not full renderer/version closure.

The [light batch](LIGHTING.md) qualifies 15 light/transform grammar owners,
exact-once public diagnostics before scene dependencies and source orientation
in native directional/spot illumination. Owned targets now exclude parent scale
and light-local rotation; singular/negative scales, raw-normal limits, live aiming
and clone ownership have eight CPU regressions. 576 WebGL pixels/draws compare
96 configurations over three states against independent native targets, across
four lit families and both lighting modes/dialects. JSON controller reconstruction,
activation/deferred-resource pre-I/O validation, arbitrary programs and broader shadow/
versioned format coverage remain open; this is not full light-family closure.

The [environment batch](ENVIRONMENT.md) now covers a 25-owner grammar for fog,
clipping/colours, skies, shadows and sky application-data extensions. Every
container and replaced/disabled declaration preflights before public resource
discovery/allocation; only the source first environment affects rendering.
Six CPU regressions qualify owner/field coverage, public modes, exact-once
diagnostics, no-I/O/DOM/retry and source rotation/fog empty-mode rules. A separate
sky regression qualifies original-depth near clipping and incompatible-program
guards; 112 WebGL pixels/88 frames qualify rotations, camera motion/near recovery,
fog equations/mode inheritance and first-container background isolation. This
does not close arbitrary GPU programs, lifecycle, all projection/material cases
or versioned OgreMax completeness; detailed scope/extensions remain in the ledger.

Enabled/scheduled XML action times and weights now validate before any mixer
advancement, preventing finish events from earlier actions on malformed later
inputs. One CPU regression covers all public readers/policies/modes, invalid
values, inactive isolation, clock/pose/event preservation and corrected recovery.
Forty-eight WebGL pixels/24 draws qualify rejection and resumed endpoint holds
in both projections/readers. Arbitrary callback/fade/warp/transform errors remain
outside this input-preflight guarantee; full lifecycle parity is still open.

Nonloop XML node states now hold enabled/unpaused endpoints, supporting reverse
without reset. Instance finish handling clears native auto-pause before callbacks,
respects listener pause/disable, isolates foreign actions/extensions and cleans up
without replacing application dispatch overrides. Two CPU regressions and 84
WebGL pixels/42 draws qualify readers/policies, endpoint/event state and pause/
reverse behavior. Nested events, callback disposal, fades and general lifecycle
remain unqualified.

Owned XML node actions now accumulate Float32 time/increment/sum and resolve
infinite loops with source signed fmod, through an instance-local r160 hook.
Three CPU regressions, an independent C++ probe and 120 WebGL pixels/60 draws
qualify public readers/policies, loops/clamp/reverse, seeks, long clocks and
owned clock/pose rollback/retry/disposal. Native events/fades, mesh/skeleton clocks,
cross-controller atomicity and general clone/JSON rebuilding remain unqualified.

Scene/model TRS keys beyond clip duration now survive conversion without length
inflation, including the first effective shared-scene duration. Public modes,
zero/positive durations, clone sampling, endpoints and recovery have CPU evidence
in `shared-animation.test.js`; 96 additional WebGL pixels/48 draws qualify both
projections. Signed/unordered/repeated TRS keys now retain stable source ordering
and first-equal versus last-left sampling, with direct/public CPU regressions,
an independent C++ probe and another 240 WebGL pixels/120 draws across orders,
durations and projections. Mesh pose/morph insertion now also follows source
Float32/stable ordering and first-equal sampling, with three CPU regressions,
rounding probe and 192 additional WebGL pixels/96 draws. Imported TRS times and
all XML clip lengths now use source Float32 with explicit negative/overflow guards;
two CPU regressions, numeric probe and 288 WebGL pixels/144 draws cover all
families/modes/orders, rounding/underflow and native motion. Runtime accumulation and general
controller/clone/JSON parity remain unresolved; this is not inventory closure.

This is a **work-in-progress extension ledger**, not a claim that the OgreMax
format is complete. The pinned [DotScene DTD](reference/dotscene.dtd) does not
declare all fields read by OgreMax. The primary references here are the
[OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
and [OgreMaxUtilities reader](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
published with OgreMaxViewer (copyright 2008 Derek Nedelman). They establish
fields used by that reader, **not** a complete or versioned specification for
the bundled OgreMax 2.6.1 export. The exporter sample is an integration
fixture, not a schema. The reader's licence and attribution remain relevant.

The [OGRE project's exporter page](https://wiki.ogre3d.org/OgreMax+Scene+Exporter)
was rechecked on 2026-10-02. It links the retired author's 3DS Max, Maya and Viewer
documentation and identifies exporter families; it is not a versioned XML schema.
The correct original 3DS Max documentation base is
`http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/`, not a guessed
lowercase documentation path. Direct official-document and archive retrievals
were inaccessible during this check. No 2.6.1 grammar or spatial-manager behavior
is inferred from that failure, the wiki feature list or unrelated DotScene/OGRE-next
formats. Obtaining a versioned original/manual/package remains an open release gate.

Same-name animation creation now distinguishes scene and model source paths:
scenes append uniquely handled source-ordered tracks, including multiple tracks
on one node, while first clip/state parameters win; models retain the first
declaration only. Later malformed fields still reject. Three CPU tests and 96
WebGL pixels/48 draws qualify parameters, weighting/order, sampler settings,
public errors and model instance independence. Key bounds, initial-state/clone/
controller/JSON and versioned source completeness remain gates; see ANIMATIONS.md.

Scene/model zero-key node animations now retain state and source target identity
without empty native TRS bindings. Enabled targets still reset to initial state,
even at zero weight; model-root UUIDs retarget before installation. Three CPU
tests and 192 WebGL pixels/96 draws qualify durations/modes, errors/recovery,
disabled/manual/disposal and instance identity; see ANIMATIONS.md. This does not
close broader same-name declaration, clone/JSON, controller or versioned grammar gates.

`Parsed` below means an XML field changes a Three.js object. `Retained` means
the source is available in `userData.ogre` but has no equivalent effect.
`Unqualified` means no source-matched positive behavior test proves the claim.
The table is deliberately organized by XML path so a feature cannot be called
supported merely because its element name is accepted.

### Scene-manager requests and unresolved spatial XML

Custom-parameter follow-up (2026-10-07): static/instanced entity compatibility
groups now preserve per-member shader uniforms as separate native draws,
including additional-pass/alternate-technique mappings, rather than failing
after merging away XML owner scope. Whole-graph hook preflight, live replacement,
copied-callback ownership and stale/active lifetime checks have CPU evidence;
64 independent native-control renders and existing38/38 parameter/batch tests
pass. This updates the older per-member gap below for this binding subset, not
the historical explicit manager grammar or automatic OGRE program conversion.
See [adapter evidence](ADAPTERS.md#custom-uniforms-and-xml-entity-grouping--development-evidence).

Rechecked 2026-10-02 against the published Scene/Utilities source: the root
`sceneManager` defaults to `generic`. Five category names (`generic`,
`exteriorclose`, `exteriorfar`, `exteriorrealfar`, `interior`) are lowercased
without trimming; other strings go to OGRE's named factory. This loader only
historically backed only the generic Three.js scene. Non-generic requests produced one explicit
`E_UNSUPPORTED` diagnostic, including requested name/category/source, or fail
strictly before scene geometry/material construction. Empty, padded, typo and
prototype-like names do not silently select generic. The raw source remains
available. Root field recognition is not spatial-manager implementation.

Two CPU tests cover both dialects, case/absent defaults, ten unsupported families,
construction suppression and strict public sync/async mesh-I/O suppression.
The ordinary root-vocabulary fixture now uses a backed generic manager rather
than treating an unimplemented named Octree manager as a positive support case.
Material discovery/resource mounting/RTT allocation may precede scene conversion;
this is not a whole-document no-I/O guarantee.

The development follow-up now provides category/name selection with trusted
operation-owned synchronous factories and native live query octrees for the
non-generic categories/named OctreeSceneManager. Manager creation precedes target
and resource work after CPU preflight. Integrated diagnostics now cover6,720
query operations and210 exact-RGBA Chromium frames across seven selections,
both dialects/projections, five query families and motion/recovery, GL0. Named
Octree uses source sphere/AABB predicates even with custom broad phases; public
query scopes/snapshots reject stale/unload/sparse-output errors and preserve
invocation state. Moved flat ray surfaces now use the source two-coordinate face
test. Existing query/shadow-bound tests pass14/14 unchanged. Earlier category
rejection tests are not current compatibility proof. This does not supply portal/
BSP/octree XML grammar or every native plugin optimization. See
[SCENE-MANAGERS.md](SCENE-MANAGERS.md).

The published `LoadPortalConnectedZones` has no implementation, and `LoadOctree`
only checks the skip option before its TODO. That proves a limitation of that
2008 reader, not the exporter grammar or all OgreMax versions. These spatial
features remain release blockers, not waivers or approved resource adapters.
The 2026-10-07 source/documentation search still did not establish exporter
field grammar; plugin API documentation alone is not XML evidence.

### Bone attachment reader distinction

`OgreMaxModel::LoadBoneAttachment` assigns one `object` slot repeatedly: the last
direct entity/light/camera/particleSystem/billboardSet/plane wins. The loader now
resolves that slot on an independent DOM copy before material and mesh discovery.
`OgreMaxScene::LoadBoneAttachment` instead creates every movable as it encounters
it; the existing multi-object scene behavior is deliberately retained. The model
creation source also calls `AttachEmpty` when the slot is empty.
`model-attachments.test.js` covers all six selectors, transforms, empty slots and
DOM preservation; `loader.test.js` covers dependency suppression and attribute
typos in strict/permissive model and scene paths. A model-instance WebGL red pixel
proves the overwritten nearer blue plane is not drawn. Remaining source parity
includes field/source-version completeness and cross-controller lifecycle.
Scene attachments now snapshot cumulative transforms at each movable's XML
position rather than sharing the final transform. Consecutive movables without a
setter share their snapshot anchor; empty attachments retain the final state.
The entire original transform list is validated, including trailing malformed
setters. `scene-attachments.test.js` proves source ownership and cumulative
snapshots; `loader.test.js` proves object placement/rotation/scale, live bone motion
and trailing errors. Two WebGL pixels at hand-derived source world positions
prove a later far-away setter does not move previously attached red/blue planes.

The runtime reads each selected attachment once during entity preflight.
It saves component values and original movable identities instead of cloning
the setter history for each new anchor. The [scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L3044-L3097)
defines the order. Development probes on 2026-12-12 rejected 720 malformed
inputs before file loading and checked 10,000 poses with 20,000 movables.
Nested skeleton motion and model slot selection passed 160 rendered pixel
comparisons across Chromium and Firefox with WebGL1 and WebGL2. These probes
are temporary and do not count toward the release coverage threshold.

Attachment structure is now checked before dependency discovery, on a copy of
the scene/model. Recognized direct content is TRS plus the six movable families;
node/modelInstance/animations and misspelled children are not silently created.
Strict mode rejects; permissive mode records the full offending source and
excludes unsupported direct content from discovery. Direct transform attributes
and nested rotation axis/angle spelling are validated; existing shared rotation
forms and scale factor remain compatibility forms, not new source claims.
`attachment-xml.test.js` proves source preservation and nested model selection;
twenty scene/model cases in `loader.test.js` prove strict no-I/O and permissive
no-stale-material/mesh/model loading. Attachment structural errors inside replaced
model descriptions are diagnosed before selection. Replaced movables now also
pass the real scene converters in an isolated CPU scope, including deferred
entity flags/TRS/data/buffers/subentities and nested attachment descriptions.
The actual loader shares the same repeated subentity-vector parser. All six
positive families, ten malformed descriptions, three typo cases, no stale I/O,
source preservation and exact owned-resource cleanup have assertions in
`model-descriptions.test.js`/`loader.test.js`. No borrowed material resolver,
adapter, target/bone resolution or external resource loading occurs. Inner slots
are resolved first to avoid revalidating already replaced inner objects.
This qualifies implemented description conversion, not every exporter version,
historical field or renderer/device combination; those remain inventory work.

| XML path or family | Reader evidence and source effect | Current loader evidence | Gap / required proof |
| --- | --- | --- | --- |
| `scene/resourceLocations/resourceLocation` | The published [OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) declares location `name`, `type` and `recursive` for resource lookup and selects the first root `resourceLocations` container. | Every XML `resourceLocations` block is mounted in order as a tolerant extension beyond the historical reader; a public loader test resolves a mesh from the second block. Unknown container, entry and nested fields produce permissive diagnostics or strict errors. | Archive payload decoding remains an explicit non-XML adapter boundary; broader exporter-version and resource-group behavior is unqualified. |
| Repeated `scene/nodes` blocks | Published `OgreMaxScene::LoadScene` invokes `LoadNodes` for every matching root child. `LoadNodes` visits node/modelInstance and root position/rotation/scale children in order, setting each whole transform field. The pinned DotScene DTD permits one nodes block. | OgreMax loading now retains all nodes from every block and applies later root transforms without resetting omitted fields; a public-loader fixture checks two members, independent position/rotation/scale overwrites and malformed overwritten values. DotScene rejects a repeated block with `E_XML`. | Interleaving with other top-level object families and model-instance dependencies remains to qualify. |
| `scene/@upAxis`, `@unitsPerMeter`, `@unitType` | The published scene reader exposes axis, numeric units and unit-type metadata separately; it defaults absent `unitsPerMeter` to zero, meaning unspecified. The pinned OgreMax and DotScene DTDs define additional root metadata fields. | `scene()` parses all three axes and the numeric scale; `@unitType` is retained as descriptive metadata. A nine-case axis/unit matrix checks nested world positions with and without optional coordinate conversion, while malformed/nonfinite/negative unit values fail. Omitted and explicit-zero units retain source metadata `0` and use a neutral optional conversion scale of one, with CPU position/fog and two WebGL pixel regressions. Paired WebGL pixels show a source plane at 50 units for each axis is visible at the same Y-up position only with conversion. The union of pinned root attributes and `nodes` children is validated; both dialects have accepted exporter-field and typo fixtures with permissive diagnostics/strict errors. | Dynamic transforms, camera/light orientations and further unit combinations still need separate qualification. |
| Repeated `environment/colourAmbient`, `colourBackground`, `clipping` | `LoadEnvironment` visits children in order. Each colour setter replaces the previous colour; each `LoadClipping` replaces both distances. The reader starts environment near=0/far=10000 without a block, while a block defaults omitted near/far to 1/10000. Fog's linear range is scaled by the final far value after the loop. | `environment()` now validates and applies every OgreMax colour/clipping child, retaining only final colour state and final clipping pair. CPU tests cover missing-field resets, final fog scaling, DotScene first-child behavior and invalid overwritten blocks. WebGL pixels prove final ambient/background colours on a lit plane and empty background. | Multiple viewports and colour side effects need separate tests. |
| Repeated `environment/fog` | `LoadFog` inherits prior `expDensity`, `linearStart`, `linearEnd` and colour when omitted; its `mode` defaults to `none` on every block. `LoadEnvironment` applies fog after all children, using the final environment far distance for linear start/end. | `fog()` folds ordered OgreMax blocks with inherited numeric/colour state and last-block mode. CPU tests cover inherited colour/density/range, mode reset, final clipping order, DotScene first-block behavior and malformed earlier values. A WebGL paired scene verifies the repeated sequence renders identically to its explicit final state. | Exporter-version fog defaults and material-override combinations remain to qualify. |
| Repeated `light/colourDiffuse`, `colourSpecular`, `lightRange`, `lightAttenuation`, `normal` | `OgreMaxScene::LoadLight` visits all children in order. Each colour setter replaces full RGB, while `LoadLightRange` changes only nonempty inner/outer/falloff values and `LoadLightAttenuation` starts omitted fields from the current light. Later normals overwrite direction. | `light()` folds OgreMax children with full colour replacement, incremental cone/attenuation and final normal, retaining DotScene's first-child dialect. CPU tests cover empty attributes, retained coefficients, complete colour replacement, invalid overwritten blocks and source/dialect order; a paired spotlight WebGL fixture compares repeated and single-final states. Point/directional/spot normals additionally retain raw magnitude with default -Z, independent parent-orientation derivation and clone-isolated metadata; malformed/zero/overflow normals fail even if later overwritten. CPU dialect, transformed-parent, raw-alignment and public-loader lifecycle assertions plus nonunit-normal LiSPSM WebGL cases qualify alignment for these families. Native directional/spot lights without metadata retain target-derived unit alignment; directional uniform/focused/plane-optimal shadow aiming now uses the same source direction, with four public-loader matrix/rotation/error-preservation cases and four paired scale/local-rotation WebGL shadow cases. Spot uniform/focused/LiSPSM orientation now uses an owned source-direction controller, with CPU matrix/ownership/error/restoration assertions and three paired black/white ShadowMaterial WebGL mask cases. Spot near/range/infinite clips now follow active-view world near and converted attenuation independently of shadow coverage, with hand-matrix, units, invalid/boundary and public-loader finite/infinite/refit/restoration CPU assertions and six paired WebGL mask cases. Nested imported XML point/spot positions now have independent component arithmetic, naive-shear counterexample and moved-parent assertions across all four setups, with asymmetric-view CPU matrix comparisons and eight symmetric-view WebGL mask cases against flattened scenes. Native illumination, arbitrary closest-LVS tie/precision, native/manual ancestry and broader clip/roll/position combinations remain separate. | Some light-family, dynamic graph, shadow and adapted-material combinations still need qualification. |
| Repeated children and sibling `environment/shadows` blocks | `LoadShadows` constructs one parameter set per outer block. Each `shadowTextures` child updates its supplied size/count/offset/fade fields but replaces both `shadowCasterMaterial` and `shadowReceiverMaterial` names, clearing a prior name if omitted. Each `colourShadow` or `shadowCameraSetup` replaces its predecessor. `LoadShadows` reads `planeX/Y/Z/D` from the outer `shadows` element when a setup child appears, not from that child. Outer blocks run in XML order, with fresh local defaults; a positive far distance already set on the scene manager persists through later omitted/zero fields, while a disabled block changes only the technique. | `shadows()` folds supported nested children and sibling blocks. Named caster materials supplied by an explicit material adapter bind Three.js depth/distance hooks, with CPU restore/point/empty-reset tests and a shadow-removal WebGL pixel. A named `ShadowMaterial` or explicitly adapted transparent `ShaderMaterial` receiver creates an owned second pass for opaque Mesh receivers under non-integrated additive and modulative texture shadows; CPU lifecycle/script-name tests and dark-versus-lit WebGL pixels prove the XML binding and projected mask. The pass shares morph influences, skinning skeletons and instance matrices; CPU source-sharing assertions and two-position WebGL pixels prove each dynamic case. A configured Mesh clone added to the same scene recovers/clears its inherited overlay with CPU ownership assertions. Outer plane fields pass strict validation. Directional/spot planeoptimal has source X/Y and infinity-point depth assertions, six axis/unit cases, owned camera-hook restoration and static dark/lit WebGL pixels; point planeoptimal now has material/map ownership, atlas-limit/clone-failure rollback CPU assertions and a public-loader moving-caster WebGL fixture with mixed native/projected light reordering; point uniform now uses source 120-degree perspective with independent coverage/range clipping, unit/camera ownership CPU assertions and explicit/default/infinite-depth WebGL cases; point uniformfocused now has source positional body fitting, public-loader clip/refit/restore assertions and moving-caster/mixed-native-light WebGL pixels; point LiSPSM now retains raw normal magnitude and parent-derived direction, with hand-warp and public-loader clip/default/refit/rollback/restoration CPU assertions plus four moving-caster/mixed-light WebGL cases. Directional/spot LiSPSM also supports the source omitted/empty type default, with numeric warp/alignment and setup/view lifecycle tests plus static dark/lit WebGL pixels. Existing CPU assertions cover final map size, light budget, shader colour, setup, far-distance carry and rollback; WebGL pixels distinguish technique order. | Automatic OGRE receiver-program translation, transparent/batched surfaces, custom displacement, whole-scene/skinned clone lifecycle, stencil/projections and broader multi-block WebGL combinations remain open. |
| Shadow material dependency preflight | The effective caster and receiver names are those of the final `shadowTextures` child of each active `shadows` block; an outer `technique="none"` does not resolve material names. Earlier active sibling blocks are still evaluated before a later sibling replaces their state. | The loader gathers only effective names from the selected environment's shadow blocks. Public-loader tests verify no companion request for cleared or disabled names, and a request for both earlier and later active sibling names. | This is dependency-selection parity, not qualification of all shadow material programs or techniques. |
| `node/@visibility` | `OgreMaxModel::LoadNode` reads only `visibility`; `ParseNodeVisibility` recognizes `visible`, `hidden`, `treevisible`, `treehidden` and maps all other strings to the default/no-op state. `SetNodeVisibility` calls `SceneNode::setVisible(value, cascade)` on attached movables, without making the node itself an invisible parent. | `scene()` applies the four named effects after population, leaves the Three.js parent group visible, and treats `true`/`false` as no-op defaults. `node/@visible` is not a source visibility switch. CPU hierarchy and WebGL red/green pixels distinguish local, recursive and default behavior. Unknown misspellings such as `hiden` are rejected intentionally. | More combinations with model instances, attachments, live edits and mixed render queues remain unqualified. |
| `node`/`modelInstance` attributes | The pinned DotScene DTD declares node `name`, `id`, `isTarget` with a true default; OgreMax readers additionally use `visibility` and `modelName`. A wrapped `<model>` root is model metadata, not a source node. | Both dialects diagnose/reject unknown real-node and instance attributes. Five typo spellings have strict/permissive cases. Valid explicit/default `isTarget` is exposed as typed `userData.ogreIsTarget`, survives cloning, and false does not silently break a named look target; invalid spellings fail. The synthetic model root has no such flag. | Exact exporter-version attribute extensions and any runtime target-selection semantics of `isTarget` remain unqualified; the boolean is descriptive here, not a filtering rule. |
| Repeated `node`/`nodes` `position`, `rotation`, `scale` | Both OgreMax `LoadNode` and `LoadNodes` iterate XML children in order and call the corresponding setters for each occurrence: later values replace earlier ones. The pinned DotScene reader instead calls `child()` and uses the first occurrence. | `transform()` now evaluates every direct OgreMax transform in order, rejecting malformed intermediate values, while DotScene retains first-child selection. CPU tests cover all three fields, aliases and invalid earlier values; a two-dialect WebGL red/black fixture proves the rendered position difference. | Other source functions that duplicate scalar/transform blocks require their own inventory and tests. |
| `camera/rotation`, `camera/normal` scene/model order | `OgreMaxScene::LoadCamera` invokes orientation/direction setters in XML order. `OgreMaxModel::LoadCamera` stores final orientation and direction separately; `CreateCamera` applies orientation then only the final direction. Pinned OGRE `Camera::setDirection` ignores a zero vector. | Scene cameras replay setters; model cameras validate all vectors but apply only their final stored direction after rotation. Zero direction preserves the preceding scene orientation or stored model rotation. CPU sync/async, nested-instance, signed/empty zero and malformed overwritten vectors are asserted. Six WebGL red/green pixels distinguish both XML orders and final zero. Nonvertical explicit normals use source fixed-Y right/up/back axes, qualified by hand-derived CPU axes and four right/up marker WebGL pixels. Exactly vertical normals retain the source nonunit trace-tie quaternion and transposed view, with signs/projections, parent motion/rotation/scale, clone, native unprojection/ray and sync/async CPU assertions plus sixteen depth-discriminating WebGL samples. DotScene retains first-child selection and its zero-direction error. | Model absent-direction constructor default, overflow/underflow/float precision and target/controller/version combinations remain unqualified; see CAMERAS.md. |
| Repeated `camera/clipping` | `OgreMaxScene::LoadCamera` invokes `LoadClipping` for every block in XML order and sets both distances. Each block defaults near/far independently to 1/10000. | `camera()` applies all OgreMax clipping blocks in order. CPU tests cover last-write, missing-field reset, empty final block, far-zero, orthographic projection, invalid overwritten values and DotScene's separate first-child behavior. | Repeated clipping in additional renderer combinations remains unqualified. |
| `node/scale` above `camera` | OGRE's view matrix uses the camera's derived position and orientation, not inherited scale. Parent scale still affects the camera's derived position. | Imported perspective and orthographic cameras strip scale from their view matrix after native world updates; CPU rotated/nonuniform parent and clone tests plus two orthographic WebGL pixels qualify parent-scale changes. | Nested render views and caller-added camera children still need separate qualification. |
| `camera/@visible`, `@queryFlags`, `@visibilityFlags` | `LoadCamera` applies these via OGRE `MovableObject` setters, with zero masks leaving engine defaults unchanged. These are flags on the camera object, **not** the viewport's visibility mask. | Native camera visibility and unsigned source masks are validated and retained separately. Clone, bit-31, zero-default and human-error tests qualify state. A WebGL layer-0 plane remains rendered by a hidden camera carrying visibility mask 2, protecting the distinction from Three.js `camera.layers`. Explicit generic queries now apply masks to source parent-frustum boxes and near*1.5 spheres, with projections/dialects/parent-scale/far-zero/current-far/clone CPU assertions. | No automatic native Three.js query equivalent; specialized projection/factory/spatial-manager and nondefault engine-wide mask policies remain unqualified. See SCENE-QUERIES.md. |
| `scene/terrain/@dataFile`, `@renderQueue`, `rotation` | `OgreMaxScene::LoadTerrain` invokes `setWorldGeometry` only for nonempty `dataFile`; an explicit queue then sets that world geometry's queue. Each rotation child replaces the terrain orientation in source radians. | Standalone terrain XML is distinct from DotScene group pages. A nonempty file requests the explicit binary adapter, with queue and rotation applied to its graph. Missing/empty file creates only an empty holder; no adapter is called. Strict/permissive typo tests, no-file adapter-mode cases and queue/rotation assertions qualify these paths. Both dialects use OgreMax radians/last-write/reset; overwritten malformed rotations fail before adapters. Unsupported transforms/visibility never apply, and group-page rotation remains ignored. Two CPU tests and six rendered marker/control pixels qualify these distinctions. Another CPU test checks eight nested/overwritten rotation typo families in both dialects, strict pre-adapter failure and exact-once diagnostics; shared nested axis/angle remains a compatibility extension. | No-dataFile rotation lifecycle is not source-proved by the empty-holder extension. Standalone terrain's historical callback and terrain-scene-manager-specific behavior have no direct Three.js equivalent; binary world geometry remains an approved adapter boundary. |
| `node`/`camera` `lookTarget`, `trackTarget` | `LoadLookTarget` reads `nodeName`, `relativeTo`, `position`, `localDirection`; `FinishLoadingLookAndTrackTargets` gives explicit look position precedence over a named target. It calls scene-node `lookAt` with relative space/direction, but camera `lookAt(position)` in world space, ignoring those two fields for orientation. `LoadTrackTarget` reads `nodeName`, `offset`, `localDirection`; OGRE camera tracking ignores `localDirection`; scene nodes add offsets in world space (pinned SceneNode::_autoTrack), while Camera::_autoTrack uses the target transform by default and source world offsets in [OGRE 1.7/1.8 mode](CAMERAS.md#tracking-and-coordinate-conversion). | `scene()` follows that precedence, applies parent/local node directions without scale and uses source-default roll-preserving shortest arcs (including coincident and near-opposite cases), distinguishes camera orientation/space from scene nodes and uses world offsets for scene nodes versus target-local offsets for cameras. Both-dialect CPU and six red/green WebGL pixels distinguish these paths through target rotation, nonuniform scale and translation. Malformed/missing targets and look/track-only fields are checked. Numeric tests rotate the target and compare transformed camera/scene-node paths. Browser red/green planes prove explicit world-space camera aim and a target-local offset through target rotation. Camera targets also share source fixed-world-Y normal construction, including vertical nonunit quaternions and coincident no-ops. Two CPU tests cover parent motion/scale/rotation, sync/async roots and overflow preservation/recovery; forty-eight WebGL marker pixels qualify vertical look/track and coincident tracking across both projections/signs and scene/model roots. DotScene retains native lookAt/up compatibility. | Nested rotated/nonuniform parent scale and moving targets now have camera/node direction tests plus camera WebGL pixels; other controller and viewport combinations remain to qualify. |
| Repeated `lookTarget/position`, `lookTarget/localDirection`, `trackTarget/offset`, `trackTarget/localDirection` | `LoadLookTarget` and `LoadTrackTarget` iterate child elements in XML order and overwrite each corresponding vector, so the final occurrence wins independently. | OgreMax now folds all four fields in XML order, validating overwritten malformed vectors; DotScene retains its first-child dialect. CPU assertions distinguish final look/track vectors and re-evaluate world-space node offsets and target-local camera offsets after rotation. Red/green WebGL pixels prove that the final look position and final tracking offset select the viewed plane, including a moving target. | Combined repeated target blocks under animation controllers and nested views remain to qualify. |
| `rotation/@qx`, `@axisX`, `@angleX`, `@angleY`, `@angleZ`, `@order` | [OgreMaxUtilities::LoadRotation](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) tests `qx`, then `axisX`, then `angleX`; missing quaternion/axis/Euler components default to zero. Axis and Euler angles are radians. `order` chooses one of XYZ, XZY, YXZ, YZX, ZXY or ZYX; the reader passes the three angle values in sequence to that ordered axis constructor. | `rotation()` and all scene transform call sites use OgreMax radians and six source-matched compositions, retain quaternion/axis precedence and normalize valid quaternions. CPU tests cover all orders, defaults, precedence and malformed inputs; nested node/camera assertions plus a WebGL `zxy` plane rotation prove integration. The DotScene degree dialect is separate. | Malformed/partial forms intentionally throw instead of reproducing undefined or lax OGRE behavior; additional skeletal, billboard and attachment rendering combinations remain to qualify. |
| `node/@modelName`, model `node/@modelName`, `modelInstance` | Model reader resolves recursive model nodes; scene reader constructs instances. | `scene()` and `parseAsync()` resolve and clone model graphs. A two-level model reference loaded twice has independent nodes and animation targets; CPU positions, one fetch per resource, and red/black WebGL pixels before/after moving one animated leaf qualify this case. Missing, empty or misspelled `modelInstance/@modelName` fails instead of creating an empty holder. | Other nested model resource types, callbacks, tracking links, name collisions and ownership across failed loads remain unqualified. |
| `entity/vertexBuffer`, `entity/indexBuffer` | `OgreMaxModel::LoadEntity` calls `LoadBufferUsage` for each. Attributes: `usage` (default `staticwriteonly`, case-insensitive values `static`, `dynamic`, `writeonly`, `staticwriteonly`, `dynamicwriteonly`) and `useShadow` (default `true`). These are separate from mesh XML `vertexbuffer` streams. | `bufferPolicies()` validates both children; `parseAsync()` sets native attribute/index update hints and records the original policy. `buffer-usage.test.js` checks values, defaults, errors and two entities loading one mesh XML. | OGRE shadow copies and readback restrictions have no exact Three.js/WebGL equivalent. `writeonly` alone maps to a static hint; GPU-observed dynamic update and batch/LOD interaction still require proof. |
| `plane/vertexBuffer`, `plane/indexBuffer` | `OgreMaxModel::LoadPlane` invokes the same usage reader before creating plane geometry. | `plane()` applies hints before rendering; `buffer-usage.test.js` checks dynamic vertex and index attributes. | GPU-observed update behavior and full policy combinations remain unqualified. |
| Repeated `plane/normal`, `plane/upVector` | `OgreMaxScene::LoadPlane` iterates both children and assigns their parsed vectors on each occurrence before constructing the plane mesh; the last occurrence of each wins. | `plane()` now reads both fields in source order for OgreMax, retaining DotScene first-child behavior. CPU tests distinguish the final mesh basis/equation from the first values and reject malformed overwritten vectors; a paired WebGL fixture checks the final visible orientation. | Movable-plane dynamic updates and other plane/material combinations remain unqualified. |
| Movable and batch `@renderQueue` | [OgreMaxUtilities::ParseRenderQueue](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) returns `RENDER_QUEUE_MAIN` (50) for an empty value, otherwise accepts numeric queues or named queues with `+` unsigned offset, capping named results at `max`; `LoadStaticGeometry` and `LoadInstancedGeometry` read this attribute. | Shared `renderQueue()` accepts named offsets and priority. Ordinary XML movables now default to main instead of Three.js zero; CPU priority/inherited-order cases and paired translucent WebGL pixels prove omitted and explicit main produce the same result after background. Existing CPU tests check static/instanced batch renderables, clamping, whitespace and malformed suffixes. | Historical uint8 overflow for offsets above 255 is rejected intentionally; broader ordering with transparent multipass rendering remains unqualified. |
| `scene/externals/item` | `OgreMaxScene::LoadExternalItem` reads `@name`, `@type`, `file/@name`, position, rotation, scale, `boundingVolume`, user data/reference and note tracks; material files are separate dependencies. Repeated `file` children overwrite the item reference in XML order, even when the final name is empty. | `externalItems()` validates and retains source-order descriptors on `scene.userData.ogreExternalItems`. Every `file` leaf is validated, and the final reference reaches the explicit non-XML adapter. Material items load only their final nonempty file, including from later `externals` containers; integration tests verify overwritten missing scripts trigger no I/O and that a late material binds an RTT and plane. Repeated `externals` blocks retain every item; a public loader test confirms both adapters receive their descriptors, and later-block typos diagnose or fail strictly. Repeated note-track blocks replace the track vector; final structured tracks, source text and user-data reference reach the adapter, including empty resets. CPU/adapter tests cover last-write, empty replacements, malformed earlier blocks, ownership and updates. | Arbitrary item types have no native converter; their payloads are the approved adapter boundary. Application callback variants and remaining user-data edge cases need separate qualification. |
| `item/boundingVolume` | `OgreMaxUtilities::LoadBoundingVolume` reads `@type` (`sphere`, `box`, `mesh`), `@radius` (default 0), `@faceCount` (default 0), `size` XYZ and faces. A positive faceCount resizes the existing vector; each `faces` child writes from index zero, at most faceCount faces and three vertices per face. Zero faceCount leaves prior faces intact. | Structured vectors/faces are passed to the external-item adapter. Repeated volumes retain prior size/faces except overwritten fields; sparse faces keep zero/default vertices, and surplus faces/vertices are ignored as in the source reader. CPU/adapter tests cover repeated blocks, overwrite order, sparse and surplus entries, malformed counts and earlier invalid blocks. | The descriptor is not silently installed as a Three.js culling bound; the item adapter owns its interpretation. Exporter-version variants need further qualification. |
| `entity/subentities/subentity` | [OgreMaxUtilities::LoadSubentities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) reads `@index` with default `0` and DTD-optional `@materialName`; repeated indices overwrite earlier values. [OgreMaxScene::LoadEntity](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) invokes it for each container. Every call resizes the existing override vector to that block's child count, preserving retained slots, dropping truncated slots, and clearing it on an empty block. The model reader applies only `min(override count, mesh submesh count)` entries; [OGRE SubEntity](https://raw.githubusercontent.com/OGRECave/ogre/master/OgreMain/src/OgreSubEntity.cpp) falls back to its default material for an empty or unresolved name. | `parseAsync()` matches repeated-block resizing, including retained and dropped overrides, empty resets, missing index → slot 0 and last-write-wins duplicates. Valid surplus XML slots are ignored without material resolution. Missing/empty names and sparse slots select a fresh Three.js default material instead of retaining the mesh material. CPU tests check these boundaries and typo/invalid-index handling; a two-slot WebGL fixture proves overridden colours. | The 2008 reader can write out of bounds for indices beyond its XML block size; this loader rejects them with `E_RANGE` rather than reproducing undefined behavior. Other material/pass combinations remain unqualified. |
| `entity/boneAttachments/boneAttachment` | [OgreMaxScene::LoadEntity](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) retains the final `boneAttachments` container and attaches its nested movables to named bones with local TRS. | Deferred scene population selects the final container, including empty reset, validates all containers and attaches supported objects to OGRE-derived Three.js bones and anchors. CPU tests cover repeated containers, ignored earlier invalid bone names, typos, nested nonuniform-scale/rotation and moving poses; paired WebGL pixels qualify attached-plane placement. | Other movable types, clone lifecycle and non-XML particle-template adapter qualification. |
| `subentity/@renderQueue`, `@renderQueuePriority` | The pinned DotScene DTD declares both optional fields, while the [2008 OgreMax reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) only copies each subentity's material name. | As a documented Three.js extension, the loader maps both fields to the subrenderable's `renderOrder`, accepts them in strict mode, and checks malformed values even in overwritten blocks. CPU priority/range/typo tests and reversed translucent WebGL pixels prove the effect. | This extension is not source-reader parity; OGRE's 2008 loader ignores these declared attributes. Cross-object transparent multipass ordering remains unqualified. |
| `particleSystem/@file`, `@visible`, `@receiveShadows`, `@queryFlags`, `@visibilityFlags`, `@renderQueue`, `@renderingDistance` and application data | [Published model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx) creates an OGRE system from `file`, then applies these movable flags, queue/distance and user data/reference/notes/custom parameters separately from the non-XML template. | XML holder retains TRS/data and validates flags; the loader applies receiver, mask, query and queue settings to adapted drawables without unhiding template children. `renderAtDistance` uses one system-wide bound/cutoff. Explicit shader mappings receive the particle holder's own customParameter vector. CPU adapter, raycast, shader-binding, malformed/typo tests and near/layer/far WebGL pixels qualify these XML effects. | Particle emission and script commands remain an approved non-XML adapter boundary. Dynamic particle bounds, shadow-compositing, clone and bone-attachment combinations still need qualification. |
| `billboardSet/@sort`, `@cullIndividual`, `@accurateFacing` | Model reader parses three independent switches; [OGRE BillboardSet](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_billboard_set.html) defines sorting and individual culling; [pinned source](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreBillboardSet.cpp) selects view-direction or distance ordering and computes set bounds. | `accurateFacing` changes per-camera facing. With `cullIndividual=false`, quads share a conservative aggregate frustum bound; with `true`, each has its own conservative bound. `sort` updates priority before scene render-list construction, using back-to-front view projection or distance, with deterministic ties; disabled sorting preserves XML order. CPU camera-reversal and offscreen/moved-set tests plus WebGL pixels/draw counts distinguish these cases. | Three.js treats each quad as a renderable whereas OGRE treats the set as one; ordering against unrelated transparent objects is not equivalent. Caller-created Scenes require `updateOgreBillboards(root, camera)` before each render to refresh bounds after live billboard edits. |
| `billboardSet`/`billboard` rendering fields | [Published scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) and [model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx) apply all position/rotation/colour/rectangle and common-axis setters in XML order. Individual dimensions require both nonzero fields; a zero XML pool does not replace the 20-slot constructor pool. Rectangle components default to zero; only nonzero width and height install it, including negative extents for mirroring. | [Billboard field ledger](BILLBOARDS.md) enumerates source fields/defaults and loader extensions. OgreMax repeats, joint dimensions, zero-pool retention and default/mirrored UV rectangles now have CPU boundary/dialect tests and ten WebGL scene/model pixels. Numeric errors in overwritten fields still fail; unknown fields diagnose or fail strictly. DotScene retains its distinct first-child and dimension/rectangle extension rules. | OGRE's single-renderable cross-object ordering, arbitrary shader/material colour interactions, attachment/shadow combinations and exporter-version differences remain unqualified. |
| `userDataReference`, `userData/property`, `customParameters/customParameter`, `noteTracks/noteTrack/note` | [Published OgreMaxUtilities reader](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) reads a reference `@id` (empty by default) and the first direct text node of `userData`; the latter retains prior text if no text node is present. Each `LoadNoteTracks` or `LoadCustomParameters` call resizes and reloads its prior vector. `SetCustomParameters` then applies IDs in vector order, so duplicates are last-write. The reader also loads Vector4 values, named note tracks and timed note text. The pinned DotScene DTD additionally declares typed `property` entries inside `userData`. | Shared `objectData()` parses text, typed properties, source `<customParameter>` (plus the legacy local `<parameter>` alias), references and notes. Repeated references overwrite including empty IDs; repeated user-data blocks update text only when direct text occurs and process typed properties in order. Repeated custom-parameter blocks replace the vector; `ogreCustomParameterEntries` preserves XML order/duplicate IDs and `ogreCustomParameters` exposes effective last-write values. An explicit adapted ShaderMaterial uniform map now binds effective XML IDs per renderable draw; shared-material CPU cases and red/green WebGL pixels qualify basic use. Repeated note-track blocks replace the array and validate every block, including overwritten invalid notes. Nested element/attribute names produce diagnostics or strict errors. | Typed property extension and legacy alias are not in the 2008 reader; source-version differences, automatic OGRE GPU-program translation and static/instanced per-member custom-uniform behavior remain unqualified. |
| `scene/portalConnectedZones`, `scene/octree` | Scene reader declares loading functions but historically leaves these behaviors unfinished. | Retained metadata and diagnostics; no Three.js spatial behavior. | **Absent.** Establish exporter XML grammar and intended runtime contract before implementing. A TODO in the historical reader is not a format waiver. |
| `scene/renderTextures/renderTexture` | [OgreMaxScene::LoadRenderTextures](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) configures targets, cameras, bindings and materials. It copies the already-loaded scene background into each target; absent scene colour is black. The [published pixel-format parser](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) recognizes `PF_L16`, `PF_A4L4`, packed 10:10:10:2 and `PF_SHORT_*` alongside byte/float formats. The recognized XML attribute/child list is enumerated in [render-texture settings](RENDER-TEXTURES.md#xml-settings). Repeated scalar/list blocks overwrite earlier values in XML order. At scene root, the historical reader selects only the first `renderTextures` container. | `render-textures.js` creates targets and bindings. Target background/alpha snapshot the XML environment rather than live renderer/scene state; CPU state tests and WebGL black/green pixels under conflicting red/blue caller state qualify this default. Last-block-wins colour/plane/material/object lists, including empty resets, have state tests and a red-then-blue WebGL pixel. Repeated target containers create all named targets as a tolerant extension beyond the historical reader; public-loader, duplicate-name and later-block typo tests cover them. The default clear colour/alpha uses the final repeated environment background, with scene and fake-renderer assertions. The known target subtree diagnoses unknown names or rejects them in strict mode; a full-field positive fixture and 16 typo variants qualify validation. The newly accepted OGRE colour formats have CPU allocation cases; four representative conversions have WebGL pixels. `PF_DEPTH` now binds an actual `DepthTexture` for 1D/2D targets, with CPU binding tests and a near/far moving-plane WebGL pixel. | Several source defaults live in C++ parameter constructors and still need independent verification; original channel-layout equivalence, cube/volume depth targets, other device formats and material combinations remain unqualified. |
| Named render planes and implicit render-texture scheme | [OgreMaxScene::FinishLoadingRenderTextures](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1718-L1767) looks up a movable plane by the derived name and registers a detached plane on first use. The per-target callback selects Default when the XML scheme is empty. | 2D targets reuse the first detached equation or read the exported movable plane live. XML order, independent cameras, converted coordinates, default scheme staging and per-unit projective sampling are exercised through the public loader. | Native vertex-stage sampling and arbitrary GPU programs use explicit adapters. [RTT verification](RENDER-TEXTURES.md#qualification) |
| Reflection raw coefficients and camera state | Pinned [OGRE Math](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp) builds `R=I-2nn^T`, translation `-2dn`, without plane normalization, then composes `view*R`. Camera derives its eye as `R*sourceEye`; SceneManager reverses face winding for reflected cameras. For nonunit normals, that eye need not equal the inverse-view origin. | `reflection-matrix.js` prepares independent view/inverse/texture/eye/clipping outputs and installs raw view/eye on owned detached cameras. Math tests assert hand-derived cross terms, noncommuting views, orthographic projection, input preservation, singularity and float32 overflow. Native camera-update, ownership, explicit orthographic renderPlane, winding/forced-shadow restoration and runtime rollback tests qualify integration. Six public XML WebGL pixels prove axis-aligned nonunit depth, source eye, face selection, lateral orientation and live unit recovery. Derived orientation now uses raw reflected forward and source world up as the half-turn fallback, with rolled/live and rotated/scaled-parent CPU cases; an oblique XML shader callback pixel proves derived forward differs from inverse-view basis. Camera-specific buffer scopes now qualify ordinary/reflected nesting and same-camera re-entry with five CPU tests and two additional XML WebGL pixels; logical viewport/scissor restoration precedes framebuffer binding, with success/failure CPU assertions and a preserved outer pixel. Physical raster capture now restores post-binding overrides, native caches and pixel-ratio conversion without changing borrowed target defaults. Four unit tests and runtime context-loss rejection/recovery plus WebGL ratio-2 success/failure assertions and four scissor-clear pixels qualify this case. Camera clipping scopes now restore parent global projection/counts after nested object/material callbacks; six CPU tests and eight XML WebGL pixels with an outside-plane closer distractor qualify inherited/empty nested global plane policies. Imported camera orientation now composes raw local quaternion with parent-node orientation, retaining magnitude through reflection; two CPU tests and eight X/Z-mirror vertical-source shader pixels qualify signs/projections, rotated/scaled parents, source preservation and native compatibility. Singular carriers have CPU update/recovery assertions and real shader pixels verifying carrier determinant versus invertible view. A public runtime failure/retry/live-plane test restores hooks/raster/clipping/visibility and retains the source camera; other singular material/consumer combinations remain open. See [raw integration](RENDER-TEXTURES.md#raw-reflection-view-and-shader-eye). | Wider oblique/orthographic rendered views, billboard/shadow/orientation-consumer interactions, cloned scenes, broader local clipping, shader-build callback nesting, transmission/multisample interactions, private-stack recovery after native exceptions and broader material/controller combinations remain unqualified. The private camera's world matrix now carries the source-derived orientation, which need not be rigid and eye; it intentionally is not the mathematical inverse of its raw view. |
| `scene/staticGeometries`, `scene/instancedGeometries` | Reader creates OGRE static and instanced groups; both default `castShadows=true` and, absent `renderQueue`, retain OGRE's main queue (50). OGRE's [static constructor](https://raw.githubusercontent.com/OGRECave/ogre/master/OgreMain/src/OgreStaticGeometry.cpp) and [instanced API](https://ogrecave.github.io/ogre/api/1.10/class_ogre_1_1_instanced_geometry.html) use 1000-unit constructor defaults, but the published [OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx) explicitly sets `(1000000,1000000,1000000)` when XML omits `dimensions`. Repeated `origin` and `dimensions` children use their final setter. Only instanced geometry reads `batchCount` (additional instances after the first). Their nested temporary `entity` reads `meshFile`, `position`, `rotation`, `scale` and `subentities` only. OGRE applies `renderingDistance` to each built region/batch instance. | `batches.js` and `instance-manager.js` build Three.js batches; generated drawables receive manager shadow and queue settings, and static groups ignore `batchCount` as the reader does. Explicit manager members ignore ordinary entity visibility/material/flag/distance fields while retaining transform and subentity material overrides. `origin`/`dimensions` assign transformed submesh bounds to source-like cells; `renderAtDistance` shares each cell's centre and combined radius. Native Three.js frustum checks use the same projected sphere for all cell members. Compatible static triangle surfaces merge per cell/material. Explicit instanced members with matching vertex/index format and render state now merge per cell/material into one draw. Identical shapes retain native instance matrices; unlike shapes use dynamically rebuilt concatenated geometry. CPU geometry/layout/count/motion/nested-distance tests and WebGL pixels plus one-draw assertions qualify both cases. The implicit million-unit boundary has CPU grid-limit assertions; one WebGL draw per manager and four pixels prove merging of members 1400 units apart. Synthetic `entity/@static` and `@instanced` batches retain entity flags. Repeated manager collections and `entities` lists select the final block, as the historical reader does; discarded mesh references are not fetched, while direct manager/container/region/entity-list fields in every block are validated with strict/permissive typo fixtures. | Full material/mesh LOD, shadow, shader-instancing performance, remaining manager defaults and animation boundaries remain unqualified. |
| `environment/skyBox`, `skyDome`, `skyPlane` in XML order | OgreMax calls OGRE sky setters in child order. The [pinned OGRE SceneManager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp) stores one sky renderer; each call disables the previous renderer, and `enable=false` returns before creating geometry/material resources. | `selectedSky()` chooses the final directive; disabled skies create only a metadata holder. CPU tests and red/blue/black WebGL pixels prove replacement and clearing. | Material-script cubemaps and further sky/viewport combinations remain unqualified. |

## Camera description field validation

`camera-xml.js` checks known camera scalar/direct-child and nested transform,
clipping and target field names before camera projection construction. It
retains documented projection/transform/rotation compatibility forms rather
than claiming they are all historical OgreMax fields. All OgreMax target vectors
are parsed for malformed numbers without graph lookup, including cameras later
replaced in model attachments. DotScene retains its first-child numeric reader
while checking every block structurally. Finalization does not duplicate camera
target diagnostics; application-data validation remains in its own converter.

Two CPU tests cover 23 strict/permissive typo and prototype-like element families
in both dialects, strict constructor suppression, a positive extension/data
fixture, sync/async scene/model roots, malformed replaced target vectors with no
dependency I/O and exact-once warnings. Existing WebGL camera/target recipes
remain passing. Versioned grammar completeness, application-data pre-allocation,
cross-field representations and broader target/controller defaults remain open.
See [camera contract](CAMERAS.md).

## Shared ordinary-entity description validation

Ordinary entity descriptions now use the shared CPU decoder before public scene
target/archive/material/dependency effects, with returned buffer policies and
sparse subentity slots reused during creation. Application data and nested
transform field names validate early; fresh actual-holder data stays independent.
The original two public tests remain required alongside seven entity-preflight
regressions and 144 WebGL frames described above. Selected explicit manager
members preflight through their distinct reduced reader rules; static/instanced
named references remain strings (CDATA in the DTD), not booleans. This proves
entity-family input staging, not a whole-document no-I/O assertion for unrelated
XML families or resource-dependent faults.
Historical field/source-version and broader render/runtime combinations remain
open; see [entity description contract](ENTITIES.md).

## Repeated hardware-buffer setters

The entity/plane buffer rows now also have source-order evidence: the final
OgreMax `vertexBuffer`/`indexBuffer` independently replaces its earlier policy,
with empty/omitted fields resetting to `staticwriteonly`/`true`. Every block is
validated. The DotScene compatibility extension retains its first-child rule.
CPU tests cover both roots/object families, independent geometry, repeated
defaults, empty values, strict/permissive typos and invalid earlier/later blocks.
Observed GL DYNAMIC_DRAW allocations, vertex/index bufferSubData calls and four
rendered pixels qualify ordinary plane updates after first upload. This closes
that GPU-observation case, not morph/skin, batch/LOD, access restrictions or
device/performance combinations. See [buffer policy contract](BUFFER-USAGE.md).

## Billboard custom-parameter binding evidence

The [published scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
calls `SetCustomParameters(billboardSet, customParameters)` after processing the
set's children. The shared application-data row above now also has positive
billboard binding evidence: each quad inherits only its own set's effective
vector, including repeated-block replacement and live updates. CPU tests prove
facing-callback preservation, adapter-source record isolation, malformed runtime
vectors and all-before-write uniform validation. Shared-material WebGL pixels
change red/green to blue/green when only the first set is updated. Mapped records
are independent in loader-created variants, while other application uniforms
and samplers remain shared. Float32 overflow is rejected during XML parsing,
even in overwritten blocks. This does not qualify batched per-member uniforms
or arbitrary shader/material/render-list combinations.

## Nonunit node direction rotation evidence

The node `lookTarget`/`trackTarget` rows now also use the pinned
[Vector3::getRotationTo implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreVector.h).
Raw direction magnitude affects its near-parallel identity test; antiparallel
fallback uses a relative length-product threshold and source X/Z dominance.
Both-dialect XML CPU cases, direct threshold/boundary tests and a nonunit tracking
transition qualify these rules. Three WebGL distant-marker pixels verify the
nonunit XML cases. Three.js unit-vector thresholds are no longer substituted.
Bit-exact source float execution, other OGRE Real builds and exhaustive precision
limits remain distinct open qualification work.

## Source plane geometry evidence

Plane field grammar now diagnoses or strictly rejects unrecognized scalar,
direct-child and vector fields before geometry/material allocation, including
replaced vectors and model attachment descriptions. Seven typo/unsupported
families have both-dialect CPU assertions plus public scene/model/overwritten
loader cases. Direct plane position/rotation/scale are not source setters;
owner transforms and distance supply placement. The model attachment WebGL
distractor now uses source distance=-1 rather than an ignored position child.

The plane rows now also follow pinned PrefabFactory::loadManualPlane for raw-normal
distance translation, independently normalized explicit up basis, direct normalized
source-normal stream and the 65536-vertex tessellation limit. CPU raw coefficients,
positive/negative centres, skew vertices/normals, exact limit and invalid/overflow
rollback cases pass. Eight scene/model WebGL pixels qualify occlusion, skew footprint
and shader-visible normals. DotScene retains its distinct unit-distance/orthogonal
basis path. The omitted normal/up constructor defaults now have five CPU regressions
and 336 further pixels/84 draws, with a marked omitted-parallel local fallback.
See the [plane contract](PLANES.md); movable-plane lifecycle/RTT, materials,
source versions and exhaustive precision remain open.

## Movable reflection derivation evidence

Pinned MovablePlane rotates its normal and subtracts the normal's projection of
derived position from the constant, without inherited scale. RTT updates now
follow that pose rule and read live coefficients. CPU scale/rotation/mutation,
invalid-data/restoration/recovery tests and four RTT WebGL pixels qualify the
unit-normal cases. The normalized camera path still differs from OGRE's raw
nonunit reflection matrix; mirror handedness, cloning and broader combinations
remain open. See [reflection rules](RENDER-TEXTURES.md).

## Completion rule

The extension inventory is complete only after **every** XML element, attribute,
default and relevant value dialect in the published reader and a versioned
2.6.1 source (if obtainable) is mapped to implementation, explicit rejection
with reason, or a documented non-XML adapter boundary, plus a positive test for
each supported behavior. This first ledger intentionally records unresolved
reader functions and does not replace that audit.
