import test from 'node:test';
import assert from 'node:assert/strict';
import { animationBaseTime, animationReal, animationLength } from '../src/animation-base-time.js';

test('XML animation source Real conversion rounds signed times and guards lengths before underflow', () => {
  for (const value of [0, -0, 0.3, -0.3, 1 + 2 ** -25, 1e-100, -1e-100, 16777217]) assert.ok(Object.is(animationReal(value), Math.fround(value)));
  for (const value of [0, -0, 0.3, 1 + 2 ** -25, 1e-100]) assert.ok(Object.is(animationLength(value), Math.fround(value)));
  for (const value of [NaN, Infinity, -Infinity, 1e100, -1e100]) assert.throws(() => animationReal(value), { code: 'E_RANGE' });
  for (const value of [-1, -1e-100]) assert.throws(() => animationLength(value), { code: 'E_FORMAT' });
  assert.throws(() => animationLength(1e100), { code: 'E_RANGE' });
});

test('base keyframe time follows source Float32 wrapping, equality and zero-duration rules', () => {
  for (const [time, duration, expected] of [[0, 1, 0], [0.5, 1, 0.5], [1, 1, 1], [1.5, 1, 0.5], [2, 1, 0], [2.25, 1, 0.25], [-1, 1, -1], [20, 0, 20], [0, 0, 0], [16777216.25, 1, 0], [0.3, 0.3, Math.fround(0.3)]]) {
    assert.equal(animationBaseTime(time, duration), expected);
  }
  assert.ok(Object.is(animationBaseTime(-0, 1), -0));
  for (const [time, duration] of [[NaN, 1], [Infinity, 1], [-Infinity, 1], [1, NaN], [1, Infinity], [1, -1], [1e100, 1], [1, 1e100]]) {
    assert.throws(() => animationBaseTime(time, duration), { code: 'E_RANGE' });
  }
});
