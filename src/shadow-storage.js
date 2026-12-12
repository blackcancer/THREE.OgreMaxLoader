import { boundShadowCascades } from './shadow-cascades.js';
import { withBillboardCasters } from './billboard-frame.js';
import { trackRenderDevice, releaseAfterRestore, protectTargetResize } from './context-recovery.js';
import * as THREE from 'three';
import { bool, check, children } from './xml.js';
import { cloneMaterial } from './material-variants.js';
import { captureFramebufferRaster, restoreFramebufferRaster } from './framebuffer-raster.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { renderFrameFailed, reportRenderFailure } from './render-recovery.js';

const renderers = new WeakMap();

/**
 * Derive the binary16 quantum from the exponent and round explicitly, including
 * the subnormal interval. Upload the resulting exactly representable value.
 * The packed caster can carry rasterization error independently of the
 * binary16 conversion.
 * @type {string}
 * @internal
 */
const halfShadowDepth = `
highp float ogreHalfShadowDepth(highp float depth) {
#if __VERSION__ >= 300
  if (depth > 0.0 && depth < 1.0) {
    // Extract the exponent for the binade, with a minimum exponent of -14.
    highp uint exponent = max(floatBitsToUint(depth) & 0x7f800000u, 0x38800000u);
    highp float quantum = uintBitsToFloat(exponent - (10u << 23u));
    return roundEven(depth / quantum) * quantum;
  }
#elif defined(GL_FRAGMENT_PRECISION_HIGH)
  if (depth > 0.0 && depth < 1.0) {
    // Scale exactly by powers of two. Avoid log2 rounding on either side
    // of a binade boundary. A subnormal has the same step as 2^-14.
    highp float normalized = max(depth, 0.00006103515625);
    highp float scale = 1024.0;
    if (normalized < 0.0078125) { normalized *= 256.0; scale *= 256.0; }
    if (normalized < 0.125) { normalized *= 16.0; scale *= 16.0; }
    if (normalized < 0.5) { normalized *= 4.0; scale *= 4.0; }
    if (normalized < 1.0) scale *= 2.0;
    highp float scaled = depth * scale;
    highp float base = floor(scaled);
    highp float tail = scaled - base;
    if (tail > 0.5 || (tail == 0.5 && mod(base, 2.0) == 1.0)) base += 1.0;
    return base / scale;
  }
#endif
  return depth;
}
`;

/**
 * Solve the projected receiver plane's depth gradient from homogeneous
 * screen-space tangents. The quotient rule leaves the same denominator in
 * all three components, so the two-dimensional solve can cancel it. A nearly
 * singular UV projection has no reliable slope and keeps the central depth.
 * Derivatives are gathered by the shader entry point, before branches for
 * light visibility, fragment clipping or selection of a cascade.
 * @type {string}
 * @internal
 */
const receiverPlane = `
#ifdef OGRE_SHADOW_RECEIVER_PLANE
highp vec2 ogreShadowSlope;
highp vec2 ogreShadowOrigin;
highp vec2 ogreShadowExtent;
highp vec2 ogreReceiverSlope(highp vec4 p, highp vec4 px, highp vec4 py) {
  highp vec3 x = px.xyz * p.w - p.xyz * px.w;
  highp vec3 y = py.xyz * p.w - p.xyz * py.w;
  highp float scale = max(max(abs(x.x), abs(x.y)), max(abs(y.x), abs(y.y)));
  if (!(scale > 0.0)) return vec2(0.0);
  x /= scale;
  y /= scale;
  highp vec3 plane = cross(x, y);
  if (!(abs(plane.z) > 1e-6 * length(x.xy) * length(y.xy))) return vec2(0.0);
  highp vec2 slope = -plane.xy / plane.z;
  return all(lessThan(abs(slope), vec2(1e18))) ? slope : vec2(0.0);
}

highp float ogreCompareProjectedDepth(highp sampler2D depths, highp vec2 uv, highp float depth, float storageMode) {
  highp vec2 size = ogreShadowExtent;
  highp vec2 pixel = clamp(floor(uv * size), vec2(0.0), size - 1.0);
  highp vec2 centre = (pixel + 0.5) / size;
  highp float adjustment = dot(centre - ogreShadowOrigin, ogreShadowSlope);
  // Avoid extrapolating through a grazing receiver's depth clip planes.
  highp float corrected = clamp(depth + adjustment, min(depth, 0.0), max(depth, 1.0));
#if __VERSION__ >= 300
  highp vec4 stored = texelFetch(depths, ivec2(pixel), 0);
#else
  highp vec4 stored = texture2D(depths, centre);
#endif
  highp float magnitude = max(abs(corrected), abs(depth));
  // The shadow pass rasterizes the projected XY at subpixel precision.
  // Allow for rounding to half a subpixel in each axis of a shadow texel.
  highp float tolerance = dot(abs(ogreShadowSlope), 1.0 / size) * ogreShadowSubpixel +
    8.0 * 1.1920929e-7 * magnitude;
  // The packed caster remaps clip Z from [-1,1] to [0,1] after projection.
  // Cancellation near -1 costs absolute precision even at small window depths.
  if (storageMode != 1.0) {
    highp float caster = storageMode < 0.0 ? unpackRGBAToDepth(stored) : stored.r;
    return step(corrected - tolerance - 2.0 * 1.1920929e-7, caster);
  }
  return step(ogreHalfShadowDepth(corrected - tolerance), stored.r);
}
#endif
`;

