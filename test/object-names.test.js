import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreObjectByName } from '../OgreMaxLoader.js';
import { findOgreObject, nameMovable, renderReferenceObjects } from '../src/object-names.js';
import { renderTextures } from '../src/render-textures.js';
import { Resources } from '../src/resources.js';
import { xml, transport } from './helpers.js';

test('OgreMax scene movables inherit named node labels across all six families, unlike model and DotScene constructors', async t => {
  transport(t, { 'empty.mesh.xml': '<mesh><submeshes><submesh material="" usesharedvertices="false"><geometry vertexcount="0"/></submesh></submeshes></mesh>' });
  const definitions = ['<entity meshFile="empty.mesh"/>', '<light/>', '<camera><clipping near="1" far="10"/></camera>', '<plane><normal z="1"/></plane>', '<billboardSet><billboard/></billboardSet>', '<particleSystem file="emit"/>'];
  for (const kind of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const asynchronous of [false, true]) for (const declaration of definitions) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect;
    loader.adapters.particleSystem = () => new THREE.Group();
    const body = `<node name="owner">${declaration}</node>`, source = xml(kind === 'scene' ? `<scene><nodes>${body}</nodes></scene>` : `<model>${body}</model>`), before = source.toString();
    const root = asynchronous ? await loader.parseAsync(source.ownerDocument) : loader.parse(source.ownerDocument)[kind];
    const owner = root.getObjectByName('owner'), object = owner.children[0];
    assert.equal(object.name, kind === 'scene' && dialect === 'ogremax' ? 'owner' : kind === 'scene' && declaration.startsWith('<particleSystem') ? 'particleSystem' : '');
    assert.equal(source.toString(), before);
  }
  const parent = new THREE.Group(); parent.name = 'owner'; parent.userData.ogre = { tag: 'node' };
  const object = new THREE.Group(); object.name = 'old'; nameMovable(xml('<plane name=""/>'), object, parent, 'scene', 'ogremax'); assert.equal(object.name, 'owner');
  parent.name = ''; object.name = 'existing'; nameMovable(xml('<plane/>'), object, parent, 'scene', 'ogremax'); assert.equal(object.name, 'existing');
});

test('typed XML namespaces distinguish same-labelled nodes, cameras and logical movables without selecting resource submeshes', () => {
  const root = new THREE.Scene(), node = new THREE.Group(), camera = new THREE.PerspectiveCamera(), plane = new THREE.Mesh();
  for (const [object, tag] of [[node, 'node'], [camera, 'camera'], [plane, 'plane']]) { object.name = 'shared'; object.userData.ogre = { tag }; root.add(object); }
  assert.equal(findOgreObject(root, 'shared', 'node'), node); assert.equal(findOgreObject(root, 'shared', 'camera'), camera);
  assert.equal(findOgreObject(root, 'shared', 'visibility'), node);
  assert.throws(() => findOgreObject(root, 'shared', 'movable'), { code: 'E_FORMAT' }); root.remove(plane);
  assert.equal(findOgreObject(root, 'shared', 'movable'), camera);
  root.remove(node); assert.equal(findOgreObject(root, 'shared', 'visibility'), camera);
  const native = new THREE.Group(); native.name = 'shared'; root.add(native);
  assert.equal(findOgreObject(root, 'shared', 'camera'), camera, 'Known camera beats adapter descendant label');
  root.remove(camera); assert.equal(findOgreObject(root, 'shared', 'camera'), native, 'Native compatibility remains untyped and caller validates kind');
  const duplicate = new THREE.Group(); duplicate.name = 'shared'; root.add(duplicate);
  assert.throws(() => findOgreObject(root, 'shared', 'node', false, 'E_RANGE'), { code: 'E_RANGE' }); root.remove(duplicate); root.remove(native);
  const resource = new THREE.Group(); resource.name = 'shared'; resource.userData.ogre = { tag: 'mesh' }; root.add(resource);
  assert.equal(findOgreObject(root, 'shared', 'node', false), null); assert.throws(() => findOgreObject(root, 'shared', 'movable'), { code: 'E_FORMAT' });
  for (const tag of ['constructor', '__proto__', 'toString']) { resource.userData.ogre.tag = tag; assert.equal(findOgreObject(root, 'shared', 'node', false), null); }
});

test('RTT cameras and visibility lists resolve their own namespace despite inherited or explicit equal labels', async () => {
  for (const asynchronous of [false, true]) for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = dialect;
    const source = '<scene><nodes><node name="view"><camera name="view"><position z="5"/><clipping near="1" far="10"/></camera></node><node name="surface"><plane name="surface"><normal z="1"/></plane></node><node name="exclusive"><plane name="exclusive"><normal z="1"/></plane></node><node name="eye"><position z="5"/><trackTarget nodeName="surface"/></node></nodes><renderTextures><renderTexture name="rt" camera="view" width="1" height="1"><hiddenObjects><hiddenObject name="surface"/></hiddenObjects><exclusiveObjects><exclusiveObject name="exclusive"/></exclusiveObjects></renderTexture></renderTextures></scene>';
    const root = asynchronous ? await loader.parseAsync(source) : loader.parse(source).scene;
    assert.equal(findOgreObject(root, 'view', 'camera').isCamera, true); assert.equal(findOgreObject(root, 'surface', 'movable').isMesh, true);
    assert.equal(findOgreObject(root, 'exclusive', 'node').visible, false); assert.equal(findOgreObject(root, 'exclusive', 'movable').visible, true);
    assert.ok(root.userData.ogreRenderTextures.get('rt').isWebGLRenderTarget);
    root.userData.disposeOgreRenderTextures();
  }
});

