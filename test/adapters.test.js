import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, DotMaterialLoader, renderAtDistance } from '../OgreMaxLoader.js';
import { selectAdapter } from '../src/adapters.js';
import { Resources } from '../src/resources.js';
import { transport } from './helpers.js';

test('external terrain and particle adapters resolve resources, own graphs and receive frame updates', async t => {
  transport(t, { '/world/terrain.dat': 'heightfield', '/world/binary.dat': new Uint8Array([1, 2, 3]).buffer });
  const loader = new OgreMaxLoader(); let ticks = 0;
  loader.adapters.terrain = async request => {
    assert.equal(request.reference, 'terrain.dat'); assert.equal(request.source.tag, 'terrain');
    assert.equal(request.manager, loader.manager); assert.equal(request.resolve('terrain.dat'), '/world/terrain.dat');
    assert.equal(await request.readText('terrain.dat'), 'heightfield');
    assert.deepEqual(Array.from(new Uint8Array(await request.readBinary('binary.dat'))), [1, 2, 3]);
    await assert.rejects(request.readBinary('terrain.dat'), { code: 'E_IO' });
    return new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  };
  loader.adapters.particleSystem = request => {
    assert.equal(request.reference, 'smoke');
    return { object: new THREE.Points(), update: delta => { ticks += delta; } };
  };
  const input = '<scene><terrain name="ground" dataFile="terrain.dat"/><nodes><node><particleSystem name="smoke" file="smoke"><position x="2"/></particleSystem></node></nodes></scene>';
  const root = await loader.parseAsync(input, '/world/test.scene');
  assert.ok(root.getObjectByName('ground').children[0].isMesh);
  assert.equal(root.getObjectByName('smoke').children[0].getWorldPosition(new THREE.Vector3()).x, 2);
  root.userData.updateOgre(0.25); assert.equal(ticks, 0.25);
  assert.throws(() => root.userData.updateOgre(-1));
  assert.equal(loader.parse(input).scene.getObjectByName('ground').children.length, 0);
  await loader.parseAsync('<scene><nodes><node><particleSystem template="smoke"/></node></nodes></scene>');
  loader.resourceMode = 'native';
  await assert.rejects(loader.parseAsync(input), { code: 'E_ADAPTER' });
});

test('particle XML flags reach every adapted drawable and distance filters the whole system', async () => {
  const loader = new OgreMaxLoader();
  loader.adapters.particleSystem = () => {
    const group = new THREE.Group();
    for (const x of [-2, 2]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
      mesh.position.x = x; group.add(mesh);
    }
    group.children[0].visible = false;
    return group;
  };
  const root = await loader.parseAsync('<scene><nodes><node><particleSystem name="smoke" file="emit" receiveShadows="true" visibilityFlags="2" queryFlags="4" renderQueue="overlay" renderingDistance="5"/></node></nodes></scene>');
  const holder = root.getObjectByName('smoke');
  const [left, right] = holder.children[0].children;
  assert.equal(holder.userData.ogreParticleDistance, 5);
  assert.equal(left.visible, false, 'XML visibility must not unhide template-owned children');
  for (const child of [left, right]) {
    assert.equal(child.receiveShadow, true);
    assert.equal(child.layers.mask, 2);
    assert.equal(child.renderOrder, 100 * 65536);
    assert.equal(child.userData.ogreQueryFlags, 4);
    assert.equal(child.userData.ogreRenderingDistance, 5);
  }
  const raycaster = new THREE.Raycaster(new THREE.Vector3(2, 0, 5), new THREE.Vector3(0, 0, -1));
  raycaster.layers.mask = 2;
  raycaster.params.OgreMax = { queryMask: 2 };
  assert.equal(raycaster.intersectObject(root, true).length, 0);
  raycaster.params.OgreMax.queryMask = 4;
  assert.equal(raycaster.intersectObject(root, true).length, 2);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const frames = [];
  const renderer = { render() { frames.push([left.visible, right.visible]); } };
  camera.position.x = 7.2;
  renderAtDistance(root, renderer, camera);
  camera.position.x = 9;
  renderAtDistance(root, renderer, camera);
  assert.deepEqual(frames, [[false, true], [false, false]], 'one system radius/cutoff must filter all emitted drawables together');
  assert.equal(right.visible, true, 'temporary distance filtering must restore template visibility');
  const emptyLoader = new OgreMaxLoader();
  emptyLoader.adapters.particleSystem = () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  const empty = await emptyLoader.parseAsync('<scene><nodes><node><particleSystem file="emit" renderingDistance="1"/></node></nodes></scene>');
  renderAtDistance(empty, renderer, camera);
  for (const input of [
    '<particleSystem file="emit" renderingDistance="-1"/>',
    '<particleSystem file="emit" visibilityFlags="4294967296"/>',
    '<particleSystem file="emit" queryFlags="4294967296"/>',
    '<particleSystem file="emit" renderQueue="not-a-queue"/>'
  ]) await assert.rejects(loader.parseAsync(`<scene><nodes><node>${input}</node></nodes></scene>`));
  for (const typo of ['renderingDistnace="5"', 'receiveShadow="true"']) {
    await loader.parseAsync(`<scene><nodes><node><particleSystem file="emit" ${typo}/></node></nodes></scene>`);
    assert.equal(loader.diagnostics.length, 1);
    assert.equal(loader.diagnostics[0].code, 'E_UNSUPPORTED');
    const strict = new OgreMaxLoader(); strict.strict = true;
    strict.adapters.particleSystem = loader.adapters.particleSystem;
    await assert.rejects(strict.parseAsync(`<scene><nodes><node><particleSystem file="emit" ${typo}/></node></nodes></scene>`), { code: 'E_UNSUPPORTED' });
  }
});

