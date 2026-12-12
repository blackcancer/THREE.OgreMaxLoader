import * as THREE from 'three';
import { check } from './xml.js';
import { raycastDeformedPrimitive } from './deformed-raycast.js';

/**
 * Evaluate native absolute/relative morph positions and optional skeletal binding.
 * The native Mesh algorithm reads unchanged source IDs and active influence
 * arrays; it does not require triangle draw dispatch. Bound skeletal triangles
 * use the native SkinnedMesh evaluator; SkinnedLine/SkinnedPoints keep their own
 * bone-aware evaluator. Caller target is returned
 * by identity; neither source attributes nor influences are changed.
 * @param {THREE.Object3D} object - Native drawable with a position attribute.
 * @param {number} index - Nonnegative safe source vertex ID below position count.
 * @param {THREE.Vector3} target - Mutable caller vector receiving local position.
 * @returns {THREE.Vector3} The supplied target, containing current deformation.
 * @throws {OgreMaxError} E_RANGE for invalid IDs/nonfinite evaluation and E_FORMAT
 * for a non-Vector3 destination.
 * @internal
 */
export function vertexPosition(object, index, target) {
  check(Number.isSafeInteger(index) && index >= 0 && index < (object.geometry?.attributes.position?.count ?? 0),
    'Vertex index outside source positions', 'E_RANGE');
  check(target?.isVector3, 'Vertex evaluation requires a Vector3');
  const Type = object.isSkinnedMesh ? THREE.SkinnedMesh : THREE.Mesh;
  Type.prototype.getVertexPosition.call(object, index, target);
  check(Number.isFinite(target.x) && Number.isFinite(target.y) && Number.isFinite(target.z),
    'Vertex deformation is nonfinite', 'E_RANGE');
  return target;
}

/**
 * Whether native base-position raycasting would omit a live morph stream.
 * Zero active influence values still qualify: later updates may change them.
 * @param {THREE.Object3D} object - Source drawable.
 * @returns {boolean} True for a nonempty position-morph/influence binding.
 * @internal
 */
function morphed(object) {
  return !!(object.geometry?.morphAttributes.position?.length && object.morphTargetInfluences?.length);
}

/**
 * Copy independent morph values/dictionary and clear stale destination state.
 * Native r160 Point/Line.copy omits these fields; Mesh.copy does not clear them
 * when copying a static source, and Object.assign treats __proto__ specially.
 * Geometry stays shared like native Mesh.copy, while morph values are detached.
 * Copying a static source clears any previous animated destination state.
 * Original resource controllers/animation clocks are not transferred.
 * @param {THREE.Object3D} target - Destination already copied by its native base.
 * @param {THREE.Object3D} source - Source point/line, animated or static.
 * @returns {void}
 * @internal
 */
export function copyMorph(target, source) {
  if (source.morphTargetInfluences !== undefined) target.morphTargetInfluences = source.morphTargetInfluences.slice();
  else delete target.morphTargetInfluences;
  if (source.morphTargetDictionary !== undefined) target.morphTargetDictionary = { ...source.morphTargetDictionary };
  else delete target.morphTargetDictionary;
}

/**
 * Initialize native morph values with literal, prototype-safe target names.
 * Native assignment into a plain dictionary loses a valid '__proto__' name.
 * Object.fromEntries retains it as an own data property without changing the
 * dictionary prototype. Native slot order, unnamed-slot numeric fallback,
 * last duplicate-name winner and influence reset behavior are unchanged.
 * Empty/undefined morph families retain native initialization semantics.
 * @param {THREE.Object3D} object - Native drawable with morph attributes.
 * @returns {void}
 * @throws {*} Native malformed-geometry/attribute initialization failure.
 * @internal
 */
export function updateMorphTargets(object) {
  THREE.Mesh.prototype.updateMorphTargets.call(object);
  const attributes = object.geometry.morphAttributes[Object.keys(object.geometry.morphAttributes)[0]];
  if (attributes !== undefined) {
    object.morphTargetDictionary = Object.fromEntries(attributes.map((attribute, index) => [attribute.name || String(index), index]));
  }
}

/**
 * Native triangle rendering with picking bounds evaluated in the current pose.
 * XML base bounds remain unchanged for source culling/query policy. Native Mesh
 * rendering/JSON type, material groups and vertex IDs are retained. Picking uses
 * a temporary CPU snapshot rather than stale rest-pose geometry bounds; native
 * face, sidedness, UV/normal interpolation, drawRange and distance rules remain.
 * Static objects use ordinary Mesh picking. Native clone/copy retains independent
 * current morph state but does not transfer loader-owned resource controllers.
 * @extends THREE.Mesh
 * @internal
 */
