import { protectTargetResize } from './context-recovery.js';
import * as THREE from 'three';
import { rasterLimits } from './framebuffer-raster.js';
import { check } from './xml.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { withCameraClipping } from './camera-clipping.js';
import { resolveCaptureStorage, prepareCaptureStorage } from './pixel-storage.js';

const shaderViews = new Map([['rgba', 0], ['luminance', 1], ['alpha', 2], ['luminance-alpha', 3], ['uint', 0], ['alpha-a', 4], ['luminance-a', 5]]);

/**
 * Native colour capture and Three.js sampler-view publication for OGRE formats.
 * Pinned GL3+ stores L8/A8 in red and BYTE_LA in red/green, then applies texture
 * swizzles. WebGL2 has no equivalent texture-swizzle API. Independent native
 * captures preserve per-fragment channel precision and destination blend/depth
 * history; a full-screen copy publishes the sampled channel view into ordinary
 * RGBA storage. RGB8 captures retain implicit destination alpha one, normalized
 * short captures retain per-fragment 16-bit precision when available, and packed
 * unsigned integers publish to an integer texture without float normalization.
 * OGRE 1.8 compatibility GL retains the original alpha channel for alpha and
 * luminance-alpha views. Normalized RGB10_A2 blends in the packed attachment
 * before publication to an ordinary floating sampler.
 * Original shaders, materials and deformation still render into the capture.
 * Faces/layers keep independent histories and initialize after resize, including
 * clearEveryFrame=false. Publication uses no fog, clipping, lighting or blending.
 * @internal
 */
export class ColourTextureSlices {
  /**
   * Register the owning container before preparing any private GPU resource.
   * Native slice targets allocate only when first selected for rendering.
   * @param {object} context - Operation allocation ledger.
   * @param {boolean} stencil - Capture needs source stencil-shadow storage.
   * @param {'luminance'|'alpha'|'luminance-alpha'|'rgba'|'uint'|'alpha-a'|'luminance-a'} encoding - Source sampled view.
   * @param {string} storage - Private capture storage selected by the XML format.
   * @param {'native'|'convert'} [policy='convert'] - Device replacement policy.
   * @param {number} [publicationType] - Byte, HalfFloat, Float32 or unsigned integer carrier.
   * @param {string} [backend='gl3plus'] Source renderer for diagnostic metadata.
   * @throws {OgreMaxError} Invalid encoding before allocating resources.
   * @throws {*} Construction failure after attempting partial owned cleanup.
   */
  constructor(context, stencil, encoding, storage, policy = 'convert', publicationType = THREE.UnsignedByteType, backend = 'gl3plus') {
    check(shaderViews.has(encoding), 'Invalid colour slice encoding');
    check(['native', 'convert'].includes(policy), 'Invalid colour conversion policy', 'E_RUNTIME');
    this.backend = backend === 'gl3plus' ? 'ogre-gl3plus' : backend;
    this.stencil = stencil; this.encoding = encoding; this.storage = storage; this.policy = policy; this.publicationType = publicationType;
    this.plans = new WeakMap(); this.replacements = new WeakMap(); this.context = context;
    this.slices = new Map(); this.disposed = false;
    context.allocated.add(this);
    try {
      this.geometry = new THREE.PlaneGeometry(2, 2);
      this.material = new THREE.ShaderMaterial({
        uniforms: { colourSource: { value: null }, colourView: { value: shaderViews.get(encoding) } },
        glslVersion: encoding === 'uint' ? THREE.GLSL3 : null,
        vertexShader: encoding === 'uint'
          ? 'out vec2 colourUV; void main(){colourUV=uv;gl_Position=vec4(position.xy,0.0,1.0);}'
          : 'varying vec2 colourUV; void main(){colourUV=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
        fragmentShader: encoding === 'uint'
          ? 'uniform highp usampler2D colourSource; in vec2 colourUV; layout(location=0) out highp uvec4 colour; void main(){colour=texture(colourSource,colourUV);}'
          : 'uniform highp sampler2D colourSource; uniform int colourView; varying vec2 colourUV; void main(){highp vec4 p=texture2D(colourSource,colourUV);gl_FragColor=colourView==1?vec4(p.rrr,1.0):colourView==2?vec4(0.0,0.0,0.0,p.r):colourView==3?vec4(p.rrr,p.g):colourView==4?vec4(0.0,0.0,0.0,p.a):colourView==5?vec4(p.rrr,p.a):p;}',
        depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false
      });
      this.scene = new THREE.Scene(); this.camera = new THREE.Camera();
      const quad = new THREE.Mesh(this.geometry, this.material); quad.frustumCulled = false; this.scene.add(quad);
    } catch (failure) { try { this.dispose(); } catch { /* Keep the construction failure. */ } throw failure; }
  }

