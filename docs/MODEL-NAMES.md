# Model instance namespaces and animation creation

Primary evidence: the published 2008
[OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx),
`CreateInstance`/`CreateMovableObject`, and the
[OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx).
This source is not a canonical versioned 2.6.1 schema. Portions of this work
provided by OgreMax (www.ogremax.com).

## Model file references

The OgreMax 2.6.3 node writer creates a `node` root for models. The
published OgreMax model reader passes its document element directly to
`LoadNode`. Both `node` and the existing `model` spelling now enter
the same assembly in `parse`, `parseAsync`, `load` and nested model
dependencies. [2.6.3 archive mirror](https://xiazai.zol.com.cn/detail/46/457689.shtml)
[Published model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)

`node` and `modelInstance` select a nonempty `modelFile` before the legacy
`modelName`. An empty `modelFile` falls back to `modelName`. An explicit
`modelInstance` with both empty or missing fails with `E_XML` before resource
requests. The same selection applies to nested model references. The selected
file is loaded once per operation and each reference creates an independent
instance. OgreMax introduced the renamed attribute in 1.6.23.
[Archived original change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[Later scene reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
[Later model reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxModel.cpp)

## One base name

The outer scene instance supplies the base name. Model-created nodes, logical
movables and node animation names use that base plus their parameter name.
Nested references forward the same base rather than appending their owner node.
For instance `A`, owner `nested` becomes `Anested`, but its referenced child
`leaf` becomes `Aleaf`, not `Anestedleaf`. An empty movable or animation name
becomes `A`. Standalone model names use an empty base.

Private WeakMaps retain source parameter names. Prefixes are applied once at
scene adoption, never inferred by stripping strings. Names like `__proto__` do
not affect map prototypes. Bones, resource submeshes, native mesh/skeleton clips
and adapter-owned descendants are not model parameter names and remain unchanged.
Independent instances share fetched text but never graphs, clips, UUID targets
or actions. Reused roots keep host TRS; root tracks and empty-track targets
redirect to that owner without reapplying discarded template-root transforms.

## Scene model transform ownership

```js
const loader = new OgreMaxLoader();
loader.modelRootMode = 'ogremax';
const scene = await loader.load('room.scene');
```

[OgreMaxScene::LoadNode](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1964)
creates an unnamed child and requests `NO_INITIAL_TRANSFORMATION`.
[OgreMaxModel::CreateInstance](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxModel.cpp#L639)
reuses an existing node for a reference inside a model.

| Scene instance | `flat` (default) | `ogremax` |
| --- | --- | --- |
| Root tracks, empty tracks and aiming | Scene host | Anonymous child initially at identity |
| Local host objects | Follow model root motion | Follow only host motion |
| Cube capture of a model entity | Host position | Animated child position |
| Template root transform | Ignored | Ignored |

Both modes keep the instance prefix and root property inheritance on the host.
Only the child participates in model root motion in OgreMax mode. Its parent
still supplies the host transform, including nonuniform scale. Inside a model,
references keep reusing their current node. Standalone models and DotScene
retain their existing behavior. Set this option before starting the operation.
An invalid value raises `E_FORMAT` before dependency requests.

Temporary checks on 2026-12-12 compared 256 poses across two instances,
both scene spellings, nested references, empty tracks, animated hosts and loop
boundaries. They also checked tracking and operation snapshots. In each of
Chromium and Firefox, the animated model capture run checked 740 pixels in
148 frames and 216 cube face scopes with no GL error.

## Source creation order

A referenced model is created before host objects, animations and children.
Its root animations and then child animations precede host-node declarations.
Model creation keeps the first same-name animation's duration, state,
interpolation and target. Later declarations validate but contribute no tracks.

The model library is rebuilt from validated private records before state
installation. Adopted root plans retain declarations and child identities;
replay does not depend on discarded root parent pointers. Referenced children
precede local children and are visited once. Resource animations are not rebuilt
as node clips. This differs from ordinary scene animations, which append tracks.

## Late namespace validation

Before async public target binding, nonempty XML node and movable names are
checked in separate namespaces. Nodes and movables may share names; collisions
within one namespace between models/host declarations reject with `E_FORMAT` in
both policies. Dependency model roots are not prematurely treated as final named
nodes; those roots will be reused. Standalone public models check their graph.

This is after dependency construction, not pre-I/O validation. Failed resource
transactions clean up owned allocations, not borrowed materials. Untagged
adapters, opaque/prototype/resource roles and anonymous empty names retain the
existing bridge policy. Post-load application renames do not automatically run
this validator; typed lookup still rejects ambiguous requested names.

## Qualification

Seven CPU regressions include 48 constructor configurations across six families,
dialects, lighting and strict policies, each with two independent instances.
They check empty names, exact source-text sharing, nested root/child-versus-host
first-name order, durations/targets/endpoints, prototype-shaped prefixes, eight
collision/retry pairs, borrowed materials, native resource clips/objects,
standalone sync/async and `load()`/`parseAsync()` paths. Existing nested animation
and target regressions now assert source-correct `Aleaf`/`Aanchor` labels; their
pose, independence, rollback and retry assertions remain unchanged.
An actual two-instance skinned model also qualifies unchanged bone/resource clip
names, distinct skeleton/clip identities and independent native animation playback.

The WebGL matrix has 32 configurations: projections, lighting, dialects,
strict policies and root-first/child-first animation ownership. Two instances
and three clock states give 192 imported frames and 192 independent native
controls. Source-time poses, red pixels and one-instance draw counts are checked.
Native geometry, placement, camera and time come directly from fixture constants,
not imported transforms or action clocks.

## Still open

The historical nested call does not propagate its `scene` argument into arbitrary
further nested references. Existing deeper/root reference bridge acceptance is
retained and tested as an extension, not claimed as this reader's export grammar.
Versioned schemas and other exporter variants still need authoritative evidence.

Scene/model library interleaving and asymmetric same-name creation are now
qualified in [ANIMATION-LIBRARY.md](ANIMATION-LIBRARY.md); the
[initial-state batch](NODE-INITIAL-STATE.md) qualifies identity/host selection.
Special OGRE factory namespace differences, application
mutations and general controller clone/JSON restoration remain release gates.
This is not full format support or full scene/model/resource transactionality.
## Resource-free replaced descriptions

Development 2026-10-07, private `2.0.0-alpha.1`. Replaced bone-attachment movables
now validate through the same CPU description readers used before active object
construction. All six families (entity, light, camera, particle, billboard, plane)
keep model-specific defaults, grammar, data/flags/numeric checks and nested
selected entity attachment descriptions. Final-slot selection is unchanged;
replaced descriptions do not load missing meshes/materials/templates or resolve
bone/target names. Selected attachment transforms still validate. Unknown payload
lookalikes do not become resource declarations. The DOM is independently copied.

This stage no longer builds a Scene/controller, native light/camera, LTC resources,
geometry, material or texture merely to discard it. That removes both throwaway
primitive cost and a cleanup failure that could mask the source error and leave
later temporary allocations unreleased. CPU holders/vectors/data need no native
`dispose()`. Caller resolvers/factories/adapters/services are not passed to the
temporary policy. These decisions follow the published
[OgreMax model parameter/attachment reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx);
native allocation/disposal responsibilities remain as described in the
[Three.js cleanup guide](https://threejs.org/manual/pages/cleanup.html).

Transient development probes pass 217 checks across 109 cases: six families,
36 ordered final-slot pairs, valid/malformed nested attachments, both strict
policies, prototype/empty data keys, required/reference boundaries and actual
constructor error-code controls. Native resource/effect methods are forbidden
during these CPU probes. Four-root CPU and 1,920-frame integrated WebGL recipes
replay successfully (GL0). The unchanged full suite remains 677/707, 30 failures;
one existing fixture expects exact temporary-allocation counts now absent.
Formal assertions and coverage gates were not edited or certified. See the
[current discrepancy ledger](XML-COVERAGE.md#observed-existing-suite-discrepancies-not-a-global-waiver).
