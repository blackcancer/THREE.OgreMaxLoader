import { cloneViewCamera } from './camera.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { cloneMaterial } from './material-variants.js';

/** Native shadow-matrix identities, never recovered from serialized metadata. */
const bindings = new WeakMap();
const shadowFamilies = [
  ['Directional', 'DIR', 'directionalShadowMatrix', 'directionalLightShadows'],
  ['Spot', 'SPOT', 'spotLightMatrix', 'spotLightShadows'],
  ['Point', 'POINT', 'pointShadowMatrix', 'pointLightShadows']
];

/**
 * Associate an owned cascade sampler plan with the renderer's shadow matrix.
 * Matrix identity follows native sorted light/uniform order, including mixed
 * native lights and multiple XML scenes. Clear the association when restoring
 * a single-view setup; native clones cannot inherit executable sampler policy.
 * This neither changes the matrix nor configures a map/camera/material.
 * @param {THREE.Matrix4} matrix Native LightShadow.matrix identity.
 * @param {object|undefined} descriptor Private prepared cascade plan or clear.
 * @returns {void}
 * @internal
 */
export function bindShadowCascades(matrix, descriptor) {
  check(matrix?.isMatrix4, 'Invalid cascade shadow matrix', 'E_FORMAT');
  if (descriptor) bindings.set(matrix, descriptor); else bindings.delete(matrix);
}

/**
 * Retain the immutable layout identity used by a completed caster pass.
 * Future views replace the binding. Callers must never mutate its contents.
 * @param {THREE.Matrix4} matrix - Active native shadow matrix identity.
 * @returns {object|undefined} Internal split plan or undefined for a single projection.
 * @internal
 */
export function boundShadowCascades(matrix) {
  return bindings.get(matrix);
}

/**
 * Stage a square-grid atlas and independent world-to-unit-depth matrices.
 * PSSM partition intervals are unpadded camera-eye distances; padded detached
 * cameras supply caster frusta. No input camera/matrix/array is modified, no
 * map/material is allocated, and atlas capacity is preflighted by the caller.
 * Native viewport units are tile coordinates, not normalized texture bounds.
 * @param {THREE.Camera[]} cameras Finite prepared shadow cameras, one per split.
 * @param {Array<{near:number,far:number}>} intervals Ordered receiver partitions.
 * @param {number} [total] Original XML split count, including unallocated splits.
 * A partial atlas excludes its trailing edge, which belongs to the next split.
 * @returns {object} Detached atlas layout, projections and sampler description.
 * @throws {OgreMaxError} E_FORMAT for inconsistent or invalid prepared inputs.
 * @internal
 */
export function prepareShadowCascadeFrames(cameras, intervals, total = cameras?.length) {
  check(Array.isArray(cameras) && cameras.length >= 1 && Number.isSafeInteger(total)
    && total >= 2 && total >= cameras.length && Array.isArray(intervals)
    && cameras.length === intervals.length, 'Invalid cascade frame arrays', 'E_FORMAT');
  const count = cameras.length, columns = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / columns);
  const projections = cameras.map(camera => {
    check(camera?.isCamera, 'Invalid cascade camera', 'E_FORMAT');
    const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    check(matrix.elements.every(Number.isFinite) && matrix.determinant() !== 0, 'Invalid cascade projection', 'E_FORMAT');
    return matrix;
  });
  const ranges = intervals.map((range, index) => {
    check(Number.isFinite(range.near) && range.near > 0 && Number.isFinite(range.far) && range.far > range.near
      && (index === 0 || range.near === intervals[index - 1].far), 'Invalid cascade partition', 'E_FORMAT');
    return new THREE.Vector2(range.near, range.far);
  });
  const matrices = projections.map(matrix => new THREE.Matrix4().set(
    0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(matrix));
  return { cameras: cameras.map(camera => cloneViewCamera(camera)), projections,
    frameExtents: new THREE.Vector2(columns, rows),
    viewports: cameras.map((_, index) => new THREE.Vector4(index % columns, Math.floor(index / columns), 1, 1)),
    descriptor: Object.freeze({ count, total, columns, rows, matrices, ranges, complete: count === total }) };
}

