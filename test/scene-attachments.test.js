import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';
import { documentRoot, children } from '../src/xml.js';
import { sceneAttachmentParts } from '../src/scene-attachments.js';

test('scene attachment snapshots preserve cumulative setters and source ownership', () => {
  const source = documentRoot('<boneAttachment bone="root"><plane/><position x="2"/><light/><camera/><position x="3"/><scale x="4"/><entity/><position x="9"/></boneAttachment>');
  const parts = sceneAttachmentParts(source);
  assert.deepEqual(parts.map(part => children(part).map(node => node.nodeName)), [
    ['plane'], ['position', 'light', 'camera'], ['position', 'position', 'scale', 'entity']
  ]);
  assert.equal(children(parts[2], 'position')[1].getAttribute('x'), '3');
  assert.equal(children(source).length, 8);
  assert.equal(children(source)[0].parentNode, source);
  for (const part of parts) { assert.notEqual(part, source); assert.equal(part.getAttribute('bone'), 'root'); }
  const empty = sceneAttachmentParts(documentRoot('<boneAttachment><position x="8"/></boneAttachment>'));
  assert.equal(empty.length, 1); assert.equal(children(empty[0])[0].getAttribute('x'), '8');
  assert.equal(children(sceneAttachmentParts(documentRoot('<boneAttachment/>'))[0]).length, 0);
});
