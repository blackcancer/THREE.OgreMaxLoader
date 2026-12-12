import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, transport } from './helpers.js';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { Resources } from '../src/resources.js';
import { renderTextures, reflectedCamera } from '../src/render-textures.js';
import { cloneMaterial, materialVariantOf } from '../src/material-variants.js';

const definition = contents => xml(`<scene><renderTextures>${contents}</renderTextures></scene>`);
const make = contents => renderTextures(definition(contents), new Resources(new OgreMaxLoader()));
const target = (attributes = '', contents = '') => `<renderTexture name="rt" ${attributes}>${contents}</renderTexture>`;
function graph() {
  const root = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.name = 'camera'; camera.position.z = 5; root.add(camera);
  for (const name of ['hidden', 'exclusive', 'reference']) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    mesh.name = name; root.add(mesh);
  }
  return root;
}
function renderer(onRender = () => {}) {
  const physicalViewport = new THREE.Vector4(1, 2, 3, 4), physicalScissor = new THREE.Vector4(5, 6, 7, 8), gpu = { test: true };
  return {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: true }, shadowMap: { autoUpdate: true, needsUpdate: false }, autoClear: true,
    info: { autoReset: true, render: { frame: 0, calls: 0, triangles: 0, lines: 0, points: 0 } },
    state: { setMaterial() {}, viewport(value) { physicalViewport.copy(value); }, scissor(value) { physicalScissor.copy(value); }, setScissorTest(value) { gpu.test = value; } },
    getContext() { return { VIEWPORT: 'viewport', SCISSOR_BOX: 'scissor', SCISSOR_TEST: 'test',
      getParameter(name) { return name === 'viewport' ? physicalViewport.toArray() : name === 'scissor' ? physicalScissor.toArray() : gpu.test; } }; },
    renderBufferDirect(camera, material, flip) { return this.state.setMaterial(material, flip); },
    clippingPlanes: [], target: null, face: 2, mip: 3, viewport: new THREE.Vector4(1, 2, 3, 4), scissor: new THREE.Vector4(5, 6, 7, 8),
    scissorTest: true, clearColor: new THREE.Color(0.2, 0.3, 0.4), alpha: 0.2, calls: [], clears: 0,
    getRenderTarget() { return this.target; }, getActiveCubeFace() { return this.face; }, getActiveMipmapLevel() { return this.mip; },
    getViewport(out) { return out.copy(this.viewport); }, getScissor(out) { return out.copy(this.scissor); }, getScissorTest() { return this.scissorTest; },
    getClearColor(out) { return out.copy(this.clearColor); }, getClearAlpha() { return this.alpha; },
    setRenderTarget(value, face = 0, mip = 0) { this.target = value; this.face = face; this.mip = mip;
      this.state.viewport(physicalViewport.copy(value?.viewport || this.viewport)); this.state.scissor(physicalScissor.copy(value?.scissor || this.scissor));
      this.state.setScissorTest(value?.scissorTest ?? this.scissorTest); },
    setViewport(value) { this.viewport.copy(value); this.state.viewport(physicalViewport.copy(value)); },
    setScissor(value) { this.scissor.copy(value); this.state.scissor(physicalScissor.copy(value)); },
    setScissorTest(value) { this.scissorTest = value; this.state.setScissorTest(value); },
    setClearColor(value, alpha) { this.clearColor.copy(value); this.alpha = alpha; }, clear() { this.clears++; },
    render(root, camera) { if (root.name === 'OgreMaxClippingRefresh') return;
      this.calls.push({ root, camera, target: this.target, face: this.face }); onRender(root, camera); }
  };
}

test('render texture dimensions, storage formats and invalid source values', () => {
  for (const [kind, flag, height] of [['1d', 'isWebGLRenderTarget', 1], ['2d', 'isWebGLRenderTarget', 4], ['3d', 'isWebGL3DRenderTarget', 4], ['cubic', 'isWebGLCubeRenderTarget', 4]]) {
    const runtime = make(target(`textureType="${kind}" width="4" height="4" depth="2"`));
    const texture = runtime.entries.get('rt').target;
    assert.equal(texture[flag], true); assert.equal(texture.height, height);
    assert.equal(runtime.context.namedTextures.get('rt'), texture.texture);
  }
  for (const [format, type] of [['PF_FLOAT16_RGB', THREE.HalfFloatType], ['FLOAT32_RGBA', THREE.FloatType],
    ['PF_L16', THREE.FloatType], ['PF_SHORT_GR', THREE.FloatType], ['PF_SHORT_RGB', THREE.FloatType],
    ['PF_SHORT_RGBA', THREE.FloatType], ['PF_A2R10G10B10', THREE.UnsignedIntType], ['PF_A2B10G10R10', THREE.UnsignedIntType],
    ['PF_A4L4', THREE.UnsignedByteType], ['PF_R5G6B5', THREE.UnsignedByteType]]) {
    const texture = make(target(`pixelFormat="${format}"`)).entries.get('rt').target.texture;
    assert.equal(texture.type, type);
    if (type === THREE.UnsignedIntType) assert.equal(texture.format, THREE.RGBAIntegerFormat);
  }
  for (const attributes of ['width="0"', 'height="0"', 'depth="0"', 'width="1.2"', 'width="NaN"', 'textureType="oops"', 'textureType="cubic" width="2" height="3"', 'pixelFormat="PF_DXT1"', 'pixelFormat="PF_SHORT_RGBX"', 'autoUpdate="yes"']) {
    assert.throws(() => make(target(attributes)));
  }
  assert.throws(() => make(target() + target()));
  assert.throws(() => make('<renderTexture/>'));
  assert.throws(() => make(target('', '<backgroundColor a="2"/>')));
});

