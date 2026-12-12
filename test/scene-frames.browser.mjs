import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const virtual = new Map([
  ['/lamp.model', '<model><light name="light" power="0" visible="false"/></model>'],
  ['/reserved.model', '<model><light name="__defaultDirectionalLight" power="0" visible="false"/></model>'],
  ['/body.skeleton.xml', '<skeleton><bones><bone id="0" name="root"><position x="0" y="0" z="0"/></bone></bones></skeleton>'],
  ['/body.mesh.xml', '<mesh><submeshes><submesh usesharedvertices="false"><faces count="1"><face v1="0" v2="1" v3="2"/></faces><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="1" y="0" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><boneassignments><vertexboneassignment vertexindex="0" boneindex="0" weight="1"/><vertexboneassignment vertexindex="1" boneindex="0" weight="1"/><vertexboneassignment vertexindex="2" boneindex="0" weight="1"/></boneassignments></submesh></submeshes><skeletonlink name="body.skeleton"/></mesh>']
]);
const server = createServer(async (request, response) => {
  if (request.url === '/') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>'); return;
  }
  if (virtual.has(request.url)) { response.setHeader('Content-Type', 'application/xml'); response.end(virtual.get(request.url)); return; }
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
    const renderer = new T.WebGLRenderer({ canvas: document.querySelector('canvas') }); renderer.setSize(17, 17);
    const target = new T.WebGLRenderTarget(17, 17), sample = new Uint8Array(4), frames = [];
    const projectionXML = type => `type="${type}" fov="0.39479111969976155" aspectRatio="1" orthoWidth="2"`;
    const nativeCamera = projection => projection === 'perspective' ? new T.PerspectiveCamera(2 * Math.atan(1 / 5) * 180 / Math.PI, 1, 1, 100) : new T.OrthographicCamera(-1, 1, 1, -1, 1, 100);
    const frameQuaternion = axis => axis === 'x' ? new T.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2).normalize() : axis === 'z' ? new T.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2).normalize() : new T.Quaternion();
    const render = (graph, control, importedCamera, controlCamera, label, expected) => {
      const values = [];
      for (const [scene, camera] of [[graph, importedCamera], [control, controlCamera]]) {
        renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        const probes = [];
        for (const x of [8, 3]) { renderer.readRenderTargetPixels(target, x, 8, 1, 1, sample); probes.push([...sample]); }
        values.push({ probes, calls: renderer.info.render.calls });
      }
      frames.push({ label, imported: values[0], control: values[1], expected });
    };
    // Independent native camera poses are derived from fixed source components,
    // not imported matrices, controller/target helpers or material variants.
    for (const axis of ['x', 'y', 'z']) for (const converted of [false, true]) for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.convertCoordinates = converted; loader.strict = strict; loader.lightingMode = mode; loader.loadOptions = O.SET_DEFAULT_LIGHTING;
      loader.materials.set('red', new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide }));
      const initialAngle = Math.PI / 12;
      const source = `<scene upAxis="${axis}" unitsPerMeter="2"><camera name="view" ${projectionXML(projection)}><position z="5"/><clipping near="1" far="100"/></camera><light name="sun" type="directional" power="${Math.PI}"><normal z="-2"/></light><nodes><position x="0.5"/><rotation qx="0" qy="${Math.sin(initialAngle / 2)}" qz="0" qw="${Math.cos(initialAngle / 2)}"/><scale factor="1.2"/><node><plane name="receiver" material="red" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>`;
      const graph = await loader.parseAsync(source), rootNode = graph.getObjectByName('nodes'), importedCamera = graph.getObjectByName('view'), importedLight = graph.getObjectByName('sun');
      if (graph.getObjectByName('__defaultDirectionalLight')) throw new Error('Source LoadLight did not suppress default lighting');
      const control = new T.Scene(), coordinates = new T.Group(), node = new T.Group(); control.add(coordinates); coordinates.add(node);
      if (converted) { coordinates.quaternion.copy(frameQuaternion(axis)); coordinates.scale.setScalar(.5); }
      const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide })); node.add(mesh);
      const nativeLight = new T.DirectionalLight(0xffffff, Math.PI); nativeLight.position.set(0, 0, 1).applyQuaternion(coordinates.quaternion); control.add(nativeLight);
      const camera = nativeCamera(projection), label = `frames/${axis}/${converted}/${dialect}/${projection}/${mode}/${strict}`;
      const nativePose = (x, angle, scale) => {
        node.position.set(x, 0, 0); node.quaternion.set(0, Math.sin(angle / 2), 0, Math.cos(angle / 2)).normalize(); node.scale.setScalar(scale);
        camera.position.set(dialect === 'ogremax' ? 0 : x + 5 * scale * Math.sin(angle), 0, dialect === 'ogremax' ? 5 : 5 * scale * Math.cos(angle));
        camera.position.applyQuaternion(coordinates.quaternion).multiplyScalar(converted ? .5 : 1);
        camera.quaternion.copy(coordinates.quaternion); if (dialect === 'dotscene') camera.quaternion.multiply(node.quaternion);
      };
      nativePose(.5, initialAngle, 1.2); render(graph, control, importedCamera, camera, `${label}/initial`);
      const angle = Math.PI / 6;
      rootNode.position.x = 2; rootNode.quaternion.set(0, Math.sin(angle / 2), 0, Math.cos(angle / 2)).normalize(); rootNode.scale.setScalar(.8);
      nativePose(2, angle, .8); render(graph, control, importedCamera, camera, `${label}/root-shift`);
      rootNode.position.x = .5; rootNode.quaternion.set(0, Math.sin(initialAngle / 2), 0, Math.cos(initialAngle / 2)).normalize(); rootNode.scale.setScalar(1.2);
      nativePose(.5, initialAngle, 1.2); render(graph, control, importedCamera, camera, `${label}/root-restored`);
      importedLight.visible = false; nativeLight.visible = false; render(graph, control, importedCamera, camera, `${label}/light-off`, [0, 0, 0, 255]);
      importedLight.visible = true; nativeLight.visible = true; render(graph, control, importedCamera, camera, `${label}/light-restored`);
      graph.userData.restoreOgreLighting?.();
    }
    const receiver = '<node name="receiverOwner"><position x="-100"/><plane name="receiver" material="red" width="2" height="2"><normal z="1"/></plane></node>';
    const explicitLight = '<light name="loaded" power="0" visible="false"/>';
    for (const origin of ['root', 'node', 'bone', 'model', 'adapter', 'reserved']) for (const skipped of [false, true]) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode; loader.loadOptions = O.SET_DEFAULT_LIGHTING | (skipped ? O.SKIP_SCENE_LIGHT : 0);
      loader.materials.set('red', new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide }));
      loader.adapters.externalItem = () => { const light = new T.PointLight(); light.visible = false; return light; };
      const extra = origin === 'node' ? `<node>${explicitLight}</node>` : origin === 'bone' ? `<node><entity meshFile="body.mesh" visible="false"><boneAttachments><boneAttachment bone="root">${explicitLight}</boneAttachment></boneAttachments></entity></node>` : origin === 'model' || origin === 'reserved' ? `<modelInstance name="${origin === 'reserved' ? '' : 'M'}" modelName="${origin === 'reserved' ? 'reserved' : 'lamp'}.model"/>` : '';
      const outer = origin === 'root' ? explicitLight : origin === 'adapter' ? '<externals><item type="custom"/></externals>' : '';
      const scene = `<scene upAxis="z"><camera name="view" ${projectionXML(projection)}><position z="5"/><clipping near="1" far="100"/></camera>${outer}<nodes><position x="100"/>${receiver}${extra}</nodes></scene>`;
      const graph = await loader.parseAsync(scene, window.location.href), camera = graph.getObjectByName('view');
      const hasFallback = origin !== 'reserved' && (['model', 'adapter'].includes(origin) || (skipped && ['root', 'bone'].includes(origin)));
      const control = new T.Scene(); control.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide })));
      let light;
      if (hasFallback) { light = new T.DirectionalLight(new T.Color(.9, .9, .9)); light.position.set(-1, 0, 1); control.add(light, new T.AmbientLight(new T.Color(.2, .2, .2))); }
      const nativeView = nativeCamera(projection); nativeView.position.z = 5;
      const expected = [hasFallback ? 68 : 0, 0, 0, 255], label = `fallback/${origin}/${skipped}/${projection}/${mode}/${strict}`;
      render(graph, control, camera, nativeView, `${label}/loaded`, expected);
      graph.getObjectByName('nodes').position.x = 200; graph.getObjectByName('receiverOwner').position.x = -200;
      render(graph, control, camera, nativeView, `${label}/root-shift`, expected);
      let rejected = false;
      try { await loader.parseAsync('<scene><camera fov="NaN"/></scene>'); } catch (error) { if (error.code !== 'E_FORMAT') throw error; rejected = true; }
      if (!rejected) throw new Error('Malformed camera was accepted');
      render(graph, control, camera, nativeView, `${label}/retained`, expected);
      const retry = await loader.parseAsync(`<scene upAxis="z"><camera name="view" ${projectionXML(projection)}><position z="5"/><clipping near="1" far="100"/></camera><nodes><position x="100"/>${receiver}</nodes></scene>`);
      const recovered = new T.Scene(); recovered.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshLambertMaterial({ color: 0xff0000, side: T.DoubleSide })));
      const recoveredLight = new T.DirectionalLight(new T.Color(.9, .9, .9)); recoveredLight.position.set(-1, 0, 1); recovered.add(recoveredLight, new T.AmbientLight(new T.Color(.2, .2, .2)));
      render(retry, recovered, retry.getObjectByName('view'), nativeView, `${label}/retry`, [68, 0, 0, 255]);
      graph.userData.restoreOgreLighting?.(); retry.userData.restoreOgreLighting?.();
    }
    const glError = renderer.getContext().getError(); target.dispose(); renderer.dispose(); return { frames, glError };
  });
  assert.deepEqual(errors, []); assert.equal(result.glError, 0); assert.equal(result.frames.length, 864);
  for (const frame of result.frames) {
    assert.deepEqual(frame.imported, frame.control, frame.label);
    if (frame.expected) assert.deepEqual(frame.imported.probes, [frame.expected, frame.expected], frame.label);
    if (frame.label.startsWith('fallback/')) assert.equal(frame.imported.calls, 1, frame.label);
  }
  console.log(JSON.stringify({ frames: result.frames.length, nativeControls: result.frames.length, pixels: result.frames.length * 2, glError: result.glError, errors }));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
