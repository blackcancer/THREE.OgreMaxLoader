import { trackRenderDevice, releaseAfterRestore, protectTargetResize } from './context-recovery.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { bindSourceVisibility, sourceVisibility } from './render-visibility.js';
import { cloneViewCamera } from './camera.js';
import { registerLineTexture } from './texture-sampling.js';
import { projectTextureLayer, textureLayerKey } from './texture-layers.js';
import { bindRenderSampler, registerRenderSampler, samplerSlot } from './render-samplers.js';
import { CubeViews } from './cube-views.js';
import * as THREE from 'three';
import { withResourceLifecycle } from './resource-lifecycle.js';
import { OgreMaxError, attr, bool, check, child, children, color, integer, number, required, unsupported, unsupportedAttributes, vector } from './xml.js';
import { cloneMaterial, materialVariantOf, originalMaterial } from './material-variants.js';
import { checkedPlane, scenePlane, movableWorldPlane, bindDetachedPlanes } from './scene-planes.js';
import { prepareOgreReflection, applyOgreReflectionCamera } from './reflection-matrix.js';
import { renderWithReflectionWinding } from './reflection-winding.js';
import { captureFramebufferRaster, restoreFramebufferRaster, rasterLimits } from './framebuffer-raster.js';
import { withCameraClipping } from './camera-clipping.js';
import { findOgreObject, publishCubeViews, renderReferenceObjects, isModelChild } from './object-names.js';
import { usesOgreMaxVersion } from './render-flags.js';
import { shadowTechnique } from './shadow-camera-xml.js';
import { materialTechnique } from './material-library.js';
import { prepareMaterialScheme } from './material-passes.js';
import { prepareSchemeRuntime } from './scheme-runtime.js';
import { captureSchemeShadows, withTextureShadowView } from './shadows.js';
import { renderOgreSceneViewport } from './scene-renderer.js';
import { assertStencilOutput, withStencilSource } from './stencil-context.js';
import { checkDepthStorage, createRenderDepthTexture, DepthTextureSlices } from './depth-texture-slices.js';
import { ColourTextureSlices } from './colour-texture-slices.js';
import { sourceTextureSize } from './source-render-system.js';
import { pixelStorage } from './pixel-storage.js';
import { bindRenderTexture, resolveRenderTextureStorage, VolumeDepthHistory, withRenderTextureDraw } from './render-texture-device.js';

/**
 * Diagnose unknown OgreMax render-target fields before allocating textures.
 * The 2008 reader defines the target, material binding, object-list and plane
 * names and the SDK exports add the fourth plane coefficient spelling `w`.
 * The loader's volume-texture extension accepts `depth`. In lenient mode,
 * unknown elements produce diagnostics and have no binding effects.
 * @param {Element} scene - Source scene root.
 * @param {object} context - Diagnostics array and strict-mode policy.
 * @returns {Element[]} Render-target definitions from every XML container, in order.
 * @throws {OgreMaxError} E_UNSUPPORTED for an unknown field in strict mode.
 */
function validateRenderTextureXML(scene, context) {
  const diagnostics = context.diagnostics, strict = context.strict;
  const sources = children(scene, 'renderTextures').flatMap(container => {
    unsupportedAttributes(container, [], diagnostics, strict);
    unsupported(container, ['renderTexture'], diagnostics, strict);
    return children(container, 'renderTexture');
  });
  const grouped = Object.assign(Object.create(null), {
    materials: { tag: 'material', attributes: ['name', 'technique', 'pass', 'textureUnit'] },
    hiddenObjects: { tag: 'hiddenObject', attributes: ['name'] },
    exclusiveObjects: { tag: 'exclusiveObject', attributes: ['name'] }
  });
  for (const source of sources) {
    unsupportedAttributes(source, ['name', 'width', 'height', 'pixelFormat', 'textureType', 'camera', 'scheme', 'clearEveryFrame', 'autoUpdate', 'hideRenderObject', 'renderObjectName', 'depth'], diagnostics, strict);
    unsupported(source, ['backgroundColor', 'colourBackground', 'materials', 'hiddenObjects', 'exclusiveObjects', 'renderPlane'], diagnostics, strict);
    for (const part of children(source)) {
      if (['backgroundColor', 'colourBackground', 'renderPlane'].includes(part.nodeName)) {
        unsupportedAttributes(part, part.nodeName === 'renderPlane' ? ['x', 'y', 'z', 'd', 'w'] : ['r', 'g', 'b', 'a'], diagnostics, strict);
        unsupported(part, [], diagnostics, strict);
      }
      const group = grouped[part.nodeName];
      if (!group) continue;
      unsupportedAttributes(part, [], diagnostics, strict);
      unsupported(part, [group.tag], diagnostics, strict);
      for (const item of children(part, group.tag)) {
        unsupportedAttributes(item, group.attributes, diagnostics, strict);
        unsupported(item, [], diagnostics, strict);
      }
    }
  }
  return sources;
}

/**
 * Select the last repeated child of a render texture. The published OgreMax
 * reader overwrites scalar values and resizes/reloads lists on every matching
 * child encountered, so the final block controls the target.
 * @param {Element} parent - XML renderTexture element.
 * @param {string} name - Direct child tag.
 * @returns {Element|undefined} Last matching direct child, if any.
 */
function lastChild(parent, name) { return children(parent, name).at(-1); }

/**
 * @typedef {object} OgreRenderTextureMaterialBinding
 * @property {string} name Required material-library name, resolved after assembly.
 * @property {number} technique Nonnegative safe technique index, default zero.
 * @property {number} pass Nonnegative safe pass index, default zero.
 * @property {number} textureUnit Nonnegative safe texture-slot index, default zero.
 * @internal
 */
/**
 * @typedef {object} OgreRenderTextureValues
 * @property {Element} source Original XML identity for provenance, not live setters.
 * @property {string} name Nonempty unique operation texture name.
 * @property {object} allocation Initial storage dimensions after source capability selection.
 * @property {string} textureBackend Source colour attachment conventions.
 * @property {number} width Positive GLsizei declared width, default 512.
 * @property {number} height Positive declared height; 1D allocation uses one row.
 * @property {number} depth Positive declared volume depth, default one (extension).
 * @property {'1d'|'2d'|'3d'|'cubic'} kind Lowercased source texture type.
 * @property {number} type Native component-storage type for the selected format.
 * @property {number} format Native channel layout; RGBA for converted views.
 * @property {string|undefined} colourEncoding Native byte/short/integer sampled-view conversion.
 * @property {string|undefined} captureStorage Native private storage bridge identifier.
 * @property {string} sourceFormat Canonical source pixel-format name, including DEPTH.
 * @property {string|undefined} storageFallback Explicit WebGL component-type replacement.
 * @property {'native'|'convert'} formatPolicy Operation-snapshotted replacement policy.
 * @property {boolean} isDepth Whether source selects PF_DEPTH, including scalar conversion.
 * @property {boolean} convertedDepth Cube/volume PF_DEPTH publishes scalar
 * depth from private native 2D attachments into RGBA sampler storage.
 * @property {boolean} stencil Whether selected XML shadow policy needs stencil.
 * @property {THREE.Color} background Owned final linear clear colour.
 * @property {number} alpha Final clear alpha in the inclusive zero-to-one range.
 * @property {THREE.Plane|undefined} planeCoefficients Owned final explicit raw plane.
 * A bound movable plane takes precedence. When none was exported, the first
 * 2D target with the same reference name defines the shared detached equation.
 * @property {OgreRenderTextureMaterialBinding[]} materials Selected final binding list.
 * @property {string[]} hiddenNames Selected final typed visibility-name list.
 * @property {string[]} exclusiveNames Selected final exclusive visibility-name list.
 * @property {string} cameraName Explicit XML camera reference, resolved after
 * graph assembly. An empty value permits runtime camera selection.
 * @property {string} referenceName Optional reflection/cube-position object name.
 * @property {string} scheme Optional material scheme selected during RTT rendering.
 * @property {boolean} autoUpdate Whether unnamed update calls select this target.
 * @property {boolean} clear Whether a selected update clears colour/depth/stencil.
 * @property {boolean} hideReference Whether direct reference peers are hidden temporarily.
 * @property {THREE.Object3D} [captureOwner] Direct model movable identifying the
 * implicit attachment node for cube visibility. Position uses the physical host.
 * @property {string} clippingMode Mirror depth policy.
 * @property {string} visibilityMode Scoped restoration or versioned source setters.
 * @property {boolean} entityOwnerNames Whether the versioned source reader
 * resolves cube and visibility names by entity and uses the entity's owner.
 * @internal
 */

