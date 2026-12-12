# Mesh LOD

## Entity materials for manual levels

Scene and model entities accept `manualLods/manualLod/subentities`. Index zero
selects the first externally loaded manual level. Each level keeps its own
submesh slots, and an empty material name keeps that level's material. The
first `subentities` child resizes that level's override vector. Repeated
`manualLods` blocks and repeated declarations for one index retain slots still
within the resized vector. Overrides address the selected manual resource's
own submeshes, including its generated views. Its independently loaded nested
manual resources keep their materials. Indices are checked during preflight,
before file requests.
[OgreMax 2011 utilities](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp)
[Archived exporter history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)

The public CPU fixture checks two entities sharing the same resources, final
material identities, empty fallback, first-child selection and resource
deduplication. Chromium checks both entities' pixels through base, first and
second manual levels, then back to the base. The sequence runs on screen and
in a public 12-by-4 orthographic XML render texture.

The original 2.6.1 LightBar and Mushroom exports also contain these blocks.
Eight deferred parses pass with zero diagnostics across strict/permissive mode
and coordinate conversion.
[LightBar export](https://github.com/Schine/server/blob/33737d46beb64df5c70f07029670639a50d31707/starmade/StarMade/data/models/lod/Light/LightBar.scene)
[Mushroom export](https://github.com/Schine/server/blob/33737d46beb64df5c70f07029670639a50d31707/starmade/StarMade/data/models/lod/Flora/Mushroom/Mushroom.scene)

Later-reader entity blend policy now reaches the main instance/source mixer and
generated views without overriding independent manual skeleton modes. Main,
generated and manual levels pass 1,920 exact controlled frames (1,776 nonempty);
see [entity integration](ENTITIES.md#entity-skeleton-blend-policy-later-reader-integration).
Manual references now require private XML mesh identity, not a userData bounds
marker. Entity meshes and binding/linked skeletons have corresponding family
guards; 24 wrong-family cases, including metadata spoofing, reject E_FORMAT and
corrected retries pass. This replaces the earlier metadata-only type guard,
not the actual source bounds or LOD metric/threshold policy.

Development 2026-10-07: generated raw triples now assemble with the original
operation across all ten topologies, including strips/fans/adjacency. Zero source
lists retain non-indexed semantics; positive incomplete primitives retain empty
native carriers. See [source encodings, width/ownership and integrated RTT/batch
evidence](PRIMITIVE-TOPOLOGIES.md), including the non-indexed-base extension limit.

## Scoped physical views and nested selection (development, 2026-10-07)

Pixel metrics now use the effective `camera.userData.ogreLodCamera`, including
its projection, source-derived position and own viewport. A reference camera
needs its own explicit dimensions or active rendering scope; the render camera's
dimensions are not silently substituted. Pixel metrics do not apply distance
camera bias. Near-coincident perspective views use the default OGRE Real/Float32
epsilon rather than JavaScript's double epsilon and retain the base sentinel.
Other nonfinite radius/projection/distance/coverage values reject explicitly.

The public frame dispatcher and direct modulative/additive stencil entry points
provide `getCurrentViewport()` dimensions lazily at selection time. This is a
private synchronous scope, not persistent camera userData or a global renderer
patch. Native physical dimensions are not multiplied by pixelRatio a second
time. Explicit user dimensions retain precedence and validation; direct manual/
native rendering still needs the documented explicit dimensions. Nested scopes
restore suspended providers even when work throws undefined.

Pixel and distance levels validate dense finite ordered thresholds before
selection; visibility and selected-index guards prevent malformed state from
publishing a partial selection. Same-scene nested `renderOgreScene` also restores
mesh/region selection, private attachment suppression and terrain caches/morph
values. Every captured restoration runs; original draw errors stay primary and
secondary restoration failures diagnose E_RESTORE. A successful top-level render
still retains its active camera selection. Arbitrary application graph changes
and framebuffer effects are not transactionally undone.

The independently authored bridge follows pinned
[PixelCountLodStrategy](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePixelCountLodStrategy.cpp),
[LodStrategy reference-camera routing](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLodStrategy.cpp)
and [r160 physical viewport state](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js).
Before the nested-state fix, a reproduced parent level0 remained level1 after an
inner public frame. The corrected public frame restores level0 and its visibility.

52 transient CPU checks qualify explicit/scoped/reference views, nested scopes,
missing capabilities, invalid camera/work inputs, dimensions and numeric fields, near-coincidence,
sparse/unordered thresholds, visibility/index guards, zero bounds, throw-undefined
and suspended state recovery, including same-scene reentry rejection during
tracked restoration. The previous64 regional CPU checks replay PASS.
896 exact nonempty Chromium/native RGBA comparisons pass with GL0:192 ordinary
regional renders,192 XML RTT renders,192 modulative and192 additive frame renders,
48 reference/projection/subviewport target cases,32 nested callback frames with
successful/throw-undefined child renders and48 pixelRatio2 canvas/subviewport
cases. All four mesh strategies and both manager families remain integrated;
absolute counts no longer require manual viewport metadata in these public paths.

Full existing suite remains691/707 (16 unresolved failures, no changed assertions
or exclusions). Formal new tests/coverage are deferred. General custom strategies,
all terrain/reference-view combinations, serialization/controller reconstruction,
source versions and the full V2 release gates remain open.

## Explicit geometry-manager region LODs

The default grid behavior is described below. With
[`instanceBatchMode = 'ogre1.7'`](SCENE-QUERIES.md#ogre-17-batch-instances),
the initial batch spans the entire manager. Each additional copy receives
the same thresholds and a separate origin-centred controller. A copied
batch can move to another level without changing its peers. Local placement
matrices compose directly, preserving offsets under singular ancestors.

Development 2026-10-07, private2.0.0-alpha.1. Explicit static/instanced XML
managers no longer flatten every mesh level into simultaneous drawables. Base
surfaces select spatial regions; each region builds one detail bucket per ordinal,
combines member thresholds by maximum, rejects differing strategies and repeats
each member's last available geometry. Manual mesh LOD resources contribute only
their highest detail, following
[pinned StaticGeometry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStaticGeometry.cpp)
and [historical OGRE1.9 InstancedGeometry](https://github.com/OGRECave/ogre/blob/v1-9-0/OgreMain/src/OgreInstancedGeometry.cpp).
The pinned modern commit no longer contains InstancedGeometry; the distinct
historical source is explicit, not assumed identical to every OGRE version.

Native guarded DistanceLOD/PixelLOD controllers select region buckets using
region-centred base bounds, sphere radius, existing camera bias/reference-camera
and physical viewport conventions. Static snapshots remain fixed when original
holders move. Instanced buckets retain source-holder placement and visibility,
refresh every detail level and expand/recover their shared radius. For
`distance_box`, each update starts with the original cell bounds and expands
them with the visible base vertices at their current placements. Returning
or hiding an instance releases the previous expansion. Original bones,
skin bind frames, live morph influence arrays and private pose-normal streams stay
shared rather than duplicating resource state. Original entity LOD selection is
disabled only inside these explicit managers; names/data and bone forests stay in
the graph. Additional material-pass installation sees the final outputs.

Implicit DotScene entity batches keep their per-resource camera LOD boundaries:
global static/instance consolidation cannot move a selected level outside its
controller. They retain separate native draws instead of merging across resource
LOD families. Static freezing now respects matrixAutoUpdate=false matrices rather
than rebuilding their TRS; fresh snapshots enter ownership before later failures,
and release through the ledger on failure. Static temporary cleanup preserves
even undefined/zero thrown values while attempting every allocation.

Sixty-four transient CPU checks qualify four strategies, ordinal threshold maxima,
unequal level counts, manual highest-detail policy, independent regions, live
instanced motion/visibility, mismatch rejection/retry, malformed live flags,
count limits, undefined failures, reentry/unload guards and once-only unload.
192 exact nonempty XML/native
WebGL frames exercise both manager types, four strategies, both projections,
three levels and initial/move/hide/recovery phases.240 additional animated frames
exercise poses, skinning, four drawable topologies, normal maps, extra passes,
nonuniform parent placement and native shadows, with explicit lower-detail
selection assertions.48 additional implicit DotScene frames qualify retained
resource LOD selection/visibility in both projections; GL0/no browser errors.
Existing batch/distance/pixel regressions34/34 pass. New formal tests/coverage
remain deferred. Full source precision, region material LOD, arbitrary geometry
edits, arbitrary custom programs, nested RTT/stencil/device/exporter and implicit
LOD family performance remain unqualified; this is not a V2 release PASS.
Publication remains per detail-bucket region, not an atomic entire LOD-family/
multi-region update. Region radii reconcile even after a bucket's postcommit
destructor failure, preserving the first thrown value.

## Shared animation states and animated shadow casters

Development 2026-10-07. Pinned
[Mesh::_initAnimationState](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L523)
initializes skeletal states first and reuses a state for a same-name vertex
animation. Imported mesh clips now follow that contract: one native action
drives bone and vertex tracks, with skeletal state duration. Vertex sampling
retains its resource duration; distinct names remain independent. Manual LOD
assembly and track clones preserve this original duration rather than wrapping
raw copied time through intermediate clips. CPU different-duration/end-point
checks include repeated composition and cloned interpolants. The source skeleton
helper remains skeletal-only; this does not establish native weighted/faded/
additive equivalence with OGRE's entire animation-state implementation.

Pinned [Entity::getShadowVolumeRenderableList](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
selects the manual resource, copies matching skeletal state and uses animated
vertices for volumes. Real point-light diagnostics now cover both generated and
manual levels with native skeletal motion, then combined vertex/skeletal motion.
Across both stencil techniques and orthographic/perspective views, 144 Chromium
frames match independent native lighting plus analytically projected cube-caster
controls (one-channel quantization tolerance, GL0). Nested opposite-camera views
and rejected child draws restore parent selections before continuation. Combined
motion probes are explicitly checked inside the view; perspective FOV90 keeps
them observable. Additive control ambient lighting includes native Phong's
Lambert factor 1/pi, not an adjusted pixel tolerance.

These are transient development diagnostics, not new automated regressions or
full source/device/format qualification. Complete weighting, clone/JSON controller
rehydration, other caster topologies/lights and cross-controller behavior remain
open. See [STENCIL-SHADOWS.md](STENCIL-SHADOWS.md).

## Integrated mesh-resource assembly

Development 2026-10-07; new automated tests and coverage are deferred at the
user's request. Sync `parse` and async `parseAsync`/`load` use one owned CPU LOD
description. Every selected threshold, reference, count, face and submesh index
validates before skeleton, material or manual-resource requests, including late
errors and permissive mode. Source `Real` thresholds round to Float32 before
arithmetic; `fromdepthsquared` takes a rounded square root. Thresholds that collide
after rounding reject, rather than creating indistinguishable native levels.

`parse` now assembles generated levels without I/O. Each manual level is an empty
Group carrying `userData.ogreDeferredLOD = { meshname }`; that level renders
nothing until the document is reloaded asynchronously. This marker is not an
automatic resolver. Skeletons/materials remain external async dependencies.

Generated levels are nonrecursive drawable views: skin skeletons and live morph
influence arrays stay shared, replaced geometry is separately owned, and each
primary gets fresh material-pass shells. A uint32 base index buffer remains
uint32 even when all replacement indices are small. Bones are never duplicated:
the original bone forest sits on the common LOD root, outside hidden draw levels.
Scene attachments resolve through private **main entity skeleton** identity,
not traversal order or a same-named bone in a manual alternate resource. Missing
main skeletons cannot borrow alternate bones. This follows
[Entity::attachObjectToBone](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
and native [SkinnedMesh.copy](https://github.com/mrdoob/three.js/blob/r160/src/objects/SkinnedMesh.js)
resource sharing; it is not general native clone/JSON rehydration support.

An explicit zero-face generated list selects **non-indexed** drawing, not an
empty indexed buffer. Populated vertices therefore still draw in the submesh's
original operation type. The pinned
[XML reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
creates zero indexCount; [SubMesh::_getRenderOperation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSubMesh.cpp)
sets useIndexes=false, and Entity queues visible subentities without filtering
zero indexCount. By contrast, **omitted** lists retain base topology as a safe
bridge extension: source Mesh::_setLodInfo leaves those pointer slots null
and SubMesh dereferences them. This is not a claim of valid native omitted-list
render behavior, nor permission to silently treat explicit empty lists as omitted.

Current evidence: 56 strict/permissive string/document sync/async malformed
operations reject with zero dependency requests; CPU multipass, live morph,
retained-width, unique geometry disposal and original/manual bone identity checks
pass. Two independent Chromium runs, indexed and explicit zero-face generated
levels, total 24 frames across both projections, near/far switches and
rest/motion/recovery. Actor and attachment pixels match independently constructed
native controls with one original bone forest and GL0. The existing loader replay
passes 51/53: texture completion identity and allocation after a closed resource
transaction still fail; neither oracle changed. JSDoc and syntax checks pass.
These diagnostics are not the deferred formal regression/coverage qualification.

Manual LOD matching animation-state transfer and missing-bone attachment policy
are now integrated as described below. Animated bounds, native
clone/controller rehydration and broader LOD/material/shadow/device interactions
are not qualified. Full XML completeness and V2 release gates remain open.

## Manual animation and attachment integration

Development 2026-10-07, formal regression/coverage still deferred. Loaded manual
references must resolve to mesh XML, including empty mesh resources or mesh LOD
wrappers, not a scene/model/skeleton document. Incorrect references reject and a
corrected resource can be loaded with the same loader. Independent alternate
skeletons retain their own bones, rest poses and source interpolation.

When both main and alternate resources are skeletal, alternate animation names
must be a subset of the main resource state names. This is stricter than merely
ignoring unmatched alternate names: the pinned
[AnimationStateSet::copyMatchingState / AnimationState::copyStateFrom](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationState.cpp)
throws for an alternate state absent from the main resource and copies time,
weight, enabled/loop state and state length for matching names. The alternate
animation still resolves time using its own resource duration, as in
[Animation::_getTimeIndex](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimation.cpp).
The bridge validates name compatibility eagerly, before returning the graph.

Use `lod.animations` with an ordinary `THREE.AnimationMixer(lod)`: assembled main
clips include alternate-resource tracks driven by the **same native action**,
not separately scheduled clocks. Independent samplers resolve copied times using
their alternate source durations, preserving endpoint equality and zero lengths.
Cloned tracks reinstall that mapping. The explicit
`lod.userData.applyOgreSkeletonAnimations(states)` plans all matching independent
skeletons, including nested owned manual families, before committing any pose.
An alternate numeric failure therefore leaves all original poses unchanged;
unknown main states still reject. Non-skeletal resource pairs do not implicitly
gain skeleton-state synchronization.

Planning all loaded alternates (not only the visible one) is a deliberate bridge
policy for immediate source-helper/native-mixer use and early error detection.
Applications must use the wrapper's assembled clips/helper, not separately mix a
base-level clip and expect unregistered native actions to synchronize themselves.
Source-helper average/cumulative rules remain per skeleton. Ordinary native mixer
weight/additive behavior is still Three.js behavior, not complete OGRE blend-mask/
blend-order/fade equivalence. Arbitrary application overrides of native pose copy
methods are not a transactional rollback guarantee.

[Entity::_updateRenderQueue](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
suppresses attached objects when the displayed alternate lacks their original
bone name. Private original-resource selection hooks now apply this filtering
without reparenting attachments into an alternate rest pose. A non-skeletal
manual level suppresses these anchors. Near/compatible levels restore the prior
still-owned visibility; explicitly hidden anchors remain hidden. Selection
planning validates visibility before level changes. Operation unload attempts
all owned visibility restorations and clears recorded attachment/resource lists;
original update and source helpers reject use after disposal. These controllers
are not copied through public metadata or native JSON.

Evidence: CPU own-duration endpoint/wrap, cloned sampler, subset failure/retry,
late cumulative alternate Float32 overflow without partial main/alternate pose,
non-skeletal filtering, initial visibility, unload restoration, stale-helper/
update rejection and wrong-document retry checks pass. An initial diagnostic
incorrectly expected a weight-four **average** state to overflow; normalization
correctly prevented it. The corrected **cumulative alternate** setup exercises
the actual late-overflow path. Existing skeleton-blend/distance/pixel replays
pass 7/7; loader replay remains51/53 with its two documented prior failures.
Sixty-four Chromium frames compare independent actor/badge native controls across
two projections, native/source playback, present/missing attachment bones,
near/far levels and rest/motion/recovery: all pixels match, GL0 and no errors.
JSDoc/syntax checks pass. No new automated tests or coverage have been added.

Full nested/manual/generated shader/controller/frame interactions, animated
bounds, exact source precision/weighted blending, native graph clone/JSON
rehydration, streaming and device/exporter-version qualification remain open.

## Nested views and stencil preparation

Development 2026-10-07; new tests/coverage still deferred. Suspended native render
contexts now retain the selected mesh LOD index, all level visibility and private
original-resource attachment suppression state. Nested dispatcher and direct
native calls inside the dispatcher/clipping scope restore every suspended
ancestor graph before its next draw; stencil source exposure also snapshots the
private state before child preparation. Restoration attempts every captured
field despite a failure and preserves the initial thrown value. Top-level renders
retain their own final selected level, as ordinary native rendering does.
Graph ancestry is shared across synchronous scoped renderers, while clipping
stacks stay renderer-local. Cross-renderer dispatcher children therefore restore
the suspended graph too; rendering reentry during tracked restoration rejects.

A functional stencil integration defect was reproduced **without nesting**:
queue/caster plans inspected the previous camera's visible LOD, then native
WebGLRenderer changed the selection too late, leaving the intended geometry with
an absent pass material. Both stencil techniques now select camera-visible,
layer-matching auto-updated LODs before queue/caster preparation. Parent selection
precedes visible descendants; explicit autoUpdate=false remains caller-owned.
If a later controller rejects, tracked selections/attachment state return before
the primary error propagates. The ordering follows native
[r160 WebGLRenderer projectObject](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js),
adapted to this bridge's earlier multi-pass queue construction.

CPU index/visibility/idempotence, undefined setter-error all-attempt restoration,
stencil private-state recovery, pre-pass late rejection/retry and layer/autoUpdate
checks pass. Chromium controls cover ordinary dispatcher/native child entry,
modulative/additive stencil, manual and generated skinning, present/missing-bone
attachments, projections, near/far changes and caught child errors/recovery:
248 checked frames match independent native actor/attachment pixels with GL0;
nested parent indices/flags restore. These fixtures have no shadow-casting lights:
they qualify LOD frame/pass integration, not full shadow-volume or lighting parity.

The first stencil run correctly rejected a target lacking the required stencil
attachment; adding stencilBuffer=true allowed the actual integration defect to
be isolated and corrected without weakening comparisons. Existing clipping
fixtures initially failed before LOD work because render recovery tried to
traverse their lightweight non-graph arguments. Discovery/snapshot now skip
non-graphs and leave argument validation to the original renderer, preserving
passthrough. The unchanged clipping/distance/pixel replays now pass9/9.
JSDoc/syntax checks pass; new formal regression/coverage remains deferred.

Saved original renderer methods outside the scope, context loss, arbitrary graph
or animation-clock mutations, full caster/light/material/controller combinations,
native clone/JSON rebuilding and device/exporter fidelity remain unqualified.

## Distance strategies

Mesh XML now selects distinct `distance_box` and `distance_sphere` controllers.
The pinned [strategy registry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLodStrategyManager.cpp)
maps historical `Distance` to `distance_box`, `PixelCount` to `pixel_count`, and
`default` to its configured default, initially `distance_sphere`. The
[XML reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
leaves that default when strategy is absent. This loader uses the pinned initial
default (sphere), not a guessed legacy box default; custom registry changes are
not modeled. Existing case-insensitive spelling tolerance is retained locally.
Arbitrary strings merely containing `distance` now reject with `E_UNSUPPORTED`.

Following [DistanceLodStrategy](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDistanceLodStrategy.cpp),
box distance is squared distance to the world-transformed base mesh AABB. Sphere
distance is `max(0, eyeToNodeDistance² - scaledRadius²)`, not `(distance-radius)²`.
Divide by the selected camera's `userData.ogreLodBias` (positive finite, default
one), then compare against XML threshold squared; equality selects lower detail.
Distance thresholds remain in source units after scene conversion. The controller
divides squared world distance by the square of the coordinate conversion scale.
Native `levels[].distance` stores unsquared user thresholds. World matrices must
be current for a manual update. The final comparison rounds representable values
to OGRE's default Float32 precision to keep equality stable across projections.

### Camera controls

```js
camera.userData.ogreLodCamera = observer
observer.userData.ogreViewport = { width: 1920, height: 1080 }
observer.userData.ogreLodReferenceView = { width: 800, height: 600, fovY: Math.PI / 3 }
observer.userData.ogreSortMode = 'depth'
camera.userData.ogreUseRenderingDistance = false
```

All settings are optional. The observer supplies the eye, orientation, bias,
projection and viewport in a single lookup. Reflections and cube faces refresh
these settings each draw and retain a borrowed observer by identity. Remove the
override to use each view's own eye. Cube faces keep their square viewport.
The draw camera controls whether to apply XML `renderingDistance` (default true).
[MovableObject](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp)
uses the selected eye and includes the scaled object radius at the cutoff.

The default mode uses squared Euclidean distance. In `depth` mode, sphere,
perspective pixel and cutoff calculations square the forward projection.
Box distance always uses the nearest point. Camera zoom affects distance only
with an explicit perspective reference view. Its dimensions are physical pixels
and `fovY` is in radians. Following the [reference calculation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDistanceLodStrategy.cpp#L116),
multiply squared distance before bias by
`width * height * tan(fovX/2) * tan(fovY/2) / (viewportArea * P00 * P11)`,
where `fovX = fovY * width / height` and P is the live projection. Both
angles must lie strictly between zero and π. This also applies to terrain
composite selection. Cutoffs and pixel strategies omit that multiplier.

[Texture shadows](SHADOWS.md#texture-shadows-and-mesh-detail) preview these
settings before light selection and restore suspended levels and attachments.

### Reproducing the source radius

The [XML converter](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1180)
measures the furthest undeformed vertex from the origin, including unused
shared positions. For a right triangle, the corner (1,1,0) belongs to its
box only. Save the following single line with a trailing LF as `radius.mesh.xml`.

```xml
<mesh><submeshes><submesh material="surface" usesharedvertices="false"><faces count="1"><face v1="0" v2="1" v3="2"/></faces><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="1" y="0" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry></submesh></submeshes></mesh>
```

```sh
OgreXMLConverter -q radius.mesh.xml radius.mesh
python3 - <<'PYTHON'
import struct
data = open("radius.mesh", "rb").read()
offset = data.index(struct.pack("<HI", 0x9000, 34))
print(struct.unpack_from("<7f", data, offset + 6))
PYTHON
```

OGRE 1.12.10 on little-endian Linux returned (0,0,0,1,1,0,1) for the
minimum, maximum and radius of M_MESH_BOUNDS. The input SHA-256 was
`0cce7b78535be1859a91d8da2a8194218dbcf2a38f5d5da23fc396748f49c23d`.
At z=2 the sphere metric is 3 and the box metric is 4. The permanent
distance test checks both values and the stored radius.

Base local bounds/radius live in `ogreLodBounds`/`ogreLodRadius` and survive native
cloning. Update them explicitly for deformation beyond the imported bounds.
Invalid camera/bias/bounds/radius/metric/threshold edits preserve previous level
and visibility; correction permits recovery. Render/update before recursive
raycasting: only the selected level is intersected, including cloned graphs.

Two CPU tests cover strategies/aliases/defaults, threshold equality, bias,
alternate camera, projection-independent zoom, transformed/nonuniform bounds,
clone/raycast, invalid names and atomic numeric failure/recovery. Fifty WebGL
pixels/draw counts distinguish box/sphere under bias and alternate-camera
changes in both projections with one selected draw. Two additional pixels prove
the legacy PixelCount alias uses the existing absolute-pixel implementation.
Custom strategies, broader source numeric fidelity, animated
bounds, broader sheared/converted frames and batch/shadow/controller interactions
remain release gates. These tests are not complete mesh LOD parity.

## Pixel strategies

XML `levelofdetail strategy="pixel_count"` and
`strategy="screen_ratio_pixel_count"` use descending, strictly positive `value`
thresholds. Equality selects the lower-detail level. Distance thresholds remain
strictly increasing. Generated face lists are triangle lists.

For historical OGRE XML, either `lodmanual` or `lodgenerated` may use
`fromdepthsquared` instead of `value`. The loader takes its square root before
the normal strategy calculation; if both attributes are present, `value` wins,
as in the [OGRE XML reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp).
The parent `manual` attribute is a summary flag, not a command to turn every
child into a manual level: each `lodmanual`/`lodgenerated` tag selects its mode.
Invalid boolean markers and nonfinite/negative squared thresholds are rejected.

The loader returns a native `THREE.LOD` subclass. WebGLRenderer calls its camera
update automatically. `renderOgreScene`, XML RTT updates and direct complete-frame
stencil entry points now provide the active physical renderer viewport privately.
For direct native `renderer.render` or manual `lod.update`, set dimensions:

```js
camera.userData.ogreViewport = { width: 1920, height: 1080 };
```

Use actual physical viewport dimensions, not CSS dimensions; update them after
resize and for each render target or split viewport. Explicit dimensions override
the scoped fallback, including invalid values that must not silently disappear.
Missing/invalid dimensions throw rather than silently selecting the wrong level. Screen ratios do not need
viewport dimensions. Camera projection and world matrices must be current when
calling `lod.update(camera)` manually.

The projection follows [OGRE PixelCountLodStrategy](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgrePixelCountLodStrategy.cpp):
bounding-circle area times the projection diagonal product divided by four;
perspective additionally divides by squared camera-to-node distance. Absolute
counts multiply by viewport area. Coincident perspective cameras select base LOD.

The initial radius uses the [same base vertices](#reproducing-the-source-radius)
as sphere distance, with maximum world scale applied at update. Applications deforming
vertices beyond those bounds must update `lod.userData.ogreLodRadius`. Clone
preserves strategy and radius. Native `levels[].distance` stores reciprocal
pixel thresholds, not world distances. Three.js JSON does not reconstruct the
custom subclass; reload the XML instead.

Real-WebGL tests verify distinct near/far pixels for both strategies. Recursive
`raycaster.intersectObject(lod, true)` visits only the selected level: update or
render with the intended camera first. A ray alone does not define screen size.
Animated bounds still require the application radius update described above.
