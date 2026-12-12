import { orderSceneLights } from './light-order.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, originalMaterial } from './material-variants.js';
import { transparentShadowQueue } from './shadow-receivers.js';
import { prepareOgreStencilShadowVolumes } from './stencil-volumes.js';
import { renderOgreStencilShadowMask, validateStencilShadowMask } from './stencil-renderer.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { captureFramebufferRaster, restoreFramebufferRaster } from './framebuffer-raster.js';
import { updateOgreTransparency } from './extremes.js';
import { hasOgreFarZero, ogreWorldPosition } from './camera.js';
import { prepareOgreStencilIlluminationMaterials } from './stencil-illumination.js';
import { createOgreStencilLightScope } from './illumination-lights.js';
import { renderOgreStencilAccumulation } from './stencil-accumulation.js';
import { sceneRenderer } from './scene-renderer.js';
import { withAdditiveViewport, withStencilFrame } from './stencil-context.js';
import { prepareStencilVolumeAdapter } from './stencil-volume-adapter.js';
import { getManagerMovableBounds, getOgreShadowCasterBounds } from './scene-queries.js';
import { withManagerView } from './manager-view.js';
import { stencilCasterDistance } from './stencil-casters.js';
import { selectMeshLODs } from './mesh-lod.js';
import { withLODViewport } from './lod-viewport.js';
import { stencilLightScissor, withStencilLightScissor } from './stencil-light-scissor.js';
import { lightSelectionRange } from './light-direction.js';
import { validateFiniteExtrusionPolicy } from './stencil-extrusion.js';
import { renderOgreBackground } from './scene-background.js';

const noop = () => {};

/**
 * Recover source queue/priority rather than a later pass's synthetic renderOrder.
 * Native fractional transparency sort keys preserve the integer priority. The
 * skies use the same encoded source queues (early5/late90), not signed sentinels.
 * Negative/out-of-range orders reject explicitly.
 * @param {THREE.Object3D} object - Visible native drawable.
 * @returns {{queue:number,priority:number}} Source numeric queue and priority.
 * @throws {OgreMaxError} E_RANGE for invalid queue/priority order values.
 * @internal
 */
function coordinates(object) {
  const order = object.userData.ogrePass && object.parent?.material ? object.parent.renderOrder : object.renderOrder;
  check(Number.isFinite(order) && order >= 0 && order < 256 * 65536, 'Stencil queue order outside OGRE range', 'E_RANGE');
  const integer = Math.floor(order);
  return { queue: Math.floor(integer / 65536), priority: integer % 65536 };
}

/**
 * Align native opaque/transparent collection membership with the source queue
 * without changing blending, shader hooks, alpha or borrowed material settings.
 * Native NormalBlending depends on the transparent flag: preserve its effective
 * blend through explicit custom factors when a blended source solid moves to
 * the native opaque queue, and through NoBlending in the opposite case. Forced
 * native transparency must not introduce a new double-sided two-pass draw.
 * @param {THREE.Material} source - Borrowed current source pass.
 * @param {boolean} transparent - Source collection membership.
 * @param {Map<THREE.Material,THREE.Material>} cache - Frame-private variants.
 * @param {function[]} owned - Immediate disposal ledger.
 * @returns {THREE.Material} Original or owned queue-only variant.
 * @internal
 */
function queueMaterial(source, transparent, cache, owned) {
  if (source.transparent === transparent) return source;
  if (cache.has(source)) return cache.get(source);
  const result = cloneMaterial(source); owned.push(() => result.dispose());
  result.transparent = transparent;
  if (source.blending === THREE.NormalBlending) {
    if (!source.transparent) result.blending = THREE.NoBlending;
    else {
      result.blending = THREE.CustomBlending; result.blendEquation = THREE.AddEquation;
      result.blendSrc = source.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
      result.blendDst = THREE.OneMinusSrcAlphaFactor; result.blendEquationAlpha = THREE.AddEquation;
      result.blendSrcAlpha = THREE.OneFactor; result.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    }
  }
  if (transparent && !source.transparent) result.forceSinglePass = true;
  cache.set(source, result); return result;
}

