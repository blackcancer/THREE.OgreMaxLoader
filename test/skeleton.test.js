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

test('implicit bone handles and uniform scale factor match the OGRE XML reader', () => {
  const explicit = bone(5, 'named', '<scale factor="2" x="9" y="8" z="7"/>');
  const implicit = name => bone(0, name).replace(' id="0"', '');
  const source = skeletonXML('', explicit + implicit('auto6') + bone(0, 'zero') + implicit('auto7'));
  const data = skeleton(xml(source));
  assert.deepEqual(data.skeleton.bones.map(b => b.userData.index), [0, 5, 6, 7]);
  assert.deepEqual(data.skeleton.bones.find(b => b.name === 'named').scale.toArray(), [2, 2, 2]);
  const animation = '<animations><animation name="grow" length="1"><tracks><track bone="named"><keyframes><keyframe time="0"><scale factor="3" x="10" y="20" z="30"/></keyframe></keyframes></track></tracks></animation></animations>';
  const animated = skeleton(xml(skeletonXML(animation, explicit)));
  assert.deepEqual(Array.from(animated.animations[0].tracks[2].values), [6, 6, 6]);
  const weighted = weights.replaceAll('boneindex="0"', 'boneindex="6"');
  const boundMesh = mesh(xml(meshXML('', submesh(weighted))), context());
  const linked = skeleton(xml(skeletonXML('', explicit + implicit('auto6'))));
  bindSkeleton(boundMesh.root, boundMesh.objects, linked);
  linked.skeleton.bones.find(b => b.name === 'auto6').position.x = 2;
  boundMesh.root.updateMatrixWorld(true); linked.skeleton.update();
  const skinnedPosition = new THREE.Vector3();
  boundMesh.objects[0].getVertexPosition(0, skinnedPosition);
  assert.equal(skinnedPosition.x, 2);
  assert.equal(skeleton(xml(skeletonXML('', bone(255, 'last')))).skeleton.bones[0].userData.index, 255);
  for (const bones of [bone(256, 'tooHigh'), bone(255, 'last') + implicit('overflow'), bone(0, 'first') + implicit('next') + bone(1, 'duplicate')]) {
    assert.throws(() => skeleton(xml(skeletonXML('', bones))), bones);
  }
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
    skeletonXML(animation.replace('<tracks>', '<baseinfo basekeyframetime="bad"/><tracks>')), skeletonXML(animation.replace('time="1"', 'time="bad"'))
  ]) assert.throws(() => skeleton(xml(input)), input);
  const object = new THREE.Object3D();
  assert.deepEqual(transformTracks(xml('<keyframes/>'), object, 1, false), []);
  assert.equal(transformTracks(xml('<keyframes><keyframe time="0"/><keyframe time="0"/></keyframes>'), object, 1, false)[0].times.length, 2);
  assert.equal(transformTracks(xml('<keyframes><keyframe time="-1"/></keyframes>'), object, 1, false)[0].times[0], -1);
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
  const lines = mesh(xml(meshXML('', submesh(weights, 'operationtype="point_list"'))), context());
  bindSkeleton(lines.root, lines.objects, skeleton(xml(skeletonXML())));
  assert.ok(lines.objects[0].isPoints && lines.objects[0].isSkinnedMesh);
});

