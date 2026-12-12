import * as THREE from 'three';
import { check } from './xml.js';
import { lightSelectionRange, targetLightDirection } from './light-direction.js';
import { ogreWorldPosition } from './camera.js';
import { stencilDepthMaterial } from './stencil-depth.js';
import { withResourceLifecycle } from './resource-lifecycle.js';
import { ogreMaxFiniteExtrusion, stencilSourceScale, validateFiniteExtrusionPolicy } from './stencil-extrusion.js';

const axes = ['x', 'y', 'z'];
const finiteVertex = vertex => axes.every(axis => Number.isFinite(Math.fround(vertex[axis])));

/**
 * Release every owned resource even if an application's dispose listener throws.
 * @param {Iterable<THREE.BufferGeometry|THREE.Material>} resources - Owned set.
 * @returns {void}
 * @throws {*} First disposal exception after attempting all releases.
 * @internal
 */
function disposeAll(resources) {
  let failed = false, failure;
  for (const resource of resources) {
    try { resource.dispose(); } catch (error) { if (!failed) { failed = true; failure = error; } }
  }
  if (failed) throw failure;
}

/**
 * Decode current caster triangles into welded world vertices and oriented edges.
 * Sample native getVertexPosition for skin/morph state and live instance matrices;
 * never edit source attributes, bounds, indices or material flags. Float32-safe
 * world points weld by exact coordinates, including duplicated UV/normal seams.
 * Reversed transforms reverse face winding. Nonmanifold edges and inconsistent
 * shared-edge winding reject rather than generating an unclosed stencil volume.
 * Draw ranges/group visibility select native triangle-list surfaces; unsupported
 * line/point/alpha-cutout extrusion remains a separate renderer contract.
 * @param {THREE.Mesh} object - Current visible shadow caster.
 * @param {THREE.Matrix4} world - Object/instance world transform.
 * @param {{used:number,maximum:number}} budget - Whole operation triangle budget.
 * @returns {{vertices:THREE.Vector3[],faces:object[],edges:Map<string,object[]>}}
 * Owned CPU topology; no GPU resources allocated.
 * @throws {OgreMaxError} Malformed streams, range/group/index/transform limits.
 * @internal
 */
