import * as THREE from 'three';
import { check } from './xml.js';
import { withTypedOutput } from './integer-render-output.js';

/**
 * Check whether the named sampler can both render and use the selected filters.
 * The WebGL1 float and half-float extensions require complementary texture
 * support. WebGL2 core includes linear sampling only for the half-float types.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the device.
 * @param {THREE.Texture} texture - Named output and its sampling configuration.
 * @param {number} [type=texture.type] - Candidate Three.js component type.
 * @returns {boolean} Whether the declared floating precision is usable.
 * @internal
 */
function supportsFloatPublication(renderer, texture, type = texture.type) {
  const extensions = renderer.extensions;
  if (!extensions?.has) return true;
  const webgl1 = renderer.capabilities?.isWebGL2 === false;
  const half = type === THREE.HalfFloatType;
  const colour = webgl1
    ? extensions.has(half ? 'OES_texture_half_float' : 'OES_texture_float')
      && extensions.has(half ? 'EXT_color_buffer_half_float' : 'WEBGL_color_buffer_float')
    : extensions.has('EXT_color_buffer_float') || (half && extensions.has('EXT_color_buffer_half_float'));
  if (!colour) return false;
  const linear = texture.magFilter === THREE.LinearFilter || [THREE.LinearFilter, THREE.LinearMipmapNearestFilter,
    THREE.NearestMipmapLinearFilter, THREE.LinearMipmapLinearFilter].includes(texture.minFilter);
  return !linear || (half && !webgl1)
    || extensions.has(half ? 'OES_texture_half_float_linear' : 'OES_texture_float_linear');
}

/**
 * Select the device-local named output storage. Compact R/RG floats go to RGBA
 * at the same precision on WebGL1 when it offers a usable float framebuffer.
 * If the requested precision has no renderable and filterable texture, byte
 * RGBA is the terminal OGRE alternative. Normalized-short captures retain
 * their own attachment selection independently of the publication type.
 * Captured window depth can publish through Float32, HalfFloat or byte RGBA
 * while retaining the same red-channel sampler contract.
 * @param {THREE.WebGLRenderer} renderer - Current device.
 * @param {object} entry - XML target description and its live native texture.
 * @returns {{type:number,format:number,replacement:(string|undefined)}}
 * The selected WebGL allocation represented using Three.js constants.
 * @throws {OgreMaxError} E_UNSUPPORTED for an unavailable native-only target.
 * @internal
 */
export function resolveRenderTextureStorage(renderer, entry) {
  const { type, format } = entry.target.texture;
  const plan = { type, format, replacement: entry.storageFallback };
  if (type !== THREE.FloatType && type !== THREE.HalfFloatType) return plan;
  if (entry.convertedDepth) {
    const texture = entry.target.texture;
    const precision = renderer.capabilities?.getMaxPrecision?.('highp') ?? 'highp';
    if (precision === 'highp' && supportsFloatPublication(renderer, texture)) return plan;
    if (supportsFloatPublication(renderer, texture, THREE.HalfFloatType)) {
      return alternateStorage(entry, THREE.HalfFloatType, 'FLOAT16_RGBA');
    }
    return alternateStorage(entry, THREE.UnsignedByteType, 'BYTE_RGBA');
  }
  if (!supportsFloatPublication(renderer, entry.target.texture)) {
    check(entry.formatPolicy === 'convert' && !entry.isDepth,
      `${entry.sourceFormat} requires a floating renderable texture and its configured filters`, 'E_UNSUPPORTED');
    return alternateStorage(entry, THREE.UnsignedByteType, 'BYTE_RGBA');
  }
  if (renderer.capabilities?.isWebGL2 === false && format !== THREE.RGBAFormat) {
    check(entry.formatPolicy === 'convert', 'Red/RG floating render textures require WebGL2 in native mode', 'E_UNSUPPORTED');
    return alternateStorage(entry, type, type === THREE.HalfFloatType ? 'FLOAT16_RGBA' : 'FLOAT32_RGBA');
  }
  return plan;
}

