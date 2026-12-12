import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial } from './material-variants.js';

const bindings = new WeakMap();
const operation = '\ngl_Position.y += ogreTerrainDelta.x * (-min(0.0, sign(ogreTerrainDelta.y - ogreTerrainMorph.y))) * ogreTerrainMorph.x;\n';

/**
 * Release a private variant through the operation's at-most-once ledger.
 * Minimal legacy contexts delete before invoking disposal too.
 * @param {object} binding - Native morph ownership record.
 * @param {THREE.Material} material - Independently owned variant.
 * @returns {void}
 * @throws {*} Original disposal error after ownership removal.
 * @internal
 */
function releaseVariant(binding, material) {
  if (binding.context.release) binding.context.release(material);
  else { binding.context.allocated.delete(material); material.dispose(); }
}

/**
 * Find the single active projection include without accepting commented code.
 * Comments become equal-length whitespace, preserving insertion offsets. This
 * is a stage/identifier check, not a general GLSL parser or compiler substitute.
 * @param {string} source - Converted vertex shader text.
 * @returns {number} Offset immediately after the active include directive.
 * @throws {OgreMaxError} E_ADAPTER for absent/duplicate stages or reserved names.
 */
function projectionOffset(source) {
  check(typeof source === 'string', 'Terrain morph shader must be text', 'E_ADAPTER');
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, comment => comment.replace(/[^\r\n]/g, ' '));
  const matches = [...code.matchAll(/^[\t ]*#include[\t ]+<project_vertex>/gm)];
  check(matches.length === 1 && !/\bogreTerrain(?:Delta|Morph)\b/.test(code), 'Terrain morph needs one active projection stage and unoccupied shader identifiers', 'E_ADAPTER');
  return matches[0].index + matches[0][0].length;
}

/**
 * Validate and register a decoded terrain vertex-delta stream for morphing.
 * ogreTerrainDelta is an unnormalized vec2 attribute matching position count:
 * x is the decoded height delta, y the nonnegative global vertex LOD threshold.
 * Storage must bind to floating shader inputs under Three.js r160: float32,
 * float16 (WebGL2), signed/unsigned 8/16-bit or clamped unsigned bytes. Native
 * 32-bit integer pointers, Float64 storage, explicit IntType and instanced delta
 * streams cannot supply this per-vertex vec2 contract and reject before upload.
 * Geometry is never edited. Each mesh owns a parameter record and lazily created
 * material variants; original/borrowed materials and their hooks remain unchanged.
 * @param {THREE.Mesh} mesh - Owned decoded terrain level.
 * @param {object} context - Resource transaction retaining created variants.
 * @returns {{value: THREE.Vector2}} Owned transition/target uniform record.
 * @throws {OgreMaxError} E_ADAPTER for malformed delta/position data or ownership.
 */
export function registerTerrainMorph(mesh, context) {
  check(!bindings.has(mesh), 'Terrain Mesh already has a morph controller', 'E_ADAPTER');
  const position = mesh.geometry?.getAttribute('position'), delta = mesh.geometry?.getAttribute('ogreTerrainDelta');
  check(position?.itemSize === 3 && delta?.itemSize === 2 && delta.count === position.count && !delta.normalized, 'Terrain morph needs unnormalized vec2 deltas matching vec3 positions', 'E_ADAPTER');
  const floatInput = [Float32Array, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array].some(type => delta.array instanceof type);
  check(floatInput && delta.gpuType !== THREE.IntType && !delta.isInstancedBufferAttribute && !delta.data?.isInstancedInterleavedBuffer, 'Terrain morph deltas must bind as per-vertex floating vec2 inputs', 'E_ADAPTER');
  check(context?.allocated instanceof Set, 'Terrain morph requires an ownership transaction', 'E_ADAPTER');
  for (let i = 0; i < delta.count; i++) {
    const height = delta.getX(i), threshold = delta.getY(i);
    check(Number.isFinite(Math.fround(height)) && Number.isSafeInteger(threshold) && threshold >= 0 && Number.isFinite(Math.fround(threshold)), 'Invalid terrain morph vertex delta/LOD threshold', 'E_ADAPTER');
  }
  const uniform = { value: new THREE.Vector2(0, 0) };
  bindings.set(mesh, { uniform, variants: new Map(), context, initialMaterial: mesh.material });
  context.onDispose?.(() => disposeTerrainMorph(mesh));
  return uniform;
}

/**
 * Snapshot morph material slots and cache identities for combined update rollback.
 * Newly generated variants are removed/released on rollback rather than cached
 * from a rejected frame. All slot restorations and cleanups are attempted; source
 * callbacks/getter/setter side effects outside these owned fields are not undone.
 * @param {THREE.Object3D} root - Controlled scene or subtree.
 * @returns {Function} Idempotent restoration and fresh-variant cleanup.
 * @internal
 */
export function captureTerrainMorph(root) {
  const states = [];
  root.traverse(mesh => { const binding = bindings.get(mesh); if (binding) states.push({ mesh, binding, material: mesh.material, variants: new Map(binding.variants) }); });
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    let failed = false, failure;
    const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    for (const state of states) {
      const retained = new Set(state.variants.values()), fresh = new Set(Array.from(state.binding.variants.values()).filter(material => !retained.has(material)));
      state.binding.variants.clear(); for (const [key, value] of state.variants) state.binding.variants.set(key, value);
      attempt(() => { state.mesh.material = state.material; });
      for (const material of fresh) attempt(() => releaseVariant(state.binding, material));
    }
    if (failed) throw failure;
  };
}

