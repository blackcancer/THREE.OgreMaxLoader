import { billboardLocalBounds } from './billboard-bounds.js';
import { alignBillboardReceiver } from './billboard-frame.js';
import { trackRenderDevice, releaseAfterRestore } from './context-recovery.js';
import { sourceShadowSize } from './source-render-system.js';
import { allocateShadowTiles, orderSceneLights, shadowDistanceKey } from './light-order.js';
import { hasVolumeLayer } from './texture-layers.js';
import { bindOptimalPlane, checkedPlane, scenePlane } from './scene-planes.js';
import { rasterLimits } from './framebuffer-raster.js';
import { finitePrimitiveBias, receiverDraw, receiverRaster } from './primitive-shadow.js';
import { installSkinTexture } from './skin-texture.js';
import * as THREE from 'three';
import { bool, check, children, color, number } from './xml.js';
import { validateEnvironmentXML } from './environment-xml.js';
import { prepareDirectionalShadow } from './directional-shadow.js';
import { focusedDirectionalBodies, focusedProjection, focusedSpotBodies } from './focused-shadow.js';
import { captureMeshLODState } from './mesh-lod.js';
import { DistanceLOD } from './distance-lod.js';
import { PixelLOD } from './pixel-lod.js';
import { withLODViewport } from './lod-viewport.js';
import { intersectsShadowPlanes, shadowRenderableBounds } from './shadow-bounds.js';
import { modulativeShadowMaterial, validateModulativeReceiver } from './modulative-shadow.js';
import { cloneMaterial } from './material-variants.js';
import { preparePlaneOptimalShadow, prepareProjectedShadow, restorePlaneOptimalShadow, planeOptimalNativeFrameExtents } from './plane-optimal-shadow.js';
import { projectedPointReceiverMaterial, projectedPointCasterMaterial } from './projected-point-material.js';
import { lispsmWarp } from './lispsm-shadow.js';
import { pointShadowCamera, pointShadowDirection, preparePointShadow } from './point-shadow.js';
import { lightSelectionRange, targetLightDirection } from './light-direction.js';
import { spotShadowCamera, prepareSpotShadow } from './spot-shadow.js';
import { transparentShadowQueue, nonReceivingShadowMaterial } from './shadow-receivers.js';
import { captureSceneRenderer, registerSceneRenderer } from './scene-renderer.js';
import { installStencilScene } from './stencil-runtime.js';
import { hasOgreFarZero, ogreCameraClipScale, ogreCameraWorldPosition, cloneViewCamera } from './camera.js';
import { alphaCaster, bindCasterSlots, releaseCasterSlots } from './shadow-alpha.js';
import { hasAlphaRejection } from './material.js';
import { shadowCameraDescription, shadowTextureDescription, shadowTechnique } from './shadow-camera-xml.js';
import { pssmViewSlice } from './pssm-shadow.js';
import { prepareShadowCascadeFrames, cascadeReceiverMaterial } from './shadow-cascades.js';
import { shadowStorageMode, resolveShadowStorage, configureShadowPublication, disposeShadowPublications, supportsShadowSlope, storageReceiverMaterial } from './shadow-storage.js';
import { assertResourceAlive, attemptResourceRestore } from './resource-lifecycle.js';
import { originalRenderCallback, inRenderRecovery } from './render-recovery.js';

// Only receiver flags owned by this configuration are restored on reconfigure.
const receiverOverrides = new WeakMap();
const casterOverrides = new WeakMap();
const automaticScenes = new WeakSet();
const materialOverrides = new WeakMap();
const casterMaterialOverrides = new WeakMap();
const receiverMaterialOverrides = new WeakMap();
/** Scoped RTT material lifetimes, isolated from the default receiver cache. @internal */
const shadowContexts = new WeakMap(), scopedVariants = new WeakMap();
const shadowPublications = new WeakMap(), groupedCasters = new WeakMap(), sceneOverrides = new WeakMap();
const overrideOwners = new WeakMap();
const textureConfigurations = new WeakSet(), textureViews = new WeakMap();

/**
 * Detach one scene's runtime shadow state, including materials on detached
 * meshes. Keep application replacements and a later scene's ownership.
 * @param {THREE.Scene} root - Scene releasing its active bindings.
 * @param {THREE.Object3D} object - Light, caster or receiver leaving the scene.
 * @returns {void}
 * @internal
 */
function releaseShadowObject(root, object) {
  if (overrideOwners.get(object) !== root) return;
  overrideOwners.delete(object);
  const binding = casterMaterialOverrides.get(object);
  if (binding) {
    if (object.customDepthMaterial === binding.appliedDepth) object.customDepthMaterial = binding.sourceDepth;
    if (object.customDistanceMaterial === binding.appliedDistance) object.customDistanceMaterial = binding.sourceDistance;
    casterMaterialOverrides.delete(object);
  }
  if (materialOverrides.has(object)) {
    object.material = shadowMaterialSource(object);
    materialOverrides.delete(object);
  }
  if (receiverOverrides.has(object)) {
    if (!object.receiveShadow) object.receiveShadow = receiverOverrides.get(object);
    receiverOverrides.delete(object);
  }
  if (casterOverrides.has(object)) {
    if (!object.castShadow) object.castShadow = casterOverrides.get(object);
    casterOverrides.delete(object);
  }
  const receiver = receiverMaterialOverrides.get(object);
  if (receiver) {
    receiverMaterialOverrides.delete(object);
    delete object.userData.ogreShadowReceiverSourceReceive;
    if (!object.receiveShadow) object.receiveShadow = receiver.sourceReceive;
    if (receiver.overlay.parent === object) object.remove(receiver.overlay);
  }
}

/**
 * Track only active overrides across frames. Temporary viewport overrides
 * are restored by captureSchemeShadows. Release prior detached drawables
 * and lights even when they no longer participate in scene traversal.
 * @param {THREE.Scene} root - Owner of persistent shadow bindings.
 * @param {object} context - Resource transaction with runtime cleanup.
 * @param {Set<THREE.Object3D>} next - Active drawable and light identities.
 * @returns {void}
 * @internal
 */
function trackShadowObjects(root, context, next) {
  const previous = sceneOverrides.get(root);
  if (previous) {
    for (const object of previous) if (!next.has(object)) releaseShadowObject(root, object);
  } else {
    if (!next.size) return;
    context.onRuntimeDispose?.(() => {
      const current = sceneOverrides.get(root);
      sceneOverrides.delete(root);
      for (const object of current) attemptResourceRestore(root, () => releaseShadowObject(root, object));
    });
  }
  for (const object of next) overrideOwners.set(object, root);
  sceneOverrides.set(root, next);
}

/**
 * Render an XML texture viewport with independent light shadow controllers.
 * Each view fits its own camera and allocates its own caster maps, so a cold
 * render needs no screen frame and cannot overwrite a suspended main atlas.
 * The view reuses the scene's receiver and caster setup and scopes the variants
 * that setup creates. Stencil and unconfigured scene routes use their existing
 * frame path. Three.js camera-specific reflection winding remains in effect.
 * @param {THREE.Scene} root - Imported scene with its selected texture technique.
 * @param {THREE.WebGLRenderer} renderer - Destination for the complete view.
 * @param {function():*} draw - Synchronous rendering and output publication.
 * @returns {*} Value from the draw.
 * @throws {*} First setup, render or cleanup failure after remaining restoration.
 * @internal
 */
export function withTextureShadowView(root, renderer, draw) {
  const configure = root.userData.configureOgreShadows;
  if (!renderer.isWebGLRenderer || !textureConfigurations.has(configure)) return draw();
  const lights = [], clones = new Set(), cameras = new Set();
  root.traverse(light => {
    if (!light.isLight || !light.shadow) return;
    const source = light.shadow, shadow = source.clone();
    check(shadow && shadow !== source && !clones.has(shadow) && shadow.camera?.isCamera &&
      shadow.camera !== source.camera && !cameras.has(shadow.camera) &&
      shadow.map === null && shadow.mapPass === null,
      'Render-texture shadow clone must own its camera and maps', 'E_ADAPTER');
    // r160 LightShadow.copy omits normalBias. The XML viewport always updates
    // its owned maps, independently of the borrowed controller's update flags.
    shadow.normalBias = source.normalBias;
    clones.add(shadow);
    cameras.add(shadow.camera);
    lights.push({ light, source, shadow });
  });
  const viewport = { publications: new Map() }, restoreMaterials = captureSchemeShadows(root);
  const previousView = textureViews.get(root), before = root.onBeforeRender;
  const { enabled, type, needsUpdate } = renderer.shadowMap;
  const rendererStates = new Map([[renderer, [enabled, type, needsUpdate]]]);
  const hook = function (...args) {
    before.apply(this, args);
    if (textureViews.get(root) !== hook) return;
    const activeRenderer = args[0], shadowMap = activeRenderer.shadowMap;
    if (!rendererStates.has(activeRenderer)) rendererStates.set(activeRenderer, [shadowMap.enabled, shadowMap.type, shadowMap.needsUpdate]);
    configure(activeRenderer, args[2], viewport);
  };
  let failed = false, firstError;
  try {
    for (const { light, shadow } of lights) light.shadow = shadow;
    root.onBeforeRender = hook;
    textureViews.set(root, hook);
    return draw();
  }
  catch (error) { failed = true; firstError = error; }
  finally {
    const restore = action => {
      if (failed) attemptResourceRestore(root, action);
      else try { action(); } catch (error) { failed = true; firstError = error; }
    };
    if (previousView) textureViews.set(root, previousView); else textureViews.delete(root);
    restore(() => { if (originalRenderCallback(root.onBeforeRender) === hook) root.onBeforeRender = before; });
    for (const [device, [wasEnabled, previousType, needsUpdate]] of rendererStates) {
      device.shadowMap.enabled = wasEnabled;
      device.shadowMap.type = previousType;
      device.shadowMap.needsUpdate = needsUpdate;
    }
    for (const { light, source, shadow } of lights) restore(() => {
      if (light.shadow === shadow) light.shadow = source;
    });
    if (viewport.restoreFade) restore(viewport.restoreFade);
    restore(restoreMaterials);
    restore(() => disposeShadowPublications(viewport.publications));
    for (const { shadow } of lights) restore(() => shadow.dispose());
    if (failed) throw firstError;
  }
}

