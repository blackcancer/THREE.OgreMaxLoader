import * as THREE from 'three';

/**
 * Structured loader failure with stable codes and source metadata.
 */
export class OgreMaxError extends Error {
  /**
   * Create a structured failure.
   * @param {string} code - Stable error category.
   * @param {string} detail - Human-readable explanation.
   * @param {object} [meta={}] - URL, cause or offending source.
   */
  constructor(code, detail, meta = {}) {
    super(`[${code}] ${detail}`);
    this.name = 'OgreMaxError';
    this.code = code;
    this.meta = meta;
  }
}

/**
 * Validate an invariant before data conversion.
 * @param {*} condition - Truthy when valid.
 * @param {string} detail - Error explanation.
 * @param {string} [code='E_FORMAT'] - Failure category.
 * @returns {void}
 * @throws {OgreMaxError} When the invariant fails.
 */
export function check(condition, detail, code = 'E_FORMAT') {
  if (!condition) throw new OgreMaxError(code, detail);
}

/**
 * Select direct element children in source order, excluding descendants and text.
 * @param {Element|null|undefined} node - Parent element.
 * @param {string} [name] - Optional element name.
 * @returns {Element[]}
 */
export function children(node, name) {
  return Array.from(node?.childNodes ?? []).filter(n => n.nodeType === 1 && (!name || n.nodeName === name));
}
/**
 * Select the first direct child with the requested case-sensitive name.
 * @param {Element|null|undefined} node - Parent element.
 * @param {string} name - Element name.
 * @returns {Element|undefined}
 */
export function child(node, name) { return children(node, name)[0]; }
/**
 * Read an attribute, preserving empty values independently of absent attributes.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Attribute name.
 * @param {string} [fallback=''] - Missing-value default.
 * @returns {string}
 */
export function attr(node, name, fallback = '') {
  return node?.hasAttribute(name) ? node.getAttribute(name) : fallback;
}
/**
 * Read a finite number, rejecting empty values and partial numeric tokens.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Attribute name.
 * @param {number} [fallback=0] - Missing-value default; NaN requires the attribute.
 * @returns {number}
 * @throws {OgreMaxError} For a nonfinite or invalid number.
 */
export function number(node, name, fallback = 0) {
  const value = attr(node, name, String(fallback));
  check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value)), `Invalid number ${name}: ${value}`);
  return Number(value);
}
/**
 * Read a nonnegative safe integer before typed-array conversion.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Index or count attribute.
 * @param {number} [fallback=0] - Missing-value default.
 * @returns {number}
 * @throws {OgreMaxError} For negative, fractional or unsafe values.
 */
export function integer(node, name, fallback = 0) {
  const value = number(node, name, fallback);
  check(Number.isSafeInteger(value) && value >= 0, `Invalid index/count ${name}: ${value}`, 'E_RANGE');
  return value;
}
/**
 * Read a case-insensitive XML true/false value; other spellings are rejected.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Attribute name.
 * @param {boolean} [fallback=false] - Missing-value default.
 * @returns {boolean}
 * @throws {OgreMaxError} For an invalid boolean.
 */
export function bool(node, name, fallback = false) {
  const value = attr(node, name, String(fallback)).toLowerCase();
  check(['true', 'false'].includes(value), `Invalid boolean ${name}: ${value}`);
  return value === 'true';
}
/**
 * Require a nonempty string attribute.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Required attribute.
 * @returns {string}
 * @throws {OgreMaxError} When the attribute is absent or empty.
 */
export function required(node, name) {
  const value = attr(node, name);
  check(value.length > 0, `Missing ${name}`, 'E_XML');
  return value;
}
/**
 * Read source-space xyz components without coordinate conversion.
 * @param {Element|null|undefined} node - Vector element.
 * @param {number} [fallback=0] - Default for each missing component.
 * @returns {THREE.Vector3}
 * @throws {OgreMaxError} For nonfinite components.
 */
export function vector(node, fallback = 0) {
  return new THREE.Vector3(...['x', 'y', 'z'].map(k => number(node, k, fallback)));
}
/**
 * Read linear RGB components, defaulting missing channels to white.
 * @param {Element|null|undefined} node - Colour element.
 * @returns {THREE.Color}
 */
