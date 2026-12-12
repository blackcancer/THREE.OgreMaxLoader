import { attr, check, children, cloneXMLData, documentRoot, exactInteger, integer, metadata, required, unsupported, unsupportedAttributes } from './xml.js';
import { baseURL } from './resources.js';

const documentTags = ['include', 'enum', 'class'];
const classFields = ['name', 'displayName', 'super', 'usage'];
const dataFields = ['name', 'displayName', 'groupName', 'type', 'default', 'defaultValue', 'visibilityParentName',
  'visibilityChildrenNames', 'controlType', 'editWidth', 'editHeight', 'minValue', 'maxValue', 'increment'];
const usages = ['scene', 'object', 'material', 'private'];
const numericTypes = /^(int|float)([1-4])?$/;
const basicTypes = ['string', 'bool', 'rgb', 'rgba'];

/**
 * @typedef {object} OgreUserDataEnumItem
 * @property {string} name - Source item name.
 * @property {string} rawValue - Source attribute before conversion.
 * @property {string|boolean|number|number[]} value - Value in the enum's underlying type.
 */

/**
 * @typedef {object} OgreUserDataEnum
 * @property {string} name - Source enum identifier.
 * @property {string} type - Built-in type used to decode item values.
 * @property {string[]} super - Parent enum names in source order.
 * @property {Map<string,OgreUserDataEnumItem>} items - Resolved items.
 */

/**
 * @typedef {object} OgreUserDataField
 * @property {string} name - Class member name, used as its override key.
 * @property {string} type - Built-in type or enum name, preserving spelling.
 * @property {string} displayName - Editor label, defaulting to name.
 * @property {string} groupName - Optional editor group, or empty.
 * @property {string} visibilityParentName - Optional controlling field name.
 * @property {string[]} visibilityChildrenNames - Optional controlled field names.
 * @property {string} [controlType] - Source editor control name.
 * @property {number} [editWidth] - Editor control width.
 * @property {number} [editHeight] - Editor control height.
 * @property {string} [rawDefault] - Source default, preserving empty strings.
 * @property {string|boolean|number|number[]} [defaultValue] - Decoded default when its type is known.
 * @property {string|number|number[]} [minValue] - Numeric minimum or opaque source value.
 * @property {string|number|number[]} [maxValue] - Numeric maximum or opaque source value.
 * @property {string|number|number[]} [increment] - Numeric step or opaque source value.
 */

/**
 * @typedef {object} OgreUserDataClass
 * @property {string} name - Source class identifier.
 * @property {string} displayName - Editor label, defaulting to name.
 * @property {string[]} super - Parent class names in source order.
 * @property {string[]} usage - Normalized editor scope such as object or material.
 * @property {Map<string,OgreUserDataField>} fields - Resolved class members by name.
 */

/**
 * @typedef {object} OgreUserDataTypes
 * @property {object[]} declarations - Detached source-order XML declarations.
 * Includes are listed at their expansion points in asynchronous results.
 * @property {string[]} includes - Original include references, in source order.
 * @property {Map<string,OgreUserDataEnum>} enums - Enum definitions, with typed items and inherited members.
 * @property {Map<string,OgreUserDataClass>} classes - Class definitions, with inherited fields and typed defaults.
 * @property {object[]} diagnostics - Unsupported XML reported in permissive mode.
 */

/**
 * Decode a comma-separated source list such as parents, usage or visibility
 * children. Whitespace at the edges of a value is formatting.
 * @param {string} source - Raw attribute text.
 * @returns {string[]} Ordered nonempty tokens.
 * @internal
 */
function list(source) { return source.split(',').map(value => value.trim()).filter(Boolean); }

/**
 * Convert a declared built-in data value or an enum's underlying value.
 * Numeric vectors require their declared component count. A scalar editor
 * constraint can be expanded across a vector when explicitly requested.
 * @param {string} type - Built-in OgreMax type name.
 * @param {string} value - Raw source text.
 * @param {boolean} [broadcast=false] - Allow a scalar vector constraint.
 * @returns {string|boolean|number|number[]} Typed value, with owned arrays.
 * @throws {OgreMaxError} For an invalid boolean, shape or finite numeric value.
 * @internal
 */
