import { attr, bool, check, children, integer, number } from './xml.js';
import { pssmSplitPoint } from './pssm-shadow.js';

/**
 * Fields read by the recovered OgreMax camera-setup reader. Names are
 * case-sensitive; values of type are lowercased without trimming. Uniform/plane setups
 * ignore focus controls, as the reader does, but explicit scalar tokens still
 * validate before resource effects, including overwritten setup definitions.
 * @type {string[]}
 * @internal
 */
export const shadowCameraFields = ['type', 'useAggressiveFocusRegion',
  'useSimpleOptimalAdjust', 'optimalAdjustFactor', 'lightDirectionThreshold',
  'planeX', 'planeY', 'planeZ', 'planeD', 'splitCount', 'splitNearDistance',
  'splitFarDistance', 'splitReduction', 'splitPadding'];

/**
 * Decode the scene shadow technique before device, texture or material work.
 * The reader leaves ShadowParameters' initial none value when the technique
 * attribute is missing or empty. Supplied names are case-insensitive.
 * @param {Element|undefined} source - Scene shadows declaration.
 * @returns {string} Validated source technique name.
 * @throws {OgreMaxError} E_UNSUPPORTED for an unknown technique.
 * @internal
 */
export function shadowTechnique(source) {
  const name = (attr(source, 'technique') || 'none').toLowerCase();
  check(['none', 'stenciladditive', 'stencilmodulative', 'textureadditive', 'textureadditiveintegrated',
    'texturemodulative', 'texturemodulativeintegrated'].includes(name), 'Unknown shadow rendering technique', 'E_UNSUPPORTED');
  return name;
}

/**
 * Read the final shadow material dependencies used by the Three.js renderer.
 * Every shadowTextures block sets both names, including empty resets. Stencil
 * and disabled techniques use no script; integrated modes use only the caster.
 * @param {Element} source - Validated XML shadows declaration.
 * @param {string} [technique] - Prevalidated selected source technique.
 * @returns {{casterName:string,receiverName:string}} Material library names.
 * @internal
 */
export function shadowMaterialNames(source, technique = shadowTechnique(source)) {
  const texture = children(source, 'shadowTextures').at(-1);
  return {
    casterName: technique.startsWith('texture') ? attr(texture, 'shadowCasterMaterial') : '',
    receiverName: ['textureadditive', 'texturemodulative'].includes(technique) ? attr(texture, 'shadowReceiverMaterial') : ''
  };
}

/**
 * Read the texture settings in XML order before requesting material scripts.
 * Each child inherits numeric settings and replaces both material names.
 * SceneManager::setShadowTextureSettings receives unsigned short dimensions
 * and count. Reject narrowing and zero-sized tiles. Count zero is legal.
 * Validate the source Real range while retaining the bridge's double precision
 * until projection and GPU uniform conversion. Only automatic modulative
 * receivers consume the fade interval. A custom receiver owns its equation.
 * @param {Element} source - One shadows block or isolated shadowTextures child, never mutated.
 * @returns {{technique:string,farDistance:number,size:number,count:number,
 * offset:number,fadeStart:number,fadeEnd:number,casterName:string,receiverName:string}}
 * Independent effective texture settings for this block.
 * @throws {OgreMaxError} Invalid technique, scalar, size, budget or fade interval.
 * @internal
 */
export function shadowTextureDescription(source) {
  const technique = shadowTechnique(source);
  const names = shadowMaterialNames(source, technique);
  const scalar = (node, field, fallback) => {
    const value = number(node, field, fallback);
    check(Number.isFinite(Math.fround(value)), `Shadow ${field} exceeds Float32 range`, 'E_RANGE');
    return value;
  };
  const farDistance = scalar(source, 'farDistance', 0);
  check(farDistance >= 0, 'Shadow far distance must be nonnegative', 'E_RANGE');
  let size = 512, count = 2, offset = 0.6, fadeStart = 0.7, fadeEnd = 0.9;
  const textures = source.nodeName === 'shadowTextures' ? [source] : children(source, 'shadowTextures');
  for (const texture of textures) {
    size = integer(texture, 'size', size);
    count = integer(texture, 'count', count);
    check(size > 0 && size <= 65535, 'Shadow texture size must be in 1..65535', 'E_RANGE');
    check(count <= 65535, 'Shadow texture count must be in 0..65535', 'E_RANGE');
    offset = scalar(texture, 'offset', offset);
    fadeStart = scalar(texture, 'fadeStart', fadeStart);
    fadeEnd = scalar(texture, 'fadeEnd', fadeEnd);
  }
  if (technique === 'texturemodulative' && !names.receiverName) {
    check(fadeEnd > fadeStart, 'Shadow fade end must exceed start');
  }
  return { technique, farDistance, size, count, offset, fadeStart, fadeEnd, ...names };
}

