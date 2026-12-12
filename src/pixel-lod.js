import { lodBoundary, lodUnit, lodView, viewDepth } from './lod-metric.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { ogreWorldPosition } from './camera.js';
import { lodViewport } from './lod-viewport.js';

/** Original-resource selection hooks, not copied through native userData. @internal */
const selectionHandlers = new WeakMap();

/**
 * Register a CPU planner for original-resource level selection. Its returned
 * commit runs only after successful planning; ordinary native clones have no
 * implicit resource ownership or attachment/state controller.
 * @param {PixelLOD} lod - Original constructed controller.
 * @param {Function} prepare - Selected index to synchronous commit function.
 * @returns {void}
 * @internal
 */
export function setLODSelectionHandler(lod, prepare) { selectionHandlers.set(lod, prepare); }

/**
 * Native Three.js LOD using OGRE projected bounding-sphere area.
 * Level distances store reciprocal XML thresholds so native ordering is retained.
 * Absolute counts obtain physical dimensions from renderOgreScene/RTT scopes;
 * direct native/manual rendering uses camera.userData.ogreViewport instead.
 * All metrics use the effective ogreLodCamera reference, including projection
 * and viewport. Invalid metrics/thresholds reject before changing selection.
 * @extends THREE.LOD
 */
export class PixelLOD extends THREE.LOD {
  /**
   * Add a level and restrict recursive raycasting to the currently selected level.
   * Three.js r160 raycasting ignores visibility, so each descendant is guarded.
   * @param {THREE.Object3D} object - Level graph.
   * @param {number} distance - Reciprocal threshold (zero for base level).
   * @param {number} [hysteresis=0] - Native LOD metadata; pixel selection is exact.
   * @returns {PixelLOD} This instance.
   */
  addLevel(object, distance, hysteresis = 0) {
    super.addLevel(object, distance, hysteresis);
    object.traverse(descendant => {
      const original = descendant.raycast;
      descendant.raycast = function(raycaster, intersections) {
        let current = this;
        while (current.parent) {
          const parent = current.parent;
          if (parent instanceof PixelLOD && parent.levels[parent.getCurrentLevel()].object !== current) return;
          current = parent;
        }
        original.call(this, raycaster, intersections);
      };
    });
    return this;
  }

  /**
   * Leave intersection traversal to Raycaster's recursive graph walk.
   * Unlike distance LOD, a pixel LOD cannot infer screen coverage from a ray.
   * Call update(camera) first; use intersectObject(lod, true) to visit geometry.
   * @returns {void}
   */
  raycast() {}

  /**
   * Publish a validated camera selection and its resource attachment policy.
   * Private selection planning precedes all visibility/current-level changes.
   * @param {number} selected - Validated level index.
   * @returns {void}
   * @internal
   */
  selectLevel(selected) {
    check(Number.isInteger(selected) && selected >= 0 && selected < this.levels.length,
      'Invalid LOD selection index', 'E_RANGE');
    check(Array.from(this.levels).every(level => level?.object?.isObject3D && typeof level.object.visible === 'boolean'),
      'Invalid LOD level visibility', 'E_RUNTIME');
    const commit = selectionHandlers.get(this)?.(selected);
    this._currentLevel = selected;
    for (let i = 0; i < this.levels.length; i++) this.levels[i].object.visible = i === selected;
    commit?.();
  }

  /**
   * Estimate screen coverage using OGRE's projection formula.
   * World matrices and the camera projection must be current.
   * Coincident perspective views and tiny orthographic windows follow OGRE's default Float32 epsilon and
   * return the base sentinel Infinity; other overflow rejects. Camera bias is
   * intentionally not applied by this source pixel metric. Manual matrices are
   * respected by the source-derived position helper, including raw RTT carriers.
   * @param {THREE.Camera} camera - Perspective or orthographic render camera.
   * @returns {number} Projected area as viewport ratio or absolute pixel count.
   * @throws {OgreMaxError} For invalid camera/strategy/radius/projection/distance,
   * missing viewport dimensions or non-coincident numeric overflow.
   */
  coverage(camera) {
    camera = lodView(camera);
    check(camera?.isCamera && (camera.isPerspectiveCamera || camera.isOrthographicCamera), 'Pixel LOD needs a perspective or orthographic camera');
    check(['pixel_count', 'screen_ratio_pixel_count'].includes(this.userData.ogreLodStrategy),
      'Unknown pixel LOD strategy', 'E_UNSUPPORTED');
    const radius = this.userData.ogreLodRadius * this.matrixWorld.getMaxScaleOnAxis();
    check(Number.isFinite(radius) && radius >= 0, 'Invalid pixel LOD radius');
    const projection = camera.projectionMatrix.elements;
    check(Number.isFinite(projection[0]) && Number.isFinite(projection[5]) && projection[0] !== 0 && projection[5] !== 0,
      'Invalid pixel LOD projection');
    let area = Math.PI * radius * radius * Math.abs(projection[0] * projection[5]) / 4;
    check(Number.isFinite(area), 'Pixel LOD projected area overflows');
    let coincident = false;
    if (camera.isPerspectiveCamera) {
      const distance = viewDepth(camera)(ogreWorldPosition(this));
      check(Number.isFinite(distance), 'Pixel LOD camera distance overflows');
      // OGRE default Real is Float32; near-coincident cameras use the base value.
      coincident = distance <= 2 ** -23 * lodUnit(this) ** 2;
      area = coincident ? Infinity : area / distance;
    } else {
      const windowArea = 4 / Math.abs(projection[0] * projection[5]);
      coincident = windowArea <= 2 ** -23 * lodUnit(this) ** 2;
      if (coincident) area = Infinity;
    }
    if (this.userData.ogreLodStrategy === 'pixel_count') {
      const viewport = lodViewport(camera);
      area *= viewport.width * viewport.height;
    }
    check(coincident || Number.isFinite(area), 'Pixel LOD coverage overflows');
    return area;
  }

  /**
   * Select exactly one level; equality selects the lower-detail level like OGRE.
   * Called automatically by WebGLRenderer through the standard LOD interface.
   * @param {THREE.Camera} camera - Active camera with current world/projection matrices.
   * @returns {void}
   * @throws {OgreMaxError} Invalid metrics, sparse/unordered thresholds or level
   * visibility, before publishing a new selection.
   */
  update(camera) {
    const value = lodBoundary(this.coverage(camera));
    const thresholds = Array.from(this.levels, (level, index) => {
      check(level && Number.isFinite(level.distance) && (index === 0 ? level.distance === 0 : level.distance > 0)
        && (index === 0 || Number.isFinite(1 / level.distance)), 'Invalid pixel LOD threshold');
      check(index === 0 || level.distance > this.levels[index - 1].distance, 'Pixel LOD thresholds must increase');
      return index === 0 ? Infinity : lodBoundary(1 / level.distance);
    });
    let selected = 0;
    for (let i = 1; i < thresholds.length; i++) {
      if (value <= thresholds[i]) selected = i;
    }
    this.selectLevel(selected);
  }
}
