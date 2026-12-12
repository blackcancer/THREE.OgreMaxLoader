# Entity descriptions and deferred mesh creation

## Versioned subentity materials

`entity/@materialFile` names a material in the library. The published model
reader and the OgreMax 2.6.3 Viewer pass its value to the entity's material
setter. For ordinary entities using the 2.4.4+ policy, sparse slots and empty
`materialName` preserve the current mesh or entity material. A queue-only
subentity override can therefore retain its material. Manual LODs keep their
own mesh materials unless their own selected override supplies a name.
[Model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
[Versioned render flags](FLAGS.md#versioned-movable-masks)

## Entity skeleton blend policy (later-reader integration)

The recovered 2010 [scene](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
and [model](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxModel.cpp)
read `entity/@skeletonAnimationBlendMode` and set the created main
SkeletonInstance's mode. This is now implemented in ordinary scene/model and
selected nested-attachment entities. Values are case-insensitive `average` or
`cumulative`; empty/omitted OgreMax values select average, without trimming.
Invalid values reject during CPU preflight, before dependencies, even on an
entity whose eventual mesh has no skeleton. Temporary manager entities do not
read this ordinary movable field. DotScene omission preserves resource blendmode;
an explicit attribute enables this extension. Standalone mesh/skeleton loading
still preserves skeleton XML blendmode.

The policy changes the entity's private source pose planner, not its XML resource,
clips, rest poses or other entities using the same file. Generated LODs share the
main instance. Independently loaded manual LODs keep their own skeleton policy,
while matching action states synchronize as before. The source helper and
`OgreMeshAnimationMixer` both consume the policy; plain `THREE.AnimationMixer`
still uses native Three.js blending, not source ordered cumulative composition.
`userData.ogreSkeletonBlendMode` on the entity holder/original resource is
informational: editing/copying it cannot change the private planner or confer
original-resource mixer ownership. Native clones do not acquire executable
source controller ownership. See [source mixing](SKELETON-BLENDING.md).

Entity/manual-LOD mesh references and mesh/animation skeleton references now
require privately recorded XML-family identities. Scene/model metadata, copied
markers or a wrong-family file cannot masquerade as a mesh/skeleton; rejection
is E_FORMAT before graph attachment, skin binding or linked-track adoption.
Empty valid mesh roots and valid original LOD wrappers remain accepted.

Integrated development evidence (2026-10-07, formal tests deferred): 555 checks
across 68 successful public parses combine this policy with external records and cylindrical/
capsule descriptors, strict/permissive and both dialect/coordinate policies,
nested models, concurrent imports, independent unload, malformed inputs and
source/Ogre-mixer evaluation. Twenty-four wrong-family dependencies reject,
including metadata spoofing; all corrected retries succeed. Real Chromium adds 1,920 exact native-control
comparisons (1,776 nonempty), five weight/rest/recovery states, main/generated/
manual levels, both projections and all public policies; GL0, 6,416 pose/frame
checks, no browser errors. Manual cumulative poses remain independent of a main
average override. A transient recipe initially placed the intended intermediate
camera below the unchanged world-unit LOD threshold; moving that camera to
distance 12 exercises the actual generated level without changing code/oracles.
These are scoped development recipes, not formal coverage or a complete V2 PASS.

The [generic query bridge](SCENE-QUERIES.md) now treats an XML entity as one
movable rather than separate submeshes. Imported static base Mesh bounds include
unused shared vertices; attachment boxes enlarge its AABB but not its Mesh radius.
Independent attachment results, bone motion, source-radius retention, masks,
clone/serialized JSON and removal have CPU assertions. Skeleton-box overrides,
batch-region/spatial-manager and wider lifecycle policies remain unqualified.

The published [OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
parse entity descriptions before creating their meshes. Ordinary entity holders
now use the same `validateEntityDescription()` path as replaced model descriptions.
It validates direct field names, visible/shadow booleans, query/visibility masks,
queue/priority/distance, local transform compatibility fields, buffer policies
and repeated subentity override vectors, plus shared application data. Public
scene loading now runs this shared CPU decoder for the recognized entity family
before targets, archives, material scripts or mesh dependencies, not merely before
each individual mesh. Sync models use the same scene population preflight;
async models first validate/select replaced attachment descriptions.

Unknown names produce a complete permissive diagnostic or strict
`E_UNSUPPORTED`. Invalid values fail under either policy. Missing mesh strings
remain valid descriptions for replaced model objects; actual creation still
requires a nonempty mesh reference. The parser returns buffer policies and sparse
override slots, which are reused during async mesh creation rather than parsed
again. This avoids duplicate structural diagnostics and preserves the source
resize/growth/shrink and indexed overwrite rules of repeated subentity blocks.

Entity-local TRS, the `material` alias and queue priority are compatibility fields
beyond the historical OgreMax entity description. DotScene rotations keep their
own degree/first-child behavior, including ignoring OgreMax's Euler order field.
DotScene `static` and `instanced` are named manager references, not booleans;
the pinned [DTD](reference/dotscene.dtd) declares both as CDATA.

Explicit static/instanced manager members retain their separate reduced reader
semantics. They do not acquire ordinary entity visibility/shadow/distance/buffer
behavior through this validation path. Existing manager tests qualify ignored
ordinary fields, temporary mesh/TRS/subentity material handling and render flags.

## Qualification and boundaries

Two added public-loader tests cover ten malformed descriptions in both scene and
model roots, synchronous parse failures, no mesh request before rejection,
exact-once permissive diagnostics and a source-derived DotScene rotation.
Existing sparse/repeated override, independent buffer-policy, nested attachment,
manager, render-flag and WebGL suites remain required and unchanged.

## Entity-family staging and ownership

`validateEntities()` returns an identity-keyed WeakMap of owned buffer policies
and sparse override slots. Population reuses the decoded policies, while it
decodes fresh application data onto the actual holder; mutable holder data is
never shared with a preflight CPU holder. Checked definitions emit diagnostics
once, including nested data grammar. Newly deferred definitions still validate
under the original strict policy. A caller changing the DOM during callbacks
is not a supported cache-consistency contract.

Traversal follows scene/nodes/node/modelInstance owners and ordinary entities
inside the final selected boneAttachments block. Earlier container field names
still validate, but their ignored payloads do not create dependencies/setters.
Opaque/prototype-named subtrees do not acquire entity effects. Bone references
are resolved only after actual mesh/skeleton loading. Both public parse paths validate
selected attachment transforms during entity preflight. Each scene movable
uses the position, rotation and scale set before it. Trailing and overwritten
OgreMax setters still validate. Models use the final transform for the selected
slot. DotScene reads the first setter of each family.

The loader retains references to the original movable elements in the private
document and copies each pose into an independent anchor during bone binding.
Nested entities, lights, cameras, planes, billboards and particles therefore
reuse their checked descriptions. Unrelated clones receive fresh validation.
The loader leaves caller XML and serialized metadata untouched.

Selected explicit static/instanced manager entities use the reduced decoder:
TRS, sparse subentity overrides and existing application-data extensions validate
before dependencies. Ordinary flags/buffer/attachment payloads remain ignored,
as in their distinct existing creation path. Only the last manager collection
and last entities block contribute members. No normal-entity flag semantics are
imposed on temporary members. Static/instanced named references remain strings,
not booleans. Geometry ownership and subsequent source/default material behavior
are unchanged.

## Qualification and remaining boundaries

Seven CPU regressions cover 704 malformed sync/async rejections and 352 corrected
retries across 22 numeric/data families, both policies/modes/dialects/readers;
valid RTT allocation is suppressed, archives/material/mesh requests stay absent,
caller DOM and borrowed resources stay unchanged. Ten nested spelling paths
have exact-once/strict assertions. Other assertions cover CPU/no-resolver work,
prototype/opaque owners, ignored/selected blocks, source mask defaults, sparse
vector resets, buffer dialect selection, nested/replaced descriptions, temporary
members, deferred recovery and actual skinned attachment snapshot provenance.
144 WebGL pixels/frames over 48 configurations qualify masks/overrides/data
failure, retained red rendering and corrected green borrowed-material reuse,
with one native draw and the dynamic buffer hint retained.

This closes the entity-description input stage, not whole-file atomicity or full
format qualification. Manager structure/dimensions, node/animation/particle/terrain
inputs, resource-dependent bone/material/mesh failures, combined world/GPU numeric
limits, arbitrary callbacks, clone/JSON controllers and historical versioned
grammar still have separate release gates. Existing CPU/WebGL assertions remain
required; see V2-RELEASE-GATES.md.
