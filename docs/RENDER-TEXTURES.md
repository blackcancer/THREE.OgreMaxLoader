# XML render textures

Each layer or cube face owns its temporary transparent draw order. The
loader restores previous ranks after success or failure, including billboard
quads and material passes. [View isolation and checks](MESH-XML-INVENTORY.md#transparent-extrema-and-secondary-views)

The [consolidated XML pass](XML-COVERAGE.md#native-colour-storage-versus-promoted-conversions)
records native R/RG float and packed RGBA storage, GL3+ luminance/alpha sampled
views, per-face/layer history and device guards. The subsequent
[pixel-format policy](PIXEL-FORMATS.md) adds native RGB8, normalized-short and
unsigned packed storage, explicit native/conversion selection and separate device
histories. All 32 names allocate in all four kinds. Firefox/Mesa verifies
normalized 16-bit capture, blending and publication across all four kinds.
Unavailable desktop formats follow the selected conversion policy.
[Native normalized rendering](PIXEL-FORMATS.md#native-normalized-16-bit-rendering)

Both XML stencil techniques draw into the active viewport storage. Additive
light/decal passes preserve retained colour/depth and use native per-draw
format conversion and blending. Depth textures receive original geometry
depth even on the first frame. When clearing is disabled, native volume
layers each retain their own depth/stencil buffer across updates. Texture
identity, other renderer contexts and the caller's framebuffer binding survive
the switch. [Stencil viewport and colour rules](STENCIL-SHADOWS.md#xml-frame-entry-and-render-textures)

## Drawable material preparation across techniques

Development follow-up (2026-10-07, new formal tests deferred): normal loading,
additional passes and viewport schemes now share native drawable preparation.
Selected built-in primary/pass materials enable geometry vertex colours on owned
variants and receive native point skinning when their actual owner is SkinnedPoints.
Supplied ShaderMaterial/RawShaderMaterial preserve their declared vertex-colour
flags; forcing them on can inject duplicate declarations into explicit programs.
Source billboard RGBA streams now remain independent of technique colour/opacity/
blend policy, including selected RTT passes. See
[source RGBA evidence](BILLBOARDS.md#source-rgba-streams-and-adapted-programs-development-2026-10-07).
A parent point drawable never lends that topology or colour policy to a different
child. Dense grouped slots retain their indices; repeated source identities share
one prepared variant per owner. Private program lineage survives subsequent fog,
lighting and billboard variants, rather than trusting descriptive userData.

The source material, slot arrays, callbacks, technique libraries and shared
textures are not mutated. Reinstallation retains matching shells/bindings.
Construction failures drain fresh variants before changing that owner's binding;
scoped schemes restore exact original materials and pass visibility, including
hidden shells, and dispose their own variants once. Intermediate clones replaced
by colour/decorator composition are retired without disposing shared textures.
Publication is not rollback of arbitrary application add/remove event effects.
Custom shader programs still need the documented native skin insertion points;
this does not translate every external OGRE GPU program automatically.

The independently authored bridge follows the pinned
[Three.js r160 point shader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderLib/points.glsl.js)
and [native program parameter selection](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLPrograms.js).
Nineteen transient CPU checks cover topology/colour/slot combinations, repeat
installation, nested restoration, sparse arrays, borrowed-resource preservation,
configuration/decoration/clone failures (including thrown undefined), and orphan
variant disposal and repeated decorated identities across groups/pass layers.
Eighty whole-frame Chromium comparisons qualify scheme streams
against independently coloured/posed native mesh, line-strip, line-segment and
point draws, grouped/single slots, both projections, extra-only passes and nested
selection; another80 comparisons exercise parseAsync-created XML RTT controllers,
with ordinary and nested scheme scopes and explicit matching transparent clears.
All references are nonempty and GL errors zero. The prior192 animated
drawable comparisons also replay without mismatches. These are scoped development
checks, not a replacement for the final per-file line/branch coverage gate.

Development follow-up (2026-10-07, tests deferred): PF_DEPTH cube/volume targets
now have a native conversion route instead of immediate rejection. Independent
2D depth attachments capture the original scene materials/shaders/deformation for
each face/layer, then a full-screen shader publishes sampled raw window depth as
`(depth,0,0,1)` into the named cube/volume texture. Use ordinary
`samplerCube`/`sampler3D` red-channel reads and
explicit shader comparison. The texture advertises
`userData.ogreDepthEncoding={component:'r',value:'window-depth',comparisonSampler:false}`.
This descriptor is informational, not executable authority.

The loader selects Float32, HalfFloat or byte RGBA on each context. Cubemaps
can use WebGL1 with `WEBGL_depth_texture`. Volumes require WebGL2. The choice
is reported per renderer and format. The `native` policy rejects
cube/volume `PF_DEPTH` during preflight. Each private attachment retains independent
history per renderer for clearEveryFrame=false. A fresh, resized or recreated
slice initializes depth to one and stencil to zero. Volume shrink releases removed slices, growth
creates fresh ones, and teardown/rollback attempts every private release once.
Publication restores native fixed-function state and clipping-camera caches;
the surrounding RTT controller restores output/raster/scene state. The conversion
adds one private RGBA/depth target and one full-screen copy per active face/layer.
The pinned [Three.js r160 attachment implementation](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLTextures.js)
and [OpenGL ES 3.0 storage rules](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf)
inform this independently authored bridge, rather than a global renderer patch.

Chromium diagnostics show three orthographic volume layers with sampled byte
red 24, the perspective cube's visible face with red 243 and untouched faces at
depth one/red 255. Both XML stencil routes retain these values. Two additional
cases add a real point light and a closed BoxGeometry caster: all volume probes
read red 8 and the visible cube probe red 222, matching the nearer caster's
orthographic/perspective window depth, with GL0/no reported browser errors.
This qualifies these caster/frame routes, not all shadow-volume/deformation cases.
A hidden source retains old depth
under disabled clearing; resizing initializes it to one. Oversize rejection
preserves the caller output and corrected updates recover, all with GL0/no page
errors. CPU diagnostics cover independent packed attachments, size/capability
rejection, resize initialization, shrink cleanup failures and reentrant teardown.
Four ordinary multipass billboard/mirror cases retain their earlier pixels.
New tests/coverage remain deferred; these diagnostics do not qualify every
program, shadow caster, device, source precision or comparison/filtering policy.

Development follow-up (2026-10-07, tests deferred): one CPU description decoder
now stages the entire target family before manager factories, target allocation,
archive mounting and dependency I/O in public scene operations. Dimensions,
formats, flags, colour/alpha, plane coefficients, object-list names and material
indices validate for every known repeated block; final blocks select runtime
values, including empty resets. Construction, binding and material discovery
consume the same operation-local values, not callback-mutated XML. Unknown
subtrees stay opaque and diagnostics occur once. No GPU resource is allocated
until every target description succeeds. Name resolution and shader-slot support
still require the assembled resources and remain later validation stages.

Portable dimensions fit positive signed GLsizei; actual live target dimensions
are checked against device texture/cube/3D/renderbuffer maxima before any selected
RTT is rendered. A known WebGL1 renderer rejects volume targets. Caller resizing
preserves square cube faces and height-one 1D layout; 3D updates use the live
native depth, not the old XML layer count. All selected targets preflight before
the first output clear, including an explicitly requested autoUpdate=false target.
This is not framebuffer-completeness validation, whole-frame pixel rollback or
proof that every floating format is renderable. Three.js r160
[native target sizing](https://github.com/mrdoob/three.js/blob/r160/src/core/RenderTarget.js),
[volume targets](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGL3DRenderTarget.js)
and [OpenGL ES 3.0 limits](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf)
inform this independently authored boundary.

Targeted CPU diagnostics reject 45 malformed public operations without manager,
mount or dependency effects (load still fetches its root document), and verify
whole-list-before-allocation, replacement/snapshot/opaque ownership, batch size
rejection and resize recovery. Chromium renders all three resized volume layers
red, a visible cube face red and the other centre probes black, then rejects an
oversized volume with the caller output retained and resumes after correction;
GL error is zero. Four earlier multipass billboard/mirror diagnostics retain
their expected pixels and target identities. These are development diagnostics,
not new automated tests, full format/device qualification or current coverage PASS.

Development follow-up (2026-10-07, tests deferred): independent nested stencil
outputs expose source bindings before scheme/visibility preparation, not parent
phase placeholders or zeroed lights. Parent native draw/pose/camera matrices,
explicit uniform values, instance/morph/palette inputs, terrain caches and culling
bounds restore with upload refresh requests. Distance views establish independent
bases. Feedback rejects before clears; clipping clients track resumed parent
caches. Cleanup attempts every tracked step and preserves the first failure.
Actual general GPU output/native-error recovery and arbitrary buffer/custom-class/graph mutation
parity remain unqualified; see [stencil isolation](STENCIL-SHADOWS.md).

Stencil mirrors now retain receiver surface clipping but count closed volumes
without shader clipping, forcing conservative z-fail. The neutral modulation
camera avoids inherited mirror winding. Operation-captured volume/illumination
factories follow the XML route into RTTs. Four targeted WebGL development
diagnostics combine both techniques and projections with a mirror RTT nested in
a source draw callback, correct pixel probes, state restoration and GL error zero.
These cases do not qualify all reflected materials, planes, devices or failures.

## Source visibility policies

Set `loader.renderTextureVisibility` before parsing or loading. The setting
is captured at operation entry. DotScene always uses scoped visibility.
The two historical modes select a reader explicitly, independent of the
exporter's version number.

| Value | Cube and list name lookup | Visibility after a successful draw |
| --- | --- | --- |
| `scoped` (default) | Version-aware lookup described below | Previous flags restored |
| `ogremax2008` | [Scene node](https://www.drivehq.com/folder/p4906403/1245180367.aspx) | Source post-update setters |
| `ogremax2011` | [Entity attachment node](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1861-L1889), including [plane entities](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L3006-L3016) | Source post-update setters |

```js
loader.renderTextureVisibility = 'ogremax2011';
const scene = await loader.load('hall.scene');
scene.userData.updateOgreRenderTextures(renderer, 'mirror', camera);
```

The [2008 node array](https://www.drivehq.com/folder/p4906403/1245194823.aspx)
and [2011 node array](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxTypes.hpp#L845-L858)
apply visibility only to directly attached movables. Both source modes
follow the [render target event order](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L769-L823).

1. At binding, hide both lists, even on manual targets. An object in
   `hiddenObjects` can stay hidden until the first successful capture.
2. Before drawing, suppress the reference owner's peers when
   `hideRenderObject` is enabled. Hide the hidden list and then show the
   exclusive list. The exclusive list wins an overlap.
3. After drawing, show suppressed peers and the hidden list, then hide
   the exclusive list. A later target can change these flags again.

Each cube face has its own event pair. Owners are retained by identity
and their direct children are evaluated at each event. Node groups stay
traversable under `treehidden` so a later setter can reveal a direct peer.
A detached reflection equation has no owner. An absent cube or list name
produces `I_RENDER_OBJECT_MISSING` and no visibility change. Cubes without
an owner use the resolved camera position or the scene origin. Ambiguous
references fail. Missing required XML attributes still fail preflight.

A failed capture rolls back visibility set by that target, including
earlier faces. Already completed targets keep their changes. Application
reparenting and other callback effects are outside this rollback.
The loader extends the same list rules to 1D and volume captures.

## Model visibility during capture

The [scene-model visibility boundary](SCENE-STRUCTURE.md#node-and-model-visibility)
also applies when resolving the direct movables of a reference. A model-root
entity selects peers of that model root. A local host entity selects local
peers. In flat mode both use the host world position.
With [independent model roots](MODEL-NAMES.md#scene-model-transform-ownership),
a cube bound to an imported entity follows the animated model node. This
distinction is private to the assembled graph. Native clone or JSON
reconstruction does not restore the binding or the model ownership record.

Node visibility setters run before exclusive lists are bound in synchronous
and asynchronous loading. Thus `treevisible` cannot accidentally leave a
reflection-only object visible on screen. Inside a capture, exclusive
inclusion follows reference and hidden-list suppression. Scoped mode restores
the previous visible values after the draw.

Render textures are created before material loading, then linked to cameras and
objects after all XML dependencies have loaded. Their names resolve internally;
`texture reflection` in a material script does not trigger an image request.

Scoped bindings distinguish source node, camera and movable names even when they
coincide. From declared OgreMax 2.6.3, a cube reference or a hidden/exclusive
list name first selects a source entity and uses its attachment node. Cube
cameras use that node's position. Visibility applies to its direct movables,
so its child scene nodes stay visible. Missing entity names fall back to the
typed node/movable lookup to support existing scene files. Older and
versionless input keeps node-first lookup. Reflection references select
movables. Temporary changes restore the previous visibility after each draw.
Chromium verified 90 main-view and RTT frames across 30 configurations,
including the owner position used by cube cameras.
[Object names](OBJECT-NAMES.md) · [2.6.3 Viewer archive](https://xiazai.zol.com.cn/detail/46/457689.shtml)

The implementation follows the [OgreMax reference reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx).
The [Three.js r160 reflector](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/objects/Reflector.js)
was also consulted for camera/reflection integration. Both clipping policies preserve the source camera.

## Mirror depth

Set `loader.renderTextureClipping = 'ogremax'` before loading the scene.
The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1766-L1767)
enables reflection and custom near clipping together.
[OGRE 1.8.1 Frustum](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreFrustum.cpp#L463-L500)
changes the perspective depth row. The reflected camera and projective
texture matrix share that row. Shaders using the supplied projection receive
hardware clipping even without Three.js clipping chunks. Orthographic
reflections retain ordinary depth and receive no extra material plane.

The default `world` policy and DotScene add a global Three.js plane for
both camera types. This requires materials that implement clipping.
Application clipping planes remain in force in either mode. A shader
replacing clip coordinates or writing fragment depth controls its own output.

The mirror equation follows the raw reflected view each frame. PSSM and
infinite stencil projections recalculate the row after adjusting their
ordinary depth range. A cascade ending on or before the mirror retains
its ordinary fitting volume and atlas slot because it has no visible
receivers. A singular main mirror projection (eye on the plane or a zero
opposite-corner divisor) raises `E_RANGE` before the camera is installed.
Incompatible custom perspective lenses raise `E_FORMAT`.

## Frame lifecycle

```js
const scene = await loader.load('level.scene');
// Each frame, after animations and tracking:
scene.userData.updateOgre(deltaSeconds);
scene.userData.updateOgreRenderTextures(renderer, undefined, mainCamera);
renderer.render(scene, mainCamera);

// Explicitly refresh a target, including one with autoUpdate="false":
scene.userData.updateOgreRenderTextures(renderer, 'reflection', mainCamera);
const target = scene.userData.ogreRenderTextures.get('reflection');

// On teardown (does not dispose scene geometry or caller-owned materials):
scene.userData.disposeOgreRenderTextures();
```

Updates render the imported Scene, including any objects subsequently added to it.
If it is nested under an application Scene, unrelated siblings are not captured.
Targets update in XML order. Recursive calls from render callbacks are ignored.
Disposal is idempotent; updates after disposal fail with `E_RUNTIME`.

## Movable reflection planes

[Live plane lookup and units](PLANES.md#live-reflection-and-shadow-equations)
covers source-unit edits, shared detached planes and disposal. The local
constant is converted to output units before applying the world translation.

For a reference with `userData.ogrePlane`, every update reads a fresh copy of
the current coefficients. The world equation follows pinned
[MovablePlane::_getDerivedPlane](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovablePlane.cpp):
rotate the normal by derived orientation, then subtract its dot product with
derived position from the constant. Inherited scale does not transform the
equation. The geometry can still scale independently, as in the source.

CPU assertions qualify a rotated/scaled parent, scale invariance, live normal
and distance edits, source-data preservation and renderer-state restoration.
Malformed records, coercible strings, zero/nonfinite/float32-overflow coefficients
and derived overflow fail with `E_FORMAT` before replacing the reflection-camera
pose. A later valid update can recover. Four WebGL RTT pixels remain red when
parent scale changes, then become green after distance/position edits.

The camera retains raw coefficients as pinned
[Frustum reflection](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreFrustum.cpp)
does in its reflection matrix. Only the independent clipping equation is
normalized. Nonunit axis-aligned view/eye/winding and depth clipping now have
public XML WebGL evidence below. An oblique render callback also qualifies the
derived forward direction. Cloning, wider oblique/orthographic rendered views,
orientation-consumer interactions and broader camera/material/controller combinations still
need separate qualification; these cases do not establish whole-format parity.

### Raw reflection view and shader eye

`src/reflection-matrix.js` prepares the source-faithful raw reflection without
normalizing its input. The pinned
[Math::buildReflectionMatrix and makeViewMatrix](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp)
define `R = I - 2 n n^T`, translation `-2 d n`, and reflected view `V R`.
The helper returns that view, its inverse, clip-to-UV texture projection and a
separate normalized clipping equation, without modifying any input. Singular
views and float32 overflow in each output fail with `E_FORMAT`.

The distinction between camera eye and inverse-view origin is intentional:
[Camera::getDerivedPosition](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp)
uses `R * sourceEye`. For `n=(0,0,2)`, `d=-1` and source eye `(0,0,5)`, this is
`(0,0,-31)`, while the inverse reflected view has origin `(0,0,-1/7)`.
A rigid position/quaternion camera cannot represent both this raw view and eye.

Five math tests qualify exact cross terms, translated and rotated source views,
orthographic texture coordinates, independent outputs, malformed coefficients,
singularity and output-specific overflow. Private detached camera clones now
preserve the raw view through both native update methods. Their world translation
carries the source eye for r160's cameraPosition shader uniform, while the raw
view is stored independently in matrixWorldInverse. The linear world basis now
carries OGRE's separate derived orientation: rotate source world forward toward
its raw reflected direction, using source world up for the antiparallel fallback,
then compose with the source orientation. Thus getWorldDirection, world quaternion
and billboard basis no longer accidentally expose the inverse-view basis. These
matrices deliberately are not mutual inverses. CPU tests distinguish oblique
forward from inverse-view forward, preserve source roll through a half-turn,
refresh a changed plane and inherit roll through a rotated/nonuniform-scale parent.
CPU tests cover perspective/orthographic camera updates, projection/layer/clip
copying, borrowed/attached-target rejection, explicit raw renderPlane binding,
singularity rollback and renderer-hook restoration after success or failure.

During reflection draws, the loader reverses the renderer's material winding
argument, including when the model determinant already reverses it, as pinned
[SceneManager::_renderScene](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp)
does for every reflected camera. A shared renderer scope wraps renderBufferDirect
and selects inversion from its actual camera, not from the surrounding callback.
Ordinary nested cameras retain normal winding; nested reflected cameras invert
once. Reference counts preserve an outer registration when the same reflected
camera re-enters. Material state is restored after every buffer draw, and the
original material/buffer methods return after the outermost scope, including on
exceptions. Method receivers, arguments and return values survive unchanged.
No borrowed materials are edited. Application shadow update flags are saved
and restored. When the XML selects texture shadows, each RTT view prepares its
own maps and uses the actual light camera for winding. The reflection flag
applies to the viewport camera only. Missing r160 material/buffer hooks fail
with E_RUNTIME. [Per-view texture shadows](SHADOWS.md#texture-shadows-in-xml-render-textures)

Five winding tests qualify ordinary/reflected nesting, same-camera re-entry,
nested buffer callbacks, argument forwarding, failures and hook restoration.
Two additional public XML WebGL pixels come from an oblique reflection's scene
callback: an ordinary FrontSide plane remains red in its separate framebuffer,
and a second reflection controller's BackSide receiver remains red rather than
being double-inverted. The outer oblique receiver remains green after both.
The callback restores its own ordinary framebuffer; reflected controllers
restore their own framebuffer and clipping state. Global logical viewport and
scissor settings are restored *before* binding the previous framebuffer, so
r160 selects that target's viewport/scissor instead of leaking the canvas size
into an outer RTT. CPU success/failure assertions distinguish 640x480 global
settings from an 8x8 target's effective viewport/scissor.

Physical raster state is also captured directly from WebGL before each RTT
update: viewport, scissor box and scissor enable. This costs three synchronous
parameter reads per target. During rebinding, short-lived r160 raster hooks copy
the captured physical vectors into the renderer's current caches before invoking
the original state methods. Logical settings and native caches stay distinct,
including pixel-ratio conversion and manual overrides made after target binding.
Borrowed targets' viewport/scissor properties are never edited. All raster hooks
are restored even if binding throws. Missing hooks, unavailable context or invalid
parameter samples fail with E_RUNTIME before RTT render-state mutations; a later
valid capture can recover. Context loss during binding can prevent GPU state
restoration even though method hooks are restored, and is not a successful render.

Four raster unit tests qualify independent snapshots, current-cache updates,
zero dimensions/negative origins, target/face/mip forwarding, unchanged borrowed
target defaults, binding failures and invalid/context-loss samples. An XML runtime
RTT integration test verifies unavailable-state rejection and later recovery.
Real WebGL success/failure cases set pixel ratio 2 and manually override a 64x64
target: logical viewport [4,5,20,18] restores current/physical [8,10,40,36], and
logical scissor [5,6,4,3] restores physical [10,12,8,6] with test enabled. Target
defaults remain [0,0,64,64], test disabled. Blue-inside/black-outside clear pixels
prove the physical mask after both paths, not merely metadata restoration.

Public XML WebGL pixels use a nonunit Z plane, a BackSide shader receiver and a
closer FrontSide distractor. For n=2 and source eye z=5, the shader receives z=-35;
the receiver at z=2 has raw view z=-19. Reducing far to 10 clips it, and changing
the live normal to n=1 restores view z=-7 / shader eye z=-5. Centre pixels are
green, black, red; left-hand pixels are blue, black, blue, proving lateral
orientation is retained instead of reconstructing a rigid lookAt view. Existing
unit-normal reflection and projective-texture fixtures also remain passing.
An additional oblique XML fixture centres a receiver at (4,0,-2), raw view
(0,0,-11). A render callback passes getWorldDirection to its actual shader:
derived forward (2,0,1)/sqrt(5) produces green, whereas the former inverse-view
basis (2,0,-1)/sqrt(5) would produce red. This qualifies that view/consumer case,
not all billboard, shadow or controller interactions. The nested object/material
clipping cases below now have separate evidence. Wider oblique/orthographic views,
local clipping union/intersection, transmission/multisample interactions and
broader orientation/shadow/material/controller cases remain qualification gates.

Imported camera reflections now read raw source orientation as normalized
parent-node quaternion times camera-local quaternion, without decomposing the
inverse-view matrix. Reflection arc multiplication retains camera magnitude,
matching pinned Camera::isViewOutOfDate. Exactly vertical source cameras therefore
keep nonunit quaternions. Two CPU tests cover signs/projections, parent rotation
and nonuniform scale, independent results, input preservation and update hooks.
Native application cameras retain native decomposition and the existing normalized
reflection carrier, including sheared-parent decomposition results.

An X mirror leaves vertical camera forward unchanged: the reflected carrier
retains quaternion length squared 0.5 and its Y diagonal coefficient 0.5.
Eight public XML WebGL shader pixels distinguish carrier magnitude, diagonal,
determinant and invertible view for both signs/projections and X/Z mirrors,
using a retained-side receiver at source view depth 4. A Z mirror
instead produces quaternion `(sqrt(1/2),0,0,0)` and a singular orientation/eye
carrier, despite an invertible reflected view. CPU assertions and the Z-mirror
pixels qualify that separation during real shader rendering. Native update hooks
retain the singular carrier; rebinding the same private camera to an X mirror
recovers a nonsingular carrier. A public runtime test throws during singular
rendering, verifies renderer method/raster/clipping/visibility restoration and
unchanged source quaternion, then retries and switches the live plane successfully.
Other singular-carrier materials/consumers, nested reflection sources and further
animated/billboard/shadow/controller combinations remain open.

### Clipping after object and material callbacks

Pinned [r160 WebGLRenderer renderScene](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js)
projects global world planes once per scene-camera render through
[WebGLClipping.setGlobalState](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLClipping.js).
An object or material callback which renders another camera can leave that
shared projection belonging to the nested view, even after public clipping state
and framebuffer selection are restored. The pre-fix public XML fixture produced
a black outer receiver where the world plane required green.

`camera-clipping.js` wraps synchronous RTT render work, snapshots each render's
world planes/local-clipping policy and marks the parent dirty after a nested
return. Before its next buffer draw, an empty background-free native render
rebuilds global clipping for that draw camera, including global plane counts.
No dependency code or material properties are patched. Automatic clear, shadow
updates and statistics reset are suspended for this refresh; flags, plane-array
identity and render counters are restored afterward, including refresh failures.
Ordinary uninterrupted draws perform no refresh. Nested returns cause native
render setup overhead; an empty refresh can also perform native target resolve/
mipmap maintenance, although it adds no geometry, clear or shadow draws.

Six unit tests qualify no-refresh/direct-buffer paths, arguments/return values,
camera projection, zero/nonzero plane-count and local-policy changes, shared
clients, caught nested failures, refresh-error restoration and invalid state.
Eight public XML WebGL pixels cover object and material callbacks, each with
either inherited or temporarily empty nested global planes. The outer receiver
at (4,0,-2) stays green and the nested ordinary receiver stays red. A closer
red distractor at (-2,0,1), raw view (0,0,-2), is outside x+z>=0 and draws last;
it remains clipped, independently proving that restoring plane counts matters.

Nested callers still restore their public framebuffer/clipping state. Render
entry snapshots do not define intentional mid-render policy edits, and calls
through previously saved native render functions bypass the tracking wrapper.
Async callbacks, nested shader-build callbacks, broader local clipping,
transmission/multisample cases and recovery of r160's private render-list stacks
after arbitrary draw exceptions remain unqualified. Hook/public-state restoration
is not a claim that GPU context loss or every native exception permits recovery.

## Synchronous native render errors

Dispatched scenes (`renderOgreScene`), XML RTT captures and private scalar-depth
publication use the same scoped native callback/draw recovery. In the pinned
[Three.js r160 renderer](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js),
Scene.onBeforeRender runs before render-state/list stacks are pushed, whereas
object/material draw hooks and Scene.onAfterRender run before those stacks pop.
The latter path has no enclosing native finally. The locally authored wrapper
does not modify Three.js: it holds an intercepted error, suppresses later before
hooks/clears/buffer draws in that render and permits native cleanup to finish,
then throws the original value. Object/Scene/shadow after hooks still run for
paired cleanup; later failures do not replace the first one. Scene-before errors
propagate immediately without rendering. Shader compiler errors are caught at the
buffer draw boundary, not inside the compiler, so incomplete compilation stops.

Each nested render has its own failure slot. Catching a nested failure permits
the parent to continue; an uncaught failure reaches the parent's guarded callback
and its cleanup completes too. Exact original hook descriptors, including
inherited hooks and configurable accessors, return on scope exit unless the
application replaced them. Replaced draw-time material slots are rediscovered.
Nested use of a second renderer on the same graph keeps independent error slots;
temporary callbacks dispatch to the application hook, not another renderer's scope.
Shadow-map and per-light manual-update flags are dirtied following failure.

Targeted CPU diagnostics verify paired cleanup, primary identity, accessor
restoration without invoking setters, foreign replacements and unwritable-hook
rejection before native stack entry. Chromium diagnostics cover Scene/object/
material before/after hooks, compiler callbacks, both shadow hooks, buffer draws,
clear, nested caught failures and retries. Subsequent top-level renders use list
depth zero, nested draws use depth one, hooks/methods return and GL reports zero.
Existing four perspective/orthographic axial/oblique XML multipass mirror checks
remain controls. These are development diagnostics, not the deferred test suite
or a complete release/device qualification.

Pixels already drawn, counters, uploads and arbitrary application callback side
effects are not undone. Errors in native collection/sorting/target resolution or
cleanup remain outside these interceptable boundaries, as do asynchronous hooks,
context loss and calls through saved native methods. Direct application calls to
renderer.render outside the loader's scoped dispatcher are not protected. Private
stack recovery after **arbitrary** native exceptions remains a V2 release gate.

## Device restoration

Each updated XML target preserves the caller's physical colour and depth
write masks, front and back stencil state, clear values, blending and
raster settings. This applies to the whole update, including nested
shadow rendering and private format conversions. After a lost context,
refresh automatic and manual targets before sampling. The loader also
checks obsolete volume depth buffers during resize or unload.
[Context recovery and application ownership](RESOURCE-LIFECYCLE.md#restored-webgl-contexts)

## XML settings

The [published OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
recognizes `renderTexture` attributes `name`, `width`, `height`, `pixelFormat`,
`textureType`, `camera`, `scheme`, `clearEveryFrame`, `autoUpdate`,
`hideRenderObject` and `renderObjectName`. The loader also accepts `depth` as
an explicit volume-texture extension. Its recognized children are
`backgroundColor` and `colourBackground` (`r`, `g`, `b`, `a`),
`renderPlane` (`x`, `y`, `z`, `d` or `w`),
`materials/material` (`name`, `technique`, `pass`, `textureUnit`),
`hiddenObjects/hiddenObject` (`name`) and
`exclusiveObjects/exclusiveObject` (`name`). Unknown names at every level
produce an `E_UNSUPPORTED` diagnostic or fail in strict mode; unknown children
are not executed as targets or object references. The positive full-field
fixture and 16 typo variants exercise this policy.

The SDK scene examples use `renderPlane/@w` for the fourth coefficient.
The loader also accepts `d` from the public reader. When both appear, both must
be valid finite Float32-compatible values and `d` takes precedence.
When a target repeats a background or plane element, the final element
wins. Repeating `materials`, `hiddenObjects` or `exclusiveObjects` replaces
the entire earlier list; a final empty list clears it. This follows the
reader's XML-order assignment and is covered by state tests plus a blue
WebGL pixel from a red-then-blue background pair. Missing RGB channels in
these background colours, and in `<environment>`'s ambient/background colours,
default to zero as in OgreMax `LoadColor`.

```xml
<renderTextures>
  <renderTexture name="reflection" camera="view" width="512" height="512"
                 textureType="2d" pixelFormat="PF_A8R8G8B8"
                 renderObjectName="mirror" hideRenderObject="true"
                 clearEveryFrame="true" autoUpdate="true">
    <backgroundColor r="0" g="0" b="0" a="1"/>
    <renderPlane x="0" y="1" z="0" d="0"/>
    <materials><material name="MirrorMaterial" technique="0" pass="0" textureUnit="0"/></materials>
    <hiddenObjects><hiddenObject name="omitFromReflection"/></hiddenObjects>
    <exclusiveObjects><exclusiveObject name="reflectionOnly"/></exclusiveObjects>
  </renderTexture>
</renderTextures>
```

- `1d` uses a height-one target; `2d` uses a WebGLRenderTarget.
- `cubic` uses a square WebGLCubeRenderTarget with six camera views. Its position
  follows `renderObjectName`, then the source camera, or the scene origin.
  The face cameras use the current reference camera's clip interval, including
  infinite perspective far clipping. An orthographic near plane of zero uses
  the smaller of 0.1 and half the far distance on perspective cube faces.
- `3d` uses a WebGL3DRenderTarget. OgreMax's reader does not declare depth; the
  default is one layer. The optional `depth` extension renders every specified layer.
- `PF_DEPTH` on a `1d` or `2d` target exposes a genuine Three.js `DepthTexture`
  through named texture resolution and XML material bindings; the ordinary colour
  attachment remains private to the render target. For cube/3D targets, the native
  conversion described above publishes captured depth into device-selected
  RGBA storage. [Depth formats and precision](PIXEL-FORMATS.md#depth-storage-and-publication)
  Depth sampling yields the depth component in the red channel. A near/far moving
  XML plane has a WebGL pixel regression for this path.
- Positive integer dimensions are required. GPU size/format availability still
  depends on the application renderer and device. Volume textures require WebGL2.
- Floating output replacements retain the named Three.js texture and select
  their allocation per renderer. The declaration remains on the texture
  fields. Raw pixel reads use the active renderer's allocated GL format and
  type. [Floating storage details](PIXEL-FORMATS.md#floating-storage-and-publication)
- The [pixel-format table](PIXEL-FORMATS.md) lists the allocation and sampled
  representation for each family, including packed colour, normalized shorts,
  unsigned integer programs, floating formats and depth.
- An explicit camera name resolves a unique perspective or orthographic camera.
  For targets without an XML camera, the optional third update argument supplies
  the current view. With neither, a non-cube target may use the unique imported
  view (or the unique native view when there are no imported cameras). If no
  unique view is available, automatic updates wait and a named update raises
  `E_RUNTIME`. Cubemaps can render without a view.
- `renderObjectName` on a 2D target enables reflection. A movable plane's
  equation follows its world transform and takes precedence over explicit
  coefficients. Without a movable plane, the first 2D target with that name
  supplies the detached scene-space equation, even with `autoUpdate="false"`.
  Subsequent targets reuse it and may omit `renderPlane`. The equation follows
  the scene's optional axis and unit conversion. The first detached use
  requires a valid nonzero equation and each target owns its camera projection.
  [OgreMax reflection setup](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1718-L1767)
- In scoped mode, `hiddenObjects` are hidden only during that target's render. `exclusiveObjects`
  are hidden in normal rendering and shown for their specified target.
- Without `<backgroundColor>`, the target snapshots `<environment>`'s
  `<colourBackground>` (including alpha) when loaded, or opaque black if absent.
  DotScene takes the first such colour, matching its scene background.
  It does not inherit a later `scene.background` change or the renderer's clear
  colour. An explicit target `<backgroundColor>` overrides the snapshot.
- Empty `textureType` selects 2D. Empty or absent `pixelFormat` selects
  A8R8G8B8 unless the [source window rule](PIXEL-FORMATS.md#source-render-windows)
  selects A4R4G4B4.
- Colour clears use linear XML RGB and separate alpha after each framebuffer
  bind. A normalized attachment clamps its channels. Float attachments retain
  values outside [0,1] within their storage precision. RGB does not use the
  canvas presentation colour space or premultiplication. Unsigned captures
  retain their native integer clear. [OGRE GL3+ clear](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusRenderSystem.cpp#L1144)
- The framebuffer, face/mip selection, viewport, scissor, clear colour, background,
  clipping planes, XR setting, shadow auto/forced update and material
  selections are restored even on render failure. Object visibility follows
  the [selected policy](#source-visibility-policies).

## Material programs and schemes

Bindings clone the actual material variants, preserving per-billboard colour,
fog/sky hooks and original resource identity. Caller-owned materials are not changed.
Native material texture-unit indices are recorded during script conversion.
For supplied native materials without that list, unit zero selects `map` for 2D
targets and `envMap` for cubemaps. A cubemap bound to a native diffuse texture
slot activates environmental reflection using `envMap` and preserves any
separate base map. The default script converter provides a sampler3D for
[volume textures](#mesh-uvw-and-volume-textures). Application materials
can supply a program slot with a sampler3D.
For an unsigned integer target, provide a program slot with the corresponding
unsigned sampler type.
Named bindings also apply to extra passes installed after scene assembly
or regenerated for batched drawables.

The OgreMax reader requests zero extra mip levels. Material scripts using a
named render texture retain the minification and magnification filters within
that level. The loader suppresses mip filtering when the capture has no mip
chain. Integer and depth samplers keep nearest filtering. A mipmapped sampler
on an incomplete image can return opaque black even when direct framebuffer
reads show the expected colour and alpha.
[OgreMax target creation](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1645-L1656)

An adapter for an external GPU program may supply these runtime fields:

```js
material.userData.ogreTextureSlots = ['uniform:volumeTexture'];
material.userData.ogreTechniques = [material, anotherTechnique];
material.userData.passes = [secondPass]; // pass zero is the material itself
material.userData.ogreSchemes = { Reflection: reflectionMaterial };
```

`uniform:name` selects `ShaderMaterial.uniforms[name]`, allowing samplerCube and
sampler3D programs. For reflected bindings, the loader also supplies the live
`ogreProjection` matrix uniform, mapping world coordinates to projected texture
coordinates. The external program must perform projective sampling with this
uniform. Native 2D materials receive the corresponding shader hook automatically.
Each native fragment texture slot gets its own projection. Two projected
textures can occupy different slots of one material pass. If a later binding
selects the same slot, its image and matrix take precedence. Projection follows
the rendered positions after morph, skin, batch and instance transforms.
Normal and bump sampling also uses projected coordinates for shader derivatives.
Adapted programs can handle vertex-stage or custom sampling through explicit
uniform bindings. [OGRE projective texture units](https://ogrecave.github.io/ogre/api/14/class_ogre_1_1_texture_unit_state.html)
The selected sampler record is replaced without changing the source uniform record.
Other program uniform records stay shared with derived materials so application
animation updates remain live.
For several projected samplers in an adapted program, declare a uniform record
named `ogreProjection_<sampler>` for each matrix the shader uses. A binding to
`uniform:reflectionTexture` fills `ogreProjection_reflectionTexture` when declared.
The existing `ogreProjection` uniform carries the last projected binding.

### Indexed program samplers

A program adapter can map two XML texture units in one pass to two elements
of the same GLSL sampler array. For example, the following configuration
expects `uniform sampler2D views[2]` in the shader.

```js
material.uniforms.views = { value: [null, null] };
material.userData.ogreTextureSlots = ['uniform:views[0]', 'uniform:views[1]'];
loader.materials.set('monitor', material);
```

```xml
<renderTextures>
  <renderTexture name="leftView" camera="leftEye">
    <materials><material name="monitor" textureUnit="0"/></materials>
    <hiddenObjects><hiddenObject name="screen"/></hiddenObjects>
  </renderTexture>
  <renderTexture name="rightView" camera="rightEye">
    <materials><material name="monitor" textureUnit="1"/></materials>
    <hiddenObjects><hiddenObject name="screen"/></hiddenObjects>
  </renderTexture>
</renderTextures>
```

The example assumes two named cameras and a movable named `screen` using
`monitor`. Hiding the screen during capture prevents it from reading the image
being drawn. Each assignment copies the selected array and preserves its other
entries. The adapter owns the array's initial length. Invalid slots, missing
uniforms and out-of-range indices raise `E_RANGE` during binding. For projected
views, an optional `ogreProjection_views` record accepts a parallel array of
Matrix4 values. Each projected unit receives its own live matrix.

During `renderOgreScene` and XML viewport draws, the loader checks active
top-level shader uniforms against the selected program before texture upload.
Three.js r160 obtains their types and array sizes through
[getActiveUniform](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getActiveUniform).
XML 1D and 2D use sampler2D, cubes use samplerCube and volumes use sampler3D.
Unsigned images need the corresponding usampler type. Fill every active array
element. An incompatible type, missing active image in a partially bound array
or direct read from the current XML attachment raises `E_ADAPTER`. An earlier
clear or draw may already have occurred. A separate converted capture can
legitimately read the previous public image. Unused uniforms are ignored.

These checks apply to XML publications in managed ShaderMaterial draws,
including RawShaderMaterial. They do not inspect arbitrary textures supplied
by the application, nested GLSL structs or direct calls to renderer.render.

### OgreMax SDK scene verification

The original Mirror and DynamicEnvironmentMap scenes bind the second texture
unit of a material and spell the fourth plane coefficient `w`. Mirror leaves
its render-texture camera unspecified. The original XML loads with strict mode
enabled. The local browser exercise supplies replacement mesh XML and
preregistered Three.js materials for the companion non-XML assets. Mirror produced 95,058
green capture pixels and 482 matching projected blend pixels. The cubemap
matched six different face colours, and a native material read its +Z reflection
while retaining the base map. The original TextureShadows scene also passed
strict assembly with adapted assets. Its shadow pixels were outside this check.
[Mirror XML](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Media/scenes/Mirror/scene.scene)
[DynamicEnvironmentMap XML](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Media/scenes/DynamicEnvironmentMap/scene.scene)
[TextureShadows XML](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Media/scenes/TextureShadows/scene.scene)
[2011 viewport and reflective texture setup](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)

The development run passed 54 assertions. It also checked malformed and
overflowing plane coefficients, named updates without a view, a scene with
multiple cameras, view-type errors, detached axis/unit-converted reflections,
perspective infinite clipping, an orthographic clip interval starting at zero,
later material passes and independently loaded nested LOD materials. Out-of-range
cube clip distances and integer textures bound to floating native samplers
are rejected. Chromium reported zero WebGL errors.

### Material technique selection

The native converter now retains every technique and pass in source index order,
including named `scheme` and `lod_index`. Default/highest-detail selection chooses
the ordinary surface independently of technique index zero. XML material bindings
resolve their actual declared technique/pass/unit indices. Native libraries use a
private weak registry, not cyclic material.userData pointers; loader variants
retain access through original resource identity. `getOgreMaterialTechnique`
provides explicit public index lookup. Adapter libraries above remain accepted.

`scheme` stages the selected technique's complete pass stream for the target,
including a different pass count and grouped geometry slots. An omitted or
empty scheme selects `Default`, including adapters with a `Default` mapping.
If the ordinary pass stream already matches that implicit selection, it is
used directly. Native selection
uses the lowest declared LOD index in the requested scheme, first declaration
for ties, then Default/first-scheme fallback. Adapter mappings keep their original
ordinary-material fallback. Temporary pass shells share geometry, skin/morph and
instance buffers, use identity child transforms and preserve render hooks; omitted
slot layers are invisible without renumbering groups. Original materials/pass
visibility return and generated shells detach even after preparation/render errors.
RTT texture bindings are applied to techniques that were not initially active.
Technique/pass/sampler indices are validated.
The XML controls these selections; an adapter only provides the non-XML program.

This follow-up is development-only: tests/coverage are deferred at the user's
request. The older qualification below does not establish correctness of the new
technique/scheme/pass/resource paths. Device capability rules, dynamic material
LOD, arbitrary GPU programs, illumination ordering and integration of alternative
techniques with all OGRE-lighting/shadow/custom-parameter variants remain open.
Owned alternative techniques/passes register for rollback; complete caller-owned
libraries remain borrowed, including shared/cyclic adapted libraries.

The runtime follow-up now prepares scheme surfaces with the graph's effective
OGRE/native spot/rectangular lighting, source fog and explicit custom-parameter
uniform mappings. Private transform lineage survives loader variants and prevents
double composition for the same graph. A material-only traversal facade sees the
real lights without detaching them or replacing the main scene lighting restorer.
Lighting/fog variants and scoped callbacks are released after the target render.
Shadow receipt/casting flags, depth/distance materials, private ownership records
and receiver overlay attachments are snapshotted around the target's pass stream.
New scoped shadow variants leave their caches and allocation ledger on exit;
pre-existing variants survive. All cleanup stages are attempted and framebuffer
restoration runs even if a disposal callback throws. This does not restore
arbitrary application effects. XML texture shadows scope the light controllers
and their GPU maps to the viewport, including updates without a material scheme.
Stencil targets continue through their own complete-frame controller.
[Per-view texture shadows](SHADOWS.md#texture-shadows-in-xml-render-textures)
Primary references: [OGRE material scripts](https://github.com/OGRECave/ogre/blob/master/Docs/src/material-scripts.md)
and [published OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx).

## Qualification

Development verification on 2026-12-12 used 264 CPU cases for sync and async
loading, optional coordinate conversion, manual updates, independent scenes and
malformed equations. Another 96 combinations checked sampler settings across
four target types, four storage families and six filtering policies.
Chromium WebGL1/WebGL2 and Firefox WebGL2 each matched
52 reflection-plane samples and 24 material-scheme samples. Further colour
probes distinguish independent native and adapted sampler matrices and moved
ordinary and instanced geometry. WebGL2 also verifies Three.js batched geometry.
Each context also passed 24 full-frame cutout checks with alpha bytes 0, 128,
129 and 255 against a strict greater-than-128 threshold. Both ordinary UV and
projected samples used the same named 33 × 33 capture. The checks followed
the image through the material script and the main scene with shadows off,
additive stencil and modulative stencil. All three contexts reported zero GL
errors.

Unit tests cover target types, format selection, invalid dimensions and references,
manual/automatic updates, recursion, failure restoration, material arrays/variants,
program uniforms, schemes, reflection math and disposal. Real Chromium/WebGL tests
read back a reflected red object while excluding geometry behind the mirror, then
verify its projected image on the mirror and all six blue cubemap faces. They
also verify black and XML-environment defaults against conflicting live renderer
and Scene colours. Four converted colour formats (`PF_A4L4`, `PF_L16`,
`PF_SHORT_RGB`, `PF_A2R10G10B10`) have real WebGL clear-colour pixels and a
zero-GL-error check. Both packed unsigned names also have direct GL reference
comparisons and linked-program checks on Chromium and Firefox.
[Device format evidence](PIXEL-FORMATS.md#integer-gpu-programs)

## Later reader background alias

An OgreMax renderTexture accepts both `backgroundColor` and `colourBackground`.
The last matching direct child supplies the clear colour and alpha. The two
spellings share validation in strict mode, including malformed overwritten
declarations. The 23-check LOD/window development recipe compares the blue
half-alpha background to an independent native Three.js target clear.
[2011 scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)


## Named cube cameras and application views

The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1681-L1824)
asks the application for a camera before resolving the XML name. Each cubic
target then creates six detached perspective views. Subsequent targets can
use them in the same or a following renderTextures block.

```xml
<scene>
  <camera name="view"/>
  <renderTextures>
    <renderTexture name="probe" textureType="cubic" camera="view"/>
    <renderTexture name="front" camera="view_CubeFaceCamera4"/>
  </renderTextures>
</scene>
```

| Suffix | Forward | Up |
| --- | --- | --- |
| 0 | +X | +Y |
| 1 | -X | +Y |
| 2 | +Y | +Z |
| 3 | -Y | -Z |
| 4 | -Z | +Y |
| 5 | +Z | +Y |

These are the source axes before coordinate conversion. The loader uses
unit quarter turns, a 90 degree vertical field of view and aspect 1.
The [Three.js storage cameras](https://github.com/mrdoob/three.js/blob/r160/src/cameras/CubeCamera.js)
retain WebGL's image orientation and +Z then -Z storage order.
The eye follows the render object, then the selected camera, then the
source origin. A selected camera contributes clipping distances and
position only. Orthographic far zero transfers as infinite perspective
depth. A zero orthographic near becomes the lesser of 0.1 and half the far
distance. Invalid Float32 intervals fail before clearing selected targets.

```js
loader.renderTextureCamera = ({ name, getCamera }) => {
  if (name === 'probe') return applicationCamera;
  if (name === 'front') return getCamera(applicationCamera.name + '_CubeFaceCamera4');
};
```

Give applicationCamera a unique name. The optional synchronous callback
receives a frozen request at bind time and may return a borrowed perspective
or orthographic camera. Null and undefined delegate to normal resolution.
An invalid selection, promise or thrown exception fails with E_ADAPTER.
The callback is captured at operation start. Its camera remains live.

Without a camera, generated names start at CubeFaceCamera0_0 through
CubeFaceCamera5_5. The counter advances per anonymous face and resets per
scene for deterministic independent loads. A supplied unnamed camera uses
the prefix _CubeFaceCamera. Reusing the same camera for multiple cubes keeps
both targets renderable. Lookup of a duplicate face name fails with E_FORMAT.
Dependencies refresh in order even when the owning cube has autoUpdate
disabled. Refreshing a camera alone leaves its target pixels untouched.
Passing an anonymous cube its own generated camera as a fallback creates a
cycle and fails before drawing.

Development verification on 2026-12-12 used temporary Node probes for
three up axes, scale, name collisions, malformed references, numeric limits,
callback failures and configuration snapshots. Chromium and Firefox each
passed 469 assertions per WebGL version (1 and 2). The runs checked centre
and upper markers, native face order, moving eyes, chained targets, camera
overrides, infinite depth, retry and disposal in both parsing modes.

## Ordered texture units

The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1743-L1761)
selects a technique, pass and texture unit by zero-based index. Its
[cube path](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1834-L1848)
selects reflection coordinates. The default `ogre` profile preserves that
ordering when a pass combines images. A material script loaded with the
scene can leave the filename out of a unit assigned by the XML.

```xml
<renderTextures>
  <renderTexture name="base" camera="view">
    <materials><material name="Panel" textureUnit="0"/></materials>
    <hiddenObjects><hiddenObject name="screen"/></hiddenObjects>
  </renderTexture>
  <renderTexture name="detail" camera="view">
    <materials><material name="Panel" textureUnit="1"/></materials>
    <hiddenObjects><hiddenObject name="screen"/></hiddenObjects>
  </renderTexture>
</renderTextures>
```

For a scene with camera `view` and plane `screen`, this pass adds the
second capture to the first while keeping the first capture's alpha.

```text
material Panel {
  technique {
    pass {
      lighting off
      texture_unit {}
      texture_unit {
        colour_op_ex add src_texture src_current
        alpha_op_ex source2 src_texture src_current
      }
    }
  }
}
```

The [OGRE material script reference](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html)
and OGRE 1.8.1 TextureUnitState, ScriptTranslator and ShaderFFPTexturing
supply the operation names, defaults and argument order. Both channels
default to modulation. The four short colour operations are `replace`,
`modulate`, `add` and `alpha_blend`. The extended colour and alpha forms
take two sources, an optional manual blend weight and any manual operands
in source order. Each manual RGB operand needs three numbers and each
manual alpha needs one. Sources are `src_texture`, `src_current`,
`src_diffuse`, `src_specular` and `src_manual`. The current value comes
from the preceding unit. The first unit starts with the diffuse contribution.
Phong specular is added after the stack. Alpha rejection uses the combined
alpha, including for depth and distance casters.

The loader records the slot names in `material.userData.ogreTextureSlots`.
Layered mesh passes use `map` followed by `ogreLayer1`, `ogreLayer2` and so on.
A 2D layer samples its UV channel or its own projection. Cube layers use the
reflected view direction. Reusing a named target preserves
[independent sampling](#independent-sampling-of-a-shared-capture),
including each unit's channel and transform.
Keep capture consumers out of their own view. Integer inputs require compatible
adapter programs. A device must have enough samplers and varyings for the pass.
Explicit `colour_op_multipass_fallback` factors are validated and recorded
in `userData.ogreMultipassFallback`. Diagnostic `I_MULTIPASS_FALLBACK` means
the loader uses a single program and cannot automatically split a pass for
hardware with too few units. The StarMade profile retains its own map rules.

## Mesh UVW and volume textures

In the default `ogre` profile, `tex_coord_set` selects a zero-based UV set on
the mesh. A set can span one to four components. WebGL fills absent V and W
with zero. The fourth component remains available to custom programs. A
volume sample reads U, V and W, with W selecting the normalized depth
coordinate. For two slices, 0.25 and 0.75 address their centres.

For example, declare `texture_coords="1" texture_coord_dimensions_0="float3"`
on a mesh vertex buffer and include `<texcoord u=".5" v=".5" w=".75"/>`
on each vertex. The following scene fragment supplies the second unit of
the Panel script above. A script with no `tex_coord_set` selects set zero.

```xml
<renderTexture name="detail" textureType="3d" camera="view"
               width="64" height="64" depth="2">
  <materials><material name="Panel" textureUnit="1"/></materials>
  <hiddenObjects><hiddenObject name="screen"/></hiddenObjects>
</renderTexture>
```

The loader's optional `depth` extension specifies the number of slices.
OgreMax's original reader supplies no slice count. The loader renders the
same camera into every slice, so identical scene content can give identical
samples. A caller can populate different slices of a manual target via
`renderer.setRenderTarget(target, slice)`. The capture must be complete before
a consumer draws. WebGL1 rejects volume updates and volume sampling with
`E_UNSUPPORTED`. A missing volume UV set produces `E_FORMAT` at draw time.
A private, non-enumerable alias on the geometry attributes exposes the live
buffer to a vec3 input without allocating another vertex stream. Attribute
replacement remains visible, including after a failed draw.

The [OGRE material script reference](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html)
defines coordinate selection and texture addressing. OGRE 1.8.1
`OgreShaderFFPTexturing.cpp` lines 897–925 select three coordinates for
volume sampling. `TextureUnitState::recalcTextureMatrix` scales around
the centre, translates, then rotates around the centre. These operations
leave W unchanged on a volume. An ordinary image with static script transforms
uses a precomputed Three.js matrix with `matrixAutoUpdate` disabled. For
captures the converted pass owns the transform. XML assignments take
precedence over the filename in the corresponding unit. Address mode W
defaults to U when omitted.

Temporary development checks on 2026-12-12 used Chromium and Firefox.
The 2D checks selected each of eight channels in WebGL1 and WebGL2.
WebGL2 sampled distinct slices using float1–4, half3/4, colour, colour_argb,
colour_abgr, short3 and ubyte4. Two units sampled the same target with
different scroll offsets. A skinned mesh used UV7 to select alpha 127 or
128 against strict threshold 127. Directional, spot and point lights changed
the shadow on both the main view and an XML target under both camera
projections and both shadow storage requests. These probes are separate from
the permanent regression suite.

## Independent sampling of a shared capture

With the default OGRE material profile, several texture units can sample
one XML render target using different address modes, channels, transforms,
point filters and linear filters. The texture object retains its identity.
For example, the following units read a nearest and a linear view of the
same capture and contribute equally to the final RGB value.

```text
texture_unit {
    texture view
    filtering none
    tex_address_mode mirror clamp
}
texture_unit {
    texture view
    filtering bilinear
    tex_address_mode border clamp
    tex_border_colour 0 0 1 1
    colour_op_ex blend_manual src_texture src_current 0.5
}
```

[OGRE material scripts](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html)
define the per-unit addressing and filtering options. For a 1D, 2D or
volume capture, `border` contributes the configured RGB or RGBA colour
outside the addressed axis. The default is opaque black. Omitting alpha
selects one. Linear filtering weights the border separately for each tap.
One address mode applies to all axes. With two modes W inherits U. A 1D
capture samples its sole row at the centre, so V cannot change its border
or filter selection. A projected view divides by the homogeneous coordinate
before evaluating addresses.

When units disagree, the backing 2D or 3D image uses nearest reads and the
shader reconstructs each filtered value from the live texel dimensions.
WebGL1 also uses explicit addressing for repeat and mirror so resizing to
a non-power-of-two target preserves the seam. Mixed point/linear filtering
in this path requires OES_standard_derivatives on WebGL1. Volume targets
require WebGL2. Raw depth uses point sampling. Adapted GPU programs control
their own samplers and see the backing texture settings.

Cube reflections retain native face selection and linear interpolation.
When point and linear consumers share a cube, the point lookup snaps to the
nearest texel of the selected face using the
[Khronos cube orientation table](https://registry.khronos.org/OpenGL/extensions/ARB/ARB_texture_cube_map.txt).
Cube edges follow the device's cube seam rules. Rectangular border colours
apply only to planar and volume coordinates. The conversion targets level
zero as requested by OgreMax. It does not synthesize mip chains or
anisotropic footprints for conflicting unit settings.

Temporary checks on 2026-12-12 compared the shader with independent CPU
interpolation for negative and positive coordinates, different minification
and magnification filters, four address modes and live resizing. Chromium
and Firefox exercised 1D and 2D on both WebGL versions and 3D on WebGL2.
A second comparison sampled a shared cube against two independent native
cubes across six faces, both filter orders and sizes 2, 4 and 7. The
boundary checks exposed and then verified a reversal error at exact texel
edges. Further checks covered projective views and skinned alpha-rejected
shadows from directional, spot and point lights on main and XML views.
