import * as THREE from 'three';
import { check } from './xml.js';
import { readPlaneValues } from './scene.js';
import { readBillboardValues } from './billboards.js';
import { objectData } from './object-data.js';
import { renderFlags } from './render-flags.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

/**
 * Validate source planes/billboards before targets, archives or material I/O.
 * Shared CPU-only decoders supply the actual constructor values; no geometry,
 * material, texture, native light/shadow or adapter is allocated/invoked.
 * Known node/model/entity attachment edges are traversed iteratively. Opaque
 * unknown subtrees and manager-member ignored attachments do not gain effects.
 * Model attachment replacement is selected/validated by its preceding workflow.
 * Plane combined corner positions are checked against Float32 before allocation.
 * Billboard resource-dependent source opacity/program behavior remains a later
 * stage; preflight never resolves caller materials or reads template resources.
 * @param {Element} root - Scene or synthetic model root, never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {WeakSet<Element>} Checked identities for exactly-once diagnostics.
 * @throws {OgreMaxError} Shared decoder/grammar/data errors; E_FORMAT for
 * combined plane corner overflow. Invalid data rejects before external effects.
 * @internal
 */
export function validateDrawables(root, context) {
  const checked = new WeakSet();
  for (const { node } of sceneXMLGraph(root, true)) {
    if (!['plane', 'billboardSet'].includes(node.nodeName)) continue;
    if (node.nodeName === 'plane') {
      const values = readPlaneValues(node, context);
      const matrix = values.up && !values.defaultUpFallback
        ? new THREE.Matrix4().makeBasis(values.right, values.up, values.normal)
        : new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), values.normal));
      for (const x of [-values.width / 2, values.width / 2]) for (const y of [-values.height / 2, values.height / 2]) {
        // Native PlaneGeometry stores base/rotated/translated positions in
        // Float32 at each separate operation; preserve that staging here.
        const corner = new THREE.Vector3(Math.fround(x), Math.fround(y), 0).applyMatrix4(matrix);
        corner.set(Math.fround(corner.x), Math.fround(corner.y), Math.fround(corner.z)).add(values.position);
        check(corner.toArray().every(value => Number.isFinite(Math.fround(value))), 'Plane vertex position overflows float32');
      }
      objectData(node, { userData: {} }, context);
      renderFlags(node, new THREE.Object3D(), context);
    } else readBillboardValues(node, context);
    checked.add(node);
  }
  return checked;
}

/**
 * Keep resource/prototype behavior while suppressing duplicate preflight warnings.
 * Strict validation remains enabled. Unseen/deferred XML uses its original
 * diagnostic collector; only identities that already passed preflight get a
 * separate collector during construction. DOM mutation across loading callbacks
 * is not a supported preflight/constructor consistency contract.
 * @param {object} context - Original resource context, never mutated.
 * @param {WeakSet<Element>|WeakMap<Element, object>} checked - Successfully preflighted XML identities.
 * @param {Element} node - Definition being constructed.
 * @returns {object} Original or read-through diagnostic-isolated context.
 * @internal
 */
export function drawableContext(context, checked, node) {
  if (!checked.has(node)) return context;
  const result = Object.create(context); result.diagnostics = [];
  return result;
}
