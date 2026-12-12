# Scene, node and target description stage

The [consolidated XML pass](XML-COVERAGE.md#grouped-corrections-in-this-pass)
shares recognized source ownership across preflights, dependency discovery and
attachment selection. Unknown/inactive descendants cannot trigger I/O;
synchronous models use the same attachment slots as async assembly. Private
model-resource identity prevents user-data type certification. Empty CDATA
property keys/strings remain valid; empty numeric/boolean values still reject.

## Node and model visibility

[OgreMaxUtilities::SetNodeVisibility](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp)
selects the cascade argument of
[OGRE SceneNode::setVisible](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSceneNode.cpp#L533).
The loader applies each node's setter after its child nodes.

| XML node visibility | Effect at assembly |
| --- | --- |
| omitted, empty, default, true, false | Preserve current movable values |
| visible, hidden | Show or hide direct movables |
| treevisible, treehidden | Also update descendant XML nodes and their movables |

The [scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1964)
creates a child for a referenced model. By default Three.js retains its flattened
graph and records that boundary privately. A local host setter skips model
content, whereas a tree setter includes it. Inside a model,
[CreateInstance](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxModel.cpp)
reuses the same node for a nested model. Here a local setter also applies to
the nested model's direct movables. No extra transform or animation target
is inserted for a nested reference. For independent scene instance motion,
select [modelRootMode](MODEL-NAMES.md#scene-model-transform-ownership).

With a [source RTT policy](RENDER-TEXTURES.md#source-visibility-policies),
a tree setter visits descendant nodes and changes their attached movables
while leaving the Three.js groups traversable. This permits later exclusive
lists to show an individual child under a source `treehidden` parent.

Entity and billboard-set holders own the XML `visible` switch. Set
`holder.visible = true` to restore one after loading. The child drawables
retain their independent visibility. Cascades stop at movable boundaries,
preserving the flags of adapter-owned children, bone attachments, render
passes and LOD levels. A hidden Three.js ancestor still suppresses its
whole branch during native rendering. For shared instance batches, call
`root.userData.updateOgre()` after edits when inspecting draw counts outside
a frame. Static merges remain baked.

Temporary development checks on 2026-12-12 verified 896 source and drawable
states in the two dialects under strict and permissive parsing, plus 112
checks on bone attachments and static or instanced groups. Chromium and
Firefox each verified 740 pixels over 148 main and texture frames and 216
cube-face visibility scopes. Both reported zero GL errors.
[Render texture visibility](RENDER-TEXTURES.md#model-visibility-during-capture)

Fog material variants join the resource transaction before target resolution.
A missing target releases each clone once, as does disposal after successful
loading. Twelve temporary checks cover both loading paths, all three fog
modes and both outcomes, including repeated disposal.

## Exact integer values and detached metadata

The XML integer decoder verifies the decimal digits and exponent as well as
the JavaScript safe-integer range. Exact values such as `30e-1` remain valid.
A fractional source such as `1e-500` or `1.000000000000000001` rejects even
when JavaScript rounds it to zero or one. This applies to indices, counts,
flags, render-target dimensions, signed terrain coordinates and tuning,
typed properties and integer fields in editor libraries. Floating-point
fields retain their own conversion rules.

Metadata copying walks child elements iteratively and keeps direct text,
CDATA and ordered child records. Node development checks compared 52,974
decimal tokens against an independent BigInt calculation and 12 extension
cases at depths 100, 4,000 and 8,000 using synchronous and asynchronous
loading. Runtime DOM parsing and native Three.js scene traversal have their
own limits. These cases measure opaque extension metadata only.

## Source transform vectors and present-scale defaults (development, 2026-10-07)

The published [OgreMaxUtilities LoadXYZ](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
sets each omitted XYZ component to zero. The
[scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
uses it for nodes/root containers and node-key translation/scale; the
[model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
uses the same whole-vector replacement. An absent scale family retains constructor
identity, but a present `<scale x="2"/>` means `(2,0,0)`, not `(2,1,1)`.
The latter incorrect result was reproduced for ordinary and node-key conversion
before this change. An empty setter means zero scale; zero is not rejected merely
because it makes geometry degenerate. Explicit `factor` fallback remains a local
compatibility extension, not a historical reader field.

Shared `transformVector`/`transformScale` now decode default source Float32 XYZ,
retain signed zero/underflow and reject finite-double/Float32 overflow. They do
not rewrite caller DOM. The transform helper plans all chosen TRS on local CPU
values before publishing to its destination, preserving its previous TRS on
numeric/rotation failure, including invalid overwritten OgreMax setters. This
does not roll back arbitrary application destination property-setter effects.
Rotations retain the existing normalization/double-arithmetic bridge policy;
this is not bit-identical source arithmetic for every TRS composition.

Node/root/model/entity/manager/attachment and compatible movable consumers share
the decoder. Repeated nodes containers use it too. Light/particle preflight uses
the same vector/scale policy before resource effects. DotScene ordinary transforms
retain their prior first-family/double-XYZ/default-one policy. Skeleton transforms
explicitly retain their distinct serializer's component default one and factor
precedence. DotScene node-animation compatibility remains OgreMax-style
radian/order/last-setter keys with prior scale default one, not a newly invented
DotScene native animation reader. Node-key XYZ now uses the shared Float32 path;
the ultimate native track arrays were already Float32. Model retained key families
remain intact, while a supplied partial scale replaces the whole retained vector.

74 transient CPU checks cover absent/empty/partial/repeated/factor scales, public
sync/async scene/model roots, node-key and retained model vectors, Float32/signed
zero/underflow, DotScene/skeleton isolation, unchanged destination on malformed
input, repeated root containers and E_RANGE before archive effects for six XML
owner families in strict/permissive modes. 288 exact nonempty Chromium/native
RGBA comparisons pass with GL0:256 scene/model static/animated scale frames over
both projections and loaded/first-update/advance/disposed phases, plus32 large-
coordinate cancellation frames. The latter combines parent16777217 and
child-16777216: source Float32 input puts the object at zero, whereas double
parsing incorrectly puts it at one. A separate blue backdrop makes both correct
collapsed geometry and incorrect visible geometry observable. The prior192
regional LOD frames also replay unchanged.

Full existing suite remains691/707 (16 unresolved failures, no oracle changes).
An intermediate change mistakenly applied ordinary DotScene rotation selection
to its node-animation extension, bypassing an established malformed-order guard;
the compatibility policy was restored before this final replay. New formal tests,
coverage, arbitrary singular/material/controller combinations, all source numeric
operations and versioned whole-format qualification remain open.

Public scene/model parsing decodes recognized root/container/node structure
before render targets, archive adapters, material requests or mesh dependencies.
This is a CPU input stage, not whole-document or runtime transactional loading.
Resource-dependent graph resolution still happens later and still rolls back
allocated owned resources on failure.

## Source and dialect rules

The published [OgreMax scene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [model reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
are behavioral evidence, not a versioned 2.6.1 specification. The pinned
[DotScene DTD](reference/dotscene.dtd) and
[OGRE SceneManager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp)
provide separate schema and explicit node-name collision evidence.

- OgreMax repeated `nodes` containers and TRS setters fold in XML order;
  omitted families retain their preceding value. DotScene permits one container
  and retains first-child numeric selection. All recognized setter spellings
  validate even when that dialect ignores their numeric values.
- Axis selection accepts X/Y/Z case-insensitively. Units are finite and
  nonnegative; zero means unspecified and optional conversion uses neutral one.
  With conversion enabled, its reciprocal must remain finite and positive after
  Float32 conversion. This is a local portability guard, not a source-format
  restriction. With conversion disabled, units are descriptive metadata.
- Node visibility remains an attached-movable/tree rule, not `Group.visible`.
  `isTarget` is typed metadata without invented targeting effects. Explicit
  `modelInstance` requires a nonempty model reference.
- Nonempty explicit node names must be unique in the recognized source graph,
  case-sensitively. Empty/omitted names do not collide in that check. Loaded model
  names, generated names, cross-resource retargeting and all object-family
  namespaces are not qualified by this source-node check.
- Root/node application data, flag containers/entries, transforms and target
  fields validate before effects. Query and visibility aliases remain independent
  maps and support unsigned bit 31. Strict typos reject; permissive typos diagnose
  once and preserve the source. Synthetic model metadata exemption uses private
  object identity, never a user-provided XML marker.
- OgreMax empty `lookTarget/@relativeTo` retains the source parent default;
  DotScene retains its existing empty-space rejection. Spaces otherwise remain
  case-sensitive. Track targets do not read a relative-space setter.
- OgreMax target vectors fold in XML order; DotScene selects first children.
  Node local direction requires finite nonzero squared length. Cameras validate
  selected direction components but ignore that direction for aiming, including
  zero direction. Target syntax validates now; target existence and world-space
  orientation require the populated graph. Explicit look position takes precedence
  over name. Standalone camera grammar helpers retain deferred missing-input
  behavior; active scene/model camera preflight always requires binding input.

The recognized traversal is scene → nodes → node/modelInstance recursively.
Opaque, prototype-shaped, application-data, bone and manager subtrees do not
become ordinary scene nodes. Newly populated nodes use the same decoder; directly
populated target contents retain shared final-stage decoding. CPU holders/vectors
are owned per call and the caller DOM is unchanged.

## Qualification and limits

Six structural CPU regressions qualify 896 malformed sync/async rejections and
448 corrected retries, twenty spelling paths across both dialects and public
readers, units/flags/name boundaries, owned values, model identity, deferred
population, live tracking and graph-dependent cleanup. The existing camera
preflight matrix now also exercises both formerly deferred DotScene target-vector
families: 704 rejections and 352 retries, with unchanged resource/ownership oracles.

The WebGL structural recipe has 32 reader/projection/mode/dialect/error
configurations, 160 imported frames and 96 independent native controls. It checks
scene unit conversion versus unchanged model units, repeated OgreMax containers,
node visibility, empty source space, camera direction ignored as specified,
moving-target centre-pixel absence, restoration after rejection and corrected
borrowed-material reuse. Imported pixel and draw-count oracles remain independent
of native-control assertions. A 5×5 target provides a reliable centre sample.
An initial new-fixture oracle expected zero draws in every sideways view. Native
controls and conservative sphere/near-volume intersection distinguish the real
cases: perspective and unconverted model views cull, while converted scene
orthographic views keep one draw without a centre fragment. Scene conversion
puts the eye at z=2.5 and sphere radius sqrt(2), inside orthographic half-width
2 plus radius; the model eye at z=5 with radius sqrt(8) lies outside that sum.
Both imported and native draw counts are asserted separately; black
pixels alone do not prove culling. No prior rendering oracle is weakened.

This does not close scene-manager/octree/portal semantics, versioned complete
grammar, all XML/resource combinations, global node-name collisions across loaded
models, arbitrary DOM mutation between callbacks, all Float32 TRS/world limits,
controller lifecycle, clone/JSON rebinding or broader device/render parity.
See [release gates](V2-RELEASE-GATES.md); the package remains private alpha.
