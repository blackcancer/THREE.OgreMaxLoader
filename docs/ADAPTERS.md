# Native conversion and application adapters

External-item adapters now receive all five source bounding-volume types,
including cylinder/capsule and the height-to-size.x setter. The loader owns their
XML selection/decoding; adapted collision/rendering remains application-owned.
Independent externalUserData records need no adapter or transport and publish
on scene.userData.ogreExternalUserData. See [external XML records/bounds](EXTERNAL-XML.md#independent-external-application-records-and-bounds).

All ten XML mesh operations now have native no-geometry-stage assembly. Raw
source topology/indices and unchanged vertex IDs are retained for external program
adaptation; adjacency recognition does not compile an OGRE geometry shader. See
[primitive contracts and adapter boundary](PRIMITIVE-TOPOLOGIES.md).

Development follow-up 2026-10-07: OgreMax billboards expose normalized logical
RGBA8 `color` attributes, including default white. XML colour does not override
supplied material colour/opacity/blending. Adapted ShaderMaterial/RawShaderMaterial
keep their declared vertex-colour flags across base/extra/RTT preparation: an
explicit attribute declaration must not acquire a duplicate native declaration.
Built-in materials use their native vertex-colour multiplication. Supplied
programs still own colour tracking, clipping, lighting and blending semantics;
this is data/interface support, not a general OGRE shader compiler. See
[RGBA/program evidence](BILLBOARDS.md#source-rgba-streams-and-adapted-programs-development-2026-10-07).

`OgreMaxLoader` and asynchronous `DotMaterialLoader.load()` expose `resourceMode`:

| Value | Selection for an external resource |
| --- | --- |
| `auto` (default) | Use the registered adapter for its kind; otherwise use the built-in converter. |
| `native` | Ignore adapters and use the built-in converter. |
| `adapter` | Require a registered adapter; fail with `E_ADAPTER` if absent. |

This is a selection policy, not a claim that native conversion exists for every
external format. Terrain and DotScene octree binaries and particle scripts require adapters.
Only own named adapter registrations are captured at operation entry. Later
registration changes affect subsequent operations; unknown keys and malformed
callbacks reject before I/O even in native mode. Valid native-mode registrations
remain bypassed. Borrowed callback/transport internals are not deep-cloned; see
[operation configuration](RESOURCE-LIFECYCLE.md#configuration-isolation-across-all-document-families).
Material scripts have a built-in converter with the limits described in
[COMPATIBILITY.md](COMPATIBILITY.md); an application material adapter can supply
ShaderMaterial/RawShaderMaterial objects for its external GPU programs instead.
XML scene, mesh, skeleton and model parsing remains the loader's responsibility.

`parse()` is always synchronous and never calls an adapter or starts I/O. Its
external-resource objects are deferred holders. Use `load()` or `parseAsync()` for
assembled results; missing terrain/particle adapters reject, rather than returning
an apparently successful empty object.

## Binary mesh and skeleton conversion

A scene may reference `body.mesh` and that mesh may reference `rig.skeleton`.
To use the binaries directly, register one or both converters. Each converter
returns XML text for its own family. The standard loader then handles geometry,
bone binding, poses, animations, material overrides and cleanup.

```js
import { OgreMaxLoader } from './OgreMaxLoader.js';
import { ogreXMLConverter } from './exemple/ogre-xml-converter.mjs';

const loader = new OgreMaxLoader();
const convert = ogreXMLConverter('/usr/bin/OgreXMLConverter');
loader.adapters.mesh = convert;
loader.adapters.skeleton = convert;
const scene = await loader.load('https://localhost/assets/PlayerMdl.scene');
```

The [Node example](../exemple/ogre-xml-converter.mjs) needs a DOMParser,
the usual application texture transport and a separately installed
[OGRE command-line converter](https://github.com/OGRECave/ogre/blob/master/Docs/src/manual.md).
Use trusted local assets with that example. It runs the executable without
a shell inside a fresh temporary directory and removes the directory after
success or failure. No OGRE executable is packaged. In a browser, provide
your own converter, for example a worker accepting transferable bytes.

| Mode | Dependency named `body.mesh` | Explicit `body.mesh.xml` |
| --- | --- | --- |
| `auto` | Convert the binary if a mesh adapter exists, otherwise read `body.mesh.xml` | Read XML |
| `native` | Read `body.mesh.xml` | Read XML |
| `adapter` | Require the mesh adapter and convert the binary | Read XML |

The same selection applies to skeletons, linked animation sources and
manual mesh LODs. A direct `load(url)` always uses the supplied URL after
path resolution. If no adapter is selected, the URL must serve XML text.
`parse` and `parseAsync` still take XML as their input. Only the asynchronous
path opens dependencies. A model reference never invokes a binary converter.

The request adds `kind` (`mesh` or `skeleton`) and `bytes` (an independent,
transferable ArrayBuffer) to the common helpers. The URL is the resolved
binary location, including query and fragment. Nested references resolve
from that directory, including inside mounted archives. Each resolved URL
is converted once per load. Each instance has its own graph, skeleton and
animation state. The converter text cache is cleared on completion or rollback.

A missing required converter, thrown conversion error, non-string result or
wrong XML family raises `E_ADAPTER`. An empty binary raises `E_IO`. Malformed
XML raises `E_XML`. The usual [XML validation](XML-VALIDATION.md) policy applies.
A failed conversion never silently falls back to another source.

### Development checks on 2026-12-12

OGRE 1.12.10 converted the bundled PlayerMdl XML into two binaries. The Node
example converted them back while loading the 2.6.1 scene, mesh and skeleton
independently. The resulting mesh had 3,456 vertices, 1,152 triangles, 36 bones
and 55 clips. The browser probes used those binaries and a callback returning
the corresponding preconverted text. Four frames of FreeFlyDeath matched the
direct converted XML pixel for pixel on WebGL 1 and 2 in Chromium and Firefox.
These probes used a solid material to isolate geometry and animation.
Additional temporary checks exercised 46 combinations covering duplicate
owners, archive lookup, transfer, LODs, animation links, cycles, errors and
cleanup. These probes are separate from the permanent coverage gate.

## Request contract

Register trusted JavaScript functions in `loader.adapters.material`, `.terrain`,
`.mesh`, `.skeleton`, `.particleSystem`, `.octree`, `.externalItem` and `.resourceLocation`. Each callback receives a new request object:

- `url`: URL of the containing scene/model, material script or resolved binary.
- `manager`: the caller's Three.js LoadingManager.
- `userData`, `userDataReference`, `userDataRecords` on terrain and particle
  requests carry the holder's resolved text, source reference and detached
  companion records. [Separate user data](EXTERNAL-XML.md#separate-user-data-exports)
- `resolve(reference)`: resolve a relative resource URL against `url`.
- `readText(reference)`: cached text request with configured credentials/headers.
- `readBinary(reference)`: equivalent ArrayBuffer request, separately cached.
- `texture(reference)`: resolve a named render texture or start a tracked image lookup.
- `own(resource)`: immediately transfer a fresh disposable resource to the
  operation, including allocations that a failing adapter never returns.
  After publication, retrying an existing transfer rejects without disposing the
  live resource; a fresh late transfer is disposed and rejects. Native target/
  skeleton attachments share their parent's operation ownership atomically.
  A fresh late wrapper aliasing a published attachment rejects untouched; its
  creator must clean up that unaccepted wrapper without destroying the alias.
- `borrow(resource)`: declare a caller-owned disposable resource before returning
  or transferring a graph that shares it; this cannot revoke an earlier transfer.
  Borrow the whole target/skeleton when sharing its attachment: an otherwise
  owned native parent cannot safely destroy a separately borrowed attachment.
  Neither implicit attachments nor their parents can be borrowed retroactively
  or used to resurrect a previously released resource.
- Material only: `text`, containing the fetched script.
- Terrain/particles only: `source`, the serialized XML subtree, and `reference`.
  Terrain uses `dataFile`; particle systems use OgreMax's `file` template name or
  DotScene's `template` spelling. A particle template name is not automatically
  treated as a filename. Root terrain requests on `TerrainSceneManager` or
  `BspSceneManager` also include the exact `sceneManager` and effective
  `renderOrder` in queue-major units.

When a scene selects `TerrainSceneManager`, the loader calls the terrain
adapter for each nonempty reference in XML order. Return a fresh Three.js
graph on each call. The final graph participates in rendering and updates
under the `Terrain` node. The import operation owns the resources of
superseded graphs until rollback or disposal.
[World geometry and render queues](TERRAIN.md#standalone-terrain-and-scene-managers)

### Terrain world heightfield

When `request.sceneManager` is `TerrainSceneManager`, the terrain adapter can
return a decoded heightfield alongside its Three.js graph. Samples use the
original page's unrotated coordinate system. Columns advance along +X and
rows along +Z from the `Terrain` node's origin. Apply the source file's height
scale in the adapter and supply the resulting Y coordinates.

```js
return {
  object: renderedTerrain,
  terrainHeightfield: {
    size: pageSize,     // samples per page edge
    tileSize,           // samples per tile edge, including the shared border
    width: pageWorldX,  // source units
    depth: pageWorldZ,
    heights             // row-major number[] or Float32Array
  }
};
```

Sizes are powers of two plus one, and `tileSize` is at most `size`. Width,
depth and sample spacing must be positive finite Float32 values. Supply
exactly `size × size` finite samples. The loader owns a Float32 snapshot for
querying, independent of geometry LOD changes. Only the final terrain file's
heightfield contributes fragments. [Ray query contract](SCENE-QUERIES.md#terrain-world-fragments)

For adapted particle systems, the loader applies XML visibility, shadow-receiver,
query/visibility masks, render queue and maximum rendering distance to returned
drawables. Empty queues select OGRE main (50), independently of adapter ordering;
zero query/visibility masks preserve resource defaults. Source versus bridge
extension details are in [EXTERNAL-XML.md](EXTERNAL-XML.md).
A single current system bound controls the distance cutoff when using
`renderAtDistance`; template-owned hidden children remain hidden. The XML holder
keeps its transform and application data. Unknown particle fields produce
diagnostics or strict errors; the non-XML emission script remains adapter-owned.

- Non-material OgreMax `externals/item`: `item` is a structured descriptor with
  `name`, `type`, `reference`, `position`, `quaternion`, `scale`, `boundingVolume`,
  `userData`, `userDataReference`, `noteTracks` and `source`; `reference` and
  `source` are also top-level request properties.
  The transformed holder is created by the loader. `boundingVolume` contains
  `type`, `radius`, `size` and three-vertex `faces` with source Float32
  values. Their interpretation belongs to the application. `parse()` retains
  the descriptors at `scene.userData.ogreExternalItems`.
  [Bounds and padding validation](EXTERNAL-XML.md#external-bounds)
- Storage locations: `name`, `reference`, `type` and `recursive`; return a directory
  catalogue or raw-file Map as described in [RESOURCE-LOCATIONS.md](RESOURCE-LOCATIONS.md).

An adapter must await its text/binary dependencies before resolving. Textures
started through `texture()` join the loader's completion barrier automatically.
Requests registered while an earlier texture batch completes join the same barrier.
After success or rollback, loading and transfer helpers are closed; adapters must
not retain them as streaming APIs. A fresh resource transferred too late is
released and the registration rejects with `E_RUNTIME`.
Arbitrary code in XML/scripts is never evaluated; callbacks are supplied by the
application, not discovered in imported files.

### BSP world geometry

`<scene sceneManager="BspSceneManager"><terrain dataFile="level.bsp"/></scene>`
uses the `terrain` adapter. Return a fresh unattached `object` with
`bspLevel` and an optional `update(deltaSeconds)`. The adapter decodes the
external level and creates its surfaces, materials and textures. It supplies
these fields in source world coordinates:

| Field | Shape |
|---|---|
| `nodes` | Array of `{ plane, front, back }` with unit-normal Three.js `Plane` coefficients. Front includes distance zero. Nonnegative child indices reference nodes and negative child indices encode `-1 - leafIndex`. Node 0 is the root. A level without split nodes has exactly one leaf. |
| `leaves` | Array of `{ cluster, bounds, surfaces, brushes? }`. Cluster -1 is the outside cluster. `bounds` is a finite Three.js `Box3`. `surfaces` contains actual draw roots within the owned object. `brushes` is an optional array of solid brush indices. |
| `visibility` | `{ clusters, bytesPerCluster, data }`. `data` is a packed `Uint8Array` of exactly `clusters * bytesPerCluster` bytes. Each row has at least one bit per cluster. Cluster `k` uses byte `k >> 3` and bit `k & 7`. |
| `brushes` | Optional array of convex brushes, each with at least four outward-facing unit-normal planes. Plane equations use Three.js's `normal.dot(point) + constant` convention. |
| `alwaysVisible` | Optional list of unpartitioned draw roots such as an adapted sky. Their own visibility and native culling rules still apply. |

Every drawable belongs to a surface or an unpartitioned draw root. Leaves
may share the same surface object. Keep draw roots disjoint so a parent and
its descendant cannot both act as separate surfaces. The loader owns
visibility, traversal and resource lifetime. It copies all numeric records
and references the accepted draw roots by identity. Invalid descriptors reject
with `E_ADAPTER` and release transferred resources.

```js
loader.adapters.terrain = async request => {
  if (request.sceneManager === 'BspSceneManager') {
    const bytes = await request.readBinary(request.reference);
    // Application decoder returns the object and level described above.
    return decodeBspWorld(bytes, request);
  }
  return decodeTerrain(request);
};
```

The loader uses the native early-sky dispatch point for BSP static surfaces
and preserves the effective XML queue ID in the adapter request. Use
`renderOgreScene` and the XML render-texture updater to apply scoped visibility.
[BSP source and behavior](SCENE-MANAGERS.md#bsp-world-geometry)

## Output, ownership and failures

A material adapter returns an array of named `THREE.Material` instances. An
object adapter returns either a fresh, unattached `THREE.Object3D`, or:

```js
{ object, update: deltaSeconds => { /* advance the returned effect */ } }
```

The graph is owned by that load operation. Do not return a live application graph
or reuse one graph or child across calls. Cycles, repeated nodes and inconsistent
parent pointers reject before adoption. Rejected attached/reused/malformed graphs
remain the creator's responsibility; the loader does not dispose live foreign graphs.
Returned geometry, material libraries, skeletons and native instance buffers are
registered for rollback if a subsequent dependency fails. Native texture fields,
plain shader-uniform graphs (including cycles/aliases), Uniform wrappers and
UniformsGroup resources are discovered, as are scene background/environment and
override materials. Target colour/depth attachments and bone textures are released
through their registered target/skeleton, not independently twice. Custom class
internals and arbitrary application data are not recursively inspected: register
their disposable resources explicitly with `own()`.

An adapter must clean up allocations it neither returns nor registers. Materials
supplied through `loader.materials`, including their known GPU resources, remain
caller-owned. Other shared disposable resources require `borrow()` before graph
adoption. A previously transferred resource cannot silently transfer to another
operation; use fresh allocations or explicit borrowing. Borrowing does not extend
the original owner's lifetime or authorize resurrection after its disposal.

Rollback attempts every registered cleanup at most once, including throwing or
reentrant disposers and late asynchronous factory outputs. Cleanup failures add
`E_DISPOSE` diagnostics without replacing the initial loading error or its cause.
This is an attempt guarantee: a throwing disposer cannot guarantee GPU release.
Mounted image Blob URLs are revoked on settlement or rollback. Successful loads
keep their resources alive until explicit operation unload through
`disposeOgreResources(result)`; see [RESOURCE-LIFECYCLE.md](RESOURCE-LIFECYCLE.md).
Sealing decoder helpers does not itself release successful results.

Terrain group adapters may additionally return `terrainComposite`, an array of
`{mesh, origin, radius, detail, composite}` decoded resource descriptors. An
explicit XML `tuningCompositeMapDistance` requires these descriptors; the loader
selects techniques using its own default distance-sphere controller before render
collection. It does not delegate the XML decision to the adapter. Both materials
are retained for failure rollback, even when not currently assigned to the Mesh.
See [terrain contract and limits](TERRAIN.md#composite-material-tuning).

Group XML pixel-error tuning requires `terrainTree: {root, morph:boolean}`
on the adapter result. Decoded nodes carry centre/bounds/radius, attachment/base
LOD, height errors, zero/four children, maximum-delta child index and one owned
Mesh per level in `objects`. The loader selects actual geometry from XML/camera
state, including source zero/negative error behavior; adapters do not choose LOD.
Morphing trees additionally require each geometry's unnormalized vec2
`ogreTerrainDelta` vertex stream, matching position count. The loader owns morph
parameters and material variants; borrowed material hooks/uniforms remain intact.
Custom shader sources require one compatible project_vertex stage. See
[morph binding and qualification boundaries](TERRAIN.md#morph-shader-binding).
See [geometry selection and open gates](TERRAIN.md#pixel-error-geometry-selection-and-remaining-native-tuning).

Terrain LOD/composite/morph updates now share a loader-owned rollback transaction.
Imported scenes expose `updateOgreTerrain(camera,renderer)` and
`disposeOgreTerrain()` helpers; teardown detaches controllers and releases their
owned morph variants, not the decoded page resources or application materials.
See [terrain lifecycle contract](TERRAIN.md) for late failure, borrowing and
qualification boundaries. An adapter still decodes binary data; it does not
choose the XML-selected geometry, material threshold or morph transition.

For an adapted GPU program using OgreMax `customParameter` IDs, return a
`THREE.ShaderMaterial` or `THREE.RawShaderMaterial` with a `vec4` uniform and
declare `material.userData.ogreCustomParameterUniforms = { uniformName: id }`.
The loader validates the mapping and binds the imported entity/submesh, plane,
particle drawable or billboard quad value before each draw, including when
multiple objects share one material. Values must be plain arrays of exactly
four finite numbers that do not overflow float32. Mappings, uniform records and
values are revalidated each draw before any mapped value is replaced; malformed
runtime edits fail with `E_ADAPTER` without partially updating the mapped uniforms.
Existing render callbacks run first; their side effects are not rolled back.
Loader-created material variants own mapped records while retaining shared
unmapped records, so application-driven samplers and uniforms remain live.
Missing IDs, uniforms or invalid mappings fail with `E_ADAPTER`. The mapping
does not make arbitrary OGRE GPU scripts natively convertible; the material
adapter still owns shader translation. Call the exported
`bindOgreCustomParameters(root)` after adding renderables or changing materials
in an already imported graph. XML scene-node parameters are not inherited by
child renderables; adapted particle drawables inherit only their own particle
system's vector; billboard quads inherit only their own set's vector, including
live updates. XML overflow components fail with `E_FORMAT`, even in overwritten
blocks. Static/instanced entity groups now preserve per-member custom uniforms
as distinct native draws, including programs declared only in additional passes
or alternate RTT schemes. A uniform has one value per draw: merging different
entity vectors would lose XML scope. No implicit per-instance shader attribute
or GPU-program rewrite is invented. Unmapped libraries retain the existing
merge/instancing optimizations. The explicit manager's temporary-entity grammar
still differs from ordinary entity XML; retained custom data there is a bridge
extension, not evidence that the 2008 reader applied those fields.

Binding preflights the whole graph before installing any new callback, rejects
empty/sparse/nonmaterial slots, and revalidates live mappings/vectors on every
draw. Original loader ownership protects the application callback against
reentrant unload. Disposed graphs and saved stale callbacks reject E_RUNTIME.
An explicitly rebound copied callback gets its new owner's runtime scope; this
does not grant independent geometry/material ownership to native clones.
See the integrated development evidence below; full native clone/JSON, RTT and
arbitrary program combinations remain open.

### Custom uniforms and XML entity grouping — development evidence

2026-10-07, private 2.0.0-alpha.1; new tests/coverage deferred, not waived.
Before the change, two differently parameterized entities sharing a shader
failed public `parseAsync` under both static and instanced grouping: the merged
draw lost its entity-local ID and raised E_ADAPTER. Both now load and retain
independent live vectors and extra-pass bindings. Library inspection follows
all source techniques/passes/schemes by identity, including cycles, so an
inactive mapped technique cannot later inherit an incorrectly merged draw.
Source semantics reference pinned
[OGRE Renderable custom parameters](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreRenderable.h)
and Three.js's [ShaderMaterial uniform upload contract](https://threejs.org/docs/pages/ShaderMaterial.html).
This is locally authored XML/native integration, not upstream source copying.

14 transient CPU cases pass across static/instanced, both dialects and base/pass-
only mappings, live replacement, source disposal and stale callbacks; they also
cover whole-graph validation/retry, malformed slot arrays, copied callbacks and
cyclic alternate-scheme libraries. Separate active-unload/retry/stale-callback
checks pass. 64 Chromium/SwiftShader whole-frame comparisons pass against
independent unbatched native-colour controls: both group kinds/dialects/camera
projections, base/pass-only bindings, loaded/changed/moved/recovered phases,
nonempty references and GL0. Entity static/instanced attributes remain the
documented compatibility extension when used in OgreMax dialect, not a newly
asserted 2008 field grammar. Existing custom-parameter/batch tests pass38/38 with
no assertion edits. Adding the material-parser suite gives44/45; the old
diagnostic-count expectation remains unchanged and failing. New formal
regressions, full source/device/clone/RTT/nested callback qualification and final
V2 release remain open.
The public loader replay remains51/53 with the two previously recorded texture-
placeholder/post-disposal expectations unchanged. The prior multi-topology,
grouped-material, extra-pass and combined morph/skin browser diagnostic replays
192/192 native-control frames, GL0, after these common callback changes.

### Final GPU binding and synchronous material passes

Development 2026-10-07. In pinned
[Three.js r160 WebGLRenderer](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js),
the material draw callback follows the object's callback. A nested renderer can
therefore replace a shared XML-mapped uniform after object binding, and clear its
upload flag. This was reproduced by eight whole-frame native controls, all
failing before the fix. Scoped `renderOgreScene`/XML RTT/stencil rendering now
resamples the actual object's mapped values immediately before the native buffer
draw and forces upload. This occurs after both application hooks and applies to
the selected pass/variant, including caught child errors and distinct renderers.
All mapped entries validate before any replacement; unmapped uniforms and
application side effects remain untouched. An application wishing to derive a
different value should use its shader or an unmapped companion uniform, not
overwrite a declared XML mapping. Direct unscoped native rendering retains the
object-hook binding but not this final-boundary guarantee; use the scoped entry
for nested imported frames. This is not a renderer dependency patch or general
uniform snapshot/rollback mechanism.

The extended fixture also exposed missing synchronous material passes:
`parse()` had not installed available pass libraries, and synchronous mesh
parsing discarded supplied named materials. It now resolves already supplied
nonempty mesh material names, prepares available pass/colour/fog streams for
scene/model/mesh drawables, then binds custom parameters. Unknown mesh names
retain their documented deferred fallback; no material-script/image I/O is
introduced. Generated LODs share the base material/deformation contract.

32 whole-frame Chromium/SwiftShader native-colour comparisons pass across both
dialects/projections, base/extra-pass mappings, same/distinct renderers and
successful/caught-failing children, GL0. Every case asserts exactly one nested
draw, the expected error count and a nonempty independent reference. CPU checks
qualify final native buffer return values, atomic late invalid-vector rejection,
unmapped record preservation, and six synchronous scene/model/mesh library/pass
configurations with zero FileLoader requests and borrowed materials preserved.
The initial extra-pass fixture correctly failed because no pass existed; the
implementation was fixed, not the expected pixels or nested-count requirement.
Existing custom/clipping/frame tests initially pass20/20; including the material
parser gives26/27 with its unchanged diagnostic-count assertion. New formal
tests/coverage, unscoped nested native clients, arbitrary shader/context/device
and complete source/clone/RTT qualification remain open.
The final custom/clipping/frame/mesh-default/LOD/loader replay is76/78, retaining
the two previously recorded loader lifecycle expectations unchanged. The prior
grouped XML custom-uniform64 and combined pose/skin/manual-LOD/nested real
stencil-shadow48 native-control frames replay successfully with GL0.

For `shadowTextures/@shadowCasterMaterial`, a material adapter may return a
named `THREE.MeshDepthMaterial`. To support point-light shadows, set its
`userData.ogreDistanceMaterial` to a `THREE.MeshDistanceMaterial`. The loader
installs these on casters' `customDepthMaterial`/`customDistanceMaterial` during
shadow configuration and restores previous values when the setting is removed.
The built-in material-script converter does not translate arbitrary caster GPU
programs. For non-integrated additive or modulative texture shadows,
`shadowReceiverMaterial` may resolve to a named `THREE.ShadowMaterial` or
transparent `THREE.ShaderMaterial` from the same material adapter. The loader draws
it as a second, shadow-only pass over opaque `THREE.Mesh` receivers, including
morphing, skinned and instanced meshes that share live source deformation state;
grouped opaque material arrays retain their source slot visibility and side.
Their geometry groups must partition the source stream and reference valid slots.
The original material remains application-owned. A shader receiver must
implement Three.js shadow sampling and its own transparent compositing; the
loader supplies the separate depth-equal pass and native shadow uniforms when
the shader opts into lighting. With an explicit receiver, the automatic
modulative tint/fade wrapper is not installed. This translates the XML binding
and a real projected mask, not arbitrary OGRE receiver shaders.
Cloning a configured receiver into the same imported scene is supported after
the next shadow configuration; its inherited pass is removed when the XML
setting is cleared. Cloning a whole scene does not copy its configuration
function.
Unsupported receiver geometry/material/technique combinations fail explicitly;
see [shadow constraints](SHADOWS.md).
In `textureadditiveintegrated` and `texturemodulativeintegrated`, OGRE expects
the receiver's own shader to consume shadow textures. The loader retains the
adapted/base material and supplies Three.js native shadow maps; it does not
install `shadowReceiverMaterial` or a modulative wrapper. A ShaderMaterial
adapter must implement Three.js shadow sampling itself. The ignored receiver
name does not cause material-script I/O. OGRE colour-texture and custom-program
equivalence is not implied by this depth-map contract.
For an OGRE material script using `texture_unit { content_type shadow }`, the
material adapter receives the original script text and should return a named
`THREE.ShaderMaterial` with `lights: true`, `THREE.UniformsLib.lights` uniforms,
and Three.js `shadowmap_*`/`shadowmask_pars_fragment` shader chunks (or an
equivalent sampling implementation). The built-in material-script converter
does **not** translate `content_type shadow`, light-index sequencing, or OGRE
GPU programs. A companion-script adapter test verifies name resolution, and
a separate WebGL fixture renders dark and lit pixels with an application-supplied
ShaderMaterial that calls `getShadowMask()`.

After loading, call `imported.userData.updateOgre(deltaSeconds)` after advancing
your AnimationMixer. It updates model tracking and adapter effects. Negative or
nonfinite deltas reject. Without a delta, zero is passed to effect callbacks.

Callback rejection is wrapped in `OgreMaxError` with code `E_ADAPTER`; the original
exception is retained as `error.meta.cause`. Invalid outputs also reject. The normal
single-outcome load contract, texture barrier and failure rollback still apply.

## Application wiring

For XML stencil frames and their render textures, configure synchronous
`loader.stencilFactories.volume` and/or `.illumination` before loading. Their
identities snapshot per operation; later loader edits do not alter an imported
scene. `resourceMode='native'` bypasses these configured adapters. Explicit
`renderOgreScene` frame options `volumeFactory`/`illuminationFactory` may override
them. The factories translate/adapt non-XML GPU behavior; the loader still owns
the complete XML queue/frame/RTT orchestration.

The volume factory receives frozen `{root,light,camera,policy}` and returns
`{volumes:[{geometry,object?,instance?}]}` with fresh independently owned closed
world-space shells. Geometry/buffer sharing with the source, reuse, duplicates
and asynchronous outputs reject. A valid empty list means no contribution.
Native preparation can be reused explicitly:

```js
loader.stencilFactories.volume = ({root, light, policy}) => {
  const prepared = prepareOgreStencilShadowVolumes(root, light, {
    extrusion: policy.extrusion,
    extrusionSpace: policy.extrusionSpace,
    extrusionDistance: policy.extrusionDistance,
    maxTriangles: policy.maxTriangles,
    casterDistance: object => (object.layers.mask & policy.layers) !== 0
      ? policy.casterDistance(object) : 0
  });
  // Transfer only the fresh geometries; do not call prepared.dispose afterwards.
  return {volumes: prepared.volumes};
};
```

This example illustrates ownership transfer, not custom shader conversion or
complete plugin/skeleton/batch selection. Applications still implement their
program-specific deformation. Returned shell triangles count against
the adapter's per-light maxTriangles budget. The illumination factory uses the
existing fresh `{ambient?,perLight?,decal?}` stage contract. See
[stencil contracts and remaining qualifications](STENCIL-SHADOWS.md).

The decoders below are application functions, not bundled converters:

```js
loader.resourceMode = 'auto';
loader.adapters.terrain = async ({ reference, readBinary }) => {
  const bytes = await readBinary(reference);
  return applicationTerrainDecoder(bytes); // a new Three.js object
};
loader.adapters.particleSystem = ({ reference }) => {
  const effect = applicationParticleFactory(reference);
  return { object: effect.object, update: dt => effect.update(dt) };
};
loader.adapters.externalItem = async ({ item, readBinary }) => {
  const bytes = item.reference ? await readBinary(item.reference) : null;
  return applicationExternalFactory(item, bytes); // a fresh Three.js object
};
loader.adapters.material = async ({ text, readText, texture }) => {
  return applicationMaterialCompiler({ text, readText, texture });
};
```

## DotScene octree binary

With sceneDialect set to dotscene, the loader validates the
[octree XML](SCENE-MANAGERS.md#historical-dotscene-octree) before calling
the decoder. The callback runs once per nonempty mesh table. Its source is
a private copy of the parsed declaration. The application supplies the
decoder matching the external converter's binary format.

```js
loader.sceneDialect = 'dotscene';
loader.adapters.octree = async request => {
  const bytes = await request.readBinary(request.reference);
  const geometries = request.source.meshes.map(({ owner, geometry }) =>
    request.own(decodeGeometry(bytes, geometry, request.source.nodes[owner]))
  );
  return { geometries };
};
```

Here decodeGeometry is application code. It returns a Three.js BufferGeometry
with positions in source world coordinates. Each geometry must have the XML
vertex count and three indices or unindexed vertices per triangle. Use
unsigned integer indices, full draw ranges and finite attributes. The optional
materials array has the same length and order as geometries. Null or omitted
material entries use the octMaterial name in the loader's material library.
Missing names follow `materialFiles`, `materialLibraries` and the scene companion script. Only
unresolved slots enter this lookup. For example, a material supplied at
index one bypasses a mapping for that slot. The loader validates all geometry
and material slots before requesting these scripts. Binary16 attributes must
be finite, including UVs and colours. Binary16 index attributes are rejected.
A decoder may use request.texture for the optional texture and return its own
material. Use request.own for allocations made before a possible rejection,
and request.borrow for resources shared by the application.

The native resource mode bypasses the callback. Missing decoders for populated
mesh tables raise E_ADAPTER during load or parseAsync. Synchronous parse and
SKIP_OCTREE never request the binary. The OgreMax dialect never invokes this
DotScene decoder.
