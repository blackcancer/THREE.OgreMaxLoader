import * as THREE from 'three';
import { check, children } from './xml.js';
import { OgreDirectionalLight } from './target-light.js';

/** Graphs where the scene reader itself created a light (models/adapters excluded). @internal */
const sceneLightCreation = new WeakSet();

/**
 * Record the source LoadLight side effect without mutating the transaction's
 * snapshotted mask. Scene lights, including nested/bone lights, clear the default
 * lighting request even if invisible or powerless. Model parameter constructors
 * and non-XML adapters do not run LoadLight and must not counterfeit this event.
 * @param {THREE.Scene} scene - Current source scene graph.
 * @returns {void}
 * @internal
 */
export function rememberSceneLight(scene) { sceneLightCreation.add(scene); }

/**
 * Published OgreMaxScene loading bits, independent of XML attributes. Combine
 * with bitwise OR. NO_OPTIONS preserves full conversion/validation; these bits
 * never redefine supported XML or waive the complete-format release gates.
 * SKIP_ENVIRONMENT implies shadows/skies. Scene light/camera bits affect direct
 * root declarations and scene bone attachments (whose node owner is null), not
 * ordinary node/model objects. NO_EXTERNALS suppresses
 * the public descriptor registry, not adapter execution or material dependencies.
 * The later reader's independent externalUserData records have neither external-
 * item guard and survive SKIP_EXTERNALS/NO_EXTERNALS; they never execute adapters.
 * NO_FILE_SYSTEM_CHECK is inert for this URL-only loader, which never probes a
 * local filesystem. SET_DEFAULT_LIGHTING first honors scene LoadLight suppression;
 * the remaining utility checks the reserved light name in other creation paths.
 * DotScene selection is an explicit bridge extension.
 * @type {Readonly<Object<string, number>>}
 * @property {number} NO_OPTIONS=0 - Full loading of the implemented XML grammar.
 * @property {number} SKIP_ENVIRONMENT=1 - Omit complete environment, including skies/shadows.
 * @property {number} SKIP_SHADOWS=2 - Omit environment shadow declarations/material dependencies.
 * @property {number} SKIP_SKY=4 - Omit all environment sky families/material dependencies.
 * @property {number} SKIP_NODES=8 - Omit scene nodes, transforms and transitive node dependencies.
 * @property {number} SKIP_EXTERNALS=16 - Omit externals, adapters and their material dependencies.
 * @property {number} SKIP_TERRAIN=32 - Omit scene terrain and bridge terrainGroup.
 * @property {number} SKIP_OCTREE=64 - Omit octree declarations before validation and binary discovery.
 * @property {number} SKIP_SCENE_LIGHT=128 - Omit root/scene-bone lights, preserving ordinary node/model lights.
 * @property {number} SKIP_SCENE_CAMERA=256 - Omit root/scene-bone cameras, preserving ordinary node/model cameras.
 * @property {number} SKIP_QUERY_FLAG_ALIASES=512 - Omit aliases, not movable query masks.
 * @property {number} SKIP_VISIBILITY_FLAG_ALIASES=1024 - Omit aliases, not movable visibility masks.
 * @property {number} SKIP_RESOURCE_LOCATIONS=2048 - Omit XML mounts, not direct URL references.
 * @property {number} NO_ANIMATION_STATES=4096 - Retain libraries without automatic owned node playback.
 * @property {number} NO_EXTERNALS=8192 - Empty public external registry, retaining adapters and scripts.
 * @property {number} NO_FILE_SYSTEM_CHECK=16384 - Inert in this URL-only implementation.
 * @property {number} SET_DEFAULT_LIGHTING=32768 - Reserved directional/black-ambient fallback.
 * @see https://www.drivehq.com/folder/p4906403/1245194816.aspx
 */
export const OgreMaxLoadOptions = Object.freeze({
  NO_OPTIONS: 0, SKIP_ENVIRONMENT: 0x1, SKIP_SHADOWS: 0x2, SKIP_SKY: 0x4,
  SKIP_NODES: 0x8, SKIP_EXTERNALS: 0x10, SKIP_TERRAIN: 0x20, SKIP_OCTREE: 0x40,
  SKIP_SCENE_LIGHT: 0x80, SKIP_SCENE_CAMERA: 0x100, SKIP_QUERY_FLAG_ALIASES: 0x200,
  SKIP_VISIBILITY_FLAG_ALIASES: 0x400, SKIP_RESOURCE_LOCATIONS: 0x800,
  NO_ANIMATION_STATES: 0x1000, NO_EXTERNALS: 0x2000, NO_FILE_SYSTEM_CHECK: 0x4000,
  SET_DEFAULT_LIGHTING: 0x8000
});

/**
 * Snapshot and validate the complete unsigned loading mask before any I/O.
 * Compatible contexts may omit it; explicit null/nonintegers/unknown bits fail.
 * @param {number|undefined} value - Application mask.
 * @returns {number} Validated mask, zero when omitted.
 * @throws {OgreMaxError} E_FORMAT for invalid or unrecognized bits.
 * @internal
 */
export function readLoadOptions(value) {
  if (value === undefined) return 0;
  check(Number.isInteger(value) && value >= 0 && value <= 0xffff, 'loadOptions must be an unsigned known 16-bit mask', 'E_FORMAT');
  return value;
}

