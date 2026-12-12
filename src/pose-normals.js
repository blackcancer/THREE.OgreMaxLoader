import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';

/** Original normal sources and explicitly registered generated views. @internal */
const sources = new WeakMap(), shaderScope = {};
const attributeName = 'ogrePoseNormal';

/**
 * Round finite source arithmetic, rejecting undefined overflow before publication.
 * @param {number} value - Parsed or derived default-Real component.
 * @returns {number} Finite Float32 component.
 * @throws {OgreMaxError} E_RANGE for overflow or nonfinite arithmetic.
 * @internal
 */
function real(value) {
  const result = Math.fround(value);
  check(Number.isFinite(result), 'Pose normal arithmetic overflows Float32', 'E_RANGE');
  return result;
}

/**
 * Compute default-Real vector length with source component arithmetic order.
 * @param {number[]} vector - Three finite Float32 components.
 * @returns {number} Finite Float32 length, possibly zero after underflow.
 * @throws {OgreMaxError} E_RANGE for unrepresentable squared length.
 * @internal
 */
function length(vector) {
  return real(Math.sqrt(real(real(real(vector[0] * vector[0]) + real(vector[1] * vector[1]))
    + real(vector[2] * vector[2]))));
}

/**
 * Preserve absolute sparse XML pose normals independently of native delta rows.
 * The extra owned vec4 stream remains inactive until source-aware evaluation;
 * ordinary Three.js mixers retain their native normal path before that update.
 * xyz contains a finalized pre-skin normal and w enables its shader replacement.
 * No base attribute or native morph-normal stream is mutated. Mesh allocation
 * already owns this geometry, so ordinary operation teardown releases its GPU
 * buffers without a second resource ledger or an external texture allocation.
 * @param {THREE.BufferGeometry} geometry - Original decoded pose geometry.
 * @param {Float32Array[]} poses - Absolute sparse normals in native slot order.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for invalid decoded source rows.
 * @internal
 */