/**
 * Read the later OgreMax reader's storage selection. The outer attribute is
 * consulted once shadowTextures exists and defaults to the block's selfShadow.
 * The constructor defaults to luminance when there is no texture child.
 * @param {Element} node - The shadows element.
 * @param {object} [context] - Operation dialect and scene boolean policy.
 * @returns {'depth'|'mask'} Requested floating depth or luminance mask.
 * @internal
 */
export function shadowStorageMode(node, context) {
  const depth = bool(node, 'useDepthTexture', bool(node, 'selfShadow', true, context), context);
  return children(node, 'shadowTextures').length && depth ? 'depth' : 'mask';
}

/**
 * Resolve source shadow storage through WebGL capabilities before configuration
 * changes live lights. WebGL1 can carry the source precision in the red
 * channel of a renderable floating RGBA texture. Require high fragment
 * precision for explicit ties-to-even conversion or full Float32 publication.
 * The fallback preserves packed depth when scalar output is unavailable.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @param {'depth'|'mask'} mode - Requested semantics.
 * @param {'native'|'convert'} policy - Operation's format substitution policy.
 * @param {16|32} [depthBits=16] - Source depth precision, unused for luminance.
 * @returns {object|undefined} Scalar target description or native packed depth.
 * @throws {OgreMaxError} E_UNSUPPORTED when native storage is unavailable.
 * @internal
 */
export function resolveShadowStorage(renderer, mode, policy, depthBits = 16) {
  if (!renderer.isWebGLRenderer) return undefined;
  const webgl2 = renderer.capabilities.isWebGL2;
  if (mode === 'mask') {
    check(webgl2 || policy === 'convert', 'Luminance shadow storage requires WebGL2 or format conversion', 'E_UNSUPPORTED');
    return { mode, format: webgl2 ? THREE.RedFormat : THREE.RGBAFormat, type: THREE.UnsignedByteType,
      sourceFormat: 'PF_L8', storageFormat: webgl2 ? 'R8' : 'RGBA8' };
  }
  const full = depthBits === 32;
  const sourceFormat = full ? 'PF_FLOAT32_R' : 'PF_FLOAT16_R';
  const type = full ? THREE.FloatType : THREE.HalfFloatType;
  const native = webgl2 && (renderer.extensions.has('EXT_color_buffer_float') ||
    (!full && renderer.extensions.has('EXT_color_buffer_half_float')));
  if (native) return { mode, format: THREE.RedFormat, type, sourceFormat, storageFormat: full ? 'R32F' : 'R16F' };
  check(policy === 'convert', sourceFormat + ' shadow storage requires a WebGL2 floating colour buffer', 'E_UNSUPPORTED');
  if (!webgl2 && renderer.capabilities.precision === 'highp' &&
      renderer.extensions.has(full ? 'OES_texture_float' : 'OES_texture_half_float') &&
      renderer.extensions.has(full ? 'WEBGL_color_buffer_float' : 'EXT_color_buffer_half_float')) {
    const gl = renderer.getContext();
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (precision?.precision >= 23 && precision.rangeMax >= (full ? 127 : 24)) {
      return { mode, format: THREE.RGBAFormat, type, sourceFormat, storageFormat: full ? 'RGBA32F' : 'RGBA16F' };
    }
  }
  return undefined;
}

