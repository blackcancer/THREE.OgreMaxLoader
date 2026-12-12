import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { sky } from '../src/sky.js';
import { fog } from '../src/fog.js';
import { environment } from '../src/scene.js';
import { environmentVocabulary, validateEnvironmentXML } from '../src/environment-xml.js';
import { xml, context, transport } from './helpers.js';

const wrap = body => `<scene><environment>${body}</environment></scene>`;
const fields = [
  ['<colourAmbient typo="1"/>', 'colourAmbient/@typo'], ['<colourBackground><constructor/></colourBackground>', 'colourBackground/constructor'],
  ['<clipping typo="1"/>', 'clipping/@typo'], ['<fog typo="1"/>', 'fog/@typo'], ['<fog><colourDiffuse typo="1"/></fog>', 'colourDiffuse/@typo'],
  ...['skyBox', 'skyDome', 'skyPlane'].map(tag => [`<${tag} enable="false" typo="1"/>`, `${tag}/@typo`]),
  ['<skyBox enable="false"><rotation typo="1"/></skyBox>', 'rotation/@typo'],
  ['<skyBox enable="false"><rotation><axis x="1" typo="1"/></rotation></skyBox>', 'axis/@typo'],
  ['<skyBox enable="false"><rotation><angle value="0" typo="1"/></rotation></skyBox>', 'angle/@typo'],
  ['<skyBox enable="false"><userDataReference typo="1"/></skyBox>', 'userDataReference/@typo'],
  ['<skyBox enable="false"><userData><property name="value" data="ok" typo="1"/></userData></skyBox>', 'property/@typo'],
  ['<skyBox enable="false"><noteTracks><noteTrack><note typo="1"/></noteTrack></noteTracks></skyBox>', 'note/@typo'],
  ['<skyBox enable="false"><customParameters><customParameter typo="1"/></customParameters></skyBox>', 'customParameter/@typo'],
  ['<shadows typo="1"/>', 'shadows/@typo'], ['<shadows><shadowTextures typo="1"/></shadows>', 'shadowTextures/@typo'],
  ['<shadows><colourShadow typo="1"/></shadows>', 'colourShadow/@typo']
];

test('environment vocabulary covers every pinned DotScene environment field and explicit source shadow/sky fields', async () => {
  const dtd = await readFile(new URL('../docs/reference/dotscene.dtd', import.meta.url), 'utf8');
  for (const owner of ['environment', 'clipping', 'fog', 'skyBox', 'skyDome', 'skyPlane', 'colourAmbient', 'colourBackground', 'colourDiffuse', 'rotation']) {
    const fields = dtd.match(new RegExp(`<!ATTLIST\\s+${owner}\\s+([\\s\\S]*?)>`));
    for (const [, name] of fields ? fields[1].matchAll(/^\s*(\w+)\s+(?:CDATA|ID|\([^)]*\))\s+/gm) : []) assert.ok(environmentVocabulary[owner][0].includes(name), `${owner}/@${name}`);
    const content = dtd.match(new RegExp(`<!ELEMENT\\s+${owner}\\s+([^>]+)>`))[1];
    for (const name of content === 'EMPTY' ? [] : new Set(content.match(/\b\w+\b/g))) assert.ok(environmentVocabulary[owner][1].includes(name), `${owner}/${name}`);
  }
  assert.deepEqual(environmentVocabulary.shadowTextures[0], ['size', 'count', 'offset', 'fadeStart', 'fadeEnd', 'shadowCasterMaterial', 'shadowReceiverMaterial']);
  // The recovered OgreMax reader reads useDepthTexture from the outer block.
  assert.deepEqual(environmentVocabulary.shadows[0], ['technique', 'selfShadow', 'useDepthTexture', 'farDistance', 'planeX', 'planeY', 'planeZ', 'planeD']);
  assert.equal(Object.keys(environmentVocabulary).length, 25);
});

