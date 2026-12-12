import * as THREE from 'three';
import { raycastDeformedPrimitive } from './deformed-raycast.js';
import { copyMorph, updateMorphTargets, vertexPosition } from './vertex-drawable.js';

/**
 * Native GPU-skinned line topology using Three.js's basic-material skin chunks.
 * Skeleton binding, animation and bounds retain SkinnedMesh behavior, while draw
 * dispatch uses line segments or a line strip instead of triangles.
 * @extends THREE.SkinnedMesh
 */
export class SkinnedLine extends THREE.SkinnedMesh {
  /**
   * @param {THREE.BufferGeometry} geometry - Weighted line geometry.
   * @param {THREE.Material} material - Native line-compatible material.
   * @param {boolean} [segments=true] - Independent segments, otherwise a strip.
   */
  constructor(geometry, material, segments = true) {
    super(geometry, material);
    this.isMesh = false;
    this.isLine = true;
    this.isLineSegments = segments;
    this.type = 'SkinnedLine';
  }

  /**
   * Initialize native morph slots while retaining literal prototype-like names.
   * SkinnedPoints inherits the same name-safe initialization.
   * @returns {void}
   * @throws {*} Native malformed morph-attribute initialization failure.
   */
  updateMorphTargets() { updateMorphTargets(this); }

  /**
   * Copy line topology, native skeleton binding and geometry, plus independent
   * current morph values/dictionary. Literal __proto__ names survive copying;
   * copying a static binding clears any previous animated destination fields.
   * @param {SkinnedLine} source - Source object.
   * @param {boolean} [recursive=true] - Whether to clone descendants.
   * @returns {SkinnedLine} This instance.
   */
  copy(source, recursive = true) {
    super.copy(source, recursive);
    copyMorph(this, source);
    this.isLineSegments = source.isLineSegments;
    return this;
  }

  /**
   * Evaluate a source local vertex through native morph and skeleton binding.
   * SkinnedPoints inherits the same checked original-ID evaluator.
   * @param {number} index - Safe source vertex ID within position count.
   * @param {THREE.Vector3} target - Mutable caller destination.
   * @returns {THREE.Vector3} The supplied destination.
   * @throws {OgreMaxError} Invalid ID/target or nonfinite deformation.
   * @throws {*} Native binding failure for an unbound/malformed skeleton.
   */
  getVertexPosition(index, target) { return vertexPosition(this, index, target); }

  /**
   * Intersect current skinned/morphed line vertices using native line thresholds.
   * The shared point/line CPU-only snapshot retains evaluator precision and is
   * disposed even if native raycast throws. Source buffers/bounds are never
   * modified; hits are staged and identify this object. An earlier failure stays
   * primary even when cleanup also throws.
   * @param {THREE.Raycaster} raycaster - Ray and line threshold.
   * @param {object[]} intersections - Mutable hit array.
   * @returns {void}
   */
  raycast(raycaster, intersections) {
    raycastDeformedPrimitive(this, raycaster, intersections);
  }
}
