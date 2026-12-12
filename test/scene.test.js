import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context, transport, meshXML, submesh, weights, skeletonXML } from './helpers.js';
import { scene, light, camera, plane, billboards, environment } from '../src/scene.js';
import { ogreWorldOrientation, ogreWorldPosition, ogreFixedYawOrientation, OgrePerspectiveCamera } from '../src/camera.js';
import { OgreSceneNode } from '../src/ogre-node.js';
import { OgreMaxLoader, queryOgreScene } from '../OgreMaxLoader.js';

test('OgreMax planes preserve raw normal distance and movable-plane coefficients', () => {
  for (const distance of [3, -3]) {
    const p = plane(xml(`<plane distance="${distance}"><normal z="2"/></plane>`), context());
    p.geometry.computeBoundingBox();
    assert.equal(p.geometry.boundingBox.getCenter(new THREE.Vector3()).z, -2 * distance);
    assert.deepEqual(p.userData.ogrePlane.normal.toArray(), [0, 0, 2]);
    assert.equal(p.userData.ogrePlane.constant, distance);
    assert.deepEqual(Array.from(p.geometry.attributes.normal.array), [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  }
  const dot = plane(xml('<plane distance="3"><normal z="2"/></plane>'), { ...context(), sceneDialect: 'dotscene' });
  dot.geometry.computeBoundingBox(); assert.equal(dot.geometry.boundingBox.getCenter(new THREE.Vector3()).z, -3);
});

test('plane field misspellings diagnose permissively and reject strictly before geometry allocation', () => {
  for (const [source, path] of [
    ['<plane widht="2"><normal z="1"/></plane>', 'plane/@widht'],
    ['<plane><normal z="1" zz="2"/></plane>', 'normal/@zz'],
    ['<plane><normal z="1"/><upVector y="1" yy="2"/></plane>', 'upVector/@yy'],
    ['<plane><normal z="1"><wrong/></normal></plane>', 'normal/wrong'],
    ['<plane><normal z="1"/><upVector y="1"><wrong/></upVector></plane>', 'upVector/wrong'],
    ['<plane><normal z="1"/><nromal z="2"/></plane>', 'plane/nromal'],
    ['<plane><normal z="1"/><position x="2"/></plane>', 'plane/position']
  ]) {
    for (const sceneDialect of ['ogremax', 'dotscene']) {
      const warning = { ...context(), sceneDialect };
      const result = plane(xml(source), warning);
      assert.ok(warning.diagnostics.some(item => item.path === path), path);
      assert.ok(result.geometry.attributes.position.count > 0);
      result.geometry.dispose(); result.material.dispose();
      const strict = { ...context(), sceneDialect, strict: true, allocated: new Set() };
      assert.throws(() => plane(xml(source), strict), { code: 'E_UNSUPPORTED' }, path);
      assert.equal(strict.allocated.size, 0);
    }
  }
  const earlier = { ...context(), strict: true };
  assert.throws(() => plane(xml('<plane><normal z="1" zz="2"/><normal y="1"/></plane>'), earlier), { code: 'E_UNSUPPORTED' });
});

test('plane field validation reaches scene/model loaders and overwritten model descriptions', async t => {
  const requests = transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  const malformed = '<plane name="tested" widht="2"><normal z="1"/></plane>';
  for (const document of [
    `<scene><nodes><node>${malformed}</node></nodes></scene>`, `<model>${malformed}</model>`,
    `<model><entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${malformed}<camera name="kept"/></boneAttachment></boneAttachments></entity></model>`
  ]) {
    const strict = new OgreMaxLoader(); strict.strict = true;
    const previous = requests.length;
    await assert.rejects(strict.parseAsync(document, 'body.model'), { code: 'E_UNSUPPORTED' });
    assert.equal(requests.length, previous);
    const warning = new OgreMaxLoader();
    const root = await warning.parseAsync(document, 'body.model');
    assert.ok(warning.diagnostics.some(item => item.path === 'plane/@widht'));
    assert.ok(root.getObjectByName(document.includes('boneAttachment') ? 'kept' : 'tested'));
  }
});

test('OgreMax plane upVector uses the source normalized skew basis and direct normal stream', () => {
  const input = '<plane width="2" height="2"><normal z="1"/><upVector y="1" z="1"/></plane>';
  const p = plane(xml(input), context()), position = p.geometry.attributes.position;
  assert.ok(new THREE.Vector3().fromBufferAttribute(position, 0).distanceTo(new THREE.Vector3(-1, Math.SQRT1_2, Math.SQRT1_2)) < 1e-7);
  for (let i = 0; i < position.count; i++) {
    assert.equal(p.geometry.attributes.normal.getZ(i), 1);
    assert.ok(Math.abs(Math.abs(position.getZ(i)) - Math.SQRT1_2) < 1e-7);
  }
  const dot = plane(xml(input), { ...context(), sceneDialect: 'dotscene' });
  assert.equal(dot.geometry.attributes.position.getZ(0), 0);
});

test('plane tessellation accepts 65536 vertices and rejects excess before geometry allocation', () => {
  const p = plane(xml('<plane xSegments="255" ySegments="255"><normal z="1"/></plane>'), context());
  assert.equal(p.geometry.attributes.position.count, 65536);
  p.geometry.dispose(); p.material.dispose();
  for (const [x, y] of [[256, 255], [255, 256], [65536, 1], [Number.MAX_SAFE_INTEGER, 1]]) {
    const ctx = { ...context(), allocated: new Set() };
    assert.throws(() => plane(xml(`<plane xSegments="${x}" ySegments="${y}"><normal z="1"/></plane>`), ctx), { code: 'E_RANGE' });
    assert.equal(ctx.allocated.size, 0);
  }
});

test('plane float32 overflow is rejected before allocation, including overwritten vectors', () => {
  for (const source of [
    '<plane width="1e40"><normal z="1"/></plane>', '<plane height="1e40"><normal z="1"/></plane>',
    '<plane uTile="1e40"><normal z="1"/></plane>', '<plane vTile="1e40"><normal z="1"/></plane>',
    '<plane distance="1e40"><normal z="1"/></plane>',
    '<plane><normal z="1e40"/><normal z="1"/></plane>',
    '<plane><normal z="1"/><upVector y="1e40"/><upVector y="1"/></plane>'
  ]) {
    const ctx = { ...context(), allocated: new Set() };
    assert.throws(() => plane(xml(source), ctx), { code: 'E_FORMAT' });
    assert.equal(ctx.allocated.size, 0);
  }
});

test('combined plane translation overflow rejects before geometry without disposing caller materials', t => {
  let disposed = 0;
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', function () { disposed++; });
  const loader = new OgreMaxLoader(), material = new THREE.MeshBasicMaterial();
  let materialDisposed = 0; material.addEventListener('dispose', () => materialDisposed++);
  loader.materials.set('owned', material);
  assert.throws(() => loader.parse('<scene><nodes><node><plane material="owned" width="3e38" distance="-3e38"><normal x="1" z="1"/><upVector y="1"/></plane></node></nodes></scene>'), { code: 'E_FORMAT' });
  assert.equal(disposed, 0); assert.equal(materialDisposed, 0);
});

test('OgreMax repeated nodes blocks load every child and fold root transforms in source order', () => {
  const quarter = Math.PI / 2;
  const input = `<scene><nodes><node name="first"><position x="1"/></node><position x="2"/><scale x="3" y="3" z="3"/></nodes><nodes><node name="second"><position z="1"/></node><position y="3"/><rotation angleX="0"/></nodes><nodes><rotation angleX="${quarter}" order="zyx"/><scale factor="2"/></nodes></scene>`;
  const root = new OgreMaxLoader().parse(input).scene;
  const nodes = root.getObjectByName('nodes');
  assert.deepEqual(nodes.position.toArray(), [0, 3, 0]);
  assert.deepEqual(nodes.scale.toArray(), [2, 2, 2]);
  const sourceAngle = Math.fround(quarter);
  assert.ok(nodes.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sourceAngle)) < 1e-10);
  assert.ok(root.getObjectByName('first').getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(2 * Math.cos(sourceAngle), 3 + 2 * Math.sin(sourceAngle), 0)) < 1e-9);
  assert.ok(root.getObjectByName('second').getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 3, 2)) < 1e-9);
  for (const invalid of [
    '<scene><nodes/><nodes><position x="bad"/></nodes></scene>',
    '<scene><nodes><position x="bad"/></nodes><nodes><position x="1"/></nodes></scene>',
    '<scene><nodes/><nodes><rotation angleX="bad"/></nodes></scene>'
  ]) assert.throws(() => new OgreMaxLoader().parse(invalid));
  const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene';
  assert.throws(() => loader.parse('<scene><nodes/><nodes/></scene>'), { code: 'E_XML' });
});

test('scene manager requests cannot silently substitute generic runtime for source categories or named plugins', () => {
  for (const sceneDialect of ['ogremax', 'dotscene']) {
    for (const manager of ['generic', 'GENERIC', 'GeNeRiC']) {
      const policy = { ...context(), sceneDialect, strict: true };
      assert.ok(scene(xml(`<scene sceneManager="${manager}"/>`), policy).root.isScene);
      assert.deepEqual(policy.diagnostics, []);
    }
    assert.ok(scene(xml('<scene/>'), { ...context(), sceneDialect, strict: true }).root.isScene);
    for (const manager of ['exteriorClose', 'EXTERIORFAR', 'exteriorRealFar', 'interior', 'OctreeSceneManager']) {
      const policy = { ...context(), sceneDialect, strict: true };
      const root = scene(xml(`<scene sceneManager="${manager}"><nodes><node><plane name="surface"><normal z="1"/></plane></node></nodes></scene>`), policy).root;
      assert.equal(root.userData.ogreSceneManager.implementation, 'native-query-octree');
      assert.deepEqual(policy.diagnostics, []);
      const bounds = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
      assert.deepEqual(queryOgreScene(root, { type: 'box', box: bounds }).map(entry => entry.object.name), ['surface']);
    }
    for (const manager of ['PCZSceneManager', 'constructor', '__proto__', ' generic ', '']) {
      const source = xml(`<scene sceneManager="${manager}"><nodes><node><plane material="unused"><normal z="1"/></plane></node></nodes></scene>`);
      let allocations = 0;
      const strict = { ...context(), sceneDialect, strict: true, material: () => { allocations++; return new THREE.MeshBasicMaterial(); } };
      assert.throws(() => scene(source, strict), error => error.code === 'E_UNSUPPORTED' && error.meta.path === 'scene/@sceneManager' && error.meta.requested === manager);
      assert.equal(allocations, 0, 'manager rejection precedes scene geometry/material construction');
      const warning = { ...context(), sceneDialect };
      const result = scene(source, warning);
      assert.ok(result.root.isScene);
      assert.equal(source.getAttribute('sceneManager'), manager);
      assert.equal(result.root.userData.ogre.attributes.sceneManager, manager);
      assert.equal(warning.diagnostics.length, 1);
      assert.equal(warning.diagnostics[0].path, 'scene/@sceneManager');
      assert.equal(warning.diagnostics[0].requested, manager);
      assert.equal(warning.diagnostics[0].category, ['exteriorclose', 'exteriorfar', 'exteriorrealfar', 'interior'].includes(manager.toLowerCase()) ? manager.toLowerCase() : 'named');
    }
  }
});

test('scene manager rejection reaches sync/async public roots without mesh dependency requests', async t => {
  const requests = transport(t, { 'unused.mesh.xml': meshXML() });
  for (const sceneDialect of ['ogremax', 'dotscene']) {
    for (const manager of ['PCZSceneManager', 'UnregisteredPlugin', '']) {
      const text = `<scene sceneManager="${manager}"><nodes><node><entity meshFile="unused.mesh"/></node></nodes></scene>`;
      const strict = new OgreMaxLoader(); strict.strict = true; strict.sceneDialect = sceneDialect;
      assert.throws(() => strict.parse(text), { code: 'E_UNSUPPORTED' });
      await assert.rejects(strict.parseAsync(text), { code: 'E_UNSUPPORTED' });
      assert.equal(requests.length, 0);
      const warning = new OgreMaxLoader(); warning.sceneDialect = sceneDialect;
      const parsed = warning.parse(text);
      assert.equal(parsed.scene.userData.ogre.attributes.sceneManager, manager);
      assert.equal(warning.diagnostics.filter(entry => entry.path === 'scene/@sceneManager').length, 1);
    }
  }
});

