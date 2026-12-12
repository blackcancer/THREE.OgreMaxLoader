import { setTextureLayerMode } from './texture-layers.js';
import * as THREE from 'three';
import { check, OgreMaxError } from './xml.js';
import { cloneMaterial, originalMaterial } from './material-variants.js';
import { materialResources } from './material-library.js';
import { techniqueIlluminationStage } from './shadow-receivers.js';
import { automaticIlluminationPlan } from './material-illumination.js';
import { isAdditiveViewport } from './stencil-context.js';

const acceptedFactoryMaterials = new WeakSet();
const fields = ['ambient', 'perLight', 'decal'];

/**
 * Retain a source draw callback and guard each owned phase's linear context.
 * Manual/unlit stages do not need shader rewriting but still share the same
 * accumulation policy. Adapter outputs keep their explicit application contract.
 * @param {THREE.Material} material - Owned stage to wrap.
 * @param {THREE.Material} source - Borrowed callback provider.
 * @param {boolean} shadowed - Native-map exclusion policy.
 * @returns {void}
 * @internal
 */
function guardDraw(material, source, shadowed) {
  const before = source.onBeforeRender;
  material.onBeforeRender = function (renderer, ...args) {
    before.call(this, renderer, ...args); linearDraw(renderer, shadowed);
  };
}

/**
 * Verify that a prepared illumination draw accumulates radiance linearly.
 * Native r160 ordinary RTTs output linear colour without tone mapping; require
 * a single floating RGBA texture in a linear/no-colour-space target to retain HDR
 * contributions for standalone callers. An XML viewport uses its actual colour
 * precision and blending support. A direct canvas path requires linear output
 * and NoToneMapping. Stencil receipt requires native shadow maps to be disabled.
 * This checks current state after source per-draw callbacks as well as compile;
 * it does not allocate an accumulation target or implement final compositing.
 * @param {THREE.WebGLRenderer} renderer - Imminent native renderer.
 * @param {boolean} shadowed - Stencil rather than native-map receipt requested.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for incompatible accumulation/settings.
 * @internal
 */
function linearDraw(renderer, shadowed) {
  check(renderer?.isWebGLRenderer && typeof renderer.getRenderTarget === 'function', 'Illumination draw needs a WebGLRenderer', 'E_RUNTIME');
  const target = renderer.getRenderTarget();
  if (target) {
    check(!target.isXRRenderTarget && target.texture?.isTexture
      && [THREE.NoColorSpace, THREE.LinearSRGBColorSpace].includes(target.texture.colorSpace)
      && (isAdditiveViewport(renderer, target) || target.texture.format === THREE.RGBAFormat
        && [THREE.FloatType, THREE.HalfFloatType].includes(target.texture.type)),
    'Illumination stages need a linear floating RGBA target or an XML viewport attachment', 'E_UNSUPPORTED');
  } else {
    check(renderer.outputColorSpace === THREE.LinearSRGBColorSpace && renderer.toneMapping === THREE.NoToneMapping,
      'Illumination stages need linear untone-mapped framebuffer output', 'E_UNSUPPORTED');
  }
  check(!shadowed || !renderer.shadowMap.enabled, 'Stencil illumination cannot combine with native shadow-map rendering', 'E_UNSUPPORTED');
}

/**
 * Configure the owned per-light pass for additive RGB while retaining frame
 * alpha and depth seeded by the ambient pass. Equal depth avoids illuminating a
 * different surface; stable geometry/deformation across phases is required.
 * Optional stencil equality zero restricts direct light to unshadowed pixels.
 * @param {THREE.Material} material - Owned phase variant.
 * @param {boolean} shadowed - Use the current per-light stencil mask.
 * @returns {void}
 * @internal
 */
function lightPass(material, shadowed) {
  material.transparent = false; material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation; material.blendSrc = THREE.OneFactor; material.blendDst = THREE.OneFactor;
  material.blendEquationAlpha = THREE.AddEquation; material.blendSrcAlpha = THREE.ZeroFactor; material.blendDstAlpha = THREE.OneFactor;
  material.depthWrite = false; material.depthTest = true; material.depthFunc = THREE.EqualDepth;
  material.stencilWrite = shadowed; material.stencilWriteMask = 0;
  material.stencilFunc = THREE.EqualStencilFunc; material.stencilRef = 0; material.stencilFuncMask = 0xff;
  material.stencilFail = THREE.KeepStencilOp; material.stencilZFail = THREE.KeepStencilOp; material.stencilZPass = THREE.KeepStencilOp;
}

