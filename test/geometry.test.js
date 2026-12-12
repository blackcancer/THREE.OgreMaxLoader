import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, positions, geo, face, submesh, meshXML, weights, context } from './helpers.js';
import { geometry, faces, assignments, mesh } from '../src/geometry.js';

test('mesh face XML diagnoses misspelled container, index and child fields without discarding valid triangles', () => {
  const valid = '<face v1="0" v2="1" v3="2"/>';
  for (const [markup, path] of [
    [`<faces cout="1">${valid}</faces>`, 'faces/@cout'],
    [`<faces>${valid}<fcae/></faces>`, 'faces/fcae'],
    ['<faces><face v1="0" v2="1" v3="2" v4="0"/></faces>', 'face/@v4'],
    [`<faces><face v1="0" v2="1" v3="2"><oops/></face></faces>`, 'face/oops']
  ]) {
    const tolerant = context();
    const source = meshXML('', submesh().replace(face, markup));
    const parsed = mesh(xml(source), tolerant);
    assert.deepEqual(Array.from(parsed.objects[0].geometry.index.array), [0, 1, 2]);
    assert.deepEqual(tolerant.diagnostics.map(item => item.path), [path]);
    assert.throws(() => mesh(xml(source), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
  const missingIndex = meshXML('', submesh().replace(face, '<faces><face v1="0" vTwo="1" v3="2"/></faces>'));
  const malformed = context();
  assert.throws(() => mesh(xml(missingIndex), malformed), { code: 'E_FORMAT' });
  assert.deepEqual(malformed.diagnostics.map(item => item.path), ['face/@vTwo']);
  assert.throws(() => mesh(xml(missingIndex), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  const lod = '<lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="2" v3="1"/></lodfacelist>';
  assert.deepEqual(faces(xml(lod), 3, 'triangle_list', { ...context(), strict: true }), [0, 2, 1]);
  for (const [markup, path] of [
    [lod.replace('numfaces=', 'numfcaes='), 'lodfacelist/@numfcaes'],
    [lod.replace('</lodfacelist>', '<fcae/></lodfacelist>'), 'lodfacelist/fcae'],
    [lod.replace('v3="1"', 'v3="1" v4="2"'), 'face/@v4']
  ]) {
    const tolerant = context();
    assert.deepEqual(faces(xml(markup), 3, 'triangle_list', tolerant), [0, 2, 1]);
    assert.deepEqual(tolerant.diagnostics.map(item => item.path), [path]);
    assert.throws(() => faces(xml(markup), 3, 'triangle_list', { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
  }
});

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
  const sharedMesh = mesh(xml(meshXML(shared, `<submesh usesharedvertices="true">${face}</submesh><submesh usesharedvertices="true">${face}</submesh>`)), context());
  assert.equal(sharedMesh.objects.length, 2);
  const nonindexed = mesh(xml(meshXML('', `<submesh usesharedvertices="false">${geo}</submesh>`)), context());
  assert.equal(nonindexed.objects[0].geometry.index, null);
  assert.equal(mesh(xml(meshXML('', submesh('', 'use32bitindexes="true"'))), context()).objects[0].geometry.index.array.constructor, Uint32Array);
});

test('mesh extrema follow first-container and repeated submesh overwrite semantics with typo diagnostics', () => {
  const point = '<position x="1" y="2" z="3"/>';
  const entry = contents => `<submesh_extremes index="0">${contents}</submesh_extremes>`;
  const first = `<extremes>${entry(point)}${entry('<position x="4" y="5" z="6"/>')}</extremes>`;
  const second = `<extremes>${entry('<position x="7" y="8" z="9"/>')}</extremes>`;
  const parsed = mesh(xml(meshXML(first + second)), context());
  assert.deepEqual(parsed.objects[0].userData.extremes, [[4, 5, 6]], 'OGRE uses the first block and final entry for one submesh');
  assert.deepEqual(mesh(xml(meshXML(`<extremes>${entry(point)}${entry('')}</extremes>`)), context()).objects[0].userData.extremes, []);
  const variants = [
    [`<extremes extra="1">${entry(point)}</extremes>`, 'extremes/@extra'],
    [`<extremes>${entry(point)}<submesh_extrmes index="0"/></extremes>`, 'extremes/submesh_extrmes'],
    [`<extremes><submesh_extremes index="0" indx="0">${point}</submesh_extremes></extremes>`, 'submesh_extremes/@indx'],
    [`<extremes><submesh_extremes index="0">${point}<positon x="0"/></submesh_extremes></extremes>`, 'submesh_extremes/positon'],
    [`<extremes>${entry('<position x="1" y="2" z="3" zz="0"/>')}</extremes>`, 'position/@zz'],
    [`<extremes>${entry('<position x="1" y="2" z="3"><oops/></position>')}</extremes>`, 'position/oops']
  ];
  for (const [block, path] of variants) {
    const source = meshXML(first + block);
    const lenient = context();
    assert.deepEqual(mesh(xml(source), lenient).objects[0].userData.extremes, [[4, 5, 6]], path);
    assert.deepEqual(lenient.diagnostics.map(d => d.path), [path]);
    const strict = context(); strict.strict = true;
    assert.throws(() => mesh(xml(source), strict), { code: 'E_UNSUPPORTED' }, path);
  }
  assert.throws(() => mesh(xml(meshXML(first + `<extremes>${entry('<position x="NaN" y="0" z="0"/>')}</extremes>`)), context()), { code: 'E_FORMAT' });
  assert.throws(() => mesh(xml(meshXML(first + '<extremes><submesh_extremes index="9"/></extremes>')), context()), { code: 'E_RANGE' });
});

test('nonindexed strips and fans triangulate sequential vertices with correct winding', () => {
  for (const [operation, expected] of [
    ['triangle_strip', [0, 1, 2, 2, 1, 3, 2, 3, 4]],
    ['triangle_fan', [0, 1, 2, 0, 2, 3, 0, 3, 4]]
  ]) {
    for (const count of [1, 2, 3, 5]) {
      const vertices = Array.from({ length: count }, (_, i) => `<vertex><position x="${i % 2}" y="${Math.floor(i / 2)}" z="0"/></vertex>`).join('');
      const source = `<submesh usesharedvertices="false" operationtype="${operation}"><geometry vertexcount="${count}"><vertexbuffer positions="true">${vertices}</vertexbuffer></geometry></submesh>`;
      const object = mesh(xml(meshXML('', source)), context()).objects[0];
      assert.deepEqual(Array.from(object.geometry.index.array), expected.slice(0, Math.max(0, count - 2) * 3));
      assert.ok(Array.from(object.geometry.attributes.normal.array).every(Number.isFinite));
    }
  }
});

test('separate vertex streams, colours, tangent handedness and all UV dimensions', () => {
  const source = `<geometry vertexcount="1"><vertexbuffer positions="true" normals="true" tangents="true" binormals="true" colours_diffuse="true" colours_specular="true"><vertex><position x="1" y="2" z="3"/><normal x="0" y="0" z="1"/><tangent x="1" y="0" z="0"/><binormal x="0" y="1" z="0"/><colour_diffuse value="1 0 0"/><colour_specular value="0 1 0 0.5"/></vertex></vertexbuffer><vertexbuffer texture_coords="4" texture_coord_dimensions_0="1" texture_coord_dimensions_1="float2" texture_coord_dimensions_2="half3" texture_coord_dimensions_3="colour"><vertex><texcoord u="0.1"/><texcoord u="0.2" v="0.3"/><texcoord u="0.4" v="0.5" w="0.6"/><texcoord u="1 0.5 0.25 1"/></vertex></vertexbuffer></geometry>`;
  const g = geometry(xml(source));
  assert.deepEqual(Array.from(g.attributes.position.array), [1, 2, 3]);
  for (const [name, size] of [['uv', 1], ['uv1', 2], ['uv2', 3], ['uv3', 4]]) { assert.equal(g.attributes[name].itemSize, size); assert.equal(g.attributes[name].count, 1); }
  assert.deepEqual(Array.from(g.attributes.tangent.array), [1, 0, 0, 1]);
  assert.equal(g.attributes.color.normalized, true);
  assert.deepEqual(Array.from(g.attributes.color.array), [255, 0, 0, 255]);
  assert.equal(g.attributes.ogreSpecular.getW(0), 127 / 255);
  assert.equal(g.attributes.uv3.normalized, true);
  assert.deepEqual(Array.from(g.attributes.uv3.array), [255, 127, 63, 255]);
  assert.equal(geometry(xml(geo.replace(' vertexcount="3"', ''))).attributes.position.count, 3);
  const defaultUV = geo.replace('positions="true"', 'positions="true" texture_coords="1"').replaceAll('</vertex>', '<texcoord u="0.5"/></vertex>');
  assert.equal(geometry(xml(defaultUV)).attributes.uv.itemSize, 2);
  assert.deepEqual(Array.from(geometry(xml(defaultUV)).attributes.uv.array), [0.5, 0, 0.5, 0, 0.5, 0]);
});

test('tangent_dimensions respects OGRE source width and reconstructs Three.js parity across streams', () => {
  const first = `<vertexbuffer positions="true" normals="true" tangents="true"><vertex><position x="0" y="0" z="0"/><normal x="0" y="0" z="1"/><tangent x="1" y="0" z="0" w="-1"/></vertex><vertex><position x="1" y="0" z="0"/><normal x="0" y="0" z="1"/><tangent x="1" y="0" z="0" w="1"/></vertex></vertexbuffer>`;
  const second = '<vertexbuffer binormals="true"><vertex><binormal x="0" y="1" z="0"/></vertex><vertex><binormal x="0" y="-1" z="0"/></vertex></vertexbuffer>';
  const source = `<geometry vertexcount="2">${first}${second}</geometry>`;
  assert.deepEqual(Array.from(geometry(xml(source)).attributes.tangent.array), [1, 0, 0, 1, 1, 0, 0, -1]);
  const four = source.replace('tangents="true"', 'tangents="true" tangent_dimensions="4"');
  assert.deepEqual(Array.from(geometry(xml(four)).attributes.tangent.array), [1, 0, 0, -1, 1, 0, 0, 1]);
  const withoutBinormal = `<geometry vertexcount="2">${first}</geometry>`;
  assert.deepEqual(Array.from(geometry(xml(withoutBinormal)).attributes.tangent.array), [1, 0, 0, 1, 1, 0, 0, 1]);
  const withoutW = four.replaceAll(' w="-1"', '').replaceAll(' w="1"', '');
  assert.equal(geometry(xml(withoutW)).attributes.tangent.getW(0), 1);
  for (const dimension of ['2', '5', 'three', '-1']) {
    assert.throws(() => geometry(xml(source.replace('tangents="true"', `tangents="true" tangent_dimensions="${dimension}"`))), dimension);
  }
});

test('half UVs follow OGRE rounding, flush subnormals and reject overflow', () => {
  const source = value => `<geometry vertexcount="1"><vertexbuffer positions="true" texture_coords="1" texture_coord_dimensions_0="half4"><vertex><position x="0" y="0" z="0"/><texcoord u="${value}" v="0.3333" w="-2" x="0.00001"/></vertex></vertexbuffer></geometry>`;
  assert.deepEqual(Array.from(geometry(xml(source('0.5'))).attributes.uv.array), [0.5, 0.333251953125, -2, 0]);
  for (const value of ['65520', '70000', '1e50']) assert.throws(() => geometry(xml(source(value))), value);
  assert.throws(() => geometry(xml(source('0.5').replace('u="0.5"', 'v="0.5"'))));
  assert.throws(() => geometry(xml(geo.replace('positions="true"', 'positions="true" texture_coords="1"').replaceAll('</vertex>', '<texcoord v="0"/></vertex>'))));
});

test('short and ubyte4 UVs retain OGRE unnormalized integer shader values', () => {
  for (const size of [1, 2, 3, 4]) {
    const tag = `<texcoord u="1" v="0.5" w="0.25" x="0"/>`;
    const source = `<geometry vertexcount="1"><vertexbuffer positions="true" texture_coords="1" texture_coord_dimensions_0="short${size}"><vertex><position x="0" y="0" z="0"/>${tag}</vertex></vertexbuffer></geometry>`;
    const uv = geometry(xml(source)).attributes.uv;
    assert.ok(uv.array instanceof Int16Array);
    assert.equal(uv.normalized, false);
    assert.equal(uv.itemSize, size);
    assert.deepEqual(Array.from(uv.array), [-1, 32767, 16383, 0].slice(0, size));
    for (const invalid of ['-0.01', '1.01', '1e309', 'oops']) {
      assert.throws(() => geometry(xml(source.replace('u="1"', `u="${invalid}"`))), `${size}: ${invalid}`);
    }
    assert.throws(() => geometry(xml(source.replace('u="1"', 'v="1"'))));
  }
  const bytes = '<geometry vertexcount="1"><vertexbuffer positions="true" texture_coords="1" texture_coord_dimensions_0="ubyte4"><vertex><position x="0" y="0" z="0"/><texcoord u="1" v="0.5" w="0.25" x="0"/></vertex></vertexbuffer></geometry>';
  const uv = geometry(xml(bytes)).attributes.uv;
  assert.ok(uv.array instanceof Uint8Array);
  assert.equal(uv.normalized, false);
  assert.deepEqual(Array.from(uv.array), [255, 128, 64, 0]);
  for (const invalid of ['-0.01', '1.01', 'oops']) assert.throws(() => geometry(xml(bytes.replace('u="1"', `u="${invalid}"`))), invalid);
});

test('packed-colour UV dialects parse OGRE RGBA strings and reject human input errors', () => {
  for (const type of ['colour', 'colour_argb', 'colour_abgr']) {
    const source = `<geometry vertexcount="2"><vertexbuffer positions="true" texture_coords="1" texture_coord_dimensions_0="${type}"><vertex><position x="0" y="0" z="0"/><texcoord u="1 0.5 0"/></vertex><vertex><position x="1" y="0" z="0"/><texcoord u="0 1 0.25 0.75"/></vertex></vertexbuffer></geometry>`;
    const uv = geometry(xml(source)).attributes.uv;
    assert.equal(uv.itemSize, 4);
    assert.equal(uv.normalized, true);
    assert.deepEqual(Array.from(uv.array), [255, 127, 0, 255, 0, 255, 63, 191]);
    assert.equal(uv.getY(0), 127 / 255);
    assert.equal(uv.getW(1), 191 / 255);
    for (const malformed of ['0 1', '0 1 0 1 0', '0 nope 1', '0 NaN 1', '0 1e309 1', '-0.1 0 1', '1.1 0 1', '']) {
      assert.throws(() => geometry(xml(source.replace('u="1 0.5 0"', `u="${malformed}"`))), `${type}: ${malformed}`);
    }
    assert.throws(() => geometry(xml(source.replace('u="1 0.5 0"', 'v="1 0.5 0"'))));
  }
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
    meshXML('', '<submesh/>'), meshXML('', submesh('', 'operationtype="nope"')),
    meshXML('<submeshnames><submeshname index="3" name="bad"/></submeshnames>'),
    meshXML('<extremes><submesh_extremes index="3"/></extremes>')
  ]) assert.throws(() => mesh(xml(source), context()), source);
});

test('mesh stream XML diagnoses typo fields at every nested level without rejecting valid DTD names', () => {
  const vertex = '<vertex><position x="0" y="0" z="0"/><normal x="0" y="0" z="1"/>' +
    '<tangent x="1" y="0" z="0" w="1"/><binormal x="0" y="1" z="0"/>' +
    '<colour_diffuse value="1 0 0 1"/><colour_specular value="0 1 0 1"/><texcoord u="0" v="0" w="0" x="0"/></vertex>';
  const full = `<geometry vertexcount="1"><vertexbuffer positions="true" normals="true" tangents="true" tangent_dimensions="4" binormals="true" colours_diffuse="true" colours_specular="true" texture_coords="1" ${Array.from({ length: 8 }, (_, i) => `texture_coord_dimensions_${i}="2"`).join(' ')}>${vertex}</vertexbuffer></geometry>`;
  const wrap = source => meshXML('', `<submesh usesharedvertices="false" operationtype="point_list">${source}</submesh>`);
  const valid = context();
  assert.equal(mesh(xml(wrap(full)), valid).objects[0].geometry.getAttribute('uv').count, 1);
  assert.deepEqual(valid.diagnostics, []);
  const legacy = full.replace('texture_coord_dimensions_0="2"', 'texture_coords_dimensions_0="3"');
  assert.equal(mesh(xml(wrap(legacy)), valid).objects[0].geometry.getAttribute('uv').itemSize, 3);
  const mixed = legacy.replace('texture_coords_dimensions_0="3"', 'texture_coord_dimensions_0="4" texture_coords_dimensions_0="3"');
  assert.equal(geometry(xml(mixed), undefined, valid).getAttribute('uv').itemSize, 4);
  assert.deepEqual(valid.diagnostics, []);
  const variants = [
    geo.replace('vertexcount="3"', 'vertexcount="3" vertexCount="3"'),
    geo.replace('</geometry>', '<geomat/></geometry>'),
    geo.replace('positions="true"', 'positions="true" positionz="true"'),
    geo.replace('</vertexbuffer>', '<vertx/></vertexbuffer>'),
    geo.replace('<vertex>', '<vertex idx="0">'),
    geo.replace('</vertex>', '<constructor/></vertex>'),
    geo.replace('<position x="0"', '<position xx="0" x="0"'),
    geo.replace('<position x="0" y="0" z="0"/>', '<position x="0" y="0" z="0"><oops/></position>'),
    ...['normal', 'tangent', 'binormal', 'colour_diffuse', 'colour_specular', 'texcoord']
      .map(tag => full.replace(`<${tag} `, `<${tag} typo="1" `))
  ];
  for (const source of variants) {
    const permissive = context();
    assert.equal(mesh(xml(wrap(source)), permissive).objects.length, 1);
    assert.equal(permissive.diagnostics.length, 1, source);
    assert.equal(permissive.diagnostics[0].code, 'E_UNSUPPORTED');
    const strict = context(); strict.strict = true;
    assert.throws(() => mesh(xml(wrap(source)), strict), { code: 'E_UNSUPPORTED' }, source);
  }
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

test('bone influences normalize, retain repeated IDs and reject invalid or missing influences', () => {
  const g = geometry(xml(geo)); assignments(xml(weights.replaceAll('weight="1"', 'weight="2"')), g);
  assert.deepEqual(Array.from(g.attributes.skinWeight.array), [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const zero = weights.replace('</boneassignments>', '<boneassignment vertexindex="0" boneindex="1" weight="0"/></boneassignments>');
  assignments(xml(zero), geometry(xml(geo)));
  const extra = '<vertexboneassignment vertexindex="0" boneindex="1" weight="1"/>';
  const repeated = geometry(xml(geo)); assignments(xml(weights.replace('</boneassignments>', extra.repeat(4) + '</boneassignments>')), repeated);
  assert.deepEqual(Array.from(repeated.attributes.skinIndex.array.slice(0, 4)), [1, 1, 1, 1]);
  assert.deepEqual(Array.from(repeated.attributes.skinWeight.array.slice(0, 4)), [0.25, 0.25, 0.25, 0.25]);
  for (const value of ['<boneassignments/>', weights.replace('vertexindex="0"', 'vertexindex="3"'), weights.replace('boneindex="0"', 'boneindex="65536"'), weights.replace('weight="1"', 'weight="-1"'), '<boneassignments><bad/></boneassignments>']) assert.throws(() => assignments(xml(value), geometry(xml(geo))));
  const shared = geo.replaceAll('geometry', 'sharedgeometry');
  assert.ok(mesh(xml(meshXML(shared + weights, `<submesh usesharedvertices="true">${face}</submesh>`)), context()).objects[0].geometry.hasAttribute('skinIndex'));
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
  assert.equal(mesh(xml(meshXML(shared + sp, `<submesh usesharedvertices="true">${face}</submesh><submesh usesharedvertices="true">${face}</submesh>`)), context()).objects[1].geometry.morphAttributes.position.length, 1);
  for (const bad of [
    poses.replace('index="0" x=', 'index="99" x='), poses.replace('target="submesh"', 'target="unknown"'), poses.replace('target="submesh"', 'target="mesh"'),
    poses + animation.replace('poseindex="0"', 'poseindex="4"'), animation.replace('type="pose"', 'type="unknown"'),
    animation.replace('time="0"', 'time="bad"'),
    poses + animation.replace('time="1"', 'time="NaN"'), poses + animation.replace('</animations>', morph.replace('<animations>', '')),
    morph.replace('<position x="0" y="0" z="2"/>', ''), animation.replace('<tracks>', '<baseinfo/><tracks>')
  ]) assert.throws(() => mesh(xml(meshXML(bad)), context()));
});

test('pose and morph animations may coexist on distinct geometry targets without rebasing absolute frames', () => {
  const initial = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const final = initial.replace('z="0"', 'z="3"');
  const poses = '<poses><pose target="submesh" index="0"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const poseTrack = '<track target="submesh" index="0" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="0"/></keyframe></keyframes></track>';
  const morphTrack = `<track target="submesh" index="1" type="morph"><keyframes><keyframe time="0">${initial}</keyframe><keyframe time="1">${final}</keyframe></keyframes></track>`;
  for (const reverse of [false, true]) for (const rebased of [false, true]) {
    const tracks = reverse ? morphTrack + poseTrack : poseTrack + morphTrack;
    const animation = `<animations><animation name="mixed" length="1">${rebased ? '<baseinfo basekeyframetime="0.5"/>' : ''}<tracks>${tracks}</tracks></animation></animations>`;
    const data = mesh(xml(meshXML(poses + animation, submesh() + submesh())), context());
    assert.equal(data.objects[0].geometry.morphTargetsRelative, true); assert.equal(data.objects[1].geometry.morphTargetsRelative, false);
    const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play(); mixer.update(0.5);
    const vertex = new THREE.Vector3(); data.objects[0].getVertexPosition(0, vertex); assert.equal(vertex.z, rebased ? 0.5 : 1);
    data.objects[1].getVertexPosition(0, vertex); assert.equal(vertex.z, 1.5, 'baseinfo must not subtract morph one-hot weights');
  }
  const unusedPose = poses.replace('index="0"><poseoffset', 'index="1"><poseoffset');
  const pure = `<animations><animation name="absolute" length="1"><tracks>${morphTrack}</tracks></animation></animations>`;
  const data = mesh(xml(meshXML(unusedPose + pure, submesh() + submesh())), context());
  assert.equal(data.objects[1].geometry.morphAttributes.position.length, 2, 'unused pose definitions do not pollute absolute morph slots');
  const conflict = `<animations><animation name="first" length="1"><tracks>${poseTrack}</tracks></animation><animation name="second" length="1"><tracks>${morphTrack.replace('index="1"', 'index="0"')}</tracks></animation></animations>`;
  for (const reverse of [false, true]) {
    const source = reverse ? conflict.replace(/(<animation name="first"[\s\S]*?<\/animation>)(<animation name="second"[\s\S]*?<\/animation>)/, '$2$1') : conflict;
    assert.throws(() => mesh(xml(meshXML(poses + source, submesh() + submesh())), context()), { code: 'E_FORMAT' });
  }
  const validBase = pure.replace('<tracks>', '<baseinfo baseanimationname="absolute" basekeyframetime="0"/><tracks>');
  const unused = mesh(xml(meshXML(unusedPose + validBase, submesh() + submesh())), context());
  assert.equal(unused.objects[1].geometry.morphAttributes.position.length, 2);
  const mixer = new THREE.AnimationMixer(unused.root); mixer.clipAction(unused.root.animations[0]).play(); mixer.update(0.5);
  const vertex = new THREE.Vector3(); unused.objects[1].getVertexPosition(0, vertex); assert.equal(vertex.z, 1.5);
  assert.throws(() => mesh(xml(meshXML(unusedPose.replace('z="2"', 'z="bad"') + pure, submesh() + submesh())), context()), { code: 'E_FORMAT' }, 'unused pose offsets still validate');
  const sharedPose = poses.replace('target="submesh" index="0"', 'target="mesh"');
  const sharedTrack = poseTrack.replace('target="submesh" index="0"', 'target="mesh"');
  const shared = geo.replaceAll('geometry', 'sharedgeometry');
  const clips = `<animations><animation name="shared" length="1"><tracks>${sharedTrack}</tracks></animation><animation name="dedicated" length="1"><tracks>${morphTrack.replace('index="1"', 'index="2"')}</tracks></animation></animations>`;
  const sharedData = mesh(xml(meshXML(shared + sharedPose + clips, `<submesh usesharedvertices="true">${face}</submesh><submesh usesharedvertices="true">${face}</submesh>` + submesh())), context());
  const sharedMixer = new THREE.AnimationMixer(sharedData.root); for (const clip of sharedData.root.animations) sharedMixer.clipAction(clip).play(); sharedMixer.update(0.5);
  for (const [index, z] of [[0, 1], [1, 1], [2, 1.5]]) { sharedData.objects[index].getVertexPosition(0, vertex); assert.equal(vertex.z, z); }
  assert.throws(() => mesh(xml(meshXML(shared + sharedPose + clips.replace('target="mesh"', 'target="submesh" index="2"'), `<submesh usesharedvertices="true">${face}</submesh><submesh usesharedvertices="true">${face}</submesh>` + submesh())), context()), { code: 'E_RANGE' }, 'cross-target pose references still reject');
});

test('pose baseinfo subtracts sampled reference only from explicit pose references, not absent keys', () => {
  const poses = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose><pose target="submesh"><poseoffset index="0" x="0" y="0" z="4"/></pose></poses>';
  const clip = (name, refs, base = '') => `<animation name="${name}" length="2">${base}<tracks><track target="submesh" type="pose"><keyframes>${refs.map((ref, i) => `<keyframe time="${i}">${ref}</keyframe>`).join('')}</keyframes></track></tracks></animation>`;
  for (const explicitZero of [false, true]) for (const reverse of [false, true]) {
    const target = clip('target', [explicitZero ? '<poseref poseindex="0" influence="0"/>' : '', '<poseref poseindex="0" influence="1"/>', ''], '<baseinfo baseanimationname="reference" basekeyframetime="0.5"/>');
    const reference = clip('reference', ['<poseref poseindex="0" influence="0"/><poseref poseindex="1" influence="1"/>', '<poseref poseindex="0" influence="1"/><poseref poseindex="1" influence="1"/>', '']);
    const data = mesh(xml(meshXML(poses + `<animations>${reverse ? reference + target : target + reference}</animations>`)), context());
    const current = data.root.animations.find(c => c.name === 'target'), original = data.root.animations.find(c => c.name === 'reference');
    assert.equal(current.tracks.length, 1, 'reference-only poses are never added to the target');
    assert.deepEqual(Array.from(current.tracks[0].values), [explicitZero ? -0.5 : 0, 0.5, 0]);
    assert.deepEqual(Array.from(original.tracks[0].values), [0, 1, 0], 'sampling does not mutate the reference clip');
    const mixer = new THREE.AnimationMixer(data.root), action = mixer.clipAction(current); action.play(); action.paused = true;
    for (const [time, z] of [[0, explicitZero ? -1 : 0], [0.5, explicitZero ? 0 : 0.5], [1, 1], [1.5, 0.5], [2, 0], [0.5, explicitZero ? 0 : 0.5]]) {
      action.time = time; mixer.update(0); const vertex = new THREE.Vector3(); data.objects[0].getVertexPosition(0, vertex); assert.equal(vertex.z, z);
    }
  }
  const self = clip('self', ['', '<poseref poseindex="0" influence="1"/>', ''], '<baseinfo basekeyframetime="1"/>');
  assert.deepEqual(Array.from(mesh(xml(meshXML(poses + `<animations>${self}</animations>`)), context()).root.animations[0].tracks[0].values), [0, 0, 0]);
});

test('vertex baseinfo requires a matching pose target even for tracks without references', () => {
  const poses = '<poses><pose target="submesh" index="0"><poseoffset index="0" x="0" y="0" z="2"/></pose><pose target="submesh" index="1"><poseoffset index="0" x="0" y="0" z="3"/></pose></poses>';
  const track = (index, refs) => `<track target="submesh" index="${index}" type="pose"><keyframes><keyframe time="0"/><keyframe time="1">${refs}</keyframe></keyframes></track>`;
  const clip = (name, tracks, base = '') => `<animation name="${name}" length="1">${base}<tracks>${tracks}</tracks></animation>`;
  const info = '<baseinfo baseanimationname="reference" basekeyframetime="0.5"/>';
  for (const reverse of [false, true]) for (const empty of [false, true]) {
    const current = clip('current', track(0, empty ? '' : '<poseref poseindex="0"/>'), info);
    const wrong = clip('reference', track(1, '<poseref poseindex="1"/>'));
    const source = meshXML(poses + `<animations>${reverse ? wrong + current : current + wrong}</animations>`, submesh() + submesh());
    assert.throws(() => mesh(xml(source), context()), { code: 'E_RANGE', message: '[E_RANGE] Missing pose base target' });
    const zero = clip('reference', track(0, ''));
    const data = mesh(xml(meshXML(poses + `<animations>${reverse ? zero + current : current + zero}</animations>`, submesh() + submesh())), context());
    const currentClip = data.root.animations.find(c => c.name === 'current');
    assert.equal(currentClip.tracks.length, empty ? 0 : 1);
    if (!empty) {
      assert.deepEqual(Array.from(currentClip.tracks[0].values), [0, 1], 'an empty matching reference track samples zero');
      const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(currentClip).play(); mixer.update(0.5);
      const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 1);
    }
    for (const invalid of [info.replace('reference', 'missing'), info.replace('0.5', 'bad'), info.replace('0.5', '1e100')]) {
      assert.throws(() => mesh(xml(meshXML(poses + `<animations>${clip('current', track(0, ''), invalid)}${zero}</animations>`, submesh() + submesh())), context()));
    }
  }
  const positions = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const morph = `<track target="submesh" type="morph"><keyframes><keyframe time="0">${positions}</keyframe></keyframes></track>`;
  for (const tracks of ['', morph]) {
    for (const invalid of [info.replace('reference', 'missing'), info.replace('0.5', 'bad'), info.replace('0.5', 'Infinity'), info.replace('0.5', '')]) {
      assert.throws(() => mesh(xml(meshXML(`<animations>${clip('current', tracks, invalid)}${clip('reference', '')}</animations>`)), context()), 'baseinfo names/numbers validate even without pose influences');
    }
    const data = mesh(xml(meshXML(`<animations>${clip('current', tracks, info.replace('0.5', '200'))}${clip('reference', '')}</animations>`)), context());
    assert.equal(data.root.animations.length, 2, 'unused morph/empty base time need not address a reference key');
    if (tracks) assert.deepEqual(Array.from(data.root.animations[0].tracks[0].values), [1]);
  }
});

test('zero-keyframe vertex tracks are no-ops but retain target, type, baseinfo and morph-normal policy', () => {
  const pose = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const track = type => `<track target="submesh" type="${type}"><keyframes/></track>`;
  const clip = (name, tracks, base = '', length = 1) => `<animation name="${name}" length="${length}">${base}<tracks>${tracks}</tracks></animation>`;
  const positions = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const normals = '<normal x="0" y="1" z="0"/>'.repeat(3);
  const active = `<track target="submesh" type="morph"><keyframes><keyframe time="0">${positions}${normals}</keyframe><keyframe time="1">${positions.replace('z="0"', 'z="2"')}${normals}</keyframe></keyframes></track>`;
  for (const type of ['pose', 'morph']) for (const length of [0, 1]) {
    const data = mesh(xml(meshXML(pose + `<animations>${clip('empty', track(type), '', length)}</animations>`)), { ...context(), strict: true });
    assert.equal(data.root.animations[0].tracks.length, 0); assert.equal(data.root.animations[0].duration, length);
    const base = Array.from(data.objects[0].geometry.attributes.position.array);
    const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play();
    for (const delta of [0, 0.5, 2]) { mixer.update(delta); const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.deepEqual(v.toArray(), [0, 0, 0]); }
    assert.deepEqual(Array.from(data.objects[0].geometry.attributes.position.array), base);
    assert.equal(data.objects[0].geometry.morphTargetsRelative, type === 'pose');
    if (type === 'pose') assert.equal(data.objects[0].geometry.morphAttributes.position.length, 1);
    else assert.equal(data.objects[0].geometry.morphAttributes.position, undefined, 'no zero-depth GPU morph channel is retained');
    for (const malformed of [track(type).replace('target="submesh"', 'target="unknown"'), track(type).replace('target="submesh"', 'target="mesh"'), track(type).replace('type=', 'index="9" type=')]) {
      assert.throws(() => mesh(xml(meshXML(`<animations>${clip('bad', malformed)}</animations>`)), context()));
    }
    assert.throws(() => mesh(xml(meshXML(`<animations>${clip('duplicates', track(type).repeat(2))}</animations>`)), context()), { code: 'E_FORMAT' });
  }
  for (const reverse of [false, true]) for (const finalEmpty of [false, true]) {
    const clips = [clip(finalEmpty ? 'aActive' : 'zActive', active), clip(finalEmpty ? 'zEmpty' : 'aEmpty', track('morph'))]; if (reverse) clips.reverse();
    const data = mesh(xml(meshXML(`<animations>${clips.join('')}</animations>`)), context());
    assert.equal(data.objects[0].geometry.morphAttributes.normal !== undefined, !finalEmpty, 'an empty morph track reports no normals to the name-ordered target policy');
    const mixer = new THREE.AnimationMixer(data.root), moving = data.root.animations.find(c => c.tracks.length), empty = data.root.animations.find(c => !c.tracks.length);
    mixer.clipAction(moving).play(); mixer.update(0.5); const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 1);
    mixer.stopAllAction(); mixer.clipAction(empty).play(); mixer.update(0.5); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 0);
  }
  for (const reverse of [false, true]) {
    const conflicting = [clip('emptyPose', track('pose')), clip('emptyMorph', track('morph'))]; if (reverse) conflicting.reverse();
    assert.throws(() => mesh(xml(meshXML(`<animations>${conflicting.join('')}</animations>`)), context()), { code: 'E_FORMAT' });
  }
  const reference = clip('reference', track('pose').replace('<keyframes/>', '<keyframes><keyframe time="0"/></keyframes>'));
  const info = '<baseinfo baseanimationname="reference" basekeyframetime="0"/>';
  assert.equal(mesh(xml(meshXML(`<animations>${clip('current', track('pose'), info)}${reference}</animations>`)), context()).root.animations[0].tracks.length, 0);
  const withoutKeys = clip('reference', track('pose'));
  assert.throws(() => mesh(xml(meshXML(`<animations>${clip('current', track('pose'), info)}${withoutKeys}</animations>`)), context()), { code: 'E_FORMAT', message: '[E_FORMAT] Pose base target has no keyframes' });
});

test('absolute morph normal channels require complete keyframes and stay aligned across position-only animations', () => {
  const positions = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const normals = '<normal x="0" y="1" z="0"/>'.repeat(3);
  const animation = (name, first, second) => `<animation name="${name}" length="1"><tracks><track target="submesh" type="morph"><keyframes><keyframe time="0">${positions}${first}</keyframe><keyframe time="1">${positions}${second}</keyframe></keyframes></track></tracks></animation>`;
  for (const [first, second] of [[normals, ''], ['', normals]]) {
    const data = mesh(xml(meshXML(`<animations>${animation('mixed', first, second)}</animations>`)), context());
    assert.equal(data.objects[0].geometry.morphAttributes.normal, undefined, 'one omitted frame disables track normal animation');
    assert.equal(data.objects[0].geometry.morphAttributes.position.length, 2);
    assert.deepEqual(Array.from(data.objects[0].geometry.attributes.normal.array), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  }
  for (const reverse of [false, true]) {
    const clips = [animation('aPositions', '', ''), animation('zNormals', normals, normals)]; if (reverse) clips.reverse();
    const data = mesh(xml(meshXML(`<animations>${clips.join('')}</animations>`)), context());
    const g = data.objects[0].geometry;
    assert.equal(g.morphAttributes.position.length, 4); assert.equal(g.morphAttributes.normal.length, 4);
    for (let slot = 0; slot < 4; slot++) {
      const animated = reverse ? slot < 2 : slot >= 2;
      assert.deepEqual(Array.from(g.morphAttributes.normal[slot].array), Array(3).fill(animated ? [0, 1, 0] : [0, 0, 1]).flat());
    }
    const baseSlot = reverse ? 2 : 0;
    assert.notEqual(g.morphAttributes.normal[baseSlot], g.attributes.normal);
    assert.notEqual(g.morphAttributes.normal[baseSlot].array, g.morphAttributes.normal[baseSlot + 1].array);
    g.morphAttributes.normal[baseSlot].setX(0, 3);
    assert.equal(g.attributes.normal.getX(0), 0); assert.equal(g.morphAttributes.normal[baseSlot + 1].getX(0), 0);
  }
  for (const invalid of [normals.replace('y="1"', 'y="bad"'), '<normal x="0" y="1" z="0"/>']) {
    assert.throws(() => mesh(xml(meshXML(`<animations>${animation('invalid', invalid, '')}</animations>`)), context()), 'ignored normal frames still validate');
  }
  const pointData = mesh(xml(meshXML(`<animations>${animation('aPositions', '', '')}${animation('zNormals', normals, normals)}</animations>`, submesh('', 'operationtype="point_list"'))), context());
  assert.equal(pointData.objects[0].geometry.attributes.normal, undefined);
  assert.deepEqual(Array.from(pointData.objects[0].geometry.morphAttributes.normal[0].array), Array(9).fill(0));
  assert.equal(pointData.objects[0].geometry.morphAttributes.normal.length, 4);
  for (const clips of [
    [animation('zPositions', '', ''), animation('aNormals', normals, normals)],
    [animation('aNormals', normals, normals), animation('zPositions', '', '')],
    [animation('😀Positions', '', ''), animation('Normals', normals, normals)]
  ]) {
    const data = mesh(xml(meshXML(`<animations>${clips.join('')}</animations>`)), context());
    assert.equal(data.objects[0].geometry.morphAttributes.normal, undefined, 'last UTF-8 animation target policy disables global normal channel independently of XML order');
  }
});

test('mesh vertex animation names and target handles cannot be duplicated', () => {
  const positions = '<position x="0" y="0" z="0"/><position x="1" y="0" z="0"/><position x="0" y="1" z="0"/>';
  const track = `<track target="submesh" type="morph"><keyframes><keyframe time="0">${positions}</keyframe></keyframes></track>`;
  const animation = `<animation name="duplicate" length="1"><tracks>${track}</tracks></animation>`;
  for (const clips of [animation + animation, animation.replace('</tracks>', `${track}</tracks>`)]) {
    assert.throws(() => mesh(xml(meshXML(`<animations>${clips}</animations>`)), context()), { code: 'E_FORMAT' });
  }
});

test('repeated pose references retain source interval multiplicity and first-match baseinfo', () => {
  const pose = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const clip = (name, refs, info = '') => `<animation name="${name}" length="1">${info}<tracks><track target="submesh" type="pose"><keyframes>${refs.map((row, i) => `<keyframe time="${i}">${row.map(value => `<poseref poseindex="0" influence="${value}"/>`).join('')}</keyframe>`).join('')}</keyframes></track></tracks></animation>`;
  const reference = clip('reference', [[0.25, 0.5], [1]]);
  const raw = mesh(xml(meshXML(pose + `<animations>${reference}</animations>`)), context());
  const mixer = new THREE.AnimationMixer(raw.root), action = mixer.clipAction(raw.root.animations[0]); action.play(); action.paused = true;
  for (const [time, influence] of [[0, 0.75], [0.5, 1.375], [0.75, 1.6875], [1, 1], [0.5, 1.375]]) {
    action.time = time; mixer.update(0); assert.equal(raw.objects[0].morphTargetInfluences[0], influence);
    const v = new THREE.Vector3(); raw.objects[0].getVertexPosition(0, v); assert.equal(v.z, 2 * influence);
  }
  for (const reverse of [false, true]) {
    const current = clip('current', [[0, 1], [2]], '<baseinfo baseanimationname="reference" basekeyframetime="0.5"/>');
    const data = mesh(xml(meshXML(pose + `<animations>${reverse ? reference + current : current + reference}</animations>`)), context());
    const track = data.root.animations.find(c => c.name === 'current').tracks[0];
    assert.deepEqual(Array.from(track.values), [-0.25, 1.375], 'baseinfo subtracts the first sampled reference from each duplicate');
    assert.equal(track.createInterpolant().evaluate(0.5)[0], 1.25);
    assert.deepEqual(Array.from(data.root.animations.find(c => c.name === 'reference').tracks[0].values), [0.75, 1]);
    const cloned = data.root.animations.find(c => c.name === 'current').clone(); assert.equal(cloned.tracks[0].createInterpolant().evaluate(0.5)[0], 1.25);
  }
  assert.throws(() => mesh(xml(meshXML(pose + `<animations>${clip('bad', [['bad', 1], [2]])}</animations>`)), context()), { code: 'E_FORMAT' });
});

test('pose baseinfo wraps beyond duration, preserves endpoint and clamps negative reference times', () => {
  const poses = '<poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="2"/></pose></poses>';
  const track = '<track target="submesh" type="pose"><keyframes><keyframe time="0"><poseref poseindex="0" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="0" influence="1"/></keyframe></keyframes></track>';
  const clip = (name, info = '', body = track, length = 1) => `<animation name="${name}" length="${length}">${info}<tracks>${body}</tracks></animation>`;
  for (const external of [false, true]) for (const reverse of [false, true]) for (const [time, base] of [[-1, 0], [0, 0], [0.5, 0.5], [1, 1], [1.5, 0.5], [2, 0], [2.25, 0.25], [16777216.25, 0]]) {
    const current = clip('current', `<baseinfo ${external ? 'baseanimationname="reference"' : ''} basekeyframetime="${time}"/>`), reference = external ? clip('reference') : '';
    const data = mesh(xml(meshXML(`${poses}<animations>${reverse ? reference + current : current + reference}</animations>`)), context());
    const rebased = data.root.animations.find(c => c.name === 'current'); assert.deepEqual(Array.from(rebased.tracks[0].values), [0 - base, 1 - base]);
    if (external) assert.deepEqual(Array.from(data.root.animations.find(c => c.name === 'reference').tracks[0].values), [0, 1]);
    const mixer = new THREE.AnimationMixer(data.root), action = mixer.clipAction(rebased); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
    const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 1 - 2 * base);
  }
  const zeroReference = clip('reference', '', track.replace(/<keyframe time="0">[\s\S]*?<\/keyframe>/, '').replace('time="1"', 'time="0"'), 0);
  const source = poses + `<animations>${clip('current', '<baseinfo baseanimationname="reference" basekeyframetime="20"/>')}${zeroReference}</animations>`;
  assert.deepEqual(Array.from(mesh(xml(meshXML(source)), context()).root.animations[0].tracks[0].values), [-1, 0]);
});

test('pose normal activation requires retained normals in every source pose, including unused targets', () => {
  const normal = '<pose target="submesh" index="0"><poseoffset index="0" x="0" y="0" z="1" nx="0" ny="1" nz="0"/></pose>';
  const animation = index => `<animations><animation name="move" length="1"><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="${index}"/></keyframe></keyframes></track></tracks></animation></animations>`;
  for (const reverse of [false, true]) for (const mode of ['normal', 'position', 'empty', 'discarded']) {
    const other = mode === 'normal' ? normal.replace('index="0"><poseoffset', 'index="1"><poseoffset')
      : mode === 'position' ? '<pose target="submesh" index="1"><poseoffset index="0" x="0" y="0" z="1"/></pose>'
        : mode === 'empty' ? '<pose target="submesh" index="1"/>' : '<pose target="submesh" index="1"><poseoffset index="0" x="0" y="0" z="0" nx="0" ny="0" nz="0"/></pose>';
    const data = mesh(xml(meshXML(`<poses>${reverse ? other + normal : normal + other}</poses>${animation(reverse ? 1 : 0)}`, submesh() + submesh())), context());
    assert.equal(data.objects[0].geometry.morphAttributes.normal !== undefined, mode === 'normal');
    if (mode === 'normal') assert.deepEqual(Array.from(data.objects[0].geometry.morphAttributes.normal[0].array), [0, 1, -1, 0, 0, 0, 0, 0, 0]);
    const mixer = new THREE.AnimationMixer(data.root); mixer.clipAction(data.root.animations[0]).play(); mixer.update(0.5);
    const v = new THREE.Vector3(); data.objects[0].getVertexPosition(0, v); assert.equal(v.z, 0.5);
    assert.deepEqual(Array.from(data.objects[0].geometry.attributes.normal.array), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  }
});

test('pose retained-offset filtering, overwrite and normal consistency follow native addVertex boundaries', () => {
  const offset = (z, normal = '') => `<poseoffset index="0" x="0" y="0" z="${z}"${normal}/>`;
  const parse = (offsets, attrs = '') => mesh(xml(meshXML(`<poses><pose target="submesh">${offsets}</pose></poses>`, submesh('', attrs))), context()).objects[0].geometry;
  for (const [z, expected] of [['0', 0], ['-0', 0], ['0.0005', 0], ['0.0009999999310821295', 0], ['0.001', Math.fround(0.001)], ['0.002', Math.fround(0.002)]]) {
    assert.equal(parse(offset(z)).morphAttributes.position[0].getZ(0), expected);
  }
  assert.equal(parse(offset(2) + offset(0)).morphAttributes.position[0].getZ(0), 2, 'discarded duplicates do not erase retained offsets');
  assert.equal(parse(offset(2) + offset(3)).morphAttributes.position[0].getZ(0), 3);
  assert.equal(parse(offset(0, ' nx="0" ny="0" nz="0"'), 'operationtype="point_list"').morphAttributes.normal, undefined, 'discarded normals do not require a base channel');
  const normals = ' nx="0" ny="1" nz="0"';
  assert.equal(parse(offset(0) + offset(1, normals)).morphAttributes.normal.length, 1);
  assert.equal(parse(offset(0, ' nx="0" ny="0" nz="0"') + offset(1)).morphAttributes.normal, undefined);
  for (const offsets of [offset(1) + offset(1, normals), offset(1, normals) + offset(1), offset(1, normals) + offset(0)]) {
    assert.throws(() => parse(offsets), { code: 'E_FORMAT', message: '[E_FORMAT] Inconsistent pose normal declarations' });
  }
  for (const malformed of [offset('1e100'), offset(0, ' nx="0" ny="1e100" nz="0"')]) assert.throws(() => parse(malformed), { code: 'E_RANGE' });
  assert.throws(() => parse(offset(0, ' nx="0" ny="bad" nz="0"')), { code: 'E_FORMAT' }, 'discardable data still validates numbers');
  const extremeBase = geo.replace('positions="true"', 'positions="true" normals="true"').replace(/(<position[^>]*\/>)/g, '$1<normal x="0" y="-3e38" z="0"/>');
  const overflow = meshXML(`<poses><pose target="submesh">${offset(0, ' nx="0" ny="3e38" nz="0"')}</pose></poses>`, `<submesh usesharedvertices="false">${extremeBase}${face}</submesh>`);
  assert.throws(() => mesh(xml(overflow), context()), { code: 'E_RANGE', message: '[E_RANGE] Pose normal delta overflows Float32' });
});

test('pose normals and baseinfo preserve per-vertex offsets and sampled reference weights', () => {
  const pose = '<pose target="submesh" name="p"><poseoffset index="0" x="0" y="0" z="1" nx="0" ny="1" nz="0"/></pose>';
  for (const missing of ['nx', 'ny', 'nz']) {
    const partial = pose.replace(` ${missing}="${missing === 'ny' ? 1 : 0}"`, '');
    assert.throws(() => mesh(xml(meshXML(`<poses>${partial}</poses>`)), context()), /Pose normal requires nx, ny and nz together/);
  }
  for (const lone of ['nx', 'ny', 'nz']) {
    const partial = pose.replace(/ n[xyz]="[01]"/g, '').replace('/>', ` ${lone}="0"/>`);
    assert.throws(() => mesh(xml(meshXML(`<poses>${partial}</poses>`)), context()), /Pose normal requires nx, ny and nz together/);
  }
  assert.throws(() => mesh(xml(meshXML(`<poses>${pose.replace(' nx="0"', ' nx=""')}</poses>`)), context()), /Invalid number nx/);
  const poses = `<poses><pose target="submesh"/>${pose}<pose target="submesh"/></poses>`;
  const anim = '<animations><animation name="a" length="1"><baseinfo basekeyframetime="0.5"/><tracks><track target="submesh" type="pose"><keyframes><keyframe time="0"><poseref poseindex="1" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="1" influence="1"/></keyframe></keyframes></track></tracks></animation></animations>';
  const data = mesh(xml(meshXML(poses + anim)), context());
  assert.equal(data.objects[0].geometry.morphAttributes.normal, undefined, 'empty poses disable source-wide pose normals');
  assert.deepEqual(Array.from(data.root.animations[0].tracks[0].values), [-0.5, 0.5]);
  assert.throws(() => mesh(xml(meshXML(poses + anim.replace('basekeyframetime="0.5"', 'basekeyframetime="1e100"'))), context()));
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
