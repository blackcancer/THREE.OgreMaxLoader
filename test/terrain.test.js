import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { registerTerrainComposite, updateTerrainComposite } from '../src/terrain-composite.js';
import { registerTerrainLOD, updateTerrainLOD } from '../src/terrain-lod.js';

test('terrain group XML places binary-adapted pages on the OGRE X/-Z grid', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  let calls = 0;
  loader.adapters.terrain = request => {
    assert.deepEqual(request.terrainGroup, { size: 513, worldSize: 100 });
    assert.ok(Object.isFrozen(request.terrainGroup));
    calls++; return new THREE.Group();
  };
  const source = contents => `<scene><terrainGroup size="513" worldSize="100">${contents}</terrainGroup></scene>`;
  const root = await loader.parseAsync(source('<terrain x="-2" y="3" dataFile="a.dat"/><terrain x="1" y="-1" dataFile="b.dat"/>'));
  const group = root.getObjectByName('terrainGroup');
  assert.equal(calls, 2);
  assert.deepEqual(group.children.map(page => page.position.toArray()), [[-200, 0, -300], [100, 0, 100]]);
  assert.equal(group.children[0].children.length, 1);
  loader.convertCoordinates = true;
  const converted = await loader.parseAsync(source('<terrain x="-2" y="3" dataFile="a.dat"/>').replace('<scene>', '<scene upAxis="z" unitsPerMeter="100">'));
  const position = converted.getObjectByName('terrainGroup').children[0].getWorldPosition(new THREE.Vector3());
  assert.ok(position.distanceTo(new THREE.Vector3(-2, -3, 0)) < 1e-12);
  const limit = loader.parse(source('<terrain x="32767" y="-32768" dataFile="limit.dat"/>')).scene;
  assert.deepEqual(limit.getObjectByName('terrainGroup').children[0].position.toArray(), [3276700, 0, 3276800]);
  for (const page of ['<bad/>', '<terrain x="0" y="0"/>', '<terrain x="1.5" y="0"/>', '<terrain x="0" y="1.5"/>', '<terrain x="32768" y="0" dataFile="a"/>', '<terrain x="0" y="-32769" dataFile="a"/>', '<terrain x="0" y="0" dataFile="a"/><terrain x="0" y="0" dataFile="b"/>']) assert.throws(() => loader.parse(source(page)));
  for (const size of [1, 4, 65537]) assert.throws(() => loader.parse(source('').replace('size="513"', `size="${size}"`)));
  assert.throws(() => loader.parse(source('').replace('worldSize="100"', 'worldSize="0"')));
  for (const [x, y] of [[2, 0], [0, 2]]) assert.throws(() => loader.parse(source(`<terrain x="${x}" y="${y}" dataFile="a"/>`).replace('worldSize="100"', 'worldSize="1e39"')));
});

test('terrain XML rejects or diagnoses misspelled page, group and nested fields', () => {
  const loader = new OgreMaxLoader();
  const sources = [
    '<scene><terrainGroup size="513" worldSize="100" worldsize="50"/></scene>',
    '<scene><terrainGroup size="513" worldSize="100"><terrain x="0" y="0" dataFile="a.dat" datafile="b.dat"/></terrainGroup></scene>',
    '<scene><terrain dataFile="a.dat"><dataFile name="b.dat"/></terrain></scene>',
    '<scene><terrain dataFile="a.dat" renderqueue="main"/></scene>',
    '<scene><terrainGroup size="513" worldSize="100"><terrain x="0" y="0" dataFile="a.dat" renderQueue="main"/></terrainGroup></scene>'
  ];
  for (const source of sources) {
    loader.strict = false;
    loader.parse(source);
    assert.equal(loader.diagnostics.filter(d => d.code === 'E_UNSUPPORTED').length, 1);
    loader.strict = true;
    assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' });
  }
  assert.doesNotThrow(() => loader.parse('<scene><terrain/></scene>'));
  assert.throws(() => loader.parse('<scene><terrainGroup size="513" worldSize="100"><terrain x="0" y="0"/></terrainGroup></scene>'));
  assert.doesNotThrow(() => loader.parse('<scene><terrain dataFile="a.dat"/></scene>'));
  assert.throws(() => loader.parse('<scene><terrain dataFile="a.dat" renderQueue="not-a-queue"/></scene>'));
});

