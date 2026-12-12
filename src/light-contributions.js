import * as THREE from 'three';

const types = ['Directional', 'Point', 'Spot', 'RectArea'];
const macros = ['DIR', 'POINT', 'SPOT', 'RECT_AREA'];
const flag = new THREE.Vector3(1, 1, 0);
const lightPriorities = light => (light.castShadow ? 2 : 0) + (light.map ? 1 : 0);

/**
 * Check whether an imported light needs per-channel receiver evaluation.
 * The default export flags use the existing material path.
 * @param {THREE.Object3D} object Graph member.
 * @returns {boolean} Whether a source channel differs from the defaults.
 * @internal
 */
export function hasLightContributionOverride(object) {
  const channels = object.isLight && object.userData.ogreLightContributions;
  return Boolean(channels && (!channels.diffuse || !channels.specular || channels.ambient));
}

/**
 * Store channel masks in the same visible, layer-filtered, shadow/map sorted
 * order as Three.js r160's current render state. Native lights use default
 * masks. A single array per family supplies all materials of this scope.
 * @param {THREE.Scene|object} scene Active renderer scene or preparation facade.
 * @param {THREE.Camera|null} camera Active view, or null during preparation.
 * @param {THREE.Vector3[][]} masks Mutable program-uniform arrays.
 * @returns {void}
 * @internal
 */
export function refreshLightContributions(scene, camera, masks) {
  const lights = [];
  scene.traverseVisible(light => {
    if (light.isLight && (!camera || light.layers.test(camera.layers))) lights.push(light);
  });
  lights.sort((a, b) => lightPriorities(b) - lightPriorities(a));
  for (const [index, type] of types.entries()) {
    const records = masks[index];
    records.length = 0;
    for (const light of lights) {
      if (!light[`is${type}Light`]) continue;
      const channels = light.userData.ogreLightContributions;
      records.push(channels ? new THREE.Vector3(
        Number(channels.diffuse && !channels.ambient), Number(channels.specular && !channels.ambient), Number(channels.ambient)
      ) : flag);
    }
  }
}

/**
 * Extend the pinned direct-light loops with source contribution masks. The
 * diffuse and specular masks apply after the native map/shadow factor.
 * Ambient-only radiance uses the current attenuation and cone but contributes
 * to indirect diffuse irradiance without a normal or a specular highlight.
 * Rectangular extension lights use their native LTC diffuse/specular masks.
 * @param {string} lighting Expanded Three.js lights_fragment_begin chunk.
 * @param {{uniforms: object}} shader Owned shader under compilation.
 * @param {THREE.Vector3[][]} masks Live masks populated in renderer order.
 * @param {boolean} independentSpecular Whether OGRE radiance is already evaluated.
 * @returns {string} Local lighting loop and uniform declarations.
 * @internal
 */
export function applyLightContributions(lighting, shader, masks, independentSpecular) {
  for (const [index, type] of types.entries()) shader.uniforms[`ogre${type}Contributions`] = { value: masks[index] };
  // Keep the entire loop block in place so the r160 unroller expands both
  // cascade/light uniforms and the matching contribution mask together.
  return lighting.replace('IncidentLight directLight;', 'IncidentLight directLight;\nvec3 ogreAmbientContribution = vec3(0.0);')
    .replace(/(get(Point|Spot|Directional)LightInfo\([^\n]+;)([\s\S]*?)(RE_Direct\( directLight[^\n]+;)/g, (_, call, type, body, direct) =>
      `${call}\n\t\togreAmbientContribution += directLight.color * ogre${type}Contributions[i].z;${body}`
        + (independentSpecular ? '' : 'ogreSpecularRadiance = directLight.color;\n\t\t')
        + `directLight.color *= ogre${type}Contributions[i].x;\n\t\t`
        + `ogreSpecularRadiance *= ogre${type}Contributions[i].y;\n\t\t${direct}`)
    .replace('RE_Direct_RectArea( rectAreaLight,',
      'ogreAmbientContribution += rectAreaLight.color * ogreRectAreaContributions[i].z;\n\t\togreRectAreaContribution = ogreRectAreaContributions[i].xy;\n\t\tRE_Direct_RectArea( rectAreaLight,')
    .replace('getAmbientLightIrradiance( ambientLightColor )', 'getAmbientLightIrradiance( ambientLightColor + ogreAmbientContribution )');
}

/**
 * Generate declarations before supported native lighting functions.
 * @param {boolean} independentSpecular Whether the attenuation layer declares direct specular radiance.
 * @returns {string} Scoped GLSL declarations.
 * @internal
 */
export function lightContributionUniforms(independentSpecular) {
  const declarations = types.map((type, index) =>
    `#if NUM_${macros[index]}_LIGHTS > 0\nuniform vec3 ogre${type}Contributions[NUM_${macros[index]}_LIGHTS];\n#endif`).join('\n');
  return declarations + '\nvec2 ogreRectAreaContribution;\n' + (independentSpecular ? '' : 'vec3 ogreSpecularRadiance;\n');
}

/**
 * Use separately evaluated specular radiance in the native lit material
 * functions. Optional rectangle masks apply at the LTC contribution sites.
 * The loader obtains both source chunks from the pinned dependency.
 * @param {string} fragmentShader Current fragment program.
 * @param {boolean} rectangle Whether rectangle masks are declared.
 * @returns {string} Fragment program containing the local BRDF functions.
 * @internal
 */
export function useIndependentSpecular(fragmentShader, rectangle) {
  const phong = THREE.ShaderChunk.lights_phong_pars_fragment.replace(
    'reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong(',
    'reflectedLight.directSpecular += dotNL * ogreSpecularRadiance * BRDF_BlinnPhong(');
  let physical = THREE.ShaderChunk.lights_physical_pars_fragment
    .replace('clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat(',
      'clearcoatSpecularDirect += dotNLcc * ogreSpecularRadiance * BRDF_GGX_Clearcoat(')
    .replace('sheenSpecularDirect += irradiance * BRDF_Sheen(',
      'sheenSpecularDirect += dotNL * ogreSpecularRadiance * BRDF_Sheen(')
    .replace('reflectedLight.directSpecular += irradiance * BRDF_GGX(',
      'reflectedLight.directSpecular += dotNL * ogreSpecularRadiance * BRDF_GGX(');
  if (rectangle) {
    physical = physical.replace('directDiffuse += lightColor *', 'directDiffuse += ogreRectAreaContribution.x * lightColor *')
      .replace('directSpecular += lightColor *', 'directSpecular += ogreRectAreaContribution.y * lightColor *');
  }
  return fragmentShader.replace('#include <lights_phong_pars_fragment>', phong)
    .replace('#include <lights_physical_pars_fragment>', physical);
}
