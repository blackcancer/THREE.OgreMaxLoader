import { check } from './xml.js';

/** Original resource-time samplers; composite/manual clips must not wrap twice. @internal */
const resourceClocks = new WeakMap();

/**
 * Convert one parsed animation time/length to default OGRE Real (Float32).
 * Preserve signed zero and underflow; reject nonfinite or overflowing results.
 * Conversion precedes stable key insertion so collided tokens retain XML order.
 * @param {number} value - Parsed source seconds, signed for key times.
 * @returns {number} Finite source Float32 value.
 * @throws {OgreMaxError} E_RANGE for nonfinite or Float32-overflowing values.
 */
export function animationReal(value) {
  const result = Math.fround(value);
  check(Number.isFinite(result), 'Animation time/length overflows Float32', 'E_RANGE');
  return result;
}

/**
 * Validate a clip length before source Real conversion. Explicit negative input
 * rejects even when it would underflow to negative zero; positive underflow is
 * a valid zero-duration clip. This prevents Three's negative-duration auto-fit.
 * @param {number} value - Parsed XML clip length in seconds.
 * @returns {number} Nonnegative finite source Float32 duration.
 * @throws {OgreMaxError} E_FORMAT for negative input; E_RANGE for Float32 overflow.
 */
export function animationLength(value) {
  check(value >= 0, 'Negative animation length');
  return animationReal(value);
}

/**
 * Resolve an XML base keyframe time using the pinned OGRE Real-time rule.
 * The supported default Real representation is Float32, matching native track
 * storage. Values are rounded before comparison/modulo, and a positive-duration
 * clip wraps only when time is strictly greater than its length. Equality keeps
 * the endpoint; negative times remain negative for signed-key sampling by the
 * native interpolant. Zero duration never divides or produces a modulo NaN.
 *
 * This does not evaluate keys or alter a clip. It validates finite representable
 * inputs before arithmetic so malformed/overflowing reference times fail rather
 * than contaminating rebased tracks. Double-Real and device/FMA variants remain
 * outside this default-precision qualification.
 * @param {number} time - Parsed finite XML reference time in source seconds.
 * @param {number} duration - Nonnegative reference clip duration in seconds.
 * @returns {number} Float32 source time for reference-track interpolation.
 * @throws {OgreMaxError} E_RANGE for nonfinite inputs, negative duration or Float32 overflow.
 */
export function animationBaseTime(time, duration) {
  check(Number.isFinite(time) && Number.isFinite(duration) && duration >= 0, 'Invalid animation base time/duration', 'E_RANGE');
  const sourceTime = Math.fround(time), sourceDuration = Math.fround(duration);
  check(Number.isFinite(sourceTime) && Number.isFinite(sourceDuration), 'Animation base time/duration overflows Float32', 'E_RANGE');
  return sourceTime > sourceDuration && sourceDuration > 0 ? Math.fround(sourceTime % sourceDuration) : sourceTime;
}

/**
 * Copy a resource track onto another resource's native action clock. Sampling
 * resolves that shared time using the receiving animation's own source duration,
 * including exact endpoints/zero lengths. Native buffers/settings remain local;
 * track cloning reinstalls this mapping without mutating source tracks/samplers.
 * Composing an already mapped track retains its original resource duration and
 * sampler: raw copied state time resolves exactly once, never through an
 * intermediate skeleton/manual-LOD duration. Clone chains retain that contract.
 * Used by same-name vertex/skeleton states and independent manual mesh LODs.
 * @param {THREE.KeyframeTrack} source - Source-configured native resource track.
 * @param {number} duration - Receiving source animation duration.
 * @returns {THREE.KeyframeTrack} Independent shared-clock native track.
 * @internal
 */
export function resourceClockTrack(source, duration) {
  const previous = resourceClocks.get(source);
  const track = previous ? previous.clone.call(source) : source.clone();
  const factory = previous?.factory ?? track.createInterpolant, clone = previous?.clone ?? track.clone;
  duration = previous?.duration ?? duration;
  track.createInterpolant = function(result) {
    const sampler = factory.call(this, result), evaluate = sampler.evaluate;
    sampler.evaluate = function(time) { return evaluate.call(this, animationBaseTime(time, duration)); };
    return sampler;
  };
  track.clone = function() {
    const copied = clone.call(this); copied.createInterpolant = factory;
    return resourceClockTrack(copied, duration);
  };
  resourceClocks.set(track, { duration, factory, clone });
  return track;
}