test('scene and nodes root vocabularies distinguish valid exporter fields from typos', () => {
  for (const sceneDialect of ['ogremax', 'dotscene']) {
    const accepted = { ...context(), sceneDialect };
    const attributes = sceneDialect === 'ogremax'
      ? 'formatVersion="1.0" id="s" upAxis="z" unitsPerMeter="2" unitType="metres" minOgreVersion="1.8" ogreMaxVersion="2.6.1" author="tester" application="3DS Max"'
      : 'formatVersion="1.1" id="s" minOgreVersion="1.8" author="tester" sceneManager="generic"';
    const valid = `<scene ${attributes}><nodes><node name="ok"/><position x="2"/></nodes></scene>`;
    const parsed = scene(xml(valid), accepted);
    assert.deepEqual(accepted.diagnostics, []);
    assert.equal(parsed.root.getObjectByName('nodes').position.x, 2);
    assert.ok(parsed.root.getObjectByName('ok'));
    for (const [source, path] of [
      ['<scene upAxix="z"/>', 'scene/@upAxix'],
      ['<scene unitsPerMetre="2"/>', 'scene/@unitsPerMetre'],
      ['<scene ogreMaxVerison="2.6"/>', 'scene/@ogreMaxVerison'],
      ['<scene><nodes visibile="true"/></scene>', 'nodes/@visibile'],
      ['<scene><nodes><positon x="1"/></nodes></scene>', 'nodes/positon'],
      ['<scene><nodes><entitty/></nodes></scene>', 'nodes/entitty']
    ]) {
      const permissive = { ...context(), sceneDialect };
      scene(xml(source), permissive);
      assert.ok(permissive.diagnostics.some(entry => entry.path === path), `${sceneDialect}: ${path}`);
      assert.throws(() => scene(xml(source), { ...context(), sceneDialect, strict: true }), { code: 'E_UNSUPPORTED' }, `${sceneDialect}: ${path}`);
    }
  }
});

test('camera targets resolve forward references at root and under transformed parents', () => {
  const data = scene(xml('<scene><camera name="fixed"><position z="5"/><lookTarget nodeName="target"/></camera><nodes><node name="parent"><position x="2"/><camera name="tracking"><position z="4"/><trackTarget nodeName="target"/></camera></node><node name="target"><position x="1"/></node></nodes></scene>'), context());
  const root = data.root;
  const fixed = root.getObjectByName('fixed'), tracking = root.getObjectByName('tracking'), target = root.getObjectByName('target');
  const direction = object => target.getWorldPosition(new THREE.Vector3()).sub(object.getWorldPosition(new THREE.Vector3())).normalize();
  assert.ok(fixed.getWorldDirection(new THREE.Vector3()).distanceTo(direction(fixed)) < 1e-12);
  assert.ok(tracking.getWorldDirection(new THREE.Vector3()).distanceTo(direction(tracking)) < 1e-12);
  const initial = fixed.quaternion.clone();
  target.position.y = 3;
  root.userData.updateOgre();
  assert.ok(tracking.getWorldDirection(new THREE.Vector3()).distanceTo(direction(tracking)) < 1e-12);
  assert.ok(fixed.quaternion.equals(initial));
  data.finalize();
  assert.ok(fixed.getWorldDirection(new THREE.Vector3()).distanceTo(direction(fixed)) < 1e-12);
  assert.throws(() => scene(xml('<scene><camera><trackTarget nodeName="missing"/></camera></scene>'), context()), /Unknown target/);
});

test('look and moving track cameras use OGRE quaternion orientation under nested nonuniform scale', () => {
  const angle = Math.PI / 4;
  const source = `<scene><nodes><node name="outer"><rotation axisX="0" axisY="0" axisZ="1" angle="${angle}"/><scale x="2" y="1" z="1"/>
    <node name="inner"><rotation axisX="0" axisY="1" axisZ="0" angle="${angle}"/><scale x="1" y="3" z="1"/>
      <camera name="look"><position z="5"/><lookTarget nodeName="target"/></camera>
      <camera name="track"><position z="5"/><trackTarget nodeName="target"><offset x="1"/></trackTarget></camera>
      <node name="nodeLook"><position z="5"/><lookTarget nodeName="target"/></node>
      <node name="nodeTrack"><position z="5"/><trackTarget nodeName="target"><offset x="1"/></trackTarget></node>
    </node></node><node name="target"><position x="1" y="1"/><scale x="2"/></node></nodes></scene>`;
  const imported = scene(xml(source), context()).root;
  const look = imported.getObjectByName('look'), track = imported.getObjectByName('track');
  const nodeLook = imported.getObjectByName('nodeLook'), nodeTrack = imported.getObjectByName('nodeTrack');
  const outer = imported.getObjectByName('outer'), inner = imported.getObjectByName('inner'), target = imported.getObjectByName('target');
  assert.ok(ogreWorldOrientation(null).equals(new THREE.Quaternion()));
  assert.ok(ogreWorldOrientation(inner).angleTo(outer.quaternion.clone().multiply(inner.quaternion)) < 1e-12);
  const shearedMatrix = new THREE.Matrix4().multiplyMatrices(outer.matrixWorld, inner.matrix);
  const shearedOrientation = new THREE.Quaternion();
  shearedMatrix.decompose(new THREE.Vector3(), shearedOrientation, new THREE.Vector3());
  assert.ok(shearedOrientation.angleTo(ogreWorldOrientation(inner)) > 0.1,
    'Ordinary Three.js matrix multiplication would shear the source orientation');
  const aimedAt = (object, offset) => ogreWorldPosition(target, offset).sub(ogreWorldPosition(object)).normalize();
  const nodeAimedAt = (object, offset) => ogreWorldPosition(target).add(offset).sub(ogreWorldPosition(object)).normalize();
  const expectedLook = aimedAt(look, new THREE.Vector3());
  assert.ok(look.getWorldDirection(new THREE.Vector3()).distanceTo(expectedLook) < 1e-10);
  assert.ok(track.getWorldDirection(new THREE.Vector3()).distanceTo(aimedAt(track, new THREE.Vector3(1, 0, 0))) < 1e-10);
  const nodeDirection = object => new THREE.Vector3(0, 0, -1).applyQuaternion(ogreWorldOrientation(object));
  assert.ok(nodeDirection(nodeLook).distanceTo(aimedAt(nodeLook, new THREE.Vector3())) < 1e-10);
  assert.ok(nodeDirection(nodeTrack).distanceTo(nodeAimedAt(nodeTrack, new THREE.Vector3(1, 0, 0))) < 1e-10);
  const fixed = look.quaternion.clone();
  target.position.x = -2;
  target.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  outer.scale.x = 3;
  imported.userData.updateOgre();
  assert.ok(track.getWorldDirection(new THREE.Vector3()).distanceTo(aimedAt(track, new THREE.Vector3(1, 0, 0))) < 1e-10);
  assert.ok(nodeDirection(nodeTrack).distanceTo(nodeAimedAt(nodeTrack, new THREE.Vector3(1, 0, 0))) < 1e-10);
  assert.ok(look.quaternion.equals(fixed), 'One-shot lookTarget must not start tracking after parent or target motion');
});

test('derived camera and target positions use OGRE scale/orientation composition without shear', () => {
  const angle = Math.PI / 4;
  const source = `<scene><nodes><node name="outer"><rotation axisX="0" axisY="0" axisZ="1" angle="${angle}"/><scale x="2" y="1" z="1"/>
    <node name="inner"><rotation axisX="0" axisY="1" axisZ="0" angle="${angle}"/><scale x="1" y="3" z="1"/>
      <camera name="eye"><position x="1" z="5"/><lookTarget nodeName="target"/></camera>
      <node name="target"><position x="2" z="-1"/></node>
      <node name="tracker"><position z="4"/><trackTarget nodeName="target"><offset x="1"/></trackTarget></node>
    </node></node></nodes></scene>`;
  const root = scene(xml(source), context()).root;
  const outer = root.getObjectByName('outer'), inner = root.getObjectByName('inner');
  const eye = root.getObjectByName('eye'), target = root.getObjectByName('target'), tracker = root.getObjectByName('tracker');
  const parentOrientation = outer.quaternion.clone().multiply(inner.quaternion);
  const parentScale = outer.scale.clone().multiply(inner.scale);
  const innerPosition = inner.position.clone().multiply(outer.scale).applyQuaternion(outer.quaternion).add(outer.position);
  const expected = object => object.position.clone().multiply(parentScale).applyQuaternion(parentOrientation).add(innerPosition);
  const eyePosition = expected(eye), targetPosition = expected(target);
  assert.ok(eye.getWorldPosition(new THREE.Vector3()).distanceTo(eyePosition) < 1e-10);
  assert.ok(ogreWorldPosition(target).distanceTo(targetPosition) < 1e-10);
  const threeTarget = target.position.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(outer.matrixWorld, inner.matrix));
  assert.ok(threeTarget.distanceTo(targetPosition) > 0.1, 'Ordinary Three.js matrix multiplication introduces shear');
  assert.ok(eye.getWorldDirection(new THREE.Vector3()).distanceTo(targetPosition.clone().sub(eyePosition).normalize()) < 1e-10);
  const targetOffset = new THREE.Vector3(1, 0, 0).add(targetPosition);
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(ogreWorldOrientation(tracker))
    .distanceTo(targetOffset.sub(expected(tracker)).normalize()) < 1e-10);
});

test('nested XML nodes render with OGRE derived transforms across both Three.js update paths', () => {
  const quarter = Math.PI / 4;
  const source = `<scene><nodes><node name="outer"><rotation axisX="0" axisY="0" axisZ="1" angle="${quarter}"/><scale x="2" y="1" z="1"/>
    <node name="inner"><position x="1"/><rotation axisX="0" axisY="1" axisZ="0" angle="${quarter}"/><scale x="1" y="3" z="1"/>
      <node name="leaf"><position x="2" z="1"/><plane name="surface"><normal z="1"/></plane></node>
    </node></node></nodes></scene>`;
  const imported = scene(xml(source), context()).root;
  const outer = imported.getObjectByName('outer'), inner = imported.getObjectByName('inner');
  const leaf = imported.getObjectByName('leaf'), surface = imported.getObjectByName('surface');
  const expected = () => {
    const orientation = outer.quaternion.clone().multiply(inner.quaternion);
    const scale = outer.scale.clone().multiply(inner.scale);
    const position = inner.position.clone().multiply(outer.scale).applyQuaternion(outer.quaternion).add(outer.position);
    position.add(leaf.position.clone().multiply(scale).applyQuaternion(orientation));
    return { position, orientation: orientation.multiply(leaf.quaternion), scale: scale.multiply(leaf.scale) };
  };
  for (const update of [() => imported.updateMatrixWorld(true), () => surface.updateWorldMatrix(true, false)]) {
    update();
    const { position, orientation, scale } = expected();
    assert.ok(leaf.getWorldPosition(new THREE.Vector3()).distanceTo(position) < 1e-10);
    assert.ok(leaf.getWorldQuaternion(new THREE.Quaternion()).angleTo(orientation) < 1e-10);
    assert.ok(leaf.getWorldScale(new THREE.Vector3()).distanceTo(scale) < 1e-10);
    assert.ok(surface.localToWorld(new THREE.Vector3()).distanceTo(position) < 1e-10);
    outer.scale.x = 3;
    leaf.position.z = 2;
  }
});

test('XML node respects manual matrices and Three.js world-update controls', () => {
  const root = new OgreSceneNode();
  root.matrixAutoUpdate = false;
  root.matrix.makeTranslation(2, 0, 0);
  const child = new THREE.Group(); child.position.x = 1; child.matrixWorldAutoUpdate = false;
  root.add(child);
  root.updateMatrixWorld(true);
  assert.equal(root.getWorldPosition(new THREE.Vector3()).x, 2);
  assert.equal(child.getWorldPosition(new THREE.Vector3()).x, 3);
  root.matrixWorldNeedsUpdate = false;
  root.updateMatrixWorld(false);
  root.updateWorldMatrix(false, true);
  const parent = new THREE.Group(); parent.position.x = 4; parent.add(root);
  root.updateWorldMatrix(true, false);
  assert.equal(root.getWorldPosition(new THREE.Vector3()).x, 6);
  const nested = new OgreSceneNode(); nested.position.x = 1; root.add(nested);
  root.updateMatrixWorld(true);
  assert.equal(nested.getWorldPosition(new THREE.Vector3()).x, 7,
    'A caller-supplied matrix is the transform boundary for nested XML nodes');
});

