# OGRE skeleton XML field inventory

The later scene/model entity blend attribute now overrides the original main
instance's source/Ogre-mixer policy, without changing standalone skeleton XML or
independent manual modes. Binding/linked references also require private skeleton
XML identity; wrong-family data rejects before skin/track adoption. See
[entity integration and evidence](ENTITIES.md#entity-skeleton-blend-policy-later-reader-integration).

XML blendmode and linked animation composition now have an optional native-action
clock/fade route through OgreSkeletonAnimationMixer, including manual-LOD family
planning, rollback and late controller teardown. CPU/GPU development evidence
and explicit remaining vertex/mask/clone/source limits are recorded in
[SKELETON-BLENDING.md](SKELETON-BLENDING.md#source-aware-threejs-action-mixer).

Native skeleton replacement now preserves complete drawable state across weighted
triangles, line lists/strips and points, including live morph arrays, children,
hooks, manual matrices and shadow materials. Dense point-material slot arrays
and coloured additional passes are supported with private shader lineage and
construction-failure cleanup. CPU and 192 independently controlled native renders
qualify this integrated subset, not complete clone/JSON/source/device behavior;
see [SKINNED-LINES.md](SKINNED-LINES.md#integrated-drawable-and-material-binding).

Mesh animation assembly now merges same-name vertex/skeleton animations into one
native action, retaining skeletal state duration and each resource's sampling
time. Private source skeleton clips/helpers remain skeletal-only. Combined motion,
LOD clocks and real shadow evidence are in
[LOD.md](LOD.md#shared-animation-states-and-animated-shadow-casters); native
weight/fade/additive equivalence and executable clone/JSON behavior remain open.

Generated mesh LODs now share the sole main skeleton, with original bones outside
hidden draw levels. Attachments use private main-resource identity, not generated
or manual same-name bones. CPU and indexed/zero-face Chromium motion/rest
diagnostics qualify those assembled graphs. Manual native/source state transfer,
own-duration sampling and missing-bone filtering now have integrated CPU/WebGL
evidence; full weighted/native-clone/rehydration qualification remains open.
See [LOD.md](LOD.md#manual-animation-and-attachment-integration).

## Source defaults, precision and mesh binding follow-up

Development 2026-10-07, new tests/coverage deferred. The pinned
[XML skeleton reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp)
reads bone/animation names as empty strings and omitted animation length/key
time through parseReal's zero default. Conversion now follows those rules:
empty names are valid hierarchy/track lookup keys, including omitted references
which resolve to a real empty-name bone. Duplicate empty names still reject;
unknown references, malformed/empty numeric tokens, explicit negative lengths
and overflowing numbers remain errors. Mesh names/lengths have the same defaults,
but mesh pose/morph key times remain required by their distinct source reader.

Recognized rest/key transform scalars now convert to default source Float32
before vector/quaternion arithmetic, including ignored repeated blocks and axis
components which normalization could otherwise hide. Owned wrappers preserve
caller DOM and first-canonical/alias/factor selection. Underflow and signed zero
remain valid. Quaternion normalization/native arithmetic is still the bridge's
safe policy, not bit-identical OGRE quaternion math or double-Real qualification.
The [native skeleton factory](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkeleton.cpp)
and [configuration](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreConfig.h)
confirm the retained 256-handle limit; no larger limit was inferred merely from
the serialized ushort representation.

All selected animation links now decode references and finite Float32 scales
before any linked dependency, including when a malformed later link follows a
valid earlier link. Omitted scale stays one, negative/zero scales stay valid.
Nonempty resource names remain a protective local requirement. `links` retains
the existing source elements; `linkValues` supplies owned decoded values to
asynchronous resolution. Public synchronous parsing validates the same fields.

Whole-mesh skeletal binding now validates every influence mapping/layout before
attaching bones, changing source handle buffers or replacing any renderable.
A missing bone in a later submesh leaves earlier objects/handles and source
bone parents unchanged, and corrected retry can bind the same objects. This
preflight does not promise rollback of arbitrary caller-overridden native
methods after the valid plan begins construction.

CPU diagnostics verify defaults, empty-name hierarchy/tracks, rounded rest/key
values, ignored transform overflow, late influence failure/retry and eight
strict/permissive string/document sync/async invalid-link operations with zero
dependency requests, followed by valid rounded-link retry. Eight Chromium cases
(two projections, mesh pose/skeleton, named/unnamed clips) apply zero-duration
XML clips to real morph/skinned vertices and restore green rest pixels; moved
pixels match independent native translated controls, GL0/no browser errors.
Existing geometry/skeleton-blend tests pass 29/29. Existing skeleton/shared-
animation replay is 16/17, not green: the first-block rotation assertion expects
double-precision pi/2 at 1e-12 rather than the newly rounded source angle.
No assertion or tolerance was changed. Fresh tests/coverage, broader required
fields/order, links, precision, clone/device and complete V2 qualification remain
open; the historical coverage result is not a PASS for this worktree.

Explicit skeleton state application now resolves absolute times with source
Float32 equality/wrapping/zero-duration rules before committing bones. Two CPU
regressions and 288 WebGL pixels/96 two-draw frames qualify weighted local/linked
clips, numeric handles, both blend modes/projections/durations, native skinning/
attachments and atomic overflow/recovery. Caller states are immutable inputs;
runtime accumulation/fades and wider lifecycle remain separate gates.

Beyond-duration TRS keys now remain stored without extending the clip, following
`AnimationTrack::createKeyFrame`. Public strict/permissive sync/async, durations
zero/one, rest/baseinfo, clone sampling and endpoint/recovery have CPU evidence
in `shared-animation.test.js`; 96 additional WebGL pixels/32 two-draw frames
qualify skinning and bone attachments in both projections. Signed/unordered/
repeated TRS times now follow stable insertion and exact first-equal selection;
two CPU regressions cover arrays/DOM/clones, spline/spherical TRS, public modes
and errors. An independent C++ probe and another 240 WebGL pixels/80 two-draw
frames qualify source-order jumps and baseinfo/recovery. Imported TRS key times
now convert before stable insertion, and clip lengths use finite source Float32.
Two CPU regressions and the numeric probe cover rounding/collision/underflow,
public modes/orders, native motion and negative/overflow errors; another 288
WebGL pixels/144 draws cover all six XML families, including skinning. Runtime
clock accumulation and
broader lifecycle/render combinations remain open, not implicitly qualified.

This ledger covers all 20 element declarations and their attributes in the
[pinned skeleton DTD](reference/ogreskeletonxml.dtd). The
[OGRE XML skeleton reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp)
resolves dialect ambiguities. Attribute rules below are from the DTD; a stated
default is not a claim that every malformed document is rejected. The tests
provide positive cases where named, but behavior combinations remain open.

All twenty DTD owners now have direct attribute/child spelling preflight through
`validateSkeletonXML`, before bone/skeleton/clip construction and linked-resource
I/O. Five tests in `skeleton-xml.test.js` cover every owner, leaf children,
prototype-like unknown names, ignored repeated containers, XML diagnostic order,
unchanged caller DOM, required-value typos, native motion/recovery, public strict/
permissive sync/async, transitive dependency policy and corrected retry.
This checks vocabulary, not DTD cardinality/order or source numeric defaults.

Already implemented local extensions remain explicit: bone/keyframe transform
aliases (`position`, `translate`, `translation`, `rotation`, `rotate`), quaternion,
attribute-axis and Euler rotation fields, nested `angle/@value`, and animation
`interpolationMode`/`rotationInterpolationMode`. They are not additional fields
in the pinned skeleton DTD and do not establish exporter-version completeness.

Rest position/rotation/scale and key translate/rotate/scale now select the first
canonical child like the source reader, with first local-alias fallback only
when canonical content is absent. Selected uniform scale still wins over axes.
All recognized repeats validate malformed numbers/rotations before selection;
the input DOM remains unchanged. Two CPU tests qualify TRS, native motion,
baseinfo, endpoints/cursor recovery and public strict/permissive sync/async
errors/retry; 60 WebGL pixels/20 two-draw frames qualify skinned triangles and
bone attachments in both projections. This does not qualify arbitrary DTD
ordering/cardinality, ignored-field Float32 overflow, raw nonunit rotations,
all sparse defaults or wider lifecycle/render combinations.

Zero-keyframe skeleton tracks now follow source no-op application, retaining
duration/target identity without empty native TRS buffers. Empty/omitted key
blocks follow the reader despite DTD requiredness; scene-node empty keys now
have separate target-reset qualification in ANIMATIONS.md. Baseinfo still requires a matching target and a keyed reference,
even for an empty current track: missing targets reject with `E_RANGE` and
unsampleable zero-key references with explicit `E_FORMAT`. Three CPU tests cover
durations, XML order, errors/duplicates/modes, native playback/clone, source-state
normalization, linked no-op clips and public sync/async retry. 216 WebGL pixels/
72 two-draw frames qualify native/source-state playback, skinning and attachments
in both projections/durations/blend modes. Broader linked target/base dependencies,
lifecycle/render combinations and source precision remain open.

| Element | DTD attributes (presence/default) | Loader path and positive evidence | Outstanding discrepancy or qualification |
| --- | --- | --- | --- |
| `skeleton` | `blendmode` (average) | `skeleton()` selects average/cumulative blending; `skeleton.test.js`, `skeleton-blend.test.js`, `skeleton-xml.test.js` | Known-owner spelling is checked throughout the tree; DTD ordering/cardinality and wider lifecycle remain open. |
| `bones` | none | `skeleton()` constructs an ordered bone forest; `skeleton.test.js` | DTD cardinality/order validation is incomplete. |
| `bone` | `id` (implied), `name` (required) | Explicit and implicit handles, names, sparse ordering and 256-handle bound; `skeleton.test.js` | The DTD requires a position and rotation child, but missing rest transforms can still default silently. |
| `position` | `x` (required), `y` (required), `z` (required) | Bone rest translation through `transform()`; `skeleton.test.js` | Missing required coordinates currently default to zero. |
| `rotation` | `angle` (required) | Bone rest orientation through `transform()`; `skeleton.test.js` | A missing angle can default to zero; child-axis cardinality is not fully validated. |
| `axis` | `x` (required), `y` (required), `z` (required) | Bone/keyframe axis-angle quaternion; `skeleton.test.js` | Missing required components can default to zero. |
| `bonehierarchy` | none | Named parent links, duplicate/cycle checks; `skeleton.test.js`, `skeleton-xml.test.js` | Unknown attributes/children diagnose; DTD order/cardinality remain open. |
| `boneparent` | `bone` (required), `parent` (required) | Range-checked named links and spelling diagnostics; `skeleton.test.js`, `skeleton-xml.test.js` | Broader hierarchy/source-version qualification remains open. |
| `animations` | none | Native clips and skeleton state evaluator; `skeleton.test.js`, `skeleton-blend.test.js` | Duplicate animation names reject against the source factory with both-order and public sync/async retry tests; wider lifecycle remains open. |
| `animation` | `name` (required), `length` (required) | Duration, interpolation and unique names; `skeleton.test.js`, `interpolation.test.js`, `loader.test.js` | Source-level ordering, wider precision and lifecycle remain open. |
| `baseinfo` | `baseanimationname` (required), `basekeyframetime` (required) | Rest-relative rebasing from immutable clips; `skeleton.test.js` | Omitted/empty names select self and omitted time selects zero, following the pinned XML readers despite DTD requiredness. One public CPU test covers both orders, strict/permissive sync/async, immutable references, native motion/scale, malformed/overflow errors and retry; 192 WebGL pixels/96 draws qualify pose defaults/endpoints/recovery, not skeleton skinning. Explicit malformed/empty numeric tokens reject deliberately rather than silently defaulting. Source Float32 wrapping now preserves equality, clamps negative reference time at the first key, and never divides for zero duration; helper/pose/skeleton/public CPU tests, an independent C++ expression probe and 64 WebGL pixels/32 draws qualify the cases. Double-Real/wider precision, broader quaternion/skinning and lifecycle remain open. |
| `tracks` | none | `transformTracks()` assembles ordered tracks; `skeleton.test.js`, `skeleton-xml.test.js`, `loader.test.js` | Unknown fields diagnose; zero-key tracks are no-ops with retained source base-target checks. Wider source ordering/cardinality remain open. |
| `track` | `bone` (required) | Name-bound unique per-clip bone target; `skeleton.test.js`, `loader.test.js` | Duplicate targets reject against the source factory; distinct bones and reuse across clips have positive native motion/copy evidence. Broader lifecycle remains open. |
| `keyframes` | none | Time-ordered sampling, zero-key no-op and field spelling; `skeleton.test.js`, `skeleton-xml.test.js`, `loader.test.js` | Empty/omitted blocks follow the reader rather than DTD requiredness; zero-key references for baseinfo reject explicitly. Wider source key-order/precision/lifecycle remains open. |
| `keyframe` | `time` (required) | TRS keys, duration/range and spelling checks; `skeleton.test.js`, `skeleton-xml.test.js` | DTD child order, source precision and wider combinations remain open. |
| `translate` | `x` (required), `y` (required), `z` (required) | Relative translation keys; `skeleton.test.js` | Missing required components can default to zero. |
| `rotate` | `angle` (required) | Quaternion keys; `skeleton.test.js` | Missing angle/axis can be accepted as identity in some paths. |
| `scale` | `factor` (implied), `x` (implied), `y` (implied), `z` (implied) | Uniform factor takes priority over per-axis values, including animation keys; `skeleton.test.js` | DTD comment recommends one representation, but the reader gives factor precedence when both are present; extreme scales and blend lifecycle still need qualification. |
| `animationlinks` | none | Deferred linked-skeleton dependency resolution with transitive clip and base lookup; [linked bases](#linked-base-animations) | Cross-version linked animation exports still need qualification. |
| `animationlink` | `skeletonName` (required), `scale` (1.0) | Linked tracks, first-name precedence, outer scale, cycles and spelling-policy propagation; `loader.test.js`, `skeleton-xml.test.js` | Wider resource ownership and lifecycle remain open. |

This is an inventory of the DTD, **not** a declaration that all skeleton XML
semantics are implemented or rendered. Required-field checks, child structure,
duplicate mappings and linked animation behavior still need further fixtures.

## Linked base animations

`baseinfo/@baseanimationname` first searches local animation names, then the
linked skeletons in XML order, including their transitive links. Multiple
links to the same source name use the first scale. The loader still validates
the scalars in repeated declarations so a malformed value fails before I/O.
An intermediate linked skeleton can carry a clip through to a destination
with matching handles even when the intermediate skeleton has no matching
bone. [OGRE XML serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp)
[OGRE Skeleton lookup](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkeleton.cpp)

The loader samples original relative keys from the reference clip by bone
handle. Base sampling uses the reference clip's duration and ignores link
scale. Rebasing subtracts the base translation, composes the inverse base
quaternion and divides by the base scale. It happens eagerly against
immutable original keys. OGRE applies the rebase on first playback. As a
result, comparisons that depend on first-play order between two independently
rebased clips remain outside this qualification.
The linked playback clip uses the destination rest transform and the
outermost link scale. Relative keys preserve motion independently of the
source bone's name, rest transform and invertibility. Only the playing
skeleton needs each keyed handle. Bone scales of zero remain valid in an
animation library. A sampled zero **relative base scale** rejects because
rebasing divides by it. [OGRE base application](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp)
[OGRE track application](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp)

`parse(xml).skeleton.deferredBaseAnimations` lists the local clip names that
depend on unresolved linked bases. Those clips enter `animations` only after
`parseAsync` or `load` resolves their bases. Missing and empty reference
tracks, missing clips, cycles, wrong document families and overflowing values
fail during asynchronous assembly before publication.

Development checks passed 593 CPU assertions and 86 successful async loads.
The matrix exercised two strictness settings, both presence and absence of the
intermediate handle, duplicate links, competing names, wrapped or exact base
times, distinct rest transforms, zero source rest scale, nine error cases
and retry/concurrent resources. In Chromium, 192 image comparisons matched
independently transformed Three.js geometry, including the bone attachment.
The matrix covered normal draws and XML render textures, native mixer and
source playback, linked and local-rebased clips and both camera projections.
All 96 sampled scene states contained both visible objects, and transitions
produced 72 distinct-frame witnesses. No shader or WebGL errors occurred.

Three public OpenRTS mesh/skeleton pairs additionally passed 12 strict and
permissive synchronous/asynchronous mesh loads with 338 assertions over
geometry, UVs, face indices, skeletons and animation values. The infantry
model's three clips moved the checked skinned vertex. These files establish
interoperability with existing resources and have no exporter-version marker
or linked base animation. [OpenRTS source assets](https://github.com/methusalah/OpenRTS/tree/6066640f8ef2fa18b1de3e0dd213e4871b4b8543/core/assets/models/human)
