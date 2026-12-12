import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Read the independent limits on WebGL viewport axes and depth renderbuffers.
 * A texture can be legal storage while exceeding one of these limits. Query
 * once per preflight so context restoration can change the capabilities.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} [gl] - Active context.
 * @returns {{width:number,height:number,buffer:number}} Physical pixel limits.
 * Missing query interfaces on non-WebGL test or adapter renderers impose no cap.
 * @throws {OgreMaxError} E_RUNTIME for invalid or lost-context responses.
 * @internal
 */
export function rasterLimits(gl) {
  const viewport = gl?.MAX_VIEWPORT_DIMS === undefined ? [Infinity, Infinity] : gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const buffer = gl?.MAX_RENDERBUFFER_SIZE === undefined ? Infinity : gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  check(viewport?.length === 2 && [viewport[0], viewport[1], buffer].every(n => n === Infinity || (Number.isSafeInteger(n) && n > 0)),
    'Invalid WebGL raster limits', 'E_RUNTIME');
  return { width: viewport[0], height: viewport[1], buffer };
}

/**
 * Snapshot the actual physical WebGL viewport/scissor and enabled scissor test.
 * Three.js logical getViewport/getScissor settings and renderTarget defaults
 * may differ from these values after a post-binding manual override or pixel
 * ratio conversion. Read the context before any RTT state changes; snapshots
 * own their vectors and never retain mutable WebGL parameter-array references.
 * This synchronously reads three GL parameters once per target update.
 * @param {THREE.WebGLRenderer} renderer - r160 renderer with raster-state hooks.
 * @returns {{viewport: THREE.Vector4, scissor: THREE.Vector4, test: boolean}}
 * Physical-pixel state, including valid zero dimensions and negative origins.
 * @throws {OgreMaxError} E_RUNTIME for unavailable hooks/context or invalid state,
 * including parameter reads returning null after context loss.
 */
export function captureFramebufferRaster(renderer) {
  check(typeof renderer?.getContext === 'function' && typeof renderer.state?.viewport === 'function' &&
    typeof renderer.state.scissor === 'function' && typeof renderer.state.setScissorTest === 'function',
  'RTT requires Three.js framebuffer raster state', 'E_RUNTIME');
  const gl = renderer.getContext();
  check(typeof gl?.getParameter === 'function', 'RTT requires an available WebGL context', 'E_RUNTIME');
  const viewport = gl.getParameter(gl.VIEWPORT), scissor = gl.getParameter(gl.SCISSOR_BOX), test = gl.getParameter(gl.SCISSOR_TEST);
  for (const value of [viewport, scissor]) check(value?.length === 4 && Array.from(value).every(Number.isFinite) && value[2] >= 0 && value[3] >= 0,
    'Invalid framebuffer raster state', 'E_RUNTIME');
  check(typeof test === 'boolean', 'Invalid framebuffer scissor-test state', 'E_RUNTIME');
  return { viewport: new THREE.Vector4().fromArray(viewport), scissor: new THREE.Vector4().fromArray(scissor), test };
}

/**
 * Rebind the prior framebuffer while retaining its captured physical raster state.
 * Call after restoring global logical viewport/scissor settings. During r160
 * setRenderTarget, the state methods receive the renderer's mutable current
 * Vector4 caches: copy the saved physical values into those vectors before
 * forwarding to the original methods. This keeps GL, native current caches and
 * logical settings consistent without modifying borrowed renderTarget defaults.
 * Scalar scissor-test state is forwarded from the saved actual GL enable flag;
 * r160 recomputes its temporary scalar cache on every subsequent target bind.
 * All three methods are restored in finally, even when framebuffer binding fails.
 * Existing receivers and cube-face/volume-layer/mip arguments are preserved.
 * @param {THREE.WebGLRenderer} renderer - Same renderer used for the capture.
 * @param {THREE.WebGLRenderTarget|null} target - Previous target or default framebuffer.
 * @param {number} face - Previous cube face or volume layer.
 * @param {number} mip - Previous mipmap level.
 * @param {object} saved - Unmodified captureFramebufferRaster result.
 * @returns {void}
 * @throws {Error} Original binding/state errors after method restoration;
 * context loss can prevent GPU restoration even though hooks are restored.
 */
export function restoreFramebufferRaster(renderer, target, face, mip, saved) {
  const state = renderer.state, viewport = state.viewport, scissor = state.scissor, test = state.setScissorTest;
  state.viewport = function (value) { value.copy(saved.viewport); return viewport.call(this, value); };
  state.scissor = function (value) { value.copy(saved.scissor); return scissor.call(this, value); };
  state.setScissorTest = function () { return test.call(this, saved.test); };
  try { renderer.setRenderTarget(target, face, mip); } finally {
    state.viewport = viewport; state.scissor = scissor; state.setScissorTest = test;
  }
}
