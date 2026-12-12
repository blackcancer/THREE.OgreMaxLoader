# Terrain groups

Group/page fields now use shared pre-effect CPU descriptions, including positive
finite Float32 world size even for empty groups and all page-grid products.
Input-document isolation and particle/source boundaries are documented in
[EXTERNAL-XML.md](EXTERNAL-XML.md).

Development follow-up (2026-10-07, tests deferred): geometry LOD, composite
material selection and morph-program selection now run in one CPU transaction
before render collection. A late failure restores preceding visibility, material
identities, uniform values and quadtree caches; fresh variants from the rejected
update are removed and released. All restorations are attempted and the initial
failure stays primary; secondary failures publish `E_RESTORE` diagnostics through
the imported operation. Manager/application callbacks that ran before this stage,
native shader compilation after collection and arbitrary callback side effects
are outside this rollback contract. Direct internal stage helpers do not create
the combined transaction themselves.

The automatic scene hook uses the combined controller. To preflight/update terrain
explicitly before starting a native draw, use:

```js
import { updateOgreTerrain, disposeOgreTerrain } from 'three-ogremax-loader';
updateOgreTerrain(imported, camera, renderer);
// Equivalent bound helpers on an imported Scene:
imported.userData.updateOgreTerrain(camera, renderer);
// Remove controllers, not decoded page resources or the whole scene:
imported.userData.disposeOgreTerrain();
// Also works on a controlled page subtree:
disposeOgreTerrain(page);
```

Teardown removes morph/composite/LOD registrations and attempts every owned
variant release, even after a cleanup error. Registration visibility/material
slots restore only while still owned by those controllers; later application
replacements survive. Source material-array identities restore when unchanged.
Geometry, textures, original hooks/materials and decoded pages remain alive.
Repeated teardown is harmless; later renders no longer apply the detached
controllers. Recursive or ancestor/descendant overlapping update/teardown rejects
with `E_RUNTIME`; a page helper cannot bypass its scene's active transaction.
Re-registration needs decoded descriptors through the internal registration APIs;
cloning, JSON rehydration, streaming/seams and whole-scene unload are not supplied
by controller teardown. Unused composite material GPU resources now enter the
same ownership ledger as returned graph materials.

