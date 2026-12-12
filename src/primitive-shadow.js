import * as THREE from 'three';
import { VertexLine, VertexPoints } from './vertex-drawable.js';
import { SkinnedLine } from './skinned-line.js';
import { originalMaterial } from './material-variants.js';
import { check } from './xml.js';

/**
 * A weighted overlay already owns a prepared shadow shader. Preserve point
 * dispatch on native clone without preparing a second point shader.
 * @extends SkinnedLine
 * @internal
 */
class WeightedPointReceiver extends SkinnedLine {
  /**
   * @param {THREE.BufferGeometry} [geometry] - Shared point geometry.
   * @param {THREE.Material|THREE.Material[]} [material] - Prepared receiver slots.
   */
  constructor(geometry, material) {
    super(geometry, material, false);
    this.isLine = false;
    this.isPoints = true;
    this.type = 'SkinnedPoints';
  }
}

/**
 * Create a child draw with the original primitive assembly. A weighted point
 * uses SkinnedLine's bone and morph methods with point dispatch, avoiding a
 * second point-material adaptation on the already prepared receiver shader.
 * @param {THREE.Object3D} owner - Mesh, line or point receiver.
 * @param {THREE.Material|THREE.Material[]} material - Prepared overlay slots.
 * @returns {THREE.Object3D} Unattached native draw sharing the vertex streams.
 * @internal
 */
export function receiverDraw(owner, material) {
  const geometry = owner.geometry;
  if (owner.isSkinnedMesh) {
    if (owner.isMesh) return new THREE.SkinnedMesh(geometry, material);
    if (owner.isPoints) return new WeightedPointReceiver(geometry, material);
    return new SkinnedLine(geometry, material, !!owner.isLineSegments);
  }
  if (owner.isPoints) return new VertexPoints(geometry, material);
  if (owner.isLineLoop) return new THREE.LineLoop(geometry, material);
  if (owner.isLine) return new VertexLine(geometry, material, !!owner.isLineSegments);
  if (owner.isInstancedMesh) return new THREE.InstancedMesh(geometry, material, owner.count);
  return new THREE.Mesh(geometry, material);
}

/**
 * Apply r160 point sizing to a projected native program. Uniform getters
 * follow the active slot, pixel ratio and logical canvas height on resize.
 * An adapter writing gl_PointSize explicitly owns its raster policy.
 * @param {object} shader - Mutable native shader and uniform records.
 * @param {THREE.WebGLRenderer} renderer - Renderer compiling the program.
 * @param {Function} current - Current source material slot.
 * @returns {void}
 * @throws {OgreMaxError} For missing projection chunks or invalid size.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLMaterials.js
 * @internal
 */
export function pointRaster(shader, renderer, current) {
  const code = shader.vertexShader.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  if (/\bgl_PointSize\s*=(?!=)/.test(code)) return;
  const marker = '#include <project_vertex>';
  check(shader.vertexShader.includes(marker), 'Missing point projection chunk', 'E_ADAPTER');
  const dimensions = new THREE.Vector2(), size = new THREE.Vector2();
  shader.uniforms.ogrePointRaster = {
    get value() {
      const active = current();
      const slot = active.isPointsMaterial ? active : originalMaterial(active);
      if (!slot.isPointsMaterial) return size.set(1, 0);
      const pixels = slot.size * renderer.getPixelRatio();
      check(Number.isFinite(slot.size) && slot.size >= 0 && Number.isFinite(Math.fround(pixels)),
        'Invalid point raster size', 'E_RANGE');
      return size.set(pixels, slot.sizeAttenuation ? renderer.getSize(dimensions).y * 0.5 : 0);
    }
  };
  shader.vertexShader = 'uniform vec2 ogrePointRaster;\n' + shader.vertexShader.replace(marker, `${marker}
    gl_PointSize = ogrePointRaster.x;
    if (ogrePointRaster.y > 0.0 && isPerspectiveMatrix(projectionMatrix)) {
      gl_PointSize *= ogrePointRaster.y / -mvPosition.z;
    }`);
}

/**
 * Preserve line width and point size on independent custom shadow draws.
 * @param {THREE.Material} receiver - Owned overlay program.
 * @param {THREE.Material} source - Base material of this slot.
 * @param {THREE.Object3D} object - Logical receiver.
 * @returns {THREE.Material} Same receiver with primitive raster hooks.
 * @internal
 */