/**
 * Collect visible source queue records while retaining every drawable binding
 * for restoration. Mixed geometry slots remain in place, including invisible
 * slots; explicit generated texture receiver overlays are omitted. A source
 * transparent first pass determines later pass membership via private lineage.
 * @param {THREE.Scene} root - Current scene after its one frame preparation hook.
 * @param {THREE.Camera} camera - Current visibility layers.
 * @param {function[]} owned - Frame material disposal ledger.
 * @returns {object} All binding snapshots, selected slot records and queues.
 * @throws {OgreMaxError} Malformed visible native drawable/material/group/order.
 * @internal
 */
function queuePlan(root, camera, owned) {
  const visible = new Set(), all = [], entries = [], queues = new Map();
  const opaque = new Map(), transparent = new Map();
  root.traverseVisible(object => visible.add(object));
  root.traverse(object => {
    if (!object.material) return;
    const array = Array.isArray(object.material), source = object.material;
    const record = { object, source, order: object.renderOrder, array, slots: array ? Array.from(source) : [source], entries: [] };
    all.push(record);
    if (!visible.has(object) || !object.layers.test(camera.layers) || object.userData.ogreShadowReceiverOverlay) return;
    check(object.isMesh || object.isLine || object.isPoints || object.isSprite, 'Unsupported stencil queue drawable', 'E_UNSUPPORTED');
    check(record.slots.every(material => material?.isMaterial), 'Invalid stencil queue material slots');
    if (array && object.geometry) for (const group of object.geometry.groups) {
      check(Number.isSafeInteger(group.materialIndex) && group.materialIndex >= 0 && group.materialIndex < record.slots.length,
        'Stencil queue material group index out of range', 'E_RANGE');
    }
    const { queue, priority } = coordinates(object);
    for (const [slot, material] of record.slots.entries()) {
      if (!material.visible) continue;
      const isTransparent = transparentShadowQueue(material);
      const entry = { record, slot, queue, priority,
        phase: isTransparent ? 'transparent' : object.receiveShadow ? 'receiver' : 'nonreceiver',
        material: queueMaterial(material, isTransparent, isTransparent ? transparent : opaque, owned) };
      record.entries.push(entry); entries.push(entry);
      if (!queues.has(queue)) queues.set(queue, new Set());
      queues.get(queue).add(priority);
    }
  });
  return { all, entries, queues };
}

/**
 * Resolve a positional light's source attenuation sphere against this view.
 * Imported range takes precedence over native distance. A native distance of
 * zero means unbounded and an OGRE range of zero represents a point sphere.
 * Directional or rectangular native lights use the entire viewport.
 * @param {THREE.Light} light - Current shadow caster or direct light.
 * @param {number} units - Scene source-units per output-unit conversion.
 * @param {THREE.Camera} camera - Active perspective or orthographic view.
 * @param {THREE.Plane[]} planes - Source view culling planes.
 * @param {object} raster - Actual framebuffer viewport/scissor state.
 * @returns {{range:number,rect:(THREE.Vector4|null|false)}} Sphere radius and projected bounds.
 * @throws {OgreMaxError} Invalid source/native range or conversion overflow.
 * @internal
 */
function stencilLightBounds(light, units, camera, planes, raster) {
  if (!light.isPointLight && !light.isSpotLight) return { range: Infinity, rect: null };
  light.updateWorldMatrix(true, false);
  const position = ogreWorldPosition(light);
  check(position.toArray().every(value => Number.isFinite(Math.fround(value))), 'Invalid positional stencil light origin', 'E_RANGE');
  const range = lightSelectionRange(light, units);
  const rect = range !== Infinity && planes.some(plane => plane.distanceToPoint(position) < -range)
    ? false : stencilLightScissor(camera, position, range, raster);
  return { range, rect };
}

