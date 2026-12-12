# OgreMax hardware-buffer policies

`entity` and `plane` accept case-sensitive `vertexBuffer` and `indexBuffer`
children (distinct from mesh XML's lowercase `vertexbuffer` streams).
The published [OgreMaxScene reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
and [OgreMaxModel reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
invoke `OgreMaxUtilities::LoadBufferUsage` for every occurrence in XML order.
The [utility reader](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx)
resets omitted or empty `usage` to `staticwriteonly` and `useShadow` to `true`
on each invocation. Vertex and index policies are independent; the final block
of each family wins. Earlier malformed blocks still fail validation.

The five case-insensitive values map to Three.js update hints:

| XML `usage` | Native attribute/index hint |
| --- | --- |
| `static` | `StaticDrawUsage` |
| `dynamic` | `DynamicDrawUsage` |
| `writeonly` | `StaticDrawUsage` |
| `staticwriteonly` | `StaticDrawUsage` |
| `dynamicwriteonly` | `DynamicDrawUsage` |

`writeonly` alone does not specify an update-frequency guarantee. The source
policy and CPU shadow-copy flag remain in `geometry.userData.ogreBufferUsage`.
Three.js keeps its typed arrays; the flag does not allocate a duplicate shadow
buffer or make native WebGL readback restrictions identical to OGRE.
Applications retain Three.js's normal `needsUpdate` protocol for subsequent
array edits. Policies are installed before the first upload; runtime changes
to an uploaded attribute's usage are not introduced by this XML feature.

Vertex policy applies to ordinary and morph attributes; index policy applies
when an index exists. Independently loaded mesh instances retain independently
owned geometry/policies. Empty families have no explicit override.
The `dotscene` mode preserves this project's first-child compatibility extension;
these uppercase policy elements are not defined in the pinned DotScene DTD.

## Qualification and boundaries

`buffer-usage.test.js` checks five values, case handling, source reset/default
rules, independent repeated families, unknown fields, malformed earlier/later
blocks, sparse geometry, morph attributes and scene/model entity/plane ownership.
`test/browser.mjs` observes real GL `bufferData(..., DYNAMIC_DRAW)` allocations
for both vertex and index buffers after repeated static-to-dynamic XML setters.
Subsequent GL `bufferSubData` calls and four red/black pixels prove a moved plane
and a changed index list are reflected after initial upload. Native GL methods
are restored after this isolated observation.

These checks qualify ordinary plane vertex/index updates, not performance,
all usage/device combinations, GPU morph/skin updates, LOD, batched surfaces,
OGRE CPU shadow-copy allocation or write/readback access restrictions.
They do not waive the full-format release gates.
