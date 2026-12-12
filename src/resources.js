import * as THREE from 'three';
import { OgreMaxError, check } from './xml.js';
import { ResourceLocations } from './resource-locations.js';
import { OgreMaxLoadOptions, readLoadOptions } from './load-options.js';
import { materialGPUResources, ownedAttachments, claimResourceOwnership } from './resource-ownership.js';
import { bindResourceLifecycle } from './resource-lifecycle.js';
import { snapshotLoaderConfiguration } from './loader-configuration.js';

/**
 * Publish decoded pixels without replacing a configured texture-unit object.
 * Three.js selects a different upload overload for typed pixel buffers. Keep
 * the destination's UV, filtering and colour interpretation in both paths.
 * @param {THREE.Texture} target - Configured unit placeholder.
 * @param {THREE.Texture} image - Completed 2D image or data texture.
 * @returns {void}
 * @internal
 */
function publishImage(target, image) {
  target.source = image.source;
  if (image.isDataTexture) {
    target.isDataTexture = true;
    for (const key of ['format', 'internalFormat', 'type', 'unpackAlignment', 'mipmaps', 'generateMipmaps']) target[key] = image[key];
    if (!target.generateMipmaps && !target.mipmaps.length) {
      if ([THREE.LinearMipmapNearestFilter, THREE.LinearMipmapLinearFilter].includes(target.minFilter)) target.minFilter = THREE.LinearFilter;
      if ([THREE.NearestMipmapNearestFilter, THREE.NearestMipmapLinearFilter].includes(target.minFilter)) target.minFilter = THREE.NearestFilter;
    }
  }
  target.needsUpdate = true;
}

/** Original in-flight requests, never recovered from copied adapter metadata. @internal */
const cancellations = new WeakMap();

/**
 * Observe a transport promise while allowing operation rollback to settle its
 * consumer immediately, even if the native transport never invokes a callback.
 * Cancellation closes observation only: no unsupported network-abort capability
 * is invented. Both late fulfillment and rejection remain consumed; they cannot
 * publish a new successful result after unload. Settled requests retire their
 * private cancellation entries. Each wrapper has an immediate rejection observer.
 * @param {Resources} context - Original open loading operation.
 * @param {Promise<*>} promise - Started native/archive transport request.
 * @returns {Promise<*>} Same value/error, or E_RUNTIME after operation disposal.
 * @internal
 */
function cancellableRequest(context, promise) {
  const entries = cancellations.get(context);
  let cancel;
  const result = new Promise((resolve, reject) => {
    cancel = () => reject(new OgreMaxError('E_RUNTIME', 'Resource transaction disposed'));
    entries.add(cancel);
    Promise.resolve(promise).then(resolve, reject);
  }).finally(() => entries.delete(cancel)).then(value => {
    check(!context.disposed, 'Resource transaction disposed', 'E_RUNTIME');
    return value;
  });
  result.catch(() => {});
  return result;
}

/**
 * Transform only the path component of a resource reference. Query strings
 * and fragments can contain arbitrary extensions, slashes or dot segments.
 * @param {string} url - Source URL or relative resource name.
 * @param {function(string):string} transform - Path conversion.
 * @returns {string} Converted path with the original suffix intact.
 * @internal
 */
