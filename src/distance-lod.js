import { lodBoundary, lodUnit, lodView, referenceViewFactor, viewDepth } from './lod-metric.js';
import * as THREE from 'three';
import { PixelLOD } from './pixel-lod.js';
import { check } from './xml.js';
import { ogreWorldPosition, ogreCameraWorldPosition } from './camera.js';

/**
 * Mesh LOD using OGRE's default bounding-box or bounding-sphere distance metric.
 * Native level distances retain user thresholds; comparison squares them once.
 * Bounds/radius describe the base mesh around its local origin and are serialized
 * in userData for native cloning. Deformed geometry requires explicit bound edits.
 * Empty source meshes retain null-box constructor endpoints and radius zero.
 * ogreLodBoundsNull marks endpoints that must not transform, following the source
 * AxisAlignedBox null behavior; populated meshes keep ordinary world bounds.
 * The inherited guarded raycast visits only the camera-selected level: callers
 * must update/render with their intended camera before recursive intersection.
 * Reference-view scaling uses the effective camera. Animated bounds require explicit edits.
 * @extends PixelLOD
 */
export class DistanceLOD extends PixelLOD {
  /**
   * Compute source squared distance, clamped to zero and divided by camera bias.
   * distance_box measures distance to the world-transformed base AABB;
   * distance_sphere subtracts the squared scaled origin-centred bounding radius
   * from squared camera-to-node distance (not distance minus radius).
   * userData.ogreLodCamera selects a separate camera; its ogreLodBias defaults to
   * one. Zoom affects reference-view scaling only. Values use squared XML
   * units, including for controllers in converted batch regions. World matrices
   * must be current; no geometry or selection is changed by this calculation.
   * @param {THREE.Camera} camera - Active render camera.
   * @returns {number} Finite nonnegative biased squared distance.
   * @throws {OgreMaxError} For invalid camera, strategy, bounds, bias or overflow.
   */
  coverage(camera) {
    const lodCamera = lodView(camera);
    const bias = lodCamera.userData.ogreLodBias ?? 1;
    check(Number.isFinite(bias) && bias > 0, 'Invalid distance LOD bias');
    const unit = lodUnit(this);
    let squared;
    if (this.userData.ogreLodStrategy === 'distance_box') {
      const bounds = this.userData.ogreLodBounds;
      check(Array.isArray(bounds?.min) && bounds.min.length === 3 && Array.isArray(bounds.max) && bounds.max.length === 3 &&
        [...bounds.min, ...bounds.max].every(Number.isFinite), 'Invalid distance LOD box');
      const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
      check(!box.isEmpty(), 'Empty distance LOD box');
      const nullBounds = this.userData.ogreLodBoundsNull ?? false;
      check(typeof nullBounds === 'boolean', 'Invalid distance LOD null bounds marker');
      if (!nullBounds) box.applyMatrix4(this.matrixWorld);
      check([...box.min, ...box.max].every(Number.isFinite), 'Distance LOD world box overflows');
      const eye = ogreCameraWorldPosition(lodCamera);
      if (nullBounds) { box.min.multiplyScalar(unit); box.max.multiplyScalar(unit); }
      squared = box.clampPoint(eye, new THREE.Vector3()).distanceToSquared(eye);
    } else {
      check(this.userData.ogreLodStrategy === 'distance_sphere', 'Unknown distance LOD strategy', 'E_UNSUPPORTED');
      const radius = this.userData.ogreLodRadius * this.matrixWorld.getMaxScaleOnAxis();
      check(Number.isFinite(radius) && radius >= 0, 'Invalid distance LOD radius');
      squared = viewDepth(lodCamera)(ogreWorldPosition(this)) - radius * radius;
    }
    check(Number.isFinite(squared), 'Distance LOD metric overflows');
    const value = Math.max(0, squared) / unit / unit * referenceViewFactor(lodCamera) / bias;
    check(Number.isFinite(value), 'Distance LOD biased metric overflows');
    return value;
  }

  /**
   * Select one level using source threshold equality and no native hysteresis.
   * Validation precedes all visibility/current-level writes; invalid live edits
   * preserve the previous selection and can recover on a corrected update.
   * WebGLRenderer invokes this through its native LOD update interface.
   * @param {THREE.Camera} camera - Camera used for the current frame.
   * @returns {void}
   * @throws {OgreMaxError} For invalid metrics or nonfinite/negative thresholds.
   */
  update(camera) {
    const value = lodBoundary(this.coverage(camera));
    const thresholds = Array.from(this.levels, (level, index) => {
      check(level && Number.isFinite(level.distance * level.distance) && (index === 0 ? level.distance === 0 : level.distance > 0), 'Invalid distance LOD threshold');
      check(index === 0 || level.distance > this.levels[index - 1].distance, 'Distance LOD thresholds must increase');
      return lodBoundary(level.distance * level.distance);
    });
    let selected = 0;
    for (let i = 1; i < thresholds.length; i++) if (value >= thresholds[i]) selected = i;
    this.selectLevel(selected);
  }
}