/**
 * Validate that a device alternative can own the base colour allocation.
 * @param {object} entry - XML target description and its live native texture.
 * @param {number} type - Alternative Three.js component type.
 * @param {string} replacement - Canonical OGRE name for the alternative.
 * @returns {{type:number,format:number,replacement:string}} RGBA device plan.
 * @throws {OgreMaxError} E_UNSUPPORTED for conflicting caller storage settings.
 * @internal
 */
function alternateStorage(entry, type, replacement) {
  const { target } = entry;
  check(target.texture.internalFormat === null && target.samples === 0 && !target.texture.mipmaps.length,
    'Render texture conversion requires automatic internal format, base-level storage and no multisampling', 'E_UNSUPPORTED');
  return { type, format: THREE.RGBAFormat, replacement };
}

/**
 * Verify the selected storage on each new native colour allocation.
 * WebGL1 only exposes component sizes on the bound draw framebuffer.
 * WebGL2 also exposes normalized, integer and floating component classes.
 * A cube or volume shares a single sized allocation across all faces/layers.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl - Active draw context.
 * @param {object} entry - Declared XML colour target.
 * @param {object} plan - Device storage for this renderer.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED when precision or channel type differs.
 * @internal
 */
function checkColourStorage(gl, entry, plan) {
  const { type, format } = plan;
  const webgl2 = gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE !== undefined;
  const width = type === THREE.HalfFloatType ? 16 : type === THREE.UnsignedByteType ? 8 : 32;
  const channels = format === THREE.RedFormat ? 1 : format === THREE.RGFormat ? 2 : 4;
  const bits = type === THREE.UnsignedShort4444Type ? [4, 4, 4, 4]
    : type === THREE.UnsignedShort5551Type ? [5, 5, 5, 1]
      : Array.from({ length: 4 }, (_, index) => index < channels ? width : 0);
  const parameter = name => gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl[name]);
  const sizes = ['RED', 'GREEN', 'BLUE', 'ALPHA'].map(channel => webgl2
    ? parameter('FRAMEBUFFER_ATTACHMENT_' + channel + '_SIZE') : gl.getParameter(gl[channel + '_BITS']));
  const component = type === THREE.UnsignedIntType ? gl.UNSIGNED_INT
    : type === THREE.FloatType || type === THREE.HalfFloatType ? gl.FLOAT : gl.UNSIGNED_NORMALIZED;
  check(bits.every((expected, index) => expected === sizes[index]) &&
    (!webgl2 || parameter('FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE') === component),
    entry.sourceFormat + ' requires the selected RGBA channel sizes ' + bits.join('/'), 'E_UNSUPPORTED');
}

/**
 * Bind one named render target with its preflighted storage on this renderer.
 * Three.js r160 associates native textures with the texture object per renderer
 * and reads format/type when allocating. Expose the planned values during the
 * synchronous bind and restore the declaration so other devices can use it.
 * Resize/disposal creates a new native texture, which is tracked automatically.
 * An already allocated texture is redefined on this device when the plan changes.
 * @param {THREE.WebGLRenderer} renderer - Active framebuffer owner.
 * @param {object} entry - Named target and device allocation state.
 * @param {number} face - Cube face or volume layer, or zero for a 2D target.
 * @returns {Set<number>|undefined} Cleared slices when initialization is needed.
 * @throws {OgreMaxError} E_UNSUPPORTED for an incomplete framebuffer or
 * manually configured storage that conflicts with a device substitution.
 * @internal
 */
