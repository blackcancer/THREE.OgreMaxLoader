import * as THREE from 'three';
import { check } from './xml.js';
import { attemptResourceRestore } from './resource-lifecycle.js';

const imported = new WeakSet(), originals = new WeakMap();

/**
 * Mark a decoded XML morph or generated index variant for scoped sampling.
 * User metadata and third-party morph attributes do not opt into this path.
 * @param {THREE.BufferGeometry} geometry - Decoded vertex streams.
 * @returns {void}
 * @internal
 */
export function registerMorphGeometry(geometry) {
  if (geometry.morphAttributes.position?.length) imported.add(geometry);
}

/**
 * Recover live channels during a nested render or animation lookup.
 * @param {THREE.BufferGeometry} geometry - Current draw geometry.
 * @returns {THREE.BufferGeometry} Original XML geometry.
 * @internal
 */
export function sourceMorphGeometry(geometry) {
  return originals.get(geometry) ?? geometry;
}

/**
 * Three r160 uses fixed attribute slots in WebGL1 and one texture layer
 * per target in WebGL2. Reserve uniform space for the standard vertex shader.
 * @param {THREE.WebGLRenderer} renderer - Current context owner.
 * @param {THREE.BufferGeometry} geometry - Original imported target.
 * @returns {boolean} Whether the draw needs a precomputed vertex stream.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLMorphtargets.js
 * @internal
 */
function needsSampling(renderer, geometry) {
  const limits = renderer.capabilities, count = geometry.morphAttributes.position.length;
  const stride = geometry.morphAttributes.normal ? 2 : 1;
  if (!limits.isWebGL2) {
    const attributes = Object.keys(geometry.attributes).filter(key => !streamSlot(key)).length;
    return count * stride > 8 || attributes + 8 > limits.maxAttributes;
  }
  // 256 layers are guaranteed by WebGL2. Bound shader loop size even on
  // devices advertising more layers than this portable minimum.
  return count > Math.min(256, limits.maxVertexUniforms - 64)
    || geometry.attributes.position.count * stride > limits.maxTextureSize ** 2;
}

/**
 * Identify attributes dynamically attached by a previous WebGL1 draw.
 * @param {string} key - Buffer attribute name.
 * @returns {boolean} Whether the slot belongs to the native morph path.
 * @internal
 */
function streamSlot(key) {
  return /^morph(?:Target|Normal)[0-7]$/.test(key);
}

/**
 * Materialize a pre-skin snapshot without cloning unused morph rows. Each
 * buffer has independent ownership so disposing the view cannot invalidate
 * a VAO or index belonging to another camera. Keep ogrePoseNormal for the
 * source mixer's absolute normal override before skinning.
 * @param {THREE.BufferGeometry} source - Original decoded geometry.
 * @param {number[]} weights - Live local pose or morph influences.
 * @returns {THREE.BufferGeometry} Temporary geometry with fresh bounds.
 * @throws {OgreMaxError} For malformed channels or non-finite vertex data.
 * @internal
 */
function sample(source, weights) {
  const count = source.morphAttributes.position.length;
  check(weights?.length === count, 'Invalid live morph influence count');
  const active = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const weight = weights[i];
    check(Number.isFinite(weight) && Number.isFinite(Math.fround(weight)), 'Invalid live morph weight', 'E_RANGE');
    if (weight !== 0) { active.push(i); total += weight; }
  }
  const base = source.morphTargetsRelative ? 1 : 1 - total;
  const view = new THREE.BufferGeometry();
  view.name = source.name;
  view.userData = source.userData;
  if (source.index) view.setIndex(source.index.clone());
  for (const group of source.groups) view.addGroup(group.start, group.count, group.materialIndex);
  view.setDrawRange(source.drawRange.start, source.drawRange.count);
  for (const [key, attribute] of Object.entries(source.attributes)) {
    if (streamSlot(key)) continue;
    const output = attribute.clone();
    view.setAttribute(key, output);
    const rows = source.morphAttributes[key];
    if (!rows) continue;
    check(rows.length === count && active.every(i => rows[i]?.itemSize === attribute.itemSize
      && rows[i].count === attribute.count), 'Invalid live morph channel');
    const values = output.array;
    for (let k = 0; k < values.length; k++) {
      let value = attribute.array[k] * base;
      for (const i of active) value += rows[i].array[k] * weights[i];
      values[k] = value;
      check(Number.isFinite(values[k]), 'Morph vertex exceeds Float32 range', 'E_RANGE');
    }
  }
  view.computeBoundingBox();
  view.computeBoundingSphere();
  originals.set(view, source);
  return view;
}

/**
 * Install one snapshot per geometry and influence binding before Three.js
 * collects render items, including shadow casters. Resample nested cameras
 * from the original buffers. Restore in reverse order even on draw failure.
 * @param {THREE.WebGLRenderer} renderer - Native renderer or forwarding facade.
 * @param {THREE.Object3D} root - Graph for this camera.
 * @param {Function} draw - Synchronous native render invocation.
 * @returns {*} Result of draw.
 * @throws {*} First sampling, drawing or cleanup failure.
 * @internal
 */
export function withMorphView(renderer, root, draw) {
  if (!renderer.isWebGLRenderer || !renderer.capabilities || !root?.traverse) return draw();
  const views = new Map(), cleanup = [];
  let result, failed = false, failure;
  try {
    root.traverse(object => {
      const current = object.geometry;
      if (!current) return;
      const source = sourceMorphGeometry(current);
      if (!imported.has(source) || !source.morphAttributes.position?.length) return;
      let next = source;
      if (needsSampling(renderer, source)) {
        const weights = object.morphTargetInfluences;
        if (!views.has(source)) views.set(source, new Map());
        const bindings = views.get(source);
        if (!bindings.has(weights)) {
          const geometry = sample(source, weights);
          bindings.set(weights, geometry);
          cleanup.push(() => geometry.dispose());
        }
        next = bindings.get(weights);
      }
      if (next === current) return;
      cleanup.push(() => { if (object.geometry === next) object.geometry = current; });
      object.geometry = next;
      if (object.isSkinnedMesh) {
        const sphere = object.boundingSphere;
        cleanup.push(() => { object.boundingSphere = sphere; });
        object.boundingSphere = null;
      }
    });
    result = draw();
  } catch (cause) { failed = true; failure = cause; }
  for (const restore of cleanup.reverse()) {
    if (failed) attemptResourceRestore(root, restore);
    else try { restore(); } catch (cause) { failed = true; failure = cause; }
  }
  if (failed) throw failure;
  return result;
}
