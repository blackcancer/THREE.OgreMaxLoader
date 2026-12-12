# Lighting fidelity

## Later exporter light contributions and rotation

Real 2.4.3, 2.6.3 and 2.6.4 exports place `affectDiffuse`,
`affectSpecular` and `ambientOnly` on `light`. The defaults are true,
true and false. A disabled channel contributes zero to that component.
Ambient-only lighting contributes through indirect diffuse irradiance and uses
the selected distance/cone policy. It supplies no direct diffuse, specular or
shadow projection. This is the loader's Three.js mapping of the 3ds Max settings.
[Exporter change history](https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html)
[Autodesk light contribution settings](https://help.autodesk.com/cloudhelp/2025/ENU/3DSMax-Lighting-Shading/files/GUID-A5AB2530-3AB0-40FD-AACF-4DBE4432EE33.htm)
[2.4.3 scene with specular disabled](https://github.com/hackerlank/TankWar/blob/4ae7860a9d5087519db67d46edd0b02b4786f1b6/debug/Media/map/Camp/Camp.scene)
[2.6.3 point light](https://github.com/chinaotaku/Skeletal_Animation_Tutorial/blob/dcc2ad4385e6109abb4c242595276dcda3873397/data/umi/umi.scene)
[2.6.4 Maya scene](https://github.com/NotCamelCase/Arcade-Racing/blob/4574cf1a11878829c75dec1aaa9834d40221cdbc/media/track/track1.scene)

The official help bundled with OgreMax 2.6.3, `object-settings-dialog-page-light.html`,
documents all three fields as extra data for application use. The project keeps
these source values and gives them an effect in its Three.js light path. Static
inspection of both 2.6.3 viewer modules finds all three fields in the
scene-light decoder. For example, `ambientOnly` is read at
`0x1400bc430` (x64) and `0x46678a` (x86), then written into the
loader's light extra data alongside the two channel flags. The inspected viewer
paths store and copy the fields. Pixel comparison with the released Viewer
remains unverified.
[2.6.3 archive mirror](https://xiazai.zol.com.cn/detail/46/457689.shtml)

The renderer keeps the normal Three.js light types and per-draw order.
The selected material's Phong or physical shader evaluates its specular
radiance separately from the diffuse channel. Lambert uses diffuse only.
Standard and Physical rectangles use the native LTC terms with separate
masks. The `three` lighting mode retains native distance and cone behavior
while applying the contribution settings.
[Three.js lighting shader](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js)

The 2011 scene reader folds a `rotation` into the current direction in XML
order. A later `normal` replaces that direction. Models keep the final rotation
and apply it when no normal is supplied. Subsequent application light-quaternion
edits remain independent of the stored source direction. Exported spots with
both cone angles zero have empty illumination and no shadow projection. This
avoids undefined equal-angle shading and a singular Three.js shadow camera.
[2011 scene reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp)
[2011 model reader](https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxModel.cpp)

Five unmodified public exports passed deferred parsing in each strictness mode
with zero diagnostics. Chromium verified 594 rendered frames and 1,000 checks
through native draws, texture shadows, stencil additive draws and XML render
textures. Independent RGB channels distinguish diffuse and specular results,
and zero-width spots give zero contribution in both lighting modes.
An additional 144 frames and 288 checks use allocated PSSM and modulative maps
with a foreground caster. Alternating its cast flag changes the enabled
diffuse or specular channel while leaving a sole ambient-only source constant.
Both renderer lighting modes, three shadow light families, Phong and Physical
materials pass with zero WebGL or shader errors.

## Scene/model constructor contracts

The newly located [OgreMaxTypes.hpp](https://chinese.drivehq.com/folder/p4906403/1245194823.aspx)
and [CreateLight/CreateCamera reader](https://chinese.drivehq.com/folder/p4906403/1245180364.aspx)
confirm distinct defaults that cannot be borrowed from scene constructors:

| Omitted setting | Scene reader | Model parameters / creation | Current status |
| --- | --- | --- | --- |
| Light direction | -Z | +Z | Corrected; explicit XML still wins |
| Light castShadows | true | false | Corrected |
| Camera direction after rotation | No direction setter | Default -Z always set | Corrected; explicit zero remains no-op |
| Camera near/far | 100 / 100000 | 100 / 100000 | Constructor evidence confirmed |
| Spot inner/outer | 30° / 40° | 40° / 30° | Corrected; inverted rendering qualified in OGRE mode below |
| Spot falloff | 2 | 1 | Corrected |

Source-reader identity is explicit and local to each conversion/preflight;
nested model instances do not change their host scene light defaults. Public
models force OgreMax before numeric preflight even when the loader's scene dialect
is DotScene. Rectangle extension direction remains -Z because its type is not a
historical model constructor contract. Four CPU regressions cover sync/async,
policies/modes/projections, explicit/zero/omitted values, direct markers, clones,
nested model/host isolation, immutable DOM, rejection before material dependencies
and corrected retry. Sixteen additional pixels/draws prove scene/model camera
rotation-versus-default aiming and light direction/explicit override in both
lighting modes. The former camera no-normal test expectation is corrected from
unverified compatibility rotation to the published constructor/creation contract.

The historical model's inverted cone/falloff defaults are now decoded without
sorting or rejection. Source [Light setters](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp)
impose no ordering constraint. [GPU parameters](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreAutoParamDataSource.cpp)
use inner/outer half-angle cosines; [RTShaderLib](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/RTShaderLib/RTSLib_Lighting.glsl)
clamps the signed ratio, and [per-pixel evaluation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/RTShaderLib/SGXLib_PerPixelLighting.glsl)
does not add an outer-cone cutoff. Therefore an inverted cone is dark on axis,
ramps upward through the transition and remains fully lit outside the inner edge,
including behind the source axis when receiver orientation permits illumination.
The local OGRE shader now preserves this equation. An independently authored C++
Float32 expression probe (`reference/spot-cone-probe.cpp`) prints 0, 0.5, 1.

Three CPU regressions qualify public sync/async modes/policies, defaults/clones,
reader/dialect selection, repeated/empty fields, owned values, immutable DOM and
invalid-token rejection before archive/I/O with corrected retries. A previously
invalid inverted-cone oracle is replaced by an out-of-domain angle, with positive
inverted fixtures added against source evidence. 344 new WebGL pixels/draws compare
the independent cosine equation across scene/model readers, Phong/Standard/
Lambert/Toon, five exponents (0, 0.5, 1, 2, 4), axis/transition/edge neighborhoods,
constructor/empty defaults and source +Z behavior. Existing matrices remain active.
Zero ratio with exponent zero is explicitly dark locally; source GLSL pow(0,0)
has no portable contract. Equal/Float32-collapsed cones retain the documented local
ordered boundary guard. These guards are not upstream renderer equivalence claims.

Native `lightingMode='three'` now defines reversed/equal imported cones through
the local smoothing adapter below. Shadow footprint outside the outer cone,
general mapped-spot/shader/device/clone/controller combinations, exporter versions
and other parameter defaults remain release gates, not complete model-light parity.

## Native spot rendering and lifecycle batch

Native r160 [spot evaluation](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/lights_pars_begin.glsl.js)
uses smoothstep. The [GLSL ES 3.00 specification, section 8.3](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf)
leaves equal/reversed edges undefined. In `lightingMode='three'`, imported spots
now use owned material variants that explicitly clamp the signed cosine ratio
and evaluate `t*t*(3-2*t)` for reversed edges. This is a documented local native
smoothing extension, **not** reproduction of undefined results or OGRE's exponent.
Equal/Float32-collapsed cosines use an inclusive inner-edge step. Ordered imported
cones retain native evaluation. Native distance/colour/specular behavior is kept;
all light properties and global shader chunks stay untouched.

The exported `applyOgreNativeSpotLighting(root)` supports direct graphs and
reapplication. A per-draw imported-light mask matches r160's visible/layer-selected
spot order and [shadow/map priority](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLLights.js).
Ordinary application spots, including reversed/equal native definitions, do not
receive the imported guard. Live angles, visibility, layers and priority changes
update without reactivation; adding/removing graph materials still requires restore
and explicit reapplication. Caller compile/render hooks and cache keys compose;
shared Phong/Standard/Physical/Lambert/Toon material variants are prepared atomically,
while unlit/custom materials stay untouched. Incompatible lighting layouts reject
E_UNSUPPORTED rather than silently miss the guard. Rectangle LTC can follow this
layer, and public later-layer failure releases owned spot variants, never borrowed
materials. Ordered idempotent restore releases rebuilt shadow materials, preserves
replacements and in-place array edits, disposes variants and restores preceding
lighting layers. Copied controllers, out-of-order independent restoration, arbitrary
shader/shadow/device combinations and complete lifecycle/format parity stay open.

Seven CPU regressions qualify hooks/sharing/global isolation, native identities,
visible hierarchy/layers/map-shadow sorting/stable ties/external scenes, changed
arrays, unsupported layouts, preparation/later-layer failure cleanup, sync/async
scene/model composition and reapplication. 752 new pixels/draws compare an independent
native smoothing equation across four material families, both projections/readers,
five ignored source exponents, transition boundaries, default/empty fields, model
+Z and equal/Float32-collapsed edges. A further 88 pixels/draws mix red/green imported
and blue ordinary spots over live priority, white-map, visibility/layer, cone mutation
and recovery states. These prove mask routing/native preservation for those cases, not arbitrary
mapped patterns or actual source shadow footprint equivalence. The existing 344
OGRE inverse-cone pixels and all older renderer matrices remain active.

## Rectangular LTC rendering batch

The previously recorded axial LTC defect is now corrected for imported XML
rectangular lights on local MeshStandardMaterial/MeshPhysicalMaterial variants.
At near-zero view tangent, the shader selects a deterministic perpendicular axis;
ordinary tangents remain unchanged. The installed r160 chunk's global contents,
caller materials and ordinary native-only graphs are untouched. Both `ogre` and
`three` lighting modes activate this rendering correction, independently of
point/spot falloff. The public `applyOgreRectLighting(root)` helper supports
explicit activation/reapplication of a custom graph with imported rectangle data.

`root.userData.restoreOgreLighting()` restores the rectangle layer and then its
preceding attenuation layer. Restoration is idempotent, disposes owned variants,
preserves replaced materials and handles reordered/appended/truncated material
arrays without erasing application edits. Restore before graph edits or
reapplication. Independently restoring a preceding layer out of order, copied
root controllers and automatic clone/JSON rebuilding remain unqualified.
Unsupported custom physical shader shapes reject E_UNSUPPORTED on compilation.
Preparation failures preserve existing materials and dispose only prepared
variants; public activation failure also releases its newly created attenuation
layer without disposing borrowed materials.

Six CPU regressions cover local/global isolation, hooks/cache composition,
Standard/Physical sharing/arrays, fallback/exclusion, compile rejection,
preparation/public failure cleanup and restoration/reapplication. One hundred
new WebGL pixels/draws span both PBR families, modes and projections, axial/
ordinary views, front/back facing and power recovery; four off-centre axial
samples exercise the second perpendicular-axis branch. The existing imported/
native axial pair now proves imported illumination versus unchanged native
darkness, while the prior 36 rectangle-limit and 576 directional/spot pixels
remain active. This closes the identified axial defect for these cases, not
arbitrary shaders, layered shadow/graph lifecycles, all devices or source
rectangular attenuation/specular parity.

Reference: native [r160 LTC basis](https://github.com/mrdoob/three.js/blob/r160/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js).
The local fallback algorithm and fixtures are independently authored.

## Numeric conversion batch

`readLightValues` is now the single CPU-only decoder used by XML preflight and
light construction. Type, power/alias, complete RGB values, raw normals, repeated
attenuation/range carry-over, cone/falloff and rectangle dimensions validate
before native light/shadow creation or LTC setup. Shared flag/queue/visibility/
distance parsing also runs before public scene resource discovery. Empty
attenuation/range tokens retain the preceding source values; explicit zero range
remains distinguishable from no range, including directional/rectangle extension
properties. DotScene's first numeric block and OgreMax's repeated setters remain
unchanged. Returned vectors/arrays/records are independently owned and caller DOM
is not modified.

Power, RGB and their individual radiance products must fit finite GPU Float32;
rectangle dimensions must stay positive in Float32. These local numerical guards
do not quantize accepted values or claim whole-frame overflow safety. Rect normals
normalize scaled components instead of squared length/reciprocal multiplication,
so tiny and very large finite directions keep their orientation.

Three new CPU regressions span 24 invalid-input categories across strict/permissive,
both dialects and both lighting modes: 384 rejected sync/async operations before
RTT/archive/dependency effects and 192 corrected retries. Additional checks cover
owned decoded values, source empty-token behavior, explicit zero range on all four
light types and rectangle normal/size limits. Thirty-six WebGL pixels/draws cover
both dialects, three raw magnitudes, opposite facing and power off/on recovery.

The numeric batch originally found an exactly axial one-pixel orthographic
rectangle witness dark in native r160 and the imported graph. The native LTC basis normalizes
`V - N * dot(V,N)`, whose tangent is zero in this case. Two retained pixels prove
the native failure versus the corrected imported illumination above. The visible numeric
matrix still uses an off-axis perspective witness. Rect lighting is a compatibility
extension rather than a historical OgreMax light type; general projection/material
parity stays open. The 576-pixel directional/spot matrix and older fixtures still
run unchanged. Runtime attenuation coefficients/unit conversion, ignored source
no-effect fields, deferred attachments and full GPU/lifecycle/versioned inventory
continue to have their separate boundaries.

## Source direction, hierarchy and XML preflight

Imported directional and spot lights now provide native Three.js illumination
from the same source direction used by the shadow converters. OGRE Light::update
rotates the raw local normal by its owner node's derived orientation, without
parent scale or movable-local rotation. A native child target previously let
those transforms skew the illumination while shadows still used the source
vector. Owned targets now construct a scale-free world position one unit from
the light, without inverting a potentially singular matrix. Both native matrix
update APIs, target world-position queries and target descendants are covered.
Subnormal/very large valid normals normalize by component division; raw magnitude
is unchanged in `userData.ogreLightDirection` for LiSPSM and other source callers.
Unrepresentable world offsets reject `E_FORMAT` instead of silently extinguishing
the light, and corrected data can be retried.

For live XML-light aiming, set `light.userData.ogreLightDirection = [x, y, z]`.
Editing the owned `target.position` no longer changes illumination; its local
data stays intact. `lightingMode = 'three'` opts out of source falloff/specular
shaders, not XML direction semantics. Ordinary application-created Three.js
lights retain their native target contract. Explicitly replacing an owned
target with an application-native target relinquishes this illumination bridge;
source shadow metadata remains separate and must not be assumed synchronized.

Native light/scene cloning retains the specialized target update behavior,
exactly one owned target, independent direction data and independent shadow
camera resources. Recursive=false excludes non-target application descendants;
the target still clones independently, as in native Three.js. JSON stores source
data, but ObjectLoader does not reconstruct these specialized classes or runtime
controllers: JSON parity is not claimed.

The 15-owner light/transform grammar checks root/leaf spelling and nested rotation
axis/angle and scale aliases, including repeated or dialect-ignored blocks.
Shared application-data validation is retained with one diagnostic per mistake.
Public scene root/node/modelInstance light spelling, transform numbers and data
preflight before RTT allocation, archive mounting and mesh/material I/O; opaque
unknown subtrees never become active light owners. Deferred/new attachments
still validate at population, and replaced model descriptions use their existing
isolated converter. Cone, type and constructor values now use the shared decoder
above; activation-time attenuation coefficients/unit conversion remain separate.
Rotation/scale, rect/sourceSize, alternate quadratic spelling, render queue/
distance and typed application data are documented compatibility extensions,
not proof of their presence in the historical 2008 reader.

Eight new CPU regressions cover all grammar owners, strict/permissive sync/async
entry points, no-I/O/immutable DOM/retry, hidden input mistakes, singular/negative
scales, local rotation/target isolation, descendants, dynamic data, cloning,
source-free native fallback and numeric limits. The WebGL matrix compares 96
imported configurations with independent native world-target witnesses over
three states: 576 pixels/576 one-receiver draws. It covers both directional/spot
types, all four supported lit material families, both lighting modes/dialects,
nonuniform/zero/negative scales, live updates and cloned-light reattachment.
Existing mixed XML/native spotlight exponent pixel oracles are unchanged; that
fixture now changes imported source metadata rather than a native target.
General clone controller restoration, arbitrary GPU programs, all shadow/
material/device combinations, activation/deferred-resource preflight and exporter-version
coverage remain release gates.

Evidence: published [OgreMaxScene LoadLight reader](https://chinese.drivehq.com/folder/p4906403/1245180367.aspx),
pinned [OGRE Light::update](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp)
and native r160 `DirectionalLight.copy`, `SpotLight.copy`, `WebGLLights.setupView`
in the installed Three.js dependency. This is source-derived qualification of
the cases above, not proof of all OgreMax versions.

## Attenuation, colour and lifecycle

`OgreMaxLoader` activates XML point and spot attenuation and imported-light
specular colour by default on the
complete graph returned by `parse()`, `parseAsync()` or `load()`. The activation
occurs after scene resources and material overrides are assembled. Set
`loader.lightingMode = 'three'` before an operation to retain native Three.js
falloff instead, with deterministic reversed/equal imported cone smoothing above.
The explicit `applyOgreAttenuation(root, unitsPerMeter)` export
remains available for custom graphs and reapplication; it returns the same
restoration function when the root is already active with the same units.
An already active root rejects a different unit conversion until restored.
`root.userData.restoreOgreLighting()` restores native decay, range and source
materials and disposes the owned shader variants. For a converted scene, the
helper infers its XML `unitsPerMeter`; other graphs default to 1. Pass 100
explicitly when applying to a separate centimetre graph converted to metres.

The XML `lightAttenuation` fields are `range`, `constant`, `linear`, `quadric`.
The published DotScene DTD instead spells the final coefficient `quadratic`;
both spellings are accepted, and conflicting values fail validation. Unknown
light children and attributes are recorded as diagnostics or rejected in strict
mode, including misspelled coefficient and colour fields.
The OgreMax reader visits repeated light children in XML order. Each diffuse
or specular colour replaces the full prior RGB value (missing channels become
zero); `lightAttenuation` updates only its nonempty attributes, retaining the
earlier range and coefficients. Repeated `lightRange` similarly updates only
nonempty inner, outer and falloff fields. A repeated `normal` replaces the
prior light direction. DotScene retains its first-child dialect. CPU tests
cover carry-over, empty tokens, earlier invalid blocks and dialect order; a
paired WebGL spotlight fixture compares repeated fields with their equivalent
single final state.
Their source defaults are 100000, 1, 0, 0. Point and spot light variants use
`1 / (constant + linear*d + quadric*d*d)` and stop beyond range. Linear and
quadratic coefficients are multiplied by unitsPerMeter and its square, while
range is divided by unitsPerMeter. Ordinary application-created lights retain
their native falloff. Zero constant is allowed; all-zero and negative coefficient
sets are rejected. The shader denominator is floored at 1e-6 to avoid a singular
infinite value at the light origin; this is a defined numerical guard.

For imported spots, `lightRange` reads full-cone `inner`, `outer` angles in
radians and a nonnegative `falloff` exponent. Scene defaults are 30°, 40°, 2;
historical OgreMax model defaults are 40°, 30°, 1.
The native SpotLight stores the half-angle and corresponding penumbra, while
the explicit shader path computes `t = clamp((cos(a) - cos(outer/2)) /
(cos(inner/2) - cos(outer/2)), 0, 1)` and multiplies radiance by `t^falloff`.
Here `a` is the angle from the spot axis to the receiver. For ordered cones, values at and outside
the outer edge are zero, including exponent zero; values at and inside the inner
edge are one. This boundary rule also defines coincident cones and cones whose
cosines collapse to the same GPU float. A negative, nonfinite or float32-overflow
exponent is rejected. Inverted cones keep the signed denominator and reverse the
transition, with zero ratio explicitly dark even at exponent zero; see the model
constructor batch above. Source metadata uses `light.userData.ogreSpotFalloff`.
Ordinary application-created spots still use Three.js `smoothstep` angular
attenuation; the private selector changes imported spots only.

OGRE stores independent diffuse and specular colours on each light; the pinned
OGRE constructor defaults them to white and **black**, respectively. XML
`colourDiffuse` and `colourSpecular` are imported separately, including on
directional lights. When a colour element is present, the OgreMax reader defaults
its missing RGB attributes to zero; an absent diffuse element leaves the white
light default. On Phong and Standard receivers, point/spot/directional
specular radiance uses the XML specular colour, while diffuse radiance uses the
XML diffuse colour. A diffuse-black light can therefore still produce a
specular highlight. The shader applies spot texture colour and additive shadow
visibility to both contributions. Modulative shadows apply their final mask
once. Application-created lights keep their native diffuse/specular behaviour.
Colours and intensities are refreshed during material rendering, and directional
colours follow Three.js shadow-priority ordering and camera-layer filtering.
Lambert/Toon have no direct specular term. Rect-area lights and arbitrary custom
shaders are not qualified for independent OGRE specular rendering.

XML `type="rect"` lights now initialize Three.js's WebGL LTC uniform textures
once, only after valid dimensions and direction have been parsed. This is the
addon-required global `THREE.UniformsLib` setup, not a disposable scene-owned
resource. Their `normal` child orients the light's local -Z face; repeated
OgreMax normals use the final direction and validate earlier ones, while
DotScene uses its first child. A forward/backward WebGL pixel pair on a
MeshStandardMaterial proves direct illumination. Three.js rect lights support
PBR materials but do not cast shadows. OGRE-specific rectangular attenuation,
separate specular colour, shadow and combined rotation/normal semantics remain
unqualified.

The implementation uses private negative decay selectors and cloned native lit
materials, not global shader changes. Supported receiving shader families are
Phong, Standard, Lambert and Toon. Shared source materials share a variant.
Restoration returns original decay/range/materials and disposes owned variants;
an application replacement material is not overwritten during restoration.

Restore before changing the graph/materials or reapplying with other units.
Attenuation can be activated before or after modulative shadows. It prepares
materials beneath the owned shadow layer, then removes that layer so the next
configure/render rebuilds shadows over the new materials. Restoration performs
the inverse transition; it is idempotent and does not leave an attenuation shader
inside subsequently rebuilt shadow materials. The shadow resource context still
owns its cached variants. No global shader chunks are modified.

CPU and WebGL regressions cover both activation orders, repeated frames and two
activation/restoration cycles on a Phong receiver illuminated by an XML point
light with a directional modulative shadow. These tests do not qualify every
material, shadow technique or graph mutation. Dynamic graph/material replacement,
rect-area lights, arbitrary custom lit shaders and exact OGRE visual equivalence
remain incomplete.
Unlit materials are left untouched. Default activation covers the fully assembled
imported graph, not later application-added materials.

Unit tests cover coefficient selection, multiple imported lights, unmodified
native lights, unit conversion, material sharing, invalid coefficients and
restoration. WebGL tests compare decoded linear pixel radiance for constant,
linear and quadratic point-light attenuation, plus range cutoff. Linear-target
WebGL tests additionally check XML spot exponents 0, 0.5, 1, 2 and 4, cone
boundaries, collapsed cones and Phong/Standard/Lambert/Toon receivers. A
three-channel fixture distinguishes two XML spot exponents from an ordinary
Three.js spot. Loader tests verify automatic sync/async/URL activation, converted
units, idempotent restoration, explicit Three.js mode and rollback on invalid
XML coefficients. Arbitrary material/shadow combinations and exact
diffuse/specular separation on Phong/Standard is checked with point, spot and
directional WebGL pixel cases, including black default specular, native lights,
directional shadow ordering and additive/modulative shadow masking. Other
material/shadow combinations remain to qualify.

Sources: OgreMaxScene `LoadLightAttenuation` and `LoadLightRange` in the
[historical reader](https://www.drivehq.com/folder/p4906403/1245180367.aspx),
default coefficients and angles in pinned
[OGRE Light.cpp](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreLight.cpp),
the [OGRE lighting equation](https://ogrecave.github.io/ogre/api/13/class_ogre_1_1_light.html),
and the pinned [RTShaderLib angle evaluation](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/RTShaderLib/RTSLib_Lighting.glsl).
The [OgreMaxUtilities reader](https://www.drivehq.com/folder/p4906403/1245180384.aspx)
supplies the sparse RGB defaults; the checked-in [DotScene DTD](reference/dotscene.dtd)
uses the alternate quadratic coefficient name.