function topology(object, world, budget) {
  const geometry = object.geometry, positions = geometry.getAttribute('position'), index = geometry.index;
  check(positions && positions.itemSize >= 3 && Number.isSafeInteger(positions.count), 'Stencil caster needs a position stream', 'E_UNSUPPORTED');
  check(world.elements.every(Number.isFinite), 'Invalid stencil caster world transform', 'E_RANGE');
  const determinant = world.determinant();
  check(Number.isFinite(determinant), 'Stencil caster determinant overflow', 'E_RANGE');
  const total = index ? index.count : positions.count;
  check(Number.isSafeInteger(total) && total >= 0 && (!index || index.itemSize === 1), 'Invalid stencil caster index stream', 'E_RANGE');
  const { start = 0, count = Infinity } = geometry.drawRange;
  check(Number.isSafeInteger(start) && start >= 0 && (count === Infinity || Number.isSafeInteger(count) && count >= 0), 'Invalid stencil caster draw range', 'E_RANGE');
  const end = count === Infinity ? total : Math.min(total, start + count);
  check(start <= total && start % 3 === 0 && end % 3 === 0, 'Stencil caster requires complete triangles', 'E_UNSUPPORTED');
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  check(materials.every(material => material?.isMaterial), 'Invalid stencil caster material', 'E_FORMAT');
  const groups = Array.isArray(object.material) ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
  for (const group of groups) {
    check(Number.isSafeInteger(group.start) && group.start >= 0 && Number.isSafeInteger(group.count) && group.count >= 0
      && group.start % 3 === 0 && group.count % 3 === 0 && group.start + group.count <= total
      && Number.isSafeInteger(group.materialIndex) && group.materialIndex >= 0 && group.materialIndex < materials.length,
    'Invalid stencil caster material group', 'E_RANGE');
  }
  const vertices = [], faces = [], edges = new Map(), welded = new Map(), sampled = new Map(), selected = new Set();
  const vertexIndex = streamIndex => {
    const source = index ? index.getX(streamIndex) : streamIndex;
    check(Number.isSafeInteger(source) && source >= 0 && source < positions.count, 'Stencil caster index out of range', 'E_RANGE');
    if (sampled.has(source)) return sampled.get(source);
    const point = typeof object.getVertexPosition === 'function' ? object.getVertexPosition(source, new THREE.Vector3())
      : new THREE.Vector3().fromBufferAttribute(positions, source);
    point.applyMatrix4(world);
    check(finiteVertex(point), 'Stencil caster vertex outside finite Float32 range', 'E_RANGE');
    const key = point.toArray().join(',');
    if (!welded.has(key)) { welded.set(key, vertices.length); vertices.push(point); }
    const result = welded.get(key); sampled.set(source, result); return result;
  };
  for (const group of groups) {
    if (!materials[group.materialIndex].visible) continue;
    for (let offset = Math.max(start, group.start); offset < Math.min(end, group.start + group.count); offset += 3) {
      if (selected.has(offset)) continue;
      selected.add(offset);
      check(++budget.used <= budget.maximum, 'Stencil volume triangle budget exceeded', 'E_RANGE');
      const ids = [vertexIndex(offset), vertexIndex(offset + 1), vertexIndex(offset + 2)];
      if (determinant < 0) [ids[1], ids[2]] = [ids[2], ids[1]];
      const [a, b, c] = ids.map(id => vertices[id]);
      const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (normal.lengthSq() === 0) continue;
      const face = { ids, normal, origin: a, lit: false }; faces.push(face);
      for (let edge = 0; edge < 3; edge++) {
        const from = ids[edge], to = ids[(edge + 1) % 3], key = from < to ? `${from}:${to}` : `${to}:${from}`;
        if (!edges.has(key)) edges.set(key, []);
        const adjacent = edges.get(key);
        check(adjacent.length < 2, 'Nonmanifold stencil caster edge', 'E_UNSUPPORTED');
        if (adjacent.length) check(adjacent[0].from === to && adjacent[0].to === from, 'Inconsistent stencil caster winding', 'E_UNSUPPORTED');
        adjacent.push({ from, to, face });
      }
    }
  }
  return { vertices, faces, edges };
}

/**
 * Extrude a closed light-facing triangle region into a shadow volume.
 * Directional/positional rays follow the source light to each world vertex.
 * Finite rays normalize in object space when the inverse/forward linear pair is
 * supplied; explicit world policy and infinite projective rays normalize in world
 * space. Silhouette
 * sides connect original/extruded copies; lit source triangles form the light
 * cap and their reversed extrusions form the dark cap. This direct cap method
 * handles disconnected silhouette components without a single global fan.
 * @param {object} source - Owned topology.
 * @param {THREE.Vector3} light - Direction or positional origin.
 * @param {boolean} directional - True for a directional light.
 * @param {number} distance - Finite distance in converted object units with local
 * normalization, or output units with the explicit world policy.
 * @param {boolean} infinite - Encode original points with W=1 and normalized
 * directional/light-to-vertex endpoints with W=0 rather than a finite offset.
 * @param {THREE.Matrix3|null} local - Inverse world linear transform for native
 * object-space normalization; null explicitly retains uniform world distances.
 * @param {THREE.Matrix3|null} world - Forward world linear transform.
 * @returns {object} CPU position/index streams and side/light/dark group lengths.
 * @throws {OgreMaxError} Coincident light/vertex or extrusion overflow.
 * @internal
 */
