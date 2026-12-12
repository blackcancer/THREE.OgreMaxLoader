import { check } from './xml.js';
import { materialResources } from './material-library.js';
import { withResourceLifecycle } from './resource-lifecycle.js';

const boundCallbacks = new WeakMap();

/**
 * Determine whether a material library needs renderable-local uniform draws.
 * Visit every technique/pass, including inactive RTT schemes and cyclic/shared
 * libraries. Even empty or malformed declarations retain separate draws so
 * later binding validation cannot be hidden by batching. A native uniform has
 * one value per draw, not one value per merged vertex/instance. Distinct XML
 * owners therefore cannot be collapsed without an explicit different shader
 * attribute contract. This never interprets or rewrites application programs.
 * @param {THREE.Material|THREE.Material[]} material - Source material binding.
 * @returns {boolean} Whether any reachable material declares custom bindings.
 * @internal
 */
export function customParameterDrawLocal(material) {
  const slots = Array.isArray(material) ? Array.from(material) : [material];
  return slots.some(slot => Array.from(materialResources(slot)).some(member =>
    member.userData.ogreCustomParameterUniforms !== undefined));
}

/**
 * Find renderable-local OgreMax parameters. Entity submeshes inherit their
 * owning entity's vector. Adapted particle-system drawables similarly inherit
 * their one XML system's vector. Billboard quads inherit their set's vector.
 * Arbitrary parent scene-node parameters are
 * not renderable parameters and must not leak into a child draw.
 * @param {THREE.Object3D} object - Renderable being drawn.
 * @returns {object|undefined} Effective map by source ID.
 */
function parametersFor(object) {
  if (object.userData.ogreCustomParameters) return object.userData.ogreCustomParameters;
  for (let owner = object.parent; owner; owner = owner.parent) {
    if (['entity', 'particleSystem', 'billboardSet'].includes(owner.userData.ogre?.tag)) return owner.userData.ogreCustomParameters;
  }
  return undefined;
}

/**
 * Read an effective XML vec4 without permitting malformed runtime mutations.
 * Sparse arrays, coercible strings and nonfinite/float32-overflow components are
 * rejected before GPU upload. The original array is retained for live updates.
 * @param {object|undefined} parameters Effective ID-to-array lookup.
 * @param {number} id Source custom parameter ID.
 * @returns {number[]} Exactly four finite float32-representable components.
 * @throws {OgreMaxError} E_ADAPTER for a missing or invalid vector.
 */
function parameterValue(parameters, id) {
  const value = parameters?.[id];
  check(Array.isArray(value) && value.length === 4 && Array.from(value).every(component => Number.isFinite(component) && Number.isFinite(Math.fround(component))),
    `Invalid or missing OgreMax custom parameter ${id}`, 'E_ADAPTER');
  return value;
}

/**
 * Validate an application GPU-program adapter's ID-to-uniform mapping before
 * the scene is handed to the renderer. A map uses uniform names as keys and
 * nonnegative OgreMax custom IDs as values. Each uniform must be a ShaderMaterial
 * or RawShaderMaterial vec4 record; no shader source is inferred from XML.
 * @param {THREE.Material} material - Candidate material.
 * @param {THREE.Object3D} object - Renderable owning XML custom parameters.
 * @returns {boolean} Whether this material declares a nonempty binding map.
 * @throws {OgreMaxError} E_ADAPTER for an unusable adapter contract.
 */
function validate(material, object) {
  const mapping = material?.userData?.ogreCustomParameterUniforms;
  if (mapping === undefined) return false;
  check(material.isShaderMaterial && mapping && typeof mapping === 'object' && !Array.isArray(mapping), 'Custom parameters require a ShaderMaterial uniform mapping', 'E_ADAPTER');
  const entries = Object.entries(mapping);
  const parameters = parametersFor(object);
  for (const [name, id] of entries) {
    check(typeof name === 'string' && name.length > 0 && Number.isSafeInteger(id) && id >= 0, 'Invalid custom parameter uniform or ID', 'E_ADAPTER');
    check(material.uniforms?.[name] && Object.hasOwn(material.uniforms[name], 'value'), `Missing custom parameter uniform ${name}`, 'E_ADAPTER');
    parameterValue(parameters, id);
  }
  return entries.length > 0;
}