test('repeated OgreMax camera clipping replaces both distances in XML order', () => {
  const last = camera(xml('<camera><clipping near="4" far="8"/><clipping near="2" far="12"/></camera>'));
  assert.equal(last.near, 2); assert.equal(last.far, 12);
  const reset = camera(xml('<camera><clipping near="4" far="8"/><clipping far="20"/></camera>'));
  assert.equal(reset.near, 1); assert.equal(reset.far, 20);
  const empty = camera(xml('<camera><clipping near="4" far="8"/><clipping/></camera>'));
  assert.equal(empty.near, 1); assert.equal(empty.far, 10000);
  const zeroFar = camera(xml('<camera><clipping near="4" far="8"/><clipping far="0"/></camera>'));
  assert.equal(zeroFar.near, 1); assert.equal(zeroFar.far, Infinity);
  const orthographic = camera(xml('<camera type="orthographic"><clipping near="2" far="4"/><clipping near="3" far="0"/></camera>'));
  assert.equal(orthographic.near, 3); assert.equal(orthographic.far, 600003);
  const dot = camera(xml('<camera><clipping near="4" far="8"/><clipping near="2" far="12"/></camera>'), 'dotscene');
  assert.equal(dot.near, 4); assert.equal(dot.far, 8);
  for (const invalid of [
    '<clipping near="NaN"/><clipping near="2" far="12"/>',
    '<clipping near="9" far="8"/><clipping near="2" far="12"/>',
    '<clipping near="0"/><clipping near="2" far="12"/>'
  ]) assert.throws(() => camera(xml(`<camera>${invalid}</camera>`)));
});

test('camera movable flags do not become the camera viewport layer mask', () => {
  const source = xml('<scene><camera name="view" visible="false" queryFlags="2147483648" visibilityFlags="2"/></scene>');
  const imported = scene(source, context()).root.getObjectByName('view');
  assert.equal(imported.visible, false);
  assert.equal(imported.userData.ogreQueryFlags, 2147483648);
  assert.equal(imported.userData.ogreVisibilityFlags, 2);
  assert.equal(imported.layers.mask, 1);
  const clone = imported.clone();
  assert.equal(clone.visible, false);
  assert.equal(clone.userData.ogreQueryFlags, 2147483648);
  assert.equal(clone.userData.ogreVisibilityFlags, 2);
  assert.equal(clone.layers.mask, 1);
  const defaults = camera(xml('<camera queryFlags="0" visibilityFlags="0"/>'));
  assert.equal(defaults.userData.ogreQueryFlags, 0xffffffff);
  assert.equal(defaults.userData.ogreVisibilityFlags, 0xffffffff);
  for (const value of ['-1', '1.5', 'NaN', '4294967296', '']) {
    assert.throws(() => camera(xml(`<camera queryFlags="${value}"/>`)));
    assert.throws(() => camera(xml(`<camera visibilityFlags="${value}"/>`)));
  }
  for (const value of ['maybe', '']) assert.throws(() => camera(xml(`<camera visible="${value}"/>`)));
});

test('OgreMax environment repeated colours and clipping use final source values', () => {
  const imported = scene(xml('<scene><environment><colourAmbient r="1"/><colourBackground r="1"/><clipping near="3" far="100"/><fog mode="linear" linearStart="0.2" linearEnd="0.8"/><colourAmbient g="1"/><colourBackground b="1"/><clipping far="50"/></environment></scene>'), context()).root;
  assert.deepEqual(imported.background.toArray(), [0, 0, 1]);
  assert.deepEqual(imported.children.find(object => object.isAmbientLight).color.toArray(), [0, 1, 0]);
  assert.deepEqual(imported.userData.ogreEnvironmentClipping, { near: 1, far: 50 });
  assert.equal(imported.fog.near, 10); assert.equal(imported.fog.far, 40);
  const empty = scene(xml('<scene><environment/></scene>'), context()).root;
  assert.deepEqual(empty.userData.ogreEnvironmentClipping, { near: 0, far: 10000 });
  const dot = scene(xml('<scene><environment><colourBackground r="1"/><colourBackground b="1"/><clipping near="3" far="100"/><clipping far="50"/></environment></scene>'), { ...context(), sceneDialect: 'dotscene' }).root;
  assert.deepEqual(dot.background.toArray(), [1, 0, 0]);
  assert.deepEqual(dot.userData.ogreEnvironmentClipping, { near: 3, far: 100 });
  for (const content of [
    '<clipping near="bad"/><clipping far="50"/>',
    '<clipping near="8" far="7"/><clipping far="50"/>',
    '<colourBackground r="bad"/><colourBackground b="1"/>',
    '<colourAmbient g="bad"/><colourAmbient r="1"/>'
  ]) assert.throws(() => scene(xml(`<scene><environment>${content}</environment></scene>`), context()));
});

test('repeated environment fog uses final clipping and carries prior parameters', () => {
  const source = '<scene><environment><fog mode="exp" expDensity="0.04" linearStart="0.2" linearEnd="0.8"><colourDiffuse r="1"/></fog><clipping far="50"/><fog mode="linear" linearEnd="0.9"/><clipping far="100"/></environment></scene>';
  const imported = scene(xml(source), context()).root;
  assert.equal(imported.fog.ogreMode, 'linear');
  assert.equal(imported.fog.near, 20); assert.equal(imported.fog.far, 90);
  assert.deepEqual(imported.fog.color.toArray(), [1, 0, 0]);
  const cleared = scene(xml('<scene><environment><fog mode="exp"/><fog/></environment></scene>'), context()).root;
  assert.equal(cleared.fog, null);
  const dot = scene(xml('<scene><environment><fog mode="exp" expDensity="0.04"/><fog mode="none"/></environment></scene>'), { ...context(), sceneDialect: 'dotscene' }).root;
  assert.equal(dot.fog.ogreMode, 'exp'); assert.equal(dot.fog.density, 0.04);
  assert.throws(() => scene(xml('<scene><environment><fog mode="bad"/><fog mode="linear"/></environment></scene>'), context()));
});

test('scene hierarchy preserves transforms, properties and converts coordinates on request', () => {
  const input = '<scene upAxis="z" unitsPerMeter="100"><nodes><node name="a" visibility="false"><position z="100"/><node name="b"><position x="10"/></node><entity name="first"/><entity name="second" visible="false"/><userData><property name="mass" type="float" data="1.5"/><property name="active" type="bool" data="true"/><property name="label" data="hi"/><property name="count" type="int" data="2"/></userData></node></nodes><environment><colourBackground r="0.1" g="0.2" b="0.3"/><colourAmbient r="0.4" g="0.4" b="0.4"/></environment></scene>';
  const ctx = context(); const data = scene(xml(input), ctx);
  assert.equal(data.entities.length, 2); assert.equal(data.root.background.r, 0.1);
  const sparse = scene(xml('<scene><environment><colourBackground g="1"/><colourAmbient b="1"/></environment></scene>'), context());
  assert.deepEqual(sparse.root.background.toArray(), [0, 1, 0]);
  assert.deepEqual(sparse.root.children.find(object => object.isAmbientLight).color.toArray(), [0, 0, 1]);
  assert.equal(data.root.getObjectByName('a').position.z, 100); assert.equal(data.root.getObjectByName('b').position.x, 10);
  assert.equal(data.root.getObjectByName('a').visible, true); assert.equal(data.root.getObjectByName('a').userData.mass, 1.5);
  ctx.convertCoordinates = true; const converted = scene(xml(input), ctx);
  const position = converted.root.getObjectByName('a').getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(position.y - 1) < 1e-8); assert.equal(converted.root.up.y, 1);
  for (const invalid of ['<scene upAxis="w"/>', '<scene unitsPerMeter="-1"/>']) assert.throws(() => scene(xml(invalid), ctx));
});

test('scene up-axis and numeric units convert every source axis without treating unitType as a scale', () => {
  for (const axis of ['x', 'y', 'z']) {
    for (const units of [0.25, 1, 100]) {
      const source = `<scene upAxis="${axis}" unitsPerMeter="${units}" unitType="display-only"><nodes><node name="origin"><position ${axis}="${2 * units}"/><node name="offset"><position ${axis}="${units}"/></node></node></nodes></scene>`;
      const raw = scene(xml(source), context()).root;
      const rawOrigin = raw.getObjectByName('origin');
      const rawOffset = raw.getObjectByName('offset');
      assert.equal(raw.up[axis], 1);
      assert.equal(rawOrigin.getWorldPosition(new THREE.Vector3())[axis], 2 * units);
      assert.equal(rawOffset.getWorldPosition(new THREE.Vector3())[axis], 3 * units);
      assert.equal(raw.userData.ogreUnitsPerMeter, units);
      assert.equal(raw.userData.ogreUnitConversion, 1);
      assert.equal(raw.userData.ogre.attributes.unitType, 'display-only');
      const converted = scene(xml(source), { ...context(), convertCoordinates: true }).root;
      const origin = converted.getObjectByName('origin').getWorldPosition(new THREE.Vector3());
      const offset = converted.getObjectByName('offset').getWorldPosition(new THREE.Vector3());
      assert.ok(origin.distanceTo(new THREE.Vector3(0, 2, 0)) < 1e-9, `${axis}/${units}: origin`);
      assert.ok(offset.distanceTo(new THREE.Vector3(0, 3, 0)) < 1e-9, `${axis}/${units}: nested offset`);
      assert.deepEqual(converted.up.toArray(), [0, 1, 0]);
      assert.equal(converted.userData.ogreUnitConversion, units);
    }
  }
  for (const value of ['-1', 'NaN', 'Infinity', '1e999', 'abc', '']) {
    assert.throws(() => scene(xml(`<scene unitsPerMeter="${value}"/>`), context()), `invalid unitsPerMeter ${value}`);
  }
  assert.equal(scene(xml('<scene upAxis="Z"/>'), context()).root.up.z, 1);
});

test('omitted and zero OgreMax units remain unspecified while conversion stays finite', () => {
  for (const units of ['', ' unitsPerMeter="0"']) {
    const input = `<scene upAxis="z"${units}><nodes><node name="point"><position z="2"/></node></nodes><environment><fog mode="linear" linearStart="0.2" linearEnd="0.8"/></environment></scene>`;
    const raw = scene(xml(input), context()).root;
    assert.equal(raw.userData.ogreUnitsPerMeter, 0);
    assert.equal(raw.userData.ogreUnitConversion, 1);
    assert.deepEqual(raw.getObjectByName('point').getWorldPosition(new THREE.Vector3()).toArray(), [0, 0, 2]);
    const converted = scene(xml(input), { ...context(), convertCoordinates: true }).root;
    assert.equal(converted.userData.ogreUnitsPerMeter, 0);
    assert.equal(converted.userData.ogreUnitConversion, 1);
    assert.deepEqual(converted.getObjectByName('point').getWorldPosition(new THREE.Vector3()).toArray().map(Math.round), [0, 2, 0]);
    assert.equal(converted.getObjectByName('ogreCoordinates').userData.ogreUnitScale, 1);
    assert.ok(Number.isFinite(converted.fog.near) && Number.isFinite(converted.fog.far));
  }
});

test('scene XML routes Euler units and OgreMax order through nested nodes and cameras', () => {
  const radians = Math.PI / 2;
  const ogre = scene(xml(`<scene><nodes><node name="turn"><rotation angleX="${radians}" order="zxy"/><camera name="view"><rotation angleX="${radians}" order="xzy"/></camera></node></nodes></scene>`), { ...context(), sceneDialect: 'ogremax' }).root;
  const turn = ogre.getObjectByName('turn');
  assert.ok(turn.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), radians)) < 1e-6);
  assert.ok(ogre.getObjectByName('view').quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), radians)) < 1e-6);
  const dot = scene(xml('<scene><nodes><node name="turn"><rotation angleX="90"/></node></nodes></scene>'), { ...context(), sceneDialect: 'dotscene' }).root;
  assert.ok(dot.getObjectByName('turn').quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)) < 1e-6);
  const set = billboards(xml(`<billboardSet><rotation angleX="${radians}" order="zxy"/><billboard/></billboardSet>`), { ...context(), sceneDialect: 'ogremax', strict: true });
  assert.ok(set.quaternion.angleTo(turn.quaternion) < 1e-6, 'strict XML billboard validation must accept OgreMax Euler order');
  assert.throws(() => scene(xml('<scene><nodes><node><rotation angleY="1"/></node></nodes></scene>'), context()), { code: 'E_FORMAT' });
});

