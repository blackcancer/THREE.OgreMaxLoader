import * as THREE from 'three';
import { attr, bool, check, child, children, integer, metadata, number, required, unsupported } from './xml.js';

/**
 * Convert same-vertex streams into BufferGeometry attributes.
 * UV sets retain dimensions 1–4 as uv, uv1 … uv7; colours are RGBA.
 * Tangents gain default handedness +1; binormals/specular colours remain custom attributes.
 * @param {Element} node - geometry or sharedgeometry element.
 * @returns {THREE.BufferGeometry}
 * @throws {OgreMaxError} For duplicate/missing semantics, count mismatches or invalid UV types.
 */
export function geometry(node) {
  check(node, 'Missing geometry', 'E_XML');
  const result = new THREE.BufferGeometry();
  const buffers = children(node, 'vertexbuffer');
  check(buffers.length > 0, 'Missing vertexbuffer', 'E_XML');
  const count = integer(node, 'vertexcount', children(buffers[0], 'vertex').length);
  check(count > 0, 'Geometry must contain at least one vertex');
  let channel = 0;
  /**
   * Install one unique float vertex semantic.
   * @param {string} name - Three.js attribute name.
   * @param {number} size - Components per vertex.
   * @param {number[]} values - Flattened data.
   * @returns {void}
   * @throws {OgreMaxError} For duplicate semantics.
   */
  function install(name, size, values) {
    check(!result.hasAttribute(name), `Duplicate vertex semantic ${name}`);
    check(values.every(v => Number.isFinite(Math.fround(v))), `Vertex semantic ${name} overflows Float32`);
    result.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  }
  for (const buffer of buffers) {
    const vertices = children(buffer, 'vertex');
    check(vertices.length === count, 'vertexcount does not match vertexbuffer');
    for (const [flag, tag, name, components] of [
      ['positions', 'position', 'position', 'xyz'], ['normals', 'normal', 'normal', 'xyz'],
      ['tangents', 'tangent', 'tangent', 'xyzw'], ['binormals', 'binormal', 'binormal', 'xyz']
    ]) {
      if (!bool(buffer, flag)) continue;
      const values = vertices.flatMap(v => {
        const n = child(v, tag);
        check(n, `Missing ${tag}`, 'E_XML');
        return [...components].map(k => number(n, k, k === 'w' ? 1 : NaN));
      });
      install(name, components.length, values);
    }
    for (const [flag, tag, name] of [
      ['colours_diffuse', 'colour_diffuse', 'color'], ['colours_specular', 'colour_specular', 'ogreSpecular']
    ]) {
      if (!bool(buffer, flag)) continue;
      const values = vertices.flatMap(v => {
        const parts = required(child(v, tag), 'value').trim().split(/\s+/).map(Number);
        check([3, 4].includes(parts.length) && parts.every(Number.isFinite), `Invalid ${tag}`);
        if (parts.length === 3) parts.push(1);
        return parts;
      });
      install(name, 4, values);
    }
    const channels = integer(buffer, 'texture_coords');
    check(channel + channels <= 8, 'At most eight UV sets');
    for (let local = 0; local < channels; local++, channel++) {
      const type = attr(buffer, `texture_coord_dimensions_${local}`, '2');
      const match = /^(?:(?:float|short|half)?([1-4])|ubyte4|colour(?:_argb|_abgr)?)$/.exec(type);
      check(match, `Invalid UV type ${type}`);
      const size = Number(match[1] || 4);
      const values = vertices.flatMap(v => {
        const coords = children(v, 'texcoord');
        check(coords.length === channels, 'Texture coordinate count mismatch');
        return [...'uvwx'].slice(0, size).map(k => number(coords[local], k));
      });
      // Keep source dimensionality. Built-in 2D maps use xy; custom shaders can use all components.
      install(channel === 0 ? 'uv' : `uv${channel}`, size, values);
    }
  }
  check(result.hasAttribute('position'), 'Missing positions', 'E_XML');
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/**
 * Validate topology-dependent indices and expand triangle strips/fans.
 * The first strip/fan face supplies three indices; strip winding alternates.
 * @param {Element|undefined} node - faces or lodfacelist element.
 * @param {number} count - Vertex count.
 * @param {string} [operation='triangle_list'] - OGRE topology.
 * @returns {number[]}
 * @throws {OgreMaxError} For invalid indices or mismatched face counts.
 */
export function faces(node, count, operation = 'triangle_list') {
  const list = children(node, 'face');
  check(integer(node, 'count', integer(node, 'numfaces', list.length)) === list.length, 'Face count mismatch');
  const indices = [];
  for (const [i, face] of list.entries()) {
    let size = 1;
    if (operation === 'triangle_list' || (operation.startsWith('triangle_') && i === 0)) size = 3;
    if (operation === 'line_list') size = 2;
    for (let k = 1; k <= size; k++) {
      const index = integer(face, `v${k}`, NaN);
      check(index < count, `Face index ${index} exceeds vertex count ${count}`, 'E_RANGE');
      indices.push(index);
    }
  }
  if (operation === 'triangle_strip' || operation === 'triangle_fan') {
    const triangles = [];
    for (let i = 2; i < indices.length; i++) {
      if (operation === 'triangle_fan') triangles.push(indices[0], indices[i - 1], indices[i]);
      else if (i % 2) triangles.push(indices[i - 1], indices[i - 2], indices[i]);
      else triangles.push(indices[i - 2], indices[i - 1], indices[i]);
    }
    return triangles;
  }
  return indices;
}

/**
 * Install four normalized influences per vertex without truncating or wrapping IDs.
 * Zero weights are ignored; absent positive weights and excess influences are rejected.
 * @param {Element} node - Bone assignment block.
 * @param {THREE.BufferGeometry} geom - Mutable geometry with positions.
 * @returns {void}
 * @throws {OgreMaxError} For invalid indices, weights or influence counts.
 */
export function assignments(node, geom) {
  const count = geom.attributes.position.count;
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const slots = new Uint8Array(count);
  const used = new Set();
  for (const assignment of children(node)) {
    check(['vertexboneassignment', 'boneassignment'].includes(assignment.nodeName), 'Unknown bone assignment');
    const v = integer(assignment, 'vertexindex', NaN);
    const b = integer(assignment, 'boneindex', NaN);
    const w = number(assignment, 'weight', 1);
    check(v < count && b <= 65535 && w >= 0 && Number.isFinite(Math.fround(w)), 'Invalid bone influence', 'E_RANGE');
    if (w === 0) continue;
    const key = `${v}:${b}`;
    check(!used.has(key), `Duplicate bone influence ${key}`);
    used.add(key);
    check(slots[v] < 4, `More than four influences for vertex ${v}`);
    const slot = v * 4 + slots[v]++;
    indices[slot] = b;
    weights[slot] = w;
  }
  for (let v = 0; v < count; v++) {
    const offset = v * 4;
    const sum = weights.slice(offset, offset + 4).reduce((a, b) => a + b, 0);
    check(sum > 0, `Vertex ${v} has no positive influence`);
    for (let s = 0; s < 4; s++) weights[offset + s] /= sum;
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
}

/**
 * Build renderables, vertex animations, names and deferred mesh dependencies.
 * Weighted objects remain Mesh until a validated skeleton is bound.
 * @param {Element} node - Mesh root.
 * @param {object} context - Strictness and diagnostic output.
 * @returns {object}
 * @throws {OgreMaxError} For invalid geometry, topology or animation targets.
 */
export function mesh(node, context) {
  unsupported(node, ['sharedgeometry', 'submeshes', 'skeletonlink', 'boneassignments', 'submeshnames', 'poses', 'animations', 'levelofdetail', 'extremes'], context.diagnostics, context.strict);
  const sharedNode = child(node, 'sharedgeometry');
  const shared = sharedNode && geometry(sharedNode);
  const rootAssignments = child(node, 'boneassignments');
  const subNodes = children(child(node, 'submeshes'), 'submesh');
  check(subNodes.length, 'Missing submeshes', 'E_XML');
  const objects = subNodes.map((sub, index) => {
    const useShared = bool(sub, 'usesharedvertices', true);
    check(!useShared || shared, 'Shared geometry missing');
    const geom = useShared ? new THREE.BufferGeometry().copy(shared) : geometry(child(sub, 'geometry'));
    const op = attr(sub, 'operationtype', 'triangle_list');
    check(['point_list', 'line_list', 'line_strip', 'triangle_list', 'triangle_strip', 'triangle_fan'].includes(op), `Unsupported topology ${op}`, 'E_UNSUPPORTED');
    const indexNode = child(sub, 'faces');
    if (indexNode) {
      const values = faces(indexNode, geom.attributes.position.count, op);
      const Type = bool(sub, 'use32bitindexes') || values.some(v => v >= 65535) ? Uint32Array : Uint16Array;
      geom.setIndex(new THREE.BufferAttribute(new Type(values), 1));
    }
    const boneNode = child(sub, 'boneassignments') || (useShared && rootAssignments);
    if (boneNode) assignments(boneNode, geom);
    let object;
    if (op === 'point_list') object = new THREE.Points(geom, new THREE.PointsMaterial());
    else if (op === 'line_list') object = new THREE.LineSegments(geom, new THREE.LineBasicMaterial());
    else if (op === 'line_strip') object = new THREE.Line(geom, new THREE.LineBasicMaterial());
    else {
      if (!geom.hasAttribute('normal')) geom.computeVertexNormals();
      const material = new THREE.MeshPhongMaterial({ vertexColors: geom.hasAttribute('color') });
      object = new THREE.Mesh(geom, material);
    }
    object.name = attr(sub, 'name', `submesh_${index}`);
    object.userData = { materialSlot: index, materialName: attr(sub, 'material'), operationType: op, usesharedvertices: useShared };
    return object;
  });
  for (const entry of children(child(node, 'submeshnames'), 'submeshname')) {
    const target = objects[integer(entry, 'index', NaN)];
    check(target, 'Invalid submesh name index', 'E_RANGE');
    target.name = required(entry, 'name');
  }
  const root = new THREE.Group();
  root.name = attr(node, 'name', 'mesh');
  root.userData.ogre = metadata(node);
  root.add(...objects);
  /**
   * Convert sparse poses and absolute vertex frames to morph attributes and clips.
   * Pose keys store weights; morph keys interpolate one-hot influences.
   * baseinfo uses an immutable snapshot of the generated clips.
   * @param {Element} node - Mesh root.
   * @param {THREE.Group} root - Destination for clips.
   * @param {THREE.Object3D[]} objects - Mutable submesh objects.
   * @returns {void}
   * @throws {OgreMaxError} For invalid targets, references, frame sizes or times.
   */
  morphs(node, root, objects);
  for (const ext of children(child(node, 'extremes'), 'submesh_extremes')) {
    const target = objects[integer(ext, 'index', NaN)];
    check(target, 'Invalid extremes index', 'E_RANGE');
    target.userData.extremes = children(ext, 'position').map(p => ['x', 'y', 'z'].map(k => number(p, k, NaN)));
  }
  return { root, objects, skeletonLink: child(node, 'skeletonlink'), lod: child(node, 'levelofdetail') };
}

/**
 * Resolve shared-geometry or individual-submesh animation targets.
 * @param {Element} node - Pose/track XML.
 * @param {THREE.Object3D[]} objects - Ordered submesh renderables.
 * @returns {THREE.Object3D[]}
 * @throws {OgreMaxError} For missing or unknown targets.
 */
function targets(node, objects) {
  const type = required(node, 'target');
  check(['mesh', 'submesh'].includes(type), 'Invalid animation target');
  const result = type === 'mesh' ? objects.filter(o => o.userData.usesharedvertices) : [objects[integer(node, 'index')]];
  check(result.length && result.every(Boolean), 'Missing animation geometry', 'E_RANGE');
  return result;
}

export function morphs(node, root, objects) {
  const poses = children(child(node, 'poses'), 'pose');
  const poseSlots = poses.map(pose => {
    const mapping = new Map();
    for (const object of targets(pose, objects)) {
      const g = object.geometry;
      const values = new Float32Array(g.attributes.position.array.length);
      const normalValues = new Float32Array(values.length);
      let hasNormals = false;
      for (const offset of children(pose, 'poseoffset')) {
        const index = integer(offset, 'index', NaN);
        check(index < g.attributes.position.count, 'Pose vertex out of range', 'E_RANGE');
        values.set(['x', 'y', 'z'].map(k => number(offset, k, NaN)), index * 3);
        if (offset.hasAttribute('nx')) {
          hasNormals = true;
          check(g.hasAttribute('normal'), 'Pose normals require base normals');
          normalValues.set(['nx', 'ny', 'nz'].map((k, c) => number(offset, k, NaN) - g.attributes.normal.array[index * 3 + c]), index * 3);
        }
      }
      g.morphTargetsRelative = true;
      g.morphAttributes.position ??= [];
      const attribute = new THREE.Float32BufferAttribute(values, 3);
      attribute.name = attr(pose, 'name', `pose_${mapping.size}`);
      mapping.set(object, g.morphAttributes.position.length);
      g.morphAttributes.position.push(attribute);
      if (hasNormals || g.morphAttributes.normal) {
        g.morphAttributes.normal ??= Array.from({ length: g.morphAttributes.position.length - 1 }, () => new THREE.Float32BufferAttribute(new Float32Array(values.length), 3));
        g.morphAttributes.normal.push(new THREE.Float32BufferAttribute(normalValues, 3));
      }
    }
    return mapping;
  });
  for (const anim of children(child(node, 'animations'), 'animation')) {
    const tracks = [];
    for (const track of children(child(anim, 'tracks'), 'track')) {
      const type = required(track, 'type');
      check(['pose', 'morph'].includes(type), 'Unknown vertex animation type');
      const frames = children(child(track, 'keyframes'), 'keyframe');
      check(frames.length > 0, 'Empty vertex animation');
      const times = frames.map(f => number(f, 'time', NaN));
      check(times.every((t, i) => t >= 0 && (i === 0 || t > times[i - 1])), 'Unordered vertex animation');
      for (const object of targets(track, objects)) {
        const g = object.geometry;
        if (type === 'pose') {
          const weights = new Map();
          for (const [i, frame] of frames.entries()) for (const ref of children(frame, 'poseref')) {
            const slot = poseSlots[integer(ref, 'poseindex', NaN)]?.get(object);
            check(slot !== undefined, 'Pose target mismatch', 'E_RANGE');
            if (!weights.has(slot)) weights.set(slot, new Array(frames.length).fill(0));
            weights.get(slot)[i] = number(ref, 'influence', 1);
          }
          for (const [slot, values] of weights) tracks.push(new THREE.NumberKeyframeTrack(`${object.uuid}.morphTargetInfluences[${slot}]`, times, values));
        } else {
          check(poses.length === 0, 'Cannot mix pose and morph animations');
          g.morphTargetsRelative = false;
          g.morphAttributes.position ??= [];
          for (const [i, frame] of frames.entries()) {
            const positions = children(frame, 'position');
            check(positions.length === g.attributes.position.count, 'Morph vertex count mismatch');
            const slot = g.morphAttributes.position.length;
            g.morphAttributes.position.push(new THREE.Float32BufferAttribute(positions.flatMap(p => ['x', 'y', 'z'].map(k => number(p, k, NaN))), 3));
            const normals = children(frame, 'normal');
            if (normals.length) {
              check(normals.length === positions.length, 'Morph normal count mismatch');
              g.morphAttributes.normal ??= [];
              g.morphAttributes.normal.push(new THREE.Float32BufferAttribute(normals.flatMap(p => ['x', 'y', 'z'].map(k => number(p, k, NaN))), 3));
            }
            tracks.push(new THREE.NumberKeyframeTrack(`${object.uuid}.morphTargetInfluences[${slot}]`, times, times.map((_, j) => +(i === j))));
          }
        }
      }
    }
    root.animations.push(new THREE.AnimationClip(required(anim, 'name'), number(anim, 'length', NaN), tracks));
  }
  const originalClips = new Map(root.animations.map(a => [a.name, a.clone()]));
  for (const anim of children(child(node, 'animations'), 'animation')) {
    const info = child(anim, 'baseinfo');
    if (!info) continue;
    if (poses.length === 0) continue; // OGRE baseinfo rebases poses, not absolute morph frames.
    const clip = root.animations.find(c => c.name === attr(anim, 'name'));
    const base = originalClips.get(attr(info, 'baseanimationname') || clip.name);
    check(base, 'Unknown pose base animation', 'E_RANGE');
    const time = number(info, 'basekeyframetime', NaN);
    check(time >= 0 && time <= base.duration, 'Invalid pose base time');
    for (const track of clip.tracks) {
      const reference = base.tracks.find(t => t.name === track.name);
      if (!reference) continue;
      const influence = reference.createInterpolant().evaluate(time)[0];
      for (let i = 0; i < track.values.length; i++) track.values[i] -= influence;
    }
  }
  for (const object of objects) object.updateMorphTargets();
}
