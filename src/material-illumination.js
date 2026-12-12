import { originalMaterial } from './material-variants.js';

const techniques = new WeakMap();

/**
 * Register converted fixed-function passes for technique-wide illumination.
 * The private stream cannot be fabricated by XML metadata and contains no
 * serialized material references. Advanced scripts still require adaptation;
 * this registry is not a compiler for arbitrary GPU programs or texture ops.
 * @param {THREE.Material[]} materials - Source-order converted technique.
 * @param {object[]} descriptions - Parsed pass colour/alpha/texture policy.
 * @returns {void}
 * @internal
 */
export function rememberAutomaticIllumination(materials, descriptions) {
  const stream = materials.map((material, index) => ({ material, ...descriptions[index] }));
  for (const material of materials) techniques.set(material, stream);
}

/**
 * Identify an unlit fixed-function OGRE pass by private conversion identity.
 * Application shaders and the optional StarMade profile own their colours.
 * @param {THREE.Material} pass - Original material or loader-owned variant.
 * @returns {boolean} Whether a secondary colour stream can feed GL colour sum.
 * @internal
 */
export function acceptsSecondaryColour(pass) {
  return pass.isMeshBasicMaterial === true && techniques.has(originalMaterial(pass));
}

/**
 * Compile the source-order ambient, direct-light, then decal heuristic.
 * Unlike independent BRDF splitting, phase transitions apply to the complete
 * technique: later untextured passes can contribute nothing. Ambient-only
 * passes remain whole; alpha-rejected split passes retain texture alpha but
 * ignore texture RGB. A missing initial ambient contribution seeds depth with
 * a black default pass. Explicit complete manual stages take precedence at the
 * caller. ColourBlack comparisons include source alpha, not only RGB.
 * Iterated/programmed passes are outside the native converted script subset.
 * @param {THREE.Material} material - Current source or runtime variant.
 * @param {Map<THREE.Material,THREE.Material>} [peers] - Current technique variants
 * for one drawable and geometry slot, keyed by original resource identity.
 * @returns {object|null} This pass's ambient/perLight/decal roles and description,
 * or null for ordinary Three/adapted/profile-specific materials.
 * @internal
 */
export function automaticIlluminationPlan(material, peers) {
  const original = originalMaterial(material), stream = techniques.get(original);
  if (!stream) return null;
  let phase = 'ambient', haveAmbient = false, selected;
  const black = (colour, alpha = 1) => colour.every(value => value === 0) && alpha === 1;
  for (const description of stream) {
    const current = description.material === original ? material : peers?.get(description.material) ?? description.material;
    const ambient = current.userData.ambient ?? [1, 1, 1, 1];
    const diffuse = current.color.toArray(), specular = current.specular?.toArray() ?? [0, 0, 0];
    const emissive = current.emissive?.toArray() ?? description.emissive;
    const lit = !current.isMeshBasicMaterial;
    const ambientOnly = !lit || !current.colorWrite
      || (black(diffuse, current.opacity) && black(specular, description.specularAlpha));
    const roles = { ambient: null, perLight: null, decal: null, description };
    if (phase === 'ambient') {
      if (ambientOnly) {
        roles.ambient = 'whole'; haveAmbient = true;
        if (description.material === original) selected = roles;
        continue;
      }
      if (!black(ambient.slice(0, 3), ambient[3] ?? 1)
        || !black(emissive, description.emissiveAlpha) || description.alphaRejected) {
        roles.ambient = 'split'; haveAmbient = true;
      }
      if (!haveAmbient) { roles.ambient = 'seed'; haveAmbient = true; }
      phase = 'perLight';
    }
    if (phase === 'perLight') {
      if (lit && (!black(diffuse, current.opacity) || !black(specular, description.specularAlpha))) roles.perLight = 'split';
      phase = 'decal';
    }
    if (description.textureCount > 0) roles.decal = lit ? 'split' : 'whole';
    if (description.material === original) selected = roles;
  }
  return selected;
}
