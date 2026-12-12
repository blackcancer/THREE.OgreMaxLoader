import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderWithReflectionWinding } from '../src/reflection-winding.js';

function fake(callback) {
  const flips = [], state = { setMaterial(material, flip) { assert.equal(this, state); flips.push([material, flip]); return 'draw'; } };
  const renderer = { state, render(scene, camera) { assert.equal(this, renderer); return callback(scene, camera, renderer); },
    renderBufferDirect(camera, material, flip) { assert.equal(this, renderer); return this.state.setMaterial(material, flip); } };
  return { renderer, flips, buffer: renderer.renderBufferDirect, material: state.setMaterial };
}

test('reflection winding belongs to each buffer camera, not the surrounding render callback', () => {
  const reflected = new THREE.Camera(), ordinary = new THREE.Camera(), material = new THREE.Material();
  const fixture = fake((scene, camera, renderer) => {
    assert.equal(renderer.renderBufferDirect(camera, material, false), 'draw');
    if (camera === reflected) { renderer.render({}, ordinary); renderer.renderBufferDirect(camera, material, true); }
    return 'rendered';
  });
  assert.equal(renderWithReflectionWinding(fixture.renderer, {}, reflected), 'rendered');
  assert.deepEqual(fixture.flips, [[material, true], [material, false], [material, false]]);
  assert.equal(fixture.renderer.renderBufferDirect, fixture.buffer); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
});

test('nested reflection scopes compose once and keep the outer camera registered', () => {
  const outer = new THREE.Camera(), inner = new THREE.Camera(), material = new THREE.Material(); let depth = 0;
  const fixture = fake((scene, camera, renderer) => {
    renderer.renderBufferDirect(camera, material, false);
    if (depth++ === 0) {
      renderWithReflectionWinding(renderer, {}, inner);
      renderWithReflectionWinding(renderer, {}, outer);
      renderer.renderBufferDirect(camera, material, false);
    }
  });
  renderWithReflectionWinding(fixture.renderer, {}, outer);
  assert.deepEqual(fixture.flips.map(value => value[1]), [true, true, true, true]);
  assert.equal(fixture.renderer.renderBufferDirect, fixture.buffer); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
});

test('nested draw failure restores the active outer scope and then all original hooks', () => {
  const outer = new THREE.Camera(), inner = new THREE.Camera(), material = new THREE.Material();
  const fixture = fake((scene, camera, renderer) => {
    if (camera === inner) throw new Error('inner render failure');
    assert.throws(() => renderWithReflectionWinding(renderer, {}, inner), /inner render failure/);
    renderer.renderBufferDirect(camera, material, false);
  });
  renderWithReflectionWinding(fixture.renderer, {}, outer);
  assert.deepEqual(fixture.flips, [[material, true]]);
  assert.equal(fixture.renderer.renderBufferDirect, fixture.buffer); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
  fixture.renderer.render = (scene, camera) => fixture.renderer.renderBufferDirect(camera, material, false);
  const throwing = function () { throw new Error('buffer failure'); }; fixture.renderer.renderBufferDirect = throwing;
  assert.throws(() => renderWithReflectionWinding(fixture.renderer, {}, outer), /buffer failure/);
  assert.equal(fixture.renderer.renderBufferDirect, throwing); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
});

test('reflection winding rejects missing renderer state or camera before installing hooks', () => {
  const camera = new THREE.Camera();
  for (const renderer of [undefined, {}, { renderBufferDirect() {} }, { renderBufferDirect() {}, state: {} }, { renderBufferDirect() {}, state: { setMaterial: 4 } }]) {
    assert.throws(() => renderWithReflectionWinding(renderer, {}, camera), { code: 'E_RUNTIME' });
  }
  const fixture = fake(() => {});
  for (const invalid of [undefined, {}]) assert.throws(() => renderWithReflectionWinding(fixture.renderer, {}, invalid), { code: 'E_RUNTIME' });
  assert.equal(fixture.renderer.renderBufferDirect, fixture.buffer); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
});

test('nested buffer callbacks preserve argument forwarding and the interrupted material scope', () => {
  const reflected = new THREE.Camera(), ordinary = new THREE.Camera(), material = new THREE.Material();
  const fixture = fake((scene, camera, renderer) => renderer.renderBufferDirect(camera, scene, 17, material, 'object', 'group'));
  const base = function (camera, scene, geometry, actualMaterial, object, group) {
    assert.equal(this, fixture.renderer); assert.equal(geometry, 17); assert.equal(actualMaterial, material);
    assert.equal(object, 'object'); assert.equal(group, 'group');
    if (camera === reflected) fixture.renderer.renderBufferDirect(ordinary, scene, geometry, actualMaterial, object, group);
    return this.state.setMaterial(actualMaterial, false);
  };
  fixture.renderer.renderBufferDirect = base;
  assert.equal(renderWithReflectionWinding(fixture.renderer, {}, reflected), 'draw');
  assert.deepEqual(fixture.flips, [[material, false], [material, true]]);
  assert.equal(fixture.renderer.renderBufferDirect, base); assert.equal(fixture.renderer.state.setMaterial, fixture.material);
});
