# XML object names and typed references

This is a qualified scene-name/binding batch, not a complete OgreMax version
specification. Its primary evidence is the published 2008
[OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx):
`GetNewObjectName`, `GetRenderTextureObjects`, `FinishLoadingRenderTextures` and
the render-target visibility callbacks. The historical reader is not a canonical
2.6.1 grammar. Portions of this work provided by OgreMax (www.ogremax.com).

## Construction and lookup

For an OgreMax scene movable attached to a named source node, omitted or empty
`name` uses that node's name. This applies to logical entity holders, lights,
cameras, planes, billboard sets and particle holders. Scene movable names share
a namespace across these categories; duplicate effective names reject with
`E_FORMAT` in strict and permissive modes. Nodes have a separate namespace, so
a node and its camera or plane may legally share a name. Resource submesh labels
do not become movable names. No source DOM is rewritten.

Scene construction checks are supplemented by late assembled namespace checks
after model dependencies; see [MODEL-NAMES.md](MODEL-NAMES.md).
Duplicate checks do not precede every resource request.
Failed parses dispose independently owned resources, preserve borrowed materials
and permit a corrected retry. This is not whole-document atomicity. Model and
DotScene constructors keep their existing naming; anonymous/generated parent
names are not invented by this helper. Anonymous DotScene particle-holder labels
remain a bridge extension; models now use their exact parameter names.

```js
import { getOgreObjectByName } from './OgreMaxLoader.js';
const owner = getOgreObjectByName(scene, 'mirror', 'node');
const plane = getOgreObjectByName(scene, 'mirror'); // default: movable
const camera = getOgreObjectByName(scene, 'view', 'camera');
```

Names and categories are case-sensitive. Categories are `node`, `movable`,
`camera` and `visibility` (node preferred, otherwise movable). Missing names,
ambiguous matches and invalid arguments reject rather than choosing the first
Three.js descendant. Typed source entries beat same-labelled untagged adapter
descendants. Untagged native graphs retain unique-name compatibility. RTT camera
bindings require a single perspective or orthographic view. Name lookup and
assembled duplicate checks ignore generated draw passes and shadow receiver
overlays, which share their owners' source metadata. Mesh resources, opaque
holders and prototype-shaped tags do not establish source namespace entries.

Look/track bindings select nodes, RTT cameras select cameras, and 2D reflection
references select movables. Starting with declared OgreMax 2.6.3, cube and
hidden/exclusive target bindings prefer source entities and resolve to their
attachment nodes. The earlier node-first path is also the fallback where an
entity name has no match. Unresolved target names raise an error.
[RTT binding contract](RENDER-TEXTURES.md)

## Render visibility and ownership

A scene model's implicit owner separates adopted model-root movables from
the host's local movables. The default flat graph shares a transform.
[OgreMax mode](MODEL-NAMES.md#scene-model-transform-ownership) uses an anonymous child.
[Details and capture order](RENDER-TEXTURES.md#model-visibility-during-capture)

The [source visibility policies](RENDER-TEXTURES.md#source-visibility-policies)
select either the 2008 node namespace or the 2011 entity namespace. Both
use direct attachment setters before and after each target update.

In default scoped mode, hiding an RTT reference hides only the logical movables directly attached to its
source owner node, not child nodes. A 2D movable-plane reference uses its parent;
a cube node reference uses itself. In the late reader path, hidden/exclusive
lists affect the owner's direct movables. The earlier list policy changes the
node's visibility and therefore applies through all descendants. Exclusive
objects are hidden for ordinary rendering. Each frame restores the temporary
visibility changes it applies when drawing a target. Untagged standalone
native references can be hidden individually.

Native clone and JSON/ObjectLoader reconstruction retain XML role metadata.
Typed lookup returns the reconstructed graph's objects, not original pointers.
This does **not** rehydrate tracking, animation or RTT controllers.

## Qualification and remaining boundaries

Six CPU regressions include 192 constructor configurations (both readers,
dialects, strict modes, sync/async entry points and six movable families), empty
names, legal cross-namespace collisions, forbidden cross-category duplicates,
owned cleanup/borrowed retry, prototype/resource labels, actual cube node binding,
reference-peer scope and independent clone/JSON lookup.

The WebGL suite includes 16 configurations and 32 imported frames plus 32
independent native controls. Hidden-node cases prove descendant culling;
reflection-reference cases prove direct-peer hiding without child-node culling.
Pixels and draw counts also prove ordinary-frame restoration in both projections,
strict modes and dialects.

The follow-up [model namespace batch](MODEL-NAMES.md) corrects transitive baseName,
empty parameter names, model first-animation creation and late assembled node/
movable collisions. [Library interleaving](ANIMATION-LIBRARY.md) now has separate
qualification; [initial states](NODE-INITIAL-STATE.md) have a qualified follow-up.
Special factory namespace
differences, all-version grammar, application contracts, spatial factories and
general controller clone/JSON restoration remain release gates.

## Detached cube cameras

Use `getOgreObjectByName(scene, 'view_CubeFaceCamera4', 'camera')` to read
the last evaluated source view on a live scene. These runtime cameras stay
outside the graph, default view selection and ordinary movable namespace.
The binding ends at render texture disposal and does not transfer to clones
or JSON reconstructions. An explicit camera with the same name makes lookup
ambiguous. A node may legally use that name.
[Ordering, fallback and face axes](RENDER-TEXTURES.md#named-cube-cameras-and-application-views)
