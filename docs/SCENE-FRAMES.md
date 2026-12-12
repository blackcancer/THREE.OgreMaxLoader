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
