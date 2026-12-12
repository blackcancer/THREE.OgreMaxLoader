import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Intersect the current CPU vertex deformation of a native drawable.
 * Native r160 Point/Line raycasters read base position attributes, unlike Mesh's
 * vertex evaluator. An independently owned CPU-only snapshot makes their normal
 * index/drawRange/threshold/near/far rules apply to the visible pose, including
 * adjacency-converted indices. Float64 positions retain evaluator precision;
 * these temporary attributes are never submitted to WebGL. Triangle picking
 * also discards the snapshot's optional box: XML geometry bounds predate morph streams,
 * and native skeletal bounds can remain cached after a later pose. Native Mesh
 * intersection still supplies face/group/side/UV/normal and near/far semantics.
 * The proxy reads already evaluated positions without applying morphs or bones
 * twice. Morph attributes are
 * removed from the snapshot to avoid deforming its bounds a second time.
 * Source buffers, bounds, morph influences, material and graph remain unchanged.
 * Hit publication is staged: evaluation/intersection/cleanup failure cannot append
 * proxy identities or partial hits to the caller's existing list. Every successful
 * hit identifies the original drawable. The snapshot is disposed once on success
 * or failure; a throwing disposal observer never replaces an earlier failure,
 * including a thrown undefined. No cached pose can become stale after animation.
 * @param {THREE.Object3D} object - Mesh/point/line with getVertexPosition(index,target).
 * @param {THREE.Raycaster} raycaster - Native ray and family-specific thresholds.
 * @param {object[]} intersections - Caller-owned hit list, appended on success.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for invalid drawable/position layout and E_RANGE
 * for nonfinite evaluated vertices, before publishing any new intersection.
 * E_RUNTIME rejects a clone that aliases its source rather than disposing it.
 * @throws {*} Original evaluation, native raycast or hit-publication failure;
 * otherwise a snapshot cleanup failure.
 * @internal
 */
export function raycastDeformedPrimitive(object, raycaster, intersections) {
  check((object?.isPoints || object?.isLine || object?.isMesh) && typeof object.getVertexPosition === 'function',
    'Deformed raycast requires a drawable vertex evaluator');
  const position = object.geometry?.getAttribute('position');
  check(position?.itemSize === 3 && Number.isSafeInteger(position.count) && position.count >= 0,
    'Deformed raycast requires three-component positions');
  const geometry = object.geometry.clone();
  check(geometry?.isBufferGeometry && geometry !== object.geometry,
    'Deformed raycast snapshot must be independent', 'E_RUNTIME');
  let failed = false, failure;
  const hits = [];
  try {
    const values = new Float64Array(position.count * 3), vertex = new THREE.Vector3();
    for (let index = 0; index < position.count; index++) {
      object.getVertexPosition(index, vertex);
      check(Number.isFinite(vertex.x) && Number.isFinite(vertex.y) && Number.isFinite(vertex.z),
        'Deformed raycast vertex is nonfinite', 'E_RANGE');
      vertex.toArray(values, index * 3);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
    geometry.morphAttributes = {};
    geometry.computeBoundingSphere();
    // A copied optional box can describe the rest pose. The fresh sphere is
    // sufficient native broad-phase protection; no stale box may reject a hit.
    if (object.isMesh) geometry.boundingBox = null;
    const proxy = Object.create(object); proxy.geometry = geometry;
    // Native triangle intersection calls the object's evaluator. The snapshot
    // is already posed, so a skeletal evaluator must not transform it again.
    proxy.getVertexPosition = THREE.Mesh.prototype.getVertexPosition;
    const Type = object.isPoints ? THREE.Points : object.isLine ? THREE.Line : THREE.Mesh;
    Type.prototype.raycast.call(proxy, raycaster, hits);
    for (const hit of hits) hit.object = object;
  } catch (cause) { failed = true; failure = cause; }
  try { geometry.dispose(); } catch (cause) { if (!failed) { failed = true; failure = cause; } }
  if (failed) throw failure;
  for (const hit of hits) intersections.push(hit);
}
