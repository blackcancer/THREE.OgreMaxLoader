import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreSubMesh } from '../OgreMaxLoader.js';
import { geometry } from '../src/geometry.js';
import { xml, meshXML, submesh, transport } from './helpers.js';

const operations = ['point_list', 'line_list', 'line_strip', 'triangle_list', 'triangle_strip', 'triangle_fan'];
const empty = '<geometry vertexcount="0"/>';
const source = (shared, operation, content = '', indexed = true) => meshXML(
  (shared ? empty.replaceAll('geometry', 'sharedgeometry') : '') + '<submeshnames><submeshname index="0" name="empty"/><submeshname index="1" name="visible"/></submeshnames>',
  `<submesh usesharedvertices="${shared}" operationtype="${operation}">${shared ? '' : empty}${indexed ? '<faces count="0"/>' : ''}${content}</submesh>` + submesh()
);

test('explicit zero-vertex geometries retain empty native position/bounds and source skip semantics without requiring streams', () => {
  for (const count of ['0', '+0', '-0', '0e3']) for (const content of ['', '<vertexbuffer positions="true"/>', '<vertexbuffer positions="true"><vertex><position x="not-read"/></vertex></vertexbuffer>']) {
    const input = xml(`<geometry vertexcount="${count}">${content}</geometry>`), original = input.toString(), allocated = new Set();
    const geom = geometry(input, allocated);
    assert.equal(input.toString(), original);
    assert.ok(allocated.has(geom));
    assert.equal(geom.attributes.position.count, 0);
    assert.equal(geom.attributes.position.itemSize, 3);
    assert.equal(geom.boundingBox.isEmpty(), true);
    assert.equal(geom.boundingSphere.radius, 0);
    assert.deepEqual(geom.boundingSphere.center.toArray(), [0, 0, 0]);
    const restored = new THREE.BufferGeometryLoader().parse(geom.toJSON());
    assert.equal(restored.attributes.position.count, 0);
    assert.equal(geom.clone().attributes.position.count, 0);
  }
  for (const [count, code] of [['-1', 'E_RANGE'], ['0.5', 'E_RANGE'], ['', 'E_FORMAT'], ['oops', 'E_FORMAT'], ['Infinity', 'E_FORMAT']]) assert.throws(() => geometry(xml(`<geometry vertexcount="${count}"/>`)), { code });
  assert.throws(() => geometry(xml('<geometry/>')), { code: 'E_XML' });
});

test('public zero-vertex submeshes support all native topologies, shared ownership, lookup and corrected retry without dependency I/O', async t => {
  const requests = transport(t, {});
  for (const strict of [false, true]) for (const shared of [false, true]) for (const operation of operations) for (const indexed of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const good = source(shared, operation, '', indexed);
    for (const bad of [
      source(shared, operation).replace('<faces count="0"/>', '<faces count="1"><face v1="0" v2="0" v3="0"/></faces>'),
      source(shared, operation, '<boneassignments><vertexboneassignment vertexindex="0" boneindex="0" weight="1"/></boneassignments>')
    ]) {
      const code = shared && bad.includes('vertexboneassignment') ? 'E_FORMAT' : 'E_RANGE';
      const before = requests.length;
      assert.throws(() => loader.parse(bad), { code });
      await assert.rejects(loader.parseAsync(bad), { code });
      assert.equal(requests.length, before);
    }
    const document = xml(good).ownerDocument, original = document.toString();
    for (const root of [loader.parse(document).mesh, await loader.parseAsync(document)]) {
      const object = getOgreSubMesh(root, 'empty'), visible = getOgreSubMesh(root, 'visible');
      assert.equal(root.children.length, 2);
      assert.equal(object.geometry.attributes.position.count, 0);
      if (indexed || ['triangle_strip', 'triangle_fan'].includes(operation)) assert.equal(object.geometry.index.count, 0);
      else assert.equal(object.geometry.index, null);
      assert.equal(visible.geometry.attributes.position.count, 3);
      assert.equal(object.userData.operationType, operation);
      assert.equal(object.userData.usesharedvertices, shared);
      assert.equal(object.geometry.hasAttribute('skinWeight'), false);
      assert.equal(getOgreSubMesh(root.clone(true), 'empty').geometry.attributes.position.count, 0);
      assert.equal(object.geometry.boundingSphere.radius, 0);
      object.position.x = 4; root.updateMatrixWorld(true);
      assert.equal(visible.getVertexPosition(0, new THREE.Vector3()).x, 0);
    }
    assert.equal(document.toString(), original);
  }
});

