import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OgreMaxLoader, queryOgreScene, getOgreQueryBounds } from '../OgreMaxLoader.js';
import { context, xml, transport, meshXML, submesh, skeletonXML, weights, geo } from './helpers.js';
import { scene, camera, billboards } from '../src/scene.js';

const cube = (name = 'cube', flags = 0xffffffff) => {
  const vertices = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) vertices.push(x, y, z);
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const object = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()); object.name = name; object.userData.ogreQueryFlags = flags; return object;
};
const names = results => results.map(record => record.object.name);
const boxQuery = box => ({ type: 'box', box });
const allBox = () => new THREE.Box3(new THREE.Vector3(-1000, -1000, -1000), new THREE.Vector3(1000, 1000, 1000));

test('generic query family uses XML bit-31 masks, source movable aggregation and independent visibility/layers', async t => {
  transport(t, { 'body.mesh.xml': meshXML('', submesh() + submesh()) });
  for (const dialect of ['ogremax', 'dotscene']) for (const strict of [false, true]) for (const mode of ['ogre', 'three']) {
    const loader = new OgreMaxLoader(); loader.sceneDialect = dialect; loader.strict = strict; loader.lightingMode = mode;
    const text = '<scene><queryFlags><queryFlag name="__proto__" bit="31"/></queryFlags><nodes><node><entity name="body" meshFile="body.mesh" queryFlags="2147483648" visibilityFlags="2" visible="false"/><plane name="plane" queryFlags="1"><normal z="1"/></plane></node></nodes></scene>',
      root = await loader.parseAsync(text), original = root.getObjectByName('body'), geometryBounds = [];
    original.traverse(object => { if (object.geometry) geometryBounds.push([object.geometry, object.geometry.boundingBox, object.geometry.boundingSphere]); });
    root.visible = false;
    const records = queryOgreScene(root, boxQuery(allBox()), { queryMask: root.userData.ogreQueryFlagAliases.get('__proto__') });
    assert.deepEqual(names(records), ['body']); assert.equal(records[0].object, original); assert.equal(records[0].type, 'entity');
    assert.deepEqual(records[0].box.min.toArray(), [0, 0, 0]); assert.deepEqual(records[0].box.max.toArray(), [1, 1, 0]);
    assert.equal(records[0].sphere.radius, 1); assert.deepEqual(records[0].sphere.center.toArray(), [0, 0, 0]);
    assert.deepEqual(queryOgreScene(root, boxQuery(allBox()), { queryMask: 0 }), []);
    assert.deepEqual(names(queryOgreScene(root, boxQuery(allBox()), { queryMask: 1 })), ['plane']);
    records[0].box.min.x = -500; records[0].sphere.center.x = -500;
    assert.equal(getOgreQueryBounds(root)[0].box.min.x, 0);
    assert.equal(original.visible, false); assert.equal(root.visible, false);
    for (const [geometry, box, sphere] of geometryBounds) { assert.equal(geometry.boundingBox, box); assert.equal(geometry.boundingSphere, sphere); }
  }
});