export function color(node) {
  return new THREE.Color(...['r', 'g', 'b'].map(k => number(node, k, 1)));
}
/**
 * Convert explicit quaternion, axis-angle or Euler XML to a normalized quaternion.
 * Axis-angle uses radians; legacy angleX/Y/Z uses degrees in XYZ order.
 * @param {Element|null|undefined} node - Rotation; absent means identity.
 * @returns {THREE.Quaternion}
 * @throws {OgreMaxError} For an invalid quaternion or nonzero rotation about a zero axis.
 */
export function rotation(node) {
  const q = new THREE.Quaternion();
  if (!node) return q;
  if (node.hasAttribute('qx')) {
    q.set(...['qx', 'qy', 'qz', 'qw'].map(k => number(node, k, NaN)));
    check(q.lengthSq() > 0, 'Zero quaternion');
    return q.normalize();
  }
  if (node.hasAttribute('angle') || child(node, 'angle')) {
    const axis = node.hasAttribute('axisX')
      ? new THREE.Vector3(...['axisX', 'axisY', 'axisZ'].map(k => number(node, k)))
      : vector(child(node, 'axis'));
    const angle = number(node, 'angle', number(child(node, 'angle'), 'value'));
    check(axis.lengthSq() > 0 || angle === 0, 'Zero rotation axis');
    return q.setFromAxisAngle(axis.normalize(), angle);
  }
  return q.setFromEuler(new THREE.Euler(...['angleX', 'angleY', 'angleZ'].map(k => number(node, k) * Math.PI / 180), 'XYZ'));
}
/**
 * Apply only direct position/translate/translation, rotation/rotate and scale children.
 * @param {Element|null|undefined} node - Source transform owner.
 * @param {THREE.Object3D} object - Mutable destination.
 * @returns {THREE.Object3D}
 * @throws {OgreMaxError} For invalid numeric components.
 */
export function transform(node, object) {
  object.position.copy(vector(child(node, 'position') || child(node, 'translate') || child(node, 'translation')));
  object.quaternion.copy(rotation(child(node, 'rotation') || child(node, 'rotate')));
  const scale = child(node, 'scale');
  object.scale.copy(vector(scale, number(scale, 'factor', 1)));
  return object;
}
/**
 * Preserve the complete subtree as serializable source data, not as a rendering claim.
 * @param {Element} node - Source subtree.
 * @returns {object}
 */
export function metadata(node) {
  return {
    tag: node.nodeName,
    attributes: Object.fromEntries(Array.from(node.attributes).map(a => [a.name, a.value])),
    children: children(node).map(metadata),
    text: Array.from(node.childNodes).filter(n => n.nodeType === 3 || n.nodeType === 4).map(n => n.nodeValue).join('')
  };
}
/**
 * Parse and validate a document through the runtime DOMParser.
 * String inputs containing DTD/entity declarations are rejected.
 * @param {string|XMLDocument} input - Source document.
 * @returns {Element}
 * @throws {OgreMaxError} E_XML for malformed XML; E_RUNTIME when DOMParser is unavailable.
 */
export function documentRoot(input) {
  let doc = input;
  if (typeof input === 'string') {
    check(!/<!DOCTYPE|<!ENTITY/i.test(input), 'DTD/entity declarations are not accepted', 'E_XML');
    check(typeof globalThis.DOMParser === 'function', 'Provide DOMParser in this runtime', 'E_RUNTIME');
    try { doc = new DOMParser().parseFromString(input, 'application/xml'); }
    catch (cause) { throw new OgreMaxError('E_XML', 'Malformed XML', { cause }); }
  }
  check(doc?.documentElement && typeof doc.getElementsByTagName === 'function' && !doc.getElementsByTagName('parsererror').length, 'Malformed XML', 'E_XML');
  return doc.documentElement;
}

// Unknown nodes are never silently accepted as rendered features.
/**
 * Report unhandled direct elements together with their source trees.
 * @param {Element|null|undefined} node - Parent element.
 * @param {string[]} supported - Recognized child names.
 * @param {object[]} diagnostics - Mutable diagnostic list.
 * @param {boolean} strict - Throw instead of recording a diagnostic.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED in strict mode.
 */
export function unsupported(node, supported, diagnostics, strict) {
  for (const n of children(node)) {
    if (!supported.includes(n.nodeName)) {
      const diagnostic = { code: 'E_UNSUPPORTED', path: `${node.nodeName}/${n.nodeName}`, source: metadata(n) };
      if (strict) throw new OgreMaxError(diagnostic.code, diagnostic.path, diagnostic);
      diagnostics.push(diagnostic);
    }
  }
}