test('PF_DEPTH binds native 1D/2D depth and Float32 cube/volume publications', () => {
  const loader = new OgreMaxLoader();
  const material = new THREE.MeshBasicMaterial(); material.name = 'depthReader';
  loader.materials.set('depthReader', material);
  for (const kind of ['1d', '2d']) {
    const runtime = renderTextures(definition(target(`pixelFormat="PF_DEPTH" textureType="${kind}" width="8" height="4" camera="camera"`,
      '<materials><material name="depthReader"/></materials>')), new Resources(loader));
    const root = graph(); root.getObjectByName('reference').material = material;
    runtime.bind(root);
    const entry = runtime.entries.get('rt');
    assert.equal(entry.texture, entry.target.depthTexture);
    assert.equal(entry.texture.isDepthTexture, true);
    assert.equal(entry.texture.format, THREE.DepthFormat);
    assert.equal(entry.texture.image.width, 8);
    assert.equal(entry.texture.image.height, kind === '1d' ? 1 : 4);
    assert.equal(runtime.context.namedTextures.get('rt'), entry.texture);
    assert.equal(root.getObjectByName('reference').material.map, entry.texture);
    runtime.update(renderer());
    runtime.dispose();
  }
  for (const kind of ['3d', 'cubic']) {
    const runtime = make(target(`pixelFormat="PF_DEPTH" textureType="${kind}"`));
    const entry = runtime.entries.get('rt');
    assert.equal(entry.convertedDepth, true);
    assert.equal(entry.texture, entry.target.texture);
    assert.equal(entry.texture.type, THREE.FloatType);
    assert.equal(entry.texture.isDepthTexture, undefined);
    assert.equal(runtime.context.namedTextures.get('rt'), entry.texture);
    runtime.dispose();
  }
});

test('render texture XML validates source fields throughout the target subtree', () => {
  const full = target('width="8" height="8" depth="1" pixelFormat="PF_A8R8G8B8" textureType="2d" camera="camera" scheme="mirror" clearEveryFrame="true" autoUpdate="false" hideRenderObject="false" renderObjectName="reference"',
    '<backgroundColor r="0" g="0" b="1" a="1"/><renderPlane x="0" y="0" z="1" d="0"/><materials><material name="mirror" technique="0" pass="0" textureUnit="0"/></materials><hiddenObjects><hiddenObject name="hidden"/></hiddenObjects><exclusiveObjects><exclusiveObject name="exclusive"/></exclusiveObjects>');
  const accepted = make(full);
  assert.deepEqual(accepted.context.diagnostics, []);
  assert.equal(accepted.entries.size, 1);
  const variants = [
    [target('widht="8"'), 'renderTexture/@widht'],
    [target('', '<backgroundColour/>'), 'renderTexture/backgroundColour'],
    [target('', '<backgroundColor alpha="1"/>'), 'backgroundColor/@alpha'],
    [target('', '<backgroundColor><oops/></backgroundColor>'), 'backgroundColor/oops'],
    [target('', '<renderPlane dd="0"/>'), 'renderPlane/@dd'],
    [target('', '<renderPlane><oops/></renderPlane>'), 'renderPlane/oops'],
    [target('', '<materials extra="1"/>'), 'materials/@extra'],
    [target('', '<materials><materail name="mirror"/></materials>'), 'materials/materail'],
    [target('', '<materials><material name="mirror" texureUnit="0"/></materials>'), 'material/@texureUnit'],
    [target('', '<materials><material name="mirror"><oops/></material></materials>'), 'material/oops'],
    [target('', '<hiddenObjects extra="1"/>'), 'hiddenObjects/@extra'],
    [target('', '<hiddenObjects><hidenObject name="hidden"/></hiddenObjects>'), 'hiddenObjects/hidenObject'],
    [target('', '<hiddenObjects><hiddenObject name="hidden" naem="extra"/></hiddenObjects>'), 'hiddenObject/@naem'],
    [target('', '<exclusiveObjects><exclusiveObject name="exclusive" extra="1"/></exclusiveObjects>'), 'exclusiveObject/@extra'],
    [target('', '<exclusiveObjects><exclusiveObject name="exclusive"><oops/></exclusiveObject></exclusiveObjects>'), 'exclusiveObject/oops'],
    ['<renderTexure name="rt"/>', 'renderTextures/renderTexure']
  ];
  for (const [markup, path] of variants) {
    const lenient = make(markup);
    assert.equal(lenient.context.diagnostics.length, 1, path);
    assert.equal(lenient.context.diagnostics[0].path, path);
    const loader = new OgreMaxLoader(); loader.strict = true;
    assert.throws(() => renderTextures(definition(markup), new Resources(loader)), { code: 'E_UNSUPPORTED' }, path);
  }
  const missingHiddenName = target('', '<hiddenObjects><hiddenObject naem="hidden"/></hiddenObjects>');
  assert.throws(() => make(missingHiddenName), { code: 'E_XML' });
  const malformedContainer = xml('<scene><renderTextures extrra="1"><renderTexture name="rt"/></renderTextures></scene>');
  const lenient = renderTextures(malformedContainer, new Resources(new OgreMaxLoader()));
  assert.equal(lenient.context.diagnostics[0].path, 'renderTextures/@extrra');
  const strictLoader = new OgreMaxLoader(); strictLoader.strict = true;
  assert.throws(() => renderTextures(malformedContainer, new Resources(strictLoader)), { code: 'E_UNSUPPORTED' });
  const noTargets = renderTextures(xml('<scene/>'), new Resources(new OgreMaxLoader()));
  assert.equal(noTargets.entries.size, 0);
  const ignoredObjects = make(target('camera="camera"', '<hiddenObjects><hidenObject name="hidden"/></hiddenObjects><exclusiveObjects><exclusiveObjekt name="exclusive"/></exclusiveObjects>'));
  const root = graph(); ignoredObjects.bind(root);
  ignoredObjects.update(renderer(() => {
    assert.equal(root.getObjectByName('hidden').visible, true);
    assert.equal(root.getObjectByName('exclusive').visible, true);
  }));
});