test('ray queries preserve source face/inside rules and nonunit parameter distances on all signed axes', () => {
  const root = new THREE.Scene(), body = cube(); root.add(body);
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const origin = new THREE.Vector3().setComponent(axis, sign * 3), direction = new THREE.Vector3().setComponent(axis, -sign * 2);
    const ray = new THREE.Ray(origin, direction), original = { origin: origin.toArray(), direction: direction.toArray() };
    const result = queryOgreScene(root, { type: 'ray', ray }); assert.equal(result.length, 1); assert.equal(result[0].distance, 1);
    assert.deepEqual(ray.origin.toArray(), original.origin); assert.deepEqual(ray.direction.toArray(), original.direction);
    ray.origin.setComponent(axis, sign); ray.direction.setComponent(axis, sign);
    assert.deepEqual(queryOgreScene(root, { type: 'ray', ray }), [], 'Source outward surface is not a forward hit');
    ray.direction.setComponent(axis, -sign);
    assert.equal(queryOgreScene(root, { type: 'ray', ray })[0].distance, sign === 1 ? -0 : 0, 'Source inward face division retains signed zero');
  }
  assert.equal(queryOgreScene(root, { type: 'ray', ray: new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(1, 0, 0)) })[0].distance, 0);
  assert.deepEqual(queryOgreScene(root, { type: 'ray', ray: new THREE.Ray(new THREE.Vector3(3, 2, 0), new THREE.Vector3(-1, 0, 0)) }), []);
  assert.equal(queryOgreScene(root, { type: 'ray', ray: new THREE.Ray(new THREE.Vector3(3, 3, 3), new THREE.Vector3(-1, -1, -1)) })[0].distance, 2);
  const later = cube('later'); later.position.x = -5; root.add(later);
  const earlier = cube('earlier'); earlier.position.x = 5; root.add(earlier);
  const query = { type: 'ray', ray: new THREE.Ray(new THREE.Vector3(10, 0, 0), new THREE.Vector3(-1, 0, 0)) };
  assert.deepEqual(names(queryOgreScene(root, query)), ['cube', 'later', 'earlier']);
  assert.deepEqual(names(queryOgreScene(root, query, { sortByDistance: true, maxResults: 2 })), ['earlier', 'cube']);
  assert.deepEqual(queryOgreScene(root, query, { maxResults: 0 }), []);
});

test('box/sphere/volume/intersection queries preserve inclusive broad phase and OR volumes without duplicates', () => {
  const root = new THREE.Scene(), a = cube('a', 1), b = cube('b', 2), c = cube('c', 1); b.position.x = 2; c.position.x = 10; root.add(a, b, c);
  const point = new THREE.Box3(new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0));
  assert.deepEqual(names(queryOgreScene(root, boxQuery(point))), ['a', 'b']);
  assert.deepEqual(names(queryOgreScene(root, { type: 'sphere', sphere: new THREE.Sphere(new THREE.Vector3(0, 0, 0), 0) })), ['a']);
  assert.deepEqual(names(queryOgreScene(root, { type: 'sphere', sphere: new THREE.Sphere(new THREE.Vector3(2 + Math.sqrt(3), 0, 0), 0) })), ['b']);
  const xPositive = { planes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -1)] }, xNegative = { planes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -1)], outside: 'positive' };
  assert.deepEqual(names(queryOgreScene(root, { type: 'volumes', volumes: [xPositive] })), ['a', 'b', 'c']);
  assert.deepEqual(names(queryOgreScene(root, { type: 'volumes', volumes: [xNegative, xNegative] })), ['a', 'b']);
  assert.deepEqual(names(queryOgreScene(root, { type: 'volumes', volumes: [{ planes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -20)] }, xNegative] })), ['a', 'b']);
  assert.deepEqual(names(queryOgreScene(root, { type: 'volumes', volumes: [{ planes: [] }] })), ['a', 'b', 'c']);
  assert.deepEqual(queryOgreScene(root, { type: 'volumes', volumes: [] }), []);
  assert.deepEqual(queryOgreScene(root, { type: 'intersection' }).map(pair => [pair.first.object.name, pair.second.object.name]), [['a', 'b']]);
  assert.deepEqual(queryOgreScene(root, { type: 'intersection' }, { queryMask: 1 }), []);
  assert.deepEqual(queryOgreScene(root, boxQuery(allBox()), { types: [] }), []);
  assert.deepEqual(queryOgreScene(root, boxQuery(new THREE.Box3())), []);
});

