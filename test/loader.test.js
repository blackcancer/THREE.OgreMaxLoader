import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixture, transport, meshXML, submesh, skeletonXML, bone, weights, materialXML } from './helpers.js';
import { OgreMaxLoader, DotMaterialLoader, applyOgreAttenuation, skeletonBlender } from '../OgreMaxLoader.js';
import { Resources } from '../src/resources.js';

test('public zero-keyframe skeleton tracks support native and source-state playback and reject invalid bases before retry', async () => {
  const empty = '<track bone="root"><keyframes/></track>';
  const keyed = '<track bone="root"><keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes></track>';
  const clip = (name, track, info = '', length = 1) => `<animation name="${name}" length="${length}">${info}<tracks>${track}</tracks></animation>`;
  for (const strict of [false, true]) for (const blendmode of ['average', 'cumulative']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = body => skeletonXML(`<animations>${body}</animations>`).replace('<skeleton>', `<skeleton blendmode="${blendmode}">`);
    for (const invalid of [clip('bad', empty, '<baseinfo/>'), clip('bad', empty, '<baseinfo baseanimationname="missing"/>'), clip('bad', empty, '<baseinfo basekeyframetime="bad"/>'), clip('bad', empty, '<baseinfo basekeyframetime="1e100"/>'), clip('bad', empty, '<baseinfo baseanimationname="reference"/>') + clip('reference', '')]) {
      assert.throws(() => loader.parse(source(invalid)), /\[E_(FORMAT|RANGE)\]/); await assert.rejects(loader.parseAsync(source(invalid)), /\[E_(FORMAT|RANGE)\]/);
    }
    for (const duration of [0, 1]) for (const data of [loader.parse(source(clip('noop', empty, '', duration) + clip('move', keyed))).skeleton, await loader.parseAsync(source(clip('noop', empty, '', duration) + clip('move', keyed)))]) {
      assert.deepEqual(data.animations[0].tracks, []); assert.equal(data.animations[0].duration, duration);
      const apply = skeletonBlender(data);
      apply([{ name: 'move', time: 0, weight: 1 }, { name: 'noop', time: 0.5, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, blendmode === 'average' ? 1 : 2);
      apply([{ name: 'noop', time: 0.5, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, 0);
      apply([{ name: 'move', time: 0, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, 2);
      apply([]); assert.equal(data.skeleton.bones[0].position.x, 0);
    }
    const valid = clip('noop', empty, '<baseinfo baseanimationname="reference"/>') + clip('reference', keyed);
    assert.deepEqual((await loader.parseAsync(source(valid))).animations[0].tracks, []); assert.deepEqual(loader.diagnostics, []);
  }
});

test('linked zero-keyframe skeleton clips retain duration, no-op identity and blend participation', async t => {
  const empty = duration => skeletonXML(`<animations><animation name="noop" length="${duration}"><tracks><track bone="root"><keyframes/></track></tracks></animation></animations>`);
  transport(t, { 'empty0.skeleton.xml': empty(0), 'empty1.skeleton.xml': empty(1) });
  const keyed = '<animations><animation name="move" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>';
  for (const duration of [0, 1]) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const data = await loader.parseAsync(skeletonXML(`${keyed}<animationlinks><animationlink skeletonName="empty${duration}.skeleton" scale="2"/></animationlinks>`));
    const noop = data.animations.find(clip => clip.name === 'noop');
    assert.equal(noop.duration, duration); assert.deepEqual(noop.tracks, []); assert.deepEqual(noop.ogreUnscaledTracks, []);
    assert.deepEqual(noop.clone().tracks, []);
    const apply = skeletonBlender(data);
    apply([{ name: 'move', time: 0, weight: 1 }, { name: 'noop', time: 0, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, 1);
    apply([{ name: 'noop', time: 0.5, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, 0);
    apply([{ name: 'move', time: 0, weight: 1 }]); assert.equal(data.skeleton.bones[0].position.x, 2);
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('public skeleton repeated transforms preserve first blocks, baseinfo and errors before corrected retry', async () => {
  const bones = '<bone name="root"><position x="1"/><position x="9"/><rotation angle="0"><axis z="1"/></rotation><rotation angle="1"><axis z="1"/></rotation><scale x="2" y="2" z="2"/><scale factor="9"/></bone>';
  const keys = '<keyframe time="0"><translate x="1"/><translate x="7"/><rotate angle="0"><axis z="1"/></rotate><rotate angle="1"><axis z="1"/></rotate><scale factor="1"/><scale factor="9"/></keyframe><keyframe time="1"><translate x="3"/><translate x="9"/><scale factor="2"/><scale factor="5"/></keyframe>';
  const source = skeletonXML(`<animations><animation name="first" length="1"><baseinfo/><tracks><track bone="root"><keyframes>${keys}</keyframes></track></tracks></animation></animations>`, bones);
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const malformed of [source.replace('x="9"', 'x="bad"'), source.replace('factor="9"', 'factor="bad"'), source.replace('angle="1"', 'angle="bad"'), source.replace('x="7"', 'x="bad"')]) {
      assert.throws(() => loader.parse(malformed), { code: 'E_FORMAT' }); await assert.rejects(loader.parseAsync(malformed), { code: 'E_FORMAT' });
    }
    for (const data of [loader.parse(source).skeleton, await loader.parseAsync(source)]) {
      assert.deepEqual(data.skeleton.bones[0].position.toArray(), [1, 0, 0]); assert.deepEqual(data.skeleton.bones[0].scale.toArray(), [2, 2, 2]);
      assert.deepEqual(Array.from(data.animations[0].tracks[0].values), [1, 0, 0, 3, 0, 0]);
      assert.deepEqual(Array.from(data.animations[0].tracks[2].values), [2, 2, 2, 4, 4, 4]);
      const root = new THREE.Group(); root.add(...data.roots); const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(data.animations[0]); action.play(); action.paused = true;
      for (const [time, x, scale] of [[0, 1, 2], [0.5, 2, 3], [1, 3, 4], [0.5, 2, 3]]) { action.time = time; mixer.update(0); assert.equal(data.skeleton.bones[0].position.x, x); assert.equal(data.skeleton.bones[0].scale.x, scale); }
    }
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('public skeleton duplicate identities reject in all modes and recover without aliasing native clips', async () => {
  const track = '<track bone="root"><keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes></track>';
  const clip = (name, tracks) => `<animation name="${name}" length="1"><tracks>${tracks}</tracks></animation>`;
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const body of [clip('same', track).repeat(2), clip('same', track.repeat(2))]) {
      const source = skeletonXML(`<animations>${body}</animations>`);
      assert.throws(() => loader.parse(source), { code: 'E_FORMAT' }); await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' });
    }
    const source = skeletonXML(`<animations>${clip('first', track)}${clip('second', track.replace('x="2"', 'x="4"'))}</animations>`);
    for (const data of [loader.parse(source).skeleton, await loader.parseAsync(source)]) {
      assert.equal(data.animations.length, 2); assert.equal(data.animations[0].tracks.length, 3);
      assert.deepEqual(data.animations.map(c => c.tracks[0].values[0]), [2, 4]);
      const root = new THREE.Group(); root.add(...data.roots); const mixer = new THREE.AnimationMixer(root);
      for (const [i, x] of [[0, 2], [1, 4], [0, 2]]) { mixer.stopAllAction(); mixer.clipAction(data.animations[i]).play(); mixer.update(0); assert.equal(data.skeleton.bones[0].position.x, x); }
      data.animations[0].tracks[0].values[0] = 9; assert.equal(data.animations[1].tracks[0].values[0], 4);
    }
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('public mesh and skeleton baseinfo default omitted time to zero and omitted or empty names to self', async () => {
  const pose = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const clip = (kind, name, info, reference = false) => {
    const keys = kind === 'mesh' ? `<keyframes><keyframe time="0"><poseref poseindex="0" influence="${reference ? 0.25 : 0.5}"/></keyframe><keyframe time="1"><poseref poseindex="0" influence="${reference ? 0.75 : 1.5}"/></keyframe></keyframes>` : `<keyframes><keyframe time="0"><translate x="${reference ? 4 : 2}"/><scale factor="2"/></keyframe><keyframe time="1"><translate x="${reference ? 8 : 6}"/><scale factor="4"/></keyframe></keyframes>`;
    return `<animation name="${name}" length="1">${info}<tracks><track ${kind === 'mesh' ? 'target="submesh" type="pose"' : 'bone="root"'}>${keys}</track></tracks></animation>`;
  };
  for (const strict of [false, true]) for (const kind of ['mesh', 'skeleton']) for (const reverse of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = info => {
      const current = clip(kind, 'current', info), reference = clip(kind, 'reference', '', true);
      const animations = `<animations>${reverse ? reference + current : current + reference}</animations>`;
      return kind === 'mesh' ? meshXML(pose + animations) : skeletonXML(animations);
    };
    for (const info of ['<baseinfo/>', '<baseinfo baseanimationname=""/>', '<baseinfo basekeyframetime="0"/>', '<baseinfo baseanimationname="" basekeyframetime="-0"/>', '<baseinfo baseanimationname="reference"/>', '<baseinfo baseanimationname="reference" basekeyframetime="0"/>']) {
      const external = info.includes('"reference"');
      for (const root of [loader.parse(source(info))[kind], await loader.parseAsync(source(info))]) {
        const current = root.animations.find(c => c.name === 'current'), reference = root.animations.find(c => c.name === 'reference');
        assert.deepEqual(Array.from(current.tracks[0].values), kind === 'mesh' ? (external ? [0.25, 1.25] : [0, 1]) : (external ? [-2, 0, 0, 2, 0, 0] : [0, 0, 0, 4, 0, 0]));
        assert.deepEqual(Array.from(reference.tracks[0].values), kind === 'mesh' ? [0.25, 0.75] : [4, 0, 0, 8, 0, 0]);
        if (kind === 'skeleton') assert.deepEqual(Array.from(current.tracks[2].values), [1, 1, 1, 2, 2, 2]);
        const target = kind === 'mesh' ? root : new THREE.Group();
        if (kind === 'skeleton') target.add(...root.roots);
        const mixer = new THREE.AnimationMixer(target), action = mixer.clipAction(current); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
        if (kind === 'mesh') assert.equal(root.children[0].morphTargetInfluences[0], external ? 0.75 : 0.5);
        else { assert.equal(root.skeleton.bones[0].position.x, external ? 0 : 2); assert.equal(root.skeleton.bones[0].scale.x, 1.5); }
      }
    }
    for (const [info, code] of [['<baseinfo baseanimationname="missing"/>', 'E_RANGE'], ['<baseinfo basekeyframetime=""/>', 'E_FORMAT'], ['<baseinfo basekeyframetime="bad"/>', 'E_FORMAT'], ['<baseinfo basekeyframetime="1e100"/>', 'E_RANGE']]) {
      assert.throws(() => loader.parse(source(info)), { code }); await assert.rejects(loader.parseAsync(source(info)), { code });
    }
    assert.equal((await loader.parseAsync(source('<baseinfo/>'))).animations.length, 2);
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('public repeated pose references reject malformed and overflowing entries and recover with independent native tracks', async () => {
  const pose = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const source = row => meshXML(`${pose}<animations><animation name="pose" length="1"><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0">${row.map(value => `<poseref poseindex="0" influence="${value}"/>`).join('')}</keyframe><keyframe time="1"><poseref poseindex="0" influence="1"/></keyframe></keyframes></track></tracks></animation></animations>`);
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const [row, code] of [[['bad', 1], 'E_FORMAT'], [[1, 'bad'], 'E_FORMAT'], [['1e100', 1], 'E_RANGE'], [[3e38, 3e38], 'E_RANGE'], [[3e38, 3e38, -3e38], 'E_RANGE']]) {
      assert.throws(() => loader.parse(source(row)), { code });
      await assert.rejects(loader.parseAsync(source(row)), { code });
    }
    const roots = [loader.parse(source([0.25, 0.5])).mesh, await loader.parseAsync(source([0.25, 0.5]))];
    for (const root of roots) {
      const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(root.animations[0]); action.play(); action.paused = true;
      for (const [time, influence] of [[0, 0.75], [0.5, 1.375], [1, 1], [0.5, 1.375]]) {
        action.time = time; mixer.update(0); assert.equal(root.children[0].morphTargetInfluences[0], influence);
      }
    }
    roots[0].animations[0].tracks[0].subtractBase(0.25);
    assert.equal(roots[1].animations[0].tracks[0].createInterpolant().evaluate(0.5)[0], 1.375);
    assert.deepEqual(loader.diagnostics, []);
  }
});

test('public mesh and skeleton baseinfo reject Float32 overflow then recover using wrapped reference time', async () => {
  const pose = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const poseKeys = '<keyframes><keyframe time="0"><poseref poseindex="0" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="0"/></keyframe></keyframes>';
  const skeletonKeys = '<keyframes><keyframe time="0"/><keyframe time="1"><translate x="2"/></keyframe></keyframes>';
  for (const strict of [false, true]) for (const kind of ['mesh', 'skeleton']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = time => {
      const clip = `<animations><animation name="wrapped" length="1"><baseinfo basekeyframetime="${time}"/><tracks>${kind === 'mesh' ? `<track target="submesh" type="pose">${poseKeys}</track>` : `<track bone="root">${skeletonKeys}</track>`}</tracks></animation></animations>`;
      return kind === 'mesh' ? meshXML(pose + clip) : skeletonXML(clip);
    };
    assert.throws(() => loader.parse(source('1e100')), { code: 'E_RANGE' }); await assert.rejects(loader.parseAsync(source('1e100')), { code: 'E_RANGE' });
    for (const value of [loader.parse(source('2.5'))[kind], await loader.parseAsync(source('2.5'))]) {
      assert.deepEqual(Array.from(value.animations[0].tracks[0].values), kind === 'mesh' ? [-0.5, 0.5] : [-1, 0, 0, 1, 0, 0]);
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('public pose parsing rejects inconsistent normal declarations and recovers with valid normal data', async () => {
  const normal = '<poseoffset index="0" x="0" y="0" z="0" nx="0" ny="1" nz="0"/>';
  const position = '<poseoffset index="1" x="0" y="0" z="1"/>';
  const source = offsets => meshXML(`<poses><pose target="submesh">${offsets}</pose></poses><animations><animation name="pose" length="1"><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="0"/></keyframe></keyframes></track></tracks></animation></animations>`);
  for (const strict of [false, true]) for (const reverse of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const malformed = source(reverse ? position + normal : normal + position);
    const expected = { code: 'E_FORMAT', message: '[E_FORMAT] Inconsistent pose normal declarations' };
    assert.throws(() => loader.parse(malformed), expected); await assert.rejects(loader.parseAsync(malformed), expected);
    for (const root of [loader.parse(source(normal)).mesh, await loader.parseAsync(source(normal))]) {
      assert.deepEqual(Array.from(root.children[0].geometry.morphAttributes.normal[0].array), [0, 1, -1, 0, 0, 0, 0, 0, 0]);
      assert.deepEqual(loader.diagnostics, []);
    }
  }
});

test('public loader accepts zero-keyframe vertex clips and rejects unsampleable pose bases before retry', async () => {
  const track = '<track target="submesh" type="pose"><keyframes/></track>';
  const animation = (name, body, info = '') => `<animation name="${name}" length="1">${info}<tracks>${body}</tracks></animation>`;
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const current = animation('current', track, '<baseinfo baseanimationname="reference" basekeyframetime="0"/>');
    const unsampleable = meshXML(`<animations>${current}${animation('reference', track)}</animations>`);
    const expected = { code: 'E_FORMAT', message: '[E_FORMAT] Pose base target has no keyframes' };
    assert.throws(() => loader.parse(unsampleable), expected); await assert.rejects(loader.parseAsync(unsampleable), expected);
    const corrected = meshXML(`<animations>${current}${animation('reference', track.replace('<keyframes/>', '<keyframes><keyframe time="0"/></keyframes>'))}</animations>`);
    for (const object of [loader.parse(corrected).mesh, await loader.parseAsync(corrected)]) {
      assert.equal(object.animations[0].tracks.length, 0); assert.deepEqual(loader.diagnostics, []);
      const mixer = new THREE.AnimationMixer(object); mixer.clipAction(object.animations[0]).play(); mixer.update(0.5);
      const v = new THREE.Vector3(); object.children[0].getVertexPosition(0, v); assert.deepEqual(v.toArray(), [0, 0, 0]);
    }
    const plain = meshXML(`<animations>${animation('noop', track.replace('type="pose"', 'type="morph"'))}</animations>`);
    assert.equal(loader.parse(plain).mesh.animations[0].tracks.length, 0);
    assert.equal((await loader.parseAsync(plain)).animations[0].tracks.length, 0);
  }
});

test('public mesh loader rejects missing pose base targets and recovers with an empty matching reference', async () => {
  const poses = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const track = (index, refs) => `<track target="submesh" index="${index}" type="pose"><keyframes><keyframe time="0"/><keyframe time="1">${refs}</keyframe></keyframes></track>`;
  for (const strict of [false, true]) for (const empty of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const current = `<animation name="current" length="1"><baseinfo baseanimationname="reference" basekeyframetime="0.5"/><tracks>${track(0, empty ? '' : '<poseref poseindex="0"/>')}</tracks></animation>`;
    const source = index => meshXML(`${poses}<animations>${current}<animation name="reference" length="1"><tracks>${track(index, '')}</tracks></animation></animations>`, submesh() + submesh());
    const expected = { code: 'E_RANGE', message: '[E_RANGE] Missing pose base target' };
    assert.throws(() => loader.parse(source(1)), expected);
    await assert.rejects(loader.parseAsync(source(1)), expected);
    for (const object of [loader.parse(source(0)).mesh, await loader.parseAsync(source(0))]) {
      const clip = object.animations.find(c => c.name === 'current'); assert.equal(clip.tracks.length, empty ? 0 : 1);
      const mixer = new THREE.AnimationMixer(object); mixer.clipAction(clip).play(); mixer.update(0.5);
      const v = new THREE.Vector3(); object.children[0].getVertexPosition(0, v); assert.equal(v.z, empty ? 0 : 1);
      object.children[1].getVertexPosition(0, v); assert.equal(v.z, 0);
    }
  }
});

test('public mesh loader validates generated LOD face-list fields in strict and permissive modes', async () => {
  const list = '<lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="2" v3="1"/></lodfacelist>';
  const source = body => meshXML(`<levelofdetail><lodgenerated value="10">${body}</lodgenerated></levelofdetail>`);
  const accepted = new OgreMaxLoader(); accepted.strict = true;
  const valid = await accepted.parseAsync(source(list));
  assert.deepEqual(Array.from(valid.levels[1].object.children[0].geometry.index.array), [0, 2, 1]);
  for (const [markup, path] of [
    [list.replace('numfaces=', 'numfcaes='), 'lodfacelist/@numfcaes'],
    [list.replace('v3="1"', 'v3="1" v4="2"'), 'face/@v4'],
    [list.replace('</lodfacelist>', '<fcae/></lodfacelist>'), 'lodfacelist/fcae']
  ]) {
    const warning = new OgreMaxLoader();
    const result = await warning.parseAsync(source(markup));
    assert.deepEqual(Array.from(result.levels[1].object.children[0].geometry.index.array), [0, 2, 1]);
    assert.ok(warning.diagnostics.some(item => item.path === path), path);
    const strict = new OgreMaxLoader(); strict.strict = true;
    await assert.rejects(strict.parseAsync(source(markup)), { code: 'E_UNSUPPORTED' });
  }
});

test('linked skeleton blending preserves outer-link scale and local animation priority', async t => {
  const animation = '<animations><animation name="move" length="1" rotationInterpolationMode="spherical"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="2"/><scale x="3"/><rotate angle="1"><axis z="1"/></rotate></keyframe></keyframes></track></tracks></animation></animations>';
  const link = scale => `<animationlinks><animationlink skeletonName="source.skeleton" scale="${scale}"/></animationlinks>`;
  transport(t, {
    'source.skeleton.xml': skeletonXML(animation),
    'middle.skeleton.xml': skeletonXML(link(0))
  });
  const loader = new OgreMaxLoader();
  for (const scale of [0, 1, 2, -1]) {
    const data = await loader.parseAsync(skeletonXML(link(scale)), 'root.skeleton.xml');
    assert.equal(data.animations[0].tracks[2].values[0], 1 + 2 * scale);
    skeletonBlender(data)([{ name: 'move', time: 0, weight: 0.5 }]);
    const root = data.skeleton.bones[0];
    assert.equal(root.position.x, scale);
    assert.equal(root.scale.x, scale === 1 ? 2 : 1 + 2 * scale);
    assert.ok(Math.abs(root.quaternion.angleTo(new THREE.Quaternion()) - 0.5) < 1e-6);
  }
  const nested = await loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="middle.skeleton" scale="3"/></animationlinks>'), 'root.skeleton.xml');
  skeletonBlender(nested)([{ name: 'move', time: 0, weight: 0.5 }]);
  assert.equal(nested.skeleton.bones[0].position.x, 3);
  assert.equal(nested.skeleton.bones[0].scale.x, 7);
  const local = await loader.parseAsync(skeletonXML(animation + link(3)), 'root.skeleton.xml');
  assert.equal(local.animations.length, 1);
  assert.equal(local.animations[0].tracks[0].values[0], 2);
  await assert.rejects(loader.parseAsync(skeletonXML(link(1e39)), 'root.skeleton.xml'), /transform overflow/);
});

test('linked tracks target sparse bone handles rather than names or array order', async t => {
  const animation = '<animations><animation name="move" length="1"><tracks><track bone="source"><keyframes><keyframe time="0"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>';
  transport(t, { 'source.skeleton.xml': skeletonXML(animation, bone(42, 'source')) });
  const data = await new OgreMaxLoader().parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="source.skeleton"/></animationlinks>', bone(42, 'renamed') + bone(3, 'source')), 'root.skeleton.xml');
  skeletonBlender(data)([{ name: 'move', time: 0, weight: 1 }]);
  assert.equal(data.skeleton.bones.find(b => b.userData.index === 42).position.x, 2);
  assert.equal(data.skeleton.bones.find(b => b.userData.index === 3).position.x, 0);
});

test('LOD rejects ambiguous thresholds and duplicate submesh replacements', async () => {
  const loader = new OgreMaxLoader();
  for (const values of [[-1], [0], [10, 10], [20, 10]]) {
    const levels = values.map(value => `<lodgenerated value="${value}"/>`).join('');
    await assert.rejects(loader.parseAsync(meshXML(`<levelofdetail>${levels}</levelofdetail>`)), { code: 'E_RANGE' });
  }
  const list = '<lodfacelist submeshindex="0" numfaces="0"/>';
  await assert.rejects(loader.parseAsync(meshXML(`<levelofdetail><lodgenerated value="10">${list}${list}</lodgenerated></levelofdetail>`)), /Duplicate LOD submesh/);
});

test('legacy squared LOD values and advisory manual marker follow the OGRE XML reader', async t => {
  transport(t, { 'manual.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  const levels = '<lodgenerated fromdepthsquared="100"/><lodmanual fromdepthsquared="400" meshname="manual.mesh"/>';
  const source = manual => meshXML(`<levelofdetail manual="${manual}" numlevels="3">${levels}</levelofdetail>`);
  for (const marker of ['true', 'false']) {
    const lod = await loader.parseAsync(source(marker), 'historical.mesh.xml');
    assert.deepEqual(lod.levels.map(level => level.distance), [0, 10, 20]);
    assert.equal(lod.levels[2].object.isGroup, true);
  }
  const preferred = await loader.parseAsync(meshXML('<levelofdetail><lodgenerated value="7" fromdepthsquared="10000"/></levelofdetail>'));
  assert.equal(preferred.levels[1].distance, 7);
  for (const invalid of ['-1', 'not-a-number']) {
    await assert.rejects(loader.parseAsync(meshXML(`<levelofdetail><lodgenerated fromdepthsquared="${invalid}"/></levelofdetail>`)), invalid);
  }
  await assert.rejects(loader.parseAsync(meshXML('<levelofdetail><lodgenerated/></levelofdetail>')));
  await assert.rejects(loader.parseAsync(source('yes'), 'historical.mesh.xml'));
});

test('synchronous parse rejects root mistakes before targets and rolls back targets on late graph binding failure', t => {
  let disposed = 0;
  const original = THREE.RenderTarget.prototype.dispose;
  t.mock.method(THREE.RenderTarget.prototype, 'dispose', function() { disposed++; original.call(this); });
  const loader = new OgreMaxLoader();
  assert.throws(() => loader.parse('<scene upAxis="invalid"><renderTextures><renderTexture name="rollback" width="16" height="16"/></renderTextures></scene>'));
  assert.equal(disposed, 0);
  assert.throws(() => loader.parse('<scene><renderTextures><renderTexture name="rollback" width="16" height="16"/></renderTextures><nodes><node><trackTarget nodeName="missing"/></node></nodes></scene>'), { code: 'E_RANGE' });
  assert.equal(disposed, 1);
  assert.ok(loader.parse('<scene/>').scene.isScene);
  assert.equal(disposed, 1);
});

test('partial mesh failures dispose every allocated geometry and material once', async t => {
  const geometries = new Set(), materials = new Set();
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', function() { assert.ok(!geometries.has(this)); geometries.add(this); });
  t.mock.method(THREE.Material.prototype, 'dispose', function() { assert.ok(!materials.has(this)); materials.add(this); });
  const loader = new OgreMaxLoader();
  const invalid = meshXML('', submesh() + '<submesh usesharedvertices="false"><geometry vertexcount="1"><vertexbuffer positions="true"><vertex/></vertexbuffer></geometry></submesh>');
  assert.throws(() => loader.parse(invalid));
  assert.equal(geometries.size, 2); assert.equal(materials.size, 1);
  await assert.rejects(loader.parseAsync(invalid));
  assert.equal(geometries.size, 4); assert.equal(materials.size, 2);
});

test('partial plane failures dispose owned resources but preserve caller materials', t => {
  let geometries = 0, materials = 0;
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', () => { geometries++; });
  t.mock.method(THREE.Material.prototype, 'dispose', () => { materials++; });
  const loader = new OgreMaxLoader();
  const source = plane => `<scene><nodes><node>${plane}</node></nodes></scene>`;
  assert.throws(() => loader.parse(source('<plane material="missing"><normal z="1"/></plane>')));
  assert.equal(geometries, 1); assert.equal(materials, 0);
  assert.throws(() => loader.parse(source('<plane visible="typo"><normal z="1"/></plane>')));
  assert.equal(geometries, 1); assert.equal(materials, 0);
  loader.materials.set('borrowed', new THREE.MeshBasicMaterial());
  assert.throws(() => loader.parse(source('<plane material="borrowed" visible="typo"><normal z="1"/></plane>')));
  assert.equal(geometries, 1); assert.equal(materials, 0);
  assert.throws(() => loader.parse(source('<plane><normal z="1"/><upVector z="1"/></plane>')));
  assert.equal(geometries, 1); assert.equal(materials, 0); // XML errors now reject before allocation.
});

test('public parse contract, native static mesh, no global cache mutation', async () => {
  const loader = new OgreMaxLoader();
  assert.equal(loader.texturePath, ''); loader.texturePath = '/textures/'; assert.equal(loader.texturePath, '/textures/');
  assert.throws(() => { loader.texturePath = 4; });
  const value = loader.parse(meshXML()).mesh; assert.ok(value.isGroup); assert.equal(value.children[0].isSkinnedMesh, undefined);
  assert.ok(loader.parse('<scene/>').scene.isScene); assert.ok(loader.parse(skeletonXML()).skeleton.skeleton instanceof THREE.Skeleton);
  assert.throws(() => loader.parse('<bad/>'), { code: 'E_XML' });
  assert.ok((await loader.parseAsync(meshXML())).isGroup);
  await assert.rejects(loader.parseAsync('<bad/>'), { code: 'E_XML' });
  assert.equal(THREE.Cache.enabled, false);
});

test('scene lighting activates after assembly in sync, async and URL loading with converted units', async t => {
  const material = new THREE.MeshPhongMaterial();
  const loader = new OgreMaxLoader(); loader.materials.set('lit', material);
  loader.convertCoordinates = true;
  const direct = '<scene unitsPerMeter="100"><light type="point"><position z="200"/><lightAttenuation range="300" constant="1" linear="2"/></light><nodes><node><plane material="lit"><normal z="1"/></plane></node></nodes></scene>';
  const scene = loader.parse(direct).scene;
  const point = scene.getObjectByProperty('isPointLight', true);
  const plane = scene.getObjectByProperty('isMesh', true);
  assert.equal(point.decay, -1); assert.equal(point.distance, 3);
  assert.notEqual(plane.material, material); assert.equal(material.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
  const shader = { fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  plane.material.onBeforeCompile(shader, {});
  assert.deepEqual(shader.uniforms.ogreAttenuation.value[0].toArray(), [1, 200, 0, 0]);
  const restore = applyOgreAttenuation(scene, 100);
  assert.equal(scene.userData.restoreOgreLighting, restore);
  assert.equal(point.decay, -1);
  assert.throws(() => applyOgreAttenuation(scene, 1), { code: 'E_RUNTIME' });
  restore(); restore();
  assert.equal(point.decay, 2); assert.equal(plane.material, material);
  assert.equal(applyOgreAttenuation(scene, 100), scene.userData.restoreOgreLighting);
  scene.userData.restoreOgreLighting();

  transport(t, { 'level.scene': direct });
  for (const assembled of [await loader.parseAsync(direct, 'memory.scene'), await loader.load('level.scene')]) {
    assert.equal(assembled.getObjectByProperty('isPointLight', true).decay, -1);
    assert.equal(assembled.getObjectByProperty('isPointLight', true).distance, 3);
    assert.notEqual(assembled.getObjectByProperty('isMesh', true).material, material);
    assembled.userData.restoreOgreLighting();
    assert.equal(assembled.getObjectByProperty('isMesh', true).material, material);
  }
  loader.lightingMode = 'three';
  const native = loader.parse(direct).scene;
  assert.equal(native.getObjectByProperty('isPointLight', true).decay, 2);
  assert.equal(native.getObjectByProperty('isMesh', true).material, material);
  assert.equal(native.userData.restoreOgreLighting, undefined);
  loader.lightingMode = 'typo';
  assert.throws(() => loader.parse('<scene/>'), { code: 'E_FORMAT' });
  loader.lightingMode = 'ogre';
  const directional = loader.parse('<scene><light type="directional"><colourSpecular r="1" g="0" b="0"/></light><nodes><node><plane material="lit"><normal z="1"/></plane></node></nodes></scene>').scene;
  assert.notEqual(directional.getObjectByProperty('isMesh', true).material, material);
  directional.userData.restoreOgreLighting();
});

test('automatic lighting failure rolls back geometry and never reports URL-load success', async t => {
  const scene = '<scene><light><lightAttenuation constant="0" linear="0" quadric="0"/></light><nodes><node><plane><normal z="1"/></plane></node></nodes></scene>';
  let disposed = 0, successes = 0, errors = 0;
  t.mock.method(THREE.BufferGeometry.prototype, 'dispose', function() { disposed++; });
  const loader = new OgreMaxLoader();
  assert.throws(() => loader.parse(scene), { code: 'E_FORMAT' });
  await assert.rejects(loader.parseAsync(scene), { code: 'E_FORMAT' });
  transport(t, { 'bad.scene': scene });
  await assert.rejects(loader.load('bad.scene', () => successes++, undefined, () => errors++), { code: 'E_FORMAT' });
  assert.equal(disposed, 3); assert.equal(successes, 0); assert.equal(errors, 1);
  assert.ok(loader.parse('<scene/>').scene.isScene);
});

test('loads paths, headers and credentials; callback exceptions do not change success', async t => {
  const requests = transport(t, { '/assets/a.mesh.xml': meshXML(), '/assets/b.scene': '<scene/>' });
  const loader = new OgreMaxLoader().setPath('/assets/').setWithCredentials(true).setRequestHeader({ Authorization: 'test' });
  let bytes = 0;
  const result = await loader.load('a.mesh.xml', () => { throw Error('observer'); }, loaded => { bytes = loaded; });
  assert.ok(result.isGroup); assert.ok(bytes > 0); assert.equal(loader.diagnostics[0].code, 'E_CALLBACK');
  assert.equal(requests[0].credentials, true); assert.equal(requests[0].headers.Authorization, 'test');
  assert.equal(loader.path, '/assets/');
  const pair = await Promise.all([loader.load('a.mesh.xml'), loader.load('b.scene')]); assert.ok(pair[0].isGroup); assert.ok(pair[1].isScene);
});

test('failed dependencies reject once, never call success, and allow reuse', async t => {
  transport(t, { 'bad.scene': '<scene><nodes><node><entity meshFile="missing.mesh"/></node></nodes></scene>', 'ok.scene': '<scene/>' });
  const loader = new OgreMaxLoader(); let successes = 0, errors = 0;
  await assert.rejects(loader.load('bad.scene', () => successes++, undefined, () => errors++), { code: 'E_IO' });
  assert.equal(successes, 0); assert.equal(errors, 1);
  assert.ok((await loader.load('ok.scene')).isScene);
});

test('per-entity overrides, nested groups, no diffuse texture requirement', async t => {
  const node = (name, color) => `<node name="${name}"><node><entity name="entity-${name}" meshFile="test.mesh"><subentities><subentity index="0" materialName="${color}"/></subentities></entity><entity meshFile="test.mesh" material="green"/></node></node>`;
  const manual = (name, level1, level2) => `<entity name="${name}" meshFile="detailed.mesh" material="green"><manualLods><manualLod index="1"><subentities><subentity materialName="${level2}"/></subentities></manualLod><manualLod index="0"><subentities><subentity materialName="${level1}"/></subentities><subentities><subentity materialName="ignored"/></subentities></manualLod></manualLods></entity>`;
  const sceneXML = `<scene><nodes>${node('a', 'red')}${node('b', 'blue')}<node>${manual('manual-a', 'red', '')}${manual('manual-b', 'blue', 'green')}</node></nodes></scene>`;
  const separateLOD = '<levelofdetail manual="true" numlevels="3"><lodmanual value="10" meshname="alternate.mesh"/><lodmanual value="20" meshname="alternate.mesh"/></levelofdetail>';
  const requests = transport(t, { 'test.scene': sceneXML, 'test.mesh.xml': meshXML('', submesh() + submesh()),
    'detailed.mesh.xml': meshXML(separateLOD), 'alternate.mesh.xml': meshXML('', submesh('', 'material="original"')) });
  const loader = new OgreMaxLoader();
  loader.strict = true;
  for (const color of ['red', 'blue', 'green', 'white']) loader.materials.set(color, new THREE.MeshPhongMaterial({ color }));
  loader.materials.set('original', loader.materials.get('white'));
  const scene = await loader.load('test.scene');
  for (const [name, color] of [['a', 'red'], ['b', 'blue']]) assert.equal(scene.getObjectByName(`entity-${name}`).children[0].children[0].material, loader.materials.get(color));
  const levelMaterials = name => scene.getObjectByName(name).children[0].levels.map(level => level.object.children[0].material);
  assert.deepEqual(levelMaterials('manual-a'), ['green', 'red', 'original'].map(name => loader.materials.get(name)));
  assert.deepEqual(levelMaterials('manual-b'), ['green', 'blue', 'green'].map(name => loader.materials.get(name)));
  assert.equal(requests.filter(r => r.url.endsWith('test.mesh.xml')).length, 1);
  assert.equal(requests.filter(r => r.url.endsWith('alternate.mesh.xml')).length, 1);
  const before = requests.length;
  await assert.rejects(loader.parseAsync(sceneXML.replace('index="1"', 'index="2"'), 'invalid.scene'), { code: 'E_RANGE' });
  assert.equal(requests.length, before);
});

test('OgreMax subentity index defaults to zero and repeated slots use XML order', async t => {
  transport(t, { 'slots.mesh.xml': meshXML('', submesh() + submesh()) });
  const loader = new OgreMaxLoader();
  for (const name of ['red', 'blue', 'green']) loader.materials.set(name, new THREE.MeshBasicMaterial({ color: name }));
  const make = entries => `<scene><nodes><node><entity name="subject" meshFile="slots.mesh"><subentities>${entries}</subentities></entity></node></nodes></scene>`;
  const scene = await loader.parseAsync(make('<subentity materialName="red"/><subentity index="1" materialName="green"/><subentity index="0" materialName="blue"/>'), 'slots.scene');
  const renderables = [];
  scene.getObjectByName('subject').traverse(object => { if (object.userData.materialSlot !== undefined) renderables.push(object); });
  assert.equal(renderables.length, 2);
  assert.equal(renderables.find(object => object.userData.materialSlot === 0).material, loader.materials.get('blue'));
  assert.equal(renderables.find(object => object.userData.materialSlot === 1).material, loader.materials.get('green'));
  const single = await loader.parseAsync(make('<subentity materialName="red"/>'), 'slots.scene');
  const first = [];
  single.getObjectByName('subject').traverse(object => { if (object.userData.materialSlot === 0) first.push(object); });
  assert.equal(first[0].material, loader.materials.get('red'));
  for (const bad of ['index="-1"', 'index="1.5"', 'index="99"']) {
    await assert.rejects(loader.parseAsync(make(`<subentity ${bad} materialName="red"/>`), 'slots.scene'));
  }
  for (const entry of ['<subentity/>', '<subentity materialName=""/>']) {
    const defaulted = await loader.parseAsync(make(entry).replace('meshFile="slots.mesh"', 'meshFile="slots.mesh" material="red"'), 'slots.scene');
    assert.equal(defaulted.getObjectByName('subject').children[0].children[0].material.type, 'MeshPhongMaterial');
  }
  for (const [markup, path] of [
    ['<subentity indx="1" materialName="red"/>', 'subentity/@indx'],
    ['<subentity index="0" materialName="red"><oops/></subentity>', 'subentity/oops'],
    ['<subentitiy index="0" materialName="red"/>', 'subentities/subentitiy'],
    ['<subentity index="0" materialName="red" extra="1"/>', 'subentity/@extra']
  ]) {
    const warning = new OgreMaxLoader(); warning.materials.set('red', loader.materials.get('red'));
    await warning.parseAsync(make(markup), 'slots.scene');
    assert.ok(warning.diagnostics.some(diagnostic => diagnostic.path === path), path);
    const strict = new OgreMaxLoader(); strict.strict = true; strict.materials.set('red', loader.materials.get('red'));
    await assert.rejects(strict.parseAsync(make(markup), 'slots.scene'), { code: 'E_UNSUPPORTED' });
  }
});

test('repeated subentity blocks resize the OGRE override vector and reject malformed indices', async t => {
  transport(t, { 'slots.mesh.xml': meshXML('', submesh() + submesh()) });
  const loader = new OgreMaxLoader();
  for (const name of ['red', 'blue', 'green']) loader.materials.set(name, new THREE.MeshBasicMaterial({ color: name }));
  const parse = blocks => loader.parseAsync(`<scene><nodes><node><entity name="subject" meshFile="slots.mesh">${blocks}</entity></node></nodes></scene>`, 'slots.scene');
  const materials = root => {
    const slots = [];
    root.getObjectByName('subject').traverse(object => { if (object.userData.materialSlot !== undefined) slots[object.userData.materialSlot] = object.material; });
    return slots;
  };
  const block = entries => `<subentities>${entries}</subentities>`;
  const two = block('<subentity index="0" materialName="red"/><subentity index="1" materialName="green"/>');
  const grown = block('<subentity index="1" materialName="blue"/><subentity index="1" materialName="green"/>');
  assert.deepEqual(materials(await parse(two + grown)), [loader.materials.get('red'), loader.materials.get('green')]);
  const shrunk = materials(await parse(two + block('<subentity index="0" materialName="blue"/>')));
  assert.equal(shrunk[0], loader.materials.get('blue'));
  assert.notEqual(shrunk[1], loader.materials.get('green'));
  const cleared = materials(await parse(two + block('')));
  assert.notEqual(cleared[0], loader.materials.get('red'));
  assert.notEqual(cleared[1], loader.materials.get('green'));
  assert.equal(cleared[0].type, shrunk[1].type);
  const surplus = materials(await parse(block('<subentity index="0" materialName="red"/><subentity index="1" materialName="green"/><subentity index="2" materialName="unused"/>')));
  assert.deepEqual(surplus, [loader.materials.get('red'), loader.materials.get('green')]);
  const surplusAfterResize = materials(await parse(two + block('<subentity index="2" materialName="unused"/><subentity index="1" materialName="blue"/><subentity index="1" materialName="green"/>')));
  assert.deepEqual(surplusAfterResize, [loader.materials.get('red'), loader.materials.get('green')]);
  const sparse = await loader.parseAsync(`<scene><nodes><node><entity name="subject" meshFile="slots.mesh" material="red">${block('<subentity index="1" materialName="blue"/><subentity index="1" materialName="green"/>')}</entity></node></nodes></scene>`, 'slots.scene');
  assert.equal(materials(sparse)[0].type, 'MeshPhongMaterial');
  assert.equal(materials(sparse)[1], loader.materials.get('green'));
  await assert.rejects(parse(block('<subentity index="1" materialName="red"/>')), { code: 'E_RANGE' });
  await assert.rejects(parse(two + block('<subentity index="-1" materialName="red"/>')), { code: 'E_RANGE' });
  for (const [markup, path] of [
    ['<subentities unexpected="1"/>', 'subentities/@unexpected'],
    ['<subentities><typo/></subentities>', 'subentities/typo']
  ]) {
    const warning = new OgreMaxLoader();
    await warning.parseAsync(`<scene><nodes><node><entity meshFile="slots.mesh">${markup}${block('')}</entity></node></nodes></scene>`, 'slots.scene');
    assert.ok(warning.diagnostics.some(diagnostic => diagnostic.path === path), path);
    const strict = new OgreMaxLoader(); strict.strict = true;
    await assert.rejects(strict.parseAsync(`<scene><nodes><node><entity meshFile="slots.mesh">${markup}${block('')}</entity></node></nodes></scene>`, 'slots.scene'), { code: 'E_UNSUPPORTED' });
  }
});

test('only effective subentity slots trigger companion material loading', async t => {
  const requests = transport(t, {
    'slots.mesh.xml': meshXML('', submesh()),
    'slots.material': 'material used { technique { pass { diffuse 1 0 0 } } }'
  });
  const loader = new OgreMaxLoader();
  const parse = entries => loader.parseAsync(`<scene><nodes><node><entity name="subject" meshFile="slots.mesh"><subentities>${entries}</subentities></entity></node></nodes></scene>`, 'slots.scene');
  const ignored = '<subentity index="1" materialName="unused"/><subentity index="1" materialName="alsoUnused"/>';
  await parse(ignored);
  assert.equal(requests.filter(request => request.url === 'slots.material').length, 0);
  const root = await parse('<subentity materialName="used"/>' + ignored);
  assert.equal(requests.filter(request => request.url === 'slots.material').length, 1);
  const renderable = root.getObjectByName('subject').children[0].children[0];
  assert.equal(renderable.material.name, 'used');
});

test('DTD subentity queue and priority fields affect rendered order and validate overwritten inputs', async t => {
  transport(t, { 'single.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader(); loader.strict = true;
  loader.materials.set('red', new THREE.MeshBasicMaterial({ color: 'red' }));
  const block = entry => `<subentities>${entry}</subentities>`;
  const scene = (blocks, attributes = '') => `<scene><nodes><node><entity name="subject" meshFile="single.mesh" ${attributes}>${blocks}</entity></node></nodes></scene>`;
  const first = await loader.parseAsync(scene(block('<subentity materialName="red" renderQueue="queue8" renderQueuePriority="65535"/>')), 'single.scene');
  assert.equal(first.getObjectByName('subject').children[0].children[0].renderOrder, 80 * 65536 + 65535);
  const inherited = await loader.parseAsync(scene(block('<subentity materialName="red" renderQueuePriority="7"/>'), 'renderQueue="queue7"'), 'single.scene');
  assert.equal(inherited.getObjectByName('subject').children[0].children[0].renderOrder, 70 * 65536 + 7);
  for (const invalid of ['renderQueue="bad"', 'renderQueuePriority="65536"', 'renderQueuePriority="-1"']) {
    await assert.rejects(loader.parseAsync(scene(block(`<subentity materialName="red" ${invalid}/>`)), 'single.scene'));
    await assert.rejects(loader.parseAsync(scene(block(`<subentity materialName="red" ${invalid}/>`)+block('<subentity materialName="red"/>')), 'single.scene'));
  }
  const warning = new OgreMaxLoader(); warning.materials.set('red', loader.materials.get('red'));
  await warning.parseAsync(scene(block('<subentity materialName="red" renderQueuePriorty="7"/>')), 'single.scene');
  assert.ok(warning.diagnostics.some(diagnostic => diagnostic.path === 'subentity/@renderQueuePriorty'));
  await assert.rejects(loader.parseAsync(scene(block('<subentity materialName="red" renderQueuePriorty="7"/>')), 'single.scene'), { code: 'E_UNSUPPORTED' });
});

test('the final boneAttachments block replaces earlier blocks', async t => {
  transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  const loader = new OgreMaxLoader();
  const scene = blocks => `<scene><nodes><node><entity meshFile="body.mesh">${blocks}</entity></node></nodes></scene>`;
  const old = '<boneAttachments><boneAttachment name="ignored" bone="missing"/></boneAttachments>';
  const selected = '<boneAttachments><boneAttachment name="chosen" bone="root"><position x="3"/></boneAttachment></boneAttachments>';
  const root = await loader.parseAsync(scene(old + selected), 'body.scene');
  assert.equal(root.getObjectByName('ignored'), undefined);
  assert.equal(root.getObjectByName('chosen').position.x, 3);
  assert.equal(root.getObjectByName('chosen').parent.isBone, true);
  assert.equal((await loader.parseAsync(scene(selected + '<boneAttachments/>'), 'body.scene')).getObjectByName('chosen'), undefined);
  for (const [markup, path] of [
    ['<boneAttachments wrong="1"/>', 'boneAttachments/@wrong'],
    ['<boneAttachments><typo/></boneAttachments>', 'boneAttachments/typo']
  ]) {
    const warning = new OgreMaxLoader();
    await warning.parseAsync(scene(markup + selected), 'body.scene');
    assert.ok(warning.diagnostics.some(diagnostic => diagnostic.path === path), path);
    const strict = new OgreMaxLoader(); strict.strict = true;
    await assert.rejects(strict.parseAsync(scene(markup + selected), 'body.scene'), { code: 'E_UNSUPPORTED' });
  }
});

test('textures form a completion barrier and failures propagate', async t => {
  transport(t, { 'm.material': materialXML('texture_unit { texture a.png }') });
  const loader = new DotMaterialLoader();
  let finish, fail, placeholder;
  loader.textureLoader = { setCrossOrigin() {}, load(url, done, progress, error) {
    placeholder = new THREE.Texture(); finish = done; fail = error; return placeholder;
  } };
  let completed = false;
  const pending = loader.load('m.material', () => { completed = true; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(completed, false);
  finish(placeholder);
  const [material] = await pending;
  assert.equal(material.name, 'test'); assert.equal(completed, true);
  assert.equal(material.map, placeholder);
  const failed = loader.load('m.material');
  await new Promise(resolve => setImmediate(resolve)); fail(Error('image'));
  await assert.rejects(failed, { code: 'E_IO' });
});

test('bundled PlayerMdl loads its skeleton, materials, animations and attachment', async t => {
  const resources = Object.fromEntries(await Promise.all(['PlayerMdl.scene', 'PlayerMdl.mesh.xml', 'PlayerMdl.skeleton.xml', 'PlayerMdl.material'].map(async name => [`/models/${name}`, await fixture(name)])));
  const requests = transport(t, resources);
  const loader = new OgreMaxLoader().setPath('/models/'); loader.materialProfile = 'starmade';
  loader.textureLoader = { setCrossOrigin() {}, load(url, done) { const texture = new THREE.Texture(); queueMicrotask(() => done(texture)); return texture; } };
  const result = await loader.load('PlayerMdl.scene');
  let skinned; result.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
  assert.ok(skinned.skeleton.bones.length > 1); assert.ok(result.animations.length > 0);
  assert.ok(result.getObjectByName('attachment:RootHeld'));
  assert.equal(skinned.material.shininess, 10); assert.ok(skinned.material.emissiveMap);
  const mixer = new THREE.AnimationMixer(result); const clip = THREE.AnimationClip.findByName(result.animations, 'StandESaluteA');
  assert.ok(clip); mixer.clipAction(clip).play(); mixer.update(0.5); result.updateMatrixWorld(true); skinned.skeleton.update();
  const p = new THREE.Vector3(); skinned.getVertexPosition(0, p); assert.ok(p.toArray().every(Number.isFinite));
  assert.equal(requests.length, 4);
});

test('mesh-only materials, explicit externals, multipass and generated LOD', async t => {
  transport(t, {
    'a.mesh.xml': meshXML('', submesh('', 'material="test"')),
    'a.material': materialXML('diffuse 1 0 0', 'pass { diffuse 0 1 0 }'),
    'a.scene': '<scene><externals><item type="material"><file name="a.material"/></item><item type="other"/></externals></scene>',
    './a.material': materialXML(),
    'manual.mesh.xml': meshXML()
  });
  const loader = new OgreMaxLoader();
  const result = await loader.load('a.mesh.xml'); assert.equal(result.children[0].children.length, 1);
  let externalCalls = 0;
  loader.adapters.externalItem = ({ item }) => { assert.equal(item.type, 'other'); externalCalls++; return new THREE.Group(); };
  assert.ok((await loader.load('a.scene')).isScene);
  assert.equal(externalCalls, 1);
  const lod = '<levelofdetail strategy="Distance" numlevels="3"><lodgenerated value="10"><lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="2" v3="1"/></lodfacelist></lodgenerated><lodmanual value="20" meshname="manual.mesh"/></levelofdetail>';
  const object = await loader.parseAsync(meshXML(lod), 'lod.mesh.xml'); assert.ok(object.isLOD); assert.equal(object.levels.length, 3);
  assert.deepEqual(Array.from(object.levels[1].object.children[0].geometry.index.array), [0, 2, 1]);
  for (const invalid of [lod.replace('Distance', 'PixelCount'), lod.replace('numlevels="3"', 'numlevels="4"'), lod.replace('submeshindex="0"', 'submeshindex="4"'), lod.replaceAll('lodgenerated', 'bad')]) await assert.rejects(loader.parseAsync(meshXML(invalid), 'lod.mesh.xml'));
});

test('external material items load only their final XML file reference', async t => {
  const requests = transport(t, { 'new.material': materialXML('diffuse 0 1 0') });
  const loader = new OgreMaxLoader();
  const item = '<item type="material"><file name="missing-old.material"/><file name="new.material"/></item>';
  const root = await loader.parseAsync(`<scene><externals>${item}</externals><nodes><node><plane name="surface" material="test"><normal z="1"/></plane></node></nodes></scene>`, 'main.scene');
  assert.equal(root.userData.ogreExternalItems[0].reference, 'new.material');
  assert.deepEqual(root.getObjectByName('surface').material.color.toArray(), [0, 1, 0]);
  assert.deepEqual(requests.map(request => request.url), ['new.material']);
  for (const ending of ['<file/>', '<file name=""/>']) {
    const cleared = await loader.parseAsync(`<scene><externals><item type="material"><file name="missing-old.material"/>${ending}</item></externals></scene>`, 'main.scene');
    assert.equal(cleared.userData.ogreExternalItems[0].reference, '');
  }
  const noFile = await loader.parseAsync('<scene><externals><item type="material"/></externals></scene>', 'main.scene');
  assert.equal(noFile.userData.ogreExternalItems[0].reference, '');
  assert.deepEqual(requests.map(request => request.url), ['new.material'], 'replaced or absent references never start I/O');
});

test('later externals and renderTextures blocks discover only effective material dependencies', async t => {
  const material = 'material late { technique { pass { texture_unit { texture rt } } } }';
  const requests = transport(t, { 'later.material': material, 'main.material': material });
  const target = '<renderTexture name="rt" camera="eye"><materials><material name="missing"/></materials><materials><material name="late"/></materials></renderTexture>';
  const scene = extras => `<scene>${extras}<camera name="eye"/><nodes><node><plane name="surface" material="late"><normal z="1"/></plane></node></nodes><renderTextures/>` + `<renderTextures>${target}</renderTextures></scene>`;
  const external = await new OgreMaxLoader().parseAsync(scene('<externals/><externals><item type="material"><file name="later.material"/></item></externals>'), 'main.scene');
  assert.equal(external.getObjectByName('surface').material.map, external.userData.ogreRenderTextures.get('rt').texture);
  assert.deepEqual(requests.map(request => request.url), ['later.material']);
  const companion = await new OgreMaxLoader().parseAsync('<scene><camera name="eye"/><renderTextures/><renderTextures><renderTexture name="rt" camera="eye"><materials><material name="late"/></materials></renderTexture></renderTextures></scene>', 'main.scene');
  assert.ok(companion.userData.ogreRenderTextures.has('rt'));
  assert.deepEqual(requests.map(request => request.url), ['later.material', 'main.material']);
});

test('skeleton links, dependency cycles and invalid entity targets', async t => {
  const animation = '<animations><animation name="move" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"/><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>';
  transport(t, {
    'linked.skeleton.xml': skeletonXML(animation),
    'cycle.skeleton.xml': skeletonXML('<animationlinks><animationlink skeletonName="cycle.skeleton"/></animationlinks>'),
    'a.mesh.xml': meshXML(),
    'skin.skeleton.xml': skeletonXML()
  });
  const loader = new OgreMaxLoader();
  const data = await loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="linked.skeleton" scale="2"/></animationlinks>'), 'root.skeleton.xml');
  assert.equal(data.animations[0].tracks[0].values[3], 4);
  await assert.rejects(loader.load('./cycle.skeleton.xml'));
  const renamed = await loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="linked.skeleton"/></animationlinks>', bone(0, 'other')), 'root.skeleton.xml');
  assert.equal(renamed.animations[0].tracks[0].name, `${renamed.skeleton.bones[0].uuid}.position`);
  await assert.rejects(loader.parseAsync(skeletonXML('<animationlinks><animationlink skeletonName="linked.skeleton"/></animationlinks>', bone(7, 'root')), 'root.skeleton.xml'), /bone ID 0 missing/);
  loader.materials.set('test', new THREE.MeshPhongMaterial());
  for (const content of ['<subentities><subentity index="9" materialName="test"/></subentities>', '<boneAttachments><boneAttachment bone="nope"/></boneAttachments>']) await assert.rejects(loader.parseAsync(`<scene><nodes><node><entity meshFile="a.mesh">${content}</entity></node></nodes></scene>`, 'a.scene'));
  await assert.rejects(loader.parseAsync(meshXML('', submesh(weights))));
  const lod = '<levelofdetail><lodgenerated value="10"/></levelofdetail>';
  const skinnedLOD = await loader.parseAsync(meshXML('<skeletonlink name="skin.skeleton"/>' + lod, submesh(weights)), 'a.mesh.xml');
  assert.ok(skinnedLOD.isLOD);
  const base = skinnedLOD.levels[0].object.children.find(o => o.isSkinnedMesh);
  const reduced = skinnedLOD.levels[1].object.children.find(o => o.isSkinnedMesh);
  assert.equal(base.skeleton, reduced.skeleton);
});

test('model attachments create only the final movable without stale dependency requests', async t => {
  const requests = transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const source = '<model><entity meshFile="body.mesh"><boneAttachments><boneAttachment name="hand" bone="root"><entity name="obsolete" meshFile="missing.mesh" materialFile="missing"/><particleSystem name="obsoleteParticles" file="missing.particle"/><position x="2"/><plane name="selected"><normal z="1"/></plane><scale x="3" y="3" z="3"/></boneAttachment><boneAttachment name="empty" bone="root"/></boneAttachments></entity></model>';
  const root = await loader.parseAsync(source, 'body.model');
  assert.equal(root.getObjectByName('obsolete'), undefined);
  assert.equal(root.getObjectByName('obsoleteParticles'), undefined);
  assert.equal(root.getObjectByName('selected').parent.name, 'hand');
  assert.equal(root.getObjectByName('hand').position.x, 2);
  assert.deepEqual(root.getObjectByName('hand').scale.toArray(), [3, 3, 3]);
  assert.equal(root.getObjectByName('empty').parent.isBone, true);
  assert.ok(requests.every(request => !request.url.includes('missing')), JSON.stringify(requests));
  for (const container of ['model', 'scene']) {
    const body = '<entity meshFile="body.mesh"><boneAttachments><boneAttachment name="empty" bone="root" bnoe="root"/></boneAttachments></entity>';
    const document = container === 'model' ? `<model>${body}</model>` : `<scene><nodes><node>${body}</node></nodes></scene>`;
    await assert.rejects(loader.parseAsync(document, 'body.model'), { code: 'E_UNSUPPORTED' });
    const warning = new OgreMaxLoader();
    await warning.parseAsync(document, 'body.model');
    assert.ok(warning.diagnostics.some(item => item.path === 'boneAttachment/@bnoe'));
  }
});

test('attachment structural mistakes reject strictly or warn without creating unsupported objects', async t => {
  const requests = transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  for (const container of ['scene', 'model']) {
    for (const [mistake, path] of [
      ['<node name="unsupportedNode"><entity meshFile="missing.mesh" materialFile="missing"/><plane name="unexpected"><normal z="1"/></plane></node>', 'boneAttachment/node'],
      ['<modelInstance modelName="missing.model"/>', 'boneAttachment/modelInstance'],
      ['<animations/>', 'boneAttachment/animations'],
      ['<postion x="8"/>', 'boneAttachment/postion'],
      ['<position x="2" xx="8"/>', 'position/@xx'],
      ['<scale x="2" facotr="8"/>', 'scale/@facotr'],
      ['<rotation angle="0" axisXX="8"/>', 'rotation/@axisXX'],
      ['<rotation angle="0"><axis z="1" zz="8"/></rotation>', 'axis/@zz'],
      ['<rotation><angle value="0" vlaue="1"/></rotation>', 'angle/@vlaue'],
      ['<position x="2"><unexpected/></position>', 'position/unexpected']
    ]) {
      const body = `<entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${mistake}<plane name="kept"><normal z="1"/></plane></boneAttachment></boneAttachments></entity>`;
      const document = container === 'model' ? `<model>${body}</model>` : `<scene><nodes><node>${body}</node></nodes></scene>`;
      const strict = new OgreMaxLoader(); strict.strict = true;
      const previousRequests = requests.length;
      await assert.rejects(strict.parseAsync(document, 'body.scene'), { code: 'E_UNSUPPORTED' }, path);
      assert.equal(requests.length, previousRequests, 'Structure must reject before dependency I/O');
      const warning = new OgreMaxLoader();
      const result = await warning.parseAsync(document, 'body.scene');
      assert.ok(warning.diagnostics.some(item => item.path === path), path);
      assert.equal(result.getObjectByName('unexpected'), undefined);
      assert.equal(result.getObjectByName('unsupportedNode'), undefined);
      assert.ok(result.getObjectByName('kept'));
      assert.ok(requests.every(request => !request.url.includes('missing') && request.url !== 'body.material'));
    }
  }
});

test('overwritten model movable descriptions validate before any resource I/O', async t => {
  const requests = transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  const document = earlier => `<model><entity meshFile="body.mesh"><boneAttachments><boneAttachment bone="root">${earlier}<plane name="selected"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></model>`;
  for (const [earlier, code] of [
    ['<light type="unknown"/>', 'E_FORMAT'],
    ['<camera fov="mistake"/>', 'E_FORMAT'],
    ['<particleSystem file="missing" renderingDistance="-1"/>', 'E_FORMAT'],
    ['<billboardSet type="unknown"/>', 'E_FORMAT'],
    ['<plane width="-1"><normal z="1"/></plane>', 'E_FORMAT'],
    ['<entity meshFile="missing.mesh" visible="mistake"/>', 'E_FORMAT'],
    ['<entity meshFile="missing.mesh" castShadows="mistake"/>', 'E_FORMAT'],
    ['<entity meshFile="missing.mesh" queryFlags="4294967296"/>', 'E_RANGE'],
    ['<entity meshFile="missing.mesh"><subentities><subentity index="1"/></subentities></entity>', 'E_RANGE'],
    ['<entity meshFile="missing.mesh"><boneAttachments><boneAttachment bone="missing"><camera fov="mistake"/></boneAttachment></boneAttachments></entity>', 'E_FORMAT']
  ]) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const before = requests.length;
    await assert.rejects(loader.parseAsync(document(earlier), 'body.model'), { code }, earlier);
    assert.equal(requests.length, before, 'Invalid overwritten description must fail without resource I/O');
  }
  for (const [earlier, path] of [
    ['<light visble="true"/>', 'light/@visble'],
    ['<entity meshFiel="missing.mesh"/>', 'entity/@meshFiel'],
    ['<entity meshFile="missing.mesh"><subentities><subentity index="0" materialNmae="missing"/></subentities></entity>', 'subentity/@materialNmae']
  ]) {
    const strict = new OgreMaxLoader(); strict.strict = true;
    await assert.rejects(strict.parseAsync(document(earlier), 'body.model'), { code: 'E_UNSUPPORTED' });
    const warning = new OgreMaxLoader();
    assert.ok((await warning.parseAsync(document(earlier), 'body.model')).getObjectByName('selected'));
    assert.ok(warning.diagnostics.some(item => item.path === path), path);
  }
  assert.ok(requests.every(request => !request.url.includes('missing')));
});

test('ordinary entity field errors reject before mesh I/O in both XML roots', async t => {
  const requests = transport(t, { 'body.mesh.xml': meshXML() });
  for (const container of ['scene', 'model']) {
    for (const [fields, body, code] of [
      ['meshFiel="body.mesh"', '', 'E_UNSUPPORTED'],
      ['meshFile="body.mesh" castShdows="true"', '', 'E_UNSUPPORTED'],
      ['meshFile="body.mesh"', '<enttiy/>', 'E_UNSUPPORTED'],
      ['meshFile="body.mesh" castShadows="mistake"', '', 'E_FORMAT'],
      ['meshFile="body.mesh" receiveShadows="mistake"', '', 'E_FORMAT'],
      ['meshFile="body.mesh" visible="mistake"', '', 'E_FORMAT'],
      ['meshFile="body.mesh" renderQueuePriority="65536"', '', 'E_RANGE'],
      ['meshFile="body.mesh" queryFlags="4294967296"', '', 'E_RANGE'],
      ['meshFile="body.mesh" renderQueue="300"', '', 'E_RANGE'],
      ['meshFile="body.mesh"', '<subentities><subentity index="1"/></subentities>', 'E_RANGE']
    ]) {
      const entity = `<entity ${fields}>${body}</entity>`;
      const document = container === 'model' ? `<model>${entity}</model>` : `<scene><nodes><node>${entity}</node></nodes></scene>`;
      const strict = new OgreMaxLoader(); strict.strict = true;
      const before = requests.length;
      await assert.rejects(strict.parseAsync(document, 'body.scene'), { code }, document);
      assert.equal(requests.length, before, 'Description must reject before loading its mesh');
      assert.throws(() => strict.parse(document), { code });
    }
  }
});

test('ordinary entity diagnostics occur once and preserve DotScene transform semantics', async t => {
  transport(t, { 'body.mesh.xml': meshXML() });
  const loader = new OgreMaxLoader();
  const root = await loader.parseAsync('<scene><nodes><node><entity name="body" meshFile="body.mesh" castShdows="false"><subentities><subentity index="0" materialNmae="ignored"/></subentities><vertexBuffer usgae="dynamic"/></entity></node></nodes></scene>', 'body.scene');
  assert.ok(root.getObjectByName('body'));
  assert.deepEqual(loader.diagnostics.map(item => item.path), ['entity/@castShdows', 'vertexBuffer/@usgae', 'subentity/@materialNmae']);
  const dot = new OgreMaxLoader(); dot.sceneDialect = 'dotscene'; dot.strict = true;
  const scene = await dot.parseAsync('<scene><nodes><node><entity name="rotated" meshFile="body.mesh"><rotation angleX="90" order="ignored-by-dotscene"/></entity></node></nodes></scene>', 'body.scene');
  const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  assert.ok(scene.getObjectByName('rotated').quaternion.angleTo(expected) < 1e-7);
});

test('model camera creation applies final explicit direction after rotation independently of child order', async () => {
  const forward = object => object.getWorldDirection(new THREE.Vector3());
  const rotation = '<rotation qx="0" qy="0" qz="0" qw="1"/>';
  const loader = new OgreMaxLoader(); loader.strict = true;
  for (const order of ['<normal x="1"/>' + rotation, rotation + '<normal x="1"/>', '<normal z="-1"/><normal x="1"/>' + rotation]) {
    const model = `<model><node><camera name="modelView">${order}</camera></node></model>`;
    for (const root of [loader.parse(model).model, await loader.parseAsync(model, 'camera.model')]) {
      assert.ok(forward(root.getObjectByName('modelView')).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-7);
    }
  }
  const noNormal = await loader.parseAsync(`<model><camera name="rolled"><rotation angleX="0.4"/></camera></model>`, 'camera.model');
  // CameraParameters initializes -Z; CreateCamera applies that direction
  // after orientation even when no normal child is present.
  assert.ok(noNormal.getObjectByName('rolled').quaternion.equals(new THREE.Quaternion()));
  const scene = await loader.parseAsync(`<scene><camera name="sceneView"><normal x="1"/>${rotation}</camera></scene>`);
  assert.ok(forward(scene.getObjectByName('sceneView')).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-7);
  await assert.rejects(loader.parseAsync(`<model><camera><normal x="mistake"/><normal x="1"/>${rotation}</camera></model>`), { code: 'E_FORMAT' });
});

test('public scene and model cameras preserve zero-direction source semantics and reject overwritten malformed values', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  const content = '<camera name="view"><rotation angleX="0" angleZ="0.4"/><normal x="1"/><normal/></camera>';
  const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4);
  for (const type of ['scene', 'model']) {
    const document = `<${type}>${content}</${type}>`;
    const parsed = loader.parse(document);
    for (const root of [type === 'model' ? parsed.model : parsed.scene, await loader.parseAsync(document)]) {
      const view = root.getObjectByName('view');
      if (type === 'model') assert.ok(view.quaternion.angleTo(expected) < 1e-7);
      else assert.ok(view.getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-7);
    }
    const malformed = `<${type}><camera><normal x="human-error"/><normal/></camera></${type}>`;
    assert.throws(() => loader.parse(malformed), { code: 'E_FORMAT' });
    await assert.rejects(loader.parseAsync(malformed), { code: 'E_FORMAT' });
  }
});

test('public vertical camera parsing retains source nonunit quaternion for both roots and projections', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  for (const type of ['scene', 'model']) {
    for (const projection of ['perspective', 'orthographic']) {
      for (const sign of [-1, 1]) {
        const document = `<${type}><camera name="vertical" type="${projection}"><normal y="${sign * 4}"/></camera></${type}>`;
        const parsed = loader.parse(document);
        for (const root of [type === 'model' ? parsed.model : parsed.scene, await loader.parseAsync(document)]) {
          const value = root.getObjectByName('vertical'); value.updateWorldMatrix(true, false);
          assert.deepEqual(value.quaternion.toArray(), [0.5, 0, 0, sign * 0.5]);
          const expected = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0.5, sign * 0.5, 0, 0, -sign * 0.5, 0.5, 0, 0, 0, 0, 1);
          assert.deepEqual(value.matrixWorldInverse.elements, expected.elements);
        }
      }
    }
  }
});

test('public camera look and track targets retain vertical source orientation in sync and async roots', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  for (const type of ['scene', 'model']) {
    for (const projection of ['perspective', 'orthographic']) {
      for (const sign of [-1, 1]) {
        for (const mode of ['lookTarget', 'trackTarget']) {
          const cameraXML = `<camera name="view" type="${projection}"><${mode} nodeName="target"/></camera>`;
          const targetXML = `<node name="target"><position y="${sign * 4}"/></node>`;
          const document = `<${type}>${cameraXML}${type === 'scene' ? '<nodes>' + targetXML + '</nodes>' : targetXML}</${type}>`;
          const parsed = loader.parse(document);
          for (const root of [type === 'model' ? parsed.model : parsed.scene, await loader.parseAsync(document)]) {
            const view = root.getObjectByName('view');
            assert.deepEqual(view.quaternion.toArray(), [0.5, 0, 0, sign * 0.5]);
            if (mode === 'trackTarget') {
              root.getObjectByName('target').position.set(0, 0, 0); root.userData.updateOgre();
              assert.deepEqual(view.quaternion.toArray(), [0.5, 0, 0, sign * 0.5]);
            }
          }
        }
      }
    }
    const overflow = `<${type}><camera><lookTarget><position x="1e200"/></lookTarget></camera></${type}>`;
    assert.throws(() => loader.parse(overflow), { code: 'E_FORMAT' });
    await assert.rejects(loader.parseAsync(overflow), { code: 'E_FORMAT' });
  }
});

test('camera grammar checks public roots and replaced model descriptions without duplicate target diagnostics or dependency I/O', async t => {
  const requests = transport(t, {});
  const badDefinitions = [
    ['<camera fovv="1"/>', 'E_UNSUPPORTED'],
    ['<camera><clipping neer="1"/></camera>', 'E_UNSUPPORTED'],
    ['<camera><lookTarget><position xx="1"/></lookTarget></camera>', 'E_UNSUPPORTED'],
    ['<camera><lookTarget><position x="human-error"/><position x="1"/></lookTarget></camera>', 'E_FORMAT'],
    ['<camera><trackTarget nodeName="target"><offset y="NaN"/><offset/></trackTarget></camera>', 'E_FORMAT'],
    ['<camera><lookTarget><position x="1"/><localDirection z="Infinity"/></lookTarget></camera>', 'E_FORMAT']
  ];
  for (const [source, code] of badDefinitions) {
    const strict = new OgreMaxLoader(); strict.strict = true;
    for (const type of ['scene', 'model']) {
      const document = `<${type}>${source}</${type}>`;
      assert.throws(() => strict.parse(document), { code });
      await assert.rejects(strict.parseAsync(document), { code });
    }
    const replaced = `<model><entity meshFile="missing.mesh"><boneAttachments><boneAttachment bone="root">${source}<light/></boneAttachment></boneAttachments></entity></model>`;
    await assert.rejects(strict.parseAsync(replaced), { code });
    assert.equal(requests.length, 0);
  }
  for (const type of ['scene', 'model']) {
    const loader = new OgreMaxLoader();
    const document = `<${type}><camera name="eye"><lookTarget><position x="1" xx="2"/></lookTarget></camera></${type}>`;
    for (const method of ['parse', 'parseAsync']) {
      await loader[method](document);
      assert.deepEqual(loader.diagnostics.map(item => item.path), ['position/@xx'], 'finalize does not diagnose camera targets twice');
    }
  }
});

test('nested model cameras use model setter order without changing surrounding scene cameras', async t => {
  const rotation = '<rotation qx="0" qy="0" qz="0" qw="1"/>';
  transport(t, { 'camera.model': `<model><camera name="view"><normal x="1"/>${rotation}</camera></model>` });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const root = await loader.parseAsync(`<scene><camera name="outer"><normal x="1"/>${rotation}</camera><nodes><modelInstance name="A" modelName="camera.model"/><modelInstance name="B" modelName="camera.model"/></nodes></scene>`, 'scene.scene');
  for (const name of ['Aview', 'Bview']) assert.ok(root.getObjectByName(name).getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-7);
  assert.ok(root.getObjectByName('outer').getWorldDirection(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-7);
});

test('bone attachments populate nested entities and movable objects with independent dependencies', async t => {
  const requests = transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML(),
    'tool.mesh.xml': meshXML('', submesh('', 'material="tool"')),
    'test.material': 'material tool { technique { pass {} } }'
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const document = '<scene><nodes><node><entity name="body" meshFile="body.mesh"><boneAttachments><boneAttachment name="hand" bone="root"><position x="2"/><entity name="tool" meshFile="tool.mesh" materialFile="tool"/><light name="lamp"/><camera name="eye"/><plane name="plate"><normal z="1"/></plane><billboardSet name="marker"><billboard/></billboardSet></boneAttachment></boneAttachments></entity></node></nodes></scene>';
  const root = await loader.parseAsync(document, 'test.scene');
  const anchor = root.getObjectByName('hand');
  assert.equal(anchor.parent.isBone, true); assert.equal(anchor.position.x, 2);
  for (const name of ['tool', 'lamp', 'eye', 'plate', 'marker']) assert.equal(root.getObjectByName(name).parent, anchor);
  assert.equal(root.getObjectByName('tool').children[0].children[0].material.name, 'tool');
  assert.equal(requests.filter(r => r.url === 'test.material').length, 1);
  anchor.parent.position.y = 3; root.updateMatrixWorld(true);
  assert.deepEqual(root.getObjectByName('tool').getWorldPosition(new THREE.Vector3()).toArray(), [2, 3, 0]);
  await assert.rejects(loader.parseAsync(document.replace('tool.mesh', 'missing.mesh'), 'test.scene'), { code: 'E_IO' });
});

test('scene bone attachment movables snapshot transforms at their XML position', async t => {
  transport(t, {
    'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)),
    'body.skeleton.xml': skeletonXML()
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const document = '<scene><nodes><node><entity meshFile="body.mesh"><boneAttachments><boneAttachment name="ordered" bone="root"><plane name="first"><normal z="1"/></plane><position x="2"/><rotation axisX="0" axisY="0" axisZ="1" angle="1"/><scale x="3" y="4" z="5"/><plane name="second"><normal z="1"/></plane><light name="sameState"/><position x="7"/><plane name="third"><normal z="1"/></plane><position x="99"/></boneAttachment></boneAttachments></entity></node></nodes></scene>';
  const root = await loader.parseAsync(document, 'body.scene');
  const first = root.getObjectByName('first').parent;
  const second = root.getObjectByName('second').parent;
  const third = root.getObjectByName('third').parent;
  assert.equal(first.name, 'ordered');
  assert.deepEqual(first.position.toArray(), [0, 0, 0]);
  assert.deepEqual(first.scale.toArray(), [1, 1, 1]);
  assert.equal(first.quaternion.w, 1);
  assert.deepEqual(second.position.toArray(), [2, 0, 0]);
  assert.deepEqual(second.scale.toArray(), [3, 4, 5]);
  assert.ok(Math.abs(second.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1))) < 1e-7);
  assert.equal(root.getObjectByName('sameState').parent, second);
  assert.deepEqual(third.position.toArray(), [7, 0, 0]);
  assert.deepEqual(third.scale.toArray(), [3, 4, 5]);
  assert.equal(second.parent, first.parent); assert.equal(third.parent, first.parent);
  first.parent.position.y = 3; root.updateMatrixWorld(true);
  assert.deepEqual(root.getObjectByName('first').getWorldPosition(new THREE.Vector3()).toArray(), [0, 3, 0]);
  assert.deepEqual(root.getObjectByName('third').getWorldPosition(new THREE.Vector3()).toArray(), [7, 3, 0]);
  await assert.rejects(loader.parseAsync(document.replace('x="99"', 'x="mistake"'), 'body.scene'), { code: 'E_FORMAT' });
});

test('nested scaled XML bones and attachments preserve OGRE derived placement after motion', async t => {
  const angle = Math.PI / 4;
  const bones = `<bone id="0" name="root"><rotation axisX="0" axisY="0" axisZ="1" angle="${angle}"/><scale x="2" y="1" z="1"/></bone>
    <bone id="1" name="tip"><position x="1"/><rotation axisX="0" axisY="1" axisZ="0" angle="${angle}"/><scale x="1" y="3" z="1"/></bone>`;
  const skel = `<skeleton><bones>${bones}</bones><bonehierarchy><boneparent bone="tip" parent="root"/></bonehierarchy></skeleton>`;
  transport(t, { 'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)), 'body.skeleton.xml': skel });
  const xmlScene = '<scene><nodes><node><entity meshFile="body.mesh"><boneAttachments><boneAttachment name="socket" bone="tip"><position x="2" z="1"/><plane name="badge" width="1" height="1"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>';
  const loaded = await new OgreMaxLoader().parseAsync(xmlScene, 'bones.scene');
  const socket = loaded.getObjectByName('socket'), badge = loaded.getObjectByName('badge');
  const rootBone = socket.parent.parent;
  const expected = () => {
    const rootScale = rootBone.scale;
    const tip = socket.parent;
    const orientation = rootBone.quaternion.clone().multiply(tip.quaternion);
    return rootBone.position.clone()
      .add(tip.position.clone().multiply(rootScale).applyQuaternion(rootBone.quaternion))
      .add(socket.position.clone().multiply(rootScale).multiply(tip.scale).applyQuaternion(orientation));
  };
  for (const update of [() => loaded.updateMatrixWorld(true), () => badge.updateWorldMatrix(true, false)]) {
    update();
    assert.ok(socket.getWorldPosition(new THREE.Vector3()).distanceTo(expected()) < 1e-10);
    assert.ok(badge.getWorldPosition(new THREE.Vector3()).distanceTo(expected()) < 1e-10);
    rootBone.scale.x += 1;
    socket.position.z += 1;
  }
});

test('generated skinned LOD keeps animated bones and overrides the intended submesh indices', async t => {
  transport(t, { 'skin.skeleton.xml': skeletonXML() });
  const loader = new OgreMaxLoader();
  const level = '<levelofdetail><lodgenerated value="10"><lodfacelist submeshindex="0" numfaces="1"><face v1="2" v2="1" v3="0"/></lodfacelist></lodgenerated></levelofdetail>';
  const lod = await loader.parseAsync(meshXML('<skeletonlink name="skin.skeleton"/>' + level, submesh(weights)), 'a.mesh.xml');
  const base = lod.levels[0].object.children.find(o => o.isSkinnedMesh);
  const reduced = lod.levels[1].object.children.find(o => o.isSkinnedMesh);
  assert.deepEqual(Array.from(reduced.geometry.index.array), [2, 1, 0]);
  assert.deepEqual(Array.from(base.geometry.index.array), [0, 1, 2]);
  base.skeleton.bones[0].position.x = 4; lod.updateMatrixWorld(true);
  const source = new THREE.Vector3(), target = new THREE.Vector3();
  base.getVertexPosition(0, source); reduced.getVertexPosition(0, target);
  assert.equal(source.x, 4); assert.deepEqual(target.toArray(), source.toArray());
  const poses = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const morphed = await loader.parseAsync(meshXML(poses + level), 'morph.mesh.xml');
  const original = morphed.levels[0].object.children[0], copy = morphed.levels[1].object.children[0];
  original.morphTargetInfluences[0] = 0.5;
  assert.equal(copy.morphTargetInfluences, original.morphTargetInfluences);
  copy.getVertexPosition(0, target); assert.equal(target.z, 1);
});

test('resource disposal, caching and undefined progress totals', async t => {
  const loader = new OgreMaxLoader(); const resource = new Resources(loader);
  let disposed = 0; const geometry = new THREE.BufferGeometry(); geometry.addEventListener('dispose', () => disposed++);
  const root = new THREE.Group(); const mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial()); mesh.skeleton = new THREE.Skeleton([]); root.add(mesh);
  resource.retain(root);
  assert.ok(resource.material('').isMaterial); assert.throws(() => resource.material('bad'));
  resource.dispose(); assert.equal(disposed, 1);
  assert.throws(() => resource.material(''), { code: 'E_RUNTIME' });
  let total;
  t.mock.method(THREE.FileLoader.prototype, 'load', function(url, done, progress) { progress({ loaded: 2 }); done('ok'); });
  const ctx = new Resources(loader, (loaded, value) => { total = value; }); assert.equal(await ctx.text('a'), 'ok'); assert.equal(total, 0);
  assert.equal(ctx.text('a'), ctx.text('a'));
  t.mock.method(THREE.TextureLoader.prototype, 'load', function(url, done) { const texture = new THREE.Texture(); done(texture); return texture; });
  assert.throws(() => resource.texture('image.png'), { code: 'E_RUNTIME' });
  assert.ok(ctx.texture('image.png').isTexture); await Promise.all(ctx.pending);
});

test('OgreMax models resolve nested XML, ignore template root TRS for instances and isolate animation state', async t => {
  const animation = '<animations><animation name="move" length="1" enable="false"><keyframe time="0"/><keyframe time="1"><translation x="2"/></keyframe></animation></animations>';
  const source = `<model name="template"><position x="100"/><node name="leaf"><entity meshFile="part.mesh"/></node>${animation}</model>`;
  const requests = transport(t, {
    'template.model': source, 'part.mesh.xml': meshXML(),
    'cycle.model': '<model modelName="cycle.model"/>',
    'wrong.model': meshXML()
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  assert.equal(loader.parse(source).model.position.x, 100);
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelFile="template.model" modelName="wrong.model"><position x="5"/></modelInstance><node name="B" modelFile="" modelName="template.model"><position x="-5"/></node></nodes></scene>', 'main.scene');
  assert.equal(root.getObjectByName('Aleaf').getWorldPosition(new THREE.Vector3()).x, 5);
  assert.equal(root.getObjectByName('Bleaf').getWorldPosition(new THREE.Vector3()).x, -5);
  assert.equal(requests.filter(r => r.url === 'template.model').length, 1);
  assert.equal(requests.some(r => r.url === 'wrong.model'), false);
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0.5);
  assert.equal(root.getObjectByName('A').position.x, 1); assert.equal(root.getObjectByName('B').position.x, -5);
  root.userData.updateOgre();
  const nested = await loader.parseAsync('<scene><nodes><node><modelInstance name="C" modelName="template.model"/></node></nodes></scene>', 'nested.scene');
  assert.ok(nested.getObjectByName('Cleaf'));
  for (const name of ['cycle.model', 'wrong.model']) await assert.rejects(loader.parseAsync(`<scene><nodes><node modelName="${name}"/></nodes></scene>`, 'test.scene'));
});

test('nested OgreMax model instances preserve each reference and animated leaf independently', async t => {
  const requests = transport(t, {
    'outer.model': '<model name="outer"><node name="nested" modelFile="inner.model"><position x="0.5"/></node></model>',
    'inner.model': '<model name="inner"><position x="100"/><node name="leaf"><plane width="0.5" height="0.5"><normal z="1"/></plane><animations><animation name="slide" length="1" enable="false"><keyframe time="0"/><keyframe time="1"><translation x="1"/></keyframe></animation></animations></node></model>'
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="outer.model"><position x="-1"/></modelInstance><modelInstance name="B" modelName="outer.model"><position x="1"/></modelInstance></nodes></scene>', 'scene.scene');
  const a = root.getObjectByName('Aleaf'), b = root.getObjectByName('Bleaf');
  assert.ok(a && b && a !== b);
  assert.equal(a.getWorldPosition(new THREE.Vector3()).x, -0.5);
  assert.equal(b.getWorldPosition(new THREE.Vector3()).x, 1.5);
  assert.equal(requests.filter(request => request.url === 'outer.model').length, 1);
  assert.equal(requests.filter(request => request.url === 'inner.model').length, 1);
  assert.equal(root.animations.length, 2);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(root.animations[0]).play(); mixer.update(0.5);
  assert.equal(a.position.x, 0.5);
  assert.equal(b.position.x, 0);
  root.userData.updateOgre(0);
  for (const malformed of ['<modelInstance name="missing"/>', '<modelInstance modelName=""/>', '<modelInstance modelFile="" modelName=""/>', '<modelInstance modelNam="outer.model"/>']) {
    await assert.rejects(loader.parseAsync(`<scene><nodes>${malformed}</nodes></scene>`, 'scene.scene'), { code: 'E_XML' });
  }
});