export function bindRenderTexture(renderer, entry, face) {
  const { target } = entry;
  if (!renderer.isWebGLRenderer || !entry.devicePlans) {
    renderer.setRenderTarget(target, face);
    return undefined;
  }
  const plan = entry.devicePlans.get(renderer);
  check(plan, 'Render texture device preflight missing', 'E_RUNTIME');
  const texture = target.texture;
  const properties = renderer.properties.get(texture);
  const existing = properties.__webglTexture;
  const saved = entry.deviceAllocations.get(renderer);
  const declared = { type: texture.type, format: texture.format };
  const current = saved && saved.native === existing ? saved : declared;
  const changed = current.type !== plan.type || current.format !== plan.format;
  if (changed) check(target.samples === 0 && !texture.mipmaps.length && texture.internalFormat === null,
    'Render texture storage change requires automatic internal format, base-level storage and no multisampling', 'E_UNSUPPORTED');
  try {
    texture.type = plan.type;
    texture.format = plan.format;
    renderer.setRenderTarget(target, face);
  } finally {
    texture.type = declared.type;
    texture.format = declared.format;
  }
  const native = properties.__webglTexture;
  let state = saved;
  if (!saved || saved.native !== native || changed) {
    if (existing && existing === native && changed) {
      redefineRenderTexture(renderer, target, native, plan);
    }
    const gl = renderer.getContext();
    check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
      'Render texture framebuffer is incomplete for selected device storage', 'E_UNSUPPORTED');
    checkColourStorage(gl, entry, plan);
    const initialized = plan.replacement || changed ? new Set() : undefined;
    state = { native, type: plan.type, format: plan.format, initialized };
    entry.deviceAllocations.set(renderer, state);
  }
  if (plan.replacement) texture.userData.ogreFormatReplacement = { requested: entry.sourceFormat, actual: plan.replacement };
  else delete texture.userData.ogreFormatReplacement;
  return state.initialized;
}

/**
 * Own one lazy depth/stencil renderbuffer per retained native volume layer.
 * In r160, binding a volume layer changes its colour attachment while leaving
 * the same depth renderbuffer attached. Temporarily replace that renderbuffer
 * only during loader viewport draws. The output texture and the default Three.js
 * renderbuffer remain owned by the original target. Resize, disposal and native
 * context recreation discard obsolete layer allocations.
 * @internal
 */
export class VolumeDepthHistory {
  /**
   * Bind the lifetime of the private buffers to the named native target.
   * @param {THREE.WebGL3DRenderTarget} target - Linear native colour target.
   */
  constructor(target) {
    this.target = target;
    this.devices = new Map();
    target.addEventListener('dispose', () => {
      for (const [gl, { buffers }] of this.devices) for (const buffer of buffers.values()) if (gl.isRenderbuffer(buffer)) gl.deleteRenderbuffer(buffer);
      this.devices.clear();
    });
  }

  /**
   * Attach the selected depth history for one synchronous native draw.
   * The original attachment and underlying draw binding are restored even if
   * preparation or drawing rejects. The original READ binding is untouched.
   * Newly allocated WebGL renderbuffers start at depth one/stencil zero.
   * @param {THREE.WebGLRenderer} renderer - Owner of the already bound volume layer.
   * @param {number} layer - Active native volume layer.
   * @param {Function} draw - Synchronous viewport draw on the selected layer.
   * @returns {*} The callback result.
   * @throws {OgreMaxError} E_UNSUPPORTED for an incompatible renderbuffer or framebuffer.
   * @throws {*} The original rendering error after attachment restoration.
   */
  draw(renderer, layer, draw) {
    if (!renderer.isWebGLRenderer || !this.target.depthBuffer) return draw();
    const gl = renderer.getContext(), target = this.target;
    const properties = renderer.properties.get(target);
    const original = properties.__webglDepthbuffer;
    const framebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    check(original && framebuffer && target.samples === 0 && !target.depthTexture,
      'Retained volume layers need an independent single-sample depth renderbuffer', 'E_UNSUPPORTED');
    const attachment = target.stencilBuffer ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT;
    const internal = target.stencilBuffer ? gl.DEPTH24_STENCIL8 : gl.DEPTH_COMPONENT24;
    let device = this.devices.get(gl);
    if (!device || device.original !== original || device.internal !== internal) {
      if (device) for (const buffer of device.buffers.values()) if (gl.isRenderbuffer(buffer)) gl.deleteRenderbuffer(buffer);
      device = { original, internal, buffers: new Map() };
      this.devices.set(gl, device);
    }
    let buffer = device.buffers.get(layer);
    const fresh = !buffer;
    if (fresh) {
      const previous = gl.getParameter(gl.RENDERBUFFER_BINDING);
      buffer = gl.createRenderbuffer();
      check(buffer, 'Volume layer depth renderbuffer allocation failed', 'E_UNSUPPORTED');
      try {
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, internal, target.width, target.height);
        check(gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_WIDTH) === target.width
          && gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_HEIGHT) === target.height,
        'Volume layer depth renderbuffer has unavailable storage', 'E_UNSUPPORTED');
      } catch (error) {
        gl.deleteRenderbuffer(buffer);
        throw error;
      } finally { gl.bindRenderbuffer(gl.RENDERBUFFER, previous); }
    }
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
    try {
      if (fresh) {
        check(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
          'Volume layer depth framebuffer is incomplete', 'E_UNSUPPORTED');
        device.buffers.set(layer, buffer);
      }
      return draw();
    } finally {
      const active = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      if (active !== framebuffer) gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
      gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, attachment, gl.RENDERBUFFER, original);
      if (active !== framebuffer) gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, active);
      if (fresh && !device.buffers.has(layer)) gl.deleteRenderbuffer(buffer);
    }
  }
}

