import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, renderAtDistance } from '../OgreMaxLoader.js';
import { transport } from './helpers.js';

test('XML entity distance uses one source-mesh radius for all submeshes and leaves attachments independent', async t => {
  const positions = z => `<vertex><position x="0" y="0" z="${z}"/></vertex><vertex><position x="1" y="0" z="${z}"/></vertex><vertex><position x="0" y="1" z="${z}"/></vertex>`;
  const submesh = z => `<submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true">${positions(z)}</vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh>`;
  transport(t, { 'pair.mesh.xml': `<mesh><submeshes>${submesh(0)}${submesh(15)}</submeshes></mesh>` });
  const loader = new OgreMaxLoader();
  const root = await loader.parseAsync('<scene><nodes><node><entity name="pair" meshFile="pair.mesh" renderingDistance="5"/></node></nodes></scene>');
  const holder = root.getObjectByName('pair');
  assert.equal(holder.userData.ogreEntityDistance, 5);
  const parts = [];
  holder.traverse(object => { if (object.userData.materialSlot !== undefined) parts.push(object); });
  assert.equal(parts.length, 2);
  const attachment = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  holder.add(attachment);
  const camera = new THREE.PerspectiveCamera();
  const check = expected => renderAtDistance(root, { render() {
    assert.deepEqual(parts.map(part => part.visible), [expected, expected]);
    assert.equal(attachment.visible, true);
  } }, camera);
  camera.position.z = 20; check(true);
  camera.position.z = 21; check(false);
  assert.ok(parts.every(part => part.visible));
  // OGRE Entity reads Mesh::getBoundingSphereRadius(), which is independent of
  // the current morph pose. A separately rendered bare Mesh keeps live bounds.
  parts[1].geometry.morphAttributes.position = [new THREE.Float32BufferAttribute([0, 0, 30, 1, 0, 30, 0, 1, 30], 3)];
  parts[1].morphTargetInfluences = [1];
  check(false);
  holder.scale.setScalar(2);
  camera.position.z = 35; check(true);
  camera.position.z = 36; check(false);
  assert.throws(() => loader.parse('<scene><nodes><node><entity renderingDistance="-1"/></node></nodes></scene>'), /Negative rendering distance/);
});

test('explicit static and instanced manager renderingDistance filters drawables, not temporary entities', async t => {
  transport(t, { 'tri.mesh.xml': '<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="1" y="0" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>' });
  const loader = new OgreMaxLoader();
  const camera = new THREE.PerspectiveCamera();
  for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
    const scene = await loader.parseAsync(`<scene><${container}><${tag} name="lot" renderingDistance="2"><dimensions x="2" y="2" z="2"/><entities><entity name="temporary" meshFile="tri.mesh"/></entities></${tag}></${container}></scene>`, 'distance.scene');
    const drawables = [];
    scene.getObjectByName('lot').traverse(object => { if (object.geometry && object.visible) drawables.push(object); });
    assert.equal(drawables.length, 1);
    assert.equal(scene.getObjectByName('temporary').userData.ogreBatchMember, true);
    assert.equal(drawables[0].userData.ogreRenderingDistance, 2);
    for (const [distance, expected] of [[10, false], [3, true], [10, false]]) {
      camera.position.z = distance;
      renderAtDistance(scene, { render() { assert.equal(drawables[0].visible, expected, `${tag} at ${distance}`); } }, camera);
      assert.equal(drawables[0].visible, true, 'the source visibility must be restored after each view');
    }
  }
});

test('distance bounds follow live morph and skeleton poses without changing shared geometry', () => {
  const camera = new THREE.PerspectiveCamera(); camera.position.z = 10;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute([0, 0, 20], 3)];
  const morph = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  morph.userData.ogreRenderingDistance = 1;
  const visible = expected => ({ render() { assert.equal(morph.visible, expected); } });
  renderAtDistance(morph, visible(false), camera);
  const original = geometry.boundingSphere.clone();
  morph.morphTargetInfluences[0] = 1;
  renderAtDistance(morph, visible(true), camera);
  assert.equal(morph.boundingSphere.radius, 20);
  assert.ok(geometry.boundingSphere.equals(original));
  morph.morphTargetInfluences[0] = 0;
  renderAtDistance(morph, visible(false), camera);
  const skinGeometry = new THREE.BufferGeometry();
  skinGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  skinGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0], 4));
  skinGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
  const skin = new THREE.SkinnedMesh(skinGeometry, new THREE.MeshBasicMaterial());
  const bone = new THREE.Bone(); skin.add(bone); skin.bind(new THREE.Skeleton([bone]));
  skin.userData.ogreRenderingDistance = 1;
  renderAtDistance(skin, { render() { assert.equal(skin.visible, false); } }, camera);
  bone.position.z = 20;
  renderAtDistance(skin, { render() { assert.equal(skin.visible, true); } }, camera);
  assert.equal(skin.boundingSphere.radius, 20);
});

test('XML rendering distances filter by radius and restore nested/failed render visibility', () => {
  const loader = new OgreMaxLoader(); loader.convertCoordinates = true;
  const metres = loader.parse('<scene unitsPerMeter="100"><nodes><node><plane renderingDistance="100" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>').scene;
  const metreCamera = new THREE.PerspectiveCamera(); metreCamera.position.z = 2;
  let converted; metres.traverse(object => { if (object.isMesh) converted = object; });
  renderAtDistance(metres, { render() { assert.equal(converted.visible, false); } }, metreCamera);
  metreCamera.position.z = 0.5;
  renderAtDistance(metres, { render() { assert.equal(converted.visible, true); } }, metreCamera);
  const root = new OgreMaxLoader().parse('<scene><nodes><node><plane renderingDistance="10" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>').scene;
  let mesh; root.traverse(object => { if (object.isMesh) mesh = object; });
  const camera = new THREE.PerspectiveCamera();
  camera.position.z = 20;
  const renderer = { render() {
    assert.equal(mesh.visible, false);
    camera.position.z = 1;
    renderAtDistance(root, { render() { assert.equal(mesh.visible, true); } }, camera);
    assert.equal(mesh.visible, false);
    throw new Error('render failed');
  } };
  assert.throws(() => renderAtDistance(root, renderer, camera), /render failed/);
  assert.equal(mesh.visible, true);
  mesh.geometry.boundingSphere = null;
  camera.position.z = 10 + Math.SQRT2;
  assert.equal(renderAtDistance(root, { render() { assert.equal(mesh.visible, true); return 7; } }, camera), 7);
  camera.position.z += 0.01;
  renderAtDistance(root, { render() { assert.equal(mesh.visible, false); } }, camera);
  mesh.visible = false; camera.position.z = 1;
  renderAtDistance(root, { render() { assert.equal(mesh.visible, false); } }, camera);
  assert.equal(mesh.visible, false);
  const billboards = new OgreMaxLoader().parse('<scene><nodes><node><scale x="10" y="1" z="1"/><billboardSet width="1" height="10" renderingDistance="1"><billboard/></billboardSet></node></nodes></scene>').scene;
  let quad; billboards.traverse(object => { if (object.isMesh) quad = object; });
  camera.position.z = 40;
  renderAtDistance(billboards, { render() { assert.equal(quad.visible, true); } }, camera);
  camera.position.z = 100;
  renderAtDistance(billboards, { render() { assert.equal(quad.visible, false); } }, camera);
  const raw = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  raw.userData.ogreRenderingDistance = 1;
  renderAtDistance(raw, { render() { assert.equal(raw.visible, false); } }, camera);
});
