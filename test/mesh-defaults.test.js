import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { xml, geo, face, meshXML, weights } from './helpers.js';

const sharedGeometry = geo.replaceAll('geometry', 'sharedgeometry').replaceAll('x="0"', 'x="-2"').replaceAll('x="1"', 'x="-1"');
const sub = flag => `<submesh${flag === undefined ? '' : ` usesharedvertices="${flag}"`}>${geo}${face}</submesh>`;

test('omitted shared-vertices flag selects dedicated data like the source reader, independently of shared geometry presence', async () => {
  for (const strict of [false, true]) for (const shared of [false, true]) for (const flag of [undefined, 'false', 'true']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = meshXML(shared ? sharedGeometry : '', sub(flag));
    if (flag === 'true' && !shared) {
      assert.throws(() => loader.parse(source), { code: 'E_FORMAT' });
      await assert.rejects(loader.parseAsync(source), { code: 'E_FORMAT' }); continue;
    }
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      const object = root.children[0], expected = flag === 'true' ? -2 : 0;
      assert.equal(object.geometry.attributes.position.getX(0), expected);
      assert.equal(object.userData.usesharedvertices, flag === 'true');
      const clone = root.clone(); clone.children[0].name = 'independent';
      assert.equal(clone.children[0].userData.usesharedvertices, flag === 'true'); assert.notEqual(object.name, 'independent');
    }
    const node = xml(source), snapshot = node.toString(); loader.parse(node.ownerDocument); await loader.parseAsync(node.ownerDocument); assert.equal(node.toString(), snapshot);
  }
});

test('omitted shared selection does not borrow root bone weights and supports dedicated pose motion after failure/retry', async () => {
  const pose = '<poses><pose target="submesh" index="0"><poseoffset index="0" x="1" y="0" z="0"/></pose></poses><animations><animation name="raise" length="1"><tracks><track target="submesh" index="0" type="pose"><keyframes><keyframe time="0"><poseref poseindex="0" influence="1"/></keyframe></keyframes></track></tracks></animation></animations>';
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const missing = meshXML(sharedGeometry, `<submesh>${face}</submesh>`);
    assert.throws(() => loader.parse(missing), { code: 'E_XML' });
    await assert.rejects(loader.parseAsync(missing), { code: 'E_XML' });
    for (const token of ['', 'yes', 'invalid']) {
      const malformed = meshXML(sharedGeometry, sub(token));
      assert.throws(() => loader.parse(malformed), { code: 'E_FORMAT' });
      await assert.rejects(loader.parseAsync(malformed), { code: 'E_FORMAT' });
    }
    const source = meshXML(sharedGeometry + weights + pose, sub(undefined));
    for (const root of [loader.parse(source).mesh, await loader.parseAsync(source)]) {
      const object = root.children[0]; assert.equal(object.geometry.hasAttribute('skinWeight'), false);
      const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0);
      assert.equal(object.getVertexPosition(0, new THREE.Vector3()).x, 1);
      mixer.stopAllAction(); assert.equal(object.getVertexPosition(0, new THREE.Vector3()).x, 0);
      mixer.clipAction(root.animations[0]).play(); mixer.update(0);
      assert.equal(object.getVertexPosition(0, new THREE.Vector3()).x, 1);
    }
  }
});