  /**
   * Validate publication storage and native capture requirements before drawing.
   * Legacy RGB byte/packed storage can be allocated in WebGL1. Compact byte
   * and normalized-short captures may select RGBA byte storage in WebGL1.
   * Unsigned integer formats require WebGL2. The private 2D captures
   * obey device 2D limits even when the output is a cube or volume.
   * Facades without capability queries retain their own device responsibility.
   * @param {THREE.WebGLRenderer} renderer - Current native device.
   * @param {THREE.WebGLRenderTarget} output - Named live output target.
   * @param {number} [bufferMaximum] - Preflighted renderbuffer size in pixels.
   * @param {number} [outputType] - Actual device publication type after precision fallback.
   * @returns {void}
   * @throws {OgreMaxError} E_UNSUPPORTED for unavailable storage, E_RANGE for capture size,
   * E_RUNTIME after disposal or if caller changes required publication storage.
   */
  validate(renderer, output, bufferMaximum = rasterLimits(renderer.getContext?.()).buffer, outputType = this.publicationType) {
    check(!this.disposed, 'Colour texture conversion disposed', 'E_RUNTIME');
    if (this.encoding === 'uint') check(renderer.capabilities?.isWebGL2 !== false, 'Unsigned integer colour textures require WebGL2', 'E_UNSUPPORTED');
    check(output.texture.type === this.publicationType && output.texture.format === (this.encoding === 'uint' ? THREE.RGBAIntegerFormat : THREE.RGBAFormat)
      && output.texture.colorSpace === THREE.NoColorSpace && output.texture.internalFormat === (this.encoding === 'uint' ? 'RGBA32UI' : null),
    'Colour publication requires unchanged linear storage', 'E_RUNTIME');
    if (this.encoding === 'uint') check(output.texture.minFilter === THREE.NearestFilter && output.texture.magFilter === THREE.NearestFilter,
      'Unsigned integer textures require nearest filtering', 'E_UNSUPPORTED');
    const fallback = outputType === THREE.UnsignedByteType && this.publicationType !== outputType && /^r(gba)?(16|32)f$/.test(this.storage);
    const capture = fallback ? resolveCaptureStorage(renderer, 'rgba8', this.policy)
      : resolveCaptureStorage(renderer, this.storage, this.policy, this.encoding);
    this.plans.set(renderer, { ...capture, outputType });
    const maximum = renderer.capabilities?.maxTextureSize;
    if (Number.isFinite(maximum)) check(output.width <= maximum && output.height <= maximum, 'Colour capture exceeds device 2D texture size limit', 'E_RANGE');
    if (Number.isFinite(bufferMaximum)) check(output.width <= bufferMaximum && output.height <= bufferMaximum, 'Colour capture exceeds device renderbuffer size limit', 'E_RANGE');
  }

  /**
   * Obtain one fresh/resized or history-retaining capture. Bridged storage starts with a valid
   * owned RGBA/integer allocation and prepares its actual native channels after
   * renderer binding. Nearest capture sampling gives one-to-one publication;
   * named outputs retain permitted caller filtering for later material sampling.
   * @param {THREE.WebGLRenderTarget} output - Live named dimensions.
   * @param {number} index - Output cube face/volume layer, or zero for 1D/2D.
   * @returns {{target:THREE.WebGLRenderTarget,fresh:boolean}} Owned capture state.
   * @throws {OgreMaxError} E_RUNTIME after disposal.
   */
  capture(output, index) {
    check(!this.disposed, 'Colour texture conversion disposed', 'E_RUNTIME');
    let state = this.slices.get(index);
    if (!state) {
      const target = new THREE.WebGLRenderTarget(output.width, output.height, {
        format: this.encoding === 'uint' ? THREE.RGBAIntegerFormat : THREE.RGBAFormat,
        type: this.encoding === 'uint' ? THREE.UnsignedIntType : THREE.UnsignedByteType,
        internalFormat: this.encoding === 'uint' ? 'RGBA32UI' : null,
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        stencilBuffer: this.stencil, generateMipmaps: false
      });
      protectTargetResize(this.context, target);
      state = { target, fresh: true }; this.slices.set(index, state);
    } else if (state.target.width !== output.width || state.target.height !== output.height) {
      state.fresh = true; state.target.setSize(output.width, output.height);
    }
    return state;
  }