test('standalone OgreMax terrain without a dataFile is a valid empty world geometry', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true; loader.resourceMode = 'adapter';
  for (const dataFile of ['', ' dataFile=""']) {
    const scene = await loader.parseAsync(`<scene><terrain${dataFile} renderQueue="worldgeometry2"><userData>empty world</userData></terrain></scene>`);
    const holder = scene.getObjectByName('terrain');
    assert.ok(holder);
    assert.equal(holder.children.length, 0);
    assert.equal(holder.userData.ogreTerrainRenderOrder, 75 * 65536);
  }
  assert.throws(() => loader.parse('<scene><terrain renderQueue="misspelled"/></scene>'));
});

test('standalone OgreMax terrain applies its XML rotation and render queue to adapted content', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  loader.adapters.terrain = () => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    return group;
  };
  const scene = await loader.parseAsync('<scene><terrain dataFile="world.cfg" renderQueue="worldgeometry2"><rotation axisX="0" axisY="1" axisZ="0" angle="1.5707963267948966"/></terrain></scene>');
  const holder = scene.getObjectByName('terrain');
  const graph = holder.children[0];
  assert.ok(holder.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.fround(Math.PI / 2))) < 1e-12);
  assert.equal(graph.renderOrder, 75 * 65536);
  assert.equal(graph.children[0].renderOrder, 75 * 65536);
});

test('terrain only applies source standalone rotations, never unsupported or group-page transforms', async () => {
  for (const dialect of ['ogremax', 'dotscene']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
    loader.adapters.terrain = () => new THREE.Group();
    const unsupported = '<position x="99"/><translate y="88"/><translation z="77"/><scale x="3"/><rotate angleX="0.4"/>';
    const document = `<scene><terrain dataFile="world.cfg" visible="false">${unsupported}<rotation angleX="0.7"/><rotation angleX="0.4"/></terrain></scene>`;
    for (const root of [loader.parse(document).scene, await loader.parseAsync(document)]) {
      const holder = root.getObjectByName('terrain');
      assert.deepEqual(holder.position.toArray(), [0, 0, 0]); assert.deepEqual(holder.scale.toArray(), [1, 1, 1]);
      assert.equal(holder.visible, true, 'unsupported visibility must not hide adapted terrain');
      assert.ok(holder.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4)) < 1e-7, 'OgreMax terrain rotations are radians and last-write under either surrounding dialect');
      assert.ok(holder.userData.ogre.children.some(child => child.tag === 'position'), 'source metadata retains unsupported input');
    }
    const grouped = await loader.parseAsync(`<scene><terrainGroup size="513" worldSize="100"><terrain x="1" y="2" dataFile="page.dat">${unsupported}<rotation angleX="0.4"/></terrain></terrainGroup></scene>`);
    const page = grouped.getObjectByName('terrainGroup').children[0];
    assert.deepEqual(page.position.toArray(), [100, 0, -200]); assert.deepEqual(page.scale.toArray(), [1, 1, 1]); assert.deepEqual(page.quaternion.toArray(), [0, 0, 0, 1]);
    loader.strict = true;
    await assert.rejects(loader.parseAsync(document), { code: 'E_UNSUPPORTED' });
  }
});

test('standalone terrain validates every rotation including values overwritten later', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  let calls = 0;
  loader.adapters.terrain = () => { calls++; return new THREE.Group(); };
  for (const rotations of [
    '<rotation angleX="invalid"/><rotation angleX="0.4"/>',
    '<rotation angleX="0.4"/><rotation angleX="Infinity"/>',
    '<rotation axisX="NaN" angle="0.4"/><rotation/>'
  ]) {
    const source = `<scene><terrain dataFile="world.cfg">${rotations}</terrain></scene>`;
    assert.throws(() => loader.parse(source));
    await assert.rejects(loader.parseAsync(source));
  }
  assert.equal(calls, 0, 'invalid standalone rotation fails before adapter I/O');
  const result = await loader.parseAsync('<scene><terrain dataFile="world.cfg"><rotation angleX="0.4"/><rotation/></terrain></scene>');
  assert.deepEqual(result.getObjectByName('terrain').quaternion.toArray(), [0, 0, 0, 1], 'empty final rotation resets orientation');
  assert.equal(calls, 1);
});