/**
 * Preserve renderable shadow layers while a temporary material scheme renders.
 * Snapshot receiver/caster flags, material/custom-depth bindings, private owner
 * records and existing receiver overlays. Newly introduced overlays detach and
 * original overlay attachments return in their original sibling positions.
 * Shadow variants first allocated in this scope leave their caches and allocation
 * ledger on cleanup; existing cached variants are not disposed. Nested scopes
 * maintain independent ledgers. Camera-dependent light projections still refit
 * through the normal controller on the next render; this is a material-layer
 * lifetime boundary, not restoration of all renderer/light GPU state.
 * @param {THREE.Object3D} root - Graph with the temporary scheme/runtime installed.
 * @returns {function():void} Idempotent scoped restoration.
 * @internal
 */
export function captureSchemeShadows(root) {
  const maps = [receiverOverrides, casterOverrides, materialOverrides,
    casterMaterialOverrides, receiverMaterialOverrides];
  const fields = ['material', 'receiveShadow', 'castShadow', 'customDepthMaterial', 'customDistanceMaterial'];
  const records = [], known = new Set(), overlays = [];
  root.traverse(object => {
    known.add(object);
    records.push({ object,
      fields: fields.map(key => [key, Object.hasOwn(object, key), object[key]]),
      maps: maps.map(map => [map, map.has(object), map.get(object)]),
      receiver: [Object.hasOwn(object.userData, 'ogreShadowReceiverSourceReceive'), object.userData.ogreShadowReceiverSourceReceive]
    });
    if (object.userData.ogreShadowReceiverOverlay && object.parent) {
      overlays.push([object, object.parent, object.parent.children.indexOf(object)]);
    }
  });
  const context = shadowContexts.get(root), ledger = [];
  if (context) {
    if (!scopedVariants.has(context)) scopedVariants.set(context, []);
    scopedVariants.get(context).push(ledger);
  }
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    let failed = false, failure;
    const attempt = action => {
      try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    };
    const added = [];
    root.traverse(object => { if (object.userData.ogreShadowReceiverOverlay && !known.has(object)) added.push(object); });
    for (const object of added) attempt(() => object.removeFromParent());
    for (const record of records) attempt(() => {
      for (const [key, present, value] of record.fields) {
        if (present) record.object[key] = value; else delete record.object[key];
      }
      for (const [map, present, value] of record.maps) {
        if (present) map.set(record.object, value); else map.delete(record.object);
      }
      if (record.receiver[0]) record.object.userData.ogreShadowReceiverSourceReceive = record.receiver[1];
      else delete record.object.userData.ogreShadowReceiverSourceReceive;
    });
    for (const [object, parent, index] of overlays) attempt(() => {
      if (object.parent !== parent) parent.add(object);
      const current = parent.children.indexOf(object);
      if (current !== index) {
        parent.children.splice(current, 1); parent.children.splice(Math.min(index, parent.children.length), 0, object);
      }
    });
    if (context) {
      const stack = scopedVariants.get(context), index = stack.indexOf(ledger);
      if (index >= 0) stack.splice(index, 1);
      if (stack.length === 0) scopedVariants.delete(context);
    }
    for (const release of ledger.reverse()) attempt(release);
    if (failed) throw failure;
  };
}

/**
 * Prepare a cached owned material and register its rollback before publication.
 * Existing variants are never disposed on a later preparation failure. Newly
 * created entries are removed from both their cache and the allocation context.
 * @param {WeakMap} cache Source-to-variant cache.
 * @param {THREE.Material|THREE.Object3D} source Material or per-drawable caster cache key.
 * @param {function():THREE.Material} create Variant factory.
 * @param {function[]} rollback Reverse-order cleanup ledger.
 * @param {object} context Loader resource context.
 * @returns {THREE.Material} Prepared owned material.
 * @internal
 */
function prepareShadowVariant(cache, source, create, rollback, context) {
  if (!cache.has(source)) {
    const variant = create();
    cache.set(source, variant);
    context.allocated?.add(variant);
    const release = () => {
      if (cache.get(source) !== variant) return;
      cache.delete(source);
      context.allocated?.delete(variant);
      variant.dispose();
    };
    rollback.push(release);
    scopedVariants.get(context)?.at(-1)?.push(release);
  }
  return cache.get(source);
}

/**
 * Collect this view's light and geometry membership before r160 projectObject.
 * OGRE associates the draw camera with every shadow texture. Select the XML
 * controllers in parent-first order while traversing, including attachment
 * suppression. A later PSSM slice changes the clipping volume only. Native
 * application LODs, layer-excluded and manually controlled levels keep their
 * published visibility. Never call an application LOD's update as a preview.
 *
 * The snapshot is private to one configuration. Restore every touched level
 * and attachment before validating projections or publishing renderer state.
 * @param {THREE.Object3D} root - Updated scene graph.
 * @param {THREE.Camera} camera - Draw view, independent of atlas dimensions.
 * @param {THREE.WebGLRenderer} renderer - Viewport provider for pixel LOD.
 * @returns {Set<THREE.Object3D>} Visible graph for this draw.
 * @throws {*} First selection or cleanup failure.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreTextureShadowRenderer.cpp#L478
 * @internal
 */
function shadowViewObjects(root, camera, renderer) {
  const visible = new Set(), restores = [];
  let failed = false, failure;
  try {
    withLODViewport(renderer, camera, () => root.traverseVisible(object => {
      if (object instanceof PixelLOD && object.autoUpdate === true && object.layers.test(camera.layers) &&
          (object.update === PixelLOD.prototype.update || object.update === DistanceLOD.prototype.update)) {
        restores.push(captureMeshLODState(object, true));
        object.update(camera);
      }
      visible.add(object);
    }));
  } catch (error) { failed = true; failure = error; }
  for (const restore of restores.reverse()) {
    if (failed) attemptResourceRestore(root, restore);
    else try { restore(); } catch (error) { failed = true; failure = error; }
  }
  if (failed) throw failure;
  return visible;
}

/**
 * Sample current renderable bounds visible to a default shadow camera and
 * active view. Camera layers filter both sets before sampling vertices, just as
 * r160 filters source draws for this view and its shadow pass. OGRE uses these
 * two camera-specific bounds during focus fitting.
 * The source eye is included in scene bounds, independently of the inverse-view
 * origin or raw reflected orientation carrier, matching its reader path.
 * @param {object} samples Per-view visible objects and lazy world bounds.
 * @param {THREE.Camera} view Active view camera with current matrices.
 * @param {THREE.Frustum} lightFrustum Default shadow-camera frustum.
 * @returns {{sceneBounds: THREE.Box3, receiverBounds: THREE.Box3}} Bounds.
 * @throws {OgreMaxError} If a renderable has nonfinite world bounds.
 * @internal
 */
function focusedBounds(samples, view, lightFrustum) {
  const viewFrustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  const receiverPlanes = hasOgreFarZero(view) ? viewFrustum.planes.filter((_, index) => index !== 4) : viewFrustum.planes;
  const sceneBounds = new THREE.Box3();
  const receiverBounds = new THREE.Box3();
  for (const object of samples.visible) {
    if (!object.geometry || !object.layers.test(view.layers) || object.userData.ogreShadowReceiverOverlay) continue;
    // A skinned mesh can be shared by every split and several lights.
    // Sample its live pose once, then test each frustum independently.
    const owner = object.parent?.userData.ogreBillboardLegacy ? object.parent : object;
    if (!samples.bounds.has(owner)) samples.bounds.set(owner, owner === object
      ? shadowRenderableBounds(object) : billboardLocalBounds(owner).box.applyMatrix4(owner.matrixWorld));
    const bounds = samples.bounds.get(owner);
    if (bounds.isEmpty()) continue;
    check([...bounds.min, ...bounds.max].every(Number.isFinite), 'Invalid focused shadow object bounds');
    if (lightFrustum.intersectsBox(bounds)) sceneBounds.union(bounds);
    if (samples.receivers.has(object) && intersectsShadowPlanes(bounds, receiverPlanes)) receiverBounds.union(bounds);
  }
  sceneBounds.expandByPoint(ogreCameraWorldPosition(view));
  return { sceneBounds, receiverBounds };
}

