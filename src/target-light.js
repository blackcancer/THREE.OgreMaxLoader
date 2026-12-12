import * as THREE from 'three';
import { targetLightDirection } from './light-direction.js';
import { worldUpdate } from './world-update.js';
import { ogreWorldPosition } from './camera.js';
import { check } from './xml.js';

/**
 * Refresh the native target from an imported light's scale-free source direction.
 * A world translation avoids inverses of possibly singular parent scales. The
 * Native aiming uses a unit offset; raw magnitude remains in source metadata for
 * shadow algorithms. Component-wise division handles subnormal source normals.
 * Unrepresentable world target offsets reject instead of silently extinguishing
 * illumination. The local target position is not an illumination setter.
 * Detached targets and ordinary application lights keep native matrix semantics.
 * @param {THREE.Object3D} target - Owned native target, normally a light child.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for invalid direction or unrepresentable target.
 */
function updateSourceTarget(target) {
  const light = target.parent;
  if (!(light?.isDirectionalLight || light?.isSpotLight) || !Object.hasOwn(light.userData, 'ogreLightDirection')) return;
  const direction = targetLightDirection(light), length = Math.hypot(direction.x, direction.y, direction.z);
  direction.set(direction.x / length, direction.y / length, direction.z / length);
  const origin = new THREE.Vector3().setFromMatrixPosition(light.matrixWorld), position = origin.clone().add(direction);
  check(position.toArray().every(Number.isFinite) && position.distanceToSquared(origin) > 0, 'Unrepresentable native light target', 'E_FORMAT');
  target.matrixWorld.makeTranslation(position.x, position.y, position.z);
}

/**
 * Three.js target whose world position follows OGRE's orientation-only direction.
 * Source direction excludes parent scale and the movable light's local rotation.
 * Both native matrix-update APIs and target world-position queries are supported;
 * child transforms inherit the corrected matrix. Clone ownership is determined
 * by the new parent, with no captured source light or serialized executable data.
 * @extends THREE.Object3D
 * @internal
 */
export class OgreLightTarget extends THREE.Object3D {
  /** @inheritdoc */
  updateMatrixWorld(force) {
    super.updateMatrixWorld(force);
    updateSourceTarget(this);
    for (const child of this.children) child.updateMatrixWorld(true);
  }

  /** @inheritdoc */
  updateWorldMatrix(updateParents, updateChildren) {
    super.updateWorldMatrix(updateParents, false);
    updateSourceTarget(this);
    if (updateChildren) for (const child of this.children) child.updateWorldMatrix(false, true);
  }
}

/**
 * Retain native directional/spot identity, shadow resources and target ownership.
 * Native r160 light copy clones the target twice when it is also a child. This
 * implementation copies the ordinary light fields once, replaces the cloned
 * child with the actual target and honors recursive=false for both light types.
 * Application-owned non-target children retain ordinary Object3D.copy semantics.
 * A caller replacing the owned target with a native target deliberately leaves
 * this bridge; arbitrary target replacement and ObjectLoader rehydration are
 * not source-direction restoration contracts.
 * @param {Function} Base - Native Three.js directional or spot light constructor.
 * @returns {Function} Native-compatible imported light class.
 */
function sourceTargetLight(Base) {
  return class extends Base {
    /**
     * Initialize the native light and install its owned target as one child.
     * @param {...*} args - Native light constructor arguments.
     */
    constructor(...args) {
      super(...args);
      this.target = new OgreLightTarget();
      this.add(this.target);
    }

    /**
     * Copy light data, target and shadow into independent native resources.
     * @param {THREE.DirectionalLight|THREE.SpotLight} source - Compatible light.
     * @param {boolean} [recursive=true] - Copy application-owned descendants.
     * @returns {THREE.Light} This light.
     */
    copy(source, recursive = true) {
      this.remove(this.target);
      const offset = this.children.length;
      THREE.Light.prototype.copy.call(this, source, recursive);
      const targetIndex = source.children.indexOf(source.target);
      if (recursive && targetIndex !== -1) this.remove(this.children[offset + targetIndex]);
      this.target = source.target.clone();
      this.add(this.target);
      this.shadow = source.shadow.clone();
      if (this.isSpotLight) {
        this.distance = source.distance; this.angle = source.angle;
        this.penumbra = source.penumbra; this.decay = source.decay;
      }
      return this;
    }
  };
}

/** Native directional light with OGRE direction and clone-owned target. @extends THREE.DirectionalLight */
export class OgreDirectionalLight extends sourceTargetLight(THREE.DirectionalLight) {}

/** Native spotlight with OGRE direction and clone-owned target. @extends THREE.SpotLight */
export class OgreSpotLight extends sourceTargetLight(THREE.SpotLight) {}

/**
 * Build a light class with OGRE 1.7/1.8 local position semantics. Preserve
 * native basis columns for application children and area-light dimensions.
 * Only the world origin changes. Recompute it before the native target sees
 * its parent, including on direct getWorldPosition and shadow-camera calls.
 * @param {Function} Base - Point, area or source-target light constructor.
 * @returns {Function} Cloneable light class with source position updates.
 * @internal
 */
function legacyLight(Base) {
  return class extends worldUpdate(Base) {
    /**
     * Update the native matrix using an independent local position offset.
     * An explicit application matrix remains under Three.js control.
     * @returns {void}
     * @internal
     */
    updateOgreMatrixWorld() {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      else this.matrixWorld.copy(this.matrix);
      if (this.matrixAutoUpdate) this.matrixWorld.setPosition(ogreWorldPosition(this));
    }
  };
}

/**
 * Constructors for the opt-in OGRE 1.8 position policy. Each class keeps
 * the inherited native light flags, shadow type, target and clone contract.
 * @type {Readonly<Record<string, Function>>}
 * @internal
 */
export const legacyLightTypes = Object.freeze({
  point: legacyLight(THREE.PointLight), directional: legacyLight(OgreDirectionalLight),
  spot: legacyLight(OgreSpotLight), rect: legacyLight(THREE.RectAreaLight)
});
