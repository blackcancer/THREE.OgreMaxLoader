# Owned operation unload

## Restored WebGL contexts

The browser can invalidate every GPU handle while the JavaScript scene
remains live. [Three.js r160 rebuilds its renderer subsystems](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js#L707-L727)
on restoration. Wait for the browser's `webglcontextrestored` event,
rebind the intended destination, refresh the XML targets you use, then
draw the scene again. An explicit target name updates a manual target.

```js
import { renderOgreScene, withOgreRestoredContextCleanup } from './OgreMaxLoader.js';

function resume() {
  renderer.setRenderTarget(null);
  scene.userData.updateOgreRenderTextures?.(renderer, undefined, camera);
  renderOgreScene(renderer, scene, camera);
}
renderer.domElement.addEventListener('webglcontextrestored', resume);

// Later, after the last frame
renderer.domElement.removeEventListener('webglcontextrestored', resume);
scene.userData.disposeOgreResources();
withOgreRestoredContextCleanup(renderer, () => {
  externalMaterial.dispose();
  externalTexture.dispose();
});
```

The loader rejects managed draws and selected texture updates with
`E_RUNTIME` while the device is lost. After restoration the next configured
shadow pass connects to the replacement renderer controller. Reacquire
shadow outputs after that pass. Previously stored pixels, including history
under `clearEveryFrame="false"`, cannot survive loss.

Three.js registers disposal callbacks for
[geometry](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLGeometries.js#L9-L68)
and [textures and targets](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLTextures.js#L258-L370).
A resource used before and after loss can still have callbacks for both
generations. During managed teardown and target resize, the loader checks
handle validity before forwarding WebGL deletion calls on restored devices.
The checks last for the synchronous release, including disposal listeners.
They leave later method replacements intact and never read the GL error queue.
The checks require replaceable deletion methods. Locked methods retain native
behavior. Each tracked operation keeps references to its renderers until
unload.

The optional helper in the example provides the same scope for caller-owned
resources. Pass an array for multiple restored renderers. Run only synchronous
cleanup in this callback, outside active rendering. It does not acquire
ownership of external assets. Direct disposal by application code outside
the helper can still generate INVALID_OPERATION in r160 for old handles.
The same caveat applies to native resources never used through managed draws.

## Scene and model updates

The full asynchronous update scope protects model, instance and external
callbacks against reentrant unload. Recursive scene updates raise `E_RUNTIME`.
After an exception the next update can run. Disposal unwinds owned update
and instance hooks, preserving application replacements. Saved callbacks
reject after disposal. The example uses the imported scene directly with
`renderOgreScene` and releases it on a nonpersisted page exit.

Temporary checks on 2026-12-12 exercised 20 lifecycle cases including
scene and model loading, controller replacement, instance rendering and
retry after reentrancy. Chromium and Firefox exercised the example's
animation and unload using locally served Three.js r160 modules.

## Configuration isolation across all document families

Development 2026-10-07, private `2.0.0-alpha.1`. Every load/parse/parseAsync and
material operation captures its configuration before observer callbacks or I/O.
Changing a loader while an operation waits affects subsequent operations only.
The captured policy covers dialect, strictness, coordinate conversion, lighting,
material profile, paths, pixel-storage policy, load/animation options, manager,
transport identity, headers/credentials, adapter and factory registrations, and
catalogue membership. Initial material-library membership is also copied.
Unknown registration names, malformed callbacks, modes, paths and collection
types reject before transport work; native mode bypasses valid adapters, not
configuration validation. Header contents are never included in diagnostics.

Adapter/header/factory records are detached and frozen. Catalogue arrays and Maps
are copied, as are the outer catalogue and scene-manager Maps; Maps themselves
are not immutable objects. Caller collections are neither frozen nor rewritten.
Materials, managers, callbacks, injected transports and archive payload objects
retain shared identity: live internals or caller mutations of those objects are
not isolated. Configure resource catalogues before starting an operation, not
after creating its resource transaction. Native texture completion still must
populate the returned placeholder rather than replace it.

Referenced models temporarily use OgreMax source semantics without changing
their parent document's dialect or coordinate policy. The original ownership
transaction is retained, and parent fields restore on both success and failure.
LoadingManager end/error notifications use the captured manager even if a
completion observer replaces the loader's manager. Native service behavior was
checked against pinned [Loader](https://github.com/mrdoob/three.js/blob/r160/src/loaders/Loader.js),
[FileLoader](https://github.com/mrdoob/three.js/blob/r160/src/loaders/FileLoader.js)
and [TextureLoader](https://github.com/mrdoob/three.js/blob/r160/src/loaders/TextureLoader.js).

Transient development recipes pass 281 assertions across five concurrent pairs
(scene, model, mesh, skeleton and materials), compared with independent unchanged
configuration baselines. They cover nested dependencies, headers, transport,
texture paths, adapter selection, dialects, lighting and catalogue mutations.
Another 101 checks cover 46 invalid configuration assignments without I/O,
four failing document scopes and manager isolation on failure. The combined
four-root CPU recipe passes 264 assertions; the integrated WebGL replay passes
1,920 nonempty frames, 960 XML RTT frames, 6,300 picking probes and 2,100 clone
picks (GL0). These are not durable formal regressions or coverage evidence.
The unchanged full suite is **677/707, 30 failures**, not conforming. One further
catalogue fixture configures its loader after transaction creation; its assertion
is retained and the changed configuration contract needs formal qualification.
The other 29 failures remain open. Final 100% lines/branches and V2 release are
not claimed.

## Atomic explicit-instance regions

Development 2026-10-07, private 2.0.0-alpha.1. Updates prepare all native and
unlike-shape buckets of one explicit XML instance region before publishing any
matrices, counts, names, visibility or region bounds. A late clone, layout,
index, Float32 overflow or temporary-cleanup failure leaves its published draws
unchanged; a corrected retry rebuilds rather than reusing a poisoned signature.
Source geometry/attribute/index identities and GPU dirty versions invalidate
the mixed-shape cache. In-place application array edits must mark the respective
attribute/index `needsUpdate`, as with native Three.js.

Mixed-shape preparation follows the pinned
[Three.js r160 geometry transform](https://github.com/mrdoob/three.js/blob/r160/src/core/BufferGeometry.js)
and [merge utility](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/utils/BufferGeometryUtils.js).
Temporary geometries drain independently, preserving the first thrown value,
including `undefined`. Old live geometries retire only after every bucket has
committed; a destructor failure retains the valid new state and is not retried.
The privately captured latest allocation also drains on whole-operation unload,
even after detachment, without releasing borrowed materials or caller replacement
geometries. Runtime unload and reentrant updates during preparation reject.

Sixteen transient CPU checks and48 exact, nonempty public XML/native WebGL frames
pass (GL0), including a region containing both identical and unlike shape draws,
dirty geometry, hide/show, rejected late updates, all-bucket retirement after a
throwing destructor, and retry across both camera
projections and three load cycles. Existing batching tests31/31 pass; the full
existing replay remains692/707 with15 unresolved/unqualified failures. No formal
tests or final coverage were added. Atomicity is per region, not across several
regions/managers. Native identical-shape buckets reject edits that make their
members unlike, rather than drawing the wrong shape; dynamic rebucketing, broader
directional/source precision, RTT/device/exporter combinations remain open.

## Request cancellation and lighting teardown

Development 2026-10-07, private 2.0.0-alpha.1: disposal now rejects observed
in-flight text, binary/archive and image requests immediately, even when a native
transport never invokes completion. A final liveness check also prevents resolved
transport data from publishing during the intervening microtasks after disposal.
Already fulfilled observations retain their original result. Native network
abortion is not invented; late fulfillment/rejection remains consumed and native
LoadingManager notifications may still occur. Texture placeholder identity stays
strict, following [Three.js r160 TextureLoader](https://github.com/mrdoob/three.js/blob/r160/src/loaders/TextureLoader.js).
The texture barrier retains its promise identities on disposal rather than
silently clearing failed/cancelled requests into an empty successful Promise.all.
Fallback searches stop on E_RUNTIME; borrowed resources and cleanup ownership
retain their existing contracts. Empty/disposed texture waits also reject.

Rectangular lighting restoration now captures its owned variants before clearing
the maps, fixing a reproduced leak. All prepared variants drain after late
activation failures; a throwing disposer cannot replace the initial preparation
failure. Restore attempts all variants and preceding layers, preserves its first
error and remains idempotent. Removing a complete-frame route accepts Group roots
without installing a Scene-only guard; actual route installation still requires
a Scene. This restores disabled Group shadow configuration, not Group stencil
rendering support.

Thirteen transient CPU checks qualify text/binary/image cancellation without
transport completion, late callbacks, microtask races versus fulfilled requests,
retained barrier identity, once-only disposal, multiple throwing cleanup paths
and Group removal/installation boundaries. Seventy-two exact nonempty native
WebGL controls cover public sync/async XML rectangular lighting, both lighting
modes/projections, three load cycles and active/restored/reactivated phases.
The original variant releases once, stays retired after whole unload, and
borrowed material identity restores; GL0/no browser errors. Existing targeted
resource/rectangle/shadow/adapter tests are69/72, with three remaining failures.
Full existing CPU replay improves from689/707 to692/707 without changing any
assertion; fifteen failures remain unresolved/unqualified. These are development
checks, not new formal tests or final coverage, which remain deferred. Wider
transport/controller/RTT/device/source and clone combinations remain open.

## Non-destructive sealed helpers and native attachments

Development 2026-10-07. A saved adapter `own()` invoked after successful loading
rejects without releasing a resource already in that operation's live ledger.
Fresh late allocations still drain and reject; repeated transfers after unload
do not repeat native disposal. This fixes a reproduced premature geometry
destructor/ledger removal, not an adjustment to an existing test oracle.
Only independently fresh late allocations drain: a new native parent aliasing a
published attachment rejects untouched and remains its creator's responsibility.

Native target colour/depth and skeleton bone textures now participate in the
same private ownership claim as their parent. The entire current closure checks
before any claim, including release of previously unregistered lazy resources.
Another operation cannot adopt/release these attachments. A rejected parent
with a foreign attachment is not partially claimed. An owned target/skeleton
cannot contain a declared borrowed attachment: borrow the parent as well, or
create an independent attachment. Native destructor behavior makes separate
lifetimes unsafe; see pinned
[Skeleton.dispose](https://github.com/mrdoob/three.js/blob/r160/src/objects/Skeleton.js)
and [WebGLTextures render-target cleanup](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLTextures.js).
Default material allocations now enter the same ownership path.
Neither a parent nor its attachment can be declared borrowed after an implicit
or explicit transfer. Already released attachments cannot be resurrected through
a new parent. CPU checks exercise both transfer/borrow orders and late aliasing.

CPU diagnostics cover repeated sealed transfers of geometry/material/texture/
target/skeleton, fresh late disposal, foreign colour/depth/bone attachments,
atomic rejected-parent claims, borrowed-attachment rejection, public particle
adapter rollback, undefined throwing disposers and final idempotent unload.
Six Chromium skinned/RTT-sampled green frames span both projections and three
load/unload cycles each, with GL0: stale helpers leave published destructors
untouched, final owner disposal runs once, and native textures return4->1
(the caller output target). No new automated regression files or coverage were
added. Arbitrary application replacement/aliasing of native target fields,
streaming/clone/JSON and full source/device qualification remain open.

Existing adapter/RTT/terrain/quadtree/morph replay is55/58, not green. The unchanged
failures are the adapter fixture's array material library (Map required), its RTT
expectation that cube/volume PF_DEPTH rejects (now implemented), and a malformed
RTT child fixture encountering mandatory name validation before its expected
typo diagnostic. No assertions or coverage gates changed. These need full
source-qualified resolution during the deferred regression phase.

`disposeOgreResources(result)` unloads an original successful result from
OgreMaxLoader.load/parseAsync, OgreMaxLoader.parse (either keyed result or its
returned graph/data), and DotMaterialLoader.load/parse (the original array).
Graphs also expose `userData.disposeOgreResources()`. This is one operation's
ownership boundary, not a request to dispose whatever is currently in a scene.
Dependency resources, unused transferred library members, detached drawables and
registered private adapter resources remain in the operation ledger.

```js
import { OgreMaxLoader, disposeOgreResources } from './OgreMaxLoader.js';
const imported = await new OgreMaxLoader().load('level.scene');
applicationScene.add(imported);
// Stop application-owned mixers and unschedule rendering first.
imported.removeFromParent();
disposeOgreResources(imported);
```

[Texture shadow cleanup](SHADOWS.md#grouped-casters-in-native-threejs-rendering)
tracks the last configured objects, including detached receivers and lights.
It restores depth and distance materials independently, removes owned overlays,
restores suppressed shadow flags and releases grouped caster callbacks.
A later application material or callback replacement is preserved. A retained
`configureOgreShadows` function rejects with `E_RUNTIME` after unload.

Runtime teardown precedes GPU disposal: the privately registered current node
animation controller stops/uncaches, scene frame routes/target links/query/scheme
policies detach, owned scene/custom-parameter callbacks restore, terrain
LOD/composite/morph controllers restore still-owned slots, and RTT controllers
close and release outputs plus private depth captures. Lighting conversion
restores its source slots and attempts every private variant, including detached
drawables. Original captured light-shadow controllers release native map/mapPass
targets created lazily at render time; a later replacement of light.shadow is not
followed. Repeated cleanup is harmless. Source materials/geometry, textures, native
instance/skeleton resources and explicit adapter allocations then drain through
the ledger. Target attachments are not independently freed twice. Request and
mounted-archive caches are cleared. Known borrowed libraries remain caller-owned.

Each registered teardown/resource is attempted once even when another throws;
the first failure is rethrown after the remaining drain, secondary errors are
E_DISPOSE diagnostics. An exception cannot prove that a native destructor actually
released its GPU object. Application replacements of owned hooks/material slots
are preserved. Application-added resources are not swept into ownership during
unload. Native clones, copied userData and arbitrary descendants cannot dispose
the original operation; sharing an owned allocation does not extend its lifetime.
Borrowing must be declared before transfer. Application replacement of fields
inside a retained shadow controller needs an explicit ownership contract; arbitrary
late native map replacement is not qualified by these diagnostics.

Loader-owned synchronous dispatcher, RTT, terrain and node-animation work protects
participating operations against unload from an active callback, including models
nested in an application scene passed to renderOgreScene. The operation is not
closed when that check rejects; disposal can be retried after work finishes. Saved
loader update/render helpers reject after unload rather than revive disposed GPU
resources. Calling a saved native renderer method, using a direct application
renderer.render, or scheduling asynchronous callback work is outside this guard.
Remove unloaded objects before drawing them again; the helper does not remove
application graph children or dispose an application renderer/output target.

Resources not represented by native disposable objects need an adapter own()
wrapper: private caches, custom CPU handles and ImageBitmap.close are not guessed.
Application-created mixers are likewise not loader-owned. These boundaries follow
the [Three.js cleanup guide](https://threejs.org/manual/pages/cleanup.html),
[disposal guide](https://threejs.org/manual/pages/how-to-dispose-of-objects.html)
and [AnimationMixer cleanup contract](https://threejs.org/docs/pages/AnimationMixer.html),
with implementation checked against installed Three.js r160.

## Development evidence, not release qualification

Targeted CPU diagnostics cover detached geometry, borrowed material survival,
repeated unload, copied-result rejection, saved-update rejection, manually
installed node-animation uncaching, material-array/placeholder texture disposal,
throwing cleanup with complete drain, detached lighting variants, later caller
light edits and nested application-scene guards. Existing terrain transaction
diagnostics remain controls. Chromium unload/reload scenes verify green pixels,
one geometry/material/RTT release each, texture counts returning to the caller's
remaining output target, active-callback rejection and closed RTT rejection with
GL0; shadow-map release and existing multipass/mirror controls are also checked.
New automated tests/100% coverage remain deferred as requested. Cloned/skinned
rehydration, streaming, arbitrary manager/adapter private resources and full
source/device/cross-controller qualification remain release gates.

A replay of five existing test files (material, loader, adapters, scene and
animation-policy) is **not green**: six assertions still conflict with current
contracts. They expect three unsupported-material diagnostics rather than two,
Resources accepting an array instead of a Map, rejection of now-native scene
manager categories (two assertions), a texture completion callback replacing its
returned placeholder, and material allocation after a disposed transaction.
The assertions remain unchanged. These failures must be source-qualified during
the deferred test phase; targeted unload diagnostics are not substitutes or a
global PASS.
