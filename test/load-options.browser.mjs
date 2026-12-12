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
    const T = await import('three'), { OgreMaxLoader, OgreMaxLoadOptions: O } = await import('/OgreMaxLoader.js');
    const renderer = new T.WebGLRenderer({ canvas: document.querySelector('canvas') }); renderer.setSize(9, 9);
    const target = new T.WebGLRenderTarget(9, 9), sample = new Uint8Array(4), frames = [];
    const camera = projection => {
      const result = projection === 'perspective' ? new T.PerspectiveCamera(2 * Math.atan(1 / 5) * 180 / Math.PI, 1, 1, 100) : new T.OrthographicCamera(-1, 1, 1, -1, 1, 100);
      result.position.z = 5; return result;
    };
    const render = (graph, control, importedCamera, nativeCamera, label) => {
      const pixels = [];
      for (const [scene, camera] of [[graph, importedCamera], [control, nativeCamera]]) {
        renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        const probes = [];
        for (const x of [4, 1]) { renderer.readRenderTargetPixels(target, x, 4, 1, 1, sample); probes.push([...sample]); }
        pixels.push({ probes, calls: renderer.info.render.calls });
      }
      frames.push({ label, imported: pixels[0], control: pixels[1] });
    };
    // Fixed hand-derived source vectors and independent native lighting/geometry:
    // no imported light direction, conversion helper, material hook or state is
    // used to construct the control.
    for (const axis of ['x', 'y', 'z']) for (const convert of [false, true]) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) for (const method of ['parse', 'parseAsync']) {
      const loader = new OgreMaxLoader(); loader.loadOptions = O.SET_DEFAULT_LIGHTING; loader.convertCoordinates = convert; loader.lightingMode = mode; loader.strict = strict;
      const borrowed = new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide }); loader.materials.set('red', borrowed);
      const normal = !convert || axis === 'y' ? '<normal z="1"/>' : axis === 'x' ? '<normal z="1"/>' : '<normal y="-1"/>';
      const source = `<scene upAxis="${axis}" unitsPerMeter="2"><nodes><node><plane name="receiver" material="red" width="${convert ? 4 : 2}" height="${convert ? 4 : 2}">${normal}<upVector x="1"/></plane></node></nodes></scene>`;
      const graph = method === 'parse' ? loader.parse(source).scene : await loader.parseAsync(source);
      const control = new T.Scene(), mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide })); control.add(mesh);
      const nativeLight = new T.DirectionalLight(new T.Color(.9, .9, .9));
      // Source (-1,1,0) for Y, (-1,0,1) otherwise. X->Y conversion rotates
      // +90 around Z; Z->Y rotates -90 around X.
      nativeLight.position.fromArray(!convert ? (axis === 'y' ? [-1, 1, 0] : [-1, 0, 1]) : axis === 'x' ? [0, -1, 1] : [-1, 1, 0]);
      control.add(nativeLight, new T.AmbientLight(new T.Color(.2, .2, .2)));
      const importedCamera = camera(projection), nativeCamera = camera(projection), label = `${axis}/${convert}/${projection}/${mode}/${strict}/${method}`;
      render(graph, control, importedCamera, nativeCamera, `${label}/default`);
      const light = graph.getObjectByName('__defaultDirectionalLight'); light.visible = false; nativeLight.visible = false;
      render(graph, control, importedCamera, nativeCamera, `${label}/disabled`);
      light.visible = true; nativeLight.visible = true;
      render(graph, control, importedCamera, nativeCamera, `${label}/recovered`);
      graph.userData.restoreOgreLighting?.();
      borrowed.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
    }
    // Selection of nodes/environment/root lights changes actual rendered pixels;
    // a nested light remains eligible while malformed skipped source needs no IO.
    for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) for (const mask of [0, O.SKIP_NODES, O.SKIP_SCENE_LIGHT, O.SKIP_ENVIRONMENT, O.SKIP_NODES | O.SKIP_ENVIRONMENT | O.SET_DEFAULT_LIGHTING]) {
      const loader = new OgreMaxLoader(); loader.loadOptions = mask; loader.strict = strict; loader.lightingMode = mode;
      const material = new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide }); loader.materials.set('red', material);
      const source = '<scene><environment><colourBackground b="1"/><colourAmbient r="1"/></environment><light name="root" type="directional"><normal z="-1"/></light><nodes><node><plane material="red" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>';
      const graph = await loader.parseAsync(source), control = new T.Scene();
      if (!(mask & O.SKIP_ENVIRONMENT)) { control.background = new T.Color(0, 0, 1); control.add(new T.AmbientLight(new T.Color(1, 0, 0))); }
      if (!(mask & O.SKIP_NODES)) control.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide })));
      if (!(mask & O.SKIP_SCENE_LIGHT)) { const light = new T.DirectionalLight(); light.position.set(0, 0, 1); control.add(light); }
      // Root LoadLight suppresses SET_DEFAULT_LIGHTING, even if nodes/environment
      // are skipped. These cases retain only the explicitly created root light.
      render(graph, control, camera(projection), camera(projection), `selection/${projection}/${mode}/${strict}/${mask}`);
      graph.userData.restoreOgreLighting?.(); material.dispose();
    }
    const { combineFlags } = await import('/src/render-flags.js');
    for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) for (const method of ['parse', 'parseAsync']) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.lightingMode = mode;
      loader.materials.set('red', new T.MeshBasicMaterial({ color: 0xff0000, side: T.DoubleSide }));
      loader.materials.set('blue', new T.MeshBasicMaterial({ color: 0x0000ff, side: T.DoubleSide }));
      const first = '<visibilityFlags><visibilityFlag name="selected" bit="1"/><visibilityFlag name="selected" bit="1"/></visibilityFlags>';
      const second = '<visibilityFlags><visibilityFlag name="selected" bit="2"/></visibilityFlags>';
      const content = '<nodes><node><plane material="red" width="2" height="2" visibilityFlags="2"><normal z="1"/></plane><plane material="blue" width="2" height="2" visibilityFlags="4"><normal z="1"/></plane></node></nodes>';
      const parse = async flags => { const source = `<scene>${flags}${content}</scene>`; return method === 'parse' ? loader.parse(source).scene : loader.parseAsync(source); };
      const control = new T.Scene();
      for (const [colour, layer] of [[0xff0000, 1], [0x0000ff, 2]]) { const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ color: colour, side: T.DoubleSide })); mesh.layers.set(layer); control.add(mesh); }
      const importedCamera = camera(projection), nativeCamera = camera(projection), label = `aliases/${dialect}/${projection}/${mode}/${strict}/${method}`;
      const renderAlias = (graph, expectedMask, phase) => {
        const aliases = graph.userData.ogreVisibilityFlagAliases;
        importedCamera.layers.mask = combineFlags(aliases, aliases.has('selected') ? ['selected'] : []);
        nativeCamera.layers.mask = expectedMask;
        render(graph, control, importedCamera, nativeCamera, `${label}/${phase}`);
      };
      const red = await parse(first); renderAlias(red, 2, 'red');
      const blue = await parse(first + second); renderAlias(blue, 4, 'blue');
      const empty = await parse(first + '<visibilityFlags/>'); renderAlias(empty, 0, 'empty');
      let rejected = false;
      try { await parse('<visibilityFlags><visibilityFlag name="selected" bit="32"/></visibilityFlags>' + second); }
      catch (error) { if (error.code !== 'E_RANGE') throw error; rejected = true; }
      if (!rejected) throw new Error(`${label}: overwritten invalid alias accepted`);
      renderAlias(blue, 4, 'retained'); renderAlias(await parse(first), 2, 'retry');
    }
    const glError = renderer.getContext().getError(); target.dispose(); renderer.dispose();
    return { frames, glError };
  });
  assert.deepEqual(errors, []); assert.equal(result.glError, 0); assert.equal(result.frames.length, 488);
  for (const frame of result.frames) {
    assert.deepEqual(frame.imported, frame.control, frame.label);
    const [axis, conversion] = frame.label.split('/');
    const selection = frame.label.startsWith('selection/'), aliases = frame.label.startsWith('aliases/'), phase = frame.label.split('/').at(-1), mask = Number(phase);
    const expected = aliases ? { red: [255, 0, 0, 255], retry: [255, 0, 0, 255], blue: [0, 0, 255, 255], retained: [0, 0, 255, 255], empty: [0, 0, 0, 255] }[phase] : selection ? { 0: [162, 0, 0, 255], 8: [0, 0, 255, 255], 128: [81, 0, 0, 255], 1: [81, 0, 0, 255], 32777: [0, 0, 0, 255] }[mask]
      : [!frame.label.endsWith('/disabled') && axis !== 'y' && (conversion === 'false' || axis === 'x') ? 68 : 16, 0, 0, 255];
    assert.deepEqual(frame.imported.probes, [expected, expected], frame.label);
    assert.equal(frame.imported.calls, (selection && [8, 32777].includes(mask)) || (aliases && phase === 'empty') ? 0 : 1, frame.label);
  }
  console.log(JSON.stringify({ frames: result.frames.length, nativeControls: result.frames.length, pixels: result.frames.length * 2, glError: result.glError, errors }));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
