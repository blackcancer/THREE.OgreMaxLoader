import { check } from './xml.js';
import { withRenderDistanceSource } from './render-distance.js';
import { captureTerrainLOD } from './terrain-lod.js';
import { captureMeshLODState } from './mesh-lod.js';
import * as THREE from 'three';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { withManagerSource } from './manager-view.js';

const stacks = new WeakMap(), outputs = new WeakMap();
const additiveViewports = new WeakMap();
const poseFields = ['position', 'quaternion', 'scale', 'matrix', 'matrixWorld', 'modelViewMatrix', 'normalMatrix',
  'matrixWorldInverse', 'projectionMatrix', 'projectionMatrixInverse', 'bindMatrix', 'bindMatrixInverse'];
const scalarFields = ['visible', 'frustumCulled', 'matrixAutoUpdate', 'matrixWorldAutoUpdate', 'matrixWorldNeedsUpdate'];
const cameraFields = ['near', 'far', 'fov', 'aspect', 'zoom', 'left', 'right', 'top', 'bottom', 'filmGauge', 'filmOffset'];

/**
 * Permit the illumination stages of an XML additive viewport to write into
 * its native, already cleared or retained attachment. Nesting preserves the
 * suspended viewport's policy, even when both use the same renderer.
 * @param {THREE.WebGLRenderer} renderer - Viewport renderer.
 * @param {Function} draw - Synchronous queue controller.
 * @returns {*} The callback result.
 * @throws {*} Propagates callback failures after restoring the prior scope.
 * @internal
 */
export function withAdditiveViewport(renderer, draw) {
  const previous = additiveViewports.get(renderer);
  additiveViewports.set(renderer, { target: renderer.getRenderTarget(),
    face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel() });
  try { return draw(); }
  finally {
    if (previous) additiveViewports.set(renderer, previous);
    else additiveViewports.delete(renderer);
  }
}

/**
 * Check the selected attachment against the private XML viewport scope.
 * @param {THREE.WebGLRenderer} renderer - Renderer before a phase draw.
 * @param {THREE.WebGLRenderTarget} target - Currently bound attachment owner.
 * @returns {boolean} Whether the current face/layer and mip belong to the scope.
 * @internal
 */
export function isAdditiveViewport(renderer, target) {
  const viewport = additiveViewports.get(renderer);
  return Boolean(viewport && viewport.target === target && viewport.face === renderer.getActiveCubeFace()
    && viewport.mip === renderer.getActiveMipmapLevel());
}

/**
 * Reject reuse of a protected stencil frame attachment before clears/binding.
 * Ownership covers complete outputs and their temporary receiving targets,
 * regardless of scene identity, face, layer or mip on the same renderer.
 * @param {THREE.WebGLRenderer} renderer - Context owner.
 * @param {THREE.WebGLRenderTarget|null} target - Proposed independent output.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for output/depth feedback.
 * @internal
 */
export function assertStencilOutput(renderer, target) {
  check(!Array.from(outputs.get(renderer) ?? []).some(frame => frame.targets.has(target)),
    'Nested stencil frames cannot reuse an active output/depth attachment', 'E_RUNTIME');
}

/**
 * Capture native per-object matrices/pose/flags overwritten by nested camera
 * callbacks and renderObject. Copies retain original object/property identities;
 * this snapshots CPU fields, not geometry buffers, bone palettes or GPU state.
 * @param {THREE.Object3D} object - Native source object or active external camera.
 * @returns {object} Independent value snapshots and borrowed originals.
 * @internal
 */
function captureObject(object) {
  return { object, values: poseFields.filter(field => object[field]?.clone && object[field]?.copy)
    .map(field => [field, object[field], object[field].clone()]),
  fields: [...scalarFields, ...(object.isCamera ? cameraFields : [])].filter(field => field in object).map(field => [field, object[field]]),
  order: object.rotation?.order };
}

