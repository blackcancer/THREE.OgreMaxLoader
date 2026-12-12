import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { customParameterDrawLocal } from './custom-parameters.js';
import { applyStaticTransform } from './static-transform.js';
import { check } from './xml.js';

/**
 * Test whether two triangle surfaces can share one OGRE-style static draw.
 * A draw has one material and one set of visibility, shadow, query and distance
 * states. Incompatible vertex layouts and draw ranges must not be widened.
 * @param {THREE.Mesh} left - Existing member of a candidate batch.
 * @param {THREE.Mesh} right - Additional candidate.
 * @returns {boolean} Whether a single native draw preserves their render states.
 */
function compatible(left, right) {
  if (left.material !== right.material || left.castShadow !== right.castShadow ||
      left.receiveShadow !== right.receiveShadow || left.layers.mask !== right.layers.mask ||
      left.renderOrder !== right.renderOrder || left.frustumCulled !== right.frustumCulled ||
      left.userData.ogreQueryFlags !== right.userData.ogreQueryFlags ||
      left.userData.ogreRenderingDistance !== right.userData.ogreRenderingDistance) return false;
  const a = left.geometry, b = right.geometry;
  if (Boolean(a.index) !== Boolean(b.index) || a.morphTargetsRelative !== b.morphTargetsRelative) return false;
  const names = Object.keys(a.attributes);
  if (names.length !== Object.keys(b.attributes).length) return false;
  for (const name of names) {
    const x = a.attributes[name], y = b.attributes[name];
    if (!y || x.itemSize !== y.itemSize || x.normalized !== y.normalized ||
        x.gpuType !== y.gpuType || x.array.constructor !== y.array.constructor) return false;
  }
  return true;
}

/**
 * Consolidate compatible DotScene `entity/@static` or explicit OgreMax static
 * region surfaces after their world transforms have been baked. Source holders
 * stay in the graph for metadata but
 * their renderables become invisible. The merged surface is in group-local space,
 * so it also works when a caller later transforms the entire static group.
 * Distinct materials, render flags, primitive types and vertex schemas remain
 * separate draws, as required by OGRE static geometry.
 * Custom-parameter uniform libraries retain individual native draws, including
 * bindings declared only in extra passes or RTT schemes. Distinct renderable
 * vectors cannot be represented by one uniform on a merged surface. Their XML
 * parent scopes and live vector replacements remain intact without shader edits.
 * @param {THREE.Group} group - Named DotScene static manager or explicit region owner.
 * @param {object} context - Resource transaction with retain(Object3D).
 * @param {function(THREE.Mesh): boolean} [accept=()=>true] - Optional region selector.
 * @returns {number} Number of merged draws created.
 * @throws {OgreMaxError} Invalid/overflowing static transforms or failed merge.
 * @throws {*} First build or cleanup failure after every temporary geometry is
 * released; an unpublished merged result is also released on cleanup failure.
 */
export function mergeStaticGroup(group, context, accept = () => true) {
  group.updateWorldMatrix(true, true);
  const candidates = [];
  group.traverseVisible(object => {
    // Implicit entity batches retain their resource's camera-selected LOD graph.
    // Moving a visible level to the manager root would bypass later selection.
    for (let parent = object.parent; parent && parent !== group; parent = parent.parent) if (parent.isLOD) return;
    if (object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay &&
        !Array.isArray(object.material) && !customParameterDrawLocal(object.material) && object.geometry?.attributes.position &&
        object.geometry.groups.length === 0 && object.geometry.drawRange.start === 0 &&
        object.geometry.drawRange.count === Infinity && Object.keys(object.geometry.morphAttributes).length === 0 &&
        Object.values(object.geometry.attributes).every(attribute => !attribute.isInterleavedBufferAttribute) && accept(object)) candidates.push(object);
  });
  const batches = [];
  for (const object of candidates) {
    let batch = batches.find(members => compatible(members[0], object));
    if (!batch) { batch = []; batches.push(batch); }
    batch.push(object);
  }
  const inverse = group.matrixWorld.clone().invert();
  let mergedCount = 0;
  for (const members of batches) {
    if (members.length < 2) continue;
    const geometries = [];
    let geometry, failure, failed = false;
    try {
      for (const object of members) {
        const snapshot = object.geometry.clone(); geometries.push(snapshot);
        applyStaticTransform(snapshot, new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
      }
      geometry = mergeGeometries(geometries);
      check(geometry, 'Static geometry merge failed', 'E_RUNTIME');
    }
    catch (error) { failure = error; failed = true; }
    finally {
      for (const source of geometries) {
        try { source.dispose(); } catch (error) { if (!failed) { failure = error; failed = true; } }
      }
    }
    if (failed) {
      try { geometry?.dispose(); } catch { /* Preserve the initial build/cleanup error. */ }
      throw failure;
    }
    const first = members[0];
    const mesh = new THREE.Mesh(geometry, first.material);
    mesh.name = `${group.name}:merged:${mergedCount}`;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.layers.mask = first.layers.mask;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = first.frustumCulled;
    mesh.userData = {
      ogreBatch: first.userData.ogreBatch ?? group.userData.ogreDotSceneBatch?.name,
      ogreBatchRegion: first.userData.ogreBatchRegion,
      ogreQueryFlags: first.userData.ogreQueryFlags,
      ogreRenderingDistance: first.userData.ogreRenderingDistance,
      ogreStaticSources: members.map(object => {
        let holder = object;
        while (holder.parent && holder.parent !== group) holder = holder.parent;
        return holder.name;
      })
    };
    for (const member of members) member.visible = false;
    group.add(mesh);
    context.retain(mesh);
    mergedCount++;
  }
  return mergedCount;
}
