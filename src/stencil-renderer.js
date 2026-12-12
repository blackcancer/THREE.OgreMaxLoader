import * as THREE from 'three';
import { check } from './xml.js';
import { createOgreStencilCountingMaterials, createStencilCountingPasses } from './stencil-volumes.js';
import { captureStencilFramebuffer } from './stencil-framebuffer.js';
import { captureFramebufferRaster, restoreFramebufferRaster } from './framebuffer-raster.js';
import { withCameraClipping } from './camera-clipping.js';
import { copyStencilColour, copyWebGL1StencilColour, createStencilColourSnapshot, stencilColourSnapshotPlan } from './stencil-colour-snapshot.js';
import { projectStencilClipSpace, stencilClipSpaceMaterial } from './stencil-clip-space.js';

/**
 * Choose a conservative closed-volume algorithm using actual homogeneous clip
 * coordinates. Volumes wholly beyond the near plane use z-pass; others use
 * z-fail, which requires dark closure not to be cut by the far plane unless
 * depthClamp preserves it. Homogeneous streams have explicit W=0
 * endpoints and conservatively choose z-fail regardless of finite clip tests.
 * This deliberately sacrifices the source near-clip wedge optimization, never
 * asserting that a near-plane intersecting volume is safe for z-pass. Finite
 * far clipping rejects when far closure is disabled.
 * @param {THREE.BufferGeometry} geometry - Prepared world-space volume.
 * @param {THREE.Matrix4} viewProjection - Current WebGL camera projection/view.
 * @param {'auto'|'zpass'|'zfail'} requested - Application algorithm selection.
 * @param {boolean} depthClamp - Use explicit far-depth closure.
 * @returns {'zpass'|'zfail'} Validated finite/homogeneous draw algorithm.
 * @throws {OgreMaxError} E_RANGE/E_UNSUPPORTED for numeric or closure hazards.
 * @internal
 */
function volumeAlgorithm(geometry, viewProjection, requested, depthClamp) {
  const positions = geometry?.getAttribute?.('position');
  check(geometry?.isBufferGeometry && [3, 4].includes(positions?.itemSize)
    && Number.isSafeInteger(positions.count) && positions.count >= 0,
  'Stencil draw requires prepared world-space volume geometry');
  const indices = geometry.index, count = indices ? indices.count : positions.count;
  check(Number.isSafeInteger(count) && count >= 0 && count % 3 === 0
    && (!indices || indices.itemSize === 1), 'Stencil draw needs complete triangle indices', 'E_RANGE');
  if (indices) for (let offset = 0; offset < count; offset++) {
    const index = indices.getX(offset);
    check(Number.isSafeInteger(index) && index >= 0 && index < positions.count, 'Stencil draw index out of range', 'E_RANGE');
  }
  check(geometry.drawRange.start === 0 && (geometry.drawRange.count === Infinity || geometry.drawRange.count === count),
    'Stencil closure cannot use a partial draw range', 'E_UNSUPPORTED');
  const point = new THREE.Vector4();
  const homogeneous = positions.itemSize === 4;
  let nearSafe = true, farSafe = true;
  for (let index = 0; index < positions.count; index++) {
    const w = homogeneous ? positions.getW(index) : 1;
    check(w === 0 || w === 1, 'Stencil homogeneous W must be zero or one', 'E_RANGE');
    check(w !== 0 || positions.getX(index) !== 0 || positions.getY(index) !== 0 || positions.getZ(index) !== 0,
      'Stencil infinite endpoint needs a nonzero direction', 'E_RANGE');
    point.set(positions.getX(index), positions.getY(index), positions.getZ(index), w).applyMatrix4(viewProjection);
    check(point.toArray().every(value => Number.isFinite(Math.fround(value))), 'Stencil clip-coordinate overflow', 'E_RANGE');
    if (point.z + point.w <= 0) nearSafe = false;
    if (point.w - point.z < 0) farSafe = false;
  }
  check(!homogeneous || depthClamp, 'Homogeneous stencil volumes require far closure', 'E_UNSUPPORTED');
  const algorithm = requested === 'auto' ? homogeneous || !nearSafe ? 'zfail' : 'zpass' : requested;
  check(algorithm !== 'zpass' || nearSafe, 'Stencil z-pass volume reaches the near plane', 'E_UNSUPPORTED');
  check(algorithm !== 'zfail' || farSafe || depthClamp, 'Finite stencil z-fail closure crosses the far plane', 'E_UNSUPPORTED');
  return algorithm;
}