test('environment family spelling errors reject before archive, mesh or render-target dependency work and diagnose exactly once', async t => {
  const requests = transport(t, {});
  for (const [body, path] of fields) for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = wrap(body), document = xml(source).ownerDocument, original = document.toString();
    if (strict) {
      let mounts = 0; loader.adapters.resourceLocation = () => { mounts++; return new Map(); };
      const dependencies = source.replace('</scene>', '<resourceLocations><resourceLocation name="unused.zip" type="Zip"/></resourceLocations><nodes><node><entity meshFile="unused.mesh"/></node></nodes><renderTextures><renderTexture name="unused" camera="absent"/></renderTextures></scene>');
      assert.throws(() => loader.parse(document), { code: 'E_UNSUPPORTED' });
      await assert.rejects(loader.parseAsync(dependencies, 'family.scene'), { code: 'E_UNSUPPORTED' });
      assert.equal(mounts, 0); assert.equal(requests.length, 0);
    } else {
      for (const operation of [() => loader.parse(document), () => loader.parseAsync(document)]) {
        if (path === 'shadows/@typo' || path === 'shadowTextures/@typo') await assert.rejects(async () => operation(), { code: 'E_UNSUPPORTED' });
        else await operation();
        assert.deepEqual(loader.diagnostics.map(record => record.path), [path]);
      }
    }
    assert.equal(document.toString(), original);
  }
});

test('every environment vocabulary owner validates fields without allocations and standalone helpers preserve their contracts', () => {
  const route = tag => {
    const queue = [['environment']];
    while (queue.length) {
      const path = queue.shift(); if (path.at(-1) === tag) return path;
      for (const child of environmentVocabulary[path.at(-1)][1]) if (Object.hasOwn(environmentVocabulary, child)) queue.push([...path, child]);
    }
    throw new Error(tag);
  };
  for (const tag of Object.keys(environmentVocabulary)) for (const unknown of ['attribute', 'child']) {
    const path = route(tag); let source = `<${tag}${unknown === 'attribute' ? ' typo="1"' : ''}>${unknown === 'child' ? '<constructor/>' : ''}</${tag}>`;
    for (const parent of path.slice(0, -1).reverse()) source = `<${parent}>${source}</${parent}>`;
    const node = xml(source), original = node.toString(), ctx = { ...context(), strict: true, allocated: new Set() };
    assert.throws(() => validateEnvironmentXML(node, ctx), { code: 'E_UNSUPPORTED' }); assert.equal(ctx.allocated.size, 0); assert.equal(node.toString(), original);
  }
  const full = xml('<environment><colourAmbient r="0" g="0" b="0" a="1"/><colourBackground r="0"/><clipping near="0" far="0"/><fog mode="" expDensity="0" linearStart="0" linearEnd="1"/><skyDome enable="false" distance="10" xSegments="2" ySegments="2" curvature="10" tiling="2"><rotation><axis x="1"/><angle value="0"/></rotation><userDataReference id="x"/><userData><property name="x" data="1"/></userData><noteTracks><noteTrack><note time="0"/></noteTrack></noteTracks><customParameters><parameter id="0" x="1"/></customParameters></skyDome><skyPlane enable="false" scale="1" bow="0" planeX="0" planeY="-1" planeZ="0" planeD="1"/><shadows selfShadow="true" farDistance="10" planeX="0" planeY="1" planeZ="0" planeD="0"><shadowTextures size="2" count="0" offset="0" fadeStart="0" fadeEnd="1"/><shadowCameraSetup type="uniform"/><colourShadow r="0"/></shadows><camera/><constructor/></environment>');
  const ctx = context(); validateEnvironmentXML(full, ctx); assert.deepEqual(ctx.diagnostics.map(record => record.path), ['environment/constructor']);
  validateEnvironmentXML(undefined, ctx); validateEnvironmentXML(full); validateEnvironmentXML(full, {});
  assert.throws(() => validateEnvironmentXML(xml('<bad/>'), ctx), { code: 'E_FORMAT' });
  const root = new THREE.Scene(); environment(xml('<environment><colourBackground r="1"/></environment>'), root, context()); assert.equal(root.background.r, 1);
  const ignored = xml('<scene><environment><colourBackground r="1"/></environment><environment><colourBackground b="1"/></environment></scene>');
  assert.equal(new OgreMaxLoader().parse(ignored.ownerDocument).scene.background.r, 1);
});

