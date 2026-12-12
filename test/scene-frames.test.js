import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, OgreMaxLoadOptions as O, getOgreQueryBounds, queryOgreScene } from '../OgreMaxLoader.js';
import { selectSceneLoad, defaultLighting } from '../src/load-options.js';
import { targetLightDirection } from '../src/light-direction.js';
import { xml, transport, meshXML, submesh, skeletonXML, weights } from './helpers.js';

// Independent component formulas for the bridge's three source-axis frames.
const convert = (v, axis, enabled, scale = .5) => !enabled ? [...v] : (axis === 'x' ? [-v[1], v[0], v[2]] : axis === 'z' ? [v[0], v[2], -v[1]] : [...v]).map(value => value * scale);
const near = (actual, expected) => { assert.equal(actual.length, expected.length); actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-10, `${actual} != ${expected}`)); };
const cameraXML = (name, type) => `<camera name="${name}" type="${type}" fov="1.5707963267948966" aspectRatio="1" orthoWidth="2"><position x="4" y="5" z="6"/><normal x="-1"/><clipping near="2" far="6"/></camera>`;
const lightXML = (name, type = 'directional', extra = '') => `<light name="${name}" type="${type}"><position x="4" y="5" z="6"/><normal x="-2"/>${extra}</light>`;
const source = (axis, type) => `<scene upAxis="${axis}" unitsPerMeter="2">${lightXML('worldLight')}${cameraXML('worldCamera', type)}<nodes><position x="10" y="20" z="30"/><rotation qx="0" qy="0" qz="0.7071067811865476" qw="0.7071067811865476"/><scale x="2" y="3" z="4"/><node name="owner"><position x="1" y="2" z="3"/>${lightXML('nodeLight')}${cameraXML('nodeCamera', type)}</node></nodes></scene>`;
const read = async (loader, method, text, files) => {
  if (method === 'parse') return loader.parse(text).scene;
  if (method === 'parseAsync') return loader.parseAsync(text);
  files['frames.scene'] = text; return loader.load('frames.scene');
};

test('unattached scene light/camera frames distinguish both readers across 144 public axis/projection/strict/conversion configurations', async t => {
  const files = {}; transport(t, files);
  for (const axis of ['x', 'y', 'z']) for (const converted of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const type of ['perspective', 'orthographic']) for (const strict of [false, true]) for (const method of ['parse', 'parseAsync', 'load']) {
    const loader = new OgreMaxLoader(); loader.convertCoordinates = converted; loader.sceneDialect = dialect; loader.strict = strict;
    const graph = await read(loader, method, source(axis, type), files), root = graph.getObjectByName('nodes'), topLight = graph.getObjectByName('worldLight'), topCamera = graph.getObjectByName('worldCamera'), nodeLight = graph.getObjectByName('nodeLight'), nodeCamera = graph.getObjectByName('nodeCamera');
    graph.updateMatrixWorld(true);
    near(topLight.getWorldPosition(new THREE.Vector3()).toArray(), convert([4, 5, 6], axis, converted));
    near(nodeLight.getWorldPosition(new THREE.Vector3()).toArray(), convert([-11, 30, 66], axis, converted));
    near(topCamera.getWorldPosition(new THREE.Vector3()).toArray(), convert(dialect === 'ogremax' ? [4, 5, 6] : [-5, 28, 54], axis, converted));
    // DotScene processNode puts camera translations on its parent node: the
    // bridge retains its existing camera-local extension, but root inheritance
    // is deliberate. This witness keeps only source root versus nested frames.
    near(nodeCamera.getWorldPosition(new THREE.Vector3()).toArray(), convert([-11, 30, 66], axis, converted));
    near(targetLightDirection(topLight).toArray(), convert([-2, 0, 0], axis, converted, 1));
    near(targetLightDirection(nodeLight).toArray(), convert([0, -2, 0], axis, converted, 1));
    assert.notEqual(topLight.parent, root); assert.equal(topCamera.parent === root, dialect === 'dotscene');
    const before = topLight.getWorldPosition(new THREE.Vector3()).toArray(); root.position.set(-30, 20, 7); root.scale.set(0, -2, 3); root.quaternion.identity(); graph.updateMatrixWorld(true);
    near(topLight.getWorldPosition(new THREE.Vector3()).toArray(), before);
    if (dialect === 'ogremax') near(topCamera.getWorldPosition(new THREE.Vector3()).toArray(), convert([4, 5, 6], axis, converted));
    assert.deepEqual(topLight.position.toArray(), [4, 5, 6]); assert.equal(topLight.userData.ogre.attributes.name, 'worldLight');
    graph.userData.restoreOgreLighting?.();
  }
});

