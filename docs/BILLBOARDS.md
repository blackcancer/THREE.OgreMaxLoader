# Billboard XML behavior and qualification

The historical [OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
(`LoadBillboardSet`, `LoadBillboard`) and
[OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
(`LoadBillboardSet`, `LoadBillboard`, `CreateBillboardSet`) establish the fields
below. Shared numeric/vector/colour/rectangle decoding follows
[OgreMaxUtilities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx).
The [OGRE BillboardSet API](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_billboard_set.html)
documents the 20-slot constructor pool. These references describe that reader;
they do not establish every exporter-version extension or renderer combination.
Portions of this work provided by OgreMax (www.ogremax.com).

## Source RGBA streams and adapted programs (development 2026-10-07)

OgreMax colourDiffuse now creates normalized logical RGBA8 colour attributes on
all four quad vertices, including white when the field is absent. The final
setter wins; every earlier setter still validates before resource effects.
Packing shares the mesh/colour-UV converter: Float32 input and multiplication
by255, then truncation. Sparse RGB defaults to zero and alpha to one. Out-of-range
components deliberately reject undefined uint8 casts rather than clamp/wrap.
Evidence: pinned
[BillboardSet::genQuadVertices](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreBillboardSet.cpp)
and [ColourValue](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreColourValue.cpp),
plus the published OgreMax colour reader linked above.

The XML colour no longer replaces a pass's material colour/opacity or infers
transparent blending from alpha. Built-in Three.js materials multiply their
enabled vertex RGBA by their own material/texture values. Native NoBlending,
explicit alpha blending, alpha rejection, extra passes and selected RTT schemes
keep their own policy. ShaderMaterial/RawShaderMaterial flags remain declared
by the supplied program: attributes are available without forcing Three.js to
inject a duplicate colour declaration. This rule also applies to coloured mesh
pass/scheme preparation. Shader clipping/lighting/material tracking remains the
program's contract, not an automatic OGRE GPU compiler. DotScene retains its
preceding material-colour/opacity compatibility path.

Generated billboard geometry now publishes BufferGeometry data. Native
geometry clone/JSON therefore preserves pivot positions, custom UVs and RGBA,
instead of regenerating a PlaneGeometry recipe and losing edited attributes.
The temporary primitive is disposed immediately; owned final buffers and
borrowed material/texture lifetimes remain separate. Whole-Object3D callback/
controller reconstruction is not supplied by this geometry-data change.

Transient evidence: 1,965 CPU checks pass:768 independent compiled-C++ packing
threshold/neighbour cases,1,127 public scene/model, strict/permissive, RGBA,
borrowed-state, nested-scheme and no-I/O checks,16 DotScene/buffer/helper checks,
42 supplied-program flag checks and12 native geometry JSON checks. An initial
geometry-loader diagnostic incorrectly passed a procedural recipe directly to
BufferGeometryLoader; inspection also exposed the real loss of custom data in
that recipe. Publishing final buffer data fixes native geometry serialization.

2,880 WebGL frames match independent native vertex/UV/view controls exactly,
GL0/no page errors: ordinary/vertical/reflected XML RTT, built-in Basic/Phong,
custom ShaderMaterial, extra passes/schemes, alpha blending/rejection and final
ShaderMaterial enabled-colour/RawShaderMaterial explicit-declaration cases.
2,497 references are nonempty;383 clipped/out-of-view/alpha-rejected controls
are empty and matching, not visible witnesses. The final720 buffer/program-flag
frames pass after buffer publication. The first custom-program run had80 GL
errors: the loader and diagnostic control both forced vertex-colour flags,
causing duplicate declarations. Both now respect the supplied native program
contract; failures were not waived or changed into successful empty frames.

Final unchanged suite680/707,27 failures/no skips
(`/tmp/ogre-billboard-rgba-buffer-final-suite.log`); no assertion or gate changed.
One additional opacity oracle still expects XML alpha to replace material opacity;
the temporary-resource count now observes4 disposals rather than3. The preceding
repeated-colour oracle also still expects material replacement. These require
formal qualification, not a release PASS. JSDoc/syntax/diff checks pass. New
formal tests/coverage remain deferred; full renderer/exporter/spatial XML and
final V2 release qualification remain open.

## Source axes, camera frames and vertex spin (development 2026-10-07)

The five OgreMax modes now follow the selective normalization in pinned
[BillboardSet::_notifyCurrentCamera/genBillboardAxes/genQuadVertices](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreBillboardSet.cpp).
Common direction/up setters retain their supplied vectors, as documented in
[BillboardSet.h](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreBillboardSet.h).
Local construction is independently authored, not copied dependency code.

| Mode | Source X/Y construction |
| --- | --- |
| point, ordinary facing | Raw local camera quaternion rotates unit X and Y; no normalization. |
| point, accurate facing | Normalize pivot-minus-camera direction and its cross with raw camera Y; recompute Y from X cross direction. |
| oriented common/self | Normalize direction-to-camera cross retained direction for X; retain raw direction as Y. |
| perpendicular common | Retain up cross direction for X and direction cross X for Y, without normalization. |
| perpendicular self | Normalize X only; retain direction cross X as Y. |

Camera orientation converts through inverse owner orientation, not a scaled
inverse world matrix. Camera position converts separately through inverse
orientation and derived scale, following pinned
[Node::convertWorldToLocalOrientation/Position](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreNode.cpp).
Imported vertical camera quaternions and reflected RTT orientation carriers keep
their raw source magnitude; inverse-view columns are not a substitute. Source
camera eye access is shared by transparency, sky placement, LOD and distance
filtering, while native/manual cameras retain their own position semantics.

Vertex spin now rigidly rotates offsets about the negative quad normal derived
from source diagonals. Positive native Z spin had the opposite sign, and
multiplying a skewed basis by Z rotation changed its offset lengths. Texture
spin retains its independent positive UV rotation. Quaternion children use raw
source rotation-to-angle semantics, including zero vector part selecting zero
angle. Source vectors decode Float32, including overwritten vectors; DotScene
retains first-child/double/normalized and deterministic-axis compatibility.
Scalar dimensions and UV values retain their preceding numerical policy.

Parallel dynamic facing collapses source axes rather than inventing a visible
fallback quad. Singular owner scale and overflowing derived frames reject before
draw-time matrix publication; valid input can recover on the following update.
Source sort keys round to Float32 before stable ordering and reject overflow
before replacing ranks. Camera-aware group/individual bounds conservatively
include raw axis lengths before native culling, including additional passes.
Public scene and enclosing-graph billboard preparation supply the current view.

Transient development diagnostics: 2,737 CPU checks pass (2,705 independent
array-math vertices/bounds/DOM/recovery checks, 24 public sync/async strict/
permissive no-I/O checks and eight sort/angle/DotScene compatibility checks).
720 ordinary/vertical/reflected XML RTT frames plus 720 additional-pass/alternate
technique frames match independently constructed native geometry, UV and view
controls exactly; GL0/no page errors. Of 1,440 frames, 1,308 reference images
are nonempty; 132 clipped/out-of-view reference images are empty and match, not
counted as visible witnesses. Both projections, all five modes, both facing/spin
policies, nonuniform owner scale and three camera-motion phases are exercised.
The initial RTT fixture incorrectly used a node name for a movable reference;
correcting that fixture to a camera object allowed the comparisons to run.

Full unchanged suite is 682/707 with 25 failures, no skipped tests
(`/tmp/ogre-billboard-source-final-suite.log`). Two additional assertions retain
the preceding positive vertex-spin/double-vector rules; no assertion or coverage
gate was changed. JSDoc generation, syntax and tracked diff checks pass. New
formal tests/coverage remain deferred. Native clone/JSON callback reconstruction,
arbitrary program/material colour semantics, exact all-operation float arithmetic,
device/exporter versions and complete XML/release qualification remain open.

## Cross-object transparent ordering (development, new tests deferred)

The source [BillboardSet implementation](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreBillboardSet.cpp)
uses the parent node's squared view depth and visits one renderable. Native quad
draws now emulate that ordering boundary: each transparent set sorts from its
owner origin among other transparent source renderables in the same XML queue/
priority. It submits every transparent quad of the first pass before those of
the next pass, retaining XML order or the current camera-dependent internal sort.
Sets no longer interleave their quads with another set or ordinary surface.
Additional mesh/line/point passes share their primary depth/extrema and queue,
rather than acquiring an independent key and incrementing source priority.
Runtime quad queue overrides remain separate buckets. Opaque slots keep native
partition membership; this is not a new OGRE material-classification compiler.

Scene preparation synchronizes current pass geometry/flags before the final
transparent ranks, so subsequent pass synchronization cannot erase those ranks.
The public updateOgreBillboards helper also updates cross-object ranks in an
application-owned enclosing graph. No renderer/prototype patch, source material
mutation or merged native draw call is introduced. The original per-quad culling,
facing, shadows and ownership remain; complete single-draw performance parity is
not claimed. Custom renderer sort callbacks can override this contract.

Development verification (2026-10-07, private 2.0.0-alpha.1): twelve transient
CPU checks cover internal/pass-major contiguity, movement, camera reversal,
queue overrides, opaque/mixed slots, extrema/depth mode, idempotency and invalid
numeric queue/depth. One hundred twenty-eight nonempty exact whole-frame native
WebGL controls cover two sets plus an ordinary surface, sorted/unsorted XML,
both projections, primary/multiple passes, priorities, four motion/view phases
and direct/enclosing application scene routes; GL0/no page errors. Existing
extremes/billboards/batches/material tests are52/53 with one unchanged material
diagnostic-count oracle failure. New formal tests and final blocking coverage
remain deferred, not waived. The expanded replay including loader tests is
103/106, retaining that material failure and two known texture/disposal failures.
RTT/custom-program/device and full exporter-version
combinations remain qualification work.

## Complete pass streams (development, new tests deferred)

The common installer now creates all selected pass layers on quads, planes,
decoded external drawables and final batch outputs. The source RGBA follow-up
above replaces OgreMax material-colour/opacity decoration with vertex data while
preserving the independent DotScene path. Private transform lineage remains
idempotent after fog/light preparation. New scheme decorations
are scoped owned clones and release after source bindings/visibility restore.
This retains the existing colour mapping, not arbitrary OGRE vertex-colour parity.

Each layer invokes the primary drawable's callback, then copies its actual
draw-time world matrix before model-view calculation. Geometry, morph weights,
instance buffers/counts, layers, receipt and ordering stay live. Extra layers do
not cast duplicate native shadows or add independent native ray hits. Pass-library
edits need explicit reinstallation and runtime preparation; private callbacks and
decorators are not reconstructed by native clone/JSON.

CPU diagnostics cover grouped absent slots, count/mask sharing, idempotency,
draw-time facing, alpha retention, invalid-library/scheme rollback and explicit
static/instanced one-primary/one-layer outputs. Four Chromium cases across
orthographic/perspective and axial/oblique views render two-pass main
RGB52/102/153 and three-pass mirror RGB78/153/230, with equal facing matrices at
main drawing, retained alpha 0.5/output target and GL0/no page errors. A same-node
mirror/billboard control intentionally renders empty: hideRenderObject hides the
reference node's direct peers. The corrected control uses separate XML nodes.
These diagnostics are not the postponed automated suite or full device parity.

## Set fields

| Field | Reader default or rule | Loader behavior and evidence |
| --- | --- | --- |
| `name`, `id`, `material` | Empty strings | Object name, raw source data and material resolution; public model/scene fixtures |
| `width`, `height` | 10 each | Positive default dimensions, validated even for an empty set or when a billboard overrides them |
| `type` | `point` | Point, common/self-oriented and common/self-perpendicular bases; CPU basis tests and five WebGL facing pixels |
| `origin` | `center` | Nine OGRE pivots; CPU geometry/pivot and conservative-bound tests |
| `rotationType` | `vertex` | Vertex or texture-coordinate rotation; CPU matrix and non-square UV assertions |
| `poolSize` | Scene reader: 0; only positive values call `setPoolSize` | Omitted/zero preserves the initial 20 slots; the default honors smaller explicit capacities, while ogre1.8 retains at least twenty slots |
| `autoExtendPool` | true | A fixed pool rejects overflow before construction with `E_RANGE`; CPU cases at 20/21 and 2/3 slots |
| `cullIndividual` | false | Shared set bound or mode-specific per-quad bounds, see [visibility](#set-visibility-and-shadow-views). CPU motion/bounds and WebGL draw counts |
| `sort` | false | Source-order or direction/distance back-to-front ranks; CPU camera reversal and front/back WebGL overlap pixels |
| `accurateFacing` | false | Camera-position-facing rather than view-direction-facing; CPU camera/basis tests |
| `queryFlags`, `visibilityFlags` | 0: leave OGRE engine defaults | Applied to each quad's raycast and Three.js layers through `renderFlags`; see [flags](FLAGS.md) |
| `visible` | Reader visibility parser, default visible | Set visibility; inherited scene-node visibility remains effective |
| `renderQueue` | Empty selects main (50) | Applied to each quad, including source-order/sort fractions; see [flags](FLAGS.md) |
| `renderingDistance` | 0: unlimited | Optional `renderAtDistance` integration; see [distance constraints](FLAGS.md) |
| `commonDirection`, `commonUpVector` children | Engine/model defaults, initially +Z/+Y | OgreMax parses all repetitions, retaining the final XYZ vectors. CPU final-axis and repeated-scene/model WebGL fixtures prove their effect |
| `userDataReference`, `userData`, `noteTracks`, `customParameters` | Shared reader rules | [Application-data and shader-binding contract](ADAPTERS.md) |

The model reader additionally reads `receiveShadows`; the scene reader does
not do so in `LoadBillboardSet`. This loader accepts it in both paths as an
extension. `castShadows`, `renderQueuePriority`, set transforms and the two
extra `centerleft`/`centerright` origin aliases are also loader extensions.
Spelling validation accepts the declared extensions explicitly and diagnoses
other names in permissive mode or rejects them with `E_UNSUPPORTED` in strict mode.

Every pool size is validated, including with automatic extension enabled.
Negative, fractional, nonnumeric and above-32-bit values fail. A fixed-pool
overflow is an intentional structured error rather than reproducing the
historical reader's unchecked null billboard result.

## Billboard fields

| Field | Reader default or rule | Loader behavior and evidence |
| --- | --- | --- |
| `width`, `height` | 0 each; apply individual dimensions only if **both** are nonzero | OgreMax inherits both set dimensions when either is absent/zero. CPU five-case matrix and WebGL width/height/both-override pixels |
| `rotation` attribute | 0 radians | Initial scalar angle; a rotation child replaces it. CPU rotation and repeated-set WebGL fixture |
| `position` child | Zero XYZ; omitted components become zero | Every OgreMax child replaces the whole vector; CPU repeated fields and WebGL offscreen-to-onscreen fixtures |
| `rotation` child | Shared OgreMax quaternion/axis-angle/Euler decoder | Reader converts its quaternion to an unsigned angle and ignores the axis for the billboard spin. Every child replaces the previous angle |
| `colourDiffuse` child | Absent: white billboard colour; explicit sparse RGB defaults to 0 and alpha to 1 | Final source colour becomes normalized RGBA8 vertex data; each pass retains its own material colour/opacity/blend settings. DotScene keeps the preceding material path; see source RGBA evidence above. |
| `texCoordRectangle` child | `left`, `top`, `right`, `bottom` each default to 0 | Final rectangle is used only if both extents are nonzero. Otherwise the default full range is used, including when a final empty rectangle replaces an earlier custom one |

Negative rectangle extents are legal in the OgreMax reader: they mirror the
texture. They are not treated as malformed input. CPU endpoint assertions
and a red/blue atlas WebGL pixel qualify mirroring, partial rectangles,
zero-area rectangles and empty final resets. Nonfinite/nonnumeric coordinates
still fail. Negative dimensions and alpha outside [0,1] are intentionally
rejected as invalid rendering inputs. Malformed overwritten position,
rotation, colour and rectangle values fail instead of being hidden by a later
valid value.

`billboard/@name`, `@id` and `direction` are loader extensions. The historical
scene/model `LoadBillboard` functions do not read them. Self-direction fixtures
qualify the extension independently of source-reader parity.

## Custom shader parameters

The published reader calls `SetCustomParameters` on the billboard set after
reading its final custom-parameter vector. Each imported quad now inherits that
set's effective IDs through the explicit [shader uniform mapping](ADAPTERS.md).
CPU tests verify repeated-block replacement, live mutation, facing-callback
preservation, no outer-node inheritance and adapter-source uniform isolation.
The `billboardCustomParameterPixels` browser fixture shares one material across
two sets: red/green pixels become blue/green after changing only the first set's
vector. Mapped records are isolated in loader-created material variants;
unmapped application uniforms and samplers remain shared and live.

## DotScene and remaining work

`sceneDialect='dotscene'` retains the first child of each field family and
independent width/height overrides. The pinned DotScene DTD has a smaller
billboard field set; texture rectangles and pool/facing controls are extensions
there. Its existing rectangle extension defaults right/bottom to 1 and rejects
inversion. CPU dialect assertions and the first-position WebGL fixture keep
these contracts distinct. XML models use OgreMax semantics.

Evidence is in `test/billboards.test.js`, `test/scene.test.js` and the
`billboardSourcePixels` assertions in `test/browser.mjs`. Ten rendered cases
cover repeated scene/model setters, the DotScene first-child path, joint
dimensions and default/mirrored UV rectangles. The existing generic scene
test's isolated-width expectation was corrected from 2 to the reader's inherited
10; its input remains an isolated-width case. The non-square rotation fixture
now declares a nonzero rectangle width, as the OgreMax reader requires.

One OGRE BillboardSet is a single renderable, whereas the current loader uses
one Mesh per billboard. The cross-object ordering integration above preserves
contiguous transparent composition without merging draws. Arbitrary adapted
shader/material colour handling, lighting/shadow combinations and attachment
lifecycle still require implementation or positive qualification. These
fixtures do not close the global v2 release gate.

## Shared CPU preflight

Default/selected dimensions must remain positive finite Float32; selected positions
and final rotated UV corners must fit Float32. Scalar dimension/UV guards preserve
accepted values without quantization. The source-frame follow-up above now rounds
OgreMax vectors to Float32 and rejects overflowing overwritten vectors before
resource effects; the preceding unrounded-vector test expectation is explicitly
nonconforming pending formal qualification. Ignored single-dimension overrides
and zero-area rectangle resets retain their selection contract. DotScene remains distinct. Arbitrary
combined parent transforms, colour radiance and all device limits remain open.

`readBillboardValues` now serves both construction and [drawable preflight](DRAWABLE-XML.md).
It returns a detached transform/data group and owned quad records without geometry,
materials or resource lookups. Existing source pool/dimension/axis/rotation/rectangle/
colour/alpha selection remains shared rather than duplicated. Public malformed
definitions, including empty sets with invalid flags, reject before target/archive/
material effects. Material-dependent opacity still validates after resolution;
this is not a whole-GPU/format/lifecycle guarantee. Checked identities avoid duplicate
warnings while strict checks and resource prototype behavior remain intact.

## Set visibility and shadow views

Set `loader.billboardMode = 'ogre1.8'` before loading a scene or model to
select the historical pool and distance behavior. The configuration is
captured before asynchronous resource lookup. DotScene retains its defaults.

- The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2836)
  creates the set first. [SceneManager](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/include/OgreSceneManager.h)
  supplies twenty slots. [BillboardSet](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreBillboardSet.cpp)
  only grows that pool. With auto-extension disabled, an explicit size of two
  accepts twenty entries in this mode. The twenty-first rejects with E_RANGE.
- Managed rendering measures distance from the set origin to the LOD camera.
  Each pivot expands the local box by the larger default dimension on all
  axes. The farthest box corner gives the radius before applying the largest
  derived scale, following [MovableObject](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreMovableObject.cpp).
  Individual size overrides leave this radius unchanged. Focused texture
  shadows and scene queries use the same local box. The distance boundary
  includes equality and zero disables the cutoff.
- With `cullIndividual="true"`, the sphere at each transformed pivot uses
  the larger selected dimension in converted scene units. Parent scale
  affects the pivot, leaving this radius unchanged. Group frustum culling
  still uses a conservative shared sphere in Three.js. This can submit extra
  draws near the frustum edges compared with OGRE's scene manager.
- The default `'conservative'` retains explicit small pool sizes, per-quad
  distance cutoffs and conservative frustum spheres.

Both modes align explicit OgreMax billboard casters to each configured native
texture shadow view. [WebGLShadowMap r160](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js)
submits depth and distance draws without calling the ordinary pre-render hook.
The loader therefore updates the world, model-view and normal matrices during
submission and restores them on return or failure. Custom receiver overlays
use the ordinary or render-texture view. Application pre-render hooks are
not replayed. A custom projection that bakes its view into the projection
matrix supplies only the remaining camera pose for facing. Stencil volumes
and arbitrary application replacements of native shadow rendering are outside
this verification.
