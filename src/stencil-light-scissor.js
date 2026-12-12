import * as THREE from 'three';
import { check } from './xml.js';

const real = Math.fround;
const square = value => real(value * value);

/**
 * Evaluate a source float-Real matrix row, preserving operation order for
 * near-tangent and pixel-boundary comparisons.
 * @param {number[]} e - Three.js column-major matrix elements.
 * @param {number} row - Matrix row index.
 * @param {number} x - Point X, quantized by the source Real type.
 * @param {number} y - Point Y, quantized by the source Real type.
 * @param {number} z - Point Z, quantized by the source Real type.
 * @returns {number} Float32 row result for a position with W=1.
 * @internal
 */
function transformRow(e, row, x, y, z) {
  const first = real(real(e[row]) * x);
  const second = real(real(e[4 + row]) * y);
  const third = real(real(e[8 + row]) * z);
  return real(real(real(first + second) + third) + real(e[12 + row]));
}

/**
 * Project one pair of eye-space sphere tangents to a normalized view axis.
 * The sphere is in front of the camera and outside its eye. Follow the source
 * tangent test on each root independently, including a sphere crossing the
 * eye plane. Orthographic views also use the source's near-plane tangent
 * mapping. The projection matrix accounts for offsets, zoom and aspect.
 * @param {THREE.Camera} camera - View with a valid projection matrix.
 * @param {'x'|'y'} axis - Lateral dimension to project.
 * @param {THREE.Vector3} eye - Light position in view space.
 * @param {number} radius - Light attenuation range in output units.
 * @returns {number[]} Lower and upper bounds in normalized device coordinates.
 * @internal
 */
function tangentBounds(camera, axis, eye, radius) {
  const lateral = eye[axis], z = eye.z;
  const radiusSquared = square(radius), zSquared = square(z);
  const a = real(square(lateral) + zSquared), b = real(-2 * radius * lateral);
  const c = real(radiusSquared - zSquared);
  const discriminant = real(square(b) - real(real(4 * a) * c));
  let low = -1, high = 1;
  if (!(discriminant > 0)) return [low, high];
  const root = real(Math.sqrt(discriminant)), near = real(camera.near);
  for (const numerator of [real(-b + root), real(-b - root)]) {
    const n = real(numerator / real(2 * a));
    const normalZ = real(real(radius - real(n * lateral)) / z);
    const slope = real(normalZ / n);
    const tangentZ = real(real(a - radiusSquared) / real(z - real(slope * lateral)));
    if (!(tangentZ < 0)) continue;
    const e = camera.projectionMatrix.elements, i = axis === 'x' ? 0 : 1;
    const coordinate = real(real(normalZ * near) / n);
    const x = i === 0 ? coordinate : 0, y = i === 1 ? coordinate : 0;
    const projected = real(transformRow(e, i, x, y, -near) * real(1 / transformRow(e, 3, x, y, -near)));
    check(Number.isFinite(projected), 'Nonfinite stencil light scissor projection', 'E_RANGE');
    if (real(real(-tangentZ * normalZ) / n) > lateral) high = Math.min(high, projected);
    else low = Math.max(low, projected);
  }
  return [low, high];
}

/**
 * Compute OGRE's frustum scissor for a point/spot attenuation sphere. Both
 * positional light types use the same sphere projection. A full-range light,
 * a light centred at/behind the eye or a sphere surrounding the eye needs no
 * new scissor. Bounds use the viewport's physical pixel dimensions and OGRE's
 * top-left truncation before converting to WebGL's bottom-left coordinates.
 * Strictly empty rectangles suppress the light pass. An application scissor
 * still restricts the result, including after a nested frame.
 * @param {THREE.Camera} camera - Prepared receiving camera.
 * @param {THREE.Vector3} position - Derived scene-space positional light origin.
 * @param {number} radius - Source attenuation range in output units.
 * @param {object} raster - Actual framebuffer viewport/scissor snapshot.
 * @returns {THREE.Vector4|null|false} Partial pixel rectangle, full view, or empty view.
 * @throws {OgreMaxError} A nonfinite projection.
 * @see https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreFrustum.cpp
 * @internal
 */
export function stencilLightScissor(camera, position, radius, raster) {
  if (radius === Infinity) return null;
  const e = camera.matrixWorldInverse.elements, x = real(position.x), y = real(position.y), z = real(position.z);
  const eye = new THREE.Vector3(transformRow(e, 0, x, y, z), transformRow(e, 1, x, y, z), transformRow(e, 2, x, y, z));
  radius = real(radius);
  if (eye.z >= 0 || real(real(square(eye.x) + square(eye.y)) + square(eye.z)) <= square(radius)) return null;
  const [left, right] = tangentBounds(camera, 'x', eye, radius);
  const [bottom, top] = tangentBounds(camera, 'y', eye, radius);
  if (left >= right || bottom >= top) return false;
  if (left === -1 && right === 1 && bottom === -1 && top === 1) return null;
  const { x: viewX, y: viewY, z: width, w: height } = raster.viewport;
  let x0 = viewX + Math.trunc(real(left + 1) * width / 2);
  let x1 = viewX + Math.trunc(real(right + 1) * width / 2);
  let y0 = viewY + height - Math.trunc(real(1 - bottom) * height / 2);
  let y1 = viewY + height - Math.trunc(real(1 - top) * height / 2);
  if (raster.test) {
    const scissor = raster.scissor;
    x0 = Math.max(x0, scissor.x); y0 = Math.max(y0, scissor.y);
    x1 = Math.min(x1, scissor.x + scissor.z); y1 = Math.min(y1, scissor.y + scissor.w);
  }
  return x0 < x1 && y0 < y1 ? new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) : false;
}

/**
 * Apply a nonempty per-light scissor without changing the caller's logical
 * viewport, render target defaults or WebGL read/draw framebuffer bindings.
 * @param {THREE.WebGLRenderer} renderer - Owner of the active framebuffer.
 * @param {object} raster - Base framebuffer raster for this scene frame.
 * @param {THREE.Vector4|null} rect - Partial rectangle or original full scissor.
 * @param {Function} draw - Synchronous light pass.
 * @returns {*} The callback result.
 * @throws {*} Propagates rendering failures after restoring the native scissor.
 * @internal
 */
export function withStencilLightScissor(renderer, raster, rect, draw) {
  if (!rect) return draw();
  const state = renderer.state;
  try {
    state.scissor(rect); state.setScissorTest(true);
    return draw();
  } finally {
    state.scissor(raster.scissor); state.setScissorTest(raster.test);
  }
}
