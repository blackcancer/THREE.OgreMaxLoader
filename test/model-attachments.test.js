import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';
import { documentRoot, children } from '../src/xml.js';
import { selectModelAttachments } from '../src/model-attachments.js';

test('model attachment selection preserves source DOM, transforms, empty slots and every movable family', () => {
  const tags = ['entity', 'light', 'camera', 'particleSystem', 'billboardSet', 'plane'];
  for (const tag of tags) {
    const source = documentRoot(`<model><boneAttachment><entity name="old"/><position x="1"/><${tag} name="last"/><rotation angle="0"/></boneAttachment><boneAttachment/></model>`);
    const copy = selectModelAttachments(source);
    const attachment = children(copy, 'boneAttachment')[0];
    assert.deepEqual(children(attachment).map(node => node.nodeName), ['position', tag, 'rotation']);
    assert.equal(children(attachment)[1].getAttribute('name'), 'last');
    assert.equal(children(children(copy, 'boneAttachment')[1]).length, 0);
    assert.equal(children(children(source, 'boneAttachment')[0]).length, 4);
    assert.notEqual(copy, source);
  }
  assert.equal(children(selectModelAttachments(documentRoot('<model/>'))).length, 0);
});
