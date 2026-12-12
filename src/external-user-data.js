import { attr, children, metadata, ogreDirectText, unsupported, unsupportedAttributes } from './xml.js';

/**
 * @typedef {object} OgreExternalUserData
 * @property {string} type - Application-defined category; omitted/empty is valid.
 * @property {string} name - Application-defined name, not an Object3D lookup key.
 * @property {string} id - Opaque identifier; duplicate/empty identifiers are valid.
 * @property {string} userDataReference - Opaque reference, never a file request.
 * @property {string} userData - First meaningful direct text or CDATA, or empty text.
 * @property {object} source - Independently decoded source XML metadata.
 */

/**
 * Decode the later OgreMax scene reader's independent external application data.
 * Each direct externalUserData block contributes direct userData entries in XML
 * order. Strings default empty and remain opaque, including prototype-like names
 * and references. The first meaningful direct text or CDATA wins; nested lookalike scene/resource
 * fields never acquire effects. Unknown container/entry fields diagnose once or
 * reject strictly. Caller DOM and previously decoded records are not modified.
 * Unlike externals/item, these records have no transforms, adapters, resources
 * or Object3D identity. SKIP_EXTERNALS/NO_EXTERNALS do not suppress them: the
 * later reader's separate handler has neither external-item loading guard.
 * Records append across blocks without reproducing the mirrored reader's
 * externalItems-count resize bug, which can otherwise overwrite records or
 * create unrelated holes. That deliberate safety policy preserves all records.
 * Public scene construction publishes this array on ogreExternalUserData; native
 * Object3D JSON/copy retains its data but does not confer resource ownership.
 * @param {Element} scene - Selected scene root; never mutated.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @returns {OgreExternalUserData[]} Owned records, including duplicate identifiers.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict unknown XML fields.
 * @see https://github.com/Miktor/pub/blob/c31744dedf4830bfaf7d7c62055e4174a2d4a147/Game/Common/Code/OgreMaxScene.cpp
 * @internal
 */
export function readExternalUserData(scene, context) {
  const records = [];
  for (const container of children(scene, 'externalUserData')) {
    unsupportedAttributes(container, [], context.diagnostics, context.strict);
    unsupported(container, ['userData'], context.diagnostics, context.strict);
    for (const source of children(container, 'userData')) {
      unsupportedAttributes(source, ['type', 'name', 'id', 'userDataReference'], context.diagnostics, context.strict);
      unsupported(source, [], context.diagnostics, context.strict);
      records.push({ type: attr(source, 'type'), name: attr(source, 'name'),
        id: attr(source, 'id'), userDataReference: attr(source, 'userDataReference'),
        userData: ogreDirectText(source) ?? '', source: metadata(source) });
    }
  }
  return records;
}