/**
 * Capture standard native instance/morph/bone CPU inputs and culling caches.
 * Attribute/palette restores request a new upload version rather than rolling
 * back a version already observed by GPU caches. An initially absent native bone
 * texture created by the child remains owned by its Skeleton, with prior palette
 * values restored into the newly padded storage. No borrowed texture is disposed.
 * Arbitrary vertex/index buffers, custom attributes and animation clocks are not
 * a complete transaction. Each returned action is independently attempted.
 * @param {object[]} objects - Native object snapshots, including skeleton bones.
 * @returns {Function[]} Tracked buffer/cache restoration actions.
 * @internal
 */
function captureDeformation(objects) {
  const restores = [], buffers = new Set(), skeletons = new Set(), bounds = new Set();
  for (const { object } of objects) {
    for (const holder of [object, object.geometry]) {
      if (!holder || bounds.has(holder)) continue; bounds.add(holder);
      for (const field of ['boundingBox', 'boundingSphere']) if (field in holder) {
        const original = holder[field], copy = original?.clone();
        restores.push(() => { if (holder[field] !== original) holder[field] = original; });
        if (copy) restores.push(() => original.copy(copy));
      }
    }
    if (Array.isArray(object.morphTargetInfluences)) {
      const original = object.morphTargetInfluences, values = original.slice();
      restores.push(() => { if (object.morphTargetInfluences !== original) object.morphTargetInfluences = original; });
      restores.push(() => { original.length = values.length; values.forEach((value, index) => { original[index] = value; }); });
    }
    if (object.isInstancedMesh) {
      const count = object.count; restores.push(() => { object.count = count; });
      for (const field of ['instanceMatrix', 'instanceColor']) {
        const attribute = object[field]; restores.push(() => { if (object[field] !== attribute) object[field] = attribute; });
        if (!attribute?.array?.slice || buffers.has(attribute)) continue; buffers.add(attribute);
        const array = attribute.array, values = array.slice();
        restores.push(() => { if (attribute.array !== array) attribute.array = array; });
        restores.push(() => array.set(values));
        restores.push(() => { attribute.clearUpdateRanges(); if (attribute._updateRange) attribute._updateRange.count = -1; });
        restores.push(() => { attribute.needsUpdate = true; });
      }
    }
    const skeleton = object.isSkinnedMesh ? object.skeleton : null;
    if (!skeleton?.boneMatrices?.slice || skeletons.has(skeleton)) continue; skeletons.add(skeleton);
    const original = skeleton.boneMatrices, values = original.slice(), texture = skeleton.boneTexture, frame = skeleton.frame;
    restores.push(() => {
      if (texture || !skeleton.boneTexture) { if (skeleton.boneMatrices !== original) skeleton.boneMatrices = original; }
      skeleton.boneMatrices.set(values);
    });
    restores.push(() => { if (texture && skeleton.boneTexture !== texture) skeleton.boneTexture = texture; });
    restores.push(() => { if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true; });
    restores.push(() => { skeleton.frame = frame; });
  }
  return restores;
}

/**
 * Re-upload restored native instance attributes before a suspended buffer draw.
 * r160 updates these during projectObject, not renderBufferDirect. Traverse real
 * borrowed objects in a matrix-update-disabled refresh Scene with invisible
 * materials and no children; no draw/application scene/object hooks occur.
 * Temporary object fields, fixed state, clear/shadow/stat settings and counters
 * restore; source parenting/resources never change. Native context/stack errors
 * can still prevent GPU recovery. This does not upload arbitrary vertex buffers.
 * @param {object} frame - Active renderer/camera ownership record.
 * @param {object[]} objects - Restored native object snapshots.
 * @returns {void}
 * @throws {*} First native allocation/upload/cleanup failure.
 * @internal
 */
