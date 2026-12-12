# Animation interpolation and XML states

## State activation order

[OGRE AnimationStateSet](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationState.cpp)
removes a state on each enable notification and appends it when enabled.
[SceneManager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp#L2158)
resets affected nodes before applying the enabled list. The loader uses this
order for scene/model rotations, skeleton composition and vertex animation.
For instance, with X and Y scheduled in that order, assigning
`x.enabled = true` makes the rotation product Y × X even when X was enabled.
Calling `play()` on an already scheduled action keeps its position.
A stopped action needs a new `play()` to participate. Native `reset()` also
writes the enable flag. Zero-weight morph states still replace earlier
streams. The controller reads the time returned by Three.js for each sample,
including reflected ping-pong cycles, while preserving the native action clock.

The hooks are instance-local. Evaluation rollback restores ranks and samples
alongside the native action fields. Disposal restores the owned enable
descriptor and play hook while retaining application replacements.

Development checks on 2026-12-12 used temporary fixtures. Node verified 160
rotation poses across scene dialects, models and skeleton runs, including
forced rejection and retry, plus 16 morph stream checks with zero weight and
uncaching. Chromium WebGL1/2 and Firefox WebGL2 each checked 240 orthographic
and perspective frames against projected marker centres within 0.8 pixels.
Permanent regression coverage remains pending.

## Integrated source rotations (development 2026-10-07)

Primary evidence: published
[OgreMaxUtilities::LoadRotation](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx),
and pinned OGRE
[NodeAnimationTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp),
[Quaternion](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreQuaternion.cpp),
[RotationalSpline](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreRotationSpline.cpp).
These prove the cited reader/runtime rules, not every exporter-version grammar.

The complete rotation path now distinguishes source keys from node orientations:

- OgreMax quaternion, axis and angle inputs convert to finite default Float32
  Real before construction. Supplied axis magnitudes are not silently discarded.
  A node normalizes the constructed rotation, rather than normalizing its axis
  first. Ordinary DotScene retains its separate input/unit-axis convention.
- Scene/model/skeleton keys retain quaternion magnitude. Normalizing endpoints
  before interpolation changed valid XML: interpolating `(0,0,0,2)` toward
  `(0,0,1,0)` at one half previously gave 90 degrees instead of about 53 degrees.
  Retained model key slots also preserve these raw values.
- Euler conversion follows the source matrix-to-quaternion representative sign.
  Positive trace selects positive W; otherwise the first strictly largest
  diagonal selects a positive component. This matters for spline arcs even
  though opposite quaternion signs represent the same static orientation.
- Nlerp and the near-parallel spherical fallback normalize; standard spherical
  interpolation retains its source output magnitude. Spline tangents use the
  general quaternion inverse, source sine-epsilon logarithm and exponential,
  without additional endpoint/tangent normalization.
- Baseinfo uses raw source sampling and the general inverse, preserving relative
  magnitude through rest recomposition. Owned node/skeleton weighting then
  normalizes at node publication. Native Three.js mixers instead receive unit
  final samples through a separate factory. Both factories are privately bound
  to each original/cloned track and use its own arrays and result buffers.

Transient diagnostics, without new formal test files: 3,120 analytic checks
cover scene/model synchronous/asynchronous paths, four interpolation settings,
open/closed/antipodal/nonunit keys, exact/interior times, weights, native mixers,
clones, skeleton states and invalid overwritten inputs. Fourteen further checks
cover raw baseinfo, retained model keys, dialects and staged failure; 36 verify
Euler signs across six orders and multiple turns. All pass.

Chromium compares 1,344 scene/model and 2,688 skeletal-mixer whole frames with
independent analytic native controls. Skeletal coverage includes triangles,
segments, strips and points; both projections, all four settings, keys/times and
weights are covered. All 4,032 comparisons are exact, nonempty and GL0. The prior
256 transform frames replay successfully. An older manual-LOD replay script
fails during setup because it omits the now-required `levels` descriptor; it is
not a rendering result or evidence of manual-LOD parity for this revision.

The unchanged full suite is still nonconforming: both initial and final replays
are 684/707, with 23 failures. Seven additional failures use double-angle
or exact right-angle expectations at tolerances below source Float32 differences
(scene root/camera/tracking, shadow position, terrain and light direction/clone).
No assertion was changed or excluded. They require formal qualification along
with the preceding 16 failures; the analytic/GPU results do not turn the suite
into a global PASS. New formal tests and coverage remain deferred, not waived.

Arithmetic/trigonometry is still JavaScript double between decoded Float32
inputs and native Float32 output buffers, not bit-identical source execution.
Zero/underflowed quaternions, invalid axes and overflow reject instead of
reproducing undefined native behavior; ambiguous zero antipodal blends keep
the existing safe first-rotation policy. Full raw/nonunit rest composition,
linked/manual-LOD/batch/shadow/RTT/controller/device/exporter combinations,
arbitrary native JSON serialization and the full XML inventory remain open.

Node-key XYZ/present-scale defaults now follow the shared source Float32 decoder,
while model retained families and existing DotScene node-key rotation/default
compatibility remain distinct.74 transient CPU checks and288 scene/model native-
control WebGL frames qualify transform parsing/lifecycle, not complete animation
precision. See [source transform integration](SCENE-STRUCTURE.md#source-transform-vectors-and-present-scale-defaults-development-2026-10-07).

Development follow-up (2026-10-07, new tests deferred): the animation/target
transaction now attempts every independent restoration field, pose component and
world-cache refresh. Secondary failures publish E_RESTORE through the privately
bound resource operation without replacing the original failure, including null
or undefined; a throwing diagnostic destination cannot stop rollback. Separate
source-pose samplers now join native mixer/control interpolant cache and result
buffer snapshots. Temporary event dispatch restores its exact original own
descriptor (or removes the temporary own property), preserving later application
replacements. Rejected frames publish no loop/finish event; listener exceptions
after a successful commit still cannot undo observed application effects.

Targeted CPU diagnostics cover both dialects, Repeat/Once, simultaneous fade/warp
pool returns, two animated nodes, all sampler/native binding buffers, exact
dispatcher descriptors, a throwing first cache refresh and successful later
refresh, primary-error identity, event suppression and corrected retry. A separate
target diagnostic verifies binding/orientation restoration despite a refresh and
diagnostic observer failure. Existing animation-policy/target-lifecycle tests
pass 17/17 with DOMParser bootstrap. Eight Chromium combinations (two dialects,
two projections, Repeat/Once) retain green pixels after a rejected update and
match independently constructed native red-background controls after a corrected
advance, with GL0/no browser errors. These are development checks, not new
automated regression tests, full transition/clone/device qualification or coverage.
The native state layout is checked against installed Three.js r160
[AnimationMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationMixer.js)
and [Interpolant](https://github.com/mrdoob/three.js/blob/r160/src/math/Interpolant.js).

Library-only loading and idempotent manual installation now have a shared
scene/model/resource lifecycle contract with pose-preserving disposal/reinstall;
see [ANIMATION-POLICY.md](ANIMATION-POLICY.md) for source rules, qualification
and remaining boundaries.

Initial-state selection now distinguishes OgreMax scene blocks, final model
vectors and reused host rules. Identity is recorded without changing live TRS;
state installation does not evaluate zero time. Seven CPU regressions and 448
imported/448 native WebGL frames qualify snapshots, lifecycle and complete owned
rollback. Source-corrected legacy expectations and remaining boundaries are
documented in [NODE-INITIAL-STATE.md](NODE-INITIAL-STATE.md).

Scene/model node libraries now replay source XML creation order. Scene-first
names suppress later model tracks; model-first scene declarations reject the
source duplicate-state error, including disabled states. Native skeletal clips
retain independent identity/playback. Seven CPU regressions and 192 imported/
192 native WebGL frames qualify order, failure ownership and corrected retry;
the initial-state follow-up above qualifies those cases; broader lifecycle/options remain open. See
[ANIMATION-LIBRARY.md](ANIMATION-LIBRARY.md).

Model dependency assembly now rebuilds node animations in referenced-root/
referenced-child-before-host order, with one outer prefix and first-name creation
across model boundaries. Empty names receive that prefix; resource clips retain
their identities. Seven CPU regressions and 192 imported/192 native WebGL frames
qualify these cases. The follow-up above qualifies scene/model library
interactions; see [MODEL-NAMES.md](MODEL-NAMES.md) for other limits.

The pose/clock transaction now includes downstream target/controller updates.
Late tracking or synchronous adapter errors restore owned animation TRS/action/
mixer state and inherited camera matrix caches; corrected updates start from the
last successful time. Seven CPU regressions and 64 imported/64 native WebGL
frames qualify model-root adoption, repeated tracking, failed rebinds and these
error/retry/loop interactions. Adapter state, already-published events and native
clone/JSON ownership remain outside this scoped guarantee; fade/warp development
now has the additional diagnostics above. See
[target lifecycle](TARGET-LIFECYCLE.md).

## Node XML description stage

The published [scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
read absent node-animation name/length/key time as empty/zero/zero. Empty
interpolation strings do not invoke a setter. Conversion now follows these
defaults; explicit malformed/empty numeric tokens and invalid modes/flags still
reject. DotScene's pinned DTD requires name, length and key-time attributes; its
existing loader path retains nonempty-name and finite-clock guards and rejects
empty interpolation tokens. Nonempty CDATA names are a local guard, not a DTD
lexical restriction or proof of all source factory behavior. Skeleton/mesh animation
defaults are separate and unchanged. The prior empty-name negative assertion was
reclassified to DotScene, retaining its existing nonempty-name input guard;
new OgreMax absent/explicit-empty positives prove the source difference.

`readNodeAnimationValues()` shares CPU description decoding between preflight
and native track creation. It checks animations/animation/keyframe/TRS/axis/angle
field spelling and selected numbers, returning owned row arrays in XML order,
settings/state and a read-only source identity. No native clip, track, mixer,
camera, geometry, material, target, archive or adapter is created. Existing
generic transform aliases/forms remain compatibility extensions, and the prior
node-key transform arithmetic retains its existing composition policy; source
XYZ/defaults now have the linked source-transform follow-up. This is not complete numeric/partial-vector
parity across all historical source builds.

`validateNodeAnimations()` preflights recognized node/modelInstance owners before
public scene RTT/archive/material/mesh effects. It does not descend opaque,
prototype-named, application-data, environment, bone or geometry-manager payloads.
DotScene duplicate names reject during this stage; referenced model instances
still require later loading/retargeting. Effective descriptions are held in a
WeakMap by owner identity, emitting spelling diagnostics once. Deferred owners
decode under the original policy. Caller DOM remains unchanged; changing it from
callbacks between stages is not a supported cache-consistency contract.

### Repeated model vectors and creation order

The model reader resizes its node animation vector for each animations block.
The decoder now folds blocks by slot: shrink/empty drops slots; growth creates
new defaults. Surviving slots retain interpolation when the next string is absent
or empty, and retain whole omitted translation/rotation/scale key families by key
index, not timestamp or name. Name/duration/state/key time reset independently;
key-vector shrinking drops keys and new keys start from identity. Explicit family
setters replace their family, including all existing compatibility forms.
Replaced declarations still validate grammar/numbers before resource effects.
Scene blocks instead append every declaration at its XML position. Model parent
tracks are created before child nodes, as in its creation path; source first-name
creation still applies across the effective model vector and child nodes.

Six CPU regressions qualify defaults/dialect separation, source vector carry/
shrink/growth/empty/reset and parent/scene order, 704 malformed sync/async rejections
and 352 retries across 22 input families/readers/policies/modes/dialects, eight
nested spelling paths, CPU/no-resource/borrowed/DOM ownership, prototype/opaque
edges, duplicate preflight and deferred/direct recovery. 160 imported WebGL
pixels/frames over 32 configurations qualify defaults/replacement/empty/order,
three rejected clock/mode/spelling inputs, retained rendering and green corrected
borrowed-material reuse. 64 native geometry controls independently prove visible/
off-frustum positions and draw counts. The unchanged 0.2-unit geometry initially
produced no fragment in both native/imported controls on a 1x1 target; the fixture
uses the centre pixel of a 5x5 target to avoid that raster-resolution limitation.

This closes this description/default/selection stage, not all XML/controller
transactions: unrelated families, resource-dependent/model-reference collisions,
arbitrary events/fades/warps, clone/JSON rehydration, combined transform/device
limits and versioned OgreMax grammar remain release gates.

## Active-state input preflight

Before advancing the owned XML mixer, `updateOgre` checks every enabled,
scheduled action's time for finite source Float32 representability (`E_RANGE`)
and raw weight for a finite nonnegative value (`E_FORMAT`). This deliberately
rejects malformed application inputs rather than copying OGRE's unchecked
[state setters](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationState.cpp#L73).
An invalid later action cannot cause an earlier action to emit `finished` before
rejection. Disabled/stopped actions are ignored; corrected states can resume.
One CPU regression covers all three readers, both policies, sync/async loading,
NaN/infinity/overflow/negative inputs, unchanged clocks/poses/event counts,
disabled/stopped isolation and recovery. Forty-eight WebGL pixels/24 draws cover
invalid time/weight and corrected endpoint holds in both projections/readers.
This is input preflight, not rollback of arbitrary events: callback mutations,
fade/warp control values, transform overflow and cross-controller side effects
remain separate lifecycle gates.

Scene/model keys specify translation, quaternion and scale relative to each
node's source initial state (identity or a captured owner pose, as described
above). Skeleton keys are offsets from each bone's rest pose:
translation adds, rotation composes after the rest rotation, and scale multiplies.
Missing key components use zero
translation, identity rotation and unit scale, as in the source reader.

## Shared OgreMax animation declarations

[OgreMaxScene::LoadNodeAnimation](https://www.drivehq.com/folder/p4906403/1245180367.aspx)
reuses an existing named animation and creates a new uniquely handled node track
for every declaration, including repeated tracks on the same node. Duration and
interpolation are initialized only on clip creation; enable/loop state is created
only once. The loader now retains those first parameters, appending source-ordered
tracks and configuring every sampler with the first clip's interpolation.
The owned XML evaluator adds translation and composes weighted rotation/scale
from these tracks, rather than relying on native duplicate-binding normalization.
Use the documented `updateOgre` controller to obtain source composition.

The historical [OgreMaxModel::CreateInstance](https://www.drivehq.com/folder/p4906403/1245180364.aspx)
instead puts track/state creation inside its new-name condition: later same-name
declarations are ignored, including those on another model node. The wrapper's
scene/model source marker now selects these distinct rules. Later declarations
still validate malformed numbers/modes/flags/keys deliberately rather than hiding
human errors. DotScene instead calls
[SceneManager::createAnimation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp#L2044)
unconditionally in its
[node reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp#L912).
Every repeated scene-wide name therefore rejects with `E_FORMAT`, even identical
declarations on different nodes. The previous shared-clip extension was removed.
One CPU regression covers identical/different declarations, both orders, same/
different nodes, prototype-like names, strict/permissive sync/async, valid distinct
names and retry/stop/restart. Twelve additional WebGL pixels/six draws qualify
rejection followed by valid rendering and stop/restart in both projections.

Three CPU tests qualify first settings, XML orders, weighted same-node TRS/rotation
composition, differing later interpolation, malformed ignored declarations through
public strict/permissive sync/async, model first-only creation and independent
instances. Former negative tests for valid OgreMax parameter differences and
duplicate tracks were corrected against this source; DotScene/invalid-field
negative checks remain. Ninety-six WebGL pixels/48 draws qualify scene addition
versus model first-only behavior, order/state, weighting, disabled manual edits
and restart in both projections. Beyond-duration keys are qualified below;
broader model initial-state/controller/clone/JSON, source versions and precision
remain gates; these cases do not establish complete animation parity.

## Keys beyond declared clip duration

[AnimationTrack::createKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L129)
stores keys without an upper duration bound. The clip duration controls playback;
a later key can still affect interpolation before that endpoint. Scene/model and
skeleton TRS conversion now retains these keys rather than rejecting them or
extending the clip. This also applies when a later shared OgreMax declaration has
a longer duration than the first, effective declaration, and to zero-duration clips.
Clone-safe samplers retain the complete arrays; skeleton baseinfo samples within
the original reference duration without discarding later keys.

Three CPU regressions cover scene dialects, models, skeleton rest/baseinfo, public
strict/permissive sync/async, durations zero/one, endpoints, cursor recovery,
unchanged clip duration and malformed timestamps. The old skeleton upper-bound
negative fixture was replaced by an invalid numeric token, retaining rejection
coverage while qualifying valid beyond-duration motion. Ninety-six scene/model
WebGL pixels/48 draws and 96 skeleton/attachment pixels/32 two-draw frames prove
interpolation and recovery in both projections, including baseinfo.
Signed, unordered and repeated TRS times now follow source stable insertion and
exact-key selection, qualified separately below. Source Float32 timing, arbitrary weighted/controller/LOD/shadow
combinations and clone/JSON lifecycle remain separate compatibility gates.

## Stable signed/repeated TRS key insertion

[AnimationTrack::createKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L117)
uses upper-bound insertion, sorting signed times and preserving insertion order
for duplicates. [getKeyFramesAtTime](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L51)
selects the first equal key at an exact timestamp. Immediately after it, the last
duplicate is the interpolation left endpoint, permitting a discontinuity.
TRS conversion now sorts owned frame/time records without changing caller DOM;
the clone-safe native interpolant adds exact lower-bound selection instead of
Three.js's last-equal choice. Every duplicate retains its transform and spline
tangent contribution; neither optimization nor conversion removes it. Signed
timestamps do not make negative update deltas valid: controller delta guards stay.

Two CPU regressions cover signed/order/duplicate arrays, exact and adjacent
sampling, all-equal endpoints, spline tangents, independent clones, unchanged DOM,
public scene dialects/models/skeletons, both XML orders, spherical rotations,
scale, malformed timestamps and cursor recovery. Former negative-time/duplicate
helper oracles were replaced by positive array assertions; bad numeric errors
remain tested. The extended WebGL matrix adds 240 scene/model pixels/120 draws
and 240 skinning/attachment pixels/80 two-draw frames for signed unordered repeated
keys in both orders/projections/durations, including baseinfo and endpoint recovery.
An independent [C++ expression probe](reference/key-order-probe.cpp), compiled
with `-std=c++17 -ffp-contract=off`, confirms stable insertion and key selection.
Mesh pose/morph insertion and imported Float32 clocks are qualified below; runtime clock arithmetic, arbitrary weighted/deformation/
LOD/shadow combinations and clone/JSON lifecycle remain separate open gates.

## Stable mesh pose/morph key insertion

The pinned [vertex-track factories](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L659)
use the same signed stable insertion and first-equal selection as TRS tracks.
Mesh keys now convert timestamps to default source Float32 before sorting owned
frame/time records. Distinct numeric tokens that round to one Real keep XML order.
Pose lists and absolute morph GPU slots remain aligned with these records. Both
use the shared exact first-equal sampler; pose baseinfo first-reference sampling
uses it too. Signed reference times interpolate within negative keys rather than
always clamping; only samples before the first key clamp to that first key.

Pose track construction independently applies Float32/stable sorting to direct
inputs. Its native trim implementation now retains reference rows by key index,
not a timestamp map that merged duplicates. Clones own independent arrays/lists;
optimization retains the source boundaries. Morph clones retain their scalar
source factory. Three CPU regressions qualify direct trim/rounding, public pose/
morph strict/permissive sync/async, both orders, negative/exact baseinfo, native
vertex motion, Float32 collisions, DOM ownership, invalid/overflow times and retry.
Former duplicate/negative-time rejection oracles were corrected against the source;
malformed and overflow tests remain. The C++ key-order probe now also checks
collided Float32 keys. 192 additional WebGL pixels/96 draws prove signed motion,
exact duplicate jumps, later interpolation, baseinfo and recovery in both orders
and projections. Wider raw/influence/normal arithmetic, weighted skin/LOD/batch/
shadow combinations, arbitrary time edits and JSON/controller lifecycle remain open.

## Source Float32 imported animation clocks

The pinned [OGRE Real declaration](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgrePrerequisites.h#L61)
uses `float` unless a double-precision build is selected. Scene/model/skeleton
key times now round before stable insertion, like mesh keys, and generated native
tracks use Float32 time buffers. All XML clip lengths (including pose/morph) use
the same finite source conversion. Positive underflow becomes zero; explicit
negative raw lengths reject before underflow, deliberately preventing human errors
and Three.js's negative-length auto-fit. Nonfinite XML tokens reject as format
errors; finite source values overflowing Float32 reject with `E_RANGE`.

Two CPU regressions qualify signed zero, underflow, decimal/large-time rounding,
collisions in both source orders, every public XML animation kind, strict/
permissive sync/async, unchanged lengths, native pose/morph/bone/node motion,
overflow/negative errors and corrected retry. The previous long-time double-
precision extension oracle was corrected to source collision/endpoint behavior;
clone independence remains asserted. 288 additional WebGL pixels/144 draws qualify
both projections/orders, positive/underflow durations and all six XML animation
families, including native skinning. The C++ expression probe also checks duration,
underflow/signed-zero and large-key Float32 rules.
This qualifies imported clock values, not every runtime clock or interpolation
arithmetic operation. Owned XML node actions now accumulate Float32 as described
below; ordinary native mesh/skeleton mixers and global fade clocks still use
JavaScript doubles. Broader controller clocks, double-Real builds, weighted/
renderer precision and clone/JSON lifecycle remain separate release gates.

## Owned XML node action accumulation

[AnimationState::addTime/setTimePosition](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationState.cpp#L73)
adds source Real increments before loop/clamp resolution. Owned scene/model XML
actions now round previous time, scaled increment and sum through an instance-
local Three.js r160 time-step hook. Infinite Repeat uses Float32 signed fmod,
avoiding native large-quotient subtraction cancellation; a negative remainder
adds duration in Float32. A rounded unchanged position does not wrap anew.
Paused explicit seeks retain native behavior with a rounded time. Native action
scheduling/loop/finish handling still runs; no prototype or unrelated mixer changes.
Finite repeats/PingPong have rounded native clock results, not full renderer parity.

`updateOgre` rounds its animation delta and, on failure, restores owned poses,
action time/pause/enable/loop/effective fields and mixer time/accumulator index.
This is not rollback of dispatched events, fade-pool releases or later adapter/
cross-controller side effects. Direct calls to the exposed mixer do not receive
the wrapper's transaction. Nonloop endpoint auto-pause is corrected below; scheduled starts, fades/warps,
mesh/skeleton native clocks and clone/JSON/controller rebuilding remain gates.

Three CPU regressions qualify strict/permissive sync/async scene dialects/models,
ten-tick loop/clamp, negative scale/reverse, paused seeks, long remainders, unchanged
rounded sums, finite-repeat/PingPong clock results, prototype isolation, overflow,
multi-action field/pose restoration and retry. An independently authored
[C++ expression probe](reference/action-clock-probe.cpp) confirms accumulation,
clamp, reverse and fmod. 120 additional WebGL pixels/60 draws qualify source
loop/clamp/reverse, invalid clocks, rollback/restart and disposal in both projections
and all three scene/model readers. These do not close all animation/lifecycle gates.

## Nonloop XML endpoint lifecycle

The source `AnimationState::setTimePosition` clamps nonloop time without pausing
or disabling the state. Owned XML node states now retain this behavior at both
endpoints: a held endpoint does not emit `finished` on every update, and changing
time scale can reverse playback without reset. The instance mixer dispatcher
clears native auto-pause before calling listeners; a listener's explicit pause
or disable therefore remains authoritative. Native foreign actions, Repeat
extension finishes and explicit `clampWhenFinished=false` retain native semantics.
No global prototype changes. Disposal clears the owned set and restores the
original dispatcher only if the application has not replaced it.

Two CPU regressions qualify scene dialects/models, strict/permissive sync/async,
endpoint holds, forward/reverse reuse, event state/count, listener pauses, foreign
actions/extensions, idempotent cleanup and application dispatch overrides. The
old auto-pause oracle was corrected to source enabled/unpaused assertions.
84 additional WebGL pixels/42 draws qualify endpoint holds, reverse without reset
and listener pause/resume in both projections/readers. Event-side-effect rollback,
fades/warps, nested dispatch, callback-driven disposal and clone/controller rebuilding
remain separate gates; these tests do not establish complete lifecycle parity.

## Explicit skeleton absolute-time resolution

`applyOgreSkeletonAnimations` and `skeletonBlender` now resolve absolute input
times through the source Float32 `Animation::_getTimeIndex` rule, rather than
clamping every beyond-duration request to the final key. Equality retains the
endpoint, strictly beyond positive duration wraps and zero duration never divides.
All states resolve before any pose commit, even those with zero weight; caller
state objects stay unchanged. The existing nonnegative input-time API guard stays.
This evaluates a supplied absolute clip time, not an accumulated AnimationState
clock or its loop/clamp time-position setter.

Two CPU regressions and 288 WebGL pixels/96 two-draw frames qualify direct/public
weighted local and linked clips, both modes/projections/durations, endpoints,
large-time rounding, skinning/attachments, overflow/atomic failure and recovery.
See [the state evaluator contract](SKELETON-BLENDING.md). Native mixer accumulation,
fades, raw arithmetic/rotation/scale combinations and clone/controller lifecycle
remain open rather than implied by this absolute-time qualification.

## Zero-keyframe scene/model node animations

The historical [OgreMax scene reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx)
creates a node track and state before iterating available keyframes; the
[model reader](https://www.drivehq.com/folder/p4906403/1245180364.aspx) likewise
retains an empty keyframe list. The pinned
[DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp#L946)
also creates a track/state with no keys, despite DTD `keyframe+` requiredness.
Such declarations now retain name/duration/state/interpolation but produce no
empty native TRS bindings. A formerly negative empty-key helper fixture was
corrected against these reader rules; malformed times remain negative cases.

No-op evaluation does not mean forgetting the node:
[SceneManager::_applySceneAnimations](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp#L2158)
resets every enabled track's associated node before weighting, including empty
tracks and zero weight. `ogreEmptyNodeTargets` retains internal UUIDs until final
state installation. Enabled/scheduled actions reset those targets; disabled/
stopped actions preserve manual edits. Model root targets retarget to instance
holders before installation, while child targets retain their own identities.
Invalid weights reject atomically; disposal stops owned reset behavior.

Three CPU tests qualify duration zero/one, both dialects, strict/permissive public
sync/async, enable/loop/weight/reset/disposal, invalid fields/weights and recovery,
shared empty/keyed declarations in both orders, missing runtime targets,
independent model-root/child retargeting and standalone models. 192 WebGL pixels/
96 draws qualify visible reset, zero weight, disabled edits, restart and disposal
in both projections/dialects/durations. Native clip clone/JSON does not retain
custom state metadata; general post-install clone/controller, broader same-name
declaration rules, model/render combinations and source precision remain gates.

## Zero-keyframe skeleton tracks

[NodeAnimationTrack::applyToNode](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L473)
returns immediately for a track without keys. The XML reader iterates available
keys rather than enforcing the DTD's `keyframe+` requirement. Skeleton tracks
with an empty or omitted keyframes block now produce no native TRS bindings,
while preserving the clip's name, duration, interpolation settings and source
target identity during conversion. Native empty-clip clones remain no-ops.
Scene/model empty node keys are qualified separately above.

[Animation::_applyBaseKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L693)
still looks up and samples the matching source bone track even when the current
track is empty. Rebasing therefore checks XML target identity before native
bindings: a missing base target raises `E_RANGE`; a reference target with no
keys raises `E_FORMAT` (`Base animation track has no keyframes`) rather than
entering the source's undefined/asserting interpolation. An empty current track
with a keyed base remains a no-op. Names, time, target uniqueness and interpolation
validation still apply; references are sampled from unchanged clips.

Empty clips remain participants in source skeleton-state weight normalization,
not removed animation states. Three CPU tests cover duration zero/one, missing/
empty key blocks, native playback/clones, target/base errors and XML order,
strict/permissive sync/async rejection/retry, average/cumulative mixing and linked
empty clips. WebGL checks 216 pixels/72 two-draw frames for native playback,
source weighted states, empty-only reset and active recovery, skinned triangles
and bone attachments in both projections and durations/modes. Wider linked
target identity, external-base dependencies, raw/precision,
LOD/batch/shadow and controller/lifecycle combinations remain qualification gates.

## Skeleton repeated transform selection

The pinned XML skeleton reader selects the first rest `position`, `rotation`
and `scale`, and the first key `translate`, `rotate` and `scale`:
[bone reading](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp#L135),
[key reading](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp#L291).
The loader now applies that first-block rule instead of the generic scene-node
last-write transform rule. Selected scale `factor` still overrides components.
Scene/model node transforms are unaffected. Local transform aliases fall back
only when the canonical block is absent; their first matching alias is selected.

All recognized repeated transforms are parsed for malformed numbers/rotations
before selection, including ignored blocks. This deliberate human-error boundary
is stricter than silently discarding invalid source repeats. Selection uses
owned DOM copies and does not mutate caller nodes. Two CPU tests cover rest TRS,
key motion/rotation/scale, endpoints/cursor recovery, baseinfo, input ownership,
malformed ignored fields and public strict/permissive sync/async failure/retry.
Sixty WebGL pixels in twenty two-draw frames qualify native triangle skinning
and bone-attached geometry at rest and through key/baseinfo motion in both
projections. Wider nonunit/raw-quaternion/Float32/default-field, hierarchy,
weighted/controller/LOD/batch/shadow combinations remain qualification gates.

## Skeleton XML vocabulary validation

The [pinned skeleton DTD](reference/ogreskeletonxml.dtd) declares twenty element
owners. `validateSkeletonXML` checks their direct attribute and child names
before bone/clip construction or linked-skeleton I/O, with the same policy on
public synchronous, asynchronous and transitive dependency paths. Strict mode
raises `E_UNSUPPORTED`; permissive mode retains source-preserving diagnostics
without treating unknown fields as effects. All repeated known containers are
checked even when conversion uses only the first. Unknown subtrees are reported
once and not traversed as known owners; input DOM ownership is preserved.

Existing shared-transform aliases, quaternion/Euler/attribute-axis and nested-angle
representations and animation interpolation attributes remain local extensions,
listed separately in [SKELETON-XML-INVENTORY.md](SKELETON-XML-INVENTORY.md).
Five CPU tests cover all owners, extensions, diagnostic order, repeated blocks,
required-value mistakes, native motion/recovery, public modes and transitive
failure/retry. Existing browser skeleton regressions remain rendering evidence;
vocabulary coverage does not qualify cardinality/order, duplicate mappings,
ignored numeric fields, every exporter version or full skeleton lifecycle.

Skeleton animation names and each clip's bone targets now reject duplicates
with `E_FORMAT`, following
[Skeleton::createAnimation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkeleton.cpp#L242)
and [Animation::createNodeTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L66).
Different bone targets in one clip and the same bone in different clips remain
valid. Two CPU tests cover both XML orders, prototype-like names, distinct-bone
motion, public strict/permissive sync/async errors, corrected retry, action
switching and independent track buffers. Linked-source name precedence is a
separate rule and is not redefined by local duplicate rejection; broader source
ordering/lifecycle and rendering combinations remain gates.

## Mesh absolute morph normals

The mesh XML reader retains absolute positions and optional absolute normal
streams for each keyframe. Following
[VertexAnimationTrack::getVertexAnimationIncludesNormals](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L774),
a morph track includes normal animation only when it has at least one key and
**every** key supplies it. A zero-keyframe track reports no animated normals.
Any provided normal stream still validates its full count and numbers, even if
another key disables the channel. Missing normals are not invented for that key.

The native [Mesh::_determineAnimationTypes](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L2064)
assigns each target's global normal-enable flag from its final animation in
name-map order. This loader matches UTF-8 byte ordering, independently of XML
order, including supplementary Unicode versus private-use BMP names. If that
final track has no keys or omits normals in any key, normal morphing is disabled for that target
across clips. Otherwise the GPU target array is dense: position-only slots carry
independent base-normal copies (native zero-vector default if base has none), so
Three.js does not index a missing attribute. Full normal slots retain their XML
values; base geometry remains unchanged. AnimationMixer controls native clips.

Duplicate animation names and per-animation target handles now reject, matching
the native Mesh/Animation factories rather than aliasing clips/attributes.
Two CPU tests cover mixed/full/position-only layouts, both XML orders, UTF-8
policy, independent fallback storage, invalid inactive normal fields, normal-less
point geometry and duplicate identities. Twenty-one WebGL pixels/draws qualify
base versus animated normals, interpolation times and clip switching/recovery
under both source-global policies and reversed XML order.
Software versus hardware normal paths, wider pose-normal combinations,
weighted cross-clip blending, generated
LOD, skinned/batched/shadow combinations and source precision remain gates.
This evidence does not establish complete vertex-animation parity.

## Pose/morph target isolation

[Mesh::_determineAnimationTypes](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L2090)
forbids mixing pose and morph tracks on the **same vertex-data target**, including
across clips, not across the entire mesh. Distinct dedicated submeshes, or shared
vertex data and a dedicated submesh, can use different types. This loader retains
that boundary in either XML order. Unused pose definitions still validate all
offsets; they do not add relative slots to an absolute morph target.

[Animation::_applyBaseKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L709)
rebases vertex weights only for pose tracks. Mixed clips therefore subtract the
sampled pose reference without changing absolute morph influences or frames.
Base clip names and finite base times validate even for morph-only or empty
clips, following the XML reader and container lookup. Their absolute influences
are unchanged; an unused finite time need not address a pose reference key.
Mesh and skeleton reference times now follow the default Float32 Real wrapping
rule described below; finite representability checks replace the former
nonnegative/in-duration rejection. Omitted-time zero defaults are qualified below.

XML pose targets remain identifiable when no native influence track is needed.
A missing target in the reference clip rejects with `E_RANGE`, matching
[Animation::getVertexTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L242).
A matching track whose keys have no references is valid and contributes zero.

[VertexPoseKeyFrame::_applyBaseKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreKeyFrame.cpp#L200)
subtracts only from references explicitly present in each current key. An absent
reference retains its zero-filled native influence; an explicit zero becomes
negative when the sampled base is positive. Reference-only poses are not added.
Reference clips are sampled from unchanged copies, independently of XML order.

Two CPU regressions cover track/clip orders, same-target conflicts, baseinfo
isolation, unused/malformed poses, shared/dedicated motion and cross-target pose
reference errors, absent versus explicit-zero keys, interpolation, endpoint
recovery and unchanged base clips. WebGL checks both track/clip orders,
with/without baseinfo, self/external references and absent/zero keys, motion
and recovery using 288 colour pixels and 72 two-draw frames, including empty
matching base references. Two further CPU tests cover missing versus empty target
tracks, invalid names/times even without influences, both XML orders and public
strict/permissive sync/async failure followed by corrected retry.
Wider precision/lifecycle, weighted mixing, shared-target aliases,
wider normal/skin/LOD/shadow/controller combinations
remain qualification gates. This does not close full vertex-animation parity.

## Repeated pose references

OGRE stores `poseref` entries in an ordered list, including repeated pose IDs:
[VertexPoseKeyFrame::addPoseReference](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreKeyFrame.cpp#L136).
[VertexAnimationTrack::getInterpolatedKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L713)
interpolates every left reference toward the first matching right reference.
When the pose is absent on the left, every right reference interpolates from
zero. Exact keys use their own list; differing multiplicities can therefore
produce an endpoint jump. Neither last-write conversion nor interpolating
pre-summed keys reproduces this behavior.

`PoseInfluenceTrack` preserves these lists with a native NumberKeyframeTrack
and custom linear interpolant. Baseinfo subtracts the first sampled reference
from every explicit current entry, not the aggregate influence. Cloning owns
independent lists and native buffers; native trimming retains list alignment,
and optimization intentionally keeps keys whose scalar sums hide multiplicity.
Nonfinite weights, Float32 conversion/accumulation and rebasing overflow reject;
failed runtime evaluation preserves the previous result buffer.

Four CPU tests cover XML duplicate motion/baseinfo/order, exact keys and reverse
cursor recovery, native clone/trim/time edits, malformed layouts/numbers,
intermediate overflow and strict/permissive public sync/async rejection/retry.
WebGL verifies 120 pixels in 60 one-draw frames: self/external/no baseinfo,
both XML orders and projections, interval samples, endpoints and recovery.
Arbitrary interpolation replacement, JSON serialization, weighted actions,
normal/deformation/LOD/shadow combinations and general device/Float32 operation
precision remain qualification gates; this is not full animation parity.

## Baseinfo defaults and numeric errors

Both pinned XML readers select their first `baseinfo` child and read the base
name as a string and time through `StringConverter::parseReal`:
[XMLMeshSerializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1686),
[XMLSkeletonSerializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLSkeletonSerializer.cpp#L244).
[parseReal](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreStringConverter.h#L202)
defaults missing numeric input to zero;
[Animation::_applyBaseKeyFrame](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L684)
uses the current animation for an empty base name. The loader follows these
omission defaults even though the DTD declares both attributes required.
`<baseinfo/>`, an explicitly empty name, omitted time with a named reference,
explicit zero and signed zero therefore have defined source-compatible behavior.

Unlike source `parseReal`'s silent invalid-token fallback, explicitly empty,
malformed or nonfinite numeric tokens reject with `E_FORMAT`; Float32 overflow
and missing named clips reject with `E_RANGE`. This deliberate validation
boundary protects against human mistakes without rejecting valid omissions.
A formerly negative `<baseinfo/>` skeleton fixture was corrected against these
source rules; the invalid-input fixture now uses an explicitly malformed time.
The public-loader CPU regression compares mesh and skeleton results for both
XML orders, strict/permissive sync/async paths, self/external immutable references,
native motion/scale and corrected retry. 192 WebGL pixels/96 draws qualify pose
motion, endpoints and cursor recovery in both projections and orders. These
pixels do not qualify skeleton skinning, quaternion defaults or broader controller
combinations; their existing evidence and remaining gates are separate.

## Base keyframe reference time

[Animation::_getTimeIndex](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L594)
wraps time only when it is strictly greater than a positive reference duration.
`animationBaseTime` applies that rule to mesh pose and skeleton rebasing after
Float32 Real conversion. Equality preserves the endpoint instead of wrapping
to zero; negative times remain unwrapped and sample the signed key interval, or
clamp when earlier than the first key. Zero duration never performs modulo and a single reference key
remains sampleable at a later time. Base clips are unchanged snapshots.

Nonfinite inputs, negative durations and Float32-overflowing values reject with
`E_RANGE`. A large finite reference time may round before modulo, as in the
source: `16777216.25` rounds to `16777216` and wraps to zero for duration one.
The former out-of-duration rejection is removed; invalid-number tests remain.

Four CPU tests cover helper boundaries/errors, pose self/external references in
both orders, unchanged base data, rendered-object vertex evaluation, skeleton
position/scale rebasing, zero-duration references and strict/permissive public
sync/async overflow followed by corrected retry. An independently authored
[C++ expression probe](reference/base-time-probe.cpp), compiled with
`-std=c++17 -ffp-contract=off`, confirms equality, modulo, negative and zero-duration
rules and Float32 large-time rounding. Sixty-four WebGL pixels/32 draws qualify
pose displacement versus empty controls under both projections and self/external
references. This probe is not whole-native-renderer parity. Double-Real builds,
wider key/clock precision and LOD/skin/batch/shadow/controller
combinations remain qualification gates.

## Retained pose offsets and normal consistency

[Pose::addVertex](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePose.cpp#L38)
stores Float32 vectors and discards entries whose position squared length is
below `1e-6f`, unless a supplied absolute normal reaches that cutoff. Discarded
duplicate indices do not erase retained entries; later retained entries replace
them. Supplied numbers still validate before filtering, including malformed or
Float32-overflowing normals. Sparse normal deltas preserve base normals on
vertices not described by the pose. Delta overflow raises `E_RANGE`.

Normal declarations must remain consistent with retained entries in source call
order. A discarded first entry establishes no retained mode; changing the mode
after retention raises `E_FORMAT` instead of the native assertion. Individual
normal triples must still be complete. A discarded zero normal does not require
a base normal attribute because it creates no normal entry.

[Mesh::_determineAnimationTypes](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L2079)
enables pose normal animation only when **every source pose** retains normals,
including unused poses and other geometry targets. Empty, position-only or fully
discarded poses therefore disable normals on pose tracks. This does not disable
normal animation on separate absolute morph targets.

Three CPU tests cover both pose orders, normal/position/empty/discarded unused
targets, sparse base preservation, filtering and near-cutoff Float32 values,
signed zero, duplicate overwrite, mixed-mode assertions, bad/overflowing fields,
delta overflow and public strict/permissive sync/async retry. The independently
authored [C++ expression probe](reference/pose-limit-probe.cpp), compiled with
`-std=c++17 -ffp-contract=off`, confirms the neighboring Float32 cutoff cases;
it is not a native renderer parity harness. Seventy-two WebGL pixels/60 frames
qualify base/half/full normals, both projections/pose orders, global disable,
separate morph normal independence and stop/restart recovery.

The loader uses actual XML attribute presence for optional normal triples, not
nullable-string-pointer tests. Historical serializer/exporter versions, software
versus hardware paths, weighted/overweight normal blending, FMA/device precision
and wider LOD/skin/batch/shadow/controller combinations remain qualification
gates. These cases do not establish complete pose-animation parity.

## Zero-keyframe mesh tracks

The mesh DTD allows `keyframe*`. The pinned
[VertexAnimationTrack::applyToVertexData](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp#L807)
returns without applying a track with no keys. This loader keeps its target,
type and clip duration but generates no native influence tracks. Target errors,
duplicate handles and same-target pose/morph mixtures still reject; a no-op
does not erase source identity. Unused pose slots are removed on absolute targets.
Empty GPU position channels are omitted altogether, avoiding Three.js r160's
zero-depth morph-texture upload rather than inserting a synthetic frame.

An empty morph track reports no animated normals, so it participates in the
existing UTF-8-name-ordered normal-enable policy. Active/empty clip switching
therefore respects source normal selection in either XML order. A zero-key
current pose track may use a reference target that has keys but no references.
A base target with no keys cannot be interpolated; that native undefined/asserting
case raises `E_FORMAT` (`Pose base target has no keyframes`) instead of inventing
a sampled key. Public sync/async retry with a corrected reference is tested.

Two CPU tests cover pose/morph no-ops, zero/nonzero duration, unchanged geometry,
target/type/duplicate errors, both clip orders, normal policy, switching and
base target validation plus strict/permissive public recovery. Thirty-six WebGL
pixels/draws qualify base geometry in both projections and active/empty normal
switches without GL errors. Broader clock/lifecycle, weighted actions, LOD/skin/
batch/shadow combinations and source precision remain qualification gates.

## Mesh vertex-animation field spelling

The [pinned mesh DTD](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogremeshxml.dtd)
defines the vocabulary used by `validateVertexAnimationXML`: `poses`, `pose`,
`poseoffset`, `animations`, `animation`, `baseinfo`, `tracks`, `track`, `keyframes`,
`keyframe`, `position`, `normal` and `poseref`. Their direct attributes and children
are checked before mesh geometry/material allocation. All repeated root
containers are checked, although the source reader converts only the first.

Unknown fields produce ordered diagnostics in permissive mode and `E_UNSUPPORTED`
in strict mode. Misplaced known elements do not become supported fields; unknown
subtrees are not interpreted as vocabulary owners. Leaves check nested children,
including names matching JavaScript prototypes. Validation leaves the DOM intact.
Misspelled required values still fail their ordinary conversion checks after a
permissive diagnostic instead of silently inventing a value.

Four CPU tests cover an attribute/child matrix across all 13 owners, repeated
ignored containers, allocation suppression, valid mixed pose/morph motion,
strict/permissive public sync/async paths, XML diagnostic order, DOM ownership,
five misspelled required values and misplaced known children. Both WebGL suites
still pass, including the 288-pixel vertex-motion matrix. This checks spelling,
not all DTD cardinality/order, type-specific mixed key content, numeric values in
ignored repeated blocks or every source-version extension. Those remain gates.

## Source dialect defaults

OgreMax and generic DotScene have different defaults. Explicit XML attributes
always take precedence:

| Setting | OgreMax scene/model | DotScene scene |
| --- | --- | --- |
| `interpolationMode` | `spline` | `linear` |
| `rotationInterpolationMode` | `linear` | `linear` |
| `enable` | `true` | `false` |
| `loop` | `true` | `false` |

`loader.sceneDialect` defaults to `ogremax`; set it to `dotscene` for the generic
DotScene defaults. XML models always use OgreMax defaults, including when referenced
from a DotScene scene. Skeleton animation interpolation defaults to linear.

These distinctions are grounded in the
[OgreMax parameter defaults](https://www.drivehq.com/folder/p4906403/1245194823.aspx),
[OgreMax model reader](https://www.drivehq.com/folder/p4906403/1245180364.aspx),
and the checked-in [DotScene DTD](reference/dotscene.dtd).

## Interpolation

- Linear translation and scale interpolate component-wise.
- Linear rotation uses normalized quaternion interpolation (nlerp), selecting the
  shorter arc. Spherical rotation uses slerp with OGRE's near-parallel fallback.
- Spline translation and scale use Hermite segments with OGRE Catmull-Rom tangents.
  Tangents depend on neighbouring values, not on time intervals. Irregular key times
  therefore do not behave like Three.js's ordinary time-aware cubic interpolant.
- Spline rotation uses quaternion SQUAD and logarithmic/exponential tangent controls.
  This applies regardless of `rotationInterpolationMode`, matching OGRE's track
  interpolation; that separate setting also matters to OGRE's weighting semantics.
- Identical first/last values use closed-curve endpoint tangents. Single-key tracks
  stay constant. Samples outside the track's key range retain endpoint values.
- Key times and clip lengths use source Float32, including long-time collisions;
  first-equal selection preserves their source order without a zero-width interval.
  Values must remain finite in float32 range.

The implementation follows OGRE's
[SimpleSpline](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSimpleSpline.cpp),
[RotationSpline](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreRotationSpline.cpp)
and [animation tracks](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp).

Generated tracks remain native Three.js tracks with custom interpolant factories.
Clones sample their own arrays and retain timestamp precision. Their `optimize()`
preserves source keys: removing equal keys can alter spline tangents or nlerp timing.
The custom interpolation factory is not an interchange format; ordinary Three.js
JSON export/import does not preserve it. Load the source XML again for an equivalent
animation graph.

## Scene animation states

OgreMax scenes append same-name tracks, including repeated bindings on one node;
first clip/state parameters stay effective. Models keep only the first same-name
declaration. DotScene rejects every repeated scene-wide name, following the
unconditional source factory call rather than sharing compatible declarations.
Model-instance node animation names receive the instance prefix, and their
actions remain independent. Bindings are initialized after UUID retargeting, not on
an intermediate model graph that will later be moved.

By default, after `load`, `parseAsync` or synchronous `parse`, XML node animations have an owned
Three.js mixer. Enabled actions start automatically; disabled ones are not activated.

```js
const imported = await loader.load('level.scene');
// In the frame loop, before render-target updates and the main render:
imported.userData.updateOgre(deltaSeconds);

const clip = imported.animations.find(clip => clip.name === 'door');
const action = imported.userData.ogreAnimationActions.get(clip.uuid);
action.reset().play(); // explicitly activate a disabled or completed XML action

// Release the owned actions when no longer needed:
imported.userData.disposeOgreAnimations();
```

`ogreAnimationMixer` owns Three.js action clocks, looping and fades;
`ogreAnimationActions` maps node clip UUIDs to AnimationActions. The final XML
node pose is composed by `updateOgre`, not by calling `ogreAnimationMixer.update`
directly. Nonlooping actions hold their last pose.
Zero-length actions stay at time zero. `updateOgre` validates a finite nonnegative
delta, advances animation states, then runs tracking and external-effect updates.
Disposal is idempotent; subsequent updates retain the non-animation update hooks.
These fields are present only when the result contains XML node-animation states.
Set `loader.createAnimationStates = false` to retain the library without automatic
states. `installOgreAnimationStates(graph)` later installs an idempotent owned
controller; disposal preserves current TRS and permits fresh installation.
Source snapshots, collision differences, independent native resource clips and
configuration/ownership qualification are detailed in [ANIMATION-POLICY.md](ANIMATION-POLICY.md).

Do not drive one node animation through both the owned mixer and another mixer.
Use the owned actions or library-only loading plus explicit source-aware
installation. Explicit `enable="false"` creates a disabled state, not a library-only
load. An ordinary native mixer does not reproduce OGRE node-delta composition.
Skeleton/vertex clips
without XML node state declarations remain available for application-controlled
AnimationMixer playback as before.

## Qualification and remaining blending work

Tests compare numeric nlerp/slerp/SQUAD results, open/closed Hermite values, irregular
and large timestamps, cloned tracks, zero-duration states, loop/clamp behavior,
multi-node clips, model instances, invalid modes/values, and disposal. Chromium also
verifies both the animated node position and resulting pixels at three times.

Simultaneous XML node actions now start from each node's initial pose. Their
translations add with absolute weights, rotations compose in XML action order
after nlerp/slerp from identity, and per-axis scales multiply after interpolation
from one. Weights are not normalized when their sum exceeds one. Disabled or
stopped actions contribute nothing and leave application-edited nodes untouched
until an action is reactivated. CPU tests cover nonidentity initial pose,
multiple weights, instance isolation and overflow rollback; a WebGL pixel test
confirms that the mixed pose moves real geometry. This follows the pinned
[OGRE NodeAnimationTrack application](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp)
and [SceneManager animation-state contract](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_scene_manager.html).

This does not complete all animation lifecycle combinations. Cloning a loaded
scene after state installation, arbitrary application changes to the owned
mixer, and cross-resource/controller interactions still need qualification for
the full v2 release.