/**
 * Allocate an owned raw full-screen modulation pass with native stencil testing.
 * The shader writes a multiplier directly in the current framebuffer encoding:
 * no tone mapping or output transfer is applied a second time. Separate alpha
 * factors preserve destination alpha on fixed-function targets. On unsigned
 * targets the shader multiplies the sampled RGB integers and copies alpha.
 * @param {THREE.Color} colour - Validated framebuffer RGB multiplication factors.
 * @param {THREE.Texture} [snapshot] - Independent unsigned or Float32 colour snapshot.
 * @returns {THREE.RawShaderMaterial} Owned modulation material.
 * @internal
 */
function modulationMaterial(colour, snapshot) {
  const unsigned = snapshot?.format === THREE.RGBAIntegerFormat;
  const webgl1Copy = snapshot?.isFramebufferTexture;
  const glsl3 = snapshot && !webgl1Copy;
  const uniforms = { shadowColour: { value: colour } };
  if (snapshot) uniforms.shadowSource = { value: snapshot };
  if (webgl1Copy) uniforms.shadowExtent = { value: new THREE.Vector2(snapshot.image.width, snapshot.image.height) };
  return new THREE.RawShaderMaterial({
    uniforms,
    glslVersion: glsl3 ? THREE.GLSL3 : null,
    vertexShader: `precision highp float; ${glsl3 ? 'in' : 'attribute'} vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: glsl3 ? `precision highp float;
         precision highp int;
         uniform highp ${unsigned ? 'usampler2D' : 'sampler2D'} shadowSource;
         uniform vec3 shadowColour;
         layout(location=0) out ${unsigned ? 'uvec4' : 'vec4'} shadowResult;
         void main() {
           ${unsigned ? 'uvec4' : 'vec4'} previous = texelFetch(shadowSource, ivec2(gl_FragCoord.xy), 0);
           shadowResult = ${unsigned ? 'uvec4(uvec3(roundEven(vec3(previous.rgb) * shadowColour)), previous.a)'
             : 'vec4(previous.rgb * shadowColour, previous.a)'};
         }` : webgl1Copy ? `precision highp float;
         uniform highp sampler2D shadowSource;
         uniform vec2 shadowExtent;
         uniform vec3 shadowColour;
         void main() {
           vec4 previous = texture2D(shadowSource, gl_FragCoord.xy / shadowExtent);
           gl_FragColor = vec4(previous.rgb * shadowColour, previous.a);
         }`
      : 'precision highp float; uniform vec3 shadowColour; void main(){ gl_FragColor = vec4(shadowColour, 1.0); }',
    depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    transparent: !snapshot, blending: snapshot ? THREE.NoBlending : THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    stencilWrite: true, stencilWriteMask: 0, stencilFunc: THREE.NotEqualStencilFunc,
    stencilRef: 0, stencilFuncMask: 0xff, stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp
  });
}

/**
 * Count prepared shadow volumes, optionally modulating the active framebuffer.
 * Call after drawing the receiving solids/depth for this exact camera, before
 * nonreceiving solids/transparents. This is a low-level per-light draw primitive,
 * not yet the complete XML queue/illumination controller. It never draws the
 * caller's graph or dispatches its scene/object callbacks. Borrowed volumes,
 * materials, camera projection and target resources are not disposed or edited.
 * Camera/world caches can refresh as in an ordinary native render.
 *
 * The current framebuffer must already be bound and have at least eight stencil
 * bits. By default its stencil contents are cleared to zero within the current
 * scissor before counting; clearStencil=false intentionally accumulates counts.
 * Existing stencil contents cannot be recovered on success or error. Colour
 * modulation multiplies RGB only, preserving alpha and depth. Single-sample
 * unsigned WebGL2 attachments use a GPU colour snapshot and round to the nearest
 * integer, with ties to even. This includes the packed 10:10:10:2 XML formats.
 * Float32 attachments without native blending use a GPU colour snapshot with
 * Float32 multiplication. WebGL2 blits the active channel layout. WebGL1 copies
 * the active RGBA32F 2D image or cube face into a nearest texture and samples
 * the matching texel in window coordinates.
 * Raster/framebuffer,
 * stencil/depth/colour/blend/cull/polygon state and renderer options restore on
 * exit. Program/VAO/texture bindings follow normal renderer.render semantics.
 * Context loss can prevent GPU restoration. Callbacks replacing renderer methods
 * or changing framebuffer ownership during this primitive are not supported.
 *
 * CPU input/clip validation and owned allocation finish before the first clear
 * or draw. z-pass requires a volume wholly beyond the near plane; z-fail rejects
 * far-clipped finite closures unless depthClamp preserves them. Homogeneous
 * infinite streams auto-enable closure and conservatively select z-fail; they
 * currently require a perspective camera. Closure uses standard [0,1] depth
 * range and preserves the borrowed projection. WebGL2 and WebGL1 EXT_frag_depth
 * reconstruct fragment depth in the shader. WebGL1 without that extension
 * splits at the far plane and submits clamped clip coordinates, with standard
 * perspective or orthographic depth. World clipping planes affect the
 * receiving surfaces, not the closed counting volumes: fragment-discard clipping
 * would remove their caps. Counts temporarily suspend global/local clipping and
 * retain physical-world casters, like native shadow passes. Global clip planes
 * select z-fail conservatively, matching OGRE's custom-near-plane policy. Public
 * plane-array identity/local policy restore and nested native clipping clients
 * refresh the suspended parent's camera cache. Array/XR cameras still reject.
 * Full-screen modulation uses a separate unreflected camera so a mirror flips
 * volume winding once, but cannot cull the screen triangle. This primitive is
 * intended between complete phase renders; use renderOgreScene for nested source
 * callbacks so the parent native render is tracked before it starts.
 * @param {THREE.WebGLRenderer} renderer - Three.js r160 renderer/current target.
 * @param {THREE.Camera} camera - Same perspective/orthographic receiving camera.
 * @param {{volumes:object[]}} prepared - prepareOgreStencilShadowVolumes result.
 * @param {object} [options={}] - mode ('count' or default 'modulate'), algorithm
 * ('auto' default, 'zpass', 'zfail'), clearStencil (default true), colour (Color
 * or RGB triple, default [0.25,0.25,0.25], framebuffer multiplication factors),
 * depthClamp (default true for any homogeneous stream, otherwise false).
 * @returns {{algorithms:string[],volumeCount:number}} Actual per-volume plan.
 * @throws {OgreMaxError} Invalid settings, unavailable stencil or unsafe closure.
 * @throws {*} First draw/allocation/cleanup error; all cleanup steps attempted.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreStencilShadowRenderer.cpp
 */
export function renderOgreStencilShadowMask(renderer, camera, prepared, options = {}) {
  const plan = validateStencilShadowMask(renderer, camera, prepared, options);
  return withCameraClipping(renderer, () => drawStencilShadowMask(renderer, camera, plan));
}

/**
 * Execute one prevalidated stencil plan with closed, unclipped counting shells.
 * Borrowed receiving camera and clipping planes are unchanged; each screen draw
 * uses its own neutral camera. All owned allocations precede framebuffer writes.
 * @param {THREE.WebGLRenderer} renderer - Tracked native clipping client.
 * @param {THREE.Camera} camera - Receiving/reflected volume camera.
 * @param {object} plan - Synchronous validateStencilShadowMask result.
 * @returns {{algorithms:string[],volumeCount:number}} Actual count plan.
 * @throws {*} First execution/cleanup error after all releases are attempted.
 * @internal
 */
function drawStencilShadowMask(renderer, camera, plan) {
  const { mode, values, clear, entries, countingOptions, colourSnapshot, clipSpace } = plan;
  const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  const raster = captureFramebufferRaster(renderer), restoreFixed = captureStencilFramebuffer(renderer);
  const gl = renderer.getContext(), blit = colourSnapshot && !colourSnapshot.webgl1;
  const snapshotRead = blit ? gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) : null;
  const previous = { autoClear: renderer.autoClear, sortObjects: renderer.sortObjects,
    infoReset: renderer.info.autoReset, shadowEnabled: renderer.shadowMap.enabled,
    shadowAuto: renderer.shadowMap.autoUpdate, shadowNeeds: renderer.shadowMap.needsUpdate,
    planes: renderer.clippingPlanes, local: renderer.localClippingEnabled };
  const owned = [], counts = new Map(), scenes = [];
  let failed = false, failure;
  try {
    for (const algorithm of new Set(entries.map(entry => entry.algorithm))) {
      const counting = clipSpace ? createStencilCountingPasses(algorithm, stencilClipSpaceMaterial)
        : createOgreStencilCountingMaterials(algorithm, countingOptions);
      owned.push(() => counting.dispose()); counts.set(algorithm, counting.materials);
    }
    const projected = new Map();
    if (clipSpace) for (const geometry of new Set(entries.map(entry => entry.geometry))) {
      const copy = projectStencilClipSpace(geometry, camera);
      projected.set(geometry, copy); owned.push(() => copy.dispose());
    }
    // At most four native renders count any number of volumes. Each algorithm
    // keeps increment-before-decrement ordering and stable source shell order.
    // Scalar shell materials draw all groups as one closed volume.
    for (const [algorithm, materials] of counts) for (const material of materials) {
      const scene = new THREE.Scene();
      for (const entry of entries) if (entry.algorithm === algorithm) {
        const mesh = new THREE.Mesh(projected.get(entry.geometry) ?? entry.geometry, material);
        mesh.frustumCulled = false; mesh.layers.mask = camera.layers.mask; scene.add(mesh);
      }
      scenes.push({ scene, camera });
    }
    if (mode === 'modulate' && (!clear || entries.length)) {
      let snapshot;
      if (blit) {
        const buffer = createStencilColourSnapshot(colourSnapshot);
        owned.push(() => buffer.dispose());
        const source = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
        renderer.setRenderTarget(buffer);
        copyStencilColour(renderer, source, colourSnapshot);
        restoreFramebufferRaster(renderer, target, face, mip, raster);
        snapshot = buffer.texture;
      } else if (colourSnapshot) {
        snapshot = copyWebGL1StencilColour(renderer, colourSnapshot);
        owned.push(() => snapshot.dispose());
      }
      const geometry = new THREE.BufferGeometry(); owned.push(() => geometry.dispose());
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      const material = modulationMaterial(new THREE.Color().setRGB(...values), snapshot); owned.push(() => material.dispose());
      const scene = new THREE.Scene(), mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false; scene.add(mesh); scenes.push({ scene, camera: new THREE.Camera() });
    }
    renderer.autoClear = false; renderer.sortObjects = false; renderer.info.autoReset = false;
    renderer.shadowMap.enabled = false;
    renderer.clippingPlanes = []; renderer.localClippingEnabled = false;
    renderer.state.buffers.color.reset(); renderer.state.buffers.depth.reset(); renderer.state.buffers.stencil.reset();
    // Native setMaterial selects winding, but assumes BACK culling is bound.
    renderer.state.setCullFace(THREE.CullFaceBack);
    if (clear) {
      renderer.state.buffers.stencil.setMask(0xff); renderer.state.buffers.stencil.setClear(0);
      renderer.clear(false, false, true);
    }
    for (const draw of scenes) renderer.render(draw.scene, draw.camera);
  } catch (error) { failed = true; failure = error; }
  finally {
    const cleanup = [
      () => { renderer.clippingPlanes = previous.planes; },
      () => { renderer.localClippingEnabled = previous.local; },
      () => {
        renderer.autoClear = previous.autoClear; renderer.sortObjects = previous.sortObjects;
        renderer.info.autoReset = previous.infoReset; renderer.shadowMap.enabled = previous.shadowEnabled;
        renderer.shadowMap.autoUpdate = previous.shadowAuto; renderer.shadowMap.needsUpdate = previous.shadowNeeds;
      },
      () => restoreFramebufferRaster(renderer, target, face, mip, raster),
      ...(blit ? [() => {
        renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, snapshotRead);
      }] : []),
      restoreFixed,
      ...owned.reverse()
    ];
    for (const release of cleanup) {
      try { release(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
  }
  if (failed) throw failure;
  return { algorithms: entries.map(entry => entry.algorithm), volumeCount: entries.length };
}

/**
 * Validate a complete per-light stencil draw before any framebuffer clear/draw.
 * Shared by the primitive and scene controller so unsafe late lights reject
 * before the frame's receiving colours are rendered. Refreshes only camera
 * world/inverse caches; allocates CPU plan records but no owned GPU resources.
 * The validated plan is a snapshot, not permission to mutate its geometry,
 * camera, framebuffer or options before executing the draw primitive.
 * @param {THREE.WebGLRenderer} renderer - Current native renderer/attachment.
 * @param {THREE.Camera} camera - Receiving camera.
 * @param {object} prepared - Prepared owned world-volume collection.
 * @param {object} [options={}] - Same options as renderOgreStencilShadowMask.
 * @returns {object} Validated mode, colour factors, clear flag and volume entries.
 * @throws {OgreMaxError} Same preflight errors as the public primitive.
 * @internal
 */
export function validateStencilShadowMask(renderer, camera, prepared, options = {}) {
  check(renderer?.isWebGLRenderer && typeof renderer.render === 'function' && typeof renderer.getContext === 'function',
    'Stencil drawing requires a native WebGLRenderer', 'E_RUNTIME');
  check(camera?.isCamera && !camera.isArrayCamera && camera.coordinateSystem === THREE.WebGLCoordinateSystem,
    'Stencil drawing requires one WebGL camera', 'E_UNSUPPORTED');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['mode', 'algorithm', 'clearStencil', 'colour', 'depthClamp'].includes(key)), 'Invalid stencil draw options');
  const mode = options.mode ?? 'modulate', requested = options.algorithm ?? 'auto', clear = options.clearStencil ?? true;
  check(['count', 'modulate'].includes(mode) && ['auto', 'zpass', 'zfail'].includes(requested)
    && typeof clear === 'boolean', 'Invalid stencil drawing mode/algorithm/clear setting');
  const values = options.colour?.isColor ? options.colour.toArray() : options.colour ?? [0.25, 0.25, 0.25];
  check(Array.isArray(values) && values.length === 3 && Array.from(values).every(value => Number.isFinite(value) && value >= 0 && value <= 1),
    'Stencil modulation colour needs three finite factors in [0,1]', 'E_RANGE');
  check(Array.isArray(prepared?.volumes), 'Stencil drawing needs a prepared volume array');
  const homogeneous = Array.from(prepared.volumes).some(entry => entry?.geometry?.getAttribute?.('position')?.itemSize === 4);
  const depthClamp = options.depthClamp ?? homogeneous;
  check(typeof depthClamp === 'boolean', 'Invalid stencil depth clamp setting');
  check(!homogeneous || camera.isPerspectiveCamera, 'Homogeneous infinite stencil volumes require a perspective camera', 'E_UNSUPPORTED');
  check(!renderer.xr.enabled, 'Stencil closure with XR is not implemented', 'E_UNSUPPORTED');
  check(Array.isArray(renderer.clippingPlanes) && Array.from(renderer.clippingPlanes).every(plane =>
    plane?.isPlane && plane.normal?.isVector3 && plane.normal.lengthSq() > 0
    && plane.normal.toArray().every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value)))
    && Number.isFinite(plane.constant) && Number.isFinite(Math.fround(plane.constant))), 'Invalid stencil receiving clip planes', 'E_RANGE');
  const clipped = renderer.clippingPlanes.length > 0;
  check(!clipped || requested !== 'zpass', 'Clipped stencil receivers require z-fail counting', 'E_UNSUPPORTED');
  const gl = renderer.getContext();
  check(!gl.isContextLost() && gl.getParameter(gl.STENCIL_BITS) >= 8,
    'Current framebuffer needs an available eight-bit stencil attachment', 'E_RUNTIME');
  const webgl2 = Boolean(renderer.capabilities.isWebGL2), logarithmicDepthBuffer = Boolean(renderer.capabilities.logarithmicDepthBuffer);
  const clipSpace = depthClamp && !webgl2 && !renderer.extensions.has('EXT_frag_depth');
  const colourSnapshot = mode === 'modulate' && (!clear || prepared.volumes.length) ? stencilColourSnapshotPlan(renderer) : null;
  let logDepthFC = 0;
  if (depthClamp) {
    const range = gl.getParameter(gl.DEPTH_RANGE);
    check(range?.length === 2 && range[0] === 0 && range[1] === 1,
      'Stencil far closure requires standard zero-to-one depth range', 'E_UNSUPPORTED');
    if (logarithmicDepthBuffer && camera.isPerspectiveCamera) {
      check(!clipSpace || prepared.volumes.length === 0,
        'Logarithmic perspective stencil far closure requires WebGL2 or EXT_frag_depth', 'E_UNSUPPORTED');
      check(Number.isFinite(camera.far) && camera.far > 0, 'Logarithmic stencil depth requires finite camera far distance', 'E_RANGE');
      logDepthFC = 2 / (Math.log(camera.far + 1) / Math.LN2);
      check(Number.isFinite(Math.fround(logDepthFC)) && logDepthFC > 0, 'Stencil logarithmic depth coefficient overflow', 'E_RANGE');
    }
  }
  camera.updateWorldMatrix(true, false);
  check(camera.matrixWorldInverse.elements.every(value => Number.isFinite(Math.fround(value)))
    && camera.projectionMatrix.elements.every(value => Number.isFinite(Math.fround(value))),
    'Invalid stencil camera matrices', 'E_RANGE');
  // A raw OGRE reflection can have a singular eye/orientation carrier while its
  // independently prepared view remains invertible. The view is authoritative.
  for (const matrix of [camera.matrixWorldInverse, camera.projectionMatrix]) {
    const determinant = matrix.determinant();
    check(Number.isFinite(determinant) && determinant !== 0, 'Singular stencil camera transform/projection', 'E_RANGE');
  }
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const entries = Array.from(prepared.volumes).map(entry => ({ geometry: entry?.geometry,
    algorithm: volumeAlgorithm(entry?.geometry, projection, clipped ? 'zfail' : requested, depthClamp) }));
  return { mode, values, clear, entries, colourSnapshot, clipSpace, countingOptions: { depthClamp, webgl2, logarithmicDepthBuffer,
    perspective: Boolean(camera.isPerspectiveCamera), logDepthFC } };
}