test('XML camera view inherits scaled position and rotation but not parent scale', () => {
  const radians = Math.PI / 2;
  for (const type of ['perspective', 'orthographic']) {
    const root = scene(xml(`<scene><nodes><node name="scaled"><rotation axisX="0" axisY="0" axisZ="1" angle="${radians}"/><scale x="2" y="3" z="4"/>
      <camera name="view" type="${type}" orthoWidth="4"><position x="1" z="5"/><normal x="1"/><clipping near="1" far="100"/></camera>
    </node></nodes></scene>`), context()).root;
    const imported = root.getObjectByName('view');
    root.updateMatrixWorld(true);
    const position = new THREE.Vector3().setFromMatrixPosition(imported.matrixWorld);
    const sourceAngle = Math.fround(radians);
    const forward = new THREE.Vector3(Math.cos(sourceAngle), Math.sin(sourceAngle), 0);
    assert.ok(position.distanceTo(new THREE.Vector3(2 * forward.x, 2 * forward.y, 20)) < 1e-10, type);
    assert.ok(imported.getWorldDirection(new THREE.Vector3()).distanceTo(forward) < 1e-10, type);
    const scale = new THREE.Vector3();
    imported.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
    assert.ok(scale.distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-10, type);
    const origin = new THREE.Vector3().applyMatrix4(imported.matrixWorldInverse);
    assert.ok(origin.distanceTo(position.clone().applyQuaternion(imported.getWorldQuaternion(new THREE.Quaternion()).invert()).negate()) < 1e-10, type);
    const clone = imported.clone(); root.getObjectByName('scaled').add(clone);
    clone.position.x = -1;
    root.updateMatrixWorld(true);
    assert.ok(new THREE.Vector3().setFromMatrixPosition(clone.matrixWorld).distanceTo(new THREE.Vector3(-2 * forward.x, -2 * forward.y, 20)) < 1e-10, `${type} clone`);
    assert.ok(clone.getWorldDirection(new THREE.Vector3()).distanceTo(forward) < 1e-10, `${type} clone orientation`);
  }
  const cameraWithoutParent = camera(xml('<camera><clipping near="1" far="100"/></camera>'));
  cameraWithoutParent.position.z = 5;
  cameraWithoutParent.updateMatrixWorld();
  assert.equal(cameraWithoutParent.matrixWorld.elements[14], 5);
});

test('lights and cameras create native objects and reject invalid definitions', () => {
  for (const type of ['point', 'directional', 'spot', 'rect']) {
    const result = light(xml(`<light type="${type}" name="l"><normal z="-1"/><lightRange inner="0.5" outer="1"/><lightSourceSize width="2" height="3"/></light>`));
    assert.equal(result.isLight, true); assert.equal(result.name, 'l');
  }
  assert.ok(light(xml('<light/>')).isPointLight);
  assert.equal(light(xml('<light power="3"/>')).intensity, 3);
  assert.equal(light(xml('<light powerScale="2"/>')).intensity, 2);
  assert.equal(light(xml('<light power="0" powerScale="0"/>')).intensity, 0);
  const masked = light(xml('<light visibilityFlags="2147483648" queryFlags="2"/>'));
  assert.equal(masked.layers.mask, 2147483648);
  assert.equal(masked.userData.ogreQueryFlags, 2);
  for (const invalid of ['<light type="__proto__"/>', '<light type="constructor"/>', '<light power="-1"/>', '<light power="1" powerScale="2"/>', '<light><lightAttenuation range="-1"/></light>', '<light type="rect"><lightSourceSize width="0"/></light>', '<light type="rect"><lightSourceSize height="0"/></light>']) assert.throws(() => light(xml(invalid)));
  assert.ok(light(xml('<light type="spot"/>')).target);
  assert.throws(() => light(xml('<light type="bad"/>')));
  assert.ok(camera(xml('<camera/>')).isPerspectiveCamera);
  const infinite = camera(xml('<camera><clipping near="1" far="0"/></camera>'));
  assert.equal(infinite.far, Infinity);
  assert.ok(infinite.projectionMatrix.elements.every(Number.isFinite));
  assert.ok(infinite.projectionMatrixInverse.elements.every(Number.isFinite));
  assert.ok(Math.abs(new THREE.Vector3(0, 0, -1).applyMatrix4(infinite.projectionMatrix).z + 1) < Number.EPSILON);
  assert.equal(infinite.projectionMatrix.elements[10], 0.00001 - 1);
  assert.equal(infinite.projectionMatrix.elements[14], 0.00001 - 2);
  assert.ok(new THREE.Vector3(0, 0, -1e9).applyMatrix4(infinite.projectionMatrix).z < 1);
  const infiniteClone = infinite.clone(); infiniteClone.zoom = 2; infiniteClone.updateProjectionMatrix();
  assert.equal(infiniteClone.projectionMatrix.elements[0], infinite.projectionMatrix.elements[0] * 2);
  infiniteClone.far = 100; infiniteClone.updateProjectionMatrix();
  assert.ok(infiniteClone.projectionMatrix.elements.every(Number.isFinite));
  assert.equal(camera(xml('<camera/>')).fov, 90);
  assert.equal(camera(xml('<camera/>')).aspect, 1.33);
  assert.equal(camera(xml('<camera/>')).near, 100);
  assert.equal(camera(xml('<camera/>')).far, 100000);
  assert.equal(camera(xml('<camera><clipping/></camera>')).near, 1);
  assert.equal(camera(xml('<camera><clipping/></camera>')).far, 10000);
  assert.equal(camera(xml('<camera><clipping near="2"/></camera>')).far, 10000);
  assert.equal(camera(xml('<camera/>'), 'dotscene').near, 0.1);
  assert.equal(camera(xml('<camera/>'), 'dotscene').far, 1000);
  assert.equal(camera(xml('<camera type="OrThoGRAPHIC" projectionType="orthographic"/>')).top, 500);
  const laterWindow = camera(xml('<camera projectionType="orthographic" aspectRatio="4" orthoWidth="12" orthoHeight="6"/>'));
  assert.deepEqual([laterWindow.left, laterWindow.right, laterWindow.bottom, laterWindow.top], [-6, 6, -3, 3]);
  assert.equal(camera(xml('<camera projectionType="orthographic"/>')).top, 25);
  const orthoInfinite = camera(xml('<camera type="orthographic" orthoWidth="2"><clipping near="1" far="0"/></camera>'));
  assert.equal(orthoInfinite.far, 200001);
  assert.ok(Math.abs(orthoInfinite.projectionMatrix.elements[10] + 0.00001) < 1e-15);
  assert.ok(Math.abs(orthoInfinite.projectionMatrix.elements[14] + 1.00001) < 1e-15);
  assert.ok(orthoInfinite.projectionMatrixInverse.elements.every(Number.isFinite));
  const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(new THREE.Vector2(), orthoInfinite);
  assert.ok(raycaster.ray.origin.toArray().every(Number.isFinite));
  orthoInfinite.zoom = 2; orthoInfinite.updateProjectionMatrix();
  assert.ok(orthoInfinite.projectionMatrix.elements.every(Number.isFinite));
  assert.throws(() => camera(xml('<camera type="orthographic"><clipping near="0" far="0"/></camera>')));
  assert.throws(() => camera(xml('<camera type="orthographic"><clipping near="1e308" far="0"/></camera>')));
  assert.equal(camera(xml('<camera/>'), 'dotscene').fov, 45);
  assert.equal(camera(xml('<camera/>'), 'dotscene').aspect, 1);
  assert.throws(() => camera(xml('<camera/>'), 'typo'));
  const dotCameras = scene(xml('<scene><camera name="rootCamera"/><nodes><node><camera name="nestedCamera"/></node></nodes></scene>'), { ...context(), sceneDialect: 'dotscene' }).root;
  assert.equal(dotCameras.getObjectByName('rootCamera').fov, 45);
  assert.equal(dotCameras.getObjectByName('nestedCamera').fov, 45);
  const environmentCamera = scene(xml('<scene><environment><camera name="environmentCamera"><position z="5"/><lookTarget nodeName="focus"/></camera></environment><nodes><node name="focus"><position x="2"/></node></nodes></scene>'), { ...context(), sceneDialect: 'dotscene', strict: true }).root.getObjectByName('environmentCamera');
  assert.equal(environmentCamera.fov, 45);
  assert.ok(environmentCamera.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(2, 0, -5).normalize()) < 1e-12);
  assert.ok(camera(xml('<camera type="orthographic"><clipping near="0" far="10"/></camera>')).isOrthographicCamera);
  assert.ok(camera(xml('<camera type="perspective" projectionType="perspective"/>')).isPerspectiveCamera);
  const aimed = camera(xml('<camera><normal x="1"/></camera>'));
  assert.ok(aimed.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  for (const invalid of ['<camera type="orthographic" projectionType="perspective"/>', '<camera orthoWidth="0"/>', '<camera fov="0"/>', '<camera fov="3.2"/>', '<camera><normal x="mistake"/></camera>', '<camera><clipping near="0"/></camera>']) assert.throws(() => camera(xml(invalid)));
  assert.ok(camera(xml('<camera projectionType="orthographic" aspectRatio="2"/>')).isOrthographicCamera);
  for (const invalid of ['<camera projectionType="bad"/>', '<camera><clipping near="2" far="1"/></camera>', '<camera aspectRatio="0"/>']) assert.throws(() => camera(xml(invalid)));
  const data = scene(xml('<scene><light/><camera/><nodes><node><light/><camera/></node></nodes></scene>'), context());
  let count = 0; data.root.traverse(o => { if (o.isCamera || o.isLight) count++; }); assert.equal(count, 4);
});

test('spotlights retain OGRE cone defaults and validated falloff exponents', () => {
  for (const range of ['', '<lightRange/>']) {
    const spot = light(xml(`<light type="spot">${range}</light>`));
    assert.equal(spot.angle, THREE.MathUtils.degToRad(20));
    assert.equal(spot.penumbra, 0.25);
    assert.equal(spot.userData.ogreSpotFalloff, 2);
  }
  for (const falloff of [0, 0.5, 1, 2, 128]) {
    const spot = light(xml(`<light type="spot"><lightRange inner="0.5" outer="1" falloff="${falloff}"/></light>`));
    assert.equal(spot.angle, 0.5); assert.equal(spot.penumbra, 0.5);
    assert.equal(spot.userData.ogreSpotFalloff, falloff);
    assert.equal(spot.clone().userData.ogreSpotFalloff, falloff);
  }
  const hard = light(xml('<light type="spot"><lightRange inner="1" outer="1" falloff="0"/></light>'));
  assert.equal(hard.penumbra, 0);
  const empty = light(xml('<light type="spot" castShadows="true" affectSpecular="false"><lightRange inner="0" outer="0"/></light>'));
  assert.equal(empty.angle, 0); assert.equal(empty.penumbra, 0); assert.equal(empty.castShadow, false);
  assert.deepEqual(empty.userData.ogreLightContributions, { diffuse: true, specular: false, ambient: false });
  const ambient = light(xml('<light ambientOnly="true" castShadows="true"/>'));
  assert.equal(ambient.castShadow, false);
  assert.throws(() => light(xml('<light ambientOnly="maybe"/>')), { code: 'E_FORMAT' });
  assert.equal(light(xml('<light type="spot"><lightRange inner="0"/></light>')).penumbra, 1);
  assert.equal(light(xml('<light type="spot"><lightRange falloff=""/></light>')).userData.ogreSpotFalloff, 2);
  for (const falloff of ['-1', 'NaN', 'Infinity', '1e39', 'two', '2oops']) {
    assert.throws(() => light(xml(`<light type="spot"><lightRange falloff="${falloff}"/></light>`)), { code: 'E_FORMAT' });
  }
});

