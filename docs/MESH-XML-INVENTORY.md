# OGRE mesh XML field inventory

Current development 2026-10-07: all ten operations now have native assembly,
including adjacency, generated LOD and animated static snapshots. See
[source encodings, evidence and limits](PRIMITIVE-TOPOLOGIES.md). Historical
six-topology evidence below is not the current implementation limit.

## Submesh texture aliases

The [OGRE 1.7.4 sources](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)
include the [legacy mesh DTD](reference/ogremeshxml-1.7.4.dtd).
`OgreXMLMeshSerializer.cpp` lines 781–784 and 1169–1184 read the first
`textures` block on each submesh. Place it before `faces`.

```xml
<textures>
  <texture alias="body" name="green.png"/>
  <texture alias="trim" name="gold.png"/>
</textures>
```

A named `texture_unit body` uses its name as an alias. An explicit
`texture_alias body` overrides the unit name. Anonymous units have no
automatic numeric alias. The first material-level `set_texture_alias`
for a given name supplies a script default. The last XML entry for that
exact name wins over the default. Explicit scene render-target assignments
remain authoritative. Missing or blank XML attributes fail before mesh
dependencies are requested. Unknown names have no rendering effect.

`OgreSubMesh.cpp` lines 155–202 define the derived material name and reuse.
The loader stores sorted pairs in `object.userData.ogreTextureAliases`.
It reuses the same derived library for equivalent tables within a load.
The key includes unmatched entries and avoids collisions from delimiters
in filenames. Derived native passes use the parsed script, including
alternate schemes and additional layers. Generated levels share these
materials. A later entity override selects its own material. Sidecar
lookup continues to use the original name.

For an adapted material, supply parallel arrays on each affected pass.

```js
pass.userData.ogreTextureAliases = ['body', 'trim'];
pass.userData.ogreTextureSlots = ['uniform:baseColour', 'uniform:edgeColour'];
```

Each binding targets an existing texture property, a sampler uniform or
an indexed sampler. Slot zero defaults to `map`. A null alias skips a unit.
For a GLSL `uniform sampler2D images[2]` declaration, use the following
bindings instead of the two scalar uniforms above.

```js
pass.uniforms.images = { value: [bodyTexture, trimTexture] };
pass.userData.ogreTextureSlots = ['uniform:images[0]', 'uniform:images[1]'];
```

Indices start at zero. Each selected entry must already contain a texture
or null. A missing element, a leading zero such as `[01]`, a negative
index or a non-texture value raises `E_ADAPTER`. Derived passes copy the
affected record and array, set `needsUpdate` on that record and retain
other textures by identity. The caller owns the original pass and images.
An XML render target on the same unit overrides the alias. This also
applies to projected bindings on derived passes. No request is made for
an alias image hidden by that assignment.

Converted script variants reuse unchanged unit textures by technique,
pass and unit. This preserves application edits, including UV transforms,
and shares a pending default image across variants. An image failure still
rejects the load if any reachable unit uses that image. Borrowed
materials stay caller-owned. Resource adapters remain responsible for
specialized animated and cubic source images and GPU programs.

`parse()` with a supplied library produces URL placeholders without I/O.
`parseAsync()` and `load()` resolve replacements through the material image
directory and resource locations. A default image replaced everywhere on
a scene-loaded script is never requested. A failed image still in use
rejects the operation. Standalone DotMaterialLoader loads resolve their
own defaults immediately.

## Pose identity and animation channels