/**
 * Build a directional focused projection without changing the live light.
 * The temporary shadow camera supplies OGRE's default setup before fitting.
 * Bounds are taken from visible renderables intersecting the default shadow
 * camera and receiver view; unbounded objects cannot contribute to focusing.
 * Fitted projections use an owned orthographic preview/update controller so
 * native first-map allocation and reallocation cannot reset them to uniform.
 * A null focus result retains the validated default rather than a stale fit.
 * @param {THREE.DirectionalLight} light Imported light.
 * @param {THREE.Camera} view Active renderer camera.
 * @param {object} samples Per-view visible objects and lazy world bounds.
 * @param {number} offset Default shadow camera forward offset.
 * @param {number} unitsPerMeter XML-to-world conversion factor.
 * @param {number} farDistance XML shadow far distance in source units.
 * @param {number} size Planned shadow texture dimension.
 * @param {boolean} [lispsm=false] Apply OgreMax's default LiSPSM warp before fitting.
 * @param {object} [settings] Immutable source focus/optimal-distance policy.
 * @returns {function():void} Commit native default plus focused projection.
 * @throws {OgreMaxError} If the default camera or focus volume is invalid.
 * @internal
 */
function prepareFocusedDirectionalShadow(light, view, samples, offset, unitsPerMeter, farDistance, size, lispsm = false, settings) {
  const commitDefault = prepareDirectionalShadow(light, view, offset, unitsPerMeter, farDistance, size);
  const preview = Object.create(light);
  preview.matrixWorld = light.matrixWorld.clone();
  preview.matrix = light.matrix.clone();
  preview.target = Object.create(light.target);
  preview.target.matrixWorld = light.target.matrixWorld.clone();
  preview.target.matrix = light.target.matrix.clone();
  preview.shadow = light.shadow.clone();
  prepareDirectionalShadow(preview, view, offset, unitsPerMeter, farDistance, size)();
  preview.shadow.updateMatrices(preview);
  const { sceneBounds, receiverBounds } = focusedBounds(samples, view, preview.shadow.getFrustum());
  const direction = targetLightDirection(light).normalize();
  const { bodyB, bodyLVS } = focusedDirectionalBodies(view, sceneBounds, receiverBounds, direction,
    farDistance > 0 ? farDistance / unitsPerMeter : 0);
  const alignment = lispsm ? targetLightDirection(light) : undefined;
  const projection = focusedProjection(view, preview.shadow.camera.matrixWorldInverse,
    preview.shadow.camera.projectionMatrix, bodyB, bodyLVS,
    lispsm ? (space, nearest) => lispsmWarp(view, space, bodyB, nearest, alignment, true, settings) : undefined);
  let projected;
  if (projection) {
    const camera = preview.shadow.camera;
    camera.projectionMatrix.copy(projection);
    camera.projectionMatrixInverse.copy(projection).invert();
    projected = prepareProjectedShadow(light,
      projection.clone().multiply(camera.matrixWorldInverse), camera);
  }
  return () => {
    commitDefault();
    // Native allocation/reallocation resets projection before updateMatrices.
    // Reapply focus at that boundary, including the first shadow-map frame.
    projected?.();
  };
}

/**
 * Prepare the OgreMax uniform-focused spotlight camera before renderer writes.
 * Start from a detached spot camera, so reconfiguration after a focused frame
 * cannot retain its previous fit. Imported lights use source parent-derived
 * orientation and an owned projected controller; application-native lights
 * retain their original update hook and target-based orientation.
 * @param {THREE.SpotLight} light Shadow-casting spotlight.
 * @param {THREE.Camera} view Active view camera.
 * @param {object} samples Per-view visible objects and lazy world bounds.
 * @param {number} size Planned square shadow map size.
 * @param {boolean} [lispsm=false] Apply default LiSPSM warp before unit-cube fitting.
 * @param {number} [unitsPerMeter=1] Source attenuation units per output-world unit.
 * @param {object} [settings] Immutable source focus/optimal-distance policy.
 * @returns {function():void} Commit focused or default spot projection.
 * @throws {OgreMaxError} For invalid default projection or focus bounds.
 * @internal
 */
function prepareFocusedSpotShadow(light, view, samples, size, lispsm = false, unitsPerMeter = 1, settings) {
  const preview = spotShadowCamera(light, size, Object.hasOwn(light.userData, 'ogreLightDirection') ? view : undefined, unitsPerMeter);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(preview.projectionMatrix.clone().multiply(preview.matrixWorldInverse));
  const { sceneBounds } = focusedBounds(samples, view, frustum);
  const { bodyB, bodyLVS } = focusedSpotBodies(view, sceneBounds, frustum,
    light.getWorldPosition(new THREE.Vector3()), settings?.aggressiveFocus);
  const alignment = lispsm ? targetLightDirection(light) : undefined;
  const projection = focusedProjection(view, preview.matrixWorldInverse,
    preview.projectionMatrix, bodyB, bodyLVS,
    lispsm ? (space, nearest) => lispsmWarp(view, space, bodyB, nearest, alignment, true, settings) : undefined);
  if (projection) {
    preview.projectionMatrix.copy(projection);
    preview.projectionMatrixInverse.copy(projection).invert();
  }
  if (!Object.hasOwn(light.userData, 'ogreLightDirection')) return () => {
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.focus = Math.min(1.2, THREE.MathUtils.degToRad(175) / (2 * light.angle));
    light.shadow.updateMatrices(light);
    light.shadow.camera.projectionMatrix.copy(preview.projectionMatrix);
    light.shadow.camera.projectionMatrixInverse.copy(preview.projectionMatrixInverse);
  };
  return prepareProjectedShadow(light, preview.projectionMatrix.clone().multiply(preview.matrixWorldInverse), preview);
}

/**
 * Prepare source uniformfocused point shadows from the 120-degree default
 * camera. OGRE's positional B/LVS construction is shared with spotlights:
 * aggressively clip V by visible scene bounds, extend the convex hull toward
 * the point light and clip against scene/default-light frusta. The same focused
 * alignment/unit-cube transform then operates on the light-relative view.
 * Empty focus bodies retain the source default camera. Live controller,
 * viewport, material and map state remain unchanged until commit.
 * @param {THREE.PointLight} light Source point light.
 * @param {THREE.Camera} view Active camera with current view matrices.
 * @param {object} samples Per-view visible objects and lazy world bounds.
 * @param {number} offset Forward coverage fraction.
 * @param {number} unitsPerMeter Source units per world unit.
 * @param {number} farDistance Source XML coverage distance.
 * @param {boolean} [lispsm=false] Apply source default LiSPSM before cube fitting.
 * @param {object} [settings] Immutable source focus/optimal-distance policy.
 * @returns {function():void} Validated one-view controller with planned extents.
 * @throws {OgreMaxError} Invalid default projection, bounds or focus volume.
 * @internal
 */
function prepareFocusedPointShadow(light, view, samples, offset, unitsPerMeter, farDistance, lispsm = false, settings) {
  const preview = pointShadowCamera(light, view, offset, unitsPerMeter, farDistance);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(preview.projectionMatrix.clone().multiply(preview.matrixWorldInverse));
  const { sceneBounds } = focusedBounds(samples, view, frustum);
  const { bodyB, bodyLVS } = focusedSpotBodies(view, sceneBounds, frustum, light.getWorldPosition(new THREE.Vector3()), settings?.aggressiveFocus);
  const direction = lispsm ? pointShadowDirection(light) : undefined;
  const projection = focusedProjection(view, preview.matrixWorldInverse, preview.projectionMatrix, bodyB, bodyLVS,
    lispsm ? (space, nearest) => lispsmWarp(view, space, bodyB, nearest, direction, true, settings) : undefined);
  if (projection) {
    preview.projectionMatrix.copy(projection);
    preview.projectionMatrixInverse.copy(projection).invert();
  }
  return prepareProjectedShadow(light, preview.projectionMatrix.clone().multiply(preview.matrixWorldInverse), preview);
}

/**
 * Prepare every padded PSSM light projection before mutating the live shadow.
 * Detached light/shadow previews reuse the established source camera/bounds
 * consumers; detached viewing slices preserve the source camera family. The
 * reference constructor retains per-split adjustment factors 5,1,0 (extra splits
 * default zero), simple NOpt and its constructor alignment angle. XML aggressive
 * focus still controls positional B. The live viewer is never const-cast/mutated.
 * All projections are staged before atlas/controller publication. Native atlas
 * allocation and viewport updates subsequently draw every split's caster frustum.
 * @param {THREE.Light} light Selected directional, spot or point light.
 * @param {THREE.Camera} view Active renderer/source camera.
 * @param {object} samples Per-view visible objects and lazy world bounds.
 * @param {object} settings Immutable XML PSSM split/focus policy.
 * @param {number} offset Source directional/point forward fraction.
 * @param {number} unitsPerMeter Source unit conversion.
 * @param {number} farDistance Source coverage distance, independent of split far.
 * @param {number} size Planned per-split shadow texture size.
 * @param {number} granted Number of leading splits granted by the current view.
 * The complete XML split policy still controls all boundaries and padding.
 * @returns {function():void} Commit with planned native atlas frameExtents.
 * @throws {OgreMaxError} Invalid intervals, default/focused bounds or projections.
 * @internal
 */