function typedValue(type, value, broadcast = false) {
  if (type === 'string') return value;
  const text = value.trim();
  if (type === 'bool') {
    check(/^(true|false|1|0)$/i.test(text), `Invalid boolean user-data value: ${value}`);
    return /^(true|1)$/i.test(text);
  }
  const numeric = numericTypes.exec(type);
  check(numeric || type === 'rgb' || type === 'rgba', `Unknown user-data type ${type}`);
  const count = numeric ? Number(numeric[2] || 1) : type === 'rgb' ? 3 : 4;
  const parts = text.split(',').map(part => part.trim());
  check(parts.length === count || (broadcast && parts.length === 1), `Invalid component count for ${type}: ${value}`);
  const values = parts.map(part => {
    check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(part), `Invalid ${type} value: ${value}`);
    const scalar = Number(part);
    check(numeric?.[1] === 'int' ? exactInteger(part, scalar) && scalar >= -2147483648 && scalar <= 2147483647
      : Number.isFinite(Math.fround(scalar)), `Out-of-range ${type} value: ${value}`, 'E_RANGE');
    return scalar;
  });
  if (count === 1) return values[0];
  return values.length === count ? values : Array(count).fill(values[0]);
}

/**
 * Read one user-data type document without resolving includes or inheritance.
 * It validates nested XML and retains source declarations for applications
 * that need editor properties, original spellings or deferred includes.
 * @param {Element} root - Validated definition root.
 * @param {object} context - Diagnostic and strictness options.
 * @returns {object[]} Flat local declarations with owned source metadata.
 * @throws {OgreMaxError} For invalid document, fields or declaration names.
 * @internal
 */
function declarationsFrom(root, { diagnostics, strict }) {
  check(root.nodeName === 'userDataTypes', 'Expected userDataTypes document', 'E_FORMAT');
  unsupportedAttributes(root, [], diagnostics, strict);
  unsupported(root, documentTags, diagnostics, strict);
  return children(root).filter(node => documentTags.includes(node.nodeName)).map(node => {
    const kind = node.nodeName;
    let group, fields, childFields;
    if (kind === 'include') fields = ['file'];
    else if (kind === 'enum') { group = 'enumItem'; fields = ['name', 'type', 'super']; childFields = ['name', 'value']; }
    else { group = 'data'; fields = classFields; childFields = dataFields; }
    unsupportedAttributes(node, fields, diagnostics, strict);
    unsupported(node, group ? [group] : [], diagnostics, strict);
    if (!group) return { kind, file: required(node, 'file'), source: metadata(node) };
    const name = schemaName(node);
    const members = children(node, group).map(member => {
      unsupportedAttributes(member, childFields, diagnostics, strict);
      unsupported(member, [], diagnostics, strict);
      const source = metadata(member);
      return { name: schemaName(member), attributes: source.attributes,
        editWidth: member.hasAttribute('editWidth') ? integer(member, 'editWidth') : undefined,
        editHeight: member.hasAttribute('editHeight') ? integer(member, 'editHeight') : undefined };
    });
    return { kind, name, super: list(attr(node, 'super')), members, source: metadata(node) };
  });
}

/**
 * Validate a declaration or member name using the documented OgreMax editor
 * identifier alphabet. The document's labels and values retain Unicode.
 * @param {Element} node - Named declaration or member.
 * @returns {string} Valid identifier.
 * @throws {OgreMaxError} For missing or malformed names.
 * @internal
 */
function schemaName(node) {
  const name = required(node, 'name');
  check(/^[A-Za-z0-9_-]+$/.test(name), `Invalid user-data name ${name}`);
  return name;
}

