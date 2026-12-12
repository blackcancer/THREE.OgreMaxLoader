import { ordinaryLens, resliceMirror } from './oblique-projection.js';
import { check } from './xml.js';
import { registerSceneRenderer } from './scene-renderer.js';
import { renderOgreStencilAdditiveScene, renderOgreStencilAdditiveViewport, renderOgreStencilModulativeScene } from './stencil-scene.js';
import { setOgreInfinitePerspectiveDepth } from './camera.js';

/**
 * Apply the Ogre SceneManager's stencil far-distance override for a single
 * perspective frame. The camera identity, view and lateral projection rows
 * remain available to native callbacks and mirrored RTTs. Restore both matrix
 * objects in place on return, including nested frames and failed draws.
 * Custom oblique depth rows keep their own projection contract. With Three.js
 * logarithmic depth, use a finite reference beyond the Float32 vertex domain
 * so native materials and counting passes share a usable depth encoding.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the depth encoding.
 * @param {THREE.Camera} camera - Perspective or orthographic receiving camera.
 * @param {Function} draw - Synchronous XML stencil frame.
 * @returns {*} The callback result.
 * @throws {*} Invalid near distance or the original callback failure.
 * @see https://github.com/OGRECave/ogre/blob/master/OgreMain/src/OgreSceneManager.cpp
 * @internal
 */
function withInfiniteStencilFar(renderer, camera, draw) {
  if (!camera.isPerspectiveCamera || camera.isArrayCamera) return draw();
  const projection = camera.projectionMatrix, inverse = camera.projectionMatrixInverse;
  const lens = ordinaryLens(camera);
  const e = lens.elements;
  if (e[2] !== 0 || e[6] !== 0 || e[3] !== 0 || e[7] !== 0 || e[11] !== -1 || e[15] !== 0) return draw();
  check(Number.isFinite(Math.fround(2 * camera.near)) && Math.fround(camera.near) > 0,
    'Infinite stencil perspective projection needs a positive finite near distance', 'E_RANGE');
  const savedProjection = projection.clone(), savedInverse = inverse.clone(), far = camera.far;
  try {
    // r160 computes its shader coefficient from far. Infinity would upload zero.
    camera.far = renderer.capabilities?.logarithmicDepthBuffer ? 2 ** 128 : Infinity;
    projection.copy(lens);
    setOgreInfinitePerspectiveDepth(camera);
    const depth = resliceMirror(camera, projection);
    if (depth) {
      projection.copy(depth.projection);
      inverse.copy(projection).invert();
    }
    return draw();
  } finally {
    camera.far = far;
    projection.copy(savedProjection);
    inverse.copy(savedInverse);
  }
}

/**
 * Activate an XML stencil technique's real complete-frame implementation.
 * Source values have already passed environment preflight and unit conversion.
 * Runtime overrides use the public controller's explicit policy; no source DOM
 * or callback text becomes executable. Perspective views default to the source
 * infinite-far projection and homogeneous closure. Orthographic views retain
 * their source projection and finite volumes. OgreMax finite views select the
 * historical hardware extrusion arithmetic, with explicit policy overrides.
 * The latter is not general orthographic-infinite parity. Device/material/clip
 * capabilities validate when rendering; no renderer or GPU allocation is needed
 * at XML load. Texture-only selfShadow/setup/map settings have no stencil effect.
 * The public entry is root.userData.renderOgreScene or exported renderOgreScene.
 * Ordinary renderer.render rejects through the private route's source guard.
 * @param {THREE.Scene} root - Current imported graph.
 * @param {object} configuration - technique, colour, converted farDistance/units,
 * flag ogreMax for the historical OgreMax finite extrusion policy and
 * optional captured factories {volume,illumination}. Factories are trusted
 * JavaScript adapters; their identities persist for XML frames and RTT updates.
 * @returns {void}
 * @throws {OgreMaxError} Invalid trusted configuration or runtime render policy.
 * @internal
 */
export function installStencilScene(root, configuration) {
  const { technique, colour, farDistance, units, ogreMax = false, factories = {} } = configuration;
  check(['stenciladditive', 'stencilmodulative'].includes(technique)
    && colour?.isColor && Number.isFinite(farDistance) && farDistance >= 0
    && Number.isFinite(units) && units > 0 && typeof ogreMax === 'boolean', 'Invalid XML stencil configuration');
  check(factories && typeof factories === 'object' && !Array.isArray(factories)
    && Object.keys(factories).every(key => ['volume', 'illumination'].includes(key))
    && Object.values(factories).every(factory => factory === undefined || typeof factory === 'function'),
  'Invalid XML stencil factories', 'E_FACTORY');
  const volumeFactory = factories.volume, illuminationFactory = factories.illumination;
  const tint = colour.clone();
  const additive = technique === 'stenciladditive';
  registerSceneRenderer(root, (renderer, camera, options, viewport) => {
    const defaults = { extrusion: camera.isPerspectiveCamera ? 'infinite' : 'finite', depthClamp: true,
      finiteExtrusionPolicy: ogreMax ? 'ogremax-hardware' : 'bounds', farDistance,
      ...(volumeFactory ? { volumeFactory } : {}),
      ...(additive ? (illuminationFactory ? { illuminationFactory } : {}) : { colour: tint }) };
    const settings = { ...defaults, ...options };
    const draw = () => {
      if (!additive) return renderOgreStencilModulativeScene(renderer, root, camera, settings);
      if (viewport) return renderOgreStencilAdditiveViewport(renderer, root, camera, settings);
      return renderOgreStencilAdditiveScene(renderer, root, camera,
        { copyDepth: Boolean(renderer.getRenderTarget()?.depthTexture), ...settings });
    };
    return settings.extrusion === 'infinite' ? withInfiniteStencilFar(renderer, camera, draw) : draw();
  });
  root.userData.configureOgreShadows = (renderer, camera) => {
    check(renderer?.isWebGLRenderer && camera?.isCamera, 'XML stencil configuration requires a WebGL renderer and camera');
    return Object.freeze({ technique, farDistance, colour: tint.clone() });
  };
}