test('terrain rotation grammar checks overwritten and nested fields before adapters', async () => {
  const loader = new OgreMaxLoader(); let calls = 0;
  loader.adapters.terrain = () => { calls++; return new THREE.Group(); };
  const invalid = [
    '<rotation anglex="0.4"/>', '<rotation axisx="1"/>',
    '<rotation qW="1"/>', '<rotation><Axis x="1"/></rotation>',
    '<rotation><axis x="1" yy="0"/></rotation>',
    '<rotation><axis x="1"/><angle value="0.4" Value="0.5"/></rotation>',
    '<rotation><axis x="1"><extra/></axis></rotation>',
    '<rotation><axis x="1"/><angle value="0.4"><extra/></angle></rotation>'
  ];
  for (const dialect of ['ogremax', 'dotscene']) {
    loader.sceneDialect = dialect;
    for (const rotation of invalid) {
      // Valid final value must not conceal an earlier misspelled block.
      const xml = `<scene><terrain dataFile="world.cfg">${rotation}<rotation/></terrain></scene>`;
      loader.strict = true;
      assert.throws(() => loader.parse(xml), { code: 'E_UNSUPPORTED' });
      await assert.rejects(loader.parseAsync(xml), { code: 'E_UNSUPPORTED' });
      assert.equal(calls, 0);
      loader.strict = false;
      const root = loader.parse(xml).scene;
      assert.equal(loader.diagnostics.filter(d => d.code === 'E_UNSUPPORTED').length, 1);
      assert.equal(root.getObjectByName('terrain').userData.ogre.children[0].tag, 'rotation');
    }
    loader.strict = true;
    const source = '<scene><terrain dataFile="world.cfg"><rotation qx="0" qy="0" qz="0" qw="1"/><rotation axisX="1" axisY="0" axisZ="0" angle="0.4"/><rotation angleX="0.4" angleY="0" angleZ="0" order="XYZ"/><rotation><axis x="1" y="0" z="0"/><angle value="0.4"/></rotation></terrain></scene>';
    const root = await loader.parseAsync(source);
    assert.ok(root.getObjectByName('terrain').quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4)) < 1e-7);
    calls = 0;
  }
});

test('XML terrain composite distance selects decoded materials using source sphere distance', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  let detail, composite, mesh;
  loader.adapters.terrain = request => {
    assert.equal(request.terrainGroup.compositeMapDistance, 4);
    detail = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    composite = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    const object = new THREE.Group();
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(), detail); object.add(mesh);
    return { object, terrainComposite: [{ mesh, origin: object, radius: 3, detail, composite }] };
  };
  const root = await loader.parseAsync('<scene><terrainGroup size="3" worldSize="100" tuningCompositeMapDistance="4"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>');
  const camera = new THREE.PerspectiveCamera(); camera.position.x = 100;
  const render = (z, bias) => {
    camera.position.z = z; camera.userData.ogreLodBias = bias;
    root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    root.onBeforeRender({}, root, camera);
  };
  render(4.99); assert.equal(mesh.material, detail);
  render(5); assert.equal(mesh.material, composite, '25 - 9 = 16, exact equality selects composite');
  render(5, 2); assert.equal(mesh.material, detail, 'LOD bias divides squared distance');
  render(10); assert.equal(mesh.material, composite);
  render(0); assert.equal(mesh.material, detail, 'inside bounding sphere clamps distance to zero');
  assert.throws(() => render(5, 0)); assert.equal(mesh.material, detail, 'invalid input preserves prior material');
});

test('terrain composite XML validates integer limits before binary decoding and requires decoded techniques', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true; let calls = 0;
  loader.adapters.terrain = () => { calls++; return new THREE.Group(); };
  const source = distance => `<scene><terrainGroup size="3" worldSize="2" tuningCompositeMapDistance="${distance}"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>`;
  for (const value of ['', 'NaN', 'Infinity', '1.5', '2147483648', '-2147483649']) {
    assert.throws(() => loader.parse(source(value)));
    await assert.rejects(loader.parseAsync(source(value)));
  }
  assert.equal(calls, 0);
  for (const distance of [0, -4, 2147483647, -2147483648]) {
    assert.doesNotThrow(() => loader.parse(source(distance)));
    await assert.rejects(loader.parseAsync(source(distance)), { code: 'E_ADAPTER' }, 'XML threshold must not be ignored when decoder lacks techniques');
  }
  assert.equal(calls, 4);
});