/**
 * Redefine base storage on an already allocated owned texture. This is used
 * when changing devices' effective sampling requirements or when an application
 * initialized the target earlier at its declared format. The framebuffer
 * attachments retain the existing WebGL texture identity on this renderer.
 * @param {THREE.WebGLRenderer} renderer - Renderer with the named slice bound.
 * @param {THREE.WebGLRenderTarget} target - Named output with base-level storage.
 * @param {WebGLTexture} native - Renderer-owned colour texture.
 * @param {{type:number,format:number}} plan - Selected storage.
 * @returns {void}
 * @internal
 */
function redefineRenderTexture(renderer, target, native, plan) {
  const gl = renderer.getContext(), webgl2 = renderer.capabilities.isWebGL2;
  const volume = target.isWebGL3DRenderTarget, cube = target.isWebGLCubeRenderTarget;
  const bindingType = cube ? gl.TEXTURE_CUBE_MAP : volume ? gl.TEXTURE_3D : gl.TEXTURE_2D;
  const bindingKey = cube ? gl.TEXTURE_BINDING_CUBE_MAP : volume ? gl.TEXTURE_BINDING_3D : gl.TEXTURE_BINDING_2D;
  const formatName = plan.format === THREE.RedFormat ? 'RED' : plan.format === THREE.RGFormat ? 'RG' : 'RGBA';
  const half = plan.type === THREE.HalfFloatType, float = plan.type === THREE.FloatType;
  const type = float ? gl.FLOAT : !half ? gl.UNSIGNED_BYTE
    : webgl2 ? gl.HALF_FLOAT : renderer.extensions.get('OES_texture_half_float').HALF_FLOAT_OES;
  const base = formatName === 'RED' ? 'R' : formatName;
  const internal = gl[webgl2 ? base + (float ? '32F' : half ? '16F' : '8') : formatName];
  const binding = gl.getParameter(bindingKey);
  const unpack = webgl2 ? gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING) : null;
  try {
    if (webgl2) gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.bindTexture(bindingType, native);
    if (volume) gl.texImage3D(bindingType, 0, internal, target.width, target.height, target.depth, 0, gl[formatName], type, null);
    else for (let face = 0; face < (cube ? 6 : 1); face++) {
      gl.texImage2D(cube ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + face : bindingType, 0, internal,
        target.width, target.height, 0, gl[formatName], type, null);
    }
  } finally {
    gl.bindTexture(bindingType, binding);
    if (webgl2) gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, unpack);
  }
}

