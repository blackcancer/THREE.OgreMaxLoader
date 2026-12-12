import { protectTargetResize } from './context-recovery.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { withCameraClipping } from './camera-clipping.js';

/**
 * Allocate the sampleable source attachment for PF_DEPTH. Ogre aliases it
 * to DEPTH16. XML stencil rendering shares the attachment with stencil,
 * which uses the native packed depth24/stencil8 format.
 * @param {number} width - Positive attachment width.
 * @param {number} height - Positive attachment height.
 * @param {boolean} stencil - Whether this output needs a shared stencil buffer.
 * @returns {THREE.DepthTexture} Independent native depth texture.
 * @internal
 */
export function createRenderDepthTexture(width, height, stencil) {
  const texture = new THREE.DepthTexture(width, height, stencil ? THREE.UnsignedInt248Type : THREE.UnsignedShortType);
  if (stencil) texture.format = THREE.DepthStencilFormat;
  return texture;
}

/**
 * Verify a newly attached native PF_DEPTH texture before rendering. Unsized
 * WebGL1 depth may exceed the requested precision. WebGL2 uses sized depth16
 * or depth24/stencil8. The caller retains the allocation identity only after
 * this check succeeds, allowing a corrected bind to retry the same target.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the depth target bound.
 * @param {boolean} stencil - Whether stencil shares the depth attachment.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for an incomplete or mismatched buffer.
 * @internal
 */
export function checkDepthStorage(renderer, stencil) {
  const gl = renderer.getContext();
  check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
    'Depth capture framebuffer is incomplete', 'E_UNSUPPORTED');
  const depth = gl.getParameter(gl.DEPTH_BITS), required = stencil ? 24 : 16;
  check((renderer.capabilities.isWebGL2 ? depth === required : depth >= required) &&
    (!stencil || gl.getParameter(gl.STENCIL_BITS) === 8),
    'PF_DEPTH attachment precision does not match the scene', 'E_UNSUPPORTED');
}

/**
 * Native depth capture plus scalar publication for XML cube/volume PF_DEPTH.
 * r160 cannot attach a cube depth texture and WebGL does not provide depth-format
 * volume storage. Each face/layer therefore retains an independent native 2D
 * depth attachment and publishes its sampled value as (depth,0,0,1) into the
 * chosen RGBA storage. This is ordinary samplerCube/sampler3D data, not hardware
 * comparison-sampler storage. Original materials/shaders/deformation decide
 * depth exactly as in an ordinary native render; no override depth material is
 * substituted. Private targets also retain depth when clearEveryFrame=false.
 * @internal
 */
export class DepthTextureSlices {
  /**
   * Create CPU-side publication resources and register their owning disposable
   * container before any render. Slice targets allocate lazily on first update.
   * @param {object} context - Operation allocation ledger.
   * @param {boolean} stencil - XML shadow policy needs packed depth/stencil.
   * @throws {*} Allocation failure after attempting all partial cleanup.
   */
  constructor(context, stencil) {
    this.context = context;
    this.stencil = stencil; this.slices = new Map(); this.disposed = false;
    context.allocated.add(this);
    try {
      this.geometry = new THREE.PlaneGeometry(2, 2);
      this.material = new THREE.ShaderMaterial({
        uniforms: { depthSource: { value: null } },
        vertexShader: 'varying vec2 depthUV; void main(){depthUV=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
        fragmentShader: `
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthSource;
#else
uniform mediump sampler2D depthSource;
#endif
varying vec2 depthUV;
void main() { gl_FragColor = vec4(texture2D(depthSource, depthUV).r, 0.0, 0.0, 1.0); }
`,
        depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false
      });
      this.scene = new THREE.Scene(); this.camera = new THREE.Camera();
      this.quad = new THREE.Mesh(this.geometry, this.material); this.quad.frustumCulled = false; this.scene.add(this.quad);
    } catch (failure) { try { this.dispose(); } catch { /* Allocation failure stays primary. */ } throw failure; }
  }

  /**
   * Check the sampler contract and private two-dimensional capture limits
   * before modifying the source or output. The outer RTT preflight selects
   * publication storage and validates the device depth-texture capability.
   * @param {THREE.WebGLRenderer} renderer - Current native device.
   * @param {THREE.WebGLRenderTarget} output - Live cube/volume storage.
   * @returns {void}
   * @throws {OgreMaxError} E_RUNTIME for invalid publication, E_RANGE for size.
   */
  validate(renderer, output) {
    check(!this.disposed, 'Depth texture conversion disposed', 'E_RUNTIME');
    check(output.texture.type === THREE.FloatType && output.texture.format === THREE.RGBAFormat
      && output.texture.colorSpace === THREE.NoColorSpace, 'Depth publication requires unchanged Float32 RGBA declaration', 'E_RUNTIME');
    const maximum = renderer.capabilities?.maxTextureSize;
    if (Number.isFinite(maximum)) check(output.width <= maximum && output.height <= maximum, 'Depth capture exceeds device 2D texture size limit', 'E_RANGE');
  }

