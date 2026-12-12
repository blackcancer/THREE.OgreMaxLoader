# Scene/model animation library creation

This batch qualifies creation-order interactions, not every animation lifecycle
or exporter version. Primary evidence is the published 2008
[OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
(`LoadNode`, `LoadNodeAnimation`, `GetAnimationState`), the
[OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
(`CreateInstance`) and pinned OGRE
[SceneManager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp)/
[AnimationStateSet](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationState.cpp).
Portions of this work provided by OgreMax (www.ogremax.com).

## Source asymmetry

| First creation | Later declaration | Result with the default state-creating reader |
| --- | --- | --- |
| Scene node animation | Model animation of the same effective name | Model adds no tracks/state; scene settings and targets remain. |
| Scene node animation | OgreMax scene declaration of the same name | Append tracks, retaining first duration/interpolation/state. DotScene rejects duplicate scene names. |
| Model node animation | Scene declaration of the same name | Reject duplicate state creation; do not silently expose two actions. |

The last case follows a subtle source interaction: model states exist in OGRE's
SceneManager, but the scene reader's private state registry does not register
them. A later scene declaration tries to create that state again; OGRE rejects
it. Disabled or zero-length model states still exist and therefore still collide.
The loader reports `E_FORMAT` with the conflicting name. Rename the later
animation to obtain independent playback, or deliberately place a scene
declaration first if suppressing the model animation is the intended result.
With `createAnimationStates = false`, the source OgreMax `NO_ANIMATION_STATES`
workflow creates no states, so later scene tracks append without that state
collision. DotScene still rejects duplicate animation creation. The
[loading-policy follow-up](ANIMATION-POLICY.md) qualifies this separate mode.

## Assembly

Private scene events record ordinary animation blocks at their actual XML
position, including parent/child interleaving and repeated OgreMax containers.
A model creation slot precedes the host node's contents, matching `LoadNode`.
After dependency assembly, slots contain independently prefixed, UUID-retargeted
model clips. Replay recreates the shared node library before mixer installation;
fetch completion order cannot change which name was created first.

Native mesh/skeleton clips do not enter this named SceneManager-style library.
They retain identities, names and native playback, even when a resource clip
shares a node-animation name. Resource and node actions must be selected by clip
identity rather than assuming the first same-name native clip is interchangeable.

Late conflicts fail the current resource transaction. Owned materials are
disposed once, borrowed materials and previously exposed scenes stay usable,
and a corrected retry is independent. The ordinary `load()` callback/manager
contract remains intact: observer errors do not replace the original failure.
This is not an application-state transaction or a pre-I/O rejection guarantee.

## Qualification

Seven CPU regressions cover sixteen scene-first combinations, original DOM
ownership, first settings/targets, scene track appending, sibling/host/child/
container placement, empty/prototype names, zero-key reset, native skeletal
clips, `load()` observer identity and disabled-state retry. Sixteen paired
rejection/retries include fourteen late state conflicts with exact-once owned
material cleanup and two earlier DotScene repeated-container structure errors
without allocation; that distinct DotScene contract is preserved.

WebGL adds 32 configurations across projections, lighting, dialects, strict
policies and sibling/child placement. 192 imported frames and 192 independent
native controls check initial/midpoint poses, rendering retained after a failed
load, renamed recovery and clamped endpoints. Pixels and draw counts use native
geometry/cameras and fixed source-time positions, not imported action clocks.

## Remaining boundaries

This resolves the recorded scene/model library order gap for the qualified
grammar. It does not establish complete scene object/resource creation order,
all-version naming/other loading options, callback-driven changes or controller clone/
JSON restoration. The [initial-state follow-up](NODE-INITIAL-STATE.md) now
qualifies scene/model identity selection, host reuse and non-eager evaluation.
Event dispatch,
fades/warps and adapter/application mutations also remain outside rollback.
