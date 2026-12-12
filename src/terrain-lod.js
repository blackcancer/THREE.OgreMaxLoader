import * as THREE from 'three';
import { check } from './xml.js';
import { ogreWorldPosition } from './camera.js';
import { TerrainQuadTree } from './terrain-quadtree.js';
import { registerTerrainMorph } from './terrain-morph.js';

const controllers = new WeakMap();

/**
 * Preserve private terrain selection caches and native morph vectors around a
 * nested view. Mesh visibility/material restoration belongs to the frame scope;
 * retained shader variants remain owned by their original resource controller.
 * Every restoration is attempted, with the first setter/copy failure retained.
 * @param {THREE.Object3D} root - Imported graph with decoded terrain bindings.
 * @returns {Function} Idempotent restoration of caches and uniform values.
 * @internal
 */
export function captureTerrainLOD(root) {
  const restores = [], uniforms = [];
  root.traverse(object => {
    const controller = controllers.get(object);
    if (!controller) return;
    restores.push(controller.tree.captureState());
    for (const levels of controller.bindings.values()) for (const level of levels) {
      const visible = level.mesh.visible, last = level.lastVisible;
      restores.push(() => { level.lastVisible = last; level.mesh.visible = visible; });
      if (level.uniform) uniforms.push({ record: level.uniform, value: level.uniform.value, copy: level.uniform.value.clone() });
    }
  });
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    let failed = false, failure;
    const attempt = action => { try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    for (const restore of restores) attempt(restore);
    for (const uniform of uniforms) {
      attempt(() => { if (uniform.record.value !== uniform.value) uniform.record.value = uniform.value; });
      attempt(() => uniform.value.copy(uniform.copy));
    }
    if (failed) throw failure;
  };
}

/**
 * Bind decoded quadtree levels to owned drawable objects, without adapter callbacks.
 * Each node's objects array contains one distinct Mesh per height-error level;
 * every Mesh must belong to the returned graph. Initially hidden drawables stay
 * hidden. An explicit XML pixel-error value requires a tree, rather than silently
 * leaving fixed-detail geometry. Morphing levels require decoded vertex deltas;
 * the loader owns transition/target uniforms and the later material adaptation.
 * @param {THREE.Object3D} object - Fresh binary-decoded page graph.
 * @param {object|undefined} descriptor - {root, morph:boolean} decoded tree.
 * @param {object|undefined} group - Parsed XML group with optional maxPixelError.
 * @param {object} [context] - Required ownership transaction for morph variants.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for missing/invalid trees or level objects.
 */
export function registerTerrainLOD(object, descriptor, group, context) {
  if (descriptor === undefined && group?.maxPixelError === undefined) return;
  check(!controllers.has(object), 'Terrain graph already has a LOD controller', 'E_ADAPTER');
  check(group && descriptor?.root && typeof descriptor.morph === 'boolean', 'Terrain pixel-error requires a decoded tree and morph policy', 'E_ADAPTER');
  const tree = new TerrainQuadTree(descriptor.root);
  const members = new Set(); object.traverse(member => members.add(member));
  const meshes = new Set(), bindings = new Map(), pending = [descriptor.root];
  while (pending.length) {
    const node = pending.pop();
    check(Array.isArray(node.objects) && node.objects.length === node.levels.length, 'Terrain level objects must match decoded height-error levels', 'E_ADAPTER');
    const levels = [];
    for (const mesh of node.objects) {
      check(mesh?.isMesh && members.has(mesh) && !meshes.has(mesh), 'Invalid, foreign or repeated terrain level Mesh', 'E_ADAPTER');
      const uniform = descriptor.morph ? registerTerrainMorph(mesh, context) : undefined;
      meshes.add(mesh); levels.push({ mesh, visible: mesh.visible, uniform });
    }
    bindings.set(node, levels); pending.push(...node.children);
  }
  controllers.set(object, { tree, bindings, error: group.maxPixelError ?? 0, morph: descriptor.morph });
  context?.onDispose?.(() => disposeTerrainLOD(object));
}

