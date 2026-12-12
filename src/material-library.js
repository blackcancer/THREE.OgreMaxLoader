import { check } from './xml.js';
import { originalMaterial } from './material-variants.js';

/** Native converted technique libraries; no cyclic userData or JSON pointers. @internal */
const libraries = new WeakMap();

/**
 * Associate every converted technique with the complete source-order library.
 * The weak registry avoids cycles through material.userData and retains runtime
 * resource identities through loader-created variants. Arrays are privately
 * copied; changing an application's returned list does not change XML indices.
 * @param {THREE.Material[]} techniques - First pass of each converted technique.
 * @returns {void}
 * @internal
 */
export function registerMaterialTechniques(techniques) {
  const library = techniques.slice();
  for (const material of library) libraries.set(material, library);
}

/**
 * Resolve an XML technique index against native or explicit adapted materials.
 * Native libraries retain original declaration order independently of which
 * scheme becomes the default surface. Adapters may expose ogreTechniques in
 * userData as before; index zero without a library means the supplied material.
 * @param {THREE.Material} material - Resource or loader-created variant.
 * @param {number} index - Nonnegative source technique index.
 * @returns {THREE.Material} Technique's first pass.
 * @throws {OgreMaxError} E_RANGE for a missing/invalid technique.
 */
export function materialTechnique(material, index) {
  const source = originalMaterial(material), library = libraries.get(source);
  const result = library ? library[index] : index === 0 ? source : source.userData.ogreTechniques?.[index];
  check(result?.isMaterial, 'Render texture technique index out of range', 'E_RANGE');
  return result;
}

/**
 * Select a converted technique for a named viewport scheme at highest detail.
 * Within one scheme the lowest lod_index wins, with declaration order breaking
 * ties. Unknown schemes fall back to Default, then the first converted scheme.
 * Arbitrary device/GPU support selection and material LOD changes are separate
 * contracts. Explicit adapter ogreSchemes mappings remain supported and are
 * checked rather than passing malformed material objects to the renderer.
 * @param {THREE.Material} material - Resource or loader-created variant.
 * @param {string} scheme - Case-sensitive OGRE scheme name.
 * @returns {THREE.Material} Selected first-pass material.
 * @throws {OgreMaxError} E_ADAPTER for invalid explicit scheme materials.
 */
export function materialScheme(material, scheme) {
  const source = originalMaterial(material), library = libraries.get(source);
  if (!library) {
    const map = source.userData.ogreSchemes;
    const result = map && Object.hasOwn(map, scheme) ? map[scheme] : material;
    check(result?.isMaterial, 'Invalid material scheme', 'E_ADAPTER');
    return result;
  }
  const select = name => library.filter(value => value.userData.ogreScheme === name)
    .reduce((best, value) => !best || value.userData.ogreLodIndex < best.userData.ogreLodIndex ? value : best, null);
  const selected = select(scheme) || select('Default') || library[0];
  return selected === source ? material : selected;
}

/**
 * Visit all technique/pass resources, including adapter-owned libraries.
 * Identity-based traversal tolerates cyclic adapter graphs and shared passes;
 * this is resource enumeration, not permission to dispose borrowed materials.
 * @param {THREE.Material} material - Library root.
 * @returns {Set<THREE.Material>} Unique reachable material resources.
 * @internal
 */
export function materialResources(material) {
  const result = new Set(), stack = [material];
  while (stack.length) {
    const current = stack.pop();
    if (!current?.isMaterial || result.has(current)) continue;
    result.add(current);
    const library = libraries.get(originalMaterial(current));
    for (const list of [library || [], current.userData.passes || [],
      current.userData.ogreTechniques || [], Object.values(current.userData.ogreSchemes || {})]) {
      for (const resource of list) stack.push(resource);
    }
  }
  return result;
}
