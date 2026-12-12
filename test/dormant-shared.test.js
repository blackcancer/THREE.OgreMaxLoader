import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { xml, geo, submesh, meshXML } from './helpers.js';

const shared = geo.replaceAll('geometry', 'sharedgeometry');
const poses = '<poses><pose target="mesh" name="dormant"><poseoffset index="0" x="1" y="0" z="0"/></pose></poses>';
const track = type => `<track target="mesh" type="${type}"><keyframes><keyframe time="0">${type === 'pose' ? '<poseref poseindex="0" influence="0.25"/><poseref poseindex="0" influence="0.5"/>' : '<position x="0" y="0" z="1"/><position x="1" y="0" z="1"/><position x="0" y="1" z="1"/>'}</keyframe></keyframes></track>`;
const animation = (name, type, base = '') => `<animation name="${name}" length="1">${base}<tracks>${track(type)}</tracks></animation>`;

test('dormant shared XML poses/morphs remain validated and serialized without native bindings or extra renderables', async () => {
  for (const strict of [false, true]) for (const type of ['pose', 'morph']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = meshXML(shared + (type === 'pose' ? poses : '') + `<animations>${animation('dormant', type)}</animations>`);
    const document = xml(source).ownerDocument, snapshot = document.toString();
    for (const root of [loader.parse(document).mesh, await loader.parseAsync(document)]) {
      assert.equal(root.children.length, 1); assert.equal(root.animations.length, 1); assert.equal(root.animations[0].tracks.length, 0);
      const data = root.userData.ogreDormantSharedVertexData;
      assert.equal(data.targetHandle, 0); assert.equal(data.animations[0].name, 'dormant'); assert.equal(data.animations[0].tracks.length, 1);
      const geometry = new THREE.BufferGeometryLoader().parse(data.geometry); assert.equal(geometry.attributes.position.count, 3);
      assert.equal(geometry.morphAttributes.position.length, 1);
      if (type === 'pose') assert.deepEqual(data.animations[0].tracks[0].references, [[0.25, 0.5]]);
      const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0.5);
      assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).z, 0); mixer.stopAllAction();
      const copy = root.clone(); copy.userData.ogreDormantSharedVertexData.targetHandle = 7; assert.equal(data.targetHandle, 0);
      assert.equal(new THREE.ObjectLoader().parse(root.toJSON()).userData.ogreDormantSharedVertexData.targetHandle, 0);
    }
    assert.equal(document.toString(), snapshot);
  }
});

test('dormant shared target identity still enforces reference, count, type and baseinfo errors before corrected retry', async () => {
  const base = animation('base', 'pose'), current = animation('current', 'pose', '<baseinfo baseanimationname="base" basekeyframetime="0"/>');
  const good = meshXML(shared + poses + `<animations>${base}${current}</animations>`);
  const badNormals = animation('morph', 'morph').replace('<keyframe time="0">', '<keyframe time="0"><normal x="1e100" y="0" z="0"/><normal x="0" y="0" z="1"/><normal x="0" y="0" z="1"/>');
  const inactiveNormals = badNormals.replace('</keyframes>', '<keyframe time="1"><position x="0" y="0" z="1"/><position x="1" y="0" z="1"/><position x="0" y="1" z="1"/></keyframe></keyframes>');
  const errors = [
    [good.replace(shared, ''), 'E_RANGE'],
    [good.replace('index="0" x="1"', 'index="3" x="1"'), 'E_RANGE'],
    [good.replaceAll('poseindex="0"', 'poseindex="1"'), 'E_RANGE'],
    [good.replace('baseanimationname="base"', 'baseanimationname="missing"'), 'E_RANGE'],
    [meshXML(shared + `<animations>${animation('morph', 'morph').replace('<position x="0" y="1" z="1"/>', '')}</animations>`), 'E_FORMAT'],
    [meshXML(shared + `<animations>${animation('morph', 'morph').replace('z="1"', 'z="1e100"')}</animations>`), 'E_RANGE'],
    [meshXML(shared + `<animations>${animation('morph', 'morph').replace('<keyframe time="0">', '<keyframe time="0"><normal x="1e100" y="0" z="0"/><normal x="0" y="0" z="1"/><normal x="0" y="0" z="1"/>')}</animations>`), 'E_RANGE'],
    [meshXML(shared + `<animations>${inactiveNormals}</animations>`), 'E_RANGE'],
    [meshXML(`<animations>${badNormals.replace('target="mesh"', 'target="submesh" index="0"')}</animations>`), 'E_RANGE'],
    [meshXML(`<animations>${animation('morph', 'morph').replace('target="mesh"', 'target="submesh" index="0"').replace('z="1"', 'z="1e100"')}</animations>`), 'E_RANGE'],
    [meshXML(shared + poses + `<animations>${base}${animation('mixed', 'morph')}</animations>`), 'E_FORMAT'],
    [good.replaceAll('target="mesh" type="pose"', 'target="submesh" index="1" type="pose"'), 'E_RANGE']
  ];
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const [source, code] of errors) { assert.throws(() => loader.parse(source), { code }); await assert.rejects(loader.parseAsync(source), { code }); }
    for (const root of [loader.parse(good).mesh, await loader.parseAsync(good)]) {
      const data = root.userData.ogreDormantSharedVertexData;
      assert.deepEqual(data.animations[1].tracks[0].references, [[0, 0.25]]);
      assert.equal(root.children.length, 1); assert.ok(root.animations.every(clip => clip.tracks.length === 0));
    }
  }
  const visible = new OgreMaxLoader().parse(meshXML(shared + poses + `<animations>${base}</animations>`, submesh().replace('usesharedvertices="false"', 'usesharedvertices="true"'))).mesh;
  assert.equal(visible.userData.ogreDormantSharedVertexData, undefined); assert.equal(visible.animations[0].tracks.length, 1);
});

test('dormant shared morph data and active dedicated poses keep separate native slots and playback', async () => {
  const visiblePose = poses.replace('target="mesh"', 'target="submesh" index="0"');
  const visibleAnimation = animation('visible', 'pose').replace('target="mesh"', 'target="submesh" index="0"');
  const source = meshXML(shared + visiblePose + `<animations>${animation('dormant', 'morph')}${visibleAnimation}</animations>`);
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      assert.equal(root.animations[0].tracks.length, 0); assert.equal(root.animations[1].tracks.length, 1);
      assert.equal(root.children[0].geometry.morphAttributes.position.length, 1);
      const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0.5);
      assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).x, 0);
      mixer.clipAction(root.animations[1]).play(); mixer.update(0.25);
      assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).x, 0.75);
      assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).z, 0);
      mixer.stopAllAction(); assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).x, 0);
    }
  }
});
