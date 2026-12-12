import * as THREE from 'three';
import { check } from './xml.js';

const floatFormats = new Map([
  ['32,0,0,0', THREE.RedFormat], ['32,32,0,0', THREE.RGFormat], ['32,32,32,32', THREE.RGBAFormat]
]);

/**
 * @typedef {object} StencilColourSnapshotPlan
 * @property {number} width - Width of the active colour image in pixels.
 * @property {number} height - Height of the active colour image in pixels.
 * @property {number} format - Three.js texture format for the private snapshot.
 * @property {boolean} unsigned - Use integer storage and modulation arithmetic.
 * @property {boolean} webgl1 - Copy the current colour image with copyTexSubImage2D.
 */

/**
 * Plan a WebGL1 RGBA32F copy from the active 2D image or cubemap face. Inspect
 * the attachment because the XML storage resolver can promote a compact colour
 * format to RGBA or select a normalized fallback for this device.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @param {WebGLRenderingContext} gl - Its active WebGL1 context.
 * @returns {StencilColourSnapshotPlan|null} Snapshot or fixed-function modulation.
 * @throws {OgreMaxError} E_UNSUPPORTED for an incompatible active Float32 image.
 * @internal
 */
function webgl1SnapshotPlan(renderer, gl) {
  const target = renderer.getRenderTarget();
  if (!target || renderer.extensions.has('EXT_float_blend') || !renderer.extensions.has('WEBGL_color_buffer_float')
    || !gl.getParameter(gl.FRAMEBUFFER_BINDING)) return null;
  const attachment = pname => gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, pname);
  const attachmentType = attachment(gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE);
  if (attachmentType === gl.NONE) return null;
  const extension = renderer.extensions.get('WEBGL_color_buffer_float');
  if (attachment(extension.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE_EXT) !== gl.FLOAT) return null;
  const bits = [gl.RED_BITS, gl.GREEN_BITS, gl.BLUE_BITS, gl.ALPHA_BITS].map(token => gl.getParameter(token));
  if (!bits.includes(32)) return null;
  const { texture, width, height } = target;
  check(attachmentType === gl.TEXTURE
    && attachment(gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) === renderer.properties.get(texture).__webglTexture
    && bits.every(size => size === 32)
    && gl.getParameter(gl.SAMPLES) === 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
  'WebGL1 stencil colour snapshots require a complete single-sample RGBA32F target texture', 'E_UNSUPPORTED');
  const mip = attachment(gl.FRAMEBUFFER_ATTACHMENT_TEXTURE_LEVEL);
  check(Number.isSafeInteger(mip) && mip >= 0 && mip === renderer.getActiveMipmapLevel()
    && [width, height].every(size => Number.isSafeInteger(size) && size > 0),
  'Invalid active WebGL1 stencil colour image size or mip', 'E_UNSUPPORTED');
  return { width: Math.max(1, Math.floor(width / 2 ** mip)),
    height: Math.max(1, Math.floor(height / 2 ** mip)), format: THREE.RGBAFormat, unsigned: false, webgl1: true };
}

/**
 * Select GPU snapshot modulation for an unsigned colour attachment or for
 * Float32 when the device cannot blend it. Retain the float destination's
 * component layout in the snapshot. The current binding supplies the selected
 * image while the r160 target dimensions and mip determine its size.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @returns {StencilColourSnapshotPlan|null}
 * Snapshot allocation, or null for ordinary fixed-function modulation.
 * @throws {OgreMaxError} E_UNSUPPORTED for an incompatible active attachment.
 * @internal
 */