Targeted CPU diagnostics verify late morph rejection after LOD changes, retained
material/uniform identities, fresh-variant cleanup, corrected retry, secondary
cleanup diagnostics, recursive rejection, foreign edit preservation, source-array
restoration and teardown despite throwing disposers. Chromium perspective and
orthographic XML scenes combine LOD/composite/morph: green distant selections
remain unchanged after rejected explicit updates, corrected near frames render
red, and red remains after teardown despite invalid obsolete LOD bias. GL error
is zero/no browser errors. These are development diagnostics, not new regression
tests, complete source/device/controller qualification or current coverage PASS.
The independently authored lifecycle uses native
[Three.js r160 manual resource disposal](https://github.com/mrdoob/three.js/blob/r160/manual/en/cleanup.html)
and the already-pinned terrain selection/morph references below; it does not
alter the XML numeric policy or transfer that policy to the binary adapter.

The root `terrainGroup` vocabulary follows the pinned OGRE DotScene reader:
required `size` (2^n+1 samples) and `worldSize`, containing `terrain` pages with
signed `x`, `y` and `dataFile`. Both coordinates accept −32768 through 32767,
as stored by OGRE's [slot packing](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Components/Terrain/src/OgreTerrainGroup.cpp#L798).
Each page holder is placed at
`(x * worldSize, 0, -y * worldSize)`. Coordinate conversion, if enabled, is applied
by the scene's source-coordinate parent.

### Standalone terrain and scene managers

The OgreMax `terrain` element selects a world geometry `dataFile`, optional
`renderQueue` and application data. Starting at OgreMax 2.0, the reader derives
orientation from `upAxis`. Y-up uses identity and Z-up rotates +90° around X.
Explicit rotations from older exports remain in the source metadata. They are
validated even when a 2.x reader would ignore them. Older and versionless
standalone input accepts rotations in radians, with the final block selecting
the value. An empty final block resets rotation. DotScene group pages only use
grid placement. Unknown terrain fields produce diagnostics or strict
`E_UNSUPPORTED` errors. [OgreMax change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html) · [OgreMax 2011 reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1892)

With `sceneManager="TerrainSceneManager"`, the scene owns one node named
`Terrain`. It lives in source world coordinates and supports scene-node name
lookup and XML render-texture visibility lists. Each nonempty file is sent to
the terrain adapter in XML order. Only the final graph renders and contributes
update callbacks. Allocations from every adapted graph stay in the import
transaction for rollback or disposal, including resources shared by successive
graphs. The default queue is `worldgeometry1` (25). Later files inherit the
most recent explicit queue. Blank and omitted queues leave that value alone.
A terrain element with a blank or omitted `dataFile` can set metadata and
orientation on an existing terrain. An explicit queue setter requires a file.
A legacy rotation before the first file fails with `E_RANGE`.
[OGRE 1.7.4 sources](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)

Chromium matched 64 main-view and RTT frames against independent Three.js
scenes. The comparison covered Y/Z-up, both coordinate policies, OgreMax 1.7
and 2.6.3, the default/inherited queue and RTT hiding by the source node name.
The WebGL context reported zero errors.

Scenes that use another manager retain the loader's individual standalone
holders, including empty descriptors. A nonempty reference still requires the
terrain adapter. The XML `terrainGroup` extension always requires a reference
on each grid page.

Standalone rotation attribute names and nested axis/angle fields are checked
even in overwritten blocks. Eight typo families exercise both surrounding
dialects, sync/async strict rejection before adapters, exact-once permissive
diagnostics and source retention. Shared nested axis/angle notation is retained
as a compatibility extension, not claimed as historical OgreMax vocabulary.

### World frame and legacy orientation

The loader places standalone terrain and terrain groups in the scene's world
frame. The XML `nodes` position, orientation and scale affect scene objects
inside that container. Terrain placement starts at world origin, with XML
grid offsets for grouped pages. Axis and unit conversion still apply at the
scene level. This follows OgreMax's call to the scene manager's world geometry
loader and DotScene's zero-origin terrain group.
[OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1892)
[DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp#L291)

An older OgreMax export selecting `TerrainSceneManager` keeps the world node's
current orientation until XML sets it. In a versionless standalone scene using
the compatibility holder, a missing rotation uses the same Y/Z axis convention
as OgreMax 2.x. Grouped pages retain their grid basis.
[2008 OgreMax reader](https://github.com/alexribek/apeengine2/blob/5e21f1eca1f65327ce2cc588253be70d565560a0/CleanProject/OgreMaxLoader/Include/OgreMaxScene.cpp#L1692)
[2009 OgreMax reader](https://github.com/hackerlank/TankWar/blob/4ae7860a9d5087519db67d46edd0b02b4786f1b6/WHero/Dependency/ogreMax/src/OgreMaxScene.cpp#L1804)

Chromium matched 256 independent framebuffer comparisons across both
dialects, Y/Z axes, both coordinate policies and both camera projections.
The screen and XML render-texture runs retained three visible surfaces in
128 scene states. Editing the nodes container left all 64 before/after
pairs identical. There were no shader or WebGL errors.

`loader.adapters.terrain` decodes the non-XML page file into a fresh local graph.
Return origin-centred geometry in source units; do not apply the page-grid
translation in the adapter. The native parent group exposes
`userData.ogreTerrain = {size, worldSize}`. Duplicate slots and invalid or
overflowing grid values throw before resource loading.
The adapter request also receives a frozen `terrainGroup` copy with these
validated dimensions. Standalone terrain requests have no group descriptor.
Axis/unit conversion remains outside the decoded local graph and is covered by
a transformed-page test, preventing the adapter from applying conversion twice.

The WebGL fixture verifies three differently coloured local pages at negative-X,
origin and negative-Z positions, plus an empty positive-Z control sample. Adapters
apply no translations, so these pixels qualify the XML page placement.
Six additional samples in both surrounding dialects verify standalone radians/
last-write rotation, ignored position/visibility, an outside-scale black control
and group-page rotation suppression on actual adapted drawable geometry.

Remaining terrain qualification includes custom composite LOD strategies,
cloning/shadow/controller combinations, pixel-error controls and cross-page
seam behavior. This page
does not claim that the terrain implementation is complete.

## Composite material tuning

`tuningCompositeMapDistance` now controls decoded material selection before
Three.js collects render items. The XML value must be a signed 32-bit integer;
zero is valid and signed values are squared like OGRE material thresholds.
An explicit threshold requires the binary adapter to return:

```js
{
  object, // fresh unattached decoded page graph
  terrainComposite: [{
    mesh,       // unique Mesh within object
    origin,     // source renderable parent-node Object3D within object
    radius,     // decoded local bounding radius, finite and nonnegative
    detail,     // THREE.Material for the detailed terrain technique
    composite   // THREE.Material for the baked composite technique
  }]
}
```

The decoder supplies resources and bounds, not a selection callback. All
technique materials are registered for rollback, including unused composites;
loader-supplied borrowed materials remain caller-owned. Invalid descriptors or
an adapter without techniques for an explicit threshold reject with `E_ADAPTER`.
An old adapter without descriptors remains usable if no threshold was requested.
When descriptors exist without an XML threshold, the reader's zero is used,
not the global option constructor's 4000 default. Standalone terrain cannot
return group-composite descriptors.

The controller implements OGRE's default `distance_sphere` strategy:
`max(0, centreDepth² - scaledRadius²) * referenceFactor / lodBias >= threshold²` selects the
composite. Equality therefore switches techniques; this is not distance minus
radius. The XML page-grid translation and uniform unit/axis conversion participate
in the calculation. `camera.userData.ogreLodBias` defaults to 1 and must be
positive/finite; `camera.userData.ogreLodCamera` may provide another Camera.
The [reference factor](LOD.md#camera-controls) defaults to one.
Invalid arithmetic preserves every previous material selection and can recover.

Five CPU tests cover threshold equality, sphere interior, bias, signed int limits,
missing techniques, malformed/duplicate/foreign descriptors, converted units,
alternate LOD camera, overflow atomicity/recovery and exact-once rollback of nine
resources. Twelve WebGL pixels prove near/far/recovery transitions, bias and
different XML thresholds (4, 6, zero), with a nonzero page-grid position.
Custom LOD strategies/reference viewport adjustment, arbitrary nonuniform source
frames, clone registration, shadows, dynamic material edits and wider controller
combinations remain unqualified. Pixel-error geometry selection is described
below; morphing/seam support remains incomplete.

## Pixel-error geometry selection and remaining native tuning

Signed-32-bit `tuningMaxPixelError` values now control real geometry
selection before render collection. The decoder returns
`{object, terrainTree: {root, morph: boolean}}`. Each decoded node has the fields
below plus `objects`: one distinct Mesh per height-error level, belonging to
the fresh returned graph. Explicit tuning requires a decoded tree; missing
trees or malformed morph streams reject with `E_ADAPTER` rather than silently
leaving fixed-detail geometry. Non-morphing trees need no delta stream; morphing
trees use the owned shader binding described below.

The physical viewport, FOV and LOD bias feed the native cFactor formula. A camera
may provide `userData.ogreViewport.height`, `ogreLodBias` and `ogreLodCamera`.
Native perspective fov uses degrees; imported orthographic cameras retain XML
radians in `ogreFovY`, and native orthographic cameras must supply that field.
Eye/frustum transform into the XML page holder's frame, including grid translation
and uniform axis/unit conversion. Direct groups use the final group's scene-wide
pixel-error value, matching source global options. A subtree-only update uses its
registered error. Wider model/load-order/cross-scene global behavior is unqualified.
Initially hidden meshes stay hidden. All page plans validate before any LOD cache
or mesh visibility is committed, so an invalid later page preserves earlier pages.

Four CPU tests qualify XML integer/descriptor mistakes, viewport/FOV/bias/camera
changes, direct multi-group final-error behavior, converted orthographic cameras,
hidden objects, invalid frames and multi-page rollback/recovery. Ten public XML
WebGL pixels show distance/bias/viewport and errors 2/4 changing red/green LOD
geometry, with exactly one draw per frame and translated page placement.
Zero (including integer `-0`, normalized to zero like parseInt) creates positive
Infinity. Zero-height-error levels produce NaN thresholds and cannot select;
the first positive-error level selects, or the root falls back if all errors are
zero. Finite negative errors retain signed thresholds, generally selecting root
fallback outside its half-radius. All caches can return to ordinary finite error.
Two more kernel CPU tests qualify Infinity/NaN transitions, repeated infinite
cache updates, source NaN morph clamp, negative thresholds and finite recovery;
one public XML CPU test covers zero/signed-zero, signed bounds and live recovery.
Twelve WebGL pixels distinguish zero-delta suppression (a blue distractor),
negative/boundary fallback and finite recovery with exactly one draw per frame.
Wider morph shader combinations, seams, live streaming, ray-box policy,
nonuniform transforms, cloning/shadows and LOD/composite cross-controller errors
also remain incomplete or unqualified.

## Morph shader binding

`terrainTree.morph = true` now binds the quadtree's transition/target to owned
material variants. Each level geometry must expose unnormalized vec2
`ogreTerrainDelta`, with the same count as its vec3 position attribute. The first
component is the decoded vertex delta; the second is its nonnegative integral
global LOD threshold. Nonfinite/float32-overflow deltas, fractional/negative LOD
thresholds and mismatched streams reject before adaptation.

Delta storage must actually bind to a floating `vec2` input in Three.js r160.
Float32, Float16 (WebGL2), signed/unsigned 8/16-bit and clamped unsigned-byte
attributes are accepted, including non-instanced interleaved storage. Float64
has no native upload type; 32-bit integer arrays and explicit `gpuType=IntType`
bind integer pointers under WebGL2, incompatible with this shader input.
Instanced delta streams are not per-vertex. Those cases reject with `E_ADAPTER`
before material allocation/upload rather than fail later inside the renderer.
See the pinned [upload types](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLAttributes.js)
and [integer pointer selection](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLBindingStates.js).
The OGRE source declares delta/threshold as `VET_FLOAT2`; no binary-file
conversion is delegated to the XML shader binding.

Following the pinned TerrainRTShaderSRS/TerrainTransforms stage, the program adds
`delta.x * (-min(0, sign(delta.y - targetLOD))) * transition` to **clip-space Y
after projection**. Equality at the vertex threshold does not morph. This is not
a CPU modification of terrain height. Binary compressed vertices must already
be expanded by the approved decoder; this binding does not read terrain files.

Standard Three.js material shaders are adapted automatically. Custom shaders
must expose exactly one `#include <project_vertex>` stage; missing/duplicate
stages or reserved attribute/uniform collisions reject. Existing compile hooks
and cache keys are composed on independent clones, never overwritten on borrowed
materials. Each Mesh owns one transition/target record, including material arrays;
selected composite materials receive/reuse corresponding variants. Variants are
registered for resource cleanup even when later planning fails. A compiler hook
failure does not roll back the preceding application's callback side effects.

Seven CPU tests qualify independent sources/records, hook/cache composition,
compatible GLSL3/arrays, malformed streams and compiler output, material-plan
failure, public XML quadtree state, borrowed detail/composite selection and finite/
zero recovery. Twenty-four public XML WebGL pixels and six draw counts qualify
moving versus exact-threshold vertices in perspective and orthographic views,
zero-error amount/target and finite recovery. Their hand-derived perspective
offsets distinguish projected Y from an object-space height replacement.
Active projection-stage checks ignore commented directives/identifiers and
reject real reserved names and non-text shader values. An additional 24 WebGL
pixels/six draw counts prove composite/detail/composite switching in both
projections without changing geometry LOD or morph amount. Camera bias 1/30/1
is compensated by physical LOD viewport height 40/bias; sphere distance is
396/bias against XML distance squared 16. Variant identity is restored and the
borrowed composite source hook/colour stay unchanged. This qualifies standard
MeshBasicMaterial composition, not arbitrary converted shaders or shadow passes.
Additional WebGL2 checks on 2026-12-12 cover ShaderMaterial and
RawShaderMaterial with GLSL ES 1.00 and 3.00. Chromium and Firefox each
matched 224 pixel expectations and 56 draw counts for the same XML terrain
pages, including detailed and composite programs, switching back to a
cached variant, and the integer delta fallback. Both reported zero GL errors.
These development fixtures use the standard project_vertex contract.
The rendered fixtures now exercise Float16 and padded/offset interleaved Float32
streams through the same displacement/composite/shadow assertions. Eight extra
pixels/two draws cover Uint16 fallback in both projections. CPU cases cover six
incompatible storage families, eight accepted layouts, unchanged input storage
and public XML exact-once geometry rollback/borrowed-material preservation plus
a corrected retry. This does not qualify every GPU/device/storage combination.
Seams, source-version shader differences, shadow/depth/distance materials, scene
cloning, live geometry/material edits, arbitrary programs, deformations and wider
controller failure/restoration combinations remain qualification gates.

### Default shadow caster separation

The pinned [TextureShadowRenderer::deriveShadowCasterPass source](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp#L711)
selects a technique-specific caster or a separate custom/plain caster; it does
not simply inherit the visible terrain vertex program. RTSS may replace that
caster technique, so this is not a claim about every OGRE shader generator.
The loader therefore does not blindly inject terrain morph into default
Three.js depth/distance materials or replace explicitly selected caster programs.

A decoded morphing/composite graph under XML `textureadditive` shadows now has
24 visible-surface pixels and 24 packed-depth map pixels in perspective and
orthographic views across pixel errors 2/0/2. Surface clip-Y movement remains
active; both unmorphed islands stay in the default directional caster map,
while the gap and displaced control remain clear. Source coverage 20, offset
0.6, view position Y=20 and extrusion 10000 give caster eye Y=10008 and normalized
plane depth `(10008 - 0.1) / 20000 = 0.500395`; readback uses a 1e-5 tolerance
for Float32 projection/raster precision. Independent callbacks and colour draw
counters prove one selected terrain level per pass in all six frames.
Named caster programs, projected point distance maps, receiving shadows on
morphed surfaces, focused bounds, stencil techniques and mixed/deformed graphs
remain separate gates. This case does not establish full terrain shadow parity.

The internal `TerrainQuadTree` selection kernel is implemented and CPU
qualified, with the XML geometry/morph bindings above. Static nodes supply
centre/bounds/radius, attachment state, base LOD, ascending height-error levels,
zero/four children and an explicit maximum-delta child index. Selection snapshots
LOD, self-or-child state, transition/target and source transition caches.

Seven CPU tests qualify strict threshold equality, half-radius distance, root
last-resort behavior, children-first traversal, partial-quartet forced siblings,
preceding-level/maximum-child morph intervals, culling and unattached parents,
float-epsilon cache reuse, disabled morph parameter retention, descriptor/output
ownership, arithmetic rollback/recovery, malformed/cyclic/shared/sparse data and
an 8,001-node/depth-2,000 finite tree without recursive stack growth. Source
forced LOD setters do not rewrite a sibling's self-or-child flag; parent culling
leaves descendant state/cache untouched. These distinctions have explicit tests.
The kernel uses signed finite cFactor or positive Infinity for zero pixel error,
with the default half-radius distance. Source std::min(1, NaN) clamps morphing
to 1, and RealEqual(Infinity, Infinity) does not reuse transition caches. The
independent [C++ expression probe](reference/terrain-limit-probe.cpp) validates
these numeric rules with ordinary C++17 IEEE float arithmetic:

```sh
c++ -std=c++17 -Wall -Wextra -pedantic docs/reference/terrain-limit-probe.cpp -o /tmp/ogre-terrain-limit-probe
/tmp/ogre-terrain-limit-probe
```

This is expression evidence, not a complete native OGRE render harness.
Alternate OGRE Real precision, live streaming/
attachment edits, optional ray-box distance and wider morph shader/seam bindings
remain unqualified. This is a prerequisite kernel, not a complete terrain loader.

The pinned DotScene reader parses `tuningCompositeMapDistance` and
`tuningMaxPixelError` as integers and writes them to `TerrainGlobalOptions`
before loading the pages. These are real XML effects, not adapter-only metadata.
The group parser now accepts both fields, but only the cases described above
are qualified. Missing attributes in the source reader pass an
empty string to `parseInt`; the global option constructor's defaults (4000
distance, 3 pixel error) must not silently be substituted for reader behavior.

The source material generator installs the composite distance as a material
LOD threshold. Material thresholds are transformed by the configured LOD
strategy; equality, LOD bias and centre/bounds policy must follow that strategy.
A decoder must expose the full-detail and baked-composite materials plus the
decoded renderable bounds. The XML-side controller must select the technique;
passing the threshold to a callback alone does not implement this behavior.

`Terrain::calculateCurrentLod` computes `A = 1 / tan(fovY / 2)`,
`T = 2 * maxPixelError * lodBiasInverse / viewportPhysicalHeight` and
`cFactor = A / T`. The quadtree tests children first, checks frustum/attachment
state, then compares distance with decoded per-level height errors multiplied
by that factor. Default distance subtracts half the bounding radius; the
optional ray-box policy is distinct. Parent/child fallback, morph transitions
and neighbor seams also depend on the decoded tree and vertex data. An arbitrary
distance-based Three.js LOD on the adapter's root is not equivalent.

Required implementation evidence includes decoded tree/error/bounds/material
descriptors, XML-controlled selection before render collection, viewport and
bias changes, equality and zero-error limits, page translation/coordinate
conversion, morph/seam behavior, invalid descriptors and resource rollback.
The approved binary adapter boundary does not transfer these XML decisions to
application callbacks. The composite descriptor above does not expose the
quadtree/error/morph data. The separate terrainTree descriptor currently adds
geometry bindings; the morphing delta stream supplies the shader data described
above. Wider native seam, streaming and shader/controller fidelity remains open.

Primary implementation references:

- [Terrain option defaults and viewport LOD factor](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Components/Terrain/src/OgreTerrain.cpp).
- [Terrain quadtree selection and renderable depth](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Components/Terrain/src/OgreTerrainQuadTreeNode.cpp).
- [Composite material LOD threshold](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Components/Terrain/src/OgreTerrainMaterialGeneratorA.cpp).
- [Material LOD threshold conversion](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMaterial.cpp).
- [Distance strategy and camera bias](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDistanceLodStrategy.cpp).
- [Reference clip-space morph stage](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Components/Terrain/src/OgreTerrainRTShaderSRS.cpp).
- [Vertex-delta/LOD-threshold morph function](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/Terrain/TerrainTransforms.glsl).

Sources: [DotScene parser](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp),
[OgreMaxScene::LoadTerrain](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx),
[TerrainGroup grid positioning](https://github.com/OGRECave/ogre/blob/master/Components/Terrain/src/OgreTerrainGroup.cpp),
and [terrain axis conversion](https://github.com/OGRECave/ogre/blob/master/Components/Terrain/src/OgreTerrain.cpp).