The [OGRE XML converter](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
uses a mesh-wide pose list and distinct vertex-data handles. A pose or track
on shared data uses `target="mesh"` and handle zero. A dedicated target uses
its submesh index plus one. The loader rejects a dedicated target on shared
data or an overflowing 16-bit handle or pose reference with `E_RANGE`.
The existing DTD default for an omitted submesh index remains zero.

```js
import { getOgrePose } from './OgreMaxLoader.js';

const mesh = await loader.load('actor.mesh.xml');
const byName = getOgrePose(mesh, '0');
const first = getOgrePose(mesh, 0);
for (const draw of byName.objects) {
  draw.morphTargetInfluences[byName.slot] = 0.75;
}
```

A string selects the first exact name as in
[Mesh::getPoseIndex](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp).
The empty string covers both omitted and explicitly empty names. A number
selects a specific XML index, including later duplicates. Each result supplies
`index`, `name`, `targetHandle`, `slot` and `objects`. The slot is local to the
vertex data. The list contains all matching full-detail primary draws. Passes
and generated levels already share the original influences. The list is empty
for dormant shared data, empty geometry and poses superseded by absolute morphs.
Use the mesh root or its LOD wrapper. The serializable table on the mesh root
is `userData.ogrePoses`. A clone resolves its own children. Controller and clip
retargeting remain separate from this lookup.

[Three.js r160 PropertyBinding](https://github.com/mrdoob/three.js/blob/r160/src/animation/PropertyBinding.js)
consults the morph dictionary even when the track specifies a numeric index.
The loader reserves canonical unsigned decimal keys for their own local slots.
Other names keep native last-duplicate dictionary semantics. The XML name is
preserved in the table in all cases. Previously, names `1` and `0` on slots
zero and one caused the native mixer to move the wrong vertex channel.

The XML reader consumes position and normal siblings separately, accepting
both interleaved and grouped streams. Pose tracks consume only pose references.
Unexpected cross-type fields such as a pose reference on a morph key yield
`E_UNSUPPORTED` diagnostics, or reject in strict mode before mesh allocation.

Temporary development checks on 2026-12-12 covered 2,240 lookups, 1,568
deformations with both mixers, 252 invalid arguments and 44 additional XML
cases. Each Chromium and Firefox backend (WebGL1 and WebGL2) rendered 320
frames with 960 sampled pixels, testing repeated and numeric names, shared,
dedicated and skinned data, both projections and generated levels. These
fixtures exercise one active pose at a time. They do not establish unbounded
simultaneous GPU influences or replace permanent coverage.

## Simultaneous vertex influences

The [r160 WebGL morph uploader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLMorphtargets.js)
selects up to eight WebGL1 weights. The [vertex shader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/morphtarget_pars_vertex.glsl.js)
has four slots when normal animation is present. Choosing the largest weights
can drop small contributions that together move a vertex substantially.

Update actions and weights before calling `renderOgreScene` or
`renderAtDistance`. These helpers and XML render textures sample imported
channels on the CPU when the declared streams exceed that budget or the
attribute layout leaves fewer than eight available attributes. On WebGL2
the loader uses a conservative ceiling of 256 layers, reserves 64 vertex
uniform vectors and checks the packed texture area. The policy uses the
declared count so activating another pose does not switch programs mid-clip.

Relative channels add weighted offsets to the base. Absolute morph frames
contribute their weighted values plus the base times one minus the weight
sum. Signed weights remain signed. The source mixer's normal override and
skeletal transformations still run afterwards. Generated levels keep their
own indices. A temporary geometry is shared only by draws with the same
source geometry and influence array. Its buffers and bounds are rebuilt
for each native view and disposed on return, including failed draws. This
costs CPU time and buffer uploads proportional to the geometry. Nested views
read the original channels. Callbacks should avoid retaining temporary buffers
or changing animation state during a draw.

Direct `renderer.render` outside these scopes retains Three.js limits.
Unrelated application meshes and independently reconstructed geometries
keep their native rendering behavior. Custom shaders that read morph
attributes directly must also handle precomputed positions and normals.

## Transparent extrema and secondary views

The loader reads each `submesh_extremes/position` component as a finite
Float32. A finite decimal outside that range fails with `E_RANGE`, including
in a later, unused block. The first root block supplies the active points.
A later entry for one submesh replaces its list, even when empty.

For each transparent source draw the loader transforms all points with its
current world matrix and takes the minimum squared camera distance. The
origin supplies the fallback for an empty list. A skinned mesh uses the
entity frame even when its bones move. Set `camera.userData.ogreSortMode`
to `'depth'` for squared projection onto the camera's forward axis. The
default is `'distance'`. This follows the
[OGRE SubEntity](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSubEntity.cpp)
and [Node](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreNode.cpp)
paths. The older 1.8.1 implementation uses distance only. The arithmetic
rounds matrix and view operands, individual products, sums and differences
to Float32. This starts with the live Three.js matrices. It does not imply
identical upstream transform construction on every backend. At equal depth
the loader uses traversal order, avoiding native pointer-based tie breaks.

Secondary XML views and nested `renderOgreScene` calls restore the prior ranks
of every drawable they reordered. This includes pass shells and billboard
quads. The top-level main view retains its updated ranks. User-defined Three.js
group order and custom renderer comparators can still supersede per-draw order.
See [billboard composition](BILLBOARDS.md#cross-object-transparent-ordering-development-new-tests-deferred).

Development checks on 2026-12-12 used temporary fixtures. An independent C++
calculation compared 9,600 ranks across 240 views, including nearly equal
keys, both projections and both metrics. Both implementations received the
same binary64 coordinates before conversion to Float32. Direct decimal-to-float
parsing can differ at half-way values. Per browser, Chromium and Firefox each
passed the following WebGL2 controls.

- 64 pixel comparisons and 80 restored ranks for an XML skinned submesh,
  moving bone and parent, opposite cameras, one and two passes.
- 32 pixel comparisons and 72 restored ranks for directional and distance
  billboard ordering in a texture view and a nested scene render.
- 26 checks for 1D, 2D, cube and volume targets including a throwing render
  callback, recovery, implicit and explicit Default schemes, and 2D colour.

These checks do not replace the per-file coverage gate.

## Static geometry directional transforms

Development 2026-10-07, private 2.0.0-alpha.1: the common static snapshot path
now transforms normal, tangent and explicit binormal xyz with inverse scale,
normalization and rotation, retaining tangent w. This follows
[OGRE StaticGeometry::GeometryBucket::build](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreStaticGeometry.cpp).
Three.js's ordinary tangent applyMatrix4 uses forward scale and leaves custom
binormals untouched; it is not the source static direction rule. The bridge
uses the inverse-transpose matrix for nonsingular TRS and preserves native
position/bounds handling. General affine transforms are an extension, and a
singular matrix retains Three.js's finite zero-direction bridge rather than
reproducing source division by zero. Exact source floating-point/shear parity
is not claimed. UVs, packed colours and other custom streams remain unchanged.

All position/direction Float32 checks precede snapshot mutation, including
overflow that normalization could otherwise disguise as zero. Interleaved
neighbors and three-/four-component tangents are supported. The explicit batch
builder discards failed deformation/transform snapshots. Static consolidation
drains every temporary geometry after late clone/transform/merge failures,
preserves the first error despite throwing disposal observers and releases any
unpublished merged output when cleanup fails. Original geometries stay untouched.

Fourteen transient CPU checks cover nonuniform/negative/unit scales, rotation,
handedness, zero scale, layout/non-finite/late position overflow, tiny-scale
direction overflow, interleaved neighbors, consolidation and all-attempt cleanup.
Thirty-two exact nonempty public parseAsync XML WebGL frames cover explicit
static managers and entity/@static groups, both projections, three-/four-component
source tangents, nonuniform/negative scale and rotation. An independent shader
reads all three directional attributes; each source consolidates two members
into one visible draw. GL0/no page errors. Existing targeted regressions48/48
pass. The full existing CPU suite is689/707 with18 failures still to resolve/
qualify; this is not a global PASS. New formal tests/coverage remain deferred.
Animated binormal software semantics, arbitrary custom programs, dynamic
instancing, RTT/device/exporter combinations and source precision remain open.

## Integrated pose normals

Development 2026-10-07: source-aware mesh animation now finalizes sparse absolute
pose normals by accumulated vector length before skinning, without changing
native base/delta attributes. Original generated LODs and passes share live
normal streams; manual skeletal LODs plan independent streams atomically.
Native primary/additional/scheme materials receive the same privately marked
normal bridge, inactive before source evaluation. Baked static/instance geometry
snapshots include normal deformation and clear the copied override activation.
Sixty transient CPU checks and880 independent exact-RGBA native frames pass
(GL0); existing batch/skinned drawable tests33/33 and prior640 vertex-position
frames still pass. Expanded existing mesh/material/RTT/loader regressions124/132
retain eight failures; formal tests/coverage are deferred, not waived. See
[normal integration and remaining program/device/clone limits](SKELETON-BLENDING.md#pose-normals-shader-families-and-baked-snapshots).

## Packed colour streams

Development 2026-10-07. Diffuse `colour_diffuse/@value`, specular
`colour_specular/@value` and colour-typed `texcoord/@u` now share logical RGBA8
conversion. Native Uint8BufferAttributes are normalized, preserving the source's
packed bytes rather than unquantized Float32 colours. Both the parsed component
and multiplication by255 round to default Real Float32 before truncation; alpha
defaults to255 when RGB alone is supplied. Ordinary short/ubyte4 UV declarations
remain deliberately unnormalized. `colour`, `colour_argb`, `colour_abgr` retain
the bridge's logical RGBA channel contract; backend byte-order/legacy reader
quirks are not a reason to swap logical shader channels.

Primary behavior evidence: pinned
[XMLMeshSerializer::readGeometry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
and [ColourValue::getAsABGR](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreColourValue.cpp),
plus [Three r160 normalized attributes](https://github.com/mrdoob/three.js/blob/r160/src/core/BufferAttribute.js).
Strict decimal RGB/RGBA tokens and finite[0,1] values reject malformed input and
unsafe integer casts instead of preserving accidental HDR/hex/binary acceptance.
This guard is intentional; arbitrary source casts outside representable colour
range are not a portable format behavior.

A transient C++ Float32 reference qualifies768 thresholds/neighbours across the
five colour semantics. It found no changed legacy packed-UV byte at those valid
thresholds; the demonstrated correction is diffuse/specular quantization and
native normalized-byte storage, with unified conversion/validation.600 malformed
public operations fail before skeleton/material/image I/O and dispose partial
geometry once. CPU checks retain storage through clone/JSON, all eight UV channels
across four buffers, static merging and explicit instancing; RGB-only/zero alpha,
scientific decimal, signed-zero and underflow cases pass.720 Chromium frames
compare exact RGBA against independently built normalized-byte native controls,
covering diffuse/specular/eight UV attributes, shared/dedicated geometry, generated
LOD near/far, native GPU skinning rest/motion/recovery and both projections, GL0.
The custom programs read specular/UV streams explicitly; this does not imply
automatic OGRE material-program translation or all shadow/batch/device parity.

The October replay passed 59 of 61 checks. The two historical raw-array
expectations have since been reconciled with OGRE byte conversion in
`test/geometry.test.js`. For example, the normalized alpha getter returns
127/255 for an input of 0.5. The December Node replay passed 707 tests.

Same-name vertex/skeleton XML animations now publish one native clip/action with
skeletal state duration, as pinned Mesh::_initAnimationState specifies. Original
vertex durations remain effective through manual LOD composition and sampler
clones. Combined motion and real animated LOD shadow diagnostics are documented
in [LOD.md](LOD.md#shared-animation-states-and-animated-shadow-casters); this is
not complete weighted animation or clone/JSON qualification.

Integrated sync/async LOD resource development now validates all selected levels
before dependencies, builds synchronous generated levels and marks deferred
manual references explicitly. Generated geometry/pass views share deformation,
retain source index width and do not duplicate bones. Explicit empty face lists
select native non-indexed drawing; omitted lists are a documented safe extension.
CPU/Chromium evidence and remaining manual animation/clone/render gaps are in
[LOD.md](LOD.md#integrated-mesh-resource-assembly); this is not full XML closure.

Manual resources now share main native-action clocks/weights through assembled
clips and source-helper pose planning without sharing alternate bone/rest state.
Subset-name validation, explicit mesh-resource identity and missing-bone
attachment filtering are integrated with unload. CPU/64-frame Chromium evidence
and remaining full parity gates are in
[manual LOD integration](LOD.md#manual-animation-and-attachment-integration).

Development follow-up: mesh animation names/lengths now follow the pinned reader's
empty/zero omission defaults, while pose/morph key times remain required. Shared
skeletal assembly preflights every influence before graph/buffer changes.
Current CPU/Chromium evidence, the preserved precision-related failing assertion
and deferred qualification are recorded in
[SKELETON-XML-INVENTORY.md](SKELETON-XML-INVENTORY.md#source-defaults-precision-and-mesh-binding-follow-up).

## Query base bounds

Every converted geometry block contributes owned base min/max/radius to
`ogreMeshQueryBounds`, including unused shared vertices, matching XML readGeometry.
Null bounds stay explicitly empty without an invented renderable. Query helpers
use this static resource state separately from current skin/morph deformation;
clones/serialized JSON, public modes, shared/dedicated and attachment-radius
distinctions have tests. Native/dynamic/batch and optional skeleton-box policies
remain separate; see [generic query contract](SCENE-QUERIES.md).

## Empty-resource conversion and runtime batch

The pinned reader accepts absent/empty `submeshes` and explicitly zero-vertex
dedicated geometry. Its `readGeometry` returns before reading streams for count
zero. Five regressions in `empty-geometry.test.js` now qualify native zero-size
attributes/bounds, the six ordinary topologies qualified in that run with and without index buffers,
shared/dedicated consumers, public strict/permissive sync/async loading, immutable
DOM, invalid indices/weights/counts, no-I/O rejection, corrected retry, aliases,
native clones/JSON and independent visible submeshes. Source meshes with no
submeshes preserve clips and dormant positive-sized shared targets without
invented renderables or native undefined-child warnings.

Zero-vertex pose/morph targets still validate keys, offsets, references, types
and baseinfo. After validation, native bindings and GPU channels are removed:
zero-height morph textures must not be uploaded. Owned serializable
`ogreEmptyVertexAnimations` records retain converted tracks on each empty object;
live clips keep duration and other targets. A zero-count `sharedgeometry` does
not establish an animation handle in the source importer, so mesh-target poses/
tracks reject rather than inventing one. Empty shared render consumers can still
convert safely to zero-size native geometry; this is a non-rendering safeguard,
not evidence that a missing source shared handle can animate.

Empty manual/generated LOD bases retain source radius zero and the null-box
constructor endpoints +/-0.5, with `ogreLodBoundsNull` suppressing transformation
of those endpoints like source AxisAlignedBox. All four built-in strategies,
selection, clone independence and invalid live markers have CPU assertions.
The WebGL batch checks 464 pixels over 232 frames: static empty topologies and
moving populated neighbors, empty clips alongside active pose motion/rest, and
manual/generated LOD transitions across both projections. r160's zero-count
LINE_STRIP counter reports -1 (`count - 1`); its actual draw has zero vertices,
and pixel assertions verify no emitted geometry. This bookkeeping is not an
OGRE primitive-count equivalence claim.

Primary sources:
[XML importer/readGeometry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp),
[Mesh constructor](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L43),
[AxisAlignedBox null/transform/distance](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreAxisAlignedBox.h),
[distance strategies](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDistanceLodStrategy.cpp).
LOD animated bounds, shader/batch/shadow combinations, dynamic dormant rebinding,
null/zero-distance pixel singularities and exporter-version coverage remain open.

An omitted bone `weight` now contributes source zero rather than the DTD default
one. Both root/private overloads of
[XMLMeshSerializer::readBoneAssignments](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1244)
call `parseReal` without a fallback override;
[StringConverter::parseReal](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreStringConverter.h#L206)
defaults to zero. Explicit empty/malformed/nonfinite/negative/overflowing weights
still reject deliberately, and nonempty blocks with no positive influence at a
vertex remain invalid rather than generating degenerate skinning. Two CPU
regressions qualify direct/public modes, both policies, shared/dedicated ownership,
the legacy tag alias, immutable DOM, atomic attribute failure, pre-dependency
rejection, corrected retry and actual bone motion/rest recovery. Forty-eight
WebGL pixels/24 draws qualify both projections/layouts/tags, malformed retry,
ignored-bone isolation and native skinning recovery. Source omission defaults do
not close broader packed-weight/render/controller or version completeness gates.

Shared submeshes now reject private bone entries instead of overriding root
ownership, following
[SubMesh::addBoneAssignment](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSubMesh.cpp#L80).
An empty private block cannot hide root weights. Empty root/private XML bone
containers are unweighted no-ops, as in
[XMLMeshSerializer::readBoneAssignments](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1244),
not requests for all-zero skin buffers or missing skeleton dependencies. Nonempty
selected blocks still reject invalid or zero-only/underassigned vertices as human
errors. Two CPU regressions cover public policies/loading modes, rejection before
skeleton I/O, immutable DOM, all empty/absent ownership combinations and corrected
root-weight skinning. Forty-eight WebGL pixels/24 draws qualify error/retry,
shared/dedicated native and skinned rest/motion/recovery across both projections.
Broader ignored numeric data, skeleton/LOD/batch/shadow/controller and source-version
combinations remain separate gates.

Shared vertex data now remains a valid pose/morph target with no shared submesh
consumer, following
[Mesh::getVertexDataByTrackHandle](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L2240)
and [XMLMeshSerializer::readPoses](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1608).
An unattached material-free carrier applies the existing conversion/validation
rules. `root.userData.ogreDormantSharedVertexData` stores source handle zero,
BufferGeometry JSON and per-clip track records with owned pose reference lists.
Dormant tracks are excluded from live clips: no missing binding, extra graph
object/draw or dedicated deformation results. Three CPU regressions cover public
policies/string-document modes, clone/JSON metadata ownership, geometry recovery,
reference/type/count/baseinfo errors and retry, pose rebasing and independent
active/dormant types. Absolute morph positions/normals now reject Float32 overflow
before channel insertion, including dormant/inactive data. Thirty-two WebGL
pixels/16 draws qualify dormant pose/morph playback, independent active pose and
rest recovery in both projections. Dynamic consumer attachment/rebinding, complete
controller/clone/LOD/batch/shadow and source-version parity remain unqualified.

Omitted `usesharedvertices` now selects dedicated geometry, following
[XMLMeshSerializer::readSubMeshes](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L721)
and [StringConverter::parseBool's false fallback](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreStringConverter.h#L263),
not the DTD's `true` default. Only explicit true borrows shared positions/root
bone assignments. Existing shared-data fixtures now declare true explicitly;
their assertions remain intact. Two CPU regressions cover public policies,
sync/async string/document loading, omission/explicit values, presence/absence
of shared data, clone metadata, immutable DOM, missing dedicated geometry,
malformed flags, root-weight isolation, pose motion and failure/retry. Forty-eight
WebGL pixels/24 draws qualify geometry choice, valid pose targets and stop/restart
restoration in both projections. This does not qualify every ignored geometry,
shared animation/LOD/batch/shadow or broader resource/controller combination.

Whole-mesh field-spelling preflight now visits all 38 pinned DTD owners plus the
explicit `boneassignment`, root/submesh name and legacy LOD value extensions.
For each UV channel, both `texture_coord_dimensions_N` and the early exporter
spelling `texture_coords_dimensions_N` are accepted in strict mode. The
corrected spelling wins when both appear. OgreMax fixed the export spelling in
1.6.9. [Archived original change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
The shared grammar is checked automatically against every DTD element, attribute
and child edge. Four CPU regressions cover unknown attributes/children at all
owners, source-order/exact-once diagnostics, prototype-like and misplaced owners,
ignored containers, immutable DOM, public strict sync/async rejection before
allocation/dependency I/O, permissive positive geometry and standalone helpers.
All existing WebGL assertions remain the rendering evidence. This closes spelling
coverage for this pinned grammar, not DTD cardinality/order, required/numeric/enum
validation of ignored data, exporter-version completeness or all functional cases.

Bone assignments now retain repeated vertex/bone entries as independent slots,
remove earliest lowest-weight ties and retain surviving XML order. Source
Float32 conversion occurs before ranking, summation and epsilon-aware
normalization. Two CPU regressions cover direct/public modes, shared/dedicated
vertices, rounded ties, tolerance boundaries, decimal sums, immutable XML,
attribute preservation on overflow, failure/retry and actual weighted vertices.
An independent C++ probe confirms expressions; 48 WebGL pixels/24 draws qualify
repeat/tie skinning, rest recovery and both projections/layouts. Invalid IDs,
negative weights and vertices without positive retained influences still reject as
human errors; Float32 sum overflow now rejects explicitly. Zero-weight slots are
discarded locally, rather than reproducing source empty/unskinned vertex behavior.
The rules follow
[Mesh::addBoneAssignment/_rationaliseBoneAssignments](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L511),
[SubMesh::addBoneAssignment](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSubMesh.cpp#L80)
and [Math::RealEqual](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreMath.h#L656).
Software/hardware variants, alternate packed weight types, general deformed
normal/LOD/batch/shadow and bit-exact renderer combinations remain unqualified.

### Submesh naming entries

XML submesh names now retain the source alias table, rather than losing aliases
through Object3D renaming. `getOgreSubMesh(root, name)` resolves repeated-name
last destinations and many-to-one aliases, including empty/prototype-like names.
Only the first root container applies; all containers validate spelling and
indices before resource allocation. Three CPU regressions cover public policies/
loading modes, clone/JSON ownership, skeleton-bound replacements, generated LOD,
malformed data and ushort limits. Twelve WebGL pixels/six two-draw frames qualify
named material selection and clone independence in both projections. These cases
do not qualify arbitrary model/LOD/batch/shadow or skinned-clone lifecycle.
The rules follow
[XMLMeshSerializer::readSubMeshNames](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp#L1228)
and [Mesh::nameSubMesh](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp#L154),
which assign by name without rejecting repeated indices or empty names. The
loader deliberately rejects missing names and invalid indices rather than
replicating unchecked converter fallback or ushort truncation.

Two Logiscript meshes associated with public OgreMax 2.6.1 scenes use
`submeshnames/submesh` instead of `submeshname`. The OGRE reader consumes
direct naming entries by their `name` and `index`. Both spellings now populate
the same table in XML order. Within this container, a `submesh` entry accepts
only the naming attributes and never acts as geometry. All three Logiscript
scene/mesh pairs assembled in strict and permissive modes with both coordinate
policies, for 12 loads and 148 checks including alias lookup, source bounds,
material binding and malformed entries. The published files carry 2.6.1 scene
markers. The mesh exporter or subsequent processing cannot be established
from their XML alone. [Modem assets](https://github.com/garretreichenbach/Logiscript/tree/51d21a8de8d98ffe4ff4adbf8261ce3572dc9001/src/main/resources/models/Modem)
[Projector assets](https://github.com/garretreichenbach/Logiscript/tree/51d21a8de8d98ffe4ff4adbf8261ce3572dc9001/src/main/resources/models/Projector)
[Computer assets](https://github.com/garretreichenbach/Logiscript/tree/51d21a8de8d98ffe4ff4adbf8261ce3572dc9001/src/main/resources/models/Computer)

### Vertex animation key ordering

Pose/morph key insertion now follows default source Float32 conversion before
stable sorting of signed/unordered/repeated times, preserving XML order for
collided tokens. Exact first-equal/last-left sampling applies to pose references,
baseinfo and absolute morph GPU slots. Pose trim retains rows by native key index.
Three CPU regressions qualify direct/native/public modes, rounding, clone/trim,
DOM ownership, signed/exact baseinfo and malformed/overflow/retry cases. The
independent C++ probe also checks collisions; 192 additional WebGL pixels/96 draws
qualify both types/orders/projections with baseinfo/recovery. Wider precision,
weighted/render combinations and JSON/controller lifecycle remain open.

All imported XML clip lengths now use finite source Float32, rejecting raw negative
lengths before underflow rather than invoking native duration auto-fit. Two CPU
regressions, the C++ probe and another 288 WebGL pixels/144 draws cover public
families/modes/orders, rounding/collisions/positive underflow, native motion and
errors/retry. Runtime clock accumulation and wider arithmetic remain unqualified.

This is a field-by-field ledger for the [pinned mesh DTD](reference/ogremeshxml.dtd)
(38 element declarations). The [OGRE XML reader/writer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
is authoritative where its behavior differs from that DTD. `required`, `implied`
and the values in parentheses below are DTD presence/default rules, not claims
that the loader enforces them. Test references name actual fixture suites; a
positive parser assertion is not by itself a rendered qualification.

The 13 poses/vertex-animation owners from `poses` through `poseref` share
attribute/child spelling rules between `vertex-animation-xml.js` and whole-mesh
`mesh-xml.js` preflight, before mesh
resource allocation, including ignored repeated root blocks. Four tests in
`vertex-animation-xml.test.js` cover both policies, public sync/async loading,
allocation suppression, prototype names, required-value typos, DOM ownership,
diagnostic order and valid mixed animation. This is not DTD order/cardinality,
numeric validation of ignored blocks or source-version completeness.

| Element | DTD attributes (presence/default) | Loader path and positive evidence | Outstanding discrepancy or qualification |
| --- | --- | --- | --- |
| `mesh` | none | Whole-mesh preflight and dependency assembly; `mesh-xml.test.js`, `geometry.test.js`, `loader.test.js` | DTD cardinality/order, ignored numeric content and source-version completeness remain unqualified. |
| `sharedgeometry` | `vertexcount` (required) | `geometry()`; shared-submesh tests and DTD-field spelling validation in `geometry.test.js` | Missing required count can currently be inferred; cardinality remains unqualified. |
| `submeshes` | none | `mesh()` creates ordered renderables; absent/empty source containers now yield an empty graph retaining clips/dormant positive shared data, with CPU/WebGL empty-resource evidence | Exact DTD occurrence/order enforcement is incomplete; the source reader is more permissive than the DTD. |
| `submesh` | `material` (required), `usesharedvertices` (true), `use32bitindexes` (false), `operationtype` (triangle_list) | `mesh()`; source missing shared flag selects dedicated data despite DTD true default, with public/default/pose CPU and WebGL evidence in `mesh-defaults.test.js`. All ten operations have [native assembly, LOD and batch evidence](PRIMITIVE-TOPOLOGIES.md) | Nonempty triangle-adjacency faces lack a pinned encoding and reject; arbitrary external geometry programs need adaptation. Missing required material can be accepted; ignored dedicated data under explicit shared selection and broader combinations remain unqualified. |
| `faces` | `count` (implied) | `faces()` validates the count and topology; `geometry.test.js` | Direct face-list and face fields now diagnose human misspellings in permissive mode and reject them strictly; broader DTD cardinality remains unqualified. |
| `face` | `v1` (required), `v2` (implied), `v3` (implied) | Raw face decoding precedes native assembly; strip/fan tests in `geometry.test.js`, [all-operation generated LOD evidence](PRIMITIVE-TOPOLOGIES.md) | Spelling/indices/counts checked. Pinned base line-adjacency faces are ignored after validation; nonempty triangle-adjacency faces lack a pinned encoding, not a guessed six-field dialect. |
| `geometry` | `vertexcount` (implied) | `geometry()` checks stream counts and diagnoses unknown direct attributes/children; explicit zero counts follow source stream-skipping with native empty geometry, CPU clone/JSON and six-topology WebGL proof; `geometry.test.js`, `empty-geometry.test.js` | Child ordering/cardinality and source-version extensions remain unqualified; missing-count inference remains a compatibility extension. |
| `skeletonlink` | `name` (required) | Asynchronous dependency and bone binding; `loader.test.js`, `skeleton.test.js` | Missing/dependency-failure ownership still requires full matrix. |
| `boneassignments` | none | Whole-mesh field preflight, source root/private ownership and empty-container no-op; `mesh-xml.test.js`, `geometry.test.js`, `bone-ownership.test.js` and WebGL skinning/rest evidence | DTD only names `vertexboneassignment`; the historical `boneassignment` alias remains an explicit extension. Cardinality and ignored numeric content remain separate checks. |
| `vertexboneassignment` | `vertexindex` (required), `boneindex` (required), `weight` (1.0) | Whole-mesh field preflight; repeated slots, earliest-lowest tie removal, retained XML order and Float32 epsilon-aware normalization; omitted weight follows reader zero rather than DTD one. `mesh-xml.test.js`, `bone-assignments.test.js`, C++ probe and shared/dedicated WebGL skinning/recovery | Zero/unassigned vertices deliberately reject rather than reproducing undefined/degenerate skinning. Cardinality, ignored numeric content, packed weight types and broader deformation/render combinations remain unqualified. |
| `levelofdetail` | `strategy` (Distance), `numlevels` (required), `manual` (false) | `OgreMaxLoader.js`, `PixelLOD`, `DistanceLOD`; two distance CPU tests/50 WebGL pixel-draw cases cover source box/sphere/bias/alternate-camera/equality/clone/recovery and legacy aliases; `loader.test.js`, `pixel-lod.test.js`, browser pixels | `numlevels` can be inferred when missing; animated/specialized LOD bounds, custom strategies and wider [reference view](LOD.md#camera-controls) combinations, native precision and broader frame/shadow/batch interactions still require qualification. OGRE treats `manual` as an advisory summary flag. |
| `lodmanual` | `value` (required), `meshname` (required) | Dependency load and ordered thresholds; `loader.test.js` | OGRE also reads legacy `fromdepthsquared` when `value` is absent; now supported. |
| `lodgenerated` | `value` (required), `meshname` (required) | Generated index replacement; `loader.test.js`, `pixel-lod.test.js` | OGRE's writer omits `meshname` and reader ignores it: the DTD requirement is stale. Legacy `fromdepthsquared` is now supported. |
| `lodfacelist` | `submeshindex` (required), `numfaces` (required) | `faces()` and per-submesh replacement; `loader.test.js` | Direct face-list and face fields now have strict/permissive typo tests and public-loader LOD regression; XML ordering/cardinality remains incomplete. |
| `vertexbuffer` | `positions` (false), `normals` (false), `colours_diffuse` (false), `colours_specular` (false), `texture_coords` (0), `texture_coord_dimensions_0` (2), `texture_coord_dimensions_1` (2), `texture_coord_dimensions_2` (2), `texture_coord_dimensions_3` (2), `texture_coord_dimensions_4` (2), `texture_coord_dimensions_5` (2), `texture_coord_dimensions_6` (2), `texture_coord_dimensions_7` (2), `tangents` (false), `tangent_dimensions` (3), `binormals` (false) | `geometry()`; stream, type, limit, parity, DTD-field spelling and WebGL tests in `geometry.test.js`, `browser.mjs` | [Volume draws](RENDER-TEXTURES.md#mesh-uvw-and-volume-textures) exercise packed colour, half and integer streams. Inactive dimension values and cardinality still need qualification. |
| `vertex` | none | `geometry()` reads selected semantics; unknown direct fields and children are diagnosed or rejected through the mesh loader; `geometry.test.js` | DTD ordering and duplicate/unused semantic cardinality remain unqualified. |
| `position` | `x` (required), `y` (required), `z` (required) | Vertices, morph frames and extrema; `geometry.test.js` | Animation field spellings are checked; parent-dependent constraints remain unqualified. |
| `normal` | `x` (required), `y` (required), `z` (required) | Base and morph normals; `geometry.test.js` | Parent-dependent cardinality remains unqualified. |
| `tangent` | `x` (required), `y` (required), `z` (required), `w` (1) | `tangent_dimensions` mapping, cross-stream parity and WebGL pixels; `geometry.test.js`, `browser.mjs` | Degenerate normal/binormal parity has no OGRE-equivalence oracle yet. |
| `binormal` | `x` (required), `y` (required), `z` (required) | Custom attribute and 3-component tangent parity; `geometry.test.js` | Direct use by arbitrary material programs is not universally qualified. |
| `colour_diffuse` | `value` (required) | Source Float32/truncated RGBA8 normalized native attribute; packed-colour development above, C++ and CPU/WebGL controls | Existing raw-Float32 oracle is unchanged/failing; complete material/shadow/device combinations and new regressions remain. |
| `colour_specular` | `value` (required) | Normalized RGBA8 attribute and [secondary vertex colour](#secondary-vertex-colour) in converted unlit OGRE passes | Native programs choose how to consume the attribute. Permanent rendering regressions remain pending. |
| `texcoord` | `u` (required), `v` (0), `w` (0), `x` (0) | All eight channels/types; normalized RGBA8 colour streams now have C++ and explicit-program WebGL controls | Half custom-shader rendering, unused extra-component validation and legacy/backend source declarations remain open. |
| `submeshnames` | none | Source first-container alias table; pre-allocation checks for all repeated containers; accepts `submeshname` and the public `submesh` alias; [naming entries](#submesh-naming-entries) | Broader exporter/model/batch and lifecycle combinations remain unqualified. |
| `submeshname` | `name` (required), `index` (required) | Source repeated-name last destination and many-to-one aliases; `getOgreSubMesh` supports clone/JSON, skeleton replacements and full-detail LOD roots. Empty names are accepted; missing names/indices reject deliberately as human errors. `submesh-names.test.js`, WebGL clone/alias pixels | General skinned clone/controller and alternate/manual LOD rendering combinations remain unqualified. |
| `poses` | none | `morphs()`; `geometry.test.js` | Field spellings are checked; DTD order/cardinality remain unqualified. |
| `pose` | `target` (required), `index` (0), `name` (empty) | Shared/submesh pose slots; `geometry.test.js` | All-pose normal activation now includes unused/other-target/empty/discarded poses in either pose order, with CPU/WebGL evidence. [Numeric, empty and duplicate names](#pose-identity-and-animation-channels) have CPU and browser checks. Wider lifecycle combinations remain open. |
| `poseoffset` | `index` (required), `x` (required), `y` (required), `z` (required), `nx` (empty), `ny` (empty), `nz` (empty) | Position/normal deltas; `geometry.test.js` tests full, absent, partial and empty normal triples | All three optional normal components must be present together when any is supplied; this strict human-error check goes beyond the DTD's independent optional defaults. Float32 retention cutoff, ignored-duplicate preservation, retained normal-mode consistency and numeric/delta overflow have CPU and independent C++ expression evidence. Global all-pose normal activation and separate morph independence have 72 WebGL pixels/60 frames. Historical reader presence tests, weighted/device precision and broader combinations remain unqualified. |
| `animations` | none | Mesh clips; `geometry.test.js` | Field spellings are checked; DTD occurrence/order remain unqualified. |
| `animation` | `name` (required), `length` (required) | `morphs()` and clip duration; `geometry.test.js` | Duplicate names now reject per native factory; out-of-duration frames and wider lifecycle still need qualification. |
| `baseinfo` | `baseanimationname` (required), `basekeyframetime` (required) | Immutable reference-clip rebasing; `geometry.test.js` | Pose-only subtraction preserves explicit-reference presence per key: absent keys stay zero, explicit zeros can become negative, base-only poses are not inserted. Self/external/empty references and XML order have CPU and WebGL evidence. Missing pose targets reject even without native influence tracks; matching empty reference lists sample zero. Names/numbers validate for morph-only and empty clips; public sync/async retry is CPU-qualified. Omitted/empty names select self and omitted time selects zero, following the pinned XML readers despite DTD requiredness. One public CPU test covers both orders, strict/permissive sync/async, immutable references, native motion/scale, malformed/overflow errors and retry; 192 WebGL pixels/96 draws qualify pose defaults/endpoints/recovery, not skeleton skinning. Explicit malformed/empty numeric tokens reject deliberately rather than silently defaulting. Zero-key tracks are no-ops; zero-key base targets reject explicitly while empty-reference keys sample zero. Source Float32 wrapping now preserves equality, clamps negative reference time at the first key, and never divides for zero duration; helper/pose/skeleton/public CPU tests, an independent C++ expression probe and 64 WebGL pixels/32 draws qualify the cases. Double-Real/wider precision, broader quaternion/skinning and lifecycle remain open. |
| `tracks` | none | `morphs()`; `geometry.test.js` | DTD cardinality/order validation incomplete. |
| `track` | `target` (required), `index` (0), `type` (required) | Pose/morph target and type; `geometry.test.js` | Duplicate target handles reject; all-keyframe normal inclusion and last UTF-8-name-ordered target policy have CPU and 21 WebGL pixel/draw evidence. Distinct pose/morph targets, pose-only baseinfo and unused-pose isolation have CPU and 288 WebGL pixels/72 frames, including sparse absent/zero keys, self/external/empty references and recovery. Software/weighted/wider cross-type and lifecycle cases remain unqualified. |
| `keyframes` | none | Ordered frame conversion; `geometry.test.js` | Field spellings are checked. DTD-valid zero-key tracks are source no-ops, with target/type identity, normal policy and no zero-depth GPU upload; two CPU tests/36 WebGL pixels-draws qualify durations, orders, switching and public baseinfo retry. Broader cardinality/lifecycle and renderer combinations remain unqualified. |
| `keyframe` | `time` (required) | Pose references and absolute morph vertices/normals; `geometry.test.js` | Inactive normal streams still validate count/numbers; dense normal slot alignment has CPU/WebGL proof. [Track-specific payloads and grouped or interleaved streams](#pose-identity-and-animation-channels) are checked separately from time policy. |
| `poseref` | `poseindex` (required), `influence` (1.0) | Ordered pose-reference lists; `geometry.test.js`, `pose-influence-track.test.js`, `loader.test.js` | Repeated references preserve first-match interpolation and first-reference per-entry baseinfo rather than last-write/aggregate keys. Four CPU tests qualify XML order, exact/interval samples, clone/trim, ownership, malformed/Float32/intermediate overflow and public sync/async retry. 120 WebGL pixels/60 draws qualify both projections and self/external/no baseinfo. Weighted/normal/deformation combinations, JSON and wider numeric/device precision remain open. |
| `extremes` | none | `mesh()` selects the first root block as the pinned OGRE reader does; later blocks are still typo- and number-validated. The accepted container/entry/point fields have six strict/permissive typo cases. | DTD cardinality is not fully enforced; exporter-version repeat behavior still needs independent evidence. |
| `submesh_extremes` | `index` (required) | Repeated entries for one submesh clear and replace its point vector, including an empty final entry; invalid indices and numbers fail. Imported Scenes order transparent renderables from the nearest transformed extreme per OGRE `SubEntity::getSquaredViewDepth`; a public helper handles externally nested models. CPU motion/tie/queue/repeat cases and front/back WebGL composition qualify the basic path. | [Skinned extrema, pass ordering, both camera modes and secondary views](#transparent-extrema-and-secondary-views) have development evidence. Application group order and custom sort overrides remain independent. |

The pinned [OGRE XML serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp)
names all ten operations. Its base reader skips line-adjacency faces and cannot
decode nonempty triangle-adjacency faces; absent/empty faces still permit source
non-indexed draws. [Native adjacency assembly](PRIMITIVE-TOPOLOGIES.md) now
implements no-geometry-stage behavior without inventing an indexed dialect.
Three.js r160 still cannot translate arbitrary external geometry programs.

The table covers the DTD's element names and declared attribute names. It is
**not** a pass for format completeness: allowed enum values, context-dependent
ordering, OGRE/OgreMax extensions, rendered behavior and the other XML dialects
still need their own inventory and positive evidence. Adjacency source assembly
now has CPU/WebGL evidence, not just recognition; exporter-specific indexed
dialects and arbitrary programs remain separate. Remaining extremity-based sorting
combinations are not "supported" merely because their XML is recognized.

## Secondary vertex colour

OGRE 1.8.1's OpenGL renderer binds `VES_SPECULAR` through
`glSecondaryColorPointerEXT` and enables `GL_COLOR_SUM` for the stream
(`RenderSystems/GL/src/OgreGLRenderSystem.cpp`, lines 3477–3484 and 3842–3851).
The [EXT_secondary_color specification](https://registry.khronos.org/OpenGL/extensions/EXT/EXT_secondary_color.txt)
defines the unlit RGB sum after texturing. Lighting supplies its own
specular term. The material directive `specular vertexcolour` is separate.

With the default OGRE material profile, a converted `lighting off` pass
adds interpolated `ogreSpecular.rgb` after the texture stack, and clamps the sum to [0, 1] before fog
and modulative shadows. A replace texture therefore retains the secondary
highlight. Secondary alpha remains readable by custom programs but cannot
make the surface opaque or move an alpha rejection threshold. The variant
belongs to the drawable. Meshes without this attribute can share the same
source material. StarMade and application shaders retain their own rules.

Temporary checks on 2026-12-12 included 360 Node assertions on topology,
groups, profile, scheme switching and repeated preparation. Chromium and
Firefox passed 1,440 WebGL1/2 checks in total on main and XML camera views,
including skinning, live buffer updates and additional passes. Another 312
WebGL2 checks exercised modulative shadows with a skinned caster sampling a
volume texture at alpha bytes 127 and 128. For a green secondary value of
0.5 and shadow factor 0.25 the receiver changed from byte 127 to 32. Both
secondary alpha endpoints produced the same result.
A further 312 checks raised the primary green component to 0.75. The
clamped sum produced bytes 255 and 64 outside and inside the shadow.