test('terrain composite descriptors reject invalid data and retain all returned techniques for rollback', () => {
  const make = () => {
    const object = new THREE.Group(), mesh = new THREE.Mesh(); object.add(mesh);
    const detail = mesh.material, composite = new THREE.MeshBasicMaterial();
    return { object, mesh, detail, composite, origin: object, radius: 3 };
  };
  const invalid = [null, { mesh: undefined }, { mesh: new THREE.Group() }, { mesh: new THREE.Mesh() }, { origin: new THREE.Group() },
    { radius: -1 }, { radius: Infinity }, { radius: 1e200 }, { detail: null }, { composite: {} }];
  for (const override of invalid) {
    const fixture = make(), context = { borrowed: new Set(), allocated: new Set() };
    const entry = override === null ? null : { ...fixture, ...override };
    assert.throws(() => registerTerrainComposite(fixture.object, [entry], {}, context), { code: 'E_ADAPTER' });
  }
  const fixture = make(), context = { borrowed: new Set([fixture.detail]), allocated: new Set() };
  assert.throws(() => registerTerrainComposite(fixture.object, [fixture, fixture], {}, context), { code: 'E_ADAPTER' });
  assert.equal(context.allocated.has(fixture.detail), false, 'borrowed material is never acquired');
  assert.equal(context.allocated.has(fixture.composite), true);
  for (const value of [null, {}, [], [fixture]]) assert.throws(() => registerTerrainComposite(fixture.object, value, undefined, context), { code: 'E_ADAPTER' });
  assert.equal(context.allocated.has(fixture.composite), true, 'even a rejected standalone descriptor retains its unused material');
  registerTerrainComposite(fixture.object, [fixture], {}, context);
  const group = new THREE.Group(), holder = new THREE.Group(); group.userData.ogreTerrain = {}; group.add(holder); holder.add(fixture.object);
  group.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera();
  updateTerrainComposite(group, camera);
  assert.equal(fixture.mesh.material, fixture.composite, 'missing XML distance uses reader zero when techniques are supplied');
  fixture.object.removeFromParent();
  assert.throws(() => updateTerrainComposite(fixture.object, camera));
});

test('terrain composite respects converted units and LOD camera while arithmetic errors preserve all materials', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true; loader.convertCoordinates = true;
  const entries = [];
  loader.adapters.terrain = () => {
    const object = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); object.add(mesh);
      const entry = { mesh, origin: mesh, radius: 3, detail: mesh.material, composite: new THREE.MeshBasicMaterial() }; entries.push(entry);
    }
    return { object, terrainComposite: entries };
  };
  const root = await loader.parseAsync('<scene upAxis="z" unitsPerMeter="100"><terrainGroup size="3" worldSize="100" tuningCompositeMapDistance="-4"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>');
  root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(), lod = new THREE.OrthographicCamera();
  camera.position.set(1, 0, 50); lod.position.set(1, -0.049, 0);
  camera.userData.ogreLodCamera = lod;
  updateTerrainComposite(root, camera); assert.ok(entries.every(e => e.mesh.material === e.detail));
  lod.position.y = -0.06;
  updateTerrainComposite(root, camera); assert.ok(entries.every(e => e.mesh.material === e.composite));
  camera.userData.ogreLodCamera = {};
  assert.throws(() => updateTerrainComposite(root, camera));
  camera.userData.ogreLodCamera = lod;
  for (const bias of [NaN, Infinity, -1]) { lod.userData.ogreLodBias = bias; assert.throws(() => updateTerrainComposite(root, camera)); }
  lod.userData.ogreLodBias = 1;
  lod.position.y = 0; entries[1].origin.position.x = 1e200;
  assert.throws(() => updateTerrainComposite(root, camera));
  assert.ok(entries.every(e => e.mesh.material === e.composite), 'later entry overflow must not change an earlier selection');
  entries[1].origin.position.x = 0;
  lod.position.y = -0.06; lod.userData.ogreLodBias = Number.MIN_VALUE;
  assert.throws(() => updateTerrainComposite(root, camera));
  lod.userData.ogreLodBias = 1;
  const group = root.getObjectByName('terrainGroup'); group.scale.setScalar(1e200);
  assert.throws(() => updateTerrainComposite(root, camera));
  group.scale.setScalar(1); entries[1].origin.scale.setScalar(1e200);
  assert.throws(() => updateTerrainComposite(root, camera));
  entries[1].origin.scale.setScalar(1); lod.position.y = 0;
  updateTerrainComposite(root, camera); assert.ok(entries.every(e => e.mesh.material === e.detail), 'valid values recover');
});