test('repeated OgreMax light fields use full colour replacement and incremental cone/attenuation updates', () => {
  const source = '<light type="spot"><colourDiffuse r="1"/><colourDiffuse b="1"/>'
    + '<colourSpecular g="1"/><colourSpecular r="0.5"/>'
    + '<lightAttenuation range="50" constant="2" linear="0.1"/>'
    + '<lightAttenuation range="" constant="" quadric="0.02"/>'
    + '<lightAttenuation quadratic="0.03"/>'
    + '<lightRange inner="0.4" outer="1" falloff="3"/>'
    + '<lightRange inner="" outer="1.2" falloff=""/>'
    + '<lightRange falloff="1"/>'
    + '<normal x="1"/><normal y="1"/></light>';
  const spot = light(xml(source.replace('type="spot"', 'type="SpOT"')), context());
  assert.deepEqual(spot.color.toArray(), [0, 0, 1]);
  assert.deepEqual(spot.userData.ogreSpecularColor, [0.5, 0, 0]);
  assert.deepEqual(spot.userData.ogreAttenuation, { range: 50, constant: 2, linear: 0.1, quadric: 0.03 });
  assert.equal(spot.distance, 50);
  assert.equal(spot.angle, 0.6); assert.ok(Math.abs(spot.penumbra - 2 / 3) < 1e-12);
  assert.equal(spot.userData.ogreSpotFalloff, 1);
  assert.deepEqual(spot.target.position.toArray(), [0, 1, 0]);
  assert.deepEqual(light(xml('<light type="spot"><lightAttenuation linear="0.2"/></light>')).userData.ogreAttenuation,
    { range: 100000, constant: 1, linear: 0.2, quadric: 0 });
  const dotscene = light(xml(source), { ...context(), sceneDialect: 'dotscene' });
  assert.deepEqual(dotscene.color.toArray(), [1, 0, 0]);
  assert.equal(dotscene.distance, 50);
  assert.equal(dotscene.userData.ogreAttenuation.quadric, 0);
  assert.equal(dotscene.angle, 0.5);
  assert.deepEqual(dotscene.target.position.toArray(), [1, 0, 0]);
  const rectangle = light(xml('<light type="rect"><lightSourceSize width="2" height="3"/><lightSourceSize width="4" height="5"/></light>'));
  assert.equal(rectangle.width, 4); assert.equal(rectangle.height, 5);
  const ltc = THREE.UniformsLib.LTC_FLOAT_1;
  assert.equal(ltc.isDataTexture, true, 'XML rect lights must initialize the WebGL LTC data');
  assert.equal(THREE.UniformsLib.LTC_HALF_2.isDataTexture, true);
  const aimed = light(xml('<light type="rect"><normal z="-1"/><normal x="1"/></light>'));
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(aimed.quaternion).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  assert.equal(THREE.UniformsLib.LTC_FLOAT_1, ltc, 'later rect lights must reuse the initialized uniform textures');
  const dotAimed = light(xml('<light type="rect"><normal x="1"/><normal z="-1"/></light>'), { ...context(), sceneDialect: 'dotscene' });
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(dotAimed.quaternion).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  for (const invalid of ['<light type="rect"><normal/></light>', '<light type="rect"><normal x="bad"/><normal z="-1"/></light>']) {
    assert.throws(() => light(xml(invalid)), { code: 'E_FORMAT' });
  }
  for (const malformed of [
    '<light><colourDiffuse r="1e39"/><colourDiffuse r="1"/></light>',
    '<light><lightAttenuation range="-1"/><lightAttenuation range="2"/></light>',
    '<light><lightAttenuation quadric="1" quadratic="2"/><lightAttenuation quadric="3"/></light>',
    '<light type="spot"><lightRange falloff="-1"/><lightRange falloff="2"/></light>',
    '<light type="rect"><lightSourceSize width="0"/><lightSourceSize width="2"/></light>'
  ]) assert.throws(() => light(xml(malformed)), { code: 'E_FORMAT' });
});

test('XML lights preserve separate diffuse/specular colours and OGRE black specular default', () => {
  for (const type of ['point', 'spot', 'directional', 'rect']) {
    const defaultLight = light(xml(`<light type="${type}"/>`));
    assert.deepEqual(defaultLight.color.toArray(), [1, 1, 1]);
    assert.deepEqual(defaultLight.userData.ogreSpecularColor, [0, 0, 0]);
    const custom = light(xml(`<light type="${type}"><colourDiffuse r="0" g="0.25" b="0"/><colourSpecular r="0.5" g="0" b="1"/></light>`));
    assert.deepEqual(custom.color.toArray(), [0, 0.25, 0]);
    assert.deepEqual(custom.userData.ogreSpecularColor, [0.5, 0, 1]);
    assert.deepEqual(custom.clone().userData.ogreSpecularColor, [0.5, 0, 1]);
    assert.throws(() => light(xml(`<light type="${type}"><colourSpecular r="NaN"/></light>`)), { code: 'E_FORMAT' });
    assert.throws(() => light(xml(`<light type="${type}"><colourSpecular r="1e39"/></light>`)), { code: 'E_FORMAT' });
    assert.throws(() => light(xml(`<light type="${type}"><colourDiffuse b="1e39"/></light>`)), { code: 'E_FORMAT' });
  }
});

test('sparse light colours use OgreMax zero channels and both attenuation coefficient spellings', () => {
  const source = light(xml('<light><colourDiffuse g="0.5"/><colourSpecular b="0.25"/><lightAttenuation quadratic="0.125"/></light>'));
  assert.deepEqual(source.color.toArray(), [0, 0.5, 0]);
  assert.deepEqual(source.userData.ogreSpecularColor, [0, 0, 0.25]);
  assert.equal(source.userData.ogreAttenuation.quadric, 0.125);
  assert.equal(light(xml('<light><lightAttenuation quadric="0.25" quadratic="0.25"/></light>')).userData.ogreAttenuation.quadric, 0.25);
  assert.throws(() => light(xml('<light><lightAttenuation quadric="0.25" quadratic="0.5"/></light>')), { code: 'E_FORMAT' });
});

test('light XML reports misspelled children and attributes at root and nested positions', () => {
  for (const container of [
    '<light name="x" powre="2"/>',
    '<light name="x"><colourSpectral r="1"/></light>',
    '<light name="x"><colourDiffuse green="0.5"/></light>',
    '<light name="x"><lightAttenuation quadrik="0.5"/></light>',
    '<light name="x"><lightRange folloff="2"/></light>',
    '<light name="x"><colourDiffuse><wrong/></colourDiffuse></light>'
  ]) {
    for (const nested of [false, true]) {
      const parent = nested ? `<scene><nodes><node>${container}</node></nodes></scene>` : `<scene>${container}</scene>`;
      const ctx = context(); scene(xml(parent), ctx);
      assert.equal(ctx.diagnostics.length, 1, parent);
      assert.equal(ctx.diagnostics[0].code, 'E_UNSUPPORTED');
      assert.throws(() => scene(xml(parent), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
    }
  }
  const valid = '<scene><light power="2" renderQueue="main"><colourDiffuse r="1" a="0.75"/><lightAttenuation quadric="0.2" quadratic="0.2"/><lightRange falloff="2"/></light></scene>';
  const ctx = context(); scene(xml(valid), ctx);
  assert.equal(ctx.diagnostics.length, 0);
});

test('planes, sprites, fog, targets and node animation work with Three.js', () => {
  const ctx = context();
  const p = plane(xml('<plane name="p" distance="2" width="4" height="6" uTile="2"><normal y="1"/></plane>'), ctx);
  assert.ok(p.isMesh); assert.equal(p.geometry.attributes.uv.getX(1), 2);
  assert.throws(() => plane(xml('<plane/>'), ctx));
  const sprites = billboards(xml('<billboardSet><billboard/><billboard width="2"><colourDiffuse r="1" g="0" b="0"/></billboard></billboardSet>'), ctx);
  assert.equal(sprites.children.length, 2);
  assert.equal(sprites.children[1].scale.x, 10, 'OgreMax applies individual dimensions only when both are nonzero');
  assert.equal(sprites.children[1].scale.y, 10);
  assert.throws(() => billboards(xml('<billboardSet type="orientedTypo"/>'), ctx));
  const result = new THREE.Scene();
  environment(xml('<environment><fog mode="linear" linearStart="2" linearEnd="9"/></environment>'), result, ctx); assert.equal(result.fog.far, 90000);
  environment(xml('<environment><clipping far="100"/><fog mode="linear" linearStart="0.2" linearEnd="0.9"/></environment>'), result, ctx);
  assert.equal(result.fog.near, 20); assert.equal(result.fog.far, 90);
  for (const mode of ['linear', 'exp', 'exp2']) {
    const converted = scene(xml(`<scene unitsPerMeter="100"><environment><clipping far="1000"/><fog mode="${mode}" linearStart="0.2" linearEnd="0.9" expDensity="0.01"/></environment></scene>`), { ...ctx, convertCoordinates: true }).root.fog;
    if (mode === 'linear') { assert.equal(converted.near, 2); assert.equal(converted.far, 9); }
    else assert.equal(converted.density, 1);
  }
  environment(xml('<environment><fog mode="linear" linearStart="2" linearEnd="9"/></environment>'), result, { ...ctx, sceneDialect: 'dotscene' }); assert.equal(result.fog.far, 9);
  environment(xml('<environment><clipping far="0"/></environment>'), result, ctx);
  assert.equal(result.userData.ogreEnvironmentClipping.far, 0);
  assert.throws(() => environment(xml('<environment><clipping near="-1"/></environment>'), result, ctx));
  assert.throws(() => environment(xml('<environment><clipping near="3" far="2"/></environment>'), result, ctx));
  environment(xml('<environment><fog mode="exp2" expDensity="0.2"/></environment>'), result, ctx); assert.equal(result.fog.density, 0.2);
  environment(xml('<environment><fog mode="exp"/></environment>'), result, ctx); assert.equal(result.fog.ogreMode, 'exp');
  const input = '<scene><nodes><node name="target"><position x="3"/></node><node name="look"><lookTarget nodeName="target"/></node><node name="track"><trackTarget nodeName="target"><offset y="1"/></trackTarget></node><node name="position"><lookTarget><position x="2"/></lookTarget><plane name="positionPlane"><normal z="1"/></plane><billboardSet name="positionBillboards"><billboard/></billboardSet><animations><animation name="move" length="1"><keyframe time="0"/><keyframe time="1"><translation x="1"/></keyframe></animation></animations></node></nodes></scene>';
  const data = scene(xml(input), ctx); assert.equal(data.root.animations.length, 1);
  const target = data.root.getObjectByName('target'); const track = data.root.getObjectByName('track'); const previous = track.quaternion.clone();
  target.position.x = 5; data.root.userData.updateOgre(); assert.ok(previous.angleTo(track.quaternion) > 0);
  assert.throws(() => scene(xml('<scene><nodes><node><lookTarget nodeName="missing"/></node></nodes></scene>'), ctx));
});

test('look targets honour source negative-Z, local direction and coordinate space', () => {
  for (const space of ['local', 'parent', 'world']) {
    const source = `<scene><nodes><node name="parent"><position x="10"/><node name="eye"><lookTarget relativeTo="${space}"><position x="20"/><localDirection x="1"/></lookTarget></node></node></nodes></scene>`;
    const root = scene(xml(source), context()).root; const eye = root.getObjectByName('eye');
    const direction = new THREE.Vector3(1, 0, 0).applyQuaternion(eye.getWorldQuaternion(new THREE.Quaternion()));
    assert.ok(direction.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
  }
  const root = scene(xml('<scene><nodes><node name="eye"><lookTarget><position x="1"/></lookTarget></node></nodes></scene>'), context()).root;
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(root.getObjectByName('eye').quaternion);
  assert.ok(direction.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
  for (const target of ['<lookTarget relativeTo="bad"/>', '<lookTarget><localDirection/></lookTarget>']) assert.throws(() => scene(xml(`<scene><nodes><node>${target}</node></nodes></scene>`), context()));
});

test('node look parent/local spaces rotate directions without applying inherited scale', () => {
  for (const relativeTo of ['parent', 'local']) {
    const root = scene(xml(`<scene><nodes><node name="parent"><position x="7"/><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><scale x="4" y="1" z="2"/>
      <node name="eye"><position x="1"/><rotation qx="0" qy="${Math.SQRT1_2}" qz="0" qw="${Math.SQRT1_2}"/><scale x="2" y="5" z="3"/>
        <lookTarget relativeTo="${relativeTo}"><position x="2" y="1" z="-1"/></lookTarget>
      </node></node></nodes></scene>`), context()).root;
    const eye = root.getObjectByName('eye');
    // Parent direction (point - local position) or local direction rotated by
    // initial Y90, then parent Z90; neither direction includes scale.
    const expected = relativeTo === 'parent' ? new THREE.Vector3(-1, 1, -1) : new THREE.Vector3(-1, -1, -2);
    assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(ogreWorldOrientation(eye)).distanceTo(expected.normalize()) < 1e-10, relativeTo);
  }
});

test('node look preserves initial roll and keeps orientation for a coincident target', () => {
  const root = scene(xml(`<scene><nodes>
    <node name="rolled"><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><lookTarget relativeTo="parent"><position z="-1"/></lookTarget></node>
    <node name="coincident"><position x="2"/><rotation qx="0" qy="${Math.SQRT1_2}" qz="0" qw="${Math.SQRT1_2}"/><lookTarget relativeTo="parent"><position x="2"/></lookTarget></node>
    <node name="reverse"><lookTarget relativeTo="parent"><position z="1"/></lookTarget></node>
  </nodes></scene>`), context()).root;
  assert.ok(root.getObjectByName('rolled').quaternion.angleTo(new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2)) < 1e-10);
  assert.ok(root.getObjectByName('coincident').quaternion.angleTo(new THREE.Quaternion(0, Math.SQRT1_2, 0, Math.SQRT1_2)) < 1e-10);
  assert.ok(root.getObjectByName('reverse').quaternion.angleTo(new THREE.Quaternion(0, 1, 0, 0)) < 1e-10);
  assert.throws(() => scene(xml('<scene><nodes><node><lookTarget relativeTo="parent"><position x="1e308"/></lookTarget></node></nodes></scene>'), context()), { code: 'E_FORMAT' });
  assert.throws(() => scene(xml('<scene><nodes><node><lookTarget><position z="-1"/><localDirection x="1e308"/><localDirection z="-1"/></lookTarget></node></nodes></scene>'), context()), { code: 'E_FORMAT' });
});

test('node tracking direction overflow preserves the last valid orientation and recovers', () => {
  const root = scene(xml('<scene><nodes><node name="target"><position x="1"/></node><node name="eye"><position z="5"/><trackTarget nodeName="target"/></node></nodes></scene>'), context()).root;
  const target = root.getObjectByName('target'), eye = root.getObjectByName('eye'), previous = eye.quaternion.clone();
  target.position.x = 1e308;
  assert.throws(() => root.userData.updateOgre(), { code: 'E_FORMAT' });
  assert.ok(eye.quaternion.equals(previous));
  target.position.x = -1;
  root.userData.updateOgre();
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion).distanceTo(new THREE.Vector3(-1, 0, -5).normalize()) < 1e-10);
});

