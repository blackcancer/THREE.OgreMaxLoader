import { check } from './xml.js';

/**
 * @typedef {object} OgreSourceRenderWindow
 * @property {number} [width] Positive width in pixels, paired with height.
 * @property {number} [height] Positive height in pixels, paired with width.
 * @property {number} [colourDepth=32] Positive unsigned source colour depth in bits.
 */

/**
 * Source OGRE render windows and capabilities used when interpreting scene XML.
 * Window sizes are physical pixels. An omitted size is permitted when hardware
 * RTT support makes the window bound irrelevant. This is application input,
 * independent of the WebGL context that eventually displays the scene.
 * @typedef {object} OgreSourceRenderSystem
 * @property {string} [name='OpenGL'] Source RenderSystem name. The case-sensitive
 * substring GL selects PF_FLOAT16_R for depth shadows, otherwise PF_FLOAT32_R.
 * @property {'gl3plus'|'ogre1.8-gl'} [textureBackend='gl3plus'] Source colour
 * attachment and sampler conventions for OgreMax XML render textures.
 * @property {object} [shadowTextureCountPerLightType] Enable the source texture
 * budget. An empty object requests OGRE's one texture per light. Explicit
 * counts apply to integrated PSSM techniques. Omit for one atlas per light.
 * @property {number} [shadowTextureCountPerLightType.directional=1] Directional tiles.
 * @property {number} [shadowTextureCountPerLightType.spot=1] Spotlight tiles.
 * @property {number} [shadowTextureCountPerLightType.point=1] Point light tiles.
 * @property {OgreSourceRenderWindow[]} [windows]
 * Ordered windows. Colour depth defaults to 32 bits for each window.
 * @property {boolean} [hardwareRenderToTexture=true] Source RSC_HWRENDER_TO_TEXTURE.
 * @property {boolean} [nonPowerOfTwoTextures=true] Source RSC_NON_POWER_OF_2_TEXTURES.
 */

/**
 * Snapshot SceneManager's PSSM iteration limits without retaining user objects.
 * Only positive counts fit the source reader's nonempty per-light bindings.
 * @param {object} [counts] - Optional source manager settings, keyed by light type.
 * @returns {object|undefined} Frozen quotas or the existing atlas allocation policy.
 * @throws {OgreMaxError} E_FORMAT for invalid keys or E_RANGE for invalid counts.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/OgreMain/include/OgreSceneManager.h#L2854
 * @internal
 */
function snapshotShadowCounts(counts) {
  if (counts === undefined) return undefined;
  check(counts && typeof counts === 'object' && !Array.isArray(counts), 'Invalid shadowTextureCountPerLightType', 'E_FORMAT');
  const result = { directional: 1, spot: 1, point: 1 };
  for (const [type, value] of Object.entries(counts)) {
    check(Object.hasOwn(result, type), 'Unknown shadow light type ' + type, 'E_FORMAT');
    check(Number.isInteger(value) && value >= 1 && value <= 65535, 'Shadow textures per light must be in 1..65535', 'E_RANGE');
    result[type] = value;
  }
  return Object.freeze(result);
}

/**
 * Reduce the source window iterator to the two values actually consumed by
 * OgreMaxScene. Colour depth takes the minimum across all windows, starting
 * at 32 bits. The software shadow path assigns its size bound on each iteration,
 * so the last window wins. Keep no borrowed references across asynchronous I/O.
 * @param {OgreSourceRenderSystem} [source] - Source device description.
 * @returns {{pixelFormat:string,textureBackend:string,shadowTextureCountPerLightType:(object|undefined),shadowDepthBits:number,shadowLimit:number,nonPowerOfTwoTextures:boolean}}
 * Immutable defaults for one resource operation.
 * @throws {OgreMaxError} E_FORMAT for invalid fields or E_RANGE for bad dimensions.
 * @internal
 */
