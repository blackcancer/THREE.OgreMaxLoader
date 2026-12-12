import { check } from './xml.js';
import { baseURL, resolveURL } from './resources.js';

/**
 * Application-provided paths corresponding to OgreMax export settings.
 * @typedef {object} OgreExportDirectories
 * @property {string} [root] - Base relative to the entry document directory.
 * @property {string} [model] - Model documents, including nested instances.
 * @property {string} [mesh] - Binary mesh and skeleton files.
 * @property {string} [meshXML] - XML meshes and skeletons. Defaults to mesh.
 * @property {string} [material] - Material scripts and companion lookup.
 * @property {string} [bitmap] - Exported images used by scripts and adapters.
 */

const folders = ['root', 'model', 'mesh', 'meshXML', 'material', 'bitmap'];

/**
 * Snapshot the exporter's directory settings and optional separate script
 * catalogue. Paths are directories, never filenames or query strings.
 * Preserve missing keys so partial settings retain owner-relative lookup.
 * @param {object} loader - Current loader, read once at operation entry.
 * @returns {{exportDirectories:object,materialFiles:Map<string,string>,materialLibraries:string[]}} Detached settings.
 * @throws {OgreMaxError} E_RUNTIME for invalid paths, fields or mappings.
 * @internal
 */
export function snapshotExportDirectories(loader) {
  const input = loader.exportDirectories, files = loader.materialFiles;
  const directories = Object.create(null);
  if (input !== undefined) {
    check(input && [Object.prototype, null].includes(Object.getPrototypeOf(input)),
      'Expected an exportDirectories record', 'E_RUNTIME');
    for (const [field, path] of Object.entries(input)) {
      check(folders.includes(field) && typeof path === 'string' && !/[?#\u0000-\u001f]/.test(path) &&
        (!path || path.trim().length), 'Invalid export directory ' + field, 'E_RUNTIME');
      directories[field] = path ? path.replaceAll('\\', '/').replace(/\/?$/, '/') : './';
    }
  }
  check(files === undefined || files instanceof Map, 'materialFiles must be a Map', 'E_RUNTIME');
  const materialFiles = new Map(files);
  for (const [name, reference] of materialFiles) {
    check(typeof name === 'string' && name.trim() && typeof reference === 'string' && reference.trim(),
      'Expected material name and script reference', 'E_RUNTIME');
  }
  const libraries = loader.materialLibraries;
  check(libraries === undefined || Array.isArray(libraries), 'materialLibraries must be an array', 'E_RUNTIME');
  const materialLibraries = [...new Set(libraries)];
  for (const reference of materialLibraries) {
    check(typeof reference === 'string' && reference.trim(), 'Expected a material library filename', 'E_RUNTIME');
  }
  return { exportDirectories: Object.freeze(directories), materialFiles, materialLibraries: Object.freeze(materialLibraries) };
}

/**
 * Anchor relative export folders to the entry document, independently of
 * which nested model, mesh, manual LOD or animation source requested a file.
 * An explicit export root supplies the default for all omitted folders.
 * Mesh XML inherits Mesh when omitted. Absolute URL references still take
 * precedence in resource-location resolution.
 * @param {string} url - Resolved entry point, possibly an empty parseAsync URL.
 * @param {object} configuration - Operation-owned loader configuration.
 * @returns {object} Directory bases keyed by resource family.
 * @internal
 */
export function resolveExportDirectories(url, configuration) {
  const paths = configuration.exportDirectories;
  const entry = baseURL(url);
  const root = paths.root === undefined ? undefined : resolveURL(paths.root, entry);
  const result = {};
  for (const family of folders.slice(1)) {
    const path = paths[family] ?? (family === 'meshXML' ? paths.mesh : undefined);
    result[family] = path === undefined ? root : resolveURL(path, root ?? entry);
  }
  return result;
}
