import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';

/** Only the outermost compiler chooses a reused variant's live width. @internal */
const active = new WeakSet();

/**
 * Resolve the square width of Three.js r160's RGBA float bone texture.
 * The renderer creates it lazily, after program selection. Four consecutive
 * texels hold one matrix and rows are padded to whole matrices. No allocation
 * or mutation of the skeleton is needed while preparing the material.
 * @param {THREE.SkinnedMesh} owner - Bound XML triangle, line or point draw.
 * @returns {number} Padded texture width in texels.
 * @internal
 */
function textureWidth(owner) {
  return Math.max(4, Math.ceil(Math.sqrt(owner.skeleton.bones.length * 4) / 4) * 4);
}

/**
 * Supply GLSL ES 1.00 matrix fetches for the pinned Three.js skinning chunk.
 * Float vertex textures use nearest sampling. Coordinates address texel
 * centres, and the column stride guarantees all four reads stay on one row.
 * The renderer retains ownership of the bone sampler, updates and bind frames.
 * @param {number} width - Square side, a positive multiple of four.
 * @returns {string} Vertex declarations and the native getBoneMatrix interface.
 * @internal
 */
function skinChunk(width) {
  return `
#ifdef USE_SKINNING
  uniform mat4 bindMatrix;
  uniform mat4 bindMatrixInverse;
  uniform highp sampler2D boneTexture;
  mat4 getBoneMatrix(const in float index) {
    const highp float side = ${width}.0;
    highp float row = floor(index / (side * 0.25));
    highp vec2 centre = vec2(index * 4.0 - row * side, row) + vec2(0.5);
    return mat4(texture2D(boneTexture, centre / side),
                texture2D(boneTexture, (centre + vec2(1.0, 0.0)) / side),
                texture2D(boneTexture, (centre + vec2(2.0, 0.0)) / side),
                texture2D(boneTexture, (centre + vec2(3.0, 0.0)) / side));
  }
#endif
`;
}

/**
 * Decorate a newly owned material after point, pose or caster preparation.
 * The renderer selects the actual backend at compilation. WebGL2 and custom
 * shaders without the native include retain their original code. WebGL1 needs
 * vertex texture sampling and OES_texture_float. Incompatible devices fail
 * before the renderer attempts to compile a GLSL ES 3.00-only texture fetch.
 * @param {THREE.SkinnedMesh} owner - Bound XML drawable.
 * @param {THREE.Material} material - Independently owned program variant.
 * @returns {THREE.Material} The same material with a width-specific program key.
 * @throws {OgreMaxError} E_UNSUPPORTED at compile time for unavailable sampling
 * or an undersized device texture limit.
 * @internal
 */
export function installSkinTexture(owner, material) {
  const width = textureWidth(owner);
  const compile = material.onBeforeCompile, cache = material.customProgramCacheKey;
  // Three's default cache key is the source of the original compile callback.
  // Keep that identity while allowing custom keys (e.g. cutout slots) to change.
  const nativeKey = cache === THREE.Material.prototype.customProgramCacheKey;
  const key = nativeKey ? cache.call(material) : undefined;
  material.onBeforeCompile = function(shader, renderer) {
    const caps = renderer?.capabilities, marker = '#include <skinning_pars_vertex>';
    if (caps?.isWebGL2 !== false || active.has(shader)) return compile.call(this, shader, renderer);
    active.add(shader);
    try { compile.call(this, shader, renderer); }
    finally { active.delete(shader); }
    if (!shader.vertexShader.includes(marker)) return;
    check(caps.floatVertexTextures && caps.maxTextureSize >= width,
      'WebGL1 skinning requires a supported float vertex texture', 'E_UNSUPPORTED');
    shader.vertexShader = shader.vertexShader.replace(marker, skinChunk(width));
  };
  material.customProgramCacheKey = function() {
    return `${nativeKey ? key : cache.call(this)}:ogre-skin-width:${width}`;
  };
  markMaterialTransform(material, 'skin-texture', width);
  return material;
}

/**
 * Prepare an independent material for an XML skin without changing borrowed
 * material hooks or shader uniforms. Repeated preparation with an identical
 * texture layout reuses the already prepared surface.
 * @param {THREE.Object3D} owner - Primary drawable for the material slot.
 * @param {THREE.Material} source - Borrowed or already prepared surface.
 * @returns {THREE.Material} Original material or a new caller-owned variant.
 * @throws {*} Original material clone or program-key failure.
 * @internal
 */
export function skinTextureMaterial(owner, source) {
  if (!owner.isSkinnedMesh || !owner.skeleton || hasMaterialTransform(source, 'skin-texture', textureWidth(owner))) return source;
  const variant = cloneMaterial(source);
  try { return installSkinTexture(owner, variant); }
  catch (error) {
    try { variant.dispose(); } catch { /* Preserve preparation failure. */ }
    throw error;
  }
}
