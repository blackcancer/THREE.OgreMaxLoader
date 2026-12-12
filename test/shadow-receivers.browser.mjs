import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const server = createServer(async (request, response) => {
  if (request.url === '/') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>'); return;
  }
  const path = resolve(root, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
  if (!path.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try { response.setHeader('Content-Type', 'text/javascript'); response.end(await readFile(path)); }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.OGRE_CHROMIUM_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result = await page.evaluate(async () => {
    const THREE = await import('three'), { OgreMaxLoader, DotMaterialLoader, applyOgreAttenuation } = await import('/OgreMaxLoader.js');
    const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), preserveDrawingBuffer: true });
    renderer.setSize(9, 9); const target = new THREE.WebGLRenderTarget(9, 9), sample = new Uint8Array(4);
    const pixels = [], controls = [], draws = [], controlDraws = [], cases = [];
    const camera = projection => {
      const result = projection === 'perspective' ? new THREE.PerspectiveCamera(2 * Math.atan(1 / 5) * 180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
      result.position.z = 5; return result;
    };
    const nativeLight = type => {
      const light = type === 'directional' ? new THREE.DirectionalLight(0xffffff, 100) : new THREE.PointLight(0xffffff, 100, 100, 0);
      light.position.z = 4; light.castShadow = true; light.shadow.mapSize.set(512, 512); light.shadow.camera.layers.enable(1);
      light.shadow.camera.near = 1; light.shadow.camera.far = 100;
      if (type === 'directional') Object.assign(light.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
      light.shadow.camera.updateProjectionMatrix(); return light;
    };
    const nativeCaster = () => {
      const result = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); result.position.z = 1; result.castShadow = true; return result;
    };
    const render = (graph, control, importedCamera, nativeCamera, expected, importedCalls, nativeCalls, label) => {
      renderer.setRenderTarget(target); renderer.setClearColor(0, 1); renderer.render(graph, importedCamera);
      const actual = []; for (const x of [2, 6]) { renderer.readRenderTargetPixels(target, x, 4, 1, 1, sample); actual.push(Array.from(sample)); }
      pixels.push(actual); draws.push(renderer.info.render.calls);
      renderer.render(control, nativeCamera); const reference = [];
      for (const x of [2, 6]) { renderer.readRenderTargetPixels(target, x, 4, 1, 1, sample); reference.push(Array.from(sample)); }
      controls.push(reference); controlDraws.push(renderer.info.render.calls);
      cases.push({ label, expected, importedCalls, nativeCalls });
    };
    const black = [0, 0, 0, 255], red = [255, 0, 0, 255];
    // Independent native controls deliberately use two separate receivers,
    // rather than the imported material-slot partition/controller helpers.
    for (const type of ['directional', 'point']) for (const projection of ['perspective', 'orthographic']) for (const technique of ['textureadditive', 'texturemodulative', 'textureadditiveintegrated', 'texturemodulativeintegrated']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.strict = strict;
      const solid = new THREE.MeshLambertMaterial({ color: 'red' }), transparent = new THREE.MeshLambertMaterial({ color: 'red', transparent: true, depthWrite: false }); loader.materials.set('solid', solid);
      const source = `<scene><environment><shadows technique="${technique}" farDistance="10"><shadowCameraSetup type="uniform"/></shadows></environment><light name="light" type="${type}" powerScale="100"><position z="4"/><normal z="-1"/><lightAttenuation range="100" constant="1" linear="0" quadric="0"/></light><nodes><node><plane name="receiver" material="solid" width="2" height="2" xSegments="2" castShadows="false"><normal z="1"/></plane></node><node><position z="1"/><plane name="caster" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>`;
      const graph = await loader.parseAsync(source), object = graph.getObjectByName('receiver'), caster = graph.getObjectByName('caster'), light = graph.getObjectByName('light');
      if (mode === 'ogre') graph.userData.restoreOgreLighting();
      let sourceEvents = 0; solid.onBeforeRender = transparent.onBeforeRender = () => sourceEvents++;
      object.geometry.clearGroups(); object.geometry.addGroup(0, 6, 0); object.geometry.addGroup(6, 6, 1); object.material = [solid, transparent]; caster.material.colorWrite = caster.material.depthWrite = caster.receiveShadow = false; caster.material.shadowSide = THREE.DoubleSide;
      if (mode === 'ogre') applyOgreAttenuation(graph);
      const runtimeTransparent = object.material[1];
      const control = new THREE.Scene(), referenceLight = nativeLight(type), referenceCaster = nativeCaster(); control.add(referenceLight, referenceCaster);
      const left = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 'red' })), right = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 'red', transparent: true, depthWrite: false }));
      left.position.x = -0.5; right.position.x = 0.5; left.receiveShadow = true; right.receiveShadow = technique.endsWith('integrated'); control.add(left, right);
      let referenceEvents = 0; left.material.onBeforeRender = right.material.onBeforeRender = () => referenceEvents++;
      const checkHooks = count => { if (sourceEvents !== count || referenceEvents !== count) throw new Error(`Lost per-draw material hook: ${type}/${technique}/${mode}: ${sourceEvents}/${referenceEvents} expected ${count}`); };
      const importedCamera = camera(projection), nativeCamera = camera(projection);
      graph.userData.configureOgreShadows(renderer, importedCamera);
      render(graph, control, importedCamera, nativeCamera, [black, technique.endsWith('integrated') ? black : red], 3, 3, `slots/${type}/${projection}/${technique}/${mode}/${strict}/initial`);
      checkHooks(2);
      runtimeTransparent.depthWrite = true; right.material.depthWrite = true; right.receiveShadow = true;
      graph.userData.configureOgreShadows(renderer, importedCamera);
      render(graph, control, importedCamera, nativeCamera, [black, black], 3, 3, `slots/${type}/${projection}/${technique}/${mode}/${strict}/solid`);
      checkHooks(4);
      caster.position.x = referenceCaster.position.x = 3;
      render(graph, control, importedCamera, nativeCamera, [red, red], 2, 2, `slots/${type}/${projection}/${technique}/${mode}/${strict}/moved`);
      checkHooks(6);
      if (type === 'point' && mode === 'ogre') {
        light.userData.ogreAttenuation.range = 0; referenceLight.intensity = 0;
        const restore = applyOgreAttenuation(graph); restore(); applyOgreAttenuation(graph);
        render(graph, control, importedCamera, nativeCamera, [black, black], 2, 2, `slots/${type}/${projection}/${technique}/${mode}/${strict}/rebound-attenuation`);
        checkHooks(8);
      }
    }
    // A blended depth-writing source solid may receive the custom overlay;
    // transparent collection members are rendered normally after the shadow pass.
    for (const type of ['directional', 'point']) for (const projection of ['perspective', 'orthographic']) for (const technique of ['textureadditive', 'texturemodulative']) for (const depthWrite of [false, true]) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
      const [material] = new DotMaterialLoader().parse(`material red { technique { pass {\nlighting off\ndiffuse 1 0 0 1\nscene_blend alpha_blend\ndepth_write ${depthWrite ? 'on' : 'off'}\n} } }`);
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.strict = strict; loader.materials.set('red', material); loader.materials.set('provided', new THREE.ShadowMaterial());
      // Resolve the directional caster and receiver in separate R16F bins.
      // Frame both surfaces while retaining the receiver's screen footprint.
      const casterZ = type === 'directional' ? 64 : 1;
      const lightZ = type === 'directional' ? 90 : 4;
      const graph = await loader.parseAsync(`<scene><environment><shadows technique="${technique}" farDistance="10"><shadowTextures shadowReceiverMaterial="provided"/><shadowCameraSetup type="uniform"/></shadows></environment><light name="light" type="${type}" powerScale="100"><position z="${lightZ}"/><normal z="-1"/><lightAttenuation range="100"/></light><nodes><node><plane name="receiver" material="red" width="2" height="2" castShadows="false"><normal z="1"/></plane></node><node><position z="${casterZ}"/><plane name="caster" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>`);
      const caster = graph.getObjectByName('caster'), light = graph.getObjectByName('light'); caster.material.colorWrite = caster.material.depthWrite = caster.receiveShadow = false; caster.material.shadowSide = THREE.DoubleSide;
      const control = new THREE.Scene(), referenceCaster = nativeCaster(), referenceLight = nativeLight(type), reference = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 'red', depthWrite })); control.add(reference, referenceLight, referenceCaster);
      referenceCaster.position.z = casterZ; referenceLight.position.z = lightZ;
      if (depthWrite) { const overlay = new THREE.Mesh(reference.geometry, new THREE.ShadowMaterial({ depthWrite: false, depthFunc: THREE.EqualDepth })); overlay.receiveShadow = true; reference.add(overlay); }
      const importedCamera = camera(projection), nativeCamera = camera(projection);
      if (type === 'directional') for (const view of [importedCamera, nativeCamera]) {
        view.position.z = 80;
        if (view.isPerspectiveCamera) view.fov = 2 * Math.atan(1 / view.position.z) * 180 / Math.PI;
        view.updateProjectionMatrix();
      }
      graph.userData.configureOgreShadows(renderer, importedCamera);
      render(graph, control, importedCamera, nativeCamera, depthWrite ? [black, black] : [red, red], depthWrite ? 3 : 2, depthWrite ? 3 : 2, `overlay/${type}/${projection}/${technique}/${depthWrite}/${mode}/${strict}/initial`);
      caster.position.x = referenceCaster.position.x = 3;
      render(graph, control, importedCamera, nativeCamera, [red, red], depthWrite ? 2 : 1, depthWrite ? 2 : 1, `overlay/${type}/${projection}/${technique}/${depthWrite}/${mode}/${strict}/moved`);
      caster.position.x = referenceCaster.position.x = 0;
      render(graph, control, importedCamera, nativeCamera, depthWrite ? [black, black] : [red, red], depthWrite ? 3 : 2, depthWrite ? 3 : 2, `overlay/${type}/${projection}/${technique}/${depthWrite}/${mode}/${strict}/recovered`);
    }
    for (const kind of ['default', 'replace', 'source-alpha', 'alpha-blend']) for (const projection of ['perspective', 'orthographic']) for (const strict of [false, true]) for (const alphaFirst of [false, true]) {
      const alpha = 'diffuse 1 0 0 0.25', blend = ({ default: '', replace: 'scene_blend replace', 'source-alpha': 'separate_scene_blend src_alpha zero one zero', 'alpha-blend': 'scene_blend alpha_blend' })[kind];
      const materialLoader = new DotMaterialLoader(); materialLoader.strict = strict;
      const [material] = materialLoader.parse(`material alpha { technique { pass {\nlighting off\ndepth_write off\n${alphaFirst ? alpha + '\n' + blend : blend + '\n' + alpha}\n} } }`);
      const loader = new OgreMaxLoader(); loader.strict = strict; loader.materials.set('alpha', material);
      const graph = await loader.parseAsync('<scene><nodes><node><plane name="surface" material="alpha" width="2" height="2" castShadows="false"><normal z="1"/></plane></node></nodes></scene>'); graph.background = new THREE.Color('green').setRGB(0, 1, 0);
      const reference = new THREE.MeshBasicMaterial({ color: 'red', opacity: 0.25, depthWrite: false, blending: kind === 'default' ? THREE.NoBlending : THREE.CustomBlending, blendSrc: kind === 'source-alpha' || kind === 'alpha-blend' ? THREE.SrcAlphaFactor : THREE.OneFactor, blendDst: kind === 'alpha-blend' ? THREE.OneMinusSrcAlphaFactor : THREE.ZeroFactor, transparent: kind === 'alpha-blend' });
      if (kind === 'source-alpha') { reference.blendSrcAlpha = THREE.OneFactor; reference.blendDstAlpha = THREE.ZeroFactor; }
      const control = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), reference)); control.background = new THREE.Color().setRGB(0, 1, 0);
      const expected = kind === 'alpha-blend' ? [64, 191, 0, 207] : kind === 'source-alpha' ? [64, 0, 0, 64] : [255, 0, 0, 64];
      render(graph, control, camera(projection), camera(projection), [expected, expected], 1, 1, `alpha/${kind}/${projection}/${strict}/${alphaFirst}`);
    }
    renderer.setRenderTarget(null); target.dispose();
    return { pixels, controls, draws, controlDraws, cases, error: renderer.getContext().getError() };
  });
  assert.deepEqual(errors, []); assert.equal(result.error, 0);
  for (let index = 0; index < result.cases.length; index++) {
    const entry = result.cases[index]; assert.deepEqual(result.pixels[index], entry.expected, `${entry.label}; independent control=${JSON.stringify(result.controls[index])}`);
    assert.deepEqual(result.controls[index], entry.expected, `native/${entry.label}`);
    assert.equal(result.draws[index], entry.importedCalls, entry.label); assert.equal(result.controlDraws[index], entry.nativeCalls, `native/${entry.label}`);
  }
  assert.equal(result.cases.length, 432);
  console.log(JSON.stringify({ frames: result.cases.length, nativeControls: result.controls.length, pixels: result.pixels.length * 2, glError: result.error, errors }));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
