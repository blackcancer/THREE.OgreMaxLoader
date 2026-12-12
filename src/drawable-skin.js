import { check } from './xml.js';

/** Loader-owned drawable views and their original bind-frame sources. @internal */
const sources = new WeakMap();

/**
 * Share the original skin binding across a generated/instanced/additional draw.
 * Native attached SkinnedMesh updates invert the view's own matrixWorld, which
 * cancels an independently placed view's transform when its bones remain on the
 * original resource. Instead retain the original bind input and current source
 * output frame after each native world update. The view still owns its ordinary
 * TRS/world matrix, draw dispatch and children; skeleton/bind data are borrowed.
 * Both matrix-update entry points participate, independent of traversal order.
 * A pass may borrow a view that itself borrows the resource; finite chains resolve
 * through the original frame without reparenting or duplicating bones. Native
 * methods/prototypes are never globally patched. Ordinary application clones do
 * not acquire this private relationship from serialized userData.
 * @param {THREE.Object3D} view - Loader-created skeletal drawable view.
 * @param {THREE.Object3D} source - Owning original drawable or prepared view.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for self/cyclic/rebound or non-skeletal views.
 * @internal
 */
export function shareDrawableSkin(view, source) {
  if (!source.isSkinnedMesh || sources.get(view) === source) return;
  check(view.isSkinnedMesh && !sources.has(view), 'Cannot rebind a shared skin view', 'E_RUNTIME');
  for (let owner = source; owner; owner = sources.get(owner)) {
    check(owner !== view, 'Cyclic drawable skin binding', 'E_RUNTIME');
  }
  sources.set(view, source);
  const sync = () => {
    source.updateWorldMatrix(true, false);
    view.skeleton = source.skeleton; view.bindMode = source.bindMode;
    view.bindMatrix.copy(source.bindMatrix);
    if (sources.has(source)) view.bindMatrixInverse.copy(source.bindMatrixInverse);
    else if (source.bindMode === 'attached') view.bindMatrixInverse.copy(source.matrixWorld).invert();
    else if (source.bindMode === 'detached') view.bindMatrixInverse.copy(source.bindMatrix).invert();
    else view.bindMatrixInverse.copy(source.bindMatrixInverse);
  };
  const update = view.updateMatrixWorld, updateWorld = view.updateWorldMatrix;
  view.updateMatrixWorld = function(force) { update.call(this, force); sync(); };
  view.updateWorldMatrix = function(parents, children) { updateWorld.call(this, parents, children); sync(); };
  sync();
}