/**
 * Select source scene families on an independent DOM before grammar, numeric,
 * target, archive, material, mesh/model and adapter discovery. Source skipped
 * families are not parsed (including malformed contents); unknown unskipped
 * families still diagnose/reject normally. No global DOM/cache is modified.
 * Models and native mesh/skeleton resources are never filtered; the operation's
 * animation-state policy separately propagates to referenced models. TerrainGroup
 * selection extends the historical terrain bit to this bridge's XML terrain.
 * @param {Element} node - Document root, unchanged.
 * @param {number} mask - Validated operation-local mask.
 * @returns {Element} Original root for zero/non-scene selection, otherwise owned copy.
 * @internal
 */
export function selectSceneLoad(node, mask) {
  if (node.nodeName !== 'scene' || mask === 0) return node;
  const copy = node.cloneNode(true);
  const bits = OgreMaxLoadOptions;
  const families = { environment: bits.SKIP_ENVIRONMENT, nodes: bits.SKIP_NODES,
    externals: bits.SKIP_EXTERNALS, terrain: bits.SKIP_TERRAIN, terrainGroup: bits.SKIP_TERRAIN,
    octree: bits.SKIP_OCTREE, light: bits.SKIP_SCENE_LIGHT, camera: bits.SKIP_SCENE_CAMERA,
    queryFlags: bits.SKIP_QUERY_FLAG_ALIASES, visibilityFlags: bits.SKIP_VISIBILITY_FLAG_ALIASES,
    resourceLocations: bits.SKIP_RESOURCE_LOCATIONS };
  for (const part of children(copy)) {
    if (Object.hasOwn(families, part.nodeName) && (mask & families[part.nodeName])) copy.removeChild(part);
    else if (part.nodeName === 'environment') {
      for (const field of children(part)) {
        if ((field.nodeName === 'shadows' && (mask & bits.SKIP_SHADOWS)) ||
            (['skyBox', 'skyDome', 'skyPlane'].includes(field.nodeName) && (mask & bits.SKIP_SKY))) part.removeChild(field);
      }
    }
  }
  // The original condition tests owner.node==null, including entity tag points.
  // Walk only source-created scene entity attachments, not opaque data, ignored
  // temporary geometry-manager fields or referenced model parameter trees.
  const edges = { scene: ['nodes'], nodes: ['node', 'modelInstance'],
    node: ['node', 'modelInstance', 'entity'], modelInstance: ['node', 'modelInstance', 'entity'],
    entity: ['boneAttachments'], boneAttachments: ['boneAttachment'], boneAttachment: ['entity'] };
  const pending = [copy];
  while (pending.length) {
    const owner = pending.pop();
    for (const part of children(owner)) {
      if (owner.nodeName === 'boneAttachment' &&
          ((part.nodeName === 'light' && (mask & bits.SKIP_SCENE_LIGHT)) ||
           (part.nodeName === 'camera' && (mask & bits.SKIP_SCENE_CAMERA)))) owner.removeChild(part);
      else if (Object.hasOwn(edges, owner.nodeName) && edges[owner.nodeName].includes(part.nodeName)) pending.push(part);
    }
  }
  return copy;
}

/**
 * Create OgreMax's reserved default light only if scene LoadLight has not
 * suppressed the request and that named light is absent. Model/adapter lights
 * do not suppress it unless they carry the reserved name. Source scene lights
 * suppress it even when invisible/powerless. Diffuse=.9, specular=.2, position=up-X, direction=X-up;
 * historical X-up uses Z just as the original utility. Set ambient=.2 only
 * when the scene's XML ambient is black/absent. Caller geometry is unchanged.
 * Source coordinates use the scene conversion parent, not the nodes root TRS.
 * @param {THREE.Scene} scene - Assembled scene.
 * @param {THREE.Object3D} parent - Scene-level source coordinate frame.
 * @param {'x'|'y'|'z'} axis - Original XML up axis.
 * @returns {void}
 * @see https://chinese.drivehq.com/folder/p4906403/1245180384.aspx
 * @internal
 */
export function defaultLighting(scene, parent, axis) {
  if (sceneLightCreation.has(scene)) return;
  let exists = false;
  scene.traverse(object => { if (object.isLight && object.name === '__defaultDirectionalLight') exists = true; });
  if (exists) return;
  const light = new OgreDirectionalLight(new THREE.Color(.9, .9, .9), 1);
  light.name = '__defaultDirectionalLight';
  light.castShadow = true; // OGRE MovableObject's native default, not Three.js's.
  light.position.set(-1, +(axis === 'y'), +(axis !== 'y'));
  light.userData.ogreLightDirection = light.position.clone().negate().toArray();
  light.userData.ogreSpecularColor = [.2, .2, .2];
  light.target.position.copy(light.position).negate(); light.add(light.target);
  parent.add(light);
  const ambient = scene.children.find(object => object.isAmbientLight);
  if (!ambient) scene.add(new THREE.AmbientLight(new THREE.Color(.2, .2, .2)));
  else if (ambient.color.r === 0 && ambient.color.g === 0 && ambient.color.b === 0) ambient.color.setRGB(.2, .2, .2);
}