/**
 * Validate the actual draws into typed render textures. Integer destinations
 * require GLSL3 writers for colour and skip fixed-function blending in GL.
 * Float32 blending requires the corresponding WebGL extension. The selected
 * native draw accounts for geometry ranges, LOD, override materials, layers
 * and nested targets. Depth-only or stencil-only draws need no integer output.
 * The framebuffer may already contain the frame clear and preceding draws.
 * Restore the native hook after successful and failed render callbacks.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the draw buffer.
 * @param {object} entry - XML target with a resolved device plan.
 * @param {THREE.WebGLRenderTarget} target - Active destination, including private captures.
 * @param {Function} draw - Synchronous draw on the active attachment.
 * @returns {*} The callback result.
 * @throws {OgreMaxError} E_UNSUPPORTED for unavailable Float32 blending,
 * E_ADAPTER for incompatible GLSL3 colour outputs. When a
 * Float32 draw disables colour writes, suspend its unused blending only while
 * Three.js applies the actual selected material to the device.
 * @internal
 */
export function withRenderTextureDraw(renderer, entry, target, draw) {
  const plan = entry.devicePlans?.get(renderer);
  if (!renderer.isWebGLRenderer) return draw();
  const integer = entry.colourEncoding === 'uint';
  const float = entry.colourSlices ? entry.colourSlices.plans.get(renderer)?.type === 'FLOAT'
    : !entry.depthSlices && plan?.type === THREE.FloatType;
  const guardBlend = float && !renderer.extensions.has('EXT_float_blend');
  const inspectPrograms = renderer.capabilities?.isWebGL2;
  if (!integer && !guardBlend && !inspectPrograms) return draw();
  const native = renderer.renderBufferDirect;
  const guard = function (camera, scene, geometry, material, object, group) {
    if (renderer.getRenderTarget() !== target) return native.call(this, camera, scene, geometry, material, object, group);
    const { start, count } = geometry.drawRange;
    const limit = geometry.index?.count ?? geometry.attributes.position?.count ?? Infinity;
    const begin = Math.max(start, group?.start ?? 0, 0);
    const end = Math.min(start + count, group ? group.start + group.count : Infinity, limit);
    if (end <= begin || (object.isInstancedMesh && object.count === 0) ||
      (geometry.isInstancedBufferGeometry && Math.min(geometry.instanceCount, geometry._maxInstanceCount ?? Infinity) === 0)) return;
    if (integer && material.colorWrite) {
      check(material.isShaderMaterial && material.glslVersion === THREE.GLSL3,
        'Unsigned integer render textures require GLSL3 integer-output GPU-program materials', 'E_ADAPTER');
    } else if (guardBlend && material.blending !== THREE.NoBlending && (material.blending !== THREE.NormalBlending || material.transparent !== false)) {
      check(!material.colorWrite, `${entry.sourceFormat} requires EXT_float_blend for the selected draw`, 'E_UNSUPPORTED');
      // WebGL checks blending even when every colour channel is masked. A
      // depth/stencil-only draw has no blend equation to preserve.
      const state = renderer.state, original = state.setMaterial;
      const depthOnly = function (selected, ...args) {
        const blending = selected.blending;
        try { selected.blending = THREE.NoBlending; return original.call(this, selected, ...args); }
        finally { selected.blending = blending; }
      };
      state.setMaterial = depthOnly;
      try { return native.call(this, camera, scene, geometry, material, object, group); }
      finally { if (state.setMaterial === depthOnly) state.setMaterial = original; }
    }
    if (material.colorWrite && (integer || (inspectPrograms && material.isShaderMaterial && material.glslVersion === THREE.GLSL3))) {
      return withTypedOutput(renderer, material, () => native.call(this, camera, scene, geometry, material, object, group), integer);
    }
    return native.call(this, camera, scene, geometry, material, object, group);
  };
  renderer.renderBufferDirect = guard;
  try { return draw(); }
  finally { if (renderer.renderBufferDirect === guard) renderer.renderBufferDirect = native; }
}
