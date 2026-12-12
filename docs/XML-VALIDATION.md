# Offline XML structure checks

Use `inspectOgreXML` to locate source mistakes before loading a scene or
fetching dependencies. It accepts a string or an XMLDocument. A scene passed
to this function is always checked as DotScene.

```js
import { OgreMaxLoader, inspectOgreXML } from './OgreMaxLoader.js';

const issues = inspectOgreXML('<scene><nodes/><nodes/></scene>');
// issues[0].reason === 'unexpected-child'
// issues[0].path === '/scene/nodes[2]'

const loader = new OgreMaxLoader();
loader.sceneDialect = 'dotscene';
loader.xmlValidation = 'warn';
const scene = await loader.load('room.scene');
const findings = loader.diagnostics.filter(item => item.code === 'E_SCHEMA');
```

| xmlValidation | Effect |
| --- | --- |
| `off` | Default. Use the existing reader and its normal strictness policy. |
| `warn` | Append structural findings and continue with the normal reader. Other errors can still stop loading. |
| `error` | Throw on the first discrepancy. Read the finding from `error.meta`. |

The loader checks the complete document before applying load options and
before requesting that document's dependencies. Each linked mesh, skeleton
and animation library receives its own check when read. A finding contains
`code`, `reason`, a one-based sibling `path`, and where applicable `expected`
and `url`. The standalone inspector receives no URL. An unexpected child
does not advance the parent's expected sequence. Inspection continues into
declared children to report independent errors. Unknown subtrees are skipped.
A malformed document still raises `E_XML`. Standalone inspection rejects
unknown document families with `E_UNSUPPORTED`.

## Historical meshes

Use `inspectOgreXML(xml, 'ogre1.7')` or set `loader.meshSchema = 'ogre1.7'`
before loading an export with submesh texture aliases. The loader snapshots
the selection for linked meshes. The [1.7.4 grammar](reference/ogremeshxml-1.7.4.dtd)
contains 39 declarations. It includes `textures` and `texture`, omits
`baseinfo` and limits the operation enumeration to triangle topologies.
For example, an empty `textures` block or a block after `faces` violates
this DTD. The default `current` table continues to report both elements
as unknown. The reader accepts legacy aliases with validation switched off.
Neither selection changes skeleton or scene validation.

## Reference boundaries

The compiled tables cover the 38 [mesh declarations](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogremeshxml.dtd),
20 [skeleton declarations](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogreskeletonxml.dtd)
and 42 [DotScene declarations](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/misc/dotscene.dtd).
Checks include order, cardinality, empty content, required and fixed attributes,
enumerations, XML ID spelling and document-wide ID uniqueness. The inspector
leaves the DOM unchanged. The loader retains its semantic checks for numeric
ranges, references, topology and runtime support. XML-supplied DTDs and entity
declarations remain prohibited.

OgreMax scenes and models, companion files and application extensions have
their own reader rules. The DotScene DTD references an undeclared
`translation` in keyframes and declares `terrainGroup` outside the scene
content model. The mesh DTD requires `meshname` on generated levels. These
are real discrepancies between declarations and readers. Use warning mode
when importing documents that rely on reader extensions.

## Regeneration and evidence

On 2026-12-12 the legacy mesh table matched libxml2 for all 11,111 ordered
combinations of zero through four children drawn from ten valid and malformed
submesh fragments. Both accepted 12 documents and rejected 11,099.

Run `python3 scripts/compile-xml-grammar.py` with lxml installed to regenerate
`src/xml-grammar.js` from the pinned snapshots in `docs/reference`. Browser
and Node consumers use the tables directly. No runtime Python step is needed.

On 2026-12-12 temporary comparisons with libxml2 agreed on 1,615 accepted
and 3,635 rejected inputs. Additional probes checked 36 dependency cases
through load and parseAsync, including configuration changes during loading.
Chromium and Firefox each passed 205 checks on each WebGL version covering
ID errors, document inputs, strictness, diagnostics and rendered output.
These development checks do not establish release coverage.
