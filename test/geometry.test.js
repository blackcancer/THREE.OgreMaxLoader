import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, positions, geo, face, submesh, meshXML, weights, context } from './helpers.js';
import { geometry, faces, assignments, mesh } from '../src/geometry.js';

test('static geometries, named submeshes, all six primitive topologies', () => {
  const data = mesh(xml(meshXML('<submeshnames><submeshname index="0" name="first"/></submeshnames><extremes><submesh_extremes index="0"><position x="1" y="2" z="3"/></submesh_extremes></extremes>')), context());
  assert.equal(data.objects[0].isSkinnedMesh, undefined);
  assert.equal(data.objects[0].name, 'first'); assert.equal(data.objects[0].geometry.attributes.normal.count, 3);
  assert.deepEqual(data.objects[0].userData.extremes, [[1, 2, 3]]);
  for (const [operation, tag, type] of [
    ['point_list', '<face v1="0"/>', 'Points'], ['line_list', '<face v1="0" v2="1"/>', 'LineSegments'], ['line_strip', '<face v1="0"/>', 'Line'],
    ['triangle_list', '<face v1="0" v2="1" v3="2"/>', 'Mesh'], ['triangle_strip', '<face v1="0" v2="1" v3="2"/>', 'Mesh'], ['triangle_fan', '<face v1="0" v2="1" v3="2"/>', 'Mesh']
  ]) {
    const sub = `<submesh usesharedvertices="false" operationtype="${operation}">${geo}<faces>${tag}</faces></submesh>`;
    assert.equal(mesh(xml(meshXML('', sub)), context()).objects[0].type, type);
  }
  const shared = geo.replaceAll('geometry', 'sharedgeometry');
  const sharedMesh = mesh(xml(meshXML(shared, `<submesh>${face}</submesh><submesh>${face}</submesh>`)), context());
  assert.equal(sharedMesh.objects.length, 2);
  const nonindexed = mesh(xml(meshXML('', `<submesh usesharedvertices="false">${geo}</submesh>`)), context());
  assert.equal(nonindexed.objects[0].geometry.index, null);
  assert.equal(mesh(xml(meshXML('', submesh('', 'use32bitindexes="true"'))), context()).objects[0].geometry.index.array.constructor, Uint32Array);
});

test('separate vertex streams, colours, tangent handedness and all UV dimensions', () => {
  const source = `<geometry vertexcount="1"><vertexbuffer positions="true" normals="true" tangents="true" binormals="true" colours_diffuse="true" colours_specular="true"><vertex><position x="1" y="2" z="3"/><normal x="0" y="0" z="1"/><tangent x="1" y="0" z="0"/><binormal x="0" y="1" z="0"/><colour_diffuse value="1 0 0"/><colour_specular value="0 1 0 0.5"/></vertex></vertexbuffer><vertexbuffer texture_coords="4" texture_coord_dimensions_0="1" texture_coord_dimensions_1="float2" texture_coord_dimensions_2="half3" texture_coord_dimensions_3="colour"><vertex><texcoord u="0.1"/><texcoord u="0.2" v="0.3"/><texcoord u="0.4" v="0.5" w="0.6"/><texcoord u="1" v="2" w="3" x="4"/></vertex></vertexbuffer></geometry>`;
  const g = geometry(xml(source));
  assert.deepEqual(Array.from(g.attributes.position.array), [1, 2, 3]);
  for (const [name, size] of [['uv', 1], ['uv1', 2], ['uv2', 3], ['uv3', 4]]) { assert.equal(g.attributes[name].itemSize, size); assert.equal(g.attributes[name].count, 1); }
  assert.deepEqual(Array.from(g.attributes.tangent.array), [1, 0, 0, 1]);
  assert.deepEqual(Array.from(g.attributes.color.array), [1, 0, 0, 1]);
  assert.equal(g.attributes.ogreSpecular.getW(0), 0.5);
  assert.equal(geometry(xml(geo.replace(' vertexcount="3"', ''))).attributes.position.count, 3);
  const defaultUV = geo.replace('positions="true"', 'positions="true" texture_coords="1"').replaceAll('</vertex>', '<texcoord/></vertex>');
  assert.equal(geometry(xml(defaultUV)).attributes.uv.itemSize, 2);
});

