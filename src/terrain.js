import * as THREE from 'three';
import { attr, check, children, integer, number, required, rotation, signedInteger, unsupported, unsupportedAttributes } from './xml.js';
import { renderQueue, usesOgreMaxVersion } from './render-flags.js';
import { objectData } from './object-data.js';

/** Initial world geometry queue in OGRE 1.7 TerrainSceneManager. @internal */
const worldGeometryOrder = 25 * 65536;

/**
 * Decode a terrain declaration before construction or adapter calls. Starting
 * with OgreMax 2.0, the orientation comes from the root upAxis. Legacy and
 * versionless input accepts explicit rotations in OgreMax radians, with the
 * last element setting the value. Validate every rotation in either version.
 * Grouped pages require a reference and do not gain standalone rotation setters.
 * @param {Element} node - Terrain definition.
 * @param {object} context - Diagnostic/strict policy.
 * @param {boolean} grouped - DotScene grid-page owner, not generic parent metadata.
 * @returns {object} Owned reference, name, optional queue, rotation, orientation
 * policy and application data.
 * @throws {OgreMaxError} Invalid grammar, reference, rotation or application data.
 * @internal
 */
export function readTerrainPageValues(node, context, grouped) {
  const order = terrainPage(node, context, grouped), quaternion = new THREE.Quaternion();
  const orientationFromAxis = !grouped && usesOgreMaxVersion(context, 0);
  const rotations = !grouped ? children(node, 'rotation') : [];
  if (!grouped) {
    const upAxis = attr(node.parentNode, 'upAxis', 'y').toLowerCase();
    if (context.sceneDialect !== 'dotscene' && upAxis === 'z') {
      quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    }
    for (const part of rotations) {
      const explicit = rotation(part, 'ogremax');
      if (!orientationFromAxis) quaternion.copy(explicit);
    }
  }
  const data = { userData: {} }; objectData(node, data, context);
  return { kind: 'terrain', grouped, name: attr(node, 'name', 'terrain'), reference: attr(node, 'dataFile'),
    order, quaternion: quaternion.toArray(), orientationFromAxis, hasRotation: rotations.length > 0, userData: data.userData };
}

/**
 * Fold repeated standalone declarations for managers that replace world geometry.
 * Each nonempty file loads in document order and replaces the previous page
 * under the same Terrain node. The world render queue survives replacement.
 * A declaration without a file may still update inline metadata or orientation.
 * Each load retains its own XML metadata; the resulting node keeps the final
 * file's source identity and the final values of accumulated data setters.
 * BSP accepts case-insensitive .bsp resources and keeps its native source axes.
 * Unlike TerrainSceneManager, it does not create an OGRE node named Terrain.
 * @param {Element} root - Selected XML scene root after load-option filtering.
 * @param {WeakMap<Element, object>} pages - Validated terrain descriptions.
 * @param {boolean} [bsp=false] - Apply the exact BspSceneManager resource contract.
 * @returns {{steps: object[], placement: object|undefined}}
 * Ordered load steps and final state. A scene without a file creates no terrain node.
 * @throws {OgreMaxError} A legacy rotation references the Terrain node before creation.
 * @internal
 */
export function readTerrainWorld(root, pages, bsp = false) {
  const steps = [];
  let order = worldGeometryOrder, orientation = [0, 0, 0, 1], userData = {}, placement;
  for (const node of children(root, 'terrain')) {
    const page = pages.get(node);
    check(bsp || page.orientationFromAxis || !page.hasRotation || placement || page.reference,
      'Terrain rotation requires an existing Terrain node', 'E_RANGE');
    if (page.orientationFromAxis || page.hasRotation) orientation = page.quaternion;
    userData = { ...userData, ...page.userData,
      ogreProperties: Object.assign(Object.create(null), userData.ogreProperties, page.userData.ogreProperties) };
    if (!page.reference) continue;
    check(!bsp || page.reference.toLowerCase().endsWith('.bsp'), 'BSP world geometry requires a .bsp filename', 'E_FORMAT');
    order = page.order ?? order;
    const description = { ...page, order, userData };
    placement = { ...description, name: bsp ? '' : 'Terrain' };
    steps.push({ node, description });
  }
  if (placement) placement = { ...placement, quaternion: bsp ? [0, 0, 0, 1] : orientation,
    userData: { ...userData, ogre: placement.userData.ogre } };
  return { steps, placement };
}

/**
 * Decode DotScene group scalars, tuning and page placements before construction.
 * No binary decoder, native graph, material resolver or external request runs.
 * Float32 world size must stay finite and positive; all signed slot products must
 * stay finite in that storage. Slot coordinates range from -32768 to 32767.
 * Duplicate pages and unknown group children reject.
 * Returned page records retain source identities solely to join loader-owned CPU
 * descriptions to later construction; they are never supplied as executable XML.
 * @param {Element} node - terrainGroup owner.
 * @param {object} context - Diagnostic/strict policy.
 * @returns {{values: object, pages: object[]}} Owned dimensions/tuning and page records.
 * @throws {OgreMaxError} Invalid dimensions/tuning/page fields or unsafe placement.
 * @internal
 */