test('source camera tracking aims across world and node frames and survives live root/node TRS without moving the camera', async () => {
  for (const axis of ['x', 'y', 'z']) for (const converted of [false, true]) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.convertCoordinates = converted; loader.strict = strict;
    const graph = await loader.parseAsync(`<scene upAxis="${axis}" unitsPerMeter="2"><camera name="eye"><position z="10"/><clipping near="1" far="100"/><trackTarget nodeName="focus"/></camera><nodes><position x="2"/><node name="focus"><position x="1"/></node></nodes></scene>`);
    const camera = graph.getObjectByName('eye'), root = graph.getObjectByName('nodes'), focus = graph.getObjectByName('focus');
    const position = convert([0, 0, 10], axis, converted); near(camera.getWorldPosition(new THREE.Vector3()).toArray(), position);
    const aim = expected => { graph.updateMatrixWorld(true); const direction = new THREE.Vector3(...convert(expected, axis, converted, 1)).normalize(); near(camera.getWorldDirection(new THREE.Vector3()).toArray(), direction.toArray()); };
    aim([3, 0, -10]); root.position.x = -4; root.scale.x = 2; graph.userData.updateOgre(0); aim([-2, 0, -10]);
    near(camera.getWorldPosition(new THREE.Vector3()).toArray(), position);
    focus.position.x = 3; graph.userData.updateOgre(0); aim([2, 0, -10]); near(camera.getWorldPosition(new THREE.Vector3()).toArray(), position);
  }
});

test('root light/camera query boxes use conversion-only parent while node-owned query bounds follow node-container TRS', async () => {
  for (const converted of [false, true]) for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.convertCoordinates = converted;
    const graph = await loader.parseAsync('<scene unitsPerMeter="2"><light name="worldLight" queryFlags="1"><position x="100"/></light><camera name="worldCamera" type="orthographic" orthoWidth="2" aspectRatio="1" queryFlags="2"><position x="100"/><clipping near="2" far="6"/></camera><nodes><position x="10"/><node name="owner"><light name="nodeLight" queryFlags="4"/><camera name="nodeCamera" type="orthographic" orthoWidth="2" aspectRatio="1" queryFlags="8"><clipping near="2" far="6"/></camera></node></nodes></scene>');
    const records = getOgreQueryBounds(graph), record = name => records.find(value => value.object.name === name), factor = converted ? .5 : 1;
    assert.deepEqual(record('worldLight').box.min.toArray(), [0, 0, 0]); assert.deepEqual(record('worldLight').sphere.center.toArray(), [0, 0, 0]);
    assert.deepEqual(record('nodeLight').box.min.toArray(), [10 * factor, 0, 0]);
    const offset = dialect === 'dotscene' ? 10 : 0;
    assert.deepEqual(record('worldCamera').box.min.toArray(), [(offset - 1) * factor, -factor, -6 * factor]);
    assert.deepEqual(record('worldCamera').sphere.center.toArray(), [offset * factor, 0, 0]); assert.equal(record('worldCamera').sphere.radius, 3 * factor);
    const query = { type: 'box', box: new THREE.Box3(new THREE.Vector3(-.1, -.1, -.1), new THREE.Vector3(.1, .1, .1)) };
    assert.deepEqual(queryOgreScene(graph, query, { queryMask: 5, types: ['light'] }).map(result => result.object.name), ['worldLight']);
    const copy = graph.clone(), copied = getOgreQueryBounds(copy).find(record => record.object.name === 'worldLight');
    assert.notEqual(copied.object, graph.getObjectByName('worldLight')); assert.deepEqual(copied.box.min.toArray(), [0, 0, 0]);
  }
});

test('source-level external adapters do not inherit node-root transforms and cannot trigger scene LoadLight suppression', async t => {
  const files = {}; transport(t, files);
  for (const axis of ['x', 'y', 'z']) for (const converted of [false, true]) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.convertCoordinates = converted; loader.strict = strict; loader.loadOptions = O.SET_DEFAULT_LIGHTING | O.NO_EXTERNALS;
    let calls = 0, updates = 0;
    loader.adapters.externalItem = request => { calls++; assert.deepEqual(request.item.position.toArray(), [4, 5, 6]); const object = new THREE.PointLight(); object.name = 'adaptedLight'; return { object, update: () => { updates++; } }; };
    const graph = await loader.parseAsync(`<scene upAxis="${axis}" unitsPerMeter="2"><externals><item name="payload" type="custom"><position x="4" y="5" z="6"/></item></externals><nodes><position x="100"/><scale x="2" y="3" z="4"/></nodes></scene>`);
    const holder = graph.getObjectByName('payload'); graph.updateMatrixWorld(true);
    near(holder.getWorldPosition(new THREE.Vector3()).toArray(), convert([4, 5, 6], axis, converted)); assert.notEqual(holder.parent, graph.getObjectByName('nodes'));
    assert.ok(graph.getObjectByName('__defaultDirectionalLight')); assert.deepEqual(graph.userData.ogreExternalItems, []);
    graph.getObjectByName('nodes').position.x = -100; graph.userData.updateOgre(0); graph.updateMatrixWorld(true);
    near(holder.getWorldPosition(new THREE.Vector3()).toArray(), convert([4, 5, 6], axis, converted)); assert.equal(calls, 1); assert.equal(updates, 1);
  }
});