/**
 * Extract the installed Three.js sampling function without copying dependency
 * source into this module. The owned shader receives a locally renamed version
 * of the pinned native kernel, with comparison taps clamped to the selected
 * tile; global ShaderChunk and the original function remain untouched.
 * @returns {string} Scoped native sampling function with tile-aware comparisons.
 * @throws {OgreMaxError} E_ADAPTER if the pinned native function is unavailable.
 * @internal
 */
function tileShadowKernel() {
  const source = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = source.indexOf('float getShadow('), opening = source.indexOf('{', start);
  check(start >= 0 && opening >= 0, 'Native cascade sampling kernel unavailable', 'E_ADAPTER');
  let depth = 1, end = opening + 1;
  for (; end < source.length && depth; end++) {
    if (source[end] === '{') depth++; else if (source[end] === '}') depth--;
  }
  check(depth === 0, 'Invalid native cascade sampling kernel', 'E_ADAPTER');
  return source.slice(start, end).replace('getShadow(', 'getOgreCascadeSample(')
    .replace('shadowCoord.z += shadowBias;', 'shadowCoord.z += shadowBias;\n' +
      '#ifdef OGRE_SHADOW_RECEIVER_PLANE\nogreShadowOrigin = shadowCoord.xy; ogreShadowExtent = shadowMapSize;\n#endif')
    .replaceAll('texture2DCompare(', 'ogreCascadeCompare(');
}

/**
 * Generate a GLSL ES 1.00 uniform lookup using constant array subscripts.
 * Three.js expands the outer light loop. Each split entry of a light is
 * emitted with a literal offset so the compiler can resolve its subscript.
 * @param {string} type - Returned GLSL uniform type.
 * @param {string} field - GLSL uniform array name.
 * @param {string} macro - Three.js shadow family token (DIR, SPOT or POINT).
 * @param {string} fallback - GLSL initial value, used for an out-of-range lookup.
 * @param {number} [splits=1] - Number of entries belonging to each light.
 * @param {string} [member=''] - Optional field selector on a light struct.
 * @returns {string} Lookup function declaring only local variables.
 * @internal
 */
function constantShadowLookup(type, field, macro, fallback, splits = 1, member = '') {
  const entries = Array.from({ length: splits }, (_, split) => `UNROLLED_LOOP_INDEX * ${splits} + ${split}`);
  const select = entries.map(index => `if (index == ${index}) value = ${field}[${index}]${member};`).join('\n');
  return `
    ${type} ogreRead_${field}(int index) {
      ${type} value = ${fallback};
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_${macro}_LIGHT_SHADOWS; i++) {
        ${select}
      }
      #pragma unroll_loop_end
      return value;
    }`;
}

/**
 * Add real cascade selection/sampling to an owned standard shadow receiver.
 * Shadow coordinates follow native skin/morph/instance transforms. When the
 * device has space for per-split varyings, project at each vertex using the
 * same offset and homogeneous matrix multiplication as Three.js. Otherwise
 * interpolate world position/normal and project the chosen split per fragment.
 * Interpolated eye depth selects one unpadded split. Each light is matched by
 * native shadow-matrix identity, not XML name or graph order. Sampling includes
 * its normal/depth bias and clamps PCF taps to that tile's texel centres, avoiding
 * leakage into adjacent cascades. Outside the source split interval is unshadowed.
 * Depth receivers with derivative support evaluate projected gradients before
 * choosing a split, with an atlas-scale conversion for the sampling gradient.
 * Unmarked directional/spot/point shadows retain their original sampler, including
 * the projected-point layer when present. Standard lighting and shadow-mask calls
 * are both adapted, including already expanded modulative/material-lighting code.
 * Custom hard-coded non-XML GPU programs still own their sampler implementation.
 * The program capacity follows visible marked lights at each draw, so enclosing
 * scenes can mix different split counts. Per-light layout/count and zero-padded
 * uniform arrays retain native sorted light order. Capacity and projection stage
 * invalidate this owned material's program and participate in its cache key.
 * No global shader/borrowed material is changed. Ownership and material rollback
 * are the scene controller's duty; foreign casters still need their depth policy.
 * @param {THREE.Material} source Borrowed source or an earlier owned variant.
 * @param {number} count Validated split count for this material program.
 * @returns {THREE.Material} Independent owned receiver variant.
 * @throws {OgreMaxError} E_ADAPTER for missing native shader sites; E_RANGE for
 * device uniform capacity, or E_RUNTIME for a late unprepared layout change.
 * @internal
 */
