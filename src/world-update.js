/**
 * Commit an imported object's derived matrix before visiting its children.
 * Three.js updates descendants inside updateMatrixWorld, so correcting the
 * matrix after a native traversal would expose a stale origin to targets,
 * camera children and attached objects. Both native entry points preserve
 * r160 parent/child update flags. Subclasses supply updateOgreMatrixWorld.
 * @param {Function} Base - Three.js Object3D subclass.
 * @returns {Function} Derived constructor retaining the native type.
 * @internal
 */
export function worldUpdate(Base) {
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
  };
}
