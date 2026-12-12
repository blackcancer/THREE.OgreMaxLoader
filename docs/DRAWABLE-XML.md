# Drawable XML preflight

Plane and billboard definitions now share CPU-only decoders between public
preflight and actual construction. Source field/setter behavior follows the
[published Scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [Model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx);
this local early-error workflow is a safety extension, not an upstream loading
order claim or complete/versioned format qualification.

`readPlaneValues` supplies dimensions, UV/stream settings, selected raw/unit
normal, up/right basis, raw-distance translation, default-fallback marker and
buffer policies. `readBillboardValues` supplies a detached CPU transform/data
group and owned quad records: dimensions, direction/position, rotation, rectangle
and source colour/alpha setters. Neither decoder creates geometry/materials,
consults caller resource resolvers or initializes GPU state. Material-dependent
opacity/program behavior still validates after resource resolution.

Development follow-up 2026-10-07: billboard source vectors now decode Float32,
including overwritten setters. Raw direction/up magnitudes and selective source
axis normalization reach ordinary/vertical/reflected RTT geometry; source vertex
spin is about the negative quad normal. Preflight rejects overflowing vectors
and fixed source offsets before resources. See
[billboard source frames](BILLBOARDS.md#source-axes-camera-frames-and-vertex-spin-development-2026-10-07)
for independent CPU/GPU evidence and the unchanged, still-failing formal oracles.

`validateDrawables` walks only recognized owner edges: scene/nodes/node/
modelInstance and ordinary entity/boneAttachments/boneAttachment. Unknown trees,
root-level inactive drawables/nodes/entities and ignored batch-member attachments
do not acquire effects. Its edge dictionary has no Object prototype. Async model
attachment replacement retains its preceding selection/validation workflow.
Plane combined corner checks preserve native base/rotation Float32 staging
before translation and reject overflow before external resource work. These
corner checks are not proof of exhaustive arbitrary-segment/precision equivalence.

Public sync scenes and async scene/model builders run preflight before RTT target
construction, archive mounts and material/dependency discovery. Direct scene
conversion also runs it; deferred uncached attachment definitions still validate
normally when populated. Checked identities use a read-through resource context
with a separate construction diagnostic collector, avoiding duplicate warnings
without disabling strict checks or losing resource prototype methods. The isolated
collector applies only to XML; resource resolution retains its original context
and late diagnostics, qualified by a separate assertion. Caller DOM
is never mutated. Mutation across resource callbacks is not a supported consistency
contract; borrowed material changes remain visible through normal resolution.

Five CPU regressions qualify no-allocation/resolver effects, owned values, 33
malformed-input families across policies/modes/dialects/readers (1056 rejected
sync/async operations and 528 corrected retries), caller DOM immutability,
borrowed resources, exactly-once diagnostics, strict checks, inactive/opaque/
prototype-named owners, deferred validation and resource-dependent opacity.
Prior late-error rollback tests now assert earlier no-allocation rejection; actual
missing-material/opacity failure cleanup remains tested. 48 new WebGL pixels/
frames retain two receiver draws before rejection, after rejection and after
corrected green-material reuse across both readers/projections/modes. All older
rendering matrices remain active.

This does not close full XML inventory, other families' pre-I/O guarantees,
material/resource-dependent conversion errors, all GPU numerical limits,
arbitrary shaders/devices or controller/clone/RTT lifecycles. See the separate
[plane contract](PLANES.md), [billboard contract](BILLBOARDS.md) and
[release gates](V2-RELEASE-GATES.md).
