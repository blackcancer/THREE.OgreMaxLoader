import { copyTextureLayers } from './texture-layers.js';
import { check } from './xml.js';

/** Original material identity, independent of user-visible names or JSON metadata. */
const origins = new WeakMap();
/** Private transform lineage; XML/userData cannot pretend a shader is prepared. @internal */
const transforms = new WeakMap(), scopeOwners = new WeakMap();

/**
 * Give an ephemeral preparation graph the actual graph's transform identity.
 * @param {object} scope - Private traversal facade.
 * @param {THREE.Object3D} owner - Real rendered graph.
 * @returns {void}
 * @internal
 */
export function aliasMaterialScope(scope, owner) { scopeOwners.set(scope, owner); }

/**
 * Mark an owned variant's shader transform for one rendered graph.
 * @param {THREE.Material} material - Newly prepared material.
 * @param {string} kind - Internal transform family.
 * @param {object} scope - Graph or aliased preparation scope.
 * @returns {void}
 * @internal
 */
export function markMaterialTransform(material, kind, scope) {
  const marks = new Map(transforms.get(material));
  marks.set(kind, scopeOwners.get(scope) || scope); transforms.set(material, marks);
}

/**
 * Check private lineage before composing a shader transform a second time.
 * @param {THREE.Material} material - Source or loader variant.
 * @param {string} kind - Internal transform family.
 * @param {object} scope - Graph or aliased preparation scope.
 * @returns {boolean} Whether the same graph already prepared this family.
 * @internal
 */
export function hasMaterialTransform(material, kind, scope) {
  return transforms.get(material)?.get(kind) === (scopeOwners.get(scope) || scope);
}

/**
 * Clone a Three.js material while preserving program hooks and runtime references.
 * Compile/cache and per-draw onBeforeRender hooks are retained explicitly;
 * native r160 Material.copy does not retain those instance callbacks. Function
 * references keep their native call semantics, including lexical arrow scopes.
 * Native Material.copy JSON-serializes userData, which cannot retain material scheme
 * objects or cyclic technique libraries. Copy through a read-only prototype view
 * instead: the source is never temporarily mutated, and metadata gets a new own map.
 * Shader uniform records remain shared so program-driven updates and render-target
 * samplers stay live. Records explicitly mapped to XML custom parameters are
 * independent: per-draw assignment must not mutate the caller's source record.
 * Their initial values remain references until the binding replaces them.
 * The dictionary is independent; override a record, not its value.
 * Custom clone implementations must return a distinct native identity/UUID;
 * validation precedes any mutation of the returned value or borrowed source.
 * @param {THREE.Material} source - Caller-owned or previously derived material.
 * @param {function(THREE.Material):THREE.Material} [create] - Cross-family
 * copy from the metadata-free source view, before restoring private lineage.
 * @param {boolean} [independent=false] - Start a distinct material identity
 * for an adapted alias library with its own schemes and pass graph.
 * @returns {THREE.Material} Independently mutable material with shared resource refs.
 * @throws {OgreMaxError} E_RUNTIME for a non-independent custom clone.
 */
export function cloneMaterial(source, create, independent = false) {
  const view = Object.create(source);
  view.userData = {};
  if (source.uniforms) view.uniforms = {};
  const result = create ? create(view) : source.clone.call(view);
  check(result?.isMaterial && result !== source && result !== view && typeof result.uuid === 'string' && result.uuid !== source.uuid,
    'Material clone must return an independent native material', 'E_RUNTIME');
  if (source.uniforms) {
    result.uniforms = { ...source.uniforms };
    for (const name of Object.keys(result.uniforms)) {
      if (Object.hasOwn(source.userData.ogreCustomParameterUniforms ?? {}, name)) {
        result.uniforms[name] = { ...source.uniforms[name] };
      }
    }
  }
  result.userData = { ...source.userData };
  copyTextureLayers(source, result);
  result.onBeforeCompile = source.onBeforeCompile;
  result.onBeforeRender = source.onBeforeRender;
  result.customProgramCacheKey = source.customProgramCacheKey;
  if (!independent) origins.set(result, origins.get(source) || source);
  if (transforms.has(source)) transforms.set(result, new Map(transforms.get(source)));
  return result;
}

/**
 * Match a runtime material variant to its original resource without name collisions.
 * @param {THREE.Material} candidate - Material in a scene graph.
 * @param {THREE.Material} source - Material selected by an XML resource reference.
 * @returns {boolean} True for the resource and its loader-created variants.
 */
export function materialVariantOf(candidate, source) {
  return (origins.get(candidate) || candidate) === (origins.get(source) || source);
}

/**
 * Resolve a loader-created material variant to its original resource identity.
 * Application/native clones without loader ownership remain their own source.
 * @param {THREE.Material} material - Original or owned runtime variant.
 * @returns {THREE.Material} Original resource, never a serialized metadata pointer.
 * @internal
 */
export function originalMaterial(material) { return origins.get(material) || material; }
