# XML cameras

Development follow-up 2026-10-07: texture shadows now distinguish the source
camera eye, raw quaternion direction, clipping units and raw view. Imported
clipping is not multiplied by inverse-view column lengths; native cameras keep
their established scale convention. Plane-optimal corners use inverse(view),
not the reflected orientation carrier. LiSPSM accepts a near-singular carrier
when its separate view is invertible. The integrated focus/allocation/RTT evidence
and remaining boundaries are in [SHADOWS.md](SHADOWS.md#integrated-source-camera-frames-and-cold-allocation-development-2026-10-07).

Development follow-up 2026-10-07: billboard consumers now use the raw source
camera quaternion rather than inverse-view columns, and exclude owner scale
from orientation conversion. A common source-eye accessor serves billboard
frames, transparency, sky placement, LOD and maximum-distance filtering while
retaining native/manual camera position semantics. Source depth sorting uses raw
camera direction. This integrates the qualified ordinary/vertical/reflected RTT
paths, not every shadow/controller/clone consumer. See
[billboard source-frame evidence](BILLBOARDS.md#source-axes-camera-frames-and-vertex-spin-development-2026-10-07).

Model target bindings now follow the reused instance root instead of a detached
template; root references transplant too. One-shot look directives apply before
the effective final tracker, and stale repeated trackers no longer accumulate.
Ordered updates restore owned camera/node orientations and bindings on failure;
the animation transaction restores clocks/poses and descendant matrix caches.
CPU regressions and 64 imported/64 independent native WebGL frames qualify these
interactions. Total source pointer-order, events, adapter state and clone/JSON
ownership remain open; see [target lifecycle](TARGET-LIFECYCLE.md).

## Shared camera-family preflight

`readCameraValues()` is the CPU-only constructor reader used by both camera
creation and public validation. It checks selected projection/clipping/scalar
values, source scene/model orientation order, TRS, visible/unsigned masks and
shared application data on an owned detached Group. It does not construct a
native Camera/projection, geometry, material or render target, and never calls
resource resolvers or archive adapters. Public sync/async scenes run it before
RTT/archive/material/mesh effects; synthetic models and selected attachment
descriptions use the same stage. Deferred unseen definitions still validate.
Checked XML identities suppress only duplicate camera warnings, not strict
policy or later graph/target validation. Input mutation across callbacks remains
outside the preflight/constructor consistency contract.

Recognized owners are root scenes, ordinary/model nodes, nested entities' bone
attachments, and cameras in the first environment, matching current population.
Unknown subtrees, direct scene-node bypasses, later inactive environments and
manager-member attachments do not acquire effects. This is explicit recognized
traversal, not a search that activates every camera-shaped tag in arbitrary XML.

Five CPU regressions qualify no native allocation/resource calls, detached value
ownership, flags/vertical nonunit orientation, immutable DOM, opaque/prototype
owners, deferred validation, exactly-once and strict diagnostics, source defaults,
infinite projection/clone state and DotScene first-value selection. The malformed
matrix has 22 families across policies, lighting modes, dialects and readers:
704 sync/async rejections and 352 corrected retries without archive/dependency
I/O or borrowed-material disposal. The structural batch extends early validation
to selected DotScene target vectors/spaces and required active target input;
first-child selection stays unchanged. Standalone camera grammar helpers retain
deferred missing-input behavior. Models always use OgreMax. See
[structural staging](SCENE-STRUCTURE.md).

96 new WebGL pixels/frames qualify imported perspective/orthographic cameras,
both readers/modes/dialects, clipping/data rejection, unchanged prior rendering
and corrected borrowed-material reuse. They retain all older rendering oracles.
Unresolved target names remain a graph-finalization error, not a no-I/O promise.
Unused DotScene scalar validation, combined projection/world/GPU numeric limits,
all-family atomicity, controller/JSON lifecycle and versioned 2.6.1 grammar remain
open. This batch establishes validation staging, not complete camera/format parity.

Camera scalar/direct-child and nested transform/clipping/target field names are
checked before camera projection construction. Strict mode rejects unknown
names; permissive mode emits source-bearing diagnostics without inventing a
setter. Every repeated block is checked structurally, including ignored
DotScene numeric blocks. OgreMax target vectors are parsed for malformed numbers
at this stage, even in camera descriptions later replaced in a model attachment;
target reference resolution and orientation remain deferred. Finalization does
not duplicate camera target diagnostics. Application-data validation uses its
shared converter in the CPU decoder, before native camera allocation.

Published OgreMax camera fields are name/id/type/fov/aspectRatio/visible/queryFlags/
visibilityFlags and clipping/position/rotation/normal/lookTarget/trackTarget/
application data. The 2011 reader defines `projectionType`, `orthoWidth` and
`orthoHeight`. Rotate/translate/translation, scale/factor, nested axis/angle,
x/y/z/w quaternions and custom parameters remain compatibility extensions.
Two CPU tests include 23 strict/permissive mistake families
in both dialects, prototype-like element names, no projection construction on
strict grammar errors, a positive extension fixture, public sync/async roots,
replaced model descriptions without dependency I/O and exact-once diagnostics.
Versioned grammar completeness and broader cross-field/default cases remain open.

Both `type` and `projectionType` select `perspective` or `orthographic`.
If both attributes are supplied they must agree. Explicit `fov`
is in radians; `aspectRatio` is width divided by height. OgreMax defaults to
pi/2 radians and 1.33, as specified in the historical
[OgreMax scene reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx)
(`LoadCamera`).

With `loader.sceneDialect = 'dotscene'`, omitted values retain this loader's
compatibility fallbacks of pi/4 radians and 1. These are not normative DotScene
defaults: the reference DTD declares both attributes optional without defaults.
Prefer explicit values for portable exports.

OgreMax without a clipping child retains OGRE Frustum defaults: near=100,
far=100000. A present clipping child uses near=1, far=10000 for omitted attributes
(`OgreMaxUtilities::LoadClipping`). Orthographic height defaults to 1000 source
units in the legacy `type` form, and its width follows aspect unless `orthoWidth`
is explicit. The later `projectionType` form and OgreMax cameras with explicit
`orthoHeight` use independent width and height with defaults of 50 source units.
The newer window overrides the aspect ratio for orthographic projection only.
DotScene retains the compatibility clipping defaults 0.1/1000 and width 2.
[2011 scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)
If OgreMax supplies several `clipping` children, each resets both distances in
XML order; missing attributes on the final child use 1/10000 rather than
inheriting an earlier value. Every child is validated, including overwritten
ones. DotScene retains its first-child compatibility behavior.

The source camera's `visible`, `queryFlags` and `visibilityFlags` are movable-object
properties. The loader validates all three, assigns `visible`, and exposes the
unsigned masks as `camera.userData.ogreQueryFlags` and
`camera.userData.ogreVisibilityFlags` (zero or omission retains all bits, as in
the reader). It does **not** copy `visibilityFlags` to `camera.layers`: Three.js
camera layers filter the *view*, while OgreMax applies those flags to the camera
object. A WebGL fixture confirms that a camera with `visible="false"` and
`visibilityFlags="2"` still renders a layer-0 plane. This does not claim that
Three.js supplies OGRE's camera-object scene-query semantics automatically.
The explicit [generic query bridge](SCENE-QUERIES.md) now gives these masks
selection effects using source parent-frustum boxes and near*1.5 spheres;
camera-local position/rotation deliberately do not move those source bounds.
Both projections/dialects, parent scale, far-zero/stamp invalidation and cloning
have CPU assertions. Engine-wide/factory/spatial-manager and wider projection
policies remain unqualified.
The engine defaults are recorded in the pinned
[OGRE Frustum constructor](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreFrustum.cpp).

An XML camera inherits its parent's translated position and quaternion
orientation, but not parent scale in its view matrix. This follows OGRE's
[position-and-orientation view construction](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_math.html)
and distinct [derived node scale](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_node.html).
Both imported perspective and orthographic cameras maintain that rule after
parent updates and cloning. CPU tests use rotated nonuniform scale and verify
the view/inverse; WebGL pixels keep a red plane at the same screen coordinate
when the camera parent's X scale changes from two to four. Target tracking under
nonuniform scale is qualified below; nested render-texture views remain separate.

`normal` sets local viewing direction using the camera's native -Z axis.
The OgreMax scene reader applies `rotation` and `normal` children in XML order.
Nonzero directions replace orientation; zero directions leave it unchanged,
following pinned [Camera::setDirection](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp).
The [model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
instead stores final rotation and direction independently, then applies rotation
followed by only the final direction when creating the camera. A final zero
direction therefore retains the stored rotation, not an overwritten nonzero
direction. Earlier malformed vectors still fail validation in both readers.
CPU sync/async, nested model-instance and six red/green WebGL samples distinguish
the two XML orders and a final zero direction. DotScene retains first-child
selection and its existing zero-direction validation error.

Absent model direction now applies the verified CameraParameters -Z default
after stored rotation, as in CreateCamera, resetting the local frame to identity.
An explicit zero direction is distinct: it retains rotation. Source scene cameras
without normal retain their XML rotation; DotScene keeps its compatibility path.
The [published parameter header](https://chinese.drivehq.com/folder/p4906403/1245194823.aspx)
also independently confirms model clipping 100/100000. Explicit nonvertical OgreMax normals now use the fixed-Y basis of
[Math::lookRotation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreMatrix3.h):
back is the normalized reverse direction, right is normalized Y cross back,
and up is back cross right. This removes the implicit shortest-arc roll.
Hand-derived CPU axes qualify scene/model readers, prior roll, positive/tiny
nonunit factors, reversed directions and near-vertical directions. Four public
scene/model WebGL pixels place right/up markers at independently calculated
coordinates. DotScene keeps its original shortest-arc compatibility behavior.

Exactly vertical normals now retain the source degenerate-basis quaternion:
`(x,y,z,w)=(0.5,0,0,sign(direction.y)/2)`. OGRE's trace-tie matrix conversion
selects X, unlike Three.js's generic conversion for that degenerate matrix.
The quaternion is deliberately not normalized. Parent node orientation multiplies
it before rotation-matrix conversion; camera view uses the transposed rotation
and `-transpose(rotation)*position`, following
[Math::makeViewMatrix](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp).
For a detached origin camera, its view rows are `(1,0,0)`,
`(0,0.5,sign/2)` and `(0,-sign/2,0.5)`: it does not actually aim vertically.
`matrixWorld` is the mathematical inverse of this view, preserving native
unprojection/raycasting rather than exposing the source raw rotation matrix.

CPU tests cover both signs/projections, nonunit normal factors, sync/async roots,
translation/scale/rotated-parent motion, clone, live orientation replacement,
unprojection and rays. Sixteen WebGL samples qualify scene/model right/up
markers at source depth 4 with clipping 3..5; using inverse rotation instead
would put them at depth 8 and clip them. Direction overflow/underflow and
bit-exact float arithmetic,
historical version defaults, target/controller ordering and renderer combinations
remain open. These explicit-normal cases do not establish full camera parity.

Reflection controllers also retain imported camera-local quaternion magnitude
after parent composition. They do not reconstruct it from the mathematical
inverse-view carrier. Two CPU tests check projections/signs, parent rotation
and nonuniform scale, independent results and unchanged inputs. Native cameras
keep their existing decomposition and normalized reflection-carrier policy.
Eight XML WebGL pixels verify raw magnitude, carrier coefficients/determinant and
invertible view for vertical camera reflections through X/Z mirrors. A Z-mirror
can produce a singular source orientation carrier even though its view remains
invertible: this now has CPU and rendered shader qualification for both signs
and projections. A public runtime failure/retry test also restores renderer hooks,
raster, clipping and visibility without changing the source camera. This does
not qualify every material/consumer combination. See [reflection contract](RENDER-TEXTURES.md#raw-reflection-view-and-shader-eye)
for the remaining consumer/controller boundaries.
`lookTarget` resolves once after graph construction; `trackTarget` updates through
`scene.userData.updateOgre()`. Targets may refer forward to named nodes and work
under transformed parents. Unknown targets fail explicitly.
OgreMax camera targets use the same fixed-world-Y source frame as explicit
normals, including the vertical nonunit quaternion. They do not use a caller's
modified Three.js `camera.up`. Coincident targets are no-ops, retaining the
current local quaternion even through parent motion. Overflowing differences
fail before replacing orientation; tracking can recover when the target becomes
valid again. Two added CPU tests qualify helper input preservation, both
projections/signs, rotated/scaled parents, sync/async scene/model targets and
overflow recovery. Forty-eight WebGL marker pixels prove vertical look/track
target and coincident tracking placement across both roots/projections/signs.
DotScene retains native `lookAt`/up compatibility rather than this source rule.
Custom fixed-yaw configuration, wider target/controller ordering, clones and
reflection/target combinations remain unqualified.
Unlike a scene-node look target, an OgreMax camera's explicit look position is
always in world space: the reader calls `Camera::lookAt(position)` and therefore
does not apply the parsed `relativeTo` or `localDirection` to camera orientation.
An explicit position also wins over `nodeName`. Camera auto-tracking interprets
`offset` in the named target's local space; target rotation changes the aim
point. Numeric fixtures distinguish camera and scene-node behavior, including a
rotated target, transformed camera parent and malformed fields.
The WebGL regression also renders competing red/green XML planes. Its imported
camera samples red when an explicit world-space look position conflicts with
both a named decoy and `relativeTo="parent"`; a tracking camera samples red,
then green after the target rotates and `updateOgre()` runs. This qualifies
observable camera aim and the target-local offset in those fixtures.
DotScene cameras declared inside `environment` use the same deferred target
resolution and dialect defaults as root/node cameras.

Nested rotated nonuniform scales can shear Three.js world matrices, so target
resolution composes parent quaternions directly instead of decomposing a
sheared matrix. CPU tests compare both one-shot look and moving track directions
for cameras and scene nodes after parent/target motion. With default placement, pinned [SceneNode::_autoTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneNode.cpp)
adds the offset in world space, whereas
[Camera::_autoTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp)
transforms it by the target's full transform. CPU fixtures
cover both dialects, non-default local direction, rotation, nonuniform scale and
translation. Six additional WebGL pixels distinguish the unchanged red world
offset of a node from the moving green local offset of a camera. Three existing
WebGL centre pixels verify the camera's red look target and green
tracking target before and after movement. This is a defined nested-scale case,
not a claim about every controller, reflection or viewport combination.

Field of view must be strictly between zero and pi, aspect/orthoWidth positive,
and far clipping greater than near. Perspective near must be positive;
orthographic near may be zero. Perspective `clipping far="0"` represents infinity,
as in OGRE; the returned camera uses a native PerspectiveCamera subclass that
preserves finite projection/inverse coefficients through zoom and cloning.
Invalid projections and malformed camera-normal values throw. Zero directions
are no-ops in OgreMax, but remain errors in the DotScene compatibility path.

## Scene-node look spaces and orientation

The pinned [SceneNode::lookAt/setDirection implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneNode.cpp)
does not transform a parent/local target point by a scaled world matrix.
For `relativeTo="parent"`, it subtracts the node's local position. For `local`,
the origin is zero and the direction is rotated by the current local orientation.
For `world` or a named look target, it subtracts derived world position and
rotates back by the parent's derived orientation. No inherited scale is applied
to these directions. Cameras keep their distinct world-position behavior.

OGRE's default non-fixed-yaw node mode uses the shortest arc from the current
local-direction vector, retaining the existing roll rather than rebuilding a
fixed-up camera basis. Near-opposite vectors use the source squared-sum threshold
of 0.00005 and a half-turn about current local Y. A coincident target leaves
orientation unchanged. Zero or overflowing node `localDirection` values fail,
including overwritten XML entries; an overflowing dynamic target direction
fails before replacing the previous orientation and can recover on the next
valid update. CPU fixtures qualify scale independence, roll, coincident targets,
both sides of the near-opposite threshold, malformed input and recovery. Three
WebGL pixels prove parent/local marker alignment and retained roll. Additional
controller ordering, post-install cloning and application-owned fixed-yaw modes
are not qualified by these cases.

When that squared-sum check does not select a half-turn, the loader now uses the
pinned [Vector3::getRotationTo formula](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreVector.h),
not Three.js's differently thresholded `setFromUnitVectors`. It retains source
direction magnitudes, uses float-Real absolute epsilon (2^-23) for near-parallel
identity and a relative 1e-6 length-product threshold for the antiparallel axis
fallback. Both X-/Z-dominant axis paths and ordinary rotations outside the
thresholds have CPU assertions, including a nonunit tracking transition.
Three additional WebGL pixels align distant markers in these nonunit XML cases.
The implementation uses JavaScript arithmetic, not bit-exact OGRE float execution;
other OGRE Real build configurations and exhaustive precision limits remain open.

Orthographic `far="0"` reproduces OGRE's finite approximation, not mathematical
infinity: effective far is `near * 200001`, giving depth coefficients
`-0.00001 / near` and `-1.00001`. Near must be positive and the result finite.
The native camera exposes this effective far so Three.js orthographic raycasting
continues to produce finite rays. If near is changed later, the application must
also update effective far to retain the source approximation.

Perspective `far="0"` uses the source `0.00001` far adjustment, including
the depth rows of XML cube face views. A default XML stencil perspective
frame applies the same projection even when its camera declares a finite far
plane. View and projection identity remain available to callbacks; the camera
matrices and far value restore when the frame ends. Use explicit finite
stencil extrusion to retain the current projection. [OGRE projection](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreMath.cpp)
[Stencil frame scope](STENCIL-SHADOWS.md#perspective-viewport-far-override)

The browser regression renders XML geometry at 100,000 units, verifies that it
is visible with infinite clipping, hidden at far=1,000, and visible again after
switching back. This tests actual WebGL frustum culling and rasterization, not
only projection coefficients.

This document describes delivered camera behavior, not a declaration of complete
format coverage. Remaining renderer-specific camera settings and cross-controller
target combinations still need qualification. Orthographic far-zero has numeric/raycaster tests and a rendered
depth regression: overlapping red/green XML planes exchange front/back order at
large distances, then both disappear beyond the effective finite far plane.

## Tracking and coordinate conversion

`loader.movablePositionMode` controls both the camera's [owner offset](SCENE-FRAMES.md#camera-and-light-offsets)
and its `trackTarget/offset`. The two conventions produce different views
when the target rotates or changes scale.

- With `'scaled'`, [Camera::_autoTrack](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp#L342)
  transforms the offset by the complete target transform.
- With `'ogre1.8'`, the camera adds the offset to the target origin in
  source world coordinates. OgreCamera.cpp in 1.7.4 line 583 and 1.8.1
  line 617 agree on this behavior. Scene nodes use this rule in both modes.

For example, rotate a target a quarter turn around Z with an X scale of two.
An X offset of two moves the modern aim point four units along Y. It moves
the historical aim point two units along X. In either mode, source-world
offsets follow axis and unit conversion exactly once. Explicit world look
positions are points in the source frame. Node-local and parent-space
positions retain their own frames. OgreMax cameras construct their fixed-Y
orientation in source axes before conversion, preserving roll as well as aim.

Temporary checks on 2026-12-12 compared 864 node/camera aim and right-axis
vectors for both projections, three axes, conversion on and off, moving
targets and both public parsers. Chromium and Firefox passed 672 WebGL1/2
checks with distinct red and green markers for the two tracking rules,
including XML camera textures and the main view.

For converted OgreMax hierarchies the target solver evaluates both endpoints
in the common source frame. This preserves an exactly vertical aim through
axis conversion. Transforming forward and back can introduce a nonzero
horizontal component, changing the fixed-yaw basis. An additional 216 checks
covered vertical targets at three X coordinates, both signs, and coincidence
after motion. Manual world matrices or a target outside the source hierarchy
require output-space evaluation and retain floating-point conversion limits.
