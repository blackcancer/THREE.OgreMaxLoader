import * as THREE from 'three';
import { cloneMaterial, originalMaterial } from './material-variants.js';
import { check } from './xml.js';

const techniqueFirstPasses = new WeakMap();
const techniqueStreams = new WeakMap();

/**
 * Retain a converted technique's actual first pass for every material slot.
 * Private identities survive loader variants and static/instance reparenting;
 * no cyclic Three.js references are added to serializable userData. The current
 * first-pass material itself still respects application edits on that variant.
 * @param {THREE.Material[]} materials - Nonempty source-order converted passes.
 * @returns {void}
 * @internal
 */
export function rememberTechniquePasses(materials) {
  const stream = materials.slice();
  for (const material of stream) {
    techniqueFirstPasses.set(material, stream[0]); techniqueStreams.set(material, stream);
  }
}

/**
 * Identify lighting-disabled passes produced by the OGRE material converter.
 * Follow private lineage through fog, scheme and texture variants. An arbitrary
 * unlit program has no implicit OGRE receiver contract.
 * @param {THREE.Material} material - Active material slot.
 * @returns {boolean} Whether a native Basic shader can be promoted for shadow sampling.
 * @internal
 */
export function convertedUnlitPass(material) {
  return material.isMeshBasicMaterial === true && techniqueStreams.has(originalMaterial(material));
}

/**
 * Resolve a converted pass's explicit illumination stage. Native OGRE ignores
 * all manual assignments unless every pass in that technique has a stage.
 * Private streams/origins preserve this all-or-none rule through loader variants;
 * current original pass metadata is read so re-preparation sees source edits.
 * A standalone adapted material is its own one-pass technique. No executable
 * source text or serialized material-reference cycles are introduced.
 * @param {THREE.Material} material - Native converted pass or explicit adapter.
 * @returns {'none'|'ambient'|'per_light'|'decal'} Compiled manual stage or auto.
 * @throws {OgreMaxError} Invalid trusted runtime stage metadata.
 * @internal
 */
export function techniqueIlluminationStage(material) {
  const source = originalMaterial(material), stream = techniqueStreams.get(source) || [source];
  const stages = stream.map(pass => pass.userData.ogreIlluminationStage ?? 'none');
  check(stages.every(stage => ['none', 'ambient', 'per_light', 'decal'].includes(stage)), 'Invalid material illumination stage');
  return stages.includes('none') ? 'none' : source.userData.ogreIlluminationStage;
}

/**
 * Classify a first technique pass using pinned OGRE Pass::isTransparent and
 * RenderPriorityGroup::addRenderable. RGB destination dependence, not diffuse
 * opacity or separate alpha factors, defines source transparency. Blended passes
 * with depth read/write and colour writes remain in the solids collection;
 * otherwise they join the transparent collection. An adapter may explicitly
 * set userData.ogreTransparentSortingForced=true to select that collection.
 * Native non-custom material blending retains its transparent flag as the
 * compatibility input; scripts use explicit CustomBlending or NoBlending.
 * No material, shader, queue or application metadata is changed.
 * Registered later passes resolve their private technique first pass; a current
 * first-pass variant retains its own runtime edits.
 * @param {THREE.Material} material - Converted/native technique pass or owned variant.
 * @returns {boolean} True for source transparent-collection membership.
 * @internal
 */
export function transparentShadowQueue(material) {
  const origin = originalMaterial(material), first = techniqueFirstPasses.get(origin);
  if (first && first !== origin) material = first;
  if (material.userData.ogreTransparentSortingForced === true) return true;
  const destinationSources = [THREE.DstColorFactor, THREE.OneMinusDstColorFactor, THREE.DstAlphaFactor, THREE.OneMinusDstAlphaFactor];
  const transparent = material.blending === THREE.CustomBlending
    ? material.blendDst !== THREE.ZeroFactor || destinationSources.includes(material.blendSrc)
    : material.blending !== THREE.NoBlending && material.transparent;
  return transparent && (!material.depthWrite || !material.depthTest || !material.colorWrite);
}

/**
 * Clone a material with native Three.js shadow receipt disabled per material
 * slot. Needed when one multi-material Mesh contains both source solids and
 * transparent-collection slots: Object3D.receiveShadow alone cannot partition
 * them. The standard lights declaration is replaced with a constant false,
 * preserving illumination, blend/depth/alpha/deformation and source hooks.
 * Expanded standard declarations are supported; hard-coded independent shadow
 * programs are not translated. No prototypes/ShaderChunks/source materials are
 * edited. Caller compile/cache hooks execute with the owned variant as this.
 * @param {THREE.Material} source - Borrowed original or prepared source variant.
 * @returns {THREE.Material} Owned variant; disposal belongs to resource context.
 * @internal
 */
export function nonReceivingShadowMaterial(source) {
  const result = cloneMaterial(source), compile = result.onBeforeCompile, key = result.customProgramCacheKey;
  const disable = text => text.replace(/uniform\s+bool\s+receiveShadow\s*;/g, 'const bool receiveShadow = false;');
  result.onBeforeCompile = function(shader, ...args) {
    compile.call(this, shader, ...args);
    shader.fragmentShader = disable(shader.fragmentShader.replace(/#include\s*<lights_pars_begin>/g, disable(THREE.ShaderChunk.lights_pars_begin)));
  };
  result.customProgramCacheKey = function() { return `${key.call(this)}|ogre-no-shadow-receipt`; };
  return result;
}
