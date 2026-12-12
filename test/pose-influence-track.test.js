import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PoseInfluenceTrack } from '../src/pose-influence-track.js';

test('pose key times sort stably in source Float32 and retain duplicate reference identity through sampling and trim', () => {
  const times = [1, -1, 0.5, 0, 0.5, 2], rows = [[1], [-1], [0.5], [0], [1.5], [2]];
  const track = new PoseInfluenceTrack('ordered', times, rows);
  assert.deepEqual(Array.from(track.times), [-1, 0, 0.5, 0.5, 1, 2]);
  assert.deepEqual(track.references, [[-1], [0], [0.5], [1.5], [1], [2]]);
  assert.deepEqual(times, [1, -1, 0.5, 0, 0.5, 2]);
  for (const copy of [track, track.clone()]) for (const [time, value] of [[-0.5, -0.5], [0.5, 0.5], [0.75, 1.25], [1, 1], [0.5, 0.5]]) {
    assert.equal(copy.createInterpolant().evaluate(time)[0], value); assert.equal(copy.firstInfluenceAt(time), value);
  }
  const trimmed = track.clone().trim(0.5, 0.5);
  assert.deepEqual(trimmed.references, [[0.5], [1.5]]);
  assert.equal(trimmed.createInterpolant().evaluate(0.5)[0], 0.5); assert.equal(trimmed.createInterpolant().evaluate(1)[0], 1.5);
  assert.deepEqual(track.clone().trim(4, 5).references, [[2]]);
  const rounded = new PoseInfluenceTrack('rounded', [1 + 2 ** -25, 1], [[2], [1]]);
  assert.deepEqual(Array.from(rounded.times), [1, 1]); assert.equal(rounded.firstInfluenceAt(1), 2);
});

test('pose influence tracks preserve repeated first-match intervals, boundaries, clone, trim and native time edits', () => {
  const input = [[0.25, 0.5], [1], [], [0.5, 0.25]], times = new Float32Array([0, 1, 2, 3]);
  const track = new PoseInfluenceTrack('object.morphTargetInfluences[0]', times, input);
  input[0][0] = 99; times[0] = 99;
  assert.deepEqual(Array.from(track.values), [0.75, 1, 0, 0.75]); assert.equal(track.times[0], 0);
  const output = new Float64Array([77]), interpolant = track.createInterpolant(output);
  for (const [time, weight, first] of [[-1, 0.75, 0.25], [0, 0.75, 0.25], [0.5, 1.375, 0.625], [1, 1, 1], [1.5, 0.5, 0.5], [2, 0, 0], [2.5, 0.375, 0.25], [3, 0.75, 0.5], [4, 0.75, 0.5], [0.5, 1.375, 0.625]]) {
    assert.equal(interpolant.evaluate(time), output); assert.equal(output[0], weight); assert.equal(track.firstInfluenceAt(time), first);
  }
  const clone = track.clone(); clone.subtractBase(0.25);
  assert.deepEqual(Array.from(clone.values), [0.25, 0.75, 0, 0.25]); assert.equal(clone.createInterpolant().evaluate(0.5)[0], 0.875);
  assert.equal(track.createInterpolant().evaluate(0.5)[0], 1.375); assert.notEqual(track.references, clone.references); assert.notEqual(track.references[0], clone.references[0]);
  track.subtractBase(0.25); assert.equal(interpolant.evaluate(0.5)[0], 0.875, 'existing factories observe atomic row/value updates');
  const shifted = clone.clone(); shifted.shift(2).scale(2); assert.equal(shifted.createInterpolant().evaluate(5)[0], 0.875);
  const trimmed = clone.clone(); assert.equal(trimmed.trim(1, 3), trimmed); assert.deepEqual(Array.from(trimmed.times), [1, 2, 3]); assert.equal(trimmed.createInterpolant().evaluate(2.5)[0], 0.125);
  assert.equal(clone.clone().trim(9, 10).createInterpolant().evaluate(20)[0], 0.25);
  assert.equal(clone.clone().trim(-2, -1).createInterpolant().evaluate(-5)[0], 0.25);
  const before = Array.from(clone.times); assert.equal(clone.optimize(), clone); assert.deepEqual(Array.from(clone.times), before);
  clone.setInterpolation(THREE.InterpolateDiscrete); assert.equal(clone.clone().getInterpolation(), THREE.InterpolateDiscrete);
  const single = new PoseInfluenceTrack('single', [0], [[0.25, 0.5]]); assert.equal(single.createInterpolant().evaluate(10)[0], 0.75); assert.equal(single.firstInfluenceAt(-1), 0.25);
  const absent = new PoseInfluenceTrack('absent', [0, 1], [[], []]); assert.equal(absent.createInterpolant().evaluate(0.5)[0], 0); assert.equal(absent.firstInfluenceAt(0.5), 0);
});

test('pose influence arithmetic rejects malformed data and preserves buffers through overflow and recovery', () => {
  for (const [times, rows, code] of [[undefined, [[1]], 'E_FORMAT'], [[0], undefined, 'E_FORMAT'], [[0], [], 'E_FORMAT'], [[0, 1], [[1]], 'E_FORMAT'], [[0], [null], 'E_FORMAT'], [[0], [[NaN]], 'E_RANGE'], [[0], [[1e100]], 'E_RANGE'], [[0], [[3e38, 3e38]], 'E_RANGE'], [[NaN], [[1]], 'E_RANGE'], [[1e100], [[1]], 'E_RANGE'], [[Infinity], [[1]], 'E_RANGE']]) {
    assert.throws(() => new PoseInfluenceTrack('invalid', times, rows), { code });
  }
  const track = new PoseInfluenceTrack('overflow', [0, 1], [[3e38, -3e38], [3e38, -3e38]]), interpolant = track.createInterpolant();
  const output = interpolant.evaluate(0); assert.equal(output[0], 0);
  assert.throws(() => interpolant.evaluate(0.75), { code: 'E_RANGE' }); assert.equal(output[0], 0);
  assert.equal(interpolant.evaluate(0.25)[0], Math.fround(1.5e38));
  const rows = track.references.map(row => row.slice()), values = track.values.slice();
  for (const influence of [Infinity, 1e100, 3e38]) {
    assert.throws(() => track.subtractBase(influence), { code: 'E_RANGE' }); assert.deepEqual(track.references, rows); assert.deepEqual(track.values, values);
  }
  track.subtractBase(0); assert.deepEqual(track.references, rows);
});
