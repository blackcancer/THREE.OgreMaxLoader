# Technique collections and shadow receiver partition

This batch corrects a shared material/shadow contract. It is not a stencil
implementation, a full material-script translator or a complete V2 release.

## Primary evidence

The pinned OGRE revision is `5cccbeec824798629931cfd9184bde729610e30d`:

- [Pass::isTransparent](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePass.cpp) tests RGB destination dependence; diffuse opacity and independent alpha factors do not select transparency.
- [Technique](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTechnique.cpp) delegates transparency, depth/colour state and sorting settings to its first pass.
- [RenderPriorityGroup::addRenderable](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreRenderQueueSortingGrouping.cpp) places destination-dependent techniques in the transparent collection only when depth read/write or colour writes are disabled; forced sorting also selects that collection.
- [TextureShadowRenderer](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp) renders non-integrated receiver passes over solid collections, not transparent collections.
- [SceneManager](https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreSceneManager.cpp) renders transparent collections normally after automatic shadow passes.

The public [material-script documentation](https://github.com/OGRECave/ogre/blob/master/Docs/src/material-scripts.md)
describes blend/depth defaults and sorting directives; it does not replace the
pinned source semantics. Three.js r160 [WebGLPrograms](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLPrograms.js),
[WebGLState](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLState.js)
and [WebGLShadowMap](https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js)
establish the native blending, uniform and shadow-caster interfaces.

## Material conversion

| First-pass state | Source collection |
| --- | --- |
| Default/replace factors, even diffuse alpha below one | Solid |
| RGB `src_alpha zero`, including independent alpha blending | Solid: RGB does not depend on the destination |
| RGB destination dependence with depth read/write and colour write on | Solid |
| RGB destination dependence with any of those states off | Transparent |
| Adapter explicitly sets `userData.ogreTransparentSortingForced=true` | Transparent |

Destination dependence means a nonzero RGB destination factor, or a source
factor using destination colour/alpha (including their complements). Separate
alpha factors and blend equations still execute on the GPU but do not change
the source collection. Diffuse declarations no longer override previous blend
settings or accidentally activate alpha blending. Default replace uses native
NoBlending to retain fragment alpha without Three's default NormalBlending
opaque-alpha replacement. Explicit custom factors remain active in the solid
Three.js collection.

Every converted technique pass gets the first pass's collection membership;
its own factors/depth/colour state remain independent. A private WeakMap retains
first-pass identity for shadow selection. Loader-created variants preserve
resource origin; static/instance reparenting cannot turn a later pass into a new
first pass. No cyclic material references are inserted into userData. Native
non-custom materials use their transparent flag as the compatibility input;
unrelated native material clone/JSON rehydration is not inferred.

General priority/unsorted transparent ordering, forced-sort script conversion,
automatic refresh of all runtime material state and arbitrary multipass lighting
remain separate gates. Supporting a supplied adapter sorting flag does not
establish translation of every material script directive.

## Shadow binding and ownership

For non-integrated additive/modulative texture techniques, fully transparent-
collection objects temporarily stop receiving automatic shadows. Their original
flag/material identities are restored when disabling or reconfiguring. Integrated
modes retain native shader-controlled receipt rather than applying this automatic
partition. XML caster/receiver flags remain distinct; caster transparency policy
is not changed by this receiver batch.

Mixed material arrays represent independent slot techniques. Eligible slots
receive ordinary/modulative/projected shadows; ineligible slots get owned native
shader variants with standard `receiveShadow` declaration replaced by constant
false. Illumination, alpha, blend/depth settings, deformation and caller compile/
cache/per-draw render hooks remain. The common variant factory now explicitly
retains onBeforeRender, which native Material.copy otherwise drops. This also
keeps upstream OGRE lighting refresh callbacks active through shadow variants.
Global ShaderChunks/prototypes and borrowed materials are
untouched. Standard include or expanded declaration forms work; hard-coded
independent shadow programs are not translated.

A named custom receiver overlay accepts source solids, including blended passes
with depth writing. A transparent collection is skipped, not blanket-rejected.
Mixed arrays retain group order and use an owned invisible placeholder for
ineligible slots. Hidden eligible slots do not cause a projected pass merely
because another ineligible slot is visible. Existing geometry/deformation/group
validation still applies, and malformed material slots reject before renderer
mutation. Dynamic depth/material edits refresh receipt on reconfiguration;
this does not establish general render-list ordering parity for arbitrary edits.

Prepared variants/placeholders are registered before publication. A later clone
failure removes new cache/allocation entries and preserves renderer state,
original error identity, graph flags/materials and borrowed resources. Retry is
independent. Existing configured variants remain owned by their resource context.

## Qualification

Ten CPU regressions cover 800 factor/depth/colour combinations, sixteen script
order/depth/blend configurations, independent alpha/defaults, first-pass and
variant ownership, native hook/cache/uniform/chunk isolation, five techniques,
mixed slots, runtime edits, hidden slots, allocation rollback, invalid-slot retry,
32 public XML dialect/strict/lighting/technique combinations and ordinary/static/
instanced assembly. Two legacy material transparency expectations are corrected
to source solid membership while all opacity/colour/factor/equation assertions
remain. The old custom receiver test retains invalid array/group rejection,
not an incorrect blanket rejection of blended solids; new tests separately prove
positive blended solids and skipped transparent collections.

`npm run test:browser:receivers` adds 432 imported frames and 432 independent
native controls, 864 pixel probes each, with exact main-pass draw counts and GL
error zero. A 64-configuration Lambert mixed-slot matrix covers directional/point,
both projections, four techniques, both lighting modes and strict policies at
initial/made-solid/moved-caster states. A separate 64-configuration unlit/custom-
overlay matrix checks shadowed/moved/recovered states with/without source depth
writes. Sixteen additional point/OGRE cases restore and reapply the lighting
scope after changing source attenuation range to zero; exact black controls and
per-draw callback counters prove real wrapped-material rebinding. This does not
claim automatic mutation of snapshotted coefficients without reactivation.
Native slot controls use separate receiver meshes, not the imported
partition helpers. Casters are double-sided and colour/depth-write disabled in
the main view, while their native depth/distance shadow pass still writes; moving
them outside the view reduces exact draw counts. The diffuse-only Lambert
witness avoids the nonzero fast-Schlick approximation even at zero Phong F0;
broader material-family numerical parity is not claimed.

Thirty-two further script/projection/strict/order cases check exact RGBA against
explicit native factor controls: default/replace `(255,0,0,64)`, independent
source-alpha RGB `(64,0,0,64)`, and alpha blending over green `(64,191,0,207)`.
These prove actual blending/alpha behavior, not just material metadata.

Coverage thresholds and production scope remain unchanged; no tests or files
are excluded. Stencil, transparent caster opt-in/order, automatic illumination-
stage decomposition, every transparent/queue/multipass combination, other shader
families, whole-graph controller clone/JSON and exporter-version completeness
remain open in V2-RELEASE-GATES.md.
