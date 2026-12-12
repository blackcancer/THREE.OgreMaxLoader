import { grammars, legacyMesh } from './xml-grammar.js';
import { documentRoot, OgreMaxError, check } from './xml.js';

// XML 1.0 Fifth Edition NameStartChar and NameChar, including supplementary planes.
const start = /[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]/u;
const name = new RegExp('^' + start.source + '(?:' + start.source + '|[-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040])*$', 'u');

/**
 * Compare a parsed document against the pinned OGRE element and attribute
 * declarations. State transitions describe legal next children. An unexpected
 * child is skipped for recovery, then inspected independently if declared.
 * XML names and ID uniqueness are scoped to this document. Default values
 * are never inserted. Only XML whitespace is insignificant between elements.
 * @param {Element} root - Parsed mesh, skeleton or DotScene document element.
 * @param {string} meshSchema - Reference revision for mesh roots.
 * @param {function(object):void} report - Receive one structured discrepancy.
 * @returns {void}
 * @internal
 */
function inspect(root, meshSchema, report) {
  const grammar = root.nodeName === 'mesh' && meshSchema === 'ogre1.7' ? legacyMesh : grammars[root.nodeName], ids = new Set();
  const stack = [{ node: root, path: '/' + root.nodeName }];
  while (stack.length) {
    const { node, path } = stack.pop();
    const issue = (reason, location = path, expected) => report({ code: 'E_SCHEMA', path: location, reason, expected });
    if (!Object.hasOwn(grammar, node.nodeName)) {
      issue('undeclared-element');
      continue;
    }
    const { attributes, states } = grammar[node.nodeName];
    for (const attr of Array.from(node.attributes)) {
      const field = path + '/@' + attr.name;
      if (!Object.hasOwn(attributes, attr.name)) {
        issue('undeclared-attribute', field);
        continue;
      }
      const rule = attributes[attr.name];
      const normalized = attr.value.replace(/ +/g, ' ').replace(/^ | $/g, '');
      if (rule.id) {
        if (!name.test(normalized)) issue('invalid-id', field);
        else if (ids.has(normalized)) issue('duplicate-id', field);
        else ids.add(normalized);
      }
      if (rule.values && !rule.values.includes(normalized)) issue('enumeration', field, rule.values.slice());
      if (rule.fixed !== undefined && rule.fixed !== attr.value) issue('fixed-value', field, [rule.fixed]);
    }
    for (const [key, rule] of Object.entries(attributes)) {
      if (rule.required && !node.hasAttribute(key)) issue('missing-attribute', path + '/@' + key);
    }
    let state = states?.[0];
    const counts = new Map(), pending = [];
    const expected = () => Object.keys(state ?? {}).filter(Boolean);
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) {
        if (!states || child.nodeType === 4 || (child.nodeType === 3 && /[^ \t\r\n]/.test(child.data))) issue('unexpected-content');
        continue;
      }
      const key = child.nodeName, index = (counts.get(key) ?? 0) + 1;
      counts.set(key, index);
      const location = path + '/' + key + '[' + index + ']';
      if (state && Object.hasOwn(state, key)) state = states[state[key]];
      else issue('unexpected-child', location, expected());
      pending.push({ node: child, path: location });
    }
    if (state && !state['']) issue('missing-child', path, expected());
    for (let i = pending.length - 1; i >= 0; i--) stack.push(pending[i]);
  }
}

/**
 * Inspect one source document offline, without allocating Three.js objects,
 * fetching dependencies or executing adapters. A scene uses the DotScene
 * grammar. OgreMax scene extensions can therefore produce discrepancies.
 * Semantic checks such as vertex counts and bone references run during load.
 * @param {string|XMLDocument} xml - Mesh, skeleton or DotScene XML.
 * @param {'current'|'ogre1.7'} [meshSchema='current'] - Mesh DTD revision.
 * @returns {Array<{code:string,path:string,reason:string,expected:(string[]|undefined)}>}
 *   One E_SCHEMA record per discrepancy with one-based sibling paths.
 * @throws {OgreMaxError} E_XML for malformed input or forbidden declarations,
 *   E_UNSUPPORTED for an unrecognized document family.
 */
export function inspectOgreXML(xml, meshSchema = 'current') {
  check(['current', 'ogre1.7'].includes(meshSchema), 'Invalid meshSchema', 'E_FORMAT');
  const root = documentRoot(xml), results = [];
  check(Object.hasOwn(grammars, root.nodeName), 'No OGRE reference grammar for ' + root.nodeName, 'E_UNSUPPORTED');
  inspect(root, meshSchema, issue => results.push(issue));
  return results;
}

/**
 * Apply the operation's structural policy before selection or resource work
 * for each document. OgreMax scenes and models have their own reader grammar.
 * @param {Element} root - Unfiltered document element.
 * @param {object} context - Resource operation with immutable configuration.
 * @param {string} [url] - Resolved resource identifier if available.
 * @returns {Element} Original unmodified root.
 * @throws {OgreMaxError} E_SCHEMA on the first discrepancy in error mode.
 * @internal
 */
export function validateOgreDocument(root, context, url) {
  const { xmlValidation, sceneDialect } = context.configuration;
  if (xmlValidation === 'off' || !Object.hasOwn(grammars, root.nodeName) ||
    (root.nodeName === 'scene' && sceneDialect !== 'dotscene')) return root;
  inspect(root, context.configuration.meshSchema, issue => {
    if (url !== undefined) issue.url = url;
    if (xmlValidation === 'error') throw new OgreMaxError(issue.code, issue.reason + ' at ' + issue.path, issue);
    context.diagnostics.push(issue);
  });
  return root;
}
