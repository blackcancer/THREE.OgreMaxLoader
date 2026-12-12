import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Capture fixed-function state changed by native stencil/counting draws.
 * Read actual GL state, not material settings; callers may have separate front
 * and back stencil functions or per-channel colour masks. Buffer-local reset
 * methods invalidate their caches without rebinding/resetting the framebuffer.
 * Program, texture and VAO bindings follow ordinary renderer.render semantics,
 * not an arbitrary external GL application's complete context transaction.
 * @param {THREE.WebGLRenderer} renderer - Three.js r160 renderer.
 * @returns {function():void} Idempotent fixed-function restoration.
 * @throws {OgreMaxError} E_RUNTIME for a lost context or unsupported state hooks.
 * @internal
 */
export function captureStencilFramebuffer(renderer) {
  const gl = renderer.getContext(), state = renderer.state;
  check(state?.buffers?.stencil?.reset && state.buffers.color.reset && state.buffers.depth.reset
    && state.setBlending && state.setCullFace && state.setFlipSided && state.setPolygonOffset,
  'Stencil drawing requires Three.js r160 state hooks', 'E_RUNTIME');
  check(!gl.isContextLost(), 'Stencil framebuffer context is lost', 'E_RUNTIME');
  const read = name => gl.getParameter(gl[name]);
  const saved = Object.fromEntries([
    'COLOR_WRITEMASK', 'COLOR_CLEAR_VALUE', 'DEPTH_TEST', 'DEPTH_WRITEMASK', 'DEPTH_FUNC', 'DEPTH_CLEAR_VALUE',
    'STENCIL_TEST', 'STENCIL_CLEAR_VALUE', 'STENCIL_WRITEMASK', 'STENCIL_FUNC', 'STENCIL_REF', 'STENCIL_VALUE_MASK',
    'STENCIL_FAIL', 'STENCIL_PASS_DEPTH_FAIL', 'STENCIL_PASS_DEPTH_PASS',
    'STENCIL_BACK_WRITEMASK', 'STENCIL_BACK_FUNC', 'STENCIL_BACK_REF', 'STENCIL_BACK_VALUE_MASK',
    'STENCIL_BACK_FAIL', 'STENCIL_BACK_PASS_DEPTH_FAIL', 'STENCIL_BACK_PASS_DEPTH_PASS',
    'BLEND', 'BLEND_EQUATION_RGB', 'BLEND_EQUATION_ALPHA', 'BLEND_SRC_RGB', 'BLEND_DST_RGB',
    'BLEND_SRC_ALPHA', 'BLEND_DST_ALPHA', 'BLEND_COLOR', 'CULL_FACE', 'CULL_FACE_MODE', 'FRONT_FACE',
    'POLYGON_OFFSET_FILL', 'POLYGON_OFFSET_FACTOR', 'POLYGON_OFFSET_UNITS', 'SAMPLE_ALPHA_TO_COVERAGE'
  ].map(name => [name, read(name)]));
  check(!gl.isContextLost() && Object.values(saved).every(value => value !== null),
    'Cannot capture stencil framebuffer state', 'E_RUNTIME');
  const depths = new Map([
    [gl.NEVER, THREE.NeverDepth], [gl.ALWAYS, THREE.AlwaysDepth], [gl.LESS, THREE.LessDepth],
    [gl.LEQUAL, THREE.LessEqualDepth], [gl.EQUAL, THREE.EqualDepth], [gl.GEQUAL, THREE.GreaterEqualDepth],
    [gl.GREATER, THREE.GreaterDepth], [gl.NOTEQUAL, THREE.NotEqualDepth]
  ]);
  const equations = new Map([[gl.FUNC_ADD, THREE.AddEquation], [gl.FUNC_SUBTRACT, THREE.SubtractEquation],
    [gl.FUNC_REVERSE_SUBTRACT, THREE.ReverseSubtractEquation], [0x8007, THREE.MinEquation], [0x8008, THREE.MaxEquation]]);
  const factors = new Map([
    [gl.ZERO, THREE.ZeroFactor], [gl.ONE, THREE.OneFactor], [gl.SRC_COLOR, THREE.SrcColorFactor],
    [gl.ONE_MINUS_SRC_COLOR, THREE.OneMinusSrcColorFactor], [gl.DST_COLOR, THREE.DstColorFactor],
    [gl.ONE_MINUS_DST_COLOR, THREE.OneMinusDstColorFactor], [gl.SRC_ALPHA, THREE.SrcAlphaFactor],
    [gl.ONE_MINUS_SRC_ALPHA, THREE.OneMinusSrcAlphaFactor], [gl.DST_ALPHA, THREE.DstAlphaFactor],
    [gl.ONE_MINUS_DST_ALPHA, THREE.OneMinusDstAlphaFactor], [gl.SRC_ALPHA_SATURATE, THREE.SrcAlphaSaturateFactor],
    [gl.CONSTANT_COLOR, THREE.ConstantColorFactor], [gl.ONE_MINUS_CONSTANT_COLOR, THREE.OneMinusConstantColorFactor],
    [gl.CONSTANT_ALPHA, THREE.ConstantAlphaFactor], [gl.ONE_MINUS_CONSTANT_ALPHA, THREE.OneMinusConstantAlphaFactor]
  ]);
  const blendColour = new THREE.Color().setRGB(...saved.BLEND_COLOR.slice(0, 3));
  let restored = false;
  return () => {
    if (restored) return; restored = true;
    const { color, depth, stencil } = state.buffers;
    color.reset(); depth.reset(); stencil.reset();
    // Channel/separate-face settings cannot be represented by r160 material
    // setters. Restore them directly with invalidated local caches so the next
    // native draw cannot mistake a one-face/one-channel state for a whole mask.
    gl.colorMask(...saved.COLOR_WRITEMASK);
    color.setClear(...saved.COLOR_CLEAR_VALUE, false);
    depth.setTest(saved.DEPTH_TEST); depth.setMask(saved.DEPTH_WRITEMASK);
    depth.setFunc(depths.get(saved.DEPTH_FUNC)); depth.setClear(saved.DEPTH_CLEAR_VALUE);
    stencil.setTest(saved.STENCIL_TEST); stencil.setClear(saved.STENCIL_CLEAR_VALUE);
    for (const [face, prefix] of [[gl.FRONT, 'STENCIL_'], [gl.BACK, 'STENCIL_BACK_']]) {
      gl.stencilMaskSeparate(face, saved[`${prefix}WRITEMASK`]);
      gl.stencilFuncSeparate(face, saved[`${prefix}FUNC`], saved[`${prefix}REF`], saved[`${prefix}VALUE_MASK`]);
      gl.stencilOpSeparate(face, saved[`${prefix}FAIL`], saved[`${prefix}PASS_DEPTH_FAIL`], saved[`${prefix}PASS_DEPTH_PASS`]);
    }
    // Even a disabled blend retains its equations/factors for later enablement.
    state.setBlending(THREE.CustomBlending, equations.get(saved.BLEND_EQUATION_RGB),
      factors.get(saved.BLEND_SRC_RGB), factors.get(saved.BLEND_DST_RGB), equations.get(saved.BLEND_EQUATION_ALPHA),
      factors.get(saved.BLEND_SRC_ALPHA), factors.get(saved.BLEND_DST_ALPHA), blendColour, saved.BLEND_COLOR[3], false);
    if (!saved.BLEND) state.setBlending(THREE.NoBlending);
    state.setCullFace(saved.CULL_FACE_MODE === gl.FRONT ? THREE.CullFaceFront
      : saved.CULL_FACE_MODE === gl.FRONT_AND_BACK ? THREE.CullFaceFrontBack : THREE.CullFaceBack);
    if (!saved.CULL_FACE) state.disable(gl.CULL_FACE);
    state.setFlipSided(saved.FRONT_FACE === gl.CW);
    // Set the retained numeric offset even if offsetting itself was disabled.
    state.setPolygonOffset(true, saved.POLYGON_OFFSET_FACTOR, saved.POLYGON_OFFSET_UNITS);
    if (!saved.POLYGON_OFFSET_FILL) state.setPolygonOffset(false, saved.POLYGON_OFFSET_FACTOR, saved.POLYGON_OFFSET_UNITS);
    if (saved.SAMPLE_ALPHA_TO_COVERAGE) state.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    else state.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  };
}
