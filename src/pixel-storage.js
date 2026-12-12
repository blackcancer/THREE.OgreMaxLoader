import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Select source-aware storage for the published OgreMax colour-format names.
 * GL3+ origin byte order is an upload convention, not a render-output swizzle.
 * Native RGB8 retains an implicit destination alpha of one. Normalized 16-bit
 * formats require EXT_texture_norm16; SHORT_RGB falls back to SHORT_RGBA because
 * RGB16 is not colour-renderable in that WebGL extension. Packed 10:10:10:2 is
 * unsigned integer storage in the pinned GL3+ reader, not normalized float data.
 * Device-dependent decisions are deferred until rendering. No XML is executed.
 * @param {string} name - Published name with optional PF_ prefix.
 * @param {'gl3plus'|'ogre1.8-gl'} [backend='gl3plus'] Source attachment conventions.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLPixelFormat.cpp#L184
 * @returns {object} Native Three.js output type/format and optional slice storage.
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown/compressed colour formats.
 * @internal
 */
export function pixelStorage(name, backend = 'gl3plus') {
  const sourceFormat = name.toUpperCase().replace(/^PF_/, '');
  const float = /^FLOAT(16|32)_(R|GR|RGB|RGBA)$/.exec(sourceFormat);
  if (backend === 'ogre1.8-gl') {
    // Desktop compatibility GL writes alpha to alpha, including luminance-alpha
    // formats. Retain the source alpha through blending before sampling the view.
    const rgba = { sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat };
    if (['X8R8G8B8', 'X8B8G8R8'].includes(sourceFormat)) return { ...rgba, colourEncoding: 'rgba', captureStorage: 'rgb8' };
    if (['A2R10G10B10', 'A2B10G10R10'].includes(sourceFormat)) return {
      ...rgba, type: THREE.FloatType, colourEncoding: 'rgba', captureStorage: 'rgb10-a2'
    };
    if (['A8', 'BYTE_A'].includes(sourceFormat)) return { ...rgba, colourEncoding: 'alpha-a', captureStorage: 'rgba8' };
    if (['BYTE_LA', 'A4L4'].includes(sourceFormat)) return {
      ...rgba, colourEncoding: 'luminance-a', captureStorage: sourceFormat === 'A4L4' ? 'rgba4' : 'rgba8'
    };
    if (sourceFormat === 'SHORT_GR') return { ...rgba, type: THREE.FloatType, colourEncoding: 'luminance-a', captureStorage: 'short_rgba' };
    if (float && ['R', 'GR'].includes(float[2])) return {
      ...rgba, type: float[1] === '16' ? THREE.HalfFloatType : THREE.FloatType,
      colourEncoding: float[2] === 'R' ? 'luminance' : 'luminance-a',
      captureStorage: (float[2] === 'R' ? 'r' : 'rgba') + float[1] + 'f'
    };
  }
  if (float) return { sourceFormat, type: float[1] === '16' ? THREE.HalfFloatType : THREE.FloatType,
    format: float[2] === 'R' ? THREE.RedFormat : float[2] === 'GR' ? THREE.RGFormat : THREE.RGBAFormat,
    storageFallback: float[2] === 'RGB' ? `FLOAT${float[1]}_RGBA` : undefined };
  if (sourceFormat === 'A4R4G4B4') return { sourceFormat, type: THREE.UnsignedShort4444Type, format: THREE.RGBAFormat };
  if (sourceFormat === 'A1R5G5B5') return { sourceFormat, type: THREE.UnsignedShort5551Type, format: THREE.RGBAFormat };
  if (['L8', 'BYTE_L', 'A8', 'BYTE_A', 'BYTE_LA'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
    captureStorage: sourceFormat === 'BYTE_LA' ? 'rg8' : 'r8',
    colourEncoding: ['L8', 'BYTE_L'].includes(sourceFormat) ? 'luminance' : ['A8', 'BYTE_A'].includes(sourceFormat) ? 'alpha' : 'luminance-alpha'
  };
  if (['R8G8B8', 'B8G8R8', 'BYTE_RGB', 'BYTE_BGR'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colourEncoding: 'rgba', captureStorage: 'rgb8'
  };
  if (['R5G6B5', 'B5G6R5'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colourEncoding: 'rgba',
    captureStorage: 'rgb565', storageFallback: 'RGB565'
  };
  if (['L16', 'SHORT_GR', 'SHORT_RGB', 'SHORT_RGBA'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.FloatType, format: THREE.RGBAFormat,
    colourEncoding: sourceFormat === 'L16' ? 'luminance' : 'rgba', captureStorage: sourceFormat.toLowerCase()
  };
  if (['A2R10G10B10', 'A2B10G10R10'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.UnsignedIntType, format: THREE.RGBAIntegerFormat, colourEncoding: 'uint', captureStorage: 'rgb10-a2ui'
  };
  if (['R3G3B2', 'A4L4'].includes(sourceFormat)) return {
    sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, storageFallback: 'BYTE_RGBA'
  };
  check(['A8R8G8B8', 'A8B8G8R8', 'B8G8R8A8', 'R8G8B8A8', 'X8R8G8B8', 'X8B8G8R8', 'BYTE_RGBA', 'BYTE_BGRA'].includes(sourceFormat),
    `Non-renderable or unknown pixel format ${name}`, 'E_UNSUPPORTED');
  return { sourceFormat, type: THREE.UnsignedByteType, format: THREE.RGBAFormat };
}

/**
 * Resolve one private capture before any clear. In conversion mode OGRE's
 * alternative chain ends at BYTE_RGBA when the device lacks compact byte or
 * normalized 16-bit renderable formats. The sampled channels then follow the
 * RGBA alternative. The 5/6/5 XML aliases use the WebGL RGB565 attachment in
 * place of GL3+ RGB5. Facades without GL queries provide native storage.
 * @param {THREE.WebGLRenderer} renderer - Current device.
 * @param {string} storage - Loader-owned private capture identifier.
 * @param {'native'|'convert'} policy - Snapshotted operation policy.
 * @param {string} [view='rgba'] - Sampled channel mapping for the chosen backend.
 * @returns {{internal:string,format:string,type:string,bits:number[],view:string,replacement:(string|undefined)}}
 * Actual native tokens, component sizes, sampled view and optional replacement.
 * @throws {OgreMaxError} E_UNSUPPORTED when a requested native format is unavailable.
 * @internal
 */
export function resolveCaptureStorage(renderer, storage, policy, view = 'rgba') {
  const webgl1 = renderer.capabilities?.isWebGL2 === false;
  if (storage === 'rgba8' || storage === 'rgba4') {
    const packed = storage === 'rgba4';
    return { internal: webgl1 ? 'RGBA' : packed ? 'RGBA4' : 'RGBA8', format: 'RGBA',
      type: packed ? 'UNSIGNED_SHORT_4_4_4_4' : 'UNSIGNED_BYTE', bits: Array(4).fill(packed ? 4 : 8), view };
  }
  if (storage === 'rgb10-a2') {
    if (webgl1) return byteAlternative(storage, policy, 'WebGL2 normalized RGB10_A2', true);
    return { internal: 'RGB10_A2', format: 'RGBA', type: 'UNSIGNED_INT_2_10_10_10_REV', bits: [10, 10, 10, 2], view };
  }
  const float = /^(r|rgba)(16|32)f$/.exec(storage);
  if (float) {
    const half = float[2] === '16', scalar = float[1] === 'r';
    if (webgl1 && scalar) {
      check(policy === 'convert', 'Scalar float capture requires WebGL2', 'E_UNSUPPORTED');
      return { ...resolveCaptureStorage(renderer, half ? 'rgba16f' : 'rgba32f', policy), replacement: half ? 'FLOAT16_RGBA' : 'FLOAT32_RGBA' };
    }
    const width = half ? 16 : 32;
    return { internal: webgl1 ? 'RGBA' : storage.toUpperCase(), format: scalar ? 'RED' : 'RGBA',
      type: half ? webgl1 ? 'HALF_FLOAT_OES' : 'HALF_FLOAT' : 'FLOAT',
      bits: scalar ? [width, 0, 0, 0] : Array(4).fill(width), view };
  }
  if (storage === 'rgb8') return { internal: webgl1 ? 'RGB' : 'RGB8', format: 'RGB', type: 'UNSIGNED_BYTE', bits: [8, 8, 8, 0], view: 'rgba' };
  if (storage === 'rgb565') {
    check(policy === 'convert', 'The OGRE GL3+ RGB5 attachment requires WebGL RGB565 conversion', 'E_UNSUPPORTED');
    return { internal: webgl1 ? 'RGB' : 'RGB565', format: 'RGB', type: 'UNSIGNED_SHORT_5_6_5', bits: [5, 6, 5, 0], view: 'rgba' };
  }
  if (storage === 'rgb10-a2ui') return { internal: 'RGB10_A2UI', format: 'RGBA_INTEGER', type: 'UNSIGNED_INT_2_10_10_10_REV', bits: [10, 10, 10, 2], view: 'uint' };
  if (storage === 'r8' || storage === 'rg8') {
    if (webgl1) return byteAlternative(storage, policy, 'WebGL2 renderable R8/RG8 storage', true);
    return storage === 'r8'
      ? { internal: 'R8', format: 'RED', type: 'UNSIGNED_BYTE', bits: [8, 0, 0, 0], view }
      : { internal: 'RG8', format: 'RG', type: 'UNSIGNED_BYTE', bits: [8, 8, 0, 0], view };
  }
  check(['l16', 'short_gr', 'short_rgb', 'short_rgba'].includes(storage), 'Invalid private capture storage', 'E_RUNTIME');
  const queried = renderer.isWebGLRenderer || renderer.extensions?.get;
  const extension = queried ? renderer.extensions?.get?.('EXT_texture_norm16') : undefined;
  if (webgl1 || (queried && !extension)) return byteAlternative(storage, policy, 'EXT_texture_norm16', webgl1);
  if (storage === 'short_rgb') check(policy === 'convert', 'RGB16 is not a colour-renderable WebGL format; enable explicit format conversion', 'E_UNSUPPORTED');
  const channels = storage === 'l16' ? 1 : storage === 'short_gr' ? 2 : 4;
  return { internal: channels === 1 ? 'R16_EXT' : channels === 2 ? 'RG16_EXT' : 'RGBA16_EXT',
    format: channels === 1 ? 'RED' : channels === 2 ? 'RG' : 'RGBA', type: 'UNSIGNED_SHORT',
    bits: channels === 1 ? [16, 0, 0, 0] : channels === 2 ? [16, 16, 0, 0] : [16, 16, 16, 16],
    view: storage === 'l16' ? 'luminance' : view, replacement: storage === 'short_rgb' ? 'SHORT_RGBA' : undefined };
}

/**
 * Select the terminal colour-renderable alternative for a missing attachment.
 * @param {string} storage - Requested capture identifier, used in errors.
 * @param {'native'|'convert'} policy - Device replacement policy.
 * @param {string} requirement - Native capability required by the source.
 * @param {boolean} webgl1 - Whether the device requires unsized internal formats.
 * @returns {object} The RGBA byte capture and its sampled-view descriptor.
 * @throws {OgreMaxError} E_UNSUPPORTED when conversion is disabled.
 * @internal
 */
function byteAlternative(storage, policy, requirement, webgl1) {
  check(policy === 'convert', `${storage} requires ${requirement}; enable explicit format conversion`, 'E_UNSUPPORTED');
  return { internal: webgl1 ? 'RGBA' : 'RGBA8', format: 'RGBA', type: 'UNSIGNED_BYTE',
    bits: [8, 8, 8, 8], view: 'rgba', replacement: 'BYTE_RGBA' };
}

/**
 * Replace only the colour allocation of an owned, initialized 2D capture target.
 * Three.js retains its texture, depth/stencil, framebuffer and disposal ownership;
 * no renderer method, constant, global extension or borrowed texture is patched.
 * The r160 private texture property is checked, then raw allocation is performed
 * with bindings restored before returning. Check framebuffer completeness and
 * the component sizes exposed by WebGL2 without draining caller errors.
 * WebGL1 uses the spec's unsized RGB and RGBA allocations. A recreated context
 * texture triggers reallocation.
 * @param {THREE.WebGLRenderer} renderer - Pinned r160 renderer.
 * @param {object} state - Owned slice state, with initialized target.
 * @param {object} storage - Resolved native capture descriptor.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for unavailable hooks/lost context, or
 * E_UNSUPPORTED when a native colour allocation is not renderable as requested.
 * @internal
 */
export function prepareCaptureStorage(renderer, state, storage) {
  if (!renderer.isWebGLRenderer) return;
  const gl = renderer.getContext();
  check(!gl.isContextLost(), 'Colour capture context is lost', 'E_RUNTIME');
  const texture = renderer.properties?.get?.(state.target.texture)?.__webglTexture;
  check(texture, 'Colour capture requires initialized Three.js r160 texture storage', 'E_RUNTIME');
  const previous = state.nativeTextures?.get(renderer);
  // WebGL1 RGBA uses the same unsized token for bytes, packed and floating
  // storage. A changed filter can change precision without a new GL object.
  if (previous?.texture === texture && previous.internal === storage.internal && previous.type === storage.type) return;
  const extension = storage.internal.endsWith('_EXT') ? renderer.extensions.get('EXT_texture_norm16') : undefined;
  const internal = extension?.[storage.internal] ?? gl[storage.internal];
  const type = storage.type === 'HALF_FLOAT_OES' ? renderer.extensions.get('OES_texture_half_float')?.HALF_FLOAT_OES : gl[storage.type];
  check(internal !== undefined && gl[storage.format] !== undefined && type !== undefined, 'Native colour storage tokens unavailable', 'E_UNSUPPORTED');
  const webgl2 = renderer.capabilities?.isWebGL2 !== false;
  const binding = gl.getParameter(gl.TEXTURE_BINDING_2D);
  const unpackBuffer = webgl2 ? gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING) : null;
  try {
    if (webgl2) gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, state.target.width, state.target.height, 0, gl[storage.format], type, null);
  } finally {
    gl.bindTexture(gl.TEXTURE_2D, binding);
    if (webgl2) gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, unpackBuffer);
  }
  check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE, 'Native colour capture framebuffer is incomplete', 'E_UNSUPPORTED');
  if (webgl2) {
    const component = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE);
    const expected = storage.view === 'uint' ? gl.UNSIGNED_INT
      : storage.type === 'FLOAT' || storage.type === 'HALF_FLOAT' ? gl.FLOAT : gl.UNSIGNED_NORMALIZED;
    check(component === expected, 'Native colour capture component type is unavailable', 'E_UNSUPPORTED');
    const bits = ['RED', 'GREEN', 'BLUE', 'ALPHA'].map(channel => gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0, gl[`FRAMEBUFFER_ATTACHMENT_${channel}_SIZE`]));
    check(bits.every((value, index) => value === storage.bits[index]), 'Native colour capture precision is unavailable', 'E_UNSUPPORTED');
  }
  state.nativeTextures ??= new WeakMap();
  state.nativeTextures.set(renderer, { texture, internal: storage.internal, type: storage.type });
  state.fresh = true;
}
