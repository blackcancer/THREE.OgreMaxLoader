import { check } from './xml.js';

/**
 * Convert logical colour components to source-compatible normalized RGBA8 bytes.
 * OGRE's default Real rounds the parsed input and multiplication by 255 to
 * Float32, then truncates to uint8. Channels stay logical RGBA regardless of
 * historical ARGB/ABGR declaration spelling or host endianness. Missing alpha
 * is one. Inputs are not changed and each call returns an independent array.
 * Finite [0,1] validation deliberately rejects undefined out-of-range casts;
 * no HDR reinterpretation, modulo wrap or silent clamp is supplied.
 * @param {number[]} values - Dense RGB or RGBA components.
 * @param {string} [label='Packed colour'] - Diagnostic semantic name.
 * @returns {number[]} Four source-quantized unsigned logical RGBA bytes.
 * @throws {OgreMaxError} E_FORMAT for arity/sparse input; E_RANGE for invalid components.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreColourValue.cpp
 * @internal
 */
export function packedRGBA(values, label = 'Packed colour') {
  check(Array.isArray(values) && [3, 4].includes(values.length) && Array.from(values).every(value => value !== undefined),
    `Invalid packed colour ${label}`);
  const bytes = Array.from(values, value => {
    check(Number.isFinite(value) && value >= 0 && value <= 1, `Packed colour component out of range: ${value}`, 'E_RANGE');
    return Math.trunc(Math.fround(Math.fround(value) * 255)) || 0;
  });
  if (bytes.length === 3) bytes.push(255);
  return bytes;
}
