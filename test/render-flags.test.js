import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context } from './helpers.js';
import { scene, plane, billboards } from '../src/scene.js';
import { flagAliases, combineFlags, renderFlags, renderQueue } from '../src/render-flags.js';

test('XML flag aliases support unsigned boundaries, independent namespaces and human errors', () => {
  const result = scene(xml('<scene><queryFlags><queryFlag name="first"/><queryFlag name="last" bit="31"/><queryFlag name="__proto__" bit="31"/></queryFlags><visibilityFlags><visibilityFlag name="first" bit="4"/></visibilityFlags></scene>'), { ...context(), strict: true }).root;
  const query = result.userData.ogreQueryFlagAliases;
  assert.equal(combineFlags(query, []), 0);
  assert.equal(combineFlags(query, ['last']), 2147483648);
  assert.equal(combineFlags(query, ['first', 'last', '__proto__', 'first']), 2147483649);
  assert.equal(combineFlags(result.userData.ogreVisibilityFlagAliases, ['first']), 16);
  for (const names of [['missing'], [2]]) assert.throws(() => combineFlags(query, names));
  assert.throws(() => combineFlags({}, []));
  assert.throws(() => combineFlags(query, 'first'));
  for (const value of [NaN, -1, 4294967296]) assert.throws(() => combineFlags(new Map([['bad', value]]), ['bad']));
  // Empty/duplicate names are accepted by the primary reader, not human errors.
  const named = scene(xml('<scene><queryFlags><queryFlag/><queryFlag name="x"/><queryFlag name="x" bit="31"/></queryFlags></scene>'), context()).root;
  assert.deepEqual(named.userData.ogreQueryFlagDeclarations, [{ name: '', bit: 0 }, { name: 'x', bit: 0 }, { name: 'x', bit: 31 }]);
  assert.equal(combineFlags(named.userData.ogreQueryFlagAliases, ['', 'x']), 2147483649);
  for (const content of ['<typo/>', '<queryFlag name="x" bit="32"/>', '<queryFlag name="x" bit="-1"/>', '<queryFlag name="x" bit="1.5"/>']) {
    assert.throws(() => scene(xml(`<scene><queryFlags>${content}</queryFlags></scene>`), context()));
  }
});

test('source flag vectors replace whole blocks, retain duplicate/empty records and publish atomically after validation', () => {
  for (const kind of ['query', 'visibility']) for (const later of ['', `<${kind}Flag name="replacement" bit="31"/>`, `<${kind}Flag name="same" bit="1"/><${kind}Flag name="same" bit="2"/><${kind}Flag/>`]) {
    const source = xml(`<scene><${kind}Flags><${kind}Flag name="old" bit="7"/></${kind}Flags><${kind}Flags>${later}</${kind}Flags></scene>`), before = source.toString();
    const holder = { userData: {} }; flagAliases(source, holder); assert.equal(source.toString(), before);
    const prefix = `ogre${kind === 'query' ? 'Query' : 'Visibility'}Flag`, map = holder.userData[`${prefix}Aliases`], vector = holder.userData[`${prefix}Declarations`];
    assert.equal(map.has('old'), false); assert.equal(vector.length, later ? (later.includes('same') ? 3 : 1) : 0);
    if (map.has('same')) { assert.equal(combineFlags(map, ['same']), 4); assert.equal(combineFlags(map, ['']), 1); vector[0].bit = 30; assert.equal(map.get('same'), 4); }
    else if (later) assert.equal(map.get('replacement'), 2147483648);
    const clone = new THREE.Scene(); clone.userData = holder.userData;
    assert.deepEqual(clone.clone().userData[`${prefix}Declarations`], vector);
  }
  const holder = { userData: { retained: 1, ogreQueryFlagAliases: new Map([['before', 2]]) } }, original = holder.userData.ogreQueryFlagAliases;
  for (const source of ['<scene><queryFlags><queryFlag name="valid"/></queryFlags><visibilityFlags><visibilityFlag bit="32"/></visibilityFlags></scene>', '<scene><queryFlags><queryFlag bit="32"/></queryFlags><queryFlags/></scene>']) {
    assert.throws(() => flagAliases(xml(source), holder), { code: 'E_RANGE' });
    assert.equal(holder.userData.ogreQueryFlagAliases, original); assert.equal(holder.userData.ogreVisibilityFlagAliases, undefined); assert.equal(holder.userData.retained, 1);
  }
});