test('scene LoadLight suppresses fallback for root/node/bone invisible powerless lights; model constructors do not', async t => {
  const body = meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights));
  transport(t, { 'body.mesh.xml': body, 'body.skeleton.xml': skeletonXML(), 'lamp.model': '<model><light name="light" power="0" visible="false"/></model>', 'reserved.model': '<model><light name="__defaultDirectionalLight" power="0" visible="false"/></model>' });
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const origin of ['root', 'node', 'bone', 'model', 'reserved']) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.loadOptions = O.SET_DEFAULT_LIGHTING;
    const light = '<light name="loaded" power="0" visible="false"/>';
    const contents = origin === 'root' ? light : origin === 'node' ? `<nodes><node>${light}</node></nodes>` : origin === 'bone' ? `<nodes><node><entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${light}</boneAttachment></boneAttachments></entity></node></nodes>` : `<nodes><modelInstance name="${origin === 'reserved' ? '' : 'M'}" modelName="${origin === 'reserved' ? 'reserved' : 'lamp'}.model"/></nodes>`;
    const graph = await loader.parseAsync(`<scene>${contents}</scene>`);
    const fallback = graph.getObjectByName('__defaultDirectionalLight');
    if (origin === 'model') { assert.ok(fallback?.isDirectionalLight); assert.ok(graph.children.some(object => object.isAmbientLight)); }
    else if (origin === 'reserved') { assert.ok(fallback?.isPointLight); assert.equal(graph.children.some(object => object.isAmbientLight), false); }
    else { assert.equal(fallback, undefined); assert.equal(graph.children.some(object => object.isAmbientLight), false); }
    if (origin === 'root' || origin === 'node') assert.equal(loader.parse(`<scene>${contents}</scene>`).scene.getObjectByName('__defaultDirectionalLight'), undefined);
    assert.equal(loader.loadOptions, O.SET_DEFAULT_LIGHTING);
  }
  const native = new THREE.Scene(), other = new THREE.PointLight(); other.name = 'other'; native.add(other); defaultLighting(native, native, 'y'); assert.ok(native.getObjectByName('__defaultDirectionalLight'));
});

test('scene no-node light/camera masks include bone attachments but preserve node/model and opaque XML', async t => {
  transport(t, { 'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)), 'body.skeleton.xml': skeletonXML(), 'lamp.model': '<model><light name="light"/><camera name="camera"/></model>' });
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const mask of [O.SKIP_SCENE_LIGHT, O.SKIP_SCENE_CAMERA, O.SKIP_SCENE_LIGHT | O.SKIP_SCENE_CAMERA]) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.loadOptions = mask | O.SET_DEFAULT_LIGHTING;
    const boneLight = `<light name="boneLight" power="${mask & O.SKIP_SCENE_LIGHT ? 'bad' : '0'}"/>`, boneCamera = `<camera name="boneCamera" fov="${mask & O.SKIP_SCENE_CAMERA ? 'bad' : '1'}"/>`;
    const document = xml(`<scene><nodes><node><light name="nodeLight"/><camera name="nodeCamera"/><entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${boneLight}${boneCamera}</boneAttachment></boneAttachments></entity></node><modelInstance name="M" modelName="lamp.model"/></nodes></scene>`), original = document.toString();
    const graph = await loader.parseAsync(document.ownerDocument);
    for (const name of ['nodeLight', 'nodeCamera', 'Mlight', 'Mcamera']) assert.ok(graph.getObjectByName(name));
    assert.equal(!!graph.getObjectByName('boneLight'), !(mask & O.SKIP_SCENE_LIGHT)); assert.equal(!!graph.getObjectByName('boneCamera'), !(mask & O.SKIP_SCENE_CAMERA));
    assert.equal(document.toString(), original); assert.deepEqual(loader.diagnostics, []);
  }
  const document = xml('<scene><userData><boneAttachment><light/><camera/></boneAttachment></userData><staticGeometries><staticGeometry><entities><entity><boneAttachments><boneAttachment><light/><camera/></boneAttachment></boneAttachments></entity></entities></staticGeometry></staticGeometries><constructor><boneAttachment><light/></boneAttachment></constructor></scene>');
  const copy = selectSceneLoad(document, O.SKIP_SCENE_LIGHT | O.SKIP_SCENE_CAMERA);
  assert.equal(copy.getElementsByTagName('light').length, 3); assert.equal(copy.getElementsByTagName('camera').length, 2);
});

test('failed graph assembly does not leak light-creation provenance into corrected retry or another operation', async t => {
  transport(t, {}); const loader = new OgreMaxLoader(); loader.loadOptions = O.SET_DEFAULT_LIGHTING;
  await assert.rejects(loader.parseAsync('<scene><light/><nodes><node><entity meshFile="missing.mesh"/></node></nodes></scene>'));
  const corrected = await loader.parseAsync('<scene/>'); assert.ok(corrected.getObjectByName('__defaultDirectionalLight'));
  assert.ok(loader.parse('<scene/>').scene.getObjectByName('__defaultDirectionalLight'));
  loader.loadOptions |= O.SKIP_SCENE_LIGHT;
  const skipped = await loader.parseAsync('<scene><light power="bad"/><nodes><position x="100"/></nodes></scene>'); assert.ok(skipped.getObjectByName('__defaultDirectionalLight'));
});