test('render textures resolve optional cameras and reject invalid named references', () => {
  const root = graph();
  for (const attributes of ['camera="missing"', 'camera="hidden"', 'camera="camera" renderObjectName="missing"', 'camera="camera" renderObjectName="reference"']) {
    assert.throws(() => make(target(attributes)).bind(root));
  }
  const duplicate = new THREE.Object3D(); duplicate.name = 'camera'; root.add(duplicate);
  assert.throws(() => make(target('camera="camera"')).bind(root));
  root.remove(duplicate);
  assert.throws(() => make(target('camera="camera"', '<hiddenObjects><hiddenObject name="typo"/></hiddenObjects>')).bind(root));
  make(target()).bind(root);
  assert.ok(root.userData.ogreRenderTextures.get('rt').isWebGLRenderTarget);
  const fake = renderer();
  root.userData.updateOgreRenderTextures(fake, 'rt');
  assert.equal(fake.calls[0].camera, root.getObjectByName('camera'));
});

test('secondary renders isolate visibility, reentrancy, clear settings and renderer failures', () => {
  const root = graph(); root.background = new THREE.Color(1, 0, 0);
  const runtime = make(target('camera="camera" autoUpdate="false" clearEveryFrame="false"', '<hiddenObjects><hiddenObject name="hidden"/></hiddenObjects><exclusiveObjects><exclusiveObject name="exclusive"/></exclusiveObjects>'));
  runtime.bind(root);
  const exclusive = root.getObjectByName('exclusive'), hidden = root.getObjectByName('hidden');
  const background = root.background;
  const fake = renderer(() => {
    assert.equal(hidden.visible, false); assert.equal(exclusive.visible, true);
    assert.equal(root.background, null);
    assert.deepEqual(fake.clearColor.toArray(), [0, 0, 0]);
    assert.equal(fake.alpha, 1);
    root.userData.updateOgreRenderTextures(fake, 'rt');
  });
  root.userData.updateOgreRenderTextures(fake); assert.equal(fake.calls.length, 0);
  root.userData.updateOgreRenderTextures(fake, 'rt'); assert.equal(fake.calls.length, 1);
  assert.equal(fake.clears, 0); assert.equal(root.background, background);
  assert.equal(hidden.visible, true); assert.equal(exclusive.visible, false);
  assert.equal(fake.xr.enabled, true); assert.equal(fake.shadowMap.autoUpdate, true); assert.equal(fake.autoClear, true);
  assert.equal(fake.target, null); assert.equal(fake.face, 2); assert.equal(fake.mip, 3); assert.equal(fake.scissorTest, true);
  assert.deepEqual(fake.viewport.toArray(), [1, 2, 3, 4]); assert.deepEqual(fake.scissor.toArray(), [5, 6, 7, 8]);
  assert.deepEqual(fake.clearColor.toArray(), [0.2, 0.3, 0.4]); assert.equal(fake.alpha, 0.2);
  const failing = renderer(() => { throw new Error('render failure'); });
  assert.throws(() => runtime.update(failing, 'rt'), /render failure/);
  assert.equal(runtime.updating, false); assert.equal(exclusive.visible, false); assert.equal(hidden.visible, true);
  assert.throws(() => runtime.update(fake, 'typo'));
  let disposed = 0;
  runtime.entries.get('rt').target.addEventListener('dispose', () => { disposed++; });
  root.userData.disposeOgreRenderTextures(); root.userData.disposeOgreRenderTextures();
  assert.equal(disposed, 1); assert.throws(() => runtime.update(fake), { code: 'E_RUNTIME' });
});

test('RTT default background snapshots XML environment and ignores renderer clear colour', () => {
  const source = xml('<scene><environment><colourBackground r="0" g="0.5" b="0" a="0.25"/></environment><renderTextures><renderTexture name="rt" camera="camera"/><renderTexture name="explicit" camera="camera"><backgroundColor r="0" g="0" b="1"/></renderTexture></renderTextures></scene>');
  const runtime = renderTextures(source, new Resources(new OgreMaxLoader()));
  const root = graph(); runtime.bind(root);
  root.background = new THREE.Color(1, 0, 0);
  const fake = renderer(() => {
    if (fake.target === runtime.entries.get('rt').target) {
      assert.deepEqual(fake.clearColor.toArray(), [0, 0.5, 0]);
      assert.equal(fake.alpha, 0.25);
    } else {
      assert.deepEqual(fake.clearColor.toArray(), [0, 0, 1]);
      assert.equal(fake.alpha, 1);
    }
  });
  runtime.update(fake);
  assert.equal(fake.calls.length, 2);
  assert.deepEqual(fake.clearColor.toArray(), [0.2, 0.3, 0.4]);
  assert.deepEqual(root.background.toArray(), [1, 0, 0]);
  const invalid = '<scene><environment><colourBackground a="2"/></environment><renderTextures><renderTexture name="rt"/></renderTextures></scene>';
  assert.throws(() => renderTextures(xml(invalid), new Resources(new OgreMaxLoader())), /Scene background alpha/);
});