/**
 * Decode all known target XML into operation-local CPU descriptions before any
 * target, scene-manager factory, archive or dependency side effect. Every repeated
 * colour/plane/list is validated, while its last occurrence selects the runtime
 * value (including empty-list resets). Unknown subtrees remain opaque. This does
 * not resolve object/material names or assume a GPU/device limit; those require
 * the assembled graph and renderer respectively. The DOM is never modified.
 * @param {Element} node - Scene root selected by the loading policy.
 * @param {object} context - Diagnostic, dialect and existing-name policy.
 * @returns {OgreRenderTextureValues[]} Owned descriptions with detached math values.
 * @throws {OgreMaxError} Invalid grammar, dimensions, formats, flags or bindings.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxScene.cpp
 * @internal
 */
export function readRenderTextureValues(node, context) {
  const formatPolicy = context.renderTextureFormatPolicy ?? context.loader?.renderTextureFormatPolicy ?? 'convert';
  check(['native', 'convert'].includes(formatPolicy), 'Invalid renderTextureFormatPolicy', 'E_RUNTIME');
  const sources = validateRenderTextureXML(node, context), names = new Set();
  const environment = child(node, 'environment');
  const sceneBackground = context.sceneDialect === 'dotscene' ? child(environment, 'colourBackground') : lastChild(environment, 'colourBackground');
  const defaultBackground = sceneBackground ? color(sceneBackground, 0) : new THREE.Color(0);
  const defaultAlpha = number(sceneBackground, 'a', 1);
  check(defaultAlpha >= 0 && defaultAlpha <= 1, 'Scene background alpha outside 0..1', 'E_RANGE');
  check(defaultBackground.toArray().every(value => Number.isFinite(Math.fround(value))), 'Scene background colour overflows float32', 'E_RANGE');
  const shadowBlocks = children(environment, 'shadows');
  const shadowBlock = context.sceneDialect === 'dotscene' ? shadowBlocks[0] : shadowBlocks.at(-1);
  const stencil = shadowTechnique(shadowBlock).startsWith('stencil');
  const clippingMode = context.sceneDialect === 'dotscene' ? 'world' : context.configuration?.renderTextureClipping ?? 'world';
  const visibilityMode = context.sceneDialect === 'dotscene' ? 'scoped' : context.configuration?.renderTextureVisibility ?? 'scoped';
  const entityOwnerNames = usesOgreMaxVersion({ sceneDialect: context.sceneDialect,
    ogreMaxVersion: attr(node, 'ogreMaxVersion') || context.ogreMaxVersion || context.configuration?.ogreMaxVersion }, 6, 3);
  return sources.map(source => {
    const name = required(source, 'name');
    check(!names.has(name) && !context.namedTextures?.has(name), `Duplicate render texture ${name}`);
    names.add(name);
    const width = integer(source, 'width', 512), height = integer(source, 'height', 512), depth = integer(source, 'depth', 1);
    const kind = (attr(source, 'textureType') || '2d').toLowerCase();
    const format = attr(source, 'pixelFormat') || context.configuration?.sourceRenderSystem?.pixelFormat || 'PF_A8R8G8B8';
    const isDepth = format.toUpperCase().replace(/^PF_/, '') === 'DEPTH';
    check(['1d', '2d', '3d', 'cubic'].includes(kind), `Invalid render texture type ${kind}`);
    // WebGL dimensions enter signed GLsizei, independently of device maxima.
    check([width, height, depth].every(value => value > 0 && value <= 0x7fffffff), 'Render texture dimensions outside positive GLsizei range', 'E_RANGE');
    check(kind !== 'cubic' || width === height, 'Cubemap faces must be square', 'E_RANGE');
    const system = context.sceneDialect === 'dotscene' ? undefined : context.configuration?.sourceRenderSystem;
    const allocation = sourceTextureSize(kind, width, height, depth, system);
    const textureBackend = system?.textureBackend ?? 'gl3plus';
    const convertedDepth = isDepth && ['cubic', '3d'].includes(kind);
    const storage = isDepth ? {
      sourceFormat: 'DEPTH', type: convertedDepth ? THREE.FloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat,
      storageFallback: convertedDepth ? 'FLOAT32_RGBA' : undefined
    } : pixelStorage(format, textureBackend);
    let background = defaultBackground.clone(), alpha = defaultAlpha, plane;
    let materials = [], hidden = [], exclusive = [];
    for (const part of children(source)) {
      if (part.nodeName === 'backgroundColor' || part.nodeName === 'colourBackground') {
        background = color(part, 0); alpha = number(part, 'a', 1);
        check(alpha >= 0 && alpha <= 1, 'Background alpha outside 0..1', 'E_RANGE');
        check(background.toArray().every(value => Number.isFinite(Math.fround(value))), 'Render texture background overflows float32', 'E_RANGE');
      } else if (part.nodeName === 'renderPlane') {
        // The SDK's scene exporter writes a four-component vector with w.
        // The public reader spells the fourth plane coefficient d.
        const w = number(part, 'w');
        plane = new THREE.Plane(vector(part), number(part, 'd', w));
        check([...plane.normal.toArray(), plane.constant, w].every(value => Number.isFinite(Math.fround(value))), 'Render texture plane overflows float32', 'E_RANGE');
        // A movable plane may replace explicit zero coefficients at binding.
      } else if (part.nodeName === 'materials') {
        materials = children(part, 'material').map(binding => ({ name: required(binding, 'name'),
          technique: integer(binding, 'technique'), pass: integer(binding, 'pass'), textureUnit: integer(binding, 'textureUnit') }));
      } else if (part.nodeName === 'hiddenObjects') hidden = children(part, 'hiddenObject').map(item => required(item, 'name'));
      else if (part.nodeName === 'exclusiveObjects') exclusive = children(part, 'exclusiveObject').map(item => required(item, 'name'));
    }
    return { source, name, width, height, depth, allocation, textureBackend, kind, ...storage, formatPolicy, isDepth, convertedDepth, stencil, background, alpha, planeCoefficients: plane, materials, hiddenNames: hidden, exclusiveNames: exclusive,
      cameraName: attr(source, 'camera'), referenceName: attr(source, 'renderObjectName'), scheme: attr(source, 'scheme'), entityOwnerNames, visibilityMode, clippingMode,
      autoUpdate: bool(source, 'autoUpdate', true, context), clear: bool(source, 'clearEveryFrame', true, context), hideReference: bool(source, 'hideRenderObject', true, context) };
  });
}