test('duplicate effective scene movable names reject across categories with rollback and corrected retry', async t => {
  const owned = new Set(); t.mock.method(THREE.Material.prototype, 'dispose', function() { assert.ok(!owned.has(this)); owned.add(this); });
  for (const strict of [false, true]) for (const declaration of ['<camera/><plane><normal z="1"/></plane>', '<plane name="same"><normal z="1"/></plane><light name="same"/>']) {
    const loader = new OgreMaxLoader(); loader.strict = strict; const material = new THREE.MeshBasicMaterial(); loader.materials.set('borrowed', material);
    let borrowedDisposed = 0; material.addEventListener('dispose', () => { borrowedDisposed++; });
    const source = `<scene><nodes><node name="owner">${declaration}</node></nodes></scene>`;
    assert.throws(() => loader.parse(source), { code: 'E_FORMAT' }); await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' });
    assert.equal(borrowedDisposed, 0, 'No borrowed materials disposed'); assert.ok(!owned.has(material));
    const corrected = await loader.parseAsync('<scene><nodes><node name="owner"><camera name="eye"/><plane name="surface" material="borrowed"><normal z="1"/></plane></node></nodes></scene>');
    assert.equal(findOgreObject(corrected, 'eye', 'camera').isCamera, true); assert.equal(findOgreObject(corrected, 'surface', 'movable').material, material);
  }
  assert.equal(owned.size, 8, 'Each failed parse disposes its independently owned default material');
});

test('public typed name lookup resolves clone/JSON owners independently and rejects human argument mistakes', () => {
  const root = new OgreMaxLoader().parse('<scene><nodes><node name="owner"><plane><normal z="1"/></plane></node></nodes></scene>').scene;
  const original = getOgreObjectByName(root, 'owner'); assert.equal(original.isMesh, true);
  for (const copy of [root.clone(), new THREE.ObjectLoader().parse(root.toJSON())]) {
    const object = getOgreObjectByName(copy, 'owner'); assert.equal(object.isMesh, true); assert.notEqual(object, original);
    assert.equal(getOgreObjectByName(copy, 'owner', 'node'), object.parent);
  }
  for (const args of [[null, 'owner'], [{}, 'owner'], [root, null], [root, 'owner', 'Camera'], [root, 'owner', '__proto__'], [root, 'missing']]) assert.throws(() => getOgreObjectByName(...args), { code: 'E_FORMAT' });
});

test('RTT reference hiding uses only direct source movables and cube references prefer nodes', () => {
  const source = '<scene><nodes><node name="view"><camera><position z="5"/><clipping near="1" far="10"/></camera></node><node name="mirror"><plane><normal z="1"/></plane><plane name="peer"><normal z="1"/></plane><node name="child"><plane><normal z="1"/></plane></node></node></nodes><renderTextures><renderTexture name="cube" textureType="cubic" camera="view" renderObjectName="mirror" width="1" height="1"/></renderTextures></scene>';
  const root = new OgreMaxLoader().parse(source).scene, owner = getOgreObjectByName(root, 'mirror', 'node'), mirror = getOgreObjectByName(root, 'mirror');
  assert.deepEqual(renderReferenceObjects(owner), [mirror, getOgreObjectByName(root, 'peer')]);
  assert.deepEqual(renderReferenceObjects(mirror), renderReferenceObjects(owner));
  mirror.position.z = 3;
  const disposeOriginal = root.userData.disposeOgreRenderTextures;
  const runtime = renderTextures(xml(source), new Resources(new OgreMaxLoader()));
  runtime.bind(root);
  assert.equal(runtime.entries.get('cube').reference, owner, 'Cube binds its source node, not the same-labelled plane');
  assert.equal(runtime.entries.get('cube').camera, getOgreObjectByName(root, 'view', 'camera'));
  assert.notEqual(runtime.entries.get('cube').reference, mirror);
  runtime.dispose();
  const child = getOgreObjectByName(root, 'child', 'node'); assert.ok(!renderReferenceObjects(owner).includes(child));
  const native = new THREE.Mesh(); assert.deepEqual(renderReferenceObjects(native), [native]);
  const empty = new THREE.Group(); empty.userData.ogre = { tag: 'modelInstance' }; empty.add(child); assert.deepEqual(renderReferenceObjects(empty), []);
  disposeOriginal();
});