/**
 * Wrap a standard BRDF fragment for ambient or direct-only radiance.
 * Split accumulators after native lighting, preserving subsequent AO/material
 * expressions rather than replacing final outgoingLight. Clearcoat/sheen direct
 * or indirect auxiliaries follow the same split. Point/spot/OGRE source hooks
 * retain their native shader light indices and current intensity records.
 * Per-light fog keeps attenuation but removes repeated fog colour; native and
 * already-expanded exact OgreMax fog layouts are supported. Phong environment
 * multiply remains active, mix keeps its attenuation only and add contributes
 * only to the ambient stage. Expanded/custom unsupported layouts reject.
 * @param {THREE.Material} source - Borrowed supported lit material.
 * @param {'ambient'|'per_light'} stage - Radiance split.
 * @param {boolean} shadowed - Required stencil accumulation policy.
 * @param {Set<THREE.Material>} owned - Immediate variant ownership ledger.
 * @returns {THREE.Material} Owned variant retaining source hooks/resource refs.
 * @internal
 */
function nativeStage(source, stage, shadowed, owned) {
  const material = cloneMaterial(source); owned.add(material);
  if (stage === 'per_light') lightPass(material, shadowed);
  const compile = source.onBeforeCompile, key = source.customProgramCacheKey;
  guardDraw(material, source, shadowed);
  material.onBeforeCompile = function (shader, renderer) {
    linearDraw(renderer, shadowed); compile.call(this, shader, renderer);
    const marker = '#include <lights_fragment_end>';
    check(shader.fragmentShader?.split(marker).length === 2, 'Illumination split needs one native lighting-end marker', 'E_UNSUPPORTED');
    const direct = stage === 'ambient';
    const component = direct ? 'direct' : 'indirect', auxiliary = direct ? 'Direct' : 'Indirect';
    const split = `
      reflectedLight.${component}Diffuse = vec3(0.0);
      reflectedLight.${component}Specular = vec3(0.0);
      ${direct ? '' : 'totalEmissiveRadiance = vec3(0.0);'}
      #ifdef USE_CLEARCOAT
        clearcoatSpecular${auxiliary} = vec3(0.0);
      #endif
      #ifdef USE_SHEEN
        sheenSpecular${auxiliary} = vec3(0.0);
      #endif
    `;
    shader.fragmentShader = shader.fragmentShader.replace(marker, `${marker}\n${split}`);
    if (!direct) {
      const fog = text => text.replace(/gl_FragColor\.rgb\s*=\s*mix\(\s*gl_FragColor\.rgb\s*,\s*fogColor\s*,\s*fogFactor\s*\)\s*;/g,
        'gl_FragColor.rgb *= (1.0 - fogFactor);');
      shader.fragmentShader = fog(shader.fragmentShader.replace('#include <fog_fragment>', fog(THREE.ShaderChunk.fog_fragment)));
      const environment = THREE.ShaderChunk.envmap_fragment
        .replace('outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );',
          'outgoingLight *= (1.0 - specularStrength * reflectivity);')
        .replace('outgoingLight += envColor.xyz * specularStrength * reflectivity;', '');
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_fragment>', environment);
    }
  };
  material.customProgramCacheKey = function () { return `${key.call(source)}:ogre-illumination:${stage}:${shadowed}`; };
  return material;
}

/**
 * Materialize one converted OGRE fixed-function stage without owning textures.
 * RGB texture modulation is deferred to a lighting-disabled decal; cutout alpha
 * remains in ambient/direct passes when declared. Source depth/raster policy is
 * retained for derived passes. The synthetic black seed uses default depth and
 * replacement blending. Direct and decal factors apply to alpha as in OGRE,
 * unlike the generic Three BRDF split's alpha-preserving accumulation policy.
 * Native Phong lighting remains compiled for decals but its outgoing radiance
 * is replaced by texture-only colour before native opacity/fog/output handling.
 * Unsupported expanded shader markers reject rather than guess a layout.
 * @param {THREE.Material} source - Current converted source variant.
 * @param {'ambient'|'perLight'|'decal'} field - Scheduled phase.
 * @param {'whole'|'split'|'seed'} role - Technique compiler decision.
 * @param {object} description - Private converted alpha/texture policy.
 * @param {boolean} shadowed - Per-light stencil receipt policy.
 * @param {Set<THREE.Material>} owned - Immediate material allocation ledger.
 * @returns {THREE.Material} Owned stage; all resource references remain borrowed.
 * @internal
 */
