import * as THREE from 'three';
import { attr, check } from './xml.js';

/** Private raw-key sampler factories; copied public metadata cannot select one. @internal */
const sourceFactories = new WeakMap();

/**
 * Construct the original source sampler for an owned track. Ordinary native
 * quaternion mixers instead receive unit rotations through createInterpolant.
 * Unknown/application tracks retain their own factory and caller buffer policy.
 * @param {THREE.KeyframeTrack} track - Original or configured cloned track.
 * @param {TypedArray} [result] - Optional caller-owned output buffer.
 * @returns {THREE.Interpolant} Independent source sampler.
 * @internal
 */
export function sourceInterpolant(track, result) {
  return (sourceFactories.get(track) || track.createInterpolant).call(track, result);
}

/**
 * Parse OGRE's independent translation/scale and rotation interpolation settings.
 * Spline mode uses quaternion SQUAD regardless of rotationInterpolationMode.
 * @param {Element|undefined} node - Animation settings owner.
 * @param {string} [defaultMode='linear'] - Skeleton/DotScene or OgreMax default.
 * @returns {{mode:string,rotation:string}} Validated, case-insensitive settings.
 * @throws {OgreMaxError} For a misspelled interpolation mode.
 */
export function interpolation(node, defaultMode = 'linear') {
  const mode = attr(node, 'interpolationMode', defaultMode).toLowerCase();
  const rotation = attr(node, 'rotationInterpolationMode', 'linear').toLowerCase();
  check(['linear', 'spline'].includes(mode), `Unknown interpolation mode ${mode}`);
  check(['linear', 'spherical'].includes(rotation), `Unknown rotation interpolation mode ${rotation}`);
  return { mode, rotation };
}

/**
 * Apply source exact first-equal selection, otherwise native interval search.
 * @param {THREE.Interpolant} sampler - Owned nondecreasing time/value arrays.
 * @param {number} time - Controller or direct sample time.
 * @returns {TypedArray} Sampler result buffer.
 */
function sourceKeySample(sampler, time) {
  const times = sampler.parameterPositions;
  let low = 0, high = times.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (times[middle] < time) low = middle + 1;
    else high = middle;
  }
  if (times[low] === time) return sampler.copySampleValue_(low);
  return THREE.Interpolant.prototype.evaluate.call(sampler, time);
}

/**
 * Native scalar/vector linear sampling with source exact-key selection.
 * Inherits Three's constructor: sorted time array, interleaved values, value size
 * and optional caller-owned result buffer. Subclasses may override interpolate_
 * without losing the shared exact first-equal search or native boundary clamps.
 * @extends THREE.LinearInterpolant
 */
export class SourceLinearInterpolant extends THREE.LinearInterpolant {
  /**
   * Preserve first-equal/last-left duplicate semantics on caller-owned buffers.
   * @param {number} time - Controller or direct sample time.
   * @returns {TypedArray} Native or supplied result buffer.
   */
  evaluate(time) { return sourceKeySample(this, time); }
}

/**
 * Install a clone-safe interpolant factory without modifying Three.js prototypes.
 * The factory uses the receiving track's arrays, so cloned/rebased/retargeted clips
 * do not accidentally sample the original track. Time arrays use source Float32.
 * Quaternion factories normalize only their final native output; private source
 * factories preserve magnitude for owned OGRE weighting and baseinfo. Clones
 * register both factories against their own arrays and optional result buffers.
 * @param {THREE.KeyframeTrack} track - Native scalar, vector or quaternion keyframe track.
 * @param {ArrayLike<number>} times - Validated source timestamps.
 * @param {{mode:string,rotation:string}} settings - OGRE interpolation modes.
 * @returns {THREE.KeyframeTrack} The configured track.
 */
export function configureInterpolation(track, times, settings) {
  track.times = new Float32Array(times);
  sourceFactories.set(track, function(result) {
    if (this.getValueSize() === 1) return new SourceLinearInterpolant(this.times, this.values, 1, result);
    return new OgreInterpolant(this.times, this.values, this.getValueSize(), result, settings);
  });
  track.createInterpolant = function(result) {
    if (this.getValueSize() === 1) return new SourceLinearInterpolant(this.times, this.values, 1, result);
    const Sampler = this.getValueSize() === 4 ? NativeRotationInterpolant : OgreInterpolant;
    return new Sampler(this.times, this.values, this.getValueSize(), result, settings);
  };
  track.clone = function() {
    const result = THREE.KeyframeTrack.prototype.clone.call(this);
    return configureInterpolation(result, this.times, settings);
  };
  // Removing equal interior keys changes OGRE spline tangents and nlerp timing.
  track.optimize = function() { return this; };
  return track;
}

