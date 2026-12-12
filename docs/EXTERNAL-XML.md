# External terrain and particle XML

## Independent external application records and bounds

The recovered 2010 reader's scene `externalUserData/userData` family now
publishes `scene.userData.ogreExternalUserData`. Records contain type, name, id,
userDataReference, the first meaningful direct text or CDATA as userData, and
owned source metadata.
Strings default empty and remain opaque; repeated/empty/prototype-like names
or identifiers are valid and do not create Object3D names or file requests.
Repeated containers append in XML order. Nested lookalike scene/resource tags
diagnose/reject without effects. CPU preflight decodes records before factories,
targets, archives, materials and adapters; publication reuses those owned values.
Native copy/JSON preserves data but not resource ownership. These records are
independent of externals/item: SKIP_EXTERNALS and NO_EXTERNALS do not remove them.

The mirrored reader sizes this array from the external-item count, not its own
previous count. The bridge deliberately appends records safely instead of
emulating unrelated holes/overwrites; this is a documented safety correction,
not a claim of bit-identical behavior for that source bug. No arbitrary XML
callbacks are executed, and no adapter is needed for these XML-only records.

### User text in scene, model and external records

The loader publishes `ogreText` on scene, model and movable objects, and
`userData` on external descriptors. The decoder discards indentation outside a
CDATA section and collapses runs of XML whitespace in ordinary text. CDATA
keeps its exact parsed contents, including significant whitespace or an empty
value when the runtime's DOM parser retains that CDATA section. Comments and
descendant text have no effect. Structured notes use the same text decoder.
The source metadata still retains the raw DOM text. Declaration-like strings
inside CDATA are accepted as application text. Real document type declarations
are rejected for both string and XMLDocument inputs.
[OgreMax utilities](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp)
[TinyXML source](https://sources.debian.org/src/tinyxml/2.6.2-1/tinyxmlparser.cpp)

The OgreMax scene root selects the first `userData` and the first
`userDataReference`. Nodes, movables and external items apply their setters
in source order. A block without a text value retains the previous text and
an explicit empty reference clears the previous identifier. DotScene retains
its repeated-root selection. The `property` compatibility extension still
applies in XML order.
[OgreMax scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)

Four public AaEngine scenes and two Engine Showcase scenes contain 141
indented CDATA payloads. All were previously exposed as indentation. The
development replay matches all 564 payload values across 24 public parses
with strict/permissive mode and coordinate conversion. Additional public
entry checks cover nodes, scenes, standalone and instanced models, independent
records, external adapters, note text, duplicate fields and DOM ownership.
Chromium verifies both string and XMLDocument inputs and explicit empty CDATA.
[AaEngine exports](https://github.com/RazielXT/AaEngine/tree/19c9d70ae30d7c7944a8684034921189298a869c/data/scene/scenes)
[Engine Showcase sandbox export](https://github.com/nitaigao/engine-showcase/blob/c158b733777a923e41f6b394431cc128c74889bc/etc/data/sandbox/entities/sandbox.scene)
[Engine Showcase navigation export](https://github.com/nitaigao/engine-showcase/blob/c158b733777a923e41f6b394431cc128c74889bc/etc/data/navtest/entities/navtest.scene)

### Model root data and typed properties

The [OgreMax model reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxModel.cpp)
processes referenced model data before the containing node's own data.
The Three.js bridge adopts the model's children onto an instance holder.
After binding the host's companion against its own source identities,
the holder inherits missing text, references and individual typed properties.
Inline host values take precedence over host companion values, then the
nearest model supplies missing values. Explicit empty references, zero, false
and empty strings are retained. The model's ID never replaces the holder's ID.

For a referenced model with data, `holder.userData.ogreModelUserData` retains
the model's name and ID, effective `rootText`, `rootReference` and `properties`,
as well as its own `noteTracks`, `customParameters`, `customParameterEntries`
and companion arrays. Follow `nested` when a model root references another
model. Notes and shader parameters stay scoped to their original source.
Repeated instances own separate records. Synchronous parsing leaves unresolved
file references for asynchronous assembly.

Use `object.userData.ogreProperties[name]` for every
[DotScene property](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/misc/dotscene.dtd#L279).
This dictionary has a null prototype on loaded objects. The last duplicate
on one owner wins. Flat aliases on `userData` skip existing own fields,
`ogre` and its upper-case suffix namespace, callback names beginning with
`applyOgre`, `configureOgre`, `disposeOgre`, `renderOgre`, `restoreOgre` or
`updateOgre` followed by an upper-case letter or the end of the name, and
`materialName`, `materialSlot`, `operationType`, `usesharedvertices` and
`extremes`. This prevents properties from selecting a different camera,
replacing a controller or classifying an ordinary node as a mesh slot.

Temporary development checks on 2026-12-12 used strict and permissive modes,
both scene dialects, duplicate and prototype-like properties, reserved names,
factory-owned fields, and 24 model instances with and without companion
files per runtime. Node passed 2,998 checks. Chromium and Firefox each passed
3,006 checks including 16 centre-pixel comparisons, with zero WebGL errors.

### Separate user-data exports

The archived exporter history dates the separate XML option to 1.5.23 and
records the change from `node` to `object` in 1.6. The General page identifies
scene, object and material data. The 2.6.3 writer adds `.userdata.xml` after
removing the file extension. It writes the `userData` container using TinyXML
and attaches owner tags such as `object`, `node` and `material`. The direct
payload can be CDATA. The same code writes `__name`, `__id` and
`__userDataReference` on separate records. The external-data path writes
`userData` records with `type`, `name`, `id` and `userDataReference`.
[Archived General settings](https://web.archive.org/web/20140330144344/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/scene-settings-dialog-page-general.html)
[Archived change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)

The 3DS Max 2010/OGRE 1.8 x64 plugin in the mirrored 2.6.3 archive provides
the writer evidence. Its SHA-256 is
`0c8276834f5bc70ee5aaff678eefe3d252e3fb9e79aabd123b7551258d2c2d17`.
The filename routine is at image address `0x18077fd50`, the scene wrapper is
at `0x18067efb0`, the model and material wrapper paths are at `0x180680100`
and `0x180680b00`, and the common record writer is at `0x18067bb50`.
The inspected Maya 2.6.3 x64 module has SHA-256
`4cabcc5ca7f3a477cb60d2abd6d7babacadc0c06b9f9d5155b9c068cdb068818`.
It builds the companion filename at `0x180367350`, chooses the `userData`
root for scene and model exports at `0x180323e05` and `0x1803230cb`,
and writes the same three prefixed attributes starting at `0x18031df48`.
Its separate external-record branch writes unprefixed application fields.
The 3DS Max sky writer calls the shared user-data writer with the data-only
flag, for example at `0x180684f47` for sky planes. Terrain does the same
at `0x180682b84` while writing its data file separately. Their records can
therefore identify the owner by tag alone. The export path at `0x180680a04`
creates the `externalUserData` container.
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml)

Both loaders can discover companions during asynchronous loading. This loader
option uses the exporter's naming rule within the resolved source directory.
It defaults to false. The example loads `levels/town.v2.userdata.xml` even
when the scene URL has a query.

```js
loader.discoverUserData = true;
loader.resourceIndex.set('levels/', ['town.v2.userdata.xml']);
const graph = await loader.load('levels/town.v2.scene?revision=7');
```

Use `./` for a bare filename. An array lists files to request. A Map supplies
the file contents directly as text, Blob, ArrayBuffer or a buffer view.
Mounted archive catalogues also work for nested models and materials. The
lookup treats `.scene.xml` and `.model.xml` as compound extensions. It drops
the owner's query and fragment. Discovery skips absent entries without I/O.
A listed sibling is required, so a failed read rejects with `E_IO` and invalid
XML rejects with `E_XML`. A matching basename in another directory is ignored.
Synchronous parsing still takes the separate XML directly.

Explicit registrations take precedence over discovery. With discovery enabled,
a registered URL can also select an in-memory catalogue entry in its directory. Keys are resolved
source URLs. Values are relative to that source or are explicit URLs. Exact
query/fragment keys take precedence over their suffix-free form. A registered
file is a dependency and uses the same loading manager and resource locations.

```js
import { getOgreMaterialUserData, parseOgreUserData } from './OgreMaxLoader.js';

loader.setPath('levels/');
loader.userDataFiles.set('levels/town.scene', 'town.userdata.xml');
loader.userDataFiles.set('levels/door.model', 'door.userdata.xml');
const graph = await loader.load('town.scene');
const separatelyParsed = parseOgreUserData(xmlText);
const { scene } = loader.parse(sceneXmlText, xmlText);
const materials = materialLoader.parse(materialScript, '', materialUserDataXml);
const materialRecords = getOgreMaterialUserData(materials);
```

`load('town.userdata.xml')` and `parseAsync(xmlText, 'town.userdata.xml')`
return document records directly. The parser accepts native XML documents,
UTF-8 BOMs and adjoining TinyXML document elements supplied as text. Unknown
XML fields follow normal strictness. Application payload remains inert text,
including escaped markup and CDATA.

The imported graph exposes all records as `ogreSeparateUserData`, unmatched
ones as `ogreUnmatchedUserData` and named material data as
`ogreMaterialUserData`. The loader associates records using the original XML
category, name, ID and reference. A uniquely identified owner can take its
reference from the companion if the scene or model omits it. An explicit
conflicting reference stays unmatched. A unique terrain or sky of the
requested category can receive a record without an exported name or ID. Generic
`object` names prefer a unique movable to the node of the same name.
An unresolved or ambiguous record is available on the graph. Matched owners
carry `ogreUserDataRecords` and use the first record for `ogreText` when an
inline payload is absent. Model instances retain independent source records
in `ogreModelUserData`. The host's own text and reference take priority over
an adopted model's root values. Terrain and particle adapters receive the
resolved text, reference and a detached array of matched records. External-item descriptors
receive their matched data before the adapter call. Their record copies protect
the graph from edits made in the callback. Records under a top-level or nested
`externalUserData` remain independent application data and join the root's
`ogreExternalUserData`, even when their application type is the literal
`object` or `material`. A separate
material script companion binds matching
owned material variants and keeps the full document accessible through
`getOgreMaterialUserData(materials)`. Use
`getOgreMaterialUserData(material, graph)` to read the scene or model's own
records for the material. Materials supplied by the caller retain their state.

The Node, Chromium and Firefox checks use fixtures reconstructed from the
writer and the documented 1.5.x to 1.6 spelling change. They cover native
XML parsing, model reuse, HTTP transport, material binding, anonymous
terrain/sky scopes, malformed markup and adapter ownership. The largest
fixture verifies all 18,000 records in input order. Original nonempty
companions from other exporter versions remain to be verified.

The historical Lo-Fi thread links the 2.6.4 noncommercial exporter mirror.
The mirror returned HTTP 404 and the Wayback lookup for the share had no
captures when checked. [Lo-Fi thread](https://lofigames.com/phpBB3/viewtopic.php?f=11&start=20&t=448)

### Custom user-data type definitions

The OgreMax editor defines optional data classes and enum values in
`.userdatatypes.xml` libraries. Load the library to get application metadata.
For a scene with application-supplied values, the loader keeps its exported
payload as text. It does not instantiate editor controls in the scene.

```js
import { OgreMaxLoader, parseOgreUserDataTypes } from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
const types = await loader.load('data/game.userdatatypes.xml');
const health = types.classes.get('Character').fields.get('Health');
const localTypes = parseOgreUserDataTypes(xmlText, { strict: true });
```

`load` and `parseAsync` resolve relative includes, append
`.userdatatypes.xml` when the reference has no extension, and resolve
inheritance after collecting the library. Synchronous parsing returns
the includes for later resolution. Both named maps retain declaration order.
Multiple parents contribute in the written order and a child's named field
or enum item takes precedence. Inclusion and inheritance cycles, missing
resolved dependencies, duplicate type definitions and malformed values reject.

The parser returns string, boolean, integer, floating-point, vector and
RGB/RGBA values, plus enum definitions, typed defaults and numeric editor
constraints. It preserves labels, grouping, usage, visibility dependencies,
and dimensions. When both default spellings occur, the 2.6.3 reader gives
`default` priority over `defaultValue`. The shipped example uses both
spellings. The module supplies additional source evidence for
`visibilityChildrenNames` and the comma-separated class usage list.
[Archived custom-data manual](https://web.archive.org/web/20140330144344/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/custom-user-data-types.html)
[Original class example](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Media/3DSMax9/UserDataTypes/Example.userdatatypes.xml)

The three original example files were exercised byte for byte with
synchronous and asynchronous entry points in Node, Chromium and Firefox.
The complete library resolves eight classes and three enums.
Development checks cover a shared relative include, recovery after a missing
or cyclic include, a chain of 1,800 classes, and malformed, out-of-range or
misspelled fields.
[Original included libraries](https://github.com/Miktor/pub/tree/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Media/3DSMax9/UserDataTypes/Subdirectory)

### External bounds

External `boundingVolume` descriptors now accept cylinder/capsule alongside
sphere/box/mesh. `height` writes size.x (default zero) before any size children;
each size child replaces the whole vector. Repeated volumes keep y/z and existing
faces unless the source setters replace them. Radius/height use the bridge's
finite/nonnegative input guards; omitted/zero values are valid descriptors.
The descriptor reaches the existing explicit externalItem adapter unchanged.
It is application data, not a newly constructed collider or a claim that Three.js
culls arbitrary adapted content using a capsule. Binary collision payloads still
belong to the approved non-XML adapter boundary.

Sources: recovered [scene reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
and [utilities](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxUtilities.cpp).
The combined [entity-policy evidence](ENTITIES.md#entity-skeleton-blend-policy-later-reader-integration)
covers 555 CPU checks, 16 actual external-item adapter calls, malformed records/
bounds before I/O, masks, text selection, copy/JSON and concurrent independence.
The existing suite now exercises valid cylindrical and capsule descriptors.
New coverage work remains deferred.

External transforms now use the same nested field-spelling checks as scene
nodes. Bound dimensions and coordinates follow finite source Float32
conversion. Declared face counts fit the source signed 32-bit type.
Sparse descriptors may fill up to 65,536 missing triangles with zero
vertices. A larger declared count remains usable when sufficient faces are
already present or supplied in the XML. Larger padding fails with `E_RANGE`
before allocating the face array or invoking an adapter. Repeated volumes
preserve earlier descriptors if a later setter fails.
The terrain and external-item matrix passed 1,095 CPU checks and 27 error
cases across strict and permissive modes, coordinate conversion, source
precision, the padding boundary, pre-I/O failures and loading skips.
[Bounding volume reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxUtilities.cpp)

Development follow-up, 2026-10-07. Terrain groups/pages and particle holders now
share operation-local CPU descriptions. Dimensions, tuning, grid slots, reference
selection, transforms, masks, queues, application data and overwritten setters
validate before scene-manager factories, render-target creation, archive mounting,
dependency requests or binary adapters. Skipped declarations remain skipped;
opaque application data is not traversed as executable scene XML. Assembly uses
the selected descriptions rather than reading XML again after callbacks.

Public XMLDocument inputs are cloned before preflight. A callback editing the
caller's document cannot replace a selected template or transform mid-load.
Metadata copies preserve null dictionaries and literal `__proto__` properties
without setters; this is not a parser sandbox or full DTD validation.

The published [OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
creates particles from `file`, applies nonzero query/visibility masks, sets the
render queue unconditionally and sets rendering distance. Its
[utility reader](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
defaults an empty queue to main (50). Consequently adapter drawables receive
the XML queue or main, never an adapter's pre-existing queue. Missing/zero query
and visibility masks preserve resource defaults; a drawable without a query
default initializes to all bits. Absent shadow flags preserve adapter choices;
template-owned hidden children remain hidden. Rendering distance follows XML.

The published 2008 particle reader's child setters are user data, references and
note tracks. Particle TRS, `template` alias, shadow receipt, custom parameters and
`renderQueuePriority` remain supported bridge/DotScene compatibility additions,
not evidence that this older OgreMax reader accepts those fields. Priority is
relative to the selected XML/default queue. Non-XML emission scripts remain
adapter-owned. No adapter is asked to decide XML semantics.

Group placement and tuning follow the pinned
[OGRE DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp).
World size must also survive positive finite Float32 storage, including empty
groups. Duplicate slots, overflowing placements, malformed overwritten rotations,
out-of-range masks/priorities and invalid application data reject before effects.
The bridge rejects unsafe numeric inputs instead of reproducing native overflow.
Standalone terrain rotation belongs to its terrain holder, not an inferred
scene-root transform. See [terrain contracts](TERRAIN.md) and
[adapter ownership](ADAPTERS.md).

Development evidence: 23 invalid sync/async operations rejected before factory,
mount, adapter or I/O effects; targeted CPU checks cover source queue defaults,
zero/high-bit masks, priority boundaries, owned DOM and safe metadata copies.
Chromium covers both dialects and string/document inputs: retained green pixels,
main-plus-nine ordering, adapter shadow/layer preservation, unchanged output after
invalid-mask rejection, GL0 and no browser errors. The existing terrain suite
passes 17/17 with its DOMParser bootstrap. No new regression tests or fresh
coverage report were added; this does not qualify the entire V2 format.
