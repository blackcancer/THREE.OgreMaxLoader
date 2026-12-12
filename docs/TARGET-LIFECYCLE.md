# Targets, model adoption and animation failure recovery

Development follow-up: rollback now attempts each binding field, controlled
orientation and world-cache refresh independently. Secondary E_RESTORE errors
cannot replace the initial update failure or prevent restoration of later
objects, even when the diagnostic destination throws. Animation mixer/pool and
separate source-sampler snapshots share this first-error boundary. Current
CPU/Chromium evidence and deferred qualification are in
[ANIMATIONS.md](ANIMATIONS.md).

Nested source parameter names now receive only the outer instance prefix:
`Aanchor`, not `Anestedanchor`. Existing target pose/rollback/retry tests retain
their original assertions with corrected labels. Model root/child animation
creation and assembled namespace checks are qualified in [MODEL-NAMES.md](MODEL-NAMES.md).

This batch implements functional interactions across scene targets, model
instances and XML node animations. It does not replace XML effects with adapters
or claim complete exporter/OGRE engine parity.

## Evidence and selection

The published [OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
finishes one-shot look targets before registering track targets. Pinned OGRE
[SceneNode](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneNode.cpp)
and [Camera](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp)
store one auto-tracking target/offset, rather than a list of callbacks per object.
The [SceneManager render path](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp)
applies node animation before auto-tracking. Source
[model creation](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
reuses an existing instance node with `NO_INITIAL_TRANSFORMATION`; template root
TRS does not become the instance pose.

The bridge now follows those selection/assembly rules:

- Every look directive applies before the effective tracking evaluation,
  regardless of interleaved source declarations. Repeated tracks retain the
  final setter per object. Replaced declarations still validate XML input and
  references, but their old target/offset no longer runs every frame.
- Model dependencies bind their source-local names without applying setters to
  a temporary frame. After adoption, controlled template roots and references
  to those roots become the actual instance node. Descendant object identities
  survive prefix renaming, and nested controller aggregates transfer recursively.
- Already-accepted model target declarations remain a shared bridge extension;
  this is not proof that every such declaration was exported or read by the
  published 2008 model reader. Repeated target blocks in DotScene are likewise
  existing bridge acceptance, not a claim of valid DTD cardinality.
- Model directives precede host directives in the effective-setter selection,
  allowing the host's root tracker to override a template-root tracker. One-shot
  local look setters apply once after final assembly, not once in a temporary
  model and again in the host.
- Frame updates preserve the bridge's sequential target dependency behavior.
  A root tracking its own descendant uses that descendant's pre-setter pose;
  it is not an iterative fixed-point solver. OGRE's pointer-ordered auto-track
  collection does not establish universal XML lexical-order parity across
  interdependent objects; that remains unqualified.

## Scoped rollback

Target/controller ownership uses private weak identities, not serializable
`userData` flags. If a later controller throws, earlier successful target
orientations restore too, including nested models. Reference, setter and active
tracking records restore after failed re-finalization; the prior callbacks stay
usable. Matrix caches refresh after restored orientations.

The existing XML animation transaction now includes the downstream controller
call. Tracking or a synchronous adapter update error restores owned animation
TRS, action time/enable/pause/loop/effective fields and mixer time/accumulator.
Animated descendants refresh matrix caches after TRS restoration. The original
error is rethrown. A corrected update advances from the last successful clock,
not the failed clock. Animation disposal retains native stop/reset behavior;
tests compare subsequent updates against that stopped time.

This is not a transaction for caller-edited targets, adapter/application state,
already-published event effects, render-resource state, all visibility
changes or arbitrary overridden matrix methods. A malformed caller target edit
remains the caller's edit. Native clone/JSON functions do not magically rebind
private controller ownership. Full clone/serialization and event-side-effect
contracts remain release gates.

## Qualification

Seven CPU regressions cover both projections/modes/dialects and sync/async
scene paths; animation/controller rollback in scenes and models; two nested
prefixed instances; transplanted root references; one-shot local look application;
failed rebind/callback retention; replaced stale targets and host overrides; and
synchronous adapter error identity/retry. Independent direction and matrix
assertions accompany pose/action/mixer assertions. Existing malformed-input,
ownership, interpolation, light, RTT and clone test oracles are retained.

The WebGL recipe has 16 configurations and four states each: initial red,
restored red after failure, corrected green at time 0.5, and green at a loop
endpoint. Its 64 imported frames and 64 independent native controls assert pixels
and draw counts. Native cameras use independently constructed source-derived
eye positions and look-at orientation; they do not borrow the imported camera.
A world-space +X plane makes the one-shot model/scene root orientation observable.
Replaced stale target positions overflow deliberately, without activating their
old callbacks. Borrowed material ownership stays unchanged on failure/retry.

These cases do not close all target/model/resource/controller/render-order or
versioned XML combinations. See [remaining release gates](V2-RELEASE-GATES.md).