test('repeated RTT containers and environment colours retain all targets and final background', async () => {
  const input = '<scene><camera name="camera"/><environment><colourBackground r="1" a="0.2"/><colourBackground g="1" a="0.6"/></environment><renderTextures><renderTexture name="first" camera="camera"/></renderTextures><renderTextures><renderTexture name="second" camera="camera"/></renderTextures></scene>';
  const loader = new OgreMaxLoader(); loader.strict = true;
  const loaded = await loader.parseAsync(input, 'targets.scene');
  assert.deepEqual([...loaded.userData.ogreRenderTextures.keys()], ['first', 'second']);
  assert.deepEqual(loaded.background.toArray(), [0, 1, 0]);
  assert.deepEqual(loader.diagnostics, []);
  const runtime = renderTextures(xml(input), new Resources(new OgreMaxLoader()));
  runtime.bind(graph());
  const fake = renderer(() => {
    assert.deepEqual(fake.clearColor.toArray(), [0, 1, 0]);
    assert.equal(fake.alpha, 0.6);
  });
  runtime.update(fake);
  assert.equal(fake.calls.length, 2);
  const duplicate = xml('<scene><renderTextures><renderTexture name="same"/></renderTextures><renderTextures><renderTexture name="same"/></renderTextures></scene>');
  assert.throws(() => renderTextures(duplicate, new Resources(new OgreMaxLoader())), /Duplicate render texture/);
  const typo = xml('<scene><renderTextures/><renderTextures><renderTexture name="second" widht="4"/></renderTextures></scene>');
  const permissive = renderTextures(typo, new Resources(new OgreMaxLoader()));
  assert.equal(permissive.context.diagnostics[0].path, 'renderTexture/@widht');
  const strictLoader = new OgreMaxLoader(); strictLoader.strict = true;
  assert.throws(() => renderTextures(typo, new Resources(strictLoader)), { code: 'E_UNSUPPORTED' });
});

test('repeated RTT child blocks use the final XML block, including empty list resets', () => {
  const loader = new OgreMaxLoader();
  const mirror = new THREE.MeshBasicMaterial(); mirror.name = 'mirror'; loader.materials.set('mirror', mirror);
  const source = target('camera="camera" renderObjectName="reference" hideRenderObject="false"',
    '<backgroundColor r="1" a="0.2"/><colourBackground g="1" a="0.7"/>'
    + '<renderPlane x="1"/><renderPlane z="1"/>'
    + '<materials><material name="missing"/></materials><materials><material name="mirror"/></materials>'
    + '<hiddenObjects><hiddenObject name="hidden"/></hiddenObjects><hiddenObjects><hiddenObject name="reference"/></hiddenObjects>'
    + '<exclusiveObjects><exclusiveObject name="hidden"/></exclusiveObjects><exclusiveObjects><exclusiveObject name="exclusive"/></exclusiveObjects>');
  const runtime = renderTextures(definition(source), new Resources(loader));
  const root = graph(); root.getObjectByName('reference').material = mirror;
  runtime.bind(root);
  const entry = runtime.entries.get('rt');
  assert.deepEqual(entry.background.toArray(), [0, 1, 0]);
  assert.equal(entry.alpha, 0.7);
  assert.deepEqual(entry.plane.normal.toArray(), [0, 0, 1]);
  assert.deepEqual(entry.hidden.map(object => object.name), ['reference']);
  assert.deepEqual(entry.exclusive.map(object => object.name), ['exclusive']);
  assert.equal(root.getObjectByName('hidden').visible, true);
  assert.equal(root.getObjectByName('exclusive').visible, false);
  assert.equal(root.getObjectByName('reference').material.map, entry.target.texture);
  const fake = renderer(() => {
    assert.deepEqual(fake.clearColor.toArray(), [0, 1, 0]);
    assert.equal(fake.alpha, 0.7);
    assert.equal(root.getObjectByName('reference').visible, false);
    assert.equal(root.getObjectByName('hidden').visible, true);
    assert.equal(root.getObjectByName('exclusive').visible, true);
  });
  runtime.update(fake);
  assert.equal(root.getObjectByName('reference').visible, true);
  assert.equal(root.getObjectByName('exclusive').visible, false);
  const cleared = renderTextures(definition(target('camera="camera"',
    '<materials><material name="missing"/></materials><materials/>'
    + '<hiddenObjects><hiddenObject name="hidden"/></hiddenObjects><hiddenObjects/>'
    + '<exclusiveObjects><exclusiveObject name="exclusive"/></exclusiveObjects><exclusiveObjects/>')), new Resources(loader));
  const other = graph(); cleared.bind(other);
  assert.deepEqual(cleared.entries.get('rt').hidden, []);
  assert.deepEqual(cleared.entries.get('rt').exclusive, []);
  assert.equal(other.getObjectByName('exclusive').visible, true);
});

