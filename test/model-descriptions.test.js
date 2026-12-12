import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers.js';
import { documentRoot } from '../src/xml.js';
import { validateModelMovable } from '../src/model-descriptions.js';

test('all replaced movable families validate without invoking caller resource services or modifying XML', () => {
  const context = { diagnostics: [], strict: true,
    material() { throw new Error('Borrowed resolver must not run'); },
    adapters: { particleSystem() { throw new Error('Adapter must not run'); } } };
  for (const text of [
    '<entity meshFile="missing.mesh" materialFile="missing"><subentities><subentity index="0" materialName="missing" renderQueue="background"/></subentities></entity>',
    '<light type="point"/>', '<camera fov="1"/>', '<particleSystem file="missing"/>',
    '<billboardSet material="missing"><billboard/></billboardSet>',
    '<plane material="missing"><normal z="1"/></plane>'
  ]) {
    const source = documentRoot(text), original = source.toString();
    validateModelMovable(source, context);
    assert.equal(source.toString(), original);
  }
  assert.deepEqual(context.diagnostics, []);
});

test('model description preflight has zero allocations or material lookups on success and failure', t => {
  const disposed = [];
  const disposeGeometry = THREE.BufferGeometry.prototype.dispose;
  const disposeMaterial = THREE.Material.prototype.dispose;
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', function() { disposed.push(this); disposeGeometry.call(this); });
  t.mock.method(THREE.Material.prototype, 'dispose', function() { disposed.push(this); disposeMaterial.call(this); });
  const borrowed = new THREE.MeshBasicMaterial();
  const material = t.mock.fn(() => borrowed);
  const context = { diagnostics: [], strict: true, allocated: new Set(), material };
  for (const [text, code] of [
    ['<plane material="borrowed"><normal z="1"/></plane>'],
    ['<billboardSet material="borrowed"><billboard/></billboardSet>'],
    ['<billboardSet><billboard><colourDiffuse a="2"/></billboard></billboardSet>', 'E_FORMAT'],
    ['<plane><normal z="1"/><customParameters><customParameter id="0" x="mistake"/></customParameters></plane>', 'E_FORMAT']
  ]) {
    disposed.length = 0;
    const convert = () => validateModelMovable(documentRoot(text), context);
    if (code) assert.throws(convert, { code }); else convert();
    assert.equal(disposed.length, 0, text);
    assert.equal(context.allocated.size, 0, text);
    assert.equal(material.mock.callCount(), 0, text);
  }
});
