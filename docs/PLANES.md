# Plane XML geometry

Development now installs complete selected material streams on XML planes, not
only entity submeshes. Layers share geometry and live draw state, with no duplicate
native shadow casters/ray hits. Eight Chromium stencil/mirror diagnostics now use
automatically installed plane layers, retaining expected pixels and output/clip
restoration with GL0. New tests remain deferred, and arbitrary material/controller
combinations remain unqualified. See [pass development](BILLBOARDS.md).

The published [OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
pass normal, distance, up vector, dimensions, segmentation, UV and buffer settings
to OGRE's plane generator. The pinned
[PrefabFactory::loadManualPlane source](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePrefabFactory.cpp)
defines the following geometry behavior.

## Constructor/default basis batch

The published [OgreMaxTypes.hpp](https://chinese.drivehq.com/folder/p4906403/1245194823.aspx)
initializes PlaneParameters normal to zero and upVector to +Z. Both source readers
use these parameters: an omitted up vector is therefore +Z, **not** an automatically
chosen orthogonal frame. The loader now applies this default wherever it forms a
nondegenerate source basis. This changes both geometry/UV orientation and, for
oblique normals, the source skew footprint. Explicit up vectors still win, repeated
vectors use the final source setter, and DotScene keeps its separate automatic frame.

| Setting after LoadPlane | Source value / local contract |
| --- | --- |
| Omitted normal | Zero; rejected locally before allocation |
| Omitted upVector | +Z; X = normalized (+Z cross unit normal), Y = +Z without projection |
| width / height | 10 / 10, assigned by LoadPlane |
| segments / UV sets / tiles | 1 / 1 / 1, assigned by LoadPlane rather than its raw zero constructor fields |
| normals / movablePlane / castShadows | true / true / true |
| Explicit zero or parallel upVector | E_FORMAT before geometry/material allocation |
| Normal parallel to omitted +Z | Source generator rejects; local automatic-frame compatibility extension is retained and marked `userData.ogrePlaneDefaultUpFallback=true` |

The final row is deliberately **not** source equivalence: many historical project
fixtures/callers use a +Z-facing plane without upVector. They keep their previous
automatic basis, now with an inspectable/clone-retained extension marker. Supply an
explicit valid up vector for source-defined geometry. Strict mode still governs
unknown XML fields; it does not remove this established compatibility extension.

Five CPU regressions qualify independent vertices/normals/UVs on signed axes and
an oblique normal, explicit-default equivalence, DOM immutability, the extension
marker/clones, DotScene isolation, invalid vectors/bases before allocation/retry,
scene/model sync/async policies/modes, nested model/host isolation and replaced
model descriptions without discarded/kept dependency I/O on failure. The existing
rollback assertion now proves that an explicit parallel basis allocates nothing,
rather than requiring a late geometry disposal. A 336-pixel/84-draw WebGL matrix
qualifies five normals, omitted/explicit defaults, both readers/projections/modes
and independent four-colour UV quadrants, with a distinct DotScene control.
These prove constructor/basis cases, not all versioned XML or movable-plane/RTT/
shader/device/controller combinations.

## XML field validation

The shared CPU decoder now also participates in [drawable preflight](DRAWABLE-XML.md)
before public targets/archives/material dependencies. Selected source values,
flags/data and combined Float32 corner overflow reject without geometry/material
allocation. Strict checks remain active; checked identities avoid duplicate warnings.
Other families, borrowed resources and exhaustive precision retain separate gates.

`validatePlaneXML()` checks the reader's direct scalar fields, normal/upVector,
buffer policies and application-data child names before allocating geometry or
resolving a material. Every vector occurrence is checked structurally, including
ones replaced by later setters or skipped by DotScene's first-child selection.
Unknown names retain a complete permissive diagnostic; strict mode fails with
`E_UNSUPPORTED`. Queue priority remains a local compatibility extension.

A plane is attached to its owner, not populated as a scene node. Direct
position/rotation/scale children are not setters in the published plane reader;
use the parent node or bone attachment for those transforms. Geometry offset
along the normal is controlled by `distance`, as described below.
Two CPU tests cover seven malformed field families in both dialects, replaced
vectors, no geometry allocation on strict failure and public scene/model loads,
including an overwritten model attachment. The model attachment WebGL distractor
uses source `distance=-1` rather than an ignored plane position child.

## Geometry behavior

| Field | Source rule and loader evidence |
| --- | --- |
| `normal`, `distance` | The geometry Z basis is normalized, but translation is **raw normal × -distance**. Positive/negative nonunit CPU centres and scene/model occlusion pixels qualify this distinction. |
| `upVector` | Omitted OgreMax value is source +Z. Normalize independently; X is normalized up × Z. OGRE does not recompute Y to make an orthogonal frame. CPU skew/default vertices and scene/model footprint/UV pixels qualify this behavior; omitted-parallel fallback remains an explicit local extension above. |
| `normals` | Default true. The stream contains the normalized source Z direction, not an inverse-transpose normal of the skew frame. Direct buffer assertions and adapted-shader scene/model pixels prove this. False removes the stream. |
| `xSegments`, `ySegments` | Default one each; positive integers. Source maximum is `(xSegments+1)*(ySegments+1) <= 65536`. The exact 65536-vertex boundary passes; excess fails with `E_RANGE` before allocation. |
| `width`, `height` | Default ten each; positive finite float32-compatible dimensions. |
| `uTile`, `vTile`, `numTexCoordSets` | Tiles default one. Zero to eight independent UV streams are supported; existing CPU tests qualify tiling/count cases. |
| `movablePlane` | Default true. `userData.ogrePlane` retains raw normal and distance coefficients. RTT reflection retains these raw coefficients; only the separate clipping equation is normalized. The source raw-normal translation and equation must not be conflated with a normalized mathematical plane. |

OgreMax repeated normal/up children select the final vector, but malformed,
zero and float32-overflow entries fail even when overwritten. Dimensions, tiles
and translation overflow fail before geometry allocation. A combined finite
basis/translation that produces nonfinite float32 vertices fails after allocation;
a public-loader regression proves geometry rollback without disposing the
caller-owned material.

The DotScene compatibility dialect keeps first-child selection, unit-normal
distance and an orthogonalized up basis. These are kept distinct from the source
OgreMax behavior. The source vertex budget applies to both loader paths.

Eight `sourcePlanePixels` WebGL assertions cover positive/negative nonunit
distances, visible skew centres/footprints and direct normal streams for both
scene and model roots. Omitted normal/up defaults now have constructor evidence and
the cases above. Movable-plane mutation/clone/RTT interactions, all material combinations and
bit-exact source float execution remain unqualified. These fixtures do not prove
global XML completeness.

Movable unit-normal reflection equations now use derived orientation/position
without inherited scale, as in pinned MovablePlane. Live normal/distance edits
are re-read each update. CPU tests and four RTT WebGL pixels qualify this subset,
including invalid-data restoration/recovery; see [reflection rules](RENDER-TEXTURES.md).
Nonunit axis-aligned raw views, shader eye, winding and depth clipping now have
six additional RTT WebGL pixel assertions. Wider oblique/orthographic rendered views,
broader source-derived orientation interactions, cloning and broader RTT combinations
remain open; the matrix helper's CPU tests do not qualify all rendered cases.

## Live reflection and shadow equations

The [OgreMax scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L626-L641)
exposes both the named movable plane and the plane-optimal shadow receiver.
The corresponding loader exports return borrowed, mutable Three.js planes
in source coordinates. Unknown names or an inactive setup return undefined.

```js
import { getOgreMovablePlane, getOgreShadowOptimalPlane } from './OgreMaxLoader.js';

const mirror = getOgreMovablePlane(scene, 'surface');
const receiver = getOgreShadowOptimalPlane(scene);
if (mirror) mirror.constant = -200;
if (receiver) receiver.constant = -300;
scene.userData.updateOgreRenderTextures(renderer);
scene.userData.configureOgreShadows?.(renderer, camera);
```

For a unit +Y normal, 100 source units per metre and coordinate conversion
enabled, the mirror above sits two metres above its attachment. An owner
translated by +100 source units brings it to three metres. The loader
converts the signed local constant once, rotates the raw normal and then
subtracts the dot product with the derived position. This preserves
[OGRE's scale-independent local offset](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovablePlane.cpp#L68-L84).
The mirror geometry has its own source translation and scale. Editing the
equation affects reflection and clipping only.

A detached renderPlane uses the scene coordinate frame. Targets sharing its
renderObjectName read the same live coefficients. A plane declared by a
movable takes precedence. Detached bindings end when render textures are
disposed. A shadow receiver follows the scene frame even when import
conversion is disabled. The effective shadow configuration owns its plane.
Both lookups reject use after whole-scene disposal with E_RUNTIME.
Use clone() when taking a snapshot. Invalid coefficients raise E_FORMAT
during use and can be corrected in place before retrying. The loader checks
selected reflection source equations before clearing the first target.

Development verification on 2026-12-12 reproduced a mirror at 201 metres
instead of three before the unit correction. A temporary CPU probe checked
1,152 numeric results across three up axes, two unit scales, both conversion
settings, sync and async parsing, root motion and live edits. Separate cases
checked input overflow and underflow, invalid live edits, prototype-like
names, retry and repeated shadow blocks. Chromium and Firefox each passed
480 assertions per WebGL version (1 and 2). The runs measured the receiver
projection, checked two coloured markers across three reflection targets
and verified renderer restoration and GL error state.
