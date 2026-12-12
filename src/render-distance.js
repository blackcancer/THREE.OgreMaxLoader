import { billboardLocalBounds } from './billboard-bounds.js';
import { ogreWorldScale } from './camera.js';
import { withMorphView } from './morph-view.js';
import * as THREE from 'three';
import { baseBounds } from './scene-queries.js';
import { lodBoundary, lodView, viewDepth } from './lod-metric.js';
import { check } from './xml.js';

const originalVisibility = new WeakMap();

/**
 * Expose unfiltered source visibility for an independent nested view/RTT scope.
 * Remove only this graph's outer distance records while work runs, so explicit
 * RTT visibility rules and a different camera can establish their own base.
 * Restore parent visibility and records after all nested filtering has unwound.
 * Every tracked restoration is attempted; native setter errors remain possible.
 * Arbitrary hierarchy mutations/late async effects are not rolled back.
 * @param {THREE.Object3D} root - Borrowed graph with possible outer distance scope.
 * @param {Function} work - Trusted synchronous source-view operation.
 * @returns {*} Borrowed operation result.
 * @throws {*} First operation/restoration failure after all tracked restores.
 * @internal
 */
export function withRenderDistanceSource(root, work) {
  const records = [];
  root.traverse(object => {
    if (originalVisibility.has(object)) records.push({ object, visible: object.visible, source: originalVisibility.get(object) });
  });
  let failed = false, failure, value;
  try {
    for (const record of records) { originalVisibility.delete(record.object); record.object.visible = record.source; }
    value = work();
  } catch (error) { failed = true; failure = error; }
  for (const record of records) {
    originalVisibility.set(record.object, record.source);
    try { record.object.visible = record.visible; }
    catch (error) { if (!failed) { failed = true; failure = error; } }
  }
  if (failed) throw failure;
  return value;
}

/**
 * Read the origin-centred base resource radius shared with scene queries.
 * Imported bounds include unused source vertices and exclude alternate
 * detail levels, skeletal deformation and attached XML movables.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgreEntity.cpp#L1528
 * @param {THREE.Group} holder - XML entity holder with current world matrices.
 * @returns {number} World-scaled radius, including any source mesh offsets.
 */
function entityRadius(holder) {
  return baseBounds(holder).radius * holder.matrixWorld.getMaxScaleOnAxis();
}

/**
 * Render an imported graph with OGRE maximum-distance filtering.
 * Zero distance is unlimited. The cutoff includes the world-scaled bounding
 * radius around the object's origin; XML Entity subrenderables share one base
 * mesh radius and cutoff. Explicit static/instanced manager members bypass their
 * temporary Entity holder and share their assigned OGRE cell's centre/radius.
 * Adapted particle drawables share one current system bound and a cutoff from
 * their XML holder, preserving template-owned hidden children.
 * Merged instance managers refresh their live matrices and region bounds before
 * filtering, including when an imported scene is nested in an application Scene.
 * Equality remains visible. Explicitly hidden objects
 * stay hidden. Visibility is restored even when rendering throws.
 * Nested renders use original application visibility and restore the outer view.
 * A native WebGLRenderer samples oversized XML morph sets before collection.
 * Update live influences before entering this synchronous scope.
 * @param {THREE.Object3D} root - Imported graph passed to renderer.render.
 * @param {THREE.WebGLRenderer} renderer - Application-owned renderer.
 * @param {THREE.Camera} camera - View camera with current projection.
 * @returns {*} The renderer's return value.
 */
