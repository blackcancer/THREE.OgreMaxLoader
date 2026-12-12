# Animation loading and controller lifecycle

This batch qualifies a shared contract across scene, model and native resource
entry points. It does not close the full V2 release gates.

Primary evidence: published 2008
[OgreMaxScene](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
`LoadNode`/`LoadNodeAnimation` and
[OgreMaxModel](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
`CreateInstance`, plus the pinned
[DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp).
Native binding release references Three.js r160
[AnimationAction](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationAction.js),
[AnimationMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationMixer.js)
and [PropertyMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/PropertyMixer.js).
Portions of this work provided by OgreMax (www.ogremax.com).

## Library-only loading

```js
import { OgreMaxLoader, installOgreAnimationStates } from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
loader.createAnimationStates = false;
const graph = await loader.load('level.scene');
graph.userData.updateOgre(delta); // tracking/adapters, no node playback

installOgreAnimationStates(graph); // no eager TRS/clock evaluation
graph.userData.updateOgre(delta); // source-aware playback before tracking
graph.userData.disposeOgreAnimations(); // retains current pose and other updates
```

`createAnimationStates` defaults to true and accepts only booleans. Omitted
configuration on compatible legacy contexts retains the default; null, numbers,
strings, arrays and objects reject with `E_FORMAT` before I/O. Each resource
transaction snapshots this policy, including referenced models. Changing the
loader during pending asynchronous work cannot alter that operation's collision
or controller policy. Concurrent loads have independent graphs/clips/clocks.

False reproduces OgreMax `NO_ANIMATION_STATES`, not an XML attribute. Clips,
target UUIDs, selected vectors and initial states still load; malformed XML still
rejects. Enabled/disabled, zero-key and zero-duration declarations remain available.
Mesh vertex/skeletal clips and adapter updates are unaffected. Applying this
option to DotScene is a bridge loading extension, not a DotScene XML feature.

| Creation order | Automatic states | Library-only |
| --- | --- | --- |
| Scene first, same-name model later | Model declaration suppressed | Same suppression |
| Model first, same-name OgreMax scene later | Duplicate state error | Scene tracks append to model-created animation |
| Model first, same-name DotScene scene later | Duplicate animation error | Same duplicate animation error |

In the second row, first model duration/interpolation and descriptive defaults
remain on the shared clip. Manual installation uses those defaults. The source
NO_ANIMATION_STATES reader does not choose an application's later state flags.
Distinct native clips may have identical names; select them by identity.

## Owned lifecycle

Manual installation validates lookup, supported binding properties and sampler
construction before allocating actions or publishing hooks. Missing/unsupported
bindings and sampler errors leave existing update/controller fields untouched;
corrected retry works. This does not cover arbitrary caller-corrupted native
clip structures or replacement native methods.

Installing a live controller again changes nothing: action/mixer/map identities,
times, weights and caller settings survive. Evaluation still requires `updateOgre`;
the raw mixer alone does not perform OGRE's unnormalized node-delta composition.

Disposal is idempotent. Three.js binding release restores original values; owned
cleanup restores current TRS and world caches afterward, preventing a jump to
the loaded pose. Independent skeletal mixers are not stopped or uncached.
The previous non-animation update hook is restored only while still owned;
application replacements survive. Without a previous hook, the owned update
property is removed. A saved disposed update function remains safe, delegating
only to its previous hook.

Reinstallation creates fresh action/mixer identities and time zero without
changing live TRS. Private OgreMax source snapshots survive; DotScene snapshots
capture the successfully loaded/aimed pose once, not later edits or rebind poses.
Unsnapshotted native graphs retain their first successful installation pose across
reinstall. Failed binding validation does not commit that fallback snapshot.
Old disposal handles cannot release a new controller. Disposed mixer/action
fields remain inspectable, but contain no scheduled owned actions and must not
be reused as an active controller.

## Qualification

Ten CPU regressions cover 96 reader/dialect/strict/entry-point/state-kind loading
configurations; nested collisions in both policies; eight repeated-reinstall
configurations; binding/sampler errors and retry; application hook replacements;
24 invalid-option and 40 invalid-XML rejections; concurrent policy snapshots;
live tracking/adapted errors and rollback; real same-named skinned resource
playback; delayed manual edits and DotScene rebind snapshot retention.

WebGL adds 32 reader/dialect/projection/lighting/strict configurations, ten phases:
loaded, library-only update, install, midpoint, idempotent endpoint, disposed
endpoint, retained rendering after malformed input, manual edit, reinstall and
resumed midpoint. 320 imported frames and 320 native controls yield 640 centre/
edge pixels each. Native controls use fixed source-derived TRS and independent
geometry/cameras, not imported clocks/poses. Exact pixels/draw counts and borrowed
material preservation are asserted.

## Development follow-up: evaluation transactions (not yet qualified)

The owned `updateOgre` path now snapshots the pinned r160 mixer evaluation state:
action scheduling/time/weight/effective fields, fade/warp references, pool ordering
and active counts, interpolation endings/cache/results and native property buffers.
Rejected frames restore these in place along with owned poses and matrices.
Loop/finish notifications are queued until the pose and downstream controller
update commit; rejected frames publish no events. Notification order is retained.
Source finish unpause occurs once during evaluation, so an explicit application
pause during downstream work is not cleared again during publication.

Listeners run after commit. A listener exception propagates without pretending
to undo an already observed frame; callbacks consequently observe the committed
pose rather than an intermediate native mix. Direct `ogreAnimationMixer.update`
retains native immediate-event semantics and bypasses this transaction. Recursive
owned evaluation is rejected with E_RUNTIME. Dispatcher replacements made by
application code are not overwritten when the scoped gate exits.

Primary implementation references are Three.js r160
[AnimationMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationMixer.js),
[AnimationAction](https://github.com/mrdoob/three.js/blob/r160/src/animation/AnimationAction.js)
and [PropertyMixer](https://github.com/mrdoob/three.js/blob/r160/src/animation/PropertyMixer.js).
Native evaluation of existing actions is the intended scope; arbitrary callback
action creation/uncaching, changed tracks, application graph mutations and
adapter side effects are not transactionally restored. This implementation
awaits CPU/WebGL/error/retry/fade/warp/event qualification: the user requested
development first and tests afterwards. Earlier results above do not qualify it.

Other load options, native stop/uncache interop, complete callback/event/fade/warp
transactions, controller clone/JSON, application/adapter mutations and full
exporter-version grammar remain open. No threshold, exclusion, existing oracle
or supported Three.js range is weakened.