/**
 * Reject impossible live native target sizes before binding/clearing an RTT or
 * changing source visibility/materials. CPU preflight uses portable GLsizei;
 * here the actual renderer supplies texture/cubemap/volume and renderbuffer
 * maxima. Targets may have been resized by the caller since loading. Minimal
 * renderer facades without capability queries retain their own device contract.
 * The chosen attachment can differ by renderer under the operation's conversion
 * policy. A replacement uses the available renderable and filterable storage.
 * @param {THREE.WebGLRenderer} renderer - Current device/capability owner.
 * @param {object} entry - XML target identity and live native target.
 * @returns {void}
 * @throws {OgreMaxError} E_RANGE for dimensions outside limits, E_UNSUPPORTED
 * for a volume target on a known WebGL1 renderer, E_RUNTIME for changed native
 * storage declarations or invalid raster limit responses.
 * @internal
 */
export function validateRenderTextureDevice(renderer, entry) {
  check(!entry.storageFallback || entry.formatPolicy === 'convert',
    `${entry.sourceFormat} requires device conversion to ${entry.storageFallback}; enable renderTextureFormatPolicy='convert'`, 'E_UNSUPPORTED');
  const target = entry.target, volume = entry.kind === '3d';
  const dimensions = [target.width, target.height, ...(volume ? [target.depth] : [])];
  check(dimensions.every(value => Number.isSafeInteger(value) && value > 0 && value <= 0x7fffffff), 'Live render texture dimensions outside positive GLsizei range', 'E_RANGE');
  check(entry.kind !== 'cubic' || target.width === target.height, 'Live cubemap faces must be square', 'E_RANGE');
  check(entry.kind !== '1d' || target.height === 1, 'Live 1D render texture height must remain one', 'E_RANGE');
  const capabilities = renderer.capabilities;
  check(!volume || capabilities?.isWebGL2 !== false, 'Volume render textures require WebGL2', 'E_UNSUPPORTED');
  if (entry.isDepth && capabilities?.isWebGL2 === false && renderer.extensions?.has) {
    check(renderer.extensions.has('WEBGL_depth_texture'), 'PF_DEPTH requires WEBGL_depth_texture on WebGL1', 'E_UNSUPPORTED');
  }
  if (entry.isDepth && !entry.convertedDepth) {
    check(target.depthBuffer && target.depthTexture === entry.texture && entry.texture?.isDepthTexture &&
      entry.texture.type === (entry.stencil ? THREE.UnsignedInt248Type : THREE.UnsignedShortType) &&
      entry.texture.format === (entry.stencil ? THREE.DepthStencilFormat : THREE.DepthFormat),
    'Native PF_DEPTH requires its original depth texture and format', 'E_RUNTIME');
  } else if (!entry.isDepth && !entry.colourSlices && entry.type !== undefined) {
    check(target.texture.type === entry.type && target.texture.format === entry.format &&
      target.texture.colorSpace === THREE.NoColorSpace && target.texture.internalFormat === null,
    'Native XML colour storage no longer matches the requested linear format', 'E_RUNTIME');
  }
  const plan = resolveRenderTextureStorage(renderer, entry);
  const gl = renderer.getContext?.();
  const maximum = volume ? gl?.getParameter?.(gl.MAX_3D_TEXTURE_SIZE)
    : entry.kind === 'cubic' ? capabilities?.maxCubemapSize : capabilities?.maxTextureSize;
  if (Number.isFinite(maximum)) check(dimensions.every(value => value <= maximum), 'Render texture exceeds device texture size limit', 'E_RANGE');
  const limits = rasterLimits(gl);
  const width = target.viewport?.z ?? target.width, height = target.viewport?.w ?? target.height;
  const capture = entry.depthSlices || entry.colourSlices;
  check(Number.isFinite(width) && Number.isFinite(height) && width >= 0 && height >= 0 &&
    width <= limits.width && height <= limits.height && (!capture || (target.width <= limits.width && target.height <= limits.height)),
    'Render texture exceeds device viewport size limit', 'E_RANGE');
  if (target.depthBuffer && !target.depthTexture) {
    check(target.width <= limits.buffer && target.height <= limits.buffer, 'Render texture exceeds device renderbuffer size limit', 'E_RANGE');
  }
  entry.depthSlices?.validate(renderer, target);
  entry.colourSlices?.validate(renderer, target, limits.buffer, plan.type);
  entry.devicePlans?.set(renderer, plan);
  if (plan.replacement && entry.reportedReplacements && !entry.reportedReplacements.get(renderer)?.has(plan.replacement)) {
    let reported = entry.reportedReplacements.get(renderer);
    if (!reported) entry.reportedReplacements.set(renderer, reported = new Set());
    reported.add(plan.replacement);
    entry.diagnostics?.push({ code: 'E_FORMAT_CONVERSION', path: '/scene/renderTextures/renderTexture',
      message: `${entry.sourceFormat} selects WebGL device alternative ${plan.replacement}` });
  }
}

/**
 * Clear a bound OgreMax viewport with its linear RGB and independent alpha.
 * The native r160 clear-colour setter uses the browser presentation colour
 * space and context alpha convention when the default framebuffer is bound.
 * Set the offscreen color after binding each face/layer. Depth starts at one
 * and stencil at zero, even when the caller uses a different clear value.
 * Integer targets use Three.js's unsigned color clear path.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the capture bound.
 * @param {OgreRenderTextureValues} entry - XML viewport clear values.
 * @returns {void}
 * @internal
 */
function clearRenderTexture(renderer, entry) {
  if (renderer.isWebGLRenderer) {
    const buffers = renderer.state.buffers;
    buffers.color.setMask(true);
    buffers.depth.setMask(true);
    buffers.depth.setClear(1);
    buffers.stencil.setClear(0);
    if (entry.colourEncoding !== 'uint') buffers.color.setClear(entry.background.r, entry.background.g, entry.background.b, entry.alpha, false);
  }
  renderer.clear(true, true, true);
}

/**
 * Allocate named XML render textures before material scripts are read. No renderer
 * or GPU context is needed until update(). Names resolve to textures, not image URLs.
 * @param {Element} node - Scene XML root.
 * @param {object} context - Resource transaction, including allocated/namedTextures.
 * @param {OgreRenderTextureValues[]} [descriptions] - Operation-local descriptions.
 * @returns {RenderTextures} Deferred camera/material bindings and runtime controller.
 * @throws {OgreMaxError} For duplicate names, invalid dimensions or texture types.
 */
export function renderTextures(node, context, descriptions) { return new RenderTextures(node, context, descriptions); }

/**
 * Check whether a camera can render a single RTT viewport.
 * ArrayCamera represents a set of views, each with its own viewport.
 * @param {THREE.Camera|undefined|null} camera - Candidate application or scene camera.
 * @returns {boolean} Whether the camera supplies a single supported projection.
 */