export function readTerrainGroupValues(node, context) {
  unsupportedAttributes(node, ['size', 'worldSize', 'tuningCompositeMapDistance', 'tuningMaxPixelError'], context.diagnostics, context.strict);
  const size = integer(node, 'size', NaN);
  check(size >= 3 && size <= 65535 && Number.isInteger(Math.log2(size - 1)), 'Terrain size must be 2^n+1 within the uint16 range', 'E_RANGE');
  const worldSize = number(node, 'worldSize', NaN);
  check(worldSize > 0, 'Terrain worldSize must be positive');
  check(Number.isFinite(Math.fround(worldSize)) && Math.fround(worldSize) > 0, 'Terrain worldSize cannot be represented as positive Float32', 'E_RANGE');
  const values = { size, worldSize };
  for (const [field, target] of [['tuningCompositeMapDistance', 'compositeMapDistance'], ['tuningMaxPixelError', 'maxPixelError']]) {
    if (!node.hasAttribute(field)) continue;
    const value = signedInteger(node, field);
    check(value >= -2147483648 && value <= 2147483647, 'Terrain tuning exceeds signed int range', 'E_RANGE');
    values[target] = value === 0 ? 0 : value;
  }
  const slots = new Set(), pages = [];
  for (const page of children(node)) {
    check(page.nodeName === 'terrain', 'Unknown terrain group child');
    const x = signedInteger(page, 'x', NaN), y = signedInteger(page, 'y', NaN);
    check(x >= -32768 && x <= 32767
      && y >= -32768 && y <= 32767, 'Terrain page coordinates exceed signed slot range', 'E_RANGE');
    const key = `${x}:${y}`;
    check(!slots.has(key), `Duplicate terrain page ${key}`); slots.add(key);
    check(Number.isFinite(Math.fround(x * worldSize)) && Number.isFinite(Math.fround(y * worldSize)), 'Terrain placement overflows Float32', 'E_RANGE');
    pages.push({ node: page, position: [x * worldSize, 0, -y * worldSize], description: readTerrainPageValues(page, context, true) });
  }
  return { values, pages };
}

/**
 * Validate the two source terrain dialects before invoking a binary adapter.
 * DotScene group pages carry grid coordinates; standalone OgreMax terrain has
 * a render queue and rotation instead. Unknown fields are diagnosed or rejected.
 * Validation does not apply generic node transforms: the scene reader applies
 * only the selected legacy rotation or scene up-axis orientation. The group
 * reader owns page-grid placement. Permissive unsupported fields remain metadata.
 * Every standalone rotation is spelling-checked, including replaced blocks.
 * Shared nested axis/angle forms remain compatibility extensions; unsupported
 * nested fields produce one diagnostic each without changing the source DOM.
 * @param {Element} node - Terrain page or standalone OgreMax terrain.
 * @param {object} context - Scene diagnostics and strictness policy.
 * @param {boolean} grouped - True for a DotScene terrainGroup page.
 * @returns {number|undefined} OgreMax world-geometry render order, if nonempty.
 * @throws {OgreMaxError} For a missing group-page data file, invalid render queue
 * or unsupported strict XML. Rotation numbers are validated by the scene reader.
 */
export function terrainPage(node, context, grouped) {
  unsupportedAttributes(node, grouped ? ['x', 'y', 'dataFile'] : ['dataFile', 'renderQueue', 'name'], context.diagnostics, context.strict);
  unsupported(node, grouped ? [] : ['rotation', 'userDataReference', 'userData'], context.diagnostics, context.strict);
  if (grouped) required(node, 'dataFile');
  else for (const part of children(node, 'rotation')) {
    unsupportedAttributes(part, ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'], context.diagnostics, context.strict);
    unsupported(part, ['axis', 'angle'], context.diagnostics, context.strict);
    for (const leaf of children(part)) {
      if (!['axis', 'angle'].includes(leaf.nodeName)) continue;
      unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], context.diagnostics, context.strict);
      unsupported(leaf, [], context.diagnostics, context.strict);
    }
  }
  return !grouped && attr(node, 'renderQueue') !== '' ? renderQueue(node, undefined, context) : undefined;
}

/**
 * Assemble DotScene terrain pages on the native OGRE X/-Z grid.
 * Binary decoders return local, origin-centred page geometry in source units;
 * placement belongs to this XML parser, not to the external-resource adapter.
 * Optional tuningCompositeMapDistance is a signed 32-bit integer, retained for
 * the loader's decoded-material controller. An explicit threshold requires
 * decoded techniques during async assembly. Optional tuningMaxPixelError is also
 * a signed 32-bit integer, controlling decoded LOD geometry with source signed/
 * zero factor behavior. Morphing streams bind owned shader variants; broader
 * shader/controller/seam combinations remain release gates.
 * @param {Element} node - terrainGroup definition.
 * @param {THREE.Object3D} parent - Source world frame, independently of nodes TRS.
 * @param {function(Element, THREE.Object3D): THREE.Object3D} register - Deferred page registration.
 * @param {object} context - Scene diagnostics and strictness policy.
 * @param {object} [decoded] - Shared CPU description from the operation's preflight.
 * @returns {void}
 * @throws {OgreMaxError} For invalid grid size, duplicate pages or unsafe coordinates.
 */
export function terrainGroup(node, parent, register, context, decoded) {
  const description = decoded ?? readTerrainGroupValues(node, context);
  const group = new THREE.Group();
  group.name = 'terrainGroup';
  group.userData.ogreTerrain = { ...description.values };
  parent.add(group);
  for (const page of description.pages) {
    const holder = register(page.node, group, page.description);
    holder.position.fromArray(page.position);
  }
}