test('zero-keyframe skeleton tracks preserve duration and target identity without native bindings', () => {
  const track = (name, keys = '<keyframes/>') => `<track bone="${name}">${keys}</track>`;
  const clip = (name, tracks, info = '', length = 1) => `<animation name="${name}" length="${length}">${info}<tracks>${tracks}</tracks></animation>`;
  for (const duration of [0, 1]) for (const keys of ['', '<keyframes/>']) {
    const data = skeleton(xml(skeletonXML(`<animations>${clip('noop', track('root', keys), '', duration)}</animations>`, bone(0, 'root', '<scale factor="2"/>'))));
    assert.equal(data.animations[0].duration, duration); assert.deepEqual(data.animations[0].tracks, []);
    const root = new THREE.Group(); root.add(...data.roots); const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(data.animations[0]); action.play(); action.paused = true;
    for (const time of [0, 0.5, 1, 0]) { action.time = time; mixer.update(0); assert.deepEqual(data.roots[0].position.toArray(), [0, 0, 0]); assert.deepEqual(data.roots[0].scale.toArray(), [2, 2, 2]); }
    assert.deepEqual(data.animations[0].clone().tracks, []);
  }
  assert.deepEqual(transformTracks(xml('<keyframes/>'), new THREE.Bone(), 1, true), []);
  const bones = bone(0, 'root') + bone(1, 'tip');
  const keyed = '<keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes>';
  const info = '<baseinfo baseanimationname="reference" basekeyframetime="0"/>';
  for (const reverse of [false, true]) {
    const current = clip('current', track('root'), info), reference = clip('reference', track('root', keyed));
    const data = skeleton(xml(skeletonXML(`<animations>${reverse ? reference + current : current + reference}</animations>`, bones)));
    assert.deepEqual(data.animations.find(c => c.name === 'current').tracks, []);
    assert.deepEqual(Array.from(data.animations.find(c => c.name === 'reference').tracks[0].values), [2, 0, 0]);
    for (const reference of [clip('reference', ''), clip('reference', track('tip', keyed))]) {
      assert.throws(() => skeleton(xml(skeletonXML(`<animations>${current}${reference}</animations>`, bones))), { code: 'E_RANGE', message: '[E_RANGE] Missing base animation track' });
    }
    assert.throws(() => skeleton(xml(skeletonXML(`<animations>${current}${clip('reference', track('root'))}</animations>`, bones))), { code: 'E_FORMAT', message: '[E_FORMAT] Base animation track has no keyframes' });
  }
  for (const [tracks, info, code] of [[track('root').repeat(2), '', 'E_FORMAT'], [track('missing'), '', 'E_RANGE'], [track('root'), '<baseinfo/>', 'E_FORMAT'], [track('root'), '<baseinfo baseanimationname="missing"/>', 'E_RANGE'], [track('root'), '<baseinfo basekeyframetime="bad"/>', 'E_FORMAT'], [track('root'), '<baseinfo basekeyframetime="1e100"/>', 'E_RANGE']]) {
    assert.throws(() => skeleton(xml(skeletonXML(`<animations>${clip('bad', tracks, info)}</animations>`))), { code });
  }
  assert.throws(() => skeleton(xml(skeletonXML(`<animations>${clip('bad', track('root')).replace('name="bad"', 'name="bad" interpolationMode="typo"')}</animations>`))), { code: 'E_FORMAT' });
});

test('skeleton rest and key transforms select first source blocks while validating ignored repeats', () => {
  const rotation = (tag, angle) => `<${tag} angle="${angle}"><axis z="1"/></${tag}>`;
  const bones = `<bone name="root"><position x="1"/><position x="9"/>${rotation('rotation', Math.PI / 2)}${rotation('rotation', 0)}<scale factor="2"/><scale x="9" y="8" z="7"/></bone>`;
  const keys = `<keyframe time="0"><translate x="1"/><translate x="7"/>${rotation('rotate', 0)}${rotation('rotate', Math.PI / 2)}<scale factor="1"/><scale factor="9"/></keyframe><keyframe time="1"><translate x="3"/><translate x="9"/>${rotation('rotate', Math.PI / 2)}${rotation('rotate', 0)}<scale factor="2"/><scale factor="5"/></keyframe>`;
  const body = `<animations><animation name="first" length="1"><tracks><track bone="root"><keyframes>${keys}</keyframes></track></tracks></animation></animations>`;
  const node = xml(skeletonXML(body, bones)), snapshot = node.toString(), data = skeleton(node);
  assert.equal(node.toString(), snapshot);
  assert.deepEqual(data.roots[0].position.toArray(), [1, 0, 0]); assert.deepEqual(data.roots[0].scale.toArray(), [2, 2, 2]);
  assert.ok(Math.abs(data.roots[0].quaternion.z - Math.sin(Math.fround(Math.PI / 2) / 2)) < 1e-12);
  assert.deepEqual(Array.from(data.animations[0].tracks[0].values), [2, 0, 0, 4, 0, 0]);
  assert.deepEqual(Array.from(data.animations[0].tracks[2].values), [2, 2, 2, 4, 4, 4]);
  const root = new THREE.Group(); root.add(...data.roots); const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(data.animations[0]); action.play(); action.paused = true;
  for (const [time, x, scale] of [[0, 2, 2], [0.5, 3, 3], [1, 4, 4], [0.5, 3, 3]]) { action.time = time; mixer.update(0); assert.equal(data.roots[0].position.x, x); assert.equal(data.roots[0].scale.x, scale); }
  assert.ok(Math.abs(data.roots[0].quaternion.z - Math.sin(3 * Math.PI / 8)) < 1e-7);
  for (const [before, after] of [['x="9"', 'x="bad"'], ['y="8"', 'y="bad"'], ['<scale factor="9"/>', '<scale factor="bad"/>'], [rotation('rotation', 0), '<rotation angle="bad"><axis z="1"/></rotation>'], [rotation('rotate', 0), '<rotate angle="0"><axis z="bad"/></rotate>']]) {
    assert.throws(() => skeleton(xml(skeletonXML(body, bones).replace(before, after))), { code: 'E_FORMAT' });
  }
});

