# Generic XML movable queries

`queryOgreScene` and `getOgreQueryBounds` are exported from `OgreMaxLoader.js`.
They give XML query masks observable graph-selection effects beyond Three.js
triangle raycasting. Native category/named scene-manager selections can install
a conservative query octree; this does not implement octree/portal XML grammar
or replace Three.js's Raycaster. Query results refer to live movables and own
detached bounds. See [SCENE-MANAGERS.md](SCENE-MANAGERS.md).

```js
import { queryOgreScene, getOgreQueryBounds } from './OgreMaxLoader.js';

const hits = queryOgreScene(scene, {
  type: 'ray',
  ray: new THREE.Ray(origin, direction)
}, {
  queryMask: scene.userData.ogreQueryFlagAliases.get('selectable'),
  types: ['entity', 'camera'],
  sortByDistance: true,
  maxResults: 10
});
for (const hit of hits) console.log(hit.object, hit.distance);
const bounds = getOgreQueryBounds(scene);
```

## Explicit geometry regions

In default grid mode, for a resolved XML `staticGeometry` or `instancedGeometry`, a scene query
returns one entity per occupied rendering cell. Use the live object reference
as the identity within one load. Its parent is the named manager. The signed
cell key is unique within that manager.

```js
for (const { object, box } of getOgreQueryBounds(scene)) {
  const key = object.userData.ogreBatchRegion;
  if (key !== undefined) console.log(object.parent.name, key, box);
}
```

The owner is a non-rendering Group or the region's existing LOD controller.
Keep the owner's transform and parent intact. Change the manager transform
or instance placements to move geometry. The query mask defaults to the
manager's current `userData.ogreQueryFlags`. Give the owner its own mask to
override it. The owner's cell stays fixed when an instance moves. Empty
instance cells have no query record. Hidden placements still contribute.

Static cells retain the original baked box. Instanced cells measure live
full-detail source placements, including native instance matrices, before
the next render. The box and cell-centred sphere are detached snapshots.
The culling sphere can remain larger because rendering retains the initial
radius as a minimum. Generated LOD stages follow the original XML placements.
Edit those placements instead of derived level or merged draw buffers.
A query rooted at a temporary member can still inspect that subtree.

PCZ membership and BSP selection use the same owners. The visibility scope
covers all primary draws and their passes. Stencil selection maps drawables
back to the region. Synthetic entity attributes keep their individual owners.

The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1116-L1163)
builds the manager before adding extra batches. In the
[OGRE 1.7.4 sources](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz),
`StaticGeometry::Region::assign` centres bounds on the cell. The instanced
builder calls `getInstancedGeometryInstance()` for the whole initial batch.
The default Three.js mode keeps the existing XML grid for both kinds and
groups repeated `batchCount` placements by cell. Consequently the result
count and sphere origin can differ from OGRE 1.7.4 instanced batches.

Development checks exercised 3,756 CPU assertions across generic, octree and
PCZ scenes. Each of Chromium and Firefox passed 744 checks per WebGL version
for main and XML texture views, including opposite zone selections, movement,
native instance matrix edits, LODs, separate and shared draws. These checks
are temporary and still require permanent regression fixtures.

## OGRE 1.7 batch instances

For the alternate partition described in the sources above, set the mode
before loading. For example, with `<instancedGeometry name="trees" batchCount="2">`,
the manager has three complete copies when at least one surface resolves.

```js
import { OgreMaxLoader, getOgreBatchInstance } from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
loader.instanceBatchMode = 'ogre1.7';
const scene = await loader.load('forest.scene');
const trees = scene.getObjectByName('trees');
const initial = getOgreBatchInstance(trees);
const east = getOgreBatchInstance(trees, 1);
const west = getOgreBatchInstance(trees, 2);
east.position.x = 100;
west.position.x = -100;
initial.visible = false;
```

The loader reads and validates origin and dimensions in both modes. In
`ogre1.7` mode it groups all members before copying, even when they span
multiple cells or extend beyond the grid. The batch sphere uses the local
origin. Every member must agree on one mesh LOD strategy. A copy uses
the same XML member placements and animation as the first batch. Move or
hide a controller to affect that copy alone. Copies initially overlap.
Each native mesh shares its base geometry across copies. Mutable instance
buffers, mixed geometry rebuilds, detail selection and visibility stay local.
The object count grows with the number of copies, levels and members. Use
grid mode when a large number of identical placements needs one native draw.