test('camera and light source query bounds use parent origins, raw frustum boxes and finite infinite-far fallback', () => {
  for (const dialect of ['ogremax', 'dotscene']) for (const projection of ['perspective', 'orthographic']) for (const far of [10, 0]) {
    const ctx = { ...context(), sceneDialect: dialect }, data = scene(xml(`<scene><nodes><node name="parent"><position x="20"/><scale x="2" y="3" z="4"/><camera name="view" type="${projection}" orthoWidth="2" aspectRatio="1" fov="1.5707963267948966" queryFlags="4"><position x="100"/><normal y="1"/><clipping near="1" far="${far}"/></camera><light name="lamp" type="point" queryFlags="8"><position x="100"/></light></node></nodes></scene>`), ctx), records = getOgreQueryBounds(data.root), view = records.find(record => record.type === 'camera'), lamp = records.find(record => record.type === 'light');
    assert.deepEqual(lamp.box.min.toArray(), [20, 0, 0]); assert.deepEqual(lamp.box.max.toArray(), [20, 0, 0]); assert.equal(lamp.sphere.radius, 0);
    assert.deepEqual(view.sphere.center.toArray(), [20, 0, 0]); assert.equal(view.sphere.radius, 6);
    assert.deepEqual(queryOgreScene(data.root, boxQuery(allBox())), [], 'Source factory queries do not implicitly enumerate cameras or default-excluded lights');
    assert.deepEqual(names(queryOgreScene(data.root, boxQuery(allBox()), { types: ['camera'] })), ['view'], 'Camera selection is an explicit graph-bridge extension');
    const extent = far || 100000, half = projection === 'perspective' ? extent * Math.tan(Math.PI / 4) : 1;
    assert.ok(Math.abs(view.box.min.x - (20 - half * 2)) < 1e-8); assert.equal(view.box.min.z, -extent * 4); assert.equal(view.box.max.z, 0);
    assert.deepEqual(names(queryOgreScene(data.root, boxQuery(new THREE.Box3(new THREE.Vector3(20, 0, 0), new THREE.Vector3(20, 0, 0))), { types: ['light'] })), ['lamp']);
    const clone = view.object.clone(), carrier = new THREE.Group(); carrier.position.x = 20; carrier.scale.set(2, 3, 4); carrier.add(clone);
    assert.deepEqual(getOgreQueryBounds(carrier)[0].box.min.toArray(), view.box.min.toArray());
    view.object.far = 20; assert.equal(getOgreQueryBounds(data.root)[0].box.min.z, -80, 'Changing converted far invalidates the source zero marker');
  }
  const standalone = camera(xml('<camera><clipping near="1" far="2"/></camera>')); assert.equal(getOgreQueryBounds(standalone)[0].sphere.radius, 1.5);
  const collision = camera(xml('<camera><clipping near="1" far="10"/><userData><property name="ogreQueryCameraFarZero" type="float" data="10"/></userData></camera>'));
  assert.equal(collision.userData.ogreProperties.ogreQueryCameraFarZero, 10);
  assert.equal(getOgreQueryBounds(collision)[0].box.min.z, -10, 'Application data cannot counterfeit a converter-owned far-zero stamp');
  for (const projection of ['perspective', 'orthographic']) {
    const distant = camera(xml(`<camera type="${projection}" aspectRatio="1" fov="1.5707963267948966" orthoWidth="2"><clipping near="300000" far="0"/></camera>`));
    const record = getOgreQueryBounds(distant)[0]; assert.equal(record.box.min.z, -100000); assert.equal(record.sphere.radius, 450000);
    const half = projection === 'perspective' ? 300000 * Math.tan(Math.PI / 4) : 1;
    assert.equal(record.box.max.x, half, 'Source near plane extents survive when infinite-frustum fallback is closer than near');
  }
});

