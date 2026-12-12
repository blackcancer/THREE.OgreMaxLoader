# Animated drawable picking and weighted primitives

Large XML morph sets use [pre-skin sampling](MESH-XML-INVENTORY.md#simultaneous-vertex-influences)
in scoped views. The sampled positions retain the original skin weights,
indices and bind frames for the skeletal shader.

Weighted lines and points also support [texture shadow receivers and casters](SHADOWS.md#line-and-point-texture-shadows).
The overlay shares the base skeleton and retains draw dispatch on cloning.

## WebGL1 skeletal rendering

The [Three.js r160 skinning chunk](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/skinning_pars_vertex.glsl.js)
uses GLSL ES 3.00 texture operations. On WebGL1 the loader replaces this
include at compile time with four centred nearest samples per bone matrix,
using the [native Skeleton texture layout](https://github.com/mrdoob/three.js/blob/r160/src/objects/Skeleton.js).
The renderer still uploads the live matrices and maintains the bind frames.
The program cache distinguishes texture widths. WebGL2 retains the native
chunk. WebGL1 needs float vertex texture sampling and a sufficient texture
limit, otherwise shader preparation fails with `E_UNSUPPORTED`.

Materials selected by XML get private variants automatically. For a replacement
supplied after loading, prepare each slot for its actual bound drawable.

```js
import { prepareOgreSkinnedMaterial } from './OgreMaxLoader.js';

const old = draw.material;
const prepared = prepareOgreSkinnedMaterial(draw, replacement);
try {
  draw.material = prepared;
  renderer.render(scene, camera);
} finally {
  draw.material = old;
  prepared.dispose();
}
```

The application owns the replacement variant. Its input and texture resources
remain borrowed. This helper leaves the existing pass structure intact.
Custom shaders that implement their own matrix access remain application
responsibilities. Native WebGL1 morph attribute and active-influence limits
still apply. Use the XML shadow configuration for loader-managed depth and
projected distance casters. Arbitrary external override materials and raw
renderer shadow passes outside this configuration need their own adaptation.

Development checks on 2026-12-12 in Chromium and Firefox WebGL1 exercised
nine skeleton sizes from one to 256 bones, including row and texture-width
boundaries. Per browser, triangle, line and point draws with initial and
replacement materials passed 324 pixel comparisons and 27 disposal checks.
A second run with dashed lines passed the same checks. Handle 256 rejected
as out of range. XML shadow checks covered moving bones, opaque and cutout
casters, directional, spot and projected point lights, both camera projections,
main and render-texture views. Each browser passed 162 checks. These temporary
controls do not qualify arbitrary application programs or all device drivers.

## Point/line morph picking development — 2026-10-07

Development follow-up: the bridge now covers native triangles as well as
Points/Line/LineSegments. Integrated picking reproduced a second real defect:
animated strip triangles rendered correctly but their rest-pose geometry box
rejected a current-pose ray. Native skeletal object bounds could likewise retain
a preceding pose. VertexMesh/VertexSkinnedMesh now evaluate current positions
into an independently owned CPU-only Float64 snapshot. Its sphere is rebuilt,
and an optional copied triangle box is discarded instead of gating a new pose.
Native triangle intersection retains indices, face IDs, material groups/sides,
UV/normal interpolation, drawRange and near/far rules. The proxy reads already
posed positions, never applying bones or morphs a second time. Static triangles
keep ordinary native picking. Skinned lines/points share the same helper with
their own bone-aware evaluator.

Source buffers, geometry/object bounds, influences and graph are unchanged.
Hit identity is restored and publication waits until snapshot disposal succeeds.
Evaluation/native-intersection/cleanup errors leave the existing hit list intact;
earlier errors, including thrown undefined, survive throwing cleanup. A clone
aliasing its source rejects without disposing the source. Float64 attributes
are CPU-only and never uploaded to WebGL. Rendering culling and the separate
source query-bound policy are not replaced by current-pose picking bounds.

Copy/clone retains independent current morph values/dictionaries and clears
stale destination fields when copying a static source. Native family types and
draw dispatch stay unchanged. Native r160 Points/Line.copy omits morph fields;
native Mesh dictionary assignment also loses a literal __proto__ target name.
Name-safe initialization/copy now covers all original and skeletal families,
including duplicate last-name selection and numeric fallback for unnamed slots.
Loader-owned LOD/instance views still explicitly share live state. Native clones
do not inherit original resource ownership, source controllers or retargeted
animation clips. Native ObjectLoader does not restore this executable bridge
from JSON; ordinary native drawable data remains serializable.

Primary contracts are pinned
[Mesh vertex/intersection behavior](https://github.com/mrdoob/three.js/blob/r160/src/objects/Mesh.js),
[Points](https://github.com/mrdoob/three.js/blob/r160/src/objects/Points.js),
[Line](https://github.com/mrdoob/three.js/blob/r160/src/objects/Line.js), and
[SkinnedMesh](https://github.com/mrdoob/three.js/blob/r160/src/objects/SkinnedMesh.js).
The bridge calls native methods; no dependency prototype is globally modified
and no dependency source is copied.

Transient CPU diagnostics pass:

- 20 public sync/async point/ordinary/adjacency-line pose/morph resources, each
  with current evaluation, moved picking, independent clone and unchanged DOM.
- 576 independently calculated morph vertices, 3,888 native-control picks,
  288 copies, 1,157 invalid-input guards and 20 cleanup/failure cases. These cover
  relative/absolute targets, negative/greater-than-one influences, interleaved
  positions, indexed/nonindexed geometry, draw ranges, near/far, nonuniform and
  negative scales, typed influence arrays and source-buffer/bound preservation.
- 384 independent skeletal/morph evaluations, 768 native-control picks, 64
  clones and 16 throwing-cleanup cases. Grouped/single materials, UV/UV1/normals,
  object transforms, motion/rest/recovery and deliberately stale object bounds
  are exercised without changing original geometry/object bounds.
- 30 public XML resources across all ten topologies, sync/async/bound skeleton,
  180 native named PropertyBinding updates and 30 independent clones. Literal
  __proto__/constructor/toString/hasOwnProperty, empty and duplicate names pass.
  Another 240 ID/destination guards cover all original/skeletal drawable families.

Integrated Chromium/SwiftShader evidence passes 1,920 exact nonempty whole-frame
comparisons, including 960 public XML RTT captures and 240 changed-animation
witnesses, plus 6,300 independent native-control picking probes. The fixture
uses all ten topologies, absent/empty/generated/generated-zero index modes,
static/pose/morph/skeletal resources, ordinary/static/explicit-instance managers
and rest/motion. Generated positive lists on a nonindexed base retain the
documented [safe extension boundary](PRIMITIVE-TOPOLOGIES.md), not a claim that
the pinned OGRE XML reader accepts that input. The same fixture qualifies 240
native ordinary clones and 2,100 clone picking probes, including triangles and
skeletal points/lines as well as morph-only objects. Clone evaluation uses shared
native skeleton binding and detached current morph values, not resource-controller
retargeting or private generated-view relationships.

An initial triangle-corner fixture encountered native Ray.intersectSphere
roundoff at an exactly tangent tight sphere; source morph and baked reference
spheres legitimately differ. Triangle integration therefore probes independent
face barycentres, while point/line probes retain source vertex positions. No
epsilon/tolerance was added or failed assertion relaxed. A separate transformed
corner diagnostic confirmed why the snapshot should not introduce another
optional box gate. Native triangle-boundary numerical behavior is not claimed
fixed by this bridge.

The unchanged full suite remains 680/707 with 27 failures/no skips; JSDoc builds.
New formal regressions/coverage stay deferred, not waived. GPU material arrays,
additional passes/schemes, stencil/shadow picking combinations, arbitrary
controller/clone/JSON/device/source behavior and complete spatial XML/V2 remain
open. These diagnostics qualify the stated paths, not complete V2 compatibility.

## Earlier weighted integration

## Integrated drawable and material binding

Development evidence, 2026-10-07; new automated regressions/coverage remain
deferred, not waived. Skeleton conversion now preserves the original drawable's
native TRS/manual matrices, visibility, layer mask, queue, culling/shadow flags,
draw/shadow hooks, custom depth/distance materials, children and live morph
arrays. UUID-bound animation targets and primary child order remain stable.
Replacement shells are constructed before influences, bones, parenting and the
public source-state helper change. Late material-clone failure disposes only
fresh adapted variants and retains the original thrown value, even undefined.
Invalid source influence mappings precede graph-parent identity validation.
This construction barrier does not undo arbitrary application event-listener or
native-method side effects during the subsequent successful graph commit.

Skinned point bindings accept dense nonempty material arrays, retain slot shape
and share repeated-slot variants. Sparse/nonmaterial arrays reject before cloning.
Private shader lineage replaces the forgeable `userData.ogrePointSkinning` check;
that field is descriptive only. `cloneMaterial` retains the private transform,
so vertex-colour variants do not inject the point skinning chunks twice. A custom
shader containing skinning declarations but missing either execution chunk now
rejects explicitly. Raw custom program translation remains an external-resource
concern; these checks do not prove arbitrary shader semantics.

The loader prepares vertex colours per material slot and on additional passes,
including points, lines and triangles. Caller materials remain untouched.
Sources are the pinned Three.js r160
[Object3D copy contract](https://github.com/mrdoob/three.js/blob/r160/src/core/Object3D.js),
[SkinnedMesh binding](https://github.com/mrdoob/three.js/blob/r160/src/objects/SkinnedMesh.js)
and [native point shader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderLib/points.glsl.js).
No dependency source is patched or copied.

Eighteen transient CPU cases pass: eight topology/slot binding configurations,
forged metadata, malformed arrays, incomplete shaders, material cleanup and two
late binding failures preserving original graphs, handles and borrowed materials,
plus a throwing cache-key/cleanup preserving thrown undefined and borrowed inputs.
192 whole-frame Chromium/SwiftShader comparisons pass against independently
posed unskinned native controls: triangle/line-list/line-strip/points, grouped or
single slots, extra passes, both projections, rest/motion/recovery and zero/nonzero
morph influences; no empty-reference passes and GL0. This fixture directly
assembles XML-decoded skeleton data with native drawable state, not a whole-scene
clone/JSON/adapter qualification. The unchanged selected existing tests report
51/52; the pre-existing double-precision rotation expectation at 1e-12 still
fails under source Float32 angles. No assertion was relaxed. Full source/device,
clone/rehydration and final release qualification remain open.
The prior public XML mesh/skeleton/generated-LOD colour diagnostics replay720/720
and combined native vertex/skeletal/manual-LOD/nested real stencil shadows48/48,
GL0. These unchanged controls establish non-regression of those paths, not whole
format completeness or cross-device parity.

Weighted `line_list` and `line_strip` submeshes now bind their skeleton instead
of failing. `SkinnedLine` retains native SkinnedMesh binding/animation behavior,
but marks itself as a line for WebGL draw dispatch. It is not a triangle mesh.
Native line/basic shader skinning chunks provide the deformation path.

Raycasting evaluates the current deformed vertices into temporary geometry,
uses Three.js line thresholds, and restores hit object identity. Temporary buffers
are disposed in a finally block; original shared vertex buffers remain unchanged.
Cloning preserves line-strip versus line-list topology and native skeleton sharing.

The WebGL fixture loads a scene, weighted mesh and skeleton asynchronously from
a raw-resource archive adapter, renders both line topologies with LineBasicMaterial,
and checks old/new pixel positions after moving the XML bone.

Weighted point lists now use SkinnedPoints with native point draw dispatch.
PointsMaterial receives the missing skinning chunks through a cloned material;
existing compile hooks and cache keys are preserved. Raycasting and clone binding
are tested, including multipass material adaptation. The asynchronous WebGL
fixture also verifies point deformation with native PointsMaterial, five-pixel
point size and old/new position probes. Full material/LOD combinations remain
to qualify. This is not yet a claim of
complete animated-topology support.
