import { setViewOrder } from './view-order.js';
import { check } from './xml.js';
import { syncMaterialPasses } from './material-passes.js';
import { ogreCameraWorldDirection, ogreCameraWorldPosition } from './camera.js';

const f = Math.fround;

/**
 * Evaluate one OGRE Real dot product in source component order. Round the
 * operands as well as products and partial sums, including the camera direction
 * supplied by a native Three.js view.
 * @param {number} x - First component of the left operand.
 * @param {number} y - Second component of the left operand.
 * @param {number} z - Third component of the left operand.
 * @param {number} a - First component of the right operand.
 * @param {number} b - Second component of the right operand.
 * @param {number} c - Third component of the right operand.
 * @returns {number} Float32 dot product.
 * @internal
 */
export function sortDot(x, y, z, a, b, c) {
  return f(f(f(f(x) * f(a)) + f(f(y) * f(b))) + f(f(z) * f(c)));
}

/**
 * Transform one point by the current affine draw matrix and rank it in the
 * active camera frame. Bone deformation does not move SubMesh extrema. OGRE
 * uses the parent entity transform for the whole list. The Three.js drawable
 * supplies that transform, including live attachment and application motion.
 * @param {number[]} point - Mesh-local extremity or local origin.
 * @param {number[]} m - Column-major world matrix elements.
 * @param {THREE.Vector3} eye - Derived world-space camera position.
 * @param {THREE.Vector3|undefined} axis - Derived forward vector for depth mode.
 * @returns {number} Squared Euclidean or projected distance, in Float32.
 * @throws {OgreMaxError} E_RUNTIME for invalid or overflowing sort inputs.
 * @internal
 */
function squaredDepth(point, m, eye, axis) {
  check(Array.isArray(point) && point.length === 3 && point.every(Number.isFinite),
    'Invalid transparent extremity', 'E_RUNTIME');
  const [a, b, c] = point;
  const x = f(f(sortDot(m[0], m[4], m[8], a, b, c) + f(m[12])) - f(eye.x));
  const y = f(f(sortDot(m[1], m[5], m[9], a, b, c) + f(m[13])) - f(eye.y));
  const z = f(f(sortDot(m[2], m[6], m[10], a, b, c) + f(m[14])) - f(eye.z));
  const depth = axis ? f(sortDot(x, y, z, axis.x, axis.y, axis.z) ** 2) : sortDot(x, y, z, x, y, z);
  check(Number.isFinite(depth), 'Transparent depth overflows Float32', 'E_RUNTIME');
  return depth;
}

/**
 * Refresh transparent-object ordering before Three.js builds its render list.
 * OGRE's SubEntity::getSquaredViewDepth uses the nearest transformed XML
 * extremity point; absent extremes, it uses the owner node position. The
 * camera's source default is squared Euclidean distance. Applications may set
 * `camera.userData.ogreSortMode = 'depth'` for OGRE's squared view-axis mode.
 * Queue/priority integers remain authoritative; fractional values order
 * transparent objects only within the same queue/priority. Billboard sets sort
 * from their owning node as one contiguous stream, retaining internal quad order
 * within each pass; additional transparent passes share their primary's depth
 * and queue instead of acquiring independent extremity/order keys. Equal
 * Float32 keys retain traversal order across source renderables. This does not
 * merge native draw calls or change Three.js opaque/transparent classification.
 * Imported Scenes call this before
 * each render; call it explicitly for a model nested in an application Scene.
 * @param {THREE.Object3D} root - Imported graph or its enclosing Scene.
 * @param {THREE.Camera} camera - Camera of the imminent render pass.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for an invalid root, camera or sort mode.
 */