test('billboard set query bounds follow source default dimension expansion and single movable identity', () => {
  const set = billboards(xml('<billboardSet name="set" width="2" height="3" queryFlags="2147483648"><billboard width="100" height="100"><position x="5"/></billboard><billboard><position x="-5"/></billboard></billboardSet>'), context());
  const root = new THREE.Scene(); root.add(set);
  const record = getOgreQueryBounds(root)[0]; assert.equal(record.object, set); assert.equal(record.type, 'billboardSet');
  assert.deepEqual(record.box.min.toArray(), [-8, -3, -3]); assert.deepEqual(record.box.max.toArray(), [8, 3, 3]); assert.equal(record.sphere.radius, Math.sqrt(82));
  assert.deepEqual(queryOgreScene(root, boxQuery(allBox()), { queryMask: 2147483648 }), [], 'Source default excludes FX');
  assert.deepEqual(names(queryOgreScene(root, boxQuery(allBox()), { queryMask: 2147483648, types: ['billboardSet'] })), ['set']);
  set.children[0].position.x = 10; set.userData.ogreBillboardQueryDimensions[1] = 4;
  assert.deepEqual(getOgreQueryBounds(root)[0].box.max.toArray(), [14, 4, 4]);
  const clone = set.clone(); assert.deepEqual(getOgreQueryBounds(clone)[0].box.max.toArray(), [14, 4, 4]);
  const empty = billboards(xml('<billboardSet/>'), context()); assert.equal(getOgreQueryBounds(empty)[0].box.isEmpty(), true);
  assert.equal(queryOgreScene(empty, { type: 'sphere', sphere: new THREE.Sphere(new THREE.Vector3(), 0) }, { types: ['billboardSet'] }).length, 1);
  assert.deepEqual(queryOgreScene(empty, { type: 'ray', ray: new THREE.Ray() }), []);
});

test('entity attachment boxes enlarge source AABB but not base mesh radius, independent of skin motion', async t => {
  transport(t, { 'body.mesh.xml': meshXML('<skeletonlink name="body.skeleton"/>', submesh(weights)), 'body.skeleton.xml': skeletonXML() });
  const loader = new OgreMaxLoader(), root = await loader.parseAsync('<scene><nodes><node><entity name="body" meshFile="body.mesh" queryFlags="1"><boneAttachments><boneAttachment bone="root"><position x="10"/><plane name="attachment" width="2" height="2" queryFlags="2"><normal z="1"/></plane></boneAttachment></boneAttachments></entity></node></nodes></scene>');
  const records = getOgreQueryBounds(root), body = records.find(record => record.object.name === 'body'), attached = records.find(record => record.object.name === 'attachment');
  assert.equal(body.box.max.x, 11); assert.equal(body.sphere.radius, 1); assert.deepEqual(attached.box.min.toArray(), [9, -1, 0]);
  const bone = root.getObjectByName('root'); bone.position.x = 3;
  const moved = getOgreQueryBounds(root); assert.equal(moved[0].box.max.x, 14); assert.equal(moved[0].sphere.radius, 1);
  assert.equal(moved[0].box.min.x, 0, 'Default source mesh bounds do not follow deformed vertex positions');
  assert.deepEqual(names(queryOgreScene(root, boxQuery(new THREE.Box3(new THREE.Vector3(12, -1, 0), new THREE.Vector3(14, 1, 0))))), ['body', 'attachment']);
  root.getObjectByName('attachment').removeFromParent(); assert.equal(getOgreQueryBounds(root)[0].box.max.x, 1);
});

