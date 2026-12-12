# OGRE skeleton state blending

Ordinary scene/model entities now apply the later OgreMax
`skeletonAnimationBlendMode` policy to their original main instance. Generated
views share it; independent manual resources retain their own modes. Source
helpers and the Ogre mixer consume it without changing plain native mixer
semantics or standalone skeleton XML. See [entity policy and integrated
evidence](ENTITIES.md#entity-skeleton-blend-policy-later-reader-integration).

## Source-aware Three.js action mixer

Development follow-up (2026-10-07, new formal tests deferred):
`OgreMeshAnimationMixer` connects private XML bone and vertex planners to native
Three.js action clocks. Construct it on the original assembled animated mesh/LOD
resource, not the surrounding scene or a native clone. The existing
`OgreSkeletonAnimationMixer` uses the same evaluator but requires a skeleton:

```js
import { OgreMeshAnimationMixer } from './OgreMaxLoader.js';
const mixer = new OgreMeshAnimationMixer(meshResource);
const walk = mixer.clipAction('walk').play();
walk.fadeIn(0.25);
mixer.update(deltaSeconds);
// Native action looping, crossFadeTo/crossFadeFrom and warp remain available.
mixer.dispose(); // Does not unload the mesh or change its current pose.
```

No action is automatically scheduled and no Three.js prototype is changed.
Native actions advance time/transitions; final bone composition uses XML
average/cumulative normalization, linked-resource translation/scale and ordered
rotations. Source Float32 action clocks support signed updates. Once endpoints
stay enabled/unpaused, hold without repeated finish events and can reverse.
Finite Repeat/PingPong are native extensions; PingPong uses the reflected sample
time. Fresh play and each scheduled assignment of `enabled = true` move
the state to the end of the [activation order](ANIMATIONS.md#state-activation-order).
Stopping or uncaching another action preserves the relative order of survivors.

XML vertex poses accumulate state weights without skeletal average normalization.
Morph tracks replace a complete target stream in activation order, independent
of the state weight, including zero; an empty later track replaces nothing.
Different vertex sets may use different animation types. Each source resource
samples its own duration, including exact endpoints, rather than inheriting the
combined skeletal clip duration. Dedicated invisible submeshes skip their vertex
tracks; shared streams remain active. Vertex deformation precedes native skinning.
These rules follow the [OGRE vertex animation manual](https://github.com/OGRECave/ogre/blob/master/Docs/src/manual.md)
and [AnimationTrack implementation](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreAnimationTrack.cpp).

The private manual-LOD family planner validates every independent bone and
vertex plan before source publication. Matching manual states synchronize only
when both source resources are skeletal, as in
[Entity's manual-LOD update](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreEntity.cpp).
Non-skeletal alternates remain independent. Generated levels and additional pass
shells retain shared live bones/influence arrays; updates write arrays in place.
Rejected updates/seeks restore native action/mixer clocks, binding buffers,
fade/warp interpolant pools and current graph TRS/morph arrays; no loop/finish
event is published. Successful listener exceptions are post-commit, including
setTime, so they do not rewind a committed clock while keeping its new pose.
Whole unload registers this lazily created CPU controller for teardown without
reopening sealed GPU/resource allocation. Local dispose preserves the live pose;
stale update/clipAction/play reject. Recursive evaluation/disposal reject.

Only original clips/names, the original local root and normal native blend mode
are accepted. This is optional source-aware mesh playback, not a global
replacement of ordinary AnimationMixer. Do not concurrently drive the same bones
or vertex influences with another mixer or the explicit evaluator. Bone masks,
manual bones, arbitrary additive conversion, cloned controllers and complete
source/device equivalence remain to develop/qualify. Source software pose-normal
finalization now has the integrated normal path below; this does not certify
arbitrary GPU programs, every historical source version or every device.
Node XML states
retain their own controller. Sparse explicit state arrays now reject before pose
publication rather than accidentally skipping validation.

The combined vertex/skeletal follow-up adds sixty-six transient CPU checks for
source-duration sampling, unnormalized pose weights, malformed flags/times/
Float32-overflowing weights, late vertex-plan failure and bone/clock rollback,
manual-family synchronization/independence, private ownership and unload.
Numeric strings/null/booleans are not silently coerced into runtime clocks;
unknown loop modes, invalid repetition counts, nonboolean action flags and
foreign/falsy local roots reject before native evaluation.
The 192 prior skeletal rendering controls still pass. An additional 640
whole-frame independent native controls exercise public asynchronous XML poses
and morphs, triangles/segments/strips/points, both projections, skeleton/no
skeleton, base/generated LOD and primary/additional passes, including zero-weight
morph selection, disabled states, endpoints and resource-time wrapping (GL0).
These are development diagnostics; new formal regressions and full per-file
coverage remain deferred and mandatory for release.
Selected existing regressions remain 100/105: two packed-colour storage oracles,
one required-length oracle, and two loader lifecycle/texture contracts fail.
The required-length mismatch is explicit: the existing converter defaults an
omitted mesh animation length to zero, so permissively misspelling `length` does
not throw that old oracle's expected error. Strict spelling still rejects. No
assertion or coverage gate was changed to present this debt as passing.

Twenty-one transient CPU case groups qualify mode/loop/fade combinations, late
manual-LOD failure/retry, actual public async loading/unload, linked weighted
fades, native fade/warp pool restoration and suppressed events, rejected seek,
post-commit listener errors, sparse states and noncommuting rotation order after
stop/replay, zero-duration crossfades and rejected reentrant disposal/retry.
Existing selected regressions remain77/79, with the two pre-existing
loader lifecycle assertions unchanged.192 whole-frame Chromium comparisons
match independently calculated translation/rotation/scale applied to native
unskinned mesh, line-list/strip and point controls: both modes/projections,
base/manual levels, faded/unfaded and three times; references are nonempty, GL0.
These checks do not satisfy the deferred final per-file100% line/branch gate.

## Pose normals, shader families and baked snapshots

Development follow-up (2026-10-07, private 2.0.0-alpha.1): decoded pose geometry
retains owned sparse absolute normal rows independently of native delta
attributes. Source-aware evaluation accumulates each weighted contribution,
supplements a vector with baseNormal * (1-length) only when length + 1e-4 < 1,
then normalizes it, including overweight and unaffected vertices. Zero vectors
remain zero. Default-Real Float32 overflow rejects before any bone/vertex/normal
publication. This follows [OGRE Entity normal finalization](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreEntity.cpp)
and [Vector normalization](https://github.com/OGRECave/ogre/blob/master/OgreMain/include/OgreVector.h).

The owned `ogrePoseNormal` vec4 attribute is initially inactive; an ordinary
Three.js mixer still uses the unchanged native normal/delta streams. A source
update publishes xyz and activates w. Normal shader variants substitute that
pre-skin vector after the native morph-normal chunk, before skinning and normal
matrix transforms. Whole-operation unload owns the geometry buffers; no external
texture, borrowed material mutation or global Three.js patch is introduced.
Per-drawable preparation includes primary/additional passes and scoped schemes,
preserves compile/cache/draw hooks and private shader lineage, and drains failed
preparation variants. Original generated LODs share the same live normal attribute;
manual skeletal resources keep independent source rows/plans. Mixer rollback
restores every changed unique stream in place and marks it for GPU re-upload;
unchanged snapshots and local disposal do not artificially bump buffer versions.

Static/instance geometry snapshots now bake native morph normals or the active
source normal, then weighted bind/bone direction transforms alongside positions.
The copied override stream is deactivated before static world/instance transforms,
so a stale untransformed shader override cannot erase the baked normal. Original
buffers and shared materials remain untouched; failed normal snapshot construction
disposes its fresh geometry. Unanimated foreign attribute layouts retain their
existing behavior rather than acquiring unrelated new rejection rules.

Sixty transient CPU checks qualify sparse/absent/same-as-base normals, under/over/
zero weights, threshold neighbors, shared/dedicated/normal-less sources, Float32
overflow, late post-commit error rollback/retry, lost bindings/source identity,
unique stream snapshots, borrowed hooks/failed-variant cleanup, disposal and
static snapshot construction. Eight hundred eighty exact whole-frame native
GPU controls cover both projections, normal and Phong shading, base/generated/
skeletal-manual LODs, skeleton/no skeleton, primary/extra passes, alternate
schemes, normal-source state transitions and frozen posed geometry. Eighty of
those controls verify ordinary Three.js mixers before source activation. All
references are nonempty with GL0. Prior640 pose/morph position controls still
pass; existing batch/line/point regressions are33/33. The expanded existing
mesh/material/RTT/loader subset remains124/132 with eight unresolved failures;
no assertion or release threshold was relaxed. New formal tests remain deferred.

The default native normal-chunk route is implemented, not arbitrary automatic
OGRE GPU-program translation. A custom program must expose Three.js normal chunks
or implement its own approved non-XML program adaptation; inline custom normal
GLSL is not guessed. Broader real RTT/shadow/batch/device/version/clone/tangent
combinations and complete source floating-point equivalence remain qualification
work, not implied by these controlled frames. Do not concurrently drive the same
normal/influence state with multiple evaluators. Local disposal preserves the
source pose/normal override rather than silently converting it to native blending.

## Animated batch views and directional snapshots

Development follow-up (2026-10-07, private 2.0.0-alpha.1): internally hiding an
original animated batch drawable no longer disables its dedicated vertex state
while an attached, visible loader-created stand-in shares that state. Every
source/stand-in visibility flag is validated before planning; detached or hidden
stand-ins do not activate a hidden source. Operation teardown removes the private
relationship. Copied metadata does not authorize arbitrary application clones.

Skeletal batch views, original generated LODs and additional passes borrow their
source's bind input and current output frame, rather than incorrectly cancelling
independent view placement with its own attached inverse. Both native matrix
update entry points synchronize finite view chains. Self/cyclic/rebound or
non-skeletal views reject; bones remain owned by the original resource. Attached
and detached modes are supported without prototype patches or duplicated bones.
This integrates [Three.js r160 SkinnedMesh](https://github.com/mrdoob/three.js/blob/r160/src/objects/SkinnedMesh.js)
with the existing source-derived transforms. Analytic controls explicitly use
the separate position/orientation/scale, no-shear route documented in
[OGRE Node](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreNode.cpp);
the alternative compile-time full-transform inheritance route is not claimed.

Fresh snapshots now bake skeletal normal and tangent directions with the same
weighted bind/bone matrix as the native
[skin-normal/tangent shader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/skinnormal_vertex.glsl.js).
Tangent handedness is retained, including negative w; native three-component
tangents and normal-less tangent geometry are supported. All finite direction
planning precedes output writes, including interleaved buffers and late overflow.
Source buffers/materials remain untouched; no tangent orthogonalization, custom
binormal policy or XML tangent-morph track is invented.

Twenty-four transient CPU checks qualify attached/detached frames, both matrix
entry points, view chains and invalid binding, tangent dimensions/handedness,
missing normals, interleaved neighbors, late overflow atomicity, source/stand-in
visibility, detach/reattach, teardown and registry failure. Two hundred forty
exact public parseAsync XML animated-batch controls cover four topologies, both
projections, skeleton/no skeleton, primary/extra passes, independent offsets,
nonuniform parent scale, normal maps and actual native shadow-map receivers.
Ninety-six exact frozen triangle controls cover the same lighting, normal-map,
projection, placement and shadow combinations. References are nonempty with GL0.
Prior880 normal controls remain passing. Selected existing regressions are88/90;
two unresolved loader failures remain unchanged. These transient checks are not
new formal tests or the final blocking coverage report. Broader RTT, device,
exporter/version and clone combinations remain qualification work.

The integration uses pinned
[Three.js r160 AnimationMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationMixer.js)
interfaces and the published OGRE
[Skeleton](https://ogrecave.github.io/ogre/api/latest/class_ogre_1_1_skeleton.html)
and [AnimationState](https://ogrecave.github.io/ogre/api/latest/class_ogre_1_1_animation_state.html)
contracts. The existing evaluator's pinned source rules are linked below; latest
API documentation alone is not evidence of every historical exporter version.

Bound mesh roots expose `userData.applyOgreSkeletonAnimations(states)`. Each
ordered state contains `{name, time, weight}`. Absolute time resolves through
the source Float32 clip-time rule: strictly beyond a positive duration wraps,
equality retains the endpoint and zero duration never divides. Resolved times
outside the stored key range clamp to its endpoints. Applications still own
clock accumulation; the local API requires nonnegative finite times. This is
`Animation::_getTimeIndex`, not `AnimationState::setTimePosition`'s loop/clamp
setter. Alternatively, import
`skeletonBlender` and pass the result of synchronous skeleton parsing to create
the evaluator. Construct it before changing the bones' rest transforms.

Each application resets bones to their recorded rest pose. XML `average` mode
normalizes total weights only above one; `cumulative` never normalizes. Position
offsets add, weighted rotations compose in state order, and scale factors multiply.
This differs from ordinary THREE.AnimationMixer averaging. Do not drive the same
bones with both evaluators in one frame unless intentionally overriding the pose.

Evaluation is transactional: all resulting transforms are checked for finite
Float32 representation before any bone is changed. Invalid state objects,
unknown tracks and arithmetic overflow preserve every bone's previous pose,
including application changes made since the previous successful evaluation.

Current tests cover normalization, underweight/zero states, rotation composition,
scale multiplication, zero rest scale and malformed state data. Unknown names
are rejected explicitly rather than ignored. Linked animations preserve their
rotation interpolation mode. Translation uses weight times link scale; scale
uses link scale when it differs from one, otherwise animation weight. A zero
weight disables the entire state. Transitive links use the outermost link scale,
not the product along the chain. Local clips override linked names, and the first
link providing a name wins. Native clips bake link scale for full-weight playback;
the explicit evaluator retains unscaled keys for OGRE weighted composition.
Linked tracks target numeric bone IDs, not bone names or sorted array positions.
Names may differ between the source and receiving skeleton; missing IDs are an
explicit error. This follows OGRE's `Animation::apply(Skeleton*)` handle lookup.
The WebGL test loads scene, mesh and skeleton XML asynchronously and checks
rendered pixels for average versus cumulative translation, rest-pose reset and
underweight states on both line topologies and point lists. Linked-source and
rotation/scale GPU combinations still require further qualification.
Two additional CPU regressions qualify positive/zero durations, equality/wrapping,
large-time rounding, both blend modes, weighted local/linked clips, public strict/
permissive async loading, numeric-handle bindings, native skinning/attachments,
immutable caller states, overflow (including zero-weight states), atomic failure
and recovery. 288 additional WebGL pixels/96 two-draw frames qualify local/linked
weighted skinning and bone attachments in both projections/modes/durations.
The existing independent base-time C++ probe covers the shared wrapping expressions.
The optional mixer above now supplies action clocks/fades to this planner.
Clone/controller rebuilding and complete state semantics remain open; ordinary
native mixers still do not acquire source composition automatically.

Sources: pinned [Skeleton::setAnimationState](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkeleton.cpp)
and [NodeAnimationTrack::applyToNode](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp).
The numeric binding rule is defined in [Animation::apply](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp).
Absolute clip-time resolution follows [Animation::_getTimeIndex](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp#L594).