export function registerPoseNormals(geometry, poses) {
  const normal = geometry.getAttribute('normal'), count = geometry.getAttribute('position').count;
  check(normal?.itemSize === 3 && normal.count === count && Array.isArray(poses)
    && poses.length === geometry.morphAttributes.position.length, 'Invalid source pose normal layout');
  const base = new Float32Array(normal.array);
  const rows = Array.from(poses, row => {
    check(row instanceof Float32Array && row.length === base.length && row.every(Number.isFinite), 'Invalid absolute pose normals');
    return row.slice();
  });
  const values = new Float32Array(count * 4);
  for (let vertex = 0; vertex < count; vertex++) values.set(base.subarray(vertex * 3, vertex * 3 + 3), vertex * 4);
  const attribute = new THREE.Float32BufferAttribute(values, 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(attributeName, attribute);
  sources.set(geometry, { base, rows, attribute });
}

/**
 * Give an original generated LOD the same live source normal stream as its base.
 * Index buffers and geometry remain independent; animation does not copy or
 * snapshot normal values at LOD construction time. Arbitrary clones are not
 * granted private normal-source ownership by public attributes or userData.
 * @param {THREE.BufferGeometry} view - Fresh generated geometry.
 * @param {THREE.BufferGeometry} source - Original decoded base geometry.
 * @returns {void}
 * @internal
 */
export function aliasPoseNormals(view, source) {
  const data = sources.get(source);
  if (!data) return;
  view.setAttribute(attributeName, data.attribute); sources.set(view, data);
}

/**
 * Check private original normal-source membership, not application metadata.
 * @param {THREE.BufferGeometry|undefined} geometry - Actual drawable geometry.
 * @returns {boolean} Whether source-aware normals are available.
 * @internal
 */
export function hasPoseNormals(geometry) { return sources.has(geometry); }

/**
 * Plan sparse absolute-normal accumulation and software OGRE finalization.
 * Each ordered source contribution adds its weighted absolute row, not a delta
 * and not a normalized skeletal weight. A vector whose length plus 1e-4 is below
 * one receives baseNormal * (1-length), then every vector is normalized. Zero
 * vectors remain zero. All arithmetic and binding checks precede live writes.
 * @param {THREE.BufferGeometry} geometry - Original source pose geometry.
 * @returns {{add:Function,finish:Function}|undefined} Ordered accumulator and final commit factory.
 * @throws {OgreMaxError} Invalid live binding or unrepresentable arithmetic.
 * @internal
 */
export function preparePoseNormals(geometry) {
  const data = sources.get(geometry);
  if (!data) return undefined;
  const { attribute, base, rows } = data;
  check(geometry.getAttribute(attributeName) === attribute && attribute.itemSize === 4
    && attribute.array instanceof Float32Array && attribute.array.length === base.length / 3 * 4
    && geometry.getAttribute('position').count === base.length / 3, 'Invalid live pose normal binding');
  const accumulated = new Float32Array(base.length);
  return {
    /**
     * Add one source contribution without publishing a normal stream.
     * @param {number} slot - Nonnegative integer source pose slot.
     * @param {number} weight - Finite signed influence times state weight.
     * @returns {void}
     * @throws {OgreMaxError} Invalid slot/weight or Float32 arithmetic overflow.
     */
    add(slot, weight) {
      check(Number.isInteger(slot) && slot >= 0 && Number.isFinite(weight), 'Invalid source pose normal contribution');
      const row = rows[slot]; check(row, 'Missing source pose normal slot');
      if (weight === 0) return;
      for (let i = 0; i < row.length; i++) accumulated[i] = real(accumulated[i] + real(row[i] * weight));
    },
    /**
     * Freeze this accumulation into a validated final-normal commit.
     * @returns {Function} Publish the prepared result into the same live attribute.
     * @throws {OgreMaxError} Float32 finalization or normalization overflow.
     */
    finish() {
      const values = new Float32Array(attribute.array.length);
      for (let vertex = 0; vertex < base.length / 3; vertex++) {
        const offset = vertex * 3, vector = Array.from(accumulated.subarray(offset, offset + 3));
        let size = length(vector);
        if (real(size + Math.fround(1e-4)) < 1) {
          const weight = real(1 - size);
          for (let i = 0; i < 3; i++) vector[i] = real(vector[i] + real(base[offset + i] * weight));
        }
        size = length(vector);
        if (size > 0) {
          const inverse = real(1 / size);
          for (let i = 0; i < 3; i++) vector[i] = real(vector[i] * inverse);
        }
        values.set(vector, vertex * 4); values[vertex * 4 + 3] = 1;
      }
      return () => { attribute.array.set(values); attribute.needsUpdate = true; };
    }
  };
}

/**
 * Snapshot each unique live source normal stream for owned mixer rollback.
 * Generated LOD/pass views may expose the same attribute many times. Restoration
 * keeps identity and marks changed data dirty so a later GPU upload sees the
 * restored values; unchanged streams do not receive artificial version bumps.
 * CPU values are covered, not arbitrary nested-render/application side effects.
 * @param {THREE.Object3D} root - Original animation family graph.
 * @returns {Function} Restore every changed normal stream, reporting first error after attempts.
 * @internal
 */
export function capturePoseNormals(root) {
  const snapshots = new Map();
  root.traverse(object => {
    const attribute = sources.get(object.geometry)?.attribute;
    if (attribute && !snapshots.has(attribute)) snapshots.set(attribute, attribute.array.slice());
  });
  return () => {
    let failure, failed = false;
    for (const [attribute, values] of snapshots) {
      try {
        if (values.every((value, index) => Object.is(value, attribute.array[index]))) continue;
        attribute.array.set(values); attribute.needsUpdate = true;
      } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
}

/**
 * Bake live pre-world normals and skeletal tangents into a fresh draw snapshot.
 * Source-aware absolute normals take precedence only when their private stream
 * is active; otherwise native relative/absolute morph coefficients are applied.
 * The same weighted bind/bone matrices as native skinning transform directions
 * without translations, matching native skin-normal/tangent shader arithmetic.
 * Tangents retain their source handedness (w for four-component attributes);
 * three-component native tangents remain three-component. No orthogonalization
 * or invented tangent morph track is introduced. Normal-less skeletal geometry
 * can still bake tangents. No world direction transform is applied here: the caller
 * bakes its static matrix or leaves it to native instance drawing afterwards.
 * The copied override stream becomes inactive, preventing its untransformed
 * normal from replacing the snapshot's transformed normal at shader time.
 * Source buffers/materials remain untouched. Complete finite planning precedes
 * writes to the fresh output; arbitrary native method overrides are out of scope.
 * @param {THREE.Object3D} owner - Original posed drawable with current bone matrices.
 * @param {THREE.BufferGeometry} geometry - Fresh caller-owned geometry snapshot.
 * @returns {void}
 * @throws {OgreMaxError} Invalid normal/tangent layouts, missing skin bindings or
 * bones, or Float32-overflowing baked direction/handedness values.
 * @internal
 */
export function bakeDrawableDirections(owner, geometry) {
  const normal = owner.geometry.getAttribute('normal'), output = geometry.getAttribute('normal');
  const tangent = owner.geometry.getAttribute('tangent'), tangentOutput = geometry.getAttribute('tangent');
  const data = sources.get(owner.geometry);
  const useNormal = !!normal && !!(data || owner.isSkinnedMesh || owner.geometry.morphAttributes.normal);
  const useTangent = !!tangent && owner.isSkinnedMesh;
  if (!useNormal && !useTangent) return;
  const count = owner.geometry.getAttribute('position').count;
  if (useNormal) check(normal.itemSize === 3 && normal.count === count
    && output?.count === count && output.itemSize === 3, 'Invalid baked normal layout');
  if (useTangent) check([3, 4].includes(tangent.itemSize) && tangent.count === count
    && tangentOutput?.count === count && tangentOutput.itemSize === tangent.itemSize, 'Invalid baked tangent layout');
  const influences = owner.morphTargetInfluences ?? [];
  const values = useNormal ? new Float32Array(count * 3) : undefined;
  const tangentValues = useTangent ? new Float32Array(count * tangent.itemSize) : undefined;
  const vector = new THREE.Vector3(), tangentVector = new THREE.Vector3(), delta = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), boneMatrix = new THREE.Matrix4(), directionMatrix = new THREE.Matrix3();
  const indices = owner.geometry.getAttribute('skinIndex'), weights = owner.geometry.getAttribute('skinWeight');
  const index = new THREE.Vector4(), weight = new THREE.Vector4();
  if (owner.isSkinnedMesh) check(indices?.itemSize === 4 && weights?.itemSize === 4
    && indices.count === count && weights.count === count, 'Missing baked direction skin bindings');
  for (let vertex = 0; vertex < count; vertex++) {
    if (useNormal && data && data.attribute.getW(vertex) > 0.5) vector.fromBufferAttribute(data.attribute, vertex);
    else if (useNormal) {
      vector.fromBufferAttribute(normal, vertex);
      const morphs = owner.geometry.morphAttributes.normal;
      if (morphs) {
        if (!owner.geometry.morphTargetsRelative) vector.multiplyScalar(1 - influences.reduce((sum, weight) => sum + weight, 0));
        for (let slot = 0; slot < morphs.length; slot++) {
          vector.addScaledVector(delta.fromBufferAttribute(morphs[slot], vertex), influences[slot] ?? 0);
        }
      }
    }
    if (useTangent) tangentVector.fromBufferAttribute(tangent, vertex);
    if (owner.isSkinnedMesh) {
      matrix.elements.fill(0);
      index.fromBufferAttribute(indices, vertex); weight.fromBufferAttribute(weights, vertex);
      for (let slot = 0; slot < 4; slot++) {
        const amount = weight.getComponent(slot); if (amount === 0) continue;
        const id = index.getComponent(slot), bone = owner.skeleton.bones[id], inverse = owner.skeleton.boneInverses[id];
        check(bone && inverse, 'Missing baked normal bone');
        boneMatrix.multiplyMatrices(bone.matrixWorld, inverse);
        for (let component = 0; component < 16; component++) matrix.elements[component] += boneMatrix.elements[component] * amount;
      }
      matrix.premultiply(owner.bindMatrixInverse).multiply(owner.bindMatrix);
      directionMatrix.setFromMatrix4(matrix);
      if (useNormal) vector.applyMatrix3(directionMatrix);
      if (useTangent) tangentVector.applyMatrix3(directionMatrix);
    }
    for (let component = 0; component < 3; component++) {
      if (useNormal) values[vertex * 3 + component] = real(vector.getComponent(component));
      if (useTangent) tangentValues[vertex * tangent.itemSize + component] = real(tangentVector.getComponent(component));
    }
    if (useTangent && tangent.itemSize === 4) tangentValues[vertex * 4 + 3] = real(tangent.getW(vertex));
  }
  for (let vertex = 0; vertex < count; vertex++) {
    if (useNormal) output.setXYZ(vertex, values[vertex * 3], values[vertex * 3 + 1], values[vertex * 3 + 2]);
    if (useTangent) {
      const offset = vertex * tangent.itemSize;
      tangentOutput.setXYZ(vertex, tangentValues[offset], tangentValues[offset + 1], tangentValues[offset + 2]);
      if (tangent.itemSize === 4) tangentOutput.setW(vertex, tangentValues[offset + 3]);
    }
  }
  if (useNormal) output.needsUpdate = true;
  if (useTangent) tangentOutput.needsUpdate = true;
  const copied = geometry.getAttribute(attributeName);
  if (data && copied) {
    for (let vertex = 0; vertex < copied.count; vertex++) copied.setW(vertex, 0);
    copied.needsUpdate = true;
  }
}

/**
 * Retain the earlier internal snapshot entry point; now preserves tangents too.
 * @param {THREE.Object3D} owner - Original posed drawable.
 * @param {THREE.BufferGeometry} geometry - Fresh owned geometry snapshot.
 * @returns {void}
 * @throws {OgreMaxError} Invalid or overflowing normal/tangent/skin bindings.
 * @internal
 */
export function bakeDrawableNormals(owner, geometry) { bakeDrawableDirections(owner, geometry); }

/**
 * Prepare an owned native normal-shader variant without touching borrowed input.
 * Existing compile/cache/draw hooks and material-library lineage are preserved.
 * Replacement runs after native morph normals but before skinning/normalMatrix;
 * w=0 leaves ordinary native morph evaluation intact. Unlit programs without the
 * normal chunk remain unmodified; arbitrary custom normal programs must expose
 * that native chunk to participate, rather than having GLSL guessed or rewritten.
 * The shared private marker prevents repeated preparation through LOD/pass/scheme
 * material variants and never trusts executable claims in userData.
 * @param {THREE.Object3D} owner - Actual original/generated source drawable.
 * @param {THREE.Material} source - Borrowed or previously prepared material.
 * @returns {THREE.Material} Owned variant or unchanged source when unnecessary.
 * @throws {*} Original native cloning or material-hook access failure.
 * @internal
 */
export function poseNormalMaterial(owner, source) {
  if (!hasPoseNormals(owner.geometry) || hasMaterialTransform(source, 'pose-normal', shaderScope)) return source;
  const result = cloneMaterial(source);
  try {
    const compile = result.onBeforeCompile, cache = result.customProgramCacheKey;
    check(typeof compile === 'function' && typeof cache === 'function', 'Invalid source normal material hooks');
    result.onBeforeCompile = function(shader, renderer) {
      compile.call(this, shader, renderer);
      const chunk = '#include <morphnormal_vertex>';
      if (!shader.vertexShader.includes(chunk)) return;
      const declaration = this.glslVersion === THREE.GLSL3 ? 'in' : 'attribute';
      shader.vertexShader = `${declaration} vec4 ${attributeName};\n` + shader.vertexShader.replace(chunk,
        `${chunk}\nif (${attributeName}.w > 0.5) objectNormal = ${attributeName}.xyz;`);
    };
    result.customProgramCacheKey = function() { return cache.call(this) + '|ogre-pose-normal-v1'; };
    markMaterialTransform(result, 'pose-normal', shaderScope);
    return result;
  } catch (error) {
    try { result.dispose(); } catch { /* Preserve preparation failure. */ }
    throw error;
  }
}