export function updateOgreTransparency(root, camera) {
  check(root?.isObject3D && camera?.isCamera, 'Transparent-sort update requires an Object3D and Camera', 'E_RUNTIME');
  const mode = camera.userData.ogreSortMode || 'distance';
  check(mode === 'distance' || mode === 'depth', 'Unknown OGRE camera sort mode', 'E_RUNTIME');
  root.updateWorldMatrix(true, true);
  camera.updateWorldMatrix(true, false);
  const eye = ogreCameraWorldPosition(camera);
  const direction = mode === 'depth' ? ogreCameraWorldDirection(camera) : undefined;
  const buckets = new Map();
  let index = 0;
  /**
   * Resolve primary/additional shells in native pass order, including opaque slots.
   * @param {THREE.Object3D} owner - Primary drawable.
   * @returns {THREE.Object3D[]} Current complete pass stream.
   */
  const draws = owner => [owner, ...owner.children.filter(child => child.userData.ogrePass)];
  /**
   * Read native transparent partition membership, including grouped material slots.
   * @param {THREE.Object3D} draw - Primary or additional drawable.
   * @returns {boolean} Whether at least one material is transparent.
   */
  const transparent = draw => (Array.isArray(draw.material) ? draw.material : [draw.material]).some(material => material?.transparent);
  /**
   * Plan a source renderable's complete transparent stream before publication.
   * @param {THREE.Object3D} object - Source depth-frame owner.
   * @param {THREE.Object3D[]} stream - Ordered transparent native draws.
   * @param {number[][]} points - Local source extrema or owner origin.
   * @param {number} [priority] - Integer source queue/priority, before pass offsets.
   * @returns {void}
   * @throws {OgreMaxError} E_RUNTIME for non-finite depth or queue values.
   */
  const add = (object, stream, points, priority = Math.floor(object.renderOrder)) => {
    if (!stream.length) return;
    let depth = Infinity;
    for (const coordinates of points) {
      depth = Math.min(depth, squaredDepth(coordinates, object.matrixWorld.elements, eye, direction));
    }
    check(Number.isFinite(depth) && Number.isFinite(priority), 'Invalid transparent depth/queue', 'E_RUNTIME');
    if (!buckets.has(priority)) buckets.set(priority, []);
    buckets.get(priority).push({ stream, depth, index: index++ });
  };
  root.traverse(object => {
    if (object.isGroup && object.userData.ogreBillboardQueryDimensions) {
      const members = object.children.filter(child => child.userData.ogreBillboardPivotRadius !== undefined && !child.userData.ogrePass);
      // Internal sorting has already published quad order. A set submits every
      // billboard of pass zero before every billboard of pass one, etc.
      members.sort((a, b) => a.renderOrder - b.renderOrder);
      const queues = new Map();
      for (const member of members) {
        const priority = Math.floor(member.renderOrder);
        if (!queues.has(priority)) queues.set(priority, []);
        queues.get(priority).push(draws(member));
      }
      for (const [priority, layers] of queues) {
        const stream = [], count = layers.reduce((max, layer) => Math.max(max, layer.length), 0);
        for (let layer = 0; layer < count; layer++) for (const entries of layers) if (entries[layer] && transparent(entries[layer])) stream.push(entries[layer]);
        add(object, stream, [[0, 0, 0]], priority);
      }
      return;
    }
    if (!object.isMesh && !object.isLine && !object.isPoints && !object.isSprite) return;
    if (object.userData.ogrePass) return;
    if (object.userData.ogreBillboardPivotRadius !== undefined) return;
    const points = object.userData.extremes?.length ? object.userData.extremes : [[0, 0, 0]];
    add(object, draws(object).filter(transparent), points);
  });
  // Pass synchronization writes synthetic orders. Validate every depth first.
  syncMaterialPasses(root);
  for (const [priority, entries] of buckets) {
    entries.sort((a, b) => b.depth - a.depth || a.index - b.index);
    const count = entries.reduce((sum, entry) => sum + entry.stream.length, 0);
    let draw = 0;
    for (const entry of entries) for (const object of entry.stream) setViewOrder(object, priority + (++draw) / (count + 1));
  }
}