export function renderAtDistance(root, renderer, camera) {
  root.updateWorldMatrix(true, true);
  // An imported scene may be nested in an application-owned Scene. Refresh
  // native merged instance counts, matrices and region bounds before deciding
  // visibility; the scene's onBeforeRender hook would otherwise run too late.
  root.traverse(object => {
    if (typeof object.userData.updateOgreInstances === 'function') object.userData.updateOgreInstances();
  });
  camera.updateWorldMatrix(true, false);
  const enabled = camera.userData.ogreUseRenderingDistance ?? true;
  check(typeof enabled === 'boolean', 'Invalid rendering distance camera switch');
  let depth;
  const saved = [];
  const entityRadii = new Map();
  const billboardRadii = new Map();
  const particleRadii = new Map();
  try {
    root.traverse(object => {
      let entity;
      let particle;
      let regionOwner;
      if (object.userData.ogreBatchRegion !== undefined) {
        for (let ancestor = object.parent; ancestor; ancestor = ancestor.parent) {
          if (ancestor.userData.ogreBatchRegions) { regionOwner = ancestor; break; }
        }
      }
      if (object.userData.materialSlot !== undefined) {
        for (let ancestor = object.parent; ancestor; ancestor = ancestor.parent) {
          if (ancestor.userData.ogreEntityDistance !== undefined && !ancestor.userData.ogreBatchMember) { entity = ancestor; break; }
        }
      }
      if (object.geometry && !entity) {
        for (let ancestor = object.parent; ancestor; ancestor = ancestor.parent) {
          if (ancestor.userData.ogreParticleDistance !== undefined) { particle = ancestor; break; }
        }
      }
      const set = object.parent?.userData.ogreBillboardLegacy && object.userData.ogre?.tag === 'billboard' ? object.parent : null;
      const target = set || entity || particle || object;
      let limit = entity ? entity.userData.ogreEntityDistance : particle ? particle.userData.ogreParticleDistance : object.userData.ogreRenderingDistance;
      if (!enabled) {
        // Direct nested renderAtDistance calls can bypass the scene renderer's
        // source scope. Expose the caller's visibility for this draw only.
        if (originalVisibility.has(object)) {
          saved.push({ object, visible: object.visible, nested: true });
          object.visible = originalVisibility.get(object);
        }
        return;
      }
      if (!(limit > 0) || (!entity && !object.geometry)) return;
      for (let ancestor = target.parent; ancestor; ancestor = ancestor.parent) {
        if (ancestor.userData.ogreUnitScale !== undefined) limit *= ancestor.userData.ogreUnitScale;
      }
      const nested = originalVisibility.has(object);
      if (!nested) originalVisibility.set(object, object.visible);
      saved.push({ object, visible: object.visible, nested });
      let radius, regionPosition;
      if (regionOwner) {
        const region = regionOwner.userData.ogreBatchRegions[object.userData.ogreBatchRegion];
        radius = region.radius * regionOwner.matrixWorld.getMaxScaleOnAxis();
        regionPosition = regionOwner.localToWorld(new THREE.Vector3().fromArray(region.centre));
      } else if (set) {
        if (!billboardRadii.has(set)) billboardRadii.set(set, billboardLocalBounds(set).radius * Math.max(...ogreWorldScale(set)));
        radius = billboardRadii.get(set);
      } else if (entity) {
        if (!entityRadii.has(entity)) entityRadii.set(entity, entityRadius(entity));
        radius = entityRadii.get(entity);
      } else if (particle) {
        if (!particleRadii.has(particle)) {
          const bounds = new THREE.Box3().setFromObject(particle);
          const centre = particle.getWorldPosition(new THREE.Vector3());
          const extent = bounds.isEmpty() ? new THREE.Vector3() : new THREE.Vector3(
            Math.max(Math.abs(bounds.min.x - centre.x), Math.abs(bounds.max.x - centre.x)),
            Math.max(Math.abs(bounds.min.y - centre.y), Math.abs(bounds.max.y - centre.y)),
            Math.max(Math.abs(bounds.min.z - centre.z), Math.abs(bounds.max.z - centre.z)));
          particleRadii.set(particle, extent.length());
        }
        radius = particleRadii.get(particle);
      } else {
        const geometry = object.geometry;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        let sphere = geometry.boundingSphere;
        if (object.isSkinnedMesh || object.morphTargetInfluences) {
          const vertex = new THREE.Vector3();
          let radiusSquared = 0;
          for (let i = 0; i < geometry.attributes.position.count; i++) {
            object.getVertexPosition(i, vertex);
            radiusSquared = Math.max(radiusSquared, vertex.lengthSq());
          }
          // Per-object bounds avoid mutating shared geometry used by other poses.
          sphere = new THREE.Sphere(new THREE.Vector3(), Math.sqrt(radiusSquared));
          object.boundingSphere = sphere;
        }
        let scale = object.matrixWorld.getMaxScaleOnAxis();
        if (object.userData.ogre?.tag === 'billboard') {
          // Facing is camera-dependent and changes after this filter. Bound every
          // possible facing, including anisotropic parent scale and off-centre pivots.
          // The geometry sphere may instead be the entire set's inflated frustum
          // bound; distance filtering must use this billboard's physical radius.
          sphere = new THREE.Sphere(new THREE.Vector3(), object.userData.ogreBillboardPivotRadius);
          scale = object.parent.matrixWorld.getMaxScaleOnAxis() * Math.max(Math.abs(object.scale.x), Math.abs(object.scale.y), Math.abs(object.scale.z));
        }
        radius = (sphere.radius + sphere.center.length()) * scale;
      }
      depth ??= viewDepth(lodView(camera));
      const distance = depth(regionPosition || target.getWorldPosition(new THREE.Vector3()));
      object.visible = originalVisibility.get(object) && lodBoundary(distance) <= lodBoundary((limit + radius) ** 2);
    });
    return withMorphView(renderer, root, () => renderer.render(root, camera));
  } finally {
    for (const { object, visible, nested } of saved) {
      object.visible = visible;
      if (!nested) originalVisibility.delete(object);
    }
  }
}