function extrude(source, light, directional, distance, infinite, local, world) {
  const { vertices, faces, edges } = source, count = vertices.length;
  const positions = [], sides = [], lightCap = [], darkCap = [];
  for (const vertex of vertices) {
    positions.push(vertex.x, vertex.y, vertex.z);
    if (infinite) positions.push(1);
  }
  for (const vertex of vertices) {
    const direction = directional ? light.clone() : vertex.clone().sub(light);
    const length = Math.hypot(direction.x, direction.y, direction.z);
    check(Number.isFinite(length) && length > 0, 'Stencil extrusion vertex coincides with positional light', 'E_RANGE');
    direction.set(direction.x / length, direction.y / length, direction.z / length);
    if (!infinite && local) {
      direction.applyMatrix3(local);
      const localLength = Math.hypot(direction.x, direction.y, direction.z);
      check(Number.isFinite(localLength) && localLength > 0, 'Invalid object-space stencil extrusion ray', 'E_RANGE');
      direction.divideScalar(localLength).applyMatrix3(world);
    }
    const point = infinite ? direction : vertex.clone().addScaledVector(direction, distance);
    check(finiteVertex(point), 'Stencil extrusion outside finite Float32 range', 'E_RANGE');
    positions.push(point.x, point.y, point.z);
    if (infinite) positions.push(0);
  }
  for (const face of faces) {
    const toward = directional ? light.clone().negate() : light.clone().sub(face.origin);
    face.lit = face.normal.dot(toward) > 0;
    if (!face.lit) continue;
    lightCap.push(...face.ids);
    darkCap.push(face.ids[2] + count, face.ids[1] + count, face.ids[0] + count);
  }
  for (const adjacent of edges.values()) {
    const lit = adjacent.filter(edge => edge.face.lit);
    if (lit.length !== 1) continue;
    const { from: a, to: b } = lit[0];
    sides.push(b, a, a + count, b, a + count, b + count);
  }
  return { positions, indices: [...sides, ...lightCap, ...darkCap], lengths: [sides.length, lightCap.length, darkCap.length] };
}

/**
 * Prepare finite or homogeneous-infinite stencil volumes for one scene/light.
 * This is the geometry/draw-plan foundation, not a complete XML stencil renderer.
 * All topology/extrusion validation finishes before geometry allocation. Failed
 * allocations release earlier owned volumes. Casters are visible Mesh surfaces,
 * with live morph/skin/instance sampling; generated material/shadow passes are
 * excluded to avoid duplicated silhouettes. Source geometry is never disposed.
 * Options use output units; default finite extrusion is 10000 divided by the
 * imported scene unit conversion. Infinite extrusion retains finite source
 * light caps and homogeneous W=0 directional/positional endpoints; its four-
 * component position stream requires the raw depth-closure counting material,
 * not a standard MeshBasicMaterial. It has no meaningful finite cached bounds.
 * Finite extrusion defaults to source object-space normalization: output-unit
 * distance converts by the minimum inverse-linear column length, the local ray
 * normalizes, then the forward linear transform carries the endpoint back to
 * world space. Nonuniform scaling therefore does not impose a uniform world
 * extension. Explicit extrusionSpace='world' uses a uniform world distance.
 * finiteExtrusionPolicy='ogremax-hardware' or 'ogremax-software' selects OGRE
 * 1.7/1.8 signed positional distances using the light's attenuation range.
 * OgreMax XML selects the hardware policy. Direct callers and DotScene
 * default to 'bounds' and can supply per-caster distances through callbacks.
 * Singular object-space transforms contribute no closed volume. Infinite rays
 * remain the same projective directions for nonsingular transforms.
 * Near-plane algorithm selection and final illumination are renderer operations.
 * Holds the original imported graph's runtime ownership scope while callbacks
 * and vertex sampling run. Operation unload is forbidden inside that scope;
 * disposed imported graphs reject. Returned geometry is an independently owned
 * snapshot, not drained by source unload; release it with the returned dispose.
 * @param {THREE.Object3D} root - Imported graph, whose world caches may refresh.
 * @param {THREE.Light} light - Directional, point or spot shadow light.
 * @param {object} [options={}] - extrusion ('finite' default or 'infinite'),
 * extrusionSpace ('object' default or explicit 'world'), finiteExtrusionPolicy,
 * extrusionDistance (directional default 10000 source units and optional finite
 * positional cap under the historical policies),
 * maxTriangles (default 1000000),
 * optional synchronous casterDistance(object,light) supplying a finite nonnegative
 * per-caster distance capped by extrusionDistance in bounds mode. Historical
 * policies use callback positivity for eligibility and compute each instance's
 * source distance independently. Zero skips topology sampling.
 * @returns {{volumes:object[],dispose:function():void}} Owned world-space volumes
 * with object/instance references and side/light-cap/dark-cap geometry groups.
 * @throws {OgreMaxError} E_FORMAT/E_RANGE/E_UNSUPPORTED for invalid settings,
 * unsupported topology, malformed data or an exceeded explicit operation budget.
 * @throws {OgreMaxError} E_RUNTIME for a disposed imported graph, or attempted
 * operation unload from a synchronous sampling/distance callback.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreShadowCaster.cpp
 */
