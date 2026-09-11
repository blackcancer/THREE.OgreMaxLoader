import * as THREE from 'three';
import { OgreMaxError, check } from './xml.js';

/**
 * Resolve references while preserving configured loader paths.
 * Absolute URLs and root paths remain unchanged; relative dot segments are normalized.
 * @param {string} reference - Resource reference.
 * @param {string} [base=''] - Directory URL normally ending in a slash.
 * @returns {string}
 */
export function resolveURL(reference, base = '') {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(reference)) return reference;
  if (/^[a-z][a-z\d+.-]*:/i.test(base)) return new URL(reference, base).href;
  const segments = (base + reference).split('/');
  const output = [];
  for (const segment of segments) {
    if (segment === '.') continue;
    if (segment === '..' && output.length && output[output.length - 1] !== '..') output.pop();
    else output.push(segment);
  }
  return output.join('/');
}
/**
 * Append .xml only to binary-style mesh/skeleton references; keep queries/fragments.
 * @param {string} url - Source resource reference.
 * @returns {string}
 */
export function xmlURL(url) {
  return url.replace(/\.(mesh|skeleton)(?=[?#]|$)/i, '.$1.xml');
}
/**
 * Extract the resource directory using Three.js LoaderUtils conventions.
 * @param {string} url - Document URL.
 * @returns {string}
 */
export function baseURL(url) { return THREE.LoaderUtils.extractUrlBase(url); }
/**
 * Apply the historical same-basename .material convention.
 * @param {string} url - Scene or mesh XML URL.
 * @returns {string}
 */
export function companionURL(url) { return url.replace(/\.(scene|mesh)(?:\.xml)?(?=[?#]|$)/i, '.material'); }

/**
 * Per-operation text cache, resource ownership and texture completion barrier.
 * Animated scene graphs are built independently even when source text is shared.
 */
export class Resources {
  /**
   * Initialize an isolated resource transaction.
   * @param {THREE.Loader} loader - Loader configuration and material library.
   * @param {function} [progress] - Per-request byte observer.
   */
  constructor(loader, progress) {
    this.loader = loader;
    this.progress = progress;
    this.files = new Map();
    this.pending = [];
    this.diagnostics = [];
    this.materials = new Map(loader.materials);
    this.borrowed = new Set(this.materials.values());
    this.strict = loader.strict;
    this.allocated = new Set();
  }
  /**
   * Fetch text once per URL, propagating request headers and credentials.
   * @param {string} url - Resolved resource URL.
   * @returns {Promise<string>}
   * @throws {OgreMaxError} E_IO when the transport fails.
   */
  text(url) {
    if (!this.files.has(url)) {
      const file = new THREE.FileLoader(this.loader.manager);
      file.setWithCredentials(this.loader.withCredentials);
      file.setRequestHeader(this.loader.requestHeader);
      const promise = new Promise((resolve, reject) => file.load(url, resolve, event => {
        try { this.progress?.(event.loaded, event.total ?? 0); }
        catch (cause) { this.diagnostics.push({ code: 'E_CALLBACK', cause }); }
      }, cause => reject(new OgreMaxError('E_IO', `Cannot load ${url}`, { url, cause }))));
      this.files.set(url, promise);
    }
    return this.files.get(url);
  }
  /**
   * Start a texture request and immediately handle its possible rejection.
   * The returned placeholder is populated later; pending holds the completion promise.
   * @param {string} url - Resolved image URL.
   * @returns {THREE.Texture}
   * @throws {OgreMaxError} E_IO through the pending promise if the image fails.
   */
  texture(url) {
    const loader = this.loader.textureLoader || new THREE.TextureLoader(this.loader.manager);
    loader.setCrossOrigin(this.loader.crossOrigin);
    let texture;
    let synchronousError;
    const pending = new Promise((resolve, reject) => {
      try { texture = loader.load(url, resolve, undefined, cause => reject(new OgreMaxError('E_IO', `Cannot load texture ${url}`, { url, cause }))); }
      catch (cause) { synchronousError = new OgreMaxError('E_IO', `Cannot start texture ${url}`, { url, cause }); reject(synchronousError); }
    });
    // Install a rejection handler immediately, including during synchronous parse failures.
    pending.catch(() => {});
    if (synchronousError) throw synchronousError;
    check(texture?.isTexture, 'Texture loader must return a THREE.Texture', 'E_RUNTIME');
    this.pending.push(pending);
    this.allocated.add(texture);
    return texture;
  }
  /**
   * Register created geometry, materials and skeletons for failure rollback.
   * @param {THREE.Object3D} root - Created subtree.
   * @returns {void}
   */
  retain(root) {
    root.traverse(object => {
      if (object.geometry) this.allocated.add(object.geometry);
      if (object.material && !this.borrowed.has(object.material)) this.allocated.add(object.material);
      if (object.skeleton) this.allocated.add(object.skeleton);
    });
  }
  /**
   * Release registered resources after a failed operation.
   * @returns {void}
   */
  dispose() {
    for (const resource of this.allocated) resource.dispose();
    this.allocated.clear();
  }
  /**
   * Resolve an OGRE material name; an empty name requests a default material.
   * @param {string} name - Material name.
   * @returns {THREE.Material}
   * @throws {OgreMaxError} For unknown nonempty names.
   */
  material(name) {
    if (!name) return new THREE.MeshPhongMaterial();
    const material = this.materials.get(name);
    check(material, `Unknown material ${name}`, 'E_FORMAT');
    return material;
  }
}

// Observer errors cannot turn a successful resource transaction into a failed one.
/**
 * Call an observer while isolating its exceptions from transaction state.
 * @param {function|undefined} callback - Optional observer.
 * @param {*} value - Completion value or error.
 * @param {object[]} diagnostics - Mutable callback diagnostics.
 * @returns {void}
 */
export function notify(callback, value, diagnostics) {
  if (!callback) return;
  try { callback(value); }
  catch (cause) { diagnostics.push({ code: 'E_CALLBACK', cause }); }
}