/**
 * Render source modulative stencil queue phases for a complete Three.js Scene.
 * The frame preparation hook runs once, then background and numeric source
 * queues render in order. Within each shadowed queue: receiving solids in
 * priority order, clear/count/modulate for each selected light, nonreceiving
 * solids in priority order, then transparents in priority order. Background,
 * early/late skies and overlay queues default to ordinary no-shadow rendering.
 * Every original slot/group index remains stable. Queue-only material variants
 * preserve effective blending and live shader/custom-parameter/deformation hooks.
 * Ordinary object/material draw callbacks retain native identities and call
 * semantics; source scene hooks do not repeat for each internal phase.
 * Point and spot masks use OGRE's screen rectangle from the finite attenuation
 * sphere, intersected with any active application scissor.
 *
 * This development controller uses finite or perspective homogeneous-infinite
 * prepared volumes and the existing primitive's conservative clip guards.
 * Source caster bounds/queries, external light wedges, squared-distance/radius
 * far filtering and positional scale inflation select the native path. Finite
 * extrusion normalizes in object space by default. Both standard-depth cameras
 * can use far closure without fragment-depth writes on WebGL1. Orthographic
 * homogeneous extrusion, application queue overrides, source transparent-unsorted
 * queues and automatic custom/alpha/displacement caster programs remain open.
 * Native intra-priority opaque ordering is retained; it is not OGRE pass-hash
 * bit-for-bit ordering. Cast volumes follow visible current camera layers, not
 * arbitrary camera-independent application render queues.
 *
 * All selected light volumes and draw plans validate before the first owned
 * framebuffer clear/draw. The receiving frame's existing colour/depth/stencil
 * contents can change and are not backed up on failure. Graph bindings/hooks/
 * background/order and native renderer/fixed/raster settings restore; owned
 * queue variants/volumes release, source resources stay borrowed. Application
 * callbacks mutating graphs, renderer methods or targets during phases are not
 * transactionally undone. Independent nested outputs use source-view isolation;
 * reusing an active output/receiving attachment rejects before new draws.
 * @param {THREE.WebGLRenderer} renderer - r160 renderer/current stencil target.
 * @param {THREE.Scene} root - Scene with no native scene.overrideMaterial or
 * installed configureOgreShadows texture controller. Combining pipelines rejects.
 * @param {THREE.Camera} camera - Single WebGL receiving camera, no XR.
 * @param {object} [options={}] - colour/algorithm as for the mask primitive,
 * extrusion/extrusionSpace/finiteExtrusionPolicy/extrusionDistance/maxTriangles
 * as for volume preparation, depthClamp
 * as for the mask primitive; lights optionally
 * supplies unique directional/point/spot lights, otherwise visible castShadow
 * lights matching camera layers are selected. unshadowedQueues optionally
 * supplies unique integer queues in [0,255], default [0,5,90,100]. Each light
 * receives the maxTriangles budget independently. Background clearing follows
 * the renderer's original autoClear settings and normal background semantics.
 * farDistance optionally limits caster eligibility by source origin-centred
 * sphere: squared eye distance minus radius squared; zero is unlimited. Source
 * boxes/spheres and external frustum/light wedges preserve off-view casters.
 * Plugin traversal/skeleton-bound/batch-region parity remains separate.
 * volumeFactory optionally supplies fresh closed
 * world shells for custom non-XML GPU programs instead of native CPU extrusion;
 * its synchronous request/ownership contract is prepareStencilVolumeAdapter.
 * @returns {{queueCount:number,lightCount:number,volumeCount:number}} Frame plan counts.
 * @throws {OgreMaxError} Invalid inputs, unsupported closure or output feedback.
 * @throws {*} Original hook/draw/allocation failure after all cleanup attempts.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStencilShadowRenderer.cpp
 */
export function renderOgreStencilModulativeScene(renderer, root, camera, options = {}) {
  return withLODViewport(renderer, camera,
    () => withStencilFrame(root, renderer, frame => renderStencilScene(renderer, root, camera, options, false, frame)));
}