test('failed terrain composite assembly disposes detail and unused composite materials exactly once', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  const released = [];
  loader.adapters.terrain = () => {
    const object = new THREE.Group(), descriptors = [];
    for (let i = 0; i < 3; i++) {
      const detail = new THREE.MeshBasicMaterial(), composite = new THREE.MeshBasicMaterial(), geometry = new THREE.PlaneGeometry();
      const mesh = new THREE.Mesh(geometry, detail); object.add(mesh);
      for (const resource of [detail, composite, geometry]) resource.addEventListener('dispose', () => released.push(resource));
      descriptors.push({ mesh, origin: object, radius: i === 1 ? -1 : 3, detail, composite });
    }
    return { object, terrainComposite: descriptors };
  };
  await assert.rejects(loader.parseAsync('<scene><terrainGroup size="3" worldSize="2" tuningCompositeMapDistance="4"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>'), { code: 'E_ADAPTER' });
  assert.equal(released.length, 9); assert.equal(new Set(released).size, 9);
});

test('XML pixel-error tuning switches decoded terrain LOD geometry with viewport and camera changes', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  let meshes;
  loader.adapters.terrain = request => {
    assert.equal(request.terrainGroup.maxPixelError, 2);
    const object = new THREE.Group(); meshes = [new THREE.Mesh(), new THREE.Mesh()]; object.add(...meshes);
    return { object, terrainTree: { morph: false, root: {
      centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
      radius: 2, attached: true, baseLod: 0, levels: [1, 2], children: [], objects: meshes
    } } };
  };
  const root = await loader.parseAsync('<scene><terrainGroup size="3" worldSize="100" tuningMaxPixelError="2"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>');
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000); camera.position.x = 100;
  const render = (z, height = 40) => {
    camera.position.z = z; root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    root.onBeforeRender({ getCurrentViewport: target => target.set(0, 0, 40, height) }, root, camera);
  };
  render(10); assert.deepEqual(meshes.map(m => m.visible), [true, false]);
  render(12); assert.deepEqual(meshes.map(m => m.visible), [false, true]);
  render(12, 80); assert.deepEqual(meshes.map(m => m.visible), [true, false]);
  camera.fov = 120; camera.updateProjectionMatrix();
  render(12, 80); assert.deepEqual(meshes.map(m => m.visible), [true, false]);
  camera.userData.ogreLodBias = 0.5;
  render(12, 80); assert.deepEqual(meshes.map(m => m.visible), [false, true]);
  assert.throws(() => render(12, 0)); assert.deepEqual(meshes.map(m => m.visible), [false, true]);
  camera.userData.ogreLodBias = 1; render(10); assert.deepEqual(meshes.map(m => m.visible), [false, true]);
  camera.fov = 90; camera.updateProjectionMatrix(); render(10); assert.deepEqual(meshes.map(m => m.visible), [true, false]);
});

function decodedTerrainPage() {
  const object = new THREE.Group(), meshes = [new THREE.Mesh(), new THREE.Mesh()]; object.add(...meshes);
  const node = { centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)), radius: 2, attached: true, baseLod: 0, levels: [1, 2], children: [], objects: meshes };
  return { object, meshes, node, terrainTree: { root: node, morph: false } };
}