function isRenderView(camera) {
  return !!(camera?.isCamera && (camera.isPerspectiveCamera || camera.isOrthographicCamera) && !camera.isArrayCamera);
}

/**
 * Give the application first choice of camera, including targets with an
 * explicit name. Capture the XML ordering boundary for synchronous lookups.
 * @param {Function|null|undefined} resolver - Operation-local callback.
 * @param {THREE.Scene} scene - Bound scene.
 * @param {object} entry - Decoded target.
 * @param {Map<string, THREE.Camera|null>} names - Previously created cube views.
 * @returns {THREE.Camera|null} Borrowed camera or deferred selection.
 * @throws {OgreMaxError} E_ADAPTER for callback failures, E_FORMAT for XML lookup.
 */
function resolveCamera(resolver, scene, entry, names) {
  const { name, cameraName, referenceName, kind, width, height, depth, scheme } = entry;
  const getCamera = key => findOgreObject(scene, key, 'camera', true, 'E_FORMAT', names);
  if (resolver) {
    let camera;
    try {
      camera = resolver(Object.freeze({ scene, name, cameraName, referenceName, kind, width, height, depth, scheme, getCamera }));
    } catch (cause) {
      throw new OgreMaxError('E_ADAPTER', `Camera selection failed for render texture ${name}`, { cause });
    }
    if (camera != null) {
      if (camera instanceof Promise) camera.catch(() => {});
      check(camera instanceof THREE.Camera && isRenderView(camera) && typeof camera.name === 'string',
        `Expected a synchronous perspective or orthographic camera for render texture ${name}`, 'E_ADAPTER');
      return camera;
    }
  }
  return cameraName ? getCamera(cameraName) : null;
}

/**
 * Find the scene's default RTT view when it is unambiguous. Imported cameras
 * take precedence over cameras added by a scene manager or resource adapter.
 * @param {THREE.Scene} root - Fully assembled scene.
 * @returns {THREE.Camera|undefined} Single imported or native view, if unique.
 */
function defaultRenderView(root) {
  const imported = [], native = [];
  root.traverse(object => {
    if (isRenderView(object)) (object.userData.ogre?.tag === 'camera' ? imported : native).push(object);
  });
  const views = imported.length ? imported : native;
  return views.length === 1 ? views[0] : undefined;
}

/** Native render-target lifecycle for one XML scene. */
export class RenderTextures {
  /**
   * Prepare target storage and validate declarative settings. Each target
   * snapshots the XML environment's background colour/alpha at construction;
   * absent environment colour defaults to opaque black independently of the
   * renderer's clear colour or later Scene.background mutations. Repeated
   * environment colourBackground and target backgroundColor elements use
   * their final XML occurrence. PF_DEPTH exposes a real Three.js DepthTexture
   * for 1D/2D targets while retaining the render target's private colour
   * attachment. Cube/volume targets publish raw depth in the red channel
   * of device-selected RGBA storage. Independent native 2D depth captures
   * provide the original depth test for every slice.
   * Repeated renderTextures containers are all processed in source order and
   * duplicate target names remain errors.
   * @param {Element} node - Scene root.
   * @param {object} context - Transaction owning target and material allocations.
   * @param {OgreRenderTextureValues[]} [descriptions] - Decoded operation values;
   * direct callers without them perform the entire CPU preflight before allocation.
   */
  constructor(node, context, descriptions) {
    const values = descriptions ?? readRenderTextureValues(node, context);
    this.context = context;
    this.entries = new Map();
    this.materialBindings = [];
    this.updating = false;
    this.disposed = false;
    for (const description of values) {
      const { name, kind, isDepth, convertedDepth, stencil, textureBackend } = description;
      const { width, height, depth } = description.allocation;
      check(!context.namedTextures.has(name), `Duplicate render texture ${name}`);
      const convertedColour = !!description.colourEncoding;
      const options = { type: description.type, format: description.format ?? THREE.RGBAFormat, generateMipmaps: false,
        stencilBuffer: convertedDepth || convertedColour ? false : stencil, depthBuffer: !convertedDepth && !convertedColour };
      if (isDepth && !convertedDepth) options.depthTexture = createRenderDepthTexture(width, height, stencil);
      const target = kind === 'cubic' ? new THREE.WebGLCubeRenderTarget(width, options)
        : kind === '3d' ? new THREE.WebGL3DRenderTarget(width, height, depth, options)
          : new THREE.WebGLRenderTarget(width, height, options);
      protectTargetResize(this, target);
      context.allocated.add(target);
      // r160 WebGL3DRenderTarget replaces its texture after applying constructor options.
      target.texture.type = options.type;
      target.texture.format = options.format;
      if (description.colourEncoding === 'uint') target.texture.internalFormat = 'RGBA32UI';
      const texture = isDepth && !convertedDepth ? target.depthTexture : target.texture;
      if (convertedDepth) { texture.minFilter = THREE.NearestFilter; texture.magFilter = THREE.NearestFilter; }
      if (description.colourEncoding === 'uint') { texture.minFilter = THREE.NearestFilter; texture.magFilter = THREE.NearestFilter; }
      if (convertedDepth) texture.userData.ogreDepthEncoding = { component: 'r', value: 'window-depth', comparisonSampler: false };
      if (convertedColour) texture.userData.ogreColourEncoding = { backend: textureBackend === 'gl3plus' ? 'ogre-gl3plus' : textureBackend, view: description.colourEncoding,
        storage: description.colourEncoding === 'uint' ? 'rgba32ui' : description.type === THREE.FloatType ? 'rgba32f' : description.type === THREE.HalfFloatType ? 'rgba16f' : 'rgba8' };
      if (description.storageFallback) texture.userData.ogreFormatReplacement = { requested: description.sourceFormat, actual: description.storageFallback };
      registerRenderSampler(texture, description);
      if (kind === '1d') registerLineTexture(texture);
      texture.name = name;
      context.namedTextures.set(name, texture);
      // A script can reserve an empty unit for an XML assignment. Keep the
      // last declaration, matching bindMaterial traversal in document order.
      for (const binding of description.materials) {
        const { name: material, technique, pass, textureUnit } = binding;
        const bindings = context.materialBindings ??= new Map();
        if (!bindings.has(material)) bindings.set(material, []);
        bindings.get(material).push(binding);
        (context.textureAssignments ??= new Map()).set(JSON.stringify([material, technique, pass, textureUnit]), name);
      }
      const depthSlices = convertedDepth ? new DepthTextureSlices(context, stencil) : undefined;
      const colourSlices = convertedColour ? new ColourTextureSlices(context, stencil, description.colourEncoding,
        description.captureStorage, description.formatPolicy, description.type, textureBackend) : undefined;
      const volumeDepth = kind === '3d' && !description.clear && !convertedDepth && !convertedColour
        ? new VolumeDepthHistory(target) : undefined;
      const deviceStorage = !isDepth || convertedDepth;
      this.entries.set(name, { ...description, target, texture, depthSlices, colourSlices, volumeDepth, projection: new THREE.Matrix4(),
        depthAllocations: deviceStorage ? undefined : new WeakMap(),
        devicePlans: deviceStorage ? new WeakMap() : undefined, deviceAllocations: deviceStorage ? new WeakMap() : undefined,
        reportedReplacements: new WeakMap(), diagnostics: context.diagnostics });
    }
  }

