import * as THREE from 'three';

const initialStates = new WeakMap();

/**
 * Capture a source node's initial animation state without changing its live TRS.
 * OgreMax scene and sky animation containers select identity even when empty.
 * Model creation does so only for a nonempty selected animation vector. A host node's
 * final source creation rule overrides a reused template root's initial state.
 * OgreMax snapshots precede target finalization; DotScene's captured loaded pose
 * follows successful target finalization, once per source node. Rebinding never
 * recaptures a changed live pose. Private snapshots
 * do not add source pointers or mutable native vectors to serializable metadata.
 * @param {THREE.Object3D} target - Actual source node or reused host owner.
 * @param {boolean} identity - True stores zero position, unit quaternion/scale.
 * @returns {void}
 * @internal
 */
export function rememberNodeInitialState(target, identity) {
  initialStates.set(target, identity ? { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) }
    : { position: target.position.clone(), quaternion: target.quaternion.clone(), scale: target.scale.clone() });
}

/**
 * Obtain an owned initial pose for an XML animation evaluator.
 * Recorded OgreMax source state wins over a later aimed/current pose. Native
 * graphs without a source snapshot retain installation-time current TRS;
 * DotScene loading records its loaded/aimed pose instead of deferring capture
 * until an optional manual installation.
 * Every returned component is cloned; neither action weighting nor caller edits
 * mutate the source snapshot. Native graph clone/JSON does not rehydrate these
 * private initial states or controllers and requires separate qualification.
 * @param {THREE.Object3D} target - Actual final graph animation target.
 * @returns {{position: THREE.Vector3, quaternion: THREE.Quaternion, scale: THREE.Vector3}} Fresh local pose.
 * @internal
 */
export function nodeInitialState(target) {
  const state = initialStates.get(target) || target;
  return { position: state.position.clone(), quaternion: state.quaternion.clone(), scale: state.scale.clone() };
}