/**
 * Resolve a definition namespace iteratively. Local named members override
 * their inherited counterparts in declaration order. Parent definitions
 * contribute in their written order. Iterative traversal handles forward
 * references and reports cycles without relying on the call-stack limit.
 * @param {Map<string,object>} definitions - Selected raw classes or enums.
 * @param {boolean} deferred - Allow parents/types in unloaded includes.
 * @param {function(object,Map<string,object>):object} convert - Resolve one definition.
 * @returns {Map<string,object>} Resolved namespace in declaration order.
 * @throws {OgreMaxError} For a cyclic or missing definition or invalid member.
 * @internal
 */
function resolveNamespace(definitions, deferred, convert) {
  const resolved = new Map(), active = new Set();
  for (const name of definitions.keys()) {
    const stack = [{ name, next: 0 }];
    while (stack.length) {
      const current = stack.at(-1), definition = definitions.get(current.name);
      if (resolved.has(current.name) || !definition) {
        check(definition || deferred, `Unknown user-data parent ${current.name}`);
        stack.pop();
        continue;
      }
      active.add(current.name);
      if (current.next < definition.super.length) {
        const parent = definition.super[current.next++];
        check(!active.has(parent), `Cyclic user-data inheritance at ${parent}`);
        stack.push({ name: parent, next: 0 });
      } else {
        resolved.set(current.name, convert(definition, resolved));
        active.delete(current.name);
      }
    }
  }
  return new Map(Array.from(definitions.keys(), name => [name, resolved.get(name)]));
}

/**
 * Compile source declarations into application-facing type maps. Source
 * declarations remain independent of compiled fields, defaults and enums.
 * @param {object[]} declarations - All selected declarations, including includes.
 * @param {boolean} deferred - Allow unresolved references from unloaded includes.
 * @param {object[]} diagnostics - Owned operation diagnostics.
 * @returns {OgreUserDataTypes} Typed definition library and provenance.
 * @internal
 */
function compileTypes(declarations, deferred, diagnostics) {
  const enumSource = new Map(), classSource = new Map(), includes = [];
  for (const entry of declarations) {
    if (entry.kind === 'include') {
      includes.push(entry.file);
      continue;
    }
    const table = entry.kind === 'enum' ? enumSource : classSource;
    check(!table.has(entry.name), `Duplicate user-data ${entry.kind} ${entry.name}`);
    table.set(entry.name, entry);
  }
  const enums = resolveNamespace(enumSource, deferred, (entry, resolved) => {
    const type = entry.source.attributes.type || 'string', items = new Map();
    check(basicTypes.includes(type) || numericTypes.test(type), `Unknown enum type ${type}`);
    for (const base of entry.super) {
      const parent = resolved.get(base);
      if (!parent) continue;
      check(parent.type === type, `Conflicting value type for enum ${entry.name} and parent ${base}`);
      for (const [name, item] of parent.items) items.set(name, cloneXMLData(item));
    }
    for (const member of entry.members) {
      const rawValue = member.attributes.value ?? '';
      items.set(member.name, { name: member.name, rawValue, value: typedValue(type, rawValue) });
    }
    return { name: entry.name, type, super: entry.super.slice(), items };
  });
  const classes = resolveNamespace(classSource, deferred, (entry, resolved) => {
    const usage = list(entry.source.attributes.usage || '').map(value => value.toLowerCase());
    check(usage.every(value => usages.includes(value)), `Invalid usage on user-data class ${entry.name}`);
    const fields = new Map();
    for (const base of entry.super) {
      for (const [name, field] of resolved.get(base)?.fields ?? []) fields.set(name, cloneXMLData(field));
    }
    for (const member of entry.members) {
      const data = member.attributes, name = member.name, type = data.type || 'string';
      const values = enums.get(type);
      const builtin = basicTypes.includes(type) || numericTypes.test(type);
      check(builtin || values || deferred, `Unknown user-data field type ${type}`);
      const field = { name, type, displayName: data.displayName ?? name, groupName: data.groupName ?? '',
        visibilityParentName: data.visibilityParentName ?? '', visibilityChildrenNames: list(data.visibilityChildrenNames || ''),
        controlType: data.controlType, editWidth: member.editWidth, editHeight: member.editHeight };
      const rawDefault = Object.hasOwn(data, 'default') ? data.default : data.defaultValue;
      if (rawDefault !== undefined) {
        field.rawDefault = rawDefault;
        if (values || builtin) field.defaultValue = typedValue(values?.type ?? type, rawDefault);
      }
      for (const limit of ['minValue', 'maxValue', 'increment']) {
        if (data[limit] !== undefined) field[limit] = numericTypes.test(type) ? typedValue(type, data[limit], true) : data[limit];
      }
      fields.set(name, field);
    }
    return { name: entry.name, displayName: entry.source.attributes.displayName ?? entry.name, usage, super: entry.super.slice(), fields };
  });
  return { declarations: declarations.map(entry => entry.source), includes, enums, classes, diagnostics };
}

