import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { xml, context } from './helpers.js';
import { scene, light, camera, plane, billboards, environment } from '../src/scene.js';

test('scene hierarchy preserves transforms, properties and converts coordinates on request', () => {
  const input = '<scene upAxis="z" unitsPerMeter="100"><nodes><node name="a" visibility="false"><position z="100"/><node name="b"><position x="10"/></node><entity name="first"/><entity name="second" visible="false"/><userData><property name="mass" type="float" data="1.5"/><property name="active" type="bool" data="true"/><property name="label" data="hi"/><property name="count" type="int" data="2"/></userData></node></nodes><environment><colourBackground r="0.1" g="0.2" b="0.3"/><colourAmbient r="0.4" g="0.4" b="0.4"/></environment></scene>';
  const ctx = context(); const data = scene(xml(input), ctx);
  assert.equal(data.entities.length, 2); assert.equal(data.root.background.r, 0.1);
  assert.equal(data.root.getObjectByName('a').position.z, 100); assert.equal(data.root.getObjectByName('b').position.x, 10);
  assert.equal(data.root.getObjectByName('a').visible, false); assert.equal(data.root.getObjectByName('a').userData.mass, 1.5);
  ctx.convertCoordinates = true; const converted = scene(xml(input), ctx);
  const position = converted.root.getObjectByName('a').getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(position.y - 1) < 1e-8); assert.equal(converted.root.up.y, 1);
  for (const invalid of ['<scene upAxis="w"/>', '<scene unitsPerMeter="0"/>']) assert.throws(() => scene(xml(invalid), ctx));
});

test('lights and cameras create native objects and reject invalid definitions', () => {
  for (const type of ['point', 'directional', 'spot', 'rect']) {
    const result = light(xml(`<light type="${type}" name="l"><normal z="-1"/><lightRange inner="0.5" outer="1"/><lightSourceSize width="2" height="3"/></light>`));
    assert.equal(result.isLight, true); assert.equal(result.name, 'l');
  }
  assert.ok(light(xml('<light/>')).isPointLight);
  assert.ok(light(xml('<light type="spot"/>')).target);
  assert.throws(() => light(xml('<light type="bad"/>')));
  assert.ok(camera(xml('<camera/>')).isPerspectiveCamera);
  assert.ok(camera(xml('<camera projectionType="orthographic" aspectRatio="2"/>')).isOrthographicCamera);
  for (const invalid of ['<camera projectionType="bad"/>', '<camera><clipping near="2" far="1"/></camera>', '<camera aspectRatio="0"/>']) assert.throws(() => camera(xml(invalid)));
  const data = scene(xml('<scene><light/><camera/><nodes><node><light/><camera/></node></nodes></scene>'), context());
  let count = 0; data.root.traverse(o => { if (o.isCamera || o.isLight) count++; }); assert.equal(count, 4);
});

test('planes, sprites, fog, targets and node animation work with Three.js', () => {
  const ctx = context();
  const p = plane(xml('<plane name="p" distance="2" width="4" height="6" uTile="2"><normal y="1"/></plane>'), ctx);
  assert.ok(p.isMesh); assert.equal(p.geometry.attributes.uv.getX(1), 2);
  assert.throws(() => plane(xml('<plane/>'), ctx));
  const sprites = billboards(xml('<billboardSet><billboard/><billboard width="2"><colourDiffuse r="1" g="0" b="0"/></billboard></billboardSet>'), ctx);
  assert.equal(sprites.children.length, 2); assert.equal(sprites.children[1].scale.x, 2);
  assert.throws(() => billboards(xml('<billboardSet type="orientedSelf"/>'), ctx));
  const result = new THREE.Scene();
  environment(xml('<environment><fog mode="linear" linearStart="2" linearEnd="9"/></environment>'), result, ctx); assert.equal(result.fog.far, 9);
  environment(xml('<environment><fog mode="exp2" expDensity="0.2"/></environment>'), result, ctx); assert.equal(result.fog.density, 0.2);
  assert.throws(() => environment(xml('<environment><fog mode="exp"/></environment>'), result, ctx));
  const input = '<scene><nodes><node name="target"><position x="3"/></node><node name="look"><lookTarget nodeName="target"/></node><node name="track"><trackTarget nodeName="target"><offset y="1"/></trackTarget></node><node name="position"><lookTarget><position x="2"/></lookTarget><plane><normal z="1"/></plane><billboardSet><billboard/></billboardSet><animations><animation name="move" length="1"><keyframe time="0"/><keyframe time="1"><translation x="1"/></keyframe></animation></animations></node></nodes></scene>';
  const data = scene(xml(input), ctx); assert.equal(data.root.animations.length, 1);
  const target = data.root.getObjectByName('target'); const track = data.root.getObjectByName('track'); const previous = track.quaternion.clone();
  target.position.x = 5; data.root.userData.updateOgre(); assert.ok(previous.angleTo(track.quaternion) > 0);
  assert.throws(() => scene(xml('<scene><nodes><node><lookTarget nodeName="missing"/></node></nodes></scene>'), ctx));
});

test('look targets honour source negative-Z, local direction and coordinate space', () => {
  for (const space of ['local', 'parent', 'world']) {
    const source = `<scene><nodes><node name="parent"><position x="10"/><node name="eye"><lookTarget relativeTo="${space}"><position x="20"/><localDirection x="1"/></lookTarget></node></node></nodes></scene>`;
    const root = scene(xml(source), context()).root; const eye = root.getObjectByName('eye');
    const direction = new THREE.Vector3(1, 0, 0).applyQuaternion(eye.getWorldQuaternion(new THREE.Quaternion()));
    assert.ok(direction.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
  }
  const root = scene(xml('<scene><nodes><node name="eye"><lookTarget><position x="1"/></lookTarget></node></nodes></scene>'), context()).root;
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(root.getObjectByName('eye').quaternion);
  assert.ok(direction.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
  for (const target of ['<lookTarget relativeTo="bad"/>', '<lookTarget><localDirection/></lookTarget>']) assert.throws(() => scene(xml(`<scene><nodes><node>${target}</node></nodes></scene>`), context()));
});