function refreshInstanceInputs(frame, objects) {
  const renderer = frame.renderer, members = objects.map(record => record.object).filter(object => object.isInstancedMesh);
  if (!renderer.isWebGLRenderer || members.length === 0 || !frame.camera) return;
  const restoreFixed = captureStencilFramebuffer(renderer);
  const saved = { clear: renderer.autoClear, info: renderer.info.autoReset, counters: { ...renderer.info.render },
    shadow: renderer.shadowMap.enabled, auto: renderer.shadowMap.autoUpdate, needs: renderer.shadowMap.needsUpdate };
  const bindings = members.map(object => ({ object, material: object.material, children: object.children, visible: object.visible, cull: object.frustumCulled }));
  const camera = captureObject(frame.camera);
  let invisible, failed = false, failure;
  const attempt = action => { try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
  try {
    invisible = new THREE.MeshBasicMaterial({ visible: false });
    const scene = new THREE.Scene(); scene.name = 'OgreStencilInstanceRefresh'; scene.matrixWorldAutoUpdate = false;
    scene.children = members; scene.layers.mask = frame.camera.layers.mask;
    for (const binding of bindings) {
      binding.object.material = invisible; binding.object.children = []; binding.object.visible = true; binding.object.frustumCulled = false;
    }
    renderer.autoClear = false; renderer.info.autoReset = false; renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    renderer.render(scene, frame.camera);
  } catch (error) { failed = true; failure = error; }
  for (const binding of bindings) for (const [field, value] of [['material', binding.material], ['children', binding.children],
    ['visible', binding.visible], ['frustumCulled', binding.cull]]) attempt(() => { binding.object[field] = value; });
  for (const [field, original, snapshot] of camera.values) attempt(() => {
    if (camera.object[field] !== original) camera.object[field] = original;
    original.copy(snapshot);
  });
  for (const [field, value] of camera.fields) attempt(() => { camera.object[field] = value; });
  attempt(() => { renderer.autoClear = saved.clear; }); attempt(() => { renderer.info.autoReset = saved.info; });
  attempt(() => Object.assign(renderer.info.render, saved.counters));
  attempt(() => { renderer.shadowMap.enabled = saved.shadow; }); attempt(() => { renderer.shadowMap.autoUpdate = saved.auto; });
  attempt(() => { renderer.shadowMap.needsUpdate = saved.needs; }); attempt(restoreFixed);
  if (invisible) attempt(() => invisible.dispose());
  if (failed) throw failure;
}

/**
 * Snapshot explicit ShaderMaterial uniform graphs, preserving borrowed resources.
 * Native math values and typed views copy contents; plain objects/arrays retain
 * original identities, descriptors, sparse indices and shared/cyclic references.
 * Accessors are captured without invoking them; custom class instances, textures
 * and other resources stay borrowed, not recursively copied or disposed. Every
 * restoration action is independent so one failed descriptor cannot stop other
 * uniforms returning. Irreversible freezes/detached buffers still fail explicitly.
 * Restored shaders request a fresh native upload after nested draws.
 * @param {Set<THREE.Material>} materials - Current/source material identities.
 * @returns {Function[]} Independent known-value restoration actions.
 * @internal
 */
function captureUniforms(materials) {
  const restores = [], seen = new WeakSet();
  const capture = initial => {
    const pending = [initial];
    while (pending.length) {
      const value = pending.pop();
      if (!value || typeof value !== 'object' || seen.has(value)) continue;
      seen.add(value);
      const math = [THREE.Color, THREE.Vector2, THREE.Vector3, THREE.Vector4, THREE.Matrix3, THREE.Matrix4, THREE.Quaternion]
        .some(Type => value instanceof Type);
      if (math && typeof value.clone === 'function' && typeof value.copy === 'function') {
        const copy = value.clone(); restores.push(() => value.copy(copy)); continue;
      }
      if (ArrayBuffer.isView(value)) {
        const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength), copy = bytes.slice();
        restores.push(() => bytes.set(copy)); continue;
      }
      if (value instanceof ArrayBuffer) {
        const bytes = new Uint8Array(value), copy = bytes.slice(); restores.push(() => bytes.set(copy)); continue;
      }
      const prototype = Object.getPrototypeOf(value);
      if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) continue;
      const descriptors = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(descriptors), names = new Set(keys);
      restores.push(() => {
        let failed = false, failure;
        for (const key of Reflect.ownKeys(value)) if (!names.has(key)) {
          try { check(Reflect.deleteProperty(value, key), 'Cannot restore nested shader uniform property', 'E_RUNTIME'); }
          catch (error) { if (!failed) { failed = true; failure = error; } }
        }
        if (failed) throw failure;
      });
      // Array length is restored after its indices. Restoring its descriptor also
      // retains sparse holes/non-enumerable fields rather than filling with zeros.
      for (const key of keys) restores.push(() => Object.defineProperty(value, key, descriptors[key]));
      for (const key of keys) if ('value' in descriptors[key]) pending.push(descriptors[key].value);
    }
  };
  for (const material of materials) {
    if (!material?.isShaderMaterial || !material.uniforms) continue;
    const dictionary = material.uniforms;
    restores.push(() => { if (material.uniforms !== dictionary) material.uniforms = dictionary; });
    capture(dictionary);
    restores.push(() => { material.uniformsNeedUpdate = true; });
  }
  return restores;
}