/**
 * Decode one camera setup into detached, immutable CPU policy.
 * No child means the scene-manager uniform default. A present child with no
 * type selects LiSPSM; an explicitly empty type selects uniform. The recovered
 * 2010 reader sets the adjustment factor to zero in simple mode, even when an
 * explicit factor is supplied: zero disables the perspective warp, not focusing.
 * Complex mode defaults to 0.1. This differs from the 2008 reader's unconfigured
 * LiSPSM constructor (0.1 in simple mode); it is not an inferred exporter version.
 * Float32 scalar conversion follows OGRE Real and rejects overflow. Plane fields
 * are validated here but resolved by the scene's up-axis/conversion owner.
 * Unknown attributes and unsupported setup types reject in both strict modes.
 * @param {Element|undefined} source Immutable direct shadowCameraSetup child.
 * @param {object} [context] - Operation dialect and scene boolean policy.
 * @returns {{type:string, aggressiveFocus:boolean, simpleOptimalAdjust:boolean,
 * optimalAdjustFactor:number, lightDirectionThreshold:number,
 * plane:Object<string,number>, splitCount:number, splitNearDistance:number,
 * splitFarDistance:number, splitReduction:number, splitPadding:number}}
 * Frozen policy and supplied child coefficients. PSSM values remain scalar;
 * device preflight precedes allocation/iteration over the requested split count.
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown fields/setup; E_FORMAT for
 * malformed booleans/numbers; E_RANGE for Float32 overflow.
 * @see https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp
 * @internal
 */
export function shadowCameraDescription(source, context) {
  for (const field of Array.from(source?.attributes ?? [])) {
    check(shadowCameraFields.includes(field.name), `Unknown shadow camera setup attribute: ${field.name}`, 'E_UNSUPPORTED');
  }
  const type = source ? (attr(source, 'type', 'lispsm').toLowerCase() || 'uniform') : 'uniform';
  check(['uniform', 'uniformfocused', 'planeoptimal', 'lispsm', 'pssm'].includes(type),
    `Shadow camera setup not yet implemented: ${type}`, 'E_UNSUPPORTED');
  const aggressiveFocus = bool(source, 'useAggressiveFocusRegion', true, context);
  const simpleOptimalAdjust = bool(source, 'useSimpleOptimalAdjust', true, context);
  /** Read one finite OGRE Real without silently retaining a Float64 overflow. */
  const scalar = (name, fallback) => {
    const value = Math.fround(number(source, name, fallback));
    check(Number.isFinite(value), `Shadow camera ${name} overflows Float32`, 'E_RANGE');
    return value;
  };
  const adjustment = scalar('optimalAdjustFactor', 0.1);
  const lightDirectionThreshold = scalar('lightDirectionThreshold', 0.45102624);
  const splitCount = integer(source, 'splitCount', 3);
  check(splitCount >= 2 && splitCount <= 2147483647, 'PSSM requires 2 or more signed-int splits', 'E_RANGE');
  const splitNearDistance = scalar('splitNearDistance', 100);
  const splitFarDistance = scalar('splitFarDistance', 100000);
  const splitReduction = scalar('splitReduction', 0.95);
  const splitPadding = scalar('splitPadding', 1);
  check(splitNearDistance > 0 && splitFarDistance > splitNearDistance
    && splitReduction >= 0 && splitReduction <= 1 && splitPadding >= 0,
  'Invalid PSSM distances, reduction or padding', 'E_RANGE');
  if (type === 'pssm') {
    const splitPolicy = { splitCount, splitNearDistance, splitFarDistance, splitReduction };
    const first = pssmSplitPoint(splitPolicy, 1), last = pssmSplitPoint(splitPolicy, splitCount - 1);
    check(first > splitNearDistance && last < splitFarDistance && Math.fround(first - splitPadding) > 0,
      'PSSM rounded boundaries or padded near plane are degenerate', 'E_RANGE');
  }
  const plane = {};
  for (const field of ['planeX', 'planeY', 'planeZ', 'planeD']) {
    if (source?.hasAttribute(field)) plane[field] = scalar(field, 0);
  }
  return Object.freeze({ type, aggressiveFocus, simpleOptimalAdjust,
    optimalAdjustFactor: simpleOptimalAdjust ? 0 : adjustment, lightDirectionThreshold,
    plane: Object.freeze(plane), splitCount, splitNearDistance, splitFarDistance,
    splitReduction, splitPadding });
}