export function snapshotSourceRenderSystem(source = {}) {
  check(source && typeof source === 'object' && !Array.isArray(source), 'Invalid sourceRenderSystem', 'E_FORMAT');
  const { textureBackend = 'gl3plus' } = source;
  check(['gl3plus', 'ogre1.8-gl'].includes(textureBackend), 'Invalid source texture backend', 'E_FORMAT');
  const { name = 'OpenGL', windows = [], hardwareRenderToTexture = true, nonPowerOfTwoTextures = true } = source;
  check(typeof name === 'string' && name.trim(), 'Invalid source render system name', 'E_FORMAT');
  check(Array.isArray(windows) && typeof hardwareRenderToTexture === 'boolean' &&
    typeof nonPowerOfTwoTextures === 'boolean', 'Invalid source render capabilities', 'E_FORMAT');
  for (const key of Object.keys(source)) {
    check(['name', 'textureBackend', 'shadowTextureCountPerLightType', 'windows', 'hardwareRenderToTexture', 'nonPowerOfTwoTextures'].includes(key),
      'Unknown sourceRenderSystem field ' + key, 'E_FORMAT');
  }
  const shadowTextureCountPerLightType = snapshotShadowCounts(source.shadowTextureCountPerLightType);
  let bits = 32, limit = 4096;
  for (const window of windows) {
    check(window && typeof window === 'object' && !Array.isArray(window), 'Invalid source render window', 'E_FORMAT');
    for (const key of Object.keys(window)) {
      check(['width', 'height', 'colourDepth'].includes(key), 'Unknown source window field ' + key, 'E_FORMAT');
    }
    const { colourDepth = 32, width, height } = window;
    check(Number.isInteger(colourDepth) && colourDepth > 0 && colourDepth <= 0xffffffff,
      'Source colour depth must be a positive unsigned integer', 'E_RANGE');
    bits = Math.min(bits, colourDepth);
    if (!hardwareRenderToTexture || width !== undefined || height !== undefined) {
      check([width, height].every(value => Number.isInteger(value) && value > 0 && value <= 0x7fffffff),
        'Source window dimensions must both be positive signed integers', 'E_RANGE');
      limit = Math.min(width, height);
    }
  }
  return Object.freeze({ textureBackend, shadowTextureCountPerLightType, pixelFormat: bits === 16 ? 'A4R4G4B4' : 'A8R8G8B8',
    shadowDepthBits: name.includes('GL') ? 16 : 32,
    shadowLimit: hardwareRenderToTexture ? Infinity : limit, nonPowerOfTwoTextures });
}

/**
 * Apply source window clipping before the optional power-of-two reduction.
 * The validated XML uint16 range makes the integer leading-zero count exact,
 * including the two neighbours of each power of two.
 * @param {number} size - Last effective XML shadowTextures size in pixels.
 * @param {object} [system] - Captured source settings for this operation.
 * @returns {number} Requested size for projection fitting and atlas allocation.
 * @internal
 */
export function sourceShadowSize(size, system) {
  if (!system) return size;
  const limited = Math.min(size, system.shadowLimit);
  return system.nonPowerOfTwoTextures ? limited : 2 ** (31 - Math.clz32(limited));
}

/**
 * Apply GLPixelUtil::optionalPO2 to each active allocation axis. Source camera
 * callbacks read the original positive GLsizei values. Unused dimensions do
 * not contribute to rounding or overflow. Shadow maps have a separate rule.
 * @param {'1d'|'2d'|'3d'|'cubic'} kind - Validated target shape.
 * @param {number} width - Positive XML width.
 * @param {number} height - Positive XML height.
 * @param {number} depth - Positive XML layer count.
 * @param {object} [system] - Captured source settings for this operation.
 * @returns {{width:number,height:number,depth:number}} Initial native dimensions.
 * @throws {OgreMaxError} E_RANGE if an expanded axis exceeds signed GLsizei.
 * @see https://github.com/OGRECave/ogre/blob/v1-8-1/RenderSystems/GL/src/OgreGLTexture.cpp#L116
 * @internal
 */
export function sourceTextureSize(kind, width, height, depth, system) {
  const size = value => {
    if (system?.nonPowerOfTwoTextures !== false) return value;
    const expanded = 2 ** (32 - Math.clz32(value - 1));
    check(expanded <= 0x7fffffff, 'Expanded render texture dimension exceeds GLsizei', 'E_RANGE');
    return expanded;
  };
  return { width: size(width), height: kind === '1d' ? 1 : size(height), depth: kind === '3d' ? size(depth) : 1 };
}