/**
 * Expose a parent's unpartitioned source bindings around a nested operation.
 * RTT clients enter before applying schemes/visibility; repeated clients within
 * the same exposure must not overwrite the child's staged scheme. Source hooks,
 * background and original light intensity snapshots accompany material bindings.
 * Parent material/order/light/pose/matrix/visibility fields restore on return,
 * even when the nested operation throws. Source material/texture ownership and
 * graph parenting never change. Explicit shader uniform graphs preserve native
 * math/typed values, plain nested structs/arrays and borrowed resource refs.
 * Custom classes/accessor side effects, new objects and arbitrary
 * vertex/index buffers and animation clocks are not a
 * complete transaction. Known instance/morph/bone CPU inputs and terrain caches
 * are preserved with fresh upload requests; actual GPU restoration is unqualified.
 * Native mesh LOD indices/visibility and private original-resource attachment
 * suppression state also restore, avoiding stale child-camera selection and
 * inconsistent visibility on subsequent near/far changes.
 * Native
 * render failures/context loss can still damage renderer-private state.
 * This synchronous CPU scope does not restore any framebuffer itself.
 * @param {THREE.Scene} root - Graph with optional active stencil parent.
 * @param {Function} work - Nested complete-frame or RTT preparation operation.
 * @returns {*} Borrowed synchronous result.
 * @throws {*} First operation/cleanup failure after all tracked restoration.
 * @internal
 */