/**
 * Render a complete additive stencil frame through an owned linear HDR target.
 * Shared source queue planning retains source slots, callbacks and priorities.
 * Each priority draws receiving ambient passes and full-light nonreceiving
 * solids, then per-light stencil/lighting and decals for receiving solids.
 * Transparent collections follow the queue's solid priorities with full light.
 * Configured unshadowed queues also use ordinary full-light materials. Background
 * draws once. All depth-dependent phases complete before colour-only output.
 * The finite point/spot scissor applies to both stencil counting and the direct
 * pass. Light spheres outside the view skip preparation and per-light work.
 *
 * Converted complete manual illumination stages and synchronous explicit stage
 * factories are supported; automatic lit variants use native BRDF splitting,
 * not OGRE's automatic texture-removal/decal compiler. Non-shadow-casting direct
 * lights, including rectangular lights, retain illumination without volume masks.
 * Explicit lights selects shadow sources, not the complete direct-light list;
 * selected sources must belong to the current graph. No lights are reparented.
 * Source scene hooks run once inside accumulation, before final output conversion.
 *
 * Options retain modulative volume/queue contracts except colour, with additional
 * type (HalfFloatType default), copyDepth and illuminationFactory; volumeFactory
 * provides explicit custom-program shells on either technique. Complete frame-wide tone
 * mapping follows renderOgreStencilAccumulation, including its colour-only output
 * and per-material toneMapped exclusion boundary. Destination depth/stencil stay
 * unchanged unless copyDepth explicitly copies compatible WebGL2 depth. Native
 * texture-shadow controllers cannot be combined. XML runtime registrations
 * dispatch here through renderOgreScene; orthographic infinity and automatic
 * custom GPU/alpha/displacement
 * caster parity and full source sorting/selection remain unfinished.
 * @param {THREE.WebGLRenderer} renderer - r160 renderer with active output.
 * @param {THREE.Scene} root - Borrowed current native scene.
 * @param {THREE.Camera} camera - Single perspective/orthographic camera.
 * @param {object} [options={}] - Volume/queue/light settings plus type and
 * synchronous illuminationFactory as for prepareOgreStencilIlluminationMaterials.
 * @returns {{queueCount:number,lightCount:number,volumeCount:number,directLightCount:number,width:number,height:number}}
 * Frame counts and physical accumulation size, not qualification evidence.
 * @throws {OgreMaxError} Invalid scene/settings/context/material/closure policies.
 * @throws {*} First callback/allocation/draw/cleanup failure after restoration.
 */
export function renderOgreStencilAdditiveScene(renderer, root, camera, options = {}) {
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['algorithm', 'extrusion', 'extrusionSpace', 'finiteExtrusionPolicy', 'depthClamp', 'extrusionDistance', 'maxTriangles',
      'lights', 'unshadowedQueues', 'type', 'illuminationFactory', 'volumeFactory', 'farDistance', 'copyDepth'].includes(key)), 'Invalid additive stencil options');
  check(options.illuminationFactory === undefined || typeof options.illuminationFactory === 'function', 'Invalid illumination factory');
  const { type, copyDepth, ...sceneOptions } = options;
  return withLODViewport(renderer, camera, () => withStencilFrame(root, renderer, context => {
    const frame = renderOgreStencilAccumulation(renderer,
      () => renderStencilScene(renderer, root, camera, sceneOptions, true, context), { type, copyDepth });
    return { ...frame.value, width: frame.width, height: frame.height };
  }));
}

/**
 * Draw additive illumination directly into an XML viewport. The caller has
 * bound the requested colour/depth/stencil storage and applied its clear policy.
 * Each pass uses the attachment's native conversion and blend arithmetic.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the viewport attachment.
 * @param {THREE.Scene} root - Imported scene and its render queues.
 * @param {THREE.Camera} camera - Current texture view.
 * @param {object} options - Trusted XML controller and adapter settings.
 * @returns {object} Frame queue, light and volume counts.
 * @throws {*} First invalid settings, preparation, draw or restoration failure.
 * @internal
 */
export function renderOgreStencilAdditiveViewport(renderer, root, camera, options) {
  return withLODViewport(renderer, camera, () => withStencilFrame(root, renderer, frame =>
    withAdditiveViewport(renderer, () => renderStencilScene(renderer, root, camera, options, true, frame))));
}