test('source meshes without submeshes preserve empty clips and dormant shared animation without invented renderables', async t => {
  const errors = []; t.mock.method(console, 'error', (...args) => errors.push(args));
  for (const strict of [false, true]) for (const block of ['', '<submeshes/>']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const body of ['', '<animations><animation name="empty" length="2"><tracks/></animation></animations>']) {
      const document = xml(`<mesh>${block}${body}</mesh>`).ownerDocument, original = document.toString();
      for (const root of [loader.parse(document).mesh, await loader.parseAsync(document)]) {
        assert.equal(root.children.length, 0);
        assert.equal(root.animations.length, body ? 1 : 0);
        if (body) {
          assert.equal(root.animations[0].duration, 2); assert.equal(root.animations[0].tracks.length, 0);
          const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(1); mixer.stopAllAction();
        }
        assert.equal(root.clone().children.length, 0);
        assert.equal(new THREE.ObjectLoader().parse(root.toJSON()).children.length, 0);
      }
      assert.equal(document.toString(), original);
    }
    const shared = '<sharedgeometry vertexcount="1"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex></vertexbuffer></sharedgeometry>';
    const root = await loader.parseAsync(`<mesh>${block}${shared}<animations><animation name="dormant" length="1"><tracks><track target="mesh" type="morph"><keyframes><keyframe time="0"><position x="1" y="0" z="0"/></keyframe></keyframes></track></tracks></animation></animations></mesh>`);
    assert.equal(root.children.length, 0); assert.equal(root.animations[0].tracks.length, 0);
    assert.equal(root.userData.ogreDormantSharedVertexData.animations[0].tracks.length, 1);
    for (const bad of ['<submeshnames><submeshname index="0" name="bad"/></submeshnames>', '<poses><pose target="submesh"/></poses>']) {
      assert.throws(() => loader.parse(`<mesh>${block}${bad}</mesh>`), { code: 'E_RANGE' });
      await assert.rejects(loader.parseAsync(`<mesh>${block}${bad}</mesh>`), { code: 'E_RANGE' });
    }
    for (const submeshes of ['', '<submeshes><submesh usesharedvertices="true"><faces count="0"/></submesh></submeshes>']) {
      for (const bad of ['<poses><pose target="mesh"/></poses>', '<animations><animation name="absent" length="1"><tracks><track target="mesh" type="morph"><keyframes/></track></tracks></animation></animations>']) {
        const source = `<mesh><sharedgeometry vertexcount="0"/>${submeshes}${bad}</mesh>`;
        assert.throws(() => loader.parse(source), { code: 'E_RANGE' });
        await assert.rejects(loader.parseAsync(source), { code: 'E_RANGE' });
      }
    }
  }
  assert.deepEqual(errors, [], 'empty source meshes must not add an undefined native child');
});

test('zero-vertex pose and morph clips validate normally then remove native bindings and zero-height GPU channels', async () => {
  for (const strict of [false, true]) for (const type of ['pose', 'morph']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const poses = type === 'pose' ? '<poses><pose target="submesh" index="0" name="empty"/></poses>' : '';
    const keys = type === 'pose' ? '<poseref poseindex="0" influence="1"/>' : '';
    const animation = `<animations><animation name="zero" length="2"><tracks><track target="submesh" index="0" type="${type}"><keyframes><keyframe time="0">${keys}</keyframe><keyframe time="1">${keys}</keyframe></keyframes></track></tracks></animation></animations>`;
    const good = source(false, 'triangle_list').replace('</mesh>', poses + animation + '</mesh>');
    const bad = type === 'pose' ? good.replace('<pose target="submesh" index="0" name="empty"/>', '<pose target="submesh" index="0" name="empty"><poseoffset index="0" x="1" y="0" z="0"/></pose>') : good.replace('<keyframe time="0">', '<keyframe time="0"><position x="0" y="0" z="0"/>');
    assert.throws(() => loader.parse(bad), { code: type === 'pose' ? 'E_RANGE' : 'E_FORMAT' });
    await assert.rejects(loader.parseAsync(bad), { code: type === 'pose' ? 'E_RANGE' : 'E_FORMAT' });
    const document = xml(good).ownerDocument, original = document.toString();
    for (const root of [loader.parse(document).mesh, await loader.parseAsync(document)]) {
      const object = getOgreSubMesh(root, 'empty');
      assert.deepEqual(object.geometry.morphAttributes, {});
      assert.equal(object.morphTargetInfluences, undefined);
      assert.equal(root.animations[0].tracks.length, 0); assert.equal(root.animations[0].duration, 2);
      assert.equal(object.userData.ogreEmptyVertexAnimations[0].tracks.length, type === 'pose' ? 1 : 2);
      const clone = root.clone(); getOgreSubMesh(clone, 'empty').userData.ogreEmptyVertexAnimations[0].name = 'edited';
      assert.equal(object.userData.ogreEmptyVertexAnimations[0].name, 'zero');
      const restored = new THREE.ObjectLoader().parse(root.toJSON());
      assert.deepEqual(getOgreSubMesh(restored, 'empty').geometry.morphAttributes, {});
      const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0.5); mixer.stopAllAction();
      assert.equal(getOgreSubMesh(root, 'visible').geometry.attributes.position.count, 3);
    }
    assert.equal(document.toString(), original);
  }
});