test('cubic, volume and named target updates render each face/layer at the reference position', () => {
  const root = graph(); root.getObjectByName('reference').position.set(2, 3, 4);
  const runtime = make(target('textureType="cubic" camera="camera" renderObjectName="reference"', '<backgroundColor r="0" g="0" b="1"/>') + '<renderTexture name="volume" textureType="3d" depth="2" camera="camera"/>');
  runtime.bind(root);
  const fake = renderer(() => assert.equal(root.getObjectByName('reference').visible, false));
  runtime.update(fake, 'rt');
  assert.equal(fake.calls.length, 6); assert.equal(fake.clears, 6);
  assert.deepEqual(fake.calls.map(call => call.face), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(fake.calls[0].camera.getWorldPosition(new THREE.Vector3()).toArray(), [2, 3, 4]);
  runtime.update(renderer(), 'volume');
  const automatic = renderer(); runtime.update(automatic); assert.equal(automatic.calls.length, 8);
  const noReference = make(target('textureType="cubic"')); noReference.bind(graph()); noReference.update(renderer());
  const cameraReference = make(target('textureType="cubic" camera="camera"')); cameraReference.bind(graph()); cameraReference.update(renderer());
});

test('movable reflection planes ignore parent scale and read live coefficients through pose changes', () => {
  const root = graph(), mirror = root.getObjectByName('reference'), parent = new THREE.Group();
  root.add(parent); parent.add(mirror); parent.position.x = 3;
  parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); parent.scale.set(2, 4, 5);
  mirror.userData.ogrePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2);
  const runtime = make(target('camera="camera" renderObjectName="reference"')); runtime.bind(root);
  const captures = [], fake = renderer((scene, camera) => captures.push({ normal: fake.clippingPlanes.at(-1).normal.toArray(), d: fake.clippingPlanes.at(-1).constant, position: camera.position.toArray() }));
  runtime.update(fake);
  assert.ok(Math.abs(captures[0].d + 5) < 1e-10); assert.ok(Math.abs(captures[0].position[0] - 10) < 1e-10);
  parent.scale.set(7, 2, 9); runtime.update(fake);
  assert.ok(Math.abs(captures[1].d + 5) < 1e-10);
  mirror.userData.ogrePlane.constant = -1; runtime.update(fake);
  assert.ok(Math.abs(captures[2].d + 4) < 1e-10); assert.ok(Math.abs(captures[2].position[0] - 8) < 1e-10);
  mirror.userData.ogrePlane.normal.set(0, 1, 0); runtime.update(fake);
  assert.deepEqual(captures[3].normal, [0, 1, 0]); assert.equal(captures[3].d, -1); assert.equal(captures[3].position[1], 2);
  assert.deepEqual(mirror.userData.ogrePlane.normal.toArray(), [0, 1, 0]); assert.equal(mirror.userData.ogrePlane.constant, -1);
  assert.deepEqual(fake.clippingPlanes, []); assert.equal(fake.xr.enabled, true); assert.equal(fake.target, null);
});

test('invalid live movable reflection planes fail without retaining renderer mutations and recover', () => {
  const root = graph(), mirror = root.getObjectByName('reference');
  const valid = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1); mirror.userData.ogrePlane = valid;
  const runtime = make(target('camera="camera" renderObjectName="reference"')); runtime.bind(root);
  const fake = renderer(); runtime.update(fake);
  const previous = runtime.entries.get('rt').reflectionCamera.position.clone(), calls = fake.calls.length;
  for (const value of [ {}, new THREE.Plane(null, 0), new THREE.Plane({}, 0), new THREE.Plane(new THREE.Vector3('1', 0, 0), 0),
    new THREE.Plane(new THREE.Vector3(), 0), new THREE.Plane(new THREE.Vector3(0, 0, 1), '1'),
    new THREE.Plane(new THREE.Vector3(0, 0, Infinity), 0), new THREE.Plane(new THREE.Vector3(0, 0, 1e40), 0),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), Infinity), new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e40) ]) {
    mirror.userData.ogrePlane = value;
    assert.throws(() => runtime.update(fake), { code: 'E_FORMAT' });
    assert.throws(() => make(target('camera="camera" renderObjectName="reference"')).bind(root), { code: 'E_FORMAT' });
    assert.deepEqual(fake.clippingPlanes, []); assert.equal(fake.xr.enabled, true); assert.equal(fake.target, null);
    assert.equal(mirror.visible, true); assert.equal(runtime.updating, false);
    assert.ok(runtime.entries.get('rt').reflectionCamera.position.equals(previous));
    assert.equal(fake.calls.length, calls);
  }
  mirror.userData.ogrePlane = valid; mirror.position.z = 1e40;
  assert.throws(() => runtime.update(fake), { code: 'E_FORMAT' });
  assert.equal(runtime.updating, false); assert.ok(runtime.entries.get('rt').reflectionCamera.position.equals(previous));
  mirror.position.z = 2; runtime.update(fake);
  assert.equal(fake.calls.length, calls + 1); assert.equal(fake.calls.at(-1).camera.position.z, 1);
});

test('raw nonunit reflection retains source eye, view and winding without leaking renderer hooks', () => {
  const root = graph(), mirror = root.getObjectByName('reference');
  mirror.userData.ogrePlane = new THREE.Plane(new THREE.Vector3(0, 0, 2), -1);
  const runtime = make(target('camera="camera" renderObjectName="reference"')); runtime.bind(root);
  const fake = renderer((scene, camera) => {
    assert.equal(fake.shadowMap.needsUpdate, false);
    camera.updateMatrixWorld(true); camera.updateWorldMatrix(true, false);
    assert.equal(camera.matrixWorldInverse.elements[10], -7); assert.equal(camera.matrixWorldInverse.elements[14], -1);
    assert.equal(camera.matrixWorld.elements[14], -31); assert.equal(camera.position.z, -31);
    assert.equal(fake.clippingPlanes.at(-1).constant, -0.5);
    fake.renderBufferDirect(camera, mirror.material, false); fake.renderBufferDirect(camera, mirror.material, true);
  });
  const flips = [], original = function (material, flip) { assert.equal(this, fake.state); assert.equal(material, mirror.material); flips.push(flip); };
  fake.state.setMaterial = original; fake.shadowMap.needsUpdate = true; runtime.update(fake);
  assert.equal(fake.shadowMap.needsUpdate, true);
  assert.deepEqual(flips, [true, false]); assert.equal(fake.state.setMaterial, original);
  assert.deepEqual(mirror.userData.ogrePlane.normal.toArray(), [0, 0, 2]); assert.equal(mirror.userData.ogrePlane.constant, -1);
  const view = runtime.entries.get('rt').reflectionCamera.matrixWorldInverse.clone();
  mirror.userData.ogrePlane.normal.set(0.5, 0.5, 0);
  assert.throws(() => runtime.update(fake), { code: 'E_FORMAT' });
  assert.ok(runtime.entries.get('rt').reflectionCamera.matrixWorldInverse.equals(view));
  assert.equal(fake.state.setMaterial, original); assert.equal(fake.target, null); assert.equal(runtime.updating, false);
  mirror.userData.ogrePlane.normal.set(0, 0, 2);
  const broken = renderer(() => { assert.equal(broken.shadowMap.needsUpdate, false); throw new Error('reflection render failed'); }); broken.state.setMaterial = original;
  broken.shadowMap.needsUpdate = true;
  assert.throws(() => runtime.update(broken), /reflection render failed/);
  assert.equal(broken.state.setMaterial, original); assert.equal(broken.target, null); assert.deepEqual(broken.clippingPlanes, []);
  assert.equal(broken.shadowMap.needsUpdate, true);
  for (const invalid of [undefined, {}, { setMaterial: 5 }]) {
    const unsupportedRenderer = renderer(); unsupportedRenderer.state = invalid;
    assert.throws(() => runtime.update(unsupportedRenderer), { code: 'E_RUNTIME' });
    assert.equal(unsupportedRenderer.target, null); assert.equal(runtime.updating, false);
  }
});