/**
 * Quaternion interpolation with OGRE's short-arc selection and near-parallel nlerp
 * fallback. Antipodal, non-shortest midpoint ambiguity retains the first rotation.
 * Source keys may be nonunit. Standard spherical interpolation retains their
 * magnitude; only nlerp and the near-parallel spherical fallback normalize.
 * Normalizing endpoints first changes both the path and subsequent weighting.
 * @param {THREE.Quaternion} a - Source quaternion, not normalized by this helper.
 * @param {THREE.Quaternion} b - Destination quaternion, not normalized by this helper.
 * @param {number} t - Interpolation fraction.
 * @param {boolean} spherical - Spherical rather than normalized linear interpolation.
 * @param {boolean} shortest - Negate b when necessary to select the shorter arc.
 * @returns {THREE.Quaternion} Source interpolation; node application normalizes later.
 */
export function interpolateQuaternion(a, b, t, spherical, shortest) {
  let dot = a.dot(b);
  const sign = shortest && dot < 0 ? -1 : 1;
  dot *= sign;
  let left = 1 - t, right = t;
  let normalized = true;
  if (spherical && Math.abs(dot) < 0.999) {
    const sine = Math.sqrt(1 - dot * dot);
    const angle = Math.atan2(sine, dot);
    left = Math.sin((1 - t) * angle) / sine;
    right = Math.sin(t * angle) / sine;
    normalized = false;
  }
  const result = new THREE.Quaternion(a.x * left + b.x * right * sign, a.y * left + b.y * right * sign,
    a.z * left + b.z * right * sign, a.w * left + b.w * right * sign);
  return result.lengthSq() === 0 ? a.clone() : normalized ? result.normalize() : result;
}

/**
 * Invert a nonunit source quaternion without Three's unit-only conjugate policy.
 * Used by spline tangents and base-key rebasing. Inputs are never mutated.
 * @param {THREE.Quaternion} q - Finite, nonzero source quaternion.
 * @returns {THREE.Quaternion} Conjugate divided by squared magnitude.
 * @throws {OgreMaxError} For a zero or nonfinite squared magnitude.
 * @internal
 */
export function inverseQuaternion(q) {
  const norm = q.lengthSq();
  check(Number.isFinite(norm) && norm > 0, 'Noninvertible source quaternion', 'E_RANGE');
  return new THREE.Quaternion(-q.x / norm, -q.y / norm, -q.z / norm, q.w / norm);
}

/**
 * Vector part of the source quaternion logarithm, including OGRE's sine epsilon.
 * @param {THREE.Quaternion} q - Source quaternion; magnitude is retained.
 * @returns {THREE.Vector3} Logarithm with implicit scalar component zero.
 */
function logarithm(q) {
  const value = new THREE.Vector3(q.x, q.y, q.z);
  const norm = value.length();
  if (Math.abs(q.w) < 1) {
    const angle = Math.atan2(norm, q.w), sine = Math.sin(angle);
    if (Math.abs(sine) >= 0.001) value.multiplyScalar(angle / sine);
  }
  return value;
}

/**
 * Source quaternion exponential of a pure-vector logarithm.
 * @param {THREE.Vector3} value - Pure-vector logarithm.
 * @returns {THREE.Quaternion} Source exponential, without extra normalization.
 */
function exponential(value) {
  const angle = value.length();
  const scale = angle >= 0.001 ? Math.sin(angle) / angle : 1;
  return new THREE.Quaternion(value.x * scale, value.y * scale, value.z * scale, Math.cos(angle));
}