  /**
   * Return one private native capture target, preserving its independent history.
   * Resizing discards that slice's prior depth and initializes it on the next
   * draw, even when normal frame clearing is disabled. Caller output textures
   * retain their identity. No source graph or borrowed resource is disposed.
   * @param {THREE.WebGLRenderTarget} output - Live output dimensions.
   * @param {number} index - Cube face or volume layer identity.
   * @returns {{target:THREE.WebGLRenderTarget, fresh:boolean}} Owned capture state.
   * @throws {OgreMaxError} E_RUNTIME after disposal.
   */
  capture(output, index) {
    check(!this.disposed, 'Depth texture conversion disposed', 'E_RUNTIME');
    let state = this.slices.get(index);
    if (!state) {
      const depth = createRenderDepthTexture(output.width, output.height, this.stencil);
      const target = new THREE.WebGLRenderTarget(output.width, output.height, { depthTexture: depth, stencilBuffer: this.stencil, generateMipmaps: false });
      protectTargetResize(this.context, target);
      state = { target, fresh: true }; this.slices.set(index, state);
    } else if (state.target.width !== output.width || state.target.height !== output.height) {
      state.fresh = true; state.target.setSize(output.width, output.height);
    }
    return state;
  }

  /**
   * Mark the capture fresh when a renderer creates its native attachments.
   * Each renderer owns one history for the same Three.js target. Returning
   * to a previous renderer preserves its history, while native reallocation
   * after resize or context restoration requires a fresh depth clear.
   * @param {THREE.WebGLRenderer} renderer - Destination with the capture bound.
   * @param {object} state - Owned per-slice target state.
   * @returns {void}
   * @throws {OgreMaxError} If the pinned renderer did not initialize depth storage.
   * @internal
   */
  prepare(renderer, state) {
    if (!renderer.isWebGLRenderer) return;
    const depth = renderer.properties?.get?.(state.target.depthTexture)?.__webglTexture;
    check(depth, 'Depth capture requires initialized renderer storage', 'E_RUNTIME');
    state.deviceTextures ??= new WeakMap();
    if (state.deviceTextures.get(renderer) !== depth) {
      checkDepthStorage(renderer, this.stencil);
      state.deviceTextures.set(renderer, depth);
      state.fresh = true;
    }
  }

  /**
   * Release removed volume layers after a live depth shrink, attempting every
   * removed slice even when a disposer throws. Valid retained layers keep their
   * history; later growth creates fresh initialized slices rather than reviving
   * old depth. Called inside the surrounding RTT restoration transaction.
   * @param {number} count - Current output face/layer count.
   * @returns {void}
   * @throws {*} First removed-slice cleanup failure after attempting all removals.
   */
  trim(count) {
    let failed = false, failure;
    for (const [index, state] of this.slices) {
      if (index < count) continue;
      this.slices.delete(index);
      try { state.target.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  }

  /**
   * Publish sampled raw window depth into one output face/layer. Full-screen
   * geometry ignores source lighting, fog, clipping and tone/colour transfer.
   * The surrounding RTT transaction restores renderer/framebuffer state.
   * Native fixed-function state and clipping-camera caches restore after this
   * copy as well; the initial draw error stays primary if restoration fails.
   * @param {THREE.WebGLRenderer} renderer - Current native renderer.
   * @param {THREE.DepthTexture} texture - Completed native depth capture.
   * @param {Function} bindOutput - Bind the named output slice on this device.
   * @returns {void}
   * @throws {*} Renderer failure, with source sampler reference cleared.
   */
  publish(renderer, texture, bindOutput) {
    check(!this.disposed, 'Depth texture conversion disposed', 'E_RUNTIME');
    const restore = renderer.isWebGLRenderer ? captureStencilFramebuffer(renderer) : undefined;
    let failed = false, failure;
    this.material.uniforms.depthSource.value = texture;
    try {
      bindOutput();
      withCameraClipping(renderer, () => renderer.render(this.scene, this.camera));
    } catch (error) { failed = true; failure = error; }
    this.material.uniforms.depthSource.value = null;
    try { restore?.(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    if (failed) throw failure;
  }

  /**
   * Attempt all private target/geometry/material releases once. Mark/remove
   * before callbacks so disposal re-entry or exceptions cannot repeat attempts.
   * @returns {void}
   * @throws {*} First cleanup failure after all remaining releases are attempted.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const resources = [...Array.from(this.slices.values(), state => state.target), this.geometry, this.material];
    this.slices.clear();
    let failed = false, failure;
    for (const resource of resources) {
      if (!resource) continue;
      try { resource.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  }
}