export class VertexMesh extends THREE.Mesh {
  /**
   * @param {THREE.BufferGeometry} [geometry] - Original triangle geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Native material binding.
   */
  constructor(geometry, material) { super(geometry, material); }

  /**
   * Reset native morph influences and preserve literal source target names.
   * @returns {void}
   * @throws {*} Native malformed morph-attribute failure.
   */
  updateMorphTargets() { updateMorphTargets(this); }

  /**
   * Copy native triangle state and independent, prototype-safe morph bindings.
   * A static source clears previously animated destination fields.
   * @param {THREE.Mesh} source - Native triangle object.
   * @param {boolean} [recursive=true] - Whether to copy descendants.
   * @returns {VertexMesh} This object.
   */
  copy(source, recursive = true) {
    super.copy(source, recursive);
    copyMorph(this, source);
    return this;
  }

  /**
   * Evaluate the current local morph position, retaining original source IDs.
   * @param {number} index - Safe source vertex ID within position count.
   * @param {THREE.Vector3} target - Mutable caller destination.
   * @returns {THREE.Vector3} The supplied destination.
   * @throws {OgreMaxError} Invalid ID/target or nonfinite deformation.
   */
  getVertexPosition(index, target) { return vertexPosition(this, index, target); }

  /**
   * Intersect animated triangles using current positions/bounds without editing
   * their shared base geometry. An undefined material retains native no-hit behavior.
   * @param {THREE.Raycaster} raycaster - Native ray, near and far distances.
   * @param {object[]} intersections - Mutable caller hit list.
   * @returns {void}
   * @throws {*} Original evaluation/intersection/cleanup failure.
   */
  raycast(raycaster, intersections) {
    if (this.material === undefined) return;
    if (morphed(this)) raycastDeformedPrimitive(this, raycaster, intersections);
    else super.raycast(raycaster, intersections);
  }
}

/**
 * Native bound skeletal triangles with uncached current-pose CPU picking.
 * Bone binding, rendering, native type and clone skeleton-sharing stay standard.
 * The picking snapshot is already morphed/skinned, so proxy triangle evaluation
 * never applies either deformation twice. Source object/geometry bounds, source
 * buffers and current bone/morph state are not changed by picking.
 * Native ObjectLoader does not restore this executable bridge from JSON.
 * @extends THREE.SkinnedMesh
 * @internal
 */
export class VertexSkinnedMesh extends THREE.SkinnedMesh {
  /**
   * @param {THREE.BufferGeometry} [geometry] - Weighted triangle geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Native material binding.
   */
  constructor(geometry, material) { super(geometry, material); }

  /**
   * Initialize native morph slots without losing prototype-like target names.
   * @returns {void}
   * @throws {*} Native malformed morph-attribute failure.
   */
  updateMorphTargets() { updateMorphTargets(this); }

  /**
   * Copy native skeleton/bind state and independent current morph values.
   * Source skeleton/geometry remain shared like native SkinnedMesh.copy.
   * @param {THREE.SkinnedMesh} source - Bound native skeletal triangles.
   * @param {boolean} [recursive=true] - Whether to copy descendants.
   * @returns {VertexSkinnedMesh} This object.
   */
  copy(source, recursive = true) {
    super.copy(source, recursive);
    copyMorph(this, source);
    return this;
  }

  /**
   * Evaluate original local vertex ID through native morph and bone binding.
   * @param {number} index - Safe source vertex ID within position count.
   * @param {THREE.Vector3} target - Mutable caller destination.
   * @returns {THREE.Vector3} The supplied destination.
   * @throws {OgreMaxError} Invalid ID/target or nonfinite deformation.
   * @throws {*} Native binding failure for an unbound or malformed skeleton.
   */
  getVertexPosition(index, target) { return vertexPosition(this, index, target); }

  /**
   * Intersect the current bone/morph pose without stale native cached bounds.
   * @param {THREE.Raycaster} raycaster - Native ray, near and far distances.
   * @param {object[]} intersections - Mutable caller hit list.
   * @returns {void}
   * @throws {*} Original evaluation/intersection/cleanup failure.
   */
  raycast(raycaster, intersections) {
    if (this.material !== undefined) raycastDeformedPrimitive(this, raycaster, intersections);
  }
}