test('native instancing, full-detail LOD, adapted aggregate bounds and singular source scales remain queryable', () => {
  const root = new THREE.Scene(), source = cube(), instances = new THREE.InstancedMesh(source.geometry, source.material, 2);
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 0)); instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-5, 0, 0)); root.add(instances);
  assert.deepEqual(getOgreQueryBounds(root)[0].box.min.toArray(), [-6, -1, -1]);
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(10, 0, 0)); assert.equal(getOgreQueryBounds(root)[0].box.max.x, 11);
  instances.count = 0; assert.equal(getOgreQueryBounds(root)[0].box.isEmpty(), true);
  const lod = new THREE.LOD(), small = cube('full'), large = cube('low'); large.scale.setScalar(10); lod.addLevel(small, 0); lod.addLevel(large, 10); root.add(lod);
  const mesh = new THREE.Group(); mesh.userData.ogre = { tag: 'mesh' }; mesh.add(lod); root.remove(lod); root.add(mesh); small.visible = false;
  assert.deepEqual(getOgreQueryBounds(root).find(record => record.object === mesh).box.max.toArray(), [1, 1, 1]);
  assert.equal(getOgreQueryBounds(lod).length, 1); assert.equal(getOgreQueryBounds(lod)[0].object, lod);
  const emptyLOD = new THREE.LOD(), emptyMesh = new THREE.Group(); emptyMesh.userData.ogre = { tag: 'mesh' }; emptyMesh.add(emptyLOD); root.add(emptyMesh);
  assert.equal(getOgreQueryBounds(root).find(record => record.object === emptyMesh).box.isEmpty(), true);
  const adapted = new THREE.Group(); adapted.userData.ogre = { tag: 'particleSystem' }; adapted.add(cube()); root.add(adapted);
  assert.equal(getOgreQueryBounds(root).filter(record => record.object === adapted).length, 1);
  const singular = new THREE.Group(); singular.userData.ogre = { tag: 'entity' }; singular.scale.set(0, -2, 3); singular.add(cube());
  const child = cube('nested'); child.userData.ogre = { tag: 'entity' }; child.position.x = 10; singular.add(child); root.add(singular);
  assert.deepEqual(getOgreQueryBounds(root).find(record => record.object === singular).box.max.toArray(), [0, 2, 3]);
  const duplicate = cube('pass'); duplicate.userData.ogrePass = true; root.add(duplicate);
  const overlay = cube('overlay'); overlay.userData.ogreShadowReceiverOverlay = true; root.add(overlay);
  assert.ok(!names(getOgreQueryBounds(root)).includes('pass')); assert.ok(!names(getOgreQueryBounds(root)).includes('overlay'));
  const hiddenPass = cube(); hiddenPass.userData.ogrePass = true; adapted.add(hiddenPass);
  assert.equal(getOgreQueryBounds(root).find(record => record.object === adapted).sphere.radius, Math.sqrt(3));
});

test('imported query bounds include unused shared geometry and survive clone/JSON independently of renderable deformation', async () => {
  const source = meshXML(geo.replaceAll('geometry', 'sharedgeometry').replace('x="1"', 'x="100"'));
  const loader = new OgreMaxLoader(), dom = xml(source), before = dom.toString();
  for (const root of [loader.parse(dom.ownerDocument).mesh, await loader.parseAsync(dom.ownerDocument)]) {
    assert.equal(root.children[0].geometry.attributes.position.getX(1), 1);
    const record = getOgreQueryBounds(root)[0]; assert.equal(record.box.max.x, 100); assert.equal(record.sphere.radius, 100);
    for (const copy of [root.clone(), new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(root.toJSON())))]) {
      assert.equal(getOgreQueryBounds(copy)[0].box.max.x, 100); copy.userData.ogreMeshQueryBounds.max[0] = 200;
      assert.equal(getOgreQueryBounds(copy)[0].box.max.x, 200); assert.equal(root.userData.ogreMeshQueryBounds.max[0], 100);
    }
    root.userData.ogreMeshQueryBounds.radius = NaN; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); root.userData.ogreMeshQueryBounds.radius = 100;
    root.userData.ogreMeshQueryBounds.min = []; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); root.userData.ogreMeshQueryBounds.min = [0, 0, 0];
    root.userData.ogreMeshQueryBounds.max = [-1, -1, -1]; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); root.userData.ogreMeshQueryBounds.max = [100, 1, 0];
  }
  const empty = loader.parse('<mesh/>').mesh; assert.equal(getOgreQueryBounds(empty)[0].box.isEmpty(), true); assert.equal(getOgreQueryBounds(empty)[0].sphere.radius, 0);
  assert.deepEqual(queryOgreScene(empty, { type: 'ray', ray: new THREE.Ray() }), []);
  assert.deepEqual(queryOgreScene(empty, { type: 'volumes', volumes: [{ planes: [] }] }), []);
  assert.equal(queryOgreScene(empty, { type: 'sphere', sphere: new THREE.Sphere(new THREE.Vector3(), 0) }).length, 1);
  assert.equal(dom.toString(), before);
});

