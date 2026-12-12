import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { plane } from '../src/scene.js';
import { xml, context, transport, meshXML, skeletonXML, submesh, weights } from './helpers.js';

test('omitted OgreMax plane upVector uses source +Z skew basis with independent vertex, normal and UV assertions', () => {
  for (const direction of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [1, 2, 3]]) {
    const [x, y, z] = direction, source = `<plane width="2" height="4" distance="-2"><normal x="${x}" y="${y}" z="${z}"/></plane>`, node = xml(source), original = node.toString();
    const p = plane(node, context()), explicit = plane(xml(source.replace('</plane>', '<upVector z="1"/></plane>')), context());
    const length = Math.hypot(x, y, z), horizontal = Math.hypot(x, y);
    // Source X = normalize(+Z cross N), Y = +Z (not projected), Z = unit N.
    const expected = [y / horizontal + 2 * x, -x / horizontal + 2 * y, 2 + 2 * z];
    assert.ok(new THREE.Vector3().fromBufferAttribute(p.geometry.attributes.position, 0).distanceTo(new THREE.Vector3(...expected)) < 1e-6);
    assert.deepEqual(Array.from(p.geometry.attributes.position.array), Array.from(explicit.geometry.attributes.position.array));
    for (let i = 0; i < 4; i++) {
      assert.ok(new THREE.Vector3().fromBufferAttribute(p.geometry.attributes.normal, i).distanceTo(new THREE.Vector3(x / length, y / length, z / length)) < 1e-6);
    }
    assert.deepEqual(Array.from(p.geometry.attributes.uv.array), [0, 0, 1, 0, 0, 1, 1, 1]);
    assert.equal(p.userData.ogrePlaneDefaultUpFallback, undefined); assert.equal(node.toString(), original);
    assert.deepEqual(p.clone().geometry.attributes.position.array, p.geometry.attributes.position.array);
    p.geometry.dispose(); p.material.dispose(); explicit.geometry.dispose(); explicit.material.dispose();
  }
});

test('source-invalid omitted parallel default retains an explicit compatibility marker while DotScene auto frames stay independent', () => {
  for (const z of [1, -1, 2, -2]) {
    const text = `<plane width="2" height="2"><normal z="${z}"/></plane>`, p = plane(xml(text), context());
    assert.equal(p.userData.ogrePlaneDefaultUpFallback, true); assert.equal(p.clone().userData.ogrePlaneDefaultUpFallback, true);
    assert.equal(p.geometry.attributes.position.count, 4); assert.ok(Array.from(p.geometry.attributes.position.array).every(Number.isFinite));
    const dot = plane(xml(text), { ...context(), sceneDialect: 'dotscene' }); assert.equal(dot.userData.ogrePlaneDefaultUpFallback, undefined);
  }
  const source = '<plane width="2" height="4"><normal y="1"/></plane>', dot = plane(xml(source), { ...context(), sceneDialect: 'dotscene' });
  assert.ok(new THREE.Vector3().fromBufferAttribute(dot.geometry.attributes.position, 0).distanceTo(new THREE.Vector3(-1, 0, -2)) < 1e-6);
  assert.equal(dot.userData.ogrePlaneDefaultUpFallback, undefined);
});

test('source plane basis rejects zero/parallel/malformed vectors before geometry and material allocation, with corrected retry', () => {
  for (const field of ['<normal/>', '<normal y="1"/><upVector/>', '<normal z="1"/><upVector z="1"/>', '<normal x="1"/><upVector x="-1"/>', '<normal x="1"/><upVector z="NaN"/>', '<normal x="1"/><upVector z="1oops"/>']) {
    const ctx = { ...context(), allocated: new Set(), material: () => { throw new Error('must not resolve'); } };
    assert.throws(() => plane(xml(`<plane>${field}</plane>`), ctx), { code: 'E_FORMAT' }); assert.equal(ctx.allocated.size, 0);
    ctx.material = () => new THREE.MeshBasicMaterial(); assert.equal(plane(xml('<plane><normal x="1"/></plane>'), ctx).geometry.attributes.position.count, 4);
  }
});

test('source default planes reach scene/model sync/async modes and nested model instances without host dialect leakage', async t => {
  transport(t, { 'child.model': '<model><plane name="child" width="2" height="4"><normal y="1"/></plane></model>' });
  for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const async of [false, true]) for (const reader of ['scene', 'model']) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode;
    const definition = '<plane name="sourcePlane" width="2" height="4"><normal y="1"/></plane>', text = `<${reader}>${reader === 'scene' ? '<nodes><node>' + definition + '</node></nodes>' : definition}</${reader}>`;
    const root = async ? await loader.parseAsync(text) : loader.parse(text)[reader], p = root.getObjectByName('sourcePlane');
    assert.deepEqual(Array.from(p.geometry.attributes.position.array), [1, 0, 2, -1, 0, 2, 1, 0, -2, -1, 0, -2]);
    assert.equal(p.userData.ogrePlaneDefaultUpFallback, undefined);
  }
  const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene';
  const root = await loader.parseAsync('<scene><nodes><node modelName="child.model"/><node><plane name="host" width="2" height="4"><normal y="1"/></plane></node></nodes></scene>');
  assert.deepEqual(Array.from(root.getObjectByName('child').geometry.attributes.position.array), [1, 0, 2, -1, 0, 2, 1, 0, -2, -1, 0, -2]);
  assert.ok(new THREE.Vector3().fromBufferAttribute(root.getObjectByName('host').geometry.attributes.position, 0).distanceTo(new THREE.Vector3(-1, 0, -2)) < 1e-6);
});

test('replaced model plane descriptions reject invalid explicit bases without fetching discarded or kept dependencies', async t => {
  const requests = transport(t, { 'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)), 'body.skeleton.xml': skeletonXML() });
  const source = earlier => `<model><entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${earlier}<camera name="kept"/></boneAttachment></boneAttachments></entity></model>`;
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict; const previous = requests.length;
    await assert.rejects(loader.parseAsync(source('<plane material="discarded"><normal y="1"/><upVector y="1"/></plane>')), { code: 'E_FORMAT' }); assert.equal(requests.length, previous);
    const root = await loader.parseAsync(source('<plane material="discarded"><normal y="1"/></plane>')); assert.ok(root.getObjectByName('kept')); assert.equal(requests.length, previous + 2);
  }
});
