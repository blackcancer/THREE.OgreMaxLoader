import { OgreMaxError, check } from './xml.js';

const accepted = new WeakSet();

/**
 * Enumerate native buffers owned/released by BufferGeometry.dispose in r160.
 * Interleaved attributes share their backing InterleavedBuffer, not only views.
 * @param {THREE.BufferGeometry} geometry - Source or returned closed shell.
 * @returns {Set<object>} Attribute/backing-buffer identities, without GPU reads.
 * @internal
 */
function buffers(geometry) {
  const values = [geometry.index, ...Object.values(geometry.attributes ?? {}),
    ...Object.values(geometry.morphAttributes ?? {}).flat()];
  return new Set(values.filter(Boolean).flatMap(value => value.isInterleavedBufferAttribute ? [value, value.data] : [value]));
}

/**
 * Enumerate recognizable geometry outputs without accepting malformed metadata.
 * Used only for ownership validation and safe rollback of returned allocations.
 * @param {*} output - Trusted application's synchronous or late result.
 * @returns {THREE.BufferGeometry[]} Distinct known geometry identities.
 * @internal
 */
function candidates(output) {
  return Array.isArray(output?.volumes)
    ? [...new Set(output.volumes.map(entry => entry?.geometry).filter(geometry => geometry?.isBufferGeometry))] : [];
}

/**
 * Obtain explicitly adapted closed world-space stencil shells for one light.
 * This is the non-XML GPU-program adaptation boundary: XML scene techniques still
 * use the normal queue, clipping, illumination and framebuffer controllers. A
 * factory may decode its own program/displacement resource or supply equivalent
 * CPU geometry; script/XML text is never evaluated. The request wrapper and policy
 * are frozen, while root/camera/light remain borrowed live native objects.
 *
 * The synchronous factory returns {volumes:[{geometry,object?,instance?}]}.
 * Each geometry must be fresh and independently owned, with closed oriented
 * world-space triangle caps/sides, vec3 finite or vec4 homogeneous positions, a
 * complete draw range and no dependency on skin/morph/model transforms. The mask
 * controller performs numeric/index/camera/closure preflight before frame draws.
 * CPU topology/equivalence of custom GPU programs is the adapter's responsibility;
 * a returned shell is not evidence of matching the original shader's surface.
 * A valid empty array explicitly means no shadow contribution for that light.
 *
 * Known source geometries, their buffers and previously accepted shells cannot be
 * transferred. Duplicate geometry/metadata/async output rejects. Safe recognizable
 * fresh outputs release on rejection; late fulfilled promises release them too.
 * Allocations before a factory throws, unknown outputs and fresh geometries that
 * illegally share borrowed buffers remain its responsibility. No borrowed source
 * resource is disposed. Successful geometries transfer to this per-frame owner;
 * release attempts every shell and preserves first failures, idempotently.
 * @param {THREE.Scene} root - Actual current source graph, not a phase proxy.
 * @param {THREE.Light} light - Selected positional/directional shadow source.
 * @param {THREE.Camera} camera - Current receiving/reflected view.
 * @param {object} policy - extrusion, extrusionSpace, extrusionDistance,
 * finiteExtrusionPolicy and finiteExtrusionCap (undefined without an override),
 * maxTriangles, farDistance, range, layers and lazy casterDistance. Distances are
 * already converted to output units. casterDistance returns zero for an
 * excluded movable and a positive eligibility signal for projective shells
 * and historical finite extrusion. The adapter applies visibility, layers and
 * the requested geometry policy.
 * maxTriangles additionally bounds the total returned shell triangles per light.
 * @param {Function} factory - Explicit application adapter, not XML content.
 * @returns {{volumes:object[],dispose:function():void}} Owned validated identities.
 * @throws {OgreMaxError} E_FACTORY for execution, asynchronous or ownership errors;
 * E_RANGE for returned triangle-budget limits. Numeric closure validates later.
 * @throws {*} First cleanup failure after attempting every owned release.
 * @internal
 */
export function prepareStencilVolumeAdapter(root, light, camera, policy, factory) {
  check(typeof factory === 'function', 'Invalid stencil volume factory', 'E_FACTORY');
  const borrowed = new Set(), borrowedBuffers = new Set();
  root.traverse(object => {
    if (object.geometry?.isBufferGeometry) {
      borrowed.add(object.geometry);
      for (const buffer of buffers(object.geometry)) borrowedBuffers.add(buffer);
    }
    for (const attribute of [object.instanceMatrix, object.instanceColor]) if (attribute) borrowedBuffers.add(attribute);
  });
  const safe = geometry => !borrowed.has(geometry) && !accepted.has(geometry)
    && [...buffers(geometry)].every(buffer => !borrowedBuffers.has(buffer));
  const release = resources => {
    let failed = false, failure;
    for (const resource of resources) {
      try { resource.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
  let output;
  try { output = factory(Object.freeze({ root, light, camera, policy: Object.freeze({ ...policy }) })); }
  catch (cause) { throw new OgreMaxError('E_FACTORY', 'Stencil volume factory failed', { cause }); }
  if (output && typeof output.then === 'function') {
    Promise.resolve(output).then(value => {
      try {
        const late = candidates(value).filter(safe);
        for (const geometry of late) accepted.add(geometry);
        release(late);
      } catch { /* No synchronous owner remains. */ }
    }, () => {}).catch(() => {});
    check(false, 'Stencil volume factory must be synchronous', 'E_FACTORY');
  }
  const returned = candidates(output);
  let volumes;
  try {
    check(output && typeof output === 'object' && !Array.isArray(output)
      && Object.keys(output).every(key => key === 'volumes') && Array.isArray(output.volumes),
    'Stencil volume factory must return a volume collection', 'E_FACTORY');
    let triangles = 0;
    volumes = Array.from(output.volumes, entry => {
      check(entry && typeof entry === 'object' && !Array.isArray(entry)
        && Object.keys(entry).every(key => ['geometry', 'object', 'instance'].includes(key))
        && entry.geometry?.isBufferGeometry && safe(entry.geometry),
      'Stencil volume factory needs fresh independent geometry', 'E_FACTORY');
      check(entry.object === undefined || entry.object?.isObject3D,
        'Invalid stencil volume source identity', 'E_FACTORY');
      check(entry.instance == null || Number.isSafeInteger(entry.instance) && entry.instance >= 0,
        'Invalid stencil volume instance index', 'E_FACTORY');
      const count = entry.geometry.index?.count ?? entry.geometry.getAttribute('position')?.count;
      check(Number.isSafeInteger(count) && count >= 0 && count % 3 === 0,
        'Stencil volume factory needs complete triangle shells', 'E_FACTORY');
      triangles += count / 3;
      check(Number.isSafeInteger(triangles) && triangles <= policy.maxTriangles,
        'Stencil adapter shell triangle budget exceeded', 'E_RANGE');
      return { geometry: entry.geometry, object: entry.object, instance: entry.instance ?? null };
    });
    check(returned.length === volumes.length, 'Stencil volume factory cannot reuse a shell within one light', 'E_FACTORY');
  } catch (error) {
    const rejected = returned.filter(safe);
    for (const geometry of rejected) accepted.add(geometry);
    try { release(rejected); } catch { /* Keep validation as the primary failure. */ }
    throw error;
  }
  for (const geometry of returned) accepted.add(geometry);
  let disposed = false;
  return { volumes, dispose() { if (disposed) return; disposed = true; release(returned); } };
}