test('terrain pixel-error XML and decoded tree binding reject human mistakes and missing morph data', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true; let calls = 0;
  loader.adapters.terrain = () => { calls++; return new THREE.Group(); };
  const source = error => `<scene><terrainGroup size="3" worldSize="100" tuningMaxPixelError="${error}"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>`;
  for (const error of ['', 'invalid', 'Infinity', '1.5', '2147483648', '-2147483649']) {
    assert.throws(() => loader.parse(source(error))); await assert.rejects(loader.parseAsync(source(error)));
  }
  assert.equal(calls, 0);
  await assert.rejects(loader.parseAsync(source(2)), { code: 'E_ADAPTER' });
  for (const objects of [undefined, [], [new THREE.Mesh(), new THREE.Mesh()], [null, null]]) {
    const page = decodedTerrainPage(); page.node.objects = objects;
    assert.throws(() => registerTerrainLOD(page.object, page.terrainTree, { maxPixelError: 2 }), { code: 'E_ADAPTER' });
  }
  const page = decodedTerrainPage(); page.node.objects = [page.meshes[0], page.meshes[0]];
  assert.throws(() => registerTerrainLOD(page.object, page.terrainTree, {}), { code: 'E_ADAPTER' });
  const missingMorph = decodedTerrainPage();
  assert.throws(() => registerTerrainLOD(missingMorph.object, { ...missingMorph.terrainTree, morph: true }, {}, { allocated: new Set() }), { code: 'E_ADAPTER' });
  assert.throws(() => registerTerrainLOD(page.object, page.terrainTree, undefined), { code: 'E_ADAPTER' });
});

test('terrain geometry LOD follows scene-wide final error, converted units and imported orthographic FOV', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true; loader.convertCoordinates = true;
  const pages = [];
  loader.adapters.terrain = () => { const page = decodedTerrainPage(); pages.push(page); return page; };
  const root = await loader.parseAsync('<scene upAxis="z" unitsPerMeter="100"><camera type="orthographic" fov="1.5707963267948966"><clipping near="0.001" far="10"/></camera><terrainGroup size="3" worldSize="100" tuningMaxPixelError="2"><terrain x="1" y="0" dataFile="a"/></terrainGroup><terrainGroup size="3" worldSize="100" tuningMaxPixelError="4"><terrain x="1" y="0" dataFile="b"/></terrainGroup></scene>');
  const camera = root.getObjectByProperty('isCamera', true), drawCamera = new THREE.PerspectiveCamera();
  camera.position.set(100, 0, 10); camera.userData.ogreViewport = { height: 40 };
  drawCamera.userData.ogreLodCamera = camera;
  root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  root.onBeforeRender({}, root, drawCamera);
  assert.ok(pages.every(page => !page.meshes[0].visible && page.meshes[1].visible), 'final global error 4 applies to both earlier/later terrain groups');
  const groups = []; root.traverse(object => { if (object.userData.ogreTerrain) groups.push(object); });
  groups.at(-1).userData.ogreTerrain.maxPixelError = 2;
  root.onBeforeRender({}, root, drawCamera);
  assert.ok(pages.every(page => page.meshes[0].visible && !page.meshes[1].visible));
  const page = decodedTerrainPage(), holder = new THREE.Group(), group = new THREE.Group(); group.userData.ogreTerrain = {};
  group.add(holder); holder.add(page.object); registerTerrainLOD(page.object, page.terrainTree, {});
  const defaultCamera = new THREE.PerspectiveCamera(90, 1, 0.1, 100); defaultCamera.position.z = 10; defaultCamera.userData.ogreViewport = { height: 40 };
  group.updateMatrixWorld(true); defaultCamera.updateMatrixWorld(true); updateTerrainLOD(group, defaultCamera, {});
  assert.deepEqual(page.meshes.map(mesh => mesh.visible), [true, false], 'missing source error defaults to zero, not constructor error 3');
  page.object.removeFromParent(); assert.throws(() => updateTerrainLOD(page.object, camera, {}));
});

