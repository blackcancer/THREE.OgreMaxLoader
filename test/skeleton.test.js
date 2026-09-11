import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, bone, skeletonXML, meshXML, submesh, weights, context } from './helpers.js';
import { skeleton, transformTracks, bindSkeleton } from '../src/skeleton.js';
import { mesh } from '../src/geometry.js';

const animation = '<animations><animation name="move" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"/><keyframe time="1"><translate x="2"/><scale factor="3"/></keyframe></keyframes></track></tracks></animation></animations>';

test('skeleton hierarchy uses names and arbitrary IDs, multiple roots and rest scales', () => {
  const bones = bone(8, 'child') + bone(9, 'root', '<scale factor="2"/>') + bone(20, 'other');
  const data = skeleton(xml(skeletonXML('<bonehierarchy><boneparent bone="child" parent="root"/></bonehierarchy>' + animation, bones)));
  assert.deepEqual(data.roots.map(b => b.name), ['root', 'other']);
  assert.equal(data.skeleton.bones[0].parent.name, 'root');
  assert.deepEqual(Array.from(data.animations[0].tracks[2].values), [2, 2, 2, 6, 6, 6]);
  const root = new THREE.Group(); root.add(...data.roots);
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(data.animations[0]).play(); mixer.update(0.5);
  assert.equal(data.roots[0].position.x, 1); assert.equal(data.roots[0].scale.x, 4);
  assert.equal(skeleton(xml(skeletonXML().replace('<skeleton>', '<skeleton blendmode="cumulative">'))).blendmode, 'cumulative');
});

test('invalid IDs, duplicate names, hierarchy cycles and tracks reject deterministically', () => {
  for (const input of [
    '<skeleton/>', skeletonXML('', bone() + bone()), skeletonXML('', bone(0, 'a') + bone(0, 'b')),
    skeletonXML('<bonehierarchy><boneparent bone="root" parent="nope"/></bonehierarchy>'),
    skeletonXML('<bonehierarchy><boneparent bone="root" parent="root"/></bonehierarchy>'),
    skeletonXML('<bonehierarchy><boneparent bone="a" parent="root"/><boneparent bone="a" parent="root"/></bonehierarchy>', bone() + bone(1, 'a')),
    skeletonXML('<bonehierarchy><boneparent bone="a" parent="root"/><boneparent bone="root" parent="a"/></bonehierarchy>', bone() + bone(1, 'a')),
    skeletonXML().replace('<skeleton>', '<skeleton blendmode="unknown">'),
    skeletonXML(animation.replace('length="1"', 'length="-1"')), skeletonXML(animation.replace('bone="root"', 'bone="nope"')),
    skeletonXML(animation.replace('<tracks>', '<baseinfo/><tracks>')), skeletonXML(animation.replace('time="1"', 'time="2"'))
  ]) assert.throws(() => skeleton(xml(input)), input);
  const object = new THREE.Object3D();
  assert.throws(() => transformTracks(xml('<keyframes/>'), object, 1, false));
  assert.throws(() => transformTracks(xml('<keyframes><keyframe time="0"/><keyframe time="0"/></keyframes>'), object, 1, false));
  assert.throws(() => transformTracks(xml('<keyframes><keyframe time="-1"/></keyframes>'), object, 1, false));
  object.position.x = 10;
  assert.equal(transformTracks(xml('<keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes>'), object, 1, false)[0].values[0], 2);
});

test('multi-submesh skinning shares a single bone root and deforms real vertices', () => {
  const data = mesh(xml(meshXML('', submesh(weights) + submesh(weights) + submesh())), context());
  const skel = skeleton(xml(skeletonXML(animation)));
  bindSkeleton(data.root, data.objects, skel);
  assert.equal(data.root.children.filter(o => o.isBone).length, 1);
  assert.equal(data.objects[0].skeleton, data.objects[1].skeleton);
  assert.equal(data.objects[2].isSkinnedMesh, undefined);
  const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play(); mixer.update(0.5);
  data.root.updateMatrixWorld(true); skel.skeleton.update();
  const position = new THREE.Vector3(); data.objects[0].getVertexPosition(0, position); assert.equal(position.x, 1);
  assert.throws(() => bindSkeleton(mesh(xml(meshXML('', submesh(weights))), context()).root, mesh(xml(meshXML('', submesh(weights))), context()).objects, skeleton(xml(skeletonXML('', bone(8))))), { code: 'E_RANGE' });
  const lines = mesh(xml(meshXML('', submesh(weights, 'operationtype="line_list"'))), context());
  assert.throws(() => bindSkeleton(lines.root, lines.objects, skeleton(xml(skeletonXML()))), { code: 'E_UNSUPPORTED' });
});

test('baseinfo subtracts sampled offsets, divides scales and inverts base rotations', () => {
  const own = animation.replace('<tracks>', '<baseinfo basekeyframetime="0.5"/><tracks>');
  const data = skeleton(xml(skeletonXML(own)));
  assert.deepEqual(Array.from(data.animations[0].tracks[0].values), [-1, 0, 0, 1, 0, 0]);
  assert.deepEqual(Array.from(data.animations[0].tracks[2].values), [0.5, 0.5, 0.5, 1.5, 1.5, 1.5]);
  assert.equal(skeleton(xml(skeletonXML(own.replace('<baseinfo ', '<baseinfo baseanimationname="" ')))).animations.length, 1);
  const named = animation.replace('</animations>', animation.replace('<animations>', '').replace('name="move"', 'name="relative"').replace('<tracks>', '<baseinfo baseanimationname="move" basekeyframetime="0"/><tracks>'));
  assert.equal(skeleton(xml(skeletonXML(named))).animations.length, 2);
  for (const invalid of [own.replace('basekeyframetime="0.5"', 'basekeyframetime="2"'), own.replace('<baseinfo ', '<baseinfo baseanimationname="missing" '), own.replace('factor="3"', 'factor="-1"')]) assert.throws(() => skeleton(xml(skeletonXML(invalid))));
  const missingTrack = named.replace('name="relative"', 'name="relative"').replace('<baseinfo baseanimationname="move" basekeyframetime="0"/>', '<baseinfo baseanimationname="empty" basekeyframetime="0"/>').replace('</animations>', '<animation name="empty" length="1"><tracks/></animation></animations>');
  assert.throws(() => skeleton(xml(skeletonXML(missingTrack))));
});