test('public singular camera reflection restores renderer hooks after failure and recovers on the same owned camera', async () => {
  const root = await new OgreMaxLoader().parseAsync('<scene><camera name="view"><position x="-1"/><normal y="1"/><clipping near="3" far="5"/></camera><nodes><node><plane name="mirror"><normal z="1"/></plane></node></nodes><renderTextures><renderTexture name="rt" camera="view" renderObjectName="mirror"/></renderTextures></scene>');
  const source = root.getObjectByName('view'), mirror = root.getObjectByName('mirror');
  const sourceQuaternion = source.quaternion.clone();
  let phase = 0, owned;
  const fake = renderer((scene, camera) => {
    if (owned) assert.equal(camera, owned, 'recovery reuses the private camera');
    else owned = camera;
    camera.updateMatrixWorld(true); camera.updateWorldMatrix(true, false);
    assert.ok(Math.abs(camera.matrixWorldInverse.determinant()) > 0.4);
    assert.ok(Math.abs(camera.quaternion.lengthSq() - 0.5) < 1e-12);
    assert.ok(Math.abs(camera.matrixWorld.determinant() - (phase === 2 ? 0.5 : 0)) < 1e-12);
    if (phase === 0) throw new Error('singular render failure');
  });
  const original = { render: fake.render, buffer: fake.renderBufferDirect, material: fake.state.setMaterial,
    clipping: fake.clippingPlanes, viewport: fake.viewport.clone(), scissor: fake.scissor.clone() };
  const assertRestored = () => {
    assert.equal(fake.render, original.render); assert.equal(fake.renderBufferDirect, original.buffer); assert.equal(fake.state.setMaterial, original.material);
    assert.equal(fake.clippingPlanes, original.clipping); assert.equal(fake.target, null); assert.equal(fake.face, 2); assert.equal(fake.mip, 3);
    assert.ok(fake.viewport.equals(original.viewport)); assert.ok(fake.scissor.equals(original.scissor)); assert.equal(fake.scissorTest, true);
    assert.equal(fake.xr.enabled, true); assert.equal(fake.shadowMap.autoUpdate, true); assert.equal(fake.autoClear, true);
    assert.ok(source.quaternion.equals(sourceQuaternion)); assert.equal(mirror.visible, true);
  };
  assert.throws(() => root.userData.updateOgreRenderTextures(fake), /singular render failure/); assertRestored();
  phase = 1; root.userData.updateOgreRenderTextures(fake); assertRestored();
  mirror.userData.ogrePlane.normal.set(1, 0, 0);
  phase = 2; root.userData.updateOgreRenderTextures(fake); assertRestored();
  assert.deepEqual(owned.quaternion.toArray(), [0.5, 0, 0, 0.5]);
});

test('explicit raw renderPlane binds an orthographic reflection without a movable-plane record', () => {
  const root = graph(), source = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 50);
  root.remove(root.getObjectByName('camera')); source.name = 'camera'; source.position.z = 5; root.add(source);
  const runtime = make(target('camera="camera" renderObjectName="reference"', '<renderPlane z="2" d="-1"/>')); runtime.bind(root);
  const fake = renderer((scene, camera) => {
    assert.equal(camera.isOrthographicCamera, true); assert.equal(camera.position.z, -31);
    assert.equal(camera.matrixWorldInverse.elements[10], -7); assert.equal(camera.matrixWorldInverse.elements[14], -1);
    assert.ok(camera.projectionMatrix.equals(source.projectionMatrix));
    assert.equal(fake.clippingPlanes.at(-1).normal.z, 1); assert.equal(fake.clippingPlanes.at(-1).constant, -0.5);
  });
  runtime.update(fake);
  assert.equal(runtime.entries.get('rt').plane.normal.z, 2);
  assert.equal(runtime.entries.get('rt').plane.constant, -1); assert.equal(source.position.z, 5);
});