export function receiverRaster(receiver, source, object) {
  if (!object.isPoints) return receiver;
  const compile = receiver.onBeforeCompile, key = receiver.customProgramCacheKey();
  receiver.customProgramCacheKey = () => key + ':ogre-point-overlay';
  receiver.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    pointRaster(shader, renderer, () => source);
  };
  return receiver;
}

/**
 * Use the native point fragment layout with the unlit shadow carrier.
 * Three.js selects vertex UVs when available and sprite coordinates otherwise.
 * Both samplers use uvTransform from the colour map in r160. With only
 * alphaMap the shared transform remains the identity.
 * @param {object} shader - Prepared basic shadow shader.
 * @param {THREE.WebGLRenderer} renderer - Current renderer.
 * @param {Function} current - Current material slot for this draw.
 * @returns {void}
 * @internal
 */
export function pointSurfaceShader(shader, renderer, current) {
  pointRaster(shader, renderer, current);
  const identity = new THREE.Matrix3();
  shader.uniforms.ogrePointUV = {
    get value() {
      const source = current();
      return source.map?.matrix ?? identity;
    }
  };
  shader.vertexShader = `#ifdef USE_POINTS_UV
    uniform mat3 ogrePointUV;
    varying vec2 ogrePointCoord;
    #endif
    ` + shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_POINTS_UV
        ogrePointCoord = (ogrePointUV * vec3(uv, 1.0)).xy;
      #endif`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_pars_fragment>', THREE.ShaderChunk.map_particle_pars_fragment
      .replaceAll('uvTransform', 'ogrePointUV').replaceAll('vUv', 'ogrePointCoord'))
    .replace('#include <alphamap_pars_fragment>', '')
    .replace('#include <map_fragment>', THREE.ShaderChunk.map_particle_fragment
      .replaceAll('uvTransform', 'ogrePointUV').replaceAll('vUv', 'ogrePointCoord'))
    .replace('#include <alphamap_fragment>', '');
}

/**
 * Lines and points may legally omit normals. The native inverse direction
 * helper normalizes its input, so a zero vector can contaminate shadow
 * coordinates even at zero bias. Use a zero offset for missing or collapsed
 * normals, including the fragment-projected PSSM path. Preserve real normals.
 * Install after all transforms that still require the native projection site.
 * @param {THREE.Material} material - Independently owned receiver.
 * @param {boolean} missing - Geometry has no normal attribute.
 * @returns {THREE.Material} Same receiver with finite shadow projection.
 * @internal
 */
export function finitePrimitiveBias(material, missing) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + ':ogre-primitive-normal:' + missing;
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    const direction = missing ? 'vec3(0.0)' :
      '(dot(transformedNormal, transformedNormal) > 0.0 ? inverseTransformDirection(transformedNormal, viewMatrix) : vec3(0.0))';
    shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex)
      .replace(/inverseTransformDirection\(\s*transformedNormal,\s*viewMatrix\s*\)/g, direction);
  };
  return material;
}

/**
 * Keep the r160 dashed-line discard in colour and shadow depth programs.
 * Match the native scaled per-vertex distance before interpolation. Grouped
 * shadow draws select their own scale and interval at uniform upload time.
 * @param {object} shader - Native receiver or caster program.
 * @param {Function} current - Current line material slot.
 * @returns {void}
 * @internal
 */
export function dashedSurfaceShader(shader, current) {
  const values = new THREE.Vector3();
  shader.uniforms.ogreDash = {
    get value() {
      const line = originalMaterial(current());
      return values.set(line.scale, line.dashSize, line.dashSize + line.gapSize);
    }
  };
  const shared = 'uniform vec3 ogreDash; varying float ogreLineDistance;\n';
  shader.vertexShader = 'attribute float lineDistance;\n' + shared +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nogreLineDistance = ogreDash.x * lineDistance;');
  shader.fragmentShader = shared + shader.fragmentShader.replace('#include <map_fragment>',
    'if (mod(ogreLineDistance, ogreDash.z) > ogreDash.y) discard;\n#include <map_fragment>');
}
