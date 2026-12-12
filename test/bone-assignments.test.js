import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { assignments, geometry } from '../src/geometry.js';
import { xml, geo, meshXML, submesh, transport, skeletonXML, bone } from './helpers.js';

const block = entries => `<boneassignments>${entries.map(([b, w]) => `<vertexboneassignment vertexindex="0" boneindex="${b}" weight="${w}"/>`).join('')}<vertexboneassignment vertexindex="1" boneindex="0" weight="1"/><vertexboneassignment vertexindex="2" boneindex="0" weight="1"/></boneassignments>`;

test('omitted XML bone weights are source zero, not DTD default one, without replacing attributes on failure', () => {
  for (const tag of ['vertexboneassignment', 'boneassignment']) {
    const input = xml(block([[0, 1]]).replace('<vertexboneassignment vertexindex="0"', `<${tag} vertexindex="0"`).replace('</boneassignments>', `<${tag} vertexindex="0" boneindex="1"/></boneassignments>`));
    const original = input.toString(), geom = geometry(xml(geo));
    assignments(input, geom);
    assert.deepEqual(Array.from(geom.attributes.skinIndex.array.slice(0, 4)), [0, 0, 0, 0]);
    assert.deepEqual(Array.from(geom.attributes.skinWeight.array.slice(0, 4)), [1, 0, 0, 0]);
    assert.equal(input.toString(), original);
    const before = [geom.attributes.skinIndex, geom.attributes.skinWeight];
    for (const value of [null, '', 'oops', 'NaN', 'Infinity', '-1', '3e39']) {
      const bad = xml(block([[0, 1]]).replace('weight="1"', value === null ? '' : `weight="${value}"`));
      assert.throws(() => assignments(bad, geom), { code: value === null || ['', 'oops', 'NaN', 'Infinity'].includes(value) ? 'E_FORMAT' : 'E_RANGE' });
      assert.deepEqual([geom.attributes.skinIndex, geom.attributes.skinWeight], before);
    }
  }
});

test('public XML absent-weight entries do not deform skinning, and invalid corrected input retries before dependency I/O', async t => {
  const requests = transport(t, { 'body.skeleton.xml': skeletonXML('', bone(0, 'rest') + bone(1, 'moving')) });
  for (const strict of [false, true]) for (const shared of [false, true]) for (const tag of ['vertexboneassignment', 'boneassignment']) {
    const weights = `<boneassignments>${[0, 1, 2].map(v => `<${tag} vertexindex="${v}" boneindex="1"/><${tag} vertexindex="${v}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
    const source = shared ? meshXML(geo.replaceAll('geometry', 'sharedgeometry') + weights + '<skeletonlink name="body.skeleton"/>', '<submesh usesharedvertices="true"><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh>') : meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights));
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const token of [null, '', 'typo', 'NaN', 'Infinity', '-1', '3e39']) {
      const bad = source.replaceAll('weight="1"', token === null ? '' : `weight="${token}"`), before = requests.length;
      const code = token === null || ['', 'typo', 'NaN', 'Infinity'].includes(token) ? 'E_FORMAT' : 'E_RANGE';
      assert.throws(() => loader.parse(bad), { code });
      await assert.rejects(loader.parseAsync(bad, 'body.mesh'), { code });
      assert.equal(requests.length, before);
    }
    const document = xml(source).ownerDocument, original = document.toString();
    const parsed = loader.parse(document).mesh.children[0];
    assert.equal(parsed.geometry.attributes.skinWeight.getX(0), 1);
    assert.equal(parsed.geometry.attributes.skinIndex.getX(0), 0);
    const root = await loader.parseAsync(document, 'body.mesh'), skin = root.children.find(object => object.isSkinnedMesh);
    assert.equal(document.toString(), original);
    skin.skeleton.bones[1].position.x = 4;
    root.updateMatrixWorld(true); skin.skeleton.update();
    for (let v = 0; v < 3; v++) assert.equal(skin.getVertexPosition(v, new THREE.Vector3()).x, v === 1 ? 1 : 0);
    for (const moved of [true, false, true]) {
      skin.skeleton.bones[0].position.x = moved ? 1 : 0;
      root.updateMatrixWorld(true); skin.skeleton.update();
      assert.equal(skin.getVertexPosition(0, new THREE.Vector3()).x, moved ? 1 : 0);
    }
  }
});