function convertedStage(source, field, role, description, shadowed, owned) {
  const lit = source.isMeshPhongMaterial;
  check(lit || source.isMeshBasicMaterial, 'Converted illumination needs its native fixed-function material family', 'E_UNSUPPORTED');
  const material = lit && field !== 'decal'
    ? nativeStage(source, field === 'perLight' ? 'per_light' : 'ambient', shadowed, owned)
    : cloneMaterial(source);
  owned.add(material); guardDraw(material, source, shadowed);
  if (field === 'ambient' && lit) {
    material.color.fromArray(source.userData.ambient ?? [1, 1, 1]);
    material.specular.setRGB(0, 0, 0); material.vertexColors = false;
  }
  if (role === 'seed') {
    material.color.setRGB(0, 0, 0); material.emissive?.setRGB(0, 0, 0);
    material.opacity = 1; material.alphaTest = 0; material.alphaToCoverage = false;
    material.colorWrite = true; material.depthTest = true; material.depthWrite = true;
    material.depthFunc = THREE.LessEqualDepth; material.blending = THREE.NoBlending;
    material.transparent = false; material.side = THREE.FrontSide;
    material.polygonOffset = false; material.stencilWrite = false;
  }
  if (field === 'perLight') {
    material.depthWrite = source.depthWrite; material.depthTest = source.depthTest; material.depthFunc = source.depthFunc;
    material.blendSrcAlpha = THREE.OneFactor; material.blendDstAlpha = THREE.OneFactor;
  }
  if (role !== 'whole' && field !== 'decal') {
    if (!description.alphaRejected || role === 'seed') {
      setTextureLayerMode(material, 'off');
      for (const slot of source.userData.ogreTextureSlots ?? []) if (slot) material[slot] = null;
    } else if (!setTextureLayerMode(material, 'alpha') && material.map) {
      const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        // Projective RTT bindings expand the native chunk before this pass
        // preserves only the sampled alpha.
        const marker = shader.fragmentShader?.includes('#include <map_fragment>')
          ? '#include <map_fragment>' : 'diffuseColor *= sampledDiffuseColor;';
        check(shader.fragmentShader?.split(marker).length === 2, 'Cutout illumination needs one native texture marker', 'E_UNSUPPORTED');
        shader.fragmentShader = shader.fragmentShader.replace(marker,
          `vec3 ogreUntexturedColour = diffuseColor.rgb;\n${marker}\ndiffuseColor.rgb = ogreUntexturedColour;`);
      };
      material.customProgramCacheKey = function () { return `${key.call(this)}:ogre-texture-alpha`; };
    }
  }
  if (field === 'decal' && role === 'split') {
    material.color.setRGB(1, 1, 1); material.vertexColors = false;
    material.transparent = false; material.stencilWrite = false;
    material.blending = THREE.CustomBlending; material.blendEquation = THREE.AddEquation;
    material.blendSrc = THREE.DstColorFactor; material.blendDst = THREE.ZeroFactor;
    material.blendEquationAlpha = THREE.AddEquation;
    material.blendSrcAlpha = THREE.DstAlphaFactor; material.blendDstAlpha = THREE.ZeroFactor;
    const layered = setTextureLayerMode(material, 'decal');
    const compile = source.onBeforeCompile, key = source.customProgramCacheKey;
    material.onBeforeCompile = function (shader, renderer) {
      linearDraw(renderer, shadowed); compile.call(this, shader, renderer);
      if (layered) return;
      const marker = '#include <opaque_fragment>';
      check(shader.fragmentShader?.split(marker).length === 2, 'Converted decal needs one native opaque marker', 'E_UNSUPPORTED');
      shader.fragmentShader = shader.fragmentShader.replace(marker, `outgoingLight = diffuseColor.rgb;\n${marker}`);
    };
    material.customProgramCacheKey = function () { return `${key.call(source)}:ogre-texture-decal`; };
  }
  return material;
}

