import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, getOgreObjectByName } from '../OgreMaxLoader.js';
import { applyModelNamespace, adoptModelAnimations, rebuildModelAnimations, rememberModelName, validateObjectNamespaces } from '../src/model-namespace.js';
import { xml, transport, meshXML, submesh, weights, skeletonXML } from './helpers.js';

const animation = (name, length, x) => `<animations><animation name="${name}" length="${length}" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"/><keyframe time="${length}"><translation x="${x}"/></keyframe></animation></animations>`;

test('nested model names use one outer prefix including empty movable names across six families and independent instances', async t => {
  const families = ['<entity meshFile="empty.mesh"/>', '<light/>', '<camera><clipping near="1" far="100"/></camera>', '<plane><normal z="1"/></plane>', '<billboardSet><billboard/></billboardSet>', '<particleSystem file="emit"/>'];
  const files = { 'empty.mesh.xml': '<mesh><submeshes><submesh material="" usesharedvertices="false"><geometry vertexcount="0"/></submesh></submeshes></mesh>' };
  families.forEach((movable, index) => { files[`inner${index}.model`] = `<model name="unused">${movable}<node name="leaf"/>${animation('', 1, 2)}</model>`; files[`outer${index}.model`] = `<model><node name="nested" modelName="inner${index}.model"><position x="1"/></node></model>`; });
  const requests = transport(t, files);
  for (const strict of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const mode of ['ogre', 'three']) for (let index = 0; index < families.length; index++) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.sceneDialect = dialect; loader.lightingMode = mode;
    loader.adapters.particleSystem = () => { const child = new THREE.Group(); child.name = 'adapterOwned'; return child; };
    const root = await loader.parseAsync(`<scene><nodes><modelInstance name="A" modelName="outer${index}.model"><position x="-3"/></modelInstance><modelInstance name="B" modelName="outer${index}.model"><position x="3"/></modelInstance></nodes></scene>`, 'host.scene');
    assert.deepEqual(root.animations.map(clip => clip.name), ['A', 'B']);
    for (const prefix of ['A', 'B']) {
      const owner = getOgreObjectByName(root, `${prefix}nested`, 'node'), movable = getOgreObjectByName(root, prefix);
      assert.equal(movable.parent, owner); assert.equal(getOgreObjectByName(root, `${prefix}leaf`, 'node').parent, owner);
      assert.equal(root.getObjectByName(`${prefix}nestedleaf`), undefined);
      if (index === 5) assert.equal(movable.children[0].name, 'adapterOwned');
    }
    root.userData.updateOgre(0.5);
    assert.equal(getOgreObjectByName(root, 'Anested', 'node').position.x, 2);
    assert.equal(getOgreObjectByName(root, 'Bnested', 'node').position.x, 2);
    root.userData.disposeOgreAnimations();
  }
  assert.equal(requests.filter(request => request.url === 'inner0.model').length, 8, 'Each operation owns graphs; each pair shares source text');
});

test('nested root animations precede host declarations and nested children precede local children in shared-name creation', async t => {
  transport(t, {
    'inner.model': `<model name="discarded">${animation('shared', 1, 2)}<node name="innerChild">${animation('children', 2, 8)}</node></model>`,
    'outer.model': `<model><node name="nested" modelName="inner.model"><position x="1"/>${animation('shared', 4, 40)}<node name="localChild">${animation('children', 5, 50)}</node></node></model>`
  });
  for (const strict of [false, true]) for (const prefix of ['A', '__proto__']) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const root = await loader.parseAsync(`<scene><nodes><modelInstance name="${prefix}" modelName="outer.model"/></nodes></scene>`, 'host.scene');
    assert.deepEqual(root.animations.map(clip => [clip.name, clip.duration]), [[`${prefix}shared`, 1], [`${prefix}children`, 2]]);
    const owner = getOgreObjectByName(root, `${prefix}nested`, 'node');
    assert.deepEqual(owner.children.map(child => child.name), [`${prefix}innerChild`, `${prefix}localChild`]);
    root.userData.updateOgre(0.5);
    assert.equal(owner.position.x, 1); assert.equal(getOgreObjectByName(root, `${prefix}innerChild`, 'node').position.x, 2);
    assert.equal(getOgreObjectByName(root, `${prefix}localChild`, 'node').position.x, 0);
    root.userData.updateOgre(1); assert.equal(owner.position.x, 2);
    root.userData.disposeOgreAnimations();
  }
});

test('assembled model/node/movable collisions reject in both policies, preserve borrowed state and support corrected retry', async t => {
  transport(t, {
    'leaf.model': '<model><node name="shared"/><plane name="surface"><normal z="1"/></plane></model>',
    'empty.model': '<model><camera/><plane><normal z="1"/></plane></model>',
    'double.model': '<model><node name="left" modelName="leaf.model"/><node name="right" modelName="leaf.model"/></model>',
    'valid.model': '<model><plane material="borrowed"><normal z="1"/></plane></model>'
  });
  const cases = [
    '<modelInstance name="A" modelName="double.model"/>',
    '<modelInstance name="A" modelName="empty.model"/>',
    '<modelInstance name="A" modelName="leaf.model"/><node name="Ashared"/>',
    '<modelInstance name="A" modelName="leaf.model"/><node><light name="Asurface"/></node>'
  ];
  for (const strict of [false, true]) for (const declaration of cases) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const borrowed = new THREE.MeshBasicMaterial(); loader.materials.set('borrowed', borrowed); let disposed = 0;
    borrowed.addEventListener('dispose', () => disposed++);
    await assert.rejects(loader.parseAsync(`<scene><nodes>${declaration}</nodes></scene>`, 'host.scene'), { code: 'E_FORMAT' });
    const corrected = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="valid.model"/></nodes></scene>', 'host.scene');
    assert.equal(getOgreObjectByName(corrected, 'A').material, borrowed); assert.equal(disposed, 0);
  }
});

