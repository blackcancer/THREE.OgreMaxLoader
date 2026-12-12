# XML flag aliases

## Versioned movable masks

The OgreMax 2.4.4 change history introduced clearing a movable mask. The 2.6.3
Viewer records whether the attribute text is nonempty, then calls the setter
with the decoded value. An explicit `queryFlags="0"` excludes the movable from
OGRE queries and mask-aware Three.js raycasts. An explicit
`visibilityFlags="0"` clears all Three.js drawing layers on the movable.
Omitted or empty modern attributes retain their default. The XML camera's
movable visibility mask is stored in `userData.ogreVisibilityFlags`. Its
Three.js viewing layers continue to be independently configurable.
[OgreMax exporter change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[OgreMax 2.6.3 Viewer archive](https://xiazai.zol.com.cn/detail/46/457689.shtml)

The loader uses this behavior for an OgreMax XML root declaring
`ogreMaxVersion` 2.4.4 or newer. A model without a declaration inherits its
referencing document's version. For versionless standalone exports, set
`loader.ogreMaxVersion = '2.6.3'` when the exporter version is known. The
legacy and DotScene compatibility defaults treat zero as an unset mask.
An adapted particle drawable retains its own mask when no source setter
applies. Mask values outside the unsigned 32-bit range fail during XML
validation before dependency loading.

## Alias declarations

OgreMax scene containers `queryFlags` and `visibilityFlags` declare `queryFlag`
and `visibilityFlag` entries with a name (default empty) and zero-based `bit`
(default 0). Bits 0–31 are supported. Names are case-sensitive; empty/duplicate
names are source-valid and different names may share a bit. Maps safely retain
names such as `__proto__`.

Versionless input, earlier versions and DotScene keep the
[2008 behavior](https://github.com/alexribek/apeengine2/blob/5e21f1eca1f65327ce2cc588253be70d565560a0/CleanProject/OgreMaxLoader/Include/OgreMaxScene.cpp#L1265-L1307).
Each block replaces its vector, including an empty reset.

From OgreMax 2.6.3 the loader applies the verified Viewer behavior in XML
order. Query blocks append. Each visibility block starts writing at the
**current query count**, even for an empty block. It retains existing
visibility rows below that index, fills missing rows with an empty name and
bit 0, and drops the previous tail. For instance, two query rows followed by
one visibility row produce three visibility rows. Skipping query aliases
leaves the insertion index at zero. Numeric movable flags remain independent.

The [2011 reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1405-L1446)
and [2.6.3 Viewer](https://xiazai.zol.com.cn/detail/46/457689.shtml)
agree on this unusual rule. The x64 Viewer reads the query vector at
`0x1400aecf4` and again at `0x1400af087` before resizing the visibility
vector. The threshold is the verified Viewer version. The first exporter
release with this behavior is unknown.

`ogreQueryFlagDeclarations` and `ogreVisibilityFlagDeclarations` retain the
ordered rows including duplicates. Native clone and JSON preserve these
plain arrays. `getOgreFlagName(scene, 'query', bit)` and the corresponding
`'visibility'` lookup return the first match, following
[FlagAliases::GetBitName](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxTypes.hpp#L924-L957).
An unassigned bit returns `undefined`. An empty name returns `''`.
The live mask Maps select the last duplicate name. They are independent
snapshots and are lost on native JSON serialization. Both namespaces validate
during preflight before publication, including every overwritten block.

Temporary development checks matched an independent C++ vector model for
9,330 ordered sequences. Another 128 sync and async loads exercised versions,
dialects, strictness, skips, high bits, duplicate bits, cloning and JSON.
Chromium and Firefox each passed 321 checks including 256 projected frames.
Another 64 malformed overwritten blocks failed before dependency I/O and
accepted corrected retries on the same loaders.

The scene exposes `userData.ogreQueryFlagAliases` and
`userData.ogreVisibilityFlagAliases`. Each Map contains unsigned mask values,
not bit indices. Numeric movable-object attributes remain numeric; aliases do
not introduce an expression language absent from the source format.

```js
import { combineFlags, getOgreFlagName } from '../OgreMaxLoader.js';

const firstName = getOgreFlagName(scene, 'query', 31);

camera.layers.mask = combineFlags(scene.userData.ogreVisibilityFlagAliases, ['world']);
raycaster.params.OgreMax = {
  queryMask: combineFlags(scene.userData.ogreQueryFlagAliases, ['selectable'])
};
```

An empty name array returns zero. Repeated selections are idempotent. Unknown
names, fractional/negative/out-of-range bits and malformed
entries fail rather than silently selecting another group. Query and visibility
filters are independent: Three.js raycasting also observes raycaster layers.
The bit-range guard is a portable native-mask contract; the historical integer
descriptor can retain unsafe indices, whose shift behavior is not reproduced.
Eleven loading/vector CPU regressions include 72 public replacement/reset cases
and 256 malformed-overwritten sync/async rejections with no dependency effects.
The loading WebGL recipe includes 160 imported/native alias frames covering
red/blue mask selection, empty reset, retained rendering after a malformed
overwritten declaration and corrected retry. See [loading policy](LOAD-OPTIONS.md).
Plane meshes and each billboard quad apply their XML set-level masks and render
queue directly, since Three.js does not inherit layers/renderOrder from a group.

The exported `queryOgreScene` now implements generic ray/box/sphere/plane-volume/
intersection selection using movable-level XML masks, independent of visibility
and Three.js layers. Entity/submesh and set/quad aggregation, attachment boxes,
camera/light parent bounds, billboard default expansion and unused shared vertices
have CPU evidence; 320 WebGL frames qualify five families and mask error/recovery.
Default types exclude lights/effects as in OGRE. This is separate from the native
triangle Raycaster above and does not implement portal/octree or every payload/
batch/factory query policy. See [scene queries](SCENE-QUERIES.md).

## Render queues and priorities

OgreMax `renderQueue` accepts a numeric queue or a name with an unsigned
offset, such as `main+5`. For the versioned 2.4.4+ path the sum wraps to one
byte before the `max` cap of 105, as observed in the 2.6.3 Viewer. Legacy and
DotScene compatibility input saturates at 105. The loader rejects offsets
above 255 and priorities above 65535. Absent ordinary queues default to
`main` (50) and explicit background queue 0 survives batch rebuilding.
Additional material passes remain inside the owning queue/priority.
Billboard sets retain pass-major order within their priority.

The OgreMax 2.4.4 exporter introduced custom subentity queues. The 2.6.3
Viewer's ordinary entity path applies the subentity materials. Its explicit
geometry managers set the queue on the temporary entity, then OGRE rebuilds
their mesh buckets under the manager queue. The Three.js loader applies
authored subentity queues on ordinary drawables. For versioned later exports
it also applies those queues on entity-specific manual LODs and preserves
the current material when an override slot has no material name.
[OgreMax exporter change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[OGRE static geometry](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStaticGeometry.cpp)
[OGRE 1.8 instanced geometry](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreInstancedGeometry.cpp)

## Rendering distance

For XML `renderingDistance`, import `renderAtDistance` from `OgreMaxLoader.js`
and call `renderAtDistance(scene, renderer, camera)` in place of the direct render.
Zero is unlimited; the cutoff includes the world-scaled geometry bounding radius.
Filtering restores visibility in a finally block, including nested render calls.
Direct `renderer.render` does not apply this optional distance policy.
The XML threshold is converted by the source-unit conversion parent when enabled;
ordinary object scaling affects the radius, not the threshold itself.
Browser regressions verify near/far/near plane pixels and both submeshes of an
XML Entity appearing/disappearing together. Application visibility is restored
after every filtered frame.

Billboards use a conservative radius covering all camera-facing orientations,
including nonuniform parent scales; this can retain a billboard longer than an
orientation-specific exact bound, but avoids hiding visible geometry too early.

Animated morph/skinned objects recompute their origin-centred bounding sphere
from current deformed vertices on each filtered render. Bounds are stored on the
object, not shared geometry. This costs O(vertex count) for each distance-limited
animated object; advance animation before rendering.

An XML Entity uses one origin-centred radius derived from all its base mesh
subrenderables, matching OGRE's entity-level cutoff rather than culling each
Three.js submesh independently. Attached movables keep their own visibility.
OGRE's [Entity radius](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp)
comes from the Mesh radius, so current skeletal/morph deformation does not
expand this entity-level distance threshold; directly filtered application
meshes still use live bounds. Explicit static and instanced manager members
bypass their temporary entity holders. They are assigned to OGRE ten-bit cells
from transformed submesh bounds, XML `origin` and `dimensions`; members in the
same cell use one centre and combined radius for `renderAtDistance`. Equal
overlaps choose the lower cell, including negative coordinates. Out-of-grid
geometry fails with `E_RANGE`. Native Three.js frustum culling now uses a
shared region sphere, so members enter or leave the frustum together.
Compatible explicit static surfaces in one cell and material bucket are merged
into one draw. Compatible explicit instanced surfaces also merge per
cell/material, using native instancing for identical shapes or a dynamically
rebuilt draw for unlike shapes. Other batch/LOD variants and per-shadow-camera
distance policies remain unqualified.
Formula reference:
[OGRE MovableObject camera notification](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp).
The [pinned StaticGeometry source](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStaticGeometry.cpp)
assigns each submesh's transformed bounding box to the cell with the largest
overlap, using `floor((point-origin)/dimensions)` with cell coordinates from
-512 through 511. Its camera cutoff is region-centre distance greater than
`renderingDistance + regionBoundingRadius`.

Format references: the historical [OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx),
`LoadQueryFlagAliases` and `LoadVisibilityFlagAliases`, and
[OgreMaxUtilities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx),
`ParseRenderQueue`.