Each controller is named `managerName:index`. Its numeric
`userData.ogreBatchInstance` and decimal string `userData.ogreBatchRegion`
refer to the same creation index. Lookup uses the manager identity and index
even after renaming or child reordering. Empty managers return no controllers.
Indices outside 0–65535 throw E_RANGE. Lookup after unload throws E_RUNTIME.
The configuration is captured before I/O. Static geometry and synthetic
entity batches keep their current behavior. A scene query includes hidden
batches, with one result per attached copy. The query object is the controller.

Development verification passed 7,981 CPU checks for both strictness settings,
generic, octree and PCZ scenes, masks, motion, disposal and invalid input.
Another 5,412 checks covered the two loading paths, native and mixed shapes,
independent matrices, double unload and exactly-once retirement of observed
draws and geometry. Chromium and Firefox each passed 1,494 checks per WebGL version,
including opposite PCZ views for screen and render texture, independent
visibility, shared buffers, singular scales and changing mesh LOD. The LOD
fixture uses different indexed triangles to distinguish levels at the camera
centre. These checks still require permanent regression fixtures.

## Query contract

Unknown query/option fields and explicit null settings reject instead of silently
selecting default/all masks. Omitted or undefined optional values use the defaults.
Sparse type filters and selector outputs reject. Original imported lifetime stays
protected during bounds/selector work; disposed imported queries/bounds reject.
An independent shape snapshot supplies final predicates, so selector edits to
copies or the original caller descriptor do not change this invocation's result.

| `query.type` | Shape | Result |
| --- | --- | --- |
| `ray` | `ray: THREE.Ray` | Movable bound records with parameter `distance`, and an optional terrain surface hit |
| `box` | `box: THREE.Box3` | Movable bound records |
| `sphere` | `sphere: THREE.Sphere` | Movable bound records |
| `volumes` | `volumes: [{planes: THREE.Plane[], outside?: 'negative' \| 'positive'}]` | Movable bound records, no duplicates across volumes |
| `intersection` | No shape | `{first, second}` pairs of movable bound records |

Bound records contain `object`, named `type`, unsigned `queryFlags` and `typeFlags`, `box` and
`sphere`. Default `queryMask` is unsigned all-bits. The default named type is
entity. OGRE excludes lights and effects by default; its generic factory queries
also do not enumerate cameras, which SceneManager stores separately. Explicit
`types` may also select light/billboardSet/particleSystem; an empty list selects
nothing. Use `queryTypeMask` for the separate numeric filter described below.
Explicit camera/terrain selection is a graph-bridge extension, not native generic
factory query parity. Registry evidence:
[SceneManager::createCamera](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp)
and [Root factories](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreRoot.cpp).

Direct candidates follow graph order by default. Named octree and PCZ queries emit each qualifying
entity's bone attachments immediately after that entity. Optional ray
sorting is stable. `maxResults` applies to any family; zero selects nothing and
Infinity is unlimited. These limit semantics are an explicit bridge extension,
not OGRE's `setSortByDistance` zero-means-unlimited option. The root defines the graph scope; removed
outsiders are not candidates. Hidden/layer-filtered movables remain queryable.

Source generic queries use boxes for rays, boxes, volumes and pairs, and movable
spheres for sphere queries. Broad-phase false positives are intentional. The
named `OctreeSceneManager`, `TerrainSceneManager` and configured PCZ manager use the plugin's sphere/AABB
predicate and the SceneNode/Entity rules described below. Category and other
named/custom selections use the generic bridge policy.
A nonunit ray preserves parameter t, not metric length. Strictly interior origins
hit at zero; surface origins only hit an incoming face. Face division retains signed
zero. Box/volume boundaries are inclusive.
Ray face checks exclude the chosen face's recomputed plane coordinate, matching
source and avoiding roundoff misses on moved zero-thickness planes without an
epsilon. Volumes are ORed and their planes ANDed; default outside is negative,
and an empty plane list covers every nonempty
box. Both generic intersection members must pass masks/types. Empty AABBs never hit those
four families; a zero-radius movable sphere can still hit a sphere query.
These rules follow [DefaultSceneQueries](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreDefaultSceneQueries.cpp),
[SceneQuery defaults](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneQuery.cpp),
[Math ray/box tests](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp)
and [PlaneBoundedVolume](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgrePlaneBoundedVolume.h).

## Factory type bits and ordering

```js
import { OgreQueryType, queryOgreScene } from './OgreMaxLoader.js'

const hits = queryOgreScene(scene, { type: 'box', box }, {
  queryMask: 1,
  queryTypeMask: (OgreQueryType.ENTITY | OgreQueryType.LIGHT) >>> 0,
  registryOrder: true
})
```

The example requires XML query bit zero and accepts entities or lights.
An explicit `queryTypeMask` enables all named kinds unless `types` narrows
them further. Omit both to keep the default entity search. Each numeric
mask is unsigned 32-bit. Zero excludes all direct candidates. World fragments
retain their independent options. A factory can override an owner's type bits
in `userData.ogreQueryTypeFlags`.

| OgreQueryType | Value | Mapped objects |
| --- | --- | --- |
| WORLD_GEOMETRY | 0x80000000 | Terrain draw owner |
| ENTITY | 0x40000000 | Entity, ordinary mesh, plane |
| FX | 0x20000000 | Particle system, billboard set |
| STATIC_GEOMETRY | 0x10000000 | Explicit static regions |
| LIGHT | 0x08000000 | Light |
| FRUSTUM | 0x04000000 | Camera |
| ALL | 0xffffffff | Explicit instanced regions |

The instanced batch class in 1.7.4 inherits the all-bits MovableObject
fallback, so any nonzero type mask can match it.
Synthetic per-entity batches retain their entity type.

With `registryOrder: true`, named imported movables occupy their original
named slots sorted by factory and then name in UTF-8 byte order. The
child map uses name order alone. Anonymous, native and nonregistry slots
stay in place. This affects the direction of asymmetric intersection tests
before ray sorting or limits. The default retains graph order. PCZ node
pointer order is not portable across engines.

The [OGRE 1.7.4 archive](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)
defines the bits in OgreSceneManager.cpp lines 81–87, separate masks in
OgreSceneQuery.cpp and the ordered maps in OgreRoot.h, OgreSceneManager.h
and OgreEntity.h. Temporary checks exercised 2,362 type-mask cases and 96
ordering checks, including invalid overrides and supplementary Unicode.

## Named octree queries

The exact `OctreeSceneManager` and `TerrainSceneManager` selections query XML
bone-mounted objects through their directly owning Entity. A direct movable
must pass the query and type filters. After an Entity hit, its immediate
attachments use their own query masks. The box query returns those attachments
with the parent hit, and ray, sphere, volume and intersection queries also
test their geometry. A query-candidate factory receives direct results only
and supplies a conservative subset before these predicates run.

A plane-volume list consumes a SceneNode on the first volume meeting its
aggregate AABB, including bounds from mask-filtered direct movables.
Later volumes cannot revisit that node. Intersection uses the source
traversal's asymmetric masks. The inner candidate must pass both filters,
and an earlier visit of a pair still counts if the inner candidate was
filtered. The bridge uses stable graph order for the source factory/name
registry traversal by default and deduplicates reported pairs. Callers using a generic
manager still get the direct movable results and symmetric pair filters.
[OGRE 1.7.4 source archive](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)

## Terrain world fragments

For imported scenes with `sceneManager="TerrainSceneManager"`,
`queryOgreScene(scene, { type: 'ray', ray }, { worldFragments: true })`
includes the first surface hit from the final terrain file. The result has
`object` (the `Terrain` node), `type: 'terrain'`, `distance` (ray parameter),
and `fragment: { type: 'singleIntersection', point }`. The point is a new
Three.js vector in world coordinates. It reflects the terrain's orientation,
unit conversion and current transform. The fragment comes before movable
hits in unsorted results. Both participate in sorting and limits.
Use `types: []` for fragments alone. Movable masks and custom broad-phase
selectors apply only to movable results.