export function mapResourcePath(url, transform) {
  const end = url.search(/[?#]/);
  return end < 0 ? transform(url) : transform(url.slice(0, end)) + url.slice(end);
}

/**
 * Resolve references while preserving configured loader paths.
 * Absolute URLs and root paths remain unchanged; relative dot segments are normalized.
 * @param {string} reference - Resource reference.
 * @param {string} [base=''] - Directory URL normally ending in a slash.
 * @returns {string}
 */
export function resolveURL(reference, base = '') {
  check(typeof reference === 'string' && typeof base === 'string', 'Resource reference and base must be strings', 'E_RUNTIME');
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(reference)) return reference;
  return mapResourcePath(reference, path => {
    if (/^[a-z][a-z\d+.-]*:/i.test(base)) return new URL(path, base.split(/[?#]/)[0]).href;
    const directory = base.split(/[?#]/)[0];
    const prefix = /^(?:\/\/[^/]+\/?|\/)/.exec(directory)?.[0] ?? '';
    const output = [];
    for (const segment of (directory.slice(prefix.length) + path).split('/')) {
      if (segment === '.') continue;
      if (segment !== '..') output.push(segment);
      else if (output.length && output.at(-1) !== '..') output.pop();
      else if (!prefix) output.push(segment);
    }
    return (prefix && !prefix.endsWith('/') ? prefix + '/' : prefix) + output.join('/');
  });
}
/**
 * Append .xml only to binary-style mesh/skeleton references; keep queries/fragments.
 * @param {string} url - Source resource reference.
 * @returns {string}
 */
export function xmlURL(url) {
  return mapResourcePath(url, path => path.replace(/\.(mesh|skeleton)$/i, '.$1.xml'));
}
/**
 * Extract the resource directory using Three.js LoaderUtils conventions.
 * @param {string} url - Document URL.
 * @returns {string}
 */
export function baseURL(url) { return THREE.LoaderUtils.extractUrlBase(url.split(/[?#]/)[0]); }
/**
 * Apply the historical same-basename .material convention.
 * @param {string} url - Scene or mesh XML URL.
 * @returns {string}
 */
export function companionURL(url) { return mapResourcePath(url, path => path.replace(/\.(scene|mesh|model)(?:\.xml)?$/i, '.material')); }

/**
 * Per-operation text cache, resource ownership and texture completion barrier.
 * Animated scene graphs are built independently even when source text is shared.
 * Disposal rejects in-flight text/binary/image observations immediately; it
 * does not pretend native transports expose an abort API. Barrier identities
 * remain observable, including after late callbacks or disposal failures.
 */
export class Resources {
  /**
   * Initialize an isolated resource transaction.
   * @param {THREE.Loader} loader - Loader configuration and material library.
   * @param {function} [progress] - Per-request byte observer.
   */
  constructor(loader, progress) {
    const configuration = snapshotLoaderConfiguration(loader), initialMaterials = loader.materials;
    check(initialMaterials === undefined || initialMaterials instanceof Map, 'materials must be a Map', 'E_RUNTIME');
    for (const [name, material] of initialMaterials ?? []) check(typeof name === 'string' && material?.isMaterial
      && material.userData && typeof material.userData === 'object', 'Invalid initial material library entry', 'E_RUNTIME');
    this.loader = loader;
    this.configuration = configuration;
    this.renderTextureFormatPolicy = configuration.renderTextureFormatPolicy;
    this.stencilFactories = configuration.stencilFactories;
    this.progress = progress;
    this.exportBases = {};
    this.files = new Map();
    this.convertedXML = new Map();
    this.pending = [];
    cancellations.set(this, new Set());
    this.diagnostics = [];
    this.materials = new Map(initialMaterials);
    this.aliasDefaults = new WeakMap();
    this.activatedMaterials = new WeakSet();
    this.hasAliasDefaults = false;
    this.aliasMaterials = new WeakMap();
    this.aliasPasses = new WeakMap();
    this.sceneManagerFactories = configuration.sceneManagerFactories;
    this.namedTextures = new Map();
    this.borrowed = new Set(this.materials.values());
    for (const material of this.materials.values()) {
      for (const resource of materialGPUResources(material)) this.borrowed.add(resource);
    }
    for (const resource of ownedAttachments(this.borrowed)) this.borrowed.add(resource);
    this.strict = configuration.strict;
    this.sceneDialect = configuration.sceneDialect;
    this.sceneBooleanMode = configuration.sceneBooleanMode;
    this.convertCoordinates = configuration.convertCoordinates;
    this.loadOptions = readLoadOptions(configuration.loadOptions);
    const createStates = configuration.createAnimationStates === undefined ? true : configuration.createAnimationStates;
    check(typeof createStates === 'boolean', 'createAnimationStates must be a boolean', 'E_FORMAT');
    this.createAnimationStates = createStates && !(this.loadOptions & OgreMaxLoadOptions.NO_ANIMATION_STATES);
    this.allocated = new Set();
    this.teardowns = new Set();
    this.shadowOwners = new WeakSet();
    this.disposed = false;
    this.completed = false;
    this.released = new WeakSet();
    this.imageURLs = new Set();
    this.locations = new ResourceLocations(this);
    this.materialScripts = new Set();
  }
  /**
   * Fetch text once per URL, propagating request headers and credentials.
   * @param {string} url - Resolved resource URL.
   * @returns {Promise<string>}
   * @throws {OgreMaxError} E_IO when the transport fails.
   */
  text(url) { return this.request(url, 'text'); }
  /**
   * Fetch a binary dependency with the same manager, cache and credential policy.
   * @param {string} url - Resolved resource URL.
   * @returns {Promise<ArrayBuffer>} Binary contents.
   * @throws {OgreMaxError} E_IO for transport failures or invalid response types.
   */
  async binary(url) {
    const data = await this.request(url, 'arraybuffer');
    check(data instanceof ArrayBuffer, `Invalid binary response for ${url}`, 'E_IO');
    return data;
  }
  /**
   * Cache a typed request; text and binary responses for one URL never collide.
   * @param {string} url - Absolute or resolved resource URL.
   * @param {'text'|'arraybuffer'} responseType - FileLoader response representation.
   * @returns {Promise<string|ArrayBuffer>} Typed resource response.
   */
  request(url, responseType) {
    check(!this.disposed && !this.completed, 'Resource transaction closed', 'E_RUNTIME');
    const key = `${responseType}:${url}`;
    if (!this.files.has(key)) {
      if (this.locations.has(url) || url.startsWith('ogre-resource:')) {
        const promise = cancellableRequest(this, this.locations.read(url, responseType));
        this.files.set(key, promise);
        return promise;
      }
      const file = new THREE.FileLoader(this.configuration.manager);
      file.setResponseType(responseType);
      file.setWithCredentials(this.configuration.withCredentials);
      file.setRequestHeader(this.configuration.requestHeader);
      const promise = cancellableRequest(this, new Promise((resolve, reject) => file.load(url, resolve, event => {
        try { this.progress?.(event.loaded, event.total ?? 0); }
        catch (cause) { this.diagnostics.push({ code: 'E_CALLBACK', cause }); }
      }, cause => reject(new OgreMaxError('E_IO', `Cannot load ${url}`, { url, cause })))));
      this.files.set(key, promise);
    }
    return this.files.get(key);
  }
  /**
   * Start a texture request and immediately handle its possible rejection.
   * The returned placeholder is populated later; pending holds the completion promise.
   * @param {string} url - Resolved image URL.
   * @returns {THREE.Texture}
   * @throws {OgreMaxError} E_IO through the pending promise if the image fails.
   */
  texture(url) {
    const { texture, pending } = this.startTexture(url);
    this.pending.push(pending);
    return texture;
  }
  /**
   * Delay image resolution for aliasable script defaults until the original
   * material is used. Render targets must retain their native sampler type.
   * @param {string} reference - Script image or named publication.
   * @param {string} base - Script image directory.
   * @returns {THREE.Texture} Configurable placeholder or live publication.
   * @internal
   */
  aliasDefault(reference, base) {
    if (this.namedTextures.has(reference)) return this.namedTextures.get(reference);
    const texture = new THREE.Texture();
    this.own(texture);
    this.hasAliasDefaults = true;
    this.aliasDefaults.set(texture, { reference, base });
    return texture;
  }
  /**
   * Start a single image attempt without adding a failed search candidate to the
   * operation completion barrier. Archive object URLs are revoked on settlement.
   * @param {string} url - Resolved image URL.
   * @returns {{texture:THREE.Texture,pending:Promise}} Placeholder and completion.
   * @throws {OgreMaxError} For synchronous transport failures or invalid placeholders.
   */
  startTexture(url) {
    check(!this.disposed && !this.completed, 'Resource transaction closed', 'E_RUNTIME');
    const loader = this.configuration.textureLoader || new THREE.TextureLoader(this.configuration.manager);
    loader.setCrossOrigin(this.configuration.crossOrigin);
    const mounted = this.locations.has(url) || url.startsWith('ogre-resource:');
    const imageURL = mounted ? this.locations.imageURL(url) : url;
    if (mounted) this.imageURLs.add(imageURL);
    let texture;
    let synchronousError;
    const pending = cancellableRequest(this, new Promise((resolve, reject) => {
      try { texture = loader.load(imageURL, resolve, undefined, cause => reject(new OgreMaxError('E_IO', `Cannot load texture ${url}`, { url, cause })), url); }
      catch (cause) { synchronousError = new OgreMaxError('E_IO', `Cannot start texture ${url}`, { url, cause }); reject(synchronousError); }
    }).then(value => {
      check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
      check(value === undefined || value === texture, 'Texture completion must refer to its returned placeholder', 'E_RUNTIME');
      return value;
    }));
    // Install a rejection handler immediately, including during synchronous parse failures.
    pending.catch(() => {});
    if (mounted) pending.finally(() => {
      try { this.releaseImageURL(imageURL); } catch (cause) { this.diagnostics.push({ code: 'E_DISPOSE', cause }); }
    }).catch(() => {});
    if (synchronousError) throw synchronousError;
    check(texture?.isTexture, 'Texture loader must return a THREE.Texture', 'E_RUNTIME');
    this.own(texture);
    return { texture, pending };
  }
  /**
   * Resolve a texture name through XML storage locations while preserving sampler
   * settings applied to its placeholder before image decoding completes. Individual
   * failed attempts do not fail a successful fallback; the final promise remains
   * part of the load's texture barrier.
   * @param {string} reference - Named render texture or image resource reference.
   * @param {string} [base=''] - Containing material directory.
   * @returns {THREE.Texture} Immediately configurable texture placeholder.
   * @throws {OgreMaxError} E_IO if no image candidate succeeds.
   */
  textureResource(reference, base = '') {
    check(!this.disposed && !this.completed, 'Resource transaction closed', 'E_RUNTIME');
    if (this.namedTextures.has(reference)) return this.namedTextures.get(reference);
    const candidates = this.locations.candidates(reference, base);
    if (candidates.length === 1) return this.texture(candidates[0]);
    const texture = new THREE.Texture();
    this.own(texture);
    const pending = (async () => {
      const attempts = [];
      for (const url of candidates) {
        let attempt;
        let failed = false;
        try {
          attempt = this.startTexture(url);
          await attempt.pending;
          check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
          publishImage(texture, attempt.texture);
          return;
        } catch (error) {
          failed = true;
          if (error?.code !== 'E_IO') throw error;
          attempts.push({ url, error });
        } finally {
          if (attempt) {
            try { this.release(attempt.texture); } catch (cause) {
              this.diagnostics.push({ code: 'E_DISPOSE', cause });
              if (!failed) throw cause;
            }
          }
        }
      }
      throw new OgreMaxError('E_IO', `Cannot resolve texture ${reference}`, { attempts });
    })();
    pending.catch(() => {});
    this.pending.push(pending);
    return texture;
  }
  /**
   * Register created geometry, materials, instances and skeletons for operation
   * rollback/unload. Captured native light-shadow controllers additionally retain
   * teardown of lazily created render targets. Later replacement controllers are
   * not followed; custom map replacement requires explicit ownership qualification.
   * @param {THREE.Object3D} root - Created subtree.
   * @returns {void}
   */
  retain(root) {
    const resources = new Set();
    root.traverse(object => {
      if (object.isLight && object.shadow && !this.shadowOwners.has(object.shadow)) {
        const shadow = object.shadow;
        this.shadowOwners.add(shadow);
        // Capture the original controller, not a caller's later replacement.
        // Native rendering creates its owned map/mapPass targets lazily.
        const cleanup = () => {
          let failed = false, failure;
          for (const target of new Set([shadow.map, shadow.mapPass].filter(Boolean))) {
            try { this.release(target); } catch (error) { if (!failed) { failed = true; failure = error; } }
          }
          if (failed) throw failure;
        };
        if (this.disposed || this.completed) {
          for (const target of [shadow.map, shadow.mapPass]) if (target) resources.add(target);
        } else this.onDispose(cleanup);
      }
      if (object.isInstancedMesh && typeof object.dispose === 'function') resources.add(object);
      for (const value of [object.background, object.environment]) if (value?.isTexture) resources.add(value);
      if (object.overrideMaterial?.isMaterial) for (const resource of materialGPUResources(object.overrideMaterial)) resources.add(resource);
      if (object.geometry) resources.add(object.geometry);
      if (object.material) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          for (const resource of materialGPUResources(material)) resources.add(resource);
        }
      }
      if (object.skeleton) resources.add(object.skeleton);
    });
    let failed = false, failure;
    for (const resource of resources) {
      try { this.own(resource); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  }
  /**
   * Adopt all known native resources in returned material libraries, including
   * unnamed candidates before output validation fails. Borrowed inputs remain
   * excluded. Custom class/private resources need the explicit own() helper.
   * @param {*} list - Adapter result or converted Material array.
   * @returns {void}
   */
  retainMaterials(list) {
    let failed = false, failure;
    for (const material of Array.isArray(list) ? Array.from(list) : []) {
      if (!material?.isMaterial) continue;
      for (const resource of materialGPUResources(material)) {
        try { this.own(resource); } catch (error) { if (!failed) { failed = true; failure = error; } }
      }
    }
    if (failed) throw failure;
  }
  /**
   * Register an explicitly transferred disposable resource immediately. Borrowed
   * library resources remain caller-owned. A late registration after rollback
   * releases its fresh resource and rejects instead of reviving the transaction.
   * A repeated transfer after successful publication rejects without releasing
   * an already owned live resource. Target/skeleton attachments transfer together;
   * borrowed attachments cannot be disposed through an otherwise owned parent.
   * A fresh late parent aliasing a published attachment also rejects untouched;
   * its creator remains responsible for that unaccepted wrapper. Released
   * attachments cannot be resurrected through a fresh parent.
   * @param {object} resource - Resource with a synchronous dispose() method.
   * @returns {object} Same resource, convenient for adapter allocation expressions.
   * @throws {OgreMaxError} Invalid resource or closed transaction.
   */
  own(resource) {
    check(resource && typeof resource === 'object' && typeof resource.dispose === 'function', 'Owned resource needs a dispose method', 'E_ADAPTER');
    if (this.borrowed.has(resource)) return resource;
    if (this.disposed || this.completed) {
      const transferred = ownedAttachments(this.allocated);
      check([resource, ...ownedAttachments([resource])].every(member => !this.allocated.has(member)
        && !transferred.has(member) && !this.released.has(member)),
      'Resource transaction closed', 'E_RUNTIME');
    }
    check([resource, ...ownedAttachments([resource])].every(member => !this.released.has(member)),
      'Cannot register an already released resource or attachment', 'E_RUNTIME');
    check(Array.from(ownedAttachments([resource])).every(attachment => !this.borrowed.has(attachment)),
      'Owned target/skeleton cannot dispose a borrowed attachment; borrow its owner instead', 'E_ADAPTER');
    claimResourceOwnership(resource, this);
    if (this.disposed || this.completed) {
      try { this.release(resource); } catch (cause) { this.diagnostics.push({ code: 'E_DISPOSE', cause }); }
      check(false, 'Resource transaction closed', 'E_RUNTIME');
    }
    this.allocated.add(resource); return resource;
  }
  /**
   * Declare caller-owned disposable resources shared by a fresh adapter graph.
   * Declaration must precede transfer/adoption; it cannot revoke ownership after
   * an allocation has entered this transaction. Target/skeleton attachments are
   * protected together with their owning resource. XML cannot declare borrowing.
   * Implicit attachment transfer also counts: declaring a parent or attachment
   * borrowed later cannot remove an earlier owned allocation from final cleanup.
   * @param {object} resource - Shared disposable native or application resource.
   * @returns {object} Same borrowed resource.
   * @throws {OgreMaxError} Invalid, already transferred or closed declaration.
   */
  borrow(resource) {
    check(!this.disposed && !this.completed, 'Resource transaction closed', 'E_RUNTIME');
    check(resource && typeof resource === 'object' && typeof resource.dispose === 'function', 'Borrowed resource needs a dispose method', 'E_ADAPTER');
    const transferred = ownedAttachments(this.allocated);
    check([resource, ...ownedAttachments([resource])].every(member => !this.allocated.has(member)
      && !transferred.has(member) && !this.released.has(member)),
    'Declare borrowing before resource or attachment transfer', 'E_ADAPTER');
    this.borrowed.add(resource);
    for (const attachment of ownedAttachments([resource])) this.borrowed.add(attachment);
    return resource;
  }
  /**
   * Drain every texture request registered while earlier batches were completing.
   * All rejections already have immediate handlers; the first observed barrier
   * failure remains primary. Decoder text/binary work must still be awaited by
   * its adapter. This is not a scheduler for deliberately detached async work.
   * @returns {Promise<void>} Complete current operation texture barrier.
   * @throws {OgreMaxError} E_RUNTIME for disposed operations, including when
   * no image request exists; pending requests settle on cancellation immediately.
   */
  async waitTextures() {
    check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
    let count = 0;
    while (count < this.pending.length) {
      const batch = this.pending.slice(count); count = this.pending.length;
      await Promise.all(batch);
    }
    check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
  }
  /**
   * Seal successful decoder helpers without releasing the returned resources.
   * New requests/transfers cannot silently extend a completed load. Internal
   * scoped RTT material ownership/disposal stays valid through its own ledger.
   * @returns {void}
   * @param {object} [result] - Successful returned graph/data/library to own.
   */
  complete(result) {
    check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
    bindResourceLifecycle(result, this);
    this.files.clear();
    this.convertedXML.clear();
    this.completed = true;
  }
  /**
   * Register trusted runtime teardown before publishing a successful result.
   * Runtime cleanup precedes GPU release on rollback and whole-result unload.
   * XML/userData never supplies these callbacks. Delete before invocation protects
   * throwing and reentrant cleanups from repetition.
   * @param {Function} cleanup - Synchronous controller/hook teardown.
   * @returns {void}
   * @throws {OgreMaxError} Invalid callback or closed transaction.
   */
  onDispose(cleanup) {
    check(!this.disposed && !this.completed && typeof cleanup === 'function', 'Invalid or closed runtime teardown registration', 'E_RUNTIME');
    this.teardowns.add(cleanup);
  }
  /**
   * Attach trusted CPU controller cleanup after publication without reopening
   * resource allocation/ownership. Source-aware mixers may be created lazily
   * by applications on original loaded resources. The same drain releases these
   * controllers before GPU allocations; a closed/unloaded operation rejects.
   * Construction-time adapters continue to use onDispose, not this runtime path.
   * @param {Function} cleanup - Idempotent local controller teardown.
   * @returns {void}
   * @throws {OgreMaxError} E_RUNTIME for invalid cleanup or unloaded operation.
   * @internal
   */
  onRuntimeDispose(cleanup) {
    check(!this.disposed && typeof cleanup === 'function', 'Invalid or unloaded runtime teardown registration', 'E_RUNTIME');
    this.teardowns.add(cleanup);
  }
  /**
   * Release one known transferred resource at most once, even if its callback
   * throws or re-enters rollback. Borrowed resources and owned target attachments
   * remain untouched. Delete/mark before invoking application disposal callbacks.
   * A previously unregistered lazy native resource is claimed before release;
   * foreign resources or borrowed attachments reject without ledger/destructor
   * effects. Current native attachments are checked as one ownership closure.
   * @param {object} resource - Owned candidate.
   * @returns {void}
   * @throws {*} Original disposal failure after ledger removal.
   */
  release(resource) {
    if (this.borrowed.has(resource) || this.released.has(resource)) { this.allocated.delete(resource); return; }
    if (ownedAttachments(this.allocated).has(resource)) { this.allocated.delete(resource); return; }
    check(resource && typeof resource === 'object' && typeof resource.dispose === 'function', 'Released resource needs a dispose method', 'E_ADAPTER');
    check(Array.from(ownedAttachments([resource])).every(attachment => !this.borrowed.has(attachment)),
      'Owned target/skeleton cannot dispose a borrowed attachment; borrow its owner instead', 'E_ADAPTER');
    check(Array.from(ownedAttachments([resource])).every(attachment => !this.released.has(attachment)),
      'Cannot dispose an owner with an already released attachment', 'E_RUNTIME');
    claimResourceOwnership(resource, this);
    for (const attachment of ownedAttachments([resource])) { this.allocated.delete(attachment); this.released.add(attachment); }
    this.allocated.delete(resource); this.released.add(resource); resource.dispose();
  }
  /**
   * Revoke one operation-owned image URL at most once, on settlement or rollback.
   * Delete before invoking the host so throwing/reentrant hosts cannot repeat it.
   * @param {string} url - URL registered by startTexture().
   * @returns {void}
   * @throws {*} Original host revocation failure.
   */
  releaseImageURL(url) { if (this.imageURLs.delete(url)) URL.revokeObjectURL(url); }
  /**
   * Close and drain a failed or explicitly unloaded operation's ownership ledger.
   * Registered runtime teardown precedes GPU disposal and CPU cache release.
   * Every resource is
   * attempted once, including reentrant/throwing disposers; target attachments
   * are released by their target only. A repeated call is harmless. With an
   * existing primary error, cleanup failures become E_DISPOSE diagnostics; with
   * no primary error, the first cleanup failure is rethrown after the drain.
   * In-flight request observations reject before cleanup; late transport results
   * are consumed without resuming fallback/publication. Texture barrier promises
   * are retained rather than clearing pending failures into an apparent success.
   * @param {*} [primary] - Existing operation failure to preserve, including null.
   * @returns {void}
   */
  dispose(primary) {
    if (this.disposed) return;
    this.disposed = true;
    for (const cancel of cancellations.get(this)) cancel();
    cancellations.get(this).clear();
    let failed = false, failure;
    for (const cleanup of Array.from(this.teardowns).reverse()) {
      this.teardowns.delete(cleanup);
      try { cleanup(); } catch (cause) {
        this.diagnostics.push({ code: 'E_DISPOSE', cause });
        if (!failed) { failed = true; failure = cause; }
      }
    }
    const attachments = ownedAttachments(this.allocated);
    for (const attachment of attachments) this.allocated.delete(attachment);
    for (const url of Array.from(this.imageURLs)) {
      try { this.releaseImageURL(url); } catch (cause) {
        this.diagnostics.push({ code: 'E_DISPOSE', cause });
        if (!failed) { failed = true; failure = cause; }
      }
    }
    for (const resource of Array.from(this.allocated)) {
      try { this.release(resource); } catch (cause) {
        this.diagnostics.push({ code: 'E_DISPOSE', cause });
        if (!failed) { failed = true; failure = cause; }
      }
    }
    // Keep the barrier's promise identities observable after cancellation. An
    // empty array would turn a previously pending/failed load into apparent success.
    this.convertedXML.clear();
    this.files.clear(); this.materialScripts.clear();
    this.materials.clear(); this.namedTextures.clear(); this.textureAssignments?.clear(); this.materialBindings?.clear();
    this.locations.listed.clear(); this.locations.files.clear(); this.locations.entries.length = 0; this.locations.mounted.clear();
    if (failed && arguments.length === 0) throw failure;
  }
  /**
   * Resolve an OGRE material name; an empty name requests a default material.
   * @param {string} name - Material name.
   * @returns {THREE.Material}
   * @throws {OgreMaxError} For unknown nonempty names.
   */
  material(name) {
    check(!this.disposed && !this.completed, 'Resource transaction closed', 'E_RUNTIME');
    if (!name) {
      const material = new THREE.MeshPhongMaterial();
      this.own(material);
      return material;
    }
    const material = this.materials.get(name);
    check(material, `Unknown material ${name}`, 'E_FORMAT');
    return this.activateMaterial(material);
  }
  /**
   * Resolve only deferred images reachable from this library. A derived
   * submesh pass can share an unchanged default with the source or another
   * variant. Transfer each pending image to the completion barrier once.
   * @param {THREE.Material} material - Selected library root.
   * @returns {THREE.Material} The same root with image loads scheduled.
   * @throws {OgreMaxError} For synchronous resource resolution failures.
   * @internal
   */
  activateMaterial(material) {
    if (!this.hasAliasDefaults || this.activatedMaterials.has(material)) return material;
    for (const target of materialGPUResources(material)) {
      const entry = this.aliasDefaults.get(target);
      if (!entry) continue;
      this.aliasDefaults.delete(target);
      const start = this.pending.length;
      const image = this.textureResource(entry.reference, entry.base);
      const ready = Promise.all(this.pending.slice(start)).then(() => {
        check(!this.disposed, 'Resource transaction disposed', 'E_RUNTIME');
        publishImage(target, image);
      });
      ready.catch(() => {});
      this.pending.push(ready);
    }
    this.activatedMaterials.add(material);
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

/**
 * Begin a public operation while publishing configuration failures consistently.
 * Constructor preflight performs no resource I/O or native allocations. Failure
 * observers run once even when no transaction could be constructed; their own
 * exceptions produce callback diagnostics without replacing the primary error.
 * @param {THREE.Loader} loader - Public loader whose diagnostics are published.
 * @param {Function} [progress] - Optional byte observer.
 * @param {Function} [onError] - Optional failure observer.
 * @returns {Resources} New isolated operation.
 * @throws {*} Original configuration/preflight failure.
 * @internal
 */
export function beginResources(loader, progress, onError) {
  try { return new Resources(loader, progress); }
  catch (error) {
    loader.diagnostics = [];
    notify(onError, error, loader.diagnostics);
    throw error;
  }
}