/**
 * Native point dispatch with CPU morph evaluation and pose-aware intersection.
 * GPU attributes, materials, morph bindings and native Points JSON type remain
 * standard. Native clone/copy keeps this constructor and copies influence arrays;
 * original loader-owned generated/instance views explicitly share live arrays.
 * Native ObjectLoader JSON creates ordinary Points, not this executable bridge.
 * @extends THREE.Points
 * @internal
 */
export class VertexPoints extends THREE.Points {
  /**
   * @param {THREE.BufferGeometry} [geometry] - Source-order point geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Point-compatible binding.
   */
  constructor(geometry, material) { super(geometry, material); }

  /**
   * Initialize native point morph values with literal target-name properties.
   * @returns {void}
   * @throws {*} Native malformed morph-attribute failure.
   */
  updateMorphTargets() { updateMorphTargets(this); }

  /**
   * Copy native point data and independent current morph values, unlike native
   * r160 Points.copy which omits live influences and the morph dictionary.
   * @param {THREE.Points} source - Source points, animated or static.
   * @param {boolean} [recursive=true] - Whether to copy descendants.
   * @returns {VertexPoints} This instance.
   */
  copy(source, recursive = true) {
    super.copy(source, recursive);
    copyMorph(this, source);
    return this;
  }

  /**
   * Read the current local morph position without changing the source buffer.
   * @param {number} index - Original vertex ID.
   * @param {THREE.Vector3} target - Caller destination.
   * @returns {THREE.Vector3} The supplied target.
   * @throws {OgreMaxError} Invalid ID/target or nonfinite deformation.
   */
  getVertexPosition(index, target) { return vertexPosition(this, index, target); }

  /**
   * Use native picking for static points; evaluate active morph positions for
   * animated points, preserving native thresholds, indices and hit identity.
   * @param {THREE.Raycaster} raycaster - Native ray and point threshold.
   * @param {object[]} intersections - Mutable native hit list.
   * @returns {void}
   * @throws {*} Evaluation/intersection/cleanup failure; see shared raycast helper.
   */
  raycast(raycaster, intersections) {
    if (morphed(this)) raycastDeformedPrimitive(this, raycaster, intersections);
    else super.raycast(raycaster, intersections);
  }
}

/**
 * Native line/segment dispatch with CPU morph evaluation and pose-aware picking.
 * Converted adjacency indices remain authoritative; neighbors are never picked
 * as extra segments. Native Line/LineSegments JSON types and shader selection
 * remain unchanged. A plain ObjectLoader JSON import retains native rendering,
 * not this executable picking bridge or original resource controllers.
 * @extends THREE.Line
 * @internal
 */
export class VertexLine extends THREE.Line {
  /**
   * @param {THREE.BufferGeometry} [geometry] - Source-order line geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Line-compatible binding.
   * @param {boolean} [segments=true] - Independent segments, otherwise a strip.
   */
  constructor(geometry, material, segments = true) {
    super(geometry, material);
    this.isLineSegments = segments;
    this.type = segments ? 'LineSegments' : 'Line';
  }

  /**
   * Initialize native line morph values without special-name assignment loss.
   * @returns {void}
   * @throws {*} Native malformed morph-attribute failure.
   */
  updateMorphTargets() { updateMorphTargets(this); }

  /**
   * Preserve segment/strip dispatch through native clone/copy, including copying
   * a native Line whose optional isLineSegments marker is absent.
   * @param {THREE.Line} source - Source line/segment object.
   * @param {boolean} [recursive=true] - Whether to copy descendants.
   * @returns {VertexLine} This instance.
   */
  copy(source, recursive = true) {
    super.copy(source, recursive);
    copyMorph(this, source);
    this.isLineSegments = !!source.isLineSegments;
    this.type = this.isLineSegments ? 'LineSegments' : 'Line';
    return this;
  }

  /**
   * Read the current local morph position with original vertex IDs.
   * @param {number} index - Original vertex ID.
   * @param {THREE.Vector3} target - Caller destination.
   * @returns {THREE.Vector3} The supplied target.
   * @throws {OgreMaxError} Invalid ID/target or nonfinite deformation.
   */
  getVertexPosition(index, target) { return vertexPosition(this, index, target); }

  /**
   * Intersect static lines natively and animated lines in their current pose.
   * @param {THREE.Raycaster} raycaster - Native ray and line threshold.
   * @param {object[]} intersections - Mutable native hit list.
   * @returns {void}
   * @throws {*} Evaluation/intersection/cleanup failure; see shared raycast helper.
   */
  raycast(raycaster, intersections) {
    if (morphed(this)) raycastDeformedPrimitive(this, raycaster, intersections);
    else super.raycast(raycaster, intersections);
  }
}
