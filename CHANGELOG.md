# Changelog

*All notable changes to ******OgreMaxLoader****** are documented in this file.*

This project follows **[Semantic Versioning](https://semver.org)** and the
**[Keep a Changelog](https://keepachangelog.com)** format.

---

## [2.0.0-alpha.1] – 2026-09-11

### Added

- A local npm test/package setup, 100% line/branch/function/statement coverage gates,
  JSDoc generation and a GitHub Actions qualification workflow.
- Tests of the actual modules, including malformed human inputs, float32/index and
  influence boundaries, reproducible numeric mutations, concurrent loads, resource
  failures, callbacks, rollback ownership and isolated animation state.
- Chromium/WebGL smoke tests with real XML/image requests and the bundled PlayerMdl.
- Separate UV streams/dimensions, colours/tangents, static primitive topologies,
  sparse pose/morph attributes, baseinfo, animation links and distance LOD.
- Scene cameras/lights, fog/background, planes, point billboards, node animations,
  look/track targets and bone-attachment anchors.
- Pinned official OGRE schema references and an explicit compatibility/gap matrix.

### Fixed

- Single-outcome promise loading and a required texture completion barrier.
- Static Mesh versus bound SkinnedMesh construction and multi-submesh skeleton roots.
- Per-entity overrides, stale material passes and untextured materials.
- Index/stream/influence validation, rest-scale composition and source material alpha,
  shininess, blending and selected sampling/render-state conversion.
- Dependency URL resolution, text-request credentials/headers and configured paths.

### Changed

- Production code is separated into documented geometry, skeleton, scene, material,
  resource and XML modules, importing the application's Three.js peer dependency.
- All mesh results have Group/LOD roots. StarMade classification is an explicit profile.
- No global cache activation; synchronous parsing performs no resource I/O.
- README claims now match qualified behavior. Complete OgreMax feature coverage is
  still outstanding; this version must not be advertised as a complete implementation.
- Harmonized LICENSE, the source header and package metadata on the existing
  CC-BY-3.0 project licence, preserving its legal text. Added the separate upstream
  MIT notice for the copied OGRE reference schemas.

### Validation

- 43 passing tests, including 80 seeded geometry variations and explicit human-error
  cases; 100% lines, branches, statements and functions across all production code.
- JSDoc generation succeeds without warnings or errors.
- Chromium/SwiftShader renders both static XML and the bundled animated PlayerMdl
  with no GL error; PlayerMdl loads its textures and 55 animation clips.
- Three.js 0.160.0 is qualified locally. The added CI workflow is configured for
  Node.js 20 and 22; remote CI results are separate from these local validations.

---

## \[1.1.1] – 2026-05-20

### Fixed
- Scoped dotScene transform parsing to direct child transform nodes only. Container `<nodes>` elements no longer inherit descendant `<node>` transforms, fixing doubled rotations on nested scene imports such as StarMade Light Rod LODs.
- Aligned material texture-unit classification with the StarMade/Open Ogre pipeline: `_nrm` texture units are treated as normal maps, and `colour_op_ex add src_texture src_current` marks emissive maps instead of assigning emissive output by texture order.

---

## \[1.1] – 2025-06-13

### Added
- Support for both `<vertexboneassignment>` **and** `<boneassignment>` tags – skinning now works with any Ogre exporter.
- Automatic switch to 32-bit indices (`use32bitindexes`) when a mesh exceeds 65,535 vertices.
- New primitive types `line_list` / `line_strip`; corresponding objects are imported as `THREE.Line`.
- Geometry groups created via `geom.addGroup`, and the `materialSlot` is stored in `userData` for multi-material models.
- Full emissive-map handling: second `texture_unit` parsed, `emissiveMap` assigned, default white emissive colour and `emissiveIntensity`, `flipY` disabled.
- Cleaner console output: grouped logs (`#logStart` / `#logEnd`) and a summary table of loaded materials.

### Changed
- Shared-geometry handling fixed: `sharedGeom` is no longer shadowed, preventing zeroed vertex positions.
- Removed implicit vertical flip: `texture.flipY` is now set to **false** for all Ogre imports.
- Default fallback material is now `MeshStandardMaterial` (skinning, morph targets and transparency enabled).
- Sub-meshes set `frustumCulled = false` to prevent unexpected disappearance at screen edges.

### Fixed
- Invisible meshes: `skinIndex` and `skinWeight` buffers are correctly populated (vertices no longer collapse to the origin).
- Vertical texture offset resolved through unified `flipY` management.
- Reliable material reassignment in multi-object scenes after loading.

### Removed
- Repository cleanup: obsolete `install.sh` script and `test/` folder deleted.

---

## \[1.0] – 2025‑06‑11

### Added

* Complete rewrite in **ES2023** module syntax.
* Replaced deprecated `THREE.Geometry` with **`BufferGeometry`** and typed attributes (`position`, `normal`, `uv`, `skinIndex`, `skinWeight`).
* Robust error handling via custom `OgreMaxError` class (`E_IO`, `E_XML`, `E_FORMAT`, `E_RUNTIME`).
* Internal caches converted to `Map` / `WeakMap` for safer key management.
* Promise‑based `load()` API while preserving callback compatibility.

### Changed

* Public class renamed from `XMLOgreLoader` to **`OgreMaxLoader`**.
* Removed legacy synchronous methods `loadSync()`; use `await loader.load()` instead.
* Progress callback now receives `(loaded, total)` byte values (aligns with Three.js `FileLoader`).
* Quaternion parsing now supports **axis‑angle**, **explicit quaternion**, and **Euler fallback** representations.

### Fixed

* Incorrect material assignment when `submeshname` indices were sparse.
* Up‑axis conversion now correctly handles `x` and `z` cases.
* Several edge‑cases where missing XML nodes produced `TypeError` rather than clean fallback.

---

## \[0.2] – 2018‑04‑15

> *Maintenance release preparing the ground for BufferGeometry.*

### Added

* Support for Three.js r100+ loader utilities (`LoaderUtils.extractUrlBase`).
* Basic caching layer to avoid re‑parsing identical meshes.

### Changed

* Internal manager switched from events (`onStart`…) to callbacks matching latest Three.js pattern.

### Fixed

* Skeleton root bone offset when `boneparent` order differed from `<bone id>`. 

---

## \[0.1.0‑rev00001] – 2014‑12‑09

### Added

* Initial public release by **Blackcancer**.
* Basic support for Ogre XML models.
* Handled file types: `.scene`, `.mesh`, `.skeleton`, `.material`.
* Basic bone hierarchy support.
* *Animations: work in progress.*

---

© 2014‑2025 – Original author Blackcancer · Modern rewrite [init-sys-rev@hotmail.com](mailto:init-sys-rev@hotmail.com)
Licensed under **Creative Commons BY 3.0**.