/**
 * Shared source queue transaction for modulative and additive illumination.
 * Additive uses the caller's prepared receiving framebuffer. Preparation
 * owns material-stage variants and light/volume lifetimes before scene draws;
 * restoration attempts each graph, light, framebuffer and resource operation.
 * @param {THREE.WebGLRenderer} renderer - Current renderer/receiving target.
 * @param {THREE.Scene} root - Borrowed source graph.
 * @param {THREE.Camera} camera - Current receiving camera.
 * @param {object} options - Already scoped controller settings.
 * @param {boolean} additive - Ambient/per-light/decal rather than modulation.
 * @param {object} frame - Private nested-output/source ownership record.
 * @returns {object} Actual queue/light/volume counts.
 * @internal
 */
function renderStencilScene(renderer, root, camera, options, additive, frame) {
  return withManagerView(root, camera, () => getManagerMovableBounds(root),
    () => drawStencilScene(renderer, root, camera, options, additive, frame));
}

/**
 * Draw one stencil frame with its independent view visibility already scoped.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @param {THREE.Scene} root - Source scene.
 * @param {THREE.Camera} camera - View with effective projection.
 * @param {object} options - Stencil configuration.
 * @param {boolean} additive - Illumination mode.
 * @param {object} frame - Active stencil output and source state.
 * @returns {object} Frame diagnostics.
 * @throws {*} Invalid frame or first draw failure after restoration.
 * @internal
 */
