import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context } from './helpers.js';
import { sky, selectedSky } from '../src/sky.js';
import { scene } from '../src/scene.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';

test('sky geometry uses camera-relative placement and preserves material ownership', () => {
  const source = new THREE.MeshBasicMaterial(); let compileCount = 0;
  source.onBeforeCompile = () => compileCount++;
  const ctx = { ...context(), material: () => source };
  for (const type of ['skyBox', 'skyDome', 'skyPlane']) {
    const root = sky(xml(`<${type} distance="10" scale="2" xSegments="2" ySegments="2" drawFirst="false"/>`), ctx);
    assert.equal(root.children.length, type === 'skyDome' ? 5 : 1);
    const surface = root.children[0];
    assert.notEqual(surface.material, source); assert.equal(surface.material.depthWrite, false); assert.equal(source.depthWrite, true);
    assert.equal(surface.renderOrder, 90 * 65536);
    const shader = { vertexShader: '#include <project_vertex>' };
    surface.material.onBeforeCompile(shader, null);
    assert.ok(shader.vertexShader.includes('gl_Position.z = gl_Position.w'));
    assert.ok(surface.material.customProgramCacheKey().endsWith(':ogre-sky'));
    root.position.set(1, 2, 3); root.updateMatrixWorld();
    const camera = new THREE.PerspectiveCamera(); camera.position.set(10, 20, 30); camera.updateMatrixWorld();
    surface.onBeforeRender(null, null, camera);
    assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(surface.matrixWorld).toArray(), [11, 22, 33]);
    camera.position.x = -10; camera.updateMatrixWorld(); surface.onBeforeRender(null, null, camera);
    assert.equal(surface.matrixWorld.elements[12], -9);
    assert.ok(surface.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(surface.geometry.attributes.uv.array.every(Number.isFinite));
  }
  assert.equal(compileCount, 3);
  const disabled = sky(xml('<skyBox enable="false"/>'), { ...ctx, material: () => { throw new Error('disabled sky material was resolved'); } });
  assert.equal(disabled.visible, false); assert.equal(disabled.children.length, 0);
  const full = scene(xml('<scene><environment><skyBox/><skyDome/><skyPlane/></environment></scene>'), ctx).root;
  assert.ok(full.getObjectByName('skyPlane'));
  assert.equal(full.getObjectByName('skyBox'), undefined);
  assert.equal(full.getObjectByName('skyDome'), undefined);
});

test('sky definitions replace one another in source order; disabled last sky needs no material', async () => {
  assert.equal(selectedSky(undefined), undefined);
  assert.equal(selectedSky(xml('<environment><skyPlane/><fog/><skyBox enable="false"/></environment>')).nodeName, 'skyBox');
  const loader = new OgreMaxLoader();
  loader.materials.set('active', new THREE.MeshBasicMaterial());
  const first = await loader.parseAsync('<scene><environment><skyBox material="missing"/><skyPlane material="active"/></environment></scene>', 'sky.scene');
  assert.ok(first.getObjectByName('skyPlane'));
  assert.equal(first.getObjectByName('skyBox'), undefined);
  const cleared = await loader.parseAsync('<scene><environment><skyPlane material="active"/><skyBox material="missing" enable="false"/></environment></scene>', 'sky.scene');
  assert.equal(cleared.getObjectByName('skyPlane'), undefined);
  assert.equal(cleared.getObjectByName('skyBox').children.length, 0);
  assert.equal(loader.parse('<scene><environment><skyBox enable="false"/></environment></scene>').scene.getObjectByName('skyBox').visible, false);
  await assert.rejects(loader.parseAsync('<scene><environment><skyBox enable="typo"/></environment></scene>'), /Invalid boolean/);
});

test('sky plane bow and dome UV projection follow OGRE geometry formulae', () => {
  const root = sky(xml('<skyPlane planeX="1" planeY="0" planeD="2" scale="1" bow="0.1" xSegments="2" ySegments="2" tiling="3"/>'), context());
  const g = root.children[0].geometry;
  assert.equal(g.attributes.position.getX(4), -2);
  assert.ok(Math.abs(g.attributes.position.getX(0) - (-2 + (1 - Math.sin((1 - Math.SQRT1_2) * Math.PI / 2)) * 10)) < 1e-5);
  assert.equal(g.attributes.uv.getX(2), 3);
  assert.equal(g.attributes.uv.getY(2), -2);
  const dome = sky(xml('<skyDome distance="10" curvature="10" tiling="8" xSegments="2" ySegments="2"/>'), context());
  const front = dome.children[0].geometry;
  const length = Math.sqrt(90 * 90 - 85 * 85);
  assert.ok(Math.abs(front.attributes.uv.getY(4) - (1 + length * 0.08)) < 1e-5);
  for (const source of ['<bad/>', '<skyBox distance="0"/>', '<skyDome xSegments="0"/>', '<skyDome ySegments="0"/>', '<skyDome curvature="99"/>', '<skyPlane planeY="0"/>', '<skyPlane scale="0"/>', '<skyPlane bow="-1"/>']) assert.throws(() => sky(xml(source), context()));
});

test('sky far-depth remapping preserves original view-near clipping with camera-local uniforms', () => {
  const root = sky(xml('<skyBox distance="10"/>'), context());
  const shader = { uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' };
  root.children[0].material.onBeforeCompile(shader, null);
  assert.ok(shader.vertexShader.includes('vOgreSkyDepth = -mvPosition.z'));
  assert.ok(shader.fragmentShader.includes('if (vOgreSkyDepth < ogreSkyNear) discard'));
  root.updateMatrixWorld();
  for (const camera of [new THREE.PerspectiveCamera(60, 1, 0.1, 100), new THREE.OrthographicCamera(-1, 1, 1, -1, 2, 100)]) {
    root.children[0].onBeforeRender(null, null, camera);
    assert.equal(shader.uniforms.ogreSkyNear.value, camera.near);
  }
  assert.throws(() => root.children[0].material.onBeforeCompile({ vertexShader: 'void main() {}', fragmentShader: 'void main() {}' }, null), { code: 'E_UNSUPPORTED' });
  assert.throws(() => root.children[0].material.onBeforeCompile({ vertexShader: '#include <project_vertex>', fragmentShader: 'void wrongMain() {}' }, null), { code: 'E_UNSUPPORTED' });
});
