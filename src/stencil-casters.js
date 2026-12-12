import { batchOwner } from './batch-bounds.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { hasOgreFarZero, ogreCameraWorldPosition, ogreWorldPosition } from './camera.js';
import { targetLightDirection } from './light-direction.js';
import { intersectsShadowPlanes } from './shadow-bounds.js';
import { queryOgreShadowCasters } from './scene-queries.js';
import { isOgreReflectionCamera, stencilWedgeEye } from './reflection-matrix.js';

const cornerSigns = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
// Source corner order with r160 inward planes: right, left, bottom, top, far, near.
const faces = [[7, 3, 0, 4], [5, 1, 2, 6], [6, 2, 3, 7],
  [4, 0, 1, 5], [7, 6, 5, 4], [3, 2, 1, 0]];

/**
 * Unproject finite view corners and preserve the native source far-zero proxy.
 * For source far-zero views, reconstruct far corners at view distance 100000,
 * independently of the native far-clip depth coefficients. Infinite views omit
 * far clipping from external light wedges. The independently prepared view, not
 * a reflected eye/orientation carrier, defines geometric projection corners.
 * @param {THREE.Camera} camera - Current WebGL view with validated matrices.
 * @returns {object} Owned world corners, secondary far-zero corners,
 * inward planes and reflection winding.
 * @throws {OgreMaxError} E_RANGE for invalid/overflowing corner projection.
 * @internal
 */
function viewVolume(camera) {
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const world = camera.matrixWorldInverse.clone().invert();
  const inverseProjection = camera.projectionMatrix.clone().invert();
  const corners = [];
  const infinite = hasOgreFarZero(camera);
  for (const z of [-1, 1]) for (const [x, y] of cornerSigns) {
    const point = new THREE.Vector4(x, y, infinite ? -1 : z, 1).applyMatrix4(inverseProjection);
    check(point.w !== 0, 'Invalid stencil view corner at infinity', 'E_RANGE');
    const vertex = new THREE.Vector3(point.x / point.w, point.y / point.w, point.z / point.w);
    if (infinite && z === 1) {
      if (camera.isPerspectiveCamera) {
        check(vertex.z < 0, 'Invalid infinite perspective stencil near corner', 'E_RANGE');
        vertex.multiplyScalar(-100000 / vertex.z);
      }
      vertex.z = -100000;
    }
    vertex.applyMatrix4(world);
    check(vertex.toArray().every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value))),
      'Stencil source frustum corner overflow', 'E_RANGE');
    corners.push(vertex);
  }
  const planes = new THREE.Frustum().setFromProjectionMatrix(projection).planes;
  const realEye = infinite ? stencilWedgeEye(camera, world) : null;
  const wedges = infinite ? corners.slice(0, 4).map(vertex => vertex.clone().multiplyScalar(2).sub(realEye)) : corners.slice(4);
  return { corners, planes, infinite, wedges, reflected: isOgreReflectionCamera(camera) || world.determinant() < 0 };
}

/**
 * Build external light wedges for each view face facing away from the light.
 * Side planes run through the ordered face edges and the positional light or
 * directional ray. The source reverses edge winding in reflected views. The
 * source far-zero recipe processes three edges, including for the near face.
 * The nearby side corners use twice the near corner minus the real camera eye.
 * @param {object} view - Owned viewVolume result.
 * @param {THREE.Vector3} toward - Light position or incoming directional vector.
 * @param {boolean} directional - Homogeneous light W=0 rather than W=1.
 * @returns {THREE.Plane[][]} Independent inward-plane wedge collections.
 * @throws {OgreMaxError} E_RANGE for numeric plane overflow.
 * @internal
 */
function lightWedges(view, toward, directional) {
  const wedges = [];
  for (const [index, indices] of faces.entries()) {
    if (view.infinite && index === 4) continue;
    const facePlane = view.planes[index];
    if (facePlane.normal.dot(toward) + (directional ? 0 : facePlane.constant) >= -1e-6) continue;
    const corners = indices.map(corner => corner < 4 ? view.corners[corner] : view.wedges[corner - 4]);
    const planes = [facePlane.clone().negate()];
    for (let edge = 0; edge < (view.infinite ? 3 : 4); edge++) {
      const origin = corners[edge], end = corners[(edge + 1) % 4];
      const ray = directional ? toward : toward.clone().sub(origin);
      const normal = end.clone().sub(origin).multiplyScalar(view.reflected ? -1 : 1).cross(ray).normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
      check([...plane.normal.toArray(), plane.constant].every(value => Number.isFinite(Math.fround(value))),
        'Stencil light wedge overflow', 'E_RANGE');
      planes.push(plane);
    }
    if (!directional) planes.push(new THREE.Plane().setFromNormalAndCoplanarPoint(facePlane.normal, toward));
    wedges.push(planes);
  }
  return wedges;
}

