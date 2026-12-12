import * as THREE from 'three';
import { cloneMaterial } from './material-variants.js';
import { attr, check, child, color, number } from './xml.js';

const fogModes = ['none', 'exp', 'exp2', 'linear'];
const dotSceneFields = [
  ['expDensity', 'density'], ['linearStart', 'start'], ['linearEnd', 'end']
];

/**
 * Decode one fog block in the requested dialect. DotScene's published loader
 * uses density/start/end, a colour child and numeric OGRE FogMode values.
 * The DTD spellings remain accepted. If both scalar spellings appear, the
 * reader spelling supplies the value and both tokens validate.
 * @param {Element|undefined} block - Fog element.
 * @param {boolean} dotScene - Use the OGRE DotScene reader's field names.
 * @returns {object} Mode, optional density/range values and colour.
 * @throws {OgreMaxError} For malformed tokens, unsupported modes or negative scalars.
 * @internal
 */
export function readFogValues(block, dotScene) {
  const rawMode = attr(block, 'mode', 'none').toLowerCase();
  const mode = dotScene && /^[0-3]$/.test(rawMode) ? fogModes[Number(rawMode)] : rawMode;
  check(mode === '' || fogModes.includes(mode), `Unknown fog ${mode}`);
  const fields = dotSceneFields.map(([dtdName, readerName]) => {
    const dtdValue = block?.hasAttribute(dtdName) ? number(block, dtdName) : undefined;
    const readerValue = dotScene && block?.hasAttribute(readerName) ? number(block, readerName) : undefined;
    check((dtdValue ?? 0) >= 0 && (readerValue ?? 0) >= 0, 'Invalid fog density or range');
    return readerValue ?? dtdValue;
  });
  const source = (dotScene ? child(block, 'colour') : undefined) ?? child(block, 'colourDiffuse');
  return { mode, density: fields[0], near: fields[1], far: fields[2], tint: source ? color(source, 0) : undefined };
}

/**
 * Parse OGRE fog while retaining native Three.js fog uniforms and scene integration.
 * The ogreMode discriminator selects exact linear/exponential shader equations.
 * An explicit colourDiffuse uses OgreMax LoadColor's zero default for omitted
 * RGB channels; without that element the existing white fog default remains.
 * An array of OgreMax fog blocks is folded in XML order: numeric values and
 * colour carry forward, whereas an omitted mode on any block resets it to none.
 * Explicit empty mode preserves the preceding source mode, or initial none;
 * malformed nonempty modes still reject. This is distinct from absent mode.
 * Cross-field range checks apply to the final state, after partial updates.
 * @param {Element|Element[]|undefined} node - One fog definition or ordered blocks.
 * @param {number} [distanceScale=1] - Linear range multiplier (OgreMax environment
 * far clipping); exponential density is independent of this multiplier.
 * @param {number} [unitsPerMeter=1] - Source units per output metre when coordinate
 * conversion is active. Divides linear distances and multiplies density.
 * @param {boolean} [dotScene=false] - Read the DotScene vocabulary and first-block policy.
 * @returns {THREE.Fog|THREE.FogExp2|null} Fog state, or null for none.
 * @throws {OgreMaxError} For unknown modes, negative density or invalid ranges.
 */
export function fog(node, distanceScale = 1, unitsPerMeter = 1, dotScene = false) {
  const blocks = Array.isArray(node) ? (dotScene ? node.slice(0, 1) : node) : [node];
  let mode = 'none', near = 0, far = 1, density = 0.001, tint = color(null);
  for (const block of blocks) {
    const values = readFogValues(block, dotScene);
    mode = values.mode || mode;
    near = values.near ?? near;
    far = values.far ?? far;
    density = values.density ?? density;
    tint = values.tint ?? tint;
  }
  if (mode === 'none') return null;
  check(Number.isFinite(unitsPerMeter) && unitsPerMeter > 0, 'Invalid fog unit scale');
  distanceScale /= unitsPerMeter;
  density *= unitsPerMeter;
  check(Number.isFinite(density) && far > near, 'Invalid fog density or range');
  if (mode === 'linear') check(distanceScale > 0 && Number.isFinite(far * distanceScale), 'Invalid linear fog distance scale');
  const result = mode === 'linear' ? new THREE.Fog(tint, near * distanceScale, far * distanceScale) : new THREE.FogExp2(tint, density);
  result.ogreMode = mode;
  return result;
}

/**
 * Clone scene materials before installing exact OGRE fog equations, preserving
 * caller ownership and existing shader hooks. One clone per distinct source material.
 * Reapplying is idempotent for materials already configured for the current mode.
 * @param {THREE.Scene} scene - Complete graph with resolved materials and fog.
 * @param {Set<THREE.Material>} [allocated] - Optional scoped ownership ledger;
 * clones register immediately, including preparation failures.
 * @returns {void}
 */
export function applyFog(scene, allocated) {
  const mode = scene.fog?.ogreMode;
  if (!mode) return;
  const clones = new Map();
  const equation = mode === 'linear' ? 'clamp((vFogDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0)'
    : mode === 'exp' ? '1.0 - exp(-fogDensity * vFogDepth)'
      : '1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth)';
  /**
   * Configure one material without mutating an application-supplied instance.
   * @param {THREE.Material} source - Original material.
   * @returns {THREE.Material} Mode-specific clone or already configured material.
   */
  function configure(source) {
    if (source.userData.ogreFogMode === mode) return source;
    if (clones.has(source)) return clones.get(source);
    const material = cloneMaterial(source);
    allocated?.add(material);
    const compile = source.onBeforeCompile;
    const key = source.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogFactor = ${equation};
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
        #endif
      `);
    };
    material.customProgramCacheKey = () => `${key}:ogre-fog:${mode}`;
    material.userData.ogreFogMode = mode;
    clones.set(source, material);
    return material;
  }
  scene.traverse(object => {
    if (object.material) object.material = Array.isArray(object.material) ? object.material.map(configure) : configure(object.material);
  });
}