test('RTT restores target-owned viewport and scissor after global logical settings, including failures', () => {
  for (const fail of [false, true]) {
    const runtime = make(target('camera="camera"')); runtime.bind(graph());
    const previousTarget = new THREE.WebGLRenderTarget(8, 8); previousTarget.scissorTest = false;
    const fake = renderer(() => { if (fail) throw new Error('viewport draw failed'); });
    fake.target = previousTarget; fake.viewport.set(0, 0, 640, 480); fake.scissor.set(1, 2, 600, 400); fake.scissorTest = true;
    const effective = { viewport: previousTarget.viewport.clone(), scissor: previousTarget.scissor.clone(), test: false };
    fake.state.viewport = value => effective.viewport.copy(value);
    fake.state.scissor = value => effective.scissor.copy(value);
    fake.state.setScissorTest = value => { effective.test = value; };
    fake.getContext = () => ({ VIEWPORT: 'viewport', SCISSOR_BOX: 'scissor', SCISSOR_TEST: 'test',
      getParameter(name) { return name === 'viewport' ? effective.viewport.toArray() : name === 'scissor' ? effective.scissor.toArray() : effective.test; } });
    fake.setViewport = value => { fake.viewport.copy(value); effective.viewport.copy(value); };
    fake.setScissor = value => { fake.scissor.copy(value); effective.scissor.copy(value); };
    fake.setScissorTest = value => { fake.scissorTest = value; effective.test = value; };
    if (fail) assert.throws(() => runtime.update(fake), /viewport draw failed/);
    else runtime.update(fake);
    assert.equal(fake.target, previousTarget); assert.equal(fake.face, 2); assert.equal(fake.mip, 3);
    assert.deepEqual(fake.viewport.toArray(), [0, 0, 640, 480]); assert.deepEqual(fake.scissor.toArray(), [1, 2, 600, 400]); assert.equal(fake.scissorTest, true);
    assert.deepEqual(effective.viewport.toArray(), [0, 0, 8, 8]); assert.deepEqual(effective.scissor.toArray(), [0, 0, 8, 8]); assert.equal(effective.test, false);
    assert.deepEqual(previousTarget.viewport.toArray(), [0, 0, 8, 8]); assert.deepEqual(previousTarget.scissor.toArray(), [0, 0, 8, 8]);
  }
});

test('unavailable framebuffer state fails before RTT mutations and permits a later valid update', () => {
  const runtime = make(target('camera="camera" renderObjectName="reference"')), root = graph();
  root.getObjectByName('reference').userData.ogrePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1)); runtime.bind(root);
  const fake = renderer(), context = fake.getContext;
  fake.getContext = () => ({ VIEWPORT: 1, SCISSOR_BOX: 2, SCISSOR_TEST: 3, getParameter() { return null; } });
  assert.throws(() => runtime.update(fake), { code: 'E_RUNTIME' });
  assert.equal(fake.target, null); assert.equal(fake.calls.length, 0); assert.equal(fake.xr.enabled, true); assert.equal(fake.shadowMap.autoUpdate, true);
  assert.equal(root.getObjectByName('reference').visible, true); assert.equal(runtime.updating, false); assert.deepEqual(fake.clippingPlanes, []);
  assert.equal(runtime.entries.get('rt').reflectionCamera.position.z, 5);
  fake.getContext = context; runtime.update(fake);
  assert.equal(fake.calls.length, 1); assert.equal(fake.calls[0].camera.position.z, -5); assert.equal(runtime.updating, false);
});

test('reflection camera math and projective materials preserve borrowed source materials', () => {
  const root = graph(), camera = root.getObjectByName('camera');
  const mirror = root.getObjectByName('reference'); mirror.userData.ogrePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const borrowed = mirror.material; borrowed.name = 'mirror';
  const loader = new OgreMaxLoader(); loader.materials.set('mirror', borrowed);
  const runtime = renderTextures(definition(target('camera="camera" renderObjectName="reference"', '<materials><material name="mirror"/></materials>')), new Resources(loader));
  runtime.bind(root); assert.notEqual(mirror.material, borrowed); assert.equal(borrowed.map, null);
  assert.equal(mirror.material.map, root.userData.ogreRenderTextures.get('rt').texture);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  mirror.material.onBeforeCompile(shader, {});
  assert.match(shader.vertexShader, /ogreProjection \* modelMatrix/);
  assert.match(shader.fragmentShader, /texture2DProj\( map, vOgreProjection \)/);
  assert.match(mirror.material.customProgramCacheKey(), /ogre-projective:map/);
  const fake = renderer((scene, reflected) => {
    assert.equal(reflected.position.z, -5); assert.equal(fake.clippingPlanes.length, 1);
  });
  runtime.update(fake); assert.equal(fake.clippingPlanes.length, 0);
  assert.equal(camera.position.z, 5);
  const out = reflectedCamera(camera, new THREE.Plane(new THREE.Vector3(0, 0, 1), -1), camera.clone(false), new THREE.Matrix4());
  assert.equal(out.position.z, -3);
  const explicit = make(target('camera="camera" renderObjectName="reference" hideRenderObject="false"', '<renderPlane z="1" d="0"/>'));
  explicit.bind(graph()); explicit.update(renderer());
});

test('XML RTT texture names resolve inside native and adapter material resources without image I/O', async t => {
  const requests = transport(t, { 'test.material': 'material material { technique { pass { texture_unit { texture rt } } } }' });
  for (const adapter of [false, true]) {
    const loader = new OgreMaxLoader();
    if (adapter) loader.adapters.material = request => {
      const material = new THREE.MeshBasicMaterial({ map: request.texture('rt') }); material.name = 'material'; return [material];
    };
    const scene = await loader.parseAsync('<scene><camera name="camera"/><nodes><node><plane name="plane" material="material"><normal z="1"/></plane></node></nodes><renderTextures><renderTexture name="rt" camera="camera"><materials><material name="material"/></materials></renderTexture></renderTextures></scene>', 'test.scene');
    assert.equal(scene.getObjectByName('plane').material.map, scene.userData.ogreRenderTextures.get('rt').texture);
  }
  assert.deepEqual(requests.map(r => r.url), ['test.material', 'test.material']);
});

