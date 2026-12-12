# Scene loading policy

The operation-local `loader.loadOptions` defaults to zero: complete loading of
the implemented XML grammar, with unchanged validation and release gates. It
is a loading API, not an XML attribute or permission to bypass format coverage.

Primary references: published 2008 [OgreMaxScene header](https://www.drivehq.com/folder/p4906403/1245194816.aspx),
[scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [OgreMaxUtilities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx).
Portions of this work provided by OgreMax (www.ogremax.com).
Default shadow casting follows pinned [OGRE MovableObject](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp).
These establish this reader's behavior, not every exporter-version grammar.

```js
import { OgreMaxLoader, OgreMaxLoadOptions as O } from './OgreMaxLoader.js';
const loader = new OgreMaxLoader();
loader.loadOptions = O.SKIP_SKY | O.NO_EXTERNALS;
const graph = await loader.load('level.scene');
```

## Selection and side effects

The exported constants are frozen and keep the historical bit values. Masks
must be integer numbers in 0–65535; explicit null, booleans, strings, fractions,
negative/overflow/unknown bits reject with E_FORMAT before I/O. Omitted masks in
compatible contexts mean zero. Each resource transaction captures its mask;
changing the loader during pending/concurrent work does not change that request.

| Option | Source selection/effect |
| --- | --- |
| NO_OPTIONS (0) | Full existing conversion, including all diagnostics/errors. |
| SKIP_ENVIRONMENT (0x1) | Entire environment, including fog/clipping/background/ambient/skies/shadows. |
| SKIP_SHADOWS (0x2) | Only environment shadow declarations and their material dependencies. |
| SKIP_SKY (0x4) | Only skyBox/skyDome/skyPlane and their material dependencies. |
| SKIP_NODES (0x8) | All scene nodes containers, their root TRS, nested objects/model/mesh dependencies and node animations; static/instanced managers remain eligible. |
| SKIP_EXTERNALS (0x10) | Entire externals/item family: no item descriptor, adapter or material dependency. Independent externalUserData remains. |
| SKIP_TERRAIN (0x20) | Scene terrain; terrainGroup selection is a bridge extension. |
| SKIP_OCTREE (0x40) | Octree declarations only. This does not implement unskipped spatial XML. |
| SKIP_SCENE_LIGHT (0x80) | Root and scene bone-attachment lights (source owner.node is null); ordinary node and model lights remain. |
| SKIP_SCENE_CAMERA (0x100) | Root and scene bone-attachment cameras (source owner.node is null); ordinary node and model cameras remain. |
| SKIP_QUERY_FLAG_ALIASES (0x200) | Scene alias declarations, not numeric movable query masks. |
| SKIP_VISIBILITY_FLAG_ALIASES (0x400) | Scene aliases, not numeric movable visibility masks. |
| SKIP_RESOURCE_LOCATIONS (0x800) | XML mounts/catalogues/archive adapters; direct URL references remain. |
| NO_ANIMATION_STATES (0x1000) | Library-only workflow, propagated to models; takes precedence over createAnimationStates=true. |
| NO_EXTERNALS (0x2000) | Public ogreExternalItems registry is empty; adapter callbacks, transformed holders, updates and material scripts still execute. |
| NO_FILE_SYSTEM_CHECK (0x4000) | No change: this URL-only loader never probes a local filesystem. |
| SET_DEFAULT_LIGHTING (0x8000) | Reserved directional light/black-ambient fallback described below. |

Selection deep-copies scene XML before preflight, attachment processing, target
allocation and dependency discovery. Skipped families are intentionally not
parsed, even when malformed; corrected/unskipped input still undergoes ordinary
strict/permissive validation. The original caller DOM remains unchanged. Nested
opaque application data and prototype-like unrecognized names acquire no effects.
Model/mesh/skeleton roots are not filtered. Only the no-state policy propagates
into model contents. Applying scene selection to DotScene is a bridge extension.
The recovered later reader handles externalUserData separately, without either
external-item guard; its independent records survive SKIP_EXTERNALS/NO_EXTERNALS.
See [external XML records](EXTERNAL-XML.md#independent-external-application-records-and-bounds).

## Source default lighting

There are two distinct source stages. `OgreMaxScene::LoadLight` clears
SET_DEFAULT_LIGHTING whenever it creates a light, including invisible or
zero-power root, node and scene bone-attachment lights. Model constructors and
external adapters do not execute that reader path. If the fallback remains
eligible, the utility then tests for a light named `__defaultDirectionalLight`.
A same-named invisible model light suppresses creation; other model/adapter
lights and same-named non-light objects do not. The earlier utility-only account
was incomplete and is superseded by this reader-plus-utility rule.
The new directional light has diffuse RGB .9, specular RGB .2,
unit power and OGRE's default shadow casting. Its source position is (-1,1,0)
for Y-up, otherwise (-1,0,1); its direction is the negative position. The
historical X-up uses Z, not X. The default uses the scene-level coordinate frame,
not the nodes container's TRS, and optional axis/units conversion is respected.

Absent/black XML ambient becomes RGB .2; nonblack XML ambient is retained.
Suppressing creation also suppresses that ambient adjustment. No scene creation
observer is introduced. Three.js mode keeps native lighting; OGRE mode activates
the existing local independent-specular bridge on the fully assembled graph.

## Qualification and boundaries

Eleven CPU regressions cover 144 twelve-family reader/strict/public-entry
configurations, 39 invalid-mask rejections before I/O, simultaneous bits, owned
DOM/opaque/prototype behavior, nested/model isolation, library-only propagation,
external callbacks/updates/scripts versus registry ownership, 36 default-light
axis/conversion/entry/ambient configurations, reserved-name suppression,
borrowed-resource errors/retry and concurrent policy snapshots. Legacy alias
vectors replace whole blocks (including empty resets) and retain empty/duplicate
names in ordered declaration arrays. Companion mask Maps use last-name-wins as
a bridge convenience. Both namespaces publish atomically after validation.
[Versioned alias declarations](FLAGS.md#alias-declarations) use the current
query count for both insertion indices from OgreMax 2.6.3.
Seventy-two public alias configurations and 256 sync/async malformed-overwritten
rejections qualify source ownership, no effects, borrowed retention and retry.
The portable 0–31 bit guard remains; unsafe signed source descriptor indices and
malformed nested counting/unsafe C++ writes are not reproduced.

`npm run test:browser:loading` adds 488 imported frames and 488 independent native
controls (976 centre/edge probes each), with exact pixels and draw counts. 96
default-light configurations cover three axes, unit conversion, two projections,
lighting modes, strict policies and sync/async entry points over initial/disabled/
recovered phases. Forty selection cases verify real background/light/node changes.
Native controls use fixed source-derived vectors and independently constructed
geometry/materials, not imported state/helpers. Analytic linear Lambert witnesses
assert red values 16/68, selection red 81/162, blue clear and black empty frames.
Thirty-two additional reader/projection/mode/strict/entry configurations verify
five alias phases: red selection, final blue block, empty reset, retained blue
after malformed overwritten input, and corrected red retry (160 frames).

The gate remains 100% lines and branches per production file, without exclusions.
No skip mask is used to turn unimplemented spatial/stencil/terrain/device or
exporter-version grammar into a release PASS. Default-lit shadows, arbitrary
GPU programs, observer order and broader native/application lifecycle remain
unqualified. General alias serialization/reconstruction and exporter-version
grammar remain outside these bounded vector cases.
Full V2 release blockers remain in [V2-RELEASE-GATES.md](V2-RELEASE-GATES.md).
The follow-up [scene-frame qualification](SCENE-FRAMES.md) adds scene bone
selection, creation provenance and 864 imported/native WebGL frame pairs.
