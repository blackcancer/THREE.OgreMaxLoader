import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { captureFramebufferRaster, restoreFramebufferRaster } from '../src/framebuffer-raster.js';

function fixture() {
  const gpu = { viewport: [2, 3, 11, 13], scissor: [4, 5, 7, 9], test: true }, current = new THREE.Vector4(), scissor = new THREE.Vector4();
  const state = { viewport(value) { assert.equal(this, state); gpu.viewport = value.toArray(); },
    scissor(value) { assert.equal(this, state); gpu.scissor = value.toArray(); }, setScissorTest(value) { assert.equal(this, state); gpu.test = value; } };
  const context = { VIEWPORT: 'viewport', SCISSOR_BOX: 'scissor', SCISSOR_TEST: 'test', getParameter(name) { return gpu[name]; } };
  const renderer = { state, getContext() { return context; },
    setRenderTarget(target, face, mip) {
      this.selection = [target, face, mip]; current.set(0, 0, 32, 32); scissor.set(0, 0, 32, 32);
      state.viewport(current); state.scissor(scissor); state.setScissorTest(false);
    } };
  return { renderer, state, context, gpu, current, scissor };
}

test('framebuffer capture retains physical raster state independently of target/global settings', () => {
  const f = fixture(), saved = captureFramebufferRaster(f.renderer);
  assert.deepEqual(saved.viewport.toArray(), [2, 3, 11, 13]); assert.deepEqual(saved.scissor.toArray(), [4, 5, 7, 9]); assert.equal(saved.test, true);
  f.gpu.viewport[0] = 99; f.gpu.scissor[1] = 99;
  assert.equal(saved.viewport.x, 2); assert.equal(saved.scissor.y, 5);
});

test('framebuffer restore updates native vector caches and preserves borrowed targets and hooks', () => {
  const f = fixture(), saved = captureFramebufferRaster(f.renderer), target = new THREE.WebGLRenderTarget(32, 32);
  const methods = { ...f.state }, viewport = target.viewport.clone(), scissor = target.scissor.clone();
  restoreFramebufferRaster(f.renderer, target, 3, 2, saved);
  assert.deepEqual(f.renderer.selection, [target, 3, 2]);
  assert.deepEqual(f.current.toArray(), [2, 3, 11, 13]); assert.deepEqual(f.scissor.toArray(), [4, 5, 7, 9]);
  assert.deepEqual(f.gpu.viewport, [2, 3, 11, 13]); assert.deepEqual(f.gpu.scissor, [4, 5, 7, 9]); assert.equal(f.gpu.test, true);
  assert.ok(target.viewport.equals(viewport)); assert.ok(target.scissor.equals(scissor)); assert.equal(target.scissorTest, false);
  assert.deepEqual(f.state, methods);
  saved.viewport.set(-1, -2, 0, 0); saved.scissor.set(-3, -4, 0, 0); saved.test = false;
  restoreFramebufferRaster(f.renderer, null, 0, 0, saved);
  assert.deepEqual(f.gpu.viewport, [-1, -2, 0, 0]); assert.deepEqual(f.gpu.scissor, [-3, -4, 0, 0]); assert.equal(f.gpu.test, false);
});

test('framebuffer binding exceptions restore all temporarily installed state hooks', () => {
  for (const afterState of [false, true]) {
    const f = fixture(), saved = captureFramebufferRaster(f.renderer), methods = { ...f.state }, bind = f.renderer.setRenderTarget;
    f.renderer.setRenderTarget = function (...args) { if (afterState) bind.apply(this, args); throw new Error('bind failed'); };
    assert.throws(() => restoreFramebufferRaster(f.renderer, null, 0, 0, saved), /bind failed/);
    assert.deepEqual(f.state, methods);
  }
});

test('framebuffer capture rejects missing hooks, unavailable context and invalid raster samples', () => {
  for (const renderer of [undefined, {}, { getContext() {} }, { getContext() {}, state: {} },
    { getContext() {}, state: { viewport() {} } }, { getContext() {}, state: { viewport() {}, scissor() {} } }]) {
    assert.throws(() => captureFramebufferRaster(renderer), { code: 'E_RUNTIME' });
  }
  const f = fixture();
  for (const context of [null, {}]) { f.renderer.getContext = () => context; assert.throws(() => captureFramebufferRaster(f.renderer), { code: 'E_RUNTIME' }); }
  f.renderer.getContext = () => f.context;
  for (const name of ['viewport', 'scissor']) for (const value of [null, [1, 2, 3], [1, 2, Infinity, 4], [1, 2, -1, 4], [1, 2, 3, -1], ['1', 2, 3, 4]]) {
    const previous = f.gpu[name]; f.gpu[name] = value;
    assert.throws(() => captureFramebufferRaster(f.renderer), { code: 'E_RUNTIME' }); f.gpu[name] = previous;
  }
  f.gpu.test = 1; assert.throws(() => captureFramebufferRaster(f.renderer), { code: 'E_RUNTIME' });
});
