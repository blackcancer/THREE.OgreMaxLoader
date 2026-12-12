import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';
import { documentRoot, children } from '../src/xml.js';
import { attachmentContent } from '../src/attachment-xml.js';
import { selectModelAttachments } from '../src/model-attachments.js';

test('attachment grammar preserves valid structure and diagnoses unknown content without mutating the source', () => {
  const source = documentRoot('<boneAttachment bone="root" bnoe="root"><node name="unwanted"/><position x="1" xx="4"/><rotation angle="0"><axis z="1"/><angle value="0"/></rotation><scale factor="2"/><light/></boneAttachment>');
  const context = { diagnostics: [], strict: false };
  const copy = attachmentContent(source, context);
  assert.deepEqual(context.diagnostics.map(item => item.path), ['boneAttachment/@bnoe', 'boneAttachment/node', 'position/@xx']);
  assert.equal(context.diagnostics[1].source.attributes.name, 'unwanted');
  assert.deepEqual(children(copy).map(node => node.nodeName), ['position', 'rotation', 'scale', 'light']);
  assert.equal(children(source)[0].nodeName, 'node');
  assert.equal(children(source)[0].parentNode, source);
  assert.notEqual(copy, source);
  assert.equal(children(attachmentContent(documentRoot('<boneAttachment/>'), context)).length, 0);
});

test('nested model attachment selections survive outer copies and validate replaced attachment structure', () => {
  const source = documentRoot('<model><entity><boneAttachments><boneAttachment bone="root"><plane><normal z="1"/></plane><entity><boneAttachments><boneAttachment bone="inner"><light/><camera/></boneAttachment></boneAttachments></entity></boneAttachment></boneAttachments></entity></model>');
  const copy = selectModelAttachments(source, { diagnostics: [], strict: true });
  const attachments = Array.from(copy.getElementsByTagName('boneAttachment'));
  assert.deepEqual(attachments.map(part => children(part).map(node => node.nodeName)), [['entity'], ['camera']]);
  assert.equal(source.getElementsByTagName('plane').length, 1);
  assert.equal(source.getElementsByTagName('light').length, 1);
  const overwritten = documentRoot('<model><boneAttachment><entity><boneAttachments><boneAttachment wrong="1"/></boneAttachments></entity><plane/></boneAttachment></model>');
  assert.throws(() => selectModelAttachments(overwritten, { diagnostics: [], strict: true }), { code: 'E_UNSUPPORTED' });
  const context = { diagnostics: [], strict: false };
  assert.equal(selectModelAttachments(overwritten, context).getElementsByTagName('entity').length, 0);
  assert.equal(context.diagnostics[0].path, 'boneAttachment/@wrong');
});