  /**
   * Resolve references only after model/entity/attachment graphs exist.
   * Consult renderTextureCamera before each XML camera lookup. Cube faces
   * become available to later targets in document order. Their source axes
   * are independent of the native WebGL storage rig.
   * Expose updateOgreRenderTextures(renderer, optionalName, optionalView) and
   * the target Map on scene.userData. An omitted XML camera allows the caller
   * to supply the current view, as the OgreMax viewer's camera callback can.
   * A unique loaded view is used by default for non-cube targets. Repeated
   * plane/material/object-list blocks use their final XML occurrence, including
   * empty-list resets. Passing a name explicitly updates even an autoUpdate=false
   * target once a view is available.
   * A named 2D reflection reuses the first detached equation registered for
   * that name in this scene. The targets keep independent cameras and projection
   * matrices. An exported movable plane takes precedence over detached equations.
   * Scoped visibility hides exclusive objects at binding. Both source
   * policies initially hide hidden and exclusive peers, including targets
   * which require manual updates. All bindings resolve before the first hide.
   * Movable reflection coefficients are validated at binding and read live
   * during updates. Their derived equation uses orientation and position,
   * independently of inherited scale, matching OGRE MovablePlane.
   * @param {THREE.Scene} root - Complete loaded scene.
   * @param {THREE.Object3D} [sourceFrame=root] - Scene coordinate frame, including
   * the optional axis and unit conversion. Detached XML planes use this frame.
   * @returns {void}
   * @throws {OgreMaxError} For unresolved cameras, objects or material bindings.
   */
  bind(root, sourceFrame = root) {
    this.root = root;
    this.sourceFrame = sourceFrame;
    this.unitScale = sourceFrame === root ? 1 : sourceFrame.userData.ogreUnitScale ?? 1;
    const initiallyHidden = new Set();
    const detachedPlanes = new Map();
    const views = new CubeViews(sourceFrame);
    for (const entry of this.entries.values()) {
      const { target, kind, cameraName, referenceName } = entry;
      entry.camera = resolveCamera(this.context.configuration?.renderTextureCamera, root, entry, views.names);
      check(!entry.camera || isRenderView(entry.camera), `Render texture camera ${cameraName} must be a perspective or orthographic camera`);
      entry.reference = null;
      entry.captureOwner = undefined;
      if (entry.visibilityMode && entry.visibilityMode !== 'scoped') {
        if (referenceName && kind === '2d') {
          const object = findOgreObject(root, referenceName, 'movable', false);
          if (object?.userData.ogrePlane) entry.reference = object;
        }
        bindSourceVisibility(root, entry);
        const initial = sourceVisibility(entry, true);
        for (const object of initial.hidden) initiallyHidden.add(object);
        for (const object of initial.exclusive) initiallyHidden.add(object);
      } else {
        if (referenceName) {
          entry.reference = kind === 'cubic' && entry.entityOwnerNames
            ? this.referenceOwner(referenceName, entry)
            : findOgreObject(root, referenceName, kind === 'cubic' ? 'visibility' : 'movable',
              kind !== '2d' || !(entry.planeCoefficients || detachedPlanes.has(referenceName)));
        }
        entry.hidden = this.visibilityObjects(entry.hiddenNames, entry.entityOwnerNames);
        entry.exclusive = this.visibilityObjects(entry.exclusiveNames, entry.entityOwnerNames);
        for (const object of entry.exclusive) initiallyHidden.add(object);
      }
      if (kind === 'cubic') {
        entry.cubeCamera = new THREE.CubeCamera(0.1, 10000, target);
        views.add(entry);
      }
      if (referenceName && kind === '2d') {
        if (entry.reference?.userData.ogrePlane) {
          entry.plane = checkedPlane(entry.reference.userData.ogrePlane, 'Invalid movable reflection plane').clone();
        } else {
          const plane = detachedPlanes.get(referenceName) ?? entry.planeCoefficients?.clone();
          checkedPlane(plane, 'Reflection needs a nonzero renderPlane or movable plane');
          detachedPlanes.set(referenceName, plane);
          entry.plane = plane;
        }
        entry.reflectionCamera = entry.camera ? cloneViewCamera(entry.camera) : undefined;
        entry.reflectionSource = entry.camera;
      }
      for (const binding of entry.materials) this.bindMaterial(entry, binding);
    }
    for (const object of initiallyHidden) object.visible = false;
    root.userData.ogreRenderTextures = new Map(Array.from(this.entries, ([name, entry]) => [name, entry.target]));
    root.userData.updateOgreRenderTextures = (renderer, name, view) => this.update(renderer, name, view);
    root.userData.disposeOgreRenderTextures = () => this.dispose();
    this.views = views;
    this.releaseViews?.();
    const clearViews = publishCubeViews(root, views.names);
    const clearPlanes = bindDetachedPlanes(root, detachedPlanes);
    this.releaseViews = () => { clearViews(); clearPlanes(); };
    this.context.onDispose?.(() => this.dispose());
  }

  /**
   * Find a unique typed name, rejecting human typos and same-namespace ambiguity.
   * Nodes and logical movables may share a label. Visibility lists/cube references
   * prefer nodes, cameras use their namespace and reflection uses a movable.
   * Native untagged object lookup remains a compatibility extension.
   * @param {string} name - Exact OGRE object/node name.
   * @param {'movable'|'camera'|'visibility'} [namespace='movable'] - Source binding category.
   * @returns {THREE.Object3D} Referenced object.
   * @throws {OgreMaxError} For missing or ambiguous names.
   */
  object(name, namespace = 'movable') {
    return findOgreObject(this.root, name, namespace);
  }

  /**
   * Resolve a late OgreMax name to the entity's attachment node. Retain the
   * loader's typed node/movable fallback for names used by older scene files.
   * @param {string} name - Exact reference in the XML target.
   * @param {object} [cube] - Cube entry receiving the visibility scope.
   * @returns {THREE.Object3D} Physical attachment node for cube positions,
   * or a logical reference retaining the correct direct movable set.
   * @throws {OgreMaxError} For missing or ambiguous names.
   * @internal
   */
  referenceOwner(name, cube) {
    const entity = findOgreObject(this.root, name, 'entity', false);
    if (entity?.parent && isModelChild(entity.parent, entity)) {
      if (!cube) return entity;
      cube.captureOwner = entity;
    }
    return entity?.parent ?? this.object(name, 'visibility');
  }

  /**
   * Expand late OgreMax entity list names to the owner's direct movables.
   * Child nodes preserve their visibility. Deduplicate after expansion, since
   * several entities can share one source attachment node.
   * @param {string[]} names - Selected XML visibility names.
   * @param {boolean} entityOwnerNames - Late reader chooses entity owners.
   * @returns {THREE.Object3D[]} Current bound objects for the viewport.
   * @internal
   */
  visibilityObjects(names, entityOwnerNames) {
    return [...new Set(names.flatMap(name => {
      if (!entityOwnerNames) return [this.object(name, 'visibility')];
      const owner = this.referenceOwner(name);
      return renderReferenceObjects(owner);
    }))];
  }

  /**
   * Bind targets to a material from a lazily installed pass or viewport scheme.
   * Bindings run in XML order and each binding retains the source material's
   * identity for technique lookup and other runtime material transformations.
   * @param {THREE.Material} material - Drawable's original or prepared pass.
   * @returns {THREE.Material} Matching owned material variant or the input.
   * @internal
   */
  configureMaterial(material) {
    return this.materialBindings.reduce((current, configure) => configure(current), material);
  }