function drawStencilScene(renderer, root, camera, options, additive, frame) {
  check(root?.isScene && !root.overrideMaterial, 'Stencil queue controller requires a Scene without overrideMaterial', 'E_UNSUPPORTED');
  check(typeof root.userData.configureOgreShadows !== 'function' || sceneRenderer(root),
    'Stencil queue controller cannot combine with an installed texture shadow controller', 'E_UNSUPPORTED');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['colour', 'algorithm', 'extrusion', 'extrusionSpace', 'finiteExtrusionPolicy', 'depthClamp', 'extrusionDistance', 'maxTriangles', 'lights', 'unshadowedQueues', 'farDistance', 'volumeFactory',
      ...(additive ? ['illuminationFactory'] : [])].includes(key)),
  'Invalid stencil scene options');
  check(options.volumeFactory === undefined || typeof options.volumeFactory === 'function', 'Invalid stencil volume factory', 'E_FACTORY');
  const unshadowed = options.unshadowedQueues ?? [0, 5, 90, 100];
  check(Array.isArray(unshadowed) && Array.from(unshadowed).every(queue => Number.isInteger(queue) && queue >= 0 && queue <= 255)
    && new Set(unshadowed).size === unshadowed.length, 'Invalid stencil unshadowed queue list', 'E_RANGE');
  check(options.lights === undefined || Array.isArray(options.lights) && new Set(options.lights).size === options.lights.length
    && Array.from(options.lights).every(light => light?.isDirectionalLight || light?.isPointLight || light?.isSpotLight),
  'Invalid stencil light list');
  const units = root.userData.ogreUnitConversion ?? 1;
  const farDistance = options.farDistance ?? 0;
  check(Number.isFinite(farDistance) && farDistance >= 0 && Number.isFinite(Math.fround(farDistance)),
    'Invalid stencil shadow far distance', 'E_RANGE');
  const distance = options.extrusionDistance ?? 10000 / units, maximum = options.maxTriangles ?? 1000000;
  const extrusion = options.extrusion ?? 'finite';
  const extrusionSpace = options.extrusionSpace ?? 'object';
  const finiteExtrusionPolicy = options.finiteExtrusionPolicy ?? 'bounds';
  check(['finite', 'infinite'].includes(extrusion), 'Invalid stencil scene extrusion mode');
  check(['object', 'world'].includes(extrusionSpace), 'Invalid stencil scene extrusion space');
  validateFiniteExtrusionPolicy(finiteExtrusionPolicy);
  check(Number.isFinite(units) && units > 0 && Number.isFinite(distance) && distance > 0
    && (extrusion === 'infinite' || Number.isFinite(Math.fround(distance)) && Math.fround(distance) > 0),
  'Invalid stencil scene extrusion/unit conversion', 'E_RANGE');
  check(Number.isSafeInteger(maximum) && maximum >= 0, 'Invalid stencil scene triangle budget', 'E_RANGE');
  check(typeof root.onBeforeRender === 'function' && typeof root.onAfterRender === 'function', 'Invalid stencil scene frame hooks');
  check(extrusion !== 'infinite' || camera?.isPerspectiveCamera, 'Infinite stencil scene extrusion requires a perspective camera', 'E_UNSUPPORTED');
  const maskOptions = { colour: options.colour, algorithm: options.algorithm, mode: additive ? 'count' : 'modulate',
    depthClamp: options.depthClamp ?? extrusion === 'infinite' };
  check(extrusion !== 'infinite' || maskOptions.depthClamp === true,
    'Infinite stencil scene extrusion requires far closure', 'E_UNSUPPORTED');
  validateStencilShadowMask(renderer, camera, { volumes: [] }, maskOptions);
  const raster = captureFramebufferRaster(renderer), restoreFixed = captureStencilFramebuffer(renderer);
  const saved = { before: root.onBeforeRender, after: root.onAfterRender, background: root.background,
    autoClear: renderer.autoClear, infoReset: renderer.info.autoReset, shadowEnabled: renderer.shadowMap.enabled,
    shadowAuto: renderer.shadowMap.autoUpdate, shadowNeeds: renderer.shadowMap.needsUpdate,
    target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel() };
  const owned = [], volumes = [], restores = [], volumesByLight = new Map(), lightScissors = new Map();
  let plan, failed = false, failure, result;
  frame.camera = camera; frame.targets.add(saved.target);
  try {
    root.updateWorldMatrix(true, true); camera.updateWorldMatrix(true, false);
    saved.before.call(root, renderer, root, camera);
    // Retain methods/background replaced by the application's preparation hook.
    saved.before = root.onBeforeRender; saved.after = root.onAfterRender; saved.background = root.background;
    check(typeof saved.before === 'function' && typeof saved.after === 'function', 'Invalid prepared stencil scene frame hooks');
    check(!root.overrideMaterial && (typeof root.userData.configureOgreShadows !== 'function' || sceneRenderer(root)),
      'Frame preparation introduced an incompatible stencil scene pipeline', 'E_UNSUPPORTED');
    root.onBeforeRender = noop; root.onAfterRender = noop;
    root.updateWorldMatrix(true, true);
    camera.updateWorldMatrix(true, false);
    selectMeshLODs(root, camera);
    const lights = options.lights ? Array.from(options.lights) : [];
    if (options.lights === undefined) root.traverseVisible(object => {
      if (object.castShadow && object.layers.test(camera.layers)
        && (object.isDirectionalLight || object.isPointLight || object.isSpotLight)) lights.push(object);
    });
    if (options.lights === undefined) orderSceneLights(lights);
    check((options.lights === undefined || Array.isArray(options.lights)) && new Set(lights).size === lights.length
      && lights.every(light => light?.isDirectionalLight || light?.isPointLight || light?.isSpotLight), 'Invalid stencil light list');
    validateStencilShadowMask(renderer, camera, { volumes: [] }, maskOptions);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lightPlanes = hasOgreFarZero(camera) ? frustum.planes.filter((_, index) => index !== 4) : frustum.planes;
    const lightRaster = captureFramebufferRaster(renderer);
    const boundsFor = light => {
      if (!lightScissors.has(light)) lightScissors.set(light, stencilLightBounds(light, units, camera, lightPlanes, lightRaster));
      return lightScissors.get(light);
    };
    let renderedLights = 0;
    let boundRecords;
    for (const light of lights) {
      const { range, rect } = boundsFor(light);
      if (rect === false) continue;
      light.updateWorldMatrix(true, false);
      renderedLights++;
      // A traversal facade filters visibility layers without reparenting or
      // editing source caster flags. Matrix updates still target the real scene.
      const scope = { isObject3D: true, userData: root.userData,
        updateWorldMatrix: (...args) => root.updateWorldMatrix(...args),
        traverse: visit => root.traverse(visit),
        traverseVisible: visit => root.traverseVisible(object => { if (object.layers.test(camera.layers)) visit(object); }) };
      let selection;
      // GPU adapters need not expose CPU-readable vertices. Compile the shared
      // source query policy only when native preparation/the adapter requests it.
      const casterDistance = object => {
        if (!selection) {
          boundRecords ??= getOgreShadowCasterBounds(root);
          selection = stencilCasterDistance(root, boundRecords, light, camera,
            { range, farDistance, extrusionDistance: distance, extrusion, finiteExtrusionPolicy });
        }
        return selection(object);
      };
      const volumesOptions = { extrusion, extrusionSpace, finiteExtrusionPolicy,
        extrusionDistance: options.extrusionDistance, maxTriangles: maximum, casterDistance };
      const prepared = options.volumeFactory
        ? prepareStencilVolumeAdapter(root, light, camera,
          { ...volumesOptions, extrusionDistance: distance, finiteExtrusionCap: options.extrusionDistance,
            farDistance, range, layers: camera.layers.mask }, options.volumeFactory)
        : prepareOgreStencilShadowVolumes(scope, light, volumesOptions);
      owned.push(() => prepared.dispose());
      validateStencilShadowMask(renderer, camera, prepared, maskOptions);
      volumes.push({ rect, prepared }); volumesByLight.set(light, prepared);
    }
    plan = queuePlan(root, camera, owned);
    const sourceLights = [];
    root.traverse(object => { if (object.isLight) sourceLights.push({ light: object, intensity: object.intensity }); });
    frame.source = { bindings: plan.all, lights: sourceLights, before: saved.before, after: saved.after, background: saved.background };
    restores.push(() => {
      let failed = false, failure;
      for (const record of plan.all) for (const [field, value] of [['material', record.source], ['renderOrder', record.order]]) {
        try { record.object[field] = value; } catch (error) { if (!failed) { failed = true; failure = error; } }
      }
      if (failed) throw failure;
    });
    const absent = new THREE.MeshBasicMaterial({ visible: false }); owned.push(() => absent.dispose());
    let lightScope, directLights = [];
    const stages = new Map();
    if (additive) {
      lightScope = createOgreStencilLightScope(root); restores.push(() => lightScope.restore());
      check(lights.every(light => lightScope.lights.includes(light)), 'Additive shadow sources must belong to the scene');
      const visible = new Set(); root.traverseVisible(object => visible.add(object));
      directLights = lightScope.lights.filter(light => visible.has(light) && light.layers.test(camera.layers)
        && !light.userData.ogreLightContributions?.ambient
        && (light.isDirectionalLight || light.isPointLight || light.isSpotLight || light.isRectAreaLight)
        && boundsFor(light).rect !== false);
      orderSceneLights(directLights);
      // Resolve technique peers within one drawable/geometry slot. Shared source
      // materials can have different live variants on different objects or RTT
      // schemes; never reuse their compiled phase plan across those contexts.
      const scopes = new Map(), peers = new Map(), caches = new Map();
      for (const entry of plan.entries) {
        const object = entry.record.object;
        const owner = object.userData.ogrePass ? object.parent ?? object : object;
        if (!scopes.has(owner)) scopes.set(owner, new Map());
        const slots = scopes.get(owner);
        if (!slots.has(entry.slot)) slots.set(entry.slot, new Map());
        const variants = slots.get(entry.slot);
        variants.set(originalMaterial(entry.material), entry.material); peers.set(entry, variants);
      }
      for (const entry of plan.entries) {
        if (entry.phase !== 'receiver' || unshadowed.includes(entry.queue)) continue;
        const variants = peers.get(entry);
        if (!caches.has(variants)) caches.set(variants, new Map());
        const cache = caches.get(variants);
        if (!cache.has(entry.material)) {
          const prepared = prepareOgreStencilIlluminationMaterials(entry.material,
            { factory: options.illuminationFactory, techniqueMaterials: variants });
          owned.push(() => prepared.dispose()); cache.set(entry.material, prepared);
        }
        stages.set(entry, cache.get(entry.material));
      }
    }
    // Let the existing source-distance/extremity sorter see source collection
    // membership, including a forced transparent pass with no native blending.
    for (const record of plan.all) {
      const slots = record.slots.map(() => absent);
      for (const entry of record.entries) slots[entry.slot] = entry.material;
      record.object.material = record.array ? slots : slots[0];
    }
    updateOgreTransparency(root, camera);
    const select = (predicate, stage = null) => {
      for (const record of plan.all) {
        const slots = record.slots.map(() => absent);
        for (const entry of record.entries) if (predicate(entry)) slots[entry.slot] = stage ? stages.get(entry)?.[stage] ?? absent : entry.material;
        record.object.material = record.array ? slots : slots[0];
      }
    };
    renderer.shadowMap.enabled = false; renderer.info.autoReset = false;
    if (saved.infoReset) renderer.info.reset();
    select(() => false);
    // Background renders only once; the inner phases cannot force colour clears.
    renderOgreBackground(renderer, root, camera); root.background = null; renderer.autoClear = false;
    const draw = (predicate, stage = null) => {
      if (!plan.entries.some(entry => predicate(entry) && (!stage || stages.get(entry)?.[stage]))) return;
      select(predicate, stage); renderer.render(root, camera);
    };
    for (const queue of Array.from(plan.queues.keys()).sort((a, b) => a - b)) {
      const priorities = Array.from(plan.queues.get(queue)).sort((a, b) => a - b);
      if (unshadowed.includes(queue)) {
        if (additive) lightScope.select('full');
        for (const priority of priorities) {
          draw(entry => entry.queue === queue && entry.priority === priority && entry.phase !== 'transparent');
          draw(entry => entry.queue === queue && entry.priority === priority && entry.phase === 'transparent');
        }
      } else if (additive) {
        for (const priority of priorities) {
          const current = entry => entry.queue === queue && entry.priority === priority;
          const receivers = entry => current(entry) && entry.phase === 'receiver';
          lightScope.select('ambient');
          draw(receivers, 'ambient');
          lightScope.select('full');
          draw(entry => current(entry) && entry.phase === 'nonreceiver');
          if (plan.entries.some(entry => receivers(entry) && stages.get(entry)?.perLight)) {
            for (const light of directLights) {
              lightScope.select('per_light', light);
              withStencilLightScissor(renderer, lightRaster, boundsFor(light).rect, () => {
                renderOgreStencilShadowMask(renderer, camera, volumesByLight.get(light) ?? { volumes: [] }, maskOptions);
                draw(receivers, 'perLight');
              });
            }
          }
          lightScope.select('full');
          draw(receivers, 'decal');
        }
        for (const priority of priorities) draw(entry => entry.queue === queue && entry.priority === priority && entry.phase === 'transparent');
      } else {
        for (const priority of priorities) draw(entry => entry.queue === queue && entry.priority === priority && entry.phase === 'receiver');
        for (const { rect, prepared } of volumes) {
          withStencilLightScissor(renderer, lightRaster, rect,
            () => renderOgreStencilShadowMask(renderer, camera, prepared, maskOptions));
        }
        for (const phase of ['nonreceiver', 'transparent']) {
          for (const priority of priorities) draw(entry => entry.queue === queue && entry.priority === priority && entry.phase === phase);
        }
      }
    }
    for (const restore of restores) restore();
    root.background = saved.background; root.onBeforeRender = saved.before; root.onAfterRender = saved.after;
    saved.after.call(root, renderer, root, camera);
    result = { queueCount: plan.queues.size, lightCount: renderedLights, ...(additive ? { directLightCount: directLights.length } : {}),
      volumeCount: volumes.reduce((count, { prepared }) => count + prepared.volumes.length, 0) };
  } catch (error) { failed = true; failure = error; }
  finally {
    const cleanup = [...restores,
      () => {
        root.onBeforeRender = saved.before; root.onAfterRender = saved.after; root.background = saved.background;
        renderer.autoClear = saved.autoClear; renderer.info.autoReset = saved.infoReset;
        renderer.shadowMap.enabled = saved.shadowEnabled; renderer.shadowMap.autoUpdate = saved.shadowAuto;
        renderer.shadowMap.needsUpdate = saved.shadowNeeds;
      },
      () => restoreFramebufferRaster(renderer, saved.target, saved.face, saved.mip, raster), restoreFixed,
      ...owned.reverse()];
    for (const release of cleanup) {
      try { release(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
  }
  if (failed) throw failure;
  return result;
}
