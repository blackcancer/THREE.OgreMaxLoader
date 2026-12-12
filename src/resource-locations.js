import { OgreMaxError, attr, bool, check, children, required, unsupported, unsupportedAttributes } from './xml.js';
import { baseURL, mapResourcePath, resolveURL } from './resources.js';
import { adapterRequest, invokeAdapter, selectAdapter } from './adapters.js';

/**
 * Validate and normalize a storage entry name. Archive entries never write to disk
 * or introduce absolute URLs, traversal components or ambiguous encoded separators.
 * @param {string} name - Relative file name supplied by a catalogue/storage adapter.
 * @returns {string} Slash-separated relative file name.
 * @throws {OgreMaxError} For invalid, absolute or traversal-bearing names.
 */
export function entryName(name) {
  check(typeof name === 'string' && name.length > 0, 'Resource entry needs a name', 'E_ADAPTER');
  const normalized = name.replaceAll('\\', '/');
  check(!/[:?#%\u0000-\u001f]/.test(normalized) && normalized.split('/').every(part => part && part !== '.' && part !== '..'), `Unsafe resource entry ${name}`, 'E_ADAPTER');
  return normalized;
}

/**
 * Return a file's basename without losing a query/fragment suffix.
 * @param {string} url - URL or relative path.
 * @returns {string} Last path component and suffix.
 */
export function resourceName(url) { return url.slice(url.split(/[?#]/)[0].lastIndexOf('/') + 1); }

/**
 * Decode every resource-location declaration before mounting the first one.
 * This CPU stage checks all container/entry spellings, required names and
 * recursion flags without consulting catalogues, invoking adapters or doing I/O.
 * URL resolution, deduplication and archive contents remain mount-time checks.
 * @param {Element} node - Selected scene root, never mutated.
 * @param {object} context - Diagnostic/strict policy.
 * @returns {Array<{name:string,type:string,recursive:boolean}>} Owned declarations in XML order.
 * @throws {OgreMaxError} Invalid grammar, absent/empty name or malformed boolean.
 * @internal
 */
export function readResourceLocations(node, context) {
  const values = [];
  for (const container of children(node, 'resourceLocations')) {
    unsupportedAttributes(container, [], context.diagnostics, context.strict);
    unsupported(container, ['resourceLocation'], context.diagnostics, context.strict);
    for (const source of children(container, 'resourceLocation')) {
      unsupportedAttributes(source, ['name', 'type', 'recursive'], context.diagnostics, context.strict);
      unsupported(source, [], context.diagnostics, context.strict);
      values.push({ name: mapResourcePath(required(source, 'name'), path => path.replaceAll('\\', '/')), type: attr(source, 'type', 'FileSystem'), recursive: bool(source, 'recursive', false, context) });
    }
  }
  return values;
}

/** Searchable XML locations and in-memory archive storage for one load operation. */
export class ResourceLocations {
  /**
   * Initialize an isolated registry; no global Three.js cache is changed.
   * @param {object} context - Owning resource transaction.
   */
  constructor(context) {
    this.context = context;
    this.entries = [];
    this.files = new Map();
    this.listed = new Set();
    this.mounted = new Set();
  }

  /**
   * Mount every scene resourceLocations block in XML order before resolving
   * dependencies. Unknown container or entry fields produce diagnostics, or
   * E_UNSUPPORTED in strict mode, instead of silently changing search paths.
   * FileSystem locations use URL directories. Recursive HTTP enumeration requires
   * loader.resourceIndex or a storage adapter returning a list of relative names.
   * Archive adapters return a Map of names to text, bytes or Blob contents, never
   * parsed XML graphs. Material scripts in a supplied catalogue are auto-discovered.
   * @param {Element} node - Scene root.
   * @param {string} url - Containing document URL.
   * @param {object[]} [prevalidated] - Operation-owned CPU declarations, avoiding duplicate diagnostics.
   * @returns {Promise<string[]>} Newly discovered material-script URLs.
   * @throws {OgreMaxError} For missing adapters/catalogues or invalid adapter output.
   */
  async mount(node, url, prevalidated) {
    const scripts = [];
    for (const { name, type, recursive } of prevalidated ?? readResourceLocations(node, this.context)) {
      const resolved = resolveURL(name, baseURL(url));
      const key = JSON.stringify([resolved, type, recursive]);
      if (this.mounted.has(key)) continue;
      const filesystem = type.toLowerCase() === 'filesystem';
      let directory = resolved.replace(/\/?(?=[?#]|$)/, '/');
      let catalogue = (this.context.configuration ?? this.context.loader).resourceIndex?.get(directory);
      const adapter = selectAdapter('resourceLocation', this.context);
      if (adapter) catalogue = await invokeAdapter(adapter, { ...adapterRequest(url, this.context), name: resolved, reference: name, type, recursive }, 'resourceLocation');
      if (!filesystem) {
        check(adapter && catalogue instanceof Map, `Archive ${name} needs a resourceLocation adapter returning a Map`, 'E_ADAPTER');
        directory = `ogre-resource://${this.entries.length}/`;
      }
      check(catalogue === undefined || Array.isArray(catalogue) || catalogue instanceof Map, 'Invalid resource catalogue', 'E_ADAPTER');
      check(!recursive || catalogue !== undefined, 'Recursive HTTP locations require a resourceIndex or storage adapter', 'E_ADAPTER');
      const index = catalogue === undefined ? null : [];
      const names = new Set();
      for (const entry of catalogue instanceof Map ? catalogue.keys() : catalogue || []) {
        const normalized = entryName(entry);
        check(!names.has(normalized), `Duplicate resource entry ${normalized}`, 'E_ADAPTER');
        names.add(normalized); index.push(normalized);
        const target = resolveURL(normalized, directory);
        this.listed.add(target);
        if (catalogue instanceof Map) {
          const value = catalogue.get(entry);
          check(typeof value === 'string' || value instanceof ArrayBuffer || ArrayBuffer.isView(value) || value instanceof Blob, `Invalid content for ${entry}`, 'E_ADAPTER');
          this.files.set(target, value);
        }
        if (/\.material$/i.test(normalized) && (recursive || !normalized.includes('/'))) scripts.push(target);
      }
      this.entries.push({ url: directory, recursive, index });
      this.mounted.add(key);
    }
    return scripts;
  }

  /**
   * Build deterministic search candidates: document-relative first, then locations
   * in XML order. Explicit absolute references are not redirected. Recursive
   * basename matches follow catalogue order; exact relative paths take precedence.
   * @param {string} reference - Resource name/path, optionally absolute.
   * @param {string} [base=''] - Directory of the actual containing resource.
   * @returns {string[]} Unique URLs in lookup order.
   */
  candidates(reference, base = '') {
    const name = mapResourcePath(reference, path => path.replaceAll('\\', '/'));
    const direct = resolveURL(name, base);
    if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(name)) return [direct];
    const candidates = [direct];
    const path = name.split(/[?#]/)[0], suffix = name.slice(path.length);
    for (const location of this.entries) {
      candidates.push(resolveURL(name, location.url));
      if (location.recursive && location.index) {
        const basename = resourceName(path);
        for (const entry of location.index) if (resourceName(entry) === basename) candidates.push(resolveURL(entry, location.url) + suffix);
      }
    }
    return [...new Set(candidates)];
  }

  /**
   * Look up a sibling by its exact containing directory and filename.
   * Mounted archives use their private URLs. Unmounted catalogues can supply
   * a top-level scene or script companion without declaring a scene location.
   * Only the requested record is consulted. A missing sibling does not trigger
   * basename fallback, speculative I/O or a cross-archive match.
   * @param {string} directory - Resolved owner directory including trailing slash.
   * @param {string} name - Sibling filename without query or fragment.
   * @returns {string|undefined} Canonical listed URL, or undefined if absent.
   * @throws {OgreMaxError} E_ADAPTER for an invalid selected catalogue or payload.
   * @internal
   */
  listedSibling(directory, name) {
    if (!name || /[:\\/?#]/.test(name)) return undefined;
    const target = resolveURL(name, directory);
    if (this.listed.has(target)) return target;
    const catalogue = this.context.configuration.resourceIndex.get(directory);
    if (catalogue === undefined) return undefined;
    if (Array.isArray(catalogue)) return catalogue.includes(name) ? target : undefined;
    check(catalogue instanceof Map, 'Invalid companion catalogue', 'E_ADAPTER');
    if (!catalogue.has(name)) return undefined;
    const value = catalogue.get(name);
    check(typeof value === 'string' || value instanceof ArrayBuffer || ArrayBuffer.isView(value) || value instanceof Blob,
      'Invalid companion content', 'E_ADAPTER');
    this.files.set(target, value);
    return target;
  }

  /**
   * Test virtual storage while ignoring HTTP cache-busting suffixes.
   * @param {string} url - Candidate URL, optionally with query/fragment.
   * @returns {boolean} Whether its underlying file is mounted.
   */
  has(url) { return this.files.has(url.split(/[?#]/)[0]); }

  /**
   * Resolve a resource and preserve its actual URL for nested relative references.
   * Only transport failures advance to another candidate; parser/converter failures
   * occur later and are never hidden by trying an unrelated file.
   * @param {string} reference - Resource path or absolute URL.
   * @param {string} [base=''] - Containing resource directory.
   * @param {'text'|'arraybuffer'} [responseType='text'] - Required representation.
   * @returns {Promise<{url:string,data:(string|ArrayBuffer)}>} Resolved resource.
   * @throws {OgreMaxError} E_IO with all attempted URLs if lookup fails.
   */
  async open(reference, base = '', responseType = 'text') {
    const attempts = [];
    for (const url of this.candidates(reference, base)) {
      try { return { url, data: await this.context.request(url, responseType) }; }
      catch (error) {
        if (error.code !== 'E_IO') throw error;
        attempts.push({ url, error });
      }
    }
    if (attempts.length === 1) throw attempts[0].error;
    throw new OgreMaxError('E_IO', `Cannot resolve resource ${reference}`, { attempts });
  }

  /**
   * Decode an in-memory archive entry without delegating XML parsing to an adapter.
   * @param {string} url - Mounted virtual URL.
   * @param {'text'|'arraybuffer'} responseType - Required representation.
   * @returns {Promise<string|ArrayBuffer>} Decoded text or independent bytes.
   * @throws {OgreMaxError} E_IO when the archive has no matching entry.
   */
  async read(url, responseType) {
    check(this.has(url), `Missing archive entry ${url}`, 'E_IO');
    const value = this.files.get(url.split(/[?#]/)[0]);
    if (value instanceof Blob) return responseType === 'text' ? value.text() : value.arrayBuffer();
    if (typeof value === 'string') return responseType === 'text' ? value : new TextEncoder().encode(value).buffer;
    const bytes = ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value);
    return responseType === 'text' ? new TextDecoder().decode(bytes) : bytes.slice().buffer;
  }

  /**
   * Expose mounted image bytes to the browser's ordinary image decoder. The caller
   * must revoke the returned object URL after the image request settles.
   * @param {string} url - Mounted file URL.
   * @returns {string} Temporary blob URL.
   * @throws {OgreMaxError} E_IO for missing archive images.
   */
  imageURL(url) {
    check(this.has(url), `Missing archive image ${url}`, 'E_IO');
    const path = url.split(/[?#]/)[0];
    const value = this.files.get(path);
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' };
    const blob = value instanceof Blob ? value : new Blob([value], { type: types[extension] || 'application/octet-stream' });
    return URL.createObjectURL(blob);
  }
}