export function cascadeReceiverMaterial(source, count) {
  check(source?.isMaterial && Number.isSafeInteger(count) && count >= 1, 'Invalid cascade receiver', 'E_ADAPTER');
  const material = cloneMaterial(source), compile = material.onBeforeCompile, key = source.customProgramCacheKey();
  const beforeRender = material.onBeforeRender;
  let capacity = count, vertexProjection = false;
  material.customProgramCacheKey = () => `${key}:ogre-pssm:${capacity}:${vertexProjection ? 'vertex' : 'fragment'}`;
  material.onBeforeRender = function (...args) {
    beforeRender.apply(this, args);
    const [renderer, scene, camera] = args;
    let required = count, lights = 0, mappedSpots = 0;
    scene?.traverseVisible?.(object => {
      if (!object.isLight || (camera && !object.layers.test(camera.layers))) return;
      if (object.isSpotLight && object.map && !object.castShadow) mappedSpots++;
      if (!object.castShadow || !object.shadow) return;
      lights++;
      required = Math.max(required, bindings.get(object.shadow.matrix)?.count ?? 0);
    });
    const device = renderer?.capabilities;
    // Reserve room for the standard material, deformation and native shadow
    // uniforms. Custom GLSL can use its own varying layout via an adapter.
    const useVertex = Boolean(device?.isWebGL2 && !source.isShaderMaterial
      && (required + 1) * lights + mappedSpots + 12 <= device.maxVaryings
      && (required * 4 + 8) * lights + 48 <= device.maxVertexUniforms);
    if (device?.maxFragmentUniforms !== undefined) check((required * (useVertex ? 1 : 5) + 2) * lights < device.maxFragmentUniforms,
      'Mixed PSSM sampler arrays exceed fragment uniform capacity', 'E_RANGE');
    if (capacity !== required || vertexProjection !== useVertex) {
      capacity = required; vertexProjection = useVertex; this.needsUpdate = true;
    }
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    if (shader.fragmentShader.includes('#include <shadowmap_pars_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', chunk);
    }
    // Basic/unlit or caller-owned hard-coded programs have no standard sampler.
    if (!shader.fragmentShader.includes(chunk)) return;
    check(shader.vertexShader.includes('#include <worldpos_vertex>')
      && shader.vertexShader.includes('#include <project_vertex>'), 'Cascade receiver removed native deformation sites', 'E_ADAPTER');
    const vertex = vertexProjection;
    const varyings = '#ifdef USE_SHADOWMAP\nvarying float ogreCascadeDepth;\n'
      + (vertex ? '' : 'varying vec3 ogreCascadePosition;\nvarying vec3 ogreCascadeNormal;\n') + '#endif\n';
    let vertexUniforms = '', vertexTransforms = '', coordinateVaryings = '';
    shader.vertexShader = varyings + shader.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_SHADOWMAP\nogreCascadeDepth = -mvPosition.z;\n#endif');
    if (!vertex) shader.vertexShader = shader.vertexShader
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\nogreCascadePosition = worldPosition.xyz;\nogreCascadeNormal = inverseTransformDirection(transformedNormal, viewMatrix);\n#endif');
    shader.fragmentShader = varyings + shader.fragmentShader;
    let functions = `#ifdef USE_SHADOWMAP
      vec4 ogreCascadeBounds;
      float ogreCascadeCompare(sampler2D map, vec2 uv, float depth) {
        return texture2DCompare(map, clamp(uv, ogreCascadeBounds.xy, ogreCascadeBounds.zw), depth);
      }
      ${tileShadowKernel()}
      #endif\n`;
    const pointFallback = shader.fragmentShader.includes('float getOgrePointShadow(') ? 'getOgrePointShadow(index, map, size, bias, radius, coord, near, far)' : 'getPointShadow(map, size, bias, radius, coord, near, far)';
    const legacy = renderer?.capabilities?.isWebGL2 === false;
    let prepareSlopes = '';
    for (const [name, macro, matrices, shadows] of shadowFamilies) {
      const records = () => (shader.uniforms[matrices]?.value ?? []).slice(0, shader.uniforms[shadows]?.value?.length ?? 0).map(matrix => {
        const record = bindings.get(matrix);
        check(!record || record.count <= capacity, 'Late PSSM layout change requires draw preparation', 'E_RUNTIME');
        return record;
      });
      // Mode zero delegates to Three.js. Only a complete atlas (one)
      // includes its final far edge. A partial prefix (two) ends before it.
      shader.uniforms[`ogre${name}CascadeMode`] = { get value() { return records().map(record => !record ? 0 : record.complete ? 1 : 2); } };
      shader.uniforms[`ogre${name}CascadeLayout`] = { get value() { return records().map(record => new THREE.Vector3(record?.count ?? 0, record?.columns ?? 1, record?.rows ?? 1)); } };
      shader.uniforms[`ogre${name}CascadeMatrices`] = { get value() { return records().flatMap(record => Array.from({ length: capacity }, (_, index) => record?.matrices[index] ?? new THREE.Matrix4())); } };
      shader.uniforms[`ogre${name}CascadeRanges`] = { get value() { return records().flatMap(record => Array.from({ length: capacity }, (_, index) => record?.ranges[index] ?? new THREE.Vector2())); } };
      const start = `#if defined(USE_SHADOWMAP) && NUM_${macro}_LIGHT_SHADOWS > 0\n`;
      const slots = `NUM_${macro}_LIGHT_SHADOWS * ${capacity}`;
      const matrixUniform = `uniform mat4 ogre${name}CascadeMatrices[${slots}];\n`;
      if (vertex) {
        coordinateVaryings += start + `varying vec4 vOgre${name}CascadeCoord[${slots}];\n#endif\n`;
        vertexUniforms += start + matrixUniform + '#endif\n';
        vertexTransforms += start + `
          for (int lightIndex = 0; lightIndex < NUM_${macro}_LIGHT_SHADOWS; lightIndex++) {
            vec4 biasedWorldPosition = worldPosition + vec4(shadowWorldNormal * ${shadows}[lightIndex].shadowNormalBias, 0.0);
            for (int split = 0; split < ${capacity}; split++) {
              int offset = lightIndex * ${capacity} + split;
              vOgre${name}CascadeCoord[offset] = ogre${name}CascadeMatrices[offset] * biasedWorldPosition;
            }
          }
        #endif\n`;
      }
      const point = name === 'Point';
      const projection = vertex ? `vOgre${name}CascadeCoord[offset]`
        : `ogre${name}CascadeMatrices[offset] * vec4(ogreCascadePosition + ogreCascadeNormal * ${shadows}[index].shadowNormalBias, 1.0)`;
      // Capture the position and normal's derivatives outside split selection.
      // The matrix of an individual split then projects these same tangents,
      // so adjacent fragments can choose different splits without crossing them.
      const samplerModes = 'ogreStorage_' + name.toLowerCase();
      const slope = 'ogre' + name + 'CascadeSlope';
      // GLSL ES 1.00 permits constant indexing of arrays of matrices and
      // vectors, so select one light's layout before entering its split loop.
      const byIndex = (type, field, fallback, splits, member) =>
        constantShadowLookup(type, field, macro, fallback, splits, member);
      const selected = (field, index) => {
        const uniform = `ogre${name}Cascade${field}`;
        return legacy ? `ogreRead_${uniform}(${index})` : `${uniform}[${index}]`;
      };
      const storeSlopes = vertex ? `
        highp vec2 ${slope}[${slots}];
        void ogrePrepare${name}CascadeSlopes() {
          for (int lightIndex = 0; lightIndex < NUM_${macro}_LIGHT_SHADOWS; lightIndex++) {
            if (abs(${samplerModes}[lightIndex]) != 1.0 && ${samplerModes}[lightIndex] != 3.0) continue;
            for (int split = 0; split < ${capacity}; split++) {
              if (float(split) >= ogre${name}CascadeLayout[lightIndex].x) break;
              int i = lightIndex * ${capacity} + split;
              highp vec4 p = vOgre${name}CascadeCoord[i];
              ${slope}[i] = ogreReceiverSlope(p, dFdx(p), dFdy(p));
            }
          }
        }` : '';
      prepareSlopes += vertex ? start + `ogrePrepare${name}CascadeSlopes();\n#endif\n` : '';
      functions += start + `
        uniform float ogre${name}CascadeMode[NUM_${macro}_LIGHT_SHADOWS];
        uniform vec3 ogre${name}CascadeLayout[NUM_${macro}_LIGHT_SHADOWS];
        ${vertex ? '' : matrixUniform}
        uniform vec2 ogre${name}CascadeRanges[NUM_${macro}_LIGHT_SHADOWS * ${capacity}];
        ${legacy ? byIndex('float', 'ogre' + name + 'CascadeMode', '0.0')
          + byIndex('vec3', 'ogre' + name + 'CascadeLayout', 'vec3(0.0)')
          + byIndex('mat4', 'ogre' + name + 'CascadeMatrices', 'mat4(1.0)', capacity)
          + byIndex('vec2', 'ogre' + name + 'CascadeRanges', 'vec2(0.0)', capacity)
          + byIndex('float', shadows, '0.0', 1, '.shadowNormalBias') : ''}
        #ifdef OGRE_SHADOW_RECEIVER_PLANE
        ${storeSlopes}
        #endif
        float getOgre${name}Cascade(int index, sampler2D map, vec2 size, float bias, float radius, vec4 coord${point ? ', float near, float far' : ''}) {
          float cascadeMode = ${selected('Mode', 'index')};
          if (cascadeMode < 0.5) return ${point ? pointFallback : 'getShadow(map, size, bias, radius, coord)'};
          vec3 ogreLayout = ${selected('Layout', 'index')};
          for (int split = 0; split < ${capacity}; split++) {
            if (float(split) >= ogreLayout.x) break;
            int offset = index * ${capacity} + split;
            vec2 range = ${selected('Ranges', 'offset')};
            if (ogreCascadeDepth >= range.x && (ogreCascadeDepth < range.y || (cascadeMode < 1.5 && float(split) == ogreLayout.x - 1.0 && ogreCascadeDepth <= range.y))) {
              vec4 projected = ${legacy ?
                `${selected('Matrices', 'offset')} * vec4(ogreCascadePosition + ogreCascadeNormal * ogreRead_${shadows}(index), 1.0)` : projection};
              if (projected.w <= 0.0) return 1.0;
              vec3 local = projected.xyz / projected.w;
              if (any(lessThan(local, vec3(0.0))) || any(greaterThan(local, vec3(1.0)))) return 1.0;
              vec2 grid = ogreLayout.yz;
              vec2 tile = vec2(mod(float(split), grid.x), floor(float(split) / grid.x));
              vec2 texel = 1.0 / (size * grid);
              ogreCascadeBounds = vec4(tile / grid + texel * 0.5, (tile + 1.0) / grid - texel * 0.5);
              #ifdef OGRE_SHADOW_RECEIVER_PLANE
              if (abs(ogreShadowStorageMode) == 1.0 || ogreShadowStorageMode == 3.0) {
                ${vertex ? `ogreShadowSlope = ${slope}[offset] * grid;` : `
                float biasNormal = ${legacy ? `ogreRead_${shadows}(index)` : `${shadows}[index].shadowNormalBias`};
                mat4 projectionMatrix = ${selected('Matrices', 'offset')};
                vec4 px = projectionMatrix * vec4(ogreCascadePositionX + ogreCascadeNormalX * biasNormal, 0.0);
                vec4 py = projectionMatrix * vec4(ogreCascadePositionY + ogreCascadeNormalY * biasNormal, 0.0);
                ogreShadowSlope = ogreReceiverSlope(projected, px, py) * grid;`}
              }
              #endif
              return getOgreCascadeSample(map, size * grid, bias, radius, vec4((tile + local.xy) / grid, local.z, 1.0));
            }
          }
          return 1.0;
        }
        #endif\n`;
    }
    if (!vertex) {
      functions = `#if defined(USE_SHADOWMAP) && defined(OGRE_SHADOW_RECEIVER_PLANE)
        highp vec3 ogreCascadePositionX, ogreCascadePositionY, ogreCascadeNormalX, ogreCascadeNormalY;
        #endif\n` + functions;
      prepareSlopes = `
        ogreCascadePositionX = dFdx(ogreCascadePosition);
        ogreCascadePositionY = dFdy(ogreCascadePosition);
        ogreCascadeNormalX = dFdx(ogreCascadeNormal);
        ogreCascadeNormalY = dFdy(ogreCascadeNormal);`;
    }
    functions += `#if defined(USE_SHADOWMAP) && defined(OGRE_SHADOW_RECEIVER_PLANE)
      #define OGRE_SHADOW_CASCADE_RECEIVER_PLANE
      void ogrePrepareCascadeSlopes() {
        ${prepareSlopes}
      }
      #endif\n`;
    if (vertex) {
      check(shader.vertexShader.includes('#include <shadowmap_vertex>'), 'Cascade receiver removed native shadow projection site', 'E_ADAPTER');
      shader.vertexShader = coordinateVaryings + vertexUniforms + shader.vertexShader
        .replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n' + vertexTransforms);
      shader.fragmentShader = coordinateVaryings + shader.fragmentShader;
    }
    // Point fallback must be declared before the new wrapper when that layer
    // has already expanded the shared chunk. Insert after its function too.
    if (pointFallback.startsWith('getOgrePointShadow')) functions = '#if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0\nfloat getOgrePointShadow(int, sampler2D, vec2, float, float, vec4, float, float);\n#endif\n' + functions;
    shader.fragmentShader = shader.fragmentShader.replace(chunk, chunk + '\n' + functions);
    for (const name of ['lights_fragment_begin', 'shadowmask_pars_fragment']) {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${name}>`, THREE.ShaderChunk[name]);
    }
    shader.fragmentShader = shader.fragmentShader
      .replaceAll('getShadow( directionalShadowMap[ i ]', 'getOgreDirectionalCascade( UNROLLED_LOOP_INDEX, directionalShadowMap[ i ]')
      .replaceAll('getShadow( spotShadowMap[ i ]', 'getOgreSpotCascade( UNROLLED_LOOP_INDEX, spotShadowMap[ i ]')
      .replaceAll('getOgrePointShadow( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]', 'getOgrePointCascade( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]')
      .replaceAll('getPointShadow( pointShadowMap[ i ]', 'getOgrePointCascade( UNROLLED_LOOP_INDEX, pointShadowMap[ i ]');
  };
  return material;
}