test('query argument human errors reject without changing the graph and corrected calls recover', () => {
  const root = new THREE.Scene(), body = cube(); root.add(body); const good = boxQuery(allBox());
  const cases = [
    [null, {}], [{ type: 'triangle' }, {}], [good, null], [good, []], [good, { queryMask: -1 }], [good, { queryMask: 4294967296 }],
    [good, { queryMask: 1.5 }], [good, { types: 'entity' }], [good, { types: ['__proto__'] }], [good, { maxResults: -1 }],
    [good, { querryMask: 1 }], [{ type: 'box', box: allBox(), sphere: new THREE.Sphere() }, {}],
    [good, { queryMask: null }], [good, { types: null }], [good, { maxResults: null }], [good, { sortByDistance: null }],
    [good, { maxResults: 1.5 }], [good, { sortByDistance: true }], [good, { sortByDistance: 1 }],
    [{ type: 'ray' }, {}], [{ type: 'ray', ray: new THREE.Ray(new THREE.Vector3(), new THREE.Vector3()) }, {}],
    [{ type: 'ray', ray: new THREE.Ray(new THREE.Vector3(NaN, 0, 0), new THREE.Vector3(0, 0, -1)) }, {}],
    [{ type: 'box', box: null }, {}], [{ type: 'box', box: new THREE.Box3(new THREE.Vector3(-Infinity, -1, -1), new THREE.Vector3(Infinity, 1, 1)) }, {}],
    [{ type: 'sphere', sphere: new THREE.Sphere(new THREE.Vector3(), -1) }, {}], [{ type: 'sphere' }, {}],
    [{ type: 'volumes' }, {}], [{ type: 'volumes', volumes: [null] }, {}], [{ type: 'volumes', volumes: [{ planes: [], outside: 'typo' }] }, {}],
    [{ type: 'volumes', volumes: [{ planes: [new THREE.Plane(new THREE.Vector3(), 0)] }] }, {}],
    [{ type: 'volumes', volumes: [{ planes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), NaN)] }] }, {}]
  ];
  const before = body.position.toArray();
  for (const [query, options] of cases) { assert.throws(() => queryOgreScene(root, query, options), error => ['E_FORMAT', 'E_RANGE', 'E_UNSUPPORTED'].includes(error.code)); assert.deepEqual(body.position.toArray(), before); assert.deepEqual(names(queryOgreScene(root, good)), ['cube']); }
  assert.throws(() => getOgreQueryBounds(null), { code: 'E_FORMAT' });
});

test('malformed candidate masks, geometry, cameras and billboard records fail atomically with recovery', () => {
  const root = new THREE.Scene(), body = cube(); root.add(body);
  body.userData.ogreQueryFlags = -1; assert.throws(() => getOgreQueryBounds(root), { code: 'E_RANGE' }); body.userData.ogreQueryFlags = 1;
  body.position.x = NaN; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); body.position.x = 0;
  body.geometry.attributes.position.setX(0, NaN); assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); body.geometry.attributes.position.setX(0, -1);
  const instances = new THREE.InstancedMesh(body.geometry, body.material, 1); root.add(instances); instances.count = 2; assert.throws(() => getOgreQueryBounds(root), { code: 'E_RANGE' }); instances.count = 1;
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(NaN, 0, 0)); assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); instances.setMatrixAt(0, new THREE.Matrix4());
  const native = new THREE.Camera(); root.add(native); assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); native.near = 1; native.far = 10; native.zoom = 1; assert.throws(() => getOgreQueryBounds(root), { code: 'E_UNSUPPORTED' }); root.remove(native);
  const view = new THREE.PerspectiveCamera(); root.add(view); view.near = 0; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); view.near = 1; view.aspect = Infinity; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); root.remove(view);
  const set = billboards(xml('<billboardSet><billboard/></billboardSet>'), context()); root.add(set); set.userData.ogreBillboardQueryDimensions = [0, 1]; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); set.userData.ogreBillboardQueryDimensions = [1, 1]; set.children[0].position.x = NaN; assert.throws(() => getOgreQueryBounds(root), { code: 'E_FORMAT' }); set.children[0].position.x = 0;
  assert.equal(getOgreQueryBounds(root).length, 3);
});
