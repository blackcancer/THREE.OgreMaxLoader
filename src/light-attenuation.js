import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { releaseShadowMaterials, shadowMaterialSource } from './shadows.js';
import { applyLightContributions, hasLightContributionOverride, lightContributionUniforms, refreshLightContributions, useIndependentSpecular } from './light-contributions.js';

const activeAttenuations = new WeakMap();

/**
 * Apply XML distance, cone and independent diffuse/specular lighting without
 * global shader changes. Phong and Standard material variants preserve the
 * source light's separate specular RGB, which defaults to black in OGRE.
 * Each imported point/spot light receives a private negative decay selector;
 * cloned lit materials interpret it as 1/(constant + linear*d + quadric*d*d).
 * Spots additionally evaluate the cosine-space inner/outer cone ratio raised to
 * their XML falloff exponent. Inner and outer boundaries are explicitly clamped,
 * including coincident/float32-collapsed cones and exponent zero (no pow(0, 0)).
 * Source-valid inverted cones keep the negative cosine denominator: zero on the
 * axis, increasing through the reversed transition, full outside the inner edge.
 * They do not receive a conventional outer-cone cutoff. The zero guard is a local
 * portable boundary policy, not a claim that source GLSL pow(0,0) is defined.
 * Ordinary application lights retain native attenuation. Coefficients and range
 * are converted from source units to output units, independently of node scale.
 * Later XML contribution flags mask diffuse and specular channels separately.
 * Ambient-only irradiance uses the source falloff and enters indirect diffuse.
 * Repeated activation with the same units returns the active restoration function;
 * restore before changing units or editing the graph/materials.
 * May be activated before or after modulative shadows: their owned material
 * layer is temporarily removed and rebuilt on the next configure/render.
 * @param {THREE.Object3D} root Complete rendered graph.
 * @param {number} [unitsPerMeter=root.userData.ogreUnitConversion || 1]
 * Source units per output unit when coordinate conversion is active.
 * @returns {function():void} Idempotent owned restoration; attempts every clone
 * cleanup and throws the first failure after draining. Later caller slots/light
 * coefficient edits are preserved.
 * @throws {OgreMaxError} Invalid coefficients, spot exponents or units; a supported
 * material whose compile hook removes the required lighting chunk fails at compile.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/Media/RTShaderLib/RTSLib_Lighting.glsl
 */
