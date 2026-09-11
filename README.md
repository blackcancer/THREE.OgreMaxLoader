# OgreMax XML Loader for Three.js

Version **2.0.0-alpha.1** of an OGRE/OgreMax XML loader. It converts static and skinned
meshes, skeleton and vertex animations, and common scene elements to Three.js
objects. **Complete OgreMax format coverage is not yet achieved.** See the
[compatibility matrix](docs/COMPATIBILITY.md) for implemented behavior, known gaps,
source references and test limits.

## Install and verify locally

```bash
npm ci
npm run coverage
npm run docs
npx playwright install chromium
npm run test:browser
```

The package is private and is not presented as an already-published npm package.
The tested Three.js peer version is **0.160.0**. Node.js 20.11+ is used for development
tools. Browser applications provide Three.js through their bundler or import map.

Coverage thresholds are **100% lines, branches, statements and functions** across
all production JavaScript. HTML reports are generated in `coverage/`; JSDoc is
generated in `docs/api/`. Browser test output is in `test-results/`.

## Usage

```js
import * as THREE from 'three';
import { OgreMaxLoader } from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
loader.setPath('/models/');
loader.materialProfile = 'starmade'; // only for assets following this profile

const imported = await loader.load('PlayerMdl.scene');
const scene = new THREE.Scene();
scene.add(imported);
scene.background = imported.background;

// Animations address the actual imported objects, including all submeshes.
const mixer = new THREE.AnimationMixer(imported);
mixer.clipAction(imported.animations[0]).play();
```

In the animation loop, call `mixer.update(deltaSeconds)`. If track targets are used,
also call `imported.userData.updateOgre()` after updating object transforms.

The runnable [example](exemple/index.html) uses the bundled PlayerMdl resources.
Serve the repository over HTTP; opening it directly through `file://` is not supported.

## API

| API | Contract |
| --- | --- |
| `load(url, onLoad?, onProgress?, onError?)` | Promise resolving to a Scene, a mesh Group/LOD, or skeleton data. Waits for required textures. |
| `parse(xml)` | Synchronous, no I/O. Returns `{ scene }`, `{ mesh }`, or `{ skeleton }`. Entity/texture dependencies remain unresolved. |
| `parseAsync(xml, sourceURL)` | Resolve dependencies for an in-memory document and return the assembled object. |
| `texturePath` | Explicit texture directory; default is the material script's directory. |
| `materialProfile` | `'ogre'` by default; `'starmade'` enables _nrm and emissive-unit conventions. |
| `materials` | Caller-owned Map of material names to Three.js materials. |
| `convertCoordinates` | False preserves source units/up-axis. True converts scenes to Y-up metres through a parent transform. |
| `strict` | Reject reported unsupported features instead of collecting diagnostics. Not complete schema validation. |
| `diagnostics` | Unsupported-feature and callback-exception details from the last completed operation. |

`DotMaterialLoader` exposes `load`, `parse`, `texturePath`, `materialProfile`,
`strict` and `diagnostics`. Its synchronous `parse` creates texture placeholders
with source URLs in `texture.userData.url`; use `load` to fetch the images.

`setPath`, `setWithCredentials`, `setRequestHeader`, `setCrossOrigin` and
`LoadingManager.setURLModifier` follow Three.js loader conventions. Request headers
and credentials apply to text requests; browser image requests use crossOrigin
rather than arbitrary request headers.

Callbacks are observers. A callback exception becomes an `E_CALLBACK` diagnostic
and cannot turn success into resource failure. Progress reports per-request bytes,
not a global percentage. If callbacks are used, still consume the returned promise:

```js
loader.load('level.scene', onLoad, onProgress, onError).catch(handleFailure);
```

Stable exported errors: `OgreMaxError`, `DotMaterialError`. Important codes are
`E_IO`, `E_XML`, `E_FORMAT`, `E_RANGE`, `E_UNSUPPORTED` and `E_RUNTIME`.

## Migration from 1.1.1

- The module imports `three` from the application; it no longer imports its own CDN copy
  or enables the global Three.js cache.
- Meshes consistently have Group roots, even with one submesh. Static objects are
  Mesh, not unbound SkinnedMesh. Weighted triangle objects become SkinnedMesh only
  after skeleton validation and binding.
- Animations are available at the imported root. Bind AnimationMixer to that root.
- The old implicit StarMade material interpretation is now an explicit profile.
- Overrides apply to actual renderables per entity, including nested mesh groups.
- Same-basename companion material files remain supported. Explicit material
  externals and caller material maps avoid relying on that convention.
- More than four positive bone influences, duplicate influences, malformed numeric
  input and missing required resources now fail explicitly.

## Licence

Project code is distributed under **Creative Commons Attribution 3.0 Unported
(CC-BY-3.0)**, preserving the licence already present in [LICENSE](LICENSE).
The source header and package metadata now use the same licence identifier.
The legal text is unchanged; this update does not relicense the project.

The copied OGRE schemas retain their upstream MIT licence, reproduced in
[docs/reference/LICENSE](docs/reference/LICENSE). Dependencies retain their own licences.

See [CHANGELOG](CHANGELOG.md) and [compatibility details](docs/COMPATIBILITY.md).