/**
 * Prepare owned additive illumination materials for one current source pass.
 * Native BRDF splitting supports Phong/Lambert/Toon/Standard/Physical without
 * transmission; unlit Basic/line/point/sprite/matcap/depth/normal families retain
 * one ambient clone. Complete converted manual technique assignments retain the
 * selected original pass unchanged in ambient/perLight/decal, except optional
 * owned per-light stencil gating. Partial manual techniques use auto splitting.
 * Automatic lit splitting requires an opaque replace pass that reads/writes
 * depth and has no preexisting stencil policy; otherwise use a manual technique
 * or explicit factory. Standard-profile converted fixed-function techniques
 * instead use source-order OGRE ambient/direct/decal compilation across all
 * passes, with texture removal, cutout alpha retention and black depth seeding.
 * StarMade-profile and ordinary Three materials retain generic BRDF splitting.
 * Iterated/custom-program script passes still require explicit adaptation.
 * General custom/expanded/displacement/transmission programs require a trusted
 * explicit factory; native shader layouts still validate when compilation occurs.
 *
 * A synchronous factory receives frozen {material,shadowed,manualStage} and
 * returns {ambient,perLight,decal}, absent fields meaning null. Every non-null
 * output must be a distinct fresh owned Material, never a borrowed library
 * resource or a previously accepted output. Returned textures/uniform resource
 * values remain borrowed. Known stage candidates release on malformed results;
 * async factories reject and consume late results/rejections with owned cleanup.
 * Allocations made by a factory before it throws remain its own responsibility.
 * Factory shaders/linear accumulation/light selection are application contracts.
 *
 * Draw ambient once, then perLight with createOgreStencilLightScope selection
 * and an independently prepared stencil per light, then optional decal. Native
 * Native, manual and unlit variants require a linear floating target,
 * untone-mapped linear canvas or loader-managed XML viewport attachment,
 * stable geometry/depth between stages and native shadow maps disabled for stencil.
 * Target provisioning, queue orchestration and final tone/output conversion are
 * not performed here. Source fields are snapshots except preserved hooks/shared
 * shader uniforms/textures; application mutations are not transactionally undone.
 * @param {THREE.Material} source - Current source pass or loader variant.
 * @param {object} [options={}] - shadowed (default true), optional factory and
 * techniqueMaterials Map keyed by original material identity for current peer
 * variants of the same drawable/slot (used by converted auto compilation).
 * @returns {object} ambient/perLight/decal Material-or-null, mode and idempotent
 * dispose() attempting all owned material releases without source disposal.
 * @throws {OgreMaxError} Invalid source/settings, unsupported auto family/layout,
 * async/malformed/reused/borrowed factory output or nonlinear draw configuration.
 * @throws {*} Original native allocation/compile/disposal failure after cleanup.
 */
