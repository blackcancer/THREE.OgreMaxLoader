import { attemptResourceRestore } from './resource-lifecycle.js';
import { check } from './xml.js';

const backgrounds = new WeakMap();

/**
 * Associate the source alpha with the imported Color identity. An application
 * can replace the background and use the standard Three.js background policy.
 * @param {THREE.Color} colour - Owned XML background colour.
 * @param {number} alpha - Validated source alpha in [0,1].
 * @returns {THREE.Color} The same colour for Scene.background.
 * @internal
 */
export function withBackgroundAlpha(colour, alpha) {
  backgrounds.set(colour, { colour, alpha });
  return colour;
}

/**
 * Render a scene phase with the XML background's alpha. Three.js r160 reads a
 * solid background's colour immediately before setting its clear state, always
 * with alpha one. Tag that specific read so nested RTT/custom clears retain their
 * own values. The native background still selects the colour space and clear
 * flags. Offscreen targets store straight RGBA. A direct canvas clear follows
 * the context's premultiplication convention. Restore the original background
 * identity unless the application replaced it during the draw.
 * @param {THREE.WebGLRenderer} renderer - Destination renderer.
 * @param {THREE.Scene} scene - Scene about to enter its native background phase.
 * @param {THREE.Camera} camera - Active render view.
 * @returns {*} Native render result.
 * @throws {*} First draw or restoration failure.
 * @see https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLBackground.js
 * @internal
 */
export function renderOgreBackground(renderer, scene, camera) {
  const background = scene.background, source = backgrounds.get(background);
  if (!renderer.isWebGLRenderer || !source || source.alpha === 1) return renderer.render(scene, camera);
  const gl = renderer.getContext(), state = renderer.state.buffers.color;
  const original = state.setClear, saved = gl.getParameter(gl.COLOR_CLEAR_VALUE);
  check(saved?.length === 4, 'Cannot capture the OgreMax background clear state', 'E_RUNTIME');
  let tagged = false, applied = false, failed = false, failure, value;
  const active = background.clone();
  backgrounds.set(active, source);
  active.getRGB = function (target, colourSpace) {
    const colour = source.colour.getRGB(target, colourSpace);
    tagged = true;
    return colour;
  };
  const setClear = function (r, g, b, a, premultiplied) {
    if (!tagged || a !== 1) return original.call(this, r, g, b, a, premultiplied);
    tagged = false;
    applied = true;
    return original.call(this, r, g, b, source.alpha, renderer.getRenderTarget() === null && premultiplied);
  };
  try {
    scene.background = active;
    state.setClear = setClear;
    value = renderer.render(scene, camera);
  } catch (error) { failed = true; failure = error; }
  for (const restore of [
    () => { if (scene.background === active) scene.background = background; },
    () => { if (state.setClear === setClear) state.setClear = original; },
    () => { if (applied) original.call(state, ...saved, false); }
  ]) {
    if (failed) attemptResourceRestore(scene, restore);
    else try { restore(); } catch (error) { failed = true; failure = error; }
  }
  if (failed) throw failure;
  return value;
}