test('skeleton animation names and per-clip bone handles reject duplicate identities in either XML order', () => {
  const track = (name, x) => `<track bone="${name}"><keyframes><keyframe time="0"><translate x="${x}"/></keyframe></keyframes></track>`;
  const clip = (name, tracks) => `<animation name="${name}" length="1"><tracks>${tracks}</tracks></animation>`;
  const bones = bone(0, 'root') + bone(8, 'tip');
  for (const reverse of [false, true]) {
    const first = clip('same', track('root', 1)), second = clip('same', track('tip', 2));
    assert.throws(() => skeleton(xml(skeletonXML(`<animations>${reverse ? second + first : first + second}</animations>`, bones))), { code: 'E_FORMAT', message: '[E_FORMAT] Duplicate skeleton animation name' });
    const a = track('root', 1), b = track('root', 2);
    assert.throws(() => skeleton(xml(skeletonXML(`<animations>${clip('move', reverse ? b + a : a + b)}</animations>`, bones))), { code: 'E_FORMAT', message: '[E_FORMAT] Duplicate skeleton animation bone' });
    const distinct = skeleton(xml(skeletonXML(`<animations>${clip('constructor', reverse ? track('tip', 2) + a : a + track('tip', 2))}${clip('toString', b)}</animations>`, bones)));
    assert.deepEqual(distinct.animations.map(c => c.name), ['constructor', 'toString']);
    const root = new THREE.Group(); root.add(...distinct.roots); const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(distinct.animations[0]).play(); mixer.update(0);
    assert.equal(distinct.skeleton.bones[0].position.x, 1); assert.equal(distinct.skeleton.bones[1].position.x, 2);
  }
});

test('baseinfo subtracts sampled offsets, divides scales and inverts base rotations', () => {
  const own = animation.replace('<tracks>', '<baseinfo basekeyframetime="0.5"/><tracks>');
  const data = skeleton(xml(skeletonXML(own)));
  assert.deepEqual(Array.from(data.animations[0].tracks[0].values), [-1, 0, 0, 1, 0, 0]);
  assert.deepEqual(Array.from(data.animations[0].tracks[2].values), [0.5, 0.5, 0.5, 1.5, 1.5, 1.5]);
  assert.equal(skeleton(xml(skeletonXML(own.replace('<baseinfo ', '<baseinfo baseanimationname="" ')))).animations.length, 1);
  const named = animation.replace('</animations>', animation.replace('<animations>', '').replace('name="move"', 'name="relative"').replace('<tracks>', '<baseinfo baseanimationname="move" basekeyframetime="0"/><tracks>'));
  assert.equal(skeleton(xml(skeletonXML(named))).animations.length, 2);
  for (const invalid of [own.replace('basekeyframetime="0.5"', 'basekeyframetime="1e100"'), own.replace('<baseinfo ', '<baseinfo baseanimationname="missing" '), own.replace('factor="3"', 'factor="-1"')]) assert.throws(() => skeleton(xml(skeletonXML(invalid))));
  const missingTrack = named.replace('name="relative"', 'name="relative"').replace('<baseinfo baseanimationname="move" basekeyframetime="0"/>', '<baseinfo baseanimationname="empty" basekeyframetime="0"/>').replace('</animations>', '<animation name="empty" length="1"><tracks/></animation></animations>');
  assert.throws(() => skeleton(xml(skeletonXML(missingTrack))));
});

test('skeleton baseinfo follows wrapped Float32 reference time including endpoint, negative and zero duration', () => {
  for (const [time, base] of [[-1, 0], [0, 0], [0.5, 0.5], [1, 1], [1.5, 0.5], [2, 0], [2.25, 0.25], [16777216.25, 0]]) {
    const own = animation.replace('<tracks>', `<baseinfo basekeyframetime="${time}"/><tracks>`);
    const data = skeleton(xml(skeletonXML(own)));
    assert.deepEqual(Array.from(data.animations[0].tracks[0].values), [0 - 2 * base, 0, 0, 2 - 2 * base, 0, 0]);
    const root = new THREE.Group(); root.add(...data.roots); const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(data.animations[0]); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
    assert.equal(data.roots[0].position.x, 1 - 2 * base);
    assert.ok(Math.abs(data.roots[0].scale.x - 2 / (1 + 2 * base)) < 1e-7);
  }
  const zero = '<animation name="zero" length="0"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="4"/></keyframe></keyframes></track></tracks></animation>';
  const source = animation.replace('<tracks>', '<baseinfo baseanimationname="zero" basekeyframetime="20"/><tracks>').replace('</animations>', zero + '</animations>');
  assert.deepEqual(Array.from(skeleton(xml(skeletonXML(source))).animations[0].tracks[0].values), [-4, 0, 0, -2, 0, 0]);
});
