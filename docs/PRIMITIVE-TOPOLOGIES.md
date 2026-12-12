# Source primitive assembly and generated LOD

Development 2026-10-07, private `2.0.0-alpha.1`. All ten operation names in
the [pinned mesh DTD](reference/ogremeshxml.dtd) are recognized case-sensitively.
Adjacency implements defined rendering without a geometry shader, not automatic
external OGRE geometry-program translation or complete V2 qualification.

## Native assembly

Primary contracts: [XMLMeshSerializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp),
[SubMesh::_getRenderOperation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSubMesh.cpp)
and [OpenGL 4.3 core, sections 10.1.11–10.1.14](https://registry.khronos.org/OpenGL/specs/gl/glspec43.core.pdf).
The latter defines adjacency rendering without an active geometry shader.
Offsets below are zero-based positions in the source sequence.

| Source operation | Native family | Assembly |
| --- | --- | --- |
| `point_list` | Points / SkinnedPoints | Source sequence |
| `line_list` | LineSegments / SkinnedLine | Source pairs |
| `line_strip` | Line / SkinnedLine | Source sequence |
| `triangle_list` | Mesh / SkinnedMesh | Source triples |
| `triangle_strip` | Mesh / SkinnedMesh | Alternating-winding triangles |
| `triangle_fan` | Mesh / SkinnedMesh | Triangles around the first vertex |
| `line_list_adj` | LineSegments / SkinnedLine | Offsets 1,2 of each complete group of four |
| `line_strip_adj` | Line / SkinnedLine | Interior vertices, with at least four source vertices |
| `triangle_list_adj` | Mesh / SkinnedMesh | Offsets 0,2,4 of each complete group of six |
| `triangle_strip_adj` | Mesh / SkinnedMesh | Even offsets of complete pairs, then alternating-winding triangles; at least six source vertices |

Incomplete groups/tails never add a primitive. Degenerate strip connectors stay
in order. An empty native index carrier prevents incomplete adjacency drawing all
vertices. Original vertex order, neighbors, tails and every attribute remain
intact for bone assignments, pose/morph IDs and conservative source bounds.
Native uint32 indices avoid the 65535 restart boundary.

## XML, empty lists and external programs

The pinned reader skips base line-adjacency faces. Their draw contribution is
also ignored here, but counts, indices and spelling still validate to expose
human errors. The reader cannot decode **nonempty triangle-adjacency faces**:
those reject with `E_FORMAT`. No guessed six-field dialect is accepted.
Absent/empty face blocks permit source non-indexed adjacency assembly. Zero-index
ordinary base faces also select source non-indexed drawing. With zero vertices,
an explicit face block retains an empty native carrier for existing consumers;
there is still no source indexed draw.

Generated LOD XML stores raw triples regardless of operation. These now assemble
with the original submesh operation instead of always drawing triangle lists.
A positive raw list with no complete adjacency primitive yields an empty native
carrier. Zero raw lists select sequential source vertices, converted as needed.
Base uint32 width remains. Original/generated geometry metadata are independent
despite native `BufferGeometry.clone()` sharing its userData envelope.

The pinned generated-LOD reader dereferences the base index buffer for positive
lists. Positive lists on a source non-indexed base are a safe **bridge extension**,
not evidence of valid native OGRE XML behavior. Omitted lists retain the separate
safe base-topology extension described in [LOD.md](LOD.md).

`geometry.userData.ogrePrimitiveTopology` retains `{ operation, indices }` as
plain JSON. Null means source non-indexed drawing; populated arrays retain raw
indices before conversion. Original attributes/IDs remain accessible for trusted
external program adaptation. This is input data, not a geometry-shader compiler
or portable controller. The existing [resource-mode/material adapter policy](ADAPTERS.md)
still governs non-XML programs; custom expansion and shader semantics remain
application-owned. Arbitrary triangle-only programs do not automatically acquire
portable point-size semantics.

Built-in surface passes on XML point lists default to one pixel. Native
`PointsMaterial` keeps size and attenuation across main and texture views.
See [line and point texture shadows](SHADOWS.md#line-and-point-texture-shadows)
for the receiver and caster behavior of each topology.

Static point/line morph snapshots now use the native Mesh vertex evaluator when
their class lacks `getVertexPosition`; skinned objects keep their bone-aware
evaluator. This fixes an actual batch-build exception without mutating source
buffers. Instances retain live deformation; static geometry freezes its initial
construction pose.

## Development verification and limits

Transient diagnostics, not new formal tests or a coverage claim:

- 29,927 CPU checks: ten operations, lengths 0–96, identity/reversed/duplicate
  Array/Uint16/Uint32 streams and malformed/sparse/range inputs; 880 public
  sync/async shared/dedicated resources and 40 generated LOD resources.
  Independent assembly oracle, attributes/JSON ownership and DOM preservation.
- Another 185 CPU cases: 60 absolute/relative morph snapshots at weights
  0/.75/1, 30 source-bound/query checks retaining neighbors, 40 native raycast/
  clone checks, 24 real shared/dedicated XML width cases at 65535/65538/65540
  vertices, and 31 malformed async requests rejected before dependencies. `io=0`.
- 1,920 exact nonempty Chromium WebGL comparisons: ten operations × absent/
  empty faces/positive generated/zero generated lists × unanimated/pose/morph/
  skin × ordinary/static/instanced managers × rest/motion × ordinary/RTT views.
  Independently assembled native controls; 960 public XML RTT frames and 240
  changed-pixel live-animation witnesses. Static managers retain frozen poses.
  Family-matched Points/Line/Mesh materials, no warm-up, no pixel tolerances,
  GL0/no page or shader errors.
- Another 264 exact ordinary/RTT comparisons: adjacency vertex counts
  0,1,2,3,4,5,6,7,8,11,12,13, absent/empty faces and incomplete positive generated
  triples. 112 nonempty controls and 152 deliberate empty draws agree. GL0.

An initial full replay added a zero-vertex carrier failure; implementation was
corrected without changing that assertion. Final unchanged suite: 680/707 pass,
**27 failures**, no skips. JSDoc/diff checks pass. An initial points trial used a
triangle material against an attenuated native point control: that was not a
family-matched oracle. The final complete run uses explicit matching families,
including fixed-size native point materials, rather than warming away the mismatch.

Formal robust regressions and 100% line/branch qualification remain deferred at
the user's request, not waived. Unknown exporter-specific indexed dialects,
arbitrary geometry programs, full shadow/controller/device combinations, spatial
XML grammar and existing suite/release failures remain separate open gates.
Native controller clone/JSON rehydration and complete V2 are not claimed.