/**
 * Select actual terrain geometry before render collection using the source factor.
 * cFactor = viewportPhysicalHeight * lodBias / (2 * maxPixelError * tan(fovY/2)).
 * LOD camera, physical height override and bias use camera.userData.ogreLodCamera,
 * ogreViewport.height and ogreLodBias. Native perspective fov is in degrees;
 * imported cameras retain source radians in ogreFovY. Native orthographic cameras
 * must supply ogreFovY explicitly. World matrices must be current. Eye/frustum
 * are transformed into the XML page frame, including grid/axis/unit conversion.
 * The final terrain group in the rendered scope supplies scene-wide pixel error,
 * following global options for direct XML groups. Subtrees use registered error;
 * nested model/load-order and cross-scene global-option parity remain unqualified.
 * Every page plan is validated before committing any cache or visibility change.
 * Signed finite pixel-error values retain source behavior. Zero creates positive
 * Infinity, selecting the first nonzero-error level; finite negatives generally
 * select root fallback. Morphing levels receive owned transition/target uniforms;
 * shader variants are applied after material selection. Streaming, nonuniform
 * frames, clone/shadow/seams and cross-controller failures remain gates. Other
 * nonfinite calculations still fail atomically within this LOD planning scope.
 * @param {THREE.Object3D} root - Rendered scene/subtree containing decoded pages.
 * @param {THREE.Camera} camera - Render camera, optionally with a distinct LOD camera.
 * @param {THREE.WebGLRenderer} renderer - Physical viewport provider.
 * @returns {void}
 * @throws {OgreMaxError} For invalid frame/camera/viewport/error or arithmetic.
 */
export function updateTerrainLOD(root, camera, renderer) {
  const plans = [], selections = [];
  let sceneError;
  root.traverse(object => {
    if (object.userData.ogreTerrain) sceneError = object.userData.ogreTerrain.maxPixelError ?? 0;
  });
  root.traverse(object => {
    const controller = controllers.get(object);
    if (!controller) return;
    const lodCamera = camera.userData.ogreLodCamera ?? camera;
    check(lodCamera?.isCamera, 'Terrain LOD requires a Camera');
    if (lodCamera.userData.ogreViewport?.height === undefined) check(typeof renderer?.getCurrentViewport === 'function', 'Terrain LOD needs a physical viewport provider');
    const height = lodCamera.userData.ogreViewport?.height ?? renderer.getCurrentViewport(new THREE.Vector4()).w;
    const bias = lodCamera.userData.ogreLodBias ?? 1;
    const fov = lodCamera.isPerspectiveCamera ? THREE.MathUtils.degToRad(lodCamera.fov) : lodCamera.userData.ogreFovY ?? NaN;
    check(Number.isFinite(height) && height > 0 && Number.isFinite(bias) && bias > 0 && Number.isFinite(fov) && fov > 0 && fov < Math.PI, 'Invalid terrain LOD viewport/bias/fov');
    const error = sceneError ?? controller.error;
    check(Number.isFinite(error), 'Nonfinite terrain pixel-error value', 'E_RANGE');
    const factor = error === 0 ? Infinity : height * bias / (2 * error * Math.tan(fov / 2));
    check(error === 0 || Number.isFinite(factor), 'Terrain LOD factor overflows');
    const holder = object.parent;
    check(holder?.parent?.userData.ogreTerrain, 'Terrain LOD graph must remain in its XML page holder');
    check(Number.isFinite(holder.matrixWorld.determinant()) && holder.matrixWorld.determinant() !== 0, 'Invalid terrain LOD source frame');
    const inverse = holder.matrixWorld.clone().invert();
    const eye = ogreWorldPosition(lodCamera).applyMatrix4(inverse);
    const matrix = new THREE.Matrix4().multiplyMatrices(lodCamera.projectionMatrix, lodCamera.matrixWorldInverse).multiply(holder.matrixWorld);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(matrix);
    const plan = controller.tree.plan(eye, frustum, factor, controller.morph); plans.push(plan);
    for (const [node, levels] of controller.bindings) {
      const state = plan.states.get(node);
      levels.forEach((level, index) => selections.push([level, level.visible && index === state.lod, state]));
    }
  });
  for (const plan of plans) plan.commit();
  for (const [level, visible, state] of selections) {
    level.mesh.visible = visible;
    level.lastVisible = visible;
    if (level.uniform) level.uniform.value.set(state.transition, state.morphTarget);
  }
}

/**
 * Remove geometry-LOD controllers and release private tree/cache references.
 * Restore registration visibility only for slots still equal to the last owned
 * selection. Later application edits, decoded resources and source shaders survive.
 * @param {THREE.Object3D} root - Scene or controlled page subtree.
 * @returns {void}
 * @throws {*} First setter failure after every controller/remnant was attempted.
 * @internal
 */
export function disposeTerrainLOD(root) {
  let failed = false, failure;
  root.traverse(object => {
    const controller = controllers.get(object); if (!controller) return; controllers.delete(object);
    for (const levels of controller.bindings.values()) for (const level of levels) try {
      if (level.mesh.visible === level.lastVisible) level.mesh.visible = level.visible;
    } catch (error) { if (!failed) { failed = true; failure = error; } }
  });
  if (failed) throw failure;
}