export function prepareOgreStencilIlluminationMaterials(source, options = {}) {
  check(source?.isMaterial, 'Illumination preparation needs a Material');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['shadowed', 'factory', 'techniqueMaterials'].includes(key)), 'Invalid illumination material options');
  const shadowed = options.shadowed ?? true;
  check(typeof shadowed === 'boolean' && (options.factory === undefined || typeof options.factory === 'function'), 'Invalid illumination material policy');
  check(options.techniqueMaterials === undefined || (options.techniqueMaterials instanceof Map
    && [...options.techniqueMaterials].every(([key, value]) => key?.isMaterial && value?.isMaterial)), 'Invalid technique material variants');
  const owned = new Set(), borrowed = materialResources(source), manualStage = techniqueIlluminationStage(source);
  for (const resource of options.techniqueMaterials?.values() ?? []) borrowed.add(resource);
  for (const resource of borrowed) borrowed.add(originalMaterial(resource));
  let disposed = false;
  const dispose = () => {
    if (disposed) return; disposed = true;
    let failed = false, failure;
    for (const material of owned) {
      try { material.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
  const candidates = value => fields.map(field => value?.[field]).filter(material => material?.isMaterial);
  const claim = value => {
    for (const material of candidates(value)) if (!borrowed.has(material) && !acceptedFactoryMaterials.has(material)) {
      acceptedFactoryMaterials.add(material); owned.add(material);
    }
  };
  try {
    const result = { ambient: null, perLight: null, decal: null, mode: 'native-brdf', dispose };
    let automaticPlan;
    if (options.factory) {
      let output;
      try { output = options.factory(Object.freeze({ material: source, shadowed, manualStage })); }
      catch (cause) { throw new OgreMaxError('E_FACTORY', 'Illumination material factory failed', { cause }); }
      if (output && typeof output.then === 'function') {
        Promise.resolve(output).then(value => {
          const late = new Set(candidates(value));
          for (const material of late) if (!borrowed.has(material) && !acceptedFactoryMaterials.has(material)) {
            acceptedFactoryMaterials.add(material);
            try { material.dispose(); } catch { /* Invalid async output has no published controller. */ }
          }
        }, () => {}).catch(() => {});
        check(false, 'Illumination material factory must be synchronous', 'E_FACTORY');
      }
      const returned = candidates(output), reused = returned.some(material => acceptedFactoryMaterials.has(material));
      claim(output);
      check(output && typeof output === 'object' && !Array.isArray(output)
        && Object.keys(output).every(field => fields.includes(field)) && fields.every(field => output[field] == null || output[field].isMaterial),
      'Invalid illumination material factory stages', 'E_FACTORY');
      check(!reused && returned.every(material => !borrowed.has(material)) && new Set(returned).size === returned.length,
        'Illumination factory stages must be distinct fresh owned materials', 'E_FACTORY');
      check(returned.length > 0, 'Illumination factory returned no stages', 'E_FACTORY');
      for (const field of fields) result[field] = output[field] ?? null;
      result.mode = 'adapter';
    } else if (manualStage !== 'none') {
      const material = cloneMaterial(source); owned.add(material);
      guardDraw(material, source, shadowed);
      result[manualStage === 'per_light' ? 'perLight' : manualStage] = material;
      if (manualStage === 'per_light') {
        material.stencilWrite = shadowed; material.stencilWriteMask = 0; material.stencilFunc = THREE.EqualStencilFunc;
        material.stencilRef = 0; material.stencilFuncMask = 0xff; material.stencilFail = THREE.KeepStencilOp;
        material.stencilZFail = THREE.KeepStencilOp; material.stencilZPass = THREE.KeepStencilOp;
      }
      result.mode = 'manual';
    } else if ((automaticPlan = automaticIlluminationPlan(source, options.techniqueMaterials))) {
      const plan = automaticPlan;
      for (const field of fields) if (plan[field]) result[field] = convertedStage(source, field, plan[field], plan.description, shadowed, owned);
      result.mode = 'ogre-fixed-function';
    } else if (source.isMeshBasicMaterial || source.isLineBasicMaterial || source.isPointsMaterial || source.isSpriteMaterial
      || source.isMeshMatcapMaterial || source.isMeshDepthMaterial || source.isMeshNormalMaterial) {
      result.ambient = cloneMaterial(source); owned.add(result.ambient); result.mode = 'unlit';
      guardDraw(result.ambient, source, shadowed);
    } else {
      check(source.isMeshPhongMaterial || source.isMeshLambertMaterial || source.isMeshToonMaterial || source.isMeshStandardMaterial,
        'Automatic illumination requires a native BRDF material or explicit factory', 'E_UNSUPPORTED');
      check(!(source.transmission > 0), 'Transmission illumination requires an explicit factory', 'E_UNSUPPORTED');
      check(!source.transparent && source.depthWrite && source.depthTest && !source.stencilWrite
        && (source.blending === THREE.NoBlending || source.blending === THREE.NormalBlending),
      'Automatic illumination needs opaque replacement with depth read/write and no existing stencil policy', 'E_UNSUPPORTED');
      result.ambient = nativeStage(source, 'ambient', shadowed, owned);
      result.perLight = nativeStage(source, 'per_light', shadowed, owned);
    }
    return Object.freeze(result);
  } catch (error) { try { dispose(); } catch { /* Preserve preparation/factory errors. */ } throw error; }
}
