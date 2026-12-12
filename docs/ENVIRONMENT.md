# Environment XML qualification

This ledger covers the published OgreMax environment reader and existing
DotScene/local compatibility forms, not every OgreMax exporter version or all
renderer combinations. The primary source is
[OgreMaxScene::LoadScene/LoadEnvironment/LoadFog/LoadSky*/LoadShadows](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx)
(2008 Derek Nedelman), alongside the pinned [DotScene DTD](reference/dotscene.dtd).
The source selects the first root environment. The loader checks later
containers for human errors and applies effects only from the first one.

## Sky node animations

The official OgreMax 2.0 change history dates animated skies and the new
orientation convention to July 2009. The published 2009 and 2011 readers
accept `animations` in `skyBox`, `skyDome` and `skyPlane`. Within one sky
declaration, the final direct block supplies all tracks. An empty final
block clears that declaration's earlier blocks and records an identity initial
pose. XML `rotation` remains visible before animation evaluation.
Sky tracks join the scene animation library before ordinary nodes, so the first
sky declaration of a shared animation name supplies its length, interpolation,
enable and loop settings. `NO_ANIMATION_STATES` loads the clips and snapshots
for later installation. `SKIP_SKY` skips the declaration and its animations.
Every supplied block validates before material lookup, including blocks on
disabled and replaced skies. DotScene reports `animations` as an unsupported
sky child. [Exporter change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[2009 reader](https://github.com/hackerlank/TankWar/blob/4ae7860a9d5087519db67d46edd0b02b4786f1b6/WHero/Dependency/ogreMax/src/OgreMaxScene.cpp#L1981)
[2011 reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2074)

OgreMax 2.x box and dome geometry uses the later reader's Y-up or Z-up
construction basis. The sky node uses the independent
XML rotation. A sky plane retains its own source plane equation. Coordinate and
unit conversion use the source world frame. OGRE replaces sky-node translation
with the active camera eye when it queues skies. The Three.js draw matrix does
this per camera and preserves the animation's logical position, rotation and
scale on the node. [OGRE 1.8 sky queue](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L3676-L3718)

A scene with an OgreMax version of 2.0 or above, or any sky animation block,
uses one sky node per family. The final declaration of each type determines its
drawable and visibility. Tracks from successive declarations bind to the same
node once it has been created. Disabling one family leaves the others active.
Within each sky render queue, families enter in plane, box, dome order.
Only final visible geometry requests a material. The bridge validates the
intermediate XML and replays its animation tracks without allocating textures
for geometry that the next setter discards.
Versionless scenes without sky animations and DotScene retain single-sky
selection. Material sort parity for arbitrary mixed-family OGRE programs remains
open. [OGRE 1.8 sky queue](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L3676-L3718)

Development diagnostics passed 3,002 CPU checks including public sync/async
loading, validation of overwritten/disabled animation blocks, manual state
installation, shared names, source basis and draw-time translation. Chromium
matched 384 nonempty comparisons with native Three.js transform controls, half
in XML render textures. All 48 configurations show a visible rotation change.
24 show a visible scale change. Translation-only frames match. Another 32
screen and XML render-texture frames confirm that opaque sky families and a
translucent dome can coexist and that disabling the box reveals the plane.
WebGL reports zero errors. The controls reuse static source geometry and independently set
the camera, construction basis and animated holder transform. These runs precede
the durable release coverage suite.

## Raw sky construction and scoped techniques (development 2026-10-07)

Legacy OgreMax skyBox/skyDome rotations reach construction as raw source
quaternions. A unit Three.js holder compensates
the generated local coordinates; it does not replace source geometry semantics.
Box positions use raw rotation while cube directions remain unrotated/Z-mirrored.
Dome normals and up vectors rotate separately, normalize independently and
retain their skew. Translation uses the raw normal times negative distance.
Texture projection uses the general source quaternion inverse on the translated
vertex, then normalizes its direction. Substituting an inverse matrix or a unit
quaternion changes non-unit-input geometry and UVs. DotScene uses a normalized
holder. Sky-plane rotation is also present in the later OgreMax reader.

Evidence: the published OgreMax LoadSkyBox/LoadSkyDome reader linked above,
pinned [SkyRenderer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkyRenderer.cpp)
and [PrefabFactory](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePrefabFactory.cpp).
Construction is independently authored, not copied dependency code.

Degenerate/Float32-overflowed dome frames reject with E_RANGE before material
resolution or dependency I/O, including disabled/replaced definitions. This is
a deliberate human-error safeguard, not a claim that OGRE validates skipped
input. Failed construction retains the existing all-attempt owned-resource
cleanup and leaves borrowed materials untouched.

RTT schemes now share the decorated material across a sky's surfaces within
each allocation scope. Separate material clones per face changed Three.js opaque
sorting before depth sorting; seven independent-reference comparisons exposed
this defect. Scope sharing fixes it without changing transparency or weakening
the comparison. Nested scopes restore their own materials, dispose their own
variants exactly once and never reuse disposed variants on later renders.

Transient development diagnostics: 1,796 CPU checks pass (1,706 geometry/UV/DOM/
retry checks, 24 public sync/async no-I/O guards, 66 nested/repeated scheme identity
and ownership checks). Six quaternion families, both projections, early/late
queues and four camera phases produce 192 ordinary plus 192 public XML RTT
scheme frames, exact/nonempty and GL0 against independently constructed native
geometry/UV controls with a texture witness. The first ordinary comparison used
the wrong opaque partition for its late native control; correcting that control
to the documented NoBlending late bridge removed its seven mismatches. The RTT
seven mismatches were a separate implementation defect, fixed as described above.
These diagnostics are not newly committed formal tests or coverage evidence.
Final unchanged full-suite replay: 684/707 pass, 23 failures, no skipped tests
(`/tmp/ogre-raw-sky-complete-suite.log`); no assertion or coverage gate changed.
JSDoc generation, source syntax checks and tracked diff whitespace checks pass.
Arbitrary shader/device/transparent-material parity, all exporter grammars and
full-format/release qualification remain open.

## Grammar and effects

`src/environment-xml.js` defines 25 owners, their fields and allowed edges.
Preflight visits every direct environment, including replaced/disabled skies.
Unknown subtrees diagnose once and are not traversed or interpreted. Structural
validation finishes before scalar conversion, so required-field spelling errors
do not become misleading missing-value errors. No geometry, render target,
material resolution, resource mounting or dependency I/O runs in this pass.
Camera is a separate environment compatibility owner with its existing converter;
its detailed grammar is not newly qualified by this table.

| Owner | Fields | Effect/default/selection |
| --- | --- | --- |
| environment | no attributes | First root container applies; later containers only validate. |
| colourAmbient / colourBackground | r, g, b, a | Last direct OgreMax colour wins; omitted RGB components in a present colour default zero. Ambient uses RGB. Background alpha defaults to one and follows the selected colour in main views and inherited render textures. |
| clipping | near, far | Repeated blocks replace both fields; near 1, far 10000 when omitted in an explicit block. Absent OgreMax clipping starts at near 0/far 10000. |
| fog | mode, expDensity, linearStart, linearEnd | Numeric state carries forward; absent mode resets none, explicit empty mode preserves preceding mode. Last first-child colourDiffuse per block replaces RGB. Final clipping far scales linear ranges. |
| colourDiffuse / colourShadow | r, g, b, a | Finite tokens validate even when ignored; colour selection remains in fog/shadow conversion. No universal alpha-rendering claim. |
| skyBox | enable, material, distance, drawFirst | Enabled by default, distance 5000, drawFirst true; OgreMax rotation setters use last value, DotScene first. |
| skyDome | skyBox fields, curvature, tiling, xSegments, ySegments | Source defaults distance 4000, curvature 10, tiling 8 and segments 16/16. Rotations as skyBox. |
| skyPlane | enable, material, planeX/Y/Z/D, scale, bow, tiling, drawFirst, xSegments, ySegments | Source defaults plane (0,-1,0,5000), scale 1000, bow 0, tiling 10, segments 1/1; actual geometry conversion remains source-derived. |
| shadows | technique, selfShadow, useDepthTexture, farDistance, planeX/Y/Z/D | Texture techniques select floating depth or luminance storage when shadowTextures is present. The attribute defaults to selfShadow and a block without the child selects luminance. Stencil techniques use renderOgreScene. [Storage contract](SHADOWS.md#texture-shadow-storage-development-2026-12-11) |
| shadowTextures | size, count, offset, fadeStart, fadeEnd, shadowCasterMaterial, shadowReceiverMaterial | Scalars fold in XML order; final material names bind through existing native/adapted contracts. |
| shadowCameraSetup | type, useAggressiveFocusRegion, useSimpleOptimalAdjust, optimalAdjustFactor, lightDirectionThreshold, planeX/Y/Z/D, splitCount, splitNearDistance, splitFarDistance, splitReduction, splitPadding | Uniform, uniformfocused, planeoptimal, lispsm and pssm. Absent child/type/explicit empty type selects uniform/LiSPSM/uniform. Immutable controls drive focused/simple/geometric projections; child plane coefficients precede the older outer-plane form. PSSM uses padded slices and actual all-family atlas receivers, with explicit [conversion limits](SHADOWS.md#pssm-split-rendering-development-2026-10-07). |
| rotation, axis, angle | shared quaternion/axis/Euler fields; axis x/y/z; angle value | Every setter validates, including replaced setters; nested/shared rotation forms are compatibility extensions where absent from the historical reader. |
| animations | Node animation names, states, interpolation and TRS keys | OgreMax sky declarations use their final block and share the scene animation library. [Sky node animations](#sky-node-animations) |
| userDataReference, userData/property, noteTracks/noteTrack/note, customParameters/customParameter/parameter | Existing application-data fields | Grammar and data values validate for every sky; selected sky retains its own data. Typed properties, notes/custom sky data and parameter alias remain local extensions. |

Named skies, box segment settings, sky-plane distance and shared rotation
forms are local compatibility fields.

Main views rendered through `renderOgreScene` retain the selected
`colourBackground` alpha in ordinary, additive stencil and modulative
stencil frames. Three.js retains its background clear flags and colour-space
selection. Offscreen clear samples are straight RGBA. A direct canvas clear
follows the context's premultiplication convention. Additive stencil uses
its existing accumulation output convention, with straight RGB and the
stored alpha. A render texture inherits the XML background unless its own
colour block selects a replacement. Independent nested views and rendering
failures restore the scene background and clear state. Every declared
background alpha must be between zero and one, including overwritten values.
Replacing `Scene.background` with an application colour selects the native
opaque background policy. Direct calls to `renderer.render` use the Three.js
background policy.
[OgreMax scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)
[Three.js r160 background implementation](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLBackground.js)

Chromium and Firefox each matched 38 main-view and RTT samples, including
alpha zero, fractional alpha and opaque alpha. Both also checked ten nested
captures, nine application background replacements and nine draw-error retries.

DotScene uses the first fog block and absolute linear distances. The pinned
reader accepts `density`, `start`, `end`, `colour`, and the numeric modes
0 (none), 1 (exp), 2 (exp2) and 3 (linear). When both reader and DTD names
are present, the reader spelling takes precedence. Both spellings validate.
Chromium matched the four equations in 96 main-view and render-texture
frames across both scalar spellings, three distances and both unit policies.
[DotScene fog reader](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/PlugIns/DotScene/src/DotSceneLoader.cpp#L748)

Unknown shadow/setup/texture attributes retain their existing unconditional
E_UNSUPPORTED contract; other misspellings diagnose permissively or reject
strictly. Malformed scalars, negative fog inputs, invalid clipping, bad segments,
rotations and application values reject in both modes, including overwritten or
disabled declarations. This deliberate human-error policy is stricter than
undefined or skipped source input; it must not be represented as a source waiver.

## Sky near clipping and GPU boundary

The sky pass remaps depth to the background. Without preserving original view
depth, this made a behind-camera face reappear for orthographic views. The owned
material now interpolates original view depth and discards fragments before the
active near plane. Per-material `ogreSkyNear` updates on each camera draw; caller
materials/hooks/cache keys remain preserved. The original far-depth policy is
otherwise unchanged. Standard project_vertex and a fragment main function are
required; incompatible supplied GPU programs reject explicitly rather than render
with an uninitialized varying. These shader names are loader-owned.

Arbitrary GPU-program conversion, general clone/controller reconstruction,
all transparent/custom sky combinations, device precision, exporter-version coverage
and all clipping/far/infinite-view combinations remain qualification gates.

## Evidence

Six tests in `environment-xml.test.js` compare all applicable DTD fields and
source shadow fields, exercise all 25 owners, strict/permissive public modes,
exact-once diagnostics, ignored/disabled blocks, no-I/O/no-archive side effects,
DOM preservation, corrected retry, rotation dialect/order and empty fog modes.
`sky.test.js` adds an independent near-uniform/hook/incompatible-program test.
The browser batch checks 112 pixels over 88 frames: source sky orientation,
camera-relative motion, near clipping and recovery across both projections and
dialects; three fog equations, mode inheritance/reset, depth changes, typo/retry
and first-environment background isolation. The fog oracle follows r160's
[meshbasic shader ordering](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderLib/meshbasic.glsl.js):
fog_fragment runs after colorspace_fragment, so white/blue output-space endpoints
must not receive a second sRGB encoding. Existing fog assertions remain intact.

These are qualified cases and grammar evidence, not full format completeness.

## Integrated sky families and source queues (development, 2026-10-07)

The owned sky transform now decorates base, additional and scoped RTT technique
passes, including nested scheme restoration. It preserves borrowed materials and
hooks, shares near-plane input, and avoids wrapping an already prepared family
twice. Late opaque skies enter Three.js's transparent collection with no newly
enabled blending and opaque alpha retained, so they follow main-queue transparent
drawables. This is a targeted native bridge, not universal pass-hash ordering.

Skies use queues 5/90 encoded as queue*65536, including the complete-frame stencil
route; signed sentinel orders and late queue95 were incorrect. The pinned
[OGRE render queues](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreRenderQueue.h)
and [SkyRenderer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSkyRenderer.cpp)
establish early5/late90, camera-relative positioning and disabled depth writing.
The existing bridge's fog suppression/double-sided/far-depth policies are not
claimed to match every external source shader.

Cube geometry exposes normalized, unrotated, Z-mirrored `ogreSkyCube` directions
for explicit adapted cube programs. It does not automatically translate a GPU
script or turn a native 2D texture into a source cube sampler. Plane translation
uses the raw normal*-D; normalization only builds the plane basis, as in the
[source prefab factory](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePrefabFactory.cpp).
Each plane/dome surface permits 65536 vertices inclusively. XML Float32 overflow,
generated nonfinite attributes and invalid camera placement reject explicitly;
failed construction drains locally owned resources and retains borrowed libraries.
Custom material clones must return independent native identities before mutation.

35 transient CPU checks cover all three families, base/extra/alternate passes,
idempotence, nested restoration, invalid near-plane recovery, cube directions,
raw nonunit plane coefficients, the inclusive vertex boundary, oversized inputs,
broken clone identities and exact-once failed/successful unload. 144 whole-frame
Chromium comparisons pass with nonempty independent references and GL0: 48 native
renders, 48 public XML RTT updates under outer scheme scopes and 48 complete-frame
stencil queue renders. They exercise all three skies, early/late placement, extra
passes, default/alternate techniques, both projections and camera motion with a
main-queue translucent foreground. New formal tests and coverage remain deferred.

The existing full suite reports 691/707 passing and16 unresolved failures. Fifteen
precede this batch; the additional legacy sky assertion expects renderOrder1000000
instead of source queue90*65536. That oracle was not edited or reported as PASS.
Full exporter/device/custom-program parity and release gates remain open.
