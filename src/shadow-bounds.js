import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Test a nonempty AABB against inward-facing view planes. Each plane uses the
 * box support vertex farthest along its normal, retaining tangent boxes.
 * @param {THREE.Box3} box - Bounding box in the planes' coordinate space.
 * @param {THREE.Plane[]} planes - Normalized inward view or wedge planes.
 * @returns {boolean} Whether the box is a candidate for this volume.
 * @internal
 */
export function intersectsShadowPlanes(box, planes) {
  return !box.isEmpty() && planes.every(plane => {
    const { x, y, z } = plane.normal;
    return x * (x >= 0 ? box.max.x : box.min.x) + y * (y >= 0 ? box.max.y : box.min.y)
      + z * (z >= 0 ? box.max.z : box.min.z) + plane.constant >= 0;
  });
}

/**
 * Measure only one renderable's current world-space vertices for shadow-focus
 * fitting. Unlike `Box3.setFromObject`, this never includes child renderables
 * or trusts a cached `InstancedMesh.boundingBox` after `setMatrixAt`. Mesh
 * vertices are sampled through Three.js `getVertexPosition`, so morph and
 * skeletal poses are included. Instanced transforms are read every call; no
 * application-owned bounds or geometry are changed. Every declared vertex is
 * included, even if a draw range currently omits it, for conservative culling.
 *
 * The caller must update the scene's bone/world matrices before sampling.
 * @param {THREE.Object3D} object Renderable with BufferGeometry.
 * @returns {THREE.Box3} Empty if no position vertices or zero instances.
 * @throws {OgreMaxError} For malformed positions or transforms.
 * @internal
 */
export function shadowRenderableBounds(object) {
  check(object?.geometry?.isBufferGeometry && object.matrixWorld?.isMatrix4,
    'Focused shadow object requires BufferGeometry and a world matrix');
  const bounds = new THREE.Box3();
  const position = object.geometry.getAttribute('position');
  if (!position) return bounds;
  const vertex = new THREE.Vector3();
  const instance = new THREE.Matrix4();
  const instances = object.isInstancedMesh ? object.count : 1;
  check(Number.isSafeInteger(instances) && instances >= 0, 'Invalid focused shadow instance count', 'E_RANGE');
  for (let i = 0; i < instances; i++) {
    if (object.isInstancedMesh) object.getMatrixAt(i, instance);
    const world = object.isInstancedMesh ? object.matrixWorld.clone().multiply(instance) : object.matrixWorld;
    check(world.elements.every(Number.isFinite), 'Nonfinite focused shadow transform');
    for (let vertexIndex = 0; vertexIndex < position.count; vertexIndex++) {
      if (typeof object.getVertexPosition === 'function') object.getVertexPosition(vertexIndex, vertex);
      else vertex.fromBufferAttribute(position, vertexIndex);
      vertex.applyMatrix4(world);
      check([...vertex].every(Number.isFinite), 'Nonfinite focused shadow vertex');
      bounds.expandByPoint(vertex);
    }
  }
  return bounds;
}
