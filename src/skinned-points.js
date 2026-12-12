import * as THREE from 'three';
import { SkinnedLine } from './skinned-line.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { check } from './xml.js';

/** Private shader lineage: public userData cannot certify executable skinning. @internal */
const pointSkinScope = {};

/** Native point draw dispatch with skeleton binding and posed raycasting. */
export class SkinnedPoints extends SkinnedLine {
  /**
   * @param {THREE.BufferGeometry} geometry - Weighted point geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Source point material slots.
   * @throws {OgreMaxError} For empty, sparse or invalid material bindings.
   * @throws {*} Material cloning failure after newly created variant cleanup.
   */
  constructor(geometry, material = new THREE.PointsMaterial()) {
    super(geometry, pointSkinMaterials(material), false);
    this.isLine = false;
    this.isPoints = true;
    this.type = 'SkinnedPoints';
  }
}

/**
 * Adapt a complete point-material binding without changing caller slot arrays.
 * Validate dense nonempty native material slots before any cloning. Repeated
 * material identities share one adapted variant within this binding; already
 * prepared variants retain private lineage through cloneMaterial, not userData.
 * If adaptation throws, dispose every newly constructed variant once, preserving
 * the original failure. Caller inputs and their texture/pass resources survive.
 * @param {THREE.Material|THREE.Material[]} source - Single material or slot array.
 * @returns {THREE.Material|THREE.Material[]} Same binding shape, native adapted slots.
 * @throws {OgreMaxError} E_FORMAT for empty, sparse or nonmaterial bindings.
 * @throws {*} Original cloning failure after owned variant cleanup attempts.
 * @internal
 */
export function pointSkinMaterials(source) {
  const slots = Array.isArray(source) ? Array.from(source) : [source];
  check(slots.length > 0 && slots.every(material => material?.isMaterial), 'Invalid skinned point material slots');
  const variants = new Map();
  try {
    const result = slots.map(material => {
      if (!variants.has(material)) variants.set(material, pointSkinMaterial(material));
      return variants.get(material);
    });
    return Array.isArray(source) ? result : result[0];
  } catch (cause) {
    for (const [original, variant] of variants) if (variant !== original) {
      try { variant.dispose(); } catch { /* The construction failure stays primary. */ }
    }
    throw cause;
  }
}

/**
 * Clone a point or dashed-line material and add missing native skinning shader chunks.
 * Existing compile hooks/cache keys are preserved and caller materials untouched.
 * Fully skinned custom shaders are left intact; partial chunk sets and unknown
 * layouts fail explicitly at compilation. Idempotence uses private transform
 * lineage preserved by cloneMaterial, never the descriptive userData marker.
 * @param {THREE.Material} source - Point-compatible source material.
 * @returns {THREE.Material} Idempotently adapted material.
 * @throws {OgreMaxError} For a nonmaterial input; E_UNSUPPORTED during compile
 * when required native skinning chunks/insertion points are incomplete.
 * @throws {*} Source material clone, cache-key or compile hook failure.
 */
export function pointSkinMaterial(source) {
  check(source?.isMaterial, 'Invalid skinned point material');
  if (hasMaterialTransform(source, 'point-skinning', pointSkinScope)) return source;
  const material = cloneMaterial(source);
  try {
    if (!source.isLineDashedMaterial) material.userData.ogrePointSkinning = true;
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = function(shader, renderer) {
      compile.call(this, shader, renderer);
      if (shader.vertexShader.includes('#include <skinning_pars_vertex>')) {
        check(shader.vertexShader.includes('#include <skinbase_vertex>') && shader.vertexShader.includes('#include <skinning_vertex>'),
          'Point shader has incomplete native skinning chunks', 'E_UNSUPPORTED');
        return;
      }
      check(shader.vertexShader.includes('#include <common>') && shader.vertexShader.includes('#include <project_vertex>'), 'Point shader lacks native skinning insertion points', 'E_UNSUPPORTED');
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n#include <skinning_pars_vertex>')
        .replace('#include <project_vertex>', '#include <skinbase_vertex>\n#include <skinning_vertex>\n#include <project_vertex>');
    };
    material.customProgramCacheKey = () => `${key}:ogre-point-skinning`;
    markMaterialTransform(material, 'point-skinning', pointSkinScope);
    return material;
  } catch (cause) {
    try { material.dispose(); } catch { /* Preserve the preparation failure. */ }
    throw cause;
  }
}