test('node near-opposite aiming uses the source threshold and current local yaw axis', () => {
  const initial = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 3);
  for (const x of [0.001, 0.01]) {
    const root = scene(xml(`<scene><nodes><node name="eye"><rotation qx="0" qy="0" qz="${initial.z}" qw="${initial.w}"/><lookTarget relativeTo="parent"><position x="${x}" z="1"/></lookTarget></node></nodes></scene>`), context()).root;
    const eye = root.getObjectByName('eye'), yaw = initial.clone().multiply(new THREE.Quaternion(0, 1, 0, 0));
    if (x === 0.001) {
      assert.ok(eye.quaternion.angleTo(yaw) < 1e-7);
      assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion).distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-10);
    } else {
      assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion).distanceTo(new THREE.Vector3(x, 0, 1).normalize()) < 1e-10);
      assert.ok(eye.quaternion.angleTo(yaw) > 0.001);
    }
  }
});

test('nonunit node local directions retain OGRE near-parallel and antiparallel thresholds', () => {
  for (const sceneDialect of ['ogremax', 'dotscene']) {
    for (const [localX, localZ, targetX, targetZ, expected] of [
      [0, -2, 0.001, 1, new THREE.Quaternion(0, 1, 0, 0)],
      [0.0001, 0, 1, 0.01, new THREE.Quaternion()],
      [2, 0, -1, 0.001, new THREE.Quaternion(0, 1, 0, 0)]
    ]) {
      const root = scene(xml(`<scene><nodes><node name="eye"><lookTarget relativeTo="parent"><position x="${targetX}" z="${targetZ}"/><localDirection x="${localX}" z="${localZ}"/></lookTarget></node></nodes></scene>`), { ...context(), sceneDialect }).root;
      assert.ok(root.getObjectByName('eye').quaternion.angleTo(expected) < 1e-7, `local ${localX}/${localZ}`);
    }
  }
});

test('nonunit node tracking transitions from source antiparallel fallback to an ordinary arc', () => {
  const root = scene(xml('<scene><nodes><node name="target"><position x="0.001" z="1"/></node><node name="eye"><trackTarget nodeName="target"><localDirection z="-2"/></trackTarget></node></nodes></scene>'), context()).root;
  const eye = root.getObjectByName('eye'), target = root.getObjectByName('target');
  assert.ok(eye.quaternion.equals(new THREE.Quaternion(0, 1, 0, 0)));
  target.position.x = 0.002;
  root.userData.updateOgre();
  assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion).distanceTo(new THREE.Vector3(0.002, 0, 1).normalize()) < 1e-10);
  const previous = eye.quaternion.clone();
  root.userData.updateOgre();
  assert.ok(eye.quaternion.angleTo(previous) < 1e-7);
});

test('node tracking uses a world offset while cameras transform the offset by the target', () => {
  for (const sceneDialect of ['ogremax', 'dotscene']) {
    const root = scene(xml(`<scene><nodes>
      <node name="target"><position x="3"/><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><scale x="2" y="3" z="1"/></node>
      <node name="nodeTrack"><position z="5"/><trackTarget nodeName="target"><offset x="2"/><localDirection x="1"/></trackTarget></node>
      <node><camera name="cameraTrack"><position z="5"/><trackTarget nodeName="target"><offset x="2"/></trackTarget></camera></node>
    </nodes></scene>`), { ...context(), sceneDialect }).root;
    const target = root.getObjectByName('target'), node = root.getObjectByName('nodeTrack'), camera = root.getObjectByName('cameraTrack');
    const assertDirections = (nodeVector, cameraVector) => {
      const direction = new THREE.Vector3(1, 0, 0).applyQuaternion(ogreWorldOrientation(node));
      assert.ok(direction.distanceTo(new THREE.Vector3(...nodeVector).normalize()) < 1e-10, `${sceneDialect}: world node offset`);
      assert.ok(camera.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(...cameraVector).normalize()) < 1e-10, `${sceneDialect}: target-local camera offset`);
    };
    assertDirections([5, 0, -5], [3, 4, -5]);
    target.quaternion.identity(); target.scale.x = 4;
    root.userData.updateOgre();
    assertDirections([5, 0, -5], [11, 0, -5]);
    target.position.set(1, 2, 0);
    root.userData.updateOgre();
    assertDirections([3, 2, -5], [9, 2, -5]);
    assert.deepEqual(target.scale.toArray(), [4, 3, 1]);
  }
});

test('OgreMax look positions override names and node tracking offsets stay in world space', () => {
  const angle = Math.PI / 2;
  const root = scene(xml(`<scene><nodes>
    <node name="target"><position x="3"/><rotation axisX="0" axisY="0" axisZ="1" angle="${angle}"/></node>
    <node name="eye"><position z="5"/><lookTarget nodeName="target" relativeTo="world"><position x="10"/></lookTarget></node>
    <node name="tracking"><position z="5"/><trackTarget nodeName="target"><offset x="2"/></trackTarget></node>
  </nodes></scene>`), context()).root;
  const target = root.getObjectByName('target');
  const eye = root.getObjectByName('eye');
  const tracking = root.getObjectByName('tracking');
  const facing = object => new THREE.Vector3(0, 0, -1).applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(facing(eye).distanceTo(new THREE.Vector3(10, 0, -5).normalize()) < 1e-12);
  assert.ok(facing(tracking).distanceTo(new THREE.Vector3(5, 0, -5).normalize()) < 1e-12);
  target.quaternion.identity();
  root.userData.updateOgre();
  assert.ok(facing(tracking).distanceTo(new THREE.Vector3(5, 0, -5).normalize()) < 1e-12);
  assert.ok(facing(eye).distanceTo(new THREE.Vector3(10, 0, -5).normalize()) < 1e-12);
  const explicit = scene(xml('<scene><nodes><node name="eye"><lookTarget nodeName="missing" relativeTo="WORLD"><position x="1"/></lookTarget></node></nodes></scene>'), context()).root;
  assert.ok(facing(explicit.getObjectByName('eye')).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
});

test('repeated OgreMax target vectors use final XML values and dynamic offsets', () => {
  const source = `<scene><nodes>
    <node name="target"><position x="3"/></node>
    <node name="look"><lookTarget relativeTo="world"><position x="1"/><localDirection z="-1"/><position y="2" z="-2"/><localDirection x="1"/></lookTarget></node>
    <node name="track"><position z="5"/><trackTarget nodeName="target"><offset x="1"/><localDirection z="-1"/><offset y="2"/><localDirection x="1"/></trackTarget></node>
    <node><camera name="camera"><position z="5"/><lookTarget relativeTo="world"><position x="1"/><position y="2" z="-2"/><localDirection x="1"/></lookTarget></camera></node>
  </nodes></scene>`;
  const root = scene(xml(source), context()).root;
  const look = root.getObjectByName('look'), track = root.getObjectByName('track'), cameraObject = root.getObjectByName('camera');
  const direction = (object, axis) => axis.clone().applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(direction(look, new THREE.Vector3(1, 0, 0)).distanceTo(new THREE.Vector3(0, 2, -2).normalize()) < 1e-12);
  assert.ok(direction(track, new THREE.Vector3(1, 0, 0)).distanceTo(new THREE.Vector3(3, 2, -5).normalize()) < 1e-12);
  assert.ok(cameraObject.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 2, -7).normalize()) < 1e-12);
  root.getObjectByName('target').quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  root.userData.updateOgre();
  assert.ok(direction(track, new THREE.Vector3(1, 0, 0)).distanceTo(new THREE.Vector3(3, 2, -5).normalize()) < 1e-12);
  const dot = scene(xml(source), { ...context(), sceneDialect: 'dotscene' }).root;
  assert.ok(direction(dot.getObjectByName('look'), new THREE.Vector3(0, 0, -1)).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  assert.ok(direction(dot.getObjectByName('track'), new THREE.Vector3(0, 0, -1)).distanceTo(new THREE.Vector3(4, 0, -5).normalize()) < 1e-12);
  for (const invalid of [
    '<lookTarget><position x="bad"/><position x="1"/></lookTarget>',
    '<lookTarget><position x="1"/><localDirection x="bad"/><localDirection z="-1"/></lookTarget>',
    '<lookTarget><position x="1"/><localDirection/><localDirection z="-1"/></lookTarget>',
    '<trackTarget nodeName="target"><offset x="bad"/><offset y="1"/></trackTarget>',
    '<trackTarget nodeName="target"><localDirection x="bad"/><localDirection z="-1"/></trackTarget>'
  ]) assert.throws(() => scene(xml(`<scene><nodes><node name="target"/><node>${invalid}</node></nodes></scene>`), context()));
});

