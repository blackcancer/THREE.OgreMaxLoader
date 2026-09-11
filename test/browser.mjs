import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script><canvas></canvas>');
    return;
  }
  const path = resolve(root, '.' + decodeURIComponent(pathname));
  if (!path.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try {
    const mime = { '.js': 'text/javascript', '.png': 'image/png', '.html': 'text/html' };
    response.setHeader('Content-Type', mime[extname(path)] || 'text/plain');
    response.end(await readFile(path));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.OGRE_CHROMIUM_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result = await page.evaluate(async () => {
    const THREE = await import('three');
    const { OgreMaxLoader } = await import('/OgreMaxLoader.js');
    const loader = new OgreMaxLoader(); loader.materialProfile = 'starmade';
    const scene = await loader.load('/exemple/res/models/PlayerMdl.scene');
    const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), preserveDrawingBuffer: true });
    renderer.setSize(640, 480);
    const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.01, 100);
    camera.position.set(2, 1, 2); camera.lookAt(0, 0.5, 0);
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(2, 3, 2); scene.add(sun);
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(THREE.AnimationClip.findByName(scene.animations, 'StandESaluteA')).play();
    for (let i = 0; i < 10; i++) { mixer.update(0.1); renderer.render(scene, camera); }
    const gl = renderer.getContext();
    const pixels = new Uint8Array(640 * 480 * 4);
    gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let coloured = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 20) coloured++;
    const animatedDrawCalls = renderer.info.render.calls;
    // An actual static XML draw also checks the original unbound-SkinnedMesh defect.
    const staticRoot = loader.parse('<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="1" y="0" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>').mesh;
    const staticScene = new THREE.Scene(); staticScene.add(staticRoot, new THREE.AmbientLight()); renderer.render(staticScene, camera);
    const staticDrawCalls = renderer.info.render.calls;
    renderer.render(scene, camera);
    return { coloured, animatedDrawCalls, staticDrawCalls, error: gl.getError(), animations: scene.animations.length };
  });
  assert.deepEqual(errors, []);
  assert.equal(result.error, 0);
  assert.ok(result.coloured > 100, 'Rendered model must produce visible non-background pixels');
  assert.ok(result.animatedDrawCalls > 0 && result.staticDrawCalls > 0);
  await mkdir(resolve(root, 'test-results'), { recursive: true });
  await page.screenshot({ path: resolve(root, 'test-results/PlayerMdl.png') });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