  /**
   * Prepare a selected capture after its Three.js framebuffer is bound, but
   * before clear/draw. Resized/context-recreated texture identities allocate
   * again. The output records the actual sampled-view/storage decision; this
   * metadata never controls executable behavior. One replacement diagnostic per
   * renderer/decision avoids flooding repeated frames and cube faces.
   * @param {THREE.WebGLRenderer} renderer - Current native renderer or facade.
   * @param {object} state - Owned selected capture state.
   * @param {THREE.WebGLRenderTarget} output - Named public target.
   * @returns {void}
   * @throws {OgreMaxError} Invalid/unavailable native capture storage.
   */
  prepare(renderer, state, output) {
    check(!this.disposed, 'Colour texture conversion disposed', 'E_RUNTIME');
    if (renderer.isWebGLRenderer) {
      const texture = renderer.properties?.get?.(state.target.texture)?.__webglTexture;
      check(texture, 'Colour capture requires initialized renderer storage', 'E_RUNTIME');
      state.deviceTextures ??= new WeakMap();
      if (state.deviceTextures.get(renderer) !== texture) { state.deviceTextures.set(renderer, texture); state.fresh = true; }
    }
    const plan = this.plans.get(renderer);
    check(plan, 'Colour capture device preflight missing', 'E_RUNTIME');
    prepareCaptureStorage(renderer, state, plan);
    this.material.uniforms.colourView.value = shaderViews.get(plan.view);
    output.texture.userData.ogreColourEncoding = { backend: this.backend, view: plan.view,
      storage: this.encoding === 'uint' ? 'rgba32ui' : plan.outputType === THREE.FloatType ? 'rgba32f' : plan.outputType === THREE.HalfFloatType ? 'rgba16f' : 'rgba8',
      capture: plan.internal, replacement: plan.replacement };
    if (plan.replacement && this.replacements.get(renderer) !== plan.replacement) {
      this.replacements.set(renderer, plan.replacement);
      this.context.diagnostics?.push({ code: 'E_FORMAT_CONVERSION', path: '/scene/renderTextures/renderTexture',
        message: `${this.storage} uses device alternative ${plan.replacement}` });
    }
  }

  /**
   * Retire removed volume slices before drawing; retained histories survive.
   * Every removed target is attempted once even when disposal throws/re-enters.
   * @param {number} count - Current live output slice count.
   * @returns {void}
   * @throws {*} First cleanup failure after all removed targets are attempted.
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
   * Bind an output slice and publish the native GL3+ sampled channel view.
   * Native fixed-function and clipping-camera state restore after publication;
   * the surrounding RTT scope restores output/raster/source-scene state.
   * The sampler reference is cleared even if drawing or restoration fails.
   * @param {THREE.WebGLRenderer} renderer - Current native renderer.
   * @param {THREE.Texture} texture - Finished native byte/short/integer capture.
   * @param {Function} bindOutput - Bind the chosen device storage for the slice.
   * @returns {void}
   * @throws {*} First renderer/restoration error, including thrown undefined.
   */
  publish(renderer, texture, bindOutput) {
    check(!this.disposed, 'Colour texture conversion disposed', 'E_RUNTIME');
    const restore = renderer.isWebGLRenderer ? captureStencilFramebuffer(renderer) : undefined;
    let failed = false, failure;
    this.material.uniforms.colourSource.value = texture;
    try {
      bindOutput();
      withCameraClipping(renderer, () => renderer.render(this.scene, this.camera));
    } catch (error) { failed = true; failure = error; }
    this.material.uniforms.colourSource.value = null;
    try { restore?.(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    if (failed) throw failure;
  }

  /**
   * Release private captures, copy geometry and material once, attempting every
   * resource through throwing or re-entrant observers. Named outputs, source
   * scenes and borrowed resources are not owned by this container.
   * @returns {void}
   * @throws {*} First cleanup failure after all remaining resources are attempted.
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
