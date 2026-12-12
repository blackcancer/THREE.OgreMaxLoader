# Node animation initial states

This batch distinguishes loaded/live TRS from the initial TRS used by XML node
animations. Primary evidence is the published 2008
[OgreMaxScene](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
`LoadNode`, [OgreMaxModel](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
`CreateInstance`, and [OgreMaxUtilities](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
`SetIdentityInitialState`, together with the pinned
[DotScene reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp).
Portions of this work provided by OgreMax (www.ogremax.com).

## Source selection

| Owner rule | Animation initial state |
| --- | --- |
| OgreMax scene node with an `animations` block, including an empty block | Identity: position zero, quaternion identity, scale one. |
| OgreMax model node with a nonempty final selected animation vector, even if tracks are ignored by first-name creation | Identity. |
| OgreMax owner without the corresponding animation selection | Its final declared local TRS, before deferred target finalization. |
| DotScene source nodes | Successfully loaded/aimed local TRS, recorded once; delayed manual install/rebind does not recapture edits. |
| Native graph without a source snapshot | Current local TRS at first successful controller installation, retained across reinstall. |

The [loading/lifecycle follow-up](ANIMATION-POLICY.md) qualifies library-only
loading, delayed installation and pose-preserving disposal/reinstall.

The OgreMax utility saves live TRS, records identity as the initial state, then
restores live TRS. It does not immediately move a disabled node to identity.
Scene containers and model vectors differ: a repeated model empty block clears
the vector and no longer selects identity, while an empty scene block still does.
Growth from an empty model vector selects identity again when declarations exist.

With [modelRootMode set to ogremax](MODEL-NAMES.md#scene-model-transform-ownership),
a scene reference binds the model root to its own identity child. The host
keeps its independent initial state. The following reuse rules apply to
flat scene references and nested references inside models.

Reused model roots take the host's final initial-state rule. A scene instance
without its own animation block retains its declared host TRS, even when the
referenced model animates that root. An empty host scene block selects identity.
A nested model owner with a nonempty declaration vector selects identity even
when its same-name track was suppressed by the referenced model's earlier track.
Temporary template-root states are not transplanted over host states.

## Load and update phases

Private snapshots precede OgreMax look/track finalization. A one-shot look may
change the loaded orientation without changing its already recorded initial
orientation. Active animations reset from that source state; dynamic tracking
then runs after pose evaluation, as before.

Controller installation no longer evaluates key zero or advances a native
mixer. `parse`, `parseAsync` and `load` return the live source pose. Evaluate the
first animation frame explicitly, including zero time when desired:

```js
const scene = await loader.load('level.scene');
scene.userData.updateOgre(0);
renderer.render(scene, camera);
```

Enabled/scheduled actions use the initial state, including paused or zero-weight
actions. Disabled/unscheduled actions preserve manual edits. Pose/clock/target
rollback restores the pre-update current pose on invalid weights or later target
failure; a corrected update still starts from the immutable source state.
Disposing the controller stops its subsequent resets. Native action methods
retain their existing Three.js side effects; this is not universal OGRE API parity.

Every initial pose returned to an evaluator owns cloned components. Mutating a
returned pose, a live target or another instance cannot mutate the stored state.
Native clone/JSON does not reconstruct private state or runtime controllers.

## Qualification and corrected legacy evidence

Seven CPU regressions cover 32 reader/dialect/strict/sync-async/enabled combinations,
declared translation/rotation/scale versus identity, disabled loaded poses,
scene empty blocks/model vector reset and growth, ignored same-name declarations,
host reuse, one-shot looks, complete TRS/matrix/clock rollback, copied state
ownership, zero-weight/paused/disabled/stopped/disposed behavior and public load.

WebGL adds 64 configurations across readers, dialects, projections, lighting,
strict policy and initial enable flags. Seven states yield 448 imported frames
and 448 independent native controls, each sampling centre and edge pixels.
The edge separates source rotation/scale from an incorrectly retained XML pose;
controls use fixed source TRS, not imported transforms or clocks.

Earlier tests incorrectly treated the declared OgreMax TRS as animation rest
state. Source-backed expected values are corrected in interpolation,
scene-empty-animation, shared-animation, batches and model-namespace tests.
All weighting, duration/key-order, disabled edit, matrix, independence, error,
rollback and recovery assertions remain. Browser preflight/blending cameras now
observe their hand-derived source positions; first animated-frame fixtures call
`updateOgre(0)` explicitly. The multipass instance fixture checks every instance
matrix's source position and corrects the now-empty centre pixel while retaining
static/multipass draw assertions. No tests or coverage files are excluded.

Full source callback/object creation order, other state-loading options,
arbitrary native action/event/fade/warp interactions, adapters, controller clone/
JSON restoration and versioned format completeness remain release gates.