test('geometry validation rejects malformed streams and invalid metadata', () => {
  for (const source of [
    '<geometry/>', geo.replace('vertexcount="3"', 'vertexcount="4"'), geo.replace('positions="true"', 'normals="true"'),
    geo.replace('positions="true"', 'positions="false"'), geo.replace('</geometry>', `<vertexbuffer positions="true">${positions}</vertexbuffer></geometry>`),
    geo.replace('positions="true"', 'positions="true" texture_coords="9"'),
    geo.replace('positions="true"', 'positions="true" texture_coords="1" texture_coord_dimensions_0="5"'),
    geo.replace('positions="true"', 'positions="true" texture_coords="1"'),
    geo.replace('positions="true"', 'positions="true" colours_diffuse="true"').replaceAll('</vertex>', '<colour_diffuse value="1 2"/></vertex>')
  ]) assert.throws(() => geometry(xml(source)), source);
  assert.throws(() => geometry(undefined));
  for (const source of [
    '<mesh/>', meshXML('', '<submesh/>'), meshXML('', submesh('', 'operationtype="nope"')),
    meshXML('<submeshnames><submeshname index="3" name="bad"/></submeshnames>'),
    meshXML('<extremes><submesh_extremes index="3"/></extremes>')
  ]) assert.throws(() => mesh(xml(source), context()), source);
});

test('indices are validated before typed conversion; strips preserve winding', () => {
  assert.deepEqual(faces(xml('<faces><face v1="0" v2="1" v3="2"/><face v1="3"/><face v1="4"/></faces>'), 5, 'triangle_strip'), [0, 1, 2, 2, 1, 3, 2, 3, 4]);
  assert.deepEqual(faces(xml('<faces><face v1="0" v2="1" v3="2"/><face v1="3"/></faces>'), 4, 'triangle_fan'), [0, 1, 2, 0, 2, 3]);
  for (const value of ['-1', 'NaN', '1.5', 'Infinity', '3']) assert.throws(() => faces(xml(`<faces><face v1="${value}" v2="1" v3="2"/></faces>`), 3));
  assert.throws(() => faces(xml('<faces count="2"><face v1="0" v2="1" v3="2"/></faces>'), 3));
  const verts = '<vertex><position x="0" y="0" z="0"/></vertex>'.repeat(65536);
  const large = `<submesh usesharedvertices="false"><geometry vertexcount="65536"><vertexbuffer positions="true">${verts}</vertexbuffer></geometry><faces><face v1="0" v2="1" v3="65535"/></faces></submesh>`;
  const index = mesh(xml(meshXML('', large)), context()).objects[0].geometry.index;
  assert.ok(index.array instanceof Uint32Array); assert.equal(index.getX(2), 65535);
});