test('look/track target XML rejects missing targets and diagnoses dialect typos', () => {
  const make = target => `<scene><nodes><node name="target"/><node name="eye">${target}</node></nodes></scene>`;
  for (const target of ['<lookTarget/>', '<trackTarget/>']) assert.throws(() => scene(xml(make(target)), context()), { code: 'E_XML' });
  assert.throws(() => scene(xml(make('<trackTarget nodeName="missing"/>')), context()), { code: 'E_RANGE' });
  for (const target of [
    '<lookTarget nodeName="target"><offset x="1"/></lookTarget>',
    '<trackTarget nodeName="target"><position x="1"/></trackTarget>',
    '<trackTarget nodeName="target" relativeTo="world"/>'
  ]) {
    const permissive = { ...context(), strict: false };
    scene(xml(make(target)), permissive);
    assert.equal(permissive.diagnostics.length, 1);
    assert.equal(permissive.diagnostics[0].code, 'E_UNSUPPORTED');
    assert.throws(() => scene(xml(make(target)), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

test('OgreMax cameras ignore node-only target direction and look-position space', () => {
  const source = `<scene><nodes>
    <node name="parent"><position x="10"/>
      <camera name="eye"><position z="5"/><lookTarget relativeTo="parent"><position x="20"/><localDirection x="1"/></lookTarget></camera>
      <camera name="tracking"><position z="5"/><trackTarget nodeName="target"><offset x="2"/><localDirection x="1"/></trackTarget></camera>
    </node>
    <node name="target"><position x="3"/><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 2}"/></node>
  </nodes></scene>`;
  const root = scene(xml(source), context()).root;
  const eye = root.getObjectByName('eye'), tracking = root.getObjectByName('tracking'), target = root.getObjectByName('target');
  assert.ok(eye.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(10, 0, -5).normalize()) < 1e-12);
  const sourceAngle = Math.fround(Math.PI / 2);
  const trackingDirection = new THREE.Vector3(-7 + 2 * Math.cos(sourceAngle), 2 * Math.sin(sourceAngle), -5).normalize();
  assert.ok(tracking.getWorldDirection(new THREE.Vector3()).distanceTo(trackingDirection) < 1e-12);
  target.quaternion.identity(); root.userData.updateOgre();
  assert.ok(tracking.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(-5, 0, -5).normalize()) < 1e-12);
  const zero = scene(xml('<scene><camera name="eye"><lookTarget relativeTo="world"><position x="1"/><localDirection/></lookTarget></camera></scene>'), context()).root;
  assert.ok(zero.getObjectByName('eye').getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  assert.throws(() => scene(xml('<scene><camera><lookTarget relativeTo="bad"><position x="1"/></lookTarget></camera></scene>'), context()));
  const permissive = context();
  scene(xml('<scene><nodes><node name="target"/><node><trackTarget nodeName="target" relativeTo="bad"/></node></nodes></scene>'), permissive);
  assert.equal(permissive.diagnostics.length, 1);
});

test('OgreMax camera targets preserve source vertical frames and coincident no-op through tracking recovery', () => {
  for (const invalid of [new THREE.Vector3(), new THREE.Vector3(NaN, 0, 0), new THREE.Vector3(1e308, 0, 0)]) assert.throws(() => ogreFixedYawOrientation(invalid), { code: 'E_FORMAT' });
  const input = new THREE.Vector3(1, 2, -2); ogreFixedYawOrientation(input);
  assert.deepEqual(input.toArray(), [1, 2, -2]);
  for (const projection of ['perspective', 'orthographic']) {
    const root = scene(xml(`<scene><nodes><node name="target"><position y="4"/></node><node name="parent"><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 2}"/><scale x="2" y="3" z="4"/>
      <camera name="look" type="${projection}"><lookTarget nodeName="target"/></camera>
      <camera name="track" type="${projection}"><trackTarget nodeName="target"/></camera>
    </node></nodes></scene>`), context()).root;
    const parent = root.getObjectByName('parent'), target = root.getObjectByName('target'), tracking = root.getObjectByName('track');
    const expectedView = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0.5, 0.5, 0, 0, -0.5, 0.5, 0, 0, 0, 0, 1);
    for (const name of ['look', 'track']) {
      const value = root.getObjectByName(name); value.updateWorldMatrix(true, false);
      assert.ok(Math.abs(value.quaternion.lengthSq() - 0.5) < 1e-12);
      assert.ok(value.matrixWorldInverse.elements.every((component, index) => Math.abs(component - expectedView.elements[index]) < 1e-12));
    }
    const before = tracking.quaternion.clone();
    target.position.set(0, 0, 0); root.userData.updateOgre();
    assert.ok(tracking.quaternion.equals(before), 'coincident target is a no-op');
    parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4); root.userData.updateOgre();
    assert.ok(tracking.quaternion.equals(before), 'coincident target does not undo parent motion');
    target.position.set(0, 0, -4); root.userData.updateOgre();
    assert.ok(tracking.quaternion.angleTo(parent.quaternion.clone().invert()) < 1e-7);
    const valid = tracking.quaternion.clone();
    target.position.x = 1e200;
    assert.throws(() => root.userData.updateOgre(), { code: 'E_FORMAT' });
    assert.ok(tracking.quaternion.equals(valid), 'overflow rejection preserves orientation');
    target.position.set(0, 4, 0); root.userData.updateOgre();
    assert.ok(Math.abs(tracking.quaternion.lengthSq() - 0.5) < 1e-12);
  }
  const rolled = scene(xml('<scene><camera name="eye"><rotation angleX="0" angleZ="0.4"/><lookTarget><position/></lookTarget></camera></scene>'), context()).root.getObjectByName('eye');
  assert.ok(rolled.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4)) < 1e-7);
});

test('OgreMax camera rotation and normal children apply in XML order', () => {
  assert.throws(() => camera(xml('<camera/>'), 'ogremax', undefined, 'unknown'), { code: 'E_FORMAT' });
  const forward = object => object.getWorldDirection(new THREE.Vector3());
  const normalThenRotation = camera(xml('<camera><normal x="1"/><rotation qx="0" qy="0" qz="0" qw="1"/></camera>'));
  const rotationThenNormal = camera(xml('<camera><rotation qx="0" qy="0" qz="0" qw="1"/><normal x="1"/></camera>'));
  assert.ok(forward(normalThenRotation).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-12);
  assert.ok(forward(rotationThenNormal).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
  const repeated = camera(xml('<camera><normal x="1"/><normal y="1"/><rotate qx="0" qy="0" qz="0" qw="1"/><normal z="-1"/></camera>'));
  assert.ok(forward(repeated).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-12);
  assert.throws(() => camera(xml('<camera><normal x="mistake"/><normal x="1"/></camera>')), { code: 'E_FORMAT' });
  const dot = camera(xml('<camera><rotation qx="0" qy="0" qz="0" qw="1"/><normal x="1"/></camera>'), 'dotscene');
  assert.ok(forward(dot).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-12);
});

test('camera field mistakes diagnose once or reject before construction, including overwritten nested fields', t => {
  const cases = [
    ['<camera aspectRation="1"/>', 'camera/@aspectRation'],
    ['<camera visibile="false"/>', 'camera/@visibile'],
    ['<camera><cliping/></camera>', 'camera/cliping'],
    ['<camera><normal z="-1" xx="1"/><normal x="1"/></camera>', 'normal/@xx'],
    ['<camera><normal z="-1"><z/></normal></camera>', 'normal/z'],
    ['<camera><clipping neer="1"/><clipping/></camera>', 'clipping/@neer'],
    ['<camera><clipping><near/></clipping></camera>', 'clipping/near'],
    ['<camera><position xX="1"/></camera>', 'position/@xX'],
    ['<camera><translation zz="1"/></camera>', 'translation/@zz'],
    ['<camera><scale facotr="2"/></camera>', 'scale/@facotr'],
    ['<camera><rotation angleX="0" oder="xyz"/></camera>', 'rotation/@oder'],
    ['<camera><rotation><axis xx="1"/></rotation></camera>', 'axis/@xx'],
    ['<camera><rotation><angle val="0"/></rotation></camera>', 'angle/@val'],
    ['<camera><rotation><quat/></rotation></camera>', 'rotation/quat'],
    ['<camera><lookTarget nodeNmae="target"><position/></lookTarget></camera>', 'lookTarget/@nodeNmae'],
    ['<camera><lookTarget><offset/></lookTarget></camera>', 'lookTarget/offset'],
    ['<camera><lookTarget><position xx="1"/></lookTarget></camera>', 'position/@xx'],
    ['<camera><trackTarget nodeName="target"><offset yy="1"/></trackTarget></camera>', 'offset/@yy'],
    ['<camera><trackTarget><localDirection><direction/></localDirection></trackTarget></camera>', 'localDirection/direction'],
    ['<camera><renderQueue/></camera>', 'camera/renderQueue'],
    ['<camera><constructor/></camera>', 'camera/constructor'],
    ['<camera><__proto__/></camera>', 'camera/__proto__'],
    ['<camera><toString/></camera>', 'camera/toString']
  ];
  let allocations = 0;
  const native = OgrePerspectiveCamera.prototype.updateProjectionMatrix;
  t.mock.method(OgrePerspectiveCamera.prototype, 'updateProjectionMatrix', function (...args) { allocations++; return native.apply(this, args); });
  for (const dialect of ['ogremax', 'dotscene']) {
    for (const [source, path] of cases) {
      const before = allocations;
      assert.throws(() => camera(xml(source), dialect, { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
      assert.equal(allocations, before, 'strict rejection precedes camera construction');
      const permissive = context(); camera(xml(source), dialect, permissive);
      assert.deepEqual(permissive.diagnostics.map(item => item.path), [path]);
    }
  }
  const positive = context();
  camera(xml('<camera name="eye" id="1" type="perspective" projectionType="perspective" orthoWidth="4" visible="true" queryFlags="1" visibilityFlags="2"><translate x="1"/><translation y="2"/><rotate qx="0" qw="1"/><scale factor="2"/><rotation><axis z="1"/><angle value="0.2"/></rotation><clipping/><normal z="-1"/><lookTarget><position x="1"/><localDirection z="-1"/></lookTarget><trackTarget nodeName="target"><offset x="1"/><localDirection z="-1"/></trackTarget><userDataReference id="ref"/><userData/><noteTracks/><customParameters/></camera>'), 'ogremax', positive);
  assert.deepEqual(positive.diagnostics, []);
  assert.ok(camera(xml('<camera/>'), 'ogremax', {}).isCamera);
});

test('explicit OgreMax camera oblique directions rebuild a fixed-Y no-roll frame', () => {
  // Hand-derived basis for forward (1,2,-2)/3:
  // right=(2,0,1)/sqrt(5), up=(-2,5,4)/(3*sqrt(5)), back=(-1,-2,2)/3.
  const right = new THREE.Vector3(2 / Math.sqrt(5), 0, 1 / Math.sqrt(5));
  const up = new THREE.Vector3(-2 / (3 * Math.sqrt(5)), Math.sqrt(5) / 3, 4 / (3 * Math.sqrt(5)));
  const back = new THREE.Vector3(-1 / 3, -2 / 3, 2 / 3);
  for (const reader of ['scene', 'model']) {
    for (const factor of [1, 4, 1e-10]) {
      const value = camera(xml(`<camera><rotation angleX="0" angleZ="0.7"/><normal x="${factor}" y="${factor * 2}" z="${factor * -2}"/></camera>`), 'ogremax', undefined, reader);
      assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(value.quaternion).distanceTo(right) < 1e-10);
      assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(value.quaternion).distanceTo(up) < 1e-10);
      assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(value.quaternion).distanceTo(back) < 1e-10);
    }
  }
  const reversed = camera(xml('<camera><normal x="-1" y="-2" z="2"/></camera>'));
  assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(reversed.quaternion).distanceTo(right.clone().negate()) < 1e-10);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(reversed.quaternion).distanceTo(up) < 1e-10);
  const dot = camera(xml('<camera><normal x="1" y="2" z="-2"/></camera>'), 'dotscene');
  const compatibility = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 2, -2).normalize());
  assert.ok(dot.quaternion.angleTo(compatibility) < 1e-7);
  for (const y of [-1, 1]) {
    const nearVertical = camera(xml(`<camera><normal x="1e-10" y="${y}" z="-1e-10"/></camera>`));
    const diagonalRight = new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
    assert.ok(new THREE.Vector3(1, 0, 0).applyQuaternion(nearVertical.quaternion).distanceTo(diagonalRight) < 1e-10, 'nonzero horizontal component keeps source right basis');
    assert.ok(nearVertical.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1e-10, y, -1e-10).normalize()) < 1e-10);
  }
  for (const y of [-1, 1]) {
    const vertical = camera(xml(`<camera><normal y="${y}"/></camera>`));
    assert.deepEqual(vertical.quaternion.toArray(), [0.5, 0, 0, y * 0.5], 'source zero-basis trace tie selects X');
    assert.ok(vertical.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, y, -1).normalize()) < 1e-10, 'source nonunit quaternion does not aim vertically');
  }
});

