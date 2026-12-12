import * as THREE from 'three';
import { check } from './xml.js';
import { resolveURL } from './resources.js';
import { materialRecipe, convertMaterials } from './material.js';
import { samplerSlot, bindRenderSampler } from './render-samplers.js';
import { materialTechnique, materialResources } from './material-library.js';
import { cloneMaterial } from './material-variants.js';

/**
 * Apply explicit adapter aliases to independently mutable passes. Preserve
 * graph sharing and cycles across schemes. A uniform override replaces just
 * its record and any indexed array shell, so unrelated samplers remain live.
 * An explicit render target binding takes precedence over an image alias.
 * The original material, uniform records and arrays stay untouched.
 * @param {THREE.Material} source - Adapted library root.
 * @param {Set<THREE.Material>} members - Reachable passes and schemes.
 * @param {Map<string,string>} aliases - Case-sensitive XML substitutions.
 * @param {function(string):THREE.Texture} texture - Operation texture factory.
 * @param {object} context - Live resource owner.
 * @param {string} name - XML material key used by render texture assignments.
 * @returns {THREE.Material} Owned library entry.
 * @throws {OgreMaxError} E_ADAPTER for an unavailable binding.
 * @internal
 */
function adapt(source, members, aliases, texture, context, name) {
  const assigned = new Map();
  for (const { technique: techniqueIndex, pass: passIndex, textureUnit: unit } of context.materialBindings?.get(name) ?? []) {
    const technique = materialTechnique(source, techniqueIndex);
    const pass = passIndex ? technique.userData.passes?.[passIndex - 1] : technique;
    if (!assigned.has(pass)) assigned.set(pass, new Set());
    assigned.get(pass).add(unit);
  }
  const copies = new Map();
  for (const pass of members) {
    const copy = cloneMaterial(pass, undefined, true);
    context.own(copy);
    copies.set(pass, copy);
    context.aliasPasses.set(copy, pass);
    const names = pass.userData.ogreTextureAliases ?? [];
    for (const [index, alias] of names.entries()) {
      if (!aliases.has(alias) || assigned.get(pass)?.has(index)) continue;
      const slot = pass.userData.ogreTextureSlots?.[index] ?? (index === 0 ? 'map' : undefined);
      check(typeof slot === 'string', 'Missing texture alias slot', 'E_ADAPTER');
      if (slot.startsWith('uniform:')) {
        const binding = samplerSlot(copy, slot.slice(8), 'E_ADAPTER');
        const value = copy.uniforms[binding.name].value;
        const previous = binding.index === undefined ? value : value[binding.index];
        check(previous === null || previous?.isTexture, 'Invalid alias sampler', 'E_ADAPTER');
        bindRenderSampler(copy, binding, { texture: texture(aliases.get(alias)) });
      } else {
        check(Object.hasOwn(copy, slot) && (copy[slot]?.isTexture || (copy[slot] === null && /^(map|\w+Map)$/.test(slot))),
          'Invalid texture alias slot', 'E_ADAPTER');
        const previous = copy[slot], replacement = texture(aliases.get(alias));
        if (!replacement.isRenderTargetTexture && !replacement.isDepthTexture) {
          replacement.flipY = previous?.flipY ?? false;
          replacement.colorSpace = previous?.colorSpace ?? (slot === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace);
          if (previous) {
            for (const field of ['channel', 'wrapS', 'wrapT', 'anisotropy', 'rotation', 'matrixAutoUpdate']) replacement[field] = previous[field];
            for (const field of ['offset', 'repeat', 'center', 'matrix']) replacement[field].copy(previous[field]);
          }
        }
        copy[slot] = replacement;
      }
    }
  }
  for (const { userData } of copies.values()) {
    for (const key of ['passes', 'ogreTechniques']) {
      if (userData[key]) userData[key] = userData[key].map(pass => copies.get(pass));
    }
    if (userData.ogreSchemes) userData.ogreSchemes = Object.fromEntries(
      Object.entries(userData.ogreSchemes).map(([key, pass]) => [key, copies.get(pass)]));
  }
  return copies.get(source);
}

/**
 * Resolve OGRE 1.7 SubMesh texture substitutions before drawable expansion.
 * Only matching tables derive a new library. Cache by source identity and
 * the complete sorted table, since the display name can contain delimiters.
 * Synchronous parsing only records URLs. Async loads use the same mounted
 * locations, named textures, error barrier and ownership as normal images.
 * @param {THREE.Object3D} object - Mesh, line or points with material metadata.
 * @param {object} context - Current resource operation.
 * @param {boolean} [sync=false] - Prohibit image I/O for parse().
 * @returns {THREE.Material} Original entry or selected derived technique.
 * @throws {OgreMaxError} For unavailable materials or invalid adapted slots.
 * @internal
 */
export function meshMaterial(object, context, sync = false) {
  const { materialName: name, ogreTextureAliases: entries } = object.userData;
  const source = context.materials.get(name);
  if (!source || !entries) return context.material(name);
  const cache = context.aliasMaterials.get(source) ?? new Map();
  const key = JSON.stringify([name, entries]);
  if (cache.has(key)) return cache.get(key);
  const aliases = new Map(entries), members = materialResources(source);
  let matched = false;
  for (const member of members) {
    const names = member.userData.ogreTextureAliases;
    if (names === undefined) continue;
    check(Array.isArray(names) && names.every(alias => alias === null || typeof alias === 'string'),
      'Invalid texture alias list', 'E_ADAPTER');
    if (names.some(alias => aliases.has(alias))) matched = true;
  }
  if (!matched) return context.material(name);
  const recipe = materialRecipe(source);
  const base = context.configuration.texturePath || (context.exportBases.bitmap ?? recipe?.base ?? '');
  const texture = reference => {
    if (!sync) return context.textureResource(reference, base);
    const result = new THREE.Texture();
    context.own(result);
    result.userData.url = resolveURL(reference, base);
    return result;
  };
  /** Resolve a source pass independently of selected scheme and LOD.
   * @param {number} technique - Zero-based technique index.
   * @param {number} pass - Zero-based pass index.
   * @returns {THREE.Material} Pass in the converted source library.
   */
  function sourcePass(technique, pass) {
    const first = materialTechnique(source, technique);
    return pass ? first.userData.passes[pass - 1] : first;
  }
  const result = recipe ? convertMaterials([recipe.definition], {
    inheritTexture(technique, pass, unit) {
      const original = sourcePass(technique, pass);
      const image = original[original.userData.ogreTextureSlots[unit]];
      check(image?.isTexture, 'Missing inherited texture unit', 'E_ADAPTER');
      return image;
    },
    profile: recipe.profile, textureBase: base, texture, textureAliases: aliases,
    textureAssignments: context.textureAssignments, allocated: context.allocated, diagnostics: []
  })[0] : adapt(source, members, aliases, texture, context, name);
  const label = name.split('?TexAlias(')[0] + '?TexAlias(' + entries.map(([a, b]) => a + '=' + b + ' ').join('') + ')';
  for (const member of materialResources(result)) {
    if (recipe) context.aliasPasses.set(member, sourcePass(member.userData.ogreTechniqueIndex, member.userData.ogrePassIndex));
    member.name = label;
    member.userData.ogreOriginalMaterialName = name;
    if (recipe) for (const field of ['ogreUserDataRecords', 'ogreText']) {
      if (Object.hasOwn(source.userData, field)) member.userData[field] = source.userData[field];
    }
  }
  context.retainMaterials([result]);
  if (!sync) context.activateMaterial(result);
  cache.set(key, result);
  context.aliasMaterials.set(source, cache);
  return result;
}