/**
 * Return the last generated shadow texture for a light on the given renderer.
 * Scalar depth is normalized to [0,1]. Float32 retains the unpacked caster
 * depth. Binary16 rounds to nearest with ties to even. Luminance uses 1
 * for uncovered texels and 0 for caster coverage. The packed RGBA8 fallback uses native Three.js packing.
 * Only completed shadow passes publish a result. A failed caster pass,
 * replaced GPU allocation, resize or context loss invalidates the image.
 * The result remains loader-owned and can change on reconfiguration.
 * @param {THREE.Light} light - Configured light.
 * @param {THREE.WebGLRenderer} renderer - Renderer that generated its map.
 * @returns {THREE.Texture|undefined} Scalar publication or native packed map.
 */
export function getOgreShadowTexture(light, renderer) {
  const record = renderers.get(renderer)?.shadows.get(light)?.get(light.shadow);
  if (!record) return undefined;
  const native = record.shadow.map?.texture;
  if (!native || native !== record.source || renderer.getContext().isContextLost() ||
    renderer.properties.get(native).__webglTexture !== record.nativeAllocation ||
    (record.storage && renderer.properties.get(record.target.texture).__webglTexture !== record.allocation)) return undefined;
  return record.storage ? record.target.texture : native;
}

/**
 * @typedef {object} OgreShadowSplit
 * @property {number} near Inclusive near edge in positive camera-space depth.
 * @property {number} far Exclusive far edge except at the last complete split.
 * @property {THREE.Matrix4} matrix Detached world-to-tile projection. Divide
 * the projected xyz by w to get local [0,1] UV and comparison depth.
 * @property {THREE.Vector4} viewport Normalized atlas offset xy and scale zw,
 * measured from the lower left. Apply to the local UV after division.
 */

/**
 * Inspect the PSSM tiles that belong to the last completed texture for a
 * light on this renderer. The original XML split count can exceed the
 * allocated prefix. Depth outside the returned intervals is unshadowed.
 * Read this alongside getOgreShadowTexture after a completed pass or during
 * an adapted receiver draw. Returned matrices and vectors are independent
 * copies and can be changed without affecting native or other receivers.
 * Reconfiguration without drawing retains the last valid publication until
 * its map is invalidated, resized or detached. Temporary XML texture views
 * expose their own layout while active. Other projection types, incomplete
 * updates, lost contexts and released resources return undefined.
 * @param {THREE.Light} light - Configured directional, spot or point light.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the shadow texture.
 * @returns {{splitCount:number,complete:boolean,columns:number,rows:number,splits:OgreShadowSplit[]}|undefined}
 * Original split count, coverage flag, atlas grid and allocated near-to-far tiles.
 * @example
 * const layout = getOgreShadowCascades(light, renderer);
 * const tile = layout?.splits[0];
 * if (tile) shader.uniforms.nearProjection.value.copy(tile.matrix);
 */
export function getOgreShadowCascades(light, renderer) {
  if (!getOgreShadowTexture(light, renderer)) return undefined;
  const layout = renderers.get(renderer).shadows.get(light).get(light.shadow).cascades;
  if (!layout) return undefined;
  const { columns, rows, total, complete, matrices, ranges } = layout;
  return { splitCount: total, complete, columns, rows, splits: ranges.map(({ x, y }, index) => ({
    near: x, far: y, matrix: matrices[index].clone(),
    viewport: new THREE.Vector4((index % columns) / columns, Math.floor(index / columns) / rows, 1 / columns, 1 / rows)
  })) };
}

/**
 * Release every registration for this result, including lights whose disposal
 * listeners throw. Clear ownership before invoking those listeners.
 * @param {Map} publications - Renderer-to-light registration maps for a root.
 * @returns {void}
 * @throws {*} First cleanup failure, if any.
 * @internal
 */