/**
 * Publish one drawable's XML-mapped vec4 records immediately before GPU upload.
 * Native r160 invokes the material hook after the object hook. A synchronous
 * nested render in that later hook can overwrite shared uniform values and clear
 * uniformsNeedUpdate. Resampling at the final native buffer boundary restores
 * the current drawable's mapping and forces upload, without changing unmapped
 * application uniforms or shader code. All entries validate before assignment.
 * This is also used by the ordinary object callback for direct native clients;
 * final-boundary protection belongs to the scoped Ogre frame/RTT renderer.
 * @param {THREE.Object3D} object - Actual drawable passed to renderBufferDirect.
 * @param {THREE.Material} material - Actual draw material, including pass variants.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for malformed mappings/values, E_RUNTIME for
 * a disposed source. Preceding application side effects are not rolled back.
 * @internal
 */
export function applyOgreCustomParameterDraw(object, material) {
  if (material?.userData?.ogreCustomParameterUniforms === undefined) return;
  return withResourceLifecycle(object, () => {
    if (!validate(material, object)) return;
    const parameters = parametersFor(object);
    const entries = Object.entries(material.userData.ogreCustomParameterUniforms)
      .map(([name, id]) => [name, parameterValue(parameters, id)]);
    for (const [name, value] of entries) material.uniforms[name].value = value;
    material.uniformsNeedUpdate = true;
  });
}

/**
 * Bind explicit GPU-program adapter uniforms to OgreMax customParameter IDs.
 * Called after XML assembly; call again after adding new renderables or changing
 * their materials. The binding is per draw, so entities, particle drawables and
 * billboard quads may share one ShaderMaterial without leaking XML values.
 * Existing onBeforeRender callbacks run first, including billboard facing.
 * Mappings, uniform records and plain four-component numeric arrays are checked
 * on binding and every draw; nonfinite and float32-overflow values are rejected.
 * All entries are validated before this binding replaces any uniform value.
 * This does not roll back side effects of the preceding application callback.
 * Material variants retain mapping metadata but own mapped uniform records.
 * Validate the complete graph before installing any new callback. Sparse/empty
 * material slot arrays reject explicitly. Original resource liveness is held
 * through binding and application draw callbacks; disposed helpers cannot run.
 * A copied callback is rebound for its new owner without retaining the original
 * owner's wrapper/teardown identity. This is not independent GPU clone ownership.
 * Scoped Ogre rendering additionally resamples at the final native buffer draw,
 * after material callbacks. Unscoped native clients retain object-hook binding
 * only; callbacks must not overwrite those records between binding and upload.
 * @param {THREE.Object3D} root - Fully assembled scene or model.
 * @param {object} [context] - Optional owning operation for callback teardown.
 * @returns {number} Number of newly bound renderables.
 * @throws {OgreMaxError} E_ADAPTER when a declared mapping cannot be satisfied.
 */
export function bindOgreCustomParameters(root, context) {
  return withResourceLifecycle(root, () => installBindings(root, context));
}

/**
 * Install owner-local callbacks after all current graph material slots validate.
 * Temporary planning leaves existing hooks untouched on a later invalid vector.
 * Callback registration uses the trusted loader context; arbitrary custom
 * onDispose failures or application hook descriptor setters are not rolled back.
 * @param {THREE.Object3D} root - Live graph protected by the caller's runtime scope.
 * @param {object} [context] - Optional loader teardown registry.
 * @returns {number} Newly installed callbacks.
 * @throws {OgreMaxError} E_ADAPTER for invalid slot/binding/vector contracts.
 * @internal
 */
function installBindings(root, context) {
  check(root?.isObject3D && typeof root.traverse === 'function', 'Custom parameter binding requires an Object3D', 'E_ADAPTER');
  const pending = [];
  root.traverse(object => {
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? Array.from(object.material) : [object.material];
    check(materials.length > 0 && materials.every(material => material?.isMaterial), 'Invalid custom parameter material slots', 'E_ADAPTER');
    if (!materials.map(material => validate(material, object)).some(Boolean)) return;
    if (boundCallbacks.get(object.onBeforeRender)?.owner === object) return;
    check(typeof object.onBeforeRender === 'function', 'Custom parameter draw hook must be a function', 'E_ADAPTER');
    pending.push(object);
  });
  let count = 0;
  for (const object of pending) {
    const original = object.onBeforeRender;
    let previous = original;
    while (boundCallbacks.has(previous)) previous = boundCallbacks.get(previous).previous;
    const callback = function (...args) {
      return withResourceLifecycle(object, () => {
        previous.apply(this, args);
        applyOgreCustomParameterDraw(this, args[4]);
      });
    };
    boundCallbacks.set(callback, { owner: object, previous });
    object.onBeforeRender = callback;
    context?.onDispose?.(() => { if (object.onBeforeRender === callback) object.onBeforeRender = original; });
    count++;
  }
  return count;
}