export function applyOgreAttenuation(root, unitsPerMeter = root.userData.ogreUnitConversion || 1) {
  check(Number.isFinite(unitsPerMeter) && unitsPerMeter > 0, 'Invalid attenuation unit conversion');
  const active = activeAttenuations.get(root);
  if (active) {
    check(active.unitsPerMeter === unitsPerMeter, 'Restore OGRE lighting before changing units', 'E_RUNTIME');
    return active.restore;
  }
  const lights = [], directionals = [], objects = [];
  let useContributions = false;
  root.traverse(object => {
    if ((object.isPointLight || object.isSpotLight) && object.userData.ogreAttenuation) lights.push(object);
    if (object.isDirectionalLight) directionals.push(object);
    if (hasLightContributionOverride(object)) useContributions = true;
    if (object.material) objects.push(object);
  });
  const coefficients = lights.map(light => {
    const { constant, linear, quadric, range } = light.userData.ogreAttenuation;
    check(constant >= 0 && linear >= 0 && quadric >= 0 && range >= 0 && constant + linear + quadric > 0, 'Invalid OGRE attenuation coefficients');
    const values = [constant, linear * unitsPerMeter, quadric * unitsPerMeter * unitsPerMeter, range / unitsPerMeter];
    check(values.every(value => Number.isFinite(Math.fround(value))), 'Attenuation conversion overflow');
    const falloff = light.isSpotLight ? light.userData.ogreSpotFalloff : 0;
    check(Number.isFinite(falloff) && falloff >= 0 && Number.isFinite(Math.fround(falloff)), 'Invalid spotlight falloff');
    return new THREE.Vector4(...values.slice(0, 3), light.isSpotLight && light.angle === 0 ? -1 : falloff);
  });
  const variants = new Map(), originals = new Map();
  const specularColors = lights.map(light => new THREE.Color(...light.userData.ogreSpecularColor).multiplyScalar(light.intensity));
  const directionalColors = [];
  const contributions = [[], [], [], []];
  const shadowPriority = object => (object.castShadow ? 2 : 0) + (object.map ? 1 : 0);
  const refreshColours = (renderer, scene, camera) => {
    const factor = renderer?.useLegacyLights ? Math.PI : 1;
    if (useContributions) refreshLightContributions(scene?.isScene ? scene : root, camera, contributions);
    for (let i = 0; i < lights.length; i++) {
      specularColors[i].setRGB(...lights[i].userData.ogreSpecularColor).multiplyScalar(lights[i].intensity * factor);
    }
    const ordered = [];
    (scene?.isScene ? scene : root).traverseVisible(object => {
      if (object.isDirectionalLight && (!camera || object.layers.test(camera.layers))) ordered.push(object);
    });
    ordered.sort((a, b) => shadowPriority(b) - shadowPriority(a));
    directionalColors.length = ordered.length;
    for (let i = 0; i < ordered.length; i++) {
      const light = ordered[i], value = directionalColors[i] || new THREE.Color();
      if (light.userData.ogreSpecularColor) value.setRGB(...light.userData.ogreSpecularColor);
      else value.copy(light.color);
      value.multiplyScalar(light.intensity * factor);
      directionalColors[i] = value;
    }
  };
  refreshColours(null, root, null);
  try {
    if (useContributions || lights.length || directionals.some(light => light.userData.ogreSpecularColor)) {
      for (const object of objects) {
        const sourceMaterial = shadowMaterialSource(object);
        const materials = Array.isArray(sourceMaterial) ? sourceMaterial : [sourceMaterial];
        for (const source of materials) {
          if (!(source.isMeshPhongMaterial || source.isMeshStandardMaterial || source.isMeshLambertMaterial || source.isMeshToonMaterial)) continue;
          if (hasMaterialTransform(source, 'attenuation', root)) continue;
          if (variants.has(source)) continue;
          const material = cloneMaterial(source);
          markMaterialTransform(material, 'attenuation', root);
          variants.set(source, material);
          const compile = source.onBeforeCompile, key = source.customProgramCacheKey();
          const beforeRender = source.onBeforeRender;
          material.onBeforeRender = (...args) => {
            refreshColours(args[0], args[1], args[2]);
            beforeRender.call(material, ...args);
          };
          material.onBeforeCompile = (shader, renderer) => {
            compile.call(material, shader, renderer);
            check(shader.fragmentShader.includes('#include <lights_pars_begin>'), 'Unsupported attenuation shader layout', 'E_UNSUPPORTED');
            shader.uniforms.ogreAttenuation = { value: coefficients };
            shader.uniforms.ogreSpecular = { value: specularColors };
            shader.uniforms.ogreDirectionalSpecular = { value: directionalColors };
            let chunk = THREE.ShaderChunk.lights_pars_begin.replace(
              'float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {',
              `float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
              if (decayExponent < 0.0) {
                vec3 coefficients = ogreAttenuation[int(-decayExponent - 1.0)].xyz;
                if (lightDistance > cutoffDistance) return 0.0;
                return 1.0 / max(coefficients.x + coefficients.y * lightDistance + coefficients.z * lightDistance * lightDistance, 0.000001);
              }`).replace(
              'float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );',
              `float spotAttenuation;
             if (spotLight.decay < 0.0) {
               if (ogreAttenuation[int(-spotLight.decay - 1.0)].w < 0.0) spotAttenuation = 0.0;
               else if (spotLight.penumbraCos < spotLight.coneCos) {
                 float ogreInverseCone = clamp((angleCos - spotLight.coneCos) / (spotLight.penumbraCos - spotLight.coneCos), 0.0, 1.0);
                 spotAttenuation = ogreInverseCone <= 0.0 ? 0.0 : pow(ogreInverseCone, ogreAttenuation[int(-spotLight.decay - 1.0)].w);
               } else if (angleCos >= spotLight.penumbraCos) spotAttenuation = 1.0;
               else if (angleCos <= spotLight.coneCos) spotAttenuation = 0.0;
               else spotAttenuation = pow(
                 (angleCos - spotLight.coneCos) / (spotLight.penumbraCos - spotLight.coneCos),
                 ogreAttenuation[int(-spotLight.decay - 1.0)].w);
             } else {
               spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
             }`)
              .replace('uniform bool receiveShadow;', 'vec3 ogreSpecularRadiance;\nuniform bool receiveShadow;')
              .replace('light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );',
                `float ogreDistanceFactor = getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
                 light.color *= ogreDistanceFactor;
                 ogreSpecularRadiance = pointLight.decay < 0.0 ? ogreSpecular[int(-pointLight.decay - 1.0)] * ogreDistanceFactor : light.color;`)
              .replace('light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );',
                `float ogreDistanceFactor = getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
                 light.color *= ogreDistanceFactor;
                 ogreSpecularRadiance = spotLight.decay < 0.0 ? ogreSpecular[int(-spotLight.decay - 1.0)] * spotAttenuation * ogreDistanceFactor : light.color;`)
              .replaceAll('light.visible = ( light.color != vec3( 0.0 ) );',
                'light.visible = ( light.color != vec3( 0.0 ) || ogreSpecularRadiance != vec3( 0.0 ) );')
              .replace('light.color = vec3( 0.0 );\n\t\t\tlight.visible = false;',
                'light.color = vec3( 0.0 );\n\t\t\togreSpecularRadiance = vec3( 0.0 );\n\t\t\tlight.visible = false;');
            if (renderer?.capabilities?.isWebGL2 === false) {
              const count = Math.max(1, lights.length);
              // GLSL ES 1.00 requires a constant-index expression for uniform
              // array reads. The fixed loop supplies the index while the
              // imported light's negative decay still selects its own record.
              const lookups = [['vec4', 'Attenuation'], ['vec3', 'Specular']].map(([type, name]) => `
                ${type} ogreRead${name}(int index) {
                  ${type} value = ${type}(0.0);
                  for (int i = 0; i < ${count}; i++) {
                    if (index == i) value = ogre${name}[i];
                  }
                  return value;
                }`).join('\n');
              chunk = lookups + chunk.replace(/ogre(Attenuation|Specular)\[(int\(-[^\]]+\))\]/g, 'ogreRead$1($2)');
            }
            shader.fragmentShader = shader.fragmentShader.replace('#include <lights_pars_begin>',
              `uniform vec4 ogreAttenuation[${Math.max(1, lights.length)}];\nuniform vec3 ogreSpecular[${Math.max(1, lights.length)}];\n#if NUM_DIR_LIGHTS > 0\nuniform vec3 ogreDirectionalSpecular[NUM_DIR_LIGHTS];\n#endif\n${chunk}`);
            if (useContributions || source.isMeshPhongMaterial || source.isMeshStandardMaterial) {
              let lighting = THREE.ShaderChunk.lights_fragment_begin
                .replace('getDirectionalLightInfo( directionalLight, directLight );',
                  'getDirectionalLightInfo( directionalLight, directLight );\n\t\togreSpecularRadiance = ogreDirectionalSpecular[i];')
                .replace('directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;',
                  'directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;\n\t\togreSpecularRadiance = inSpotLightMap ? ogreSpecularRadiance * spotColor.rgb : ogreSpecularRadiance;')
                .replace(/directLight\.color \*= ([^;]*get(?:Point)?Shadow\([^\n;]*\)[^;]*);/g,
                  '{ float ogreLightShadowFactor = $1;\n\t\tdirectLight.color *= ogreLightShadowFactor;\n\t\togreSpecularRadiance *= ogreLightShadowFactor; }');
              if (useContributions) {
                lighting = applyLightContributions(lighting, shader, contributions, true);
                shader.fragmentShader = lightContributionUniforms(true) + shader.fragmentShader;
              }
              shader.fragmentShader = useIndependentSpecular(shader.fragmentShader, useContributions)
                .replace('#include <lights_fragment_begin>', `// OGRE_LIGHTING_BEGIN\n${lighting}\n// OGRE_LIGHTING_END`);
            }
          };
          material.customProgramCacheKey = () => `${key}:ogre-lighting:${lights.length}${useContributions ? ':contributions' : ''}`;
        }
      }
    }
  } catch (error) {
    for (const material of variants.values()) material.dispose();
    variants.clear();
    throw error;
  }
  releaseShadowMaterials(root);
  const state = lights.map((light, index) => {
    const original = { light, decay: light.decay, distance: light.distance,
      ownedDecay: -index - 1, ownedDistance: light.userData.ogreAttenuation.range / unitsPerMeter };
    light.decay = -index - 1;
    light.distance = light.userData.ogreAttenuation.range / unitsPerMeter;
    return original;
  });
  for (const object of objects) {
    const source = object.material;
    const mapped = Array.isArray(source) ? source.map(material => variants.get(material) || material) : variants.get(source) || source;
    originals.set(object, { source, mapped, snapshot: Array.isArray(mapped) ? mapped.slice() : null }); object.material = mapped;
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true; activeAttenuations.delete(root);
    let failed = false, failure;
    const attempt = work => { try { work(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    attempt(() => releaseShadowMaterials(root));
    for (const { light, decay, distance, ownedDecay, ownedDistance } of state) attempt(() => {
      if (light.decay === ownedDecay) light.decay = decay;
      if (light.distance === ownedDistance) light.distance = distance;
    });
    const sources = new Map(Array.from(variants, ([source, variant]) => [variant, source]));
    for (const [object, { source, mapped, snapshot }] of originals) attempt(() => {
      if (object.material === mapped) object.material = snapshot && (mapped.length !== snapshot.length || mapped.some((material, index) => material !== snapshot[index]))
        ? mapped.map(material => sources.get(material) || material) : source;
    });
    const owned = Array.from(variants.values()); variants.clear(); originals.clear();
    for (const material of owned) attempt(() => material.dispose());
    if (failed) throw failure;
  };
  activeAttenuations.set(root, { unitsPerMeter, restore });
  root.userData.restoreOgreLighting = restore;
  return restore;
}
