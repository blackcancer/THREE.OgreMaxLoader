import * as THREE from 'three';
import { check } from './xml.js';
import { captureFramebufferRaster, restoreFramebufferRaster } from './framebuffer-raster.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';

const mappings = new Map([
  [THREE.NoToneMapping, null], [THREE.LinearToneMapping, 'LinearToneMapping'],
  [THREE.ReinhardToneMapping, 'ReinhardToneMapping'], [THREE.CineonToneMapping, 'OptimizedCineonToneMapping'],
  [THREE.ACESFilmicToneMapping, 'ACESFilmicToneMapping'], [THREE.AgXToneMapping, 'AgXToneMapping']
]);

/**
 * Validate float colour rendering/blending before creating owned resources.
 * Half float uses nearest sampling, avoiding optional linear-filter support.
 * Full float also needs EXT_float_blend; framebuffer completeness is checked
 * after native allocation because extension availability alone is not proof.
 * @param {THREE.WebGLRenderer} renderer - Native r160 context owner.
 * @param {number} type - HalfFloatType or FloatType.
 * @returns {void}
 * @throws {OgreMaxError} Missing context capabilities or unsupported type.
 * @internal
 */
function floatingSupport(renderer, type) {
  check([THREE.HalfFloatType, THREE.FloatType].includes(type), 'Invalid accumulation texture type');
  const gl = renderer.getContext();
  check(!gl.isContextLost(), 'Accumulation context is lost', 'E_RUNTIME');
  const extension = name => Boolean(renderer.extensions.get(name));
  if (renderer.capabilities.isWebGL2) {
    check(extension('EXT_color_buffer_float'), 'Floating accumulation needs EXT_color_buffer_float', 'E_UNSUPPORTED');
  } else {
    check(type === THREE.HalfFloatType
      ? extension('OES_texture_half_float') && extension('EXT_color_buffer_half_float')
      : extension('OES_texture_float') && extension('WEBGL_color_buffer_float'),
    'Floating accumulation is unavailable in this WebGL1 context', 'E_UNSUPPORTED');
  }
  check(type !== THREE.FloatType || extension('EXT_float_blend'), 'Full-float accumulation needs EXT_float_blend', 'E_UNSUPPORTED');
}

/**
 * Allocate a colour-only full-screen output material using native r160 chunks.
 * Sampling uses physical destination coordinates rather than viewport-relative
 * UVs, retaining offset viewports/scissors in a same-size accumulation texture.
 * Apply one frame-wide tone/transfer conversion only for display output; ordinary
 * linear RTTs copy radiance. Alpha is copied unchanged, as in native OutputPass.
 * @param {THREE.Texture} texture - Owned accumulation texture, borrowed by shader.
 * @param {THREE.Vector2} size - Physical attachment dimensions.
 * @param {object} output - Validated display/tone/colour/exposure snapshot.
 * @returns {THREE.RawShaderMaterial} Owned no-blend, no-depth output variant.
 * @internal
 */
