import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

// Qualifies mixed point helpers and the public XML planeoptimal path separately.
const root = resolve(import.meta.dirname, '..');
const paths = new Map([
  ['/three.module.js', resolve(root, 'node_modules/three/build/three.module.js')],
  ['/src/plane-optimal-shadow.js', resolve(root, 'src/plane-optimal-shadow.js')],
  ['/src/xml.js', resolve(root, 'src/xml.js')],
  ['/src/projected-point-material.js', resolve(root, 'src/projected-point-material.js')],
  ['/src/material-variants.js', resolve(root, 'src/material-variants.js')]
]);
paths.set('/OgreMaxLoader.js', resolve(root, 'OgreMaxLoader.js'));
const server = createServer(async (request, response) => {
  if (/^\/src\/[\w-]+\.js$/.test(request.url)) paths.set(request.url, resolve(root, request.url.slice(1)));
  if (/^\/addons\/[\w/-]+\.js$/.test(request.url)) paths.set(request.url, resolve(root, 'node_modules/three/examples/jsm', request.url.slice(8)));
  if (request.url === '/') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><script type="importmap">{"imports":{"three":"/three.module.js","three/addons/":"/addons/"}}</script><canvas></canvas>');
  } else if (paths.has(request.url)) {
    response.setHeader('Content-Type', 'text/javascript');
    response.end(await readFile(paths.get(request.url)));
  } else response.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.OGRE_CHROMIUM_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result = await page.evaluate(async () => {
    const T = await import('three');
    const { preparePlaneOptimalShadow, restorePlaneOptimalShadow, planeOptimalNativeFrameExtents } = await import('/src/plane-optimal-shadow.js');
    const { projectedPointReceiverMaterial, projectedPointCasterMaterial } = await import('/src/projected-point-material.js');
    const renderer = new T.WebGLRenderer({ canvas: document.querySelector('canvas'), preserveDrawingBuffer: true });
    renderer.setSize(640, 480); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 10); camera.position.z = 5; camera.updateMatrixWorld();
    const planar = new T.PointLight(0x00ff00, 4, 0, 0); planar.position.set(2, 0, 4); planar.castShadow = true;
    const radial = new T.PointLight(0xff0000, 4, 0, 0); radial.position.set(-2, 0, 4); radial.castShadow = true;
    scene.add(radial, planar); scene.updateMatrixWorld(true);
    const receiverMaterial = projectedPointReceiverMaterial(new T.MeshPhongMaterial({ side: T.DoubleSide }));
    const receiver = new T.Mesh(new T.PlaneGeometry(4, 3), receiverMaterial); receiver.receiveShadow = true; scene.add(receiver);
    const casterMaterial = projectedPointCasterMaterial(new T.MeshDistanceMaterial());
    const casters = [-0.5, 0.5].map(x => {
      // Hide the caster's main-camera surface, not its shadow pass, so every
      // sampled pixel proves receiver shading rather than the caster itself.
      const mesh = new T.Mesh(new T.PlaneGeometry(0.4, 0.4), new T.MeshPhongMaterial({ side: T.DoubleSide, colorWrite: false, depthWrite: false }));
      mesh.position.set(x, 0, 1); mesh.castShadow = true; mesh.customDistanceMaterial = casterMaterial;
      scene.add(mesh); return mesh;
    });
    const shadow = planar.shadow;
    preparePlaneOptimalShadow(planar, camera, new T.Plane(new T.Vector3(0, 0, 1), 0))();
    const gl = renderer.getContext(), pixel = new Uint8Array(4);
    const sample = x => { gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return [...pixel]; };
    renderer.render(scene, camera);
    const before = [sample(320), sample(427)];
    casters[1].position.x = 1;
    renderer.render(scene, camera);
    const after = [sample(320), sample(427)];
    scene.remove(radial, planar); scene.add(planar, radial);
    renderer.render(scene, camera);
    const reordered = [sample(320), sample(427)];
    const planarViewportCount = shadow.getViewportCount();
    const originalExtents = planeOptimalNativeFrameExtents(planar);
    restorePlaneOptimalShadow(planar);
    shadow.map.setSize(shadow.mapSize.x * originalExtents.x, shadow.mapSize.y * originalExtents.y);
    renderer.render(scene, camera);
    const restored = [sample(320), sample(427)];
    const { OgreMaxLoader } = await import('/OgreMaxLoader.js');
    const loader = new OgreMaxLoader(); loader.convertCoordinates = false;
    const xmlSource = `<scene><environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowTextures size="512"/><shadowCameraSetup type="planeoptimal"/></shadows></environment>
      <light name="xmlPoint" type="point" power="4"><position x="2" z="4"/><colourDiffuse g="1"/><colourSpecular/><lightAttenuation range="100" constant="1" linear="0" quadric="0"/></light>
      <nodes><node><plane name="xmlReceiver" width="4" height="3" castShadows="false"><normal z="1"/></plane></node>
      <node><position x="-0.5" z="1"/><plane name="xmlCasterLeft" width="0.4" height="0.4"><normal z="1"/></plane></node>
      <node><position x="0.5" z="1"/><plane name="xmlCasterRight" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`;
    const xmlScene = await loader.parseAsync(xmlSource);
    for (const name of ['xmlCasterLeft', 'xmlCasterRight']) {
      const material = xmlScene.getObjectByName(name).material;
      material.side = T.DoubleSide; material.colorWrite = false; material.depthWrite = false;
    }
    const applicationScene = new T.Scene(), nativePoint = new T.PointLight(0xff0000, 4, 0, 0);
    nativePoint.position.set(-2, 0, 4); nativePoint.castShadow = true;
    applicationScene.add(nativePoint, xmlScene);
    // A nested Scene has no automatic Three.js scene callback: configure its
    // imported shadows explicitly from the application's active-view hook.
    applicationScene.onBeforeRender = (renderer, scene, view) => xmlScene.userData.configureOgreShadows(renderer, view);
    renderer.render(applicationScene, camera);
    const xmlBefore = [sample(320), sample(427)];
    xmlScene.getObjectByName('xmlCasterRight').parent.position.x = 1;
    renderer.render(applicationScene, camera);
    const xmlAfter = [sample(320), sample(427)];
    applicationScene.remove(nativePoint, xmlScene); applicationScene.add(xmlScene, nativePoint);
    renderer.render(applicationScene, camera);
    const xmlReordered = [sample(320), sample(427)];
    const xmlShadow = xmlScene.getObjectByName('xmlPoint').shadow;
    const uniformCases = [];
    for (const mode of ['uniform', 'default', 'infinite', 'uniformfocused', 'lispsm', 'lispsm-omitted', 'lispsm-empty', 'lispsm-normal']) {
      const setup = mode === 'default' ? '' : mode === 'lispsm-omitted' ? '<shadowCameraSetup/>' : mode === 'lispsm-empty' ? '<shadowCameraSetup type=""/>'
        : `<shadowCameraSetup type="${mode.startsWith('lispsm') ? 'lispsm' : mode === 'uniformfocused' ? 'uniformfocused' : 'uniform'}"/>`;
      const source = xmlSource.replace('<shadowCameraSetup type="planeoptimal"/>', setup)
        .replace('<colourDiffuse g="1"/>', mode === 'lispsm-normal' ? '<normal z="-2"/><colourDiffuse g="1"/>' : '<colourDiffuse g="1"/>')
        .replace('range="100"', mode === 'infinite' ? 'range="0"' : 'range="100"');
      const caseLoader = new OgreMaxLoader();
      // OGRE zero attenuation range yields no illuminated pixels. Use the
      // documented native-lighting option for this depth-only infinite case;
      // the XML camera still derives infinite clipping from source range zero.
      if (mode === 'infinite') caseLoader.lightingMode = 'three';
      const uniformScene = await caseLoader.parseAsync(source);
      if (mode === 'infinite') uniformScene.getObjectByName('xmlPoint').decay = 0;
      for (const name of ['xmlCasterLeft', 'xmlCasterRight']) {
        const material = uniformScene.getObjectByName(name).material;
        material.side = T.DoubleSide; material.colorWrite = false; material.depthWrite = false;
      }
      const main = new T.Scene(), native = new T.PointLight(0xff0000, 4, 0, 0);
      native.position.set(-2, 0, 4); native.castShadow = true; main.add(native, uniformScene);
      main.onBeforeRender = (renderer, scene, view) => uniformScene.userData.configureOgreShadows(renderer, view);
      renderer.render(main, camera);
      const before = [sample(320), sample(427)];
      uniformScene.getObjectByName('xmlCasterRight').parent.position.x = 1;
      renderer.render(main, camera);
      const after = [sample(320), sample(427)];
      main.remove(native, uniformScene); main.add(uniformScene, native);
      renderer.render(main, camera);
      const reordered = [sample(320), sample(427)];
      const shadow = uniformScene.getObjectByName('xmlPoint').shadow;
      uniformCases.push({ mode, before, after, reordered, count: shadow.getViewportCount(), size: [shadow.map.width, shadow.map.height], fov: shadow.camera.fov, near: shadow.camera.near,
        far: shadow.camera.far === Infinity ? 'infinite' : shadow.camera.far, finiteMatrix: shadow.camera.projectionMatrix.elements.every(Number.isFinite) });
    }
    return { before, after, reordered, restored, error: gl.getError(), planarViewportCount, nativeViewportCount: radial.shadow.getViewportCount(), restoredViewportCount: shadow.getViewportCount(),
      xmlBefore, xmlAfter, xmlReordered, xmlViewportCount: xmlShadow.getViewportCount(), xmlMapSize: [xmlShadow.map.width, xmlShadow.map.height], uniformCases };
  });
  assert.deepEqual(errors, [], 'No page or shader compilation errors');
  assert.equal(result.error, 0);
  assert.equal(result.planarViewportCount, 1); assert.equal(result.nativeViewportCount, 6);
  assert.equal(result.restoredViewportCount, 6);
  assert.deepEqual(result.reordered, result.after, 'Native light-array reordering must not swap projected/radial sampler modes');
  assert.deepEqual(result.restored, result.after, 'Restored native cube maps must retain the qualified plane shadows');
  assert.ok(result.before[0][0] < 20 && result.before[0][1] < 20, 'Both projected and native casters shadow the initial center');
  assert.ok(result.before[1][0] > 150 && result.before[1][1] > 150, 'Both lights illuminate the initial unshadowed sample');
  assert.ok(result.after[0][0] < 20 && result.after[0][1] > 150, 'Moved planar caster restores green at the old shadow while native red shadow remains');
  assert.ok(result.after[1][0] > 150 && result.after[1][1] < 20, 'Projected shadow moves without corrupting native point-light sampling');
  assert.equal(result.xmlViewportCount, 1); assert.deepEqual(result.xmlMapSize, [512, 512]);
  assert.deepEqual(result.xmlReordered, result.xmlAfter, 'Public XML point modes follow actual renderer ordering');
  assert.ok(result.xmlBefore[0][0] < 20 && result.xmlBefore[0][1] < 20, 'Public XML projected/native shadows overlap');
  assert.ok(result.xmlBefore[1][0] > 150 && result.xmlBefore[1][1] > 150, 'Public XML receiver is lit outside both shadows');
  assert.ok(result.xmlAfter[0][0] < 20 && result.xmlAfter[0][1] > 150, 'Public XML moving caster releases its previous projected shadow');
  assert.ok(result.xmlAfter[1][0] > 150 && result.xmlAfter[1][1] < 20, 'Public XML moving caster casts at its new projected position');
  for (const testCase of result.uniformCases) {
    assert.equal(testCase.fov, 120); assert.equal(testCase.near, 0.1);
    assert.equal(testCase.far, testCase.mode === 'infinite' ? 'infinite' : 100);
    assert.equal(testCase.count, 1); assert.deepEqual(testCase.size, [512, 512]); assert.equal(testCase.finiteMatrix, true);
    assert.deepEqual(testCase.before, result.xmlBefore, `${testCase.mode}: source point projection has correct initial shadows`);
    assert.deepEqual(testCase.after, result.xmlAfter, `${testCase.mode}: source point projection shadows move correctly`);
    assert.deepEqual(testCase.reordered, testCase.after, `${testCase.mode}: mixed point sampling follows renderer ordering`);
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