/** OGRE Catmull-Rom/Hermite vectors and raw-key nlerp/spherical/SQUAD rotations. */
export class OgreInterpolant extends THREE.Interpolant {
  /**
   * Build source-space tangents once for this interpolant. Unlike Three's time-aware
   * cubic interpolant, OGRE tangents use neighbouring values, not timestamp spacing.
   * Closed endpoints use the penultimate/second values as their neighbours.
   * Quaternion points and tangents retain source magnitude; inverses divide by
   * squared norm, and logarithm/exponential follow source normalization timing.
   * @param {Float32Array} times - Nondecreasing signed source times; duplicates retain source order.
   * @param {Float32Array} values - Interleaved key values.
   * @param {number} size - Three for vectors, four for quaternions.
   * @param {TypedArray|undefined} result - Optional mixer-owned result buffer.
   * @param {{mode:string,rotation:string}} settings - Validated modes.
   */
  constructor(times, values, size, result, settings) {
    super(times, values, size, result);
    this.settingsOgre = settings;
    this.points = Array.from(times, (_, index) => size === 4
      ? new THREE.Quaternion().fromArray(values, index * size)
      : new THREE.Vector3().fromArray(values, index * size));
    this.tangents = [];
    if (settings.mode !== 'spline' || times.length < 2) return;
    const last = this.points.length - 1;
    const closed = this.points[0].equals(this.points[last]);
    for (let i = 0; i <= last; i++) {
      const previous = this.points[i === 0 ? (closed ? last - 1 : 0) : i - 1];
      const next = this.points[i === last ? (closed ? 1 : last) : i + 1];
      if (size === 3) this.tangents.push(next.clone().sub(previous).multiplyScalar(0.5));
      else {
        const inverse = inverseQuaternion(this.points[i]);
        const value = logarithm(inverse.clone().multiply(next)).add(logarithm(inverse.multiply(previous))).multiplyScalar(-0.25);
        this.tangents.push(this.points[i].clone().multiply(exponential(value)));
      }
    }
  }

  /**
   * Sample exact keys with OGRE's lower-bound selection. Repeated timestamps
   * return the first source key at equality; between timestamps Three's interval
   * search naturally starts from the last repeated left key. This retains source
   * endpoint discontinuities without discarding keys or creating zero intervals.
   * The search has no shared cursor, so out-of-order evaluation and independent
   * mixer/result buffers remain safe. Other times use native clamping/search.
   * @param {number} time - Requested sample time, already bounded by its controller.
   * @returns {TypedArray} The owned or mixer-provided result buffer.
   */
  evaluate(time) {
    return sourceKeySample(this, time);
  }

  /**
   * Evaluate one interval chosen by Three.js, including nonuniform time spacing.
   * @param {number} index - Right-hand key index.
   * @param {number} start - Left-hand timestamp.
   * @param {number} time - Requested time.
   * @param {number} end - Right-hand timestamp.
   * @returns {TypedArray} Reused result buffer.
   */
  interpolate_(index, start, time, end) {
    const t = (time - start) / (end - start);
    const a = this.points[index - 1], b = this.points[index];
    let result;
    if (this.valueSize === 4) {
      result = interpolateQuaternion(a, b, t, this.settingsOgre.rotation === 'spherical' || this.settingsOgre.mode === 'spline', true);
      if (this.settingsOgre.mode === 'spline') {
        const tangent = interpolateQuaternion(this.tangents[index - 1], this.tangents[index], t, true, false);
        result = interpolateQuaternion(result, tangent, 2 * t * (1 - t), true, false);
      }
    } else if (this.settingsOgre.mode === 'spline') {
      const t2 = t * t, t3 = t2 * t;
      result = a.clone().multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(b, -2 * t3 + 3 * t2)
        .addScaledVector(this.tangents[index - 1], t3 - 2 * t2 + t).addScaledVector(this.tangents[index], t3 - t2);
    } else result = a.clone().lerp(b, t);
    result.toArray(this.resultBuffer);
    return this.resultBuffer;
  }
}

/**
 * Unit-output bridge for native Three.js quaternion blending. Raw stored keys
 * and source tangents are preserved, including exact-key/duplicate selection;
 * only the final native sample normalizes. Owned OGRE evaluators use the private
 * source factory so weighted application can still observe key magnitudes.
 * @extends OgreInterpolant
 * @internal
 */
class NativeRotationInterpolant extends OgreInterpolant {
  /**
   * Normalize a sampled rotation in the original caller/result buffer.
   * @param {number} time - Native mixer or direct sample time.
   * @returns {TypedArray} Same buffer identity with a unit native rotation.
   */
  evaluate(time) {
    const result = super.evaluate(time);
    new THREE.Quaternion().fromArray(result).normalize().toArray(result);
    return result;
  }
}