test('planes and billboard quads apply native layer, queue and independent query masks', () => {
  const flags = 'visibilityFlags="2" queryFlags="4" renderQueue="overlay" castShadows="true"';
  const objects = [plane(xml(`<plane ${flags}><normal z="1"/></plane>`), context()), billboards(xml(`<billboardSet ${flags}><billboard/></billboardSet>`), context()).children[0]];
  for (const object of objects) {
    assert.equal(object.layers.mask, 2);
    assert.equal(object.renderOrder, 100 * 65536);
    assert.equal(object.castShadow, true);
    object.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.1, 0.1, 5), new THREE.Vector3(0, 0, -1));
    ray.layers.mask = 2;
    ray.params.OgreMax = { queryMask: 1 };
    assert.equal(ray.intersectObject(object).length, 0);
    ray.params.OgreMax.queryMask = 4;
    assert.ok(ray.intersectObject(object).length > 0);
  }
});

test('ordinary XML movables default to OGRE main queue but preserve explicit inherited orders', () => {
  const ordinary = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  renderFlags(xml('<entity/>'), ordinary);
  assert.equal(ordinary.renderOrder, 50 * 65536);
  const priority = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  renderFlags(xml('<entity renderQueuePriority="7"/>'), priority);
  assert.equal(priority.renderOrder, 50 * 65536 + 7);
  const inherited = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  inherited.renderOrder = 70 * 65536;
  renderFlags(xml('<entity/>'), inherited);
  assert.equal(inherited.renderOrder, 70 * 65536);
});

test('render queues validate integer ranges and preserve inherited ordering', () => {
  assert.equal(renderQueue(xml('<entity/>')), 50 * 65536);
  assert.equal(renderQueue(xml('<entity/>'), 123), 123);
  assert.equal(renderQueue(xml('<entity renderQueue="MAIN" renderQueuePriority="7"/>')), 50 * 65536 + 7);
  assert.equal(renderQueue(xml('<entity renderQueue="255" renderQueuePriority="65535"/>')), 16777215);
  assert.equal(renderQueue(xml('<entity renderQueuePriority="2"/>'), 50 * 65536), 50 * 65536 + 2);
  assert.equal(renderQueue(xml('<entity renderQueue="main+5"/>')), 55 * 65536);
  assert.equal(renderQueue(xml('<entity renderQueue=" Main + 5 " renderQueuePriority="7"/>')), 55 * 65536 + 7);
  assert.equal(renderQueue(xml('<entity renderQueue="overlay+255"/>')), 105 * 65536);
  assert.equal(renderQueue(xml('<entity renderQueue="max+0"/>')), 105 * 65536);
  for (const attributes of ['renderQueue="256"', 'renderQueuePriority="65536"', 'renderQueue="-1"', 'renderQueue="1.2"', 'renderQueue="typo"']) {
    assert.throws(() => renderQueue(xml(`<entity ${attributes}/>`)));
  }
  for (const value of ['missing+1', 'main+256', 'main+9007199254740992', 'main+', 'main+-1', 'main+1.5', '10+1']) {
    assert.throws(() => renderQueue(xml(`<entity renderQueue="${value}"/>`)));
  }
});

test('movable flags keep independent ray query masks, including cloned objects', () => {
  const object = new THREE.Object3D();
  let hits = 0;
  object.raycast = () => { hits++; };
  renderFlags(xml('<entity visibilityFlags="2147483648" queryFlags="2" renderingDistance="10" castShadows="true" receiveShadows="true" visible="false"/>'), object);
  assert.equal(object.layers.mask, 2147483648);
  assert.equal(object.visible, false);
  assert.equal(object.castShadow, true);
  assert.equal(object.receiveShadow, true);
  assert.equal(object.userData.ogreRenderingDistance, 10);
  object.raycast({ params: {} }, []);
  object.raycast({ params: { OgreMax: {} } }, []);
  object.raycast({ params: { OgreMax: { queryMask: 1 } } }, []);
  assert.equal(hits, 2);
  const copy = new THREE.Object3D();
  copy.userData.ogreQueryFlags = 1;
  object.raycast.call(copy, { params: { OgreMax: { queryMask: 1 } } }, []);
  assert.equal(hits, 3);
  renderFlags(xml('<entity/>'), object);
  assert.equal(object.userData.ogreQueryFlags, 0xffffffff);
  assert.equal(object.layers.mask, 2147483648);
  for (const attributes of ['visibilityFlags="4294967296"', 'queryFlags="4294967296"', 'renderingDistance="-1"']) {
    assert.throws(() => renderFlags(xml(`<entity ${attributes}/>`), new THREE.Object3D()));
  }
});
