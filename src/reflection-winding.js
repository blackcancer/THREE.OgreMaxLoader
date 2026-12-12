import { check } from './xml.js';

const scopes = new WeakMap();

/**
 * Render one reflected camera with camera-specific Three.js r160 face winding.
 * OGRE marks each active camera reflected; it does not invert all draws made
 * during a reflection callback. Wrap renderBufferDirect, whose first argument
 * identifies the actual draw camera, rather than leaving setMaterial inverted
 * for an entire render. The material-state method is changed only during a
 * buffer draw and always restored, including shader-compile or draw failures.
 * A shared per-renderer scope tracks nested reflected cameras with reference
 * counts: different reflections invert once, ordinary nested cameras do not,
 * and re-entering the same camera cannot unregister the outer render early.
 * The outermost scope restores both original methods and releases its record.
 * Existing method receivers, all buffer arguments and return values survive.
 * No materials, render targets, clipping planes or camera transforms are edited.
 * Nested callers remain responsible for their own framebuffer/clipping state.
 * This is synchronous, like WebGLRenderer.render; async callbacks are not awaited.
 * @param {THREE.WebGLRenderer} renderer - r160 renderer with material/buffer hooks.
 * @param {THREE.Scene} scene - Scene to draw without substituting its callbacks.
 * @param {THREE.Camera} camera - Camera reflected for this synchronous render.
 * @param {Function} [work] - Optional synchronous complete-frame dispatcher;
 * defaults to renderer.render(scene,camera). Camera-specific winding applies to
 * internal phase draws without inverting unrelated output/mask cameras.
 * @returns {*} Original renderer.render return value.
 * @throws {OgreMaxError} E_RUNTIME for missing renderer hooks or camera.
 * @throws {Error} Original rendering errors, after scope/hook restoration.
 */
export function renderWithReflectionWinding(renderer, scene, camera, work) {
  check(typeof renderer?.renderBufferDirect === 'function' && typeof renderer.state?.setMaterial === 'function',
    'Reflection requires Three.js material and buffer state', 'E_RUNTIME');
  check(camera?.isCamera, 'Reflection winding requires a camera', 'E_RUNTIME');
  check(work === undefined || typeof work === 'function', 'Reflection work must be a synchronous function', 'E_RUNTIME');
  let scope = scopes.get(renderer);
  if (!scope) {
    const state = renderer.state, material = state.setMaterial, buffer = renderer.renderBufferDirect;
    scope = { cameras: new Map(), state, material, buffer };
    const reflectedMaterial = function (materialValue, frontFaceCW) { return material.call(this, materialValue, !frontFaceCW); };
    renderer.renderBufferDirect = function (drawCamera, ...args) {
      const previous = state.setMaterial;
      state.setMaterial = scope.cameras.has(drawCamera) ? reflectedMaterial : material;
      try { return buffer.call(this, drawCamera, ...args); } finally { state.setMaterial = previous; }
    };
    scopes.set(renderer, scope);
  }
  scope.cameras.set(camera, (scope.cameras.get(camera) || 0) + 1);
  try { return work ? work() : renderer.render(scene, camera); } finally {
    const count = scope.cameras.get(camera);
    if (count > 1) scope.cameras.set(camera, count - 1);
    else scope.cameras.delete(camera);
    if (scope.cameras.size === 0) {
      renderer.renderBufferDirect = scope.buffer;
      scope.state.setMaterial = scope.material;
      scopes.delete(renderer);
    }
  }
}