test('particle XML custom parameters bind to an adapted shader without leaking scene-node values', async () => {
  const loader = new OgreMaxLoader();
  loader.adapters.particleSystem = () => {
    const material = new THREE.ShaderMaterial({ uniforms: { tint: { value: [0, 0, 0, 0] } } });
    material.userData.ogreCustomParameterUniforms = { tint: 3 };
    return new THREE.Mesh(new THREE.PlaneGeometry(), material);
  };
  const xml = '<scene><nodes><node><customParameters><customParameter id="3" x="9"/></customParameters><particleSystem file="emit"><customParameters><customParameter id="3" x="1" y="0.5" z="0" w="1"/></customParameters></particleSystem></node></nodes></scene>';
  const root = await loader.parseAsync(xml);
  const particle = root.getObjectByName('particleSystem');
  const mesh = particle.children[0];
  mesh.onBeforeRender(null, null, null, null, mesh.material);
  assert.deepEqual(mesh.material.uniforms.tint.value, [1, 0.5, 0, 1]);
  assert.deepEqual(particle.userData.ogreCustomParameters[3], [1, 0.5, 0, 1]);
  await assert.rejects(loader.parseAsync(xml.replace('id="3" x="1"', 'id="4" x="1"')), { code: 'E_ADAPTER' });
});

test('material adapters share the texture completion barrier and support native/adapter/auto selection', async t => {
  transport(t, { 'a.material': 'custom shader script' });
  for (const Loader of [OgreMaxLoader, DotMaterialLoader]) {
    const loader = new Loader(); loader.resourceMode = 'adapter'; let complete = false;
    loader.textureLoader = { setCrossOrigin() {}, load(url, done) { const texture = new THREE.Texture(); setTimeout(() => { complete = true; done(texture); }, 1); return texture; } };
    loader.adapters.material = request => {
      assert.equal(request.text, 'custom shader script');
      const material = new THREE.MeshBasicMaterial({ map: request.texture('image.png') }); material.name = 'custom';
      return [material];
    };
    const result = Loader === DotMaterialLoader ? await loader.load('a.material') : await loader.parseAsync('<scene><externals><item type="material"><file name="a.material"/></item></externals></scene>', 'a.scene');
    assert.ok(result); assert.equal(complete, true);
    loader.adapters.material = () => [null];
    await assert.rejects(Loader === DotMaterialLoader ? loader.load('a.material') : loader.parseAsync('<scene><externals><item type="material"><file name="a.material"/></item></externals></scene>', 'a.scene'), { code: 'E_ADAPTER' });
    loader.adapters.material = () => ({});
    await assert.rejects(Loader === DotMaterialLoader ? loader.load('a.material') : loader.parseAsync('<scene><externals><item type="material"><file name="a.material"/></item></externals></scene>', 'a.scene'), { code: 'E_ADAPTER' });
  }
  assert.equal(selectAdapter('material', { loader: { resourceMode: 'auto' } }), undefined);
  assert.equal(selectAdapter('material', { loader: { resourceMode: 'native', adapters: { material: () => {} } } }), undefined);
  assert.throws(() => selectAdapter('material', { loader: { resourceMode: 'adapter' } }), { code: 'E_ADAPTER' });
  assert.throws(() => selectAdapter('material', { loader: { adapters: { material: 4 } } }), { code: 'E_ADAPTER' });
  assert.throws(() => new Resources({ resourceMode: 'typo' }));
  assert.throws(() => new Resources({ materials: [] }), { code: 'E_RUNTIME' });
  assert.ok(new Resources({ materials: new Map() }));
});

test('adapter failures reject rather than producing placeholders; returned allocations roll back', async () => {
  const loader = new OgreMaxLoader();
  const document = '<scene><nodes><node><particleSystem file="smoke"/></node></nodes></scene>';
  await assert.rejects(loader.parseAsync(document), { code: 'E_ADAPTER' });
  await assert.rejects(loader.parseAsync(document.replace(' file="smoke"', '')), { code: 'E_FORMAT' });
  const cause = new Error('conversion failed'); loader.adapters.particleSystem = () => { throw cause; };
  await assert.rejects(loader.parseAsync(document), error => error.code === 'E_ADAPTER' && error.meta.cause === cause);
  for (const value of [null, {}, { object: {} }]) {
    loader.adapters.particleSystem = () => value;
    await assert.rejects(loader.parseAsync(document), { code: 'E_ADAPTER' });
  }
  const borrowed = new THREE.Group(); new THREE.Group().add(borrowed);
  loader.adapters.particleSystem = () => borrowed;
  await assert.rejects(loader.parseAsync(document), { code: 'E_ADAPTER' });
  let disposed = 0;
  loader.adapters.particleSystem = () => {
    const geometry = new THREE.PlaneGeometry(); geometry.addEventListener('dispose', () => disposed++);
    return { object: new THREE.Mesh(geometry), update: 1 };
  };
  await assert.rejects(loader.parseAsync(document), { code: 'E_ADAPTER' }); assert.equal(disposed, 1);
  loader.adapters.particleSystem = () => ({ object: new THREE.Mesh(new THREE.PlaneGeometry(), [new THREE.MeshBasicMaterial()]), update: 1 });
  await assert.rejects(loader.parseAsync(document), { code: 'E_ADAPTER' });
});
