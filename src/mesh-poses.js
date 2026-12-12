import { sourceMorphGeometry } from './morph-view.js';
import { check } from './xml.js';

/**
 * @typedef {object} OgreMeshPose
 * @property {number} index Zero-based pose index in XML order across the mesh.
 * @property {string} name Exact source name, empty for an unnamed pose.
 * @property {number} targetHandle OGRE vertex-data handle. Zero selects shared
 * geometry. A positive value selects dedicated submesh data at handle minus one.
 * @property {number} slot Zero-based pose slot within that handle. This is the
 * local influence index only on drawables listed in objects.
 * @property {THREE.Object3D[]} objects Current full-detail primary drawables with
 * this relative pose channel. Shared poses can have several consumers. Empty
 * geometry, dormant shared data and targets converted to absolute morphs return
 * an empty list. No pass shell, bone or application sibling is included.
 */

/**
 * Resolve an exported pose by source index or exact name. OGRE's getPose and
 * getPoseIndex use the first matching name in the mesh, even across targets.
 * Pass a number to select later duplicates. The string "0" is a name, while
 * the number 0 selects the first XML pose. Omitted and empty names both match
 * the empty string. This avoids Three.js PropertyBinding's numeric-name alias.
 *
 * Pass a mesh root, including an XML LOD wrapper, rather than its enclosing
 * model or scene. Resolution follows current primary children after skeleton
 * binding, cloning or JSON restoration. Generated LOD and material pass views
 * already share their primary influences on the original loaded resource.
 * The record and list are fresh. Objects are live references. This lookup
 * does not retarget clips or rebuild runtime controllers on a native clone.
 *
 * @param {THREE.Object3D} root - Parsed or asynchronously loaded mesh.
 * @param {number|string} key - Global source pose index or literal XML name.
 * @returns {OgreMeshPose} Selected source pose and its live full-detail consumers.
 * @throws {OgreMaxError} E_FORMAT for invalid argument types or an unknown name,
 * E_RANGE for an invalid index or damaged pose table.
 * @example
 * const pose = getOgrePose(mesh, 'Smile');
 * for (const draw of pose.objects) draw.morphTargetInfluences[pose.slot] = 0.5;
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreMesh.cpp
 */
export function getOgrePose(root, key) {
  check(root?.isObject3D && (typeof key === 'number' || typeof key === 'string'), 'Invalid mesh pose lookup');
  const mesh = root.isLOD ? root.levels[0]?.object : root;
  const poses = mesh?.userData.ogrePoses;
  check(Array.isArray(poses), 'Missing mesh pose table');
  const index = typeof key === 'string' ? poses.findIndex(pose => pose?.name === key) : key;
  if (typeof key === 'string') check(index >= 0, 'Unknown mesh pose name');
  check(Number.isSafeInteger(index) && index >= 0 && index < poses.length, 'Invalid mesh pose index', 'E_RANGE');
  const pose = poses[index];
  check(typeof pose?.name === 'string' && Number.isInteger(pose.targetHandle) && pose.targetHandle >= 0
    && pose.targetHandle <= 65535 && Number.isSafeInteger(pose.slot) && pose.slot >= 0 && pose.slot <= index,
    'Invalid mesh pose record', 'E_RANGE');
  const { name, targetHandle, slot } = pose;
  const objects = mesh.children.filter(object => {
    const data = object.userData;
    if (!Number.isInteger(data.materialSlot) || data.ogrePass) return false;
    if ((data.usesharedvertices ? 0 : data.materialSlot + 1) !== targetHandle) return false;
    const geometry = sourceMorphGeometry(object.geometry);
    return geometry?.morphTargetsRelative && geometry.morphAttributes.position?.[slot]
      && object.morphTargetInfluences?.length > slot;
  });
  return { index, name, targetHandle, slot, objects };
}