test('RTT material selectors, shared variants, arrays and schemes keep their identity', () => {
  const loader = new OgreMaxLoader();
  const material = new THREE.MeshBasicMaterial(); material.name = 'm';
  const pass = new THREE.MeshBasicMaterial(); pass.name = 'm'; pass.userData.ogrePassIndex = 1;
  material.userData.passes = [pass];
  const technique = new THREE.MeshBasicMaterial(); technique.name = 'technique';
  material.userData.ogreTechniques = [material, technique];
  loader.materials.set('m', material);
  for (const attributes of ['technique="5"', 'pass="5"', 'textureUnit="5"']) {
    const runtime = renderTextures(definition(target('camera="camera"', `<materials><material name="m" ${attributes}/></materials>`)), new Resources(loader));
    assert.throws(() => runtime.bind(graph()));
  }
  const bare = new THREE.MeshBasicMaterial(); bare.name = 'bare'; loader.materials.set('bare', bare);
  for (const attributes of ['technique="1"', 'pass="1"']) {
    const runtime = renderTextures(definition(target('camera="camera"', `<materials><material name="bare" ${attributes}/></materials>`)), new Resources(loader));
    assert.throws(() => runtime.bind(graph()));
  }
  const root = graph();
  const a = root.getObjectByName('reference'), b = root.getObjectByName('hidden');
  a.material = [pass, material]; b.material = pass;
  const runtime = renderTextures(definition(target('camera="camera"', '<materials><material name="m" pass="1"/><material name="m" technique="1"/></materials>')), new Resources(loader));
  runtime.bind(root);
  assert.equal(a.material[0], b.material); assert.equal(a.material[1], material);
  assert.equal(b.material.map, runtime.entries.get('rt').target.texture);
  assert.equal(pass.map, null);
  const copy = cloneMaterial(bare); copy.color.setRGB(0.1, 0.2, 0.3); a.material = copy; b.material = copy;
  const cube = renderTextures(definition(target('textureType="cubic"', '<materials><material name="bare"/></materials>')), new Resources(loader));
  cube.bind(root);
  assert.equal(a.material, b.material); assert.ok(a.material.envMap.isCubeTexture);
  assert.deepEqual(a.material.color.toArray(), [0.1, 0.2, 0.3]);
  const badSlot = new THREE.MeshBasicMaterial(); badSlot.name = 'bad'; badSlot.userData.ogreTextureSlots = ['envMap'];
  loader.materials.set('bad', badSlot); a.material = badSlot;
  const bad = renderTextures(definition(target('camera="camera" renderObjectName="reference"', '<renderPlane z="1"/><materials><material name="bad"/></materials>')), new Resources(loader));
  assert.throws(() => bad.bind(root), { code: 'E_UNSUPPORTED' });

  const variant = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  bare.userData.ogreSchemes = { red: variant }; a.material = bare; b.material = [bare, pass];
  const scheme = make(target('camera="camera" scheme="red"')); scheme.bind(root);
  const fake = renderer(() => { assert.equal(a.material, variant); assert.equal(b.material[0], variant); assert.equal(b.material[1], pass); });
  scheme.update(fake);
  assert.equal(a.material, bare); assert.equal(b.material[0], bare);
  const failure = renderer(() => { throw Error('scheme failure'); });
  assert.throws(() => scheme.update(failure)); assert.equal(a.material, bare);
  const fallback = make(target('camera="camera" scheme="unknown"')); fallback.bind(root); fallback.update(renderer());
  const copy2 = cloneMaterial(copy);
  assert.equal(materialVariantOf(copy2, copy), true);
  assert.equal(materialVariantOf(copy2, bare), true);
  const circular = cloneMaterial(material);
  assert.equal(circular.userData.ogreTechniques[0], material);
  assert.notEqual(circular.userData, material.userData);
});

test('GPU-program sampler bindings support 3D targets and reflection matrices', () => {
  const loader = new OgreMaxLoader();
  const material = new THREE.ShaderMaterial({ uniforms: { volume: { value: null } } });
  material.name = 'program'; material.userData.ogreTextureSlots = ['uniform:volume']; loader.materials.set('program', material);
  for (const attributes of ['textureType="3d" pixelFormat="FLOAT32_RGBA"', 'renderObjectName="reference"']) {
    const runtime = renderTextures(definition(target(`camera="camera" ${attributes}`, '<renderPlane z="1"/><materials><material name="program"/></materials>')), new Resources(loader));
    const root = graph(); root.getObjectByName('reference').material = material;
    runtime.bind(root);
    const derived = root.getObjectByName('reference').material;
    assert.equal(derived.uniforms.volume.value, runtime.entries.get('rt').target.texture);
    assert.equal(material.uniforms.volume.value, null);
    const copy = cloneMaterial(derived);
    assert.equal(copy.uniforms.volume, derived.uniforms.volume);
    assert.notEqual(copy.uniforms, derived.uniforms);
    if (attributes.startsWith('render')) assert.equal(derived.uniforms.ogreProjection.value, runtime.entries.get('rt').projection);
    else assert.equal(derived.uniforms.volume.value.type, THREE.FloatType);
  }
  for (const slot of ['nonexistent', 'uniform:missing']) {
    material.userData.ogreTextureSlots = [slot];
    const runtime = renderTextures(definition(target('camera="camera"', '<materials><material name="program"/></materials>')), new Resources(loader));
    assert.throws(() => runtime.bind(graph()));
  }
});
