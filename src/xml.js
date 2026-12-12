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
 * Read the first direct text value as the OgreMax TinyXML reader sees it.
 * The parser condenses ordinary XML whitespace and discards indentation-only
 * text. CDATA is opaque, including empty values and significant whitespace.
 * Comments, markup and descendant text are skipped. The DOM is left intact.
 * @param {Element} node - Owner of text or CDATA.
 * @returns {string|undefined} Text value, or undefined if no text was supplied.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp
 * @see https://sources.debian.org/src/tinyxml/2.6.2-1/tinyxmlparser.cpp
 * @internal
 */
export function ogreDirectText(node) {
  for (const part of node.childNodes) {
    if (part.nodeType === 4) return part.nodeValue;
    if (part.nodeType !== 3) continue;
    const text = part.nodeValue.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '');
    if (text) return text;
  }
  return undefined;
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
  return decimal(attr(node, name, String(fallback)).trim(), name);
}

/**
 * Validate the complete decimal grammar shared by real and integer fields.
 * @param {string} value - Trimmed XML attribute or serialized fallback.
 * @param {string} name - Field for error reporting.
 * @returns {number} Finite JavaScript conversion.
 * @throws {OgreMaxError} E_FORMAT for a malformed or overflowing number.
 * @internal
 */
function decimal(value, name) {
  check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value)), `Invalid number ${name}: ${value}`);
  return Number(value);
}
/**
 * Verify a decimal integer before trusting its binary64 representation.
 * A fraction may round to an integer or underflow to signed zero. Compare
 * the decimal point shift with the last nonzero digit instead of expanding
 * the exponent or constructing an unbounded BigInt. A zero coefficient
 * remains zero for every valid exponent. Exact exponent and decimal forms
 * such as 120e-1 and 12.0 are accepted.
 * @param {string} token - Trimmed decimal token already validated by the caller.
 * @param {number} value - JavaScript conversion of the same token.
 * @returns {boolean} True for an exact, safely representable signed integer.
 * @internal
 */
export function exactInteger(token, value) {
  if (!Number.isSafeInteger(value)) return false;
  if (!/[.eE]/.test(token)) return true;
  const [coefficient, exponent = '0'] = token.split(/[eE]/);
  const point = coefficient.indexOf('.');
  const fraction = point < 0 ? 0 : coefficient.length - point - 1;
  const digits = coefficient.replace('.', '');
  let end = digits.length;
  while (end && digits[end - 1] === '0') end--;
  return end === 0 || (end === 1 && /^[+-]/.test(digits)) || Number(exponent) >= fraction - (digits.length - end);
}

/**
 * Read a signed safe integer using the same numeric grammar as real values.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Integer attribute.
 * @param {number} [fallback=0] - Missing value, or NaN for a required attribute.
 * @param {string} [code='E_RANGE'] - Domain error code for a nonintegral value.
 * @returns {number} Exact signed integer, including signed zero.
 * @throws {OgreMaxError} For malformed, fractional or unsafe input.
 * @internal
 */
export function signedInteger(node, name, fallback = 0, code = 'E_RANGE') {
  const token = attr(node, name, String(fallback)).trim();
  const value = decimal(token, name);
  check(exactInteger(token, value), `Invalid integer ${name}: ${token}`, code);
  return value;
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
  const value = signedInteger(node, name, fallback);
  check(value >= 0, `Invalid index/count ${name}: ${value}`, 'E_RANGE');
  return value;
}
/**
 * Read a case-insensitive XML true/false value. OgreMax scene and model
 * callers may also opt into numeric and yes/no spellings and empty defaults.
 * Unexpected words still fail so a typo cannot silently enable a setting.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string} name - Attribute name.
 * @param {boolean} [fallback=false] - Missing-value default.
 * @param {object} [context] - Scene dialect and operation-local boolean policy.
 * @returns {boolean}
 * @throws {OgreMaxError} For an invalid boolean.
 */
