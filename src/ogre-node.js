import * as THREE from 'three';
import { ogreWorldOrientation, ogreWorldPosition, ogreWorldScale } from './camera.js';

/**
 * Share OGRE's derived-transform update between imported scene nodes and bones.
 * Native Three.js drawables still consume the resulting parent world matrices.
 * @param {Function} Base - Three.js Group or Bone constructor.
 * @returns {Function} Constructor with OGRE world-update semantics.
 */
function ogreDerivedNode(Base) {
  return class extends Base {
  /** @inheritdoc */
  updateMatrixWorld(force) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      this.updateOgreMatrixWorld();
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    for (const child of this.children) {
      if (child.matrixWorldAutoUpdate || force) child.updateMatrixWorld(force);
    }
  }

  /** @inheritdoc */
  updateWorldMatrix(updateParents, updateChildren) {
    if (updateParents && this.parent?.matrixWorldAutoUpdate) this.parent.updateWorldMatrix(true, false);
    if (this.matrixAutoUpdate) this.updateMatrix();
    this.updateOgreMatrixWorld();
    if (updateChildren) for (const child of this.children) {
      if (child.matrixWorldAutoUpdate) child.updateWorldMatrix(false, true);
    }
  }

  /**
   * Compose the world matrix from XML-derived transform components. Explicit
   * application-owned matrices retain Three.js's usual manual-matrix behavior.
   * @returns {void}
   */
  updateOgreMatrixWorld() {
    if (!this.matrixAutoUpdate) {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      else this.matrixWorld.copy(this.matrix);
      return;
    }
    this.matrixWorld.compose(ogreWorldPosition(this), ogreWorldOrientation(this), ogreWorldScale(this));
  }
  };
}

/**
 * XML SceneNode with OGRE's default separate derived position, orientation and
 * scale inheritance. Ordinary Three.js matrix multiplication can introduce
 * shear when a rotated child follows a nonuniformly scaled parent.
 * @extends THREE.Group
 */
export class OgreSceneNode extends ogreDerivedNode(THREE.Group) {}

/**
 * XML skeleton bone with OGRE Node-derived world transforms. Three.js Skeleton
 * consumes its corrected matrixWorld for both skinning and attachments.
 * @extends THREE.Bone
 */
export class OgreBone extends ogreDerivedNode(THREE.Bone) {}
