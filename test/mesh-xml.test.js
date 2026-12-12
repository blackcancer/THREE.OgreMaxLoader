import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OgreMaxLoader } from '../OgreMaxLoader.js';
import { meshVocabulary, validateMeshXML } from '../src/mesh-xml.js';
import { validateVertexAnimationXML } from '../src/vertex-animation-xml.js';
import { mesh, geometry, faces } from '../src/geometry.js';
import { xml, context, geo, meshXML, transport } from './helpers.js';

function pathTo(tag) {
  const queue = [['mesh']];
  while (queue.length) {
    const path = queue.shift(); if (path.at(-1) === tag) return path;
    for (const child of meshVocabulary[path.at(-1)][1]) queue.push([...path, child]);
  }
  throw new Error(`Unreachable vocabulary owner ${tag}`);
}

function sourceFor(tag, attributes = '', nested = '') {
  const path = pathTo(tag);
  let source = `<${tag}${attributes}>${nested}</${tag}>`;
  for (const parent of path.slice(0, -1).reverse()) source = `<${parent}>${source}</${parent}>`;
  return source;
}

test('whole mesh vocabulary exactly covers pinned DTD owners, fields and child edges plus declared extensions', async () => {
  const dtd = await readFile(new URL('../docs/reference/ogremeshxml.dtd', import.meta.url), 'utf8');
  const declarations = [...dtd.matchAll(/<!ELEMENT\s+(\w+)\s+([^>]+)>/g)];
  assert.equal(declarations.length, 38);
  assert.deepEqual(Object.keys(meshVocabulary).filter(name => name !== 'boneassignment').sort(), declarations.map(match => match[1]).sort());
  const additions = {
    mesh: ['name'], submesh: ['name'], lodmanual: ['fromdepthsquared'], lodgenerated: ['fromdepthsquared'],
    vertexbuffer: Array.from({ length: 8 }, (_, index) => `texture_coords_dimensions_${index}`)
  };
  for (const [, name, content] of declarations) {
    const fields = dtd.match(new RegExp(`<!ATTLIST\\s+${name}\\s+([\\s\\S]*?)>`));
    const attributes = fields ? [...fields[1].matchAll(/^\s*(\w+)\s+(?:CDATA|ID|\([^)]*\))\s+/gm)].map(match => match[1]) : [];
    assert.deepEqual([...meshVocabulary[name][0]].sort(), [...attributes, ...(additions[name] ?? [])].sort(), `${name} attribute vocabulary`);
    const children = content.trim() === 'EMPTY' ? [] : [...new Set(content.match(/\b\w+\b/g))];
    if (name === 'boneassignments') children.push('boneassignment');
    if (name === 'submeshnames') children.push('submesh');
    assert.deepEqual([...meshVocabulary[name][1]].sort(), children.sort(), `${name} child vocabulary`);
  }
  assert.deepEqual(meshVocabulary.boneassignment, meshVocabulary.vertexboneassignment);
});

test('every mesh vocabulary owner rejects unknown fields before allocation and dependency I/O with exact-once diagnostics', async t => {
  const requests = transport(t, {});
  for (const tag of Object.keys(meshVocabulary)) for (const kind of ['attribute', 'child']) {
    const source = sourceFor(tag, kind === 'attribute' ? ' misspelled="1"' : '', kind === 'child' ? '<constructor typo="1"><position typo="1"/></constructor>' : '');
    const node = xml(source), snapshot = node.toString(), warning = context();
    validateMeshXML(node, warning);
    assert.deepEqual(warning.diagnostics.map(record => record.path), [`${tag}/${kind === 'attribute' ? '@misspelled' : 'constructor'}`]);
    assert.equal(node.toString(), snapshot);
    const strict = { ...context(), strict: true, allocated: new Set() };
    assert.throws(() => mesh(node, strict), { code: 'E_UNSUPPORTED' }); assert.equal(strict.allocated.size, 0);
    const loader = new OgreMaxLoader(); loader.strict = true;
    assert.throws(() => loader.parse(source), { code: 'E_UNSUPPORTED' });
    await assert.rejects(loader.parseAsync(source, 'body.mesh'), { code: 'E_UNSUPPORTED' });
    assert.equal(requests.length, 0);
  }
});

test('ignored mesh containers preflight in source order without duplicate diagnostics or interpreting misplaced owners', async () => {
  const extra = '<submeshes><submesh typo="1"/></submeshes><levelofdetail><lodmanual typo="1"/></levelofdetail><skeletonlink name="" typo="1"><position/></skeletonlink>';
  const source = meshXML(extra), node = xml(source), snapshot = node.toString(), ctx = context();
  const result = mesh(node, ctx); assert.equal(result.objects.length, 1);
  assert.deepEqual(ctx.diagnostics.map(record => record.path), ['submesh/@typo', 'lodmanual/@typo', 'skeletonlink/@typo', 'skeletonlink/position']);
  assert.equal(node.toString(), snapshot);
  const malformed = meshXML('').replace('<submesh ', '<submesh materiall="red" ');
  const loader = new OgreMaxLoader(); loader.strict = false;
  for (const root of [loader.parse(malformed).mesh, await loader.parseAsync(malformed)]) assert.equal(root.children.length, 1);
  assert.deepEqual(loader.diagnostics.map(record => record.path), ['submesh/@materiall']);
  const misplaced = xml('<mesh><submeshes><submesh><animations typo="1"><animation typo="1"/></animations></submesh></submeshes></mesh>');
  const warning = context(); validateMeshXML(misplaced, warning);
  assert.deepEqual(warning.diagnostics.map(record => record.path), ['submesh/animations']);
  validateMeshXML(xml('<mesh name="extension"><submeshes><submesh name="extension"><boneassignments><boneassignment vertexindex="0" boneindex="0" weight="1"/></boneassignments></submesh></submeshes><levelofdetail><lodmanual fromdepthsquared="4" meshname="other"/><lodgenerated fromdepthsquared="9"><lodfacelist submeshindex="0" numfaces="1"><face v1="0" v2="1" v3="2"/></lodfacelist></lodgenerated></levelofdetail></mesh>'), { ...context(), strict: true });
});

test('standalone stream and vertex-animation validators retain their direct helper contracts', () => {
  const ctx = context(); geometry(xml(geo.replace('<vertexbuffer ', '<vertexbuffer typo="1" ')), undefined, ctx);
  assert.deepEqual(ctx.diagnostics.map(record => record.path), ['vertexbuffer/@typo']);
  const unknown = context(); geometry(xml(geo.replace('</vertex>', '<constructor/></vertex>')), undefined, unknown);
  assert.deepEqual(unknown.diagnostics.map(record => record.path), ['vertex/constructor']);
  assert.deepEqual(faces(xml('<faces count="1"><face v1="0" v2="1" v3="2"/></faces>'), 3, 'triangle_list', { ...context(), strict: true }), [0, 1, 2]);
  const empty = context(); validateVertexAnimationXML(xml('<mesh/>'), empty); assert.deepEqual(empty.diagnostics, []);
  const warning = context(); validateVertexAnimationXML(xml('<mesh><poses><pose target="submesh"><poseoffset index="0" x="0" y="0" z="0" typo="1"/><constructor/></pose></poses></mesh>'), warning);
  assert.deepEqual(warning.diagnostics.map(record => record.path), ['pose/constructor', 'poseoffset/@typo']);
  assert.throws(() => validateVertexAnimationXML(xml('<mesh><animations typo="1"/></mesh>'), { ...context(), strict: true }), { code: 'E_UNSUPPORTED' });
});