export function stencilColourSnapshotPlan(renderer) {
  const gl = renderer.getContext();
  if (!renderer.capabilities.isWebGL2) return webgl1SnapshotPlan(renderer, gl);
  if (gl.getParameter(gl.DRAW_BUFFER0) !== gl.COLOR_ATTACHMENT0) return null;
  const component = gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
    gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE);
  const unsigned = component === gl.UNSIGNED_INT;
  const floatWithoutBlend = component === gl.FLOAT && !renderer.extensions.has('EXT_float_blend');
  if (!unsigned && component !== gl.INT && !floatWithoutBlend) return null;
  const bits = ['RED', 'GREEN', 'BLUE', 'ALPHA'].map(channel => gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0, gl[`FRAMEBUFFER_ATTACHMENT_${channel}_SIZE`]));
  if (floatWithoutBlend && !bits.includes(32)) return null;
  const format = unsigned ? THREE.RGBAIntegerFormat : floatFormats.get(bits.join());
  const target = renderer.getRenderTarget(), mip = renderer.getActiveMipmapLevel();
  check((unsigned || floatWithoutBlend) && target && gl.getParameter(gl.SAMPLES) === 0
    && !target.isWebGLMultipleRenderTargets
    && gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) && Number.isSafeInteger(mip) && mip >= 0
    && [target.width, target.height].every(value => Number.isSafeInteger(value) && value > 0),
    'Stencil colour snapshots require a supported single-sample WebGL2 attachment', 'E_UNSUPPORTED');
  if (unsigned) check(bits.slice(0, 3).every(size => Number.isInteger(size) && size >= 0 && size <= 16),
    'Unsigned stencil modulation requires at most sixteen bits per RGB component', 'E_UNSUPPORTED');
  else check(format !== undefined, 'Float32 stencil modulation requires R32F, RG32F or RGBA32F storage', 'E_UNSUPPORTED');
  return { width: Math.max(1, Math.floor(target.width / 2 ** mip)),
    height: Math.max(1, Math.floor(target.height / 2 ** mip)), format, unsigned, webgl1: false };
}

/**
 * Copy the currently bound WebGL1 colour attachment to an independent texture.
 * The Three.js framebuffer-copy API allocates the Float32 image and preserves
 * its signed/HDR values. The source framebuffer stays bound throughout.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the source image bound.
 * @param {StencilColourSnapshotPlan} plan - Active WebGL1 image dimensions.
 * @returns {THREE.FramebufferTexture} Owned RGBA Float32 snapshot.
 * @throws {*} Allocation or GL invocation failure.
 * @see https://registry.khronos.org/webgl/extensions/WEBGL_color_buffer_float/
 * @internal
 */
export function copyWebGL1StencilColour(renderer, { width, height }) {
  const snapshot = new THREE.FramebufferTexture(width, height);
  snapshot.type = THREE.FloatType;
  try {
    renderer.copyFramebufferToTexture(new THREE.Vector2(), snapshot);
  } catch (error) {
    snapshot.dispose();
    throw error;
  }
  return snapshot;
}

/**
 * Snapshot the active WebGL2 colour attachment using a nearest GPU blit.
 * Preserve its depth, stencil and read selector. The private destination is
 * already bound. FRAMEBUFFER updates the draw alias but leaves r160's read
 * cache stale, so force a distinct read transition when switching or restoring.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the private snapshot bound.
 * @param {WebGLFramebuffer} source - Receiving framebuffer.
 * @param {{width:number,height:number}} extent - Bound private destination dimensions.
 * @returns {void}
 * @throws {*} Allocation, framebuffer or GL invocation failure.
 * @internal
 */
export function copyStencilColour(renderer, source, { width, height }) {
  const gl = renderer.getContext(), state = renderer.state;
  const originalRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const destination = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  check(destination && destination !== source, 'Invalid stencil colour snapshot framebuffer', 'E_RUNTIME');
  check(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
    'Stencil colour snapshot framebuffer is incomplete', 'E_UNSUPPORTED');
  let sourceRead;
  const bindRead = framebuffer => {
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
  };
  try {
    bindRead(source);
    sourceRead = gl.getParameter(gl.READ_BUFFER);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height,
      gl.COLOR_BUFFER_BIT, gl.NEAREST);
  } finally {
    if (sourceRead !== undefined) gl.readBuffer(sourceRead);
    bindRead(originalRead);
  }
}

/**
 * Create the private colour snapshot for one stencil light pass. Preserve
 * integer components in RGBA32UI or use the actual float attachment format.
 * @param {StencilColourSnapshotPlan} plan
 * Active destination size and component encoding.
 * @returns {THREE.WebGLRenderTarget} Owned colour-only nearest target.
 * @internal
 */
export function createStencilColourSnapshot({ width, height, format, unsigned }) {
  return new THREE.WebGLRenderTarget(width, height, {
    type: unsigned ? THREE.UnsignedIntType : THREE.FloatType, format, internalFormat: unsigned ? 'RGBA32UI' : null,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false
  });
}