export function prepareOgreStencilShadowVolumes(root, light, options = {}) {
  check(root?.isObject3D && (light?.isDirectionalLight || light?.isPointLight || light?.isSpotLight), 'Stencil volumes require a graph and directional/positional light');
  return withResourceLifecycle(root, () => prepareStencilVolumes(root, light, options));
}

/**
 * Decode and allocate an independent shadow snapshot inside the source-resource
 * runtime lease. Public preparation rejects disposed owned graphs and prevents
 * unload from caster-distance/getVertexPosition callbacks until all sampling and
 * allocation finishes. Internal traversal facades expose real descendants for
 * ownership, while their visible/layer selection remains authoritative. Returned
 * volume geometry remains caller-owned and independently disposable; the source
 * operation does not adopt these standalone snapshots or dispose their geometry.
 * @param {THREE.Object3D} root - Guarded original graph or internal caster facade.
 * @param {THREE.Light} light - Validated directional/point/spot source.
 * @param {object} options - Public volume options, validated before allocations.
 * @returns {{volumes:object[],dispose:Function}} Independently owned snapshots.
 * @throws {*} Original validation/sampling/allocation error after owned cleanup.
 * @internal
 */
function prepareStencilVolumes(root, light, options) {
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['extrusionDistance', 'maxTriangles', 'casterDistance', 'extrusion', 'extrusionSpace', 'finiteExtrusionPolicy'].includes(key)), 'Invalid stencil volume options');
  const infinite = (options.extrusion ?? 'finite') === 'infinite';
  check(['finite', 'infinite'].includes(options.extrusion ?? 'finite'), 'Invalid stencil extrusion mode');
  const objectSpace = (options.extrusionSpace ?? 'object') === 'object';
  const policy = options.finiteExtrusionPolicy ?? 'bounds';
  validateFiniteExtrusionPolicy(policy);
  check(['object', 'world'].includes(options.extrusionSpace ?? 'object'), 'Invalid stencil extrusion space');
  check(options.casterDistance === undefined || typeof options.casterDistance === 'function', 'Invalid stencil caster distance callback');
  const units = root.userData.ogreUnitConversion ?? 1;
  check(Number.isFinite(units) && units > 0, 'Invalid stencil unit conversion', 'E_RANGE');
  const distance = options.extrusionDistance ?? 10000 / units, maximum = options.maxTriangles ?? 1000000;
  check(Number.isFinite(distance) && distance > 0 && (infinite || Number.isFinite(Math.fround(distance)) && Math.fround(distance) > 0),
    'Invalid stencil extrusion distance', 'E_RANGE');
  check(Number.isSafeInteger(maximum) && maximum >= 0, 'Invalid stencil triangle budget', 'E_RANGE');
  root.updateWorldMatrix(true, true); light.updateWorldMatrix(true, false);
  const directional = Boolean(light.isDirectionalLight);
  const legacy = !infinite && policy !== 'bounds';
  const range = legacy && !directional ? lightSelectionRange(light, units) : Infinity;
  const vector = directional ? targetLightDirection(light) : ogreWorldPosition(light);
  if (directional) {
    const length = Math.hypot(vector.x, vector.y, vector.z);
    vector.set(vector.x / length, vector.y / length, vector.z / length);
  }
  check(finiteVertex(vector), 'Invalid stencil light position/direction', 'E_RANGE');
  const budget = { used: 0, maximum }, pending = [], matrix = new THREE.Matrix4();
  root.traverseVisible(object => {
    if (!object.castShadow || object.userData.ogrePass || object.userData.ogreShadowReceiverOverlay || !object.geometry) return;
    const requested = options.casterDistance ? options.casterDistance(object, light) : distance;
    if (requested && typeof requested.then === 'function') {
      Promise.resolve(requested).catch(() => {});
      check(false, 'Stencil caster distance callback must be synchronous');
    }
    check(Number.isFinite(requested) && requested >= 0, 'Invalid per-caster stencil extrusion distance', 'E_RANGE');
    const casterDistance = Math.min(distance, requested);
    if (casterDistance === 0) return;
    check(object.isMesh && !object.isPoints && !object.isLine && !object.isBatchedMesh, 'Stencil caster requires a native triangle Mesh', 'E_UNSUPPORTED');
    const instances = object.isInstancedMesh ? object.count : 1;
    check(Number.isSafeInteger(instances) && instances >= 0 && (!object.isInstancedMesh || instances <= object.instanceMatrix.count), 'Invalid stencil instance count', 'E_RANGE');
    const scale = legacy ? stencilSourceScale(object) : 1;
    for (let instance = 0; instance < instances; instance++) {
      const world = object.matrixWorld.clone();
      if (object.isInstancedMesh) { object.getMatrixAt(instance, matrix); world.multiply(matrix); }
      let inverse = null, local = null, linear = null, localDistance = casterDistance;
      if (objectSpace) {
        const determinant = world.determinant();
        check(Number.isFinite(determinant), 'Stencil caster transform determinant overflow', 'E_RANGE');
        // A collapsed source transform cannot carry a closed 3-D object-space
        // volume. Do not invent a world-space shadow from its surviving faces.
        if (determinant === 0) continue;
        if (!infinite) {
          inverse = world.clone().invert();
          local = new THREE.Matrix3().setFromMatrix4(inverse);
          linear = new THREE.Matrix3().setFromMatrix4(world);
          if (!legacy) {
            const e = local.elements;
            localDistance *= Math.min(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[3], e[4], e[5]), Math.hypot(e[6], e[7], e[8]));
            check(Number.isFinite(localDistance) && localDistance > 0, 'Object-space stencil distance overflow/underflow', 'E_RANGE');
          }
        }
      }
      if (legacy) {
        localDistance = range === Infinity ? casterDistance / (objectSpace ? scale : 1)
          : ogreMaxFiniteExtrusion({ policy, range, scale, cap: options.extrusionDistance ?? Infinity,
            light: vector, world, inverse, objectSpace });
        check(Number.isFinite(Math.fround(localDistance)), 'Finite OgreMax stencil extrusion outside Float32 range', 'E_RANGE');
        if (Math.fround(localDistance) === 0) continue;
      }
      const source = topology(object, world, budget);
      if (!source.faces.length) continue;
      const data = extrude(source, vector, directional, localDistance, infinite, local, linear);
      if (data.indices.length) pending.push({ object, instance: object.isInstancedMesh ? instance : null, data });
    }
  });
  const volumes = [];
  let disposed = false;
  const dispose = () => {
    if (disposed) return; disposed = true;
    disposeAll(volumes.map(entry => entry.geometry));
  };
  try {
    for (const { object, instance, data } of pending) {
      const geometry = new THREE.BufferGeometry();
      volumes.push({ object, instance, geometry });
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, infinite ? 4 : 3)); geometry.setIndex(data.indices);
      geometry.userData.ogreStencilExtrusion = infinite ? 'infinite' : 'finite';
      let offset = 0;
      for (const [index, length] of data.lengths.entries()) { geometry.addGroup(offset, length, index); offset += length; }
      if (!infinite) { geometry.computeBoundingBox(); geometry.computeBoundingSphere(); }
    }
    return { volumes, dispose };
  } catch (error) {
    // Allocation errors remain primary even if a dispose listener also fails.
    try { dispose(); } catch { /* Every owned geometry was still attempted. */ }
    throw error;
  }
}

