import { ClampToEdgeWrapping, LinearFilter, NearestFilter, Vector3 } from 'three';
import { check } from './xml.js';

const captures = new WeakMap(), lines = new WeakSet();

/**
 * Distinguish an XML 1D sampler from a 2D capture currently one pixel high.
 * @param {THREE.Texture} image - Public height-one Three.js texture.
 * @returns {void}
 * @internal
 */
export function registerLineTexture(image) { lines.add(image); }

/**
 * Record a unit's level-zero sampling policy independently of the shared
 * render texture. Keep one native sampler when every unit agrees. Cubes
 * need native seamless interpolation for linear reads. Other conflicting
 * filters use explicit interpolation from texel centres, including WebGL1.
 * @param {THREE.Texture} image - Public XML render texture or depth image.
 * @param {object} unit - Private fixed-function layer descriptor.
 * @param {object} settings - Validated unit-local filter and wrap settings.
 * @returns {void}
 * @internal
 */
export function captureSampling(image, unit, settings) {
  const { minFilter, magFilter, wrapS, wrapT, wrapR, anisotropy } = settings;
  const policy = { minFilter, magFilter, wrapS, wrapT, wrapR, anisotropy };
  const key = JSON.stringify(policy);
  const record = captures.get(image) ?? { key, shared: false, linear: false };
  record.shared ||= record.key !== key;
  record.linear ||= minFilter === LinearFilter || magFilter === LinearFilter;
  captures.set(image, record);
  unit.sampling = { line: lines.has(image), min: minFilter === LinearFilter, mag: magFilter === LinearFilter,
    address: settings.address, border: settings.border };
  if (!record.shared) {
    image.minFilter = minFilter;
    image.magFilter = magFilter;
    image.wrapS = wrapS;
    image.wrapT = wrapT;
    if (image.isData3DTexture) image.wrapR = wrapR;
    image.anisotropy = anisotropy;
  } else {
    image.minFilter = image.magFilter = image.isCubeTexture && record.linear ? LinearFilter : NearestFilter;
    image.wrapS = image.wrapT = ClampToEdgeWrapping;
    if (image.isData3DTexture) image.wrapR = ClampToEdgeWrapping;
    image.anisotropy = 1;
  }
}

/**
 * Select explicit per-layer sampling for incompatible bindings, border
 * addressing or the WebGL1 non-power-of-two repeat restriction. Decide at
 * compile time independently of target size so a resize needs no new shader.
 * @param {THREE.Texture} image - Active publication.
 * @param {object} unit - Parsed layer.
 * @param {boolean} webgl2 - Renderer generation.
 * @returns {boolean} Whether a generated level-zero sampler is needed.
 * @internal
 */
export function customSampling(image, unit, webgl2) {
  const sample = unit.sampling;
  return !!sample && (captures.get(image)?.shared || sample.address.includes('border') ||
    (!webgl2 && !image.isCubeTexture && sample.address.some(mode => mode !== 'clamp')));
}

/**
 * Emit a texel-index addressing expression for one axis. Reflect integer
 * indices about the edge between texels, including negative repeat periods.
 * @param {string} mode - Validated address mode.
 * @param {string} axis - Component of an integer-valued float index.
 * @returns {string} GLSL scalar expression.
 * @internal
 */
function address(mode, axis) {
  const i = 'p.' + axis, n = 'n.' + axis;
  if (mode === 'wrap') return `mod(${i},${n})`;
  if (mode === 'mirror') return `${n}-0.5-abs(mod(${i}+0.5,2.0*${n})-${n})`;
  return `clamp(${i},0.0,${n}-1.0)`;
}

/**
 * Build a level-zero 2D or 3D GLSL sampler. Address every interpolation
 * neighbour separately so repeat seams and border colours contribute with
 * their correct weights. The W axis uses the original mesh component.
 * @param {object} sample - Immutable layer policy.
 * @param {number} index - Zero-based unit index.
 * @param {boolean} volume - Select 3D coordinates and eight neighbours.
 * @returns {string} GLSL function declarations.
 * @internal
 */