test('vertical source camera keeps nonunit orientation and transposed view through parent motion and cloning', () => {
  for (const projection of ['perspective', 'orthographic']) {
    for (const sign of [-1, 1]) {
      const value = camera(xml(`<camera type="${projection}"><position x="2" y="3" z="4"/><normal y="${sign * 4}"/></camera>`));
      const viewAt = (x, y, z) => new THREE.Matrix4().set(
        1, 0, 0, -x,
        0, 0.5, sign * 0.5, -(y + sign * z) * 0.5,
        0, -sign * 0.5, 0.5, (sign * y - z) * 0.5,
        0, 0, 0, 1
      );
      const assertView = (object, expected) => {
        assert.deepEqual(object.matrixWorldInverse.elements, expected.elements);
        const identity = new THREE.Matrix4().multiplyMatrices(object.matrixWorldInverse, object.matrixWorld);
        assert.ok(identity.elements.every((component, index) => Math.abs(component - new THREE.Matrix4().elements[index]) < 1e-12));
        assert.deepEqual(object.quaternion.toArray(), [0.5, 0, 0, sign * 0.5]);
      };
      value.updateMatrixWorld(true); assertView(value, viewAt(2, 3, 4));
      const nearPoint = new THREE.Vector3(0, 0, -1).unproject(value);
      assert.ok(nearPoint.distanceTo(new THREE.Vector3(2, 3 + sign * value.near, 4 - value.near)) < 1e-9, 'native unprojection uses inverse of source view');
      const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(new THREE.Vector2(), value);
      assert.ok(raycaster.ray.direction.distanceTo(new THREE.Vector3(0, sign, -1).normalize()) < 1e-10);
      const parent = new THREE.Group(); parent.position.set(10, 20, 30); parent.scale.set(2, 3, 4); parent.add(value);
      parent.updateMatrixWorld(true); assertView(value, viewAt(14, 29, 46));
      parent.position.x = 11; value.updateWorldMatrix(true, false); assertView(value, viewAt(15, 29, 46));
      const clone = value.clone(); clone.updateMatrixWorld(true); assertView(clone, viewAt(2, 3, 4));
      value.quaternion.identity(); value.updateWorldMatrix(true, false);
      assert.ok(value.matrixWorldInverse.equals(new THREE.Matrix4().makeTranslation(-15, -29, -46)), 'live replacement restores ordinary view');
      if (sign === 1) {
        value.quaternion.set(0.5, 0, 0, 0.5);
        parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
        value.updateWorldMatrix(true, false);
        const rotated = new THREE.Matrix4().set(0.5, 0.5, 0, -13, 0, 0.5, 0.5, -35, 0.5, 0, 0.5, -24, 0, 0, 0, 1);
        assert.ok(value.matrixWorldInverse.elements.every((component, index) => Math.abs(component - rotated.elements[index]) < 1e-12), 'parent quaternion multiplies raw local quaternion before source matrix conversion');
      }
    }
  }
});

test('zero OgreMax camera direction is a no-op and models apply only the final stored direction', () => {
  const roll = '<rotation angleX="0" angleZ="0.4"/>';
  const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4);
  for (const zero of ['<normal/>', '<normal x="0" y="-0" z="0"/>']) {
    for (const reader of ['scene', 'model']) {
      const value = camera(xml(`<camera>${roll}${zero}</camera>`), 'ogremax', undefined, reader);
      assert.ok(value.quaternion.angleTo(expected) < 1e-7, `${reader}: zero retains roll`);
    }
    const sequence = `<camera>${roll}<normal x="1"/>${zero}</camera>`;
    const model = camera(xml(sequence), 'ogremax', undefined, 'model');
    const sceneValue = camera(xml(sequence));
    assert.ok(model.quaternion.angleTo(expected) < 1e-7, 'model ignores overwritten nonzero direction');
    assert.ok(sceneValue.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-7, 'scene preserves preceding direction');
    assert.throws(() => camera(xml(`<camera>${zero}</camera>`), 'dotscene'), { code: 'E_FORMAT' });
  }
  assert.ok(camera(xml('<camera><normal/></camera>')).quaternion.equals(new THREE.Quaternion()));
  for (const reader of ['scene', 'model']) {
    const value = camera(xml('<camera><normal/><normal x="1"/></camera>'), 'ogremax', undefined, reader);
    assert.ok(value.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-7);
    for (const bad of ['mistake', 'NaN', 'Infinity', '1e999']) {
      assert.throws(() => camera(xml(`<camera><normal x="${bad}"/><normal/></camera>`), 'ogremax', undefined, reader), { code: 'E_FORMAT' });
    }
  }
});

test('planes honour upVector, UV streams, normal/shadow flags and movable equations', () => {
  const ctx = context();
  const p = plane(xml('<plane width="4" height="6" distance="2" numTexCoordSets="8" normals="false" visible="false" castShadows="false" receiveShadows="false"><normal z="1"/><upVector x="1"/></plane>'), ctx);
  assert.equal(p.visible, false); assert.equal(p.castShadow, false); assert.equal(p.receiveShadow, false);
  assert.equal(p.geometry.hasAttribute('normal'), false);
  const positions = p.geometry.attributes.position;
  assert.equal(p.geometry.attributes.uv.getY(0), 0);
  assert.deepEqual([positions.getX(0), positions.getY(0), positions.getZ(0)], [3, 2, -2]);
  assert.equal(p.userData.ogrePlane.distanceToPoint(new THREE.Vector3(3, 2, -2)), 0);
  for (let i = 1; i < 8; i++) {
    assert.deepEqual(p.geometry.attributes[`uv${i}`].array, p.geometry.attributes.uv.array);
    assert.notEqual(p.geometry.attributes[`uv${i}`].array, p.geometry.attributes.uv.array);
  }
  const noUV = plane(xml('<plane numTexCoordSets="0" movablePlane="false"><normal z="1"/></plane>'), ctx);
  assert.equal(noUV.geometry.hasAttribute('uv'), false); assert.equal(noUV.userData.ogrePlane, undefined);
  for (const attrs of ['width="0"', 'height="-1"', 'xSegments="0"', 'ySegments="0"', 'numTexCoordSets="9"', 'numTexCoordSets="1.5"']) {
    assert.throws(() => plane(xml(`<plane ${attrs}><normal z="1"/></plane>`), ctx));
  }
  for (const up of ['<upVector/>', '<upVector z="2"/>']) assert.throws(() => plane(xml(`<plane><normal z="1"/>${up}</plane>`), ctx));
});

test('repeated OgreMax plane normals and up vectors use final XML values without hiding malformed input', () => {
  const source = '<plane width="4" height="6" distance="2"><normal z="1"/><upVector y="1"/><normal x="1"/><upVector z="1"/></plane>';
  const ogre = plane(xml(source), context());
  assert.deepEqual(ogre.userData.ogrePlane.normal.toArray(), [1, 0, 0]);
  assert.equal(ogre.userData.ogrePlane.constant, 2);
  assert.deepEqual(Array.from(ogre.geometry.attributes.position.array.slice(0, 3)), [-2, -2, 3]);
  const dot = plane(xml(source), { ...context(), sceneDialect: 'dotscene' });
  assert.deepEqual(dot.userData.ogrePlane.normal.toArray(), [0, 0, 1]);
  assert.deepEqual(Array.from(dot.geometry.attributes.position.array.slice(0, 3)), [-2, 3, -2]);
  const dotWithoutUp = plane(xml('<plane><normal z="1"/></plane>'), { ...context(), sceneDialect: 'dotscene' });
  assert.equal(dotWithoutUp.geometry.attributes.position.getZ(0), 0);
  for (const content of [
    '<normal x="bad"/><normal z="1"/>',
    '<normal/><normal z="1"/>',
    '<upVector x="bad"/><upVector y="1"/>',
    '<upVector/><upVector y="1"/>'
  ]) assert.throws(() => plane(xml(`<plane><normal z="1"/>${content}</plane>`), context()));
  assert.throws(() => plane(xml('<plane><normal z="1"/><normal x="1"/><upVector y="1"/><upVector x="1"/></plane>'), context()), /parallel/);
});

test('OgreMax node visibility distinguishes local movable objects from descendant nodes', () => {
  for (const visibility of ['visible', 'hidden', 'treevisible', 'treehidden', 'default', 'true', 'false']) {
    const root = scene(xml(`<scene><nodes><node name="parent" visibility="${visibility}"><entity name="local"/><node name="child"><entity name="nested"/></node></node></nodes></scene>`), context()).root;
    assert.equal(root.getObjectByName('parent').visible, true);
    assert.equal(root.getObjectByName('local').visible, !visibility.endsWith('hidden'));
    assert.equal(root.getObjectByName('nested').visible, visibility !== 'treehidden');
    assert.equal(root.getObjectByName('child').visible, visibility !== 'treehidden');
  }
  const ignored = scene(xml('<scene><nodes><node name="parent" visible="false"><node name="child"><plane name="surface"><normal z="1"/></plane></node></node></nodes></scene>'), context()).root;
  assert.equal(ignored.getObjectByName('parent').visible, true);
  assert.equal(ignored.getObjectByName('surface').visible, true);
  assert.throws(() => scene(xml('<scene><nodes><node visibility="hiden"/></nodes></scene>'), context()));
});

test('node and modelInstance attributes diagnose human typos without rejecting model-root metadata', () => {
  for (const dialect of ['ogremax', 'dotscene']) {
    const valid = { ...context(), strict: true, sceneDialect: dialect };
    const parsed = scene(xml('<scene><nodes><node name="ordinary" id="one" isTarget="false" visibility="visible"/><node name="defaultTarget"/><modelInstance name="reference" modelName="part.model" isTarget="true"/></nodes></scene>'), valid).root;
    assert.deepEqual(valid.diagnostics, []);
    assert.equal(parsed.getObjectByName('ordinary').userData.ogreIsTarget, false);
    assert.equal(parsed.getObjectByName('defaultTarget').userData.ogreIsTarget, true);
    assert.equal(parsed.getObjectByName('reference').userData.ogreIsTarget, true);
    assert.equal(parsed.getObjectByName('ordinary').clone().userData.ogreIsTarget, false);
    for (const [kind, field] of [
      ['node', 'visiblity'], ['node', 'modelNam'], ['node', 'isTargt'],
      ['modelInstance', 'modelNam'], ['modelInstance', 'visiblity']
    ]) {
      const ctx = { ...context(), sceneDialect: dialect };
      const reference = kind === 'modelInstance' ? ' modelName="part.model"' : '';
      scene(xml(`<scene><nodes><${kind}${reference} ${field}="ignored"/></nodes></scene>`), ctx);
      assert.equal(ctx.diagnostics.length, 1, `${dialect}: ${kind}/@${field}`);
      assert.equal(ctx.diagnostics[0].code, 'E_UNSUPPORTED');
      assert.throws(() => scene(xml(`<scene><nodes><${kind}${reference} ${field}="ignored"/></nodes></scene>`), { ...context(), sceneDialect: dialect, strict: true }), { code: 'E_UNSUPPORTED' });
    }
  }
  for (const value of ['yes', '1', '']) {
    assert.throws(() => scene(xml(`<scene><nodes><node isTarget="${value}"/></nodes></scene>`), context()), { code: 'E_FORMAT' });
  }
  const loader = new OgreMaxLoader(); loader.strict = true;
  const wrapped = loader.parse('<model name="template" formatVersion="2.6.1"><node name="leaf"/></model>').model;
  assert.ok(wrapped.getObjectByName('leaf'));
  assert.equal(Object.hasOwn(wrapped.userData, 'ogreIsTarget'), false);
  assert.throws(() => loader.parse('<model name="template" formatVersion="2.6.1"><node visiblity="hidden"/></model>'), { code: 'E_UNSUPPORTED' });
  const targeted = scene(xml('<scene><nodes><node name="target" isTarget="false"><position x="1"/></node><node name="eye"><position z="5"/><lookTarget nodeName="target"/></node></nodes></scene>'), context()).root;
  const eye = targeted.getObjectByName('eye');
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(ogreWorldOrientation(eye));
  const expected = ogreWorldPosition(targeted.getObjectByName('target')).sub(ogreWorldPosition(eye)).normalize();
  assert.ok(direction.distanceTo(expected) < 1e-10, 'isTarget is descriptive; known-name targeting still resolves');
});