test('terrain geometry LOD preserves hidden levels and every page on invalid runtime inputs', () => {
  const root = new THREE.Group(), group = new THREE.Group(); group.userData.ogreTerrain = { maxPixelError: 2 }; root.add(group);
  const pages = [decodedTerrainPage(), decodedTerrainPage()];
  pages[0].meshes[0].visible = false;
  for (const page of pages) { const holder = new THREE.Group(); group.add(holder); holder.add(page.object); registerTerrainLOD(page.object, page.terrainTree, group.userData.ogreTerrain); }
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000); camera.position.z = 12; camera.userData.ogreViewport = { height: 40 };
  root.updateMatrixWorld(true); camera.updateMatrixWorld(true); updateTerrainLOD(root, camera, {});
  assert.deepEqual(pages.flatMap(page => page.meshes.map(mesh => mesh.visible)), [false, true, false, true]);
  camera.position.z = 10; camera.updateMatrixWorld(true);
  group.children[1].scale.setScalar(0); root.updateMatrixWorld(true);
  assert.throws(() => updateTerrainLOD(root, camera, {}));
  assert.deepEqual(pages.flatMap(page => page.meshes.map(mesh => mesh.visible)), [false, true, false, true], 'later page failure leaves all earlier geometry unchanged');
  group.children[1].scale.setScalar(1); root.updateMatrixWorld(true);
  for (const bias of [NaN, Infinity, 0, -1, 1e308]) { camera.userData.ogreLodBias = bias; assert.throws(() => updateTerrainLOD(root, camera, {})); }
  camera.userData.ogreLodBias = 1; camera.userData.ogreLodCamera = {};
  assert.throws(() => updateTerrainLOD(root, camera, {})); delete camera.userData.ogreLodCamera;
  for (const error of [NaN, Infinity, -Infinity]) { group.userData.ogreTerrain.maxPixelError = error; assert.throws(() => updateTerrainLOD(root, camera, {})); }
  group.userData.ogreTerrain.maxPixelError = 2;
  delete camera.userData.ogreViewport;
  assert.throws(() => updateTerrainLOD(root, camera, undefined), { code: 'E_FORMAT' });
  camera.userData.ogreViewport = { height: 40 };
  const orthographic = new THREE.OrthographicCamera(); orthographic.userData.ogreViewport = { height: 40 };
  assert.throws(() => updateTerrainLOD(root, orthographic, {}), 'native orthographic camera must supply source FOV');
  orthographic.userData.ogreFovY = Math.PI / 2; orthographic.position.z = 10; orthographic.updateMatrixWorld(true);
  updateTerrainLOD(root, orthographic, {});
  updateTerrainLOD(pages[0].object, camera, {}); // subtree uses its registered error
  updateTerrainLOD(root, camera, {});
  assert.deepEqual(pages.flatMap(page => page.meshes.map(mesh => mesh.visible)), [false, false, true, false], 'initial hidden state is preserved while valid input recovers');
});

test('XML zero, negative and signed-int pixel errors render source-selected geometry and recover', async () => {
  const loader = new OgreMaxLoader(); loader.strict = true;
  let page;
  loader.adapters.terrain = () => { page = decodedTerrainPage(); return page; };
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100); camera.position.z = 10; camera.userData.ogreViewport = { height: 40 }; camera.updateMatrixWorld(true);
  for (const [error, expected] of [['0', [true, false]], ['-0', [true, false]], ['-2', [false, true]], ['-2147483648', [false, true]], ['2147483647', [false, true]]]) {
    const root = await loader.parseAsync(`<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="${error}"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>`);
    const group = root.getObjectByName('terrainGroup'); root.updateMatrixWorld(true);
    root.onBeforeRender({}, root, camera);
    assert.deepEqual(page.meshes.map(mesh => mesh.visible), expected, `source-selected LOD for ${error}`);
    if (error === '-0') assert.equal(Object.is(group.userData.ogreTerrain.maxPixelError, -0), false, 'parseInt signed zero becomes integer zero');
    group.userData.ogreTerrain.maxPixelError = 0; root.onBeforeRender({}, root, camera);
    assert.deepEqual(page.meshes.map(mesh => mesh.visible), [true, false]);
    group.userData.ogreTerrain.maxPixelError = -2; root.onBeforeRender({}, root, camera);
    assert.deepEqual(page.meshes.map(mesh => mesh.visible), [false, true]);
    group.userData.ogreTerrain.maxPixelError = 2; root.onBeforeRender({}, root, camera);
    assert.deepEqual(page.meshes.map(mesh => mesh.visible), [true, false], 'ordinary finite error recovers from both limits');
  }
});