function preparePSSMShadow(light, view, samples, settings, offset, unitsPerMeter, farDistance, size, granted) {
  const cameras = [], intervals = [];
  for (let index = 0; index < granted; index++) {
    const slice = pssmViewSlice(view, settings, index, unitsPerMeter);
    const preview = Object.create(light);
    preview.matrixWorld = light.matrixWorld.clone(); preview.matrix = light.matrix.clone();
    preview.shadow = light.shadow.clone();
    const policy = { aggressiveFocus: settings.aggressiveFocus, simpleOptimalAdjust: true,
      optimalAdjustFactor: index === 0 ? 5 : index === 1 ? 1 : 0,
      lightDirectionThreshold: Math.fround(0.451) };
    if (light.isDirectionalLight) prepareFocusedDirectionalShadow(preview, slice.camera, samples, offset, unitsPerMeter, farDistance, size, true, policy)();
    else if (light.isSpotLight) prepareFocusedSpotShadow(preview, slice.camera, samples, size, true, unitsPerMeter, policy)();
    else prepareFocusedPointShadow(preview, slice.camera, samples, offset, unitsPerMeter, farDistance, true, policy)();
    preview.shadow.updateMatrices(preview);
    cameras.push(cloneViewCamera(preview.shadow.camera)); intervals.push({ near: slice.near, far: slice.far });
  }
  const frames = prepareShadowCascadeFrames(cameras, intervals, settings.splitCount);
  return prepareProjectedShadow(light, frames.projections[0], frames.cameras[0], frames);
}

/**
 * Resolve a renderable's material before the owned modulative shadow layer.
 * Read-only: application replacements and in-place array edits are respected.
 * Other scene-wide material transforms use this view to prepare their changes
 * before shadow variants are released, preserving validation atomicity.
 * @param {THREE.Object3D} object Renderable with an optional material property.
 * @returns {THREE.Material|THREE.Material[]|undefined} Effective source material.
 * @internal
 */
export function shadowMaterialSource(object) {
  const previous = materialOverrides.get(object);
  let source = previous && previous.applied === object.material ? previous.source : object.material;
  if (previous?.applied === object.material && Array.isArray(object.material)) {
    const current = object.material;
    if (current.length !== previous.snapshot.length || current.some((material, index) => material !== previous.snapshot[index])) {
      source = current.map(material => {
        const originalIndex = previous.snapshot.indexOf(material);
        return originalIndex < 0 ? material : previous.source[originalIndex];
      });
    }
  }
  return source;
}

/**
 * Check that every primitive slot of a multi-material receiver has exactly one
 * valid material group, as required by Three.js. The original group ordering
 * is left untouched for rendering.
 * @param {THREE.BufferGeometry} geometry Source geometry.
 * @param {THREE.Material[]} materials Source material slots.
 * @returns {boolean} Whether groups partition the index or vertex stream.
 * @internal
 */
function validReceiverGroups(geometry, materials) {
  const length = geometry.index?.count ?? geometry.getAttribute('position')?.count;
  if (!Number.isSafeInteger(length) || length < 1) return false;
  const groups = geometry.groups.slice().sort((a, b) => a.start - b.start);
  if (groups.length === 0) return false;
  let end = 0;
  for (const group of groups) {
    if (!Number.isSafeInteger(group.start) || group.start !== end ||
      !Number.isSafeInteger(group.count) || group.count < 1 ||
      !Number.isSafeInteger(group.materialIndex) || group.materialIndex < 0 ||
      group.materialIndex >= materials.length) return false;
    end += group.count;
    if (end > length) return false;
  }
  return end === length;
}

/**
 * Remove owned modulative material overrides without disabling scene shadows.
 * The next configure/render rebuilds them over the graph's current materials.
 * Variants remain owned by the existing shadow configuration/resource context;
 * this function neither disposes materials nor changes lighting or receiver flags.
 * @param {THREE.Object3D} root Graph whose shadow material layer is released.
 * @returns {void}
 * @internal
 */
export function releaseShadowMaterials(root) {
  root.traverse(object => {
    if (materialOverrides.has(object)) {
      object.material = shadowMaterialSource(object);
      materialOverrides.delete(object);
    }
  });
}

/**
 * Install renderer configuration for native texture shadows. Integrated modes
 * supply shadow maps but leave receiver shading to the original Three.js
 * material, as OGRE leaves it to the original material's shader. A named
 * receiver pass has no effect in an integrated mode. A non-integrated additive
 * or modulative mode may install an adapted receiver overlay.
 * Stencil techniques use their separate scene renderer.
 * Non-integrated automatic receipt applies only to source solid-collection
 * techniques. RGB blend factors and first-pass depth/colour state select that
 * collection, not diffuse alpha alone. Loader-created multipasses follow their
 * first source pass even after batch reparenting; native material arrays have
 * independent slot policies. Integrated modes retain shader-owned receipt.
 * Fully excluded objects temporarily disable owned receiveShadow; mixed arrays
 * use owned per-slot shader variants without changing borrowed flags/materials.
 * Disable/reconfiguration restores those overrides. Custom independent GPU
 * shadow programs and general queue/transparent-caster ordering are not translated.
 * Texture views preview automatic XML mesh and region LODs from the active
 * camera before selecting lights and fitting projections. This includes manual
 * mesh resources and their bone attachments. Explicitly disabled or custom LOD
 * updates keep the current selection. Each light and PSSM split tests the same
 * per-view deformed bounds against its own frustum. An adapted receiver uses
 * the original receiveShadow flag even while a separate overlay owns its draw.
 * Call root.userData.configureOgreShadows(renderer, camera) after loading; renderer state
 * is application-owned and cannot be configured until a renderer is supplied.
 * Native grouped cutouts select each active slot after onBeforeShadow.
 * A non-configurable read-only callback prevents this binding and raises
 * E_RUNTIME. Scoped RTT draws use the buffer hook. Unload restores owned
 * material slots, overlays, shadow flags and callbacks. Calls retained after
 * unloading a published graph reject with E_RUNTIME.
 * The outer useDepthTexture flag selects scalar depth or luminance when a
 * shadowTextures child is present. The renderer publishes selected maps after
 * native caster drawing. Standard receivers use the published representation
 * and other shader programs can retrieve it with getOgreShadowTexture.
 * The source render system selects binary16 or binary32 for depth maps.
 * Compatible WebGL1 devices use RGBA16F or RGBA32F in conversion mode.
 * Native-only mode requires matching WebGL2 R16F or R32F. Scalar and
 * packed RGBA8 depth receivers use per-texel projected depth on WebGL2
 * and on highp WebGL1 contexts with OES_standard_derivatives. Active atlases
 * must fit texture, depth renderbuffer and independent viewport axis limits.
 * selfShadow=false excludes shadow casters from receiving texture shadows,
 * as in OGRE. A successful configuration enables a scene pre-render hook that
 * refreshes the budget for every subsequent view, including moved cameras.
 * With sourceRenderSystem.shadowTextureCountPerLightType, the global count
 * budgets individual tiles. Partial PSSM allocations retain the original split
 * boundaries. Only selected lights need atlas capacity in this mode. Omission
 * retains one complete atlas per selected light and legacy capacity checks.
 * Pass the active camera as the second configuration argument when positional
 * lights compete for the initial texture budget or selected point lights use
 * a projected camera. Non-Scene roots must still
 * be configured explicitly because Three.js does not call their scene hook.
 * Named XML lights enter the stable distance sort in UTF-8 name order.
 * The ogre1.8 position mode also selects that engine's directional tie rule.
 * With a camera, lights must match its layers, and point/spot source attenuation
 * spheres must intersect its frustum. Directional and unlimited native lights
 * are always spatially eligible. A zero XML radius tests only the light origin.
 * Explicit colourShadow follows OgreMax LoadColor: omitted RGB channels are
 * zero; omitting the element keeps the black shadow default.
 * Repeated shadowTextures blocks retain numeric attributes but replace custom
 * caster/receiver material names, including an omitted name clearing the old
 * one. Repeated colours and camera setups replace their predecessors.
 * The recovered later reader reads planeX/planeY/planeZ/planeD on the setup
 * child. An explicit child definition wins as a whole; omitted components use
 * the source up axis and zero D, not coefficients inherited from an outer plane.
 * The documented older outer-shadows compatibility form remains when the child
 * supplies no coefficient. All fields validate even for uniform setups.
 * Planeoptimal supports directional/spot world homographies
 * and requires the active view. Point lights use a square projected map with
 * owned receiver/distance-caster variants; unmarked external point lights retain
 * native cube sampling. Atlas limits use planned extents, including restoration
 * to the larger native cube. Materials are prepared before renderer/camera
 * mutation, and newly allocated variants roll back on preparation failure.
 * Uniform point setup uses a 120-degree source perspective aimed ahead of the
 * active view by farDistance * offset (or 300 * near * offset). Its near clip
 * follows the view and far clip follows attenuation range, not XML coverage.
 * Zero range uses OGRE's infinite depth adjustment; zero OGRE lighting range
 * itself remains non-illuminating. Destination setup changes restore owned
 * camera parameters while preserving application edits.
 * Uniformfocused point setup clips the positional B/LVS bodies against the
 * source 120-degree camera and visible scene bounds, then applies the same
 * oriented unit-cube fit as spotlights. Empty bodies keep the default source
 * camera. Changed geometry/view bounds refit before rendering; invalid bounds
 * fail during preparation without replacing owned camera/material state.
 * Explicit lispsm or an omitted setup-child type applies the recovered reader's
 * LiSPSM policy before focused fitting. Explicit empty type instead means uniform.
 * Aggressive focus is configurable for point/spot bodies, not directional ones.
 * Simple NOpt has factor zero in the 2010 reader (unwarped focus); complex mode
 * uses the geometric plane/endpoints calculation with configurable factor and
 * camera/light direction threshold. Every setup validates on CPU, including
 * replaced blocks and inactive fields; the final immutable policy controls frames.
 * XML alignment uses the raw final normal rotated by parent orientation;
 * it does not substitute the shadow camera's view-oriented aim or normalize
 * source magnitude. A nonunit normal can raise the tweak beyond 21. Native
 * directional/spot lights without source metadata retain target-driven unit
 * alignment directions. This is independent of shadow-camera aiming/bounds.
 * XML spot uniform/focused/LiSPSM pose now also follows source parent direction,
 * using detached preparation and an owned projected hook; native application
 * spots retain target-based hooks. XML near follows the active view's world
 * forward scale; far follows converted source range, including OGRE infinite
 * depth for range zero. Native spots without a source view retain r160 clips.
 * Complex adjustment defaults to 0.1 and alignment threshold to 0.45102624
 * source radians. Infinite simple NOpt uses unwarped focusing, not nonfinite
 * matrices. Complex mode depends on its actual finite clipped body, not view far.
 * Default plane normal follows the source up axis; coordinate conversion also
 * rotates and rescales explicit plane coefficients. Small forward footprints
 * retain the previous projection, following the source's early return. Setup
 * switches restore owned native hooks and projections, not application overrides.
 * Sibling OgreMax shadows blocks are read independently in XML order. Their
 * final block selects the technique and resets texture defaults, while a
 * positive shadow far distance set by an earlier active block persists.
 * A named custom receiver may supply a ShadowMaterial or transparent ShaderMaterial via
 * the material adapter. Its shader owns shadow sampling and compositing; an
 * explicit modulative receiver bypasses the automatic tint/fade wrapper.
 * Converted lighting-off passes retain unlit colour under automatic modulation.
 * The view-scaled fade interval must have a finite positive Float32 width.
 * Additional technique passes inherit caster exclusion and share the primary
 * drawable's custom receiver overlay.
 * Solid meshes, lines and points can use a transparent second pass sampling
 * native shadow maps, including grouped slots and depth-writing blended passes.
 * PointsMaterial retains size, perspective attenuation and sprite UV selection.
 * Built-in surface passes on points default to one pixel. Missing normals
 * disable normal bias for line and point receivers. Native dashed lines
 * require a lineDistance attribute, as in Three.js.
 * Each material slot keeps its own side and visibility; transparent-collection
 * slots use owned invisible placeholders, not a projected overlay. Morph weights, skinning
 * skeletons and instance matrices are shared; unsupported receiver geometries and
 * unsupported techniques remain explicit errors instead of metadata-only support.
 * Cloneable ownership metadata lets a copied receiver added to this scene
 * recover and release its inherited overlay on the next configuration.
 * @param {Element|Element[]|undefined} node - One shadow definition or ordered blocks.
 * @param {THREE.Scene} root - Loaded scene; lights are discovered at call time.
 * @param {object} context - Strict diagnostics and unsupported-element reporting.
 * @param {number} [unitsPerMeter=1] Active source-to-output unit conversion.
 * @param {number} [inheritedFarDistance=0] Internally retained positive OGRE
 * scene-manager shadow far distance while folding sibling blocks.
 * @param {boolean} [prevalidated=false] - Environment field/scalar preflight already ran.
 * @returns {void}
 * @throws {OgreMaxError} For unsupported techniques or invalid map size.
 */
