import { lodBoundary, lodView, referenceViewFactor, viewDepth } from './lod-metric.js';
import { check } from './xml.js';
import { ogreWorldPosition, ogreWorldScale } from './camera.js';

const controllers = new WeakMap();

/**
 * Register decoded terrain material techniques for XML-controlled selection.
 * The decoder supplies data, not a selection callback. Each descriptor contains
 * a Mesh, its source renderable parent-node origin, local bounding radius and
 * detail/composite Materials. The mesh and origin belong to the fresh graph;
 * materials may be newly decoded or explicitly borrowed from loader.materials.
 * An explicit XML threshold requires nonempty descriptors; old binary adapters
 * without techniques remain usable only when no threshold was requested.
 * Techniques are retained for transaction rollback even when not mesh.material.
 * The supported strategy is OGRE's default distance_sphere, with optional
 * camera reference-view adjustment. Custom strategies and cloned graphs remain unqualified.
 * @param {THREE.Object3D} object - Fresh decoded page graph, not yet attached.
 * @param {object[]|undefined} descriptors - Decoded material/bound descriptions.
 * @param {object|undefined} group - Parsed group dimensions and optional threshold.
 * @param {object} context - Resource ownership transaction.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for missing techniques or invalid descriptors.
 */
export function registerTerrainComposite(object, descriptors, group, context) {
  if (descriptors === undefined && group?.compositeMapDistance === undefined) return;
  check(!controllers.has(object), 'Terrain graph already has a composite controller', 'E_ADAPTER');
  check(Array.isArray(descriptors) && descriptors.length > 0, 'Terrain composite tuning requires decoded technique descriptors', 'E_ADAPTER');
  const members = new Set(); object.traverse(member => members.add(member));
  const meshes = new Set(), entries = [];
  for (const entry of descriptors) {
    // Register valid returned materials before checking the rest of the entry,
    // so a later malformed descriptor cannot leak an unused composite material.
    if (context.retainMaterials) context.retainMaterials([entry?.detail, entry?.composite]);
    else for (const material of [entry?.detail, entry?.composite]) if (material?.isMaterial && !context.borrowed.has(material)) context.allocated.add(material);
  }
  check(group, 'Terrain composite techniques require an XML terrain group', 'E_ADAPTER');
  for (const entry of descriptors) {
    check(entry?.mesh?.isMesh && members.has(entry.mesh) && !meshes.has(entry.mesh), 'Invalid or repeated terrain composite Mesh', 'E_ADAPTER');
    check(entry.origin?.isObject3D && members.has(entry.origin), 'Terrain composite origin must belong to the decoded graph', 'E_ADAPTER');
    check(Number.isFinite(entry.radius) && entry.radius >= 0 && Number.isFinite(entry.radius * entry.radius), 'Invalid terrain composite bounding radius', 'E_ADAPTER');
    check(entry.detail?.isMaterial && entry.composite?.isMaterial, 'Terrain composite techniques must be Materials', 'E_ADAPTER');
    meshes.add(entry.mesh);
    entries.push({ mesh: entry.mesh, origin: entry.origin, radius: entry.radius, detail: entry.detail, composite: entry.composite, initialMaterial: entry.mesh.material });
  }
  controllers.set(object, { entries, distance: group.compositeMapDistance ?? 0 });
  context.onDispose?.(() => disposeTerrainComposite(object));
}

/**
 * Select decoded terrain techniques before Three.js collects render items.
 * Implements distance_sphere: max(0, centreDepth² - scaledRadius²) * referenceFactor / lodBias
 * compared with XML distance². Equality selects the composite technique, and
 * signed XML distances are squared like Material::setLodLevels. XML unit/axis
 * conversion on the source parent affects both distance and radius consistently.
 * Camera userData.ogreLodBias defaults to one; a userData.ogreLodCamera may supply
 * a distinct LOD camera. World transforms must be current. All selections are
 * validated before assigning any material, preserving the previous frame on
 * malformed bias, missing parent or arithmetic overflow. No decoder callback runs.
 * Shadow-camera/custom-strategy/clone interactions remain release gates.
 * @param {THREE.Object3D} root - Rendered scene or subtree containing decoded pages.
 * @param {THREE.Camera} camera - Current render camera.
 * @returns {void}
 * @throws {OgreMaxError} For invalid camera/bias/frame or nonfinite calculations.
 */
export function updateTerrainComposite(root, camera) {
  const selections = [];
  root.traverse(object => {
    const controller = controllers.get(object);
    if (!controller) return;
    const lodCamera = lodView(camera);
    const bias = lodCamera.userData.ogreLodBias ?? 1;
    check(Number.isFinite(bias) && bias > 0, 'Invalid terrain composite camera LOD bias');
    const frame = object.parent?.parent;
    check(frame?.userData.ogreTerrain, 'Terrain composite graph must remain in its XML page holder');
    const scale = ogreWorldScale(frame);
    const unit = Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
    const threshold = controller.distance * unit;
    check(Number.isFinite(threshold * threshold), 'Terrain composite threshold overflows');
    const depth = viewDepth(lodCamera), factor = referenceViewFactor(lodCamera);
    for (const entry of controller.entries) {
      const origin = ogreWorldPosition(entry.origin), radiusScale = ogreWorldScale(entry.origin);
      const radius = entry.radius * Math.max(Math.abs(radiusScale.x), Math.abs(radiusScale.y), Math.abs(radiusScale.z));
      const distance = depth(origin), radiusSquared = radius * radius;
      check(Number.isFinite(distance) && Number.isFinite(radiusSquared), 'Terrain composite distance or radius overflows');
      const value = Math.max(0, distance - radiusSquared) * factor / bias;
      check(Number.isFinite(value), 'Terrain composite biased distance overflows');
      selections.push([entry, lodBoundary(value) >= lodBoundary(threshold * threshold) ? entry.composite : entry.detail]);
    }
  });
  for (const [entry, material] of selections) { entry.mesh.material = material; entry.lastMaterial = material; }
}

/**
 * Snapshot only composite-controller assignments for a combined terrain update.
 * Attempt every restoration once; source/application resources remain borrowed.
 * @param {THREE.Object3D} root - Controlled scene or page subtree.
 * @returns {Function} Idempotent rollback preserving material identities.
 * @internal
 */
export function captureTerrainComposite(root) {
  const states = [];
  root.traverse(object => { for (const entry of controllers.get(object)?.entries ?? []) states.push([entry, entry.mesh.material, entry.lastMaterial]); });
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    let failed = false, failure;
    for (const [entry, material, last] of states) {
      entry.lastMaterial = last;
      try { entry.mesh.material = material; } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
}

/**
 * Remove composite selection while preserving later application material edits.
 * Restores the registration material only if the controller still owns the slot.
 * No decoded geometry/material/texture is freed by controller teardown.
 * @param {THREE.Object3D} root - Controlled scene or page subtree.
 * @returns {void}
 * @throws {*} First setter failure after every controller is removed/attempted.
 * @internal
 */
export function disposeTerrainComposite(root) {
  let failed = false, failure;
  root.traverse(object => {
    const controller = controllers.get(object); if (!controller) return; controllers.delete(object);
    for (const entry of controller.entries) try {
      if (entry.mesh.material === entry.lastMaterial) entry.mesh.material = entry.initialMaterial;
    } catch (error) { if (!failed) { failed = true; failure = error; } }
  });
  if (failed) throw failure;
}