export function withStencilSource(root, work) {
  const frame = stacks.get(root)?.at(-1);
  check(!frame?.restoring, 'Cannot reenter a stencil source during tracked restoration', 'E_RUNTIME');
  if (frame?.exposed) return withManagerSource(root, work);
  if (!frame) return withManagerSource(root, () => withRenderDistanceSource(root, work));
  const source = frame.source, objects = [], seen = new Set();
  root.traverse(object => { objects.push(captureObject(object)); seen.add(object); });
  for (const { object } of objects.slice()) if (object.isSkinnedMesh && object.skeleton) for (const bone of object.skeleton.bones) {
    if (!seen.has(bone)) { objects.push(captureObject(bone)); seen.add(bone); }
  }
  if (frame.camera && !seen.has(frame.camera)) objects.push(captureObject(frame.camera));
  const deformation = captureDeformation(objects), restoreTerrain = captureTerrainLOD(root), restoreMeshLOD = captureMeshLODState(root);
  const bound = new Set((source?.bindings ?? []).map(record => record.object));
  for (const record of objects) if (record.object.material) bound.add(record.object);
  const saved = { before: root.onBeforeRender, after: root.onAfterRender, background: root.background,
    bindings: Array.from(bound, object => ({ object, material: object.material, order: object.renderOrder })),
    lights: objects.filter(record => record.object.isLight).map(record => ({ light: record.object, intensity: record.object.intensity })) };
  const materials = new Set();
  for (const record of saved.bindings) for (const material of Array.isArray(record.material) ? record.material : [record.material]) materials.add(material);
  for (const record of source?.bindings ?? []) for (const material of record.slots) materials.add(material);
  const uniforms = captureUniforms(materials);
  frame.exposed = true;
  let failed = false, failure, value, restorationFailed = false;
  const attempt = action => { try { action(); } catch (error) {
    restorationFailed = true; if (!failed) { failed = true; failure = error; }
  } };
  try {
    if (source) {
      for (const record of source.bindings) { record.object.material = record.source; record.object.renderOrder = record.order; }
      for (const record of source.lights) record.light.intensity = record.intensity;
      root.onBeforeRender = source.before; root.onAfterRender = source.after; root.background = source.background;
    }
    value = withManagerSource(root, () => withRenderDistanceSource(root, work));
    if (value && typeof value.then === 'function') {
      Promise.resolve(value).catch(() => {});
      check(false, 'Nested stencil source work must be synchronous', 'E_RUNTIME');
    }
  } catch (error) { failed = true; failure = error; }
  frame.restoring = true;
  for (const record of saved.bindings) {
    attempt(() => { record.object.material = record.material; }); attempt(() => { record.object.renderOrder = record.order; });
  }
  for (const record of saved.lights) attempt(() => { record.light.intensity = record.intensity; });
  for (const restore of uniforms) attempt(restore);
  attempt(restoreTerrain);
  attempt(restoreMeshLOD);
  for (const restore of deformation) attempt(restore);
  for (const record of objects) {
    if (record.order !== undefined) attempt(() => { record.object.rotation.order = record.order; });
    for (const [field, original, snapshot] of record.values) attempt(() => {
      // Native Object3D pose/matrix references can be read-only properties.
      if (record.object[field] !== original) record.object[field] = original;
      original.copy(snapshot);
    });
    for (const [field, original] of record.fields) attempt(() => { record.object[field] = original; });
  }
  attempt(() => { root.onBeforeRender = saved.before; }); attempt(() => { root.onAfterRender = saved.after; });
  attempt(() => { root.background = saved.background; });
  // A caught child callback error still needs restored uploads for its parent;
  // only incomplete CPU restoration makes that refresh unsafe.
  if (!restorationFailed) attempt(() => refreshInstanceInputs(frame, objects));
  frame.exposed = false; frame.restoring = false;
  if (failed) throw failure;
  return value;
}

/**
 * Reserve an independent complete-frame output before HDR target allocation.
 * Different targets/renderers may nest for the same scene. Reusing any active
 * output or receiving attachment on the same renderer rejects, including another
 * cube face/layer/mip whose shared depth storage could damage the parent frame.
 * The private frame record accepts a receiving camera, source snapshot and extra
 * owned receiving target from the controller; no userData can forge ownership.
 * @param {THREE.Scene} root - Source scene identity.
 * @param {THREE.WebGLRenderer} renderer - Output/context owner.
 * @param {Function} work - Synchronous operation receiving its private frame.
 * @returns {*} Borrowed frame result after source restoration.
 * @throws {OgreMaxError} Recursive output feedback or async frame work.
 * @throws {*} Original operation/cleanup failure.
 * @internal
 */
export function withStencilFrame(root, renderer, work) {
  check(root?.isScene && typeof renderer?.getRenderTarget === 'function', 'Stencil frame requires Scene and renderer');
  const target = renderer.getRenderTarget(), stack = stacks.get(root) ?? [];
  const rendererFrames = outputs.get(renderer) ?? new Set();
  assertStencilOutput(renderer, target);
  const render = () => {
    const frame = { renderer, targets: new Set([target]), camera: null, source: null, exposed: false };
    stack.push(frame); stacks.set(root, stack);
    rendererFrames.add(frame); outputs.set(renderer, rendererFrames);
    try {
      const value = work(frame);
      if (value && typeof value.then === 'function') {
        Promise.resolve(value).catch(() => {}); check(false, 'Stencil frame work must be synchronous', 'E_RUNTIME');
      }
      return value;
    } finally {
      stack.pop(); if (stack.length === 0) stacks.delete(root);
      rendererFrames.delete(frame); if (rendererFrames.size === 0) outputs.delete(renderer);
    }
  };
  // Do not unfilter this frame's freshly applied distance visibility when no
  // parent exists. Only nested frames need a parent source exposure.
  return stack.length ? withStencilSource(root, render) : render();
}