/**
 * Detach morph programs and attempt every owned variant cleanup once. Source
 * materials/hooks/geometry and later application replacements remain untouched.
 * Generated material arrays are restored slot by slot to their source identities.
 * Bindings disappear before callbacks so teardown re-entry cannot repeat cleanup.
 * @param {THREE.Object3D} root - Scene or controlled page subtree.
 * @returns {void}
 * @throws {*} First restoration/cleanup failure after attempting the full scope.
 * @internal
 */
export function disposeTerrainMorph(root) {
  let failed = false, failure;
  const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
  root.traverse(mesh => {
    const binding = bindings.get(mesh); if (!binding) return; bindings.delete(mesh);
    const originals = new Map(); for (const [source, variant] of binding.variants) if (source !== variant) originals.set(variant, source);
    attempt(() => {
      if (Array.isArray(mesh.material)) {
        if (mesh.material.some(material => originals.has(material))) {
          const restored = mesh.material.map(material => originals.get(material) ?? material), initial = binding.initialMaterial;
          mesh.material = Array.isArray(initial) && initial.length === restored.length && restored.every((material, index) => initial[index] === material) ? initial : restored;
        }
      } else if (originals.has(mesh.material)) mesh.material = originals.get(mesh.material);
    });
    const resources = new Set(binding.variants.values()); binding.variants.clear();
    for (const material of resources) attempt(() => releaseVariant(binding, material));
  });
  if (failed) throw failure;
}

/**
 * Plan owned morph variants for the currently selected terrain materials.
 * Called after composite material selection and before native render collection.
 * Standard Three.js shaders receive the pinned terrain operation immediately
 * after projection: delta * sign-select * transition is added to clip-space Y.
 * Compatible custom shaders must contain exactly one active project_vertex
 * include; commented stages/identifiers do not count as executable shader text.
 * Existing compile hooks/cache keys run unchanged on owned clones. Arrays and
 * independent meshes have independent parameter records; source uniforms/hooks
 * are never overwritten. Created variants are retained even on later failure.
 * Caster materials are not implicitly replaced: OGRE derives its default caster
 * separately from the visible terrain program. Custom depth/distance resources
 * remain caller-selected and their programs are not guessed from colour shaders.
 * Shader mutation is validated when the native compiler invokes the hook;
 * arbitrary custom programs, shadows/clones/seams and broader composition remain
 * qualification gates. No XML-supplied shader text is evaluated as JavaScript.
 * @param {THREE.Object3D} root - Scene/subtree containing registered terrain meshes.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for incompatible materials or compiler-hook output.
 */
export function updateTerrainMorph(root) {
  const selections = [];
  root.traverse(mesh => {
    const binding = bindings.get(mesh);
    if (!binding) return;
    const array = Array.isArray(mesh.material), sources = array ? mesh.material : [mesh.material];
    const materials = sources.map(source => {
      if (binding.variants.has(source)) return binding.variants.get(source);
      check(source?.isMaterial, 'Terrain morph material needs a compatible projection stage', 'E_ADAPTER');
      if (source.isShaderMaterial) projectionOffset(source.vertexShader);
      check(source.uniforms?.ogreTerrainMorph === undefined, 'Terrain morph uniform name is reserved', 'E_ADAPTER');
      const material = cloneMaterial(source); binding.context.allocated.add(material);
      const compile = material.onBeforeCompile;
      material.onBeforeCompile = function(shader, renderer) {
        compile.call(this, shader, renderer);
        const offset = projectionOffset(shader.vertexShader);
        check(shader.uniforms.ogreTerrainMorph === undefined || shader.uniforms.ogreTerrainMorph === binding.uniform, 'Terrain morph compiler uniform collision', 'E_ADAPTER');
        shader.uniforms.ogreTerrainMorph = binding.uniform;
        const qualifier = material.glslVersion === THREE.GLSL3 ? 'in' : 'attribute';
        shader.vertexShader = `${qualifier} vec2 ogreTerrainDelta;\nuniform vec2 ogreTerrainMorph;\n` + shader.vertexShader.slice(0, offset) + operation + shader.vertexShader.slice(offset);
      };
      material.customProgramCacheKey = () => `${source.customProgramCacheKey()}|ogre-terrain-morph:clip-y:v1`;
      if (material.uniforms) material.uniforms.ogreTerrainMorph = binding.uniform;
      binding.variants.set(source, material); binding.variants.set(material, material);
      return material;
    });
    selections.push([mesh, array ? materials : materials[0]]);
  });
  for (const [mesh, material] of selections) mesh.material = material;
}