  /**
   * Bind a named technique/pass/texture unit without mutating application materials.
   * Native materials expose ogreTextureSlots; program adapters may provide this same
   * slot array (including "uniform:name" and "uniform:name[index]" entries for shader samplers), plus
   * ogreTechniques for nonzero technique indices. For several projective
   * samplers, a program can declare ogreProjection_<sampler> uniform records
   * to receive the corresponding independent projection matrices. The
   * ogreProjection uniform retains the last projected binding. A cube bound to
   * an ordinary native texture unit activates environmental reflection on that pass.
   * Converted layered passes also accept WebGL2 volumes with XML UVW coordinates.
   * Submesh aliases follow the selected source pass by identity. This also
   * updates indexed sampler arrays and projective matrices on owned variants.
   * @param {object} entry - Target descriptor.
   * @param {OgreRenderTextureMaterialBinding} binding - Decoded binding selection.
   * @returns {void}
   * @throws {OgreMaxError} For unavailable technique/pass/unit selections or an
   * incompatible native sampler dimensionality.
   */
  bindMaterial(entry, binding) {
    const source = this.context.materials?.get(binding.name) ?? this.context.material(binding.name);
    const techniqueIndex = binding.technique;
    const technique = materialTechnique(source, techniqueIndex);
    const passIndex = binding.pass;
    const pass = passIndex ? technique.userData.passes?.[passIndex - 1] : technique;
    check(pass?.isMaterial, 'Render texture pass index out of range', 'E_RANGE');
    const unit = binding.textureUnit;
    const slots = pass.userData.ogreTextureSlots || [entry.kind === 'cubic' ? 'envMap' : 'map'];
    const declaredSlot = slots[unit];
    check(typeof declaredSlot === 'string', 'Render texture unit index out of range', 'E_RANGE');
    const layered = !!textureLayerKey(pass);
    const isProgramSlot = declaredSlot.startsWith('uniform:');
    const uniform = isProgramSlot ? samplerSlot(pass, declaredSlot.slice(8)) : undefined;
    const slot = !layered && entry.kind === 'cubic' && declaredSlot === 'map' ? 'envMap' : declaredSlot;
    check(isProgramSlot || slot in pass, 'Render texture slot is unavailable', 'E_RANGE');
    check(isProgramSlot || entry.colourEncoding !== 'uint' && (layered || entry.kind !== '3d') && (layered || (entry.kind === 'cubic') === (slot === 'envMap')),
      `Render texture type ${entry.kind} needs a compatible material sampler`, 'E_UNSUPPORTED');
    const clones = new WeakMap(), configured = new WeakSet();
    const configure = original => {
      // Alias libraries own their schemes and passes. Only XML target
      // bindings follow the source pass across this independent identity.
      const sourcePass = this.context.aliasPasses?.get(originalMaterial(original)) ?? original;
      if (configured.has(original) || !materialVariantOf(sourcePass, pass)) return original;
      if (clones.has(original)) return clones.get(original);
      const material = cloneMaterial(original);
      this.context.allocated.add(material);
      material.onBeforeCompile = original.onBeforeCompile;
      material.customProgramCacheKey = original.customProgramCacheKey;
      if (uniform) {
        bindRenderSampler(material, uniform, entry);
      } else {
        if (declaredSlot !== slot && material[declaredSlot] === entry.texture) material[declaredSlot] = null;
        material[slot] = entry.texture;
        if (!projectTextureLayer(material, slot, entry.plane ? entry.projection : undefined) && entry.plane) projectiveMaterial(material, entry.texture, entry.projection, slot);
      }
      clones.set(original, material);
      configured.add(material);
      return material;
    };
    this.materialBindings.push(configure);
    this.root.traverse(object => {
      if (Array.isArray(object.material)) object.material = object.material.map(configure);
      else if (object.material) object.material = configure(object.material);
    });
  }

  /**
   * Render automatic targets in XML order, or one explicitly requested target.
   * The renderer, visibility, material schemes and background are restored even
   * when a render callback throws. Nested updates are ignored to prevent recursion.
   * Invalid live movable-plane coefficients or derived float32 overflow fail
   * before replacing the reflection camera pose; renderer state still restores.
   * All selected targets' live dimensions/device limits validate before any draw;
   * this is not atomic rollback of already rendered pixels after a draw failure.
   * @param {THREE.WebGLRenderer} renderer - Application renderer (WebGL2 for 3D targets).
   * @param {string} [name] - Optional target name, bypassing autoUpdate.
   * @param {THREE.PerspectiveCamera|THREE.OrthographicCamera} [view] - Active
   * application camera for targets without a named XML camera. Omitted
   * non-cube targets use the unique scene camera when available. Automatic
   * targets wait for an available view. An explicit request needs a view.
   * @returns {void}
   * @throws {OgreMaxError|Error} For disposed/unknown targets, invalid reflection
   * planes or renderer failures.
   */
  update(renderer, name, view) {
    check(!this.disposed, 'Render textures have been disposed', 'E_RUNTIME');
    check(name === undefined || this.entries.has(name), `Unknown render texture ${name}`);
    if (this.updating) return;
    check(view === undefined || isRenderView(view), 'Render texture view must be a perspective or orthographic camera', 'E_FORMAT');
    const requested = name === undefined ? [...this.entries.values()].filter(entry => entry.autoUpdate) : [this.entries.get(name)];
    const defaultView = view ?? (requested.some(entry => !entry.camera && entry.kind !== 'cubic') ? defaultRenderView(this.root) : undefined);
    const selected = requested.map(entry => ({ entry, camera: entry.camera ?? (entry.kind === 'cubic' ? view : defaultView) }))
      .filter(({ entry, camera }) => camera || entry.kind === 'cubic');
    check(name === undefined || selected.length > 0, `Render texture ${name} needs a view camera`, 'E_RUNTIME');
    if (!selected.length) return;
    trackRenderDevice(this, renderer);
    // Reject a known device-size failure in any selected target before the first
    // output is cleared or source matrices/materials/visibility are changed.
    for (const { entry } of selected) validateRenderTextureDevice(renderer, entry);
    // A bad live equation on a later target must not erase earlier outputs.
    // Read again at draw time in case a preceding render callback edited it.
    for (const { entry } of selected) {
      if (entry.plane) checkedPlane(entry.reference?.userData.ogrePlane ?? entry.plane, 'Invalid reflection plane');
    }
    this.views.refresh(selected, view);
    this.updating = true;
    try {
      withResourceLifecycle(this.root, () => {
        this.root.updateMatrixWorld(true);
        for (const { entry, camera } of selected) this.render(renderer, entry, camera);
      }, renderer);
    } finally { this.updating = false; }
  }

  /**
   * Draw one target while preserving the caller's framebuffer and render state.
   * In source modes each successful face shows hidden and suppressed peers,
   * then hides exclusive ones. Failure rolls back this target's setters.
   * @param {THREE.WebGLRenderer} renderer - Active renderer.
   * @param {object} entry - Bound target descriptor.
   * @param {THREE.Camera|undefined} camera - Resolved view, optional for cube capture.
   * @returns {void}
   */
  render(renderer, entry, camera) {
    validateRenderTextureDevice(renderer, entry);
    return withStencilSource(this.root, () => this.renderCurrent(renderer, entry, camera));
  }

