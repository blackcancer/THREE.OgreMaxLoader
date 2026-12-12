# Scene manager selection and spatial query development

Current cross-family status is in [XML-COVERAGE.md](XML-COVERAGE.md). Empty
`octree`/`portalConnectedZones` declarations now retain the published 2008
reader's no-op behavior. Attributes, nested elements and substantive text or
CDATA diagnose or fail in strict mode by default.
[Spatial declaration policies and the DotScene decoder](#spatial-declarations-and-dialect-selection)
describe explicit reader compatibility and the separate converter dialect.

Primary evidence: published [OgreMaxScene.cpp](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [OgreMaxUtilities.cpp](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx),
plus [OGRE scene manager documentation](https://github.com/OGRECave/ogre/blob/master/Docs/src/manual.md).
Portions of this work provided by OgreMax (www.ogremax.com).
New tests and coverage work are deferred at the user's request. Integrated
development diagnostics now qualify the query behavior described below, not
complete plugin culling/world-geometry or spatial XML grammar. Earlier rejection
expectations for now-backed native categories still need source-qualified review.

## Source selection and runtime factory boundary

The official 2.6.3 Windows help from the 3ds Max exporter distribution
was extracted and searched, including 87 HTML pages for scene settings,
helper objects, scripting and changes. It describes static/instanced geometry
and scene-manager options. Its pages and file list yielded no documented
`octree` or `portalConnectedZones` payload. The inspected CHM has SHA-256
`97d3a3956f599f5a1d8df53eebb0527ff0a46fca927f472421763c33ba13fbc2`.
Populated XML syntax remains unverified.
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml)

The 2026-12-11 search checked the official wiki's manual links for 3ds Max,
Maya and the viewer, along with archive indexes and GitHub scene files. The
manuals and archive indexes were inaccessible. The two additional public
2008 mirrors have stub implementations for both declarations, including
the octree early return for `SKIP_OCTREE`. The grammar of a nonempty export
remains unverified. [OGRE wiki](https://wiki.ogre3d.org/OgreMax%2BScene%2BExporter)
[ApeEngine reader](https://github.com/alexribek/apeengine2/blob/5e21f1eca1f65327ce2cc588253be70d565560a0/CleanProject/OgreMaxLoader/Include/OgreMaxScene.cpp)
[Hardwar reader](https://github.com/andrewfenn/Hardwar/blob/2d57ad7eeea570c1407398b8794eaece48e4a183/dependencies/OgreMax/OgreMaxScene.cpp)

Source-search follow-up 2026-10-07: the local OgreMax scene DTD and pinned
DotScene DTD do not specify portalConnectedZones/octree fields. The published
2008 reader leaves their handlers unfinished. Targeted public XML/source
searches did not establish a later exporter grammar; this is a missing-evidence
finding, not proof that no such grammar exists. A named OctreeSceneManager or
runtime octree query index is not XML support for either payload grammar. Empty
declarations now match the published no-op; by default nonempty fields remain unsupported
diagnostics/strict rejections, with no complete-format claim.
An archived exporter document or actual export is needed to qualify their
structure and source behavior without inventing fields.

The follow-up recovered an original 2010 AND Entertainment
[scene reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp):
its portal handler remains unfinished and octree dispatch is absent. Six actual
2.6.1/2.6.2/2.6.3 public exports contain neither spatial payload. The original
exporter manual was inaccessible and archive retrieval timed out/rate-limited;
these results do not prove the absence of a later grammar. New non-spatial
development gaps from that reader are recorded in
[the source inventory](XML-COVERAGE.md#source-boundary), not hidden behind this
spatial evidence limitation.

Additional Internet search on 2026-10-07 found five more indexed public reader
copies with the same unfinished portal handler. The full pinned
[Wings-Of-Chaos reader](https://github.com/SabinT/Wings-Of-Chaos/blob/71359b1287613f82a35997c50a1c6c5882f98581/OgreMax/OgreMaxScene.cpp)
confirms that body; the indexed
[engine-showcase reader](https://github.com/nitaigao/engine-showcase/blob/c158b733777a923e41f6b394431cc128c74889bc/src/4ha6EW2cru.Renderer/OgreMax/OgreMaxScene.cpp)
and its header expose the octree declaration. The 2.6.1 XML excerpt recovered
from the Florida International University dissertation (listing 4.26) contains
environment settings and two entities. The SDK examples and nine additional
public exports also contain no nonempty spatial declarations. The syntax of
nonempty exporter-specific spatial payloads remains unverified.
[Dissertation export excerpt](https://digitalcommons.fiu.edu/nanna/record/10142/files/FI14110721.pdf?registerDownload=1&version=1&withMetadata=0&withWatermark=0#page=177)
[SDK and public export record](XML-COVERAGE.md#source-boundary)

The Elementum and GPU Pro 2 mirrors retain the same unfinished 2010 portal
handler. The separately exported data file described in the General settings
has its own [writer and runtime evidence](EXTERNAL-XML.md#separate-user-data-exports).
[Elementum reader](https://github.com/amireh/Elementum/blob/fcf49349327b483f35312fecfad48d5a86f4c65e/modules/src/OgreMax/OgreMaxScene.cpp)
[GPU Pro 2 reader](<https://github.com/QianMo/GPU-Pro-Books-Source-Code/blob/9899ba26f6dc60c843cea93a0de64ff8d97a8b36/GPU-Pro-2/03%20Global%20Illumination%20Effects/02%20-%20Level-of-Detail%20and%20Streaming%20Optimized%20Irradiance%20Normal%20Mapping/GPUPro/Externals/ogremax/OgreMaxScene.cpp>)

A historical DotScene DTD describes `octree/@binFile`, recursive octree nodes,
and per-mesh geometry offsets. Its container declaration spells `octnode`
while the node declaration spells `octNode`. The OGRE wiki attributes this
preprocessed .scene/.bin pair to the separate DotSceneOctree SceneConverter.
The traditional DotScene readers inspected here still have an empty
`processOctree` method. No OgreMax exporter source or export found so far
produces the converter's vocabulary.
[Historical DTD](https://github.com/Sphinkie/LongForgottenEarth/blob/da715c92581286cc62238de65e3a505c8feb9268/tutorials/dotscene.dtd)
[OGRE converter and add-on documentation](https://wiki.ogre3d.org/Tools%3A%2BBlender)
[DotScene reader example](https://github.com/OpenHMD/OpenHMDDemo/blob/6f6130fb2844c6eac5cee0a5f49f7c1a9e3d0a33/DotSceneLoader.cpp)

On 2026-12-11, the original 3DS Max exporter manual and the 2.6.2/2.6.4
download pages were recovered from the web archive. The General page lists
the scene manager setting and the change history records when Terrain became an
available type. Neither page describes fields for an octree or portal XML
payload. The archived 2.6.2 and 2.6.4 viewer and 3DS Max package links returned
404. The viewer manual confirms
that the Viewers package contained the scene reader and sample project.
[Archived original manual](https://web.archive.org/web/20140330144344/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax)
[Archived original change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[2.6.2 downloads](https://web.archive.org/web/20140211232423/http://www.ogremax.com/downloads)
[2.6.4 downloads](https://web.archive.org/web/20150115015937/http://www.ogremax.com/downloads)
[Archived viewer source guide](https://web.archive.org/web/20160406111128/http://www.ogremax.com/Documents/OgreMaxViewer/source-code.html)
[2.6.3 mirror](https://xiazai.zol.com.cn/detail/46/457689.shtml)

The 2.6.3 3DS Max mirror download subsequently succeeded. Each viewer
architecture has one reference to the `portalConnectedZones` XML string.
Both compare the current scene child and unconditionally resume iteration.
The relevant instructions start at `0x1400aa908` and `0x45e27a`. The examined
3DS Max and Maya 2.6.3 modules lack the exact `octree` XML tag. The 3DS Max
module contains octree manager symbols and editor helpers for portals/zones.
The loader accepts the empty declarations as no-ops. A populated payload
from an exporter would establish which additional decoder work is needed.
[2.6.3 archive mirror](https://xiazai.zol.com.cn/detail/46/457689.shtml)

A follow-up checked eight distinct 3ds Max plug-ins and four Maya plug-ins
from the recovered 2.6.3 packages, covering narrow and UTF-16LE literals.
Each contained the terrain export field `dataFile`. None contained
`octree` or `portalConnectedZones` as a complete XML string. In both
viewers, `portalConnectedZones` occurs solely in the no-op dispatch. The
identified community mirror for the separate 2.6.4 package returned HTTP 404.
The results establish the reader behavior for the inspected packages and
leave historical writer output beyond that sample unverified.
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml) · [2.6.4 mirror reference](https://lofigames.com/phpBB3/viewtopic.php?f=11&start=20&t=448)

`scene/@sceneManager` defaults to generic. The five categories generic, interior,
exteriorclose, exteriorfar and exteriorrealfar are case-insensitive without
trimming. Other strings are exact native factory names in the source; an empty,
padded or prototype-like name must not accidentally become generic.

The Three.js bridge supplies a native graph and live octree broad-phase queries
for the four non-generic categories. Supported exact names are
`DefaultSceneManager`, `OctreeSceneManager`, `TerrainSceneManager` and
`BspSceneManager`. The latter requires a decoded level for each world file.
Unregistered names produce `E_UNSUPPORTED` diagnostics or strict errors.

The original 2.6.3 exporter maps its Standard Terrain choice to
`TerrainSceneManager`. The 3ds Max x64 module pairs the display name and factory
name at the fifth entries of tables `0x180cfc7f0` and `0x180cfc818`. The viewer's
root terrain handler at `0x1400b3b30` reads `dataFile`, `renderQueue` and user
data, then finds the `Terrain` node for its up-axis orientation. OGRE 1.7.4
implements this manager on top of OctreeSceneManager. The loader implements its
XML terrain node and replacement behavior with adapter-backed world geometry.
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml) · [OGRE 1.7.4 sources](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz) · [Terrain contract](TERRAIN.md#standalone-terrain-and-scene-managers)

The terrain manager exposes an optional world fragment for ray queries with
adapter-decoded heights. The loader evaluates the surface under the final
terrain node and applies the same result sorting and limits as for movables.
[World fragments and adapter data](SCENE-QUERIES.md#terrain-world-fragments)

The named `OctreeSceneManager` and `TerrainSceneManager` use the plugin's
sphere/AABB final query predicate, Entity attachment gates, first-volume
SceneNode visits and asymmetric pair filters. They can reject a
point outside a thin plane's box even when that point lies inside the plane's
origin-centred bounding sphere. Category selections and other named/custom
managers retain the documented generic bridge predicate, not an assertion of
which installed plugin OGRE's category lookup would choose. A factory registered
for either octree-derived name may provide the broad-phase selection. The loader
applies the final predicate.
[Query rules](SCENE-QUERIES.md#named-octree-queries)
[OGRE 1.7.4 source archive](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)

Development checks exercised both scene dialects, bone attachments,
masked peers, ordered volumes, moving bones and ray sorting. A separate C++
reference matched 2,400 complete box, sphere and ray result lists on a
36-movable scene, including 449 nonempty result lists. These comparisons
exercise the geometric predicates and candidate completeness.

```js
loader.sceneManagerFactories = new Map([
  ['MySceneManager', ({ requested, category, id }) => ({
    scene: new THREE.Scene(),
    queryCandidates: (records, query) => myConservativeSelector(records, query)
  })]
]);
```

Category registrations use lowercase category keys; named registrations use
exact names. The Map is copied per operation and every entry validates before
I/O. Factories receive a frozen name/category/id descriptor with an optional
copy of spatialDeclarations, never executable
XML or permission to omit XML conversion. They return a fresh empty unattached
Scene, optionally with a synchronous queryCandidates function. Scene reuse,
invalid output and async factories reject E_FACTORY; original callback failures
retain their cause. Rejected async outputs are consumed without unhandled
promise rejections. Original manager render callbacks are composed, not discarded.

The candidate selector also serves native stencil caster discovery. It
receives the directional light's query box or the positional light's
attenuation sphere. A native Three.js light with unlimited range provides
an infinite-radius sphere. The loader applies the manager's final geometric
predicate, followed by its stencil visibility and far-distance rules.
[Stencil caster queries](STENCIL-SHADOWS.md#source-caster-selection-and-finite-extrusion)

After all CPU field preflight, the manager is instantiated once before target
allocation/mounting/material discovery and later consumed by graph assembly.
Factory-provided initial background/environment/override resources enter the
operation allocation ledger. Referenced XML models do not create separate
manager instances. XML selection/masks/objects/targets/resources remain owned
by the loader, not delegated to the factory.

## Portal-connected zones

For XML that selects `sceneManager="PCZSceneManager"`, the application can
initialize zones in the exact-name factory. This follows the separation
between manager creation and scene initialization in the
[OGRE PCZ manual](https://ogrecave.github.io/ogre/api/latest/pczscenemanager.html).
The loader computes visibility and spatial queries. The application supplies
connections and either membership or world enclosures. An empty `portalConnectedZones` element
does not initialize a manager. The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1308-L1315)
has no implementation for its contents.

For example, a viewer at positive Z looking down the negative Z axis starts
in the hall. The opening faces the hall. The opposite winding lets a camera
in the gallery see back into the hall.

```js
const doorway = [
  new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(1, 2, 0), new THREE.Vector3(-1, 2, 0)
];
loader.sceneManagerFactories.set('PCZSceneManager', () => ({
  scene: new THREE.Scene(),
  portalZones: {
    zones: ['hall', 'gallery'],
    defaultZone: 'hall',
    zoneOf(object) {
      if (object.isCamera) {
        const eye = object.getWorldPosition(new THREE.Vector3());
        return eye.z < 0 ? 'gallery' : 'hall';
      }
      if (object.name === 'painting') return 'gallery';
      if (object.name === 'threshold') return ['hall', 'gallery'];
    },
    portals: [
      { from: 'hall', to: 'gallery', corners: doorway },
      { from: 'gallery', to: 'hall', corners: doorway.slice().reverse() }
    ]
  }
}));
```

Use `renderOgreScene(renderer, scene, camera)` or an XML texture update.
Each view begins at the camera's home zone. A movable can have a home and
visitor zones. Returning undefined requests enclosure lookup. The callback receives
the object and the scene. The loader passes movable owners, including plane
and entity holders. It tests their live world bounding boxes, respecting
existing visibility and camera layers. Nested views recover the outer
visibility flags even after a draw fails.

Use exactly one shape per connection, expressed in final Three.js world units.

| Shape | Behavior |
| --- | --- |
| `corners` | Four finite, planar, convex Vector3 corners wound toward the source. Perspective views clip through the eye and orthographic views along the viewing direction. An opening closer than the near clip can still admit visible objects. |
| `box` | A nonempty THREE.Box3 admits the adjoining zone when the volume is visible. |
| `sphere` | A THREE.Sphere with a positive radius admits the adjoining zone when visible. |
| `anti: true` with `corners` | Omit `to`. Both sides can obscure a farther opening fully contained in the projected wedge. |

Set `enabled: false` to close a link. Static arrays and coordinates are copied
during factory preparation. For moving doors use a synchronous
`portals(scene, camera)` returning a fresh list. A zoned query passes undefined
as its camera. Invalid links or memberships raise `E_FACTORY`. Independent
paths can reveal different objects in one zone. Cycles stop at an ancestor.

### Enclosures and sky selection

The [OGRE PCZ manual](https://ogrecave.github.io/ogre/api/latest/pczscenemanager.html)
describes enclosure nodes and a zone for the sky. Supply their final world
boxes in the factory. For example, an interior room and an outdoor sky can
use the following configuration inside the factory result.

```js
const portalZones = {
  zones: ['outdoors', 'room'],
  defaultZone: 'outdoors',
  skyZone: 'outdoors',
  enclosures: new Map([
    ['room', new THREE.Box3(new THREE.Vector3(-4, 0, 0), new THREE.Vector3(4, 3, 8))]
  ]),
  portals: [
    { from: 'room', to: 'outdoors', corners: doorway },
    { from: 'outdoors', to: 'room', corners: doorway.slice().reverse() }
  ]
}
```

With `enclosures`, the membership callback is optional. Its explicit results
take priority. Static maps and boxes are copied at setup. A synchronous
`enclosures(scene, camera)` provider may return a fresh Map for moving
rooms. The camera is undefined during queries and point lookups. Each box
must be nonempty and finite with representable Float32 volume. Invalid
factory data raises `E_FACTORY`.

`findOgreZoneForPoint(scene, worldPoint)` returns the smallest enclosing
zone, including points on a face. Equal volumes use OGRE UTF-8 name order.
The fallback is `defaultZone`. This lookup leaves tracked membership alone.
With tracking disabled, automatic assignments follow current enclosures.
With tracking enabled, the box supplies a starting home. A later move across
a closed door retains that home until a valid transition or explicit relocation.
The point lookup may therefore differ from `getOgreZoneMembership`.

The optional `skyZone` must be visible to draw XML sky boxes, planes and
domes. A visible doorway suffices. Disabling an individual sky still wins.
Camera-relative sky faces stay outside BSP and PCZ movable queries and
therefore never become independent room members. Each view restores the
previous flags, including when a nested render or provider fails.

The [OGRE 1.7.4 source archive](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)
defines these decisions in OgrePCZSceneManager.cpp (findZoneForPoint and
setSkyZone), OgrePCZone.cpp (getAABB) and OgreDefaultZone.cpp (findVisibleNodes).
Temporary checks on 2026-12-12 covered 460 enclosure, exclusion, attachment
and error cases. Another 240 checks covered directed intersection searches,
visiting objects, disjoint enclosures and invalid providers. The combined zone, sky, light and motion probes passed
15,784 WebGL checks across Chromium and Firefox, both WebGL versions and
both projections. These include the 8,064 sky checks. They use factory
topology and do not establish an exporter-specific XML grammar.

### Moving portals

A factory can supply a moving doorway and a second, larger opening. Set
`trackPortals: true` to let a smaller door cross into another room. This
setting is independent of object motion and light filtering. It defaults
to false so applications that manage both endpoints can keep doing so.

```js
const portalZones = {
  zones: ['hall', 'lift', 'gallery'],
  defaultZone: 'hall',
  trackPortals: true,
  zoneOf: object => object.userData.room,
  portals: () => [
    { id: 'entrance', from: 'hall', to: 'gallery', corners: galleryCorners },
    { id: 'lift-door', from: 'hall', to: 'lift', corners: liftCorners() }
  ]
};
```

Pass this record alongside the scene in the PCZ factory result. The first
observation establishes positions. If the moving door passes from the front
to the back of the larger entrance, its home becomes `gallery`. A smaller
opening can also change destination by crossing a larger opening inside its
target zone. Antiportals can change home but never act as transport links.
Only a strictly larger enabled opening can transport a link. Quad crossings
test both swept capsules and the previous and current planes. Box and sphere
links test current containment with the same `outward` convention as movables.

After a managed view, zoned query or intersection query, inspect
`getOgrePortalConnection(scene, 'lift-door')`. It returns a detached
`{from, to, enabled, anti}` record or undefined for an unobserved, removed
or untracked link. An antiportal has no destination. Unnamed links use
their zero-based provider position. Stable IDs preserve transfer order across
provider reordering. Changing a supplied endpoint, shape family or role
resets tracking for that ID. A failed membership selection keeps the last
accepted state. A newer nested selection takes priority and a stale outer
commit fails with `E_RUNTIME`.

The [OGRE 1.7.4 PCZ source](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)
defines zone traversal in OgrePCZSceneManager.cpp lines 540–566, transfers
in OgreDefaultZone.cpp lines 272–399 and crossing tests in OgrePortalBase.cpp
lines 781–868. The Three.js provider supplies world shapes. The loader
detects movement from successive observations because it has no source
PCZSceneNode dirty flag. These runtime rules introduce no XML elements.

### Motion and lighting

Both options on `portalZones` default to false. The application supplies the
topology and any enclosing geometry. These options introduce no XML tags.

- Set `trackMotion: true` to seed each camera, movable and filtered light
  from `zoneOf` or enclosure lookup. A changed explicit home seed explicitly relocates that object.
  Subsequent managed views and zoned queries compare world positions.
  Use unique nonblank string `id` values on dynamic doors that can reorder.
  Otherwise the array index identifies a door across observations.
- A quad admits a front-to-back crossing when the swept origin intersects
  the swept opening capsule and the object's X half-extent is smaller
  than the opening radius. A single move can cross multiple doors. Add
  a reverse connection with reversed winding to allow return travel.
  Box and sphere links enter on containment. Set `outward: false` for exit.
  The box includes its boundary and the sphere excludes it. Disabled
  connections and antiportals never transport objects.
- Touching links extend movable membership to visiting zones. Cameras and
  lights use one home. `getOgreZoneMembership(scene, owner)` returns a new
  array with the home first, or undefined before observation or without
  tracking. Invalid membership callbacks leave earlier assignments intact.
  History advances on successful selection even if a later draw fails.
- Set `filterLights: true` for per-view point, spot and directional light
  selection. The camera must see at least one affected zone. Point and spot
  lights use the attenuation sphere and distance to each opening's centre.
  Directional lights test their forward half-space. Successive openings clip
  the light path. The resulting list applies to the whole view. Ambient
  lights retain their existing handling. Sky selection uses `skyZone`.

On 2026-12-12 temporary motion probes checked 152 assignments, rejected
32 invalid links and checked recovery after callback failures. Chromium and
Firefox each passed 945 checks on each of WebGL 1 and 2, using XML and native
lights, independent cameras, two projections and both parse paths.

The implementation follows OgreDefaultZone, OgrePCZCamera, OgrePCZFrustum,
OgrePortalBase and OgrePCZSceneQuery from the
[OGRE 1.7.4 plugin](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz).
See [zoned queries](SCENE-QUERIES.md#portal-connected-zone-queries).

Temporary development probes on 2026-12-12 passed 985 checks per browser and
WebGL version on Chromium and Firefox, including main and nested XML views,
stencil and texture routes, moving links, antiportals, visitors and recovery.
CPU probes checked 368 query results, 136 malformed definitions and 22 resource
release cases. The BSP replay retained 2,310 reference ray comparisons and
per browser 12 main views, 12 texture views, three nested and three recovery cases.

## BSP world geometry

`OgreMaxScene::LoadTerrain` calls the selected scene manager's
`setWorldGeometry(dataFile)` for a nonempty file, then sets a nonempty world
queue. It only orients a source scene node named `Terrain` if one exists.
OGRE 1.7.4's `BspSceneManager` replaces its level on each file and uses source
world coordinates. The recovered Windows OgreMax 2.6.3 Viewer binaries contain
Octree manager symbols and the portal tag but yield no BSP or PCZ factory
symbols. The BSP implementation follows the published generic OgreMax dispatch
and the OGRE plugin contract. No original OgreMax BSP scene was identified.
[OgreMaxScene.cpp](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
[OGRE 1.7.4 sources](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)
[OGRE BSP level API](https://ogrecave.github.io/ogre/api/14/class_ogre_1_1_bsp_level.html)
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml)

A scene with the exact BSP name accepts case-insensitive `.bsp` extensions.
Each file reaches the terrain adapter in XML order. The last nonempty reference
owns the published level and the last effective queue, which survives
replacement and defaults to 25. Inline application data continues to fold
through empty declarations. The graph lives in the source coordinate frame
without inheriting the nodes container's transform. A `terrain` declaration
applies the OgreMax up-axis orientation to an existing XML node named
`Terrain` in document order. The BSP loader creates no such named node.
`parse()` is synchronous and retains a deferred holder.
[Adapter format and example](ADAPTERS.md#bsp-world-geometry)

Use the exported `renderOgreScene(renderer, scene, camera)` with a single
camera for BSP scenes.
The loader uses the camera's source-space leaf, its packed potentially visible
set and each target leaf's frustum, then submits shared static surfaces once
and selects live movables by their source bounding spheres. Entity spheres
include their largest derived source scale. Eighteen integrated ray and
visibility cases cover positive and negative scales in X-, Y- and Z-up scenes
with and without coordinate conversion. An outside camera
sees all non-solid clusters. Static geometry follows the plugin's early-sky
dispatch with prelit, non-casting, non-receiving draws. XML render textures use
the same scoped traversal per view, and a nested update restores the suspended
parent view's flags. Two engines each verified 12 screen and 12 XML RTT frames
across ordinary, additive stencil and modulative stencil views, with perspective
and orthographic cameras. Each technique exercised nested RTT visibility
restoration and a render failure followed by a successful retry. Both engines
reported zero WebGL errors.

The OGRE SDK's `chiropteradm.bsp` has 1,796 internal nodes, 1,807 leaves and
3,110 solid brushes. The loader's traversal matched every Float32 result in
2,310 vertical-ray comparisons with a C++ reference from the OGRE 1.7.4
predicates, including 2,192 rays with hits. Development checks also exercised
13 malformed decoder inputs and cleanup of superseded, invalid and disconnected
graphs. The verification of static pixels uses independent synthetic geometry.
[OGRE SDK sample archive](https://raw.githubusercontent.com/OGRECave/ogre-next/master/Samples/Media/packs/chiropteraDM.pk3)
[Ray and intersection query contract](SCENE-QUERIES.md#bsp-world-fragments)

## Live query octree

Ray, box and sphere queries build bounded-depth octree cells from the current
validated movable records. Bounds envelope both source AABBs and spheres;
crossing objects stay at their parent without duplication. Zero-size and extreme
cells terminate conservatively. No stale persistent tree survives object motion,
geometry/instance edits or graph additions. Masks and type filters apply first,
and the existing exact OGRE bridge predicates decide final hits afterwards.
Results retain graph order and ordinary ray sorting/limits. Plane volumes and
intersection pairs currently keep the exact scan, without changing results.

Custom selectors receive copied/frozen record views with independent shape
objects, plus an independent query shape. They return original supplied views
once each; new records, duplicates and asynchronous output reject E_FACTORY.
Mutating copied bounds does not mutate the caller's query or final predicate
inputs. The selector must be conservative; the loader cannot prove arbitrary
application code never omits a real candidate.

## Integrated development evidence

Development 2026-10-07. Query/bound helpers hold original operation ownership
through world updates and selector callbacks. Active unload rejects without
closing the operation; disposed imported graphs reject. Shape snapshots isolate
this call's final predicates even if a selector edits its request, copied record
bounds or the caller's original shape through a closure. Sparse selector results
and sparse type filters reject instead of silently dropping candidates.

Source face-ray handling now tests only a selected face's other two coordinates,
matching pinned [Math::intersects](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMath.cpp).
Checking the recomputed plane coordinate had caused a zero-thickness plane at
z=0.3 to miss after subtraction roundoff. No epsilon or enlarged oracle tolerance
is used; parameter distance still derives from the actual input plane/origin.

CPU diagnostics pass6,720 operations: 32 movables force split cells, seven native
manager requests, both XML dialects, five query families, bit31 masks, hidden
movables and rest/motion/recovery. Separate cases cover all four shape snapshots,
six malformed/async selector outputs and retries, nested query scopes, matrix-
update unload rejection, custom Octree final predicates and disposed helpers.
Existing query/shadow-bound tests pass14/14, or23/23 including clipping and both
LOD strategy suites, without assertion changes. Chromium
adds210 exact-RGBA native-control frames across the seven managers, both camera
projections, five families and rest/motion/recovery, GL0. These are transient
diagnostics, not new automated regressions or complete format/plugin evidence.
A48-frame prior combined skin/pose LOD stencil/nested-error replay also retains
its expected shadow controls with GL0 after the new bound-liveness scopes.

## Still open

[Explicit geometry regions](SCENE-QUERIES.md#explicit-geometry-regions)
now share owners across scene queries, PCZ and BSP visibility and stencil
selection. The instanced manager supports the default Three.js rendering grid
and [OGRE 1.7 batch instances](SCENE-QUERIES.md#ogre-17-batch-instances).

No octree XML field grammar is invented by this runtime index. The published
reader's octree/portal functions are unfinished, and complete exporter grammar
remains to establish. [Moving portals](#moving-portals) use supplied connections.
Broader combinations of terrain/BSP rendering and shadow-caster culling
still need qualification. BSP shader,
patch, lightmap and sky conversion belong to the binary-resource adapter.

OGRE 1.7.4's `PCZSceneManager` factory requires a separate `init()` call to
create the default zone. Its visibility traversal starts at the active
camera's home zone. The recovered OgreMax reader creates the requested factory
and emits its creation callback, and the portal handler has an empty body.
This leaves PCZ setup to the application or another reader unless a later
exporter contract is found.
[OGRE 1.7.4 PCZ source](https://archive.debian.org/debian/pool/main/o/ogre/ogre_1.7.4+dfsg1.orig.tar.xz)

## Spatial declarations and dialect selection

The [2008 source](https://github.com/alexribek/apeengine2/blob/5e21f1eca1f65327ce2cc588253be70d565560a0/CleanProject/OgreMaxLoader/Include/OgreMaxScene.cpp#L1732-L1740)
checks SKIP_OCTREE and leaves the octree handler empty.
The [later portal handler](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1308-L1315)
also has no operational fields. The following policies apply after load
option filtering and only to direct scene children.

| Selection | Populated declaration |
| --- | --- |
| Default OgreMax, spatialDeclarationMode = validate | Diagnose unknown content. Strict mode raises E_UNSUPPORTED. |
| OgreMax, spatialDeclarationMode = ogremax | Keep the reader's no-op, record W_IGNORED_SPATIAL even in strict mode. |
| DotScene with octree binFile or octNode | Decode the converter's XML grammar. A populated geometry table needs an external decoder for full loading. |
| Other DotScene spatial blocks | Ordinary unsupported-field diagnostics or strict failure. |

Empty declarations remain inert. The optional OgreMax policy does not alter
unknown-field checks elsewhere. Embedded entities, resource locations, scripts
and model names cannot trigger loading. Portal traversal uses the separate factory configuration above.

When declarations are present, scene.userData.ogreSpatialDeclarations contains
their records in document order. The manager factory receives a separate
spatialDeclarations copy. Opaque records have tag, mode (empty, unsupported or
ignored) and source with the usual XML metadata fields. Attributes, ordered
element children and direct text including CDATA survive. Comments and the
relative placement of text between elements are outside the metadata model.

### Historical DotScene octree

The [historical DTD](https://github.com/Sphinkie/LongForgottenEarth/blob/da715c92581286cc62238de65e3a505c8feb9268/tutorials/dotscene.dtd#L278-L310)
defines an external binFile, one root node and recursive node and mesh
records. It spells the root octnode and the element octNode. Both spellings
are accepted. The [OGRE scene manager FAQ](https://wiki.ogre3d.org/SceneManagersFAQ)
describes the accompanying tool for merging scene geometry into octree nodes.

Each decoded record has mode dotscene, binFile, nodes and meshes. The flat
tables use zero-based indices and preserve depth-first document order.
Each node holds parent (-1 at the root), px, py, pz, width, height and depth.
Each mesh holds its owner node index, geometry counts and material name and
texture. The parser reads binaryDataOffset, vertTotal, triTotal and optional
normalTotal, colorTotal, texSets and texTotal. Missing optionals stay absent.
Geometry precedes material and child nodes precede meshes. Negative sizes,
fractional counts and unsafe offsets fail before resource lookup.

Synchronous parse exposes the records without I/O. Full loading places each
decoded draw in the source world frame and applies axis and unit conversion
once. Node bounds are retained as descriptors. No local-origin convention
or binary byte layout is inferred. Each mesh carries ogreOctreeMesh and
ogreOctreeNode indices in userData. Native geometry bounds drive scene
queries and frustum culling. Missing material overrides use the same named
script mappings and scene companion as other scene draws. See the [binary adapter](ADAPTERS.md#dotscene-octree-binary).

Development checks on 2026-12-12 used synthetic XML and a 72-byte test
companion served over HTTP. Two triangles at distinct offsets and with
different materials were drawn on screen and in an XML render texture.
Chromium and Firefox each passed 312 assertions per WebGL version (1 and
2), covering axis and unit conversion, query hits, adapted and borrowed
materials, disposal, and the same XML under the inert OgreMax policy.
Temporary Node probes exercised malformed records, skipped blocks, callback
isolation, unsafe numbers, index and attribute mismatches, rollback and retry.
No original populated OgreMax export or production converter binary was
available for this verification.