The terrain adapter can provide the full-resolution heightfield described in
the [adapter contract](ADAPTERS.md#terrain-world-heightfield). A declared
terrain without decoded samples raises `E_ADAPTER` when a fragment is
requested. A manager with no terrain or a detached terrain yields no fragment.
Managers without terrain or BSP fragment support reject the option with
`E_UNSUPPORTED`.

The loader uses the original terrain page's Float32 coordinates and
interpolation. Vertical rays interpolate one of the cell's two triangles.
A downward ray treats height `-1` as the legacy missing-height sentinel.
An oblique ray takes rounded one-source-unit steps from inside the page.
At each tile handoff, the next tile renormalizes the direction toward the
original segment endpoint. Shared borders belong to the first inclusive
tile. Runs of identical rounded steps can skip ahead while above the
heightfield. A stalled ray or repeated tile entry terminates without a
fragment. The Three.js bridge accepts nonunit vertical directions and
excludes origins outside the imported heightfield. Near the numerical
limits, interpolation uses the actual triangle's barycentric weights
if the original expression overflows on an extrapolated corner.
[OGRE 1.7.4 terrain implementation](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)

A Float32 C++ reference matched the returned coordinates for 48,010 rays
across different tile sizes, noninteger spacing, exact borders and large
pages, including 21,072 intersections. A separate 6,000-ray replay covered
transformed frames, ray sorting, malformed heightfields and resource
ownership. Chromium checked the fragment coordinates in 32 scene
configurations and matched 64 main-view and render-texture frames.

## Portal-connected zone queries

For a [configured PCZ manager](SCENE-MANAGERS.md#portal-connected-zones),
`queryOgreScene(scene, { type: 'ray', ray }, { startZone: 'hall' })`
searches the hall and zones connected by enabled openings intersected by
the ray. Omitting `startZone` searches every home. Unknown zone names raise
`E_RANGE`. Other managers and intersection queries reject this option.

Set `excludeNode` to an Object3D in this graph to skip its directly attached
movables and their bone attachments. Child scene nodes remain eligible.
The option applies to the same four query shapes as `startZone`.
Each zone's optional world enclosure must intersect the query before the
search can enter that zone or continue through it. An unzoned query tests
only home assignments, with no visitor duplicates. Volume lists test each
enclosure and its node against the same volume. The [octree attachment
rules](#named-octree-queries) also apply to PCZ, including the parent-only
box hit and the additional child geometry tests for other query shapes.

Ray tests admit both sides of the quad. Ray hit distances retain the original
direction scale. Box and sphere queries use the quad's bounding sphere and
plane. Sphere queries test movable boxes. Volume queries with a start zone
stay in that zone because the OGRE 1.7.4 PortalBase plane-volume overload
returns false for all shapes. Each intersection query starts from each
movable's own home and traverses links touched by its box. Visitors count
in reachable zones. Repeated paths do not duplicate results. Antiportals
affect rendering only. Masks, distance sorting and result limits still apply.

With [`trackPortals`](SCENE-MANAGERS.md#moving-portals), zoned queries and
intersections apply pending portal transfers before assigning objects. Use
`getOgrePortalConnection(scene, id)` to read the accepted endpoints. The
inspection call never invokes a provider or changes the history.

With `trackMotion`, zoned queries and intersection queries update assignments
for participating owners. Unzoned ray, box, sphere and volume searches skip
link traversal and motion updates. With enclosures, they still read home assignments. Use `getOgreZoneMembership(scene, owner)` to read the last
accepted assignment without triggering another query or provider callback.

## BSP world fragments

The exact `BspSceneManager` traverses decoded level leaves for ray queries and
movable intersections. Ray queries test eligible movable AABBs in segment
order. With `worldFragments: true`, they also return solid-brush hits as
`{ object, type: 'terrain', distance, fragment: { type: 'singleIntersection', point } }`.
Movables are considered before brushes in each leaf. Traversal stops after
the first leaf with a solid hit. The result supports the usual distance sort
and limit and retains the ray parameter for nonunit directions. Use
`types: []` or `queryMask: 0` for fragments alone.

`worldFragments: 'planeBoundedRegion'` changes ray fragments to
`{ type: 'planeBoundedRegion', planes }`. Its planes point out of the solid
and are independent Three.js `Plane` values transformed to world coordinates.
For intersection queries, either true or that string enables movable/brush
results as `{ first, fragment }`. Movable pairs have the normal `first` and
`second` fields and share at least one BSP leaf. Shared leaves do not duplicate
the same movable or pair in the bridge. Box, sphere and volume queries keep
the shared movable query path. Geometry associated with BSP leaves stays
outside the movable bounds collection.

A scene with a declared but deferred BSP file raises `E_ADAPTER` for these
traversals. When no level is loaded or the holder is detached the traversals
return an empty list. [BSP source and validation](SCENE-MANAGERS.md#bsp-world-geometry)

## Movable bounds and source distinctions

XML entities/meshes and billboard sets are single movables, not independent native
submesh/quad results. Attachments also have independent results and enlarge an
owning entity's box, not its base mesh radius. Entity base bounds ignore current
skin/morph deformation, following the default Mesh-bound policy, not the optional
skeleton-box policy. Imported `userData.ogreMeshQueryBounds` stores owned empty/
min/max/radius values, including shared XML vertices with no renderable consumer.
Clone and actual JSON serialization preserve independent snapshots. Runtime
geometry edits do not implicitly redefine an imported Mesh resource's bounds;
applications editing that resource must also update its owned snapshot.
See [Entity bounds](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
and [XML readGeometry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp).

Source spheres use the owner/parent origin, not the box centre, and maximum
absolute parent scale. Camera boxes use parent-transformed local frustum extents,
not camera-local position/rotation or the inverse-view carrier. Their sphere radius
is near*1.5. Source far-zero boxes use a finite 100000 fallback; an owned converted-
far stamp distinguishes orthographic far-zero from an ordinary finite far.
Changing current far invalidates that stamp. Light boxes/spheres have zero extent
at the parent origin regardless of local light position/attenuation range.
These deliberately differ from displayed camera/light positions. References:
[MovableObject world bounds](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp),
[Frustum bounds](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreFrustum.cpp),
[Camera radius](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp),
[Light bounds](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp)
and [Light radius](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreLight.h).

Billboard query boxes expand billboard centres by max(defaultWidth,defaultHeight)
on all axes, even for much larger individual dimensions. Their origin-centred
radius comes from those expanded extents, following
[BillboardSet](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreBillboardSet.cpp).
This is not the different conservative native per-quad rendering bound.
Current centres and serializable `ogreBillboardQueryDimensions` may be edited.

Native/adapted geometry is a bridge extension: base positions/current instances
are measured without changing geometry caches, and full-detail LOD is selected
regardless of visibility. Adapted payloads may supply `ogreMeshQueryBounds` on
their resource graph for an explicit local base-bound policy. Specialized particle/
terrain streaming/deformation bounds, arbitrary nested
singular-derived transforms, skeleton-box overrides, custom/off-axis camera
projections, engine-wide nondefault masks, callbacks/factory ordering, exact Float32
execution and spatial managers remain unqualified. This API does not waive those
format/runtime release gates or certify every graph topology.

## Qualification

Ten CPU regressions cover all five query families; sync/async imported meshes,
strictness/dialects/lighting modes; bit31, hidden/layer isolation and aggregation;
six signed ray faces/nonunit/inside/surface/miss/signed-zero cases; stable sorting/
limits, inclusive sphere/box/volume/pair cases; parent camera/light bounds, far-zero/
current-far/clone behavior; billboard defaults/individual mismatch; attachments/
skin/base radius, removal, native instances/LOD/singular scales and helper isolation;
unused shared vertices and independent clone/serialized JSON; 31 malformed argument
families with corrected retries plus malformed graph/bound records and recovery.
Inputs/results/borrowed geometry caches remain owned or unchanged as asserted.

320 new WebGL pixels/frames qualify five families across scene/model readers,
perspective/orthographic imported views, lighting modes and dialects. XML masks
select a rendered red surface and its independently hidden pair; malformed masks
reject without changing the rendered frame, excluded masks render green, and
restored masks render red again. Hidden state, one native draw and borrowed
material ownership are asserted. This is generic case-level qualification, not
full spatial-manager, all payload/device or XML-format completeness.
