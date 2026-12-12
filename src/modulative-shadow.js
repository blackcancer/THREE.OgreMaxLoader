import { dashedSurfaceShader, pointSurfaceShader } from './primitive-shadow.js';
import * as THREE from 'three';
import { cloneMaterial } from './material-variants.js';
import { convertedUnlitPass } from './shadow-receivers.js';
import { check } from './xml.js';

/**
 * Validate automatic modulation for built-in lit receivers and fixed-function
 * OGRE passes with lighting off. Adapter programs need their own receiver.
 * @param {THREE.Material} source - Current eligible material slot.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for an unknown shader layout.
 * @internal
 */
export function validateModulativeReceiver(source) {
  check(source.isMeshPhongMaterial || source.isMeshStandardMaterial || source.isMeshLambertMaterial ||
    source.isMeshToonMaterial || source.isPointsMaterial || source.isLineBasicMaterial || convertedUnlitPass(source),
  'Unsupported lit material for modulative shadows', 'E_UNSUPPORTED');
}

/**
 * Keep the Basic shader's colour, texture and opacity evaluation. Three r160
 * wires light and shadow uniforms only for lighting-aware material families.
 * A Lambert carrier supplies those bindings and normal transforms. The Basic
 * fragment shader and its matching environment varyings stay independent of
 * light intensity. Install these chunks before source hooks and later
 * projected-point, cascade and scalar-storage transforms.
 * @param {object} shader - Mutable native Lambert program parameters.
 * @returns {void}
 * @internal
 */
function unlitReceiverShader(shader) {
  shader.vertexShader = THREE.ShaderLib.basic.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vViewPosition;\n#include <shadowmap_pars_vertex>')
    .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )',
      '#if defined( USE_ENVMAP ) || defined( USE_SKINNING ) || defined( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0')
    .replace('#include <worldpos_vertex>', 'vViewPosition = -mvPosition.xyz;\n#include <worldpos_vertex>\n#include <shadowmap_vertex>');
  shader.fragmentShader = THREE.ShaderLib.basic.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vViewPosition;
    #include <packing>
    #include <bsdfs>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>`);
}

/**
 * Create a native receiver variant using OGRE-style multiplicative shadows.
 * Direct lighting is evaluated without additive shadow masks; each light's
 * colored, linearly faded mask then multiplies the complete outgoing radiance.
 * Uniform records are shared with the scene configuration for per-view updates.
 * Owned OGRE-lighting/native-spot expansions are recognized before removing
 * their additive shadow factors, preserving imported cone/specular policies.
 * This does not accept an arbitrary adapter's hard-coded lighting program.
 * @param {THREE.Material} source Phong, Standard, Lambert, Toon, native line, point or converted unlit pass.
 * @param {object} uniforms Shared ogreShadowColour and ogreShadowFade records.
 * @returns {THREE.Material} Owned variant preserving existing compilation hooks.
 * @throws {OgreMaxError} Unsupported material or shader layout.
 */
export function modulativeShadowMaterial(source, uniforms) {
  validateModulativeReceiver(source);
  const unlit = convertedUnlitPass(source) || source.isPointsMaterial || source.isLineBasicMaterial;
  const material = unlit ? cloneMaterial(source, view => {
    const target = new THREE.MeshLambertMaterial();
    if (source.isPointsMaterial) return THREE.PointsMaterial.prototype.copy.call(target, view);
    if (source.isLineBasicMaterial) return THREE.LineBasicMaterial.prototype.copy.call(target, view);
    return THREE.MeshBasicMaterial.prototype.copy.call(target, view);
  }) : cloneMaterial(source);
  const compile = source.onBeforeCompile;
  const key = source.type + ':' + source.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    if (unlit) unlitReceiverShader(shader);
    if (source.isPointsMaterial) pointSurfaceShader(shader, renderer, () => source);
    if (source.isLineDashedMaterial) dashedSurfaceShader(shader, () => source);
    compile.call(material, shader, renderer);
    const nativeSpotLighting = shader.fragmentShader.includes('// OGRE_NATIVE_SPOT_LIGHTING_BEGIN');
    const expandedLighting = shader.fragmentShader.includes('// OGRE_LIGHTING_BEGIN') || nativeSpotLighting;
    check((unlit || shader.fragmentShader.includes('#include <lights_fragment_begin>') || expandedLighting) && shader.fragmentShader.includes('#include <opaque_fragment>'), 'Unsupported modulative shadow shader layout', 'E_UNSUPPORTED');
    Object.assign(shader.uniforms, uniforms);
    const lighting = THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= .*get(?:Point)?Shadow\([^\n]*;/g, '');
    if (nativeSpotLighting) shader.fragmentShader = shader.fragmentShader.replace(/directLight\.color \*= .*get(?:Point)?Shadow\([^\n]*;/g, '');
    const mask = THREE.ShaderChunk.shadowmask_pars_fragment
      .replace('float getShadowMask()', 'vec3 ogreShadowMask()')
      .replace('float shadow = 1.0;', 'vec3 shadow = vec3(1.0);')
      .replace(/shadow \*= ([^;]+);/g, 'shadow *= mix(ogreShadowColour, vec3(1.0), mix(($1), 1.0, clamp((vViewPosition.z - ogreShadowFade.x) / (ogreShadowFade.y - ogreShadowFade.x), 0.0, 1.0)));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_begin>', lighting)
      .replace(/float ogreLightShadowFactor = [^\n]+;\n\s*directLight\.color \*= ogreLightShadowFactor;\n\s*ogreSpecularRadiance \*= ogreLightShadowFactor;/g, '')
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\nuniform vec3 ogreShadowColour;\nuniform vec2 ogreShadowFade;\n${mask}`)
      .replace('#include <opaque_fragment>', 'outgoingLight *= ogreShadowMask();\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `${key}${unlit ? ':unlit' : ''}:ogre-modulative`;
  return material;
}
