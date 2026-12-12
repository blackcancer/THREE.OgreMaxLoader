# XML render-texture pixel formats

Development state on 2026-12-12 with Three.js r160 on WebGL1 and WebGL2.

## Source render windows

The [OgreMax scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp#L1586-L1609)
starts at 32 bits and takes the minimum colour depth of every source window.
Exactly 16 selects A4R4G4B4. Other results select A8R8G8B8. This applies to
[missing and empty values](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp#L973-L977).
Explicit XML formats always take priority.

```js
loader.sourceRenderSystem = {
  windows: [
    { width: 1280, height: 720, colourDepth: 16 },
    { width: 800, height: 600, colourDepth: 32 }
  ],
  hardwareRenderToTexture: false,
  nonPowerOfTwoTextures: false
};
const scene = await loader.load('room.scene');
```

The example selects RGBA4 for unnamed formats and limits a 1024-pixel
[shadow texture](SHADOWS.md#source-shadow-texture-size) to 512 pixels.
The default settings use no windows and both capabilities enabled.
An optional [source renderer name](SHADOWS.md#source-depth-precision)
selects binary16 or binary32 for shadow depths independently of colour depth.
Both dimensions are optional together for hardware RTT. Depth defaults to
32 bits. Values are snapshotted at load or parse entry. No browser display
query or extra XML field is required.

The loader verifies colour component sizes on each new native allocation
per renderer. WebGL2 also exposes the component class. This covers direct
draw buffers and the selected published view after conversion. For PF_DEPTH
the loader verifies the depth attachment on direct targets and private
captures. Invalid native declarations fail during preflight. An incomplete
or mismatched allocation fails with `E_UNSUPPORTED` before drawing into
that buffer. Corrected allocations can retry. Earlier passes may have run.

## OGRE 1.8 OpenGL render textures

For scenes authored against the desktop compatibility renderer, set the
profile before calling the loader. It applies to OgreMax render textures
independently of the shadow depth choice in `sourceRenderSystem.name`.

```js
loader.sourceRenderSystem = {
  textureBackend: 'ogre1.8-gl',
  nonPowerOfTwoTextures: false
};
const scene = await loader.load('room.scene');
const target = scene.userData.ogreRenderTextures.get('mirror');
```

With either backend, disabling non-power-of-two support applies
[GLTexture allocation](https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLTexture.cpp#L116-L118)
and [optionalPO2](https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLPixelFormat.cpp#L374-L381)
to the active dimensions. A 13 × 7 × 3 volume allocates 16 × 8 × 4.
A 1D image keeps one row. A cube must be square before rounding.
A dimension that would round above signed GLsizei raises `E_RANGE` before
resource lookup. The camera callback still receives 13, 7 and 3. Explicit
Three.js resizes remain under application control. This capability defaults
to true. DotScene retains its original layout.

The optional backend follows [OGRE 1.8.1 internal formats](https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLPixelFormat.cpp#L184-L249).
The following differences affect fragment output, blending and sampled pixels.

| XML name | Compatibility capture and sampled RGBA |
| --- | --- |
| X8R8G8B8, X8B8G8R8 | RGB8, implicit destination and sampled alpha one |
| A8, BYTE_A | RGBA8, black with the fragment alpha |
| A4L4, BYTE_LA | RGBA4 or RGBA8, red replicated to RGB with fragment alpha |
| FLOAT16_R, FLOAT32_R | R16F or R32F, red replicated to RGB with alpha one |
| FLOAT16_GR, FLOAT32_GR | RGBA16F or RGBA32F, red replicated to RGB with fragment alpha |
| SHORT_GR | Normalized RGBA16, red replicated to RGB with fragment alpha |
| A2R10G10B10, A2B10G10R10 | WebGL2 normalized RGB10_A2, floating output and regular sampler, RGBA32F publication when available |

Original material draws blend into the selected capture before the channel
mapping. Standard source-alpha blending uses the attachment precision. The
extra channels in RGBA carriers can affect custom blend factors that read
otherwise absent destination colours. WebGL1 uses an RGBA alternative for
scalar floats and byte RGBA for normalized 10-bit captures. Normalized
shorts need EXT_texture_norm16. Missing precision or filtering support may
select byte storage. The [source fallback order](https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLRenderTexture.cpp#L51-L68)
uses component-class alternatives. A substituted RGBA capture has its own
RGBA sampling contract. Use `renderTextureFormatPolicy = 'native'` to
reject required alternatives. Inspect `texture.userData.ogreColourEncoding`
and `ogreFormatReplacement` after rendering for the active device decision.

## Native storage and explicit conversion

The following table describes the default `gl3plus` backend.

`loader.renderTextureFormatPolicy` is snapshotted per operation. `convert`
(default) allows component-type device alternatives and reports them with
`E_FORMAT_CONVERSION`; `native` rejects required substitutions before target
clear. This is JavaScript configuration, not an invented XML attribute.
Unknown/compressed formats and malformed input still reject. Substitution is
not a claim to retain an unavailable desktop format's precision.

Primary sources: [published OgreMax parser](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx),
pinned OGRE revision `5cccbeec824798629931cfd9184bde729610e30d`
[GL3+ mapping](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusPixelFormat.cpp),
[swizzles](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusTexture.cpp),
[component descriptions](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePixelFormatDescriptions.h)
and [device alternatives](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GLSupport/src/OgreGLRenderTexture.cpp).
The last source checks requested storage, then component-type RGBA, then byte
RGBA. This conditional fallback is not universal desktop/WebGL equivalence.

| XML names / aliases | Actual native capture / sampled output | Capability or replacement |
| --- | --- | --- |
| Four-channel byte and X8 aliases | RGBA8, following GL3+ attachment mapping | Upload byte order is not a render-output swizzle |
| R8G8B8, B8G8R8, BYTE_RGB, BYTE_BGR | RGB8 capture / RGBA8 view; destination and sampled alpha one | WebGL1 or WebGL2 |
| L8/BYTE_L, A8/BYTE_A, BYTE_LA | R8/RG8 capture / source-swizzled RGBA8 view | WebGL2 native, WebGL1 `BYTE_RGBA` alternative |
| A4R4G4B4, A1R5G5B5 | RGBA4/RGB5_A1, including native blending precision | Native Three.js packed types |
| FLOAT16/32_R, GR, RGBA | R/RG/RGBA half/float | Matching RGBA precision for WebGL1 R/RG. `BYTE_RGBA` when floating publication is unavailable |
| FLOAT16/32_RGB | Matching RGBA precision or `BYTE_RGBA` | `native` rejects the RGB float substitution |
| L16 | R16 with luminance view / RGBA32F | EXT_texture_norm16; otherwise BYTE_RGBA capture alternative |
| SHORT_GR, SHORT_RGBA | RG16/RGBA16 / RGBA32F | EXT_texture_norm16; otherwise BYTE_RGBA capture alternative |
| SHORT_RGB | SHORT_RGBA when normalized-short available; otherwise BYTE_RGBA | RGB16 is not colour-renderable under the WebGL extension; native-only rejects |
| A2R10G10B10, A2B10G10R10 | Unsigned RGB10_A2UI / lossless RGBA32UI | GLSL3 unsigned colour output, nearest sampling, GL skips fixed-function blending |
| R5G6B5, B5G6R5 | RGB565 capture / RGBA8 view with implicit alpha one | WebGL1 or WebGL2 conversion from OGRE GL3+ RGB5 |
| R3G3B2, A4L4 | BYTE_RGBA alternative | `native` rejects |
| DEPTH | Native DepthTexture for 1D/2D. Red-channel window depth for cube/volume | Cube/volume conversion selects RGBA32F, RGBA16F or RGBA8. WebGL1 needs `WEBGL_depth_texture`. Volumes need WebGL2 |

[EXT_texture_norm16 revision 6](https://registry.khronos.org/webgl/extensions/EXT_texture_norm16/)
adds R16, RG16 and RGBA16 as colour-renderable normalized formats, not RGB16.
The normalized-short publication uses RGBA32F where supported and can use
`BYTE_RGBA` where floating colour-buffer or filter capabilities are unavailable.

The pinned GL3+ table allocates RGB5 for both 5-6-5 XML names. Desktop
Mesa reports actual component sizes 5/5/5/0 for that attachment. WebGL
provides RGB565, which retains five-bit red and blue and stores six-bit
green. The conversion draws and blends directly against the RGB565
attachment, then publishes an RGBA8 texture with implicit alpha one. The
external RGB/BGR byte order does not affect shader output. Both XML names
report a single `RGB565` substitution per device. The native policy rejects
this substitution before clearing the target.
[OGRE GL3+ mapping](https://raw.githubusercontent.com/OGRECave/ogre/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusPixelFormat.cpp) · [WebGL2 texture formats](https://registry.khronos.org/webgl/specs/latest/2.0/)

WebGL1 allocates the RGB attachments with the unsized `RGB` format and an
unsigned byte or packed 5-6-5 type. Volume targets require WebGL2. Chromium
compared the packed path against independent RGB565 attachments in 48 WebGL1
and 64 WebGL2 frames, including native blending, clear and retained history.
An additional 48 WebGL1 frames matched independent byte RGB attachments.
Cube/volume depth checks alternated between two WebGL2 contexts and verified
resizing, per-device conversion diagnostics and restoration of clear values.

### Compact colour on WebGL1

The five compact-byte names use a native R8 or RG8 framebuffer in WebGL2.
For WebGL1, `convert` captures and publishes all four channels through the
OGRE `BYTE_RGBA` alternative. The sampled view follows the chosen attachment,
so WebGL1 draws and blends with the four RGBA channels. Both devices retain
the same named Three.js texture and keep their own history. `native` rejects
the WebGL1 substitution before clearing. The four normalized-short names can
also draw into `BYTE_RGBA` in WebGL1. The named output uses the best available
publication storage described below. [WebGL 1.0 specification](https://registry.khronos.org/webgl/specs/latest/1.0/) · [OGRE attachment alternatives](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GLSupport/src/OgreGLRenderTexture.cpp)

Chromium matched 390 samples across 54 XML configurations with independent
colour attachments, including 120 WebGL2 compact-channel samples while
switching between WebGL1 and WebGL2. The comparisons cover 1D, 2D and cube
targets, destination-alpha blending, both clear policies, retained history
and resize. All 54 native-only calls rejected on WebGL1 before changing the
render target. Both contexts reported zero GL errors.

### Floating storage and publication

The device selects its allocation on update. WebGL2 keeps native R and RG
channels when their floating precision is available. WebGL1 uses RGBA of
the requested precision if its texture, framebuffer and configured filters
are supported. The terminal OGRE alternative is RGBA8, with byte
quantization and clamping. The loader selects the attachment before it
draws or blends. `native` rejects unavailable storage and required
substitutions before clear.
[WebGL1 Float32](https://registry.khronos.org/webgl/extensions/WEBGL_color_buffer_float/) · [Half-float](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_half_float/) · [WebGL2 float buffers](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/)

All renderers keep the same Three.js texture object for material sampling.
Its public `type` and `format` retain the declaration. Its WebGL allocation
and history belong to the renderer. The most recent substitution is available
as `texture.userData.ogreFormatReplacement` after update. A resize or storage
change reinitializes affected converted slices with the XML background.
For raw readback of converted targets, use the actual GL attachment format
and type. Three.js r160's `readRenderTargetPixels` uses the declared fields.
Device substitutions use automatic internal formats, base-level storage and
zero samples.
[Three.js r160 renderer](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js)

### Float32 stencil modulation

Without `EXT_float_blend`, modulative stencil shadows snapshot the active
Float32 image. WebGL2 uses a nearest colour blit for R32F, RG32F or RGBA32F.
WebGL1 uses `copyTexSubImage2D` with `WEBGL_color_buffer_float` to copy a
complete, single-sample RGBA32F image to a private 2D Float32 texture. This
includes the device RGBA32F allocation selected for Float32 R and RG XML
formats in conversion mode. The shader multiplies the sampled RGB by the
shadow colour and preserves stored alpha. The stencil test selects the
destination pixels within the active viewport and scissor. The copy preserves
negative and HDR values and reads the active face or layer. The original depth
and stencil attachments remain available for the source scene draws.

Other Float32 colour draws that enable native blending require
`EXT_float_blend`. The loader raises `E_UNSUPPORTED` before that draw.
Depth-only and stencil-only draws suppress irrelevant blending during
native material state setup and restore the material's declared mode.
Culled objects, unused material groups and normalized-short captures follow
their own active draw and attachment.
WebGL1 retains native modulation for its normalized and half-float targets.
[Float blending specification](https://registry.khronos.org/webgl/extensions/EXT_float_blend/)
[WebGL1 colour buffer float](https://registry.khronos.org/webgl/extensions/WEBGL_color_buffer_float/)
[Three.js r160 framebuffer copy](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js#L2373)

With the extension hidden from the loader, Chromium and Firefox each matched
112 Float32 samples across all four Float32 XML names and all four target
types. Each run also verified 32 attachment precisions, 32 depth-only draws,
four rejected colour blends followed by retries, and 32 comparisons against
native blending. On WebGL1, each browser matched 84 samples across all four
Float32 XML names and all three supported target types. Each also checked
24 native-blend controls, four rejected colour blends followed by retries,
264 lit, shaded and clipped samples in reflected perspective and orthographic
views, and 879 exact RGBA pixel comparisons across a rectangular target and all
six cube faces with offset viewport and scissor. Additional checks verified
retained depth, copy failure recovery, unrelated attachment rejection and
native normalized/half-float modulation. Both browsers reported zero WebGL
errors.

Chromium matched 1,220 samples against independent attachments across
64 XML configurations and five WebGL1/WebGL2 contexts. The checks include
RGBA16F and RGBA32F substitutions, simulated unavailable float colour/filter
capabilities, byte clamping, destination-alpha blending, interleaved histories,
live storage changes and resize. All 64 native-only capability cases rejected
and all contexts reported zero WebGL errors. Separate draw checks exercised
the Float32 blend guard and renderer restoration.
An additional 32 normalized-short samples and 48 material-sampler reads
matched byte attachments on WebGL1 and WebGL2 when floating publication
was masked. An incompatible caller-selected internal format rejected before
an earlier target in the same update was allocated.

### Depth storage and publication

The OgreMax reader maps `DEPTH` to OGRE's `PF_DEPTH`, an alias of
`PF_DEPTH16`. Native 1D and 2D targets and private cube/volume captures
request 16-bit unsigned depth. XML stencil techniques use a combined
depth24/stencil8 attachment as required by the Three.js stencil path.
WebGL1 ultimately controls the depth precision exposed by its extension.
[OgreMax reader](https://chinese.drivehq.com/folder/p4906403/1245180384.aspx) · [OGRE pixel formats](https://ogrecave.github.io/ogre/api/1.11/group___image.html) · [WebGL depth textures](https://registry.khronos.org/webgl/extensions/WEBGL_depth_texture/)

With `convert`, each cube face or volume layer publishes its captured
window depth as `(depth, 0, 0, 1)`. The renderer chooses Float32 when
available, then HalfFloat, then RGBA8. HalfFloat rounds to binary16, and
RGBA8 quantizes the red channel to 256 levels. The original source
materials and native depth test decide the captured value in every case.
This publication uses a regular colour sampler. WebGL1 cubemaps need
`WEBGL_depth_texture` for their private two-dimensional captures.
Volumes require WebGL2. The native policy rejects cube/volume publication
before clear. [WebGL1 float buffers](https://registry.khronos.org/webgl/extensions/WEBGL_color_buffer_float/) · [Half-float buffers](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_half_float/) · [WebGL2 float buffers](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_float/)

Chromium matched 664 independent depth comparisons. These included eight
native 1D/2D captures, 156 samples with geometry in front of the far plane,
78 retained histories across alternating contexts and 32 post-resize
samples. Live switches between Float32 and byte publication kept the
captured depth. Twelve preflight cases covered native-policy rejections
and unavailable WebGL1 depth textures or volume support. All six
contexts reported zero WebGL errors.

## Integer GPU programs

The pinned GL3+ mapping uses unsigned integer RGB10_A2UI. The native
attachment performs the component-width conversion, and the named
RGBA32UI texture preserves the stored integers for unsigned samplers.
Blend state is skipped by GL for integer attachments.
Writers that need portable values keep RGB within `0…1023` and alpha
within `0…3`. Chromium/SwiftShader and Firefox/Mesa produced different
results outside those ranges. The published texture matched its native
attachment in both engines.
[OGRE GL3+ formats](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusPixelFormat.cpp) · [OpenGL ES blending](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.withchanges.pdf#page=191)

Adapted colour writers declare an unsigned output at location zero and
select `THREE.GLSL3`. The loader checks the selected program just before
the native draw. For normalized and floating attachments, an adapted GLSL3
writer needs a floating scalar or vector at location zero. This also applies
to the colour buffer of a depth capture when colour writes are enabled.

WebGL2 [getFragDataLocation](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/getFragDataLocation)
identifies the active output. The renderer compiles a private copy of the
fragment source with an unused expression that checks the scalar type under
[GLSL ES 3.00 operator rules](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=78).
The original preprocessor resolves conditional branches, nested aliases,
function macros and array declarations. The probe is deleted without
linking or drawing. A weak cache stores the result per linked program,
including invalid types. The first draw can incur additional compilation
and synchronous location queries.

Hidden or culled
drawables, empty groups, and depth-only and stencil-only passes keep their
ordinary renderer behavior. An incompatible draw raises `E_ADAPTER`. An
earlier clear or draw may already have modified the private capture, while
failed slices skip publication. XML stencil counting and modulation can
coexist with adapted unsigned output. Modulation snapshots the destination
colour on the GPU and overwrites just the nonzero-stencil pixels. RGB
multiplication rounds to the nearest integer, ties to even, after each
light. Alpha, depth, and the native signedness of the stored samples are
preserved. The snapshot is released with the pass.
[WebGL2 output rules](https://registry.khronos.org/webgl/specs/latest/2.0/#DRAW_BUFFERS)
[OpenGL ES framebuffer blits](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.withchanges.pdf)

Three.js integer-buffer clear semantics apply: XML colour values reach the
unsigned clear API without normalized scaling to channel maxima. This is explicit
bridge behavior, not a claim about invalid float clears in older OGRE backends.
Read the unsigned target through a `Uint32Array`. The current browser fixture
checks the exact raw result `[0, 1, 1, 1]` from the unsigned clear.

Chromium/SwiftShader and Firefox/Mesa each passed 112 attachment comparisons,
64 rejected draws, 16 unsigned sampler reads and six linked-program variants
with zero WebGL errors. The matrix covers both XML names and all four target
types, draft/compiled material differences, depth-only writes, unused slots,
clear policies, history and retries after a draw rejection.

The stencil modulation matrix also passed on both engines. For each engine it
includes 48 lit, shadowed and cumulative two-light samples, 32 clear/retain
and retry samples, 16 post-resize samples, and three offset-scissor samples.
The offset case verified separate read/draw framebuffer bindings and the
original read-buffer selector. Each engine also verified 132 reflected
samples with both projections and two packed formats. The public mask
primitive handled unsigned 8- and 16-bit attachments and rejected signed
and unsigned 32-bit RGB attachments for modulation. Both runs reported
zero WebGL errors.

## Ownership, state and history

Private 2D captures serve 1D/2D/cube/volume faces and layers. The r160 bridge changes
only owned colour allocation after Three.js initializes it. Texture/unpack-buffer
bindings restore through exceptions; framebuffer completeness and actual component
sizes verify the allocation. Three.js keeps GPU, depth, stencil and disposal
ownership. Validation of the active draw temporarily scopes renderer hooks
and restores them when the draw exits.

Fresh/resized/context-recreated captures initialize from XML background even
without per-frame clear, retaining the existing explicit converted-view policy.
Native texture identities are tracked per renderer: A → B → A does not reallocate
A or erase either history. Trimming/disposal attempts all owned resources.
Depth conversion also recognizes fresh native attachments in each renderer.
RTT depth/stencil clears use one and zero respectively and restore the
caller's clear values when the update ends.
`ogreFormatReplacement` and `ogreColourEncoding` are inspection metadata, never
executable authority. Replacement diagnostics occur once per decision per device.

## Adapted GLSL3 output verification

Temporary development runs on 2026-12-12 used Chromium/SwiftShader and
Firefox/Mesa with WebGL2. Each browser completed the following checks.

- Across 36 non-integer format names and aliases including DEPTH and four
  target shapes, 288 valid writes and 432 expected adapter errors exercised
  function macros, arrays, signed and unsigned mismatches and wrong locations.
  After the rejected draws, 144 centre samples matched a white MeshBasicMaterial
  rendered to the same target. This checks output compatibility and retry.
  Quantization and filtering use the separate attachment comparisons above.
- The two packed unsigned formats passed 112 comparisons, 64 expected
  rejections, 16 sampler reads and 15 extra shader cases, including conflicting
  inactive branches, macro redefinition, array types and onBeforeCompile.
- A conditional function macro supplied the unsigned writer for the stencil
  run. It covered 48 face checks, 32 retained frames, 16 resize checks, three
  scissor cases, 132 reflection checks, two scaled cases and two rejections.
- Float32 stencil modulation with float blending hidden completed 112
  comparisons, including 32 native controls, and four expected blend rejections.
  All these runs reported zero GL errors.

## Development evidence and remaining limits

- 2,232 transient CPU assertions: all 32 names, 512 public strict sync/async
  allocations, both policies, normalized-short native descriptors, device
  replacements, binding/undefined-error restoration, lost context, component
  mismatch, recreation and inspection-data tampering.
- 150 CPU checks: integer program rejection/state restoration and unavailable
  native formats, all before clear.
- Chromium WebGL2: 896 updates / 2,240 exact independent face/layer comparisons
  for new RGB8 and device alternatives, blending/history/motion/hiding/resize.
- Packed unsigned outputs: 64 updates / 160 exact comparisons across four kinds,
  zero/max/overflow values, retained history and resize.
- Earlier eleven native/swizzled formats replay: 704 updates / 1,760 exact slices.
- Two real contexts: 32 exact frames with independently accumulating histories.

The SwiftShader replacement path finished with GL error zero. The native
normalized path has separate browser evidence below. Formal coverage remains
open. [Current XML map](XML-COVERAGE.md)

## Native normalized 16-bit rendering

Firefox 155 and Mesa llvmpipe 25.2.8 provide real WebGL2
`EXT_texture_norm16` storage with the browser's
`webgl.enable-draft-extensions` preference enabled. Native-policy XML targets
used R16 for `L16`, RG16 for `SHORT_GR` and RGBA16 for `SHORT_RGBA`.
`SHORT_RGB` rejected in native mode and used RGBA16 in conversion mode with
one diagnostic. The named Float32 output retained the native sampled view,
including replicated luminance, implicit alpha one and RGBA alpha.
[WebGL format specification](https://registry.khronos.org/webgl/extensions/EXT_texture_norm16/)
[Firefox extension availability](https://searchfox.org/firefox-main/source/dom/canvas/WebGLExtensions.cpp)

A before/after probe showed that the r160 clear-colour setter used the canvas
colour space before the first capture bind, then premultiplied offscreen RGB
when alpha was below one. XML render textures now clear each bound framebuffer
with linear RGB and independent alpha. Clears enable colour and depth writes.
The caller's clear colour is restored after its framebuffer is rebound.
Float outputs retained negative and greater-than-one values, including in
RGBA16F. Unsigned captures keep their native integer clear path.
[OGRE GL3+ clear](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/RenderSystems/GL3Plus/src/OgreGL3PlusRenderSystem.cpp#L1144)
[Three.js r160 clear path](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLBackground.js)

Across 64 XML configurations, 448 updates yielded 1,184 matches against
independently allocated WebGL normalized attachments. This covers all four
texture types, both clear modes, both strictness settings, destination-alpha
blending, independent face/layer histories, and resize with volume shrink.
There were 352 samples finer than byte precision and 160 clamping checks.
Framebuffer and renderer clear-state checks passed with zero shader or WebGL
errors. Hardware drivers and browsers that do not expose this extension
remain subject to the documented capability and conversion policy.