export function disposeShadowPublications(publications) {
  const registrations = Array.from(publications.values()).flatMap(owned => Array.from(owned.values()));
  publications.clear();
  let failed = false, firstError;
  for (const record of registrations) {
    try { record.release(); }
    catch (error) {
      if (!failed) { failed = true; firstError = error; }
    }
  }
  if (failed) throw firstError;
}

/**
 * Unlink an atlas before its first write. Three.js reuses texture identities
 * across frames and resizes, so identity alone cannot indicate completion.
 * Keep the GPU resources for a subsequent manual or automatic retry.
 * @param {object} state - Renderer-local publication controller.
 * @param {object} record - One selected light and shadow identity.
 * @returns {void}
 * @internal
 */
function invalidate(state, record) {
  if (state.outputs.get(record.source) === record) state.outputs.delete(record.source);
  record.source = undefined;
  record.cascades = undefined;
  record.nativeAllocation = undefined;
}

/**
 * Make one complete batch visible to the public getter and receiver uniforms.
 * A failure in a later scalar conversion must also invalidate earlier lights
 * in the same update. Lights skipped by manual update flags retain their maps.
 * @param {THREE.WebGLRenderer} renderer - Owning device.
 * @param {object} state - Renderer-specific shadow registrations.
 * @param {object[]} records - Updated maps for the current viewport.
 * @param {object} raster - Physical viewport and scissor before native shadow rendering.
 * @returns {void}
 * @internal
 */
function publishBatch(renderer, state, records, raster) {
  const pending = records.filter(record => record.storage);
  if (pending.length) publishShadowFrame(renderer, state, pending, raster);
  for (const record of records) {
    const source = record.shadow.map?.texture;
    if (!source) continue;
    record.source = source;
    record.cascades = boundShadowCascades(record.shadow.matrix);
    record.nativeAllocation = renderer.properties.get(source).__webglTexture;
    state.outputs.set(source, record);
  }
}

/**
 * Publish from the completed native caster atlas. A single full-screen draw
 * preserves its layout and leaves Three.js's packed map available to native
 * receivers. Alpha discard, animation and custom caster depth are resolved by
 * the original caster pass.
 * @param {THREE.WebGLRenderer} renderer - Active r160 renderer.
 * @param {object} state - Renderer-local publication pass.
 * @param {object} record - Owned output and source policy.
 * @returns {void}
 * @internal
 */
function publish(renderer, state, record) {
  const map = record.shadow.map;
  const { mode, format, type, sourceFormat, storageFormat } = record.storage;
  if (!record.target) {
    record.target = new THREE.WebGLRenderTarget(map.width, map.height, {
      format, type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
    });
    protectTargetResize(state, record.target);
    const texture = record.target.texture;
    texture.name = map.texture.name + '.ogre';
    Object.assign(texture.userData, { ogreShadowMode: mode, ogreShadowSourceFormat: sourceFormat, ogreShadowStorageFormat: storageFormat });
  } else if (record.target.width !== map.width || record.target.height !== map.height) {
    record.target.setSize(map.width, map.height);
  }
  state.material.uniforms.depthSource.value = map.texture;
  state.material.uniforms.luminanceMask.value = mode === 'mask';
  state.material.uniforms.fullDepth.value = type === THREE.FloatType;
  try {
    renderer.setRenderTarget(record.target);
    const gl = state.gl;
    const allocation = renderer.properties.get(record.target.texture).__webglTexture;
    check(allocation, 'Shadow publication texture was not allocated', 'E_RUNTIME');
    if (record.allocation !== allocation) {
      check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
        'Shadow publication framebuffer is incomplete', 'E_UNSUPPORTED');
      if (renderer.capabilities.isWebGL2) {
        const attachment = pname => gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, pname);
        const bits = type === THREE.FloatType ? 32 : type === THREE.HalfFloatType ? 16 : 8;
        check(attachment(gl.FRAMEBUFFER_ATTACHMENT_RED_SIZE) === bits &&
          attachment(gl.FRAMEBUFFER_ATTACHMENT_GREEN_SIZE) === 0 &&
          attachment(gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) === (bits === 8 ? gl.UNSIGNED_NORMALIZED : gl.FLOAT),
        'Shadow publication framebuffer format differs from the requested storage', 'E_UNSUPPORTED');
      } else if (type === THREE.HalfFloatType || type === THREE.FloatType) {
        const ext = renderer.extensions.get(type === THREE.FloatType ? 'WEBGL_color_buffer_float' : 'EXT_color_buffer_half_float');
        check(gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
          ext.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE_EXT) === gl.FLOAT,
        'Shadow publication requires a floating colour attachment', 'E_UNSUPPORTED');
      }
      record.allocation = allocation;
    }
    renderer.render(state.scene, state.camera);
  } finally { state.material.uniforms.depthSource.value = null; }
}

