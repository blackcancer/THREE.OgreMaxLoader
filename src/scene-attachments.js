import { Vector3, Quaternion } from 'three';
import { children, rotation, transform, transformScale, transformVector } from './xml.js';

const origins = new WeakMap();

/**
 * Recover a partitioned attachment child's original preflight identity.
 * Provenance is held privately, never added to caller XML or serialized metadata.
 * Unpartitioned/deferred definitions return themselves and still validate.
 * @param {Element} node - Original or snapshot element.
 * @returns {Element} Canonical source element for this in-memory partition.
 * @internal
 */
export function sceneAttachmentSource(node) { return origins.get(node) || node; }

/**
 * Clone a setter/payload tree while retaining weak source provenance.
 * @param {Element} node - Source subtree, possibly already partitioned.
 * @returns {Element} Detached deep copy with private origin mappings.
 * @internal
 */
function snapshot(node) {
  const result = node.cloneNode(true), stack = [[node, result]];
  while (stack.length) {
    const [source, copy] = stack.pop(); origins.set(copy, sceneAttachmentSource(source));
    const sourceChildren = children(source), copies = children(copy);
    for (let index = 0; index < sourceChildren.length; index++) stack.push([sourceChildren[index], copies[index]]);
  }
  return result;
}

/**
 * Partition a scene bone attachment at each transform update in source order.
 * OgreMaxScene::LoadBoneAttachment creates each movable with the owner's TRS
 * at that moment; subsequent setters do not move previously created objects.
 * Consecutive movables share one snapshot until a direct transform changes.
 * Each returned detached element preserves attachment attributes and contains
 * all preceding transform setters plus its own content. No source node moves.
 * An attachment with no content returns its final transform for AttachEmpty.
 * Callers must validate the entire original transform list, including trailing
 * setters after the final movable. Model and DotScene readers do not use this
 * partitioning; their existing final/first transform semantics remain separate.
 * @param {Element} attachment - Original scene boneAttachment element.
 * @returns {Element[]} Independent ordered transform/content snapshots.
 */
export function sceneAttachmentParts(attachment) {
  const transforms = attachment.cloneNode(false), parts = [];
  let content;
  for (const node of children(attachment)) {
    if (['position', 'translate', 'translation', 'rotation', 'rotate', 'scale'].includes(node.nodeName)) {
      transforms.appendChild(snapshot(node));
      content = undefined;
    } else {
      if (!content) {
        content = transforms.cloneNode(true);
        parts.push(content);
      }
      content.appendChild(snapshot(node));
    }
  }
  return parts.length ? parts : [transforms];
}

/**
 * Prepare the final ordinary entity attachment block without fetching a mesh.
 * Scene setters replace one component at a time. Save a pose only when a
 * movable consumes it, sharing the immutable component values until replaced.
 * A trailing setter still validates. Only a wholly empty slot creates a final
 * empty anchor. Model slots already contain their selected movable and consume
 * final TRS. DotScene consumes the first setter of each family.
 *
 * The result borrows original movable elements for preflight identity lookups.
 * Assembly copies each pose into an independent Three.js anchor. No ancestor
 * subtree, setter history or nested entity payload is copied per anchor.
 * @param {Element} entity - Ordinary entity in the private load document.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Selected transform reader.
 * @param {boolean} [model=false] - Use the model slot creation order.
 * @returns {Array<{attachment:Element,position:Vector3,quaternion:Quaternion,scale:Vector3,movables:Element[]}>} Ordered anchors.
 * @throws {OgreMaxError} Invalid selected TRS, including overwritten OgreMax values.
 * @internal
 */
export function attachmentPoses(entity, dialect = 'ogremax', model = false) {
  const block = children(entity, 'boneAttachments').at(-1);
  return children(block, 'boneAttachment').flatMap(attachment => {
    let position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3(1, 1, 1);
    const nodes = children(attachment);
    if (model || dialect === 'dotscene') {
      transform(attachment, { position, quaternion, scale }, dialect);
      const movables = nodes.filter(node => !['position', 'rotation', 'scale'].includes(node.nodeName));
      return [{ attachment, position, quaternion, scale, movables }];
    }
    const parts = [];
    let current;
    for (const node of nodes) {
      if (node.nodeName === 'position') position = transformVector(node);
      else if (node.nodeName === 'rotation') quaternion = rotation(node);
      else if (node.nodeName === 'scale') scale = transformScale(node);
      else {
        if (!current) {
          current = { attachment, position, quaternion, scale, movables: [] };
          parts.push(current);
        }
        current.movables.push(node);
        continue;
      }
      current = undefined;
    }
    return parts.length ? parts : [{ attachment, position, quaternion, scale, movables: [] }];
  });
}