  /**
   * Prepare/draw one RTT after exposing any outer frame's source graph.
   * Schemes and visibility rules therefore never consume phase placeholders or
   * temporarily zeroed lights. Parent source restoration wraps the full cleanup.
   * A viewport without a named scheme selects Default. The ordinary pass stream
   * is retained when it already represents the effective default.
   * An XML texture-shadow technique prepares independent maps after applying
   * this viewport's visibility and scheme. Each cube face/layer gets its own
   * fit and the caller's framebuffer and shadow update settings are restored.
   * Typed colour destinations validate active draws against their framebuffer.
   * A rejected draw can follow an earlier clear or opaque draw. A failed
   * private capture never publishes its partial contents to the named texture.
   * @param {THREE.WebGLRenderer} renderer - Current target/context owner.
   * @param {object} entry - Bound XML RTT descriptor.
   * @param {THREE.Camera|undefined} source - Resolved view, optional for cube capture.
   * @returns {void}
   * @internal
   */
  renderCurrent(renderer, entry, source) {
    assertStencilOutput(renderer, entry.target);
    const root = this.root, slices = entry.depthSlices ?? entry.colourSlices;
    // Clearing and native draws both change write masks. Preserve the actual
    // per-channel and per-face state as well as Three's logical clear colour.
    const restoreFixed = renderer.isWebGLRenderer ? captureStencilFramebuffer(renderer) : undefined;
    const previous = { target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(),
      viewport: renderer.getViewport(new THREE.Vector4()), scissor: renderer.getScissor(new THREE.Vector4()), scissorTest: renderer.getScissorTest(),
      clearColor: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear,
      xr: renderer.xr.enabled, shadow: renderer.shadowMap.autoUpdate, shadowNeedsUpdate: renderer.shadowMap.needsUpdate, background: root.background,
      clipping: renderer.clippingPlanes, mipmaps: entry.target.texture.generateMipmaps, raster: captureFramebufferRaster(renderer) };
    const visibility = new Map();
    let sourceFlags;
    let restoreScheme;
    let restoreRuntime;
    let restoreShadows;
    let failed = false, failure;
    const setVisible = (object, visible) => { if (!visibility.has(object)) visibility.set(object, object.visible); object.visible = visible; };
    const beginVisibility = () => {
      sourceFlags = entry.hiddenOwners && sourceVisibility(entry);
      for (const object of sourceFlags?.hidden ?? entry.hidden) setVisible(object, false);
      if (!sourceFlags && entry.reference && entry.hideReference) for (const object of renderReferenceObjects(entry.captureOwner ?? entry.reference)) setVisible(object, false);
      for (const object of sourceFlags?.exclusive ?? entry.exclusive) setVisible(object, true);
    };
    const finishVisibility = () => {
      // The readers store attachment nodes, then call setVisible again
      // after the draw. Children can move between these two callbacks.
      const current = sourceVisibility(entry);
      for (const object of current.hidden) setVisible(object, true);
      for (const object of current.exclusive) setVisible(object, false);
    };
    try {
      slices?.trim(entry.kind === 'cubic' ? 6 : entry.kind === '3d' ? entry.target.depth : 1);
      beginVisibility();
      restoreScheme = prepareMaterialScheme(root, entry.scheme, material => this.configureMaterial(material));
      if (restoreScheme) {
        restoreRuntime = prepareSchemeRuntime(root);
        restoreShadows = captureSchemeShadows(root);
      }
      renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
      renderer.autoClear = false;
      root.background = null;
      renderer.setClearColor(entry.background, entry.alpha);
      renderer.setScissorTest(false);
      let camera = source;
      if (entry.plane) {
        const plane = entry.reference?.userData.ogrePlane
          ? movableWorldPlane(entry.reference, this.unitScale)
          : scenePlane(entry.plane, this.sourceFrame);
        const reflected = entry.reflectionSource === source ? entry.reflectionCamera : cloneViewCamera(source);
        camera = reflectedCamera(source, plane, reflected, entry.projection, entry.clippingMode);
        entry.reflectionSource = source;
        entry.reflectionCamera = reflected;
        if (entry.clippingMode !== 'ogremax') renderer.clippingPlanes = [...previous.clipping, plane.clone().normalize()];
      }
      const draw = (camera, face) => {
        const capture = slices?.capture(entry.target, face);
        const drawTarget = capture?.target ?? entry.target;
        assertStencilOutput(renderer, drawTarget);
        let initialized;
        if (capture) renderer.setRenderTarget(drawTarget);
        else initialized = bindRenderTexture(renderer, entry, face);
        if (entry.depthAllocations && renderer.isWebGLRenderer) {
          const native = renderer.properties.get(entry.texture).__webglTexture;
          check(native, 'PF_DEPTH requires an initialized depth texture', 'E_RUNTIME');
          if (entry.depthAllocations.get(renderer) !== native) {
            checkDepthStorage(renderer, entry.stencil);
            entry.depthAllocations.set(renderer, native);
          }
        }
        if (capture && entry.colourSlices) entry.colourSlices.prepare(renderer, capture, entry.target);
        if (capture && entry.depthSlices) entry.depthSlices.prepare(renderer, capture);
        const renderSlice = () => {
          if (entry.clear || initialized && !initialized.has(face) || capture?.fresh) {
            clearRenderTexture(renderer, entry);
            initialized?.add(face);
            if (capture) capture.fresh = false;
          }
          withTextureShadowView(root, renderer, () => withRenderTextureDraw(renderer, entry, drawTarget, () => withCameraClipping(renderer, () => {
            if (entry.plane) renderWithReflectionWinding(renderer, root, camera, () => renderOgreSceneViewport(renderer, root, camera));
            else renderOgreSceneViewport(renderer, root, camera);
          })));
        };
        if (entry.volumeDepth) entry.volumeDepth.draw(renderer, face, renderSlice);
        else renderSlice();
        if (entry.depthSlices) entry.depthSlices.publish(renderer, capture.target.depthTexture,
          () => bindRenderTexture(renderer, entry, face));
        if (entry.colourSlices) entry.colourSlices.publish(renderer, capture.target.texture,
          () => bindRenderTexture(renderer, entry, face));
      };
      if (entry.kind === 'cubic') {
        const cube = entry.cubeCamera;
        if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); }
        cube.updateMatrixWorld(true);
        for (let face = 0; face < 6; face++) {
          // Each cube face is a distinct OGRE RenderTarget event pair.
          if (sourceFlags && face) beginVisibility();
          draw(cube.children[face], face);
          if (sourceFlags && face < 5) finishVisibility();
        }
        entry.target.texture.needsPMREMUpdate = true;
      } else {
        for (let layer = 0; layer < (entry.kind === '3d' ? entry.target.depth : 1); layer++) draw(camera, layer);
      }
    } catch (error) { failed = true; failure = error; }
    const restore = action => {
      if (!action) return;
      try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    };
    for (const cleanup of [restoreShadows, restoreRuntime, restoreScheme]) restore(cleanup);
    if (!sourceFlags) for (const [object, value] of visibility) restore(() => { object.visible = value; });
    restore(() => { root.background = previous.background; });
    restore(() => { renderer.clippingPlanes = previous.clipping; });
    restore(() => { renderer.autoClear = previous.autoClear; }); restore(() => { renderer.xr.enabled = previous.xr; });
    restore(() => { renderer.shadowMap.autoUpdate = previous.shadow; }); restore(() => { renderer.shadowMap.needsUpdate = previous.shadowNeedsUpdate; });
    restore(() => { entry.target.texture.generateMipmaps = previous.mipmaps; });
    restore(() => renderer.setViewport(previous.viewport)); restore(() => renderer.setScissor(previous.scissor));
    restore(() => renderer.setScissorTest(previous.scissorTest));
    // Logical settings restore before rebinding, which selects target defaults.
    restore(() => restoreFramebufferRaster(renderer, previous.target, previous.face, previous.mip, previous.raster));
    restore(() => renderer.setClearColor(previous.clearColor, previous.alpha));
    if (restoreFixed) restore(restoreFixed);
    if (sourceFlags && !failed) restore(finishVisibility);
    if (sourceFlags && failed) for (const [object, value] of visibility) restore(() => { object.visible = value; });
    if (failed) throw failure;
  }

  /**
   * Attempt every GPU target release once through the owning transaction ledger;
   * scene geometry and borrowed materials survive. Throw the first cleanup
   * failure only after all targets were attempted; repeated calls are harmless.
   * @returns {void}
   * @throws {*} First target disposal failure, after attempting the entire set.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    return releaseAfterRestore(this, () => this.releaseTargets());
  }

  /**
   * Release the view registry, private captures and named output targets.
   * @returns {void}
   * @throws {*} First failure after attempting all GPU resource releases.
   * @internal
   */
  releaseTargets() {
    this.releaseViews?.();
    let failed = false, failure;
    for (const resource of Array.from(this.entries.values()).flatMap(entry => [entry.depthSlices, entry.colourSlices, entry.target]).filter(Boolean)) {
      try {
        if (this.context.release) this.context.release(resource);
        else { this.context.allocated.delete(resource); resource.dispose(); }
      } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  }
}

