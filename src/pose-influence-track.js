import * as THREE from 'three';
import { check } from './xml.js';
import { SourceLinearInterpolant } from './interpolation.js';

/**
 * Convert an influence to finite source Float32 before arithmetic.
 * @param {number} value - Parsed source influence or derived weight.
 * @returns {number} Finite Float32 influence.
 * @throws {OgreMaxError} E_RANGE for nonfinite/overflowing weights.
 */
function finiteWeight(value) {
  const result = Math.fround(value);
  check(Number.isFinite(result), 'Pose influence overflows Float32', 'E_RANGE');
  return result;
}

/**
 * Sum a source ordered reference list without accepting intermediate overflow.
 * @param {number[]} row - Owned finite Float32 weights for one pose/key.
 * @returns {number} Float32 accumulated influence.
 */
function sumReferences(row) {
  let value = 0;
  for (const weight of row) value = finiteWeight(value + weight);
  return value;
}

/**
 * Numeric native interpolant retaining OGRE's repeated-reference matching.
 * Each left entry interpolates toward the first right entry. If the pose is
 * absent on the left, every right entry interpolates from zero. Exact keys and
 * out-of-range samples use native scalar sums, preserving source endpoint jumps.
 * Repeated key times select the first equal row, then the last left row between
 * keys, independently of repeated-reference multiplicity within each row.
 * @extends SourceLinearInterpolant
 */
class PoseInfluenceInterpolant extends SourceLinearInterpolant {
  /**
   * @param {Float32Array} times - Owned ordered native times.
   * @param {Float32Array} values - Scalar sums used at exact/boundary keys.
   * @param {number[][]} references - Owned source lists aligned with times.
   * @param {TypedArray} [result] - Optional native caller result buffer.
   */
  constructor(times, values, references, result) {
    super(times, values, 1, result);
    this.references = references;
  }

  /**
   * Evaluate one interval after Three.js has found its boundaries.
   * The result buffer is committed only after finite accumulation succeeds.
   * @param {number} index - Right-key index.
   * @param {number} start - Left-key time.
   * @param {number} time - Requested time strictly inside the interval.
   * @param {number} end - Right-key time.
   * @returns {TypedArray} Native result buffer.
   * @throws {OgreMaxError} E_RANGE for derived Float32 overflow.
   */
  interpolate_(index, start, time, end) {
    const left = this.references[index - 1], right = this.references[index];
    const alpha = (time - start) / (end - start);
    let value = 0;
    if (left.length) {
      const target = right[0] ?? 0;
      for (const weight of left) value = finiteWeight(value + finiteWeight((1 - alpha) * weight + alpha * target));
    } else for (const weight of right) value = finiteWeight(value + finiteWeight(alpha * weight));
    this.resultBuffer[0] = value;
    return this.resultBuffer;
  }
}

/**
 * Native NumberKeyframeTrack preserving a pose's ordered XML reference lists.
 * Scalar values are exact-key sums; custom linear interpolation follows OGRE
 * first-match multiplicity instead of interpolating those sums. Input lists are
 * copied, clone owns independent lists/buffers, and trim keeps list alignment.
 * Signed key times convert to finite Float32 before stable sorting, retaining XML
 * order when different tokens round to the same source Real. Trim slices by native
 * key indices instead of mapping by time, preserving distinct duplicate rows.
 * Optimization intentionally retains keys because equal scalar sums can hide
 * different interval multiplicities. Shift/scale retain native time-buffer rules.
 * Imported tracks use this linear factory; arbitrary interpolation replacement,
 * direct metadata edits and JSON round trips require separate qualification.
 * @extends THREE.NumberKeyframeTrack
 */
export class PoseInfluenceTrack extends THREE.NumberKeyframeTrack {
  /**
   * @param {string} name - Native morphTargetInfluences binding path.
   * @param {number[]|Float32Array} times - Nonempty signed source times, stably sorted after Float32 conversion.
   * @param {number[][]} references - Ordered weights for this pose at each key.
   * @throws {OgreMaxError} For layout/time errors or nonfinite Float32 arithmetic.
   */
  constructor(name, times, references) {
    check(times && Array.isArray(references) && references.length > 0 && references.length === times.length, 'Invalid pose reference layout');
    const rows = references.map(row => {
      check(Array.isArray(row), 'Invalid pose reference row');
      return row.map(finiteWeight);
    });
    const records = Array.from(times, (time, index) => ({ time: Math.fround(time), row: rows[index] }));
    check(records.every(record => Number.isFinite(record.time)), 'Invalid pose influence times', 'E_RANGE');
    records.sort((a, b) => a.time - b.time);
    const ordered = records.map(record => record.row);
    super(name, records.map(record => record.time), ordered.map(sumReferences));
    this.references = ordered;
  }

  /**
   * Create the source-compatible factory used by native AnimationMixer.
   * @param {TypedArray} [result] - Native scalar result buffer.
   * @returns {THREE.Interpolant} Independent interval cursor over owned data.
   */
  InterpolantFactoryMethodLinear(result) {
    return new PoseInfluenceInterpolant(this.times, this.values, this.references, result);
  }

  /**
   * Sample the first source reference, not the aggregate, for baseinfo lookup.
   * Missing references contribute zero; boundary clamps and first-equal repeated
   * key selection match the main sampler, retaining source baseinfo identity.
   * @param {number} time - Validated source base time.
   * @returns {number} First interpolated Float32 influence.
   */
  firstInfluenceAt(time) {
    const first = new Float32Array(this.references.map(row => row[0] ?? 0));
    return new SourceLinearInterpolant(this.times, first, 1).evaluate(time)[0];
  }

  /**
   * Subtract a source base influence from each explicit reference atomically.
   * Missing keys remain empty. Existing native result factories observe updated
   * rows and scalar buffers; failures preserve both arrays and previous samples.
   * @param {number} influence - First sampled source base reference.
   * @returns {void}
   * @throws {OgreMaxError} E_RANGE for input, per-entry or aggregate overflow.
   */
  subtractBase(influence) {
    const base = finiteWeight(influence);
    const rows = this.references.map(row => row.map(weight => finiteWeight(weight - base)));
    const values = rows.map(sumReferences);
    for (let i = 0; i < rows.length; i++) this.references[i] = rows[i];
    this.values.set(values);
  }

  /** @returns {PoseInfluenceTrack} Deep independent native-compatible copy. */
  clone() {
    const track = new PoseInfluenceTrack(this.name, this.times, this.references);
    track.createInterpolant = this.createInterpolant;
    return track;
  }

  /**
   * Apply native key trimming while retaining source-list/key alignment.
   * @param {number} start - Inclusive native trim start.
   * @param {number} end - Inclusive native trim end.
   * @returns {PoseInfluenceTrack} This track.
   */
  trim(start, end) {
    let from = 0, to = this.times.length;
    while (from < this.times.length && this.times[from] < start) from++;
    while (to > 0 && this.times[to - 1] > end) to--;
    if (from >= to) { to = Math.max(to, 1); from = to - 1; }
    const rows = this.references.slice(from, to);
    super.trim(start, end);
    this.references = rows;
    return this;
  }

  /** @returns {PoseInfluenceTrack} This track, retaining source interval boundaries. */
  optimize() { return this; }
}
