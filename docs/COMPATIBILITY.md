# Compatibility and qualification

This development revision is **not a complete implementation of every OgreMax feature**.
100% code coverage means the implemented code was exercised; it does not mean the
entire source format or the OGRE rendering engine is reproduced.

## References

Reviewed on 2026-09-11. The three schema snapshots in `reference/` are pinned to
OGRECave/ogre commit `5cccbeec824798629931cfd9184bde729610e30d`:

- [OGRE mesh XML schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogremeshxml.dtd)
- [OGRE skeleton XML schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/docs/ogreskeletonxml.dtd)
- [OGRE DotScene schema](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/misc/dotscene.dtd)
- [XML mesh serializer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Tools/XMLConverter/src/OgreXMLMeshSerializer.cpp): stream semantics and strip/fan index representation.
- [Animation track implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAnimationTrack.cpp): base translation subtraction, inverse base rotation and scale division.
- [DotScene loader implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp): scene elements and spotlight cone units.
- [Material scripts](https://ogrecave.github.io/ogre/api/latest/_material-_scripts.html): pass states, colours, blend factors, texture units.
- [DotScene overview](https://ogrecave.github.io/ogre/api/latest/dotscene_overview.html): scene/dependency separation and user properties.
- [Historical OgreMaxScene header](https://www.drivehq.com/folder/p4906403/1245194816.aspx): published author source mirrored on DriveHQ, used to identify OgreMax-specific features missing from the local DTDs. This 2008 header is not a versioned 2.6.1 specification.

The historical OgreMax documentation URL returned HTTP 404. An archive lookup
timed out. Consequently the supplied OgreMax 2.6.1 PlayerMdl export is an integration
fixture, **not proof of compatibility with every OgreMax 2.6.1 export**.
Reference snapshots normalize trailing whitespace only; their schema content is unchanged.
The original `dtd/` files are retained for history; they are not authoritative validators.

## Conversion matrix

| Source feature | Implemented behavior | Qualification / remaining work |
| --- | --- | --- |
| Positions, normals, separate vertex streams | BufferGeometry attributes with count checks | Unit and browser rendering tests |
| Tangents, binormals, diffuse/specular vertex colours | Tangents expanded to four components; RGBA/custom attributes | Specular vertex colours require a custom shader to affect rendering |
| Shared geometry | Source streams interpreted for each referencing submesh | Buffer copies currently remain; no global cache side effect |
| UV sets | Separate uv…uv7 attributes; 1–4 source components retained | Built-in texture channels qualified for 0…3; higher-dimensional sampling needs a custom material |
| Index buffers | Finite nonnegative integer bounds; 32-bit switch by maximum index | Tests include the 65535 restart boundary |
| triangle_list, triangle_strip, triangle_fan | Native Mesh; strips/fans expanded with winding | CPU tests and actual static WebGL draw |
| line_list, line_strip, point_list | LineSegments, Line, Points | Native object and index tests |
| Adjacency topologies | Explicit E_UNSUPPORTED | WebGL lacks OGRE geometry-shader adjacency semantics |
| Submesh names and extremes | Named objects and retained extreme points | Extremes do not replace Three.js transparency sorting |
| Skeleton hierarchy | Sparse IDs, multiple roots, cycle/reference/name checks | Real multi-submesh skinning and isolated entity state |
| Bone assignments | Up to four positive influences; normalized; duplicates rejected | More than four rejected instead of silently truncated |
| Skeleton animations | Rest-relative position, quaternion and scale tracks | Mixer and CPU-deformation tests; PlayerMdl browser animation |
| Skeleton baseinfo and animationlinks | Sampled reference pose and linked rest-pose retargeting | Custom cumulative OGRE blending is not emulated by AnimationMixer |
| Pose / morph animations | Sparse offsets and absolute frames; position/normal attributes | CPU morph evaluation, pose baseinfo and invalid-target tests |
| Distance LOD | Manual mesh references and generated static index lists | Generated skinned LOD and pixel-based strategies explicitly rejected |
| Recursive nodes and entities | Multiple entities per node; per-entity overrides and shadows | Repeated URL text cached; animated state remains independent |
| Coordinate conventions | Source-preserving default; optional Y-up metre conversion | Parent transform avoids rewriting skeleton/geometry data |
| Bone attachments | Named transform anchors attached to validated bones | Nested attached entities/other movable objects remain to implement |
| Background and ambient | Scene.background and AmbientLight | Nested Scene backgrounds must be copied to the rendering Scene |
| Cameras | Perspective/orthographic with clipping, fov in radians | Additional OgreMax projection/render-target features unimplemented |
| Lights | Point, directional, spot and rectangular native lights | Exact OGRE attenuation, specular-only lighting and falloff differ |
| Fog | Native linear and exp2 | OGRE linear interpolation differs from Three.js smoothstep; exp is rejected |
| Planes and billboards | Indexed planes and point Sprite billboards | Plane upVector, additional UV sets and oriented billboard modes remain |
| Node animations and targets | TRS clips, look/track targets, localDirection, relativeTo and explicit update hook | Spline interpolation modes remain |
| User data | Source tree retained; node properties converted to values | User data on every other movable-object subtype remains to qualify |
| Material syntax | Brace-aware AST, quotes, line/block comments, EOF validation | Inheritance/imports/variables are not implemented |
| Material techniques/passes | First technique; extra passes drawn as child objects | Technique selection diagnostics; arbitrary OGRE multipass ordering is not reproduced |
| Material colours/states | Diffuse alpha, RGB[A]+shininess, emissive, blend factors/equations, depth/culling | Unsupported directives produce diagnostics or strict errors |
| Texture units | 2D maps, channels, wrapping/filtering, scroll/scale/rotation | General multitexture combiners, animated/cubic/volume textures and GPU programs remain |
| StarMade profile | Explicit _nrm normal maps and emissive additive texture units | Enabled in the bundled example, not a universal OGRE inference |
| Externals | Material file references | Other external resources remain |
| SkyBox/SkyDome/SkyPlane, terrain, particles, render textures, portals, octrees, resource locations, static/instanced geometry groups | Retained in scene source metadata; unhandled direct children produce diagnostics | **No rendering implementation yet** |

## Error and resource policy

- `load()` rejects once and never invokes its success callback after failure.
- `load()` and `parseAsync()` wait for required texture promises. Late image errors
  have immediate rejection handlers; there is no unhandled nested load promise.
- `parse()` performs no network I/O. Its scene entities and texture data are unresolved.
- Callback exceptions are recorded as `E_CALLBACK`; they do not replace resource errors.
- Resource text is cached per operation. Loader paths, headers and credentials are
  forwarded without mutating the caller's configured path.
- Failure rollback disposes registered created resources, not supplied materials.
  Network requests already started are not aborted. Full partial-allocation rollback
  during every synchronous parser exception remains a future refinement.
- `strict = true` rejects reported unsupported elements/directives. This is not DTD
  validation: currently not every unknown attribute or nested element is checked.

## Test scope

`npm run coverage` measures every production JS file under `src/` and the facade,
with 100% line, statement, branch and function thresholds. There are no ignore pragmas
and no production-source exclusions. Tests exercise the actual modules and Three.js.

Boundary/error tests include decimal/exponent syntax, NaN/infinities, float32 overflow,
negative/fractional indices, index promotion, missing/mismatched streams, zero/four/five
bone influences, duplicate weights/names/IDs, skeleton and resource cycles, invalid
key times, base poses, unknown references, human misspellings of material switches,
alpha boundaries, texture scaling by zero, premature EOF, malformed XML, concurrent
loads, late failures, callback exceptions, disposal ownership, and 80 seeded geometry
mutation cases. Unsupported cases are asserted as errors, not counted as rendered support.

`npm run test:browser` uses real HTTP requests, DOMParser, image decoding and WebGL
in Chromium/SwiftShader. It renders the supplied PlayerMdl, plays an animation, checks
visible pixels and GL errors, and also renders a static XML mesh. Its screenshot is
`test-results/PlayerMdl.png`. This is a smoke test, not a visual equivalence comparison
against the OGRE renderer. Three.js 0.160.0 is the currently qualified version.