/**
 * Reflect a source camera in a world-space plane without modifying the source.
 * The projective matrix follows the depth policy of the reflected camera.
 * World mode relies on the capture renderer for material clipping.
 * Raw view and source eye are prepared before target mutation. Camera world
 * translation carries OGRE's eye for shaders; its inverse-view field separately
 * retains the non-rigid view. This does not by itself invert renderer face winding.
 * @param {THREE.Camera} source - Source perspective or orthographic camera.
 * @param {THREE.Plane} plane - Raw finite world plane; magnitude is retained.
 * @param {THREE.Camera} target - Owned detached childless reflected camera clone.
 * @param {THREE.Matrix4} projection - Reusable world-to-texture matrix.
 * @param {'world'|'ogremax'} [clippingMode='world'] - Enable OGRE perspective mirror depth.
 * @throws {OgreMaxError} E_RANGE for degenerate oblique clipping.
 * @returns {THREE.Camera} Reflected camera.
 * @throws {OgreMaxError} E_FORMAT for invalid/singular/overflow plane or view,
 * or a target that is not an owned detached childless camera.
 */
export function reflectedCamera(source, plane, target, projection, clippingMode = 'world') {
  source.updateWorldMatrix(true, false);
  const prepared = prepareOgreReflection(source.matrixWorldInverse, source.projectionMatrix, plane,
    clippingMode === 'ogremax' && source.isPerspectiveCamera);
  applyOgreReflectionCamera(source, target, prepared);
  projection.copy(prepared.textureProjection);
  return target;
}

/**
 * Project one native fragment texture slot after morph, skin, batch and
 * instance transforms. Each slot carries its own camera matrix. A later
 * binding to the same slot replaces that matrix and reuses the shader code.
 * Normal and bump maps also use projected coordinates for their derivatives.
 * Only the selected sampler changes in shared chunks such as particle maps.
 * Existing material hooks are composed with the per-slot transformation.
 * @param {THREE.Material} material - Owned material clone.
 * @param {THREE.Texture} texture - Named image that owns this projection.
 * @param {THREE.Matrix4} projection - Live world-to-texture matrix.
 * @param {string} slot - Built-in 2D texture slot selected by the XML binding.
 * @returns {void}
 * @throws {OgreMaxError} For a slot without a native fragment-sampling chunk.
 */
function projectiveMaterial(material, texture, projection, slot) {
  const sampler = `texture2D( ${slot},`;
  const chunks = Object.entries(THREE.ShaderChunk).filter(([name, code]) => name.includes('fragment') && code.includes(sampler));
  check(chunks.length > 0, `Cannot project texture slot ${slot}`, 'E_UNSUPPORTED');
  const suffix = slot === 'map' ? '' : `_${slot}`;
  const uniform = `ogreProjection${suffix}`, varying = `vOgreProjection${suffix}`, declaration = `varying vec4 ${varying};\n`;
  const sample = new RegExp(`texture2D\\( ${slot}, (?:v\\w+Uv|uv) \\)`, 'g');
  const vertexUv = `v${slot[0].toUpperCase()}${slot.slice(1)}Uv`;
  const uv = new RegExp(`\\b${vertexUv}\\b`, 'g');
  const coordinates = `(${varying}.xy / ${varying}.w)`;
  const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    if (this[slot] !== texture) return;
    shader.uniforms[uniform] = { value: projection };
    if (shader.vertexShader.includes(declaration)) return;
    shader.vertexShader = `uniform mat4 ${uniform};\n${declaration}` + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec4 ogreWorld = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
        ogreWorld = batchingMatrix * ogreWorld;
        #endif
        #ifdef USE_INSTANCING
        ogreWorld = instanceMatrix * ogreWorld;
        #endif
        ${varying} = ${uniform} * modelMatrix * ogreWorld;
      }`);
    // Keep an include marker on expanded chunks so another slot can patch
    // the same code without overwriting the first transformation.
    for (const [chunk, code] of chunks) {
      const include = `#include <${chunk}>`, start = `// OgreMax <${chunk}>\n`, end = `// OgreMax </${chunk}>`;
      if (shader.fragmentShader.includes(include)) shader.fragmentShader = shader.fragmentShader.replace(include, start + code + end);
      const offset = shader.fragmentShader.indexOf(start);
      if (offset === -1) continue;
      const begin = offset + start.length, finish = shader.fragmentShader.indexOf(end, begin);
      const projected = shader.fragmentShader.slice(begin, finish).replace(sample, `texture2DProj( ${slot}, ${varying} )`).replace(uv, coordinates);
      shader.fragmentShader = shader.fragmentShader.slice(0, begin) + projected + shader.fragmentShader.slice(finish);
    }
    if (slot === 'normalMap' || slot === 'clearcoatNormalMap') {
      const chunk = 'normal_fragment_begin';
      const include = `#include <${chunk}>`;
      if (shader.fragmentShader.includes(include)) shader.fragmentShader = shader.fragmentShader.replace(include, THREE.ShaderChunk[chunk]);
      shader.fragmentShader = shader.fragmentShader.replace(uv, coordinates);
    }
    shader.fragmentShader = declaration + shader.fragmentShader;
  };
  material.customProgramCacheKey = function() { return cacheKey.call(this) + `:ogre-projective:${slot}`; };
}
