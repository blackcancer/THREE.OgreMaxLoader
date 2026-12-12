import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { withCameraClipping } from '../src/camera-clipping.js';

function fixture(callback = () => {}) {
  const outer = new THREE.Camera(), inner = new THREE.Camera(); outer.matrixWorldInverse.makeTranslation(0, 0, -5); inner.matrixWorldInverse.makeTranslation(0, 0, 9);
  const planes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)], seen = [], counters = { frame: 2, calls: 0, triangles: 0, lines: 0, points: 0 };
  const f = { outer, inner, planes, seen, probes: 0, projected: [], throwProbe: false };
  const renderer = { clippingPlanes: planes, localClippingEnabled: false, autoClear: true,
    info: { autoReset: true, render: counters }, shadowMap: { autoUpdate: true, needsUpdate: true }, target: {},
    render(scene, camera) {
      assert.equal(this, renderer); if (this.info.autoReset) counters.calls = 0; counters.frame++;
      f.projected = this.clippingPlanes.map(plane => { const p = plane.clone().applyMatrix4(camera.matrixWorldInverse); return [...p.normal.toArray(), p.constant]; });
      if (scene.name === 'OgreMaxClippingRefresh') {
        f.probes++; assert.equal(this.autoClear, false); assert.equal(this.info.autoReset, false);
        assert.equal(this.shadowMap.autoUpdate, false); assert.equal(this.shadowMap.needsUpdate, false);
        if (f.throwProbe) throw new Error('clip refresh failed');
        return;
      }
      return callback(f, scene, camera);
    },
    renderBufferDirect(camera, ...args) { assert.equal(this, renderer); counters.calls++; seen.push({ camera, args, planes: f.projected.map(value => [...value]) }); return 'buffer'; }
  };
  return Object.assign(f, { renderer, render: renderer.render, buffer: renderer.renderBufferDirect });
}

test('camera clipping preserves uninterrupted draws, direct buffers and work return values without refresh', () => {
  const f = fixture((f, scene, camera) => f.renderer.renderBufferDirect(camera, scene, 17, 'material', 'object', 'group'));
  const result = withCameraClipping(f.renderer, () => {
    assert.equal(f.renderer.renderBufferDirect(f.outer, 'direct'), 'buffer');
    return f.renderer.render({}, f.outer);
  });
  assert.equal(result, 'buffer'); assert.equal(f.probes, 0);
  assert.deepEqual(f.seen[1].args, [{}, 17, 'material', 'object', 'group']); assert.deepEqual(f.seen[1].planes, [[0, 0, 1, 5]]);
  assert.equal(f.renderer.render, f.render); assert.equal(f.renderer.renderBufferDirect, f.buffer);
});

test('nested camera return restores parent clipping once and does not add rendering statistics', () => {
  const f = fixture((f, scene, camera) => {
    if (camera === f.outer) {
      f.renderer.render({}, f.inner);
      assert.equal(f.renderer.info.render.frame, 4);
      f.renderer.renderBufferDirect(camera, 'first'); f.renderer.renderBufferDirect(camera, 'second');
    }
  });
  withCameraClipping(f.renderer, () => f.renderer.render({}, f.outer));
  assert.equal(f.probes, 1); assert.deepEqual(f.seen.map(draw => draw.planes), [[[0, 0, 1, 5]], [[0, 0, 1, 5]]]);
  assert.equal(f.renderer.info.render.frame, 4); assert.equal(f.renderer.info.render.calls, 2);
  assert.equal(f.renderer.info.autoReset, true); assert.equal(f.renderer.autoClear, true);
  assert.deepEqual(f.renderer.shadowMap, { autoUpdate: true, needsUpdate: true }); assert.equal(f.renderer.clippingPlanes, f.planes);
});

test('nested plane-count and local-policy changes cannot replace a parent zero-plane snapshot', () => {
  const f = fixture((f, scene, camera) => {
    if (camera === f.outer) {
      const previous = f.renderer.clippingPlanes;
      f.renderer.clippingPlanes = f.planes; f.renderer.localClippingEnabled = true;
      try { f.renderer.render({}, f.inner); } finally { f.renderer.clippingPlanes = previous; f.renderer.localClippingEnabled = false; }
    }
    f.renderer.renderBufferDirect(camera, 'draw');
  });
  const empty = []; f.renderer.clippingPlanes = empty;
  withCameraClipping(f.renderer, () => f.renderer.render({}, f.outer));
  assert.equal(f.probes, 1); assert.deepEqual(f.seen.map(draw => draw.planes), [[[0, 0, 1, -9]], []]);
  assert.equal(f.renderer.clippingPlanes, empty); assert.equal(f.renderer.localClippingEnabled, false);
});

test('nested clipping clients retain outer methods after a caught nested render failure', () => {
  const f = fixture((f, scene, camera) => {
    if (camera === f.inner) throw new Error('inner clip render failed');
    assert.throws(() => withCameraClipping(f.renderer, () => f.renderer.render({}, f.inner)), /inner clip render failed/);
    assert.notEqual(f.renderer.render, f.render); f.renderer.renderBufferDirect(camera, 'after failure');
  });
  withCameraClipping(f.renderer, () => f.renderer.render({}, f.outer));
  assert.equal(f.probes, 1); assert.deepEqual(f.seen[0].planes, [[0, 0, 1, 5]]);
  assert.equal(f.renderer.render, f.render); assert.equal(f.renderer.renderBufferDirect, f.buffer);
});

test('native clipping refresh errors restore flags, counters, planes and original methods', () => {
  const f = fixture((f, scene, camera) => {
    if (camera === f.outer) { f.renderer.render({}, f.inner); f.renderer.renderBufferDirect(camera, 'failed refresh'); }
  });
  f.throwProbe = true; const target = f.renderer.target;
  assert.throws(() => withCameraClipping(f.renderer, () => f.renderer.render({}, f.outer)), /clip refresh failed/);
  assert.equal(f.probes, 1); assert.equal(f.renderer.info.render.frame, 4); assert.equal(f.renderer.info.render.calls, 0);
  assert.equal(f.renderer.clippingPlanes, f.planes); assert.equal(f.renderer.localClippingEnabled, false);
  assert.equal(f.renderer.autoClear, true); assert.equal(f.renderer.info.autoReset, true); assert.equal(f.renderer.target, target);
  assert.deepEqual(f.renderer.shadowMap, { autoUpdate: true, needsUpdate: true });
  assert.equal(f.renderer.render, f.render); assert.equal(f.renderer.renderBufferDirect, f.buffer);
});

test('camera clipping rejects missing state and malformed plane snapshots without leaving hooks', () => {
  for (const renderer of [undefined, {}, { render() {} }, { render() {}, renderBufferDirect() {} },
    { render() {}, renderBufferDirect() {}, info: {} }, { render() {}, renderBufferDirect() {}, info: { render: {} } }]) {
    assert.throws(() => withCameraClipping(renderer, () => {}), { code: 'E_RUNTIME' });
  }
  const f = fixture(); assert.throws(() => withCameraClipping(f.renderer, null), { code: 'E_RUNTIME' });
  for (const planes of [undefined, {}, [null], [{}], [{ isPlane: true }]]) {
    f.renderer.clippingPlanes = planes;
    assert.throws(() => withCameraClipping(f.renderer, () => f.renderer.render({}, f.outer)), { code: 'E_RUNTIME' });
    assert.equal(f.renderer.render, f.render); assert.equal(f.renderer.renderBufferDirect, f.buffer);
  }
});