function outputMaterial(texture, size, output) {
  const tone = output.display ? mappings.get(output.tone) : null;
  const transfer = output.display && output.colour === THREE.SRGBColorSpace;
  return new THREE.RawShaderMaterial({
    name: 'OgreStencilAccumulationOutput',
    uniforms: { accumulation: { value: texture }, attachmentSize: { value: size },
      toneMappingExposure: { value: output.exposure } },
    vertexShader: 'precision highp float; attribute vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float;
      uniform sampler2D accumulation;
      uniform vec2 attachmentSize;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      void main(){
        gl_FragColor = texture2D(accumulation, gl_FragCoord.xy / attachmentSize);
        ${tone ? `gl_FragColor.rgb = ${tone}(gl_FragColor.rgb);` : ''}
        ${transfer ? 'gl_FragColor = sRGBTransferOETF(gl_FragColor);' : ''}
      }`,
    depthTest: false, depthWrite: false, stencilWrite: false, fog: false,
    toneMapped: false, blending: THREE.NoBlending
  });
}

/**
 * Render one complete linear HDR stencil frame and copy its colour to the
 * previously bound output. This is accumulation/compositing infrastructure, not
 * an additive queue controller or automatic XML shadow-technique installation.
 * A synchronous draw(renderer, target) must render the complete frame, including
 * transparents, into the borrowed temporary target and leave it bound. It must
 * not dispose/resize/reparent owned resources, replace renderer methods or alter
 * framebuffer ownership. Nested independent operations may restore their target
 * normally. Async callbacks reject, but delayed application mutations cannot be
 * rolled back. Arbitrary application graph/callback changes remain its contract.
 *
 * The temporary single-sample floating RGBA/depth/stencil attachment matches the
 * active output's physical size/mip. Original raster coordinates are retained;
 * no viewport scaling or source multisample policy is inferred. Attachment and
 * extension checks precede callback draws or destination-colour effects. Native
 * shadows are disabled during the scope; autoClear is false so individual phase
 * draws cannot erase previous contributions. The owned target starts fully clear
 * with the original renderer clear colour/alpha, depth one and stencil zero.
 *
 * Canvas output receives one frame-wide native tone map and sRGB/linear transfer
 * using entry settings. Ordinary linear RTT output retains HDR radiance without
 * display conversion. Custom tone mapping, XR, MRT and nonlinear RTT targets
 * reject. This is a global postprocess policy: per-material toneMapped=false
 * exclusions cannot be recovered from already accumulated radiance. Alpha copies
 * unchanged; no additional premultiplication is inferred. Display gamut is sRGB.
 * Destination depth/stencil are NOT copied by default. Optional copyDepth copies
 * depth only into a single-sample WebGL2 DEPTH24_STENCIL8 target, for depth RTT
 * consumers; stencil stays unchanged. All depth-dependent phases must still
 * complete inside the callback. Other depth formats/default framebuffer reject.
 *
 * Logical and actual raster state, output/shadow/clear/frame settings and fixed
 * function state restore; every owned resource releases even after errors.
 * Native program/texture/VAO bindings follow ordinary renderer.render semantics.
 * Context loss can prevent actual GPU restoration. Destination colour changes
 * after output drawing are not rolled back. Callback return values are borrowed.
 * @param {THREE.WebGLRenderer} renderer - r160 renderer with active output.
 * @param {function(THREE.WebGLRenderer,THREE.WebGLRenderTarget):*} draw - Sync full-frame producer.
 * @param {object} [options={}] - type (default HalfFloatType, optional FloatType),
 * copyDepth (default false; explicit compatible WebGL2 target only).
 * @returns {{value:*,width:number,height:number}} Borrowed callback result and size.
 * @throws {OgreMaxError} Invalid settings, context, framebuffer or callback policy.
 * @throws {*} First allocation/draw/cleanup failure after all cleanup attempts.
 * @see https://threejs.org/manual/pages/color-management.html
 */
export function renderOgreStencilAccumulation(renderer, draw, options = {}) {
  check(renderer?.isWebGLRenderer && typeof draw === 'function', 'Accumulation needs a WebGLRenderer and draw callback');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['type', 'copyDepth'].includes(key)), 'Invalid accumulation options');
  const copyDepth = options.copyDepth ?? false;
  check(typeof copyDepth === 'boolean', 'Invalid accumulation depth-copy policy');
  check(!renderer.xr.enabled, 'XR accumulation needs a separate frame contract', 'E_UNSUPPORTED');
  const type = options.type ?? THREE.HalfFloatType;
  floatingSupport(renderer, type);
  const destination = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  check(Number.isSafeInteger(mip) && mip >= 0 && mip <= 30, 'Invalid accumulation output mip', 'E_RANGE');
  check(!destination || !destination.isXRRenderTarget && destination.texture?.isTexture
    && !destination.isWebGLMultipleRenderTargets && destination.texture.format === THREE.RGBAFormat
    && [THREE.NoColorSpace, THREE.LinearSRGBColorSpace].includes(destination.texture.colorSpace),
  'Accumulation output must be canvas or a single linear RGBA target', 'E_UNSUPPORTED');
  const output = { display: destination === null, tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure, colour: renderer.outputColorSpace };
  check(!output.display || mappings.has(output.tone)
    && [THREE.SRGBColorSpace, THREE.LinearSRGBColorSpace].includes(output.colour),
  'Unsupported accumulation display tone/colour conversion', 'E_UNSUPPORTED');
  check(Number.isFinite(output.exposure) && Number.isFinite(Math.fround(output.exposure)) && output.exposure >= 0,
    'Invalid accumulation exposure', 'E_RANGE');
  const gl = renderer.getContext(), factor = 2 ** mip;
  check(!copyDepth || renderer.capabilities.isWebGL2 && destination?.depthBuffer && destination.stencilBuffer
    && destination.samples === 0 && (!destination.depthTexture || destination.depthTexture.format === THREE.DepthStencilFormat
      && destination.depthTexture.type === THREE.UnsignedInt248Type)
    && gl.getParameter(gl.SAMPLE_BUFFERS) === 0 && gl.getParameter(gl.DEPTH_BITS) === 24
    && gl.getParameter(gl.STENCIL_BITS) === 8,
  'Depth copy requires a single-sample WebGL2 DEPTH24_STENCIL8 output target', 'E_UNSUPPORTED');
  check(!destination || [destination.width, destination.height].every(value => Number.isSafeInteger(value) && value > 0),
    'Invalid accumulation output dimensions', 'E_RANGE');
  const width = destination ? Math.max(1, Math.floor(destination.width / factor)) : gl.drawingBufferWidth;
  const height = destination ? Math.max(1, Math.floor(destination.height / factor)) : gl.drawingBufferHeight;
  const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  check([width, height].every(value => Number.isSafeInteger(value) && value > 0 && value <= limit),
    'Invalid or oversized accumulation attachment', 'E_RANGE');
  const raster = captureFramebufferRaster(renderer), restoreFixed = captureStencilFramebuffer(renderer);
  const saved = { viewport: renderer.getViewport(new THREE.Vector4()), scissor: renderer.getScissor(new THREE.Vector4()),
    test: renderer.getScissorTest(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
    auto: renderer.autoClear, autoColour: renderer.autoClearColor, autoDepth: renderer.autoClearDepth,
    autoStencil: renderer.autoClearStencil, info: renderer.info.autoReset, sort: renderer.sortObjects,
    shadow: renderer.shadowMap.enabled, shadowAuto: renderer.shadowMap.autoUpdate, shadowNeeds: renderer.shadowMap.needsUpdate };
  const owned = [];
  let failed = false, failure, value;
  try {
    const target = new THREE.WebGLRenderTarget(width, height, { type, format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
      colorSpace: THREE.NoColorSpace, depthBuffer: true, stencilBuffer: true, samples: 0 });
    owned.push(() => target.dispose());
    const geometry = new THREE.BufferGeometry(); owned.push(() => geometry.dispose());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const material = outputMaterial(target.texture, new THREE.Vector2(width, height), output); owned.push(() => material.dispose());
    const scene = new THREE.Scene(), camera = new THREE.Camera(), mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; scene.add(mesh);
    renderer.setRenderTarget(target);
    check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getParameter(gl.STENCIL_BITS) >= 8
      && gl.getParameter(gl.DEPTH_BITS) > 0, 'Incomplete floating depth/stencil accumulation attachment', 'E_UNSUPPORTED');
    renderer.autoClear = false; renderer.info.autoReset = false; renderer.shadowMap.enabled = false;
    if (saved.info) renderer.info.reset();
    renderer.state.buffers.color.reset(); renderer.state.buffers.depth.reset(); renderer.state.buffers.stencil.reset();
    renderer.state.buffers.color.setMask(true); renderer.state.buffers.depth.setMask(true);
    renderer.state.buffers.depth.setClear(1); renderer.state.buffers.stencil.setMask(0xff); renderer.state.buffers.stencil.setClear(0);
    renderer.setClearColor(saved.colour, saved.alpha); renderer.state.setScissorTest(false);
    renderer.clear(true, true, true);
    target.viewport.copy(raster.viewport); target.scissor.copy(raster.scissor); target.scissorTest = raster.test;
    restoreFramebufferRaster(renderer, target, 0, 0, raster);
    value = draw(renderer, target);
    if (value && typeof value.then === 'function') {
      Promise.resolve(value).catch(() => {});
      check(false, 'Accumulation draw callback must be synchronous', 'E_RUNTIME');
    }
    check(renderer.getRenderTarget() === target && renderer.getActiveMipmapLevel() === 0
      && renderer.getActiveCubeFace() === 0 && target.width === width && target.height === height,
    'Accumulation callback changed output ownership or dimensions', 'E_RUNTIME');
    const sourceFramebuffer = copyDepth ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
    check(!copyDepth || sourceFramebuffer && gl.getParameter(gl.DEPTH_BITS) === 24 && gl.getParameter(gl.STENCIL_BITS) === 8,
      'Depth copy requires a matching source depth/stencil format', 'E_UNSUPPORTED');
    restoreFramebufferRaster(renderer, destination, face, mip, raster);
    renderer.autoClear = false; renderer.shadowMap.enabled = false;
    renderer.state.setCullFace(THREE.CullFaceBack);
    renderer.render(scene, camera);
    if (copyDepth) {
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      // FRAMEBUFFER binds in r160 leave its separate READ cache stale; force
      // a distinct READ transition after nested complete-frame operations.
      renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, sourceFramebuffer);
      try {
        const x0 = Math.max(0, raster.viewport.x), y0 = Math.max(0, raster.viewport.y);
        const x1 = Math.min(width, raster.viewport.x + raster.viewport.z), y1 = Math.min(height, raster.viewport.y + raster.viewport.w);
        if (x1 > x0 && y1 > y0) gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      } finally { renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead); }
    }
  } catch (error) { failed = true; failure = error; }
  const cleanup = action => { try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
  cleanup(() => { renderer.toneMapping = output.tone; renderer.toneMappingExposure = output.exposure; renderer.outputColorSpace = output.colour;
    renderer.autoClear = saved.auto; renderer.autoClearColor = saved.autoColour; renderer.autoClearDepth = saved.autoDepth;
    renderer.autoClearStencil = saved.autoStencil; renderer.info.autoReset = saved.info; renderer.sortObjects = saved.sort;
    renderer.shadowMap.enabled = saved.shadow; renderer.shadowMap.autoUpdate = saved.shadowAuto; renderer.shadowMap.needsUpdate = saved.shadowNeeds; });
  cleanup(() => renderer.setViewport(saved.viewport)); cleanup(() => renderer.setScissor(saved.scissor));
  cleanup(() => renderer.setScissorTest(saved.test));
  cleanup(() => restoreFramebufferRaster(renderer, destination, face, mip, raster));
  cleanup(() => renderer.setClearColor(saved.colour, saved.alpha)); cleanup(restoreFixed);
  for (const release of owned.reverse()) cleanup(release);
  if (failed) throw failure;
  return { value, width, height };
}