/**
 * Isolate native atlas clears from the previous viewport. Three r160 sets
 * white and turns on depth testing, but its clear still observes the current
 * colour and depth write masks and depth clear value. An empty caster pass
 * must erase every old texel. Keep the incoming masks for the main viewport,
 * including individual channels that Three's boolean setter cannot express.
 * @param {THREE.WebGLRenderer} renderer - Owner of the native shadow map.
 * @param {Function} draw - Native shadow pass, including all light atlases.
 * @returns {void}
 * @throws {*} Native rendering failure after restoring the clear state.
 * @internal
 */
function drawShadowAtlases(renderer, draw) {
  const gl = renderer.getContext(), { color, depth } = renderer.state.buffers;
  const mask = gl.getParameter(gl.COLOR_WRITEMASK), clear = gl.getParameter(gl.COLOR_CLEAR_VALUE);
  const writable = gl.getParameter(gl.DEPTH_WRITEMASK), far = gl.getParameter(gl.DEPTH_CLEAR_VALUE);
  check(mask?.length === 4 && clear?.length === 4 && typeof writable === 'boolean' && Number.isFinite(far),
    'Cannot capture shadow clear state', 'E_RUNTIME');
  try {
    color.reset();
    depth.reset();
    color.setMask(true);
    depth.setMask(true);
    depth.setClear(1);
    withBillboardCasters(renderer, draw);
  } finally {
    color.reset();
    gl.colorMask(...mask);
    color.setClear(...clear, false);
    depth.setMask(writable);
    depth.setClear(far);
  }
}

/**
 * Bind publication to the active WebGLShadowMap. Context restoration in
 * Three r160 replaces that controller and its native render closure while
 * retaining the renderer and scene objects. Keep all owners, discard stale
 * sampler associations and capture the new method for eventual teardown.
 * @param {THREE.WebGLRenderer} renderer - Current device.
 * @param {object} state - Shared publication state for this renderer.
 * @returns {void}
 * @internal
 */
function bindShadowController(renderer, state) {
  if (state.controller === renderer.shadowMap) return;
  if (state.controller?.render === state.render) state.controller.render = state.original;
  state.controller = renderer.shadowMap;
  state.original = state.controller.render;
  state.gl = renderer.getContext();
  state.outputs = new WeakMap();
  state.controller.render = state.render;
}

/**
 * Install one publication pass per renderer. The native shadow pass is called
 * first so its camera, clipping, viewport and caster behaviour remain intact.
 * Renderer-local resources are released when the last light unregisters.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @returns {object} Renderer-local controller state.
 * @internal
 */