export function bool(node, name, fallback = false, context) {
  const value = attr(node, name, String(fallback)).toLowerCase();
  if (context?.sceneBooleanMode === 'ogremax' && context.sceneDialect !== 'dotscene') {
    if (value === '') return fallback;
    if (value === '0' || value === 'no') return false;
    if (value === '1' || value === 'yes') return true;
  }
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
 * Decode a transform XYZ vector using the reader's source Real representation.
 * OgreMax LoadXYZ parses default Float32 components, including signed zero and
 * underflow; absent components replace the whole vector with the supplied
 * fallback. DotScene retains the bridge's existing double-valued path. Caller
 * DOM is never rewritten. Finite-double/Float32 overflow rejects before effects.
 * @param {Element|null|undefined} node - Transform vector declaration.
 * @param {number} [fallback=0] - Value for each absent component.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Source numeric policy.
 * @returns {THREE.Vector3} Owned decoded vector.
 * @throws {OgreMaxError} Invalid dialect/numeric tokens or E_RANGE Float32 overflow.
 * @internal
 */
export function transformVector(node, fallback = 0, dialect = 'ogremax') {
  check(['ogremax', 'dotscene'].includes(dialect), 'Unknown transform dialect');
  const result = vector(node, fallback);
  if (dialect === 'ogremax') {
    result.set(...result.toArray().map(value => {
      const rounded = Math.fround(value);
      check(Number.isFinite(rounded), 'Transform vector scalar overflows Float32', 'E_RANGE');
      return rounded;
    }));
  }
  return result;
}

/**
 * Decode a present scale setter separately from an absent scale family.
 * OgreMax source LoadXYZ defaults each omitted component to zero; DotScene
 * defaults to one. An entirely absent scale family remains identity in transform.
 * The explicit factor fallback remains a local compatibility extension. Skeleton
 * callers supply one for their distinct serializer's optional XYZ policy.
 * @param {Element} node - Present scale declaration.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Reader policy.
 * @param {number} [fallback] - Optional source-specific component default.
 * @returns {THREE.Vector3} Owned decoded scale.
 * @throws {OgreMaxError} Malformed components/factor or Float32 overflow.
 * @internal
 */
export function transformScale(node, dialect = 'ogremax', fallback = dialect === 'dotscene' ? 1 : 0) {
  return transformVector(node, number(node, 'factor', fallback), dialect);
}
/**
 * Read linear RGB components. Most material/light paths default missing
 * channels to white; OgreMaxUtilities::LoadColor defaults sparse XML colours
 * to black and callers handling those paths pass zero explicitly.
 * @param {Element|null|undefined} node - Colour element.
 * @param {number} [fallback=1] - Value of each absent channel.
 * @returns {THREE.Color}
 */
export function color(node, fallback = 1) {
  return new THREE.Color(...['r', 'g', 'b'].map(k => number(node, k, fallback)));
}
/**
 * Convert quaternion, axis-angle or Euler XML to a source rotation.
 * The published OgreMax reader triggers quaternion on `qx`, axis-angle on
 * `axisX`, then Euler on `angleX`; Euler values are radians and `order` selects
 * one of six axis sequences. The pinned DotScene reader triggers on `qw`, also
 * accepts `x/y/z/w`, and uses OGRE's default degree angle unit in XYZ order.
 * Nested axis/angle elements remain accepted for OGRE skeleton XML.
 * OgreMax numeric inputs use default source Float32 Real. Source axis-angle
 * construction uses the supplied axis, not a silently unitized replacement.
 * Node owners normalize the resulting quaternion; transform keys retain its
 * magnitude until interpolation and weighted application. DotScene keeps its
 * existing unit-axis convention and double input precision. Trigonometric and
 * matrix arithmetic remains JavaScript double, not bit-identical OGRE math.
 * @param {Element|null|undefined} node - Rotation; absent means identity.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Source reader dialect.
 * @param {boolean} [normalize=true] - Normalize node orientations; false retains key magnitudes.
 * @returns {THREE.Quaternion}
 * @throws {OgreMaxError} For zero quaternions/axes, malformed orders or orphaned components.
 */
export function rotation(node, dialect = 'ogremax', normalize = true) {
  const q = new THREE.Quaternion();
  if (!node) return q;
  check(['ogremax', 'dotscene'].includes(dialect), 'Unknown rotation dialect');
  const real = (element, key, fallback = 0) => {
    const value = number(element, key, fallback);
    const result = dialect === 'ogremax' ? Math.fround(value) : value;
    check(Number.isFinite(result), 'Rotation scalar overflows Float32', 'E_RANGE');
    return result;
  };
  const finish = () => {
    check(q.lengthSq() > 0 && [...q].every(Number.isFinite), 'Zero or nonfinite quaternion');
    return normalize ? q.normalize() : q;
  };
  if (node.hasAttribute(dialect === 'dotscene' ? 'qw' : 'qx')) {
    q.set(...['qx', 'qy', 'qz', 'qw'].map(k => real(node, k)));
    return finish();
  }
  if (node.hasAttribute('axisX') || child(node, 'axis')) {
    const axis = node.hasAttribute('axisX')
      ? new THREE.Vector3(...['axisX', 'axisY', 'axisZ'].map(k => real(node, k)))
      : new THREE.Vector3(...['x', 'y', 'z'].map(k => real(child(node, 'axis'), k)));
    const angle = real(node, 'angle', real(child(node, 'angle'), 'value'));
    check(axis.lengthSq() > 0 || angle === 0, 'Zero rotation axis');
    q.setFromAxisAngle(dialect === 'dotscene' ? axis.normalize() : axis, angle);
    return finish();
  }
  if (node.hasAttribute('angleX')) {
    // The pinned DotScene reader never inspects OgreMax's `order` extension.
    const order = dialect === 'dotscene' ? 'xyz' : attr(node, 'order', 'xyz').toLowerCase();
    check(['xyz', 'xzy', 'yxz', 'yzx', 'zxy', 'zyx'].includes(order), `Invalid Euler order ${order}`);
    const values = ['angleX', 'angleY', 'angleZ'].map(k => real(node, k) * (dialect === 'dotscene' ? Math.PI / 180 : 1));
    const axes = { x: 0, y: 1, z: 2 }, angles = [0, 0, 0];
    for (let i = 0; i < 3; i++) angles[axes[order[i]]] = values[i];
    const euler = new THREE.Euler(...angles, order.toUpperCase());
    if (dialect === 'dotscene') q.setFromEuler(euler);
    else {
      // OgreMax converts Euler -> matrix -> quaternion. The representative's
      // sign matters to non-shortest spline tangent arcs, even when +/-q have
      // the same static orientation. OGRE chooses positive W for positive
      // trace, otherwise the first strictly largest diagonal's component.
      const matrix = new THREE.Matrix4().makeRotationFromEuler(euler), e = matrix.elements;
      q.setFromRotationMatrix(matrix);
      let component = q.w;
      if (e[0] + e[5] + e[10] <= 0) {
        const diagonal = [e[0], e[5], e[10]];
        let index = 0;
        if (diagonal[1] > diagonal[index]) index = 1;
        if (diagonal[2] > diagonal[index]) index = 2;
        component = [q.x, q.y, q.z][index];
      }
      if (component < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    }
    return finish();
  }
  if (dialect === 'dotscene' && (node.hasAttribute('x') || node.hasAttribute('w'))) {
    q.set(...['x', 'y', 'z', 'w'].map(k => real(node, k)));
    return finish();
  }
  if (node.hasAttribute('angle') || child(node, 'angle')) {
    check(real(node, 'angle', real(child(node, 'angle'), 'value')) === 0, 'Zero rotation axis');
    return q;
  }
  check(!['qx', 'qy', 'qz', 'qw', 'x', 'y', 'z', 'w', 'axisY', 'axisZ', 'angleY', 'angleZ', 'order'].some(k => node.hasAttribute(k)), 'Incomplete rotation representation');
  return q;
}
/**
 * Apply only direct position/translate/translation, rotation/rotate and scale
 * children. OgreMax applies repeated fields in XML order, so the last valid
 * value wins after every earlier value has been parsed. The pinned DotScene
 * reader selects the first child of each transform family instead.
 * Present OgreMax scale setters default omitted XYZ to zero, independently of
 * absent-family identity. XYZ values use default source Float32 Real; rotation
 * rotations retain source key magnitude or normalize at node publication;
 * arithmetic remains JavaScript double. All chosen
 * setters decode onto local CPU values before publishing destination TRS, so
 * malformed/overwritten OgreMax input never partially updates the destination.
 * Arbitrary destination property-setter side effects are not rolled back.
 * @param {Element|null|undefined} node - Source transform owner.
 * @param {THREE.Object3D} object - Mutable destination.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Rotation reader dialect.
 * @param {number} [scaleDefault] - Source-specific optional XYZ default; skeleton uses one.
 * @param {boolean} [normalizeRotation=true] - False for raw source transform-key rotations.
 * @returns {THREE.Object3D}
 * @throws {OgreMaxError} For invalid numeric components.
 */
export function transform(node, object, dialect = 'ogremax', scaleDefault = dialect === 'dotscene' ? 1 : 0, normalizeRotation = true) {
  check(['ogremax', 'dotscene'].includes(dialect), 'Unknown transform dialect');
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3(1, 1, 1);
  if (dialect === 'dotscene') {
    position.copy(transformVector(child(node, 'position') || child(node, 'translate') || child(node, 'translation'), 0, dialect));
    quaternion.copy(rotation(child(node, 'rotation') || child(node, 'rotate'), dialect, normalizeRotation));
    const setter = child(node, 'scale');
    if (setter) scale.copy(transformScale(setter, dialect, scaleDefault));
  } else for (const part of children(node)) {
    if (['position', 'translate', 'translation'].includes(part.nodeName)) position.copy(transformVector(part, 0, dialect));
    else if (['rotation', 'rotate'].includes(part.nodeName)) quaternion.copy(rotation(part, dialect, normalizeRotation));
    else if (part.nodeName === 'scale') scale.copy(transformScale(part, dialect, scaleDefault));
  }
  object.position.copy(position); object.quaternion.copy(quaternion); object.scale.copy(scale);
  return object;
}
/**
 * Copy XML metadata without recursing through application payloads or
 * unknown extension trees. Each result owns its attributes and direct text
 * (including CDATA) and preserves child element order. Comments, processing
 * instructions and descendant text are excluded from the owner's text.
 * @param {Element} node - Source subtree.
 * @returns {object} Detached metadata with tag, attributes, children and text.
 */
export function metadata(node) {
  const result = {}, pending = [[node, result]];
  while (pending.length) {
    const [source, target] = pending.pop();
    target.tag = source.nodeName;
    target.attributes = Object.fromEntries(Array.from(source.attributes, attribute => [attribute.name, attribute.value]));
    target.children = [];
    target.text = '';
    for (const part of source.childNodes) {
      if (part.nodeType === 1) {
        const child = {};
        target.children.push(child);
        pending.push([part, child]);
      } else if (part.nodeType === 3 || part.nodeType === 4) target.text += part.nodeValue;
    }
  }
  return result;
}
/**
 * Parse and validate a document through the runtime DOMParser.
 * DTD/entity declarations are rejected. Declaration-like text in CDATA,
 * comments or processing instructions remains legal application data.
 * @param {string|XMLDocument} input - Source document.
 * @returns {Element}
 * @throws {OgreMaxError} E_XML for malformed XML; E_RUNTIME when DOMParser is unavailable.
 */
export function documentRoot(input) {
  let doc = input;
  if (typeof input === 'string') {
    const markup = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|(<!DOCTYPE|<!ENTITY)/gi;
    for (const token of input.matchAll(markup)) {
      check(!token[1], 'DTD/entity declarations are not accepted', 'E_XML');
    }
    check(typeof globalThis.DOMParser === 'function', 'Provide DOMParser in this runtime', 'E_RUNTIME');
    try { doc = new DOMParser().parseFromString(input, 'application/xml'); }
    catch (cause) { throw new OgreMaxError('E_XML', 'Malformed XML', { cause }); }
  }
  // DOMParser can retain the original root and insert its report below it.
  const parserError = ['http://www.mozilla.org/newlayout/xml/parsererror.xml', 'http://www.w3.org/1999/xhtml']
    .some(namespace => doc?.getElementsByTagNameNS?.(namespace, 'parsererror')?.length);
  check(doc?.documentElement && typeof doc.getElementsByTagName === 'function'
    && doc.documentElement.nodeName !== 'parsererror' && !parserError, 'Malformed XML', 'E_XML');
  check(!doc.doctype, 'DTD/entity declarations are not accepted', 'E_XML');
  return doc.documentElement;
}

/**
 * Parse a loader-owned root insulated from later edits to a caller's document.
 * String parsing already creates an independent DOM. XMLDocument inputs instead
 * clone the validated root before preflight, callbacks or asynchronous work.
 * Neither caller nodes nor their metadata are mutated; source order/attributes,
 * comments and application text remain in the copied graph. This is input
 * ownership, not DTD validation, resource cancellation or a parser cache.
 * @param {string|XMLDocument} input - Public loader source.
 * @returns {Element} Independently owned root for one loading operation.
 * @throws {OgreMaxError} From the standard document parser/validation.
 * @throws {*} Original DOM cloning failure.
 * @internal
 */
export function ownedDocumentRoot(input) {
  const root = documentRoot(input);
  check(typeof root.cloneNode === 'function', 'XML root must support native DOM cloning', 'E_XML');
  return typeof input === 'string' ? root : root.cloneNode(true);
}

/**
 * Copy loader-owned plain XML values without browser structuredClone support.
 * Iterative identity tracking preserves aliases/cycles and sparse arrays; null
 * dictionaries and __proto__ keys remain data, never invoking prototype setters.
 * Only plain records/arrays are accepted, with own data descriptors copied and
 * accessors rejected rather than invoked. No DOM, native resource or callback
 * becomes transferable through this metadata helper.
 * @param {*} value - Scalar or plain loader-owned XML data.
 * @returns {*} Independent plain value graph.
 * @throws {OgreMaxError} E_RUNTIME for nonplain objects, callbacks or accessors.
 * @internal
 */
export function cloneXMLData(value) {
  const seen = new Map(), pending = [];
  const copy = source => {
    check(!['function', 'symbol', 'bigint'].includes(typeof source), 'XML data cannot contain callbacks or non-XML scalars', 'E_RUNTIME');
    if (!source || typeof source !== 'object') return source;
    if (seen.has(source)) return seen.get(source);
    const prototype = Object.getPrototypeOf(source);
    check(Array.isArray(source) || prototype === Object.prototype || prototype === null, 'XML data must use plain records', 'E_RUNTIME');
    const target = Array.isArray(source) ? [] : Object.create(prototype);
    seen.set(source, target); pending.push([source, target]); return target;
  };
  const result = copy(value);
  while (pending.length) {
    const [source, target] = pending.pop();
    const descriptors = Object.getOwnPropertyDescriptors(source);
    for (const name of Reflect.ownKeys(descriptors)) {
      check(typeof name === 'string', 'XML data keys must be strings', 'E_RUNTIME');
      const descriptor = descriptors[name];
      check(Object.hasOwn(descriptor, 'value'), 'XML data cannot contain accessors', 'E_RUNTIME');
      Object.defineProperty(target, name, { ...descriptor, value: copy(descriptor.value) });
    }
  }
  return result;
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

/**
 * Report unrecognized XML attributes without discarding their source element.
 * This complements {@link unsupported} for schemas whose misspellings would
 * otherwise silently fall back to a default value.
 * @param {Element|null|undefined} node - Attribute owner.
 * @param {string[]} supported - Recognized, case-sensitive attribute names.
 * @param {object[]} diagnostics - Mutable diagnostic list.
 * @param {boolean} strict - Throw instead of recording a diagnostic.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED in strict mode.
 */
export function unsupportedAttributes(node, supported, diagnostics, strict) {
  for (const attribute of Array.from(node?.attributes ?? [])) {
    if (!supported.includes(attribute.name)) {
      const diagnostic = { code: 'E_UNSUPPORTED', path: `${node.nodeName}/@${attribute.name}`, source: metadata(node) };
      if (strict) throw new OgreMaxError(diagnostic.code, diagnostic.path, diagnostic);
      diagnostics.push(diagnostic);
    }
  }
}
