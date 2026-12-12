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
    response.end('<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>');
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
    const { OgreMaxLoader, getOgreSubMesh, renderAtDistance, applyOgreAttenuation, updateOgreBillboards, queryOgreScene, getOgreObjectByName, installOgreAnimationStates } = await import('/OgreMaxLoader.js');
    const { ogreWorldPosition } = await import('/src/camera.js');
    const { materials: parseOgreMaterials } = await import('/src/material.js');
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
    const featureLoader = new OgreMaxLoader();
    featureLoader.materials.set('white', new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const featureCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 20);
    featureCamera.position.z = 5;
    const sample = new Uint8Array(4);
    const bufferLoader = new OgreMaxLoader(); bufferLoader.strict = true;
    bufferLoader.materials.set('bufferRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    const bufferScene = await bufferLoader.parseAsync('<scene><nodes><node><plane name="editable" width="0.5" height="0.5" material="bufferRed"><normal z="1"/><vertexBuffer usage="static"/><vertexBuffer usage="dynamic" useShadow="false"/><indexBuffer usage="static"/><indexBuffer usage="dynamicwriteonly"/></plane></node></nodes></scene>');
    bufferScene.background = new THREE.Color(0);
    const bufferGeometry = bufferScene.getObjectByName('editable').geometry;
    const bufferCamera = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 20); bufferCamera.position.z = 5;
    const bufferUploads = [], bufferPixels = [];
    const previousBufferData = gl.bufferData, previousBufferSubData = gl.bufferSubData;
    gl.bufferData = function(...args) { bufferUploads.push({ operation: 'allocate', target: args[0], usage: args[2] }); return previousBufferData.apply(this, args); };
    gl.bufferSubData = function(...args) { bufferUploads.push({ operation: 'update', target: args[0] }); return previousBufferSubData.apply(this, args); };
    try {
      renderer.render(bufferScene, bufferCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); bufferPixels.push(Array.from(sample));
      const positions = bufferGeometry.attributes.position;
      for (let index = 0; index < positions.count; index++) positions.setX(index, positions.getX(index) + 1);
      positions.needsUpdate = true; bufferGeometry.computeBoundingSphere();
      renderer.render(bufferScene, bufferCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); bufferPixels.push(Array.from(sample));
      gl.readPixels(480, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); bufferPixels.push(Array.from(sample));
      bufferGeometry.index.array.fill(0); bufferGeometry.index.needsUpdate = true;
      renderer.render(bufferScene, bufferCamera);
      gl.readPixels(480, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); bufferPixels.push(Array.from(sample));
    } finally { gl.bufferData = previousBufferData; gl.bufferSubData = previousBufferSubData; }
    const rotationPixels = [];
    for (const [angle, order] of [[0, 'xyz'], [Math.PI / 2, 'zxy']]) {
      const ordered = await featureLoader.parseAsync(`<scene><nodes><node><rotation angleX="${angle}" order="${order}"/><plane width="2" height="0.4" material="white"><normal z="1"/></plane></node></nodes></scene>`);
      ordered.background = new THREE.Color(0);
      renderer.render(ordered, featureCamera);
      const pixels = [];
      for (const [x, y] of [[400, 240], [320, 320]]) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      rotationPixels.push(pixels);
    }
    featureLoader.materials.set('targetRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    featureLoader.materials.set('targetGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide }));
    const axisUnitPixels = [];
    for (const axis of ['x', 'y', 'z']) {
      const normal = axis === 'z' ? 'y' : 'z';
      const source = `<scene upAxis="${axis}" unitsPerMeter="100" unitType="descriptive"><nodes><node><position ${axis}="50"/><plane material="targetRed" width="40" height="40"><normal ${normal}="1"/></plane></node></nodes></scene>`;
      const pixels = [];
      for (const convert of [false, true]) {
        featureLoader.convertCoordinates = convert;
        const axisScene = await featureLoader.parseAsync(source);
        axisScene.background = new THREE.Color(0);
        renderer.render(axisScene, featureCamera);
        gl.readPixels(320, 298, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      axisUnitPixels.push(pixels);
    }
    const zeroUnitPixels = [];
    for (const units of ['', ' unitsPerMeter="0"']) {
      const source = `<scene upAxis="z"${units}><nodes><node><position z="0.5"/><plane material="targetRed" width="0.4" height="0.4"><normal y="1"/></plane></node></nodes></scene>`;
      featureLoader.convertCoordinates = true;
      const converted = await featureLoader.parseAsync(source);
      converted.background = new THREE.Color(0);
      renderer.render(converted, featureCamera);
      gl.readPixels(320, 298, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      zeroUnitPixels.push(Array.from(sample));
    }
    featureLoader.convertCoordinates = false;
    const planeOrderPixels = [];
    for (const children of [
      '<normal x="1"/><upVector z="1"/><normal z="1"/><upVector y="1"/>',
      '<normal z="1"/><upVector y="1"/><upVector x="1"/>'
    ]) {
      const orderedPlane = await featureLoader.parseAsync(`<scene><nodes><node><plane material="targetRed" width="2" height="0.4">${children}</plane></node></nodes></scene>`);
      orderedPlane.background = new THREE.Color(0);
      renderer.render(orderedPlane, featureCamera);
      const pixels = [];
      for (const [x, y] of [[400, 240], [320, 320]]) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      planeOrderPixels.push(pixels);
    }
    const sourcePlanePixels = [];
    const planeDefaultPixels = [], planeDefaultDraws = [], planeDefaultControls = [];
    const planeDefaultTarget = new THREE.WebGLRenderTarget(5, 5);
    const planeUVMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: 'varying vec2 planeUV; void main(){ planeUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 planeUV; void main(){ gl_FragColor=planeUV.y<0.5 ? (planeUV.x<0.5 ? vec4(1,0,0,1) : vec4(0,1,0,1)) : (planeUV.x<0.5 ? vec4(0,0,1,1) : vec4(1,1,1,1)); }'
    });
    for (const direction of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [1, 2, 3]]) for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const explicit of [false, true]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.materials.set('planeUV', planeUVMaterial);
      const [x, y, z] = direction, content = `<plane name="basis" material="planeUV" width="2" height="4"><normal x="${x}" y="${y}" z="${z}"/>${explicit ? '<upVector z="1"/>' : ''}</plane>`;
      const imported = await loader.parseAsync(kind === 'scene' ? `<scene><nodes><node>${content}</node></nodes></scene>` : `<model>${content}</model>`);
      const drawScene = new THREE.Scene(); drawScene.add(imported);
      // Independent view axes: camera right = normalize(+Z cross N). Source
      // default Y = +Z must place the UV quadrants in this exact order, even
      // though the oblique source plane's Y is not projected onto its normal.
      const view = projection === 'perspective' ? new THREE.PerspectiveCamera(40, 1, 0.1, 20) : new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 20);
      view.up.set(0, 0, 1); view.position.set(x, y, z).normalize().multiplyScalar(5); view.lookAt(0, 0, 0);
      renderer.setRenderTarget(planeDefaultTarget); renderer.setClearColor(0, 1); renderer.render(drawScene, view); planeDefaultDraws.push(renderer.info.render.calls);
      for (const [px, py] of [[1, 3], [3, 3], [1, 1], [3, 1]]) { renderer.readRenderTargetPixels(planeDefaultTarget, px, py, 1, 1, sample); planeDefaultPixels.push(Array.from(sample)); }
      if (imported.getObjectByName('basis').userData.ogrePlaneDefaultUpFallback) throw new Error('Valid source default plane unexpectedly used compatibility fallback');
    }
    for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = 'dotscene'; loader.lightingMode = mode; loader.materials.set('planeUV', planeUVMaterial);
      const graph = await loader.parseAsync('<scene><nodes><node><plane material="planeUV" width="2" height="4"><normal y="1"/></plane></node></nodes></scene>');
      const view = projection === 'perspective' ? new THREE.PerspectiveCamera(40, 1, 0.1, 20) : new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 20);
      view.up.set(0, 0, 1); view.position.y = 5; view.lookAt(0, 0, 0);
      renderer.setRenderTarget(planeDefaultTarget); renderer.setClearColor(0, 1); renderer.render(graph, view); planeDefaultDraws.push(renderer.info.render.calls);
      for (const [px, py] of [[1, 3], [3, 3], [1, 1], [3, 1]]) { renderer.readRenderTargetPixels(planeDefaultTarget, px, py, 1, 1, sample); planeDefaultControls.push(Array.from(sample)); }
    }
    renderer.setRenderTarget(null); planeDefaultTarget.dispose(); planeUVMaterial.dispose();
    const planeDefaults = { pixels: planeDefaultPixels, draws: planeDefaultDraws, controls: planeDefaultControls };
    const drawableRecoveryPixels = [], drawableRecoveryDraws = [];
    const drawableRecoveryTarget = new THREE.WebGLRenderTarget(1, 1);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const invalid of ['plane', 'billboardSet']) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('drawableBorrowed', borrowed); let disposed = 0, mounts = 0;
      borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Drawable preflight allowed resource effects'); };
      const definitions = '<plane material="drawableBorrowed" width="1" height="1"><normal z="1"/></plane><billboardSet material="drawableBorrowed" width="1" height="1"><billboard/></billboardSet>';
      const wrap = (content, resources = '') => kind === 'scene' ? `<scene>${resources}<nodes><node>${content}</node></nodes></scene>` : `<model><node>${content}</node></model>`;
      const original = await loader.parseAsync(wrap(definitions));
      const view = projection === 'perspective' ? new THREE.PerspectiveCamera(45, 1, 0.1, 10) : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); view.position.z = 5;
      const draw = graph => {
        const rendered = kind === 'scene' ? graph : new THREE.Scene().add(graph); renderer.setRenderTarget(drawableRecoveryTarget); renderer.setClearColor(0, 1); renderer.render(rendered, view);
        renderer.readRenderTargetPixels(drawableRecoveryTarget, 0, 0, 1, 1, sample); drawableRecoveryPixels.push(Array.from(sample)); drawableRecoveryDraws.push(renderer.info.render.calls);
      };
      draw(original);
      const mistake = invalid === 'plane' ? '<plane material="missing" width="0"><normal y="1"/></plane>' : '<billboardSet material="missing" type="mistake"><billboard/></billboardSet>';
      let rejected = false; try { await loader.parseAsync(wrap(mistake, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures/>')); } catch (error) { if (error.code !== 'E_FORMAT') throw error; rejected = true; }
      if (!rejected || mounts !== 0 || disposed !== 0) throw new Error('Drawable malformed input did not reject before resources');
      draw(original); borrowed.color.set(0x00ff00); draw(await loader.parseAsync(wrap(definitions)));
      if (disposed !== 0) throw new Error('Drawable retry disposed borrowed material');
    }
    renderer.setRenderTarget(null); drawableRecoveryTarget.dispose();
    const cameraRecoveryPixels = [], cameraRecoveryDraws = [];
    const cameraRecoveryTarget = new THREE.WebGLRenderTarget(1, 1);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const invalid of ['clipping', 'data']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('cameraBorrowed', borrowed); let disposed = 0, mounts = 0;
      borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Camera preflight allowed resource effects'); };
      const viewXML = `<camera name="cameraRecovery" type="${projection}" fov="1" aspectRatio="1" orthoWidth="2"><position z="5"/><normal z="-1"/><clipping near="1" far="10"/></camera>`;
      const planeXML = '<plane material="cameraBorrowed" width="1" height="1"><normal z="1"/></plane>';
      const wrap = (content, resources = '') => kind === 'scene' ? `<scene>${resources}<nodes><node>${content}</node></nodes></scene>` : `<model><node>${content}</node></model>`;
      const original = await loader.parseAsync(wrap(viewXML + planeXML));
      const draw = graph => {
        const rendered = kind === 'scene' ? graph : new THREE.Scene().add(graph), view = graph.getObjectByName('cameraRecovery');
        if (view.isOrthographicCamera !== (projection === 'orthographic' ? true : undefined)) throw new Error('Camera recovery projection changed');
        renderer.setRenderTarget(cameraRecoveryTarget); renderer.setClearColor(0, 1); renderer.render(rendered, view);
        renderer.readRenderTargetPixels(cameraRecoveryTarget, 0, 0, 1, 1, sample); cameraRecoveryPixels.push(Array.from(sample)); cameraRecoveryDraws.push(renderer.info.render.calls);
      };
      draw(original);
      const mistake = invalid === 'clipping' ? '<camera><clipping near="10" far="1"/></camera>' : '<camera><userData><property name="count" type="int" data="1.5"/></userData></camera>';
      let rejected = false; try { await loader.parseAsync(wrap(mistake + '<entity meshFile="missing.mesh"/>', '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures/>')); } catch (error) { if (error.code !== 'E_FORMAT') throw error; rejected = true; }
      if (!rejected || mounts !== 0 || disposed !== 0) throw new Error('Camera input did not reject before resources');
      draw(original); borrowed.color.set(0x00ff00); draw(await loader.parseAsync(wrap(viewXML + planeXML)));
      if (disposed !== 0) throw new Error('Camera retry disposed borrowed material');
    }
    renderer.setRenderTarget(null); cameraRecoveryTarget.dispose();
    const entityRecoveryPixels = [], entityRecoveryDraws = [], entityRecoveryTarget = new THREE.WebGLRenderTarget(1, 1);
    const entityRecoveryMesh = '<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-1" y="-1" z="0"/></vertex><vertex><position x="1" y="-1" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>';
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const invalid of ['mask', 'override', 'data']) {
      const loader = new OgreMaxLoader(new THREE.LoadingManager()); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect;
      loader.manager.setURLModifier(url => url.endsWith('entityRecovery.mesh.xml') ? `data:text/xml,${encodeURIComponent(entityRecoveryMesh)}` : url);
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('entityBorrowed', borrowed); let disposed = 0, mounts = 0;
      borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Entity preflight allowed archive effects'); };
      const viewXML = `<camera name="entityView" type="${projection}" fov="1" aspectRatio="1" orthoWidth="2"><position z="5"/><normal z="-1"/><clipping near="1" far="10"/></camera>`;
      const definition = '<entity name="entityBody" meshFile="entityRecovery.mesh" material="entityBorrowed" queryFlags="2147483648"><vertexBuffer usage="dynamic"/><subentities><subentity index="0" materialName="entityBorrowed"/></subentities></entity>';
      const wrap = (content, resources = '') => kind === 'scene' ? `<scene>${resources}<nodes><node>${viewXML}${content}</node></nodes></scene>` : `<model><node>${viewXML}${content}</node></model>`;
      const original = await loader.parseAsync(wrap(definition));
      const draw = graph => {
        const rendered = kind === 'scene' ? graph : new THREE.Scene().add(graph);
        renderer.setRenderTarget(entityRecoveryTarget); renderer.setClearColor(0, 1); renderer.render(rendered, graph.getObjectByName('entityView'));
        renderer.readRenderTargetPixels(entityRecoveryTarget, 0, 0, 1, 1, sample); entityRecoveryPixels.push(Array.from(sample)); entityRecoveryDraws.push(renderer.info.render.calls);
      };
      draw(original);
      const mistake = invalid === 'mask' ? '<entity meshFile="missing.mesh" queryFlags="4294967296"/>'
        : invalid === 'override' ? '<entity meshFile="missing.mesh"><subentities><subentity index="1"/></subentities></entity>'
          : '<entity meshFile="missing.mesh"><userData><property name="count" type="int" data="0.5"/></userData></entity>';
      let rejected = false;
      try { await loader.parseAsync(wrap(mistake, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>')); }
      catch (error) { if (!['E_FORMAT', 'E_RANGE'].includes(error.code)) throw error; rejected = true; }
      if (!rejected || mounts !== 0 || disposed !== 0) throw new Error('Entity malformed input acquired resource effects');
      draw(original); borrowed.color.set(0x00ff00); const recovered = await loader.parseAsync(wrap(definition)); draw(recovered);
      recovered.getObjectByName('entityBody').traverse(object => { if (object.geometry && object.geometry.attributes.position.usage !== THREE.DynamicDrawUsage) throw new Error('Entity retry lost buffer policy'); });
      if (disposed !== 0) throw new Error('Entity retry disposed borrowed material');
    }
    renderer.setRenderTarget(null); entityRecoveryTarget.dispose();
    // A 0.2-unit plane on the 1x1 target produced no fragment in both imported
    // and independent native controls. Keep that geometry, using a 5x5 target
    // and its centre pixel so subpixel rasterization does not hide pose evidence.
    const nodeAnimationPixels = [], nodeAnimationDraws = [], nodeAnimationControls = [], nodeAnimationControlDraws = [], nodeAnimationTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const scenario of ['defaults', 'replacement', 'empty', 'order']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('nodeAnimationBorrowed', borrowed); let disposed = 0, mounts = 0;
      borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Node animation preflight allowed archive effects'); };
      const viewX = scenario !== 'order' && !(scenario === 'empty' && kind === 'model') ? -5 : 0;
      const viewXML = `<camera name="nodeAnimationView" type="${projection}" fov="1" aspectRatio="1" orthoWidth="2"><position x="${viewX}" z="5"/><normal z="-1"/><clipping near="1" far="10"/></camera>`;
      const plane = '<plane material="nodeAnimationBorrowed" width="0.2" height="0.2"><normal z="1"/></plane>';
      const first = '<animations><animation name="first" length="1" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"><translation x="-5"/></keyframe></animation></animations>';
      let owner;
      if (scenario === 'defaults') owner = `<node name="moving"><position x="5"/>${plane}<animations><animation interpolationMode="" rotationInterpolationMode=""><keyframe><translation x="-5"/></keyframe></animation></animations></node>`;
      else if (scenario === 'replacement') owner = `<node name="moving"><position x="5"/>${plane}${first}<animations><animation name="replacement"><keyframe/></animation></animations></node>`;
      else if (scenario === 'empty') owner = `<node name="moving"><position x="5"/>${plane}${first}<animations/></node>`;
      else owner = `<node name="parent"><node name="moving">${plane}<animations><animation name="shared" length="1" enable="true" loop="false"><keyframe time="0"><translation x="0"/></keyframe></animation></animations></node><animations><animation name="shared" length="1" enable="true" loop="false"><keyframe time="0"><translation x="5"/></keyframe></animation></animations></node>`;
      const wrap = (content, effects = '') => kind === 'scene' ? `<scene>${effects}<nodes><node>${viewXML}${content}</node></nodes></scene>` : `<model><node>${viewXML}${content}</node></model>`;
      const original = await loader.parseAsync(wrap(owner)); original.userData.updateOgre(0);
      const expectedVisible = scenario !== 'order' && !(scenario === 'empty' && kind === 'model');
      const nativeGeometry = new THREE.PlaneGeometry(0.2, 0.2), nativeSurface = new THREE.Mesh(nativeGeometry, borrowed), native = new THREE.Scene().add(nativeSurface);
      nativeSurface.position.x = expectedVisible ? -5 : 5;
      const control = graph => {
        renderer.setRenderTarget(nodeAnimationTarget); renderer.setClearColor(0, 1); renderer.render(native, graph.getObjectByName('nodeAnimationView'));
        renderer.readRenderTargetPixels(nodeAnimationTarget, 2, 2, 1, 1, sample); nodeAnimationControls.push(Array.from(sample)); nodeAnimationControlDraws.push(renderer.info.render.calls);
      };
      control(original);
      if (scenario === 'replacement' && original.animations.length !== (kind === 'model' ? 1 : 2)) throw new Error('Node animation vector replacement changed');
      if (scenario === 'empty' && original.animations.length !== (kind === 'model' ? 0 : 1)) throw new Error('Node animation empty vector failed to reset');
      const draw = graph => {
        const rendered = kind === 'scene' ? graph : new THREE.Scene().add(graph);
        renderer.setRenderTarget(nodeAnimationTarget); renderer.setClearColor(0, 1); renderer.render(rendered, graph.getObjectByName('nodeAnimationView'));
        renderer.readRenderTargetPixels(nodeAnimationTarget, 2, 2, 1, 1, sample); nodeAnimationPixels.push(Array.from(sample)); nodeAnimationDraws.push(renderer.info.render.calls);
      };
      draw(original);
      for (const invalid of ['<animations><animation length="1"><keyframe time="1e40"/></animation></animations>', '<animations><animation length="1" interpolationMode="typo"/></animations>', '<animations><animation length="1"><keyframe translaton="1"/></animation></animations>']) {
        let rejected = false;
        try { await loader.parseAsync(wrap(`<node>${invalid}<entity meshFile="missing"/></node>`, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>')); }
        catch (error) { if (!['E_RANGE', 'E_FORMAT', 'E_UNSUPPORTED'].includes(error.code)) throw error; rejected = true; }
        if (!rejected || mounts !== 0 || disposed !== 0) throw new Error('Node animation failure allowed resource effects');
        draw(original);
      }
      borrowed.color.set(0x00ff00); const recovered = await loader.parseAsync(wrap(owner)); recovered.userData.updateOgre(0); draw(recovered);
      if (expectedVisible && sample[1] !== 255) throw new Error(`Node animation recovered pose did not render green: ${kind}/${projection}/${mode}/${scenario}, pixel=${Array.from(sample)}`);
      control(recovered); nativeGeometry.dispose();
      if (disposed !== 0) throw new Error('Node animation retry disposed borrowed material');
    }
    renderer.setRenderTarget(null); nodeAnimationTarget.dispose();
    const structurePixels = [], structureDraws = [], structureControls = [], structureControlDraws = [], structureTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const mistake of ['numeric', 'spelling']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect; loader.convertCoordinates = true;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('structureBorrowed', borrowed); let disposed = 0, mounts = 0;
      borrowed.addEventListener('dispose', () => disposed++); loader.adapters.resourceLocation = () => { mounts++; throw new Error('Structure preflight allowed archive effects'); };
      const content = `<node name="anchor"/><node name="viewOwner"><camera name="structureView" type="${projection}" fov="1" aspectRatio="1" orthoWidth="4"><position z="5"/><clipping near="1" far="10"/><trackTarget nodeName="anchor"><offset/><localDirection/></trackTarget></camera></node><node name="surfaceOwner" isTarget="false" visibility="visible"><lookTarget relativeTo="${dialect === 'ogremax' ? '' : 'parent'}"><position z="-5"/></lookTarget><plane name="structureSurface" material="structureBorrowed" width="4" height="4"><normal z="1"/></plane></node>`;
      const wrap = (body, effects = '') => kind === 'model' ? `<model name="structureModel" formatVersion="1">${body}</model>`
        : dialect === 'ogremax' ? `<scene unitsPerMeter="2">${effects}<nodes><position x="4"/></nodes><nodes><position x="0"/>${body}</nodes></scene>`
          : `<scene unitsPerMeter="2">${effects}<nodes><position x="0"/>${body}</nodes></scene>`;
      const original = await loader.parseAsync(wrap(content));
      const nativeGeometry = new THREE.PlaneGeometry(kind === 'scene' ? 2 : 4, kind === 'scene' ? 2 : 4), native = new THREE.Scene().add(new THREE.Mesh(nativeGeometry, borrowed));
      const draw = (graph, control = false) => {
        const rendered = control ? native : kind === 'scene' ? graph : new THREE.Scene().add(graph);
        renderer.setRenderTarget(structureTarget); renderer.setClearColor(0, 1); renderer.render(rendered, graph.getObjectByName('structureView'));
        renderer.readRenderTargetPixels(structureTarget, 2, 2, 1, 1, sample);
        (control ? structureControls : structurePixels).push(Array.from(sample)); (control ? structureControlDraws : structureDraws).push(renderer.info.render.calls);
      };
      draw(original, true); draw(original);
      const invalid = mistake === 'numeric' ? '<node visibility="mistake"><entity meshFile="missing"/></node>' : '<node><lookTarget><position xx="1"/></lookTarget><entity meshFile="missing"/></node>';
      let rejected = false;
      try { await loader.parseAsync(wrap(invalid, '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures><renderTexture name="guard" width="1" height="1"/></renderTextures>')); }
      catch (error) { if (!['E_FORMAT', 'E_UNSUPPORTED'].includes(error.code)) throw error; rejected = true; }
      if (!rejected || mounts || disposed) throw new Error('Structure rejection changed resource ownership');
      draw(original);
      original.getObjectByName('anchor').position.x = 100; original.userData.updateOgre(); draw(original); draw(original, true);
      original.getObjectByName('anchor').position.x = 0; original.userData.updateOgre(); draw(original);
      borrowed.color.set(0x00ff00); const recovered = await loader.parseAsync(wrap(content)); draw(recovered); draw(recovered, true);
      if (disposed) throw new Error('Structure recovery disposed borrowed material'); nativeGeometry.dispose();
    }
    renderer.setRenderTarget(null); structureTarget.dispose();
    const policyPixels = [], policyDraws = [], policyControls = [], policyControlDraws = [], policyTarget = new THREE.WebGLRenderTarget(9, 9);
    for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.lightingMode = mode; loader.strict = strict; loader.createAnimationStates = false;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }); loader.materials.set('policyRed', borrowed);
      let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
      const body = '<node name="moving"><position x="3"/><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale factor="2"/><plane name="surface" material="policyRed" width="0.8" height="0.2"><normal z="1"/></plane><animations><animation name="move" length="1" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"/><keyframe time="1"><translation x="2"/><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale factor="2"/></keyframe></animation></animations></node>';
      const source = reader === 'scene' ? `<scene><nodes>${body}</nodes></scene>` : `<model>${body}</model>`;
      const graph = await loader.parseAsync(source), rendered = reader === 'scene' ? graph : new THREE.Scene().add(graph), moving = getOgreObjectByName(graph, 'moving', 'node');
      if (graph.userData.ogreAnimationMixer || graph.userData.ogreAnimationActions || graph.animations.length !== 1) throw new Error('Library-only animation policy');
      const nativeGeometry = new THREE.PlaneGeometry(0.8, 0.2), nativeMesh = new THREE.Mesh(nativeGeometry, borrowed), native = new THREE.Scene().add(nativeMesh);
      const makeCamera = () => projection === 'perspective' ? new THREE.PerspectiveCamera(2 * Math.atan(1 / 5) * 180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
      const camera = makeCamera(), nativeCamera = makeCamera(); camera.position.z = nativeCamera.position.z = 5;
      const identity = reader === 'model' || dialect === 'ogremax', baseX = identity ? 0 : 3, baseScale = identity ? 1 : 2, baseAngle = identity ? 0 : Math.PI / 2;
      const draw = (x, scale, angle) => {
        camera.position.x = nativeCamera.position.x = nativeMesh.position.x = x; nativeMesh.scale.setScalar(scale); nativeMesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
        renderer.setRenderTarget(policyTarget); renderer.setClearColor(0, 1); renderer.render(rendered, camera);
        for (const column of [4, 5]) { renderer.readRenderTargetPixels(policyTarget, column, 4, 1, 1, sample); policyPixels.push(Array.from(sample)); }
        policyDraws.push(renderer.info.render.calls); renderer.render(native, nativeCamera);
        for (const column of [4, 5]) { renderer.readRenderTargetPixels(policyTarget, column, 4, 1, 1, sample); policyControls.push(Array.from(sample)); }
        policyControlDraws.push(renderer.info.render.calls);
      };
      draw(3, 2, Math.PI / 2); graph.userData.updateOgre(0.5); draw(3, 2, Math.PI / 2);
      installOgreAnimationStates(graph); draw(3, 2, Math.PI / 2);
      graph.userData.updateOgre(0.5); draw(baseX + 1, baseScale * 1.5, baseAngle + Math.PI / 4);
      const mixer = graph.userData.ogreAnimationMixer, action = [...graph.userData.ogreAnimationActions.values()][0]; installOgreAnimationStates(graph);
      if (graph.userData.ogreAnimationMixer !== mixer || action.time !== 0.5) throw new Error('Repeated installation lost owned state');
      graph.userData.updateOgre(0.5); draw(baseX + 2, baseScale * 2, baseAngle + Math.PI / 2);
      const oldDispose = graph.userData.disposeOgreAnimations; oldDispose(); graph.userData.updateOgre(0.5); draw(baseX + 2, baseScale * 2, baseAngle + Math.PI / 2);
      let failure; try { await loader.parseAsync(source.replace('length="1"', 'length="-1"')); } catch (error) { failure = error; }
      if (failure?.code !== 'E_FORMAT') throw new Error('Library-only malformed animation was skipped');
      draw(baseX + 2, baseScale * 2, baseAngle + Math.PI / 2);
      moving.position.set(7, 0, 0); moving.scale.setScalar(1); moving.quaternion.identity(); graph.userData.updateOgre(0.5); draw(7, 1, 0);
      installOgreAnimationStates(graph); oldDispose(); draw(7, 1, 0);
      graph.userData.updateOgre(0.5); draw(baseX + 1, baseScale * 1.5, baseAngle + Math.PI / 4);
      if (disposed || graph.userData.ogreAnimationMixer === mixer) throw new Error('Controller reinstall/borrowed resource ownership');
      graph.userData.disposeOgreAnimations(); nativeGeometry.dispose();
    }
    renderer.setRenderTarget(null); policyTarget.dispose();
    const initialStatePixels = [], initialStateDraws = [], initialStateControls = [], initialStateControlDraws = [], initialStateTarget = new THREE.WebGLRenderTarget(9, 9);
    for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) for (const enabled of [false, true]) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.lightingMode = mode; loader.strict = strict;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }); loader.materials.set('initialStateRed', borrowed);
      let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
      const body = `<node name="moving"><position x="3"/><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale factor="2"/><plane name="surface" material="initialStateRed" width="0.8" height="0.2"><normal z="1"/></plane><animations><animation name="move" length="1" interpolationMode="linear" enable="${enabled}" loop="false"><keyframe time="0"/><keyframe time="1"><translation x="2"/><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale factor="2"/></keyframe></animation></animations></node>`;
      const graph = await loader.parseAsync(reader === 'scene' ? `<scene><nodes>${body}</nodes></scene>` : `<model>${body}</model>`);
      const rendered = reader === 'scene' ? graph : new THREE.Scene().add(graph), moving = getOgreObjectByName(graph, 'moving', 'node'), action = [...graph.userData.ogreAnimationActions.values()][0];
      const nativeGeometry = new THREE.PlaneGeometry(0.8, 0.2), nativeMesh = new THREE.Mesh(nativeGeometry, borrowed), native = new THREE.Scene().add(nativeMesh);
      const makeCamera = () => projection === 'perspective' ? new THREE.PerspectiveCamera(2 * Math.atan(1 / 5) * 180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
      const camera = makeCamera(), nativeCamera = makeCamera(); camera.position.z = nativeCamera.position.z = 5;
      const identity = reader === 'model' || dialect === 'ogremax', baseX = identity ? 0 : 3, baseScale = identity ? 1 : 2, baseAngle = identity ? 0 : Math.PI / 2;
      const draw = (x, scale, angle) => {
        camera.position.x = nativeCamera.position.x = nativeMesh.position.x = x; nativeMesh.scale.setScalar(scale); nativeMesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
        renderer.setRenderTarget(initialStateTarget); renderer.setClearColor(0, 1); renderer.render(rendered, camera);
        for (const column of [4, 5]) { renderer.readRenderTargetPixels(initialStateTarget, column, 4, 1, 1, sample); initialStatePixels.push(Array.from(sample)); }
        initialStateDraws.push(renderer.info.render.calls); renderer.render(native, nativeCamera);
        for (const column of [4, 5]) { renderer.readRenderTargetPixels(initialStateTarget, column, 4, 1, 1, sample); initialStateControls.push(Array.from(sample)); }
        initialStateControlDraws.push(renderer.info.render.calls);
      };
      draw(3, 2, Math.PI / 2);
      graph.userData.updateOgre(0); draw(enabled ? baseX : 3, enabled ? baseScale : 2, enabled ? baseAngle : Math.PI / 2);
      graph.userData.updateOgre(0.5); draw(enabled ? baseX + 1 : 3, enabled ? baseScale * 1.5 : 2, enabled ? baseAngle + Math.PI / 4 : Math.PI / 2);
      action.enabled = false; moving.position.set(7, 0, 0); moving.scale.setScalar(1); moving.quaternion.identity(); graph.userData.updateOgre(0.5); draw(7, 1, 0);
      action.reset().play(); action.paused = true; action.setEffectiveWeight(0); graph.userData.updateOgre(0); draw(baseX, baseScale, baseAngle);
      action.setEffectiveWeight(1); action.time = 0.5; graph.userData.updateOgre(0); draw(baseX + 1, baseScale * 1.5, baseAngle + Math.PI / 4);
      graph.userData.disposeOgreAnimations(); moving.position.set(8, 0, 0); moving.scale.setScalar(1); moving.quaternion.identity(); graph.userData.updateOgre(0.5); draw(8, 1, 0);
      if (disposed) throw new Error('Initial-state lifecycle disposed borrowed material'); nativeGeometry.dispose(); borrowed.dispose();
    }
    renderer.setRenderTarget(null); initialStateTarget.dispose();
    const libraryPixels = [], libraryDraws = [], libraryControls = [], libraryControlDraws = [], libraryTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const shape of ['siblings', 'children']) {
      const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }); loader.materials.set('libraryRed', borrowed);
      let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
      const animation = name => `<animations><animation name="${name}" length="2" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"/><keyframe time="2"><translation x="4"/></keyframe></animation></animations>`;
      loader.adapters.resourceLocation = () => new Map([['part.model', '<model><animations><animation name="shared" length="9" interpolationMode="linear" enable="false" loop="true"><keyframe time="0"/><keyframe time="9"><translation x="90"/></keyframe></animation></animations></model>']]);
      const animated = name => `<node name="first">${animation(name)}<plane name="marker" material="libraryRed" width="0.4" height="0.4"><normal z="1"/></plane></node>`;
      const instance = '<modelInstance name="A" modelName="part.model"/>';
      const wrap = body => `<scene><resourceLocations><resourceLocation name="models.zip" type="Zip"/></resourceLocations><camera name="libraryView" type="${projection}" fov="0.2" aspectRatio="1" orthoWidth="1"><position z="5"/><clipping near="1" far="100"/></camera><nodes>${shape === 'children' ? `<node name="parent">${body}</node>` : body}</nodes></scene>`;
      const original = await loader.parseAsync(wrap(animated('Ashared') + instance));
      if (original.animations.length !== 1 || original.animations[0].duration !== 2 || !original.animations[0].ogreState.enable) throw new Error('Scene-first library selection differs from source');
      const nativeGeometry = new THREE.PlaneGeometry(0.4, 0.4), nativeMesh = new THREE.Mesh(nativeGeometry, borrowed), native = new THREE.Scene().add(nativeMesh);
      const nativeCamera = projection === 'perspective' ? new THREE.PerspectiveCamera(0.2 * 180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 1, 100);
      nativeCamera.position.z = 5;
      const draw = (graph, expected) => {
        const camera = getOgreObjectByName(graph, 'libraryView', 'camera'); camera.position.x = expected;
        nativeMesh.position.x = nativeCamera.position.x = expected;
        renderer.setRenderTarget(libraryTarget); renderer.setClearColor(0, 1); renderer.render(graph, camera);
        renderer.readRenderTargetPixels(libraryTarget, 2, 2, 1, 1, sample); libraryPixels.push(Array.from(sample)); libraryDraws.push(renderer.info.render.calls);
        renderer.render(native, nativeCamera); renderer.readRenderTargetPixels(libraryTarget, 2, 2, 1, 1, sample); libraryControls.push(Array.from(sample)); libraryControlDraws.push(renderer.info.render.calls);
      };
      draw(original, 0); original.userData.updateOgre(0.5); draw(original, 1);
      let rejected = false;
      try { await loader.parseAsync(wrap(instance + animated('Ashared'))); }
      catch (error) { if (error.code !== 'E_FORMAT' || !error.message.includes('state conflicts with model')) throw error; rejected = true; }
      if (!rejected || disposed || getOgreObjectByName(original, 'first', 'node').position.x !== 1 || [...original.userData.ogreAnimationActions.values()][0].time !== 0.5) throw new Error('Model-first failure changed previous graph or borrowed ownership');
      draw(original, 1);
      const corrected = await loader.parseAsync(wrap(instance + animated('different')));
      if (corrected.animations.map(clip => clip.name).join() !== 'Ashared,different') throw new Error('Corrected scene/model libraries not independently created');
      draw(corrected, 0); corrected.userData.updateOgre(0.5); draw(corrected, 1); corrected.userData.updateOgre(2); draw(corrected, 4);
      if (disposed) throw new Error('Library retry disposed borrowed material');
      original.userData.disposeOgreAnimations(); corrected.userData.disposeOgreAnimations(); nativeGeometry.dispose(); borrowed.dispose();
    }
    renderer.setRenderTarget(null); libraryTarget.dispose();
    const modelNamespacePixels = [], modelNamespaceDraws = [], modelNamespaceControls = [], modelNamespaceControlDraws = [], modelNamespaceTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const scenario of ['rootFirst', 'childFirst']) {
      const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const red = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }); loader.materials.set('modelNamespaceRed', red);
      const animated = (length, x) => `<animations><animation name="shared" length="${length}" interpolationMode="linear" enable="true" loop="false"><keyframe time="0"/><keyframe time="${length}"><translation x="${x}"/></keyframe></animation></animations>`;
      const plane = '<plane material="modelNamespaceRed" width="0.4" height="0.4"><normal z="1"/></plane>';
      const inner = scenario === 'rootFirst' ? `<model>${animated(1, 2)}${plane}<node name="child"/></model>`
        : `<model><node name="child">${animated(1, 2)}${plane}</node></model>`;
      loader.adapters.resourceLocation = () => new Map([['inner.model', inner], ['outer.model', `<model><node name="nested" modelName="inner.model">${animated(4, 40)}</node></model>`]]);
      const source = `<scene><resourceLocations><resourceLocation name="model.zip" type="Zip"/></resourceLocations><camera name="namespaceView" type="${projection}" fov="0.2" aspectRatio="1" orthoWidth="1"><position z="5"/><clipping near="1" far="100"/></camera><nodes><modelInstance name="A" modelName="outer.model"><position x="-1"/></modelInstance><modelInstance name="B" modelName="outer.model"><position x="1"/></modelInstance></nodes></scene>`;
      const graph = await loader.parseAsync(source), camera = getOgreObjectByName(graph, 'namespaceView', 'camera');
      if (graph.animations.length !== 2 || graph.animations.some(clip => clip.duration !== 1) || graph.animations.map(clip => clip.name).join() !== 'Ashared,Bshared') throw new Error('Model first-name creation or outer-prefix mismatch');
      const nativeGeometry = new THREE.PlaneGeometry(0.4, 0.4), native = new THREE.Scene();
      const controls = [-1, 1].map(x => { const mesh = new THREE.Mesh(nativeGeometry, red); mesh.position.x = x; native.add(mesh); return mesh; });
      const nativeCamera = projection === 'perspective' ? new THREE.PerspectiveCamera(0.2 * 180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 1, 100);
      nativeCamera.position.z = 5;
      let elapsed = 0;
      for (const delta of [0, 0.5, 0.5]) {
        elapsed += delta;
        graph.userData.updateOgre(delta);
        const expected = Math.min(elapsed, 1) * 2;
        if (graph.userData.ogreAnimationActions.values().next().value.time !== Math.min(elapsed, 1)) throw new Error('Model action clock differs from independent source time');
        for (const [index, prefix] of ['A', 'B'].entries()) {
          const controlled = getOgreObjectByName(graph, prefix + (scenario === 'rootFirst' ? 'nested' : 'child'), 'node');
          if (Math.abs(controlled.position.x - expected) > 1e-6 || graph.getObjectByName(prefix + 'nestedchild')) throw new Error('Nested model pose/prefix mismatch');
          controls.forEach((mesh, i) => { mesh.position.x = (i ? 1 : -1) + expected; });
          camera.position.x = nativeCamera.position.x = (index ? 1 : -1) + expected;
          renderer.setRenderTarget(modelNamespaceTarget); renderer.setClearColor(0, 1); renderer.render(graph, camera);
          renderer.readRenderTargetPixels(modelNamespaceTarget, 2, 2, 1, 1, sample); modelNamespacePixels.push(Array.from(sample)); modelNamespaceDraws.push(renderer.info.render.calls);
          renderer.render(native, nativeCamera); renderer.readRenderTargetPixels(modelNamespaceTarget, 2, 2, 1, 1, sample); modelNamespaceControls.push(Array.from(sample)); modelNamespaceControlDraws.push(renderer.info.render.calls);
        }
      }
      graph.userData.disposeOgreAnimations(); nativeGeometry.dispose(); red.dispose();
    }
    renderer.setRenderTarget(null); modelNamespaceTarget.dispose();
    const targetLifecyclePixels = [], targetLifecycleDraws = [], targetLifecycleControls = [], targetLifecycleControlDraws = [], targetLifecycleTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }); loader.materials.set('targetLifecycleBorrowed', borrowed);
      let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
      const template = '<lookTarget relativeTo="local"><position x="1"/></lookTarget><trackTarget nodeName="stale"/><node name="stale"/><node name="anchor"/><node name="bad"/><node name="moving"><animations><animation name="slide" length="1" interpolationMode="linear" enable="true" loop="true"><keyframe time="0"/><keyframe time="1"><translation x="2"/></keyframe></animation></animations>'
        + `<camera name="targetLifecycleView" type="${projection}" fov="1" aspectRatio="1" orthoWidth="2"><position z="5"/><clipping near="1" far="100"/><trackTarget nodeName="stale"/><trackTarget nodeName="anchor"/><lookTarget><position z="20"/></lookTarget></camera></node><node name="last"><position z="5"/><trackTarget nodeName="stale"/><trackTarget nodeName="bad"/></node>`;
      const marker = '<node><plane material="targetLifecycleBorrowed" width="0.4" height="0.4"><normal x="1"/><upVector z="1"/></plane></node>';
      let source;
      if (kind === 'model') {
        loader.adapters.resourceLocation = () => new Map([['template.model', `<model name="template"><position x="100"/>${template}</model>`]]);
        source = `<scene><resourceLocations><resourceLocation name="model.zip" type="Zip"/></resourceLocations><nodes><node name="hostRootAnchor"/><modelInstance name="I" modelName="template.model"><trackTarget nodeName="hostRootAnchor"/></modelInstance>${marker}</nodes></scene>`;
      } else source = `<scene><nodes><node name="hostRootAnchor"/><node name="I">${template}<trackTarget nodeName="hostRootAnchor"/></node>${marker}</nodes></scene>`;
      const graph = await loader.parseAsync(source), view = graph.getObjectByName(kind === 'model' ? 'ItargetLifecycleView' : 'targetLifecycleView');
      const moving = graph.getObjectByName(kind === 'model' ? 'Imoving' : 'moving'), bad = graph.getObjectByName(kind === 'model' ? 'Ibad' : 'bad');
      const action = [...graph.userData.ogreAnimationActions.values()][0]; graph.userData.updateOgre(0);
      const nativeGeometry = new THREE.PlaneGeometry(0.4, 0.4); nativeGeometry.rotateY(Math.PI / 2);
      const native = new THREE.Scene().add(new THREE.Mesh(nativeGeometry, borrowed));
      const nativeView = projection === 'perspective' ? new THREE.PerspectiveCamera(180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
      const draw = control => {
        if (control) { nativeView.position.set(-5, 0, moving.position.x); nativeView.lookAt(0, 0, 0); }
        renderer.setRenderTarget(targetLifecycleTarget); renderer.setClearColor(0, 1); renderer.render(control ? native : graph, control ? nativeView : view);
        renderer.readRenderTargetPixels(targetLifecycleTarget, 2, 2, 1, 1, sample);
        (control ? targetLifecycleControls : targetLifecyclePixels).push(Array.from(sample)); (control ? targetLifecycleControlDraws : targetLifecycleDraws).push(renderer.info.render.calls);
      };
      draw(false); draw(true);
      graph.getObjectByName(kind === 'model' ? 'Istale' : 'stale').position.x = 1e308;
      const before = view.quaternion.clone(), priorMatrix = view.matrixWorld.clone(), priorTime = action.time, priorMixerTime = graph.userData.ogreAnimationMixer.time;
      bad.position.x = 1e308; let rejected = false;
      try { graph.userData.updateOgre(0.5); } catch (error) { if (error.code !== 'E_FORMAT') throw error; rejected = true; }
      if (!rejected || !view.quaternion.equals(before) || !view.matrixWorld.equals(priorMatrix) || action.time !== priorTime || graph.userData.ogreAnimationMixer.time !== priorMixerTime || moving.position.x !== 0) throw new Error('Target failure did not restore animated camera/model pose and clock');
      draw(false); draw(true);
      bad.position.x = 0; borrowed.color.set(0x00ff00); graph.userData.updateOgre(0.5);
      if (moving.position.x !== 1 || action.time !== 0.5) throw new Error('Target retry advanced from failed clock');
      draw(false); draw(true);
      graph.userData.updateOgre(0.5); if (moving.position.x !== 0 || action.time !== 0) throw new Error('Target retry lost loop endpoint');
      draw(false); draw(true);
      if (disposed) throw new Error('Target runtime failure disposed borrowed material'); nativeGeometry.dispose();
    }
    renderer.setRenderTarget(null); targetLifecycleTarget.dispose();
    const namedBindingPixels = [], namedBindingDraws = [], namedBindingControls = [], namedBindingControlDraws = [], namedBindingTarget = new THREE.WebGLRenderTarget(5, 5);
    for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const scenario of ['hiddenNode', 'referencePeers']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const red = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }), green = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide }), blue = new THREE.MeshBasicMaterial({ color: 0x0000ff, side: THREE.DoubleSide });
      loader.materials.set('namedRed', red); loader.materials.set('namedGreen', green); loader.materials.set('namedBlue', blue);
      const inherited = dialect === 'ogremax' ? '' : ' name="mirror"', viewName = dialect === 'ogremax' ? '' : ' name="view"';
      const body = scenario === 'hiddenNode' ? `<node name="mirror"><plane${inherited} material="namedRed" width="4" height="4"><normal z="1"/></plane><node name="child"><plane name="childSurface" material="namedGreen" distance="1" width="4" height="4"><normal z="1"/></plane></node></node>`
        : `<node name="mirror"><position z="-1"/><plane${inherited} material="namedRed" width="4" height="4"><normal z="1"/></plane><plane name="peer" material="namedBlue" distance="-1" width="4" height="4"><normal z="1"/></plane><node name="child"><plane name="childSurface" material="namedGreen" distance="-2" width="4" height="4"><normal z="1"/></plane></node></node>`;
      const directive = scenario === 'hiddenNode' ? '<hiddenObjects><hiddenObject name="mirror"/></hiddenObjects>' : '';
      const source = `<scene><nodes><node name="view"><camera${viewName} type="${projection}" fov="1" aspectRatio="1" orthoWidth="4"><position z="5"/><clipping near="1" far="100"/></camera></node>${body}</nodes><renderTextures><renderTexture name="namedRT" camera="view" width="5" height="5" ${scenario === 'referencePeers' ? 'renderObjectName="mirror"' : ''}>${directive}</renderTexture></renderTextures></scene>`;
      const graph = await loader.parseAsync(source), view = getOgreObjectByName(graph, 'view', 'camera');
      if (!view.isCamera || !getOgreObjectByName(graph, 'mirror').isMesh || getOgreObjectByName(graph, 'mirror', 'node').isMesh) throw new Error('XML object/node namespaces conflated');
      graph.userData.updateOgreRenderTextures(renderer); const rt = graph.userData.ogreRenderTextures.get('namedRT');
      renderer.readRenderTargetPixels(rt, 2, 2, 1, 1, sample); namedBindingPixels.push(Array.from(sample)); namedBindingDraws.push(renderer.info.render.calls);
      const native = new THREE.Scene(), geometry = new THREE.PlaneGeometry(4, 4);
      const nativeView = projection === 'perspective' ? new THREE.PerspectiveCamera(180 / Math.PI, 1, 1, 100) : new THREE.OrthographicCamera(-2, 2, 2, -2, 1, 100);
      if (scenario === 'referencePeers') { const marker = new THREE.Mesh(geometry, green); marker.position.z = 1; native.add(marker); nativeView.position.z = -7; nativeView.lookAt(0, 0, 1); }
      else { nativeView.position.z = 5; nativeView.lookAt(0, 0, 0); }
      const control = () => { renderer.setRenderTarget(namedBindingTarget); renderer.setClearColor(0, 1); renderer.render(native, nativeView); renderer.readRenderTargetPixels(namedBindingTarget, 2, 2, 1, 1, sample); namedBindingControls.push(Array.from(sample)); namedBindingControlDraws.push(renderer.info.render.calls); };
      control();
      renderer.setRenderTarget(namedBindingTarget); renderer.setClearColor(0, 1); renderer.render(graph, view); renderer.readRenderTargetPixels(namedBindingTarget, 2, 2, 1, 1, sample); namedBindingPixels.push(Array.from(sample)); namedBindingDraws.push(renderer.info.render.calls);
      native.clear(); nativeView.position.z = 5; nativeView.lookAt(0, 0, 0);
      const nativeRed = new THREE.Mesh(geometry, red), nativeGreen = new THREE.Mesh(geometry, green); native.add(nativeRed, nativeGreen);
      if (scenario === 'referencePeers') { nativeRed.position.z = -1; nativeGreen.position.z = 1; const nativeBlue = new THREE.Mesh(geometry, blue); native.add(nativeBlue); }
      else nativeGreen.position.z = -1;
      control(); geometry.dispose(); graph.userData.disposeOgreRenderTextures();
    }
    renderer.setRenderTarget(null); namedBindingTarget.dispose();
    const queryFamilyPixels = [], queryFamilyDraws = [], queryFamilyTarget = new THREE.WebGLRenderTarget(1, 1);
    for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const type of ['ray', 'box', 'sphere', 'volumes', 'intersection']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.lightingMode = mode; loader.sceneDialect = dialect;
      const borrowed = new THREE.MeshBasicMaterial({ color: 0xff0000 }); loader.materials.set('queryBorrowed', borrowed); let disposed = 0; borrowed.addEventListener('dispose', () => disposed++);
      const definitions = `<camera name="queryView" type="${projection}" fov="1" aspectRatio="1" orthoWidth="2"><position z="5"/><normal z="-1"/><clipping near="1" far="10"/></camera><plane name="selected" queryFlags="1" material="queryBorrowed" width="1" height="1"><normal z="1"/></plane><plane name="paired" queryFlags="1" visible="false" material="queryBorrowed" width="1" height="1"><normal z="1"/></plane>`;
      const graph = await loader.parseAsync(kind === 'scene' ? `<scene><nodes><node>${definitions}</node></nodes></scene>` : `<model><node>${definitions}</node></model>`);
      const rendered = kind === 'scene' ? graph : new THREE.Scene().add(graph), view = graph.getObjectByName('queryView'), selected = graph.getObjectByName('selected'), paired = graph.getObjectByName('paired');
      const queries = {
        ray: { type, ray: new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -2)) },
        box: { type, box: new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)) },
        sphere: { type, sphere: new THREE.Sphere(new THREE.Vector3(), 0) },
        volumes: { type, volumes: [{ planes: [new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)] }] },
        intersection: { type }
      };
      const options = { queryMask: 1, types: ['entity'], maxResults: 1 }, query = queries[type];
      const draw = present => {
        const result = queryOgreScene(graph, query, options);
        const picked = type === 'intersection' ? result[0]?.first.object : result[0]?.object;
        if ((picked === selected) !== present || (type === 'intersection' && present && result[0].second.object !== paired)) throw new Error('XML query selection changed');
        borrowed.color.set(present ? 0xff0000 : 0x00ff00); renderer.setRenderTarget(queryFamilyTarget); renderer.setClearColor(0, 1); renderer.render(rendered, view);
        renderer.readRenderTargetPixels(queryFamilyTarget, 0, 0, 1, 1, sample); queryFamilyPixels.push(Array.from(sample)); queryFamilyDraws.push(renderer.info.render.calls);
      };
      draw(true); selected.userData.ogreQueryFlags = NaN;
      let rejected = false; try { queryOgreScene(graph, query, options); } catch (error) { if (error.code !== 'E_RANGE') throw error; rejected = true; }
      if (!rejected) throw new Error('Malformed query mask did not reject');
      renderer.render(rendered, view); renderer.readRenderTargetPixels(queryFamilyTarget, 0, 0, 1, 1, sample); queryFamilyPixels.push(Array.from(sample)); queryFamilyDraws.push(renderer.info.render.calls);
      selected.userData.ogreQueryFlags = 2; paired.userData.ogreQueryFlags = 2; draw(false);
      selected.userData.ogreQueryFlags = 1; paired.userData.ogreQueryFlags = 1; draw(true);
      if (disposed !== 0 || paired.visible !== false) throw new Error('Query modified visibility or borrowed ownership');
    }
    renderer.setRenderTarget(null); queryFamilyTarget.dispose();
    featureLoader.materials.set('sourcePlaneNormal', new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: 'varying vec3 sourceNormal; void main(){ sourceNormal=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 sourceNormal; void main(){ gl_FragColor=abs(sourceNormal.z-1.0)<0.01 ? vec4(1.0,0.0,0.0,1.0) : vec4(0.0,1.0,0.0,1.0); }'
    }));
    const sourcePlaneView = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    sourcePlaneView.position.z = 10;
    for (const kind of ['scene', 'model']) {
      const wrap = content => kind === 'scene' ? `<scene><nodes><node>${content}</node></nodes></scene>` : `<model>${content}</model>`;
      for (const sign of [1, -1]) {
        const imported = await featureLoader.parseAsync(wrap(`<plane material="targetRed" width="2" height="2" distance="${3 * sign}"><normal z="2"/></plane><plane material="targetGreen" width="2" height="2" distance="${4 * sign}"><normal z="1"/></plane>`));
        const drawScene = new THREE.Scene(); drawScene.background = new THREE.Color(0); drawScene.add(imported);
        renderer.render(drawScene, sourcePlaneView);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        sourcePlanePixels.push(Array.from(sample));
      }
      const skew = await featureLoader.parseAsync(wrap('<plane material="sourcePlaneNormal" width="2" height="2"><normal z="1"/><upVector y="1" z="1"/></plane>'));
      const drawScene = new THREE.Scene(); drawScene.background = new THREE.Color(0); drawScene.add(skew);
      renderer.render(drawScene, sourcePlaneView);
      for (const y of [240, 342]) {
        gl.readPixels(320, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        sourcePlanePixels.push(Array.from(sample));
      }
    }
    const targetPlane = (name, x, y, material) => `<node name="${name}"><position x="${x}" y="${y}"/><plane material="${material}" width="2" height="2"><normal z="1"/></plane></node>`;
    const lookCameraScene = await featureLoader.parseAsync(`<scene><nodes>
      <node name="parent"><position x="10"/><camera name="view"><position z="5"/><clipping near="0.1" far="100"/><lookTarget nodeName="decoy" relativeTo="parent"><position x="20"/><localDirection x="1"/></lookTarget></camera></node>
      ${targetPlane('red', 20, 0, 'targetRed')}${targetPlane('decoy', 30, 0, 'targetGreen')}
    </nodes></scene>`);
    lookCameraScene.background = new THREE.Color(0);
    renderer.render(lookCameraScene, lookCameraScene.getObjectByName('view'));
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const cameraTargetPixels = [Array.from(sample)];
    const trackCameraScene = await featureLoader.parseAsync(`<scene>
      <camera name="view"><position x="10" z="5"/><clipping near="0.1" far="100"/><trackTarget nodeName="target"><offset x="2"/><localDirection x="1"/></trackTarget></camera>
      <nodes><node name="target"><position x="3"/><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 2}"/></node>
        ${targetPlane('red', 3, 2, 'targetRed')}${targetPlane('green', 5, 0, 'targetGreen')}
      </nodes>
    </scene>`);
    trackCameraScene.background = new THREE.Color(0);
    const trackCamera = trackCameraScene.getObjectByName('view');
    renderer.render(trackCameraScene, trackCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    cameraTargetPixels.push(Array.from(sample));
    const visibilityPixels = [];
    for (const [attributes, nested] of [
      ['visibility="false"', ''], ['visibility="hidden"', ''],
      ['visibility="treehidden"', ''], ['visibility="treevisible"', ' visibility="hidden"'],
      ['visible="false"', '']
    ]) {
      const visibilityScene = await featureLoader.parseAsync(`<scene><nodes><node ${attributes}>
        <plane material="targetRed" width="1" height="1"><normal z="1"/></plane>
        <node${nested}><position x="1"/><plane material="targetGreen" width="1" height="1"><normal z="1"/></plane></node>
      </node></nodes></scene>`);
      visibilityScene.background = new THREE.Color(0);
      renderer.render(visibilityScene, featureCamera);
      const pixels = [];
      for (const x of [320, 436]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      visibilityPixels.push(pixels);
    }
    const repeatedTransformPixels = [];
    for (const dialect of ['ogremax', 'dotscene']) {
      featureLoader.sceneDialect = dialect;
      const repeated = await featureLoader.parseAsync('<scene><nodes><node><position x="-1"/><position x="1"/><plane material="targetRed" width="1" height="1"><normal z="1"/></plane></node></nodes></scene>');
      repeated.background = new THREE.Color(0);
      renderer.render(repeated, featureCamera);
      const pixels = [];
      for (const x of [204, 436]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      repeatedTransformPixels.push(pixels);
    }
    featureLoader.sceneDialect = 'ogremax';
    featureLoader.materials.set('ambientWhite', new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    const repeatedEnvironment = await featureLoader.parseAsync('<scene><environment><colourAmbient r="1"/><colourBackground r="1"/><clipping far="100"/><colourAmbient g="1"/><colourBackground b="1"/><clipping far="50"/></environment><nodes><node><plane material="ambientWhite" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>');
    renderer.render(repeatedEnvironment, featureCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const environmentOrderPixels = [Array.from(sample)];
    gl.readPixels(10, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    environmentOrderPixels.push(Array.from(sample));
    const nodeTrackingOffsetPixels = [];
    const trackingOffsetScene = await featureLoader.parseAsync(`<scene><nodes>
      <node name="offsetTarget"><position x="3"/><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><scale x="2" y="3" z="1"/></node>
      <node name="nodeTracker"><position z="5"/><trackTarget nodeName="offsetTarget"><offset x="2"/></trackTarget><camera name="nodeView"><clipping near="0.1" far="100"/></camera></node>
      <node><camera name="cameraTracker"><position z="5"/><clipping near="0.1" far="100"/><trackTarget nodeName="offsetTarget"><offset x="2"/></trackTarget></camera></node>
      <node name="worldMarker"><position x="5"/><plane material="targetRed" width="0.7" height="0.7"><normal z="1"/></plane></node>
      <node name="localMarker"><position x="3" y="4"/><plane material="targetGreen" width="0.7" height="0.7"><normal z="1"/></plane></node>
    </nodes></scene>`);
    trackingOffsetScene.background = new THREE.Color(0);
    for (let phase = 0; phase < 3; phase++) {
      const target = trackingOffsetScene.getObjectByName('offsetTarget');
      if (phase === 1) {
        target.quaternion.identity(); target.scale.x = 4;
        trackingOffsetScene.getObjectByName('localMarker').position.set(11, 0, 0);
      } else if (phase === 2) {
        target.position.set(1, 2, 0);
        trackingOffsetScene.getObjectByName('worldMarker').position.set(3, 2, 0);
        trackingOffsetScene.getObjectByName('localMarker').position.set(9, 2, 0);
      }
      trackingOffsetScene.userData.updateOgre();
      for (const name of ['nodeView', 'cameraTracker']) {
        renderer.render(trackingOffsetScene, trackingOffsetScene.getObjectByName(name));
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        nodeTrackingOffsetPixels.push(Array.from(sample));
      }
    }
    const nodeLookSpacePixels = [];
    for (const relativeTo of ['parent', 'local']) {
      const marker = relativeTo === 'parent' ? [6, 5, -1] : [6, 3, -2];
      const aimedScene = await featureLoader.parseAsync(`<scene><nodes><node><position x="7"/><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><scale x="4" y="1" z="2"/>
        <node><position x="1"/><rotation qx="0" qy="${Math.SQRT1_2}" qz="0" qw="${Math.SQRT1_2}"/><scale x="2" y="5" z="3"/>
          <lookTarget relativeTo="${relativeTo}"><position x="2" y="1" z="-1"/></lookTarget><camera name="view"><clipping near="0.1" far="100"/></camera>
        </node></node><node><position x="${marker[0]}" y="${marker[1]}" z="${marker[2]}"/><plane material="targetRed" width="0.2" height="0.2"><normal z="1"/></plane></node></nodes></scene>`);
      aimedScene.background = new THREE.Color(0);
      renderer.render(aimedScene, aimedScene.getObjectByName('view'));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      nodeLookSpacePixels.push(Array.from(sample));
    }
    const rolledScene = await featureLoader.parseAsync(`<scene><nodes>
      <node><position z="5"/><rotation qx="0" qy="0" qz="${Math.SQRT1_2}" qw="${Math.SQRT1_2}"/><lookTarget relativeTo="parent"><position z="-1"/></lookTarget>
        <camera name="view" type="orthographic" orthoWidth="4" aspectRatio="1"><clipping near="0.1" far="100"/></camera>
      </node><node><position x="1"/><plane material="targetRed" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
    rolledScene.background = new THREE.Color(0);
    renderer.render(rolledScene, rolledScene.getObjectByName('view'));
    gl.readPixels(320, 120, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    nodeLookSpacePixels.push(Array.from(sample));
    const nonunitNodePixels = [];
    for (const [localX, localZ, targetX, targetZ, markerZ] of [
      [0, -2, 0.001, 1, 1000], [0.0001, 0, 1, 0.01, -1000], [2, 0, -1, 0.001, 1000]
    ]) {
      const thresholdScene = await featureLoader.parseAsync(`<scene><nodes>
        <node><lookTarget relativeTo="parent"><position x="${targetX}" z="${targetZ}"/><localDirection x="${localX}" z="${localZ}"/></lookTarget>
          <camera name="view" type="orthographic" orthoWidth="1" aspectRatio="1"><clipping near="0.1" far="2000"/></camera>
        </node><node><position z="${markerZ}"/><plane material="targetRed" width="0.2" height="0.2"><normal z="1"/></plane></node>
      </nodes></scene>`);
      thresholdScene.background = new THREE.Color(0);
      renderer.render(thresholdScene, thresholdScene.getObjectByName('view'));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      nonunitNodePixels.push(Array.from(sample));
    }
    const cameraOrderPixels = [];
    const modelCameraOrderPixels = [];
    for (const orientation of [
      '<normal x="1"/><rotation qx="0" qy="0" qz="0" qw="1"/>',
      '<rotation qx="0" qy="0" qz="0" qw="1"/><normal x="1"/>',
      '<rotation qx="0" qy="0" qz="0" qw="1"/><normal x="1"/><normal/>'
    ]) {
      const orderedCamera = await featureLoader.parseAsync(`<scene><camera name="view"><position z="5"/><clipping near="0.1" far="100"/>${orientation}</camera><nodes>
        <node><plane material="targetRed" width="2" height="2"><normal z="1"/></plane></node>
        <node><position x="5" z="5"/><plane material="targetGreen" width="2" height="2"><normal x="-1"/></plane></node>
      </nodes></scene>`);
      orderedCamera.background = new THREE.Color(0);
      renderer.render(orderedCamera, orderedCamera.getObjectByName('view'));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      cameraOrderPixels.push(Array.from(sample));
      const model = await featureLoader.parseAsync(`<model><camera name="modelView"><position z="5"/><clipping near="0.1" far="100"/>${orientation}</camera>
        <node><plane material="targetRed" width="2" height="2"><normal z="1"/></plane></node>
        <node><position x="5" z="5"/><plane material="targetGreen" width="2" height="2"><normal x="-1"/></plane></node>
      </model>`);
      const modelScene = new THREE.Scene(); modelScene.background = new THREE.Color(0); modelScene.add(model);
      renderer.render(modelScene, model.getObjectByName('modelView'));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      modelCameraOrderPixels.push(Array.from(sample));
    }
    const verticalCameraPixels = [];
    const verticalTargetPixels = [];
    for (const projection of ['perspective', 'orthographic']) {
      for (const sign of [-1, 1]) {
        const markers = `<node><position x="1" y="${sign * 4}" z="-4"/><plane material="targetRed" width="0.3" height="0.3"><normal y="${-sign}" z="1"/></plane></node>
          <node><position y="${sign * 4 + 1}" z="${-4 + sign}"/><plane material="targetGreen" width="0.3" height="0.3"><normal y="${-sign}" z="1"/></plane></node>`;
        for (const type of ['scene', 'model']) {
          const cameraXML = `<camera name="view" type="${projection}" orthoWidth="4" aspectRatio="1.3333333333333333"><clipping near="3" far="5"/><normal y="${sign}"/></camera>`;
          const parsed = await featureLoader.parseAsync(`<${type}>${cameraXML}${type === 'scene' ? '<nodes>' + markers + '</nodes>' : markers}</${type}>`);
          const rendered = type === 'scene' ? parsed : new THREE.Scene().add(parsed);
          rendered.background = new THREE.Color(0);
          renderer.render(rendered, parsed.getObjectByName('view'));
          // Source transpose gives depth 4, not inverse-rotation depth 8.
          const coordinates = projection === 'perspective' ? [[380, 240], [320, 300]] : [[480, 240], [320, 400]];
          for (const [x, y] of coordinates) {
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
            verticalCameraPixels.push(Array.from(sample));
          }
          for (const mode of ['lookTarget', 'trackTarget']) {
            const aimedCamera = cameraXML.replace(`<normal y="${sign}"/>`, `<${mode} nodeName="verticalTarget"/>`);
            const content = markers + `<node name="verticalTarget"><position y="${sign * 4}"/></node>`;
            const aimed = await featureLoader.parseAsync(`<${type}>${aimedCamera}${type === 'scene' ? '<nodes>' + content + '</nodes>' : content}</${type}>`);
            const aimedScene = type === 'scene' ? aimed : new THREE.Scene().add(aimed);
            aimedScene.background = new THREE.Color(0);
            for (const coincident of mode === 'trackTarget' ? [false, true] : [false]) {
              if (coincident) { aimed.getObjectByName('verticalTarget').position.set(0, 0, 0); aimed.userData.updateOgre(); }
              renderer.render(aimedScene, aimed.getObjectByName('view'));
              for (const [x, y] of coordinates) {
                gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
                verticalTargetPixels.push(Array.from(sample));
              }
            }
          }
        }
      }
    }
    const fixedYawCameraPixels = [];
    // Independent source basis: right=(2,0,1)/sqrt(5),
    // up=(-2,5,4)/(3*sqrt(5)), centre=(2,4,-4).
    const sqrt5 = Math.sqrt(5);
    const fixedYawMarkers = `<node><position x="${2 + 2 / sqrt5}" y="4" z="${-4 + 1 / sqrt5}"/><plane material="targetRed" width="0.25" height="0.25"><normal x="-1" y="-2" z="2"/></plane></node>
      <node><position x="${2 - 2 / (3 * sqrt5)}" y="${4 + sqrt5 / 3}" z="${-4 + 4 / (3 * sqrt5)}"/><plane material="targetGreen" width="0.25" height="0.25"><normal x="-1" y="-2" z="2"/></plane></node>`;
    for (const type of ['scene', 'model']) {
      const cameraXML = '<camera name="view" type="orthographic" orthoWidth="4" aspectRatio="1.3333333333333333"><clipping near="0.1" far="100"/><rotation angleX="0" angleZ="0.7"/><normal x="1" y="2" z="-2"/></camera>';
      const parsed = await featureLoader.parseAsync(`<${type}>${cameraXML}${type === 'scene' ? '<nodes>' + fixedYawMarkers + '</nodes>' : fixedYawMarkers}</${type}>`);
      const rendered = type === 'scene' ? parsed : new THREE.Scene().add(parsed);
      rendered.background = new THREE.Color(0);
      renderer.render(rendered, parsed.getObjectByName('view'));
      for (const [x, y] of [[480, 240], [320, 400]]) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        fixedYawCameraPixels.push(Array.from(sample));
      }
    }
    const scaledCameraScene = await featureLoader.parseAsync('<scene><nodes><node name="cameraParent"><scale x="2" y="1" z="1"/><camera name="scaledView" type="orthographic" orthoWidth="4" aspectRatio="1"><position z="5"/><clipping near="0.1" far="20"/></camera></node><node><position x="1"/><plane material="targetRed" width="0.7" height="0.7"><normal z="1"/></plane></node><node><position x="2"/><plane material="targetGreen" width="0.7" height="0.7"><normal z="1"/></plane></node></nodes></scene>');
    scaledCameraScene.background = new THREE.Color(0);
    const scaledCameraPixels = [];
    for (const xScale of [2, 4]) {
      scaledCameraScene.getObjectByName('cameraParent').scale.x = xScale;
      renderer.render(scaledCameraScene, scaledCameraScene.getObjectByName('scaledView'));
      gl.readPixels(480, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      scaledCameraPixels.push(Array.from(sample));
    }
    const shearedTargets = await featureLoader.parseAsync(`<scene><nodes><node name="outer"><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 4}"/><scale x="2" y="1" z="1"/><node><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 4}"/><scale x="1" y="3" z="1"/>
      <camera name="shearedLook"><position z="5"/><clipping near="0.1" far="100"/><lookTarget nodeName="shearedTarget"/></camera>
      <camera name="shearedTrack"><position z="5"/><clipping near="0.1" far="100"/><trackTarget nodeName="shearedTarget"><offset x="1"/></trackTarget></camera>
    </node></node><node name="shearedTarget"><position x="1" y="1"/><scale x="2"/></node></nodes></scene>`);
    shearedTargets.background = new THREE.Color(0);
    const shearedTarget = shearedTargets.getObjectByName('shearedTarget');
    const markerGeometry = new THREE.SphereGeometry(0.35, 12, 8);
    const lookMarker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    const trackMarker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
    shearedTargets.add(lookMarker, trackMarker);
    lookMarker.position.copy(shearedTarget.getWorldPosition(new THREE.Vector3()));
    const shearedTargetPixels = [];
    for (const [name, changed] of [['shearedLook', false], ['shearedTrack', false], ['shearedTrack', true]]) {
      if (changed) {
        shearedTarget.position.x = -2;
        shearedTarget.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
        shearedTargets.getObjectByName('outer').scale.x = 3;
        shearedTargets.userData.updateOgre();
      }
      trackMarker.position.copy(shearedTarget.localToWorld(new THREE.Vector3(1, 0, 0)));
      renderer.render(shearedTargets, shearedTargets.getObjectByName(name));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      shearedTargetPixels.push(Array.from(sample));
    }
    const nestedSurface = await featureLoader.parseAsync(`<scene><nodes><node name="sourceOuter"><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 4}"/><scale x="2" y="1" z="1"/><node><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 4}"/><scale x="1" y="3" z="1"/><node name="sourceLeaf"><position x="2" z="1"/><plane width="1" height="1" material="targetRed"><normal z="1"/></plane></node></node></node></nodes></scene>`);
    nestedSurface.background = new THREE.Color(0);
    const nestedLeaf = nestedSurface.getObjectByName('sourceLeaf');
    const nestedCamera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 100);
    const nestedSurfacePixels = [];
    for (const scale of [2, 3]) {
      nestedSurface.getObjectByName('sourceOuter').scale.x = scale;
      nestedCamera.position.copy(ogreWorldPosition(nestedLeaf)).add(new THREE.Vector3(0, 0, 10));
      renderer.render(nestedSurface, nestedCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      nestedSurfacePixels.push(Array.from(sample));
    }
    const boneLoader = new OgreMaxLoader();
    boneLoader.materials.set('boneRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    boneLoader.materials.set('boneBlue', new THREE.MeshBasicMaterial({ color: 0x0000ff, side: THREE.DoubleSide }));
    boneLoader.adapters.resourceLocation = () => new Map([
      ['attachment.model', '<model><entity meshFile="bone.mesh"><boneAttachments><boneAttachment name="modelSocket" bone="tipBone"><position x="2" z="1"/><plane name="replacedPlane" material="boneBlue" width="10" height="10" distance="-1"><normal z="1"/></plane><plane name="finalPlane" material="boneRed" width="1" height="1"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></model>'],
      ['bone.mesh.xml', '<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="0.2" y="0" z="0"/></vertex><vertex><position x="0" y="0.2" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><skeletonlink name="bone.skeleton"/></mesh>'],
      ['bone.skeleton.xml', `<skeleton><bones><bone id="0" name="rootBone"><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 4}"/><scale x="2" y="1" z="1"/></bone><bone id="1" name="tipBone"><position x="1"/><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 4}"/><scale x="1" y="3" z="1"/></bone></bones><bonehierarchy><boneparent bone="tipBone" parent="rootBone"/></bonehierarchy></skeleton>`]
    ]);
    const boneScene = await boneLoader.parseAsync('<scene><resourceLocations><resourceLocation name="bone.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="bone.mesh"><boneAttachments><boneAttachment name="boneSocket" bone="tipBone"><position x="2" z="1"/><plane material="boneRed" width="1" height="1"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
    boneScene.background = new THREE.Color(0);
    const boneSocket = boneScene.getObjectByName('boneSocket');
    const boneCamera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 100);
    const boneAttachmentPixels = [];
    for (const scale of [2, 3]) {
      boneScene.getObjectByName('rootBone').scale.x = scale;
      boneCamera.position.copy(ogreWorldPosition(boneSocket)).add(new THREE.Vector3(0, 0, 10));
      renderer.render(boneScene, boneCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      boneAttachmentPixels.push(Array.from(sample));
    }
    const modelAttachmentScene = await boneLoader.parseAsync('<scene><resourceLocations><resourceLocation name="bone.zip" type="Zip"/></resourceLocations><nodes><modelInstance modelName="attachment.model"/></nodes></scene>');
    modelAttachmentScene.background = new THREE.Color(0);
    if (modelAttachmentScene.getObjectByName('replacedPlane')) throw new Error('Replaced model attachment survived');
    boneCamera.position.copy(ogreWorldPosition(modelAttachmentScene.getObjectByName('modelSocket'))).add(new THREE.Vector3(0, 0, 10));
    renderer.render(modelAttachmentScene, boneCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const modelAttachmentPixel = Array.from(sample);
    const orderedAttachmentScene = await boneLoader.parseAsync('<scene><resourceLocations><resourceLocation name="bone.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="bone.mesh"><boneAttachments><boneAttachment name="orderedSocket" bone="rootBone"><position z="1"/><plane material="boneRed" width="1" height="1"><normal z="1"/></plane><position x="2" z="1"/><plane material="boneBlue" width="1" height="1"><normal z="1"/></plane><position x="99" z="1"/></boneAttachment></boneAttachments></entity></node></nodes></scene>');
    orderedAttachmentScene.background = new THREE.Color(0);
    const orderedAttachmentPixels = [];
    for (const x of [0, 2]) {
      // Hand-derived rootBone transform: Z rotation pi/4 and X scale 2.
      boneCamera.position.set(Math.SQRT2 * x, Math.SQRT2 * x, 11);
      renderer.render(orderedAttachmentScene, boneCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      orderedAttachmentPixels.push(Array.from(sample));
    }
    const movableCameraScene = await featureLoader.parseAsync('<scene><camera name="view" visible="false" queryFlags="4" visibilityFlags="2"><position z="5"/><clipping near="0.1" far="100"/></camera><nodes><node><plane material="targetRed" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>');
    movableCameraScene.background = new THREE.Color(0);
    renderer.render(movableCameraScene, movableCameraScene.getObjectByName('view'));
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const cameraMovablePixel = Array.from(sample);
    trackCameraScene.getObjectByName('target').quaternion.identity();
    trackCameraScene.userData.updateOgre();
    renderer.render(trackCameraScene, trackCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    cameraTargetPixels.push(Array.from(sample));
    const repeatedTargetScene = await featureLoader.parseAsync(`<scene><nodes>
      <node name="target"/>
      <node><camera name="lookView"><position z="5"/><clipping near="0.1" far="100"/><lookTarget relativeTo="world"><position x="-2"/><position x="2"/></lookTarget></camera></node>
      <node><camera name="trackView"><position z="5"/><clipping near="0.1" far="100"/><trackTarget nodeName="target"><offset x="-2"/><offset x="2"/></trackTarget></camera></node>
      ${targetPlane('red', -2, 0, 'targetRed')}${targetPlane('green', 2, 0, 'targetGreen')}
    </nodes></scene>`);
    repeatedTargetScene.background = new THREE.Color(0);
    for (const name of ['lookView', 'trackView']) {
      renderer.render(repeatedTargetScene, repeatedTargetScene.getObjectByName(name));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      cameraTargetPixels.push(Array.from(sample));
    }
    repeatedTargetScene.getObjectByName('target').quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
    repeatedTargetScene.userData.updateOgre();
    renderer.render(repeatedTargetScene, repeatedTargetScene.getObjectByName('trackView'));
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    cameraTargetPixels.push(Array.from(sample));
    const fogPixels = {};
    for (const mode of ['linear', 'exp', 'exp2']) {
      const fogScene = await featureLoader.parseAsync(`<scene><environment><clipping far="100"/><fog mode="${mode}" linearStart="0.02" linearEnd="0.1" expDensity="0.1"><colourDiffuse r="0" g="0" b="0"/></fog></environment><nodes><node><plane width="2" height="2" material="white"><normal z="1"/></plane></node></nodes></scene>`);
      renderer.render(fogScene, featureCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      fogPixels[mode] = sample[0];
    }
    const sparseFogScene = await featureLoader.parseAsync('<scene><environment><clipping far="100"/><fog mode="linear" linearStart="0.02" linearEnd="0.1"><colourDiffuse b="1"/></fog></environment><nodes><node><plane width="2" height="2" material="white"><normal z="1"/></plane></node></nodes></scene>');
    renderer.render(sparseFogScene, featureCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const sparseFogPixel = Array.from(sample);
    const repeatedFogPixels = [];
    for (const blocks of [
      '<fog mode="exp" expDensity="0.1" linearStart="0.02" linearEnd="0.1"><colourDiffuse b="1"/></fog><fog mode="linear" linearEnd="0.2"/>',
      '<fog mode="linear" linearStart="0.02" linearEnd="0.2"><colourDiffuse b="1"/></fog>'
    ]) {
      const repeatedFogScene = await featureLoader.parseAsync(`<scene><environment><clipping far="100"/>${blocks}</environment><nodes><node><plane width="2" height="2" material="white"><normal z="1"/></plane></node></nodes></scene>`);
      renderer.render(repeatedFogScene, featureCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      repeatedFogPixels.push(Array.from(sample));
    }
    const billboardPixels = {};
    for (const type of ['point', 'orientedCommon', 'orientedSelf', 'perpendicularCommon', 'perpendicularSelf']) {
      const direction = type.startsWith('oriented') ? 'y="1"' : 'z="1"';
      const billboardScene = await featureLoader.parseAsync(`<scene><nodes><node><billboardSet type="${type}" material="white" width="2" height="2"><commonDirection ${direction}/><billboard><direction ${direction}/></billboard></billboardSet></node></nodes></scene>`);
      renderer.render(billboardScene, featureCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      billboardPixels[type] = sample[0];
    }
    const sparseBillboardScene = await featureLoader.parseAsync('<scene><nodes><node><billboardSet material="white" width="2" height="2"><billboard><colourDiffuse r="1"/></billboard></billboardSet></node></nodes></scene>');
    renderer.render(sparseBillboardScene, featureCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const sparseBillboardPixel = Array.from(sample);
    const billboardAtlas = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]), 2, 1);
    billboardAtlas.minFilter = billboardAtlas.magFilter = THREE.NearestFilter;
    billboardAtlas.needsUpdate = true;
    featureLoader.materials.set('billboardAtlas', new THREE.MeshBasicMaterial({ map: billboardAtlas, side: THREE.DoubleSide }));
    const billboardSourcePixels = {};
    const billboardView = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 10); billboardView.position.z = 5;
    const repeatedBillboard = `<billboardSet material="white" type="perpendicularCommon" width="2" height="0.4">
      <commonDirection x="1"/><commonDirection z="1"/><commonUpVector z="1"/><commonUpVector y="1"/>
      <billboard><position x="5"/><position/><rotation axisX="0" axisY="0" axisZ="1" angle="1.5707963267948966"/>
      <rotation angle="0"/><colourDiffuse r="1" a="0.25"/><colourDiffuse g="1"/></billboard></billboardSet>`;
    for (const [label, definition, x = 440, y = 240, dialect = 'ogremax', model = false] of [
      ['repeatedScene', repeatedBillboard], ['repeatedModel', repeatedBillboard, 440, 240, 'ogremax', true],
      ['dotFirst', repeatedBillboard, 440, 240, 'dotscene'],
      ['widthInherited', '<billboardSet material="white" width="2" height="2"><billboard width="0.2"/></billboardSet>'],
      ['heightInherited', '<billboardSet material="white" width="2" height="2"><billboard height="0.2"/></billboardSet>', 320, 320],
      ['bothOverridden', '<billboardSet material="white" width="2" height="2"><billboard width="0.2" height="0.2"/></billboardSet>'],
      ['partialRectangle', '<billboardSet material="billboardAtlas" width="2" height="2"><billboard><texCoordRectangle right="0.25"/></billboard></billboardSet>', 400],
      ['zeroRectangle', '<billboardSet material="billboardAtlas" width="2" height="2"><billboard><texCoordRectangle left="0.1" right="0.1" bottom="1"/></billboard></billboardSet>', 400],
      ['resetRectangle', '<billboardSet material="billboardAtlas" width="2" height="2"><billboard><texCoordRectangle right="0.25" bottom="1"/><texCoordRectangle/></billboard></billboardSet>', 400],
      ['mirroredRectangle', '<billboardSet material="billboardAtlas" width="2" height="2"><billboard><texCoordRectangle left="1" right="0" bottom="1"/></billboard></billboardSet>', 400]
    ]) {
      const sourceLoader = new OgreMaxLoader(); sourceLoader.sceneDialect = dialect; sourceLoader.materials = new Map(featureLoader.materials);
      const root = await sourceLoader.parseAsync(model ? `<model>${definition}</model>` : `<scene><nodes><node>${definition}</node></nodes></scene>`);
      const viewScene = new THREE.Scene(); viewScene.background = new THREE.Color(0x000000); viewScene.add(root);
      renderer.render(viewScene, billboardView);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      billboardSourcePixels[label] = Array.from(sample);
    }
    const cullCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 1000);
    cullCamera.position.z = 5;
    const billboardCullCalls = {};
    for (const enabled of [false, true]) {
      const cullScene = await featureLoader.parseAsync(`<scene><nodes><node><billboardSet material="white" cullIndividual="${enabled}" width="2" height="2"><billboard><position/></billboard><billboard><position x="100"/></billboard></billboardSet></node></nodes></scene>`);
      renderer.render(cullScene, cullCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      if (sample[0] < 240) throw new Error(`Visible XML billboard was culled: ${enabled}`);
      billboardCullCalls[String(enabled)] = renderer.info.render.calls;
    }
    const offscreenSet = await featureLoader.parseAsync('<scene><nodes><node><billboardSet material="white" width="2" height="2"><billboard><position x="100"/></billboard><billboard><position x="102"/></billboard></billboardSet></node></nodes></scene>');
    renderer.render(offscreenSet, cullCamera);
    billboardCullCalls.groupOffscreen = renderer.info.render.calls;
    const offscreenGroup = offscreenSet.getObjectByProperty('type', 'Group').children[0].children[0];
    offscreenGroup.children[0].position.x = 0;
    offscreenGroup.children[1].position.x = 2;
    renderer.render(offscreenSet, cullCamera);
    billboardCullCalls.groupMoved = renderer.info.render.calls;
    featureLoader.materials.set('billboardBlend', new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const billboardSortPixels = {};
    for (const sorted of [false, true]) {
      const sortScene = await featureLoader.parseAsync(`<scene><nodes><node><billboardSet material="billboardBlend" sort="${sorted}" width="2" height="2"><billboard><position z="1"/><colourDiffuse r="1" g="0" b="0" a="0.5"/></billboard><billboard><position z="-1"/><colourDiffuse r="0" g="0" b="1" a="0.5"/></billboard></billboardSet></node></nodes></scene>`);
      sortScene.background = new THREE.Color(0x000000);
      renderer.render(sortScene, cullCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      billboardSortPixels[String(sorted)] = [...sample];
    }
    const nestedModel = await featureLoader.parseAsync('<model><billboardSet material="billboardBlend" sort="true" accurateFacing="true" width="2" height="2"><billboard><position z="1"/><colourDiffuse r="1" g="0" b="0" a="0.5"/></billboard><billboard><position z="-1"/><colourDiffuse r="0" g="0" b="1" a="0.5"/></billboard></billboardSet></model>');
    const applicationScene = new THREE.Scene(); applicationScene.background = new THREE.Color(0x000000);
    applicationScene.add(nestedModel);
    const nestedBillboardPixels = {};
    for (const [side, z] of [['front', 5], ['back', -5]]) {
      const view = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 20);
      view.position.z = z; view.lookAt(0, 0, 0);
      updateOgreBillboards(applicationScene, view);
      renderer.render(applicationScene, view);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      nestedBillboardPixels[side] = [...sample];
    }
    const skyPixels = {};
    for (const type of ['skyBox', 'skyDome', 'skyPlane']) {
      const skyScene = await featureLoader.parseAsync(`<scene><environment><${type} material="white"/></environment></scene>`);
      featureCamera.position.set(10, 20, 30); featureCamera.up.set(0, 0, 1); featureCamera.lookAt(10, 21, 30);
      renderer.render(skyScene, featureCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      skyPixels[type] = sample[0];
    }
    featureLoader.materials.set('redSky', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    featureLoader.materials.set('blueSky', new THREE.MeshBasicMaterial({ color: 0x0000ff }));
    const skyOrderPixels = {};
    for (const [label, definitions] of [
      ['planeLast', '<skyBox material="redSky"/><skyPlane material="blueSky"/>'],
      ['boxLast', '<skyPlane material="blueSky"/><skyBox material="redSky"/>'],
      ['disabledLast', '<skyBox material="redSky"/><skyPlane enable="false" material="missing"/>']
    ]) {
      const skyScene = await featureLoader.parseAsync(`<scene><environment>${definitions}</environment></scene>`);
      renderer.render(skyScene, featureCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      skyOrderPixels[label] = Array.from(sample.slice(0, 3));
    }
    for (const orthographic of [false, true]) for (const type of ['skyBox', 'skyDome']) for (const dialect of ['ogremax', 'dotscene']) for (const reverse of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = dialect;
      loader.materials.set('orientationSky', new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 localDirection; void main() { localDirection = position; vec3 transformed = position; #include <project_vertex> }'.replace(' #include', '\n#include').replace(' }', '\n}'),
        fragmentShader: 'varying vec3 localDirection; void main() { gl_FragColor = localDirection.x > 1.0 ? vec4(1.0,0.0,0.0,1.0) : vec4(0.0,0.0,1.0,1.0); }'
      }));
      const setters = ['<rotation axisX="0" axisY="1" angle="0"/>', `<rotation axisX="0" axisY="1" angle="${Math.PI / 2}"/>`];
      if (reverse) setters.reverse();
      const source = `<scene><environment><${type} material="orientationSky" distance="10" xSegments="2" ySegments="2">${setters.join('')}</${type}></environment></scene>`;
      let rejected = false; try { await loader.parseAsync(source.replace('distance="10"', 'distnace="10"')); } catch (error) { rejected = error.code === 'E_UNSUPPORTED'; }
      if (!rejected) throw new Error('Sky attribute typo must reject before corrected render');
      const scene = await loader.parseAsync(source);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100);
      for (const moved of [false, true]) {
        camera.position.set(moved ? 20 : 0, moved ? 10 : 0, moved ? 5 : 0);
        renderer.render(scene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        const turned = dialect === 'ogremax' ? !reverse : reverse;
        if (Array.from(sample).join() !== (turned ? '255,0,0,255' : '0,0,255,255')) throw new Error(`Source sky rotation face: ${JSON.stringify({ orthographic, type, dialect, reverse, moved, turned, pixel: Array.from(sample) })}`);
      }
      camera.near = 20; camera.updateProjectionMatrix(); renderer.render(scene, camera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      if (Array.from(sample).join() !== '0,0,0,255') throw new Error('Sky fragments before the active near plane must not return after far-depth remapping');
      camera.near = 0.1; camera.updateProjectionMatrix(); renderer.render(scene, camera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      const turned = dialect === 'ogremax' ? !reverse : reverse;
      if (Array.from(sample).join() !== (turned ? '255,0,0,255' : '0,0,255,255')) throw new Error('Corrected camera near plane must restore source-oriented sky rendering');
    }
    for (const orthographic of [false, true]) for (const mode of ['exp', 'exp2', 'linear']) for (const reset of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('environmentWhite', new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const source = `<scene><environment><clipping far="10"/><fog mode="${mode}" expDensity="0.5" linearStart="0" linearEnd="1"><colourDiffuse b="1"/></fog><fog ${reset ? '' : 'mode=""'} expDensity="0.2"/><colourBackground b="1"/><skyBox enable="false"/></environment><environment><colourBackground r="1"/></environment><nodes><node><plane material="environmentWhite" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>`;
      let rejected = false; try { await loader.parseAsync(source.replace('expDensity="0.2"', 'expDensitty="0.2"')); } catch (error) { rejected = error.code === 'E_UNSUPPORTED'; }
      if (!rejected) throw new Error('Fog spelling error must reject before corrected render');
      const scene = await loader.parseAsync(source);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100);
      for (const far of [false, true]) {
        const depth = far ? 5 : 3; camera.position.z = depth;
        renderer.render(scene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        const remaining = reset ? 1 : mode === 'exp' ? Math.exp(-0.2 * depth) : mode === 'exp2' ? Math.exp(-((0.2 * depth) ** 2)) : 1 - depth / 10;
        // r160's fog_fragment follows colorspace_fragment. White and blue are
        // already output-space endpoints; the declared fog equation mixes them
        // there, so a second sRGB encoding would be an incorrect oracle.
        const expected = Math.round(remaining * 255);
        if (Math.abs(sample[0] - expected) > 2 || Math.abs(sample[1] - expected) > 2 || sample[2] !== 255 || sample[3] !== 255) throw new Error(`Empty fog mode pixels: ${JSON.stringify({ orthographic, mode, reset, depth, expected, pixel: Array.from(sample) })}`);
        gl.readPixels(40, 40, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        if (Array.from(sample).join() !== '0,0,255,255') throw new Error('Ignored environment must not override the selected background');
      }
    }
    const rttLoader = new OgreMaxLoader();
    rttLoader.materials.set('red', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    rttLoader.materials.set('green', new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide }));
    rttLoader.materials.set('mirror', new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    for (const [name, material] of rttLoader.materials) material.name = name;
    const reflection = await rttLoader.parseAsync(`<scene><camera name="view"><clipping near="0.1" far="1000"/><position z="5"/></camera>
      <nodes><node name="front"><position z="2"/><plane material="red" width="4" height="4"><normal z="1"/></plane></node>
      <node><position z="-2"/><plane material="green" width="4" height="4"><normal z="1"/></plane></node>
      <node><plane name="mirror" material="mirror" width="4" height="4"><normal z="1"/></plane></node></nodes>
      <renderTextures><renderTexture name="reflection" camera="view" width="32" height="32" renderObjectName="mirror">
        <materials><material name="mirror"/></materials></renderTexture></renderTextures></scene>`);
    reflection.userData.updateOgreRenderTextures(renderer);
    const reflectionTarget = reflection.userData.ogreRenderTextures.get('reflection');
    renderer.readRenderTargetPixels(reflectionTarget, 16, 16, 1, 1, sample);
    const reflectionPixel = Array.from(sample);
    const movableReflection = await rttLoader.parseAsync(`<scene><camera name="view"><clipping near="0.1" far="100"/><position z="5"/></camera><nodes>
      <node><position z="3.5"/><plane material="red" width="4" height="4"><normal z="1"/></plane></node>
      <node><position z="9"/><plane material="green" width="4" height="4"><normal z="1"/></plane></node>
      <node name="mirrorParent"><position z="1"/><scale x="2" y="4" z="3"/><plane name="movingMirror" material="mirror" width="4" height="4" distance="-1"><normal z="1"/></plane></node>
    </nodes><renderTextures><renderTexture name="movingReflection" camera="view" width="32" height="32" renderObjectName="movingMirror"/></renderTextures></scene>`);
    const movableReflectionPixels = [], movingMirror = movableReflection.getObjectByName('movingMirror'), mirrorParent = movableReflection.getObjectByName('mirrorParent');
    for (let phase = 0; phase < 4; phase++) {
      if (phase === 1) mirrorParent.scale.z = 7;
      if (phase === 2) movingMirror.userData.ogrePlane.constant = -4;
      // Last plane is z=6: reflected camera is z=7 and looks +Z, so the
      // green marker at z=9 remains in front of it as well as the clip plane.
      if (phase === 3) mirrorParent.position.z = 2;
      movableReflection.userData.updateOgreRenderTextures(renderer);
      renderer.readRenderTargetPixels(movableReflection.userData.ogreRenderTextures.get('movingReflection'), 16, 16, 1, 1, sample);
      movableReflectionPixels.push(Array.from(sample));
    }
    const rawReflectionLoader = new OgreMaxLoader();
    rawReflectionLoader.materials.set('eye', new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying float worldX; void main() { worldX = (modelMatrix * vec4(position, 1.0)).x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float worldX; void main() { vec3 eyeColour = cameraPosition.z < -30.0 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0); gl_FragColor = vec4(worldX < 0.0 ? vec3(0.0, 0.0, 1.0) : eyeColour, 1.0); }' }));
    rawReflectionLoader.materials.set('front', new THREE.MeshBasicMaterial({ color: 0x0000ff, side: THREE.FrontSide }));
    rawReflectionLoader.materials.set('mirror', new THREE.MeshBasicMaterial());
    const rawReflection = await rawReflectionLoader.parseAsync(`<scene><camera name="view" aspectRatio="1" fov="1.0471975511965976"><clipping near="0.1" far="100"/><position z="5"/></camera><nodes>
      <node><position z="2"/><plane material="eye" width="20" height="20"><normal z="1"/></plane></node>
      <node><position z="1"/><plane material="front" width="4" height="4"><normal z="1"/></plane></node>
      <node><plane name="rawMirror" material="mirror" width="4" height="4"><normal z="2"/></plane></node>
    </nodes><renderTextures><renderTexture name="rawReflection" camera="view" width="32" height="32" renderObjectName="rawMirror"/></renderTextures></scene>`);
    const rawReflectionPixels = [], rawReflectionLeftPixels = [], rawCamera = rawReflection.getObjectByName('view'), rawMirror = rawReflection.getObjectByName('rawMirror');
    for (let phase = 0; phase < 3; phase++) {
      // Raw n=2: V R has z scale -7 and translation -5. The z=2
      // receiver is at view z=-19, while OGRE's shader eye is z=-35.
      // Far=10 clips it. Switching live n to 1 puts it at z=-7, eye=-5.
      // At pixel x=8 (NDC=-0.46875), the explicit 60-degree/unit-aspect
      // projection samples world x=-5.1423, inside the receiver's [-10,10].
      if (phase === 1) { rawCamera.far = 10; rawCamera.updateProjectionMatrix(); }
      if (phase === 2) rawMirror.userData.ogrePlane.normal.z = 1;
      rawReflection.userData.updateOgreRenderTextures(renderer);
      renderer.readRenderTargetPixels(rawReflection.userData.ogreRenderTextures.get('rawReflection'), 16, 16, 1, 1, sample);
      rawReflectionPixels.push(Array.from(sample));
      renderer.readRenderTargetPixels(rawReflection.userData.ogreRenderTextures.get('rawReflection'), 8, 16, 1, 1, sample);
      rawReflectionLeftPixels.push(Array.from(sample));
    }
    const verticalReflectionPixels = [];
    const verticalReflectionLoader = new OgreMaxLoader();
    const verticalReflectionMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      uniforms: { reportedPose: { value: new THREE.Vector4() }, expectedDiagonal: { value: 0.5 }, expectedDeterminant: { value: 0.5 } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec4 reportedPose; uniform float expectedDiagonal; uniform float expectedDeterminant; void main() { bool raw = abs(reportedPose.x - 0.5) < 0.001 && abs(reportedPose.y - expectedDiagonal) < 0.001 && abs(reportedPose.z - expectedDeterminant) < 0.001 && reportedPose.w > 0.4; gl_FragColor = vec4(raw ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), 1.0); }' });
    verticalReflectionLoader.materials.set('rawPose', verticalReflectionMaterial);
    verticalReflectionLoader.materials.set('mirror', new THREE.MeshBasicMaterial());
    for (const projection of ['perspective', 'orthographic']) {
      for (const sign of [-1, 1]) {
        for (const axis of ['x', 'z']) {
          const singular = axis === 'z';
          verticalReflectionMaterial.uniforms.expectedDiagonal.value = singular ? 0 : 0.5;
          verticalReflectionMaterial.uniforms.expectedDeterminant.value = singular ? 0 : 0.5;
          const reflected = await verticalReflectionLoader.parseAsync(`<scene><camera name="view" type="${projection}" orthoWidth="4" aspectRatio="1"><position x="-1"/><clipping near="3" far="5"/><normal y="${sign}"/></camera><nodes>
          <node><position x="${singular ? -1 : 1}" y="${sign * 4}" z="${singular ? 4 : -4}"/><plane name="receiver" material="rawPose" width="2" height="2"><normal y="${-sign}" z="${singular ? -1 : 1}"/></plane></node>
          <node><plane name="mirror" material="mirror"><normal ${axis}="1"/></plane></node>
          </nodes><renderTextures><renderTexture name="rawPoseRTT" camera="view" width="32" height="32" renderObjectName="mirror"/></renderTextures></scene>`);
          const receiver = reflected.getObjectByName('receiver'), previousHook = receiver.onBeforeRender;
          receiver.onBeforeRender = function (...args) {
            previousHook.apply(this, args);
            verticalReflectionMaterial.uniforms.reportedPose.value.set(args[2].quaternion.lengthSq(), args[2].matrixWorld.elements[5], Math.abs(args[2].matrixWorld.determinant()), Math.abs(args[2].matrixWorldInverse.determinant()));
          };
          reflected.userData.updateOgreRenderTextures(renderer);
          renderer.readRenderTargetPixels(reflected.userData.ogreRenderTextures.get('rawPoseRTT'), 16, 16, 1, 1, sample);
          verticalReflectionPixels.push(Array.from(sample));
        }
      }
    }
    const directionLoader = new OgreMaxLoader(), directionMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      uniforms: { reportedDirection: { value: new THREE.Vector3() } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 reportedDirection; void main() { gl_FragColor = vec4(reportedDirection.x > 0.0 && reportedDirection.z > 0.0 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), 1.0); }' });
    directionLoader.materials.set('direction', directionMaterial); directionLoader.materials.set('mirror', new THREE.MeshBasicMaterial());
    directionLoader.materials.set('outsideRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    const directionScene = await directionLoader.parseAsync(`<scene><camera name="view" aspectRatio="1" fov="1.0471975511965976"><clipping near="0.1" far="100"/><position z="5"/></camera><nodes>
      <node><position x="4" z="-2"/><plane name="directionReceiver" material="direction" width="4" height="4"><normal z="1"/></plane></node>
      <node><position x="-2" z="1"/><plane name="outsideRed" material="outsideRed" width="1" height="1"><normal z="1"/></plane></node>
      <node><plane name="obliqueMirror" material="mirror" width="4" height="4"><normal x="1" z="1"/></plane></node>
    </nodes><renderTextures><renderTexture name="directionReflection" camera="view" width="32" height="32" renderObjectName="obliqueMirror"/></renderTextures></scene>`);
    const directionReceiver = directionScene.getObjectByName('directionReceiver'), previousDirectionHook = directionReceiver.onBeforeRender;
    // Raw view centre of this closer red surface is (0,0,-2), but x+z=-1
    // lies outside the mirror plane. Draw it last to expose lost plane counts.
    directionScene.getObjectByName('outsideRed').renderOrder = 1;
    directionReceiver.onBeforeRender = function (...args) {
      previousDirectionHook.apply(this, args);
      args[2].getWorldDirection(directionMaterial.uniforms.reportedDirection.value);
    };
    // The receiver centre (4,0,-2) maps to raw view (0,0,-11), and
    // x+z=2 is on the retained side. Derived forward is (2,0,1)/sqrt(5),
    // whereas using inverse-view basis gives (2,0,-1)/sqrt(5), hence red.
    directionLoader.materials.set('nestedRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.FrontSide }));
    const nestedOrdinaryScene = await directionLoader.parseAsync(`<scene><camera name="ordinary" aspectRatio="1" fov="1.0471975511965976"><clipping near="0.1" far="100"/><position z="5"/></camera><nodes>
      <node><position z="2"/><plane material="nestedRed" width="4" height="4"><normal z="1"/></plane></node></nodes></scene>`);
    const nestedOrdinaryTarget = new THREE.WebGLRenderTarget(16, 16), previousSceneHook = directionScene.onBeforeRender;
    directionScene.onBeforeRender = function (...args) {
      previousSceneHook.apply(this, args);
      const previousTarget = renderer.getRenderTarget(), previousFace = renderer.getActiveCubeFace(), previousMip = renderer.getActiveMipmapLevel();
      try {
        renderer.setRenderTarget(nestedOrdinaryTarget); renderer.clear();
        renderer.render(nestedOrdinaryScene, nestedOrdinaryScene.getObjectByName('ordinary'));
      } finally { renderer.setRenderTarget(previousTarget, previousFace, previousMip); }
      // This second controller must invert once, not cancel the outer mirror's
      // inversion. Its last live-unit phase has a red BackSide receiver.
      rawReflection.userData.updateOgreRenderTextures(renderer);
    };
    directionScene.userData.updateOgreRenderTextures(renderer);
    renderer.readRenderTargetPixels(directionScene.userData.ogreRenderTextures.get('directionReflection'), 16, 16, 1, 1, sample);
    const obliqueDirectionPixel = Array.from(sample);
    renderer.readRenderTargetPixels(nestedOrdinaryTarget, 8, 8, 1, 1, sample);
    const nestedOrdinaryReflectionPixel = Array.from(sample);
    renderer.readRenderTargetPixels(rawReflection.userData.ogreRenderTextures.get('rawReflection'), 16, 16, 1, 1, sample);
    const nestedReflectionPixel = Array.from(sample);
    const callbackClippingPixels = [], savedReceiverMaterial = directionReceiver.material, savedReceiverHook = directionReceiver.onBeforeRender;
    const callbackGreen = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide });
    directionScene.onBeforeRender = previousSceneHook; directionReceiver.material = callbackGreen;
    let clearNestedPlanes = false;
    const callbackNestedRender = function () {
      const previousTarget = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const previousPlanes = renderer.clippingPlanes;
      try {
        if (clearNestedPlanes) renderer.clippingPlanes = [];
        renderer.setRenderTarget(nestedOrdinaryTarget); renderer.clear(); renderer.render(nestedOrdinaryScene, nestedOrdinaryScene.getObjectByName('ordinary'));
      } finally { renderer.clippingPlanes = previousPlanes; renderer.setRenderTarget(previousTarget, face, mip); }
    };
    try {
      for (const materialCallback of [false, true]) for (const clearPlanes of [false, true]) {
        clearNestedPlanes = clearPlanes;
        directionReceiver.onBeforeRender = function (...args) { savedReceiverHook.apply(this, args); if (!materialCallback) callbackNestedRender(); };
        callbackGreen.onBeforeRender = () => { if (materialCallback) callbackNestedRender(); };
        directionScene.userData.updateOgreRenderTextures(renderer);
        renderer.readRenderTargetPixels(directionScene.userData.ogreRenderTextures.get('directionReflection'), 16, 16, 1, 1, sample);
        callbackClippingPixels.push(Array.from(sample));
        renderer.readRenderTargetPixels(nestedOrdinaryTarget, 8, 8, 1, 1, sample); callbackClippingPixels.push(Array.from(sample));
      }
    } finally { directionReceiver.onBeforeRender = savedReceiverHook; directionReceiver.material = savedReceiverMaterial; callbackGreen.dispose(); }
    nestedOrdinaryTarget.dispose();
    const manualRasterStates = [], manualRasterPixels = [], manualTarget = new THREE.WebGLRenderTarget(64, 64);
    const savedRasterCaller = { ratio: renderer.getPixelRatio(), target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(),
      viewport: renderer.getViewport(new THREE.Vector4()), scissor: renderer.getScissor(new THREE.Vector4()), test: renderer.getScissorTest(),
      color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    const rawSceneHook = rawReflection.onBeforeRender;
    try {
      renderer.setPixelRatio(2);
      for (const fail of [false, true]) {
        renderer.setRenderTarget(manualTarget); renderer.setScissorTest(false); renderer.setClearColor(0x000000, 1); renderer.clear();
        renderer.setViewport(4, 5, 20, 18); renderer.setScissor(5, 6, 4, 3); renderer.setScissorTest(true);
        rawReflection.onBeforeRender = function (...args) { rawSceneHook.apply(this, args); if (fail) throw new Error('manual raster failure'); };
        let error = null;
        try { rawReflection.userData.updateOgreRenderTextures(renderer); } catch (caught) { error = caught.message; }
        manualRasterStates.push({ error, viewport: renderer.getViewport(new THREE.Vector4()).toArray(), current: renderer.getCurrentViewport(new THREE.Vector4()).toArray(),
          physical: Array.from(gl.getParameter(gl.VIEWPORT)), scissor: renderer.getScissor(new THREE.Vector4()).toArray(),
          physicalScissor: Array.from(gl.getParameter(gl.SCISSOR_BOX)), test: gl.getParameter(gl.SCISSOR_TEST), logicalTest: renderer.getScissorTest(),
          targetViewport: manualTarget.viewport.toArray(), targetScissor: manualTarget.scissor.toArray(), targetTest: manualTarget.scissorTest,
          targetRestored: renderer.getRenderTarget() === manualTarget });
        // Restored physical scissor is [10,12,8,6]. Clear must touch an
        // interior sample but leave (20,20) black, despite 64x64 target defaults.
        renderer.setClearColor(0x0000ff, 1); renderer.clear();
        renderer.readRenderTargetPixels(manualTarget, 12, 14, 1, 1, sample); manualRasterPixels.push(Array.from(sample));
        renderer.readRenderTargetPixels(manualTarget, 20, 20, 1, 1, sample); manualRasterPixels.push(Array.from(sample));
      }
    } finally {
      rawReflection.onBeforeRender = rawSceneHook; renderer.setPixelRatio(savedRasterCaller.ratio);
      renderer.setViewport(savedRasterCaller.viewport); renderer.setScissor(savedRasterCaller.scissor); renderer.setScissorTest(savedRasterCaller.test);
      renderer.setRenderTarget(savedRasterCaller.target, savedRasterCaller.face, savedRasterCaller.mip);
      renderer.setClearColor(savedRasterCaller.color, savedRasterCaller.alpha); manualTarget.dispose();
    }
    reflection.getObjectByName('front').visible = false;
    renderer.render(reflection, reflection.getObjectByName('view'));
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const projectionPixel = Array.from(sample);
    const cubeScene = await rttLoader.parseAsync('<scene><renderTextures><renderTexture name="cube" width="16" height="16" textureType="cubic"><backgroundColor r="0" g="0" b="1"/></renderTexture></renderTextures></scene>');
    cubeScene.userData.updateOgreRenderTextures(renderer);
    const cubePixels = [];
    for (let face = 0; face < 6; face++) {
      renderer.readRenderTargetPixels(cubeScene.userData.ogreRenderTextures.get('cube'), 8, 8, 1, 1, sample, face);
      cubePixels.push(Array.from(sample));
    }
    const savedClearColor = renderer.getClearColor(new THREE.Color());
    const savedClearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0xff0000, 1);
    const defaultBackgroundScene = await rttLoader.parseAsync('<scene><camera name="view"/><renderTextures><renderTexture name="plain" camera="view" width="8" height="8"/></renderTextures></scene>');
    defaultBackgroundScene.userData.updateOgreRenderTextures(renderer);
    renderer.readRenderTargetPixels(defaultBackgroundScene.userData.ogreRenderTextures.get('plain'), 4, 4, 1, 1, sample);
    const defaultRTTPixel = Array.from(sample);
    const environmentalScene = await rttLoader.parseAsync('<scene><environment><colourBackground r="0" g="1" b="0"/></environment><camera name="view"/><renderTextures><renderTexture name="environmental" camera="view" width="8" height="8"/></renderTextures></scene>');
    environmentalScene.background = new THREE.Color(0x0000ff);
    environmentalScene.userData.updateOgreRenderTextures(renderer);
    renderer.readRenderTargetPixels(environmentalScene.userData.ogreRenderTextures.get('environmental'), 4, 4, 1, 1, sample);
    const environmentRTTPixel = Array.from(sample);
    const repeatedBackgroundScene = await rttLoader.parseAsync('<scene><camera name="view"/><renderTextures><renderTexture name="repeated" camera="view" width="8" height="8"><backgroundColor r="1"/><backgroundColor b="1"/></renderTexture></renderTextures></scene>');
    repeatedBackgroundScene.userData.updateOgreRenderTextures(renderer);
    renderer.readRenderTargetPixels(repeatedBackgroundScene.userData.ogreRenderTextures.get('repeated'), 4, 4, 1, 1, sample);
    const repeatedRTTPixel = Array.from(sample);
    const convertedFormatPixels = {};
    const formatCases = {
      PF_A4L4: ['0.25', '0.5', '0.75'],
      PF_L16: ['0.25', '0.5', '0.75'],
      PF_SHORT_RGB: ['0.25', '0.5', '0.75'],
      PF_A2R10G10B10: ['0', '1', '1']
    };
    for (const [format, [red, green, blue]] of Object.entries(formatCases)) {
      const formatScene = await rttLoader.parseAsync(`<scene><camera name="view"/><renderTextures><renderTexture name="colour" camera="view" width="8" height="8" pixelFormat="${format}"><backgroundColor r="${red}" g="${green}" b="${blue}"/></renderTexture></renderTextures></scene>`);
      formatScene.userData.updateOgreRenderTextures(renderer);
      const target = formatScene.userData.ogreRenderTextures.get('colour');
      const pixels = target.texture.type === THREE.UnsignedIntType ? new Uint32Array(4)
        : target.texture.type === THREE.FloatType ? new Float32Array(4) : new Uint8Array(4);
      renderer.readRenderTargetPixels(target, 4, 4, 1, 1, pixels);
      convertedFormatPixels[format] = Array.from(pixels).map(value => Math.round(target.texture.type === THREE.FloatType ? value * 255 : value));
    }
    const depthScene = await rttLoader.parseAsync('<scene><camera name="view"><position z="5"/><clipping near="1" far="10"/></camera><nodes><node name="depthPlane"><position z="2"/><plane material="red" width="8" height="8"><normal z="1"/></plane></node></nodes><renderTextures><renderTexture name="depth" camera="view" width="32" height="32" pixelFormat="PF_DEPTH"/></renderTextures></scene>');
    const depthTarget = depthScene.userData.ogreRenderTextures.get('depth');
    const depthDisplay = new THREE.Scene();
    depthDisplay.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: depthTarget.depthTexture, depthTest: false, toneMapped: false })));
    const depthDisplayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    depthDisplayCamera.position.z = 1;
    const depthPixels = [];
    for (const z of [2, -2]) {
      depthScene.getObjectByName('depthPlane').position.z = z;
      depthScene.userData.updateOgreRenderTextures(renderer);
      renderer.render(depthDisplay, depthDisplayCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      depthPixels.push(Array.from(sample));
    }
    const extremeScene = await rttLoader.parseAsync('<scene/>');
    const extremeGeometry = '<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-2" y="-2" z="0"/></vertex><vertex><position x="2" y="-2" z="0"/></vertex><vertex><position x="0" y="2" z="0"/></vertex></vertexbuffer></geometry>';
    for (const [name, colour, z] of [['red', 0xff0000, -2], ['blue', 0x0000ff, 1]]) {
      const source = `<mesh><submeshes><submesh usesharedvertices="false">${extremeGeometry}<faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><extremes><submesh_extremes index="0"><position x="0" y="0" z="${z}"/></submesh_extremes></extremes></mesh>`;
      const imported = await rttLoader.parseAsync(source);
      imported.children[0].name = name;
      imported.children[0].material = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
      extremeScene.add(imported);
    }
    const extremeCamera = new THREE.PerspectiveCamera(60, 640 / 480, 0.1, 100);
    renderer.setClearColor(0, 1);
    const extremePixels = [];
    for (const z of [5, -5]) {
      extremeCamera.position.z = z;
      extremeCamera.lookAt(0, 0, 0);
      renderer.render(extremeScene, extremeCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      extremePixels.push(Array.from(sample));
    }
    renderer.setClearColor(savedClearColor, savedClearAlpha);
    const volumeScene = await rttLoader.parseAsync('<scene><camera name="view"/><renderTextures><renderTexture name="volume" camera="view" width="8" height="8" depth="2" textureType="3d"><backgroundColor r="1" g="0" b="1"/></renderTexture></renderTextures></scene>');
    volumeScene.userData.updateOgreRenderTextures(renderer);
    const volumePixels = [];
    for (let layer = 0; layer < 2; layer++) {
      renderer.setRenderTarget(volumeScene.userData.ogreRenderTextures.get('volume'), layer);
      gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      volumePixels.push(Array.from(sample));
    }
    renderer.setRenderTarget(null);
    const archiveLoader = new OgreMaxLoader();
    const pixelCanvas = document.createElement('canvas'); pixelCanvas.width = pixelCanvas.height = 1;
    const pixelContext = pixelCanvas.getContext('2d'); pixelContext.fillStyle = '#ff0000'; pixelContext.fillRect(0, 0, 1, 1);
    const imageBytes = await new Promise(resolve => pixelCanvas.toBlob(resolve, 'image/png'));
    archiveLoader.adapters.resourceLocation = () => new Map([
      ['models/square.model', '<model><plane material="packed" width="2" height="2"><normal z="1"/></plane></model>'],
      ['materials/packed.material', 'material packed { technique { pass {\nlighting off\ntexture_unit { texture red.png }\n} } }'],
      ['images/red.png', imageBytes]
    ]);
    const archiveScene = await archiveLoader.parseAsync('<scene><resourceLocations><resourceLocation name="level.zip" type="Zip" recursive="true"/></resourceLocations><nodes><modelInstance name="packed" modelName="square.model"/></nodes></scene>', '/archive.scene');
    const archiveCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 10); archiveCamera.position.z = 5;
    renderer.render(archiveScene, archiveCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const archivePixel = Array.from(sample);
    const nestedLoader = new OgreMaxLoader();
    nestedLoader.materials.set('nestedRed', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    nestedLoader.adapters.resourceLocation = () => new Map([
      ['outer.model', '<model><node name="nested" modelName="inner.model"><position x="0.5"/></node></model>'],
      ['inner.model', '<model><position x="100"/><node name="leaf"><plane material="nestedRed" width="0.4" height="0.4"><normal z="1"/></plane><animations><animation name="slide" length="1" enable="false"><keyframe time="0"/><keyframe time="1"><translation x="1"/></keyframe></animation></animations></node></model>']
    ]);
    const nestedModels = await nestedLoader.parseAsync('<scene><resourceLocations><resourceLocation name="models.zip" type="Zip"/></resourceLocations><nodes><modelInstance name="A" modelName="outer.model"><position x="-1"/></modelInstance><modelInstance name="B" modelName="outer.model"><position x="1"/></modelInstance></nodes></scene>', '/nested.scene');
    const nestedModelPixels = [];
    for (const advance of [false, true]) {
      if (advance) {
        const mixer = new THREE.AnimationMixer(nestedModels);
        mixer.clipAction(nestedModels.animations[0]).play();
        mixer.update(0.5);
        nestedModels.userData.updateOgre(0);
      }
      renderer.render(nestedModels, archiveCamera);
      const values = [];
      for (const x of [262, 320, 494]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        values.push(Array.from(sample));
      }
      nestedModelPixels.push(values);
    }
    const batchLoader = new OgreMaxLoader();
    batchLoader.materials.set('redBatch', new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide }));
    batchLoader.materials.set('blueBatch', new THREE.MeshBasicMaterial({ color: 0x0000ff, side: THREE.DoubleSide }));
    batchLoader.adapters.resourceLocation = () => new Map([
      ['triangle.mesh.xml', '<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.4" y="-0.4" z="0"/></vertex><vertex><position x="0.4" y="-0.4" z="0"/></vertex><vertex><position x="0" y="0.4" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>'],
      ['thin.mesh.xml', '<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.2" y="-0.2" z="0"/></vertex><vertex><position x="0.2" y="-0.2" z="0"/></vertex><vertex><position x="0" y="0.2" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>']
    ]);
    batchLoader.materials.set('queueRed', new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    batchLoader.materials.set('queueBlue', new THREE.MeshBasicMaterial({ color: 0x0000ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    const defaultCellDraws = [], defaultCellPixels = [];
    const cellCamera = new THREE.OrthographicCamera(-850, 850, 637.5, -637.5, 0.1, 1000);
    cellCamera.position.set(750, 0, 500);
    for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
      const cellScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><${container}><${tag} name="defaultCells"><entities><entity meshFile="triangle.mesh"><position x="100"/><scale x="100" y="100"/><subentities><subentity materialName="redBatch"/></subentities></entity><entity meshFile="triangle.mesh"><position x="1500"/><scale x="100" y="100"/><subentities><subentity materialName="redBatch"/></subentities></entity></entities></${tag}></${container}></scene>`, '/default-cells.scene');
      cellScene.background = new THREE.Color(0);
      renderer.render(cellScene, cellCamera);
      defaultCellDraws.push(renderer.info.render.calls);
      for (const x of [75, 602]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        defaultCellPixels.push(Array.from(sample));
      }
    }
    const explicitQueuePixels = [];
    for (const [redQueue, blueQueue] of [['background', 'main'], ['main', 'background']]) {
      const queueScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><staticGeometries><staticGeometry name="red" renderQueue="${redQueue}"><entities><entity meshFile="triangle.mesh"><subentities><subentity index="0" materialName="queueRed"/></subentities></entity></entities></staticGeometry><staticGeometry name="blue" renderQueue="${blueQueue}"><entities><entity meshFile="triangle.mesh"><subentities><subentity index="0" materialName="queueBlue"/></subentities></entity></entities></staticGeometry></staticGeometries></scene>`, '/queue.scene');
      queueScene.background = new THREE.Color(0);
      renderer.render(queueScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      explicitQueuePixels.push(Array.from(sample));
    }
    const subentityQueuePixels = [];
    for (const [redQueue, blueQueue] of [['background', 'main'], ['main', 'background']]) {
      const queueScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="triangle.mesh"><subentities><subentity materialName="queueRed" renderQueue="${redQueue}" renderQueuePriority="1"/></subentities></entity><entity meshFile="triangle.mesh"><subentities><subentity materialName="queueBlue" renderQueue="${blueQueue}" renderQueuePriority="2"/></subentities></entity></node></nodes></scene>`, '/subentity-queue.scene');
      queueScene.background = new THREE.Color(0);
      renderer.render(queueScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      subentityQueuePixels.push(Array.from(sample));
    }
    const defaultQueuePixels = [];
    for (const redQueue of ['', ' renderQueue="main"']) {
      const queueScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="triangle.mesh"${redQueue}><subentities><subentity materialName="queueRed"/></subentities></entity><entity meshFile="triangle.mesh" renderQueue="background"><subentities><subentity materialName="queueBlue"/></subentities></entity></node></nodes></scene>`, '/default-queue.scene');
      queueScene.background = new THREE.Color(0);
      renderer.render(queueScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      defaultQueuePixels.push(Array.from(sample));
    }
    const explicitBatchDistancePixels = [];
    const sharedRegionPixels = [], sharedRegionDrawCalls = [];
    const regionFrustumPixels = [], regionFrustumDrawCalls = [];
    const explicitDistanceCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 10);
    for (const [container, tag] of [['staticGeometries', 'staticGeometry'], ['instancedGeometries', 'instancedGeometry']]) {
      const distanceScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><${container}><${tag} name="nearby" renderingDistance="2"><dimensions x="2" y="2" z="2"/><entities><entity meshFile="triangle.mesh"><subentities><subentity materialName="redBatch"/></subentities></entity></entities></${tag}></${container}></scene>`, '/batch-distance.scene');
      distanceScene.background = new THREE.Color(0);
      for (const z of [1, 5]) {
        explicitDistanceCamera.position.z = z;
        renderAtDistance(distanceScene, renderer, explicitDistanceCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        explicitBatchDistancePixels.push(Array.from(sample));
      }
      const sharedRegionScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><${container}><${tag} name="shared" renderingDistance="2"><origin x="-1" y="-1"/><dimensions x="2" y="2" z="2"/><entities><entity meshFile="triangle.mesh"><subentities><subentity materialName="redBatch"/></subentities></entity><entity meshFile="triangle.mesh"><position x="0.5"/><subentities><subentity materialName="redBatch"/></subentities></entity></entities></${tag}></${container}></scene>`, '/shared-region.scene');
      sharedRegionScene.background = new THREE.Color(0);
      for (const z of [4, 5]) {
        explicitDistanceCamera.position.z = z;
        renderAtDistance(sharedRegionScene, renderer, explicitDistanceCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        sharedRegionPixels.push(Array.from(sample));
        sharedRegionDrawCalls.push(renderer.info.render.calls);
      }
      const frustumScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><${container}><${tag} name="frustum"><origin x="-1" y="-1" z="-1"/><dimensions x="10" y="10" z="10"/><entities><entity meshFile="triangle.mesh"><subentities><subentity materialName="redBatch"/></subentities></entity><entity meshFile="triangle.mesh"><position x="4"/><subentities><subentity materialName="redBatch"/></subentities></entity></entities></${tag}></${container}></scene>`, '/region-frustum.scene');
      frustumScene.background = new THREE.Color(0);
      const regionCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 200);
      for (const x of [0, 100]) {
        regionCamera.position.set(x, 0, 5); regionCamera.lookAt(x, 0, 0);
        renderer.render(frustumScene, regionCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        regionFrustumPixels.push(Array.from(sample));
        regionFrustumDrawCalls.push(renderer.info.render.calls);
      }
    }
    const mixedBucketScene = await batchLoader.parseAsync('<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><instancedGeometries><instancedGeometry name="mixed" batchCount="1"><origin x="-2" y="-1" z="-1"/><dimensions x="4" y="4" z="4"/><entities><entity name="wide" meshFile="triangle.mesh"><position x="-0.7"/><subentities><subentity materialName="redBatch"/></subentities></entity><entity name="thin" meshFile="thin.mesh"><position x="0.7"/><subentities><subentity materialName="redBatch"/></subentities></entity></entities></instancedGeometry></instancedGeometries></scene>', '/mixed-batch.scene');
    mixedBucketScene.background = new THREE.Color(0);
    const mixedBucketPixels = [], mixedBucketDraws = [];
    for (let frame = 0; frame < 2; frame++) {
      renderer.render(mixedBucketScene, archiveCamera);
      mixedBucketDraws.push(renderer.info.render.calls);
      const pixels = [];
      for (const x of [239, 401, 517]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(Array.from(sample));
      }
      mixedBucketPixels.push(pixels);
      mixedBucketScene.getObjectByName('thin').position.x = 1.7;
    }
    const batchScene = await batchLoader.parseAsync('<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><nodes><node name="alsoFixed"><position x="-1.8"/><entity name="secondFixedTriangle" meshFile="triangle.mesh" material="redBatch" static="foliage"/></node><node name="fixed"><position x="-1"/><entity name="fixedTriangle" meshFile="triangle.mesh" material="redBatch" static="foliage"/></node><node name="movingBatch"><position x="1"/><entity name="movingTriangle" meshFile="triangle.mesh" material="blueBatch" instanced="actors"/></node><node name="alsoInstanced"><position x="1.8"/><entity name="secondMovingTriangle" meshFile="triangle.mesh" material="blueBatch" instanced="actors"/></node></nodes></scene>', '/batch.scene');
    const nestedBatch = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><nodes><node name="nestedBatchOuter"><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 4}"/><scale x="2" y="1" z="1"/><node name="nestedBatchInner"><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 4}"/><scale x="1" y="3" z="1"/><node name="nestedStatic"><position x="2" z="1"/><entity meshFile="triangle.mesh" material="redBatch" static="nestedWalls"/></node><node><position x="10" z="1"/><entity meshFile="triangle.mesh" material="redBatch" static="nestedWalls"/></node><node name="nestedActor"><position x="2" y="1" z="1"/><entity meshFile="triangle.mesh" material="blueBatch" instanced="nestedActors"/></node><node><position x="10" y="1" z="1"/><entity meshFile="triangle.mesh" material="blueBatch" instanced="nestedActors"/></node></node></node></nodes></scene>`, '/nested-batch.scene');
    nestedBatch.background = new THREE.Color(0);
    const nestedBatchCamera = new THREE.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.1, 100);
    const nestedStaticPosition = ogreWorldPosition(nestedBatch.getObjectByName('nestedStatic'));
    const nestedBatchPixels = [];
    for (let frame = 0; frame < 2; frame++) {
      if (frame) {
        nestedBatch.getObjectByName('nestedBatchOuter').scale.x = 3;
        nestedBatch.getObjectByName('nestedBatchInner').position.x = 1;
        nestedBatch.userData.updateOgre();
      }
      for (const position of [nestedStaticPosition, ogreWorldPosition(nestedBatch.getObjectByName('nestedActor'))]) {
        nestedBatchCamera.position.copy(position).add(new THREE.Vector3(0, 0, 10));
        renderer.render(nestedBatch, nestedBatchCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        nestedBatchPixels.push(Array.from(sample));
      }
    }
    const batchPixels = [];
    renderer.render(batchScene, archiveCamera);
    const batchDrawCalls = renderer.info.render.calls;
    for (const x of [111, 204, 320, 436, 529]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      batchPixels.push(Array.from(sample));
    }
    const dual = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide });
    const overlay = new THREE.MeshBasicMaterial({ color: 0x0000ff, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    overlay.forceSinglePass = true;
    dual.userData.passes = [overlay]; batchLoader.materials.set('dual', dual);
    const wallShift = '<animations><animation name="wallShift" length="2" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><translation x="0"/></keyframe><keyframe time="2"><translation x="2"/></keyframe></animation></animations>';
    const actorShift = '<animations><animation name="actorShift" length="2" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><translation x="0"/></keyframe><keyframe time="2"><translation x="-2"/></keyframe></animation></animations>';
    const dualScene = await batchLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="batch.zip" type="Zip"/></resourceLocations><nodes><node><position x="-1.8"/><entity name="wallOne" meshFile="triangle.mesh" material="dual" static="walls"/></node><node><position x="-1"/><entity name="wallTwo" meshFile="triangle.mesh" material="dual" static="walls"/>${wallShift}</node><node><position x="1"/><entity name="actorOne" meshFile="triangle.mesh" material="dual" instanced="actors"/>${actorShift}</node><node><position x="1.8"/><entity name="actorTwo" meshFile="triangle.mesh" material="dual" instanced="actors"/></node></nodes></scene>`, '/dual.scene');
    const dualDraws = [];
    dualScene.traverseVisible(object => { if (object.isMesh) dualDraws.push({ name: object.name, pass: object.material === overlay, count: object.count, order: object.renderOrder }); });
    const dualPixels = [];
    renderer.render(dualScene, archiveCamera);
    const dualDrawCalls = renderer.info.render.calls;
    for (const x of [111, 204, 320, 436, 529]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      dualPixels.push(Array.from(sample));
    }
    dualScene.userData.updateOgre(1);
    dualScene.updateMatrixWorld(true);
    dualScene.traverse(object => {
      if (!object.isInstancedMesh || object.count !== 2) return;
      const matrix = new THREE.Matrix4(); object.getMatrixAt(0, matrix);
      const sourcePosition = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld);
      if (Math.abs(sourcePosition.x + 1) > 1e-6) throw new Error('Instanced passes did not use source identity initial state');
    });
    renderer.render(dualScene, archiveCamera);
    for (const x of [111, 204, 320, 436, 529]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      dualPixels.push(Array.from(sample));
    }
    batchScene.getObjectByName('fixed').position.x = 0;
    batchScene.getObjectByName('movingBatch').position.x = 0;
    renderer.render(batchScene, archiveCamera);
    for (const x of [111, 204, 320, 436, 529]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      batchPixels.push(Array.from(sample));
    }
    const nodeScene = await featureLoader.parseAsync('<scene><nodes><node name="moving"><plane material="white" width="0.5" height="0.5"><normal z="1"/></plane><animations><animation name="slide" length="2" enable="true" loop="false" interpolationMode="spline"><keyframe time="0"><translation x="-1"/></keyframe><keyframe time="1"/><keyframe time="2"><translation x="1"/></keyframe></animation></animations></node></nodes></scene>');
    const nodePixels = [], nodePositions = [];
    nodeScene.userData.updateOgre(0);
    for (const delta of [0, 0.5, 3]) {
      nodeScene.userData.updateOgre(delta);
      nodePositions.push(nodeScene.getObjectByName('moving').position.x);
      renderer.render(nodeScene, archiveCamera);
      gl.readPixels(255, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      nodePixels.push(sample[0]);
    }
    const morphNormalPixels = [], morphNormalDraws = [];
    const morphPositions = '<position x="-1" y="-1" z="0"/><position x="1" y="-1" z="0"/><position x="0" y="1" z="0"/>';
    const morphNormals = '<normal x="0" y="1" z="0"/>'.repeat(3);
    const morphClip = (name, first, last) => `<animation name="${name}" length="1"><tracks><track target="submesh" type="morph"><keyframes><keyframe time="0">${morphPositions}${first}</keyframe><keyframe time="1">${morphPositions}${last}</keyframe></keyframes></track></tracks></animation>`;
    const morphSubmesh = '<submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-1" y="-1" z="0"/></vertex><vertex><position x="1" y="-1" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh>';
    for (const [first, last] of [[morphNormals, ''], ['', morphNormals], [morphNormals, morphNormals]]) {
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh}</submeshes><animations>${morphClip('normalPolicy', first, last)}</animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial();
      const morphScene = new THREE.Scene(); morphScene.add(object);
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations[0]); action.play(); action.paused = true;
      const camera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const time of [0, 0.5, 1]) {
        action.time = time; mixer.update(0); renderer.render(morphScene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); morphNormalPixels.push(Array.from(sample));
        morphNormalDraws.push(renderer.info.render.calls);
      }
    }
    for (const reverse of [false, true]) {
      const clips = [morphClip('aPositions', '', ''), morphClip('zNormals', morphNormals, morphNormals)]; if (reverse) clips.reverse();
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh}</submeshes><animations>${clips.join('')}</animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial();
      const morphScene = new THREE.Scene(); morphScene.add(object);
      const camera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object);
      for (const name of ['aPositions', 'zNormals', 'aPositions']) {
        mixer.stopAllAction(); const action = mixer.clipAction(object.animations.find(clip => clip.name === name)); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
        renderer.render(morphScene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); morphNormalPixels.push(Array.from(sample));
        morphNormalDraws.push(renderer.info.render.calls);
      }
    }
    for (const reverse of [false, true]) {
      const clips = [morphClip('zPositions', '', ''), morphClip('aNormals', morphNormals, morphNormals)]; if (reverse) clips.reverse();
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh}</submeshes><animations>${clips.join('')}</animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial();
      const morphScene = new THREE.Scene(); morphScene.add(object);
      const camera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object);
      for (const name of ['aNormals', 'zPositions', 'aNormals']) {
        mixer.stopAllAction(); const action = mixer.clipAction(object.animations.find(clip => clip.name === name)); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
        renderer.render(morphScene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); morphNormalPixels.push(Array.from(sample));
        morphNormalDraws.push(renderer.info.render.calls);
      }
    }
    const mixedVertexPixels = [], mixedVertexDraws = [];
    const mixedPositions = '<position x="-0.4" y="-0.4" z="0"/><position x="0.4" y="-0.4" z="0"/><position x="0" y="0.4" z="0"/>';
    const mixedFinal = mixedPositions.replaceAll('y="-0.4"', 'y="1.6"').replace('y="0.4"', 'y="2.4"');
    const mixedSubmesh = morphSubmesh.replaceAll('x="-1"', 'x="-0.4"').replaceAll('x="1"', 'x="0.4"').replaceAll('y="-1"', 'y="-0.4"').replaceAll('y="1"', 'y="0.4"');
    const mixedPose = '<poses><pose target="submesh" index="0">' + [0, 1, 2].map(index => `<poseoffset index="${index}" x="0" y="2" z="0"/>`).join('') + '</pose></poses>';
    const mixedPoseTrack = '<track target="submesh" index="0" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="0"/></keyframe></keyframes></track>';
    const mixedMorphTrack = `<track target="submesh" index="1" type="morph"><keyframes><keyframe time="0">${mixedPositions}</keyframe><keyframe time="1">${mixedFinal}</keyframe></keyframes></track>`;
    for (const reverse of [false, true]) for (const rebased of [false, true]) for (const explicitZero of [false, true]) for (const externalBase of [false, true, 'empty']) {
      const poseTrack = explicitZero ? mixedPoseTrack.replace('<keyframe time="0"/>', '<keyframe time="0"><poseref poseindex="0" influence="0"/></keyframe>') : mixedPoseTrack;
      const tracks = reverse ? mixedMorphTrack + poseTrack : poseTrack + mixedMorphTrack;
      const current = `<animation name="mixed" length="1">${rebased ? `<baseinfo ${externalBase ? 'baseanimationname="reference"' : ''} basekeyframetime="0.5"/>` : ''}<tracks>${tracks}</tracks></animation>`;
      const referenceTrack = externalBase === 'empty' ? mixedPoseTrack.replace('<poseref poseindex="0"/>', '') : mixedPoseTrack;
      const reference = externalBase ? `<animation name="reference" length="1"><tracks>${referenceTrack}</tracks></animation>` : '';
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${mixedSubmesh.repeat(2)}</submeshes>${mixedPose}<animations>${reverse ? reference + current : current + reference}</animations></mesh>`);
      object.children[0].material = new THREE.MeshBasicMaterial({ color: 'red' }); object.children[0].position.x = -1;
      object.children[1].material = new THREE.MeshBasicMaterial({ color: 'green' }); object.children[1].position.x = 1;
      const mixedScene = new THREE.Scene(); mixedScene.add(object);
      const camera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations.find(clip => clip.name === 'mixed')); action.play(); action.paused = true;
      for (const time of [0.5, 0, 0.5]) {
        action.time = time; mixer.update(0); renderer.render(mixedScene, camera);
        const activeBase = rebased && externalBase !== 'empty';
        const poseY = activeBase ? (explicitZero ? 240 : 280) : 320, otherPoseY = activeBase && explicitZero ? 160 : 240;
        for (const [x, y] of [[240, poseY], [240, otherPoseY], [400, 320], [400, 240]]) {
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); mixedVertexPixels.push(Array.from(sample));
        }
        mixedVertexDraws.push(renderer.info.render.calls);
      }
    }
    const zeroVertexPixels = [], zeroVertexDraws = [];
    const zeroTrack = type => `<track target="submesh" type="${type}"><keyframes/></track>`;
    for (const type of ['pose', 'morph']) for (const length of [0, 1]) for (const orthographic of [false, true]) {
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh}</submeshes>${mixedPose}<animations><animation name="noop" length="${length}"><tracks>${zeroTrack(type)}</tracks></animation></animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial();
      const zeroScene = new THREE.Scene(); zeroScene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object); mixer.clipAction(object.animations[0]).play();
      for (const delta of [0, 0.5, 2]) {
        mixer.update(delta); renderer.render(zeroScene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); zeroVertexPixels.push(Array.from(sample)); zeroVertexDraws.push(renderer.info.render.calls);
      }
    }
    for (const reverse of [false, true]) for (const finalEmpty of [false, true]) {
      const activeName = finalEmpty ? 'aActive' : 'zActive', emptyName = finalEmpty ? 'zEmpty' : 'aEmpty';
      const clips = [morphClip(activeName, morphNormals, morphNormals), `<animation name="${emptyName}" length="1"><tracks>${zeroTrack('morph')}</tracks></animation>`]; if (reverse) clips.reverse();
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh}</submeshes><animations>${clips.join('')}</animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial(); const zeroScene = new THREE.Scene(); zeroScene.add(object);
      const camera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3; const mixer = new THREE.AnimationMixer(object);
      for (const name of [emptyName, activeName, emptyName]) {
        mixer.stopAllAction(); const action = mixer.clipAction(object.animations.find(clip => clip.name === name)); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
        renderer.render(zeroScene, camera); gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); zeroVertexPixels.push(Array.from(sample)); zeroVertexDraws.push(renderer.info.render.calls);
      }
    }
    const poseNormalPixels = [], poseNormalDraws = [];
    const poseNormalOffsets = (normalFields, z = 0) => [0, 1, 2].map(index => `<poseoffset index="${index}" x="0" y="0" z="${z}"${normalFields}/>`).join('');
    const fullNormalPose = `<pose target="submesh" index="0">${poseNormalOffsets(' nx="0" ny="1" nz="0"')}</pose>`;
    for (const reverse of [false, true]) for (const orthographic of [false, true]) for (const mode of ['normal', 'position', 'empty', 'discarded']) {
      const other = `<pose target="submesh" index="1">${mode === 'normal' ? poseNormalOffsets(' nx="0" ny="1" nz="0"') : mode === 'position' ? poseNormalOffsets('', 1) : mode === 'empty' ? '' : poseNormalOffsets(' nx="0" ny="0" nz="0"')}</pose>`;
      const tracks = `<track target="submesh" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="${reverse ? 1 : 0}"/></keyframe></keyframes></track>`;
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh.repeat(2)}</submeshes><poses>${reverse ? other + fullNormalPose : fullNormalPose + other}</poses><animations><animation name="normalPose" length="1"><tracks>${tracks}</tracks></animation></animations></mesh>`);
      object.children[0].material = new THREE.MeshNormalMaterial(); object.children[1].visible = false;
      const poseScene = new THREE.Scene(); poseScene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations[0]); action.play(); action.paused = true;
      for (const time of [0, 0.5, 1]) {
        action.time = time; mixer.update(0); renderer.render(poseScene, camera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); poseNormalPixels.push(Array.from(sample)); poseNormalDraws.push(renderer.info.render.calls);
      }
    }
    for (const reverse of [false, true]) for (const orthographic of [false, true]) {
      const other = `<pose target="submesh" index="1">${poseNormalOffsets('', 1)}</pose>`;
      const tracks = `<track target="submesh" type="pose"><keyframes><keyframe time="0"/><keyframe time="1"><poseref poseindex="${reverse ? 1 : 0}"/></keyframe></keyframes></track>` + morphClip('unused', morphNormals, morphNormals).match(/<track\s[\s\S]*<\/track>/)[0].replace('target="submesh"', 'target="submesh" index="1"');
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${morphSubmesh.repeat(2)}</submeshes><poses>${reverse ? other + fullNormalPose : fullNormalPose + other}</poses><animations><animation name="mixedNormals" length="1"><tracks>${tracks}</tracks></animation></animations></mesh>`);
      for (const child of object.children) child.material = new THREE.MeshNormalMaterial(); object.children[0].position.x = -1.5; object.children[1].position.x = 1.5;
      const poseScene = new THREE.Scene(); poseScene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations[0]);
      for (const playing of [true, false, true]) {
        mixer.stopAllAction(); if (playing) { action.play(); action.paused = true; action.time = 0.5; } mixer.update(0); renderer.render(poseScene, camera);
        for (const x of [200, 440]) { gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); poseNormalPixels.push(Array.from(sample)); }
        poseNormalDraws.push(renderer.info.render.calls);
      }
    }
    const baseTimePixels = [], baseTimeDraws = [];
    const explicitPoseTrack = mixedPoseTrack.replace('<keyframe time="0"/>', '<keyframe time="0"><poseref poseindex="0" influence="0"/></keyframe>');
    for (const external of [false, true]) for (const orthographic of [false, true]) for (const [baseTime, sampleY] of [[-1, 320], [0, 320], [0.5, 240], [1, 160], [1.5, 240], [2, 320], [2.25, 280], [16777216.25, 320]]) {
      const current = `<animation name="current" length="1"><baseinfo ${external ? 'baseanimationname="reference"' : ''} basekeyframetime="${baseTime}"/><tracks>${explicitPoseTrack}</tracks></animation>`;
      const reference = external ? `<animation name="reference" length="1"><tracks>${explicitPoseTrack}</tracks></animation>` : '';
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${mixedSubmesh}</submeshes>${mixedPose}<animations>${reference}${current}</animations></mesh>`);
      object.children[0].material = new THREE.MeshBasicMaterial({ color: 'red' });
      const baseScene = new THREE.Scene(); baseScene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations.find(clip => clip.name === 'current')); action.play(); action.paused = true; action.time = 0.5; mixer.update(0);
      renderer.render(baseScene, camera);
      for (const y of [sampleY, sampleY === 240 ? 320 : 240]) { gl.readPixels(320, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); baseTimePixels.push(Array.from(sample)); }
      baseTimeDraws.push(renderer.info.render.calls);
    }
    const repeatedPosePixels = [], repeatedPoseDraws = [];
    const repeatedPoseGeometry = mixedSubmesh.replaceAll('0.4', '0.1');
    const repeatedPoseOffsets = mixedPose.replaceAll('y="2"', 'y="1"');
    const repeatedTrack = rows => `<track target="submesh" type="pose"><keyframes>${rows.map((weights, time) => `<keyframe time="${time}">${weights.map(weight => `<poseref poseindex="0" influence="${weight}"/>`).join('')}</keyframe>`).join('')}</keyframes></track>`;
    for (const reverse of [false, true]) for (const orthographic of [false, true]) for (const base of ['none', 'self', 'external']) {
      const reference = `<animation name="reference" length="1"><tracks>${repeatedTrack([[0.25, 0.5], [1]])}</tracks></animation>`;
      const current = `<animation name="current" length="1">${base === 'none' ? '' : `<baseinfo ${base === 'external' ? 'baseanimationname="reference"' : ''} basekeyframetime="0.5"/>`}<tracks>${repeatedTrack(base === 'none' ? [[0.25, 0.5], [1]] : [[0, 1], [2]])}</tracks></animation>`;
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${repeatedPoseGeometry}</submeshes>${repeatedPoseOffsets}<animations>${reverse ? reference + current : current + reference}</animations></mesh>`);
      object.children[0].material = new THREE.MeshBasicMaterial({ color: 'red' });
      const scene = new THREE.Scene(); scene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations.find(clip => clip.name === 'current')); action.play(); action.paused = true;
      // Hand-derived OGRE first-match intervals, exact endpoints and cursor recovery.
      const expected = base === 'none' ? [[0, 0.75], [0.5, 1.375], [0.75, 1.6875], [1, 1], [0.5, 1.375]] : base === 'self' ? [[0, -1], [0.5, 0.5], [0.75, 1.25], [1, 1], [0.5, 0.5]] : [[0, -0.25], [0.5, 1.25], [0.75, 2], [1, 1.375], [0.5, 1.25]];
      for (const [time, influence] of expected) {
        action.time = time; mixer.update(0); renderer.render(scene, camera);
        for (const y of [240 + 80 * influence, 40]) { gl.readPixels(320, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); repeatedPosePixels.push(Array.from(sample)); }
        repeatedPoseDraws.push(renderer.info.render.calls);
      }
    }
    for (const type of ['pose', 'morph']) for (const orthographic of [false, true]) for (const reverse of [false, true]) for (const rebased of [false, true]) {
      const rows = [[1, 1], [-1, -1], [0.5, 0.5], [0, 0], [0.5, 1.5], [2, 2]];
      if (reverse) rows.reverse();
      const positions = Array.from(new DOMParser().parseFromString(repeatedPoseGeometry, 'application/xml').getElementsByTagName('position'), position => ['x', 'y', 'z'].map(axis => Number(position.getAttribute(axis))));
      const keys = rows.map(([time, value]) => `<keyframe time="${time}">${type === 'pose' ? `<poseref poseindex="0" influence="${value}"/>` : positions.map(([x, y, z]) => `<position x="${x}" y="${y + value}" z="${z}"/>`).join('')}</keyframe>`).join('');
      const loader = new OgreMaxLoader(); loader.strict = true;
      const object = await loader.parseAsync(`<mesh><submeshes>${repeatedPoseGeometry}</submeshes>${type === 'pose' ? repeatedPoseOffsets : ''}<animations><animation name="ordered" length="1">${rebased ? '<baseinfo basekeyframetime="0.5"/>' : ''}<tracks><track target="submesh" type="${type}"><keyframes>${keys}</keyframes></track></tracks></animation></animations></mesh>`);
      object.children[0].material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const scene = new THREE.Scene(); scene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations[0]).play(); action.paused = true;
      const offset = type === 'pose' && rebased ? (reverse ? 1.5 : 0.5) : 0;
      for (const [time, value] of [[-0.5, -0.5], [0, 0], [0.5, reverse ? 1.5 : 0.5], [0.75, reverse ? 0.75 : 1.25], [1, 1], [0.5, reverse ? 1.5 : 0.5]]) {
        action.time = time; mixer.update(0); renderer.render(scene, camera);
        for (const row of [240 + 80 * (value - offset), 40]) { gl.readPixels(320, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); repeatedPosePixels.push(Array.from(sample)); }
        repeatedPoseDraws.push(renderer.info.render.calls);
      }
    }
    const baseDefaultPixels = [], baseDefaultDraws = [];
    for (const reverse of [false, true]) for (const orthographic of [false, true]) for (const info of ['<baseinfo/>', '<baseinfo baseanimationname=""/>', '<baseinfo basekeyframetime="0"/>', '<baseinfo baseanimationname="" basekeyframetime="-0"/>', '<baseinfo baseanimationname="reference"/>', '<baseinfo baseanimationname="reference" basekeyframetime="0"/>']) {
      const current = `<animation name="current" length="1">${info}<tracks>${repeatedTrack([[0.5], [1.5]])}</tracks></animation>`;
      const reference = `<animation name="reference" length="1"><tracks>${repeatedTrack([[0.25], [0.75]])}</tracks></animation>`;
      const object = await featureLoader.parseAsync(`<mesh><submeshes>${repeatedPoseGeometry}</submeshes>${mixedPose}<animations>${reverse ? reference + current : current + reference}</animations></mesh>`);
      object.children[0].material = new THREE.MeshBasicMaterial({ color: 'red' });
      const scene = new THREE.Scene(); scene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object), action = mixer.clipAction(object.animations.find(c => c.name === 'current')); action.play(); action.paused = true;
      for (const time of [0, 0.5, 1, 0.5]) {
        action.time = time; mixer.update(0); renderer.render(scene, camera);
        const influence = time + (info.includes('"reference"') ? 0.25 : 0);
        for (const y of [240 + 160 * influence, 40]) { gl.readPixels(320, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); baseDefaultPixels.push(Array.from(sample)); }
        baseDefaultDraws.push(renderer.info.render.calls);
      }
    }
    const lodPixels = [];
    for (const strategy of ['screen_ratio_pixel_count', 'pixel_count', 'PixelCount']) {
      const threshold = strategy === 'screen_ratio_pixel_count' ? 0.1 : 30720;
      const pixelLod = await featureLoader.parseAsync(`<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-1" y="-1" z="0"/></vertex><vertex><position x="1" y="-1" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><levelofdetail strategy="${strategy}"><lodgenerated value="${threshold}"/></levelofdetail></mesh>`);
      pixelLod.levels[0].object.children[0].material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      pixelLod.levels[1].object.children[0].material = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
      const lodScene = new THREE.Scene(); lodScene.add(pixelLod);
      const lodCamera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100);
      lodCamera.userData.ogreViewport = { width: 640, height: 480 };
      for (const z of [2, 10]) {
        lodCamera.position.z = z;
        renderer.render(lodScene, lodCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        lodPixels.push(Array.from(sample));
      }
    }
    const meshDistancePixels = [], meshDistanceDraws = [];
    for (const strategy of ['Distance', 'distance_box', 'distance_sphere', 'default', undefined]) {
      const strategyAttribute = strategy === undefined ? '' : `strategy="${strategy}"`;
      const distanceLod = await featureLoader.parseAsync(`<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-1" y="-1" z="0"/></vertex><vertex><position x="1" y="-1" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex></vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><levelofdetail ${strategyAttribute}><lodgenerated value="2"/></levelofdetail></mesh>`);
      distanceLod.levels[0].object.children[0].material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      distanceLod.levels[1].object.children[0].material = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
      const distanceScene = new THREE.Scene(); distanceScene.add(distanceLod);
      const alternate = new THREE.PerspectiveCamera(); alternate.position.z = 10; alternate.updateMatrixWorld();
      for (const camera of [new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100), new THREE.OrthographicCamera(-8 / 3, 8 / 3, 2, -2, 0.1, 100)]) {
        camera.position.z = 2;
        for (const [bias, useAlternate] of [[1, false], [0.4, false], [1, false], [1, true], [1, false]]) {
          camera.userData.ogreLodBias = bias; camera.userData.ogreLodCamera = useAlternate ? alternate : undefined;
          renderer.render(distanceScene, camera);
          gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); meshDistancePixels.push(Array.from(sample));
          meshDistanceDraws.push(renderer.info.render.calls);
        }
      }
    }
    const infiniteScene = await featureLoader.parseAsync('<scene><camera name="infinite"><clipping near="1" far="0"/></camera><nodes><node><position z="-100000"/><plane material="white" width="100000" height="100000"><normal z="1"/></plane></node></nodes></scene>');
    const infiniteCamera = infiniteScene.getObjectByName('infinite');
    const infinitePixels = [];
    for (const far of [Infinity, 1000, Infinity]) {
      infiniteCamera.far = far; infiniteCamera.updateProjectionMatrix();
      renderer.render(infiniteScene, infiniteCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      infinitePixels.push(Array.from(sample));
    }
    const shadowPixels = [];
    featureLoader.materials.set('shadowCaster', new THREE.MeshPhongMaterial({ side: THREE.DoubleSide }));
    for (const [technique, selfShadow, cast, count = 2, tint = 0, fade = 0.9] of [['textureadditive', true, false], ['none', true, false], ['textureadditive', false, true], ['textureadditive', true, true], ['textureadditive', false, false], ['textureadditive', true, false, 0], ['texturemodulative', true, false], ['texturemodulative', true, false, 2, 1], ['texturemodulative', true, false, 2, 0.5], ['texturemodulative', true, false, 2, 0, 0.01]]) {
      const shadowScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="${technique}" selfShadow="${selfShadow}"><colourShadow r="${tint}" g="${tint}" b="${tint}"/><shadowTextures size="1024" count="${count}" fadeStart="${fade * 7 / 9}" fadeEnd="${fade}"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane width="4" height="4" castShadows="${cast}"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      shadowScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(shadowScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      shadowPixels.push(sample[0]);
    }
    const integratedShadowPixels = [];
    for (const [technique, tint, receiver] of [
      ['textureadditiveintegrated', 0, 'shadowCaster'],
      ['texturemodulativeintegrated', 0, 'shadowCaster'],
      ['texturemodulativeintegrated', 1, 'shadowCaster'],
      ['texturemodulativeintegrated', 0, 'white']
    ]) {
      const integratedScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="${technique}"><colourShadow r="${tint}" g="${tint}" b="${tint}"/><shadowTextures size="1024"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane material="${receiver}" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      integratedScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(integratedScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      integratedShadowPixels.push(sample[0]);
    }
    // This is the output shape of a GPU-program adapter: the application's
    // ShaderMaterial consumes the native Three.js shadow maps explicitly.
    const adaptedShadowMaterial = new THREE.ShaderMaterial({
      name: 'adaptedShadowReceiver',
      side: THREE.DoubleSide,
      lights: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights]),
      vertexShader: `
        #include <common>
        #include <shadowmap_pars_vertex>
        void main() {
          #include <beginnormal_vertex>
          #include <defaultnormal_vertex>
          #include <begin_vertex>
          #include <worldpos_vertex>
          #include <shadowmap_vertex>
          gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
        }`,
      fragmentShader: `
        #include <common>
        #include <packing>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        void main() { gl_FragColor = vec4(vec3(getShadowMask()), 1.0); }
      `
    });
    featureLoader.materials.set('adaptedShadowReceiver', adaptedShadowMaterial);
    const adaptedIntegratedScene = await featureLoader.parseAsync('<scene><environment><shadows technique="texturemodulativeintegrated"><shadowTextures size="1024"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane material="adaptedShadowReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>');
    adaptedIntegratedScene.userData.configureOgreShadows(renderer, archiveCamera);
    renderer.render(adaptedIntegratedScene, archiveCamera);
    const adaptedIntegratedPixels = [];
    for (const x of [320, 430]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      adaptedIntegratedPixels.push(sample[0]);
    }
    const displacedCasterDepth = new THREE.MeshDepthMaterial();
    displacedCasterDepth.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += 1000.0;');
    };
    featureLoader.materials.set('displacedCasterDepth', displacedCasterDepth);
    const customCasterPixels = [];
    for (const custom of ['', ' shadowCasterMaterial="displacedCasterDepth"']) {
      const shadowScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowTextures size="1024"${custom}/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      shadowScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(shadowScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      customCasterPixels.push(sample[0]);
    }
    if (customCasterPixels[0] > 20 || customCasterPixels[1] < 150) throw new Error(`Adapted caster depth material must change the rendered shadow: ${customCasterPixels}`);
    featureLoader.materials.set('customReceiver', new THREE.ShadowMaterial({ opacity: 1 }));
    featureLoader.materials.set('clearReceiver', new THREE.ShadowMaterial({ opacity: 0 }));
    for (const custom of ['', ' shadowReceiverMaterial="customReceiver"', ' shadowReceiverMaterial="clearReceiver"']) {
      const receiverScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowTextures size="1024"${custom}/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane material="white" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      receiverScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(receiverScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      shadowPixels.push(sample[0]);
      gl.readPixels(205, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      shadowPixels.push(sample[0]);
    }
    featureLoader.materials.set('grayReceiver', new THREE.ShadowMaterial({ opacity: 0.5 }));
    // Keep the shadows at x=0 and x=1.5 while separating caster and receiver
    // depths enough to resolve both shadows in the long directional R16F map.
    const grayReceiverCasters = '<nodes><node><position x="3" z="6"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node><node><position x="4.5" z="6"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes>';
    for (const mode of ['morph', 'skin', 'instance']) {
      const receiverScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowTextures size="1024" shadowReceiverMaterial="grayReceiver"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light>${grayReceiverCasters}</scene>`);
      const geometry = new THREE.PlaneGeometry(0.4, 0.4);
      const baseMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      let surface, setPose;
      if (mode === 'morph') {
        geometry.morphTargetsRelative = true;
        geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(Array(geometry.attributes.position.count).fill([1.5, 0, 0]).flat(), 3)];
        surface = new THREE.Mesh(geometry, baseMaterial);
        setPose = value => { surface.morphTargetInfluences[0] = value; };
      } else if (mode === 'skin') {
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(geometry.attributes.position.count).fill([0, 0, 0, 0]).flat(), 4));
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(geometry.attributes.position.count).fill([1, 0, 0, 0]).flat(), 4));
        surface = new THREE.SkinnedMesh(geometry, baseMaterial);
        const bone = new THREE.Bone(); surface.add(bone); surface.bind(new THREE.Skeleton([bone]));
        setPose = value => { bone.position.x = value * 1.5; };
      } else {
        surface = new THREE.InstancedMesh(geometry, baseMaterial, 1);
        setPose = value => { surface.setMatrixAt(0, new THREE.Matrix4().makeTranslation(value * 1.5, 0, 0)); surface.instanceMatrix.needsUpdate = true; };
      }
      surface.receiveShadow = true;
      surface.frustumCulled = false;
      receiverScene.add(surface);
      receiverScene.userData.configureOgreShadows(renderer, archiveCamera);
      for (const value of [0, 1]) {
        setPose(value);
        renderer.render(receiverScene, archiveCamera);
        for (const column of [320, 494]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          shadowPixels.push(sample[0]);
        }
      }
    }
    const receiverProgram = new THREE.ShaderMaterial({
      name: 'receiverProgram', transparent: true, lights: true, side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights]),
      vertexShader: adaptedShadowMaterial.vertexShader,
      fragmentShader: adaptedShadowMaterial.fragmentShader.replace(
        'vec4(vec3(getShadowMask()), 1.0)', 'vec4(vec3(0.0), 1.0 - getShadowMask())')
    });
    featureLoader.materials.set('receiverProgram', receiverProgram);
    for (const technique of ['textureadditive', 'texturemodulative']) {
      const adaptedScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="${technique}"><shadowTextures size="1024" shadowReceiverMaterial="receiverProgram"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane material="white" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      adaptedScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(adaptedScene, archiveCamera);
      for (const x of [320, 205]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        shadowPixels.push(sample[0]);
      }
    }
    const groupedScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowTextures size="1024" shadowReceiverMaterial="grayReceiver"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light>${grayReceiverCasters}</scene>`);
    const groupedGeometry = new THREE.BufferGeometry();
    groupedGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -2, -1, 0, 1, -1, 0, 1, 1, 0, -2, 1, 0,
      1, -1, 0, 2, -1, 0, 2, 1, 0, 1, 1, 0
    ], 3));
    groupedGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array(8).fill([0, 0, 1]).flat(), 3));
    groupedGeometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    groupedGeometry.addGroup(0, 6, 0);
    groupedGeometry.addGroup(6, 6, 1);
    const groupedMaterials = [new THREE.MeshBasicMaterial({ color: 0xffffff }), new THREE.MeshBasicMaterial({ color: 0xffffff })];
    const groupedReceiver = new THREE.Mesh(groupedGeometry, groupedMaterials);
    groupedReceiver.receiveShadow = true;
    groupedScene.add(groupedReceiver);
    groupedScene.userData.configureOgreShadows(renderer, archiveCamera);
    const groupedReceiverPixels = [];
    for (const hidden of [false, true]) {
      groupedMaterials[1].visible = !hidden;
      groupedScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(groupedScene, archiveCamera);
      for (const column of [320, 494]) {
        gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        groupedReceiverPixels.push(sample[0]);
      }
    }
    const shadowBlockPixels = [], shadowBlockFar = [];
    for (const blocks of [
      '<shadows technique="none"/><shadows technique="textureadditive"><shadowTextures size="1024"/></shadows>',
      '<shadows technique="textureadditive"><shadowTextures size="1024"/></shadows><shadows technique="none"/>',
      '<shadows technique="textureadditive" farDistance="20"><shadowTextures size="256"/></shadows><shadows technique="textureadditive"><shadowTextures size="1024"/></shadows>',
      '<shadows technique="textureadditive" farDistance="20"><shadowTextures size="1024"/></shadows>'
    ]) {
      const blockScene = await featureLoader.parseAsync(`<scene><environment>${blocks}</environment><light name="sun" type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      blockScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(blockScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      shadowBlockPixels.push(sample[0]);
      shadowBlockFar.push(blockScene.getObjectByName('sun').shadow.camera.right);
    }
    // The bright sample intersects the caster. Keep its lighting independent
    // of self-shadowing while the centre of the receiver remains shadowed.
    const focusedShadowPixels = [];
    for (const setup of ['uniform', 'uniformfocused', 'planeoptimal', 'lispsm', null, '']) {
      const focusedScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup${setup === null ? '': ` type="${setup}"`}/><shadowTextures size="1024"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4" receiveShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      focusedScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(focusedScene, archiveCamera);
      const pixels = [];
      for (const x of [320, 400]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(sample[0]);
      }
      focusedShadowPixels.push(pixels);
    }
    const scaledDirectionalShadowPixels = [];
    for (const setup of ['uniform', 'uniformfocused', 'lispsm', 'planeoptimal']) {
      const imported = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="${setup}"/><shadowTextures size="1024"/></shadows></environment><nodes><node><light name="sun" type="directional" power="2"><normal x="-2" z="-4"/></light></node><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4" receiveShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      const sun = imported.getObjectByName('sun'), pair = [];
      for (const scaled of [false, true]) {
        if (scaled) { sun.parent.scale.set(2, 3, 4); sun.rotation.x = 0.7; }
        imported.userData.configureOgreShadows(renderer, archiveCamera);
        renderer.render(imported, archiveCamera);
        const pixels = [];
        for (const x of [320, 400]) {
          gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          pixels.push(sample[0]);
        }
        pair.push(pixels);
      }
      scaledDirectionalShadowPixels.push(pair);
    }
    const focusedSpotPixels = [];
    for (const setup of ['uniform', 'uniformfocused', 'planeoptimal', 'lispsm', null, '']) {
      const focusedScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup${setup === null ? '': ` type="${setup}"`}/><shadowTextures size="1024"/></shadows></environment><light type="spot" power="4"><position x="2" z="4"/><normal x="-2" z="-4"/><lightRange inner="1" outer="1.4"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4" receiveShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      focusedScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(focusedScene, archiveCamera);
      const pixels = [];
      for (const x of [320, 400]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(sample[0]);
      }
      focusedSpotPixels.push(pixels);
    }
    const scaledSpotShadowPixels = [];
    const scaledSpotShadowClips = [];
    for (const setup of ['uniform', 'uniformfocused', 'lispsm']) for (const range of [100000, 0]) {
      // Include the zero-radius light origin while preserving the receiver's
      // screen footprint and the existing dark/lit sample coordinates.
      const view = range === 0 ? new THREE.PerspectiveCamera(
        2 * Math.atan(Math.tan(Math.PI / 8) * 5 / 25) * 180 / Math.PI, 4 / 3, 0.1, 50) : archiveCamera;
      if (range === 0) view.position.z = 25;
      const imported = await featureLoader.parseAsync(`<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="${setup}"/><shadowTextures size="1024"/></shadows></environment><nodes><node><position x="2" z="4"/><light name="spot" type="spot"><normal x="-2" z="-4"/><lightRange inner="1" outer="1.4"/><lightAttenuation range="${range}"/></light></node><node><plane name="receiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane name="caster" material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      // Isolate shadow-camera parity from the still-separate native cone aim.
      imported.background = new THREE.Color(0xffffff);
      imported.getObjectByName('receiver').material = new THREE.ShadowMaterial({ color: 0x000000 });
      // Keep the caster in the shadow pass, but do not sample its lit front face.
      imported.getObjectByName('caster').material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
      const spot = imported.getObjectByName('spot'), pair = [];
      for (const scaled of [false, true]) {
        if (scaled) { spot.parent.scale.set(2, 3, 4); spot.rotation.x = 0.7; }
        imported.userData.configureOgreShadows(renderer, view);
        renderer.render(imported, view);
        const pixels = [];
        for (const x of [320, 400]) {
          gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          pixels.push(sample[0]);
        }
        pair.push(pixels);
      }
      scaledSpotShadowPixels.push(pair);
      scaledSpotShadowClips.push({ near: spot.shadow.camera.near, far: spot.shadow.camera.far, finite: spot.shadow.camera.projectionMatrix.elements.every(Number.isFinite) });
    }
    const nestedLightShadowPixels = [];
    for (const type of ['point', 'spot']) for (const setup of ['uniform', 'uniformfocused', 'lispsm', 'planeoptimal']) {
      const environment = `<environment><shadows technique="textureadditive" planeX="0" planeY="0" planeZ="1"><shadowCameraSetup type="${setup}"/><shadowTextures size="1024"/></shadows></environment>`;
      const surfaces = '<node><plane name="receiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane name="caster" width="0.4" height="0.4"><normal z="1"/></plane></node>';
      const fields = '<lightAttenuation range="100"/><lightRange inner="1" outer="1.4"/>';
      const nested = await featureLoader.parseAsync(`<scene>${environment}<nodes><node><position x="2" y="-6" z="6"/><rotation axisX="0" axisY="0" axisZ="1" angle="${Math.PI / 2}"/><scale x="2" y="1" z="1"/><node name="inner"><position x="1"/><rotation axisX="0" axisY="1" axisZ="0" angle="${Math.PI / 2}"/><scale x="1" y="3" z="1"/><light name="light" type="${type}"><position x="1" z="4"/><normal x="4" y="2"/>${fields}</light></node></node>${surfaces}</nodes></scene>`);
      const flat = await featureLoader.parseAsync(`<scene>${environment}<light name="light" type="${type}"><position x="2" z="4"/><normal x="-2" z="-4"/>${fields}</light><nodes>${surfaces}</nodes></scene>`);
      for (const imported of [nested, flat]) {
        imported.background = new THREE.Color(0xffffff);
        imported.getObjectByName('receiver').material = new THREE.ShadowMaterial({ color: 0x000000 });
        imported.getObjectByName('caster').material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
      }
      const phases = [];
      for (const moved of [false, true]) {
        if (moved) { nested.getObjectByName('inner').position.x = 2; flat.getObjectByName('light').position.y = 2; }
        const pair = [];
        for (const imported of [nested, flat]) {
          imported.userData.configureOgreShadows(renderer, archiveCamera);
          renderer.render(imported, archiveCamera);
          const pixels = [];
          for (const x of [320, 400]) {
            gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
            pixels.push(sample[0]);
          }
          pair.push(pixels);
        }
        phases.push(pair);
      }
      nestedLightShadowPixels.push({ type, setup, phases });
    }
    const dynamicFocusedXml = '<scene><environment><shadows technique="textureadditive"><shadowCameraSetup type="uniformfocused"/><shadowTextures size="1024"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>';
    const dynamicFocusedScene = await featureLoader.parseAsync(dynamicFocusedXml);
    const movingCaster = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshPhongMaterial({ side: THREE.DoubleSide }), 1);
    movingCaster.castShadow = true;
    movingCaster.frustumCulled = false;
    movingCaster.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0.5, 0, 1));
    movingCaster.computeBoundingBox();
    const staleCasterBox = movingCaster.boundingBox.clone();
    dynamicFocusedScene.add(movingCaster);
    dynamicFocusedScene.userData.configureOgreShadows(renderer, archiveCamera);
    const dynamicFocusedPixels = [];
    for (const x of [0.5, 1.25]) {
      movingCaster.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, 1));
      movingCaster.instanceMatrix.needsUpdate = true;
      renderer.render(dynamicFocusedScene, archiveCamera);
      const pixels = [];
      for (const column of [320, 400]) {
        gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pixels.push(sample[0]);
      }
      dynamicFocusedPixels.push(pixels);
    }
    if (!movingCaster.boundingBox.equals(staleCasterBox)) throw new Error('Dynamic focus mutated the application instance bounds');
    const deformedFocusedPixels = {};
    for (const mode of ['morph', 'skin']) {
      const deformedScene = await featureLoader.parseAsync(dynamicFocusedXml);
      const geometry = new THREE.PlaneGeometry(0.4, 0.4);
      let caster, setPose;
      if (mode === 'morph') {
        geometry.morphTargetsRelative = true;
        geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(Array(geometry.attributes.position.count).fill([0.75, 0, 0]).flat(), 3)];
        caster = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({ side: THREE.DoubleSide }));
        setPose = value => { caster.morphTargetInfluences[0] = value; };
      } else {
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(geometry.attributes.position.count).fill([0, 0, 0, 0]).flat(), 4));
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(geometry.attributes.position.count).fill([1, 0, 0, 0]).flat(), 4));
        caster = new THREE.SkinnedMesh(geometry, new THREE.MeshPhongMaterial({ side: THREE.DoubleSide }));
        const bone = new THREE.Bone(); caster.add(bone); caster.bind(new THREE.Skeleton([bone]));
        setPose = value => { bone.position.x = value * 0.75; };
      }
      caster.position.set(0.5, 0, 1);
      caster.castShadow = true;
      caster.frustumCulled = false;
      deformedScene.add(caster);
      deformedScene.userData.configureOgreShadows(renderer, archiveCamera);
      const frames = [];
      for (const value of [0, 1]) {
        setPose(value);
        renderer.render(deformedScene, archiveCamera);
        const pixels = [];
        for (const column of [320, 400]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          pixels.push(sample[0]);
        }
        frames.push(pixels);
      }
      deformedFocusedPixels[mode] = frames;
    }
    const modulativeMaterialPixels = [];
    for (const Material of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial, THREE.MeshToonMaterial]) {
      featureLoader.materials.set('modulativeReceiver', new Material());
      for (const tint of [0, 1]) {
        const testScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="texturemodulative"><colourShadow r="${tint}" g="${tint}" b="${tint}"/><shadowTextures size="1024"/></shadows></environment><light type="directional" power="2"><position x="2" z="4"/><normal x="-2" z="-4"/></light><nodes><node><plane material="modulativeReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
        testScene.userData.configureOgreShadows(renderer, archiveCamera);
        renderer.render(testScene, archiveCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        modulativeMaterialPixels.push(sample[0]);
      }
    }
    // Keep total illumination constant while varying only the shadow-map budget.
    // Two coincident lights isolate multiplicative mask composition from geometry.
    const multiShadowPixels = [];
    for (const count of [0, 1, 2]) {
      const light = '<light type="directional" power="1"><position x="2" z="4"/><normal x="-2" z="-4"/></light>';
      const multiScene = await featureLoader.parseAsync(`<scene><environment><shadows technique="texturemodulative"><colourShadow r="0.5" g="0.5" b="0.5"/><shadowTextures size="1024" count="${count}"/></shadows></environment>${light}${light}<nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      multiScene.userData.configureOgreShadows(renderer, archiveCamera);
      renderer.render(multiScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      multiShadowPixels.push(sample[0]);
    }
    const decodeSRGB = byte => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const baseRadiance = decodeSRGB(multiShadowPixels[0]);
    if (baseRadiance < 0.1) throw new Error(`Missing unshadowed reference illumination: ${multiShadowPixels}`);
    for (const [index, multiplier] of [[1, 0.5], [2, 0.25]]) {
      if (Math.abs(decodeSRGB(multiShadowPixels[index]) / baseRadiance - multiplier) > 0.015) {
        throw new Error(`Incorrect multi-light modulative composition: ${multiShadowPixels}`);
      }
    }
    const attenuationPixels = [];
    for (const [linear, quadric, range] of [[0, 0, 10], [1, 0, 10], [0, 1, 10], [0, 0, 1]]) {
      const testScene = await featureLoader.parseAsync(`<scene><light type="point" power="1" castShadows="false"><position z="2"/><lightAttenuation range="${range}" constant="1" linear="${linear}" quadric="${quadric}"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      if (testScene.getObjectByProperty('isPointLight', true).decay !== -1) throw new Error('XML attenuation was not activated by parseAsync');
      const restore = applyOgreAttenuation(testScene);
      renderer.render(testScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      attenuationPixels.push(decodeSRGB(sample[0]));
      restore();
    }
    if (attenuationPixels[0] < 0.1 || attenuationPixels[3] !== 0) throw new Error(`Invalid attenuation reference/cutoff: ${attenuationPixels}`);
    for (const [index, ratio] of [[1, 1 / 3], [2, 1 / 5]]) {
      if (Math.abs(attenuationPixels[index] / attenuationPixels[0] - ratio) > 0.015) throw new Error(`Incorrect XML attenuation: ${attenuationPixels}`);
    }
    // One pixel at the optical axis gives an exact world-space angular oracle.
    // A render target is linear, so no display transfer function enters ratios.
    const spotTarget = new THREE.WebGLRenderTarget(1, 1);
    const spotCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    spotCamera.position.z = 5;
    const blendedLoader = new OgreMaxLoader();
    blendedLoader.materials.set('red', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    const blendedKey = name => `<animation name="${name}" length="1" enable="true" loop="true" interpolationMode="linear"><keyframe time="0"><translation x="1"/></keyframe></animation>`;
    const blendedScene = await blendedLoader.parseAsync(`<scene><nodes><node name="mover"><position x="-1"/><plane material="red" width="0.5" height="0.5"><normal z="1"/></plane><animations>${blendedKey('first')}${blendedKey('second')}</animations></node></nodes></scene>`);
    const blendedActions = blendedScene.animations.map(clip => blendedScene.userData.ogreAnimationActions.get(clip.uuid));
    const blendedPixels = [];
    spotCamera.position.x = 1;
    for (const weights of [[0.5, 0.5], [0, 0]]) {
      blendedActions.forEach((action, index) => action.setEffectiveWeight(weights[index]));
      blendedScene.userData.updateOgre(0);
      renderer.setRenderTarget(spotTarget); renderer.render(blendedScene, spotCamera);
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
      blendedPixels.push(Array.from(sample.slice(0, 3)));
    }
    spotCamera.position.x = 0;
    if (blendedPixels[0][0] < 200 || blendedPixels[1][0] > 2) {
      throw new Error(`XML node actions did not compose at their initial transform: ${JSON.stringify(blendedPixels)}`);
    }
    const spotFalloffPixels = {};
    spotFalloffPixels.planeDefaults = planeDefaults;
    spotFalloffPixels.drawableRecovery = { pixels: drawableRecoveryPixels, draws: drawableRecoveryDraws };
    spotFalloffPixels.cameraRecovery = { pixels: cameraRecoveryPixels, draws: cameraRecoveryDraws };
    spotFalloffPixels.entityRecovery = { pixels: entityRecoveryPixels, draws: entityRecoveryDraws };
    spotFalloffPixels.nodeAnimations = { pixels: nodeAnimationPixels, draws: nodeAnimationDraws, controls: nodeAnimationControls, controlDraws: nodeAnimationControlDraws };
    spotFalloffPixels.structure = { pixels: structurePixels, draws: structureDraws, controls: structureControls, controlDraws: structureControlDraws };
    spotFalloffPixels.targetLifecycle = { pixels: targetLifecyclePixels, draws: targetLifecycleDraws, controls: targetLifecycleControls, controlDraws: targetLifecycleControlDraws };
    spotFalloffPixels.namedBindings = { pixels: namedBindingPixels, draws: namedBindingDraws, controls: namedBindingControls, controlDraws: namedBindingControlDraws };
    spotFalloffPixels.modelNamespace = { pixels: modelNamespacePixels, draws: modelNamespaceDraws, controls: modelNamespaceControls, controlDraws: modelNamespaceControlDraws };
    spotFalloffPixels.animationLibrary = { pixels: libraryPixels, draws: libraryDraws, controls: libraryControls, controlDraws: libraryControlDraws };
    spotFalloffPixels.initialState = { pixels: initialStatePixels, draws: initialStateDraws, controls: initialStateControls, controlDraws: initialStateControlDraws };
    spotFalloffPixels.animationPolicy = { pixels: policyPixels, draws: policyDraws, controls: policyControls, controlDraws: policyControlDraws };
    spotFalloffPixels.queryFamilies = { pixels: queryFamilyPixels, draws: queryFamilyDraws };
    // Independent RTShaderLib equation: inverted source cones illuminate away
    // from the axis. Do not sort the angles or add an outer-cone cutoff.
    const inverseConePixels = [], inverseConeDraws = [], nativeConePixels = [], nativeConeDraws = [];
    const nativeSpotPerspective = new THREE.PerspectiveCamera(45, 1, 0.1, 10); nativeSpotPerspective.position.z = 5;
    const inverseInner = 40 * Math.PI / 180, inverseOuter = 30 * Math.PI / 180;
    const inverseMiddle = Math.acos((Math.cos(inverseInner / 2) + Math.cos(inverseOuter / 2)) / 2);
    for (const family of ['MeshPhongMaterial', 'MeshStandardMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']) for (const reader of ['scene', 'model']) for (const mode of ['ogre', 'three']) for (const view of mode === 'three' ? [spotCamera, nativeSpotPerspective] : [spotCamera]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.materials.set('inverseReceiver', new THREE[family]());
      const renderInverse = async (angle, range, useDefaultDirection = false) => {
        const lamp = `<light name="inverseLamp" type="spot" power="${mode === 'three' ? 4 : 1}" castShadows="false"><position z="2"/>${useDefaultDirection ? '' : `<normal x="${Math.sin(angle)}" z="${-Math.cos(angle)}"/>`}${range}</light>`;
        const receiver = '<node><plane material="inverseReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node>';
        const graph = await loader.parseAsync(`<${reader}>${lamp}${reader === 'scene' ? '<nodes>' + receiver + '</nodes>' : receiver}</${reader}>`);
        const rendered = reader === 'scene' ? graph : new THREE.Scene().add(graph);
        renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(rendered, view);
        renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
        (mode === 'three' ? nativeConePixels : inverseConePixels).push(Array.from(sample)); (mode === 'three' ? nativeConeDraws : inverseConeDraws).push(renderer.info.render.calls);
        graph.userData.restoreOgreLighting(); return sample[0];
      };
      const explicit = falloff => `<lightRange inner="${inverseInner}" outer="${inverseOuter}" falloff="${falloff}"/>`;
      const full = await renderInverse(0.4, explicit(1));
      if (full < 50) throw new Error(`Inverted cone reference is dark: ${family}/${reader}/${full}`);
      for (const falloff of [0, 0.5, 1, 2, 4]) for (const angle of [0, inverseOuter / 2 - 0.002, inverseOuter / 2 + 0.002, inverseMiddle, inverseInner / 2 - 0.002, inverseInner / 2 + 0.002, 0.4]) {
        const t = Math.max(0, Math.min(1, (Math.cos(angle) - Math.cos(inverseOuter / 2)) / (Math.cos(inverseInner / 2) - Math.cos(inverseOuter / 2))));
        // The local zero guard also specifies exponent-zero behavior, where
        // source GLSL pow(0,0) itself has no portable result.
        const expected = mode === 'three' ? t * t * (3 - 2 * t) : t === 0 ? 0 : Math.pow(t, falloff);
        const value = await renderInverse(angle, explicit(falloff));
        if (Math.abs(value / full - expected) > 0.025) throw new Error(`Inverted ${family}/${reader} cone ${angle}/${falloff}: ${value}/${full}, expected ${expected}`);
      }
      for (const empty of [false, true]) for (const angle of [0, inverseMiddle, 0.4]) {
        const range = reader === 'model' ? (empty ? '<lightRange inner="" outer="" falloff=""/>' : '') : explicit(1) + (empty ? '<lightRange inner="" outer="" falloff=""/>' : '');
        const value = await renderInverse(angle, range);
        const expected = angle === 0 ? 0 : angle === inverseMiddle ? 0.5 : 1;
        if (Math.abs(value / full - expected) > 0.025) throw new Error(`Default/empty inverted ${family}/${reader} cone mismatch: ${value}/${full}`);
      }
      // Model +Z points away from the receiver: source inversion still gives
      // full contribution there, rather than conventional spotlight darkness.
      const defaultAxis = await renderInverse(0, reader === 'model' ? '' : explicit(1), true);
      if (Math.abs(defaultAxis / full - (reader === 'model' ? 1 : 0)) > 0.025) throw new Error(`Constructor axis/inverted cone mismatch: ${family}/${reader}/${defaultAxis}`);
      if (mode === 'three') for (const [inner, outer, angle, expected] of [[1.2, 1.2, 0.3, 1], [1.2, 1.2, 0.8, 0], [1e-8, 2e-8, 0, 1], [1e-8, 2e-8, 0.01, 0]]) {
        const value = await renderInverse(angle, `<lightRange inner="${inner}" outer="${outer}"/>`);
        if (Math.abs(value / full - expected) > 0.025) throw new Error(`Native collapsed/equal imported cone mismatch ${family}/${reader}: ${value}/${full}`);
      }
    }
    spotFalloffPixels.inverseCones = { pixels: inverseConePixels, draws: inverseConeDraws };
    spotFalloffPixels.nativeCones = { pixels: nativeConePixels, draws: nativeConeDraws };
    const nativeMaskPixels = [], nativeMaskDraws = [];
    const whiteSpotMap = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); whiteSpotMap.needsUpdate = true;
    const nativeGreenMiddle = Math.acos((Math.cos(0.2) + Math.cos(0.7)) / 2);
    for (const family of ['MeshPhongMaterial', 'MeshStandardMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']) for (const view of [spotCamera, nativeSpotPerspective]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = 'three'; loader.materials.set('maskReceiver', new THREE[family]());
      const graph = await loader.parseAsync(`<scene><light name="maskRed" type="spot" power="4" castShadows="false"><position z="2"/><normal x="${Math.sin(0.4)}" z="${-Math.cos(0.4)}"/><colourDiffuse r="1" g="0" b="0"/><lightRange inner="${inverseInner}" outer="${inverseOuter}"/></light><light name="maskGreen" type="spot" power="4" castShadows="false"><position z="2"/><normal z="-1"/><colourDiffuse r="0" g="1" b="0"/><lightRange inner="0.4" outer="1.4"/></light><nodes><node><plane material="maskReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      const red = graph.getObjectByName('maskRed'), green = graph.getObjectByName('maskGreen'), blue = new THREE.SpotLight(0x0000ff, 4); blue.position.z = 2; graph.add(blue, blue.target);
      const draw = () => {
        renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(graph, view); renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
        nativeMaskPixels.push(Array.from(sample)); nativeMaskDraws.push(renderer.info.render.calls); return Array.from(sample);
      };
      const reference = draw(); if (reference.slice(0, 3).some(value => value < 50)) throw new Error(`Native mixed mask reference is dark ${family}: ${reference}`);
      red.userData.ogreLightDirection = [Math.sin(inverseMiddle), 0, -Math.cos(inverseMiddle)];
      green.userData.ogreLightDirection = [Math.sin(nativeGreenMiddle), 0, -Math.cos(nativeGreenMiddle)];
      const blueTarget = blue.target;
      for (const [state, expected] of [[0, [0.5, 0.5, 1]], [1, [0.5, 0.5, 1]], [2, [0.5, 0.5, 1]], [3, [0.5, 0, 1]], [4, [0, 0.5, 1]], [5, [0.5, 0.5, 1]], [6, [1, 0.5, 1]], [7, [1, 0.5, 1]], [8, [1, 0.5, 1]], [9, [0.5, 0.5, 1]]]) {
        blue.castShadow = state === 1; red.castShadow = state === 2; blue.map = state === 2 ? whiteSpotMap : null;
        green.visible = state !== 3; red.layers.set(state === 4 ? 1 : 0);
        if (state === 6) { red.angle = inverseInner / 2; red.penumbra = 1 - inverseOuter / inverseInner; red.userData.ogreLightDirection = [0, 0, -1]; }
        if (state === 7) { red.angle = 0.3; red.penumbra = 0; }
        if (state === 8) { red.angle = 1e-8; red.penumbra = 0.5; }
        if (state === 9) { red.angle = inverseOuter / 2; red.penumbra = 1 - inverseInner / inverseOuter; red.userData.ogreLightDirection = [Math.sin(inverseMiddle), 0, -Math.cos(inverseMiddle)]; }
        const pixel = draw(); if (pixel.slice(0, 3).some((value, channel) => Math.abs(value / reference[channel] - expected[channel]) > 0.025)) throw new Error(`Native live mask sorting mismatch ${family}/${state}: ${pixel}/${reference}`);
      }
      if (blue.target !== blueTarget || blue.decay !== 2 || blue.angle !== Math.PI / 3) throw new Error('Native application spot was mutated by imported lighting');
      graph.userData.restoreOgreLighting();
    }
    whiteSpotMap.dispose();
    spotFalloffPixels.nativeMask = { pixels: nativeMaskPixels, draws: nativeMaskDraws };
    // Compare imported scaled/rotated hierarchies with independent native
    // world-position targets. Neither the reference nor its direction uses the
    // XML converter or imported target class. Three frames exercise live
    // direction/parent changes and cloned light ownership.
    const sourceDirectionPixels = [], sourceDirectionDraws = [];
    const rectangleLimitPixels = [], rectangleLimitDraws = [];
    const modelDefaultPixels = [], modelDefaultDraws = [];
    for (const projection of ['perspective', 'orthographic']) for (const reader of ['scene', 'model']) for (const zero of [false, true]) {
      const loader = new OgreMaxLoader(); loader.materials.set('defaultRed', new THREE.MeshBasicMaterial({ color: 0xff0000 })); loader.materials.set('defaultGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
      const cameraXML = `<camera name="defaultView" type="${projection}" aspectRatio="1" orthoWidth="2" fov="0.8"><clipping near="0.1" far="20"/><rotation axisX="0" axisY="1" angle="1.5707963267948966"/>${zero ? '<normal/>' : ''}</camera>`;
      const geometry = '<node><position z="-4"/><plane material="defaultRed" width="1" height="1"><normal z="1"/></plane></node><node><position x="-4"/><plane material="defaultGreen" width="1" height="1"><normal x="1"/></plane></node>';
      const graph = await loader.parseAsync(`<${reader}>${cameraXML}${reader === 'scene' ? '<nodes>' + geometry + '</nodes>' : geometry}</${reader}>`);
      const rendered = reader === 'scene' ? graph : new THREE.Scene().add(graph); renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(rendered, graph.getObjectByName('defaultView'));
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); modelDefaultPixels.push(Array.from(sample)); modelDefaultDraws.push(renderer.info.render.calls);
      const red = reader === 'model' && !zero; if (sample[red ? 0 : 1] < 240 || sample[red ? 1 : 0] > 1) throw new Error(`Model omitted camera default mismatch ${projection}/${reader}/${zero}: ${sample}`);
    }
    for (const mode of ['ogre', 'three']) for (const reader of ['scene', 'model']) for (const explicit of [false, true]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.materials.set('defaultReceiver', new THREE.MeshLambertMaterial());
      const lamp = `<light name="defaultLamp" type="directional" power="2"${explicit ? ' castShadows="false"' : ''}>${explicit ? '<normal z="-1"/>' : ''}</light>`;
      const plane = '<node><plane material="defaultReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node>';
      const graph = await loader.parseAsync(`<${reader}>${lamp}${reader === 'scene' ? '<nodes>' + plane + '</nodes>' : plane}</${reader}>`);
      const rendered = reader === 'scene' ? graph : new THREE.Scene().add(graph); renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(rendered, spotCamera);
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); modelDefaultPixels.push(Array.from(sample)); modelDefaultDraws.push(renderer.info.render.calls);
      const lit = reader === 'scene' || explicit; if (lit ? sample[0] < 20 : sample[0] > 1) throw new Error(`Model light constructor mismatch ${mode}/${reader}/${explicit}: ${sample}`);
      graph.userData.restoreOgreLighting?.();
    }
    const rectangleLimitCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 10);
    rectangleLimitCamera.position.set(0.25, 0, 5); rectangleLimitCamera.lookAt(0.1, 0, 0);
    const rectangleAxialPixels = [];
    const rectangleBasisPixels = [], rectangleBasisDraws = [];
    const rectangleObliqueBasisPixels = [];
    const obliqueBasisTarget = new THREE.WebGLRenderTarget(3, 3);
    for (const family of ['MeshStandardMaterial', 'MeshPhysicalMaterial']) for (const mode of ['ogre', 'three']) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.materials.set('obliqueBasis', new THREE[family]());
      const graph = await loader.parseAsync('<scene><light type="rect" power="4" castShadows="false"><position z="2"/><normal z="-1"/><lightSourceSize width="2" height="2"/></light><nodes><node><plane material="obliqueBasis" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>');
      const view = new THREE.PerspectiveCamera(90, 1, 0.1, 10); view.position.z = 5; view.rotation.y = -Math.atan(2 / 3);
      // The world-axis receiver projects exactly to the left pixel centre
      // NDC=-2/3. Its view-space normal has |z|=3/sqrt(13)<0.9, exercising
      // the second perpendicular-axis choice at an axial *off-centre* sample.
      renderer.setRenderTarget(obliqueBasisTarget); renderer.setClearColor(0, 1); renderer.render(graph, view);
      renderer.readRenderTargetPixels(obliqueBasisTarget, 0, 1, 1, 1, sample); rectangleObliqueBasisPixels.push(Array.from(sample));
      if (sample[0] < 20) throw new Error(`Oblique axial LTC fallback failed ${family}/${mode}: ${sample}`);
      graph.userData.restoreOgreLighting();
    }
    obliqueBasisTarget.dispose();
    for (const family of ['MeshStandardMaterial', 'MeshPhysicalMaterial']) for (const mode of ['ogre', 'three']) for (const projection of ['perspective', 'orthographic']) for (const offAxis of [false, true]) for (const sign of [-1, 1]) {
      const loader = new OgreMaxLoader(); loader.lightingMode = mode;
      loader.materials.set('basisReceiver', new THREE[family]({ roughness: 0.6, metalness: 0.2 }));
      const graph = await loader.parseAsync(`<scene><light name="rect" type="rect" power="4" castShadows="false"><position z="2"/><normal z="${sign}"/><lightSourceSize width="2" height="2"/></light><light power="0" castShadows="false"/><nodes><node><plane material="basisReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      const view = projection === 'perspective' ? new THREE.PerspectiveCamera(45, 1, 0.1, 10) : new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      view.position.set(offAxis ? 0.25 : 0, 0, 5); view.lookAt(offAxis ? 0.1 : 0, 0, 0);
      const light = graph.getObjectByName('rect');
      for (const power of [4, 0, 4]) {
        light.intensity = power; renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(graph, view);
        renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); rectangleBasisPixels.push(Array.from(sample)); rectangleBasisDraws.push(renderer.info.render.calls);
        if ((sign === -1 && power !== 0) ? sample[0] < 20 : sample[0] > 1) throw new Error(`LTC basis mismatch ${family}/${mode}/${projection}/${offAxis}/${sign}/${power}: ${sample}`);
      }
      graph.userData.restoreOgreLighting();
    }
    for (const dialect of ['ogremax', 'dotscene']) for (const magnitude of [1e-320, 1, 1e308]) for (const sign of [-1, 1]) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
      loader.materials.set('limitReceiver', new THREE.MeshStandardMaterial());
      const graph = await loader.parseAsync(`<scene><light name="rectangle" type="rect" power="4" castShadows="false"><position z="2"/><normal z="${sign * magnitude}"/><lightSourceSize width="2" height="2"/></light><nodes><node><plane material="limitReceiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      const light = graph.getObjectByName('rectangle');
      if (dialect === 'ogremax' && magnitude === 1 && sign === -1) {
        const native = new THREE.Scene(), nativeLight = new THREE.RectAreaLight(0xffffff, 4, 2, 2);
        nativeLight.position.z = 2; native.add(nativeLight, new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial()));
        // r160 LTC normalizes V-N*dot(V,N); the exactly axial one-pixel
        // orthographic witness has a zero tangent. The imported material now
        // repairs this basis; the independent native witness remains unchanged.
        for (const witness of [graph, native]) {
          renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(witness, spotCamera);
          renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); rectangleAxialPixels.push(Array.from(sample));
        }
      }
      for (const power of [4, 0, 4]) {
        light.intensity = power; renderer.setRenderTarget(spotTarget); renderer.setClearColor(0, 1); renderer.render(graph, rectangleLimitCamera);
        renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); rectangleLimitPixels.push(Array.from(sample)); rectangleLimitDraws.push(renderer.info.render.calls);
        if ((sign === -1 && power !== 0) ? sample[0] < 20 : sample[0] > 1) throw new Error(`Rectangular light normal/power limit mismatch ${dialect}/${magnitude}/${sign}/${power}: ${sample}`);
      }
    }
    for (const type of ['directional', 'spot']) for (const family of ['MeshPhongMaterial', 'MeshStandardMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']) {
      for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const scale of [[2, 3, 4], [0, 0, 0], [-2, 0, 4]]) {
        const loader = new OgreMaxLoader(); loader.lightingMode = mode; loader.sceneDialect = dialect;
        loader.materials.set('receiver', new THREE[family]());
        const graph = await loader.parseAsync(`<scene><nodes><node name="lightOwner"><position z="2"/><rotation axisX="0" axisY="1" angle="0.3"/><scale x="${scale[0]}" y="${scale[1]}" z="${scale[2]}"/><light name="sourceLight" type="${type}" castShadows="false"><rotation axisX="1" angle="0.7"/><normal x="${Math.sin(0.2)}" z="${-Math.cos(0.2)}"/><lightRange inner="0.4" outer="1.4" falloff="2"/></light></node><node><plane material="receiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
        const owner = graph.getObjectByName('lightOwner'); let light = graph.getObjectByName('sourceLight');
        light.target.position.set(10, 20, 30);
        const reference = new THREE.Scene(), referenceLight = type === 'spot' ? new THREE.SpotLight() : new THREE.DirectionalLight();
        referenceLight.position.set(0, 0, 2); referenceLight.angle = 0.7; referenceLight.penumbra = 1 - 0.2 / 0.7;
        referenceLight.userData.ogreAttenuation = { range: 100000, constant: 1, linear: 0, quadric: 0 };
        referenceLight.userData.ogreSpecularColor = [0, 0, 0]; referenceLight.userData.ogreSpotFalloff = 2;
        reference.add(referenceLight, referenceLight.target, new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE[family]()));
        const restoreReference = mode === 'ogre' ? applyOgreAttenuation(reference) : () => {};
        for (const frame of [0, 1, 2]) {
          if (frame === 1) { owner.rotation.y = 0; light.userData.ogreLightDirection = [0, 0, -2]; owner.position.x = 0.2; }
          if (frame === 2) { const clone = light.clone(); owner.remove(light); owner.add(clone); light = clone; owner.rotation.y = 0.3; light.userData.ogreLightDirection = [Math.sin(0.2), 0, -Math.cos(0.2)]; }
          const direction = frame === 1 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(Math.sin(-0.1), 0, -Math.cos(-0.1));
          // R_y(0.3) * (sin(0.2), 0, -cos(0.2)) = (-sin(0.1), 0, -cos(0.1)).
          referenceLight.position.x = owner.position.x;
          referenceLight.target.position.copy(referenceLight.position).add(direction);
          const pixels = [];
          for (const renderScene of [graph, reference]) {
            renderer.setRenderTarget(spotTarget); renderer.setClearColor(0x000000, 1); renderer.render(renderScene, spotCamera);
            renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample); pixels.push(Array.from(sample)); sourceDirectionDraws.push(renderer.info.render.calls);
          }
          if (pixels[1][0] < 20 || pixels[0].some((value, index) => Math.abs(value - pixels[1][index]) > 1)) throw new Error(`Source native direction mismatch ${type}/${family}/${mode}/${dialect}/${scale}/${frame}: ${JSON.stringify(pixels)}`);
          sourceDirectionPixels.push(...pixels);
        }
        restoreReference(); graph.userData.restoreOgreLighting?.();
      }
    }
    if (sourceDirectionPixels.length !== 576 || sourceDirectionDraws.length !== 576 || sourceDirectionDraws.some(draws => draws !== 1)) throw new Error('Incomplete source light direction rendering matrix');
    // Keep this evidence with the existing lighting result without changing
    // older case keys or assertions.
    spotFalloffPixels.sourceDirection = { pixels: sourceDirectionPixels, draws: sourceDirectionDraws };
    spotFalloffPixels.modelDefaults = { pixels: modelDefaultPixels, draws: modelDefaultDraws };
    spotFalloffPixels.rectangleLimits = { pixels: rectangleLimitPixels, draws: rectangleLimitDraws, axial: rectangleAxialPixels, basis: rectangleBasisPixels, basisDraws: rectangleBasisDraws, oblique: rectangleObliqueBasisPixels };
    const middleAngle = Math.acos((Math.cos(0.2) + Math.cos(0.7)) / 2);
    const spotCases = [
      [0.4, 1.4, 2, 0, 1], [0.4, 1.4, 0, middleAngle, 1],
      [0.4, 1.4, 0.5, middleAngle, Math.SQRT1_2],
      [0.4, 1.4, 1, middleAngle, 0.5], [0.4, 1.4, 2, middleAngle, 0.25],
      [0.4, 1.4, 4, middleAngle, 0.0625], [0.4, 1.4, 2, 0.1, 1],
      [0.4, 1.4, 2, 0.8, 0], [0.4, 1.4, 0, 0.8, 0],
      [1.2, 1.2, 2, 0.3, 1], [1.2, 1.2, 2, 0.8, 0],
      [1e-8, 2e-8, 2, 0, 1], [1e-8, 2e-8, 2, 0.01, 0]
    ];
    for (const family of ['MeshPhongMaterial', 'MeshStandardMaterial', 'MeshLambertMaterial', 'MeshToonMaterial']) {
      const spotLoader = new OgreMaxLoader();
      spotLoader.materials.set('receiver', new THREE[family]());
      const values = [];
      for (const [inner, outer, falloff, angle, expected] of spotCases) {
        const testScene = await spotLoader.parseAsync(`<scene><light type="spot" castShadows="false"><position z="2"/><normal x="${Math.sin(angle)}" z="${-Math.cos(angle)}"/><lightRange inner="${inner}" outer="${outer}" falloff="${falloff}"/></light><nodes><node><plane material="receiver" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
        const restore = applyOgreAttenuation(testScene);
        renderer.setRenderTarget(spotTarget); renderer.render(testScene, spotCamera);
        renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
        values.push(sample[0]); restore();
        if (values[0] < 50 || Math.abs(sample[0] / values[0] - expected) > 0.025) {
          throw new Error(`Incorrect ${family} spotlight falloff (${inner}, ${outer}, ${falloff}, ${angle}): ${values}, expected ${expected}`);
        }
      }
      spotFalloffPixels[family] = values;
    }
    const lightSpecularPixels = {};
    for (const family of ['MeshPhongMaterial', 'MeshStandardMaterial']) {
      const colourLoader = new OgreMaxLoader();
      const material = family === 'MeshPhongMaterial'
        ? new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0xffffff, shininess: 16 })
        : new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 0.3 });
      colourLoader.materials.set('specularOnly', material);
      for (const type of ['point', 'spot', 'directional']) {
        const colours = [];
        for (const specular of ['', '<colourSpecular r="1" g="0" b="0"/>', '<colourSpecular r="0" g="0" b="1"/>', '<colourSpecular b="1"/>']) {
          const testScene = await colourLoader.parseAsync(`<scene><light type="${type}" power="8" castShadows="false"><position z="2"/><normal z="-1"/><colourDiffuse r="0" g="0" b="0"/>${specular}</light><nodes><node><plane material="specularOnly" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
          renderer.setRenderTarget(spotTarget); renderer.render(testScene, spotCamera);
          renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
          colours.push(Array.from(sample.slice(0, 3)));
          testScene.userData.restoreOgreLighting();
        }
        if (colours[0].some(value => value > 2) || colours[1][0] < 20 || colours[1][1] > 2 || colours[1][2] > 2 || colours[2][2] < 20 || colours[2][0] > 2 || colours[2][1] > 2 || colours[3][2] < 20 || colours[3][0] > 2 || colours[3][1] > 2) {
          throw new Error(`Incorrect ${type}/${family} diffuse/specular separation: ${JSON.stringify(colours)}`);
        }
        lightSpecularPixels[`${family}:${type}`] = colours;
      }
    }
    const sparseDiffuseLoader = new OgreMaxLoader();
    sparseDiffuseLoader.materials.set('diffuseOnly', new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x000000 }));
    const sparseDiffuseScene = await sparseDiffuseLoader.parseAsync('<scene><light type="point" power="8" castShadows="false"><position z="2"/><colourDiffuse g="1"/></light><nodes><node><plane material="diffuseOnly" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>');
    renderer.setRenderTarget(spotTarget); renderer.render(sparseDiffuseScene, spotCamera);
    renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
    const sparseDiffusePixel = Array.from(sample.slice(0, 3));
    if (sparseDiffusePixel[1] < 20 || sparseDiffusePixel[0] > 2 || sparseDiffusePixel[2] > 2) {
      throw new Error(`Sparse diffuse XML channels leaked default white: ${sparseDiffusePixel}`);
    }
    const repeatedLightPixels = [];
    for (const fields of [
      '<colourDiffuse r="1"/><colourDiffuse g="1"/><lightAttenuation range="10" constant="2" linear="0.1"/><lightAttenuation quadric="0.02"/><lightRange inner="0.4" outer="1"/><lightRange outer="1.2" falloff="1"/><normal x="1"/><normal z="-1"/>',
      '<colourDiffuse g="1"/><lightAttenuation range="10" constant="2" linear="0.1" quadric="0.02"/><lightRange inner="0.4" outer="1.2" falloff="1"/><normal z="-1"/>'
    ]) {
      const repeated = await sparseDiffuseLoader.parseAsync(`<scene><light type="spot" power="8" castShadows="false"><position z="2"/>${fields}</light><nodes><node><plane material="diffuseOnly" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      renderer.setRenderTarget(spotTarget); renderer.render(repeated, spotCamera);
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
      repeatedLightPixels.push(Array.from(sample.slice(0, 3)));
      repeated.userData.restoreOgreLighting();
    }
    if (repeatedLightPixels[0][1] < 20 || repeatedLightPixels[0].some((channel, index) => Math.abs(channel - repeatedLightPixels[1][index]) > 1)) {
      throw new Error(`Repeated OgreMax light fields must render like the equivalent final light: ${JSON.stringify(repeatedLightPixels)}`);
    }
    const specularShadowPixels = [];
    const specularShadowLoader = new OgreMaxLoader();
    specularShadowLoader.materials.set('specOnly', new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0xffffff, shininess: 16 }));
    specularShadowLoader.materials.set('occluder', new THREE.MeshPhongMaterial({ side: THREE.DoubleSide }));
    for (const technique of ['none', 'textureadditive', 'texturemodulative']) {
      const testScene = await specularShadowLoader.parseAsync(`<scene><environment><shadows technique="${technique}"><shadowTextures size="1024"/></shadows></environment><light type="directional" power="8"><position x="2" z="4"/><normal x="-2" z="-4"/><colourDiffuse r="0" g="0" b="0"/><colourSpecular r="1" g="0" b="0"/></light><nodes><node><plane material="specOnly" width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="occluder" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>`);
      testScene.userData.configureOgreShadows(renderer, spotCamera);
      renderer.setRenderTarget(spotTarget); renderer.render(testScene, spotCamera);
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
      specularShadowPixels.push(Array.from(sample.slice(0, 3)));
      testScene.userData.restoreOgreLighting();
    }
    if (specularShadowPixels[0][0] < 20 || specularShadowPixels[1][0] > 3 || specularShadowPixels[2][0] > 3) {
      throw new Error(`Incorrect additive/modulative specular shadowing: ${JSON.stringify(specularShadowPixels)}`);
    }
    const sortedLoader = new OgreMaxLoader();
    sortedLoader.materials.set('specOnly', new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0xffffff, shininess: 16 }));
    const sortedScene = await sortedLoader.parseAsync('<scene><light type="directional" power="8" castShadows="false"><position z="2"/><normal z="-1"/><colourDiffuse r="0" g="0" b="0"/><colourSpecular r="1" g="0" b="0"/></light><light type="directional" power="8" castShadows="true"><position z="-2"/><normal z="1"/><colourDiffuse r="0" g="0" b="0"/><colourSpecular r="0" g="0" b="1"/></light><nodes><node><plane material="specOnly" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes></scene>');
    renderer.setRenderTarget(spotTarget); renderer.render(sortedScene, spotCamera);
    renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
    const sortedSpecularPixel = Array.from(sample.slice(0, 3));
    if (sortedSpecularPixel[0] < 20 || sortedSpecularPixel[1] > 2 || sortedSpecularPixel[2] > 2) {
      throw new Error(`Directional specular colours were reordered: ${sortedSpecularPixel}`);
    }
    const nativeSpecLoader = new OgreMaxLoader();
    nativeSpecLoader.materials.set('specOnly', new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0xffffff, shininess: 16 }));
    const nativeSpecScene = await nativeSpecLoader.parseAsync('<scene><light type="point" power="0"/><nodes><node><plane material="specOnly" width="4" height="4"><normal z="1"/></plane></node></nodes></scene>');
    const nativeSpecLight = new THREE.PointLight(0x00ff00, 8); nativeSpecLight.position.set(0, 0, 2);
    nativeSpecScene.add(nativeSpecLight);
    renderer.setRenderTarget(spotTarget); renderer.render(nativeSpecScene, spotCamera);
    renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
    const nativeSpecularPixel = Array.from(sample.slice(0, 3));
    if (nativeSpecularPixel[1] < 20 || nativeSpecularPixel[0] > 2 || nativeSpecularPixel[2] > 2) {
      throw new Error(`Native application light lost specular colour: ${nativeSpecularPixel}`);
    }
    const mixedAngle = Math.acos(Math.cos(0.7) + (Math.cos(0.2) - Math.cos(0.7)) * 0.25);
    const mixedNormal = `<normal x="${Math.sin(mixedAngle)}" z="${-Math.cos(mixedAngle)}"/>`;
    const mixedLoader = new OgreMaxLoader();
    mixedLoader.materials.set('matte', new THREE.MeshPhongMaterial({ specular: 0x000000 }));
    const mixedScene = await mixedLoader.parseAsync(`<scene>
      <light type="point" power="0" castShadows="false"><position z="2"/></light>
      <light type="spot" name="red" castShadows="false"><colourDiffuse r="1" g="0" b="0"/><position z="2"/>${mixedNormal}<lightRange inner="0.4" outer="1.4" falloff="1"/></light>
      <light type="spot" name="green" castShadows="true"><colourDiffuse r="0" g="1" b="0"/><position z="2"/>${mixedNormal}<lightRange inner="0.4" outer="1.4" falloff="2"/></light>
      <nodes><node><plane material="matte" width="4" height="4" castShadows="false"><normal z="1"/></plane></node></nodes>
    </scene>`);
    const nativeBlue = new THREE.SpotLight(0x0000ff, 1, 0, 0.7, 1 - 0.4 / 1.4, 0);
    nativeBlue.castShadow = false;
    nativeBlue.position.set(0, 0, 2);
    nativeBlue.target.position.set(Math.sin(mixedAngle), 0, -Math.cos(mixedAngle));
    nativeBlue.add(nativeBlue.target); mixedScene.add(nativeBlue);
    const restoreMixed = applyOgreAttenuation(mixedScene);
    const mixedFalloffPixels = [];
    for (const axis of [true, false]) {
      for (const name of ['red', 'green']) {
        // Imported lights expose their source direction independently of the
        // native target; keep the same angular/radiance oracle as before.
        mixedScene.getObjectByName(name).userData.ogreLightDirection = [axis ? 0 : Math.sin(mixedAngle), 0, axis ? -1 : -Math.cos(mixedAngle)];
      }
      nativeBlue.target.position.set(axis ? 0 : Math.sin(mixedAngle), 0, axis ? -1 : -Math.cos(mixedAngle));
      renderer.setRenderTarget(spotTarget); renderer.render(mixedScene, spotCamera);
      renderer.readRenderTargetPixels(spotTarget, 0, 0, 1, 1, sample);
      mixedFalloffPixels.push(Array.from(sample.slice(0, 3)));
    }
    for (const [channel, expected] of [[0, 0.25], [1, 0.0625], [2, 0.15625]]) {
      if (mixedFalloffPixels[0][channel] < 50 || Math.abs(mixedFalloffPixels[1][channel] / mixedFalloffPixels[0][channel] - expected) > 0.025) {
        throw new Error(`Mixed XML/native spot selector mismatch: ${mixedFalloffPixels}, channel ${channel}, expected ${expected}`);
      }
    }
    restoreMixed();
    renderer.setRenderTarget(null); spotTarget.dispose();
    const combinedLightingPixels = [];
    for (const shadowsFirst of [false, true]) {
      const testScene = await featureLoader.parseAsync('<scene><environment><shadows technique="texturemodulative"><colourShadow r="0.5" g="0.5" b="0.5"/><shadowTextures size="1024"/></shadows></environment><light type="directional" power="0"><position x="2" z="4"/><normal x="-2" z="-4"/></light><light type="point" power="1" castShadows="false"><position z="2"/><lightAttenuation range="10" constant="2"/></light><nodes><node><plane width="4" height="4" castShadows="false"><normal z="1"/></plane></node><node><position x="0.5" z="1"/><plane material="shadowCaster" width="0.4" height="0.4"><normal z="1"/></plane></node></nodes></scene>');
      if (shadowsFirst) testScene.userData.configureOgreShadows(renderer, archiveCamera);
      for (let cycle = 0; cycle < 2; cycle++) {
        const restore = applyOgreAttenuation(testScene);
        testScene.userData.configureOgreShadows(renderer, archiveCamera);
        for (const active of [true, false]) {
          if (!active) restore();
          for (let frame = 0; frame < 3; frame++) renderer.render(testScene, archiveCamera);
          gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          combinedLightingPixels.push(sample[0]);
        }
      }
    }
    const combinedActive = decodeSRGB(combinedLightingPixels[0]), combinedNative = decodeSRGB(combinedLightingPixels[1]);
    if (combinedActive < 0.02 || Math.abs(combinedActive / combinedNative - 2) > 0.1 || combinedLightingPixels.some((value, index) => Math.abs(value - combinedLightingPixels[index % 2]) > 1)) {
      throw new Error(`Attenuation/shadow activation or restoration mismatch: ${combinedLightingPixels}`);
    }
    const terrainLoader = new OgreMaxLoader();
    terrainLoader.adapters.terrain = ({ reference }) => {
      const geometry = new THREE.PlaneGeometry(2, 2); geometry.rotateX(-Math.PI / 2);
      return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: { red: 0xff0000, green: 0x00ff00, blue: 0x0000ff }[reference] }));
    };
    const terrainScene = await terrainLoader.parseAsync('<scene><terrainGroup size="3" worldSize="2"><terrain x="-1" y="0" dataFile="red"/><terrain x="0" y="0" dataFile="green"/><terrain x="0" y="1" dataFile="blue"/></terrainGroup></scene>');
    const terrainCamera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100);
    terrainCamera.position.y = 10; terrainCamera.up.set(0, 0, -1); terrainCamera.lookAt(0, 0, 0);
    renderer.render(terrainScene, terrainCamera);
    const terrainPixels = [];
    for (const [x, y] of [[160, 240], [320, 240], [320, 400], [320, 80]]) {
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      terrainPixels.push(Array.from(sample));
    }
    const terrainTransformPixels = [];
    for (const dialect of ['ogremax', 'dotscene']) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
      loader.adapters.terrain = () => new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const standalone = await loader.parseAsync('<scene><terrain dataFile="world.cfg" visible="false"><position x="99"/><scale x="3"/><rotation/><rotation angleX="-1.5707963267948966"/></terrain></scene>');
      renderer.render(standalone, terrainCamera);
      for (const x of [320, 480]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        terrainTransformPixels.push(Array.from(sample));
      }
      terrainLoader.sceneDialect = dialect;
      const grouped = await terrainLoader.parseAsync('<scene><terrainGroup size="3" worldSize="2"><terrain x="0" y="0" dataFile="green"><position x="99"/><scale x="3"/><rotation angleX="1.5707963267948966"/></terrain></terrainGroup></scene>');
      renderer.render(grouped, terrainCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      terrainTransformPixels.push(Array.from(sample));
    }
    const terrainCompositePixels = [];
    const compositeLoader = new OgreMaxLoader(); compositeLoader.strict = true;
    compositeLoader.adapters.terrain = () => {
      const object = new THREE.Group(), geometry = new THREE.PlaneGeometry(2, 2); geometry.rotateX(-Math.PI / 2);
      const detail = new THREE.MeshBasicMaterial({ color: 0xff0000 }), composite = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
      const mesh = new THREE.Mesh(geometry, detail); object.add(mesh);
      return { object, terrainComposite: [{ mesh, origin: object, radius: 3, detail, composite }] };
    };
    const compositeCamera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    compositeCamera.position.set(2, 5, 0); compositeCamera.up.set(0, 0, -1); compositeCamera.lookAt(2, 0, 0);
    for (const threshold of [4, 6, 0]) {
      const scene = await compositeLoader.parseAsync(`<scene><terrainGroup size="3" worldSize="2" tuningCompositeMapDistance="${threshold}"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>`);
      for (const [distance, bias] of [[4.99, 1], [5, 1], [5, 2], [5, 1]]) {
        compositeCamera.position.y = distance; compositeCamera.userData.ogreLodBias = bias;
        renderer.render(scene, compositeCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        terrainCompositePixels.push(Array.from(sample));
      }
    }
    const terrainLODPixels = [], terrainLODDraws = [];
    const lodTerrainLoader = new OgreMaxLoader(); lodTerrainLoader.strict = true;
    lodTerrainLoader.adapters.terrain = () => {
      const object = new THREE.Group(), objects = [];
      for (const color of [0xff0000, 0x00ff00]) {
        const geometry = new THREE.PlaneGeometry(2, 2); geometry.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color })); objects.push(mesh); object.add(mesh);
      }
      return { object, terrainTree: { morph: false, root: {
        centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
        radius: 2, attached: true, baseLod: 0, levels: [0.04, 0.08], children: [], objects
      } } };
    };
    const lodTerrainCamera = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100);
    lodTerrainCamera.position.set(2, 5, 0); lodTerrainCamera.up.set(0, 0, -1); lodTerrainCamera.lookAt(2, 0, 0);
    for (const error of [2, 4]) {
      const scene = await lodTerrainLoader.parseAsync(`<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="${error}"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>`);
      for (const [distance, bias, height] of [[5, 1, 480], [6, 1, 480], [5, 2, 480], [5, 1, 240], [5, 1, 480]]) {
        lodTerrainCamera.position.y = distance; lodTerrainCamera.userData.ogreLodBias = bias;
        lodTerrainCamera.userData.ogreViewport = height === 240 ? { height } : undefined;
        renderer.render(scene, lodTerrainCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        terrainLODPixels.push(Array.from(sample)); terrainLODDraws.push(renderer.info.render.calls);
      }
    }
    const terrainLimitPixels = [], terrainLimitDraws = [];
    const limitTerrainLoader = new OgreMaxLoader(); limitTerrainLoader.strict = true;
    limitTerrainLoader.adapters.terrain = () => {
      const object = new THREE.Group(), objects = [];
      for (const color of [0x0000ff, 0xff0000, 0x00ff00]) {
        const geometry = new THREE.PlaneGeometry(2, 2); geometry.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color })); object.add(mesh); objects.push(mesh);
      }
      return { object, terrainTree: { morph: false, root: {
        centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
        radius: 2, attached: true, baseLod: 0, levels: [0, 0.04, 0.08], children: [], objects
      } } };
    };
    lodTerrainCamera.position.y = 5; lodTerrainCamera.userData.ogreLodBias = 1;
    for (const error of ['0', '-0', '-2', '-2147483648', '2147483647', '2']) {
      const scene = await limitTerrainLoader.parseAsync(`<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="${error}"><terrain x="1" y="0" dataFile="page"/></terrainGroup></scene>`);
      for (let step = 0; step < 2; step++) {
        renderer.render(scene, lodTerrainCamera);
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        terrainLimitPixels.push(Array.from(sample)); terrainLimitDraws.push(renderer.info.render.calls);
        scene.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = 2;
      }
    }
    const terrainMorphPixels = [], terrainMorphDraws = [];
    const morphTerrainLoader = new OgreMaxLoader(); morphTerrainLoader.strict = true;
    let morphCompositeEnabled = false;
    const morphCompositeSource = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide });
    morphTerrainLoader.materials.set('morphComposite', morphCompositeSource);
    morphTerrainLoader.adapters.terrain = () => {
      const object = new THREE.Group(), objects = [];
      for (const color of [0x0000ff, 0xff0000, 0x00ff00]) {
        const positions = [], deltas = [];
        for (const centre of [-1, 1]) {
          for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
            positions.push(centre + x, 0, z); deltas.push(4, centre < 0 ? 0 : 2);
          }
        }
        const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        // Decoder storage variants must preserve the same per-vertex shader
        // contract. Nonzero offset/padding catches accidental packed addressing.
        const deltaAttribute = objects.length === 0 ? new THREE.Float16BufferAttribute(deltas.map(THREE.DataUtils.toHalfFloat), 2)
          : objects.length === 1 ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(deltas.flatMap((value, index) => index % 2 === 0 ? [999, value] : [value])), 3), 2, 1)
            : new THREE.Uint16BufferAttribute(deltas, 2);
        geometry.setAttribute('ogreTerrainDelta', deltaAttribute);
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); objects.push(mesh); object.add(mesh);
      }
      return { object, ...(morphCompositeEnabled ? { terrainComposite: objects.map(mesh => ({ mesh, origin: object, radius: 2, detail: mesh.material, composite: morphCompositeSource })) } : {}), terrainTree: { morph: true, root: {
        centre: new THREE.Vector3(), bounds: new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2)),
        radius: 2, attached: true, baseLod: 0, levels: [1, 2, 3], children: [], objects
      } } };
    };
    const morphScene = await morphTerrainLoader.parseAsync('<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="2"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>');
    const morphPerspective = new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100), morphOrthographic = new THREE.OrthographicCamera(-80 / 3, 80 / 3, 20, -20, 0.1, 100);
    for (const camera of [morphPerspective, morphOrthographic]) {
      camera.position.y = 20; camera.up.set(0, 0, -1); camera.lookAt(0, 0, 0); camera.userData.ogreViewport = { height: 40 }; camera.userData.ogreFovY = Math.PI / 2;
      for (const error of [2, 0, 2]) {
        morphScene.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = error;
        renderer.render(morphScene, camera); terrainMorphDraws.push(renderer.info.render.calls);
        const shiftedY = error === 0 ? 288 : 269;
        for (const [x, y] of [[308, 240], [332, 240], [308, shiftedY], [332, shiftedY]]) {
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); terrainMorphPixels.push(Array.from(sample));
        }
      }
    }
    // Keep geometry selection/morph fixed with height*bias = 40. Technique
    // distance is 396/bias: above XML 4^2 at bias 1, below it at bias 30.
    morphCompositeEnabled = true;
    const morphCompositeScene = await morphTerrainLoader.parseAsync('<scene><terrainGroup size="3" worldSize="2" tuningMaxPixelError="2" tuningCompositeMapDistance="4"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>');
    const terrainMorphCompositePixels = [], terrainMorphCompositeDraws = [], terrainMorphCompositeReuse = [];
    for (const camera of [morphPerspective, morphOrthographic]) {
      let firstVariant;
      for (const bias of [1, 30, 1]) {
        camera.userData.ogreLodBias = bias; camera.userData.ogreViewport.height = 40 / bias;
        renderer.render(morphCompositeScene, camera); terrainMorphCompositeDraws.push(renderer.info.render.calls);
        let selected; morphCompositeScene.traverse(mesh => { if (mesh.isMesh && mesh.visible) selected = mesh.material; });
        if (!firstVariant) firstVariant = selected;
        terrainMorphCompositeReuse.push(selected === firstVariant);
        for (const [x, y] of [[308, 240], [332, 240], [308, 269], [332, 269]]) {
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); terrainMorphCompositePixels.push(Array.from(sample));
        }
      }
    }
    const terrainMorphCompositeSourcePreserved = !morphCompositeSource.onBeforeCompile.toString().includes('ogreTerrain') && morphCompositeSource.color.getHex() === 0x00ff00;
    const terrainMorphIntegerPixels = [], terrainMorphIntegerDraws = [];
    morphCompositeScene.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = -2;
    for (const camera of [morphPerspective, morphOrthographic]) {
      renderer.render(morphCompositeScene, camera); terrainMorphIntegerDraws.push(renderer.info.render.calls);
      for (const [x, y] of [[308, 240], [332, 240], [308, 269], [332, 269]]) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); terrainMorphIntegerPixels.push(Array.from(sample));
      }
    }
    const morphShadowScene = await morphTerrainLoader.parseAsync('<scene><environment><shadows technique="textureadditive" farDistance="20"><shadowTextures size="512"/></shadows></environment><terrainGroup size="3" worldSize="2" tuningMaxPixelError="2" tuningCompositeMapDistance="4"><terrain x="0" y="0" dataFile="page"/></terrainGroup></scene>');
    const morphShadowLight = new THREE.DirectionalLight(); morphShadowLight.position.y = 20; morphShadowLight.castShadow = true;
    morphShadowScene.add(morphShadowLight, morphShadowLight.target);
    let morphShadowCalls = 0;
    morphShadowScene.traverse(mesh => { if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.onBeforeShadow = () => { morphShadowCalls++; };
    } });
    const terrainMorphShadowPixels = [], terrainMorphShadowSurfacePixels = [], terrainMorphShadowPasses = [];
    morphShadowScene.userData.configureOgreShadows(renderer, morphPerspective);
    for (const camera of [morphPerspective, morphOrthographic]) {
      for (const error of [2, 0, 2]) {
        morphShadowScene.getObjectByName('terrainGroup').userData.ogreTerrain.maxPixelError = error;
        morphShadowCalls = 0;
        renderer.render(morphShadowScene, camera);
        // Native renderer resets info after shadow rendering: measure its
        // separate shadow callback as well as the colour-pass draw counter.
        terrainMorphShadowPasses.push([renderer.info.render.calls, morphShadowCalls]);
        for (const [x, y] of [[308, 240], [332, 240], [308, error === 0 ? 288 : 269], [332, error === 0 ? 288 : 269]]) {
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          terrainMorphShadowSurfacePixels.push(Array.from(sample));
        }
        // Default caster has no TerrainTransform program: both unmorphed
        // X/Z islands remain in the map, even when visible clip-Y leaves it.
        for (const [x, y] of [[243, 256], [269, 256], [256, 256], [243, 288]]) {
          renderer.readRenderTargetPixels(morphShadowLight.shadow.map, x, y, 1, 1, sample);
          terrainMorphShadowPixels.push(Array.from(sample));
        }
      }
    }
    renderer.shadowMap.enabled = false;
    const distanceScene = await featureLoader.parseAsync('<scene><nodes><node><plane material="white" width="2" height="2" renderingDistance="5"><normal z="1"/></plane></node></nodes></scene>');
    const distanceCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 100);
    const distancePixels = [], distanceVisibility = [];
    for (const z of [3, 20, 3]) {
      distanceCamera.position.z = z;
      renderAtDistance(distanceScene, renderer, distanceCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      distancePixels.push(Array.from(sample));
      distanceScene.traverse(object => { if (object.isMesh) distanceVisibility.push(object.visible); });
    }
    featureLoader.materials.set('distanceRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    featureLoader.materials.set('distanceBlue', new THREE.MeshBasicMaterial({ color: 0x0000ff }));
    const entityDistanceScene = await featureLoader.parseAsync('<scene><nodes><node><entity meshFile="distance-pair.mesh" renderingDistance="5"/></node></nodes></scene>', '/test/distance.scene');
    entityDistanceScene.background = new THREE.Color(0x000000);
    const entityDistancePixels = [];
    for (const z of [20, 21]) {
      distanceCamera.position.z = z;
      renderAtDistance(entityDistanceScene, renderer, distanceCamera);
      const pixels = new Uint8Array(640 * 480 * 4);
      gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let red = 0, blue = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 200 && pixels[i + 2] < 20) red++;
        if (pixels[i + 2] > 200 && pixels[i] < 20) blue++;
      }
      entityDistancePixels.push({ red, blue, calls: renderer.info.render.calls });
    }
    featureLoader.materials.set('distanceGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
    featureLoader.materials.set('distanceYellow', new THREE.MeshBasicMaterial({ color: 0xffff00 }));
    const subentityScene = await featureLoader.parseAsync('<scene><nodes><node><entity meshFile="distance-pair.mesh"><subentities><subentity materialName="distanceGreen"/><subentity index="1" materialName="distanceYellow"/></subentities></entity></node></nodes></scene>', '/test/subentities.scene');
    subentityScene.background = new THREE.Color(0x000000);
    distanceCamera.position.z = 20;
    renderer.render(subentityScene, distanceCamera);
    const overridePixels = new Uint8Array(640 * 480 * 4);
    gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, overridePixels);
    const subentityOverridePixels = { green: 0, yellow: 0, red: 0, blue: 0 };
    for (let i = 0; i < overridePixels.length; i += 4) {
      const red = overridePixels[i] > 200, green = overridePixels[i + 1] > 200, blue = overridePixels[i + 2] > 200;
      if (green && !red && !blue) subentityOverridePixels.green++;
      if (green && red && !blue) subentityOverridePixels.yellow++;
      if (red && !green && !blue) subentityOverridePixels.red++;
      if (blue && !red && !green) subentityOverridePixels.blue++;
    }
    featureLoader.materials.set('depthRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    featureLoader.materials.set('depthGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
    const orthoScene = await featureLoader.parseAsync('<scene><camera name="ortho" type="orthographic" orthoWidth="4"><clipping near="1" far="0"/></camera><nodes><node name="farPlane"><position z="-150000"/><plane material="depthRed" width="2" height="2"><normal z="1"/></plane></node><node name="nearPlane"><position z="-100000"/><plane material="depthGreen" width="2" height="2"><normal z="1"/></plane></node></nodes></scene>');
    const orthoPixels = [];
    for (const z of [-100000, -175000, -300000]) {
      orthoScene.getObjectByName('nearPlane').position.z = z;
      if (z === -300000) orthoScene.getObjectByName('farPlane').position.z = -250000;
      renderer.render(orthoScene, orthoScene.getObjectByName('ortho'));
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      orthoPixels.push(Array.from(sample));
    }
    const skeletonRepeatPixels = [], skeletonRepeatDraws = [];
    for (const orthographic of [false, true]) for (const rebased of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('repeatGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
      const assignments = `<boneassignments>${[0, 1, 2].map(index => `<vertexboneassignment vertexindex="${index}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const mesh = `<mesh><submeshes>${repeatedPoseGeometry.replace('</submesh>', assignments + '</submesh>')}</submeshes><skeletonlink name="repeat.skeleton"/></mesh>`;
      const bone = '<bone id="0" name="repeatBone"><position x="0" y="0"/><position x="3" y="2"/><rotation angle="0"><axis z="1"/></rotation><rotation angle="1.5707963267948966"><axis z="1"/></rotation><scale factor="1"/><scale factor="3"/></bone>';
      const keys = [0, 1].map(time => `<keyframe time="${time}"><translate y="${time + 0.5}"/><translate y="${time + 1.5}"/><rotate angle="0"><axis z="1"/></rotate><rotate angle="1.5707963267948966"><axis z="1"/></rotate><scale factor="${1 + time}"/><scale factor="${3 + time}"/></keyframe>`).join('');
      loader.adapters.resourceLocation = () => new Map([['repeat.mesh.xml', mesh], ['repeat.skeleton.xml', `<skeleton><bones>${bone}</bones><animations><animation name="first" length="1">${rebased ? '<baseinfo/>' : ''}<tracks><track bone="repeatBone"><keyframes>${keys}</keyframes></track></tracks></animation></animations></skeleton>`]]);
      const scene = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="repeat.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="repeat.mesh"><boneAttachments><boneAttachment bone="repeatBone"><position x="-1"/><plane width="0.15" height="0.15" material="repeatGreen"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
      scene.traverse(object => { if (object.isSkinnedMesh) { object.material = new THREE.MeshBasicMaterial({ color: 0xff0000 }); object.frustumCulled = false; } });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(scene), action = mixer.clipAction(scene.animations.find(c => c.name === 'first'));
      const read = (y, scale) => {
        renderer.render(scene, camera);
        for (const [x, row] of [[320, y], [320 - 80 * scale, y], [600, 40]]) { gl.readPixels(x, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); skeletonRepeatPixels.push(Array.from(sample)); }
        skeletonRepeatDraws.push(renderer.info.render.calls);
      };
      read(240, 1); action.play(); action.paused = true;
      for (const time of [0, 0.5, 1, 0.5]) { action.time = time; mixer.update(0); read(240 + 80 * (time + (rebased ? 0 : 0.5)), 1 + time); }
    }
    const zeroSkeletonPixels = [], zeroSkeletonDraws = [];
    for (const orthographic of [false, true]) for (const duration of [0, 1]) for (const mode of ['average', 'cumulative']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('noopGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
      const assignments = `<boneassignments>${[0, 1, 2].map(index => `<vertexboneassignment vertexindex="${index}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const mesh = `<mesh><submeshes>${repeatedPoseGeometry.replace('</submesh>', assignments + '</submesh>')}</submeshes><skeletonlink name="noop.skeleton"/></mesh>`;
      const skeleton = `<skeleton blendmode="${mode}"><bones><bone id="0" name="noopBone"><position x="0" y="0" z="0"/></bone></bones><animations><animation name="noop" length="${duration}"><tracks><track bone="noopBone"><keyframes/></track></tracks></animation><animation name="move" length="1"><tracks><track bone="noopBone"><keyframes><keyframe time="0"><translate y="1"/></keyframe></keyframes></track></tracks></animation></animations></skeleton>`;
      loader.adapters.resourceLocation = () => new Map([['noop.mesh.xml', mesh], ['noop.skeleton.xml', skeleton]]);
      const scene = await loader.parseAsync(`<scene><resourceLocations><resourceLocation name="noop.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="noop.mesh" skeletonAnimationBlendMode="${mode}"><boneAttachments><boneAttachment bone="noopBone"><position x="-1"/><plane width="0.15" height="0.15" material="noopGreen"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>`);
      let apply;
      scene.traverse(object => { if (object.isSkinnedMesh) { object.material = new THREE.MeshBasicMaterial({ color: 0xff0000 }); object.frustumCulled = false; } if (object.userData.applyOgreSkeletonAnimations) apply = object.userData.applyOgreSkeletonAnimations; });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = y => {
        renderer.render(scene, camera);
        for (const [x, row] of [[320, y], [240, y], [600, 40]]) { gl.readPixels(x, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); zeroSkeletonPixels.push(Array.from(sample)); }
        zeroSkeletonDraws.push(renderer.info.render.calls);
      };
      read(240);
      const mixer = new THREE.AnimationMixer(scene), action = mixer.clipAction(scene.animations.find(clip => clip.name === 'noop')); action.play(); action.paused = true;
      for (const time of [0, 0.5, 1, 0.5]) { action.time = time; mixer.update(0); read(240); }
      mixer.stopAllAction();
      for (const [states, y] of [[[{ name: 'move', time: 0, weight: 1 }, { name: 'noop', time: 0.5, weight: 1 }], mode === 'average' ? 280 : 320], [[{ name: 'noop', time: 0.5, weight: 1 }], 240], [[{ name: 'move', time: 0, weight: 1 }], 320], [[], 240]]) { apply(states); read(y); }
    }
    for (const orthographic of [false, true]) for (const duration of [0, 1]) for (const rebased of [false, true]) for (const order of ['plain', 'forward', 'reverse']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('boundsGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
      const assignments = `<boneassignments>${[0, 1, 2].map(index => `<vertexboneassignment vertexindex="${index}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const rows = order === 'plain' ? [[0, 0], [2, 2]] : [[1, 1], [-1, -1], [0.5, 0.5], [0, 0], [0.5, 1.5], [2, 2]];
      if (order === 'reverse') rows.reverse();
      const keys = rows.map(([time, y]) => `<keyframe time="${time}"><translate y="${y}"/></keyframe>`).join('');
      loader.adapters.resourceLocation = () => new Map([
        ['bounds.mesh.xml', `<mesh><submeshes>${repeatedPoseGeometry.replace('</submesh>', assignments + '</submesh>')}</submeshes><skeletonlink name="bounds.skeleton"/></mesh>`],
        ['bounds.skeleton.xml', `<skeleton><bones><bone id="0" name="boundsBone"><position x="0"/></bone></bones><animations><animation name="bounds" length="${duration}">${rebased ? `<baseinfo basekeyframetime="${duration}"/>` : ''}<tracks><track bone="boundsBone"><keyframes>${keys}</keyframes></track></tracks></animation></animations></skeleton>`]
      ]);
      const scene = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="bounds.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="bounds.mesh"><boneAttachments><boneAttachment bone="boundsBone"><position x="-1"/><plane width="0.15" height="0.15" material="boundsGreen"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
      scene.traverse(object => { if (object.isSkinnedMesh) { object.material = new THREE.MeshBasicMaterial({ color: 0xff0000 }); object.frustumCulled = false; } });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(scene), clip = scene.animations.find(value => value.name === 'bounds'), action = mixer.clipAction(clip).play(); action.paused = true;
      if (clip.duration !== duration) throw new Error('Keys must not extend skeleton clip duration');
      for (const time of [0, duration / 2, duration * 0.75, duration, 0]) {
        action.time = time; mixer.update(0); renderer.render(scene, camera);
        const displacement = order === 'plain' || time === 0 || time === 1 ? time : time === 0.5 ? (order === 'reverse' ? 1.5 : 0.5) : (order === 'reverse' ? 0.75 : 1.25);
        const row = 240 + 80 * (displacement - (rebased ? duration : 0));
        for (const [x, y] of [[320, row], [240, row], [600, 40]]) { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); zeroSkeletonPixels.push(Array.from(sample)); }
        zeroSkeletonDraws.push(renderer.info.render.calls);
      }
    }
    for (const mode of ['average', 'cumulative']) for (const orthographic of [false, true]) for (const duration of [0, 1]) for (const linked of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('wrapGreen', new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
      const assignments = `<boneassignments>${[0, 1, 2].map(index => `<vertexboneassignment vertexindex="${index}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const animation = `<animations><animation name="wrap" length="${duration}"><tracks><track bone="${linked ? 'source' : 'wrapBone'}"><keyframes>${[0, 1, 2].map(time => `<keyframe time="${time}"><translate y="${time / 2}"/></keyframe>`).join('')}</keyframes></track></tracks></animation></animations>`;
      loader.adapters.resourceLocation = () => new Map([
        ['wrap.mesh.xml', `<mesh><submeshes>${repeatedPoseGeometry.replace('</submesh>', assignments + '</submesh>')}</submeshes><skeletonlink name="wrap.skeleton"/></mesh>`],
        ['wrap.skeleton.xml', `<skeleton blendmode="${mode}"><bones><bone id="0" name="wrapBone"><position x="0"/></bone></bones>${linked ? '<animationlinks><animationlink skeletonName="wrapSource.skeleton" scale="2"/></animationlinks>' : animation}</skeleton>`],
        ['wrapSource.skeleton.xml', `<skeleton><bones><bone id="0" name="source"><position x="0"/></bone></bones>${animation}</skeleton>`]
      ]);
      const scene = await loader.parseAsync(`<scene><resourceLocations><resourceLocation name="wrap.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="wrap.mesh" skeletonAnimationBlendMode="${mode}"><boneAttachments><boneAttachment bone="wrapBone"><position x="-1"/><plane width="0.15" height="0.15" material="wrapGreen"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>`);
      let apply;
      scene.traverse(object => { if (object.isSkinnedMesh) { object.material = new THREE.MeshBasicMaterial({ color: 0xff0000 }); object.frustumCulled = false; } if (object.userData.applyOgreSkeletonAnimations) apply = object.userData.applyOgreSkeletonAnimations; });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const [time, positive, zero] of [[0.5, 0.25, 0.25], [1, 0.5, 0.5], [1.5, 0.25, 0.75], [2, 0, 1], [16777216.25, 0, 1], [0.5, 0.25, 0.25]]) {
        apply([{ name: 'wrap', time, weight: 0.5 }]); renderer.render(scene, camera);
        const row = 240 + 80 * (duration ? positive : zero) * (linked ? 2 : 1) * 0.5;
        for (const [x, y] of [[320, row], [240, row], [600, 40]]) { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); zeroSkeletonPixels.push(Array.from(sample)); }
        zeroSkeletonDraws.push(renderer.info.render.calls);
      }
    }
    const emptyNodePixels = [], emptyNodeDraws = [];
    for (const dialect of ['ogremax', 'dotscene']) for (const orthographic of [false, true]) for (const duration of [0, 1]) for (const enabled of [false, true]) {
      const loader = new OgreMaxLoader(); loader.sceneDialect = dialect;
      loader.materials.set('emptyRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const scene = await loader.parseAsync(`<scene><nodes><node name="emptyTarget"><plane width="0.15" height="0.15" material="emptyRed"><normal z="1"/></plane><animations><animation name="noop" length="${duration}" enable="${enabled}" loop="true"/></animations></node></nodes></scene>`);
      const target = scene.getObjectByName('emptyTarget'), action = scene.userData.ogreAnimationActions.get(scene.animations[0].uuid); action.paused = true;
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = y => {
        renderer.render(scene, camera);
        for (const row of [y, 40]) { gl.readPixels(320, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); emptyNodePixels.push(Array.from(sample)); }
        emptyNodeDraws.push(renderer.info.render.calls);
      };
      read(240);
      target.position.y = 1; scene.userData.updateOgre(0); read(enabled ? 240 : 320);
      action.reset().play(); action.paused = true; action.setEffectiveWeight(0); target.position.y = 2; scene.userData.updateOgre(0); read(240);
      action.enabled = false; target.position.y = 1; scene.userData.updateOgre(0); read(320);
      action.enabled = true; scene.userData.updateOgre(0); read(240);
      scene.userData.disposeOgreAnimations(); target.position.y = 1; scene.userData.updateOgre(1); read(320);
    }
    const sharedNodePixels = [], sharedNodeDraws = [];
    for (const model of [false, true]) for (const orthographic of [false, true]) for (const reverse of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('sharedRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const first = '<animation name="shared" length="1" interpolationMode="linear" enable="true" loop="true"><keyframe time="0"><translation x="1"/><scale factor="2"/></keyframe></animation>';
      const second = '<animation name="shared" length="5" interpolationMode="spline" enable="false" loop="false"><keyframe time="0"><translation x="2"/><scale factor="3"/></keyframe></animation>';
      const body = `<plane width="0.1" height="0.1" material="sharedRed"><normal z="1"/></plane><animations>${reverse ? second + first : first + second}</animations>`;
      const source = model ? `<model name="target">${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`;
      const imported = await loader.parseAsync(source), scene = model ? new THREE.Scene() : imported;
      if (model) scene.add(imported);
      const target = model ? imported : imported.getObjectByName('target'), clip = imported.animations[0], action = imported.userData.ogreAnimationActions.get(clip.uuid);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const displacement = model ? (reverse ? 2 : 1) : 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const column of [320 + 80 * x, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      };
      imported.userData.updateOgre(0);
      read(reverse ? 0 : displacement);
      action.reset().play(); action.paused = true;
      for (const weight of [0.5, 1, 0.5]) { action.setEffectiveWeight(weight); imported.userData.updateOgre(0); read(displacement * weight); }
      action.enabled = false; target.position.x = -1; imported.userData.updateOgre(0); read(-1);
      action.enabled = true; action.setEffectiveWeight(1); imported.userData.updateOgre(0); read(displacement);
    }
    for (const orthographic of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = 'dotscene';
      loader.materials.set('sharedRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const animation = '<animation name="unique" length="1" enable="true" loop="true" interpolationMode="linear" rotationInterpolationMode="linear"><keyframe time="0"><position x="1"/></keyframe></animation>';
      for (const nodes of [
        `<node><animations>${animation + animation}</animations></node>`,
        `<node><animations>${animation}</animations></node><node><animations>${animation}</animations></node>`
      ]) {
        let rejected = false;
        try { await loader.parseAsync(`<scene><nodes>${nodes}</nodes></scene>`); }
        catch (error) { rejected = error.code === 'E_FORMAT' && error.message === '[E_FORMAT] Duplicate scene animation name unique'; }
        if (!rejected) throw new Error('DotScene duplicate animation must reject before rendering');
      }
      const scene = await loader.parseAsync(`<scene><nodes><node name="target"><plane width="0.1" height="0.1" material="sharedRed"><normal z="1"/></plane><animations>${animation}</animations></node></nodes></scene>`);
      const target = scene.getObjectByName('target'), action = scene.userData.ogreAnimationActions.get(scene.animations[0].uuid);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const column of [320 + 80 * x, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      };
      scene.userData.updateOgre(0);
      read(1); action.stop(); target.position.x = -1; scene.userData.updateOgre(0); read(-1);
      action.reset().play(); scene.userData.updateOgre(0); read(1);
    }
    for (const kind of ['ogremax', 'dotscene', 'model']) for (const orthographic of [false, true]) for (const duration of [0, 1]) for (const order of ['plain', 'forward', 'reverse']) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
      loader.materials.set('boundsRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const rows = order === 'plain' ? [[0, 0], [2, 2]] : [[1, 1], [-1, -1], [0.5, 0.5], [0, 0], [0.5, 1.5], [2, 2]];
      if (order === 'reverse') rows.reverse();
      const animation = `<animation name="bounds" length="${duration}" enable="true" loop="false" interpolationMode="linear">${rows.map(([time, x]) => `<keyframe time="${time}"><position x="${x}"/></keyframe>`).join('')}</animation>`;
      const body = `<plane width="0.1" height="0.1" material="boundsRed"><normal z="1"/></plane><animations>${kind === 'ogremax' ? `<animation name="bounds" length="${duration}" enable="true" loop="false" interpolationMode="linear"/>` : ''}${animation}</animations>`;
      const imported = await loader.parseAsync(kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node>${body}</node></nodes></scene>`);
      const scene = kind === 'model' ? new THREE.Scene() : imported; if (kind === 'model') scene.add(imported);
      const clip = imported.animations[0], action = imported.userData.ogreAnimationActions.get(clip.uuid); action.paused = true;
      if (clip.duration !== duration) throw new Error('Keys must not extend scene/model clip duration');
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const time of [0, duration / 2, duration * 0.75, duration, 0]) {
        action.time = time; imported.userData.updateOgre(0); renderer.render(scene, camera);
        const displacement = order === 'plain' || time === 0 || time === 1 ? time : time === 0.5 ? (order === 'reverse' ? 1.5 : 0.5) : (order === 'reverse' ? 0.75 : 1.25);
        for (const column of [320 + 80 * displacement, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      }
    }
    for (const kind of ['ogremax', 'dotscene', 'model', 'skeleton', 'pose', 'morph']) for (const orthographic of [false, true]) for (const reverse of [false, true]) for (const duration of [1 + 2 ** -25, 1e-100]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
      loader.materials.set('clockRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const rows = [[1 + 2 ** -25, 2], [1, 1]]; if (reverse) rows.reverse();
      const positions = Array.from(new DOMParser().parseFromString(repeatedPoseGeometry, 'application/xml').getElementsByTagName('position'), position => ['x', 'y', 'z'].map(axis => Number(position.getAttribute(axis))));
      const keys = rows.map(([time, value]) => `<keyframe time="${time}">${kind === 'pose' ? `<poseref poseindex="0" influence="${value}"/>` : kind === 'morph' ? positions.map(([x, y, z]) => `<position x="${x}" y="${y + value}" z="${z}"/>`).join('') : `<${kind === 'skeleton' ? 'translate' : 'position'} y="${value}"/>`}</keyframe>`).join('');
      const tracked = ['skeleton', 'pose', 'morph'].includes(kind);
      const animation = `<animation name="clock" length="${duration}"${tracked ? '' : ' enable="true" interpolationMode="linear"'}>${tracked ? `<tracks><track ${kind === 'skeleton' ? 'bone="clockBone"' : `target="submesh" type="${kind}"`}><keyframes>${keys}</keyframes></track></tracks>` : keys}</animation>`;
      const animations = `<animations>${animation}</animations>`;
      let imported;
      if (kind === 'skeleton') {
        const assignments = `<boneassignments>${[0, 1, 2].map(index => `<vertexboneassignment vertexindex="${index}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
        loader.adapters.resourceLocation = () => new Map([
          ['clock.mesh.xml', `<mesh><submeshes>${repeatedPoseGeometry.replace('</submesh>', assignments + '</submesh>')}</submeshes><skeletonlink name="clock.skeleton"/></mesh>`],
          ['clock.skeleton.xml', `<skeleton><bones><bone id="0" name="clockBone"><position x="0"/></bone></bones>${animations}</skeleton>`]
        ]);
        imported = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="clock.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="clock.mesh"/></node></nodes></scene>');
      } else if (kind === 'pose' || kind === 'morph') imported = await loader.parseAsync(`<mesh><submeshes>${repeatedPoseGeometry}</submeshes>${kind === 'pose' ? repeatedPoseOffsets : ''}${animations}</mesh>`);
      else {
        const body = `<plane width="0.1" height="0.1" material="clockRed"><normal z="1"/></plane>${animations}`;
        imported = await loader.parseAsync(kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node>${body}</node></nodes></scene>`);
      }
      imported.traverse(object => { if (object.isMesh) { object.material = new THREE.MeshBasicMaterial({ color: 0xff0000 }); object.frustumCulled = false; } });
      const scene = imported.isScene ? imported : new THREE.Scene(); if (scene !== imported) scene.add(imported);
      const clip = imported.animations[0];
      if (clip.duration !== Math.fround(duration) || !(clip.tracks[0].times instanceof Float32Array) || clip.tracks[0].times.some(time => time !== 1)) throw new Error('XML animation clocks must use source Float32');
      const mixer = tracked ? new THREE.AnimationMixer(imported) : imported.userData.ogreAnimationMixer;
      const action = tracked ? mixer.clipAction(clip).play() : imported.userData.ogreAnimationActions.get(clip.uuid); action.paused = true;
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const time of [0, clip.duration, 0]) {
        action.time = time; if (tracked) mixer.update(0); else imported.userData.updateOgre(0);
        renderer.render(scene, camera);
        for (const row of [240 + 80 * (reverse ? 1 : 2), 40]) { gl.readPixels(320, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      }
    }
    for (const kind of ['ogremax', 'dotscene', 'model']) for (const orthographic of [false, true]) for (const loop of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
      loader.materials.set('accumulateRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const body = `<plane width="0.1" height="0.1" material="accumulateRed"><normal z="1"/></plane><animations><animation name="clock" length="1" interpolationMode="linear" enable="true" loop="${loop}"><keyframe time="0"><position x="0"/></keyframe><keyframe time="1"><position x="1"/></keyframe></animation></animations>`;
      const imported = await loader.parseAsync(kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`);
      const scene = kind === 'model' ? new THREE.Scene() : imported; if (kind === 'model') scene.add(imported);
      const target = kind === 'model' ? imported : imported.getObjectByName('target'), action = imported.userData.ogreAnimationActions.get(imported.animations[0].uuid);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const column of [320 + 80 * x, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      };
      let expected = 0;
      for (let i = 0; i < 10; i++) { expected = Math.fround(expected + Math.fround(0.1)); expected = loop ? Math.fround(expected % 1) : Math.min(1, expected); imported.userData.updateOgre(0.1); }
      if (action.time !== expected) throw new Error('XML action clock must accumulate source Float32'); read(expected);
      action.reset().play(); action.setEffectiveTimeScale(-1); imported.userData.updateOgre(0.1); read(loop ? Math.fround(1 - Math.fround(0.1)) : 0);
      target.position.x = -1; action.time = NaN; const clock = imported.userData.ogreAnimationMixer.time; let rejected = false;
      try { imported.userData.updateOgre(0.1); } catch (error) { rejected = error.code === 'E_RANGE'; }
      if (!rejected || imported.userData.ogreAnimationMixer.time !== clock || !Number.isNaN(action.time)) throw new Error('Clock failure must restore owned action/mixer state'); read(-1);
      action.reset().play(); action.setEffectiveTimeScale(1); imported.userData.updateOgre(0.1); read(Math.fround(0.1));
      imported.userData.disposeOgreAnimations(); target.position.x = -1; imported.userData.updateOgre(1); read(-1);
    }
    for (const kind of ['ogremax', 'dotscene', 'model']) for (const orthographic of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
      loader.materials.set('endpointRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const body = '<plane width="0.1" height="0.1" material="endpointRed"><normal z="1"/></plane><animations><animation name="once" length="1" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"><position x="0"/></keyframe><keyframe time="1"><position x="1"/></keyframe></animation></animations>';
      const imported = await loader.parseAsync(kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`);
      const scene = kind === 'model' ? new THREE.Scene() : imported; if (kind === 'model') scene.add(imported);
      const action = imported.userData.ogreAnimationActions.get(imported.animations[0].uuid), events = []; let pause = false;
      imported.userData.ogreAnimationMixer.addEventListener('finished', event => { events.push([event.action.time, event.action.paused]); if (pause) event.action.paused = true; });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const column of [320 + 80 * x, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      };
      imported.userData.updateOgre(1); read(1);
      imported.userData.updateOgre(0.5); read(1);
      if (action.paused || !action.enabled || events.length !== 1 || events[0][1]) throw new Error('XML endpoint must hold enabled without native auto-pause/repeated finish');
      action.setEffectiveTimeScale(-1); imported.userData.updateOgre(0.25); read(0.75);
      imported.userData.updateOgre(1); read(0);
      pause = true; action.setEffectiveTimeScale(1); imported.userData.updateOgre(2); read(1);
      imported.userData.updateOgre(0.25); read(1);
      if (!action.paused || events.length !== 3) throw new Error('Listener-requested pause must remain authoritative');
      action.paused = false; action.setEffectiveTimeScale(-1); imported.userData.updateOgre(0.25); read(0.75);
    }
    for (const kind of ['ogremax', 'dotscene', 'model']) for (const orthographic of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true; loader.sceneDialect = kind === 'dotscene' ? 'dotscene' : 'ogremax';
      loader.materials.set('preflightRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const animation = name => `<animation name="${name}" length="1" enable="true" loop="false" interpolationMode="linear"><keyframe time="0"/><keyframe time="1"><position x="1"/></keyframe></animation>`;
      const body = `<plane width="0.1" height="0.1" material="preflightRed"><normal z="1"/></plane><animations>${animation('first')}${animation('second')}</animations>`;
      const imported = await loader.parseAsync(kind === 'model' ? `<model>${body}</model>` : `<scene><nodes><node name="target">${body}</node></nodes></scene>`);
      const scene = kind === 'model' ? new THREE.Scene() : imported; if (kind === 'model') scene.add(imported);
      const target = kind === 'model' ? imported : imported.getObjectByName('target'), [first, second] = imported.userData.ogreAnimationActions.values();
      const mixer = imported.userData.ogreAnimationMixer; let events = 0;
      mixer.addEventListener('finished', () => { events++; });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const column of [320 + 80 * x, 40]) { gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); sharedNodePixels.push(Array.from(sample)); }
        sharedNodeDraws.push(renderer.info.render.calls);
      };
      for (const [field, invalid, code] of [['time', NaN, 'E_RANGE'], ['weight', -1, 'E_FORMAT']]) {
        second[field] = invalid; target.position.x = -1; let rejected = false;
        try { imported.userData.updateOgre(1); } catch (error) { rejected = error.code === code; }
        if (!rejected || events || first.time !== 0 || mixer.time !== 0) throw new Error('Invalid active state must reject before finish events');
        read(-1); second[field] = field === 'time' ? 0 : 1;
      }
      imported.userData.updateOgre(1);
      if (events !== 2) throw new Error('Corrected XML states must finish exactly once each'); read(2);
      imported.userData.updateOgre(1); if (events !== 2) throw new Error('Recovered endpoints must hold without new events'); read(2);
    }
    for (const orthographic of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      const sub = x => `<submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="${x - 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x + 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x}" y="0.1" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh>`;
      const imported = await loader.parseAsync(`<mesh><submeshes>${sub(-1)}${sub(1)}</submeshes><submeshnames><submeshname name="moved" index="0"/><submeshname name="alias" index="0"/><submeshname name="moved" index="1"/><submeshname name="__proto__" index="0"/><submeshname name="" index="1"/></submeshnames></mesh>`);
      const red = new THREE.MeshBasicMaterial({ color: 0xff0000 }), green = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
      getOgreSubMesh(imported, 'alias').material = red; getOgreSubMesh(imported, 'moved').material = green;
      if (getOgreSubMesh(imported, '__proto__') !== getOgreSubMesh(imported, 'alias') || getOgreSubMesh(imported, '') !== getOgreSubMesh(imported, 'moved')) throw new Error('Source submesh aliases must resolve actual renderables');
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const scene = new THREE.Scene(); scene.add(imported);
      const read = () => {
        renderer.render(scene, camera);
        for (const x of [-1, 1]) { gl.readPixels(320 + 80 * x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample); const pixel = Array.from(sample); if (pixel.join() !== (x === -1 ? '255,0,0,255' : '0,255,0,255')) throw new Error('Named XML submesh materials must render at source alias targets'); }
        if (renderer.info.render.calls !== 2) throw new Error('Named submeshes must preserve separate renderables');
      };
      read();
      const copy = imported.clone(); scene.remove(imported); scene.add(copy);
      copy.userData.ogreSubMeshNames.alias = 1;
      if (getOgreSubMesh(copy, 'alias') !== getOgreSubMesh(copy, 'moved') || getOgreSubMesh(imported, 'alias') === getOgreSubMesh(imported, 'moved')) throw new Error('Cloned alias tables must be independent');
      read();
      scene.remove(copy); scene.add(imported); read();
    }
    for (const orthographic of [false, true]) for (const shared of [false, true]) for (const repeated of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('rationalRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const entries = repeated ? [[0, 1], [0, 1], [1, 2]] : [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]];
      const assignments = `<boneassignments>${[0, 1, 2].flatMap(vertex => entries.map(([bone, weight]) => `<vertexboneassignment vertexindex="${vertex}" boneindex="${bone}" weight="${weight}"/>`)).join('')}</boneassignments>`;
      const geometry = '<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.1" y="-0.1" z="0"/></vertex><vertex><position x="0.1" y="-0.1" z="0"/></vertex><vertex><position x="0" y="0.1" z="0"/></vertex></vertexbuffer></geometry>';
      const faces = '<faces count="1"><face v1="0" v2="1" v3="2"/></faces>';
      const mesh = `<mesh>${shared ? geometry.replaceAll('geometry', 'sharedgeometry') + assignments : ''}<submeshes><submesh usesharedvertices="${shared}" material="rationalRed">${shared ? '' : geometry + assignments}${faces}</submesh></submeshes><skeletonlink name="rational.skeleton"/></mesh>`;
      loader.adapters.resourceLocation = () => new Map([
        ['rational.mesh.xml', mesh],
        ['rational.skeleton.xml', `<skeleton><bones>${[0, 1, 2, 3, 4].map(i => `<bone id="${i}" name="rational${i}"><position x="0" y="0" z="0"/></bone>`).join('')}</bones></skeleton>`]
      ]);
      const scene = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="rational.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="rational.mesh"/></node></nodes></scene>');
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const moved of [true, false, true]) {
        for (let i = 0; i < 5; i++) scene.getObjectByName(`rational${i}`).position.x = moved ? i : 0;
        const expected = moved ? (repeated ? 0.5 : 2.5) : 0;
        renderer.render(scene, camera);
        for (const [x, colour] of [[320 + 80 * expected, '255,0,0,255'], [40, '0,0,0,255']]) {
          gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Source repeated/tied XML bone assignments must drive weighted skinning and recovery');
        }
        if (renderer.info.render.calls !== 1) throw new Error('Rationalised skinning must preserve one draw');
      }
    }
    for (const orthographic of [false, true]) for (const flag of [undefined, 'false', 'true']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      const geometry = x => `<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="${x - 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x + 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x}" y="0.1" z="0"/></vertex></vertexbuffer></geometry>`;
      const poseTarget = flag === 'true' ? 'mesh' : 'submesh', expected = flag === 'true' ? -1 : 1;
      const source = `<mesh>${geometry(-1).replaceAll('geometry', 'sharedgeometry')}<submeshes><submesh${flag === undefined ? '' : ` usesharedvertices="${flag}"`}>${geometry(1)}<faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><poses><pose target="${poseTarget}" index="0">${[0, 1, 2].map(i => `<poseoffset index="${i}" x="0.5" y="0" z="0"/>`).join('')}</pose></poses><animations><animation name="selection" length="1"><tracks><track target="${poseTarget}" index="0" type="pose"><keyframes><keyframe time="0"><poseref poseindex="0" influence="1"/></keyframe></keyframes></track></tracks></animation></animations></mesh>`;
      const imported = await loader.parseAsync(source); imported.children[0].material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const scene = new THREE.Scene(); scene.add(imported);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const [column, colour] of [[320 + 80 * x, '255,0,0,255'], [40, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Source shared/dedicated defaults must select the correct geometry and pose target');
        }
        if (renderer.info.render.calls !== 1) throw new Error('Mesh selection must retain one draw');
      };
      read(expected);
      const mixer = new THREE.AnimationMixer(imported); mixer.clipAction(imported.animations[0]).play(); mixer.update(0); read(expected + 0.5);
      mixer.stopAllAction(); read(expected);
      mixer.clipAction(imported.animations[0]).play(); mixer.update(0); read(expected + 0.5);
    }
    for (const orthographic of [false, true]) for (const type of ['pose', 'morph']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      const geometry = x => `<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="${x - 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x + 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x}" y="0.1" z="0"/></vertex></vertexbuffer></geometry>`;
      const offsets = (poseindex, x) => `<pose target="${poseindex === 0 ? 'mesh' : 'submesh'}" index="0">${[0, 1, 2].map(i => `<poseoffset index="${i}" x="${x}" y="0" z="0"/>`).join('')}</pose>`;
      const dormantFrames = type === 'pose' ? '<poseref poseindex="0" influence="1"/>' : '<position x="2.9" y="-0.1" z="0"/><position x="3.1" y="-0.1" z="0"/><position x="3" y="0.1" z="0"/>';
      const source = `<mesh>${geometry(-1).replaceAll('geometry', 'sharedgeometry')}<submeshes><submesh>${geometry(1)}<faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><poses>${offsets(0, 4)}${offsets(1, 0.5)}</poses><animations><animation name="dormant" length="1"><tracks><track target="mesh" type="${type}"><keyframes><keyframe time="0">${dormantFrames}</keyframe></keyframes></track></tracks></animation><animation name="visible" length="1"><tracks><track target="submesh" index="0" type="pose"><keyframes><keyframe time="0"><poseref poseindex="1" influence="1"/></keyframe></keyframes></track></tracks></animation></animations></mesh>`;
      const imported = await loader.parseAsync(source);
      if (imported.children.length !== 1 || imported.animations[0].tracks.length || !imported.userData.ogreDormantSharedVertexData) throw new Error('Dormant shared data must not introduce a renderable or missing binding');
      imported.children[0].material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const scene = new THREE.Scene(); scene.add(imported);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const read = x => {
        renderer.render(scene, camera);
        for (const [column, colour] of [[320 + 80 * x, '255,0,0,255'], [560, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Dormant shared pose/morph data must not deform or draw alongside dedicated geometry');
        }
        if (renderer.info.render.calls !== 1) throw new Error('Dormant shared animation must preserve one draw');
      };
      read(1);
      const mixer = new THREE.AnimationMixer(imported); mixer.clipAction(imported.animations[0]).play(); mixer.update(0.5); read(1);
      mixer.clipAction(imported.animations[1]).play(); mixer.update(0.25); read(1.5);
      mixer.stopAllAction(); read(1);
    }
    for (const orthographic of [false, true]) for (const useShared of [false, true]) for (const weighted of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('ownershipRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const geometry = x => `<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="${x - 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x + 0.1}" y="-0.1" z="0"/></vertex><vertex><position x="${x}" y="0.1" z="0"/></vertex></vertexbuffer></geometry>`;
      const weights = `<boneassignments>${[0, 1, 2].map(i => `<vertexboneassignment vertexindex="${i}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const rootWeights = useShared && weighted ? weights : '<boneassignments/>';
      const privateWeights = !useShared && weighted ? weights : '<boneassignments/>';
      const good = `<mesh>${useShared ? geometry(-1).replaceAll('geometry', 'sharedgeometry') : ''}${rootWeights}<submeshes><submesh usesharedvertices="${useShared}" material="ownershipRed">${useShared ? '' : geometry(1)}<faces count="1"><face v1="0" v2="1" v3="2"/></faces>${privateWeights}</submesh></submeshes>${weighted ? '<skeletonlink name="ownership.skeleton"/>' : ''}</mesh>`;
      let source = useShared ? good.replace('<faces count="1">', weights + '<faces count="1">') : good;
      loader.adapters.resourceLocation = () => new Map([
        ['ownership.mesh.xml', source],
        ['ownership.skeleton.xml', '<skeleton><bones><bone id="0" name="ownershipBone"><position x="0" y="0" z="0"/></bone></bones></skeleton>']
      ]);
      const sceneXML = '<scene><resourceLocations><resourceLocation name="ownership.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="ownership.mesh"/></node></nodes></scene>';
      if (useShared) {
        let rejected = false; try { await loader.parseAsync(sceneXML); } catch (error) { rejected = error.code === 'E_FORMAT'; }
        if (!rejected) throw new Error('Shared private bone entries must reject, not override root ownership');
        source = good;
      }
      const scene = await loader.parseAsync(sceneXML); let object;
      scene.traverse(candidate => { if (candidate.userData.materialSlot === 0) object = candidate; });
      if (!!object.isSkinnedMesh !== weighted || object.geometry.hasAttribute('skinWeight') !== weighted) throw new Error('Empty XML bone blocks must not create skin attributes');
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const moved of [false, true, false]) {
        (weighted ? scene.getObjectByName('ownershipBone') : object).position.x = moved ? 1 : 0;
        const expected = (useShared ? -1 : 1) + (moved ? 1 : 0);
        renderer.render(scene, camera);
        for (const [column, colour] of [[320 + 80 * expected, '255,0,0,255'], [40, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Source bone ownership and empty containers must preserve rendered rest/motion/recovery');
        }
        if (renderer.info.render.calls !== 1) throw new Error('Bone ownership must preserve one draw');
      }
    }
    for (const orthographic of [false, true]) for (const useShared of [false, true]) for (const tag of ['vertexboneassignment', 'boneassignment']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('absentWeightRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const geometry = '<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.1" y="-0.1" z="0"/></vertex><vertex><position x="0.1" y="-0.1" z="0"/></vertex><vertex><position x="0" y="0.1" z="0"/></vertex></vertexbuffer></geometry>';
      const weights = `<boneassignments>${[0, 1, 2].map(i => `<${tag} vertexindex="${i}" boneindex="1"/><${tag} vertexindex="${i}" boneindex="0" weight="1"/>`).join('')}</boneassignments>`;
      const good = `<mesh>${useShared ? geometry.replaceAll('geometry', 'sharedgeometry') + weights : ''}<submeshes><submesh usesharedvertices="${useShared}" material="absentWeightRed">${useShared ? '' : geometry + weights}<faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes><skeletonlink name="absentWeight.skeleton"/></mesh>`;
      let source;
      loader.adapters.resourceLocation = () => new Map([
        ['absentWeight.mesh.xml', source],
        ['absentWeight.skeleton.xml', '<skeleton><bones><bone id="0" name="weightedBone"><position x="0" y="0" z="0"/></bone><bone id="1" name="ignoredBone"><position x="0" y="0" z="0"/></bone></bones></skeleton>']
      ]);
      const sceneXML = '<scene><resourceLocations><resourceLocation name="absentWeight.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="absentWeight.mesh"/></node></nodes></scene>';
      for (const value of ['', 'weight=""', 'weight="typo"']) {
        source = good.replaceAll('weight="1"', value);
        let rejected = false; try { await loader.parseAsync(sceneXML); } catch (error) { rejected = error.code === 'E_FORMAT'; }
        if (!rejected) throw new Error('Absent-only or malformed bone weights must reject before corrected retry');
      }
      source = good;
      const scene = await loader.parseAsync(sceneXML);
      scene.getObjectByName('ignoredBone').position.x = 3;
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const moved of [false, true, false]) {
        scene.getObjectByName('weightedBone').position.x = moved ? 1 : 0;
        renderer.render(scene, camera);
        for (const [column, colour] of [[moved ? 400 : 320, '255,0,0,255'], [560, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Missing bone weight must not move the rendered mesh');
        }
        if (renderer.info.render.calls !== 1) throw new Error('Absent bone weights must preserve one draw');
      }
    }
    for (const orthographic of [false, true]) for (const useShared of [false, true]) for (const indexed of [false, true]) for (const operation of ['point_list', 'line_list', 'line_strip', 'triangle_list', 'triangle_strip', 'triangle_fan']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('emptyRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const empty = '<geometry vertexcount="0"/>';
      const visible = '<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.1" y="-0.1" z="0"/></vertex><vertex><position x="0.1" y="-0.1" z="0"/></vertex><vertex><position x="0" y="0.1" z="0"/></vertex></vertexbuffer></geometry>';
      const good = `<mesh>${useShared ? empty.replaceAll('geometry', 'sharedgeometry') : ''}<submeshes><submesh name="empty" material="emptyRed" usesharedvertices="${useShared}" operationtype="${operation}">${useShared ? '' : empty}${indexed ? '<faces count="0"/>' : ''}</submesh><submesh name="visible" material="emptyRed">${visible}<faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>`;
      let source = good.replace(`operationtype="${operation}">`, `operationtype="${operation}"><faces count="1"><face v1="0" v2="0" v3="0"/></faces>`);
      loader.adapters.resourceLocation = () => new Map([['empty.mesh.xml', source]]);
      const sceneXML = '<scene><resourceLocations><resourceLocation name="empty.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="empty.mesh"/></node></nodes></scene>';
      let rejected = false; try { await loader.parseAsync(sceneXML); } catch (error) { rejected = error.code === 'E_RANGE'; }
      if (!rejected) throw new Error('Empty vertex geometry must reject face index zero');
      source = good;
      const scene = await loader.parseAsync(sceneXML), object = scene.getObjectByName('empty');
      if (object.geometry.attributes.position.count !== 0 || object.geometry.boundingSphere.radius !== 0) throw new Error('Explicit empty XML geometry must remain natively empty');
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      for (const moved of [false, true]) {
        scene.getObjectByName('visible').position.x = moved ? 1 : -1;
        renderer.render(scene, camera);
        for (const [column, colour] of [[moved ? 400 : 240, '255,0,0,255'], [320, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Empty geometry must not emit pixels or change visible submesh motion');
        }
        // r160 counts LINE_STRIP segments as vertexCount - 1, including its
        // zero-count draw. That bookkeeping is -1, not an emitted primitive.
        const expectedLines = operation === 'line_strip' ? -1 : 0;
        if (renderer.info.render.triangles !== 1 || renderer.info.render.points !== 0 || renderer.info.render.lines !== expectedLines) throw new Error('Zero-vertex topology must preserve native primitive bookkeeping');
      }
    }
    for (const orthographic of [false, true]) for (const type of ['pose', 'morph']) for (const operation of ['point_list', 'line_list', 'line_strip', 'triangle_list', 'triangle_strip', 'triangle_fan']) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('zeroAnimationRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const geometry = '<geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.1" y="-0.1" z="0"/></vertex><vertex><position x="0.1" y="-0.1" z="0"/></vertex><vertex><position x="0" y="0.1" z="0"/></vertex></vertexbuffer></geometry>';
      const poses = `<poses>${type === 'pose' ? '<pose target="submesh" index="0" name="empty"/>' : ''}<pose target="submesh" index="1" name="visible">${[0, 1, 2].map(index => `<poseoffset index="${index}" x="1" y="0" z="0"/>`).join('')}</pose></poses>`;
      const zeroKeys = type === 'pose' ? '<poseref poseindex="0" influence="1"/>' : '';
      const visibleIndex = type === 'pose' ? 1 : 0;
      const animation = `<animations><animation name="zero" length="1"><tracks><track target="submesh" index="0" type="${type}"><keyframes><keyframe time="0">${zeroKeys}</keyframe><keyframe time="1">${zeroKeys}</keyframe></keyframes></track></tracks></animation><animation name="visible" length="1"><tracks><track target="submesh" index="1" type="pose"><keyframes><keyframe time="0"><poseref poseindex="${visibleIndex}" influence="0"/></keyframe><keyframe time="1"><poseref poseindex="${visibleIndex}" influence="1"/></keyframe></keyframes></track></tracks></animation></animations>`;
      const source = `<mesh><submeshes><submesh material="zeroAnimationRed" operationtype="${operation}"><geometry vertexcount="0"/><faces count="0"/></submesh><submesh material="zeroAnimationRed">${geometry}<faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes>${poses}${animation}</mesh>`;
      const object = await loader.parseAsync(source);
      if (object.animations[0].tracks.length !== 0 || Object.keys(object.children[0].geometry.morphAttributes).length !== 0) throw new Error('Zero vertices must not retain native GPU morph bindings');
      const scene = new THREE.Scene(); scene.add(object);
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100); camera.position.z = 3;
      const mixer = new THREE.AnimationMixer(object); mixer.clipAction(object.animations[0]).play(); mixer.update(0.25);
      for (const phase of [0, 1, 2]) {
        if (phase === 1) { mixer.clipAction(object.animations[1]).play(); mixer.update(0.5); }
        if (phase === 2) mixer.stopAllAction();
        renderer.render(scene, camera);
        for (const [column, colour] of [[phase === 1 ? 360 : 320, '255,0,0,255'], [480, '0,0,0,255']]) {
          gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
          if (Array.from(sample).join() !== colour) throw new Error('Zero-vertex clips must not disturb active pose playback or rest recovery');
        }
      }
    }
    for (const orthographic of [false, true]) for (const zeroSubmesh of [false, true]) for (const strategy of ['distance_box', 'distance_sphere', 'pixel_count', 'screen_ratio_pixel_count']) for (const manual of [false, true]) {
      const loader = new OgreMaxLoader(); loader.strict = true;
      loader.materials.set('emptyLodRed', new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const visible = '<mesh><submeshes><submesh material="emptyLodRed"><geometry vertexcount="3"><vertexbuffer positions="true"><vertex><position x="-0.1" y="-0.1" z="0"/></vertex><vertex><position x="0.1" y="-0.1" z="0"/></vertex><vertex><position x="0" y="0.1" z="0"/></vertex></vertexbuffer></geometry><faces count="1"><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>';
      const level = manual ? '<lodmanual value="4" meshname="visible.mesh"/>' : `<lodgenerated value="4">${zeroSubmesh ? '<lodfacelist submeshindex="0" numfaces="0"/>' : ''}</lodgenerated>`;
      const source = `<mesh>${zeroSubmesh ? '<submeshes><submesh><geometry vertexcount="0"/><faces count="0"/></submesh></submeshes>' : ''}<levelofdetail strategy="${strategy}" numlevels="2">${level}</levelofdetail></mesh>`;
      loader.adapters.resourceLocation = () => new Map([['emptyLod.mesh.xml', source], ['visible.mesh.xml', visible]]);
      const scene = await loader.parseAsync('<scene><resourceLocations><resourceLocation name="emptyLod.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="emptyLod.mesh"/></node></nodes></scene>');
      let lod; scene.traverse(object => { if (object.isLOD) lod = object; });
      const camera = orthographic ? new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100) : new THREE.PerspectiveCamera(90, 4 / 3, 0.1, 100);
      camera.userData.ogreViewport = { width: 640, height: 480 };
      for (const far of [false, true]) {
        camera.position.z = far ? 5 : 3;
        renderer.render(scene, camera);
        const selected = strategy.startsWith('distance') ? far : true;
        if (lod.getCurrentLevel() !== +selected) throw new Error('Empty mesh source LOD must select the correct level');
        gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        if (Array.from(sample).join() !== (manual && selected ? '255,0,0,255' : '0,0,0,255')) throw new Error('Empty/generated/manual LOD must render only its selected resource');
        gl.readPixels(480, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        if (Array.from(sample).join() !== '0,0,0,255') throw new Error('Empty mesh LOD must not emit control pixels');
      }
    }
    const skinnedLinePixels = [];
    const skeletonBlendPixels = [];
    for (const [operation, blendmode] of ['line_list', 'line_strip', 'point_list'].flatMap(operation => ['average', 'cumulative'].map(mode => [operation, mode]))) {
      const lineLoader = new OgreMaxLoader();
      lineLoader.materials.set('lineRed', operation === 'point_list'
        ? new THREE.PointsMaterial({ color: 0xff0000, size: 5, sizeAttenuation: false })
        : new THREE.LineBasicMaterial({ color: 0xff0000 }));
      const faces = operation === 'line_list' ? '<face v1="0" v2="1"/>' : '<face v1="0"/><face v1="1"/>';
      lineLoader.adapters.resourceLocation = () => new Map([
        ['line.mesh.xml', `<mesh><submeshes><submesh usesharedvertices="false" operationtype="${operation}" material="lineRed"><geometry vertexcount="2"><vertexbuffer positions="true"><vertex><position x="-0.5" y="-0.5" z="0"/></vertex><vertex><position x="-0.5" y="0.5" z="0"/></vertex></vertexbuffer></geometry><faces>${faces}</faces><boneassignments><vertexboneassignment vertexindex="0" boneindex="0" weight="1"/><vertexboneassignment vertexindex="1" boneindex="0" weight="1"/></boneassignments></submesh></submeshes><skeletonlink name="line.skeleton"/></mesh>`],
        ['line.skeleton.xml', `<skeleton blendmode="${blendmode}"><bones><bone id="0" name="lineBone"><position x="0" y="0" z="0"/></bone></bones><animations>${['a', 'b'].map(name => `<animation name="${name}" length="1"><tracks><track bone="lineBone"><keyframes><keyframe time="0"><translate x="0.5"/></keyframe></keyframes></track></tracks></animation>`).join('')}</animations></skeleton>`]
      ]);
      const lineScene = await lineLoader.parseAsync(`<scene><resourceLocations><resourceLocation name="lines.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="line.mesh" skeletonAnimationBlendMode="${blendmode}"/></node></nodes></scene>`);
      const lineCamera = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 20); lineCamera.position.z = 5;
      const probe = new Uint8Array(3 * 3 * 4);
      for (const x of [0, 1]) {
        lineScene.getObjectByName('lineBone').position.x = x;
        renderer.render(lineScene, lineCamera);
        for (const column of [240, 400]) {
          gl.readPixels(column - 1, operation === 'point_list' ? 159 : 239, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, probe);
          skinnedLinePixels.push(Math.max(...Array.from(probe).filter((_, i) => i % 4 === 0)));
        }
      }
      let apply;
      lineScene.traverse(object => { if (object.userData.applyOgreSkeletonAnimations) apply = object.userData.applyOgreSkeletonAnimations; });
      for (const states of [
        [{ name: 'a', time: 0, weight: 1 }, { name: 'b', time: 0, weight: 1 }],
        [],
        [{ name: 'a', time: 0, weight: 0.5 }]
      ]) {
        apply(states);
        renderer.render(lineScene, lineCamera);
        for (const column of [240, 280, 320, 400]) {
          gl.readPixels(column - 1, operation === 'point_list' ? 159 : 239, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, probe);
          skeletonBlendPixels.push(Math.max(...Array.from(probe).filter((_, i) => i % 4 === 0)));
        }
      }
    }
    const integerVertex = (x, y) => `<vertex><position x="${x}" y="${y}" z="0"/><texcoord u="1" v="0.5"/><texcoord u="1" v="0.5" w="0.25" x="0"/></vertex>`;
    const integerMesh = featureLoader.parse(`<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true" texture_coords="2" texture_coord_dimensions_0="short2" texture_coord_dimensions_1="ubyte4">${integerVertex(-1, -1)}${integerVertex(1, -1)}${integerVertex(0, 1)}</vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>`).mesh;
    integerMesh.children[0].material = new THREE.RawShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec4 uv1; uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; varying vec3 value; void main(){ value=vec3(uv.x == -1.0 ? 1.0 : 0.0, uv1.y/255.0, uv1.z/255.0); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'precision highp float; varying vec3 value; void main(){ gl_FragColor=vec4(value,1.0); }'
    });
    const integerScene = new THREE.Scene(); integerScene.add(integerMesh);
    const integerCamera = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 10); integerCamera.position.z = 5;
    renderer.render(integerScene, integerCamera);
    gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    const integerUVPixel = Array.from(sample);
    const tangentPixels = [];
    const tangentVertex = (x, y) => `<vertex><position x="${x}" y="${y}" z="0"/><normal x="0" y="0" z="1"/><tangent x="1" y="0" z="0" w="1"/><binormal x="0" y="-1" z="0"/></vertex>`;
    for (const dimensions of [3, 4]) {
      const tangentMesh = featureLoader.parse(`<mesh><submeshes><submesh usesharedvertices="false"><geometry vertexcount="3"><vertexbuffer positions="true" normals="true" tangents="true" tangent_dimensions="${dimensions}" binormals="true">${tangentVertex(-1, -1)}${tangentVertex(1, -1)}${tangentVertex(0, 1)}</vertexbuffer></geometry><faces><face v1="0" v2="1" v3="2"/></faces></submesh></submeshes></mesh>`).mesh;
      tangentMesh.children[0].material = new THREE.RawShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'precision highp float; attribute vec3 position; attribute vec4 tangent; uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; varying vec3 value; void main(){ value=tangent.w < 0.0 ? vec3(1.0,0.0,0.0) : vec3(0.0,1.0,0.0); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'precision highp float; varying vec3 value; void main(){ gl_FragColor=vec4(value,1.0); }'
      });
      const tangentScene = new THREE.Scene(); tangentScene.add(tangentMesh);
      renderer.render(tangentScene, integerCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      tangentPixels.push(Array.from(sample));
    }
    const parameterLoader = new OgreMaxLoader();
    const parameterMaterial = new THREE.ShaderMaterial({
      uniforms: { tint: { value: [0, 0, 0, 1] } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec4 tint; void main() { gl_FragColor = tint; }'
    });
    parameterMaterial.userData.ogreCustomParameterUniforms = { tint: 3 };
    parameterLoader.materials.set('parameter', parameterMaterial);
    const parameterScene = await parameterLoader.parseAsync('<scene><nodes>'
      + '<node><position x="-1"/><plane material="parameter" width="1.5" height="1.5"><normal z="1"/><customParameters><customParameter id="3" x="1" w="1"/></customParameters></plane></node>'
      + '<node><position x="1"/><plane material="parameter" width="1.5" height="1.5"><normal z="1"/><customParameters><customParameter id="3" y="1" w="1"/></customParameters></plane></node>'
      + '</nodes></scene>');
    parameterScene.background = new THREE.Color(0);
    const parameterCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 20);
    parameterCamera.position.z = 5;
    renderer.render(parameterScene, parameterCamera);
    const customParameterPixels = [];
    for (const x of [205, 435]) {
      gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      customParameterPixels.push(Array.from(sample));
    }
    const billboardParameterScene = await parameterLoader.parseAsync('<scene><nodes><node><customParameters><customParameter id="3" z="1" w="1"/></customParameters>'
      + '<billboardSet name="redParameters" material="parameter" width="1.5" height="1.5"><position x="-1"/><customParameters><customParameter id="3" x="1" w="1"/></customParameters><billboard name="redQuad"/></billboardSet>'
      + '<billboardSet name="greenParameters" material="parameter" width="1.5" height="1.5"><position x="1"/><customParameters><customParameter id="3" x="1" w="1"/></customParameters><customParameters><customParameter id="3" y="1" w="1"/></customParameters><billboard name="greenQuad"/></billboardSet>'
      + '</node></nodes></scene>');
    billboardParameterScene.background = new THREE.Color(0);
    const redQuad = billboardParameterScene.getObjectByName('redQuad'), greenQuad = billboardParameterScene.getObjectByName('greenQuad');
    greenQuad.material = redQuad.material; // Exercise a shared owned adapter variant.
    const billboardCustomParameterPixels = [];
    for (const changed of [false, true]) {
      if (changed) billboardParameterScene.getObjectByName('redParameters').userData.ogreCustomParameters[3] = [0, 0, 1, 1];
      renderer.render(billboardParameterScene, parameterCamera);
      const pair = [];
      for (const x of [205, 435]) {
        gl.readPixels(x, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        pair.push(Array.from(sample));
      }
      billboardCustomParameterPixels.push(pair);
    }
    featureLoader.materials.set('rectSurface', new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }));
    const rectLightPixels = [];
    for (const direction of [-1, 1]) {
      const rectScene = await featureLoader.parseAsync(`<scene><light type="rect" power="5"><position z="2"/><normal z="${direction}"/><lightSourceSize width="2" height="2"/></light><nodes><node><plane material="rectSurface" width="2" height="2" castShadows="false"><normal z="1"/></plane></node></nodes></scene>`);
      renderer.render(rectScene, archiveCamera);
      gl.readPixels(320, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      rectLightPixels.push(sample[0]);
    }
    const particleLoader = new OgreMaxLoader();
    particleLoader.adapters.particleSystem = () => {
      const group = new THREE.Group();
      for (const [x, color] of [[-0.6, 0xff0000], [0.6, 0x00ff00]]) {
        const drawable = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ color }));
        drawable.position.x = x; group.add(drawable);
      }
      return group;
    };
    const particleScene = await particleLoader.parseAsync('<scene><nodes><node><particleSystem file="emit" visibilityFlags="2" renderQueue="overlay" renderingDistance="2"/></node></nodes></scene>');
    const particleCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 20);
    const particlePixels = [];
    for (const [distance, layer] of [[2, 1], [2, 0], [5, 1]]) {
      particleCamera.position.z = distance; particleCamera.layers.set(layer);
      renderAtDistance(particleScene, renderer, particleCamera);
      const colours = [];
      for (const column of [145, 495]) {
        gl.readPixels(column, 240, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        colours.push(Array.from(sample.slice(0, 3)));
      }
      particlePixels.push(colours);
    }
    const blendTarget = new THREE.WebGLRenderTarget(1, 1);
    const priorClear = renderer.getClearColor(new THREE.Color());
    const priorAlpha = renderer.getClearAlpha();
    const blendScene = new THREE.Scene();
    const blendMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); blendScene.add(blendMesh);
    const blendCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 10); blendCamera.position.z = 2;
    const separateBlendPixels = [];
    for (const alphaOp of ['add', 'reverse_subtract']) {
      const [material] = parseOgreMaterials(`material blended { technique { pass {\nlighting off\ndiffuse 1 0 0 0.25\ndepth_write off\nseparate_scene_blend one zero one one\nseparate_scene_blend_op add ${alphaOp}\n} } }`,
        { strict: true, diagnostics: [], profile: '', texture: () => { throw new Error('Unexpected texture'); } });
      blendMesh.material = material;
      renderer.setRenderTarget(blendTarget);
      renderer.setClearColor(0x000000, 0.5);
      renderer.render(blendScene, blendCamera);
      renderer.readRenderTargetPixels(blendTarget, 0, 0, 1, 1, sample);
      separateBlendPixels.push(Array.from(sample));
    }
    renderer.setRenderTarget(null); renderer.setClearColor(priorClear, priorAlpha); blendTarget.dispose();
    const filterTarget = new THREE.WebGLRenderTarget(100, 100);
    const filterScene = new THREE.Scene();
    const filterMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); filterScene.add(filterMesh);
    const filterCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); filterCamera.position.z = 2;
    const filterPixels = [];
    for (const filter of ['point point none', 'linear linear none']) {
      const [material] = parseOgreMaterials(`material sample { technique { pass { lighting off\ntexture_unit { texture checker.png\nfiltering ${filter} } } } }`,
        { strict: true, diagnostics: [], profile: '', texture: () => {
          const texture = new THREE.DataTexture(new Uint8Array([
            255, 0, 0, 255, 0, 0, 255, 255,
            255, 0, 0, 255, 0, 0, 255, 255
          ]), 2, 2);
          texture.needsUpdate = true;
          return texture;
        } });
      filterMesh.material = material;
      renderer.setRenderTarget(filterTarget);
      renderer.setClearColor(0x000000, 1);
      renderer.render(filterScene, filterCamera);
      renderer.readRenderTargetPixels(filterTarget, 49, 50, 1, 1, sample);
      filterPixels.push(Array.from(sample));
      material.map.dispose(); material.dispose();
    }
    renderer.setRenderTarget(null); renderer.setClearColor(priorClear, priorAlpha); filterTarget.dispose();
    renderer.render(scene, camera);
return { sharedNodePixels, sharedNodeDraws, emptyNodePixels, emptyNodeDraws, zeroSkeletonPixels, zeroSkeletonDraws, skeletonRepeatPixels, skeletonRepeatDraws, baseDefaultPixels, baseDefaultDraws, repeatedPosePixels, repeatedPoseDraws, baseTimePixels, baseTimeDraws, poseNormalPixels, poseNormalDraws, zeroVertexPixels, zeroVertexDraws, mixedVertexPixels, mixedVertexDraws, morphNormalPixels, morphNormalDraws, meshDistancePixels, meshDistanceDraws, terrainMorphIntegerPixels, terrainMorphIntegerDraws, terrainMorphShadowSurfacePixels, terrainMorphShadowPixels, terrainMorphShadowPasses, terrainMorphCompositePixels, terrainMorphCompositeDraws, terrainMorphCompositeReuse, terrainMorphCompositeSourcePreserved, terrainMorphPixels, terrainMorphDraws, terrainLimitPixels, terrainLimitDraws, terrainLODPixels, terrainLODDraws, terrainCompositePixels, terrainTransformPixels, verticalTargetPixels, verticalReflectionPixels, verticalCameraPixels, fixedYawCameraPixels, modelCameraOrderPixels, bufferUploads, bufferPixels, orderedAttachmentPixels, modelAttachmentPixel, callbackClippingPixels, manualRasterStates, manualRasterPixels, nestedOrdinaryReflectionPixel, nestedReflectionPixel, obliqueDirectionPixel, rawReflectionLeftPixels, rawReflectionPixels, movableReflectionPixels, sourcePlanePixels, nonunitNodePixels, nodeLookSpacePixels, nodeTrackingOffsetPixels, rotationPixels, axisUnitPixels, zeroUnitPixels, planeOrderPixels, cameraTargetPixels, visibilityPixels, repeatedTransformPixels, environmentOrderPixels, cameraOrderPixels, scaledCameraPixels, shearedTargetPixels, nestedSurfacePixels, boneAttachmentPixels, cameraMovablePixel, mixedBucketPixels, mixedBucketDraws, coloured, animatedDrawCalls, staticDrawCalls, fogPixels, sparseFogPixel, repeatedFogPixels, billboardPixels, sparseBillboardPixel, billboardSourcePixels, billboardCullCalls, billboardSortPixels, nestedBillboardPixels, skyPixels, skyOrderPixels, reflectionPixel, projectionPixel, cubePixels, defaultRTTPixel, environmentRTTPixel, repeatedRTTPixel, convertedFormatPixels, depthPixels, extremePixels, volumePixels, archivePixel, nestedModelPixels, defaultCellDraws, defaultCellPixels, explicitQueuePixels, subentityQueuePixels, defaultQueuePixels, explicitBatchDistancePixels, sharedRegionPixels, sharedRegionDrawCalls, regionFrustumPixels, regionFrustumDrawCalls, batchPixels, batchDrawCalls, nestedBatchPixels, dualPixels, dualDrawCalls, dualDraws, nodePixels, nodePositions, blendedPixels, lodPixels, infinitePixels, shadowPixels, integratedShadowPixels, adaptedIntegratedPixels, groupedReceiverPixels, shadowBlockPixels, shadowBlockFar, focusedShadowPixels, scaledDirectionalShadowPixels, focusedSpotPixels, scaledSpotShadowPixels, scaledSpotShadowClips, nestedLightShadowPixels, deformedFocusedPixels, dynamicFocusedPixels, modulativeMaterialPixels, multiShadowPixels, attenuationPixels, spotFalloffPixels, lightSpecularPixels, sparseDiffusePixel, specularShadowPixels, sortedSpecularPixel, nativeSpecularPixel, mixedFalloffPixels, combinedLightingPixels, rectLightPixels, particlePixels, separateBlendPixels, filterPixels, terrainPixels, distancePixels, distanceVisibility, entityDistancePixels, subentityOverridePixels, orthoPixels, skinnedLinePixels, skeletonBlendPixels, integerUVPixel, tangentPixels, customParameterPixels, billboardCustomParameterPixels, error: gl.getError(), animations: scene.animations.length };
  });
  assert.deepEqual(errors, []);
  assert.equal(result.error, 0);
  assert.deepEqual(result.rotationPixels, [
    [[255, 255, 255, 255], [0, 0, 0, 255]],
    [[0, 0, 0, 255], [255, 255, 255, 255]]
  ], 'OgreMax radian Euler values and zxy order must rotate the rendered plane');
  assert.deepEqual(result.axisUnitPixels, Array(3).fill([[0, 0, 0, 255], [255, 0, 0, 255]]), 'All three source up axes require optional numeric-unit conversion to reach the same rendered Y-up position');
  assert.deepEqual(result.zeroUnitPixels, Array(2).fill([255, 0, 0, 255]), 'Omitted and zero units retain a finite neutral conversion in WebGL');
  assert.deepEqual(result.planeOrderPixels, [
    [[255, 0, 0, 255], [0, 0, 0, 255]],
    [[0, 0, 0, 255], [255, 0, 0, 255]]
  ], 'Repeated OgreMax plane normals and up vectors must control the final rendered basis');
  assert.deepEqual(result.sourcePlanePixels, [
    [0, 255, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255],
    [0, 255, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]
  ], 'Scene/model planes retain raw-normal distance, source skew footprint and directly transformed normal stream');
  assert.deepEqual(result.spotFalloffPixels.planeDefaults.pixels, Array.from({ length: 80 }, () => [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]]).flat(), 'Omitted/explicit source +Z plane up vectors preserve independently viewed UV quadrants for five normal directions, both readers/projections/modes');
  assert.deepEqual(result.spotFalloffPixels.planeDefaults.controls, Array.from({ length: 4 }, () => [[255, 255, 255, 255], [0, 0, 255, 255], [0, 255, 0, 255], [255, 0, 0, 255]]).flat(), 'DotScene automatic plane frames remain distinct from source defaults');
  assert.deepEqual(result.spotFalloffPixels.planeDefaults.draws, Array(84).fill(1), 'Source plane default/control matrices render one surface');
  assert.deepEqual(result.spotFalloffPixels.drawableRecovery.pixels, Array.from({ length: 16 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Plane/billboard malformed input preserves earlier borrowed rendering and corrected retries across readers/projections/modes');
  assert.deepEqual(result.spotFalloffPixels.drawableRecovery.draws, Array(48).fill(2), 'Drawable failure/recovery fixtures retain both native surfaces');
  assert.deepEqual(result.spotFalloffPixels.cameraRecovery.pixels, Array.from({ length: 32 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Imported XML cameras retain prior rendering after clipping/data rejection and recover with borrowed materials across readers/projections/modes/dialects');
  assert.deepEqual(result.spotFalloffPixels.cameraRecovery.draws, Array(96).fill(1), 'Camera failure/recovery fixtures retain one native surface');
  assert.deepEqual(result.spotFalloffPixels.entityRecovery.pixels, Array.from({ length: 48 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Entity masks/overrides/data reject before dependencies and retain prior rendering, with corrected borrowed reuse across readers/projections/modes/dialects');
  assert.deepEqual(result.spotFalloffPixels.entityRecovery.draws, Array(144).fill(1), 'Entity preflight recovery preserves one native draw and dynamic buffer policy');
  const expectedNodeAnimationPixels = [], expectedNodeAnimationDraws = [], expectedNodeAnimationControls = [], expectedNodeAnimationControlDraws = [];
  for (const reader of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const scenario of ['defaults', 'replacement', 'empty', 'order']) {
    const visible = scenario !== 'order' && !(scenario === 'empty' && reader === 'model');
    expectedNodeAnimationPixels.push(...(visible ? [[255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]] : Array(5).fill([0, 0, 0, 255])));
    expectedNodeAnimationDraws.push(...Array(5).fill(visible ? 1 : 0));
    expectedNodeAnimationControls.push(...(visible ? [[255, 0, 0, 255], [0, 255, 0, 255]] : Array(2).fill([0, 0, 0, 255])));
    expectedNodeAnimationControlDraws.push(...Array(2).fill(visible ? 1 : 0));
  }
  assert.deepEqual(result.spotFalloffPixels.nodeAnimations.pixels, expectedNodeAnimationPixels, 'XML node defaults, model vector replacement/carry/empty and parent ordering retain source poses through clocks/modes/spelling rejection and corrected borrowed reuse');
  assert.deepEqual(result.spotFalloffPixels.nodeAnimations.draws, expectedNodeAnimationDraws, 'Node animation fixtures distinguish visible versus source-cleared/offscreen poses with native draw counts');
  assert.deepEqual(result.spotFalloffPixels.nodeAnimations.controls, expectedNodeAnimationControls, 'Independent native geometry at source-derived positions proves imported pose pixels, including tiny-plane centre rasterization');
  assert.deepEqual(result.spotFalloffPixels.nodeAnimations.controlDraws, expectedNodeAnimationControlDraws, 'Independent native controls distinguish the same visible/off-frustum source positions');
  assert.deepEqual(result.spotFalloffPixels.structure.pixels, Array.from({ length: 32 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Root conversion/repeated containers, node visibility, empty source space, live camera target and rejection/recovery preserve rendered poses');
  const structureExpectedDraws = [], structureExpectedControlDraws = [];
  for (const kind of ['scene', 'model']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const mistake of ['numeric', 'spelling']) {
    // At the live sideways view the plane is outside the centre pixel. Its
    // Scene conversion puts the eye at z=2.5 and sphere radius sqrt(2), so
    // sideways screen distance < half-width 2 + radius. An unconverted model
    // has eye z=5 and radius sqrt(8): screen distance > 2 + radius, hence culls.
    // Independent native controls must prove both outcomes, not just black.
    const liveDraw = kind === 'scene' && projection === 'orthographic' ? 1 : 0;
    structureExpectedDraws.push(1, 1, liveDraw, 1, 1); structureExpectedControlDraws.push(1, liveDraw, 1);
  }
  assert.deepEqual(result.spotFalloffPixels.structure.draws, structureExpectedDraws, 'Structural live tracking distinguishes perspective/model culling from converted-scene orthographic sphere intersection');
  assert.deepEqual(result.spotFalloffPixels.structure.controls, Array.from({ length: 32 }, () => [[255, 0, 0, 255], [0, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Independent native surfaces prove root-converted and model-unconverted centre pixels including sideways tracking');
  assert.deepEqual(result.spotFalloffPixels.structure.controlDraws, structureExpectedControlDraws, 'Native structural controls independently prove perspective rejection versus retained orthographic draw');
  const targetLifecycleExpectedPixels = Array.from({ length: 16 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]]).flat();
  assert.deepEqual(result.spotFalloffPixels.targetLifecycle.pixels, targetLifecycleExpectedPixels, 'Scene/model root one-shot look, camera tracking and XML animation survive late controller errors, corrected clocks and loop endpoints');
  assert.deepEqual(result.spotFalloffPixels.targetLifecycle.controls, targetLifecycleExpectedPixels, 'Independent native source-derived cameras/surfaces prove transplanted model and animated tracking frames through failure/retry/loop');
  assert.deepEqual(result.spotFalloffPixels.targetLifecycle.draws, Array(64).fill(1), 'Target lifecycle fixtures retain one native draw without disposal');
  assert.deepEqual(result.spotFalloffPixels.targetLifecycle.controlDraws, Array(64).fill(1), 'Independent target lifecycle controls retain one draw');
  const namedExpectedPixels = Array.from({ length: 8 }, () => [[0, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]]).flat();
  const namedExpectedDraws = Array.from({ length: 8 }, () => [0, 2, 1, 3]).flat();
  assert.deepEqual(result.spotFalloffPixels.namedBindings.pixels, namedExpectedPixels, 'Typed camera/node/plane names, inherited object labels and node-versus-nonrecursive-reference RTT scope retain visible source surfaces');
  assert.deepEqual(result.spotFalloffPixels.namedBindings.draws, namedExpectedDraws, 'Named RTT scope distinguishes hidden node descendants from retained reflection child nodes and restores ordinary draws');
  assert.deepEqual(result.spotFalloffPixels.namedBindings.controls, namedExpectedPixels, 'Independent native source-derived cameras and surfaces prove named RTT/restored pixels');
  assert.deepEqual(result.spotFalloffPixels.namedBindings.controlDraws, namedExpectedDraws, 'Independent native controls prove node/reference scope draw counts');
  assert.deepEqual(result.spotFalloffPixels.modelNamespace.pixels, Array.from({ length: 192 }, () => [255, 0, 0, 255]), 'Nested model names and first-created animations render both instances at initial/mid/end source poses');
  assert.deepEqual(result.spotFalloffPixels.modelNamespace.controls, Array.from({ length: 192 }, () => [255, 0, 0, 255]), 'Independent native controls prove model source-derived instance poses');
  assert.deepEqual(result.spotFalloffPixels.modelNamespace.draws, Array(192).fill(1), 'Each model source view selects its one independent instance');
  assert.deepEqual(result.spotFalloffPixels.modelNamespace.controlDraws, Array(192).fill(1), 'Independent native view draw counts prove instance separation');
  assert.deepEqual(result.spotFalloffPixels.animationLibrary.pixels, Array.from({ length: 192 }, () => [255, 0, 0, 255]), 'Source-ordered scene/model libraries retain rendering after rejected duplicate state creation and corrected retry');
  assert.deepEqual(result.spotFalloffPixels.animationLibrary.controls, Array.from({ length: 192 }, () => [255, 0, 0, 255]), 'Independent source-time native controls prove scene/model animation poses');
  assert.deepEqual(result.spotFalloffPixels.animationLibrary.draws, Array(192).fill(1), 'Library rejection/retry retains one rendered source marker');
  assert.deepEqual(result.spotFalloffPixels.animationLibrary.controlDraws, Array(192).fill(1), 'Independent native draw counts prove retained/recovered library frames');
  const initialExpected = [];
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) for (const enabled of [false, true]) {
    const identity = reader === 'model' || dialect === 'ogremax';
    for (const red of [false, enabled && identity, enabled && !identity, true, identity, !identity, true]) initialExpected.push([255, 0, 0, 255], red ? [255, 0, 0, 255] : [0, 0, 0, 255]);
  }
  assert.deepEqual(result.spotFalloffPixels.initialState.pixels, initialExpected, 'Source initial-state position/rotation/scale, untouched loaded poses, zero weights and disabled/disposed edits render their exact centre/edge pixels');
  assert.deepEqual(result.spotFalloffPixels.initialState.controls, initialExpected, 'Independent fixed-source native TRS controls prove initial-state lifecycle pixels');
  assert.deepEqual(result.spotFalloffPixels.initialState.draws, Array(448).fill(1), 'Each source initial-state frame keeps its one logical surface');
  assert.deepEqual(result.spotFalloffPixels.initialState.controlDraws, Array(448).fill(1), 'Independent native initial-state controls keep one draw per frame');
  const policyExpected = [];
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const mode of ['ogre', 'three']) for (const strict of [false, true]) {
    const identity = reader === 'model' || dialect === 'ogremax';
    for (const red of [false, false, false, !identity, !identity, !identity, !identity, true, true, !identity]) policyExpected.push([255, 0, 0, 255], red ? [255, 0, 0, 255] : [0, 0, 0, 255]);
  }
  assert.deepEqual(result.spotFalloffPixels.animationPolicy.pixels, policyExpected, 'Library-only/manual/idempotent/disposal/error/reinstall preserve source TRS and independently predicted centre/edge pixels');
  assert.deepEqual(result.spotFalloffPixels.animationPolicy.controls, policyExpected, 'Fixed-source native controls qualify all animation state-policy phases');
  assert.deepEqual(result.spotFalloffPixels.animationPolicy.draws, Array(320).fill(1), 'Animation policy preserves one imported draw per frame');
  assert.deepEqual(result.spotFalloffPixels.animationPolicy.controlDraws, Array(320).fill(1), 'Animation policy native controls preserve one draw per frame');
  assert.deepEqual(result.spotFalloffPixels.queryFamilies.pixels, Array.from({ length: 80 }, () => [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255]]).flat(), 'All five XML-mask query families qualify imported views, failure retention, independent hidden pairs and mask recovery across readers/projections/modes/dialects');
  assert.deepEqual(result.spotFalloffPixels.queryFamilies.draws, Array(320).fill(1), 'Query-family fixtures preserve one native draw and borrowed material ownership');
  assert.deepEqual(result.cameraTargetPixels, [
    [255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255],
    [0, 255, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255]
  ], 'Camera look positions are world-space; repeated XML target vectors use final values and camera tracking offsets rotate with their target');
  assert.deepEqual(result.nodeTrackingOffsetPixels, [
    [255, 0, 0, 255], [0, 255, 0, 255],
    [255, 0, 0, 255], [0, 255, 0, 255],
    [255, 0, 0, 255], [0, 255, 0, 255]
  ], 'Camera tracking offsets follow target rotation/scale, while scene-node offsets remain world-space under target rotation, scale and translation');
  assert.deepEqual(result.nodeLookSpacePixels, [[255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255]],
    'Node parent/local look directions ignore scale, and shortest-arc aiming preserves initial roll');
  assert.deepEqual(result.nonunitNodePixels, [[255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255]],
    'Nonunit local node directions use OGRE parallel/antiparallel thresholds, keeping distant markers aligned');
  assert.deepEqual(result.visibilityPixels, [
    [[255, 0, 0, 255], [0, 255, 0, 255]],
    [[0, 0, 0, 255], [0, 255, 0, 255]],
    [[0, 0, 0, 255], [0, 0, 0, 255]],
    [[255, 0, 0, 255], [0, 255, 0, 255]],
    [[255, 0, 0, 255], [0, 255, 0, 255]]
  ], 'OgreMax node visibility changes attached movables, not the Three.js parent group');
  assert.deepEqual(result.repeatedTransformPixels, [
    [[0, 0, 0, 255], [255, 0, 0, 255]],
    [[255, 0, 0, 255], [0, 0, 0, 255]]
  ], 'OgreMax uses the last repeated position while DotScene uses the first');
  assert.deepEqual(result.cameraOrderPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]], 'Scene camera setters are sequential and zero direction preserves the preceding orientation');
  assert.deepEqual(result.scaledCameraPixels, [[255, 0, 0, 255], [255, 0, 0, 255]], 'Scaling an XML camera parent must not scale its world-space viewport');
  assert.deepEqual(result.shearedTargetPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]],
    'Nested nonuniform XML scale must not distort camera look or moving track aim');
  assert.deepEqual(result.nestedSurfacePixels, [[255, 0, 0, 255], [255, 0, 0, 255]],
    'Nested XML surfaces must remain at their OGRE-derived position after parent scale changes');
  assert.deepEqual(result.boneAttachmentPixels, [[255, 0, 0, 255], [255, 0, 0, 255]],
    'Nested XML bones and attachments must render at their OGRE-derived position after bone scale changes');
  assert.deepEqual(result.nestedBatchPixels, [[255, 0, 0, 255], [0, 0, 255, 255], [255, 0, 0, 255], [0, 0, 255, 255]],
    'Nested static geometry freezes its OGRE pose while merged instances follow changed parent transforms');
  assert.deepEqual(result.environmentOrderPixels, [[0, 153, 0, 255], [0, 0, 255, 255]], 'The final OgreMax ambient/background colours must determine lit geometry and clear pixels');
  assert.deepEqual(result.cameraMovablePixel, [255, 0, 0, 255], 'OGRE camera movable flags must not become a Three.js viewport visibility mask');
  assert.deepEqual(result.modelCameraOrderPixels, [[0, 255, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255]], 'Models apply only the final direction after rotation; zero keeps the stored rotation, unlike scenes');
  assert.deepEqual(result.fixedYawCameraPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]], 'Hand-derived fixed-Y camera right/up markers render at the source coordinates in scenes and models');
  assert.deepEqual(result.verticalCameraPixels, Array.from({ length: 8 }, () => [[255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Both vertical signs and projections use the source transposed view at depth 4 in scene/model cameras');
  assert.deepEqual(result.verticalTargetPixels, Array.from({ length: 24 }, () => [[255, 0, 0, 255], [0, 255, 0, 255]]).flat(), 'Vertical look/track targets and coincident tracking no-op retain source marker coordinates for both signs/projections and roots');
  assert.deepEqual(result.bufferPixels, [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]], 'XML dynamic buffers must move vertices and update the rendered index list after first upload');
  for (const target of [34962, 34963]) {
    assert.ok(result.bufferUploads.some(call => call.operation === 'allocate' && call.target === target && call.usage === 35048), 'Final repeated policy must reach GL DYNAMIC_DRAW for vertex and index buffers');
    assert.ok(result.bufferUploads.some(call => call.operation === 'update' && call.target === target), 'Both edited buffer families must issue GL bufferSubData');
  }
  assert.deepEqual(result.modelAttachmentPixel, [255, 0, 0, 255], 'Model attachments render only the final movable, without the replaced blue surface');
  assert.deepEqual(result.orderedAttachmentPixels, [[255, 0, 0, 255], [0, 0, 255, 255]], 'Scene attachments keep the transform active when each movable was encountered, ignoring a later setter');
  assert.deepEqual(result.reflectionPixel, [255, 0, 0, 255]);
  assert.deepEqual(result.obliqueDirectionPixel, [0, 255, 0, 255], 'Oblique XML reflection exposes OGRE derived forward to an actual render callback');
  assert.deepEqual(result.verticalReflectionPixels, Array.from({ length: 8 }, () => [0, 255, 0, 255]), 'Vertical reflections render through singular Z-mirror and non-rigid X-mirror carriers with an invertible view for both signs/projections');
  assert.deepEqual(result.nestedOrdinaryReflectionPixel, [255, 0, 0, 255], 'Ordinary camera nested inside a reflection retains FrontSide winding');
  assert.deepEqual(result.nestedReflectionPixel, [255, 0, 0, 255], 'A second reflection controller nested inside another reflection inverts once');
  assert.deepEqual(result.callbackClippingPixels, Array.from({ length: 4 }, () => [[0, 255, 0, 255], [255, 0, 0, 255]]).flat(),
    'Object/material callbacks restore outer global clipping projection and count after a nested camera or empty plane policy');
  for (const [index, state] of result.manualRasterStates.entries()) {
    assert.equal(state.error, index === 0 ? null : 'manual raster failure');
    assert.deepEqual(state.viewport, [4, 5, 20, 18]); assert.deepEqual(state.current, [8, 10, 40, 36]); assert.deepEqual(state.physical, [8, 10, 40, 36]);
    assert.deepEqual(state.scissor, [5, 6, 4, 3]); assert.deepEqual(state.physicalScissor, [10, 12, 8, 6]);
    assert.equal(state.test, true); assert.equal(state.logicalTest, true); assert.equal(state.targetRestored, true);
    assert.deepEqual(state.targetViewport, [0, 0, 64, 64]); assert.deepEqual(state.targetScissor, [0, 0, 64, 64]); assert.equal(state.targetTest, false);
  }
  assert.deepEqual(result.manualRasterPixels, [[0, 0, 255, 255], [0, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255]],
    'Manual post-binding physical scissor survives RTT success and callback failure at pixel ratio two');
  assert.deepEqual(result.rawReflectionPixels, [[0, 255, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255]],
    'Raw nonunit view, shader source eye, reflected face winding, far clipping and live unit recovery');
  assert.deepEqual(result.rawReflectionLeftPixels, [[0, 0, 255, 255], [0, 0, 0, 255], [0, 0, 255, 255]],
    'Raw reflection preserves source-view lateral orientation rather than reconstructing a rigid lookAt mirror');
  assert.deepEqual(result.movableReflectionPixels, [[255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]],
    'Movable reflection planes ignore parent scale and use current coefficients and derived translation');
  assert.deepEqual(result.projectionPixel, [255, 0, 0, 255]);
  assert.deepEqual(result.cubePixels, Array(6).fill([0, 0, 255, 255]));
  assert.deepEqual(result.defaultRTTPixel, [0, 0, 0, 255], 'OgreMax RTT defaults to black, not caller renderer red');
  assert.deepEqual(result.environmentRTTPixel, [0, 255, 0, 255], 'OgreMax RTT snapshots XML environment background, not live scene blue');
  assert.deepEqual(result.repeatedRTTPixel, [0, 0, 255, 255], 'The final repeated OgreMax backgroundColor controls rendered pixels');
  assert.deepEqual(result.convertedFormatPixels, {
    PF_A4L4: [64, 128, 191, 255],
    PF_L16: [64, 128, 191, 255],
    PF_SHORT_RGB: [64, 128, 191, 255],
    PF_A2R10G10B10: [0, 1, 1, 1]
  }, 'XML clear colours preserve linear offscreen components and native unsigned values');
  assert.equal(result.depthPixels.length, 2);
  assert.ok(result.depthPixels[0][0] > 0 && result.depthPixels[0][0] < result.depthPixels[1][0] && result.depthPixels[1][0] < 255,
    'PF_DEPTH must sample a real depth texture whose pixel darkens when the XML surface moves nearer');
  assert.ok(result.depthPixels.every(pixel => pixel[1] === 0 && pixel[2] === 0 && pixel[3] === 255),
    'Three.js samples the depth component into the red channel');
  assert.deepEqual(result.extremePixels, [[64, 0, 127, 255], [127, 0, 64, 255]],
    'XML submesh extrema must reverse transparent WebGL composition when the camera crosses the surfaces');
  assert.deepEqual(result.volumePixels, Array(2).fill([255, 0, 255, 255]));
  assert.deepEqual(result.archivePixel, [255, 0, 0, 255]);
  assert.deepEqual(result.nestedModelPixels, [
    [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255]],
    [[0, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255]]
  ], 'Nested XML model references must render two independent instances, then move only the first animated leaf');
  assert.deepEqual(result.defaultCellDraws, [1, 1], 'OgreMax million-unit default regions merge objects 1400 units apart into one static or instanced draw');
  assert.deepEqual(result.defaultCellPixels, Array(4).fill([255, 0, 0, 255]), 'Both default-region members remain visible in WebGL');
  assert.deepEqual(result.explicitQueuePixels, [[64, 0, 127, 255], [127, 0, 64, 255]], 'explicit OgreMax batch queues must control actual translucent draw order');
  assert.deepEqual(result.subentityQueuePixels, [[64, 0, 127, 255], [127, 0, 64, 255]], 'DTD subentity queue and priority fields must control actual translucent draw order');
  assert.deepEqual(result.defaultQueuePixels, [[127, 0, 64, 255], [127, 0, 64, 255]], 'An omitted OGRE movable queue must render like explicit main, after background');
  assert.deepEqual(result.explicitBatchDistancePixels, [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]], 'explicit manager distance must cull rendered static and instanced meshes');
  assert.deepEqual(result.sharedRegionPixels, [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]], 'shared OGRE region distance must retain then cull both XML entities');
  assert.deepEqual(result.sharedRegionDrawCalls, [1, 0, 1, 0], 'compatible static and instanced surfaces each merge into one region draw');
  assert.deepEqual(result.regionFrustumPixels, [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]], 'the visible member determines the common region visibility');
  assert.deepEqual(result.regionFrustumDrawCalls, [1, 0, 1, 0], 'OGRE region culling keeps the offscreen member in the same rendered region');
  assert.deepEqual(result.mixedBucketDraws, [1, 1], 'unlike XML meshes of one material/layout/cell must share a draw across motion');
  assert.deepEqual(result.mixedBucketPixels, [
    [[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]],
    [[255, 0, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255]]
  ], 'independent mixed-bucket source motion updates the rendered geometry');
  assert.deepEqual(result.batchPixels, [[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 255, 255], [0, 0, 255, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255], [0, 0, 255, 255]], 'DotScene static geometry must stay fixed while grouped instances follow their own nodes');
  assert.equal(result.batchDrawCalls, 2, 'Two compatible static and two compatible instanced entities must each consolidate into one draw');
  assert.deepEqual(result.dualPixels, [[255, 0, 255, 255], [255, 0, 255, 255], [0, 0, 0, 255], [255, 0, 255, 255], [255, 0, 255, 255], [255, 0, 255, 255], [255, 0, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255], [255, 0, 255, 255]], 'XML node animation uses source identity state for instanced passes while static passes remain baked');
  assert.equal(result.dualDrawCalls, 4, `Two source-compatible static surfaces and two instances each require both material passes: ${JSON.stringify(result.dualDraws)}`);
  assert.deepEqual(result.nodePixels, [0, 255, 0]);
  assert.deepEqual(result.nodePositions, [-1, -0.5625, 1]);
  assert.deepEqual(result.blendedPixels, [[255, 0, 0], [0, 0, 0]]);
  assert.deepEqual(result.lodPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]]);
  assert.deepEqual(result.morphNormalPixels, [
    ...Array(6).fill([128, 128, 255, 255]), ...Array(3).fill([128, 255, 128, 255]),
    ...Array(2).fill([[128, 128, 255, 255], [128, 255, 128, 255], [128, 128, 255, 255]]).flat(),
    ...Array(6).fill([128, 128, 255, 255])
  ], 'incomplete tracks preserve base normals; complete tracks and cross-clip slots render their correct normals');
  assert.deepEqual(result.morphNormalDraws, Array(21).fill(1));
  assert.deepEqual(result.mixedVertexPixels, Array(24).fill([
    [255, 0, 0, 255], [0, 0, 0, 255], [0, 128, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 128, 0, 255],
    [255, 0, 0, 255], [0, 0, 0, 255], [0, 128, 0, 255], [0, 0, 0, 255]
  ]).flat(), 'distinct pose/morph geometry renders independent motion and recovery; self/external/empty baseinfo distinguishes absent references from explicit zero');
  assert.deepEqual(result.mixedVertexDraws, Array(72).fill(2));
  assert.deepEqual(result.zeroVertexPixels, [
    ...Array(24).fill([128, 128, 255, 255]),
    ...Array(2).fill([[128, 128, 255, 255], [128, 255, 128, 255], [128, 128, 255, 255], ...Array(3).fill([128, 128, 255, 255])]).flat()
  ], 'zero-key tracks preserve base geometry; empty morph policy and active/empty switching follow source name ordering');
  assert.deepEqual(result.zeroVertexDraws, Array(36).fill(1));
  assert.deepEqual(result.poseNormalPixels, [
    ...Array(4).fill([[128, 128, 255, 255], [128, 218, 218, 255], [128, 255, 128, 255], ...Array(9).fill([128, 128, 255, 255])]).flat(),
    ...Array(4).fill([[128, 128, 255, 255], [128, 255, 128, 255], [128, 128, 255, 255], [128, 128, 255, 255], [128, 128, 255, 255], [128, 255, 128, 255]]).flat()
  ], 'every retained source pose must have normals; unused/empty/discarded poses disable pose normals but not separate absolute morph normals');
  assert.deepEqual(result.poseNormalDraws, [...Array(48).fill(1), ...Array(12).fill(2)]);
  assert.deepEqual(result.baseTimePixels, Array(32).fill([[255, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'source base-time wrapping, equality, negative clamp and Float32 rounding move actual geometry under self/external references');
  assert.deepEqual(result.baseTimeDraws, Array(32).fill(1));
  assert.deepEqual(result.repeatedPosePixels, Array(156).fill([[255, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'repeated pose references and signed unordered repeated pose/morph keys preserve source order, exact jumps, baseinfo and cursor recovery in both projections');
  assert.deepEqual(result.repeatedPoseDraws, Array(156).fill(1));
  assert.deepEqual(result.baseDefaultPixels, Array(96).fill([[255, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'omitted baseinfo time, absent/empty self names and named external references preserve source zero-time displacement, endpoints and cursor recovery in both projections and XML orders');
  assert.deepEqual(result.baseDefaultDraws, Array(96).fill(1));
  assert.deepEqual(result.skeletonRepeatPixels, Array(20).fill([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255]]).flat(), 'first skeleton rest/key transforms drive native skinning and attached geometry through baseinfo, endpoints and recovery in both projections');
  assert.deepEqual(result.skeletonRepeatDraws, Array(20).fill(2));
  assert.deepEqual(result.zeroSkeletonPixels, Array(288).fill([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255]]).flat(), 'skeleton skinning and attachments preserve signed repeated keys; explicit local/linked state evaluation wraps Float32 times beyond positive duration while retaining endpoints and zero-duration clamping');
  assert.deepEqual(result.zeroSkeletonDraws, Array(288).fill(2));
  assert.deepEqual(result.emptyNodePixels, Array(96).fill([[255, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'empty XML node actions preserve source initial-state reset for enabled/zero-weight tracks, disabled manual edits, restart and disposal in both dialects, projections and durations');
  assert.deepEqual(result.emptyNodeDraws, Array(96).fill(1));
  assert.deepEqual(result.sharedNodePixels, Array(504).fill([[255, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'XML animation clocks preserve Float32, preflight errors without finish events, recovery and enabled nonloop endpoints with reverse-without-reset and listener-requested pauses in both projections');
  assert.deepEqual(result.sharedNodeDraws, Array(504).fill(1));
  assert.deepEqual(result.meshDistancePixels, [
    ...Array(20).fill([0, 255, 0, 255]),
    ...Array(6).fill([[255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255]]).flat()
  ], 'box equality differs from sphere correction; bias and alternate LOD camera select lower detail and recover in both projections');
  assert.deepEqual(result.meshDistanceDraws, Array(50).fill(1));
  assert.deepEqual(result.infinitePixels, [[255, 255, 255, 255], [0, 0, 0, 255], [255, 255, 255, 255]]);
  assert.ok(result.shadowPixels[0] < 20 && result.shadowPixels[1] > 150, `XML shadows must darken the receiver and none must restore direct light: ${result.shadowPixels}`);
  assert.ok(result.integratedShadowPixels.slice(0, 3).every(pixel => pixel < 20), `Integrated maps must let a shadow-aware material darken itself: ${result.integratedShadowPixels}`);
  assert.equal(result.integratedShadowPixels[1], result.integratedShadowPixels[2], 'Integrated modulative shadow colour must not be injected into receiver shaders');
  assert.ok(result.integratedShadowPixels[3] > 150, 'A basic receiver without shadow sampling must remain bright in integrated mode');
  assert.ok(result.adaptedIntegratedPixels[0] < 20 && result.adaptedIntegratedPixels[1] > 150,
    `An adapted ShaderMaterial must consume the native shadow map itself: ${result.adaptedIntegratedPixels}`);
  assert.ok(result.shadowBlockPixels[0] < 20 && result.shadowBlockPixels[1] > 150, `Last sibling shadow block must select the rendered technique: ${result.shadowBlockPixels}`);
  assert.equal(result.shadowBlockPixels[2], result.shadowBlockPixels[3], 'Inherited positive far distance must render like the equivalent explicit final block');
  assert.deepEqual(result.shadowBlockFar.slice(2), [20, 20], 'Retained shadow distance must reach the rendered directional projection');
  assert.equal(result.focusedShadowPixels.length, 6);
  assert.equal(result.scaledDirectionalShadowPixels.length, 4);
  for (const pair of result.scaledDirectionalShadowPixels) {
    assert.equal(pair.length, 2);
    assert.ok(pair.every(([dark, lit]) => dark < 20 && lit > 150), `Source directional shadows must retain their dark/lit pixels under parent scale and light-local rotation: ${JSON.stringify(pair)}`);
  }
  assert.equal(result.focusedSpotPixels.length, 6);
  assert.equal(result.scaledSpotShadowPixels.length, 6);
  assert.equal(result.scaledSpotShadowClips.length, 6);
  assert.equal(result.nestedLightShadowPixels.length, 8);
  for (const { type, setup, phases } of result.nestedLightShadowPixels) {
    assert.deepEqual(phases, [[[0, 255], [0, 255]], [[255, 255], [255, 255]]], `${type}/${setup}: nested source transforms must match independently positioned flat shadow masks, including parent motion`);
  }
  result.scaledSpotShadowClips.forEach((clip, i) => assert.deepEqual(clip, { near: 0.1, far: i % 2 ? Infinity : 100000, finite: true }));
  for (const pair of result.scaledSpotShadowPixels) {
    assert.equal(pair.length, 2);
    assert.deepEqual(pair, [[0, 255], [0, 255]], `Spot shadow masks must retain dark/lit pixels independently of parent scale and local rotation: ${JSON.stringify(result.scaledSpotShadowPixels)}`);
  }
  assert.ok(result.focusedShadowPixels.every(([dark, lit]) => dark < 20 && lit > 150), `Uniform/focused/plane-optimal/LiSPSM shadow projections must preserve caster and receiver pixels: ${JSON.stringify(result.focusedShadowPixels)}`);
  assert.ok(result.focusedSpotPixels.every(([dark, lit]) => dark < 20 && lit > 100), `Uniform/focused/plane-optimal/LiSPSM spotlight shadows must preserve caster and receiver pixels: ${JSON.stringify(result.focusedSpotPixels)}`);
  assert.ok(result.dynamicFocusedPixels[0][0] < 20 && result.dynamicFocusedPixels[0][1] > 150
    && result.dynamicFocusedPixels[1][0] > 150 && result.dynamicFocusedPixels[1][1] < 20,
  `Focused shadow must follow a moved instance's real pixels without box refresh: ${JSON.stringify(result.dynamicFocusedPixels)}`);
  for (const [mode, frames] of Object.entries(result.deformedFocusedPixels)) {
    assert.ok(frames[0][0] < 20 && frames[0][1] > 150 && frames[1][0] > 150 && frames[1][1] < 20,
      `Focused shadow must follow the ${mode} pose in actual pixels: ${JSON.stringify(frames)}`);
  }
  assert.ok(result.shadowPixels[2] > 150 && result.shadowPixels[3] < 20 && result.shadowPixels[4] < 20, `selfShadow=false must exclude casters but retain non-casting receivers: ${result.shadowPixels}`);
  assert.equal(result.shadowPixels[5], result.shadowPixels[1], 'A zero texture budget must preserve unshadowed illumination');
  assert.ok(result.shadowPixels[6] < 20, 'Modulative shadow shader must compile and darken the receiver');
  assert.equal(result.shadowPixels[7], result.shadowPixels[1], 'White modulative shadows must not retain additive masking');
  assert.ok(result.shadowPixels[8] > 100 && result.shadowPixels[8] < 180, 'Gray modulative shadows must retain partial illumination');
  assert.equal(result.shadowPixels[9], result.shadowPixels[1], 'Fully faded modulative shadows must restore illumination');
  assert.ok(result.shadowPixels[10] > 150 && result.shadowPixels[11] > 150 && result.shadowPixels[12] < 20 && result.shadowPixels[13] > 150,
    `Adapted ShadowMaterial must darken only the projected shadow over an unlit base: ${result.shadowPixels.slice(10)}`);
  assert.ok(result.shadowPixels[14] > 150 && result.shadowPixels[15] > 150,
    'An adapted transparent receiver must leave shadowed and unshadowed pixels bright');
  for (const mode of ['morph', 'skin', 'instance'].keys()) {
    const values = result.shadowPixels.slice(16 + mode * 4, 20 + mode * 4);
    assert.ok(values[0] > 65 && values[0] < 190 && values[1] < 20 && values[2] < 20 && values[3] > 65 && values[3] < 190,
      `The adapted ${['morph', 'skin', 'instance'][mode]} receiver must move its gray shadow pixels with the source pose: ${values}`);
  }
  assert.ok(result.shadowPixels[28] < 20 && result.shadowPixels[29] > 150 &&
    result.shadowPixels[30] < 20 && result.shadowPixels[31] > 150,
  `An adapted shader receiver must render the shadow in both non-integrated modes: ${result.shadowPixels.slice(28, 32)}`);
  assert.ok(result.groupedReceiverPixels[0] > 65 && result.groupedReceiverPixels[0] < 190 &&
    result.groupedReceiverPixels[1] > 65 && result.groupedReceiverPixels[1] < 190 &&
    result.groupedReceiverPixels[2] > 65 && result.groupedReceiverPixels[2] < 190 &&
    result.groupedReceiverPixels[3] < 20,
  `Each grouped material must receive its shadow, and a hidden slot must leave no pass: ${result.groupedReceiverPixels}`);
  assert.ok(result.rectLightPixels[0] > 40 && result.rectLightPixels[1] < 10,
    `XML rect-area normal must turn PBR illumination toward and away from the receiver: ${result.rectLightPixels}`);
  assert.equal(result.spotFalloffPixels.sourceDirection.pixels.length, 576);
  assert.equal(result.spotFalloffPixels.rectangleLimits.pixels.length, 36);
  assert.equal(result.spotFalloffPixels.modelDefaults.pixels.length, 16);
  assert.equal(result.spotFalloffPixels.inverseCones.pixels.length, 344);
  assert.deepEqual(result.spotFalloffPixels.inverseCones.draws, Array(344).fill(1), 'Model/scene inverted cone equations, defaults, empty fields and boundary recovery draw one receiver');
  assert.equal(result.spotFalloffPixels.nativeCones.pixels.length, 752);
  assert.deepEqual(result.spotFalloffPixels.nativeCones.draws, Array(752).fill(1), 'Native imported inverse smoothing and equal/Float32-collapsed guards render on four lit families and both projections/readers');
  assert.equal(result.spotFalloffPixels.nativeMask.pixels.length, 88);
  assert.deepEqual(result.spotFalloffPixels.nativeMask.draws, Array(88).fill(1), 'Native mixed-colour spot masks track live shadow/map sorting, visibility/layers, ordered/equal/collapsed cone mutations and recovery');
  assert.ok(result.spotFalloffPixels.modelDefaults.draws.every(draws => draws === 1), 'Model/scene default fixtures draw one visible surface');
  assert.equal(result.spotFalloffPixels.rectangleLimits.basis.length, 96);
  assert.ok(result.spotFalloffPixels.rectangleLimits.oblique.length === 4 && result.spotFalloffPixels.rectangleLimits.oblique.every(pixel => pixel[0] > 20), 'Off-centre axial rays exercise the oblique-normal LTC fallback axis');
  assert.deepEqual(result.spotFalloffPixels.rectangleLimits.basisDraws, Array(96).fill(1), 'Standard/Physical LTC basis matrix renders one receiver through power recovery');
  assert.ok(result.spotFalloffPixels.rectangleLimits.axial[0][0] > 20, 'Imported axial LTC must illuminate with the stable basis');
  assert.deepEqual(result.spotFalloffPixels.rectangleLimits.axial[1], [0, 0, 0, 255], 'Unmodified native axial LTC remains the independent failing witness');
  assert.deepEqual(result.spotFalloffPixels.rectangleLimits.draws, Array(36).fill(1), 'Rectangle numeric limits and power recovery draw one receiver');
  assert.deepEqual(result.spotFalloffPixels.sourceDirection.draws, Array(576).fill(1), 'Each imported/native source-direction state draws exactly one receiver');
  assert.ok(result.particlePixels[0][0][0] > 240 && result.particlePixels[0][1][1] > 240 &&
    result.particlePixels[1].flat().every(value => value < 10) &&
    result.particlePixels[2].flat().every(value => value < 10),
  `Adapted particle XML visibility mask and shared distance must affect actual pixels: ${JSON.stringify(result.particlePixels)}`);
  assert.ok(result.separateBlendPixels.every(pixel => pixel[0] > 250 && pixel[1] < 5 && pixel[2] < 5) &&
    Math.abs(result.separateBlendPixels[0][3] - 191) <= 2 &&
    Math.abs(result.separateBlendPixels[1][3] - 64) <= 2,
  `Separate OGRE alpha equations must change target alpha without changing RGB: ${JSON.stringify(result.separateBlendPixels)}`);
  assert.ok(result.filterPixels[0][0] > 245 && result.filterPixels[0][2] < 10 &&
    result.filterPixels[1][0] > 75 && result.filterPixels[1][0] < 245 && result.filterPixels[1][2] > 75,
  `OGRE point and linear magnification must produce distinct rendered texture pixels: ${JSON.stringify(result.filterPixels)}`);
  for (let i = 0; i < result.modulativeMaterialPixels.length; i += 2) {
    assert.ok(result.modulativeMaterialPixels[i] < 20 && result.modulativeMaterialPixels[i + 1] > 100, 'Standard/Lambert/Toon must render dark shadows and preserve white-mask lighting');
  }
  assert.deepEqual(result.terrainPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255]]);
  assert.deepEqual(result.terrainTransformPixels, [[255, 0, 0, 255], [0, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 255, 0, 255]]);
  assert.deepEqual(result.terrainCompositePixels, [[255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]]);
  assert.deepEqual(result.terrainLODPixels, [[255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255]]);
  assert.deepEqual(result.terrainLODDraws, Array(10).fill(1), 'only the selected terrain geometry may draw');
  assert.deepEqual(result.terrainLimitPixels, [[255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255]]);
  assert.deepEqual(result.terrainLimitDraws, Array(12).fill(1), 'zero/negative terrain errors must still select only one drawable');
  assert.deepEqual(result.terrainMorphPixels, [
    [0, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [0, 0, 255, 255], [0, 0, 255, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]
  ]);
  assert.deepEqual(result.terrainMorphDraws, Array(6).fill(1));
  assert.deepEqual(result.terrainMorphCompositePixels, [
    [0, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255],
    [0, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]
  ], 'composite/detail selection must preserve projected morph displacement and threshold controls');
  assert.deepEqual(result.terrainMorphCompositeDraws, Array(6).fill(1));
  assert.deepEqual(result.terrainMorphCompositeReuse, [true, false, true, true, false, true]);
  assert.equal(result.terrainMorphCompositeSourcePreserved, true);
  assert.deepEqual(result.terrainMorphIntegerPixels, Array(2).fill([[0, 255, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]]).flat(), 'uint16 deltas bind to float vec2 and render the selected fallback without morph');
  assert.deepEqual(result.terrainMorphIntegerDraws, [1, 1]);
  assert.equal(result.terrainMorphShadowPixels.length, 24);
  assert.deepEqual(result.terrainMorphShadowSurfacePixels, [
    ...Array(3).fill([[0, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255]]).flat(),
    ...Array(3).fill([[0, 0, 0, 255], [0, 255, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]]).flat()
  ], 'XML shadow configuration must preserve the visible material morph while default caster stays unmorphed');
  for (let i = 0; i < result.terrainMorphShadowPixels.length; i++) {
    const pixel = result.terrainMorphShadowPixels[i];
    if (i % 4 >= 2) assert.deepEqual(pixel, [255, 255, 255, 255], 'default caster must not fill the gap or displaced control');
    else {
      const depth = pixel.reduce((sum, component, index) => sum + component / 256 / (256 ** (3 - index)), 0);
      assert.ok(Math.abs(depth - 0.500395) < 0.00001, `unmorphed default caster depth must remain at the source plane: ${depth}`);
    }
  }
  assert.deepEqual(result.terrainMorphShadowPasses, Array(6).fill([1, 1]), 'only one selected mesh draws in each colour and shadow pass');
  assert.deepEqual(result.distancePixels, [[255, 255, 255, 255], [0, 0, 0, 255], [255, 255, 255, 255]]);
  assert.deepEqual(result.distanceVisibility, [true, true, true]);
  assert.ok(result.entityDistancePixels[0].red > 10 && result.entityDistancePixels[0].blue > 10 && result.entityDistancePixels[0].calls === 2, 'Both XML submeshes must render inside the entity-wide limit');
  assert.deepEqual(result.entityDistancePixels[1], { red: 0, blue: 0, calls: 0 }, 'Both XML submeshes must disappear beyond the entity-wide limit');
  assert.ok(result.subentityOverridePixels.green > 10 && result.subentityOverridePixels.yellow > 10, 'Default slot zero and explicit slot one material overrides must both render');
  assert.equal(result.subentityOverridePixels.red, 0, 'Default slot override must replace the source red material');
  assert.equal(result.subentityOverridePixels.blue, 0, 'Explicit slot override must replace the source blue material');
  assert.deepEqual(result.orthoPixels, [[0, 255, 0, 255], [255, 0, 0, 255], [0, 0, 0, 255]]);
  assert.deepEqual(result.skinnedLinePixels, Array(6).fill([255, 0, 0, 255]).flat());
  assert.deepEqual(result.skeletonBlendPixels, Array(3).fill([
    0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 0, 0,
    0, 0, 0, 255, 255, 0, 0, 0, 0, 255, 0, 0
  ]).flat());
  assert.ok(result.integerUVPixel[0] > 250 && Math.abs(result.integerUVPixel[1] - 128) <= 1 && Math.abs(result.integerUVPixel[2] - 64) <= 1,
    `Integer UV streams must be shader-visible as OGRE GL_SHORT/GL_UNSIGNED_BYTE values: ${result.integerUVPixel}`);
  assert.deepEqual(result.tangentPixels, [[255, 0, 0, 255], [0, 255, 0, 255]], 'Three- and four-component OGRE tangents must produce their respective shader parity');
  assert.deepEqual(result.customParameterPixels, [[255, 0, 0, 255], [0, 255, 0, 255]], 'Shared adapted ShaderMaterial must receive each XML customParameter before its own draw');
  assert.deepEqual(result.billboardCustomParameterPixels, [[[255, 0, 0, 255], [0, 255, 0, 255]], [[0, 0, 255, 255], [0, 255, 0, 255]]], 'Billboard-set parameters must drive shared uniforms per quad, update live and never inherit arbitrary node parameters');
  assert.ok(result.coloured > 100, 'Rendered model must produce visible non-background pixels');
  assert.ok(result.animatedDrawCalls > 0 && result.staticDrawCalls > 0);
  for (const [mode, expected] of Object.entries({ linear: 255 * 0.625, exp: 255 * Math.exp(-0.5), exp2: 255 * Math.exp(-0.25) })) {
    assert.ok(Math.abs(result.fogPixels[mode] - expected) <= 2, `${mode} fog must match the OGRE equation`);
  }
  for (const [mode, value] of Object.entries(result.billboardPixels)) assert.ok(value > 240, `${mode} billboard must render facing the camera`);
  assert.ok(result.sparseFogPixel[0] > 150 && result.sparseFogPixel[0] < 170 && result.sparseFogPixel[1] > 150 && result.sparseFogPixel[1] < 170 && result.sparseFogPixel[2] > 250, 'Sparse blue fog must leave omitted red/green channels at zero');
  assert.deepEqual(result.repeatedFogPixels[0], result.repeatedFogPixels[1], 'Incremental OgreMax fog blocks must render like their single-block final state');
  assert.deepEqual(result.sparseBillboardPixel, [255, 0, 0, 255], 'Sparse red billboard colour must leave omitted green/blue channels at zero');
  assert.deepEqual(result.billboardSourcePixels, {
    repeatedScene: [0, 255, 0, 255], repeatedModel: [0, 255, 0, 255], dotFirst: [0, 0, 0, 255],
    widthInherited: [255, 255, 255, 255], heightInherited: [255, 255, 255, 255], bothOverridden: [0, 0, 0, 255],
    partialRectangle: [0, 0, 255, 255], zeroRectangle: [0, 0, 255, 255], resetRectangle: [0, 0, 255, 255], mirroredRectangle: [255, 0, 0, 255]
  }, 'OgreMax billboard setters, joint dimensions and default/mirrored rectangles must affect actual pixels');
  assert.ok(result.billboardSortPixels.false[2] > result.billboardSortPixels.false[0], 'Unsorted source order must leave blue above red');
  assert.ok(result.billboardSortPixels.true[0] > result.billboardSortPixels.true[2], 'Sorted back-to-front order must leave red above blue');
  assert.ok(result.nestedBillboardPixels.front[0] > result.nestedBillboardPixels.front[2], 'Imported XML model sorts red above blue from the front');
  assert.ok(result.nestedBillboardPixels.back[2] > result.nestedBillboardPixels.back[0], 'Imported XML model reverses sorted overlap from the back');
  for (const [mode, value] of Object.entries(result.skyPixels)) assert.ok(value > 240, `${mode} sky must follow camera beyond its far plane`);
  assert.equal(result.billboardCullCalls.false, 2, 'Unculled XML billboard set draws both quads');
  assert.equal(result.billboardCullCalls.true, 1, 'Individual XML culling omits only the offscreen quad');
  assert.equal(result.billboardCullCalls.groupOffscreen, 0, 'Offscreen XML billboard group produces no draw calls');
  assert.equal(result.billboardCullCalls.groupMoved, 2, 'Moved XML billboard group refreshes its bounds before render');
  assert.ok(result.skyOrderPixels.planeLast[2] > 240 && result.skyOrderPixels.planeLast[0] < 5, 'Last blue sky plane must replace red box');
  assert.ok(result.skyOrderPixels.boxLast[0] > 240 && result.skyOrderPixels.boxLast[2] < 5, 'Last red box must replace blue sky plane');
  assert.ok(result.skyOrderPixels.disabledLast.every(channel => channel < 5), 'Final disabled sky must clear earlier red sky');
  await mkdir(resolve(root, 'test-results'), { recursive: true });
  await page.screenshot({ path: resolve(root, 'test-results/PlayerMdl.png') });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