function createShadowPublication(renderer) {
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    // Three's unpackRGBAToDepth follows the shader default precision.
    precision: 'highp',
    uniforms: { depthSource: { value: null }, luminanceMask: { value: false }, fullDepth: { value: false } },
    vertexShader: 'varying vec2 sampleUV; void main(){sampleUV=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `#include <packing>
${halfShadowDepth}
uniform highp sampler2D depthSource;
uniform bool luminanceMask;
uniform bool fullDepth;
varying vec2 sampleUV;
void main() {
  highp vec4 encoded = texture2D(depthSource, sampleUV);
  highp float scalar = 1.0;
  if (!all(equal(encoded, vec4(1.0)))) {
    highp float depth = unpackRGBAToDepth(encoded);
    scalar = luminanceMask ? 0.0 : (fullDepth ? depth : ogreHalfShadowDepth(depth));
  }
  gl_FragColor = vec4(vec3(scalar), 1.0);
}`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false
  });
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const state = { geometry, material, scene, camera, shadows: new WeakMap(), users: 0 };
  state.render = function (lights, ...args) {
    const active = this.enabled && (this.autoUpdate || this.needsUpdate);
    const updated = active ? lights.map(light => state.shadows.get(light)?.get(light.shadow))
      .filter(record => record && (record.shadow.autoUpdate || record.shadow.needsUpdate)) : [];
    if (!updated.length) return state.original.call(this, lights, ...args);
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const raster = captureFramebufferRaster(renderer);
    for (const record of updated) invalidate(state, record);
    let complete = false;
    try {
      try { drawShadowAtlases(renderer, () => state.original.call(this, lights, ...args)); }
      catch (error) {
        // A camera or custom projection can throw before r160 rebinds the
        // destination. Preserve the original failure even if rebinding fails.
        try { restoreFramebufferRaster(renderer, target, face, mip, raster); }
        catch { /* The projection failure has priority. */ }
        throw error;
      }
      // r160 restores target defaults, losing post-bind viewport overrides.
      // Reapply them even if a guarded caster callback failed. The scalar
      // publication pass restores this same snapshot when it finishes.
      if (renderFrameFailed(renderer) || !updated.some(record => record.storage)) {
        restoreFramebufferRaster(renderer, target, face, mip, raster);
      }
      if (renderFrameFailed(renderer)) return;
      publishBatch(renderer, state, updated, raster);
      complete = true;
    } catch (error) {
      reportRenderFailure(renderer, error);
    } finally {
      if (!complete) {
        this.needsUpdate = true;
        for (const record of updated) {
          invalidate(state, record);
          record.shadow.needsUpdate = true;
        }
      }
    }
  };
  renderers.set(renderer, state);
  return state;
}

/**
 * Run all pending scalar draws with a shared state snapshot. Preserve the
 * first failure through restoration of the destination and fixed-function state.
 * @param {THREE.WebGLRenderer} renderer - Renderer executing the shadow pass.
 * @param {object} state - Renderer-local publication controller.
 * @param {object[]} pending - Maps written by the preceding native shadow pass.
 * @param {object} raster - Physical viewport and scissor before native shadow rendering.
 * @returns {void}
 * @throws {*} First publication or restoration failure.
 * @internal
 */
function publishShadowFrame(renderer, state, pending, raster) {
  const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  const restoreFixed = captureStencilFramebuffer(renderer);
  const xr = renderer.xr.enabled, autoClear = renderer.autoClear, shadows = renderer.shadowMap.enabled;
  const autoReset = renderer.info.autoReset, counters = { ...renderer.info.render };
  renderer.xr.enabled = false;
  renderer.autoClear = false;
  renderer.shadowMap.enabled = false;
  renderer.info.autoReset = false;
  let failed = false, firstError;
  const attempt = action => {
    try { action(); } catch (error) {
      if (!failed) { failed = true; firstError = error; }
    }
  };
  try { attempt(() => { for (const record of pending) publish(renderer, state, record); }); }
  finally {
    renderer.xr.enabled = xr;
    renderer.autoClear = autoClear;
    renderer.shadowMap.enabled = shadows;
    renderer.info.autoReset = autoReset;
    Object.assign(renderer.info.render, counters);
    attempt(() => restoreFramebufferRaster(renderer, target, face, mip, raster));
    attempt(restoreFixed);
  }
  if (failed) throw firstError;
}

/**
 * Keep each scene's active light registrations synchronized with the budget.
 * Removing a light clears only that owner's binding. Source target disposal
 * remains under the light's normal Three.js/resource lifecycle.
 * @param {THREE.WebGLRenderer} renderer - Active device.
 * @param {Map} owned - Registration set for this scene and renderer.
 * @param {Set<THREE.Light>} lights - Selected source lights.
 * @param {object|undefined} storage - Device-resolved colour storage.
 * @returns {void}
 * @internal
 */
export function configureShadowPublication(renderer, owned, lights, storage) {
  for (const [light, record] of owned) {
    if (lights.has(light) && record.shadow === light.shadow && record.storage?.storageFormat === storage?.storageFormat) continue;
    owned.delete(light);
    record.release();
  }
  if (!lights.size || !renderer.isWebGLRenderer) return;
  const state = renderers.get(renderer) ?? createShadowPublication(renderer);
  trackRenderDevice(state, renderer);
  bindShadowController(renderer, state);
  for (const light of lights) {
    if (owned.has(light)) continue;
    const record = { shadow: light.shadow, storage, release() {
      const active = state.shadows.get(light);
      if (active?.get(record.shadow) === record) active.delete(record.shadow);
      invalidate(state, record);
      try { record.target?.dispose(); } finally {
        if (--state.users === 0) {
          if (state.controller.render === state.render) state.controller.render = state.original;
          renderers.delete(renderer);
          releaseAfterRestore(state, () => {
            try { state.geometry.dispose(); } finally { state.material.dispose(); }
          });
        }
      }
    } };
    state.users++;
    if (!state.shadows.has(light)) state.shadows.set(light, new WeakMap());
    state.shadows.get(light).set(record.shadow, record);
    owned.set(light, record);
  }
}

/**
 * Check whether this renderer can project high precision screen derivatives
 * into a shadow map. WebGL1 needs the optional derivative extension.
 * @param {THREE.WebGLRenderer} renderer - Destination WebGL context owner.
 * @returns {boolean} Whether per-texel depth correction is available.
 * @internal
 */
export function supportsShadowSlope(renderer) {
  return renderer.capabilities.isWebGL2 ||
    (renderer.capabilities.precision === 'highp' && renderer.extensions.has('OES_standard_derivatives'));
}

/**
 * Adapt Three.js standard comparisons for scalar or packed light maps in one
 * draw. Uniform accessors retain native light ordering and use the same sampler
 * slots. A per-light mode is set before invoking each native or cascade kernel.
 * With fragment derivatives, compare packed, R16F and R32F depths with the biased receiver
 * plane at that texel's centre. The final depth uses publication precision.
 * R8 coverage, unrelated native maps and devices without derivatives retain
 * their original kernels. Modes -1, 0, 1, 2 and 3 select loader-owned
 * packed, native, binary16, luminance and binary32 maps respectively.
 * @param {THREE.Material} source - Receiver with any projected/cascade variant.
 * @returns {THREE.Material} Owned receiver with scalar sampling support.
 * @internal
 */
export function storageReceiverMaterial(source) {
  const material = cloneMaterial(source), compile = material.onBeforeCompile, programKey = material.customProgramCacheKey;
  material.customProgramCacheKey = function () {
    return programKey.call(source) + ':ogre-shadow-storage';
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    let fragment = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', chunk);
    if (!fragment.includes(chunk)) return;
    for (const name of ['lights_fragment_begin', 'shadowmask_pars_fragment']) {
      fragment = fragment.replace(`#include <${name}>`, THREE.ShaderChunk[name]);
    }
    const main = /void\s+main\s*\(\s*(?:void\s*)?\)\s*\{/;
    const planar = main.test(fragment) && supportsShadowSlope(renderer);
    if (planar && !renderer.capabilities.isWebGL2) shader.extensionDerivatives = true;
    let modes = '', slopeDeclarations = '', prepareSlopes = '';
    for (const [family, macro] of [['directional', 'DIR'], ['spot', 'SPOT'], ['point', 'POINT']]) {
      const sampler = family + 'ShadowMap', uniform = shader.uniforms[sampler];
      if (!uniform) continue;
      const mode = 'ogreStorage_' + family;
      let native = uniform.value ?? [];
      const output = texture => renderers.get(renderer)?.outputs.get(texture);
      // ShaderMaterial can share record objects with its borrowed source.
      // Replace the record in this program's owned dictionary only.
      shader.uniforms[sampler] = {
        set value(value) { native = value; },
        get value() { return native.map(texture => output(texture)?.target?.texture ?? texture); }
      };
      shader.uniforms[mode] = { get value() { return native.map(texture => {
        const record = output(texture);
        if (!record) return 0;
        if (!record.storage) return -1;
        if (record.storage.mode === 'mask') return 2;
        return record.storage.type === THREE.FloatType ? 3 : 1;
      }); } };
      modes += `#if NUM_${macro}_LIGHT_SHADOWS > 0\nuniform float ${mode}[ NUM_${macro}_LIGHT_SHADOWS ];\n#endif\n`;
      const count = `NUM_${macro}_LIGHT_SHADOWS`, slope = 'ogreSlope_' + family;
      const coord = family === 'spot' ? 'vSpotLightCoord' : family === 'point' ? 'vPointShadowCoord' : 'vDirectionalShadowCoord';
      slopeDeclarations += `#if ${count} > 0\nhighp vec2 ${slope}[${count}];\n#endif\n`;
      prepareSlopes += `#if ${count} > 0
        for (int lightIndex = 0; lightIndex < ${count}; lightIndex++) {
          if (abs(${mode}[lightIndex]) == 1.0 || ${mode}[lightIndex] == 3.0) {
            highp vec4 p = ${coord}[lightIndex];
            ${slope}[lightIndex] = ogreReceiverSlope(p, dFdx(p), dFdy(p));
          } else {
            ${slope}[lightIndex] = vec2(0.0);
          }
        }
        #endif
      `;
      const call = new RegExp(`(get(?:Ogre)?[A-Za-z]*Shadow|getOgre[A-Za-z]*Cascade)\\( (?:UNROLLED_LOOP_INDEX, )?${sampler}\\[ i \\][^;?\\n]*? \\)`, 'g');
      fragment = fragment.replace(call, expression => {
        const gradient = planar ? `ogreShadowSlope = ${slope}[ i ], ` : '';
        return `( ogreShadowStorageMode = ${mode}[ i ], ${gradient}${expression} )`;
      });
    }
    if (planar) {
      const gl = renderer.getContext();
      const halfSubpixel = 0.5 * 2 ** -gl.getParameter(gl.SUBPIXEL_BITS);
      shader.uniforms.ogreShadowSubpixel = { value: halfSubpixel };
      fragment = '#define OGRE_SHADOW_RECEIVER_PLANE\n' + fragment.replace(main, match =>
        match + '\n#ifdef USE_SHADOWMAP\nogrePrepareReceiverSlopes();\n#ifdef OGRE_SHADOW_CASCADE_RECEIVER_PLANE\nogrePrepareCascadeSlopes();\n#endif\n#endif\n');
    }
    shader.fragmentShader = fragment.replace(chunk, chunk
      .replace('float texture2DCompare( sampler2D', modes + halfShadowDepth +
        '#ifdef OGRE_SHADOW_RECEIVER_PLANE\nuniform highp float ogreShadowSubpixel;\n#endif\n' +
        receiverPlane + '#ifdef OGRE_SHADOW_RECEIVER_PLANE\n' + slopeDeclarations +
        'void ogrePrepareReceiverSlopes() {\n' + prepareSlopes + '}\n#endif\n' +
        'float ogreShadowStorageMode = 0.0;\nfloat texture2DCompare( highp sampler2D')
      .replace('shadowCoord.z += shadowBias;', 'shadowCoord.z += shadowBias;\n' +
        '#ifdef OGRE_SHADOW_RECEIVER_PLANE\nogreShadowOrigin = shadowCoord.xy; ogreShadowExtent = shadowMapSize;\n#endif')
      .replace('return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );',
        '#ifdef OGRE_SHADOW_RECEIVER_PLANE\n' +
        'if (abs(ogreShadowStorageMode) == 1.0 || ogreShadowStorageMode == 3.0) return ogreCompareProjectedDepth(depths, uv, compare, ogreShadowStorageMode);\n#endif\n' +
        'highp vec4 sampleValue = texture2D( depths, uv );\n' +
        'if (ogreShadowStorageMode == 3.0) return step(compare, sampleValue.r);\n' +
        'if (ogreShadowStorageMode > 1.5) return sampleValue.r;\n' +
        'if (ogreShadowStorageMode > 0.5) return step(ogreHalfShadowDepth(compare), sampleValue.r);\n' +
        'return step(compare, unpackRGBAToDepth(sampleValue));'));
  };
  return material;
}
