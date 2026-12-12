import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial } from './material-variants.js';

const projected = new WeakSet();

/**
 * Register whether a Three.js point-shadow texture matrix represents a projected
 * map rather than the native radial cube atlas. Matrix identity, not XML light
 * order or user-visible names, matches the renderer's actual uniform ordering.
 * A camera controller must clear the marker on native restoration and register
 * a cloned light's new matrix separately. This does not configure that camera,
 * its viewports, map allocation or XML setup. The matrix itself is not changed.
 * @param {THREE.Matrix4} matrix PointLightShadow.matrix identity.
 * @param {boolean} enabled True for a projected depth map, false for native.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for invalid matrix or nonboolean mode.
 */
export function setProjectedPointMatrix(matrix, enabled) {
  check(matrix?.isMatrix4 && typeof enabled === 'boolean', 'Invalid projected point shadow marker', 'E_FORMAT');
  if (enabled) projected.add(matrix);
  else projected.delete(matrix);
}

/**
 * Clone a receiver material with projected/native point-shadow sampling support.
 * Standard Three.js shadow chunks are expanded after the caller's compile hook.
 * Their point-light calls receive the native unrolled shadow index. A live
 * uniform derives modes from the renderer-owned pointShadowMatrix array, so
 * mixed lights, sorting, different views and shader-program variants need no
 * duplicated light-index selection. Projected coordinates use getShadow;
 * unmarked matrices continue through the original radial getPointShadow.
 * The WebGL1 shader selects the mode with an unrolled constant subscript.
 *
 * Lighting models, directional/spot sampling, resource references and caller
 * hooks are retained. A material without these shadow chunks is left alone;
 * arbitrary hard-coded GPU programs are not translated by this helper. Only
 * sampling is adapted: a camera/map controller and projected caster depth are
 * still required. Caller material and global Three.js ShaderChunk are untouched.
 * @param {THREE.Material} source Source receiver, possibly another owned variant.
 * @returns {THREE.Material} Owned clone with an independent compile/cache hook.
 * @throws {OgreMaxError} E_ADAPTER if source is not a material.
 */
export function projectedPointReceiverMaterial(source) {
  check(source?.isMaterial, 'Projected point receiver requires a material', 'E_ADAPTER');
  const material = cloneMaterial(source);
  const compile = material.onBeforeCompile, key = source.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}:ogre-projected-point-receiver`;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    if (!shader.fragmentShader.includes('#include <shadowmap_pars_fragment>')) return;
    shader.uniforms.ogrePointShadowModes = {
      get value() {
        return (shader.uniforms.pointShadowMatrix?.value ?? []).map(matrix => projected.has(matrix) ? 1 : 0);
      }
    };
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', THREE.ShaderChunk.shadowmap_pars_fragment + `
      #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
      uniform float ogrePointShadowModes[NUM_POINT_LIGHT_SHADOWS];
      float ogrePointShadowMode(int index) {
        float mode = 0.0;
        #pragma unroll_loop_start
        for (int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i++) {
          if (index == UNROLLED_LOOP_INDEX) mode = ogrePointShadowModes[i];
        }
        #pragma unroll_loop_end
        return mode;
      }
      float getOgrePointShadow(int index, sampler2D shadowMap, vec2 mapSize, float bias, float radius, vec4 coord, float cameraNear, float cameraFar) {
        if (ogrePointShadowMode(index) > 0.5) return getShadow(shadowMap, mapSize, bias, radius, coord);
        return getPointShadow(shadowMap, mapSize, bias, radius, coord, cameraNear, cameraFar);
      }
      #endif
    `);
    for (const name of ['lights_fragment_begin', 'shadowmask_pars_fragment']) {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${name}>`,
        THREE.ShaderChunk[name]);
    }
    // Caller-owned attenuation/modulative layers may already have expanded the
    // loops; update their standard calls too, not only remaining include sites.
    shader.fragmentShader = shader.fragmentShader.replaceAll('getPointShadow( pointShadowMap[ i ]',
      'getOgrePointShadow( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]');
  };
  return material;
}

/**
 * Clone a standard distance caster to write projected depth per active light.
 * Three.js r160 associates the active point light with each distance material
 * before its draw. A live uniform reads that association: projected lights pack
 * normalized clip Z/W, while native cube lights retain their radial depth. The
 * same variant can consequently serve both kinds of point light in one frame.
 * Native morph/skin/instance, clipping, displacement and alpha shaders remain.
 * The caller's compile/cache hooks and source material identity are preserved.
 *
 * This requires standard MeshDistanceMaterial shader structure. An adapter
 * which removes the project-vertex or depth-pack site fails explicitly rather
 * than silently emitting radial depth into a projected map. Camera, viewport,
 * map and XML ownership remain the controller's responsibility.
 * @param {THREE.MeshDistanceMaterial} source Standard source distance material.
 * @returns {THREE.MeshDistanceMaterial} Owned mixed projected/radial caster clone.
 * @throws {OgreMaxError} E_ADAPTER for incompatible material or shader structure.
 */
export function projectedPointCasterMaterial(source) {
  check(source?.isMeshDistanceMaterial, 'Projected point caster requires MeshDistanceMaterial', 'E_ADAPTER');
  const material = cloneMaterial(source);
  const compile = material.onBeforeCompile, key = source.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}:ogre-projected-point-caster`;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    check(shader.vertexShader.includes('#include <project_vertex>') && shader.fragmentShader.includes('gl_FragColor = packDepthToRGBA( dist );'),
      'Projected point caster adapter removed a required depth shader site', 'E_ADAPTER');
    shader.uniforms.ogreProjectedCaster = {
      get value() { return projected.has(renderer?.properties?.get(material)?.light?.shadow?.matrix); }
    };
    shader.vertexShader = 'varying vec2 ogreProjectedZW;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nogreProjectedZW = gl_Position.zw;');
    shader.fragmentShader = 'uniform bool ogreProjectedCaster;\nvarying vec2 ogreProjectedZW;\n' + shader.fragmentShader.replace('gl_FragColor = packDepthToRGBA( dist );',
      'gl_FragColor = packDepthToRGBA( ogreProjectedCaster ? (0.5 * ogreProjectedZW.x / ogreProjectedZW.y + 0.5) : dist );');
  };
  return material;
}