test('referenced child animations precede host-node animations, including retained deep-reference bridge acceptance', async t => {
  transport(t, {
    'innerChild.model': `<model><node name="child">${animation('shared', 1, 2)}</node></model>`,
    'middle.model': `<model modelName="innerChild.model"><node name="local"/>${animation('shared', 4, 40)}</model>`,
    'outer.model': `<model><node name="nested" modelName="middle.model">${animation('shared', 8, 80)}</node></model>`,
    'host.scene': '<scene><nodes><modelInstance name="A" modelName="outer.model"/></nodes></scene>'
  });
  for (const loaded of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = true;
    const root = loaded ? await loader.load('host.scene') : await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="outer.model"/></nodes></scene>', 'host.scene');
    assert.deepEqual(root.animations.map(clip => [clip.name, clip.duration]), [['Ashared', 1]]);
    root.userData.updateOgre(0.5);
    assert.equal(getOgreObjectByName(root, 'Achild', 'node').position.x, 1);
    assert.equal(getOgreObjectByName(root, 'Anested', 'node').position.x, 0);
    assert.equal(getOgreObjectByName(root, 'Alocal', 'node').parent, getOgreObjectByName(root, 'Anested', 'node'));
    root.userData.disposeOgreAnimations();
  }
});

test('namespace operations preserve native resource identities and clips, and native/opaque/prototype categories are excluded', () => {
  const root = new THREE.Group(), owner = new THREE.Group(), resource = new THREE.Group(); root.add(owner); owner.add(resource);
  rememberModelName(xml('<node name="leaf"/>'), owner); resource.name = 'resource';
  const nativeClip = new THREE.AnimationClip('native', 1, []); root.animations = [nativeClip];
  adoptModelAnimations(new THREE.Group(), owner); rebuildModelAnimations(root); applyModelNamespace(root, 'A');
  assert.equal(owner.name, 'Aleaf'); assert.equal(resource.name, 'resource'); assert.equal(root.animations[0], nativeClip); assert.equal(nativeClip.name, 'native');
  for (const tag of [undefined, 'mesh', 'constructor', '__proto__', 'terrainPage']) {
    resource.name = 'Aleaf'; resource.userData.ogre = { tag }; validateObjectNamespaces(root);
  }
  for (const tag of ['node', 'modelInstance', 'entity', 'light', 'camera', 'plane', 'billboardSet', 'particleSystem']) {
    const a = new THREE.Group(), b = new THREE.Group(); a.name = b.name = 'same'; a.userData.ogre = b.userData.ogre = { tag }; root.add(a, b);
    assert.throws(() => validateObjectNamespaces(root), { code: 'E_FORMAT' }); a.name = b.name = ''; validateObjectNamespaces(root); root.remove(a, b);
  }
});

test('standalone sync/async model naming uses empty base without generated particle labels or resource renaming', async t => {
  transport(t, {});
  const source = '<model name="root"><node name="child"><particleSystem file="emit"/></node></model>';
  for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(); loader.adapters.particleSystem = () => new THREE.Group();
    const root = asynchronous ? await loader.parseAsync(source) : loader.parse(source).model;
    assert.equal(getOgreObjectByName(root, '').name, ''); assert.equal(root.getObjectByName('child').children[0].name, '');
  }
});

test('actual skinned model instances keep source bone and resource clip names with independent native playback', async t => {
  transport(t, {
    'rig.model': '<model><entity name="actor" meshFile="rig.mesh"/></model>',
    'rig.mesh.xml': meshXML('<skeletonlink name="rig.skeleton"/>', submesh(weights)),
    'rig.skeleton.xml': skeletonXML('<animations><animation name="native" length="1"><tracks><track bone="root"><keyframes><keyframe time="0"><translate x="0"/></keyframe><keyframe time="1"><translate x="2"/></keyframe></keyframes></track></tracks></animation></animations>')
  });
  const loader = new OgreMaxLoader(); loader.strict = true;
  const root = await loader.parseAsync('<scene><nodes><modelInstance name="A" modelName="rig.model"/><modelInstance name="B" modelName="rig.model"/></nodes></scene>', 'host.scene');
  const holders = ['Aactor', 'Bactor'].map(name => getOgreObjectByName(root, name));
  const meshes = holders.map(holder => { let result; holder.traverse(object => { if (object.isSkinnedMesh) result = object; }); return result; });
  assert.deepEqual(meshes.map(mesh => mesh.skeleton.bones[0].name), ['root', 'root']);
  assert.notEqual(meshes[0].skeleton.bones[0], meshes[1].skeleton.bones[0]);
  assert.deepEqual(root.animations.map(clip => clip.name), ['native', 'native']);
  assert.notEqual(root.animations[0], root.animations[1]);
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(root.animations[0]).play(); mixer.update(0.5);
  root.updateMatrixWorld(true); meshes.forEach(mesh => mesh.skeleton.update());
  assert.equal(meshes[0].getVertexPosition(0, new THREE.Vector3()).x, 1);
  assert.equal(meshes[1].getVertexPosition(0, new THREE.Vector3()).x, 0);
  mixer.stopAllAction(); mixer.uncacheRoot(root);
});