test('bone influences normalize, retain IDs and reject missing or excess influences', () => {
  const g = geometry(xml(geo)); assignments(xml(weights.replaceAll('weight="1"', 'weight="2"')), g);
  assert.deepEqual(Array.from(g.attributes.skinWeight.array), [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const zero = weights.replace('</boneassignments>', '<boneassignment vertexindex="0" boneindex="1" weight="0"/></boneassignments>');
  assignments(xml(zero), geometry(xml(geo)));
  const extra = '<vertexboneassignment vertexindex="0" boneindex="1" weight="1"/>';
  assert.throws(() => assignments(xml(weights.replace('</boneassignments>', extra.repeat(4) + '</boneassignments>')), geometry(xml(geo))));
  for (const value of ['<boneassignments/>', weights.replace('vertexindex="0"', 'vertexindex="3"'), weights.replace('boneindex="0"', 'boneindex="65536"'), weights.replace('weight="1"', 'weight="-1"'), '<boneassignments><bad/></boneassignments>']) assert.throws(() => assignments(xml(value), geometry(xml(geo))));
  const shared = geo.replaceAll('geometry', 'sharedgeometry');
  assert.ok(mesh(xml(meshXML(shared + weights, `<submesh>${face}</submesh>`)), context()).objects[0].geometry.hasAttribute('skinIndex'));
});

test('pose and morph tracks drive actual Three.js morph influences', () => {
  const poses = '<poses><pose target="submesh" index="0" name="raise"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const animation = '<animations><animation name="raise" length="1"><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="0"/></keyframe></keyframes></track></tracks></animation></animations>';
  const data = mesh(xml(meshXML(poses + animation)), context());
  const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play(); mixer.update(0.5);
  assert.equal(data.objects[0].morphTargetInfluences[0], 0.5);
  const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 1);
  const morph = '<animations><animation name="morph" length="1"><tracks><track target="submesh" type="morph"><keyframes><keyframe time="0"><position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/></keyframe><keyframe time="1"><position x="0" y="0" z="2"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/></keyframe></keyframes></track></tracks></animation></animations>';
  const m = mesh(xml(meshXML(morph)), context());
  const mm = new THREE.AnimationMixer(m.root); mm.clipAction(m.root.animations[0]).play(); mm.update(0.5);
  m.objects[0].getVertexPosition(0, v); assert.equal(v.z, 1);
  const shared = geo.replaceAll('geometry', 'sharedgeometry');
  const sp = poses.replace('target="submesh"', 'target="mesh"');
  assert.equal(mesh(xml(meshXML(shared + sp, `<submesh>${face}</submesh><submesh>${face}</submesh>`)), context()).objects[1].geometry.morphAttributes.position.length, 1);
  for (const bad of [
    poses.replace('index="0" x=', 'index="99" x='), poses.replace('target="submesh"', 'target="unknown"'), poses.replace('target="submesh"', 'target="mesh"'),
    poses + animation.replace('poseindex="0"', 'poseindex="4"'), animation.replace('type="pose"', 'type="unknown"'),
    animation.replace('<keyframe time="0"/><keyframe time="1"><poseref poseindex="0"/></keyframe>', ''),
    poses + animation.replace('time="1"', 'time="0"'), poses + morph,
    morph.replace('<position x="0" y="0" z="2"/>', ''), animation.replace('<tracks>', '<baseinfo/><tracks>')
  ]) assert.throws(() => mesh(xml(meshXML(bad)), context()));
});

test('pose normals and baseinfo preserve per-vertex offsets and sampled reference weights', () => {
  const pose = '<pose target="submesh" name="p"><poseoffset index="0" x="0" y="0" z="1" nx="0" ny="1" nz="0"/></pose>';
  const poses = `<poses><pose target="submesh"/>${pose}<pose target="submesh"/></poses>`;
  const anim = '<animations><animation name="a" length="1"><baseinfo basekeyframetime="0.5"/><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0"><poseref poseindex="1" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="1" influence="1"/></keyframe></keyframes></track></tracks></animation></animations>';
  const data = mesh(xml(meshXML(poses + anim)), context());
  assert.equal(data.objects[0].geometry.morphAttributes.normal.length, 3);
  assert.deepEqual(Array.from(data.root.animations[0].tracks[0].values), [-0.5, 0.5]);
  assert.throws(() => mesh(xml(meshXML(poses + anim.replace('basekeyframetime="0.5"', 'basekeyframetime="2"'))), context()));
  assert.throws(() => mesh(xml(meshXML(poses + anim.replace('<baseinfo ', '<baseinfo baseanimationname="missing" '))), context()));
  const positions = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const normals = '<normal x="0" y="0" z="1"/>'.repeat(3);
  const morph = `<animations><animation name="m" length="1"><tracks><track target="submesh" type="morph"><keyframes><keyframe time="0">${positions}${normals}</keyframe></keyframes></track></tracks></animation></animations>`;
  assert.equal(mesh(xml(meshXML(morph)), context()).objects[0].geometry.morphAttributes.normal[0].count, 3);
  assert.equal(mesh(xml(meshXML(morph.replace('<tracks>', '<baseinfo basekeyframetime="0"/><tracks>'))), context()).objects[0].geometry.morphAttributes.position[0].count, 3);
  assert.throws(() => mesh(xml(meshXML(morph.replace(normals, '<normal/>'))), context()));
  const other = anim.replace('<baseinfo basekeyframetime="0.5"/>', '').replace('name="a"', 'name="other"').replaceAll('poseindex="1"', 'poseindex="0"');
  const combined = anim.replace('basekeyframetime="0.5"', 'baseanimationname="other" basekeyframetime="0.5"').replace('</animations>', other.replace('<animations>', ''));
  assert.equal(mesh(xml(meshXML(poses + combined)), context()).root.animations.length, 2);
});