function planarSampler(sample, index, volume) {
  const axes = volume ? ['x', 'y', 'z'] : ['x', 'y'];
  const type = volume ? 'vec3' : 'vec2', sampler = volume ? 'highp sampler3D' : 'sampler2D';
  const fetch = volume ? 'texture' : 'texture2D', tap = 'ogreTap' + index;
  const edges = axes.filter((axis, i) => sample.address[i] === 'border');
  const outside = edges.map(axis => `p.${axis}<0.0 || p.${axis}>=n.${axis}`).join(' || ');
  const border = outside ? `if (${outside}) return vec4(${sample.border.map(value => value.toExponential(9)).join(',')});` : '';
  const position = axes.map((axis, i) => address(sample.address[i], axis)).join(',');
  const neighbour = (x, y, z) => `${tap}(s,base+${type}(${x}.0,${y}.0${volume ? ',' + z + '.0' : ''}),n)`;
  const row = (y, z) => `mix(${neighbour(0,y,z)},${neighbour(1,y,z)},f.x)`;
  const plane = z => `mix(${row(0,z)},${row(1,z)},f.y)`;
  const blend = volume ? `mix(${plane(0)},${plane(1)},f.z)` : plane(0);
  return `
    vec4 ${tap}(${sampler} s, ${type} p, ${type} n) {
      ${border}
      return ${fetch}(s,(${type}(${position})+0.5)/n);
    }
    vec4 ogreRead${index}(${sampler} s, ${type} uv, ${type} n) {
      ${type} pixel = uv*n;
      ${filterChoice(sample, 'pixel')}
      if (!smoothRead) return ${tap}(s,floor(pixel),n);
      ${type} base = floor(pixel-0.5);
      ${type} f = fract(pixel-0.5);
      return ${blend};
    }`;
}

/**
 * Choose the within-level filter from the maximum pixel footprint.
 * @param {object} sample - Layer minification and magnification flags.
 * @param {string} pixel - GLSL coordinate in texels.
 * @returns {string} Declaration for the linear sampling selector.
 * @internal
 */
function filterChoice(sample, pixel) {
  if (sample.min === sample.mag) return 'bool smoothRead = ' + sample.min + ';';
  return `bool smoothRead = max(length(dFdx(${pixel})),length(dFdy(${pixel}))) ${sample.min ? '>' : '<='} 1.0;`;
}

/**
 * Sample a shared cube with its native linear seam behaviour. Point reads
 * snap the two minor direction components to face texel centres.
 * @see https://registry.khronos.org/OpenGL/extensions/ARB/ARB_texture_cube_map.txt
 * @param {object} sample - Unit policy.
 * @param {number} index - Layer index.
 * @returns {string} GLSL cube sampler.
 * @internal
 */
function cubeSampler(sample, index) {
  return `
    vec4 ogreRead${index}(samplerCube s, vec3 ray, float n) {
      vec3 a = abs(ray);
      vec3 face = ray / max(max(a.x,a.y),max(a.z,1e-20));
      // Resolve the GL cube face before rounding. For a reversed axis,
      // floor(1-u) selects the opposite texel at an exact boundary.
      bool majorX = a.x>=a.y && a.x>=a.z;
      bool majorY = !majorX && a.y>=a.z;
      vec3 orient = majorX ? vec3(1.0,-1.0,-sign(ray.x))
        : majorY ? vec3(1.0,1.0,sign(ray.y)) : vec3(sign(ray.z),-1.0,1.0);
      vec3 pixel = (face*orient*0.5+0.5)*n;
      ${filterChoice(sample, 'pixel')}
      vec3 snapped = (clamp(floor(pixel),vec3(0.0),vec3(n-1.0))+0.5)*(2.0/n)-1.0;
      snapped *= orient;
      if (majorX) snapped.x=sign(ray.x);
      else if (majorY) snapped.y=sign(ray.y);
      else snapped.z=sign(ray.z);
      return textureCube(s,smoothRead ? ray : snapped);
    }`;
}

/**
 * Attach live dimensions and sampling code to a native or caster shader.
 * The current texture getter follows grouped shadow slot changes and resize.
 * @param {object} shader - Three.js program parameters.
 * @param {THREE.WebGLRenderer} renderer - Current context.
 * @param {object} layer - Runtime source, unit, index and GLSL identifiers.
 * @param {string[]} fragment - Declarations before the native fragment shader.
 * @returns {string} GLSL expression yielding sampled RGBA.
 * @throws {OgreMaxError} For mixed filters without fragment derivatives.
 * @internal
 */
export function sampleCapture(shader, renderer, { current, unit, i, sampler, varying, projection }, fragment) {
  const image = current()[unit.slot], cube = image.isCubeTexture, volume = image.isData3DTexture;
  const policy = unit.sampling;
  if (policy.min !== policy.mag && !renderer?.capabilities?.isWebGL2) {
    check(renderer?.extensions?.has('OES_standard_derivatives'), 'Mixed capture filters require fragment derivatives', 'E_UNSUPPORTED');
    shader.extensionDerivatives = true;
  }
  const name = 'ogreExtent' + i, size = new Vector3();
  shader.uniforms[name] = { get value() {
    const data = current()[unit.slot].image;
    return size.set(data.width ?? data[0].width, data.height ?? data[0].height, data.depth ?? 1);
  } };
  fragment.push('uniform vec3 ' + name + ';', cube ? cubeSampler(policy, i) : planarSampler(policy, i, volume));
  const uv = projection ? varying + '.xy/' + varying + '.w' : varying;
  return `ogreRead${i}(${sampler},${uv},${name}${cube ? '.x' : volume ? '' : '.xy'})`;
}