test('source rationalisation preserves repeated bone entries and retained source order, removing earliest lowest ties', () => {
  for (const [entries, ids, weights] of [
    [[[0, 1], [0, 1], [1, 2]], [0, 0, 1, 0], [0.25, 0.25, 0.5, 0]],
    [[[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]], [1, 2, 3, 4], [0.25, 0.25, 0.25, 0.25]],
    [[[0, 2], [1, 5], [2, 1], [3, 4], [4, 3]], [0, 1, 3, 4], [Math.fround(2 / 14), Math.fround(5 / 14), Math.fround(4 / 14), Math.fround(3 / 14)]],
    [[[0, 1 + 2 ** -25], [1, 1], [2, 1], [3, 1], [4, 1]], [1, 2, 3, 4], [0.25, 0.25, 0.25, 0.25]],
    [[[0, 0.1], [1, 0.1], [2, 0.1]], [0, 1, 2, 0], [0.3333333134651184, 0.3333333134651184, 0.3333333134651184, 0]],
    [[[0, 1 + 2 ** -23]], [0, 0, 0, 0], [1 + 2 ** -23, 0, 0, 0]],
    [[[0, 1 + 2 ** -22]], [0, 0, 0, 0], [1, 0, 0, 0]]
  ]) {
    const geom = geometry(xml(geo)), input = xml(block(entries)), original = input.toString(); assignments(input, geom);
    assert.equal(input.toString(), original);
    assert.deepEqual(Array.from(geom.attributes.skinIndex.array.slice(0, 4)), ids);
    assert.deepEqual(Array.from(geom.attributes.skinWeight.array.slice(0, 4)), weights);
  }
  const geom = geometry(xml(geo));
  assignments(xml(block([[0, 1]])), geom);
  const before = [geom.attributes.skinIndex, geom.attributes.skinWeight];
  assert.throws(() => assignments(xml(block([[0, 3e38], [1, 3e38]])), geom), { code: 'E_RANGE' });
  assert.deepEqual([geom.attributes.skinIndex, geom.attributes.skinWeight], before);
});

test('public repeated and reduced XML bone assignments drive source weighted skinning for shared and dedicated vertices', async t => {
  const requests = transport(t, { 'body.skeleton.xml': skeletonXML('', Array.from({ length: 5 }, (_, i) => bone(i, `b${i}`)).join('')) });
  for (const strict of [false, true]) for (const shared of [false, true]) for (const repeated of [false, true]) {
    const entries = repeated ? [[0, 1], [0, 1], [1, 2]] : [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]];
    const source = shared ? meshXML(geo.replaceAll('geometry', 'sharedgeometry') + block(entries) + '<skeletonlink name="body.skeleton"/>', '<submesh usesharedvertices="true"><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh>')
      : meshXML('<skeletonlink name="body.skeleton"/>', submesh(block(entries)));
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const bad = source.replaceAll('weight="1"', 'weight="3e38"');
    assert.throws(() => loader.parse(bad), { code: 'E_RANGE' });
    const before = requests.length;
    await assert.rejects(loader.parseAsync(bad, 'body.mesh'), { code: 'E_RANGE' });
    assert.equal(requests.length, before, 'invalid weights reject before skeleton dependency I/O');
    const parsed = loader.parse(source).mesh;
    assert.equal(parsed.children[0].geometry.attributes.skinIndex.getX(0), repeated ? 0 : 1);
    const root = await loader.parseAsync(source, 'body.mesh'), skin = root.children.find(object => object.isSkinnedMesh);
    for (const b of skin.skeleton.bones) b.position.x = b.userData.index;
    root.updateMatrixWorld(true); skin.skeleton.update();
    assert.equal(skin.getVertexPosition(0, new THREE.Vector3()).x, repeated ? 0.5 : 2.5);
    for (const b of skin.skeleton.bones) b.position.x = 0;
    root.updateMatrixWorld(true); skin.skeleton.update(); assert.equal(skin.getVertexPosition(0, new THREE.Vector3()).x, 0);
  }
});
