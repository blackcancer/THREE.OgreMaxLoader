import { aliasMaterialScope } from './material-variants.js';
import { applyOgreAttenuation } from './light-attenuation.js';
import { applyOgreNativeSpotLighting } from './native-spot.js';
import { applyOgreRectLighting } from './rect-light.js';
import { applyFog } from './fog.js';
import { bindOgreCustomParameters } from './custom-parameters.js';
import { shadowMaterialSource } from './shadows.js';

/** Operation-owned runtime mode, not editable XML/application metadata. @internal */
const policies = new WeakMap();

/**
 * Record the successfully activated graph's lighting policy for RTT schemes.
 * @param {THREE.Object3D} root - Imported graph.
 * @param {'ogre'|'three'} mode - Effective loader lighting mode.
 * @returns {void}
 * @internal
 */
export function registerSchemeRuntime(root, mode) { policies.set(root, mode); }

/**
 * Release the private scheme policy on whole-operation unload.
 * @param {THREE.Object3D} root - Owned imported graph.
 * @returns {void}
 * @internal
 */
export function disposeSchemeRuntime(root) { policies.delete(root); }

/**
 * Prepare alternative technique materials using the imported graph's runtime.
 * A private traversal facade exposes the real lights and material-only holders:
 * it never reparents live lights/renderables, never replaces the ordinary graph's
 * lighting restorer and never releases its shadow material layer. Private shader
 * lineage avoids double-wrapping already prepared Default/RTT material variants.
 * Fog and explicit XML custom-parameter mappings apply to the staged pass stream.
 * Cleanup restores materials/callbacks only while owning their installed values,
 * preserving deliberate application replacements. Temporary lighting/fog clones
 * are disposed after the scoped render; geometry and borrowed programs survive.
 * Arbitrary program translation, device support and user callback side effects
 * are not supplied by this preparation scope.
 * @param {THREE.Object3D} root - Graph after a temporary scheme is installed.
 * @returns {function():void} Idempotent cleanup; also used on preparation failure.
 * @throws {OgreMaxError} Invalid light coefficients or uniform mappings.
 * @internal
 */
export function prepareSchemeRuntime(root) {
  const mode = policies.get(root), records = [], fogVariants = new Set(), callbacks = new Map(), lights = [];
  root.traverse(object => {
    if (object.isPointLight || object.isSpotLight) lights.push([object, object.decay, object.distance]);
    if (!object.material || object.userData.ogreShadowReceiverOverlay) return;
    const source = shadowMaterialSource(object);
    records.push({ object, source: object.material, proxy: { material: source, userData: {} }, mapped: undefined });
    callbacks.set(object, { previous: object.onBeforeRender, installed: undefined });
  });
  const scope = {
    isObject3D: true, fog: root.fog,
    userData: { ogreUnitConversion: root.userData.ogreUnitConversion },
    traverse(callback) {
      root.traverse(object => { if (object.isLight) callback(object); });
      for (const record of records) callback(record.proxy);
    },
    traverseVisible(callback) { root.traverseVisible(callback); }
  };
  aliasMaterialScope(scope, root);
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    for (const { object, source, mapped } of records) if (object.material === mapped) object.material = source;
    for (const [object, state] of callbacks) if (object.onBeforeRender === state.installed) object.onBeforeRender = state.previous;
    let failed = false, failure;
    try { scope.userData.restoreOgreLighting?.(); }
    catch (error) { failed = true; failure = error; }
    for (const [light, decay, distance] of lights) { light.decay = decay; light.distance = distance; }
    for (const material of fogVariants) {
      try { material.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
  try {
    if (mode === 'ogre') applyOgreAttenuation(scope);
    else if (mode === 'three') applyOgreNativeSpotLighting(scope);
    if (mode) applyOgreRectLighting(scope);
    applyFog(scope, fogVariants);
    for (const record of records) {
      record.mapped = record.proxy.material;
      record.object.material = record.mapped;
    }
    bindOgreCustomParameters(root);
    for (const [object, state] of callbacks) state.installed = object.onBeforeRender;
    return restore;
  } catch (error) {
    for (const [object, state] of callbacks) state.installed = object.onBeforeRender;
    restore(); throw error;
  }
}
