import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { camera, readCameraValues, scene } from '../src/scene.js';
import { validateCameras } from '../src/camera-preflight.js';
import { context, xml, transport } from './helpers.js';

test('camera decoder/preflight owns values without native projection, geometry, material or resource work', t => {
  for (const constructor of [THREE.PerspectiveCamera, THREE.OrthographicCamera]) t.mock.method(constructor.prototype, 'updateProjectionMatrix', () => { throw new Error('camera allocation'); });
  t.mock.method(THREE.BufferGeometry.prototype, 'setAttribute', () => { throw new Error('geometry allocation'); });
  t.mock.method(THREE.Material.prototype, 'clone', () => { throw new Error('material allocation'); });
  const ctx = { ...context(), material: () => { throw new Error('resource resolution'); }, allocated: new Set() };
  for (const type of ['perspective', 'orthographic']) {
    const source = xml(`<scene><camera name="view" type="${type}" queryFlags="2147483648" visibilityFlags="0"><position x="3"/><normal y="1"/><userData><property name="count" type="int" data="2"/></userData></camera></scene>`), original = source.toString(), node = source.firstChild;
    assert.equal(validateCameras(source, ctx).has(node), true);
    const decoded = readCameraValues(node, 'ogremax', ctx);
    assert.equal(decoded.holder.isCamera, undefined); assert.equal(decoded.holder.position.x, 3);
    assert.deepEqual(decoded.holder.quaternion.toArray(), [0.5, 0, 0, 0.5]);
    assert.equal(decoded.holder.userData.ogreQueryFlags, 2147483648); assert.equal(decoded.holder.userData.ogreVisibilityFlags, 0xffffffff);
    decoded.holder.position.x = 9; decoded.holder.userData.count = 5;
    assert.equal(readCameraValues(node, 'ogremax', ctx).holder.position.x, 3);
    assert.equal(readCameraValues(node, 'ogremax', ctx).holder.userData.count, 2);
    assert.equal(source.toString(), original); assert.equal(ctx.allocated.size, 0);
  }
});

test('whole camera family rejects malformed public values before resources with immutable DOM and corrected retries', async t => {
  const requests = transport(t, {}), borrowed = new THREE.MeshBasicMaterial(); let disposed = 0;
  borrowed.addEventListener('dispose', () => disposed++);
  const invalid = [
    '<camera type="mistake"/>', '<camera type="perspective" projectionType="orthographic"/>',
    '<camera aspectRatio="0"/>', '<camera orthoWidth="-1"/>', '<camera fov="0"/>', '<camera fov="3.141592653589793"/>',
    '<camera fov="NaN"/>', '<camera><clipping near="0"/></camera>', '<camera><clipping near="5" far="4"/></camera>',
    '<camera type="orthographic"><clipping near="1e308" far="0"/></camera>', '<camera visible="mistake"/>',
    '<camera queryFlags="4294967296"/>', '<camera visibilityFlags="-1"/>', '<camera><position x="1oops"/></camera>',
    '<camera><rotation qx="NaN" qy="0" qz="0" qw="1"/></camera>', '<camera><scale factor="NaN"/></camera>',
    '<camera><normal x="NaN"/></camera>', '<camera><lookTarget><position x="1oops"/></lookTarget></camera>',
    '<camera><trackTarget><offset x="1oops"/></trackTarget></camera>', '<camera><customParameters><customParameter x="1e40"/></customParameters></camera>',
    '<camera><noteTracks><noteTrack><note time="mistake"/></noteTrack></noteTracks></camera>',
    '<camera><userData><property name="value" type="int" data="1.5"/></userData></camera>'
  ];
  for (const strict of [false, true]) for (const mode of ['ogre', 'three']) for (const dialect of ['ogremax', 'dotscene']) for (const reader of ['scene', 'model']) for (const definition of invalid) {
    const loader = new OgreMaxLoader(); loader.strict = strict; loader.lightingMode = mode; loader.sceneDialect = dialect;
    loader.materials.set('borrowed', borrowed); let mounted = 0;
    loader.adapters.resourceLocation = () => { mounted++; return new Map(); };
    const resource = '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><renderTextures/>',
      text = reader === 'scene' ? `<scene>${resource}<nodes><node>${definition}<entity meshFile="missing.mesh"/></node></nodes></scene>` : `<model><node>${definition}<entity meshFile="missing.mesh"/></node></model>`,
      source = xml(text), original = source.toString();
    assert.throws(() => loader.parse(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), definition);
    await assert.rejects(loader.parseAsync(source.ownerDocument), error => ['E_FORMAT', 'E_RANGE'].includes(error.code), definition);
    assert.equal(mounted, 0); assert.equal(requests.length, 0); assert.equal(source.toString(), original); assert.equal(disposed, 0);
    const valid = '<camera name="recovered" type="orthographic" orthoWidth="2" aspectRatio="1"><clipping near="0" far="10"/></camera><plane material="borrowed"><normal y="1"/></plane>',
      corrected = reader === 'scene' ? `<scene><nodes><node>${valid}</node></nodes></scene>` : `<model><node>${valid}</node></model>`;
    const result = await loader.parseAsync(corrected), view = result.getObjectByName('recovered');
    assert.equal(view.isOrthographicCamera, true); assert.equal(view.near, 0); assert.equal(view.far, 10); assert.equal(disposed, 0);
  }
});