/**
 * Compile source-aware caster eligibility and finite extrusion distance per light.
 * Shared query bounds aggregate XML entity submeshes/full-detail LOD, attachment
 * boxes and source spheres. Positional queries use the registered manager's
 * sphere or AABB predicate. Directional queries use the view/extrusion AABB.
 * In-frustum casters pass directly. External wedges admit off-view casters
 * for a directional light or an off-view positional origin. Source far filtering compares
 * squared eye distance minus squared radius against squared far distance.
 *
 * The bounds policy uses the world AABB distance and max/min column-scale
 * inflation before the configured cap. Under the historical policies, a
 * positive return value selects the caster for per-instance distance fixing
 * during geometry preparation. Immutable query
 * records are frame snapshots. Skeleton bounding overrides and exact native
 * batch-region ownership require separate source handling.
 * @param {THREE.Scene} root - Source scene and logical scene manager.
 * @param {object} snapshot - getOgreShadowCasterBounds result.
 * @param {THREE.Light} light - Directional/point/spot shadow source.
 * @param {THREE.Camera} camera - Current receiving/reflected view.
 * @param {object} options - range, farDistance, extrusionDistance in output
 * units plus extrusion and finiteExtrusionPolicy.
 * @returns {function(THREE.Object3D):number} Caster distance. Zero skips the
 * source. Projective volumes use the positive extrusion cap as an eligibility
 * signal and store homogeneous directions.
 * @throws {OgreMaxError} E_RANGE for overflow in source projection/range/scale.
 * @internal
 */
export function stencilCasterDistance(root, snapshot, light, camera, options) {
  const { range, farDistance, extrusionDistance, extrusion = 'finite', finiteExtrusionPolicy = 'bounds' } = options;
  const view = viewVolume(camera), directional = Boolean(light.isDirectionalLight);
  const position = directional ? null : ogreWorldPosition(light);
  // OGRE retains the raw source direction magnitude for its query extrusion;
  // actual vertex extrusion normalizes independently in volume preparation.
  const toward = directional ? targetLightDirection(light).negate() : position;
  const eye = ogreCameraWorldPosition(camera);
  const viewPlanes = view.infinite ? view.planes.filter((_, index) => index !== 4) : view.planes;
  const wedges = directional || viewPlanes.some(plane => plane.distanceToPoint(position) < 0)
    ? lightWedges(view, toward, directional) : [];
  let query;
  if (directional) {
    const box = new THREE.Box3().setFromPoints(view.corners);
    for (const vertex of view.corners) box.expandByPoint(vertex.clone().addScaledVector(toward, extrusionDistance));
    query = { type: 'box', box };
  } else query = { type: 'sphere', sphere: new THREE.Sphere(position, range) };
  const values = new Map(snapshot.bounds.map(record => [record.object, 0]));
  for (const record of queryOgreShadowCasters(root, snapshot, query)) {
    let distance = extrusionDistance;
    const sphere = record.sphere, box = record.box;
    const withinFar = farDistance === 0 || sphere.center.distanceToSquared(eye) - sphere.radius * sphere.radius <= farDistance * farDistance;
    if (!withinFar || (!intersectsShadowPlanes(box, viewPlanes)
        && !wedges.some(planes => intersectsShadowPlanes(box, planes)))) continue;
    if (extrusion === 'finite' && finiteExtrusionPolicy === 'bounds' && !directional && range !== Infinity) {
      const e = record.object.matrixWorld.elements;
      const scales = [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
      const minimum = Math.min(...scales), maximum = Math.max(...scales);
      distance = Math.max(0, range - box.distanceToPoint(position)) * (minimum > 0 ? maximum / minimum : 1);
      check(Number.isFinite(distance), 'Stencil source extrusion range overflow', 'E_RANGE');
      distance = Math.min(extrusionDistance, distance);
    }
    values.set(record.object, distance);
  }
  return object => {
    for (let owner = object; owner; owner = owner.parent) {
      const key = batchOwner(owner) ?? owner;
      if (values.has(key)) return values.get(key);
    }
    return 0;
  };
}