test('all environment containers preflight ignored and disabled numeric mistakes without material lookup or caller DOM mutation', async t => {
  const requests = transport(t, {});
  const bad = [
    '<skyBox enable="false" distance="typo"/>', '<skyDome enable="false" xSegments="-1"/>',
    '<skyPlane enable="false" scale="0"/>', '<skyBox enable="false"><rotation axisX="1" angle="typo"/></skyBox>',
    '<skyDome distance="typo"/><skyBox enable="false"/>', '<skyBox enable="false"><userData><property name="x" type="int" data="1.5"/></userData></skyBox>',
    '<skyBox enable="false"><noteTracks><noteTrack><note time="-1"/></noteTrack></noteTracks></skyBox>',
    '<skyBox enable="false"><customParameters><parameter x="1e100"/></customParameters></skyBox>',
    '<fog expDensity="-1"/>', '<clipping near="2" far="1"/>', '<shadows><shadowTextures offset="typo"/></shadows>'
  ];
  for (const strict of [false, true]) for (const body of bad) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    const source = `<scene><environment/><environment>${body}</environment></scene>`;
    assert.throws(() => loader.parse(source)); await assert.rejects(loader.parseAsync(source)); assert.equal(requests.length, 0);
    assert.equal((await loader.parseAsync('<scene><environment><colourBackground b="1"/></environment></scene>')).background.b, 1);
  }
});

test('source sky rotation uses last setter for OgreMax and first for DotScene, validating replaced setters', () => {
  for (const type of ['skyBox', 'skyDome']) for (const reverse of [false, true]) for (const dialect of ['ogremax', 'dotscene']) {
    const nodes = ['<rotation axisX="0" axisY="1" angle="0"/>', '<rotation axisX="0" axisY="1" angle="1"/>'];
    if (reverse) nodes.reverse();
    const source = xml(`<${type} xSegments="1" ySegments="1">${nodes.join('')}</${type}>`), snapshot = source.toString();
    const root = sky(source, { ...context(), sceneDialect: dialect });
    const angle = dialect === 'ogremax' ? +!reverse : +reverse;
    assert.ok(root.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle)) < 1e-7);
    assert.equal(source.toString(), snapshot);
    assert.throws(() => sky(xml(`<${type}><rotation axisX="1" angle="typo"/><rotation axisX="1" angle="0"/></${type}>`), context()), { code: 'E_FORMAT' });
  }
});

test('explicit empty fog mode inherits prior source mode while omitted mode resets none', async () => {
  const first = '<fog mode="exp" expDensity="0.2"><colourDiffuse r="1"/></fog>';
  const empty = '<fog mode="" expDensity="0.1"><colourDiffuse b="1"/></fog>';
  const converted = fog([xml(first), xml(empty)]);
  assert.equal(converted.ogreMode, 'exp'); assert.equal(converted.density, 0.1); assert.equal(converted.color.b, 1);
  assert.equal(fog([xml(first), xml('<fog/>')]), null);
  assert.equal(fog(xml('<fog mode=""/>')), null);
  for (const strict of [false, true]) {
    const loader = new OgreMaxLoader(); loader.strict = strict;
    for (const root of [loader.parse(wrap(first + empty)).scene, await loader.parseAsync(wrap(first + empty))]) {
      assert.equal(root.fog.ogreMode, 'exp'); assert.equal(root.fog.density, 0.1); assert.equal(root.fog.color.b, 1);
    }
  }
});