test('camera preflight follows only recognized owners and first environment, without making opaque XML active', () => {
  const ctx = context(), source = xml('<scene><camera/><environment><camera/></environment><environment><camera fov="0"/></environment><unknown><node><camera fov="0"/></node></unknown><node><camera fov="0"/></node><nodes><modelInstance><camera/><entity><boneAttachments><boneAttachment><camera/></boneAttachment></boneAttachments></entity></modelInstance></nodes><staticGeometries><staticGeometry><entities><entity><boneAttachments><boneAttachment><camera fov="0"/></boneAttachment></boneAttachments></entity></entities></staticGeometry></staticGeometries></scene>');
  const checked = validateCameras(source, ctx);
  assert.deepEqual(Array.from(source.getElementsByTagName('camera')).map(node => checked.has(node)), [true, true, false, false, false, true, true, false]);
  for (const owner of ['constructor', 'toString', '__proto__']) assert.equal(validateCameras(xml(`<${owner}><node><camera fov="0"/></node></${owner}>`), ctx).has(source.firstChild), false);
  const data = scene(xml('<scene/>'), ctx), destination = new THREE.Group();
  assert.throws(() => data.populate(xml('<boneAttachment><camera fov="0"/></boneAttachment>'), destination), { code: 'E_FORMAT' });
  assert.equal(destination.children.length, 0);
  data.populate(xml('<boneAttachment><camera name="late" fvo="1"/></boneAttachment>'), destination);
  assert.equal(destination.children[0].isPerspectiveCamera, true); assert.equal(ctx.diagnostics.filter(value => value.path === 'camera/@fvo').length, 1);
});

test('camera warnings are exactly once in all public readers while strict and target finalization stay active', async () => {
  for (const reader of ['scene', 'model']) for (const asynchronous of [false, true]) {
    const loader = new OgreMaxLoader(), definition = '<camera name="view" fvo="1"><clipping neer="1"/><normal z="-1" typo="1"/><userData><property name="value" type="int" data="2" typo="1"/></userData></camera>',
      text = reader === 'scene' ? `<scene><camera name="root"/><environment><camera name="env"/></environment><nodes><node>${definition}</node></nodes></scene>` : `<model><node>${definition}</node></model>`;
    const result = asynchronous ? await loader.parseAsync(text) : loader.parse(text)[reader];
    assert.equal(result.getObjectByName('view').isCamera, true);
    assert.deepEqual(loader.diagnostics.map(entry => entry.path).sort(), ['camera/@fvo', 'clipping/@neer', 'normal/@typo', 'property/@typo'].sort());
    loader.strict = true; assert.throws(() => loader.parse(text), { code: 'E_UNSUPPORTED' }); await assert.rejects(loader.parseAsync(text), { code: 'E_UNSUPPORTED' });
  }
  const root = xml('<scene><camera><lookTarget nodeName="missing"/></camera></scene>');
  assert.equal(validateCameras(root, context()).has(root.firstChild), true);
  assert.throws(() => scene(root, context()).finalize(), { code: 'E_RANGE' });
});

test('camera decoder retains source defaults, model setter order, infinite clips and DotScene ignored-value selection', () => {
  const ctx = context();
  for (const reader of ['scene', 'model']) for (const dialect of ['ogremax', 'dotscene']) {
    const node = xml('<camera name="view"><rotation axisX="0" axisY="1" angle="0.5"/><normal/><normal z="-1"/><clipping near="2" far="0"/></camera>');
    if (dialect === 'dotscene') { assert.throws(() => readCameraValues(node, dialect, ctx, reader), { code: 'E_FORMAT' }); continue; }
    const values = readCameraValues(node, dialect, ctx, reader), converted = camera(node, dialect, ctx, reader);
    assert.equal(values.near, 2); assert.equal(values.far, Infinity); assert.equal(values.fov, Math.PI / 2); assert.equal(values.aspect, 1.33);
    assert.deepEqual(converted.quaternion.toArray(), values.holder.quaternion.toArray());
    assert.equal(converted.projectionMatrix.elements.every(Number.isFinite), true); assert.equal(converted.projectionMatrixInverse.elements.every(Number.isFinite), true);
    assert.deepEqual(converted.clone().quaternion.toArray(), converted.quaternion.toArray());
  }
  const selected = xml('<camera><clipping near="1" far="10"/><clipping near="mistake"/><normal z="-1"/><normal x="mistake"/></camera>');
  const values = readCameraValues(selected, 'dotscene', ctx); assert.equal(values.far, 10); assert.deepEqual(values.holder.quaternion.toArray(), [0, 0, 0, 1]);
  assert.throws(() => readCameraValues(selected, 'ogremax', ctx), { code: 'E_FORMAT' });
});
