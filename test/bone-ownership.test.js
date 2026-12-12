import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { xml, geo, face, meshXML, submesh, weights, skeletonXML, transport } from './helpers.js';

const shared = geo.replaceAll('geometry', 'sharedgeometry');
const sharedSub = body => `<submesh usesharedvertices="true">${face}${body}</submesh>`;

test('shared submeshes reject private bone assignments instead of overriding source root ownership', async t => {
  const requests = transport(t, { 'body.skeleton.xml': skeletonXML() });
  for (const strict of [false, true]) for (const rootWeights of ['', weights]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const own of [weights, '<boneassignments><vertexboneassignment vertexindex="0" boneindex="0" weight="0"/></boneassignments>']) {
      const source = meshXML(shared + rootWeights + '<skeletonlink name="body.skeleton"/>', sharedSub(own));
      assert.throws(() => loader.parse(source), { code: 'E_FORMAT' });
      const before = requests.length; await assert.rejects(loader.parseAsync(source, 'body.mesh'), { code: 'E_FORMAT' }); assert.equal(requests.length, before);
    }
    const good = meshXML(shared + weights + '<skeletonlink name="body.skeleton"/>', sharedSub('<boneassignments/>'));
    const node = xml(good), snapshot = node.toString();
    for (const root of [loader.parse(node.ownerDocument).mesh, await loader.parseAsync(node.ownerDocument, 'body.mesh')]) {
      const object = root.children.find(child => child.geometry);
      assert.equal(object.geometry.attributes.skinWeight.getX(0), 1);
      if (object.isSkinnedMesh) {
        object.skeleton.bones[0].position.x = 1; root.updateMatrixWorld(true); object.skeleton.update();
        assert.equal(object.getVertexPosition(0, new THREE.Vector3()).x, 1);
      }
    }
    assert.equal(node.toString(), snapshot);
  }
});

test('empty source bone blocks are unweighted no-ops for dedicated and shared geometry, including root placeholders', async () => {
  for (const strict of [false, true]) for (const useShared of [false, true]) for (const rootEmpty of [false, true]) for (const ownEmpty of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = meshXML((useShared ? shared : '') + (rootEmpty ? '<boneassignments/>' : ''), useShared ? sharedSub(ownEmpty ? '<boneassignments/>' : '') : submesh(ownEmpty ? '<boneassignments/>' : ''));
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      assert.equal(root.children.length, 1); assert.equal(root.children[0].isSkinnedMesh, undefined);
      assert.equal(root.children[0].geometry.hasAttribute('skinIndex'), false); assert.equal(root.children[0].geometry.hasAttribute('skinWeight'), false);
      assert.equal(root.children[0].getVertexPosition(0, new THREE.Vector3()).x, 0);
    }
  }
});