/**
 * Build the source two-pass stencil counting materials for prepared volumes.
 * z-pass increments front passing faces then decrements back passing faces;
 * z-fail increments back depth failures then decrements front failures. Colour
 * and depth writes stay disabled, strict depth comparison is Less, stencil always
 * passes and wrap operations prevent saturation. The renderer must provide a
 * stencil attachment, choose/cap the algorithm correctly and composite lighting.
 * Allocation failure releases previously created passes and preserves the
 * original exception even if an application's disposal listener also throws.
 * Explicit disposal attempts both passes before propagating its first failure.
 * Optional depthClamp builds raw vec4-position materials with per-fragment far
 * closure. Ordinary vec3 streams receive W=1 from native vertex attribute defaults;
 * homogeneous vec4 streams preserve explicit W=0. Far closure requires WebGL2 or
 * EXT_frag_depth verified by the renderer; it never edits the view projection.
 * This helper does not clear an application's framebuffer or enable XML support.
 * @param {'zpass'|'zfail'} [algorithm='zfail'] - Explicit counting algorithm.
 * @param {object} [options={}] - depthClamp (default false), webgl2 (default false),
 * logarithmicDepthBuffer (default false), perspective (default true), logDepthFC
 * (default 0; positive finite coefficient required for perspective log depth).
 * @returns {{materials:THREE.Material[],dispose:function():void}} Owned counting passes.
 * @throws {OgreMaxError} E_FORMAT for an unknown algorithm.
 */