test('empty mesh LODs retain source null bounds/radius, select manual and generated levels and clone safely', async t => {
  const requests = transport(t, { 'visible.mesh.xml': meshXML() });
  for (const strict of [false, true]) for (const kind of ['none', 'zero']) for (const strategy of ['distance_box', 'distance_sphere', 'pixel_count', 'screen_ratio_pixel_count']) for (const manual of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const level = manual ? '<lodmanual value="1" meshname="visible.mesh"/>' : `<lodgenerated value="1">${kind === 'zero' ? '<lodfacelist submeshindex="0" numfaces="0"/>' : ''}</lodgenerated>`;
    const base = kind === 'none' ? '<mesh/>' : meshXML('', `<submesh>${empty}<faces count="0"/></submesh>`);
    const good = base.replace(/\/>$|<\/mesh>$/, base.endsWith('/>') ? `><levelofdetail strategy="${strategy}" numlevels="2">${level}</levelofdetail></mesh>` : `<levelofdetail strategy="${strategy}" numlevels="2">${level}</levelofdetail></mesh>`);
    const root = await loader.parseAsync(good, 'empty.mesh');
    assert.ok(root.isLOD); assert.equal(root.levels.length, 2); assert.equal(root.userData.ogreLodRadius, 0);
    assert.equal(root.userData.ogreLodBoundsNull, true);
    assert.deepEqual(root.userData.ogreLodBounds, { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] });
    const camera = new THREE.PerspectiveCamera(); camera.position.z = 3; camera.userData.ogreViewport = { width: 640, height: 480 }; camera.updateMatrixWorld();
    root.position.x = 10; root.updateMatrixWorld(true);
    assert.equal(root.coverage(camera), strategy === 'distance_box' ? 6.25 : strategy === 'distance_sphere' ? 109 : 0);
    root.update(camera); assert.equal(root.getCurrentLevel(), 1); assert.equal(root.levels[0].object.visible, false);
    if (strategy === 'distance_box') {
      for (const marker of [1, 'true']) {
        root.userData.ogreLodBoundsNull = marker;
        assert.throws(() => root.update(camera), { code: 'E_FORMAT' });
        assert.equal(root.getCurrentLevel(), 1); assert.equal(root.levels[0].object.visible, false);
      }
      root.userData.ogreLodBoundsNull = true; root.update(camera);
    }
    const copy = root.clone(); copy.updateMatrixWorld(true); copy.update(camera); assert.equal(copy.getCurrentLevel(), 1);
    if (strategy === 'distance_box') {
      // Existing/native consumers without the new marker describe finite boxes,
      // so their endpoints still transform. Editing the clone cannot affect root.
      delete copy.userData.ogreLodBoundsNull;
      // Native distanceToPoint takes a square root before the loader squares
      // it again; allow one double-precision rounding step, not a visual margin.
      assert.ok(Math.abs(copy.coverage(camera) - 96.5) <= Number.EPSILON * 96.5);
      assert.equal(root.coverage(camera), 6.25);
    }
    assert.equal(root.levels[1].object.children.length, manual || kind === 'zero' ? 1 : 0);
  }
  assert.ok(requests.length > 0);
});
