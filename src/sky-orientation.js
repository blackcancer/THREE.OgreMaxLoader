import * as THREE from 'three';
import { attr, check, child, children, rotation } from './xml.js';
import { usesOgreMaxVersion } from './render-flags.js';

/**
 * Select the OgreMax 2.0 sky reader from source metadata or its new grammar.
 * Versionless rotation-only scenes retain the legacy compatibility behavior.
 * @param {Element|undefined} node - Environment or a standalone sky definition.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Selected XML dialect.
 * @param {string} [fallbackVersion] - Configured exporter version for versionless source.
 * @returns {boolean} Whether the scene uses the independent sky-node reader.
 * @see https://web.archive.org/web/20140227170603/http://www.ogremax.com/Documents/OgreMaxSceneExporter-3DSMax/change-history.html
 * @internal
 */
export function usesSkyNodes(node, dialect = 'ogremax', fallbackVersion = '') {
  if (dialect === 'dotscene') return false;
  const environment = node?.nodeName === 'environment' ? node : node?.parentNode;
  const scene = environment?.parentNode;
  const ogreMaxVersion = (scene?.nodeName === 'scene' && attr(scene, 'ogreMaxVersion')) || fallbackVersion;
  return usesOgreMaxVersion({ sceneDialect: dialect, ogreMaxVersion }, 0)
    || (environment?.nodeName === 'environment'
      ? children(environment).some(source => ['skyBox', 'skyDome', 'skyPlane'].includes(source.nodeName) && child(source, 'animations'))
      : Boolean(child(node, 'animations')));
}

/**
 * Decode the selected sky orientation without allocating native resources.
 * The legacy OgreMax box/dome constructor consumes the raw XML quaternion.
 * OgreMax 2.x skies use the later reader's independent
 * node rotation and construction basis. The latter is +90° about X for
 * Z-up boxes/domes, identity for Y-up and for the plane's own source equation.
 * DotScene selects its first rotation and uses a unit native transform.
 * @param {Element} node - Sky box/dome/plane owner.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Source numeric/selection dialect.
 * @param {boolean} [skyNodes] - Scene-wide reader policy, derived for a standalone sky if omitted.
 * @returns {{orientation:THREE.Quaternion,basis:THREE.Quaternion,raw:boolean}}
 * Owned node orientation and geometry construction policy. Raw legacy geometry
 * needs holder compensation.
 * @throws {OgreMaxError} For invalid/overflowing rotation input.
 * @internal
 */
export function skyOrientation(node, dialect = 'ogremax', skyNodes = usesSkyNodes(node, dialect)) {
  const raw = dialect !== 'dotscene' && !skyNodes && node.nodeName !== 'skyPlane';
  const orientation = new THREE.Quaternion(), setters = children(node, 'rotation');
  for (const setter of dialect === 'dotscene' ? setters.slice(0, 1) : setters) {
    orientation.copy(rotation(setter, dialect, !raw));
  }
  const source = node.parentNode?.parentNode;
  const basis = raw ? orientation : new THREE.Quaternion();
  if (skyNodes && node.nodeName !== 'skyPlane' && source?.nodeName === 'scene' && attr(source, 'upAxis', 'y').toLowerCase() === 'z') {
    basis.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  }
  return { orientation, basis, raw };
}

/**
 * Prepare all five source dome plane frames before material/resource effects.
 * Raw orientation transforms the plane normal and up vector separately. Source
 * axes normalize independently and retain their skew; the untranslated raw
 * normal remains available for normal*-distance offsets. Returning fresh vectors
 * isolates preflight, construction and different imports from one another.
 * @param {THREE.Quaternion} orientation - Source rotation or identity for DotScene's local geometry.
 * @returns {Array<{normal:THREE.Vector3,x:THREE.Vector3,y:THREE.Vector3,z:THREE.Vector3}>} Source-ordered CPU frames.
 * @throws {OgreMaxError} E_RANGE for nonfinite/Float32-overflowed or degenerate plane bases.
 * @internal
 */
export function skyDomeFrames(orientation) {
  return [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, -1, 0]].map(axis => {
    const normal = new THREE.Vector3(...axis).applyQuaternion(orientation);
    const y = new THREE.Vector3(0, axis[1] ? 0 : 1, axis[1] ? 1 : 0).applyQuaternion(orientation);
    check([...normal, ...y].every(value => Number.isFinite(Math.fround(value))),
      'Sky dome orientation overflows a plane basis', 'E_RANGE');
    const z = normal.clone().normalize(); y.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    check(z.lengthSq() > 0 && y.lengthSq() > 0 && x.lengthSq() > 0,
      'Sky dome orientation creates a degenerate plane basis', 'E_RANGE');
    x.normalize();
    return { normal, x, y, z };
  });
}
