# Shadow implementation status

Recovered later-reader focused/LiSPSM controls and setup-child plane coefficients
are now integrated, together with PSSM split projections, atlas drawing and
receiver selection. Texture-shadow storage now follows the recovered reader's
depth or luminance choice. See the [current source inventory](XML-COVERAGE.md#source-boundary).

## Source shadow texture size

The [OgreMax texture-shadow reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2341-L2372)
applies source capabilities after reading the last effective `shadowTextures`
size. Configure [sourceRenderSystem](PIXEL-FORMATS.md#source-render-windows)
before loading a scene that relies on historical device limits.

1. With `hardwareRenderToTexture: false`, cap the requested size at the
   shorter side of the **last** window. The reader overwrites this limit
   during traversal. Without windows the limit is 4096.
2. With `nonPowerOfTwoTextures: false`, keep an exact power of two or
   [round down](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp#L1054-L1080).
3. Use the resulting size for projection fitting, map dimensions and atlas
   limits in both the main view and XML render textures. The destination
   renderer still checks its own texture, viewport and renderbuffer limits.

## Line and point texture shadows

The [OGRE 1.8.1 receiver queue](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L2842)
works on renderables. The [r160 shadow pass](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js#L337)
includes lines and points. The loader keeps the drawable topology for
named receivers in `textureadditive` and `texturemodulative`. A point
list remains a point draw, a line list uses independent pairs, and a
strip connects successive vertices. Generated levels use the active
geometry. Weighted variants share the original skeleton and morph weights.
The loader reuses the same overlay on repeated configurations and releases
it on teardown. Geometry groups must partition the source stream.

Automatic modulation accepts native `PointsMaterial`, `LineBasicMaterial`
and `LineDashedMaterial`. Supply the native `lineDistance` attribute for
dashes. Line widths follow the context's supported range. The
[r160 point program](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderLib/points.glsl.js)
selects explicit UVs or sprite coordinates. The colour and depth programs
use the same coordinates for alpha rejection. The shared transform comes
from the colour map and stays at identity for alpha-only points. Point
size follows the [native pixel ratio and canvas height](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLMaterials.js#L273),
including perspective attenuation. Surface programs without an explicit
point size use one pixel. An adapter supplying a custom caster or a fully
custom vertex shader owns its own point coverage and texture sampling.

XML lines and points may omit normals. The
[native shadow vertex chunk](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/shadowmap_vertex.glsl.js)
normalizes the transformed direction before applying normal bias. Receivers
now use zero offset for absent or collapsed normals. This prevents undefined
coordinates even when the light's normal bias is zero.

### Development probes on 2026-12-12

Temporary Chromium and Firefox probes exercised main cameras, cold and warm
XML render textures, caster movement, framebuffer restoration and GL errors.
Counts combine checks of pixels and runtime state. Both browsers ran
WebGL1 and WebGL2 except where indicated.

| Case | Checks |
| --- | ---: |
| Modulative, automatic and named, three light families, both storage requests, two camera types, weighted and ordinary | 5,376 |
| Point caster with a 3×3 opacity pattern and moving root bone | 432 |
| Explicit point UVs and sprite coordinates with colour textures | 704 |
| Explicit point UVs and sprite coordinates with separate alpha maps | 704 |
| Named additive receivers and size attenuation in perspective | 672 |
| Dashed lines and strips with visible gaps, WebGL1 | 160 |
| Packed depth of dashed lines and strips at three scales, WebGL1 | 362 |
| Converted unlit point passes, WebGL1 | 72 |

CPU probes covered 48 original and cloned overlays across both techniques,
grouped slots, invalid partitions, reconfiguration, removal and invalid point
sizes. These development probes still need permanent regression coverage.

## Unlit surfaces and cutout casters

[OGRE 1.8.1 SceneManager](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L2570)
renders solid surfaces before modulating them and uses a single receiver
pass per renderable. The loader now accepts converted `lighting off` passes
in `texturemodulative`. Their colour follows the Basic shader. A Lambert
material supplies the native shadow bindings required by
[Three.js r160](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js#L2129).
The fragment program omits direct lighting. Changing light intensity does
not brighten an unlit surface. The mask still uses the configured shadow
colour and fade interval. A view whose scaled interval collapses or whose
width overflows in Float32 fails before renderer state changes.

Converted pass identity survives loader variants privately. Bare application
Basic materials and arbitrary shaders still need an explicit receiver for
this technique. Custom receiver overlays belong to primary draws. Secondary
passes inherit caster exclusion under `selfShadow="false"` and grouped slots
follow their own primary pass. Automatic modulation multiplies each eligible
pass before blending. General nonlinear blending of whole techniques remains
unqualified.

[OGRE caster derivation](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L4837)
retains cutout comparisons. The
[r160 shadow pass](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js#L245)
copies the texture and threshold but uses an inclusive test. For converted
`alpha_rejection greater`, owned depth and point-distance variants reject
equality, even at zero. Byte thresholds allow the one-ULP difference between
normalized division and multiplication by a Float32 reciprocal. Fractional
threshold edits remain continuous. Both `greater` and `greater_equal` include
the pass opacity, texture alpha and active RGBA vertex colours. Application-provided
depth and distance shaders retain responsibility for their own comparisons.
The evidence covers RGBA8 cutouts. MSAA coverage, arbitrary blended caster
transmission and custom texture combiners remain outside these checks.

### Grouped casters in native Three.js rendering

```js
scene.userData.configureOgreShadows(renderer, camera);
renderer.render(scene, camera);
```

For XML texture shadows, configure once before the first direct draw.
The renderer then selects each material slot through the group passed by
[WebGLShadowMap](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js#L359).
The loader calls the original `onBeforeShadow` first and preserves its
receiver, arguments and return value. The callback must be replaceable.
A locked callback raises `E_RUNTIME` during setup. Two alternating program
keys force Three.js to upload the next group's texture even for consecutive
draws with the same shader. The program count for that transition is
independent of the number of groups. XML texture updates and
`renderOgreScene` also select the group at buffer submission.

On the next direct configuration, changing to a single material or removing
the mesh releases its native callback. Application callback replacements
survive cleanup. [Resource disposal](RESOURCE-LIFECYCLE.md) also restores
depth and distance bindings and removes loader-owned receiver overlays.

### Development checks on 2026-12-12

Chromium and Firefox each passed the following temporary comparisons with
zero reported GL errors. They exercise screen and XML texture views, including
cold capture, caster removal, restoration and subsequent rendering.

| Case | Checks per browser |
| --- | ---: |
| Unlit modulation across three light families, both lighting modes, two storage modes, camera projections and loading paths | 432 |
| Coloured unlit directional receivers with uniform, focused, LiSPSM and PSSM projections | 144 |
| Two-pass technique with a single half-opacity custom overlay | 108 |
| WebGL1 receiver alpha bytes 127 and 128 around strict threshold 127 | 108 |
| WebGL1 depth and projected-distance caster cutouts | 108 |
| WebGL2 consecutive geometry groups with distinct caster textures | 108 |
| All 256 byte thresholds against all 256 RGBA8 alpha values for both comparisons in WebGL1 and WebGL2 | 262,144 |

Additional temporary runs on both browsers compared a direct screen draw
against the XML texture view. Each browser passed 108 checks with grouped
texture alpha, 108 with diffuse opacity, 108 with vertex alpha on WebGL1,
120 with material and callback changes and 120 with an HTTP-loaded
`.mesh.xml` and companion `.material` at vertex alpha bytes 127 and 128.
The screen and texture checks include directional, spot and projected point
lights. CPU probes exercised 72 callback and caster lifetimes and 80
receiver and light lifetimes across all four texture techniques.

Separate CPU probes checked 48 multipass configurations and reconfigurations
and 32 normal, overflow and collapsed fade intervals. Durable regression
coverage is still required.

## Texture shadows in XML render textures

OgreMax creates an OGRE viewport for a 2D texture or every cube face. OGRE
prepares texture shadows with that viewport's camera. The Three.js bridge
now fits separate light projections and renders shadow maps for each XML
target view, with its material scheme and object visibility applied first.
It uses the same uniform, focused, LiSPSM, plane-optimal or PSSM controller
as the main view. The view borrows the light's bias settings and releases its
temporary maps and receiver variants after use. This leaves the main view's
shadow camera, packed atlas, scalar publication and renderer settings available
to the next or suspended draw. No initial main render is needed. [OgreMax
viewport setup](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1670)
[OGRE 1.8 texture-shadow preparation](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L1299-L1315)

Direct 2D development checks covered 24 combinations of directional, spot and
point lights, luminance and binary16 depth, perspective and orthographic views,
and sync/async loading. The 216 checks verify cold caster pixels, a brighter
frame after caster removal, exact agreement with a regular draw of the target
camera, main-view map/projection and framebuffer isolation, and GL error zero.
The probe uses resolvable separation between the caster and receiver in R16F.
Another 240 checks cover 48 uniform/PSSM configurations across reflected views,
cube faces, 1D textures and volume layers. They verify visible caster removal,
callback failure identity, view teardown, same-device retry and GL error zero.
The reflected fixture reads the standard shadow mask directly. Its PSSM case
uses a split interval that admits both the receiver and the caster. A separate
24-check run exercises nested updates from the main draw, hidden casters,
alternative material schemes, and restoration of the main atlas, matrix,
material and scene callback. It also checks clone rejection and a successful
retry with an independent controller. These are development diagnostics.

## PSSM vertex projection (development 2026-12-11)

Standard receivers project each cascade's homogeneous shadow coordinate after
the native vertex transforms, including the native world-normal bias. The
fragment shader selects the unpadded split, divides by `w`, and samples the
selected tile. On a device with insufficient varying or vertex-uniform space,
the receiver projects only the selected split per fragment. The cache key
tracks the projection stage and the cascade capacity. This follows the
projection staging of OGRE's PSSM example and the normal offset of Three.js r160.
[OGRE PSSM example](https://ogrecave.github.io/ogre/api/latest/_shadow_mapping_ogre.html)
[Three.js r160 shadow vertex chunk](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/shadowmap_vertex.glsl.js)

The vertex path matched 432 full RGBA buffers against Three.js single-map
controls on Chromium WebGL2. The 216 configurations covered directional,
point and spot lights, two to four splits, a sample at each split midpoint,
perspective and orthographic cameras, unit conversion, and additive and
modulative shadows. Each comparison covered both the screen and a public XML
render texture. The controls used the prepared split camera and packed RGBA8
storage to isolate receiver projection. Caster removal changed 184 screen
frames. A separate mixed-light run passed 78 checks for R16F/R8, shader mode
and capacity transitions, light order and shadow pixels. The reflected XML
render texture probe passed 48 checks again. WebGL and shader error counts
were zero in these runs.

A second packed-storage comparison covered both sides of each interior split
boundary, at a distance of 0.0001 source units from the boundary and with
nonzero normal bias. All 576 full RGBA comparisons passed across the same
light families, projections, techniques, coordinate policies and render
routes. Caster removal changed 256 of the 288 screen frames. WebGL and
shader error counts were zero. Scalar depth precision still has the
separate limits described below.

## Shadow map lifecycle

The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)
passes the final texture size and count to
[SceneManager::setShadowTextureSettings](https://ogrecave.github.io/ogre/api/1.12/class_ogre_1_1_scene_manager.html).
Both arguments use unsigned 16-bit integers. Before loading resources the
bridge rejects sizes outside 1–65535 and counts outside 0–65535, including
overwritten values. The actual atlas must also fit the device. Source distance,
offset and fade values must fit Float32. Only automatic modulative receipt
requires an increasing final fade interval. An explicit receiver controls its
own fade.

A managed draw unlinks the maps it will update before the first caster.
The completed maps become available together after all conversions succeed.
When a caster callback, shadow projection or scalar conversion fails,
`getOgreShadowTexture` returns `undefined` for the affected update. The
renderer and lights request another update. A suspended main view retains
its own maps while an XML texture viewport uses separate controllers.
Publication checks the backing WebGL allocations, including after a resize.

The loader restores the active framebuffer and physical viewport and scissor
after native shadow rendering. It preserves overrides made after binding a
target. This does not undo earlier GPU writes or invalidate references the
application already retained. Read the texture again after recovery.

Temporary development probes on 2026-12-12 exercised directional, point and
spot lights, two camera projections, depth and mask requests, cold and warm
caster failures, two-light projection failures, resizing, XML viewport retries
and physical raster overrides. Chromium and Firefox each passed 408 checks
in WebGL1 and 408 in WebGL2. Each also passed 60 WebGL2 checks with a
failure injected while binding the second scalar output, including an
independent retry of both maps. CPU probes accepted 128 boundary cases and
rejected 360 malformed cases without file requests.

### Atlas clears and context restoration

[Three.js r160 clears the atlas](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js#L80-L162)
using the current write masks and depth clear value. The loader enables
colour and depth writes and sets clear depth to one for that native pass.
An empty caster list therefore removes all previous occlusion. The caller's
write masks and clear values are restored before the main draw. The
[restored context](RESOURCE-LIFECYCLE.md#restored-webgl-contexts) receives
a fresh sampler lookup and reuses the loaded light registrations. The last
unload restores the current device's original shadow method.

## Source depth precision

The [2011 OgreMax scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2374-L2400)
selects the default scalar depth format by searching the source render
system name for the exact substring `GL`. The loader defaults to `OpenGL`.
For a scene intended for Direct3D, set the source name before loading.

```js
loader.sourceRenderSystem = {
  ...loader.sourceRenderSystem,
  name: 'Direct3D9 Rendering Subsystem'
};
const scene = await loader.load('courtyard.scene');
```

With a depth request, `OpenGL` and `GL3+` select binary16. Other names
including `Direct3D9` and lowercase `gl` select binary32. The source name
must be a nonblank string. A luminance mask ignores the source name.
Changing the option after loading starts has no effect on that operation.

For binary32, WebGL2 requires
[EXT_color_buffer_float](https://developer.mozilla.org/en-US/docs/Web/API/EXT_color_buffer_float)
for a native R32F target. In conversion mode WebGL1 can use RGBA32F with
OES_texture_float and [WEBGL_color_buffer_float](https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_color_buffer_float).
The WebGL1 path requires highp fragment arithmetic with at least 23 precision
bits and a rangeMax of at least 127. Nearest sampling and a non-blended
publication pass avoid dependencies on float filtering and float blending.
Without a matching colour attachment conversion mode keeps packed depth.
Native mode rejects unavailable scalar storage before configuring the lights.

The red channel holds the depth unpacked from Three.js's caster atlas.
Receiver comparisons retain Float32 values after depth bias and per-texel
slope correction. This preserves distinctions within one binary16 interval.
The precision of the original rasterization and packed atlas still applies.
This option models the reader's texture selection on WebGL. It leaves the
Three.js projection conventions and application shader code unchanged.

## WebGL1 half-float shadow depth

The [OgreMax OpenGL reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2378-L2400)
requests PF_FLOAT16_R for depth. Under the default conversion policy a
WebGL1 renderer can store the same scalar in the red channel of RGBA16F.
This requires OES_texture_half_float, a renderable
[EXT_color_buffer_half_float](https://developer.mozilla.org/en-US/docs/Web/API/EXT_color_buffer_half_float)
attachment and highp fragment arithmetic with at least 23 precision bits
and rangeMax of at least 24. Nearest sampling avoids a dependency on linear
half-float filtering. The renderer checks completeness and floating component
type on every new allocation. A failed publication invalidates the affected
maps and allows a retry after the attachment is corrected.

Custom receivers should request `getOgreShadowTexture(light, renderer)`
after drawing. For `texture.userData.ogreShadowStorageFormat === 'RGBA16F'`
sample the red component as normalized depth. The loader repeats depth in
RGB and sets alpha to one. The native packed atlas remains available at
`light.shadow.map.texture`. A device missing a required capability uses that
packed map directly. With `renderTextureFormatPolicy = 'native'`, WebGL1
depth requests still reject the substitution.

The WebGL1 conversion uses powers of two to determine the binary16 step,
including the subnormal interval. It rounds halfway values to the even
neighbour. Receivers use the same arithmetic for comparisons. In temporary
development checks Chromium and Firefox each matched 61,440 values per
WebGL version, covering every binary16 interval from zero to one, its lower
endpoint, midpoint and both adjacent Float32 values around that midpoint.

Both browsers passed 48 WebGL1 scenes with RGBA16F and the same 48 with
the extension hidden. Uniform and PSSM directional, spot and projected
point shadows covered additive and modulative modes, two slopes and two
camera projections. Each scene retained an occluder and matched the unshadowed
self-reception control across 225 pixels in each of the main and XML texture
views. Each browser also passed 120 checks for two-light publication, failed
attachment validation and retries. CPU selection checks covered 1,636
assertions across storage policies, extension sets and precision reports.

## Texture-shadow storage (development 2026-12-11)

`<shadows useDepthTexture="true|false">` selects storage when a
`<shadowTextures>` child is present. If the attribute is omitted, the child
uses the block's `selfShadow` value, which defaults to true. A block without
the child uses the constructor's luminance default. Malformed booleans are
rejected during XML preflight. Stencil and disabled techniques allocate no
scalar shadow maps. [Reader and storage selection](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
[Constructor defaults](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxTypes.hpp)

| Source storage | Three.js representation | Standard material sampling |
| --- | --- | --- |
| `PF_FLOAT16_R` (OpenGL) | WebGL2 R16F or converted WebGL1 RGBA16F, nearest filtering | Compare normalized caster and biased receiver depths at binary16 precision with native PCF. |
| `PF_FLOAT32_R` (other source names) | WebGL2 R32F or converted WebGL1 RGBA32F, nearest filtering | Compare unpacked caster and biased receiver depths at binary32 precision. |
| `PF_L8` | WebGL2 R8, nearest filtering | Sample a projected caster mask. Background is 1 and caster coverage is 0. Modulative shading applies the configured tint and fade. |

The renderer first generates its normal packed caster atlas. A GPU pass then
publishes depth or coverage into the selected scalar format, including all
PSSM tiles. Caster animation, alpha testing and standard shadow material hooks
run in the original pass. Owned receivers choose the matching scalar or packed
sampler per light, sharing the native sampler slots. Native materials outside
the configured graph retain access to Three.js's packed atlas. Source fixed-
function projection and application caster/receiver programs remain separate
from [source depth precision](#source-depth-precision). [OGRE 1.8 texture shadows](https://www.ogre3d.org/docs/manual18/manual_72.html)

For R16F, publication and standard receivers round normalized depths to nearest
binary16, with ties to even. This includes subnormal depths. The receiver
rounds after the light's depth bias. Depths in the same representable bin
compare as equal. The existing camera-frustum tests operate on unrounded
coordinates. The same comparison serves cascaded, projected and radial
samplers, including custom receivers that use the standard shadow chunks.
[GLSL ES 3.00](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf)

In Chromium, 155 inputs around binary16 thresholds, the smallest subnormal
and the far depth matched the expected GPU rounding and R16F attachment
values. Depth coordinates beyond the far plane kept their original receiver
values. A before/after replay of 45 scene configurations and 180 total
frames corrected six visible caster pixels in directional and spot views
and retained all twelve independently observed projected depth shadows.
The R8 control retained all 420 sampled values across both `selfShadow`
settings. The grouped and animated receiver fixtures now place their casters
farther along the incident light direction so the two surfaces occupy
different R16F bins while their projected positions stay fixed.

For R16F PSSM, 72 XML configurations matched the same native single-tile
projection exactly, both on screen and in the XML render texture. The 144
comparisons covered directional, spot and point lights, two through four
splits, perspective and orthographic views, both coordinate policies and
additive and modulative modes. Each configuration showed an independent
caster-removal difference. Chromium reported no shader or WebGL errors.

`getOgreShadowTexture(light, renderer)` returns the last published
loader-owned texture for an active light. A shader adapter can inspect
`texture.userData.ogreShadowMode`, `ogreShadowSourceFormat`, and
`ogreShadowStorageFormat` on scalar textures. The result is generated during
rendering and can be undefined before the first successful frame or after
the light leaves the budget. The native r160 map remains at `light.shadow.map`.
Textures are borrowed by callers and released with the loaded result.

`renderTextureFormatPolicy = 'native'` rejects unsupported scalar formats.
`'convert'` uses RGBA8 for a luminance mask on WebGL1. It selects
[RGBA16F](#webgl1-half-float-shadow-depth) or [RGBA32F](#source-depth-precision) for compatible WebGL1 depth
requests and retains packed sampling when scalar storage is unavailable. The additional full-atlas
publication costs one target and one GPU draw per updated selected light.
Native storage is checked against the actual framebuffer on allocation.
[WebGL floating colour buffers](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/)
[WebGL half-float colour buffers](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_half_float/)

Development checks cover all three light families, all four texture techniques,
uniform and three-cascade maps, five XML default/explicit choices, caster removal,
forced reallocation and teardown. The 120 combinations completed 481 Chromium
frames with 1,362 successful checks and no WebGL or shader errors. A separate
34-check probe verified WebGL1 conversion and native-policy rejection, two
independent renderer contexts and a public XML renderTexture. The original
receiver recipe also passed 432 native pixel comparisons.
Mixed R16F/R8 lights with two and four cascades passed 30 more checks across
the three light families, including program-capacity changes and light order.
The CPU probes passed 90 checks for malformed and overridden settings, source
defaults and program-cache invalidation.

PSSM slices now retain the update methods of prepared reflection cameras.
This keeps the raw inverse view separate from the eye/orientation carrier
after cloning and refreshing a slice. Across 72 slices, 360 CPU assertions
verified the two matrices, untouched source projection and replacement slice
depth rows. An XML reflected renderTexture probe passed 48 checks across all
three light families, both camera projections and both scalar formats. Each
case produced a visible caster-removal difference with zero WebGL errors.

## R16F filtering on sloped receivers

The WebGL2 R16F sampler solves the receiver depth gradient in light-space UV.
Each PCF tap evaluates the biased depth at the centre of the texel fetched,
including taps clamped to the active PSSM tile. Screen-space derivatives are
evaluated before visibility and split decisions. Cascades derive their
gradient from per-split projected varyings, or from the shared position and
normal derivatives on the fragment projection path.

The comparison accounts for the rasterizer's subpixel precision reported by
WebGL. This absorbs depth differences from rounding shadow-map XY during the
caster pass. Nearly singular projections use the central receiver depth.
Final R16F comparisons use binary16 rounding. R8 coverage keeps its mask comparison.
[Receiver-plane depth comparisons](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/cascaded-shadow-maps#calculating-a-per-texel-depth-bias-with-ddx-and-ddy-for-large-pcfs)
[OpenGL rasterization precision](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf)

Development verification covered 36 configurations per run across directional,
spot and projected point lights, uniform and PSSM projection, two viewer
projections and three receiver slopes. Chromium using each PSSM shader path
and Firefox/Mesa each matched the red channel of 16,200 reference pixels
across the main view and XML render textures. All 108 configurations
retained an independent projected shadow witness. The runs reported zero
shader and WebGL errors.

WebGL1 retains native packed-depth and RGBA8 luminance alternatives. Projected
point, PSSM and OGRE attenuation shaders use constant-index uniform lookups
in GLSL ES 1.00. Independent WebGL1 runs cover both light modes and formats,
three light families, two projection setups and two receiver slopes. All
48 configurations retain their shadow witness in the main view and the XML
render texture.

Long projections can still place separate surfaces in one binary16 bin.
Grazing surfaces and silhouettes remain bounded by shadow-map resolution.
PSSM may exclude geometry outside its fitted caster volume. OgreMax's
bundled 2.6.3 help documents caster/receiver material selection. Those
explicit adapters retain control over custom shadow programs.
[OGRE depth biasing and material example](https://ogrecave.github.io/ogre/api/latest/_shadow_mapping_ogre.html)
[OgreMax 2.6.3 distribution](https://xiazai.zol.com.cn/detail/46/457689.shtml)

## PSSM split rendering (development 2026-10-07)

The recovered [OgreMax setup reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
and pinned OGRE [PSSM](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupPSSM.cpp)
now drive `type="pssm"`, not metadata-only acceptance. Copyright dates are not
proof of an exporter-version contract. Shared CPU decoding validates replaced,
inactive and disabled definitions before resource requests.

| XML field | Source default and implementation |
| --- | --- |
| `splitCount` | 3; signed integer at least 2, bounded by real atlas/uniform capacity before count-sized allocations |
| `splitNearDistance`, `splitFarDistance` | 100 / 100000 source units; positive ordered Float32 distances |
| `splitReduction` | 0.95; logarithmic/uniform blend lambda, validated in [0,1] |
| `splitPadding` | 1 source unit; subtract from internal near and add to internal far, not outside endpoints |
| `useAggressiveFocusRegion` | True; retains the established relaxed/aggressive positional B policy |

Endpoints and split arithmetic follow source Float32 operations. Nonfinite or
collapsed boundaries, nonpositive padded near planes, malformed integers,
negative padding and invalid lambda reject explicitly. This deliberately strict
human-error policy is not a claim that upstream asserts every malformed token.
Padding affects caster frusta; receivers select contiguous unpadded camera-eye
intervals, including the final far endpoint when all splits are allocated. Source unit conversion and camera
clip scale are applied consistently. Outside the source interval is unshadowed.

Detached slices retain the active camera family, view, XY/off-axis footprint and
parent without mutating the live viewer. Each light/split uses the existing
source default/bounds/focused consumers and LiSPSM. Unlike the standalone later
reader's simple factor zero, PSSM retains constructor factors 5,1,0, with additional
splits zero, simple NOpt and constructor alignment threshold 0.451 radians.
Every camera/projection is staged before publishing materials/controllers.

Directional, spot and projected-point lights draw native viewports into a
square-grid atlas per selected light. r160 caches the projection uniform by
[camera identity](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js):
changing one camera's matrix is insufficient. Each viewport therefore binds a
distinct owned camera, and reinstalls its detached prepared matrix after native
first-allocation resets. Camera identity, prior projection/parameters and atlas
layout restore only while still owned; application replacements/edits survive.
The original borrowed camera and live viewing camera are not cascade carriers.

Owned standard receiver variants select the split after native deformation and
sample its independent world-to-depth projection. Native shadow-matrix identity
matches sorted light uniforms, not names or scene traversal order. Normal/depth
bias and the installed native PCF kernel remain active. Comparison taps clamp
to tile texel centres so they cannot leak into a neighbouring cascade. Native
unmarked lights retain their samplers, including projected/native point mixing.
Per-draw program capacity follows visible marked lights, with independent
per-light counts/grid sizes and padded matrix/range arrays. Different split
counts in an enclosing scene no longer index incompatible programs. Capacity
changes invalidate only the owned receiver program; its cache key follows the
capacity, and live getters follow cached-program reuse. Uniform preflight covers
the cascade arrays/mode/layout lower bound, not every arbitrary GPU program's
additional uniforms. Foreign casters still require their projected depth policy.
Neither global ShaderChunk nor borrowed material hooks/cache keys are changed.
The source native-spot lighting expansion now composes with modulative shadows:
additive masking is removed once without discarding the imported cone policy.

Development qualification, not formal coverage or a release certificate:

- 8,630 CPU checks, 216 public configurations and 1,188 checked slice intervals
  pass across all light families, both view projections, strictness and units,
  malformed/replaced fields, atlas/uniform preflight, unchanged inputs,
  setup switching and restoration. Another 198 controls prove distinct camera
  identities, allocation-reset recovery, prior fitted-projection restoration
  and preservation of application camera replacements.
- Initial GPU controls exposed stale later-tile projections. The camera-identity
  correction then passed 27 exact nonempty single-projection controls and 27
  caster-removal shadow witnesses, 108 draws, GL0/no browser or shader errors.
  A prior control callback also incorrectly refit its intended single-view
  projection; disabling that callback corrected the comparator, without changing
  assertions, implementation or pixel tolerance.
- At this stage the unchanged native-spot, modulative and plane-optimal suites
  passed 26/26. The October full replay had 674/707 passing, 33 failures and
  no skips. See the [current suite](XML-COVERAGE.md#existing-suite-follow-up).
- The expanded run completed 3,456 ordinary draws and 1,728 public XML RTT
  draws: all 1,296 reference shadow-removal witnesses and all nonempty frames
  succeed, with GL0/no browser or shader errors. Exact native vertex-coordinate
  comparisons are 848/864 ordinary and 424/432 RTT, **not PASS**. The 24 failures
  repeat one RGB pixel in two directional/unit-converted boundary fixtures.
  Their atlas tiles match independent single-map packed depth byte for byte;
  arithmetic-location differences (fragment world projection versus native
  vertex projection/interpolation) remain a qualification boundary, not missing
  caster drawing. A separate independent single-projection fragment-coordinate
  reference passes the four representative technique/boundary cases exactly,
  without a tolerance increase or changing existing test assertions.
- Mixed-count 2/3/4 directional scenes, both orderings/projections/units, pass
  16 exact independent per-light fragment-coordinate controls and 16 shadow
  witnesses, 64 draws, GL0. Another 21 CPU controls verify capacity/cache-key
  transitions, uniform padding, per-light layout, preflight and callback retention.
  The same mixed-count native vertex-coordinate comparison was only 8/16 exact;
  its one-pixel differences are retained, not reported as a native parity PASS.
  A subsequent all-family 27-case recipe on the dynamic-layout implementation is
  26/27 exact, with 27 witnesses, for both native and fragment-coordinate controls;
  the remaining one-pixel directional case is still unqualified. A local-UV
  texel-floor experiment did not solve the original boundary cases and was
  removed; the implementation retains the installed native PCF kernel.

## Per-light shadow texture budgets

The [OgreMax reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L2400)
passes the global texture count to the scene manager. The [OGRE 1.8.1
manager](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreSceneManager.cpp#L6256-L6320)
walks the ordered eligible lights until it runs out of textures. The
[per-type limits](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/include/OgreSceneManager.h#L2854-L2868)
default to one each. The reader does not automatically increase these
limits when it creates a [PSSM setup](https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/src/OgreShadowCameraSetupPSSM.cpp#L101-L128).

Select the budget before loading. This is a source application setting
outside the XML grammar. It has no effect on DotScene.

```js
import {
  OgreMaxLoader, renderOgreScene, getOgreShadowTexture, getOgreShadowCascades
} from './OgreMaxLoader.js';

const loader = new OgreMaxLoader();
loader.sourceRenderSystem.shadowTextureCountPerLightType = {
  directional: 3, spot: 2, point: 1
};
const scene = await loader.load('room.scene');
const view = scene.getObjectByName('view');
const sun = scene.getObjectByName('sun');
scene.userData.configureOgreShadows(renderer, view);
renderOgreScene(renderer, scene, view);
const texture = getOgreShadowTexture(sun, renderer);
const layout = getOgreShadowCascades(sun, renderer);
```

| Configuration | Effect of XML `shadowTextures/@count` |
| --- | --- |
| Option omitted | One full atlas per light, retaining the existing Three.js behavior |
| Empty object | One tile per eligible light, even with multiple XML PSSM splits |
| Per-type counts | Integrated PSSM draws leading splits up to each type's limit and the remaining global count |

The option accepts positive integers up to 65535. Missing keys default to
one. The global count may be zero. Non-integrated techniques and ordinary
single-projection setups use one tile in source mode. If an actual grant
would read beyond the XML split array, configuration raises `E_RANGE` before
changing lights. Device checks use the active atlas grids. Previously drawn
maps can remain allocated while a light is ineligible. Its publication is
removed when the view changes. Re-entry recomputes the layout.

With the example settings, a count of four and three XML splits, a sun
followed by a spot and a point receives three tiles, the spot gets one,
and the point gets none. If the sun leaves the camera layers, the spot
can take both its tiles and the point takes one. The receiver uses the
original split boundaries, even when only a prefix fits. The upper endpoint
of a partial prefix belongs to the missing split. Receivers outside the
allocated intervals remain lit. Caster padding still uses the original
neighbors. Three.js packs the granted tiles into one atlas per active light.
The XML size is per tile. The atlas may contain an unused grid cell.

Custom receivers can read the last completed layout and texture together.
The getter provides the original `splitCount`, a `complete` flag, grid
`columns` and `rows`, and an array of allocated `splits`. Each entry has
unpadded `near` and `far` depths, a detached world-to-unit-tile matrix and
a normalized lower-left viewport. For a world position, multiply its
homogeneous vector by the matrix, divide xyz by w and map xy with
`uv * viewport.zw + viewport.xy`. The z coordinate is the comparison depth.
The caller owns filtering, bias, comparison and the independent copies.
Missing or stale images and non-PSSM lights have no layout. Failed caster
draws invalidate the batch. XML target views have their own publications
and restore the enclosing view even on failure. This API exposes layout
information for external programs without translating their shader code.

## Later-reader camera controls (development 2026-10-07)

The pinned [OgreMax reader](https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp)
bears the 2010 copyright, not a verifiable exporter-version declaration. Its
`LoadShadowCameraSetup` controls now feed immutable CPU descriptions, environment
preflight and actual directional/spot/projected-point shadow projections:

| XML control | Executable meaning |
| --- | --- |
| Absent setup child / absent type / explicit empty type | Uniform / LiSPSM / uniform respectively; case-insensitive type values are not trimmed |
| `useAggressiveFocusRegion`, default true | Point/spot B starts from V intersect S before extension toward the light; false starts from complete bounded V. Both then clip by S and L. LVS and directional focusing are unchanged |
| `useSimpleOptimalAdjust`, default true | Simple or geometric NOpt; this reader explicitly sets factor zero in simple mode, disabling perspective warping but retaining focus |
| `optimalAdjustFactor`, complex default 0.1 | Complex NOpt is near + sqrt(z0*z1)*factor*tweak. Explicit factors in simple mode are validated but ignored, as in the reader |
| `lightDirectionThreshold`, default 0.45102624 radians | Alignment tweak uses the source raw camera/light dot product and this angle, not a hard-coded threshold |
| Child `planeX/Y/Z/D` | One complete child plane definition, missing components using source up-axis/zero-D defaults. Any explicit child coefficient wins over the older outer-shadows compatibility definition |

The complex implementation follows pinned OGRE [LiSPSM](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupLiSPSM.cpp),
[plane transformation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgrePlane.h)
and [ray/plane intersection](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreRay.h).
It transforms the eye-facing plane as a full inverse-transpose homogeneous
covector, not an affine normal; projected light-space endpoints are unprojected
to eye space. Opposite endpoint signs select unwarped focus. A parallel Y ray
uses the source zero-vector fallback. Nonpositive/nonfinite optimal distance
selects identity, while invalid finite projection arithmetic requests the
validated default camera. The zero-angle alignment denominator therefore never
installs NaN matrices. Complex mode can remain finite with an infinite view far
when its actual clipped body is finite; this is not an unbounded-frustum guarantee.

All supplied booleans/scalars, including replaced/disabled/inactive definitions,
validate before resource effects. Float32 overflow rejects; negative adjustment
is not arbitrarily clamped, since its resulting NOpt decides whether to warp.
Plane defaults/conversion and active-plane nondegeneracy remain the scene owner.
Setup controls apply through existing owned projections, material restoration
and native first-allocation/reallocation hooks, without global shader changes.

The 2008 reader instantiated constructor defaults (simple factor 0.1); these XML
defaults now follow the recovered later reader instead. Direct `lispsmWarp`
callers retain constructor defaults unless options are supplied. There is no
unverified automatic inference of an exporter version from the copyright year.

Development probes, with formal tests/coverage still deferred:

- 736 CPU checks and 90 public configurations pass: all light families and both
  view projections, default/empty/type spelling, malformed overwritten fields
  before material requests, hand-derived complex matrices, negative/zero factors,
  infinite far, zero-angle/crossing-plane fallbacks, unchanged inputs, child-plane
  precedence, setup switches and failed-direction state preservation. A positional
  fixture changes B from seven to eight vertices when aggressive focus is disabled,
  while LVS is identical.
- 432 exact nonempty Chromium/WebGL comparisons pass against detached native
  camera/material controls, across nine policies, both strict/coordinate/view
  modes, all three light families and first allocation/forced reallocation.
  Each additionally changes when casters are removed and the map regenerated:
  432 actual shadow witnesses, GL0/no browser errors. Controls use the same
  separately CPU-checked geometry kernels, but bypass XML settings decoding and
  scene configuration; this is not an independent OGRE binary renderer comparison.
- An additional 432 ordinary public XML RTT frames match independent native
  target rendering exactly: 864 total nonempty comparisons, including 432 RTTs,
  with GL0/no browser errors. The controls use each RTT's actual source-family
  view and independently prepare the control light's projection. An initial
  comparator reused a different native camera's inverse-view/NOpt fit, producing
  28 spot/orthographic pixel mismatches; matching the active source view fixed
  the comparator without changing implementation, assertions or tolerances.
  These are ordinary RTTs, not reflected-target or arbitrary-program qualification.
- An initial no-witness recipe was not accepted: toggling the renderer's shadow
  enable flag alone did not invalidate its cached material program. The corrected
  witness removes casters and regenerates the map, without changing test assertions.
- The unchanged full suite is 674/707, 33 failures, including two new first
  discrepancies from empty-type and simple-factor assumptions. JSDoc builds.
- The existing projected-point browser recipe passes unchanged, including moving
  caster pixels, native/projected ordering and restoration to six cube viewports.

These controls do not qualify all GPU programs, reflected RTTs, unbounded bodies,
clone/runtime reconstruction, depth storage or complete exporter grammar. PSSM
has its separate current implementation/evidence section above.

## Integrated source camera frames and cold allocation (development 2026-10-07)

All four XML texture-shadow setups now distinguish the camera's source eye,
raw derived quaternion direction, clipping units and inverse view. Ordinary
imported cameras and detached reflected imported cameras retain source direction
magnitude; their clipping values already use output-world units. Native application
cameras retain their existing normalized direction and forward-column clip scale.
The common helpers feed directional/point aiming, spot clipping, focused far-depth
planes and extrusion, LiSPSM alignment/distances, plane-optimal footprints,
camera-specific bounds, shadow-budget selection and modulative fade distances.

This separation follows pinned OGRE [default shadow setup](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetup.cpp),
[focused setup](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupFocused.cpp),
[LiSPSM](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupLiSPSM.cpp)
and [Camera](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp).
Camera::forwardIntersect anchors rays at the derived eye, while
[Frustum corners](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreFrustum.cpp)
use inverse(view). Plane-optimal no longer unprojects through the distinct reflected
orientation carrier. LiSPSM requires the raw view to be invertible, not that carrier.
A direct source counterexample has near 0.2, whereas the former inverse-view
column-length policy produced 0.28284271247461906. A reflected carrier determinant
of approximately 4.93e-32 coexists with an invertible view determinant of -0.5.

Real WebGL checking also reproduced a separate first-frame defect: native r160
[WebGLShadowMap](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js)
calls updateProjectionMatrix when allocating/reallocating a map, overwriting a
directional focused/LiSPSM projection copied only during configuration. Both setups
now install the owned prepared projection again through updateMatrices. The shared
projected controller supports orthographic extents/zoom and restores only still-owned
parameters; it does not add perspective-only FOV/aspect fields to an ortho camera.
Uniform fallback remains available for empty/degenerate focused bodies. Existing
explicit configureOgreShadows initialization is still required before automatic
frame callbacks are installed; this is not a newly implicit scheduling API.

Transient verification, without editing formal tests or coverage gates:

- 18,136 CPU scalar/ownership checks pass: scene/model cameras, both projections,
  vertical/ordinary directions, rotated/scaled parents and ordinary/X/Z/nonunit-Z
  reflected views; 570 public light/setup configurations match native-camera
  controls with independently computed raw direction/eye and clip units. Six
  matching plane-optimal range rejections remain boundary checks, not projections.
  Eight views have a near-singular orientation carrier. Additional checks prove
  the old-policy counterexample, projection reset/reinstallation and ownership-
  preserving orthographic parameter restoration.
- 834 exact WebGL comparisons pass: 372 ordinary/detached-reflection frames,
  372 forced shadow-map reallocations and 90 ordinary public XML RTT frames.
  Controls use the same native projection family, explicit inverse view and
  independently computed source eye/direction. All compared controls are nonempty;
  84 baseline frames additionally change when the invisible colour/depth caster
  is removed, witnessing actual shadows. Twenty-four fixture scenes have a
  near-singular carrier. Twelve matching plane-optimal range failures are recorded
  separately. No GL or shader errors occurred.
- Initial GPU comparisons without explicit shadow initialization had no shadow
  witnesses and were not accepted as shadow-rendering evidence. Initialized
  comparisons exposed eight first-frame directional focused/LiSPSM mismatches;
  repeating the same camera and tracing native allocation established the actual
  projection reset. The corrected replay does not warm away those failures.
- The existing point-shadow browser recipe passes. The unchanged full CPU suite
  remains 680/707, with 27 failures and no skips; JSDoc, syntax and diff checks pass.

This qualifies the integrated camera/setup/allocation subset, not complete shadow
source/version/device parity, reflected RTT clipping/winding combinations, every
controller/material topology, native clone/JSON reconstruction or full OgreMax XML.
Formal regressions and exhaustive coverage remain deferred at the user's request;
the final V2 release and unresolved spatial XML grammar gates remain open.

The [stencil development foundation](STENCIL-SHADOWS.md) now prepares finite
caster volumes, native two-pass counting materials and an active-framebuffer
counting/modulation primitive and modulative scene queue controller with
conservative finite clip/range guards and owned fixed-function restoration.
Explicit perspective homogeneous-infinite streams and optional per-fragment
far-depth closure (including native log depth) are also implemented but unqualified;
orthographic infinity and complete source controller integration remain open.
XML stencil names now select real complete-frame routes through renderOgreScene,
also used by XML RTTs. A single native render rejects registered stencil scenes.
This is still not full source/device/combination parity; new tests remain deferred.

The [technique/receiver-partition follow-up](SHADOW-RECEIVERS.md) now qualifies
source RGB/depth/first-pass collection selection, per-slot automatic receipt,
blended solid custom overlays, skipped transparent collections and owned retry/
restoration. Ten CPU regressions and 432 imported/432 native WebGL frames cover
these cases; stencil, caster/queue/order/all-version combinations remain open.

## Point-shadow rendering and XML uniform/planeoptimal

Three.js r160 uses six point-shadow viewports, radial MeshDistanceMaterial
depth and cube-atlas sampling. OGRE's view-oriented point projection cannot
be installed by changing only a camera matrix. `projected-point-material.js`
now supplies separate internal receiver/caster variants: marked point texture
matrices select projected getShadow sampling, while unmarked matrices retain
native getPointShadow sampling. The marker is a WeakSet identity, never a light
name or a guessed XML index. Receiver modes read the renderer's actual
pointShadowMatrix uniform ordering; a caster reads the active r160 distance-
material light association. No near/far value is repurposed as a hidden marker.
Native point light type, attenuation and physical illumination remain unchanged.

These helpers preserve caller material identities through owned clones,
compile/cache hooks, deforming/alpha/clipping shader paths and untouched global
ShaderChunk. Standard shadow-mask/light-loop calls already expanded by a caller
are also redirected; arbitrary hard-coded GPU programs are not translated.
Incompatible caster shader adapters fail explicitly. The controller must still
mark cloned matrices and clear markers when restoring native shadow state.

`npm run test:browser:point` qualifies a Phong receiver and standard distance
caster with projected green and native red point lights. Moving only the
projected caster restores green at the old shadow and removes green at its new
shadow while preserving the native red mask. Reversing native light-array order
keeps those pixels; restoring six viewports and a correctly sized native atlas
also preserves them. Page/shader errors and gl.getError() are checked. CPU tests
cover hook/cache identity, live mode changes and malformed adapters. This recipe
has both a direct production-controller case and a public `parseAsync` XML case.
The latter imports the point light, receiver and moving caster from XML, with
OGRE colour/attenuation conversion, and mixes them with a native external point
light. Asserted red/green pixels qualify shadow motion and renderer light-order
changes; the imported projected map has one 512-square viewport. This also caught
and fixes a GLSL shadow-factor redeclaration under multi-light loop unrolling:
each attenuation shadow factor now has a local block scope.
Its preparation exposes detached planned frame extents without changing shadow
state. A successful commit installs one square viewport, identity view, the
source-derived projection/frustum and the projected sampling marker. Native
viewport and extent identities are saved once across active-view changes;
restoration clears the marker and returns owned layouts to six native viewports.
Application hook/layout replacements and edited extents are preserved. CPU
tests check prepare/commit separation, small-footprint retention, projection
reapplication after native allocation, view changes, texture bias coordinates,
restoration and independently replaced layout fields. The detached
`planeOptimalNativeFrameExtents` result permits preflight of the larger native
atlas before restoration. Neither helper allocates or resizes shadow maps.
The XML configuration now binds this controller and prepares owned receiver and
distance-caster variants before changing renderer/camera/material state. Cached
variants are reused; source material replacements and in-place array edits are
respected. Caller distance materials must be MeshDistanceMaterial, including an
XML caster adapter's distance companion. Switching setup/technique or removing
the selected point light restores owned source materials and native map extents.
Device limits use planned extents, so a valid square map is not rejected using
the previous native cube size; restoring a larger cube is validated before any
mutation. New material allocations/cache entries roll back if a later clone
fails, leaving already configured resources and receiver overlays intact. CPU
tests cover allocation contexts present/absent, default/adapted casters, material
arrays, overlay/modulative hooks, invalid/null distance adapters, retries,
small-footprint retention and selected/unselected atlas limits. Positive point
pixels currently qualify the additive Phong/plain-plane case only; modulative,
overlay, deformation, alpha/clipping and broader lifecycle render cases remain.
Point LiSPSM integration is qualified for the concrete cases described below.

XML point `uniform` (also the default without a camera-setup child) now uses
OGRE's 120-degree square perspective instead of a native cube atlas. It aims at
`viewPosition + viewForward * shadowCoverage * offset`; coverage is source XML
`farDistance`, or 300 times world view-near distance. Near clipping follows that
view; far clipping independently follows source attenuation range converted to
output units. For native application lights lacking source range metadata, the
output-unit Three.js distance is used. Source Y up switches to Z for an exactly
vertical aim. CPU tests have a hand-derived projection matrix, explicit/default
coverage aims, unit conversion and parented/orthographic views, vertical aims,
invalid typed metadata, clipping boundaries, coincident targets and numerical
overflow. Public XML unit conversion, active-camera preflight and disable
restoration have loader assertions. Owned typed camera parameters restore across
uniform/plane-optimal/disabled transitions, preserving caller edits.

Range zero uses the pinned OGRE `q = 0.00001 - 1` and
`qn = near * (0.00001 - 2)` perspective coefficients; all installed matrices
remain finite even after Three.js allocation calls its native camera update.
The point WebGL recipe proves moving shadows and mixed native light ordering
for explicit and default uniform XML setup under OGRE lighting. A third case
qualifies infinite projected depth using `lightingMode='three'` and zero native
decay: OGRE attenuation range zero otherwise suppresses illumination, so this
case is not claimed as OGRE zero-range lighting equivalence. All three assert
120-degree FOV, clip metadata, one square viewport, pixels and no GL errors.
Axis/roll conversion, deforming geometry, more materials and technique/view
combinations remain separate qualification work.

XML point `uniformfocused` now applies the same source positional B/LVS
construction as spots, starting from the source 120-degree point camera:
`B = ((V intersect S) + lightPosition) intersect S intersect L`, with the
default aggressive scene clipping. Oriented light space and unit-cube fitting
produce the custom projection; empty bodies retain the source uniform camera.
The public-loader CPU fixture uses explicit expected scene bounds and verifies
all three clip extrema at -1/+1, unchanged light-relative view, native-update
protection, separate geometry-bound and active-view refits, uniform/disabled
restoration, empty fallback and invalid-transform/aim preflight. Renderer and
owned material/camera state remain intact on those failures. A public XML WebGL
case proves a moving plain caster with OGRE illumination, correct square map
and mixed native/projected point light ordering without GL errors. More
materials, deformations, axis/roll conversions and infinite/clipping-boundary
pixels remain unqualified. Source is the positional branch of the
[pinned focused setup](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupFocused.cpp).

Historical constructor-default implementation (superseded by the later-reader
policy above): XML point `lispsm`, including then-equivalent omitted/empty types,
warped the positional
B/LVS body before unit-cube fitting. Point `normal` defaults to -Z and preserves
the last raw OgreMax vector (DotScene uses the first). Its derived direction
uses parent orientation, not parent scale, light-local rotation or shadow-camera
aim. This follows the pinned [OGRE Light implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp).
The source LiSPSM dot product retains that magnitude, so a nonunit normal may
produce an alignment tweak above 21. Directional/spot XML alignment now follows
the same source raw-normal rule, independently of target position. CPU tests
verify final/default/dialect normals, clone isolation, parent orientation versus
scale/local rotation, malformed overwritten values and invalid-direction
preparation preserving the renderer and previous projection. The public XML
configuration test proves that raw-versus-unit magnitude changes the warp
without changing target position; static directional/spot WebGL fixtures use
nonunit normals and retain their asserted dark/lit pixels. Native application
directional/spot lights without XML metadata keep target-derived unit direction.
Directional shadow aiming additionally uses this source direction for uniform
camera orientation, focused caster extrusion and plane-optimal's negated
homogeneous pinhole. Four public-loader CPU setup cases verify matrix invariance
under nonuniform parent scale and light-local rotation, effective parent rotation,
unchanged normals/targets and invalid-direction preservation. Four paired WebGL
cases preserve dark/lit shadow pixels under scale/rotation changes. Native
illumination, broader spot clipping/roll and full source visible-bound equivalence remain
separate work; the shadow-camera fix does not establish lighting parity.

A hand-derived raw-normal warp and public-loader CPU fixture prove default
selection, all clip extrema, unchanged view, differences from unwarped focusing,
normal changes, receiver-bound and view refits, native/material restoration and
invalid-direction preparation preserving configured state. Four public XML
WebGL cases (explicit, omitted, empty and nonunit normal) prove moving-caster
pixels, mixed native/projected light ordering, square maps and no GL errors.
These cases do not qualify all deformations, materials, axes, clipping limits
or technique combinations.

## Current texture techniques

A missing or empty `shadows/@technique` selects `none`. Texture modes read
the caster name from the final `shadowTextures` child, including an empty
value that clears an earlier name. Non-integrated texture modes also use
the final receiver name. Stencil and disabled modes have no texture-shadow
material dependencies. DotScene activates the first shadow block, so later
blocks do not trigger requests. [OgreMax LoadShadows](https://raw.githubusercontent.com/ungod/Racing-Game/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)

Nested imported XML nodes compose orientation/scale separately, so their child
light positions already avoid ordinary Three.js matrix shear. A two-level
90-degree rotation/nonuniform-scale fixture independently derives (2,0,4),
while naive matrix multiplication gives (2,4,5). Moving the inner parent changes
the source position to (2,2,4), without changing the light-local position.
Public-loader CPU cases for point/spot and all four setups compare resulting
shadow matrices with independently flattened scenes under an asymmetric view.
Eight paired WebGL ShadowMaterial cases compare exact initial and moved pixels
under a symmetric view, isolating shadows from native illumination.

Do not require identical focused matrices for every symmetric view: the pinned
[nearest-LVS source selection](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupFocused.cpp)
retains the first strict depth maximum. Tiny equivalent-transform rounding can
change a tied choice and the map orientation. The fixtures prove the stated
positions and pixel cases, not universal tie/precision or texture-density parity.
Application-native/manual ancestry, broader transform arrangements and native
illumination remain separate qualification work.

Spot XML `uniform`, `uniformfocused` and `lispsm` now start from a detached
camera aimed along the parent-rotated normal. Inherited scale and light-local
rotation do not alter that direction. The owned projected controller protects
both pose and fitted projection from subsequent r160 target-based updates,
restoring owned parameters/hooks on removal. Native application spots without
XML metadata retain their target-based hook. Coverage remains full cone * 1.2,
capped at 175 degrees, and a square map.

CPU previews and three public-loader setup cases verify detached preparation,
camera matrices, scale/local-rotation invariance, effective parent rotation,
invalid-direction preservation and native hook restoration. Malformed cone,
size, perspective camera, clipping and float/aim-collapse limits fail before
commit. Three paired WebGL cases use a native ShadowMaterial receiver to isolate
shadow masks from the still-separate cone illumination. A caster hidden only
in the main view yields exact black/white mask pixels before/after scale and
local rotation changes. This does not qualify every receiver/material mode.
Spot XML clips now use active-view world near and converted source attenuation
range independently of shadow coverage. Zero range uses OGRE's finite infinite-
depth coefficients, with a finite inverse. XML spots require the active view;
native application spots without one retain the existing r160 clip policy.
A hand-derived perspective matrix, orthographic/scaled-view units, typed/limit
inputs and public-loader finite/infinite/refit/rollback/restoration assertions
qualify these paths. Six paired ShadowMaterial cases (each setup with finite
and zero source range) now check clip fields and exact black/white shadow-mask
pixels under parent scale/local-rotation changes. This proves projection, not
OGRE zero-range illumination equivalence. Roll, more clipping-edge pixels,
sheared source positions and broader material/technique combinations remain open.

`texturemodulative` now has a native Phong/Standard/Lambert/Toon material path.
It disables additive direct-light shadow masking, then multiplies outgoing
radiance by each shadow's colour-to-white mask. `colourShadow` defaults to black.
When present, omitted RGB components are zero per OgreMax `LoadColor`; a sparse
red XML colour is checked in the live shader uniform.
`fadeStart`/`fadeEnd` linearly fade that mask toward white using view depth and
the OGRE range `(shadowDistance + shadowOffset) * fadeFraction`. Supply the
active camera for initial configuration. Material variants preserve user hooks,
are cached per source, and are registered with resource ownership when available;
switching technique restores the original materials. Existing fog remains separate.
Replacing an object's material or its entire material array after configuration
is respected on the next update; switching shadows off restores that replacement,
not an obsolete earlier material. In-place slot replacement and array growth or
truncation also preserve application choices and unwrap unchanged owned variants.
Array reordering and duplication also unwrap existing variants rather than stacking
shader hooks. Nested application hook changes remain lifecycle cases to qualify.
The attenuation converter resolves materials beneath this owned layer and releases
it during activation/restoration. The next shadow configuration rebuilds variants
over the current attenuation state. Both activation orders and repeated cycles
are qualified with CPU shader assertions and real WebGL pixel checks; arbitrary
third-party material-hook composition remains outside that evidence.
Real-WebGL tests cover black/white/gray shadows and complete distance fading on
a Phong receiver, plus black/white masks on Standard, Lambert and Toon receivers.
Two coincident directional lights also verify constant total illumination with
zero/one/two shadow textures: after decoding sRGB pixels, gray masks produce
radiance multipliers of 1, 0.5 and 0.25. This proves multiplicative composition
for that case, not all mixed-light, partial-occlusion or transparency combinations.
Other material types, transparent ordering and multipass interaction remain open.
This initial path does not establish complete modulative compatibility.

Explicit `shadowCameraSetup type="uniform"` selects the default camera path,
case-insensitively as in OgreMax. An absent setup also uses that path; a present
setup without type defaults to LiSPSM, whereas explicitly empty type selects
uniform in the recovered later reader. Uniform directional/spot
projection is implemented; point lights now use OGRE's view-oriented 120-degree
projection as described above. Broader axis/material/viewport combinations
remain to qualify. Explicit `uniformfocused` constructs OGRE's clipped receiver
body and directional-light extrusion, or the convex-hull extension toward a
spotlight followed by scene/light-frustum clipping. Both feed a focused
projection on Three.js directional or spot shadow cameras. The active view is
required. Its fit is refreshed
when `configureOgreShadows(renderer, camera)` runs, including the installed
scene pre-render hook. Empty or degenerate focus volumes fall back to the
default camera. Static directional and spot scenes have numeric/matrix and
actual WebGL caster/receiver pixel checks for both `uniform` and
`uniformfocused`. Switching a spot from focused to uniform and back restores
its native perspective projection rather than retaining a custom matrix.
Current bounds are sampled from posed morph/skeletal vertices and live instance
matrices, without relying on cached instance boxes or including child
renderables twice. CPU tests cover moved instances, morphs, skinned meshes and
skinned lines. Moved native instances, morphed meshes and skinned meshes also
have WebGL pixel tests: each old shadow location becomes lit and its new
location darkens; the instance does so without refreshing its cached box.
Full source-visible-bounds equivalence and other renderable combinations
remain open. Point `uniformfocused` now has the source camera/body integration
and public loader/WebGL case described above; spot cone/range/unit cross-products remain to qualify.
Other unimplemented named setups fail explicitly even
outside strict mode instead of silently using a different projection.

LiSPSM uses the same source-derived B/LVS bodies, oriented light space and final
unit-cube fit as `uniformfocused`, inserting the perspective warp from the
[pinned OGRE implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupLiSPSM.cpp).
The historical 2008 reader constructed this setup without overrides. Direct
helper calls without options retain these constructor defaults; XML callers now
use the explicit later-reader policy above, not these simple-mode defaults:
simple NOpt, adjustment 0.1 and an alignment threshold of 0.451 radians:
`NOpt = (abs(nearestEyeZ) + sqrt(viewNear * viewFar)) * 0.1 * tweak`.
Above `abs(viewDir · lightDir) >= cos(0.451)`, tweak rises linearly from 1 to
21 at parallel/antiparallel alignment. The projected nearest point's X/Y and
the body's maximum Z locate the warp centre. View clip distances are converted
along the world-space camera forward scale. Infinite/nonfinite optimal distance
uses identity warp (unwarped focused mapping), an explicit defensive extension
to avoid the source formula's nonfinite projection; degenerate bodies or finite
arithmetic overflow retain the native-camera fallback. CPU tests check a
hand-calculated matrix, threshold boundaries, cube fit, input preservation,
malformed values, explicit/implicit/empty type equality and real setup/view
transitions. Static directional and spot WebGL scenes each have dark/lit pixel
assertions for explicit, omitted and empty setup types. Point LiSPSM has the separate positive cases documented above; dynamic
casters, more materials, camera units/orthographic/infinite-far rendering and
combined shadow techniques still need qualification.
The published OgreMax reader obtains optional `planeX`, `planeY`, `planeZ` and
`planeD` from the outer `<shadows>` element whenever a `shadowCameraSetup`
child exists. These legal finite numbers are now accepted and checked there;
they do not change `uniform` or `uniformfocused` projection. The recovered later
reader additionally reads child coefficients, which now take precedence as
specified above. `planeoptimal` uses these coefficients
for directional, spot and point lights, with a default normal from the source up axis
and D=0. Scene coordinate conversion rotates the plane and rescales its distance.
The active camera is required. Selected point lights use projected 2D sampling;
unselected lights restore their native layout, with device-limit preflight.

Use [getOgreShadowOptimalPlane](PLANES.md#live-reflection-and-shadow-equations)
to edit the active source equation. Each configuration derives its world
equation from the scene placement and any import conversion.

The internal `planeOptimalProjection` kernel now constructs the source
homography without fixing an arbitrary matrix coefficient. Projection along
light rays is `S = (plane · light) I - light planeᵀ`; the view projection times
S supplies the X/Y/W rows. The depth row places receiver-plane points at 0.99
and the source's perturbed finite reference at -1 (directional offset
`near * 100`, positional offset factor `near * 0.05 / abs(plane · light)`).
This follows the constraints in the [pinned OGRE implementation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetupPlaneOptimal.cpp),
using a closed-form construction instead of its linear solves. CPU fixtures
check plane X/Y, ray invariance, depth, light nullspace, a hand-derived
orthographic matrix, unit rescaling, homogeneous sign and degenerate/overflow
inputs. Inputs remain unchanged; undefined projections return null.

`planeOptimalFootprint` now unprojects near corners in source order
(top-right, top-left, bottom-left, bottom-right) and calls
`planeRayIntersections`. The latter follows [OGRE Camera's pinned forward
intersection algorithm](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreCamera.cpp):
finite forward hits have W=1; a parallel ray contributes W=0 only next to a
finite hit; a backward intersection contributes directions towards its finite
neighbours, previous before next. A wholly invisible view or camera on the
plane gives an empty footprint. Arithmetic overflow instead returns null.
No far clipping is added. Orthographic near corners use the same camera origin,
as the upstream camera implementation does, not an invented parallel-ray variant. CPU cases
check these rules, horizon X/Y constraints, parent transforms, plane-sign
invariance, off-axis views and finite numerical limits. Camera world caches
can refresh; input projection and transform properties remain unchanged.

`planeOptimalCameraProjection` now selects four footprint entries and swaps
the fourth with the first finite entry when needed. Its depth row reproduces
the upstream solver's affine XYZ constraints for the first three entries,
even if their original W was zero. The perturbed fourth entry is mapped to -1.
Numeric horizon cases prove this source detail; it must not be confused with
the simpler kernel's constant receiver-plane depth for an all-finite footprint.

`preparePlaneOptimalShadow` installs this world-to-clip projection with identity
shadow-view caches, the native texture bias matrix and a matching culling
frustum. Its hook prevents Three.js spot updates from overwriting the projection.
The scene pre-render hook recomputes it for each view. As upstream does, fewer
than four footprint points retain the previous camera. Switching to uniform,
focused or disabled shadows releases owned hooks/projections, preserving
application replacements. Preflight rejects zero normals, light-plane degeneracy
or numerical overflow before renderer changes. CPU lifecycle and six axis/unit
fixtures qualify these paths. Static directional and spot WebGL scenes each
have positive dark-caster/lit-receiver pixels. The public XML point fixture
qualifies a moving plain-plane caster and mixed projected/native light ordering;
deforming casters, horizon rendering, non-default
materials and combined shadow techniques still require rendered qualification.

Initial support covers `environment/shadows` with `technique="none"`,
`textureadditive`, `textureadditiveintegrated` or
`texturemodulativeintegrated`, plus `shadowTextures size`. In either integrated
mode, the loader creates native depth shadow maps but does not add an automatic
receiver pass or change the receiver material. Three.js built-in lit materials
sample their shadow uniforms; a supplied ShaderMaterial must implement its own
shadow sampling. MeshBasicMaterial, for example, remains unshadowed. The XML
`shadowReceiverMaterial` name is accepted but ignored in integrated modes, as
OGRE does not use its automatic receiver pass there; it does not trigger a
companion material-script request. `colourShadow` does not alter integrated
receiver output automatically. OGRE's caster colour texture and arbitrary
application shader semantics are not translated by this native depth-map path;
these differences remain release blockers for full integrated parity.
An application-supplied ShaderMaterial using Three.js light/shadow uniforms
and `getShadowMask()` has a dark projected-shadow pixel and a lit neighbouring
pixel in the browser suite. The material adapter can resolve its name from a
companion OGRE script containing `content_type shadow`, but the adapter—not
the built-in converter—must translate that directive and any GPU program.
After loading, call `scene.userData.configureOgreShadows(renderer, camera)` to configure
native PCF shadow maps. Object cast/receive flags retain their existing meaning.
The renderer belongs to the application, so loading alone does not change it.
Configuration checks complete shadow-atlas dimensions before changing renderer
state (point lights use a 4-by-2 atlas in r160). Existing targets are resized if
needed; repeated configuration at the same size preserves them.
Directional projections are prepared and validated for all lights before renderer
flags, receiver/caster overrides or shadow targets are changed. A malformed later
light therefore cannot leave earlier lights partially configured. This guarantee
covers validation failures, not exceptions raised by custom application hooks
or graphics-driver allocation during the commit phase.

Spotlight shadow cameras cover 120% of the full illumination cone, capped at
175 degrees, following OGRE's default shadow-camera setup. This updates native
SpotLightShadow.focus without changing the light's illumination angle. Cone
changes are picked up by the scene pre-render configuration.

Directional shadow cameras now use OGRE's default view-relative setup: a square
window with half-extent 300 times the view near plane, centered ahead of the view
by `shadowTextures offset` (default 0.6) times that distance. The camera is
extruded 10000 units against the light direction and truncated to texel steps
in light space. The orthographic far-zero depth approximation matches the
loader's imported orthographic cameras. A proxy supplies native shadow matrices
without altering the illumination's light or target transforms. With coordinate
conversion enabled, the fixed extrusion is divided by scene unitsPerMeter;
the active view's near distance is transformed along its world-space forward
axis, accounting for camera-parent scaling without an additional unitsPerMeter
division. Tests cover external cameras plus scaled and rotated camera parents;
singular forward scale is rejected. Sheared camera projections and complete
imported-camera WebGL combinations still need qualification.
Positive `shadows farDistance` overrides the default directional half-extent
and supplies the distance used by the forward offset. It is converted from source
units when coordinate conversion is enabled. Zero retains the automatic window.
Point coverage and focused/LiSPSM/plane-optimal cases are described above;
broader projection/material combinations remain unqualified. OGRE's additive
texture path explicitly disables receiver fading: valid finite fadeStart/fadeEnd
attributes are accepted without modifying scene fog or shadow intensity.
Modulative fading is implemented separately by the material path described above.

`selfShadow="false"` disables shadow reception on casting objects, while ordinary
non-casting receivers continue to receive shadows. This follows OGRE's texture
shadow render-queue policy; it is not a per-triangle self-intersection filter.
Reconfiguration restores receiver flags previously overridden by the loader
before applying the new policy, including when technique becomes `none`.

Within one `<shadows>` block, repeated `<shadowTextures>` children now update
only their supplied attributes: size, count, offset and fade settings carry
forward otherwise. Repeated `<colourShadow>` and `<shadowCameraSetup>` replace
the previous colour/setup in XML order. CPU tests check the live material colour
uniform, final map size and budget, final setup selection and malformed earlier
blocks. Multiple sibling `<shadows>` blocks also follow XML order. Each outer
block starts with fresh technique, texture, colour, self-shadow and camera-setup
defaults; the final block selects the active settings. A positive `farDistance`
previously applied by an active block persists in the OGRE scene manager when
later blocks omit or set zero, even across a disabled block. The parser restores
the preceding configuration if a later block is invalid. CPU tests inspect real
directional shadow-camera dimensions, map sizes, light budgets and a disabled
final state. WebGL pixels distinguish disabled→active from active→disabled
block order and compare inherited far distance with an explicit equivalent
final block; the rendered directional camera also retains the expected width.
Non-XML receiver material payloads and broader multi-block combinations remain
unqualified.

OgreMax XML also names `shadowCasterMaterial` and `shadowReceiverMaterial` in
`shadowTextures`. The published OGRE scene-manager API applies the former in the
shadow texture pass and the latter in a separate projected receiver pass.
An explicit material adapter may provide a named `THREE.MeshDepthMaterial` for
the caster name and, for point lights, its `userData.ogreDistanceMaterial` as a
`THREE.MeshDistanceMaterial`. The loader resolves the XML name, assigns these
materials to casting renderables through Three.js `customDepthMaterial` and
`customDistanceMaterial`, and restores prior/application replacements when the
technique or caster name changes. Every `shadowTextures` child replaces both
names, including omitted attributes clearing a prior name. A WebGL fixture
confirms that an adapted vertex-displaced depth pass removes a real shadow;
CPU tests cover point distance material, rollback, empty reset and malformed
adapter output. The application must translate the non-XML caster program.

For non-integrated `textureadditive` and `texturemodulative`, an explicit
material adapter may provide the named receiver as a `THREE.ShadowMaterial` or
transparent `THREE.ShaderMaterial`. The loader clones it without changing the
application's material, then draws a transparent, depth-equal shadow-only second
pass over each solid mesh, line or point receiver, including blended
depth-writing passes. Transparent-collection slots are skipped. Morph target weights, a skinned
mesh's skeleton/bind matrix or an instanced mesh's live matrices are shared with
the source, so the projected pass follows those deformations. Geometry groups
with mixed material arrays keep their slot order, sides and visibility; CPU
reconfiguration and two grouped WebGL shadow pixels qualify the split surface.
In-place material-array edits are applied on the next configuration. Before
renderer changes, array-backed receivers must have material groups that
partition their index/vertex stream without gaps, overlap or invalid slot
indices; malformed application geometry fails explicitly. The source keeps its
original material and no longer receives shadows directly, avoiding a duplicate
mask. Reconfiguration reuses the overlay and removes it when the XML setting is
cleared. A receiver cloned after configuration can be added to the same scene:
the next configuration recovers its inherited pass, and clearing the setting
restores both original and clone. This does not clone the scene's configuration
function or guarantee a separately cloned skinned skeleton. `selfShadow=false`
still excludes casting meshes. A WebGL fixture
compares an unlit white base with and without the adapted receiver: only the
projected shadow pixel darkens, while a nearby pixel remains white. The
companion material-script name is resolved before configuration. For a shader
receiver, the application implements Three.js shadow sampling and transparent
compositing; `lights: true` and Three.js shadow chunks are one supported route.
The explicit program replaces the automatic modulative tint/fade wrapper, so
the application owns that effect. Additive and modulative projected WebGL
pixels verify the supplied shader pass against an unlit base.

This is a bounded Three.js receiver-pass adapter, **not** automatic translation
of an arbitrary OGRE receiver program. Transparent-collection slots skip
receipt. Multipass meshes share one custom overlay. Native BatchedMesh
receivers still fail explicitly. Integrated techniques ignore the
explicit receiver name and leave shadow sampling to the base shader. Dynamic
overlays use conservative frustum
handling; moving morph, bone and instance poses each have two-position WebGL
shadow-pixel regressions. Custom vertex displacement, per-light OGRE texture
bindings, full scene/skinned-clone lifecycle and broader compositing order need qualification.
Full receiver parity remains a v2.0.0 blocker.

Reconfigure after adding objects or changing their cast flags. Set application
receiver preferences with self-shadowing enabled before applying this policy.

`shadowTextures count` defaults to two and accepts zero. Configuration budgets
one native shadow atlas per selected light, prioritizing directional lights then
world-space camera distance, with [source ordering for ties](#named-light-order). Pass the active camera
to `configureOgreShadows(renderer, camera)` when positional lights compete or an XML point/spot projection is selected, and
use the same scene in subsequent renders. After the first successful configuration,
a chained scene `onBeforeRender` hook refreshes selection for each camera before
Three.js collects shadow-casting lights. Existing application hooks run first,
with their receiver and arguments preserved. No hook is installed merely by
parsing XML, and repeated configuration does not stack hooks. Non-Scene roots
still require explicit configuration because Three.js omits their scene hook.
Excluded lights retain intensity, color and visibility. Shadow casting is
overridden reversibly. Hidden and camera-layer-excluded lights leave the budget
available for lights that can produce maps in the current view. With a camera,
point/spot attenuation spheres are tested against the view frustum, retaining
tangencies and honoring source far-zero culling. Range comes from the XML in
output-world units in both lighting modes. XML zero radius tests the light
origin. Native lights with distance zero keep their unlimited behavior.
Camera layers also govern which geometry contributes bounds to focused,
LiSPSM and PSSM fitting, including nested drawables and scoped RTTs.
Individual cameras within ArrayCamera still require separate qualification.
[OGRE light collection](https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSceneManager.cpp)
[Three.js r160 light and drawable collection](https://raw.githubusercontent.com/mrdoob/three.js/r160/src/renderers/WebGLRenderer.js)

Chromium/SwiftShader and Firefox/Mesa each verify the four XML texture
techniques with a one-map budget in both the main view and a scoped RTT.
The recipe checks actual map allocation, preserved illumination, a return to
the original selection, converted/omitted/zero range in both lighting modes,
and source orthographic far zero versus a finite edit. Focused, LiSPSM and
PSSM views include nested objects and verify matrix and pixel equivalence
after adding a drawable outside the camera layers. Both return zero GL errors.

This is not complete OGRE shadow support. Remaining modulative/material
combinations, stencil techniques, arbitrary receiver programs, broader point LiSPSM
and broader focused/plane-optimal render cases remain to implement or qualify.
The concrete directional/spot/point cases above do not prove those remaining
paths. Unsupported attributes fail explicitly; unknown child elements follow
the existing diagnostic/strict-mode policy. A real-WebGL directional-shadow test
now verifies a dark receiver with textureadditive and restored direct lighting
with none. Its planar caster is double-sided; this does not qualify the remaining
techniques, light types or camera fitting algorithms.

Sources: historical OgreMax `LoadShadows`, `ParseShadowTechnique`, and
`ShadowParameters` in the [scene reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx)
and [types header](https://www.drivehq.com/folder/p4906403/1245194823.aspx).
The caster/receiver exclusion follows
[SceneManager::setShadowTextureSelfShadow](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp).
Budget priority follows [TextureShadowRenderer::sortLightsAffectingFrustum](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp).
Sphere eligibility follows `SceneManager::findLightsAffectingFrustum` in the
SceneManager source linked above.
Spotlight coverage follows [DefaultShadowCameraSetup::getShadowCamera](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCameraSetup.cpp).

## Packed depth filtering and device limits

When a requested depth map falls back to native Three.js RGBA8 packing,
the loader associates the source texture with its owning renderer and light
until replacement or disposal. No extra publication draw is needed.
Each tap uses the projected receiver depth at the sampled texel centre.
The comparison retains packed precision and allows two additional Float32
epsilons for cancellation in the caster’s clip-to-window depth calculation.
See the [r160 caster](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderLib/depth.glsl.js)
and [packing functions](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/packing.glsl.js).

WebGL2 fetches the texel directly. WebGL1 uses highp fragment arithmetic,
[OES_standard_derivatives](https://registry.khronos.org/webgl/extensions/OES_standard_derivatives/)
and a nearest sample at the texel centre. Cascade selection uses constant
array subscripts in GLSL ES 1.00. Without either WebGL1 capability the
renderer retains the central comparison and inclined surfaces can still
self-shadow. Non-loader shadow maps retain their own comparison path.

Before changing live shadow maps the loader verifies atlas width and height
against the device texture, depth renderbuffer and viewport limits. The
[r160 renderer](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js)
binds the whole atlas before selecting individual tiles. Both axes matter
for rectangular PSSM layouts. Render textures also validate live output
viewports and full-size private captures before the first selected clear.
E_RANGE identifies oversized requests. E_RUNTIME identifies malformed
raster limit responses. Reconfiguration reads fresh device limits.

Development verification on 2026-12-12 used Chromium and Firefox. The first
WebGL1 comparison showed an unwanted difference in 16 of 48 configurations
per browser. After correction all 48 matched on each of three paths per
browser, WebGL1 packed, WebGL2 with floating extensions hidden and WebGL2
R16F. Across 288 configurations, 129,600 red-channel comparisons matched the
lit reference on the main view and an XML target. A separate occluder changed
both images in every configuration. The matrix covered additive and
modulative techniques, three light families, two slopes, two projections
and uniform or three-split PSSM. With derivatives hidden, each browser kept
the occluder in 12 configurations but retained up to 47 red levels of
self-shadow error. Additional temporary probes checked 624 CPU conditions
and 45 browser assertions per browser using reduced device limits, including
a 96 by 64 five-split atlas, early rejection and successful retry.

## Named light order

OGRE iterates a [map keyed by name](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/include/OgreSceneManager.h#L413)
for [visible lights](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp#L2517).
Its [stable shadow sort](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp#L1135)
preserves that order for equal distances. Named XML lights now enter
selection in UTF-8 name order. Anonymous and native lights keep their input
slots before sorting. Automatic stencil traversal uses the same map ordering.
Application-supplied stencil caster lists retain their explicit order.

XML positional keys use Float32 component differences, products and sums
in source units. The [later directional key](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp#L503)
is -1. In `movablePositionMode = 'ogre1.8'` the key is zero, matching
OgreLight.cpp lines 568–578 in 1.7.4 and 1.8.1. A positional light located
at the eye can therefore tie a directional light. The bridge re-evaluates
visibility and ranking on every configured view, including camera motion.

On 2026-12-12, 1,728 temporary Node checks exercised single-map selection,
including supplementary Unicode characters, Float32 ties, visibility changes,
both public parsing paths and a moving eye. Chromium and Firefox passed
456 WebGL2 checks with a singular parent, competing directional, point or
spot lights, and independent main and XML camera shadow maps.

## Texture shadows and mesh detail

[OGRE's texture shadow renderer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp#L478)
assigns the drawing camera to the shadow camera for level selection.
[Three.js r160](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js#L1165)
runs the scene hook before it visits LOD objects and later renders the shadow
maps. Fitting projections directly from visible children in that hook could
therefore use the previous view's selection or all levels on the first frame.

With a camera, lights and a positive texture budget,
`scene.userData.configureOgreShadows(renderer, camera)` now previews the
automatic XML controllers before it ranks lights and fits shadows. Each
[view](LOD.md#camera-controls) uses its own observer, projection and pixel
dimensions. The shadow atlas and PSSM slice dimensions never choose mesh
detail. An XML light attached to a bone missing from the selected manual
resource no longer consumes a shadow slot. Supply an explicit `ogreViewport`
on an independent observer for absolute pixel or reference-view selection.

The preview visits parents first. It records visible membership and restores
level indices, visibility and attachment suppression before projection work.
Application LODs, overridden update methods, layer-excluded controllers and
`autoUpdate = false` keep their published selection during this step. Select
custom controllers before fitting if the application drives their visibility.
The preview does not undo arbitrary side effects of application setters.

Each configuration samples each eligible renderable's current world vertices
at most once. Each light and each split still intersects the resulting box
with its own frustum. The next view samples again, including after animation.
[OGRE's receiver query](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMovableObject.cpp#L409)
consults the source renderable. A named receiver overlay temporarily clears
`receiveShadow` on its source, so fitting recovers the original flag. This
keeps the directional projection stable on repeated draws.

### Development checks on 2026-12-12

For the CPU comparison, a triangle at z = −6 switches between a unit mesh
and a manual resource with four-unit edges. Start each configuration with
the opposite level visible. Compare sampled vertices and the fitted matrix
against an explicitly selected control, then inspect the restored selection.
The four XML strategies, three light types, uniform focused, LiSPSM and
three-split PSSM produced 324 matching checks. The old path failed 204.
A separate receiver-overlay comparison found 36 unstable checks out of 216
before the fix and zero afterwards. Another 320 checks covered bone lights,
alternate eyes, manual selection, custom updates and failure recovery.

Temporary WebGL checks used Chromium and Firefox with WebGL 1 and 2.
The viewport was 33×33. The camera moved from z = 6 to 15 and back. The
first series checked visible levels, vertex sampling, caster callbacks,
control pixels, projection state and GL errors for the main camera, a 2D
capture and a reflection. A second series also checked overlay counts with
an intentionally transparent mask. The two series passed 3,888 and 3,024
checks respectively. They do not measure permanent line or branch coverage.

A third series used an opaque shadow receiver on a red plane. A colourless
caster at z = 1 covered the centre pixel at high detail. The manual mesh was
offset three units along X, leaving the centre lit at low detail. Every frame
started on the wrong level and was compared with the explicitly selected
control. All 1,728 checks passed across the main view and 2D capture, both
`useDepthTexture` values, additive and modulative modes, three directional
setups and both sphere-distance and absolute-pixel strategies. This tests the
actual shadow mask independently of which material colours the caster.