/**
 * Read OgreMax custom XML data-type definitions with typed defaults, multiple
 * inheritance and the editor's visibility/display attributes. Includes are
 * returned as deferred references. Local definitions resolve immediately.
 * Use OgreMaxLoader.load/parseAsync for a library with dependent files.
 * @param {string|XMLDocument} xml - A userDataTypes document.
 * @param {object} [options] - Parser policy.
 * @param {boolean} [options.strict=false] - Reject unknown markup.
 * @param {object[]} [options.diagnostics=[]] - Diagnostic destination.
 * @returns {OgreUserDataTypes} Owned declaration list, enums and classes.
 * @throws {OgreMaxError} E_XML/E_FORMAT/E_RANGE/E_UNSUPPORTED for malformed input.
 * @see https://web.archive.org/web/20140330144344/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/custom-user-data-types.html
 */
export function parseOgreUserDataTypes(xml, { strict = false, diagnostics = [] } = {}) {
  return readOgreUserDataTypes(documentRoot(xml), { strict, diagnostics });
}

/**
 * Compile a validated loader-owned definition root without requesting includes.
 * @param {Element} root - Independent source root.
 * @param {object} context - Diagnostic and strictness options.
 * @returns {OgreUserDataTypes} Local definitions and deferred includes.
 * @throws {OgreMaxError} For malformed declarations or local inheritance.
 * @internal
 */
export function readOgreUserDataTypes(root, context) {
  const declarations = declarationsFrom(root, context);
  return compileTypes(declarations, declarations.some(entry => entry.kind === 'include'), context.diagnostics);
}

/**
 * Follow source-ordered XML includes in the containing file's resource scope.
 * A file is loaded once per operation, including shared transitive includes.
 * Relative paths are resolved before checking the canonical active stack.
 * @param {Element} root - Validated definition root.
 * @param {string} url - Canonical URL of the root definition document.
 * @param {Resources} context - Operation transport and diagnostic policy.
 * @returns {Promise<OgreUserDataTypes>} Complete resolved definition library.
 * @throws {OgreMaxError} Invalid definition, cyclic include or missing dependency.
 * @internal
 */
export async function resolveOgreUserDataTypes(root, url, context) {
  const declarations = [], finished = new Set(), active = new Set([url]);
  const stack = [{ url, entries: declarationsFrom(root, context), index: 0 }];
  while (stack.length) {
    const file = stack.at(-1), entry = file.entries[file.index++];
    if (!entry) {
      active.delete(file.url);
      finished.add(file.url);
      stack.pop();
      continue;
    }
    declarations.push(entry);
    if (entry.kind !== 'include') continue;
    const sourcePath = entry.file.split(/[?#]/)[0], suffix = entry.file.slice(sourcePath.length);
    const reference = /\.[^/\\.]+$/.test(sourcePath) ? entry.file : sourcePath + '.userdatatypes.xml' + suffix;
    const next = await context.locations.open(reference, baseURL(file.url));
    check(!active.has(next.url), `Cyclic user-data include ${next.url}`);
    if (finished.has(next.url)) continue;
    active.add(next.url);
    stack.push({ url: next.url, entries: declarationsFrom(documentRoot(next.data), context), index: 0 });
  }
  return compileTypes(declarations, false, context.diagnostics);
}
