# Stencil shadow development

Animated generated/manual LOD casters now have real point-light qualification:
144 Chromium frames span both techniques, both projections, rest/motion/recovery,
nested views, child draw rejection and combined same-name vertex/skeletal motion.
Independent analytically projected cube shadows and native lighting match within
one channel of quantization, with GL0. This extends prior noncasting frame checks,
but does not qualify all lights/topologies/materials/devices. Exact scope and
source-state semantics are in [LOD.md](LOD.md#shared-animation-states-and-animated-shadow-casters).

Public `prepareOgreStencilShadowVolumes` holds original imported runtime ownership
through distance callbacks and live skin/morph sampling. Active unload rejects;
reuse after operation disposal rejects. Source unload does not release an already
prepared snapshot: callers dispose that independently owned result, idempotently.
CPU checks verify all three behaviors. Internal layer-filtered source facades
retain real descendant traversal for lifecycle ownership, without changing caster
selection. Native clones do not inherit original private operation ownership.

Mesh LOD integration now selects the current camera's levels before caster/queue
planning, avoiding prior-frame visibility plans that suppressed the intended
geometry. Nested scopes also restore native selection and private attachment
filter state. CPU rejection/recovery and Chromium manual/generated both-technique
controls pass; fixtures without casting lights qualify frame/pass selection,
not complete caster/light parity. See [LOD.md](LOD.md#nested-views-and-stencil-preparation).

Status: **volume/counting/modulation and combined additive/modulative frame development,
not complete XML technique support**.
`stenciladditive` and `stencilmodulative` now install real complete-frame routes
from the public scene loader. They require renderOgreScene; ordinary native
rendering rejects instead of silently omitting shadows. Full camera/source/RTT
parity and qualification remain unfinished. No parsing acceptance or green
coverage claim is used in place of actual stencil rendering.

Primary references: pinned [OGRE ShadowCaster.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCaster.cpp)
and [StencilShadowRenderer.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStencilShadowRenderer.cpp).
Queue defaults/order additionally reference pinned
[SceneManager.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp),
and positional distance references
[MovableObject.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp).
Source query/space contracts additionally reference pinned
[DefaultSceneQueries.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDefaultSceneQueries.cpp),
[Entity.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
and [Light.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp).
Infinite endpoints additionally reference pinned
[directional extrusion](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/Main/ShadowExtrudeDirLight.vert)
and [point extrusion](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/Main/ShadowExtrudePointLight.vert).
Fragment depth support references [EXT_frag_depth](https://registry.khronos.org/OpenGL/extensions/EXT/EXT_frag_depth.txt).
Native material/stencil interfaces use Three.js r160. The implementation is local,
not copied upstream source. New tests/coverage are deferred at the user's request.

## Current development API

### XML frame entry and render textures

Call exported `renderOgreScene(renderer, scene, camera, options)` or bound
`scene.userData.renderOgreScene(renderer, camera, options)` for XML stencil scenes.
Private graph identity selects the pipeline; editable userData cannot manufacture
it. Ordinary scenes use native rendering. Both paths apply source rendering-
distance filtering with visibility restoration. RTT updates remain explicit;
this entry does not implicitly schedule them. Source hooks execute inside the
selected frame. Plain native rendering rejects registered stencil scenes before
source hooks. Clone/JSON rebuilding cannot rely on serialized callback metadata.

XML shadows retain dialect block selection and inherited positive farDistance,
converted to output units. Texture map/material/setup and texture-only selfShadow
settings have no stencil effect. Perspective views default to source infinite
far projection and homogeneous closure. Orthographic views retain their clip
projection and finite extrusion. Positive
farDistance gates casters by source squared eye distance minus squared base Mesh
radius, with zero unlimited. Shared entity/full-detail/attachment query boxes,
origin-centred spheres and external frustum/light wedges retain useful off-view
casters. Finite extrusion uses object-space normalization and source positional
scale inflation. Plugin traversal/skeleton bounds/native batch-region parity
remain separate qualifications. Explicit frame settings may override it. Failed block folding
restores registration, public entry and original scene guard/hook state.

RTTs use the same frame entry and allocate stencil when the effective technique
requires it. PF_DEPTH 1D/2D then uses packed DepthStencilFormat/UnsignedInt248Type;
the named sampler remains its depth texture. Both stencil techniques draw
directly into the selected XML attachment. Additive passes use that attachment's
precision and blending, preserving earlier colour and depth when
`clearEveryFrame=false`. PF_DEPTH is written by the original geometry draws,
including the private capture used for cube/volume depth publication. The
standalone additive frame API still offers its HDR composite and optional
single-sample WebGL2 packed-depth blit. A retained native volume uses independent
per-context depth/stencil renderbuffers for its layers and restores the r160
renderbuffer after each draw. Resources release on volume resize or disposal.
[OgreMax viewport reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
[Three.js r160 framebuffer binding](https://raw.githubusercontent.com/mrdoob/three.js/r160/src/renderers/WebGLRenderer.js)

Adapted GLSL3 materials can write unsigned colour while stencil counts and
depth-only passes mutate their own attachments. Modulative stencil uses an
unsigned shader for the two packed XML formats. A nearest WebGL2 blit copies
colour into a private unsigned texture, and the shader samples the matching
window pixel with `texelFetch`. The stencil test, viewport and scissor affect
the destination write. The snapshot copies only colour. RGB multiplies and
rounds to the nearest integer, ties to even, while alpha and depth are
preserved. When `EXT_float_blend` is unavailable, the Float32 path snapshots
the current colour image. WebGL2 preserves its channel layout with a colour
blit. WebGL1 copies a complete RGBA32F 2D image or cube face and samples the
matching texel through nearest filtering. Other Float32 colour draws that use
native blending require the extension.
[WebGL2 output validation](https://registry.khronos.org/webgl/specs/latest/2.0/#DRAW_BUFFERS)
[WebGL Float32 blending](https://registry.khronos.org/webgl/extensions/EXT_float_blend/)
[Float32 verification by target type](PIXEL-FORMATS.md#float32-stencil-modulation)

Chromium/SwiftShader and Firefox/Mesa each verify colour and depth samples in
all four viewport types, clear/retain behavior, actual directional cast shadows,
unsigned adapted writes, restoration after rejection, arithmetic in compact
and floating colour targets, and per-layer depth in two independent contexts.
The empty-count mask primitive still honours existing stencil when requested.
These are development probes. Wider material-program and hardware combinations
and the formal release coverage remain open.

Reflected RTT work wraps the complete frame with camera-specific winding.
Receiving surfaces retain global/local clipping; closed counting shells suspend
it rather than opening their caps with fragment discards. Global planes select
z-fail conservatively and explicit z-pass rejects. The screen multiplier uses
an independent neutral camera, so reflection cannot cull its triangle. Public
planes/local policy restore and tracked parent draws refresh their camera cache.
Independent same-graph outputs now use source isolation described below, while
active output/depth feedback rejects. General custom caster topology, complete nested parity,
orthographic infinity, source caster/material/sorting
parity and broader device output remain open.

### Perspective viewport far override

The OGRE scene manager replaces a perspective stencil camera's finite far
plane with its far-zero projection. XML stencil frames now apply that rule
including ordinary, mirrored, cube and volume views. The source projection's
X/Y/W rows and near distance stay in place. The GL depth coefficients are
`0.00001 - 1` and `near * (0.00001 - 2)`. The scope restores the source matrices
and far value, including around nested receives and failures. Explicit finite
extrusion keeps the caller's projection, and a custom oblique projection keeps
its own depth row. [OGRE scene-manager rule](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSceneManager.cpp)
[Infinite depth formula](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreMath.cpp)

For far-zero culling, positional lights and caster wedges omit the far plane.
Caster query corners use the source 100000-unit proxy independently of the
GPU projection. Explicit orthographic far zero keeps OGRE's finite depth
mapping and source far-zero culling, including in reflected views. The
orthographic stencil runtime continues to use closed finite volumes. In a
logarithmic r160 renderer, a scoped `2 ** 128` far reference gives native
receivers and stencil counts the same nonzero logarithmic coefficient.
The ordinary GL depth mapping applies when logarithmic depth is disabled.
[Ogre frustum source](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreFrustum.cpp)
[Three.js r160 camera uniforms](https://raw.githubusercontent.com/mrdoob/three.js/r160/src/renderers/WebGLRenderer.js)

Chromium/SwiftShader and Firefox/Mesa each verify 52 colour samples across
main, simple RTT, cube, volume and mirror views with ordinary and logarithmic
depth. The cases include finite orthographic clipping, both XML stencil
techniques, expected raw window depth from the OGRE coefficients, matrix
identity restoration, nested native output and recovery from callback errors.

### Point and spot light scissor

The stencil controller projects the source attenuation sphere for both point
and spot lights, accounting for the camera's view and projection matrices.
The source tangent math uses Float32 operations and top-left pixel truncation.
Physical viewport offsets survive the conversion to WebGL coordinates. The
scissor intersects the application's currently enabled scissor. A light
outside the view or with an empty pixel rectangle skips stencil preparation
and the additive per-light pass. Directional lights and explicitly unbounded
native lights keep the original raster state. A sphere containing the camera
also keeps the original scissor. [OGRE sphere projection](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreFrustum.cpp)
[OGRE stencil dispatch](https://storage.googleapis.com/oss-fuzz-coverage/ogre/reports/20260716/linux/src/ogre/OgreMain/src/OgreStencilShadowRenderer.cpp.html)

The modulation scope limits the shadow counts to the projected rectangle.
Additive stencil counts and direct illumination share the same rectangle.
Ambient, decal and transparent phases use the previous scissor. Respecting
the application scissor means a nested capture or a failed light program
can return to the exact caller raster state. Optional OGRE light-volume
clip planes and hardware-specific shader programs are separate boundaries.

An independent build of the OGRE 1.7.4 float-Real frustum method matches
24,000 projected light bounds across perspective and orthographic cameras,
including view offsets, zero radius and eye-plane intersections. Chromium
and Firefox each match 40 boundary pixels across both XML techniques, both
projections, point and spot, with zero WebGL errors. The frame probes also
verify offscreen skipping, caller scissor restoration, nested work and recovery
from an injected light-pass exception.

### Independent nested frame isolation

The same graph now renders to independent targets while its parent is suspended.
Private stacks reserve outputs and HDR receiving attachments per renderer across
scenes. Reusing an active allocation rejects before RTT clears, including another
face/layer/mip sharing depth storage, rather than imposing a same-scene lock.

RTT clients expose source materials/orders, full light snapshots, background and
hooks before their own scheme/visibility rules. Repeated clients retain the new
scheme. Parent bindings, intensities, pose/camera/draw/projection matrices and
visibility/culling flags return; read-only references copy in place. Explicit
shader uniform records preserve native math values, typed/numeric arrays and
borrowed resources, requesting a fresh upload. Distance scopes establish each
new view's unfiltered base without removing its own newly applied filter.

Known native instance counts/matrix/colour arrays, morph weights, bone palettes,
skeleton poses and object/geometry bounds also snapshot. Private terrain cache
maps and morph vectors return to the parent view. Upload versions advance rather
than rolling back GPU-observed versions. A bone texture first created by the child
remains under Skeleton ownership, with the previous palette restored into padded
storage. Borrowed textures are not disposed. Animation clocks and arbitrary
vertex/index buffers are not inferred to be transactional.

r160 uploads instance arrays during render collection, before draw callbacks.
After restoration a matrix-update-disabled native scene visits real instances
with invisible materials/no children, requesting restored uploads with no draw
hooks or colour/depth draws. Parenting stays unchanged; temporary bindings, fixed/
clear/shadow/stat settings and counters restore. Caught callback errors still
refresh uploads after successful CPU restoration; incomplete restoration prevents
unsafe refresh. Main/RTT clipping clients track the parent's resumed camera cache.

RTT cleanup attempts every tracked scheme/runtime/visibility/framebuffer step,
preserving the first failure. Reentry during incomplete restoration rejects.
CPU diagnostics confirm bindings, intensity, matrices/uniforms, instance/morph/
palette, feedback and distance mechanics, including a newly created bone texture.
Plain nested shader structs/arrays now also restore property descriptors, sparse
holes, aliases/cycles, native math and typed/DataView bytes without invoking
accessors. Traversal is iterative. Borrowed resources/custom class instances
remain shared; irreversible freezing or buffer detachment can prevent restoration.

Actual WebGL upload timing, native-error/context-loss recovery, custom
uniform classes/accessor side effects, arbitrary graph/geometry mutations and full source/device parity
remain unqualified. Tests/coverage are deferred, not replaced by diagnostics.

Primary references: r160 [WebGLRenderer](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js),
[WebGLObjects](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLObjects.js)
and installed native Object3D/Skeleton/attribute interfaces. Scopes and refresh
transactions are independently authored, not copied dependency code.

`prepareOgreStencilShadowVolumes(root, light, options)` returns
`{volumes, dispose}`. Each volume identifies its source object/instance and owns
a world-space BufferGeometry; groups identify sides, light cap and dark cap.
It samples visible shadow-casting triangle Mesh surfaces, current skin/morph
vertices and each live instance matrix. Extra material/shadow passes are excluded
so one caster cannot generate duplicate silhouettes. Geometry groups, draw ranges
and material visibility control the selected triangles.

Exact world-coordinate welding joins UV/normal seams. Edge adjacency identifies
light-facing/unlit transitions and open light-facing boundaries. Original lit
triangles form the light cap; reversed extruded copies form the dark cap, with
two side triangles per silhouette edge. Direct triangle caps retain disconnected
components and holes rather than relying on one silhouette fan. Negative
transforms reverse winding. Singular object-space transforms contribute no closed
3-D volume; explicit world-space extrusion retains surviving nondegenerate faces.
Inconsistent winding and nonmanifold edges reject explicitly.

Directional extrusion follows source light direction. Point/spot extrusion
follows light-to-vertex rays. Finite endpoints default to object-space ray
normalization with the minimum inverse-linear column scale, then return through
the forward world linear transform. Nonuniform scales therefore retain source
anisotropic extrusion instead of a guessed uniform world offset. Explicit
`extrusionSpace: 'world'` retains uniform world distances as an application policy.
Homogeneous endpoints retain equivalent projective directions for invertible
transforms. `extrusionDistance` is finite
and in output units; its default is 10000 divided by scene unit conversion.
`maxTriangles` defaults to 1000000 across all selected instances/objects, an
explicit application safety budget rather than an OgreMax format limit. Current
positions/extrusions must fit finite Float32. Coincident positional light/vertex
inputs reject rather than producing a guessed extrusion. All CPU validation
precedes GPU-resource allocation, and allocation failure releases earlier owned
volumes. Disposal attempts all resources even if one listener throws. Source
geometry/material/skeleton resources are never disposed or modified.
Finite extrusion distances must remain positive after Float32 conversion rather
than silently underflowing to zero.
Allocation exceptions remain primary when rollback listeners also throw;
explicit disposal propagates its first listener failure after all releases.
An explicitly zero or invalid scene unit conversion rejects instead of silently
using the default conversion.
Optional synchronous `casterDistance(object, light)` returns a finite nonnegative
distance capped by extrusionDistance. Zero skips that caster. Invalid/async
results reject before geometry allocation; rejected promises are consumed so an
async mistake does not leave an unrelated unhandled rejection. This trusted
application callback must not modify source geometry or scene ownership.

`createOgreStencilCountingMaterials('zpass'|'zfail', options)` returns two owned materials
and a disposer. Draw a volume with each material as a separate whole-geometry
draw, not as the volume's three group materials. Both passes disable colour/depth
writes, use strict Less depth testing, always-pass stencil comparison and wrap
operations. z-pass increments front passing faces then decrements back passing
faces. z-fail increments back depth failures then decrements front failures.
Caps are currently generated on both ends for the caller's chosen algorithm.

## Homogeneous extrusion and far-depth closure

Volume preparation accepts `extrusion: 'infinite'` alongside the default
`'finite'`. Originals retain their sampled world points with W=1; directional
endpoints use normalized source direction with W=0 and positional endpoints use
normalized vertex-minus-light direction with W=0. Positive normalization preserves
the projective point and keeps endpoint coordinates Float32-safe. Silhouettes and
direct caps retain the same oriented index topology. Infinite position attributes
have itemSize=4, are not ordinary finite XYZ points and have no misleading finite
boundingBox/boundingSphere cache. They must not be drawn with standard
MeshBasicMaterial. casterDistance still gates zero/exhausted casters, but positive
distances do not turn homogeneous endpoints back into finite points.

The mask primitive automatically uses `depthClamp: true` for homogeneous streams;
finite streams can opt in explicitly. Counting materials then use a raw vec4
position shader; native vec3 attributes receive default W=1. The shader preserves
clip X/Y/W, rasterizes with clip Z zero and carries original clip Z/W plus world
homogeneous W as perspective-correct varyings. Dividing interpolated clip Z by
interpolated clip W recovers original normalized depth. Near-negative fragments
discard, far depth clamps to one, and the shader writes fragment depth before
native depth/stencil operations. This local reconstruction is independently
derived, not a copied OGRE shader or a vertex-Z clamp; moving only vertex depth
would change interpolation throughout a crossing triangle.

The native renderer's logarithmic depth mode uses reconstructed physical view
distance (interpolated clip W divided by world W), with its finite positive camera
far coefficient. Infinite caps use the projection's far-direction depth, or
one for logarithmic depth. Finite orthographic volumes use ordinary projected
depth even when logarithmic depth is enabled. The low-level counting primitive
uses the active projection and leaves borrowed geometry untouched.
Finite far-crossing z-fail is no longer rejected when closure is enabled. The
scene controller forwards extrusion/depthClamp; its finite default remains
unchanged and an explicit infinite scene mode requires closure up front.

Far closure uses the standard [0,1] depth range. WebGL2 writes core
`gl_FragDepth`, and WebGL1 uses `EXT_frag_depth` when available. Without that
extension, WebGL1 projects the prepared shell once per count call, splits each
crossing triangle at the homogeneous far plane and clamps the far-side polygon
to Z=W. The in-range polygon retains its original depth interpolation. Shared
split edges use one vertex, and the hardware performs the remaining near and
side clipping. Original geometry, receiving camera, depth buffer, scissor and
reflected winding are retained. The same path serves both XML techniques.
Logarithmic perspective closure still requires fragment depth support.

The public counting-material helper exposes the shader path through
`depthClamp`, `webgl2`, `logarithmicDepthBuffer`, `perspective` and `logDepthFC`.
Its callers supply the context mode and coefficient. The mask primitive selects
the renderer-specific path automatically. Native finite non-clamped counting
remains available when its closure is already safe.
[OpenGL depth clipping and clamp](https://registry.khronos.org/OpenGL/extensions/ARB/ARB_depth_clamp.txt)
[WebGL fragment depth](https://registry.khronos.org/webgl/extensions/EXT_frag_depth/)

With the extension hidden from the loader, Chromium and Firefox both verified
32 XML pixel comparisons and 32 post-failure retry comparisons across both
techniques and projections, main views, 1D/2D targets and cubemaps. Both also
verified 264 reflected Float32 samples. A 72-frame comparison against fragment
depth counted finite directional/positional and homogeneous perspective
shells crossing the far plane. Firefox matched all 71,928 RGBA pixels.
Chromium matched 71,902 pixels with 26 differences on shadow contours.
Both preserved receiver depth and reported zero WebGL errors.

Homogeneous automatic selection conservatively uses z-fail. These streams
currently require a perspective camera: orthographic infinity/parallel-ray
closure still needs a separate representation and explicitly rejects instead of
collapsing transverse offsets. Finite orthographic closure is supported in
development. Clip-boundary/self-depth precision, MSAA/per-sample invariance,
WebGL1 precision/extension combinations and shader output remain unqualified;
new recipes and coverage are still deferred. This is not complete XML support.

## Current framebuffer draw primitive

### Source caster selection and finite extrusion

The complete scene path uses retained imported Mesh/full-detail LOD bounds
and shared movable query envelopes. Entity attachment boxes merge while the
base Mesh radius stays independent. The generic positional query intersects
the attenuation sphere with each movable's unscaled base sphere at its source
origin. The XML coordinate-frame unit conversion still applies to that radius.
The world sphere remains available for the separate far-distance test.
`OctreeSceneManager` and `TerrainSceneManager` intersect the attenuation sphere
with world AABBs and visit bone-mounted movables through their owning Entity.
Directional queries intersect the AABB of view corners and their incoming-
direction extrusion. Raw XML direction magnitude affects that query. The
vertex extrusion normalizes independently. The registered manager candidate
selector participates in each query. Source query flags, application visibility
and receiving layers govern the final caster set.

In-frustum caster boxes pass directly. Directional lights and off-view
positional lights may also select an off-view caster through the exterior
wedges. Their planes come from ordered view face edges, reverse-facing planes,
and the positional light origin. The reflected view reverses edge winding.
Far-zero views use a 100000-unit corner proxy for the directional query and
omit the far face for the wedges. Each wedge uses three edges. Its nearby
side corners are twice the near corners minus the unreflected eye. The
authoritative view and projection supply the world corners.
[OGRE 1.8.1 source archive](https://mirrors.edge.kernel.org/ubuntu/pool/universe/o/ogre-1.8/)
[OGRE light wedge construction](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreLight.cpp)
[OGRE stencil caster query](https://storage.googleapis.com/oss-fuzz-coverage/ogre/reports/20260716/linux/src/ogre/OgreMain/src/OgreStencilShadowRenderer.cpp.html)

The far test is `eyeDistanceSquared - sourceRadiusSquared <= farDistanceSquared`,
including the exact boundary. Projective extrusion retains every selected
caster even if its finite distance would be zero. Finite OgreMax XML views
select the `ogremax-hardware` policy. OGRE 1.8.1's
`AutoParamDataSource::getShadowExtrusionDistance` subtracts the distance of
the inverse-transformed light from the source attenuation range. The
`ogremax-software` policy uses the distance from the caster origin in world
space before applying the resulting scalar to the local ray. Both preserve
signed distances, and zero produces no shell. Each live instance uses its own
transform. Explicit `extrusionDistance` bounds the signed positional
displacement in output units before node scaling. Its default 10000 source
units applies to directional and unlimited native lights.

The `bounds` policy remains the default for DotScene and the standalone
stencil functions. It derives finite positional distance from the world
AABB and max/min column scales before the configured cap. The
`extrusionSpace: 'world'` override uses world-normalized rays and world
distance. Singular object-space transforms contribute no volume. A render
through `renderOgreScene` may select either documented policy explicitly.
[OgreMax engine versions](https://wiki.ogre3d.org/tiki-index.php?page=OgreMax+Scene+Exporter)
[OGRE 1.8.1 source archive](https://www.ogre3d.org/download/archives)

Adapters receive the same lazy `policy.casterDistance(object)` and
`policy.extrusionSpace`; custom GPU buffers need not be CPU-readable unless the
adapter requests the source query policy. Native plugin traversal order,
skeleton-box overrides, native batch-region ownership, user-mutated bound metadata
and all numerical/device/source combinations remain open qualifications.

A C++ comparison of the source predicates matched 190,080 caster decisions
across the generic, octree and terrain managers, including 7,048 accepted
off-view boxes. Chromium and Firefox each matched 72 XML output pixels and
12 manager predicate checks across point and spot lights and both stencil
techniques. Four rejected scene-manager queries recovered to their prior
shadow pixels in each browser. Bone attachment ownership, unit conversion
and malformed manager responses have separate development checks.

The finite distance comparison checked 5,184 extruded vertices across source
scales, reflections, instances and caps. Each browser verified 80 XML pixel
comparisons and 16 post-error retries across both stencil techniques, point
and spot lights, two unit scales and both WebGL1 depth paths. The selected
pixel distinguishes the hardware, software, bounds and capped results.

`renderOgreStencilShadowMask(renderer, camera, prepared, options)` counts prepared
volumes and, by default, modulates the current framebuffer where stencil is not
zero. Receiving colour/depth must already have been drawn with that camera;
nonreceiving solids and transparent queues belong after this primitive. It does
not draw the source graph, invoke its render callbacks, or enable XML techniques.

The framebuffer must already have an eight-bit stencil attachment. `mode: 'count'`
omits colour modulation for a later lighting pass. `mode: 'modulate'` (default)
uses `colour`, a Color or three factors in [0,1], default [0.25,0.25,0.25]. The
full-screen triangle writes raw framebuffer RGB multiplication factors, without
reapplying tone mapping/output transfer; destination alpha and depth are retained.
This is not automatic scene-linear/compositor colour-space parity.

`algorithm: 'auto'` conservatively chooses z-pass for volumes entirely beyond the
near plane and z-fail otherwise. Explicit z-pass also checks that condition;
z-fail rejects finite closures crossing the far plane when depthClamp is disabled.
Far closure and homogeneous perspective streams use the paths above;
source optimized near-clip wedge/cap selection remains open. Invalid indices,
partial draw ranges, nonfinite
clip coordinates, singular camera transforms/projections, array/XR cameras and
invalid receiving clip planes reject before the first framebuffer clear/draw.
Valid global planes retain closed physical-world volumes and force z-fail; they
are not applied as volume fragment discards. The actual independently prepared
view matrix is validated, not a raw reflection's potentially singular eye carrier.

### Explicit custom-program volume adapters

`loader.stencilFactories = {volume, illumination}` captures trusted synchronous
factories per operation and passes them to XML frames and RTT updates. The native
resource mode bypasses configured adapters. Per-frame `volumeFactory` and
`illuminationFactory` explicitly override the captured callbacks. With no factory,
native CPU extrusion and converted OGRE/generic BRDF/manual-stage paths remain in use.

`volume({root, light, camera, policy})` returns
`{volumes: [{geometry, object?, instance?}]}`. The wrapper and policy are frozen;
native source identities stay borrowed. Policy supplies converted extrusion mode/
distance, farDistance, range, camera layer mask and maxTriangles. Custom selection,
closed world-space caps/sides and equivalence to a GPU caster are the adapter's
responsibility. Empty volumes explicitly contribute no shadow. Returned shell
triangles obey maxTriangles independently for each light; native preparation's
same option counts source triangles instead.

Returned geometries must be fresh and own their buffers. Source geometry/buffer
identities, duplicate/reused shells and async results reject with E_FACTORY.
Known safe allocations release on rejection, including late promise fulfillment;
successful shells transfer to the frame's idempotent all-attempt disposer. The
factory retains responsibility for allocations before it throws, unknown output
resources and illegal borrowed-buffer outputs that cannot be safely disposed.
Mask numeric/closure validation still finishes before any scene draw. Adapters
are an explicit non-XML resource boundary, not claimed native shader conversion.

### Integrated development diagnostics (2026-10-07)

Source selection/extrusion also has eight native-route XML WebGL diagnostics:
the caster is fully outside the view, but its shadow reaches the retained receiver.
Orthographic/perspective and modulative/additive paths retain that shadow for
farDistance zero (RGB0/16 versus lit RGB97) and remove it for farDistance 7 (RGB97).
Each case includes a nested and explicit mirror RTT, restores target/plane-array/
local policy, and reports GL0/no browser errors. No adapter is used in those eight
cases. CPU probes retain a useful off-view caster, reject an irrelevant one,
include the far boundary/exclude just below it, and distinguish anisotropic
object-space versus uniform-world endpoints. The four adapted cases below were
also rerun with the shared lazy caster policy and retain their expected pixels.

Actual r160 Chromium/SwiftShader diagnostics exercised both XML stencil
techniques with orthographic finite and perspective homogeneous volumes. Each
frame triggered a mirrored XML RTT from the receiver's draw callback, then also
updated that RTT explicitly. The source caster was clipped from visible colour
but its shadow remained on the retained receiver: modulative shadow black,
additive ambient-only shadow RGB 16 versus lit RGB 197, alpha 255. Mirrored probes
reverse the image; clipped probes remain black. Each of four cases invoked and
released three distinct adapted shells, restored output/plane-array/local policy,
and reported GL error zero with no browser errors. A primitive diagnostic also
retained RGB 64 for quarter modulation and rejected forced clipped z-pass.

CPU diagnostics additionally covered nested uniform descriptors/aliases/cycles,
sparse arrays/DataView, no getter invocation, original-error retention, source
geometry protection, adapter reuse/async cleanup and operation snapshot/native
bypass. These are development diagnostics, not new regression fixtures or a
coverage PASS. Arbitrary shaders/materials, oblique/nonunit mirrors, local union/
intersection clipping, devices/MSAA/errors/retries and full source parity remain
release qualifications.

`clearStencil` defaults to true, clearing zero within the current scissor before
counting. False deliberately accumulates with existing stencil. Framebuffer
stencil contents are consumed/modified, not restored; colour/depth are never
cleared by this primitive. Native wrap-count limitations still apply. Per-volume
algorithms are returned alongside volumeCount; counting uses at most four native
scene renders regardless of the number of volumes, followed by one modulation.

Borrowed volumes/camera/target resources remain alive. Owned counting/modulation
materials and the full-screen geometry dispose on success/error, attempting every
release and preserving the first operation error. Renderer options, physical
viewport/scissor, target face/mip and fixed-function colour/depth/stencil/blend/
cull/polygon/alpha-coverage state restore. Per-channel colour masks and separate
front/back stencil state restore with invalidated native buffer caches. Program,
VAO and texture bindings follow normal renderer.render behavior, not a complete
arbitrary external-GL snapshot; context loss can prevent GPU restoration.
Methods/callbacks that replace renderer behavior or target ownership mid-call
are outside this primitive's contract. New GPU/error/ownership recipes remain
deferred, so this implementation is not qualified release evidence.

## Current modulative scene controller

`renderOgreStencilModulativeScene(renderer, scene, camera, options)` draws the
full scene through source queue phases, using the helpers above. The scene must
not have overrideMaterial or an installed configureOgreShadows texture pipeline;
combining controllers rejects explicitly, even for an installed disabled texture
configuration. This development API is also selected by XML stencil routes;
its acceptance is not full release qualification.

The scene preparation hook runs once before planning. Background renders once
with native autoClear/background behavior. Numeric OGRE queues then render in
ascending order. Each shadowed queue draws receiving solids by priority, then
clears/counts/modulates per selected light, then draws nonreceiving solids by
priority and transparents by priority. Queues 0/5/90/100 (background, early/late
skies, overlays) default to ordinary no-shadow phases; unshadowedQueues can
replace this unique [0,255] list explicitly. Skies use encoded source queues
5/90, not signed sentinel orders. Other orders stay in the source nonnegative 8-bit queue/16-bit priority
range. Native renderOrder=0 consequently belongs to the background queue; use
50*65536 for a main-queue native drawable or deliberately override the list.

Slots stay at their original group indices; temporary invisible slots exclude
only the current phase, not descendants. First-technique-pass private lineage
classifies source blended solids/transparents, including forced transparency.
Queue-only material variants align Three.js native collection membership while
preserving effective blending, source hooks/custom uniforms, deformation and
shared resources. Native NormalBlending is converted to explicit factors where
its transparent flag changes; forced transparency cannot silently enable new
double-sided two-pass rendering. Source/extremity transparency ordering runs on
the staged collections. Native intra-priority opaque ordering remains, not an
OGRE pass-hash bit-for-bit oracle or transparent-unsorted queue implementation.

Default lights are visible castShadow directional/point/spot lights matching
camera layers; an explicit lights array supplies unique such light identities.
Point/spot source attenuation range (converted to output units) takes precedence
over native distance. Native distance zero means unbounded; source range zero
does not. A finite light sphere outside the view is skipped. Positional caster
extrusion starts with remaining range from its source query world AABB to the
source light, inflates by max/min world-column scales and obeys extrusionDistance;
exhausted ranges skip casters. The source query and object-space normalization
contracts are described above. Off-view boxes require external light-wedge
intersection rather than passing only a conservative distance test.
Camera layer selection is a declared bridge policy, not complete native manager
visibility-queue parity. maxTriangles is independently enforced per light.

All selected volumes and clip plans validate before owned colour/depth draws.
Scene hooks run once per successful frame, ordinary object/material hooks retain
their native draw identity/semantics. Independent outputs may nest; active
output/depth feedback rejects. Bindings/order/background/hooks, renderer/fixed/raster state and borrowed
resource lifetimes restore on error; all owned volumes/variants release while
retaining the first failure. Framebuffer contents and arbitrary application
callback mutations are not rolled back. Internal native renders increment native
frame counters; autoReset is scoped so draw statistics accumulate for the frame.
queueCount/lightCount/volumeCount describe the current plan, not qualification.
Distance filtering can still be wrapped through the existing renderAtDistance
workflow; this controller does not independently reinterpret all LOD/distance or
camera-dependent caster callbacks. New CPU/WebGL/ownership tests remain deferred.

## Required remaining implementation

### Additive illumination preparation

Primary illumination references are the [OGRE material-script manual](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html)
and pinned [OgreTechnique.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTechnique.cpp).
Converted material passes accept `illumination_stage ambient|per_light|decal`.
Private technique registries apply OGRE's all-or-none manual-stage policy without
cyclic userData material references. A standalone adapted material constitutes
its own single-pass technique. Ordinary rendering is unchanged by the metadata.

`prepareOgreStencilIlluminationMaterials(material, {shadowed, factory, techniqueMaterials})` returns
owned nullable `ambient`, `perLight`, `decal` materials, a descriptive `mode` and
an idempotent disposer. Automatic lit splitting supports native Phong, Lambert,
Toon and Standard/Physical BRDFs without transmission. It requires an opaque
replacement pass, depth read/write and no existing stencil policy; other lit
passes need a complete manual technique or explicit factory. Native unlit
families retain a single ambient clone. Source hooks and borrowed texture/uniform
references remain live; source fields otherwise snapshot at preparation time.

Standard-profile converted fixed-function techniques now use a private source-order
compiler rather than independent BRDF splitting. Ambient-only passes remain whole;
the first lit pass splits ambient/direct contributions and defers texture RGB to
a multiplicative decal. Alpha-rejected splits retain texture alpha. If no ambient
contribution exists, a black default depth seed precedes direct lighting. Once the
technique enters the decal phase, later untextured passes are omitted. Partial
manual assignments are ignored; complete manual assignments still take precedence.
Current peer variants are resolved per drawable and geometry slot, including RTT
scheme pass shells; plans are not shared across different live peer contexts.
Standalone preparation can supply those peers in `techniqueMaterials`, a Map from
original source materials to current variants. Missing peers fall back to originals.
Converted direct passes retain source depth policy and use One/One blending for
RGB and alpha; decals use destination-colour/zero and destination-alpha/zero.
StarMade's explicit profile keeps its existing generic BRDF path. Iterated passes,
arbitrary GPU programs and advanced texture combiners remain adapter contracts.
Strict `alpha_rejection greater` now rejects equality even at threshold zero;
`greater_equal` remains inclusive. Strict comparison plus alpha-to-coverage and
expanded custom shader markers reject without adaptation; MSAA parity is not proven.

Native lit variants split reflected-light accumulators after lighting, including
clearcoat/sheen auxiliary contributions. Ambient retains indirect illumination,
emissive and environment contributions; each direct phase removes repeated
emissive, fog colour and environment additive/mix colour while retaining their
attenuation. Per-light phases add RGB, preserve destination alpha, read Equal
depth without writes and optionally require stencil zero. Geometry, alpha discard
and deformation must stay stable across stages. Expanded/custom shader layouts
outside supported markers require an explicit adapter; compilation can reject.

Native/manual/unlit draw callbacks require a single linear floating RGBA target,
or explicitly linear untone-mapped canvas output. With stencil receipt, native
shadow maps must be disabled. These guards do not provision targets, choose
attachments, verify device float-blend support or perform final tone/output
conversion. Direct canvas accumulation is an explicit limited caller policy,
not an HDR output guarantee. Adapter output shaders and accumulation policy are
the application's responsibility.

A synchronous factory receives `{material,shadowed,manualStage}` and returns
nullable stage fields, with at least one distinct fresh material. Borrowed
technique resources, source origins and previously accepted outputs reject.
Owned candidates release on malformed results; async factories reject immediately
and consume/dispose known late fresh stage outputs without an unhandled rejection.
Factory allocations made before a throw and arbitrary unknown output resources
remain application-owned. Disposing a preparation never disposes borrowed source
materials or textures and attempts every owned material even after one failure.

`createOgreStencilLightScope(root)` snapshots supported ambient/probe and direct
native light identities/intensities. `select('ambient')`,
`select('per_light', light)` and `select('full')` alter only those intensities.
This preserves source shader indices, parenting, visibility and layers. Restore
closes the scope and attempts every snapshot value; failed selection attempts
rollback. Graph changes and app intensity edits during the scope are not retained
or generally undone. This is not a light-culling query or frame renderer.

These preparation helpers do not themselves orchestrate frames. Converted passes
now implement the supported fixed-function automatic texture-removal/decal heuristic;
the combined frame API below performs queue orchestration. New production paths remain unqualified while
tests are deferred.

### Combined additive frame and HDR output

`renderOgreStencilAdditiveScene(renderer, scene, camera, options)` runs the shared
source numeric queue transaction inside a single owned HDR frame. Each priority
draws receiving ambient contributions, full-light nonreceiving solids, then
the receiving per-light passes with an optional stencil mask and finally decals.
Transparent collections follow the queue's solid priorities with full lights.
Configured unshadowed queues also render their ordinary full-light passes.
Non-shadow-casting direct lights, including native
rectangular lights, are not lost by shadow-source selection. An explicit `lights`
list chooses shadow sources only and those sources must belong to the graph.
Source scene hooks run once inside accumulation, before output conversion.
[OGRE stencil queue implementation](https://storage.googleapis.com/oss-fuzz-coverage/ogre/reports/20260716/linux/src/ogre/OgreMain/src/OgreStencilShadowRenderer.cpp.html)

The options are the modulative volume/queue settings except colour, with optional
`type` (HalfFloatType default or FloatType) and synchronous `illuminationFactory`.
The result reports queueCount/lightCount/volumeCount/directLightCount and physical
width/height. Active output/depth recursion rejects. Temporary material bindings and light
intensities restore; owned volume/stage/target/output resources release after
errors without disposal of source resources. Every binding restoration is
attempted even if one custom setter throws. These counts are not test evidence.

`renderOgreStencilAccumulation(renderer, draw, {type})` is the underlying complete
frame operation. A synchronous draw callback receives a borrowed temporary
single-sample floating RGBA/depth/stencil target matching the active output size
and mip. Extension checks and framebuffer completeness precede callback draws;
half float uses nearest sampling and full float requires EXT_float_blend. The
target begins fully clear to the entry clear colour/alpha, depth one and stencil
zero. Phase auto-clears and native shadow maps are disabled. The prior actual
physical viewport/scissor are retained, including offsets and pixel ratio.
Callback output ownership/dimensions must remain unchanged and the target must
remain bound. Async callbacks reject but delayed application effects cannot be
undone. The result retains a borrowed callback return value and target dimensions.

Final full-screen sampling uses gl_FragCoord divided by full attachment size,
not viewport-relative UVs. Canvas output applies entry native r160 tone mapping
and sRGB/linear transfer once. Ordinary linear RTT output copies radiance with
no display transform. Alpha copies unchanged; premultiplication is not guessed.
This is a global postprocess policy, not recovery of individual toneMapped=false
materials after accumulation. Custom tone mapping, XR, MRT and nonlinear output
RTTs reject. Original logical/physical raster, clear, shadow, renderer and fixed
function settings restore. Program/texture/VAO bindings retain ordinary native
render semantics, and context loss may prevent actual GPU restoration.

Only destination colour is copied: destination depth/stencil remain unchanged.
Render all depth-dependent phases, including transparents, inside accumulation.
The operation cannot preserve an existing destination frame with autoClear=false
by reading its colour/depth; it produces a full frame within the original raster
region. Partial destination-colour drawing cannot be rolled back after failure.
The current implementation does not preserve source MSAA coverage or all device
precision policies. New CPU/WebGL/error/ownership recipes remain deferred.

Primary HDR references are [Three.js color management](https://threejs.org/manual/pages/color-management.html),
the installed r160 OutputPass/OutputShader and native renderer/target code, and
Khronos [half-float colour buffers](https://registry.khronos.org/OpenGL/extensions/EXT/EXT_color_buffer_half_float.txt)
and [float blending](https://registry.khronos.org/OpenGL/extensions/EXT/EXT_float_blend.txt).
The output shader and transactions are independently authored using native
shader chunks; no upstream output-pass implementation is copied.

### Renderer integration still required

The source renderer selects z-fail when the near-clip volume intersects a caster,
otherwise z-pass, and selects caps according to visibility/extrusion. This is not
implemented with its source wedge optimization yet; the primitive above provides
conservative selection and per-fragment far closure. Orthographic infinite
representation, broader clipping/near-safe qualification, fully native positional
distances, optimized caster/light selection and complete source render-queue
ordering remain necessary. Additive ambient/per-light separation, owned linear
targets and final compositing are now assembled in the frame controller;
modulative shadows require the solid/shadow/nonshadowable/transparent ordering,
colour modulation and per-light stencil clears. The low-level modulation/clear
and fixed-function transaction now exist, and source modulative queue/controller
development is described above, but full controller integration,
native framebuffer attachment provisioning, RTT/nested render orchestration,
clipping and callback errors need broader qualification of the now-enabled XML
technique paths, not just parser acceptance.
Alpha/program/LOD/batch combinations, malformed/retry/ownership cases and actual
WebGL output remain to qualify. This document does not shrink the full V2 goal.
