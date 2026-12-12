import { check } from './xml.js';

/**
 * Prepare reversible native light-intensity selection for additive illumination.
 * Snapshot all supported light identities/intensities without changing visibility,
 * layers, parenting, targets, source coefficients or native light-array ordering.
 * Ambient keeps ambient/hemisphere/probe intensity and zeros direct lights;
 * per_light keeps exactly one direct light and zeros the rest; full restores the
 * snapshot. OGRE specular/attenuation hooks consequently see the selected live
 * intensity without having to rebuild their private light indices.
 *
 * This is a trusted synchronous frame scope, not a light-culling query. Lights
 * added/removed/replaced after creation are outside its snapshot. Application
 * intensity edits during the scope are overwritten on restoration. A failed
 * assignment rolls back all previous values and preserves the first operation
 * error. Final restoration attempts every light even if a custom setter throws;
 * source getters/setters can still make actual restoration impossible.
 * @param {THREE.Object3D} root - Fully assembled native lighting graph.
 * @returns {object} Frozen scope with frozen borrowed lights array, current
 * frozen {stage,light} record, select(stage,light), restore() and dispose().
 * Calling restore/dispose closes the scope; select afterwards rejects.
 * @throws {OgreMaxError} Invalid graph/light/intensity/stage or foreign selection.
 * @throws {*} Native getter/setter failure after attempted rollback/restoration.
 */
export function createOgreStencilLightScope(root) {
  check(root?.isObject3D && typeof root.traverse === 'function', 'Illumination light scope requires an Object3D');
  const records = [];
  root.traverse(light => {
    if (!light.isLight) return;
    const ambient = Boolean(light.isAmbientLight || light.isHemisphereLight || light.isLightProbe || light.userData.ogreLightContributions?.ambient);
    const direct = Boolean(light.isDirectionalLight || light.isPointLight || light.isSpotLight || light.isRectAreaLight);
    check(ambient || direct, 'Unsupported illumination light category', 'E_UNSUPPORTED');
    check(Number.isFinite(light.intensity) && Number.isFinite(Math.fround(light.intensity)), 'Invalid illumination light intensity', 'E_RANGE');
    records.push({ light, ambient, intensity: light.intensity });
  });
  let closed = false, current = Object.freeze({ stage: 'full', light: null });
  const restore = () => {
    if (closed) return; closed = true;
    let failed = false, failure;
    for (const record of records) {
      try { record.light.intensity = record.intensity; }
      catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    current = Object.freeze({ stage: 'full', light: null });
    if (failed) throw failure;
  };
  return Object.freeze({
    lights: Object.freeze(records.map(record => record.light)),
    get current() { return current; },
    select(stage, light = null) {
      check(!closed, 'Illumination light scope is closed', 'E_RUNTIME');
      check(['ambient', 'per_light', 'full'].includes(stage), 'Invalid light illumination stage');
      check(stage === 'per_light' ? records.some(record => record.light === light && !record.ambient) : light === null,
        'Illumination selection needs one supplied direct light, or null');
      const previous = records.map(record => record.light.intensity);
      try {
        for (const record of records) record.light.intensity = stage === 'full'
          || stage === 'ambient' && record.ambient || stage === 'per_light' && record.light === light ? record.intensity : 0;
      } catch (error) {
        for (const [index, record] of records.entries()) {
          try { record.light.intensity = previous[index]; } catch { /* Retain the original setter failure. */ }
        }
        throw error;
      }
      current = Object.freeze({ stage, light });
    },
    restore, dispose: restore
  });
}