export function shadows(node, root, context, unitsPerMeter = 1, inheritedFarDistance = 0, prevalidated = false) {
  shadowContexts.set(root, context);
  if (Array.isArray(node)) {
    const restoreRenderer = captureSceneRenderer(root);
    const hadConfiguration = Object.hasOwn(root.userData, 'configureOgreShadows');
    const previous = root.userData.configureOgreShadows;
    let retained = 0;
    try {
      for (const block of node) {
        shadows(block, root, context, unitsPerMeter, retained, prevalidated);
        if (shadowTechnique(block) !== 'none') {
          retained = number(block, 'farDistance', 0) || retained;
        }
      }
    } catch (error) {
      restoreRenderer();
      if (hadConfiguration) root.userData.configureOgreShadows = previous;
      else delete root.userData.configureOgreShadows;
      throw error;
    }
    return;
  }
  if (!node) return;
  if (!prevalidated) validateEnvironmentXML(node, context);
  const { technique, size: requestedSize, count, offset, fadeStart, fadeEnd, casterName, receiverName,
    farDistance: specifiedFarDistance } = shadowTextureDescription(node);
  const size = technique.startsWith('texture')
    ? sourceShadowSize(requestedSize, context.configuration?.sourceRenderSystem) : requestedSize;
  let settings = shadowCameraDescription();
  for (const setup of children(node, 'shadowCameraSetup')) {
    settings = shadowCameraDescription(setup, context);
  }
  const setupType = settings.type;
  for (const field of ['planeX', 'planeY', 'planeZ', 'planeD']) if (node.hasAttribute(field)) number(node, field);
  const conversion = root.children.find(child => Object.hasOwn(child.userData, 'ogreUnitScale'));
  const planeUp = root.up.clone();
  if (conversion) planeUp.applyQuaternion(conversion.quaternion.clone().conjugate());
  // The later reader reads the child plane. Preserve the documented older
  // outer-plane compatibility form only when the child supplies no coefficient.
  const hasChildPlane = Object.keys(settings.plane).length > 0;
  const planeValue = (field, fallback) => hasChildPlane ? settings.plane[field] ?? fallback : number(node, field, fallback);
  const optimalPlane = new THREE.Plane(new THREE.Vector3(planeValue('planeX', planeUp.x), planeValue('planeY', planeUp.y), planeValue('planeZ', planeUp.z)), planeValue('planeD', 0));
  if (setupType === 'planeoptimal') checkedPlane(optimalPlane, 'Invalid optimal shadow plane normal or distance');
  const selfShadow = bool(node, 'selfShadow', true, context);
  const storageMode = shadowStorageMode(node, context);
  const quotas = context.sceneDialect === 'dotscene' ? undefined : context.configuration?.sourceRenderSystem?.shadowTextureCountPerLightType;
  const depthBits = context.configuration?.sourceRenderSystem?.shadowDepthBits ?? 16;
  const formatPolicy = context.renderTextureFormatPolicy ?? 'convert';
  const casterMaterial = casterName ? context.material(casterName) : undefined;
  const receiverMaterial = receiverName ? context.material(receiverName) : undefined;
  // An explicit non-integrated receiver program owns its pass; only the
  // automatic modulative path needs the built-in material wrapper and fade.
  const modulative = technique === 'texturemodulative' && !receiverMaterial;
  const automaticReceipt = ['textureadditive', 'texturemodulative'].includes(technique);
  const distanceMaterial = casterMaterial?.userData?.ogreDistanceMaterial;
  if (casterMaterial) check(casterMaterial.isMeshDepthMaterial && (distanceMaterial === undefined || distanceMaterial.isMeshDistanceMaterial), 'Shadow caster adapter must provide MeshDepthMaterial and optional MeshDistanceMaterial', 'E_ADAPTER');
  if (receiverMaterial) check(receiverMaterial.isShadowMaterial || (receiverMaterial.isShaderMaterial && receiverMaterial.transparent),
    'Shadow receiver adapter must provide ShadowMaterial or transparent ShaderMaterial', 'E_ADAPTER');
  let tint = new THREE.Color(0);
  for (const source of children(node, 'colourShadow')) tint = color(source, 0);
  const uniforms = { ogreShadowColour: { value: tint }, ogreShadowFade: { value: new THREE.Vector2() } };
  const variants = new WeakMap();
  const nonReceiverVariants = new WeakMap();
  const invisibleReceiverVariants = new WeakMap();
  const receiverVariants = new WeakMap(), lineReceivers = new WeakMap(), pointReceivers = new WeakMap();
  const pointReceiverVariants = new WeakMap();
  const pointVariants = new WeakMap();
  const pointCasters = new WeakMap(), cutoutDepth = new WeakMap(), cutoutPoint = new WeakMap();
  // A shared material may be drawn by skeletons of different texture widths.
  // Cache by both draw and source so replacement caster libraries stay live.
  const skinVariants = new WeakMap();
  const cascadeVariants = new WeakMap();
  const storageVariants = new WeakMap(), normalVariants = new WeakMap(), noNormalVariants = new WeakMap();
  let defaultPointDistance;
  const farDistance = specifiedFarDistance || inheritedFarDistance;
  for (const source of [node, ...children(node, 'shadowTextures')]) {
    const allowed = source === node
      ? ['technique', 'selfShadow', 'useDepthTexture', 'farDistance', 'planeX', 'planeY', 'planeZ', 'planeD']
      : ['size', 'count', 'offset', 'fadeStart', 'fadeEnd', 'shadowCasterMaterial', 'shadowReceiverMaterial'];
    for (const attribute of Array.from(source.attributes)) {
      check(allowed.includes(attribute.name), `Shadow attribute not yet implemented: ${attribute.name}`, 'E_UNSUPPORTED');
    }
  }
  if (technique.startsWith('stencil')) {
    installStencilScene(root, { technique, colour: tint, farDistance: farDistance / unitsPerMeter, units: unitsPerMeter,
      ogreMax: context.sceneDialect !== 'dotscene', factories: context.stencilFactories });
    return;
  }
  registerSceneRenderer(root, undefined);
  /**
   * Apply the selected shadow technique to the active graph/view.
   * @param {THREE.WebGLRenderer} renderer - Destination renderer.
   * @param {THREE.Camera} [camera] - Active viewport camera.
   * @param {object} [viewport] - Temporary publications and uniform restoration for an XML target view.
   * @returns {void}
   * @throws {OgreMaxError} For unavailable formats, incompatible materials or invalid projections.
   */
  const configure = (renderer, camera, viewport) => {
    assertResourceAlive(root);
    check(renderer.shadowMap && renderer.capabilities, 'Expected a WebGL renderer');
    trackRenderDevice(context, renderer);
    if (!quotas) check(size <= renderer.capabilities.maxTextureSize, 'Shadow texture exceeds device limit', 'E_RANGE');
    const textureTechnique = technique.startsWith('texture'), lights = [];
    root.traverse(object => {
      if (object.isLight && object.shadow) {
        lights.push(object);
      }
    });
    if (camera) check(camera.isCamera, 'Expected a shadow selection camera');
    root.updateWorldMatrix(true, true);
    if (camera) camera.updateWorldMatrix(true, false);
    const preview = camera && textureTechnique && count > 0 && lights.length > 0;
    const visible = preview ? shadowViewObjects(root, camera, renderer) : new Set();
    if (!preview) root.traverseVisible(object => visible.add(object));
    const samples = { visible, bounds: new Map(), receivers: new Set() };
    const candidates = lights.filter(light => visible.has(light) && (!camera || light.layers.test(camera.layers))
      && !light.userData.ogreLightContributions?.ambient
      && (!light.isSpotLight || light.angle > 0) && (casterOverrides.get(light) ?? light.castShadow));
    if (textureTechnique && count > 0 && candidates.length > count && candidates.some(light => !light.isDirectionalLight)) {
      check(camera?.isCamera, 'Shadow texture budget requires the active camera');
    }
    const eye = camera ? ogreCameraWorldPosition(camera) : new THREE.Vector3();
    const frustum = camera ? new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)) : null;
    const planes = frustum && hasOgreFarZero(camera) ? frustum.planes.filter((_, index) => index !== 4) : frustum?.planes;
    const eligible = [];
    if (textureTechnique && count > 0) orderSceneLights(candidates);
    if (textureTechnique && count > 0) for (const light of candidates) {
      if (light.isDirectionalLight) { eligible.push({ light, distance: shadowDistanceKey(light, eye, null, unitsPerMeter) }); continue; }
      const range = lightSelectionRange(light, unitsPerMeter);
      const position = light.getWorldPosition(new THREE.Vector3());
      check(position.toArray().every(value => Number.isFinite(Math.fround(value))), 'Invalid positional shadow light origin', 'E_RANGE');
      if (range === Infinity || !planes?.some(plane => plane.distanceToPoint(position) < -range)) {
        eligible.push({ light, distance: shadowDistanceKey(light, eye, position, unitsPerMeter) });
      }
    }
    eligible.sort((a, b) => a.distance - b.distance);
    const { tiles, capacity } = allocateShadowTiles(eligible, count, setupType === 'pssm' ? settings.splitCount : 1,
      technique.endsWith('integrated'), quotas);
    const selected = new Set(tiles.keys());
    const textureShadows = textureTechnique && selected.size > 0;
    const storage = textureShadows ? resolveShadowStorage(renderer, storageMode, formatPolicy, depthBits) : undefined;
    const sampleStorage = storage || (textureShadows && renderer.isWebGLRenderer && supportsShadowSlope(renderer));
    if (casterMaterial && !distanceMaterial) check(!Array.from(selected).some(light => light.isPointLight), 'Point shadow caster adapter requires MeshDistanceMaterial', 'E_ADAPTER');
    if ((!quotas || textureShadows) && (setupType === 'uniformfocused' || setupType === 'lispsm' || setupType === 'pssm')) {
      check(camera?.isCamera, 'Focused shadows require the active camera');
    }
    const cascaded = setupType === 'pssm' && technique !== 'none' && selected.size > 0;
    // r160 binds the complete shadow atlas with a depth renderbuffer.
    // Publication also draws over the full atlas, including unused grid cells.
    const limits = textureShadows ? rasterLimits(renderer.getContext?.()) : null;
    const validateAtlas = (columns, rows, label, active = true) => {
      const width = size * columns, height = size * rows;
      check(Math.max(width, height) <= renderer.capabilities.maxTextureSize, label + ' atlas exceeds device limit', 'E_RANGE');
      if (limits && active) {
        check(width <= limits.buffer && height <= limits.buffer, label + ' atlas exceeds renderbuffer limit', 'E_RANGE');
        check(width <= limits.width && height <= limits.height, label + ' atlas exceeds viewport limit', 'E_RANGE');
      }
    };
    if (cascaded) {
      const columns = Math.ceil(Math.sqrt(capacity)), rows = Math.ceil(capacity / columns);
      validateAtlas(columns, rows, 'PSSM');
      const uniforms = renderer.capabilities.maxFragmentUniforms;
      if (uniforms !== undefined) check((capacity * 5 + 2) * selected.size < uniforms,
        'PSSM sampler arrays exceed fragment uniform capacity', 'E_RANGE');
    }
    if (setupType === 'planeoptimal' && technique !== 'none' && (!quotas || textureShadows)) {
      check(camera?.isCamera, 'Plane-optimal shadows require the active camera');
    }
    const projectedPoint = technique !== 'none' && Array.from(selected).some(light => light.isPointLight);
    if (projectedPoint) check(camera?.isCamera, 'Projected point shadows require the active camera', 'E_FORMAT');
    let fade;
    if (modulative) {
      check(camera?.isCamera, 'Modulative shadows require the active camera');
      const end = (farDistance > 0 ? farDistance / unitsPerMeter : camera.near * ogreCameraClipScale(camera) * 300) * (1 + offset);
      fade = [end * fadeStart, end * fadeEnd];
      // Distinct XML doubles can become equal in a vec2 uniform. Validate
      // the actual shader subtraction before committing renderer state.
      const [start32, end32] = fade.map(Math.fround);
      check(end > 0 && end32 > start32 && Number.isFinite(Math.fround(end32 - start32)),
        'Invalid modulative shadow fade distance');
    }
    const materials = [];
    root.traverse(object => {
      if (!object.material || object.userData.ogreShadowReceiverOverlay) return;
      const source = shadowMaterialSource(object);
      const list = Array.isArray(source) ? source : [source];
      // Object3D.clone copies userData and the overlay child, but not WeakMap
      // ownership. Recover that clone before selecting or clearing the pass.
      const previousReceiver = receiverMaterialOverrides.get(object) ??
        (Object.hasOwn(object.userData, 'ogreShadowReceiverSourceReceive')
          ? { sourceReceive: object.userData.ogreShadowReceiverSourceReceive,
            overlay: object.children.find(child => child.userData.ogreShadowReceiverOverlay) }
          : undefined);
      const receives = receiverOverrides.get(object) ?? (previousReceiver && object.receiveShadow === false ? previousReceiver.sourceReceive : object.receiveShadow);
      // An adapted receiver overlay owns the draw and temporarily clears
      // receiveShadow on its source. Fit from the recovered flag on every
      // frame, including after a scheme change or a clone of the graph.
      if (receives) samples.receivers.add(object);
      // All passes of one source technique follow its first pass collection.
      // Native material arrays represent distinct slot techniques instead.
      const parentSource = object.userData.ogrePass && object.parent ? shadowMaterialSource(object.parent) : undefined;
      if (automaticReceipt) check(list.every(material => material?.isMaterial), 'Shadow receiver contains an invalid material slot', 'E_UNSUPPORTED');
      // OGRE validates the receiver once per renderable. Secondary draws
      // share the primary caster policy and never own another custom overlay.
      // An absent layer of a grouped technique has no receiver at that slot.
      const secondary = Boolean(parentSource);
      const eligible = list.map((material, index) => {
        if (!automaticReceipt) return true;
        if (secondary && (receiverMaterial || !material.visible)) return false;
        const primary = Array.isArray(parentSource) ? parentSource[index] : parentSource;
        return !transparentShadowQueue(primary ?? material);
      });
      const eligibleReceipt = receives && eligible.some(Boolean);
      if (modulative && eligibleReceipt) {
        for (const [index, material] of list.entries()) if (eligible[index]) validateModulativeReceiver(material);
      }
      if (receiverMaterial && eligibleReceipt && (selfShadow || !object.castShadow) && list.some((material, index) => eligible[index] && material?.visible)) {
        check((object.isMesh || object.isLine || object.isPoints) && !object.isBatchedMesh && object.geometry?.isBufferGeometry &&
          list.every(material => material?.isMaterial) &&
          (!Array.isArray(source) || validReceiverGroups(object.geometry, list)) &&
          (!object.isSkinnedMesh || (Array.isArray(object.skeleton?.bones) && object.bindMatrix?.isMatrix4)) &&
          (!object.isInstancedMesh || (Number.isSafeInteger(object.count) && object.count >= 0 && object.instanceMatrix?.isInstancedBufferAttribute)),
        'Custom receiver pass requires a solid mesh, line or point draw with valid deformation state', 'E_UNSUPPORTED');
      }
      const previousCaster = casterMaterialOverrides.get(object);
      const originalDepth = previousCaster && object.customDepthMaterial === previousCaster.appliedDepth ? previousCaster.sourceDepth : object.customDepthMaterial;
      const originalDistance = previousCaster && object.customDistanceMaterial === previousCaster.appliedDistance ? previousCaster.sourceDistance : object.customDistanceMaterial;
      const pointSource = distanceMaterial ?? originalDistance;
      if (projectedPoint && object.castShadow) check(pointSource === undefined || pointSource?.isMeshDistanceMaterial,
        'Projected point caster requires MeshDistanceMaterial', 'E_ADAPTER');
      materials.push({ object, source, list, receives: eligibleReceipt, eligible, previousReceiver, originalDepth, originalDistance, pointSource });
    });
    const projections = [];
    const worldPlane = setupType === 'planeoptimal' && textureShadows ? scenePlane(optimalPlane, conversion ?? root) : null;
    for (const object of lights) {
      if (quotas && !selected.has(object)) {
        projections.push(() => restorePlaneOptimalShadow(object));
        continue;
      }
      if (cascaded && selected.has(object)) {
        projections.push(preparePSSMShadow(object, camera, samples, settings, offset, unitsPerMeter, farDistance, size, tiles.get(object)));
        continue;
      }
      if (technique !== 'none' && selected.has(object) && (setupType === 'planeoptimal' || object.isPointLight)) {
        const commit = setupType === 'planeoptimal' ? preparePlaneOptimalShadow(object, camera, worldPlane)
          : setupType === 'uniformfocused' || setupType === 'lispsm' ? prepareFocusedPointShadow(object, camera, samples, offset, unitsPerMeter, farDistance, setupType === 'lispsm', settings)
            : preparePointShadow(object, camera, offset, unitsPerMeter, farDistance);
        validateAtlas(commit.frameExtents.x, commit.frameExtents.y, 'Shadow');
        projections.push(commit);
        continue;
      }
      const extent = planeOptimalNativeFrameExtents(object);
      validateAtlas(extent.x, extent.y, 'Shadow', selected.has(object));
      projections.push(() => restorePlaneOptimalShadow(object));
      if (camera && object.isDirectionalLight) projections.push(setupType === 'uniformfocused' || setupType === 'lispsm'
        ? prepareFocusedDirectionalShadow(object, camera, samples, offset, unitsPerMeter, farDistance, size, setupType === 'lispsm', settings)
        : prepareDirectionalShadow(object, camera, offset, unitsPerMeter, farDistance, size));
      if (camera && object.isSpotLight && object.angle > 0 && (setupType === 'uniformfocused' || setupType === 'lispsm')) {
        projections.push(prepareFocusedSpotShadow(object, camera, samples, size, setupType === 'lispsm', unitsPerMeter, settings));
      } else if (object.isSpotLight && technique !== 'none' && selected.has(object) && Object.hasOwn(object.userData, 'ogreLightDirection')) {
        projections.push(prepareSpotShadow(object, size, camera, unitsPerMeter));
      }
    }
    const rollback = [];
    try {
      for (const entry of materials) {
        const { object, list, receives, eligible, pointSource } = entry;
        const primitiveBias = selected => {
          if (!object.isLine && !object.isPoints) return selected;
          const missing = !object.geometry.hasAttribute('normal');
          return prepareShadowVariant(missing ? noNormalVariants : normalVariants, selected,
            () => finitePrimitiveBias(cloneMaterial(selected), missing), rollback, context);
        };
        const primitive = object.isLine || object.isPoints;
        const prepareReceiver = projectedPoint || cascaded || sampleStorage || (primitive && textureShadows)
          || (automaticReceipt && eligible.some(value => !value));
        if ((modulative || (!receiverMaterial && prepareReceiver)) && receives) {
          entry.configured = list.map((material, index) => {
            if (!eligible[index]) return prepareShadowVariant(nonReceiverVariants, material, () => nonReceivingShadowMaterial(material), rollback, context);
            const base = modulative ? prepareShadowVariant(variants, material, () => modulativeShadowMaterial(material, uniforms), rollback, context) : material;
            const receiver = projectedPoint && !receiverMaterial ? prepareShadowVariant(pointVariants, base, () => projectedPointReceiverMaterial(base), rollback, context) : base;
            const cascade = cascaded ? prepareShadowVariant(cascadeVariants, receiver, () => cascadeReceiverMaterial(receiver, quotas ? 1 : settings.splitCount), rollback, context) : receiver;
            const selected = sampleStorage ? prepareShadowVariant(storageVariants, cascade, () => storageReceiverMaterial(cascade), rollback, context) : cascade;
            const result = primitiveBias(selected);
            if (object.isLine && result !== material) result.linewidth = material.linewidth ?? 1;
            return result;
          });
        }
        const skin = renderer.capabilities.isWebGL2 === false && object.isSkinnedMesh && object.skeleton;
        const skinVariant = (key, create) => {
          if (!skinVariants.has(object)) skinVariants.set(object, new WeakMap());
          return prepareShadowVariant(skinVariants.get(object), key, () => {
            const material = create();
            try { return installSkinTexture(object, material); }
            catch (error) {
              try { material.dispose(); } catch { /* Preserve program setup failure. */ }
              throw error;
            }
          }, rollback, context);
        };
        // Native r160 depth and distance programs omit point size and sprite UVs.
        // Reuse the slot-aware caster for point rasterization even without cutouts.
        const cutout = textureTechnique && object.castShadow && (object.isPoints ||
          list.some(slot => hasAlphaRejection(slot) || (object.isLine && slot.isLineDashedMaterial)));
        if (cutout && !casterMaterial && !entry.originalDepth) {
          const create = () => alphaCaster(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), object);
          entry.cutout = skin ? skinVariant(cutoutDepth, create)
            : prepareShadowVariant(cutoutDepth, object, create, rollback, context);
        } else if (skin && textureShadows && object.castShadow) {
          const base = casterMaterial ?? entry.originalDepth;
          entry.skinDepth = skinVariant(base ?? object, () => base ? cloneMaterial(base)
            : new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
        }
        if (projectedPoint && object.castShadow) {
          if (!pointSource && !defaultPointDistance) {
            defaultPointDistance = new THREE.MeshDistanceMaterial();
            const created = defaultPointDistance;
            context.allocated?.add(created);
            rollback.push(() => { defaultPointDistance = undefined; context.allocated?.delete(created); created.dispose(); });
          }
          const base = pointSource ?? defaultPointDistance;
          const alpha = cutout && !pointSource;
          const create = () => alpha ? alphaCaster(projectedPointCasterMaterial(base), object) : projectedPointCasterMaterial(base);
          entry.pointDistance = skin ? skinVariant(alpha ? cutoutPoint : base, create)
            : prepareShadowVariant(alpha ? cutoutPoint : pointCasters, alpha ? object : base, create, rollback, context);
        }
        entry.groupedCaster = (Array.isArray(entry.source) || list.some(hasVolumeLayer)) && Boolean(entry.cutout || (cutout && !pointSource && entry.pointDistance));
        if (receiverMaterial && receives && (selfShadow || !object.castShadow) && list.some((material, index) => eligible[index] && material?.visible)) {
          let cache = projectedPoint ? pointReceiverVariants : receiverVariants;
          if (object.isLine || object.isPoints) {
            const family = object.isLine ? lineReceivers : pointReceivers;
            if (!family.has(cache)) family.set(cache, new WeakMap());
            cache = family.get(cache);
          }
          entry.overlayVariants = list.map((material, index) => {
            if (!eligible[index]) return prepareShadowVariant(invisibleReceiverVariants, receiverMaterial, () => new THREE.MeshBasicMaterial({ visible: false }), rollback, context);
            const receiver = prepareShadowVariant(cache, material, () => receiverRaster(
              projectedPoint ? projectedPointReceiverMaterial(receiverMaterial) : cloneMaterial(receiverMaterial), material, object), rollback, context);
            const cascade = cascaded ? prepareShadowVariant(cascadeVariants, receiver, () => cascadeReceiverMaterial(receiver, quotas ? 1 : settings.splitCount), rollback, context) : receiver;
            const selected = sampleStorage ? prepareShadowVariant(storageVariants, cascade, () => storageReceiverMaterial(cascade), rollback, context) : cascade;
            return primitiveBias(skin ? skinVariant(selected, () => cloneMaterial(selected)) : selected);
          });
        }
      }
      if (!viewport && !inRenderRecovery(renderer)) {
        const boundCasters = groupedCasters.get(root);
        const next = new Set();
        for (const { object, groupedCaster } of materials) {
          if (!groupedCaster) continue;
          if (bindCasterSlots(root, object)) rollback.push(() => releaseCasterSlots(root, object));
          next.add(object);
        }
        if (boundCasters) {
          for (const object of boundCasters) if (!next.has(object)) releaseCasterSlots(root, object);
        } else if (next.size) {
          context.onRuntimeDispose?.(() => {
            for (const object of groupedCasters.get(root)) releaseCasterSlots(root, object);
            groupedCasters.delete(root);
          });
        }
        if (boundCasters || next.size) groupedCasters.set(root, next);
      }
    } catch (error) {
      for (const release of rollback.reverse()) release();
      throw error;
    }
    if (fade) {
      if (viewport && !viewport.restoreFade) {
        const previous = uniforms.ogreShadowFade.value.clone();
        viewport.restoreFade = () => uniforms.ogreShadowFade.value.copy(previous);
      }
      uniforms.ogreShadowFade.value.set(...fade);
    }
    renderer.shadowMap.enabled = technique !== 'none';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const activeOverrides = new Set();
    for (const { object, source, configured, pointDistance, cutout, skinDepth, originalDepth, originalDistance } of materials) {
      const adapted = technique !== 'none' && casterMaterial && object.castShadow;
      object.customDepthMaterial = skinDepth ?? (adapted ? casterMaterial : cutout ?? originalDepth);
      object.customDistanceMaterial = pointDistance ?? (adapted && distanceMaterial ? distanceMaterial : originalDistance);
      casterMaterialOverrides.delete(object);
      if (adapted || pointDistance || cutout || skinDepth) {
        activeOverrides.add(object);
        casterMaterialOverrides.set(object, { sourceDepth: originalDepth, sourceDistance: originalDistance,
          appliedDepth: object.customDepthMaterial, appliedDistance: object.customDistanceMaterial });
      }
      object.material = source;
      materialOverrides.delete(object);
      if (configured) {
        object.material = Array.isArray(source) ? configured : configured[0];
        activeOverrides.add(object);
        materialOverrides.set(object, { source, applied: object.material, snapshot: configured.slice() });
      }
    }
    for (const { object, previousReceiver } of materials) {
      if (!previousReceiver) continue;
      if (previousReceiver.overlay?.parent === object) object.remove(previousReceiver.overlay);
      if (object.receiveShadow === false) object.receiveShadow = previousReceiver.sourceReceive;
      receiverMaterialOverrides.delete(object);
      delete object.userData.ogreShadowReceiverSourceReceive;
    }
    const filteredReceivers = new Set(materials.filter(entry => entry.eligible.every(value => !value)).map(entry => entry.object));
    root.traverse(object => {
      if (receiverOverrides.has(object)) {
        object.receiveShadow = receiverOverrides.get(object);
        receiverOverrides.delete(object);
      }
      const casts = object.userData.ogrePass && object.parent ? object.parent.castShadow : object.castShadow;
      if (technique !== 'none' && ((!selfShadow && casts) || filteredReceivers.has(object))) {
        activeOverrides.add(object);
        receiverOverrides.set(object, object.receiveShadow);
        object.receiveShadow = false;
      }
    });
    if (receiverMaterial) for (const { object, source, list, receives, eligible, previousReceiver, overlayVariants } of materials) {
      if (!receives || !object.receiveShadow || !list.some((material, index) => eligible[index] && material?.visible)) continue;
      const variantsForSource = list.map((material, index) => {
        const variant = overlayVariants[index];
        variant.depthWrite = false;
        variant.depthFunc = THREE.EqualDepth;
        variant.side = material.side;
        if (object.isLine) variant.linewidth = material.linewidth ?? 1;
        variant.visible = material.visible && eligible[index];
        return variant;
      });
      const configured = Array.isArray(source) ? variantsForSource : variantsForSource[0];
      const previousMaterial = previousReceiver?.overlay?.material;
      const overlay = previousReceiver?.overlay?.geometry === object.geometry &&
        (Array.isArray(source) ? Array.isArray(previousMaterial) : previousMaterial === configured) &&
        Boolean(previousReceiver.overlay.isSkinnedMesh) === Boolean(object.isSkinnedMesh) &&
        Boolean(previousReceiver.overlay.isInstancedMesh) === Boolean(object.isInstancedMesh)
        ? previousReceiver.overlay
        : receiverDraw(object, configured);
      overlay.material = configured;
      alignBillboardReceiver(object, overlay);
      if (object.isSkinnedMesh) {
        overlay.bind(object.skeleton, object.bindMatrix);
        overlay.bindMode = object.bindMode;
        overlay.bindMatrixInverse.copy(object.bindMatrixInverse);
      }
      if (object.isInstancedMesh) {
        overlay.instanceMatrix = object.instanceMatrix;
        overlay.instanceColor = object.instanceColor;
        overlay.count = object.count;
      }
      if (object.morphTargetInfluences) {
        overlay.morphTargetInfluences = object.morphTargetInfluences;
        overlay.morphTargetDictionary = object.morphTargetDictionary;
      }
      overlay.userData.ogreShadowReceiverOverlay = true;
      overlay.receiveShadow = true;
      overlay.castShadow = false;
      overlay.renderOrder = object.renderOrder;
      overlay.frustumCulled = object.isSkinnedMesh || object.isInstancedMesh || object.morphTargetInfluences ? false : object.frustumCulled;
      overlay.layers.mask = object.layers.mask;
      object.add(overlay);
      activeOverrides.add(object);
      receiverMaterialOverrides.set(object, { overlay, sourceReceive: object.receiveShadow });
      object.userData.ogreShadowReceiverSourceReceive = object.receiveShadow;
      object.receiveShadow = false;
    }
    // Reset native spot defaults before destination controllers install their
    // fitted/custom matrices. Commit point layouts before allocating atlas sizes.
    for (const object of lights) if (object.isSpotLight && (!quotas || selected.has(object))) {
      object.shadow.focus = Math.min(1.2, THREE.MathUtils.degToRad(175) / (2 * object.angle));
      if (setupType !== 'planeoptimal' || !selected.has(object)) object.shadow.camera.updateProjectionMatrix();
    }
    for (const commit of projections) commit();
    for (const object of lights) {
      if (casterOverrides.has(object)) {
        object.castShadow = casterOverrides.get(object);
        casterOverrides.delete(object);
      }
      if (technique !== 'none' && object.castShadow && !selected.has(object)) {
        activeOverrides.add(object);
        casterOverrides.set(object, object.castShadow);
        object.castShadow = false;
      }
      if (quotas && !selected.has(object)) continue;
      const shadow = object.shadow;
      const extent = shadow.getFrameExtents();
      if (shadow.map && (shadow.map.width !== size * extent.x || shadow.map.height !== size * extent.y)) {
        releaseAfterRestore(context, () => shadow.map.setSize(size * extent.x, size * extent.y), false);
      }
      shadow.mapSize.set(size, size);
      shadow.needsUpdate = true;
    }
    if (!viewport && !scopedVariants.has(context)) trackShadowObjects(root, context, activeOverrides);
    renderer.shadowMap.needsUpdate = true;
    if (viewport) {
      let publications = viewport.publications.get(renderer);
      if (!publications) { publications = new Map(); viewport.publications.set(renderer, publications); }
      configureShadowPublication(renderer, publications, textureShadows ? selected : new Set(), storage);
    } else {
      let publications = shadowPublications.get(root);
      if (!publications && textureShadows && renderer.isWebGLRenderer) {
        publications = new Map();
        shadowPublications.set(root, publications);
        context.onRuntimeDispose?.(() => {
          shadowPublications.delete(root);
          disposeShadowPublications(publications);
        });
      }
      if (publications) {
        if (!publications.has(renderer)) publications.set(renderer, new Map());
        const owned = publications.get(renderer);
        configureShadowPublication(renderer, owned, textureShadows ? selected : new Set(), storage);
        if (!owned.size) publications.delete(renderer);
      }
    }
    if (!viewport && root.isScene && !automaticScenes.has(root)) {
      const previous = root.onBeforeRender;
      const automatic = function (...args) {
        previous.apply(this, args);
        if (!textureViews.has(root)) this.userData.configureOgreShadows(args[0], args[2]);
      };
      root.onBeforeRender = automatic;
      automaticScenes.add(root);
      context.onRuntimeDispose?.(() => {
        if (root.onBeforeRender === automatic) root.onBeforeRender = previous;
        automaticScenes.delete(root);
      });
    }
  };
  if (technique.startsWith('texture')) textureConfigurations.add(configure);
  if (setupType === 'planeoptimal' && technique.startsWith('texture')) bindOptimalPlane(configure, optimalPlane);
  root.userData.configureOgreShadows = configure;
  context.onDispose?.(() => {
    if (root.userData.configureOgreShadows === configure) delete root.userData.configureOgreShadows;
  });
}
