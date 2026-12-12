# Scene ownership frames and creation-aware fallback

Nested-view mesh LOD selections and private attachment suppression now return
with suspended parent camera state, including native child entry and caught
errors. Both stencil routes select LOD before their early queue/caster planning.
CPU/Chromium evidence and exact remaining boundaries are in
[LOD.md](LOD.md#nested-views-and-stencil-preparation); full frame parity stays open.

Primary evidence: published [OgreMaxScene.cpp](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx),
[OgreMaxModel.cpp](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx),
[OgreMaxTypes.hpp](https://www.drivehq.com/folder/p4906403/1245194823.aspx)
and pinned [DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp).
Portions of this work provided by OgreMax (www.ogremax.com).
These establish the cited implementations, not every exporter-version grammar.

## Ownership

The nodes container's position, rotation and scale are not the scene coordinate
conversion frame. They affect only objects owned by that container.

| Object | OgreMax owner | DotScene bridge owner |
| --- | --- | --- |
| Direct scene light | Scene coordinate frame, without nodes TRS | Same |
| Direct scene camera | Scene coordinate frame, without nodes TRS | Nodes container |
| Environment camera | Not an OgreMax root-camera grammar claim | Nodes container |
| Ordinary node movable | Owning node | Owning node |
| Model movable | Model instance owner | Model uses OgreMax semantics |
| Bone attachment movable | Attachment frame | Attachment frame |
| External adapter holder | Scene coordinate frame, without nodes TRS | Same bridge extension |

The optional axis/unit conversion still applies to scene-level holders.
Unattached native OGRE objects are represented by attached Three.js objects
under this conversion frame; this is a portable bridge representation, not an
assertion that the original native objects had a scene-node parent. The pinned
DotScene reader's root-camera attachment is source-backed; retaining camera-local
XML position/normal in this bridge is an extension beyond that pinned path.

## Creation and selection

Scene `LoadLight` disables default lighting after successful creation, irrespective
of visibility, power or node/bone ownership. Model constructors and adapters do
not clear this source flag. Only when it remains eligible does the utility check
the reserved light name and adjust black ambient. Private weak scene identity
records creation provenance, rather than trusting mutable public metadata.
Operation-local masks remain immutable and failed graphs cannot affect retries.

SKIP_SCENE_LIGHT and SKIP_SCENE_CAMERA use the source null-node-owner rule:
scene bone attachments are selected as well as direct scene declarations.
Ordinary node-owned and referenced-model objects remain. Selection walks only
recognized ownership edges before preflight and discovery, preserves caller DOM,
and does not enter opaque user data or temporary batch descriptions.

## Qualification

Seven CPU regressions cover 144 axis/conversion/dialect/projection/strict/public
entry configurations with independent component-based position/direction oracles;
12 live camera-tracking configurations; query parent frames; 12 external-adapter
configurations; 20 scene/model/bone/adapter origin configurations; 12 bone-skip
configurations with malformed skipped values, opaque/prototype paths and caller
DOM retention; and failed-assembly/retry provenance isolation.

`npm run test:browser:frames` compares 864 imported frames with 864 independent
native controls, 1728 centre/edge pixel probes on each side, exact RGBA and draw
counts, with no GL errors. The 480 ownership frames cover initial, moved,
restored, disabled-light and restored-light phases. Another 384 origin/selection
frames cover loading, root movement, retained rendering after rejected input,
and corrected retry. Controls construct their own graph, camera and analytic
poses, not imported matrices or loader helpers. Black and fallback-red phases
also have independent numeric pixel witnesses.

This does not qualify complete scene creation/callback order, every spatial
manager, terrain/batch frame, empty native tag-point factory behavior, arbitrary
application mutations, or all devices/exporter versions. Query tests establish
portable bridge continuity, not native unattached-object crash behavior. Camera
clip/orthographic XML values retain the current bridge projection convention;
full physical unit-conversion policy remains to qualify. Full V2 remains open.

## Camera and light offsets

`loader.movablePositionMode` selects the engine convention before loading.
The OgreMax exporter version does not uniquely identify the consuming engine.
Both the scene and model readers use the captured value, including bone
attachments. The same choice applies to camera and light offsets in DotScene.

| Policy | Offset from the owner's derived origin |
| --- | --- |
| `'scaled'` (default) | Rotate the local position after multiplying by the owner's derived scale. |
| `'ogre1.8'` | Rotate the local position in source units. Apply the scene's unit conversion once, independently of owner scale. |

For a parent at X = 10 with scale X = 3 and a camera at local X = 2,
the resulting source X is 16 or 12 respectively. With two units per metre
and conversion enabled, these become 8 or 6 metres. A zero parent scale
still permits a local offset in the historical mode. Ancestor translations,
node scales and bone motion retain their respective rules. Camera tracking
uses the [engine-specific offset frame](CAMERAS.md#tracking-and-coordinate-conversion).
Light query bounds continue to describe the owner, independently of the
illumination origin. The rectangular light extension uses the same position
policy. The new mode also selects the [directional tie rule](SHADOWS.md#named-light-order).

The 1.7.4 and [1.8.1 sources](https://mirrors.edge.kernel.org/ubuntu/pool/universe/o/ogre-1.8/)
agree in OgreCamera.cpp line 344 and OgreLight.cpp line 278. In the later
pinned revision [Camera](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp#L403)
and [Light](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp#L209)
use [Node's full transform](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreNode.cpp#L491)
with local positioning enabled.

Both native matrix APIs now publish the camera's final world matrix before
updating descendants. [Three.js r160 Camera.clone](https://github.com/mrdoob/three.js/blob/r160/src/cameras/Camera.js#L61)
ignores the recursive argument. Private reflection and shadow views use
the concrete camera's nonrecursive copy path. Custom camera clone methods
must supply a distinct detached camera with no children.

Development checks on 2026-12-12 used temporary probes. 6,485 Node checks
covered transforms, model instances, native children, clones and configuration
capture. A further 144 covered moving bone attachments and private view copies.
Chromium and Firefox passed 2,112 WebGL1/2 checks of main and XML camera
illumination and 448 reflection checks with a non-cloneable camera child,
including PSSM. These counts include state assertions and pixel comparisons.