export function createOgreStencilCountingMaterials(algorithm = 'zfail', options = {}) {
  check(['zpass', 'zfail'].includes(algorithm), 'Invalid stencil counting algorithm');
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['depthClamp', 'webgl2', 'logarithmicDepthBuffer', 'perspective', 'logDepthFC'].includes(key)),
  'Invalid stencil counting material options');
  const settings = { depthClamp: options.depthClamp ?? false, webgl2: options.webgl2 ?? false,
    logarithmicDepthBuffer: options.logarithmicDepthBuffer ?? false, perspective: options.perspective ?? true,
    logDepthFC: options.logDepthFC ?? 0 };
  check(['depthClamp', 'webgl2', 'logarithmicDepthBuffer', 'perspective'].every(key => typeof settings[key] === 'boolean'),
    'Invalid stencil counting material flags');
  check(Number.isFinite(settings.logDepthFC) && Number.isFinite(Math.fround(settings.logDepthFC)) && settings.logDepthFC >= 0
    && (!settings.depthClamp || !settings.logarithmicDepthBuffer || !settings.perspective || settings.logDepthFC > 0),
  'Invalid stencil logarithmic depth coefficient', 'E_RANGE');
  return createStencilCountingPasses(algorithm, parameters => settings.depthClamp
    ? stencilDepthMaterial(parameters, settings) : new THREE.MeshBasicMaterial(parameters));
}

/**
 * Allocate the shared two-sided count states for the selected vertex/depth
 * implementation. Release earlier material allocations if the next one fails.
 * @param {'zpass'|'zfail'} algorithm - Prevalidated stencil count policy.
 * @param {function(object):THREE.Material} material - Native pass constructor.
 * @returns {{materials:THREE.Material[],dispose:function():void}} Owned passes.
 * @throws {*} Allocation or disposal failures.
 * @internal
 */
export function createStencilCountingPasses(algorithm, material) {
  const increment = algorithm === 'zfail' ? THREE.BackSide : THREE.FrontSide;
  const materials = [];
  try {
    const sides = [increment, increment === THREE.BackSide ? THREE.FrontSide : THREE.BackSide];
    for (const [index, side] of sides.entries()) {
      const parameters = {
      side, colorWrite: false, depthWrite: false, depthTest: true, depthFunc: THREE.LessDepth,
      stencilWrite: true, stencilWriteMask: 0xff, stencilFunc: THREE.AlwaysStencilFunc, stencilRef: 0,
      stencilFuncMask: 0xff, stencilFail: THREE.KeepStencilOp,
      stencilZFail: algorithm === 'zfail' ? index === 0 ? THREE.IncrementWrapStencilOp : THREE.DecrementWrapStencilOp : THREE.KeepStencilOp,
      stencilZPass: algorithm === 'zpass' ? index === 0 ? THREE.IncrementWrapStencilOp : THREE.DecrementWrapStencilOp : THREE.KeepStencilOp };
      materials.push(material(parameters));
    }
  } catch (error) {
    try { disposeAll(materials); } catch { /* Preserve the allocation exception. */ }
    throw error;
  }
  let disposed = false;
  return { materials, dispose() { if (disposed) return; disposed = true; disposeAll(materials); } };
}
