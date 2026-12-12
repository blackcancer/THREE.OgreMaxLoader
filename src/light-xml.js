import { check, children, rotation, vector, transformScale, transformVector, unsupported, unsupportedAttributes } from './xml.js';
import { objectData } from './object-data.js';
import * as THREE from 'three';
import { readLightValues } from './light-values.js';
import { renderFlags } from './render-flags.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

const xyz = [['x', 'y', 'z'], []];
const orientation = [['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'], ['axis', 'angle']];

/**
 * Historical OgreMax light fields plus established compatibility extensions.
 * Rect/sourceSize, alternate quadratic spelling, typed data, queue/distance,
 * local rotation/scale and transform aliases are extensions, not 2008 claims.
 * Application-data owners are validated separately by their shared converter.
 * Entries contain attribute and direct-child name arrays, respectively.
 * @type {Object<string, Array<Array<string>>>}
 */
export const lightVocabulary = {
  light: [['name', 'id', 'type', 'visible', 'castShadows', 'receiveShadows', 'power', 'powerScale', 'affectDiffuse', 'affectSpecular', 'ambientOnly', 'queryFlags', 'visibilityFlags', 'renderQueue', 'renderQueuePriority', 'renderingDistance'], ['colourDiffuse', 'colourSpecular', 'lightRange', 'lightAttenuation', 'lightSourceSize', 'position', 'normal', 'rotation', 'rotate', 'scale', 'translate', 'translation', 'userData', 'userDataReference', 'noteTracks', 'customParameters']],
  colourDiffuse: [['r', 'g', 'b', 'a'], []], colourSpecular: [['r', 'g', 'b', 'a'], []],
  lightRange: [['inner', 'outer', 'falloff'], []],
  lightAttenuation: [['range', 'constant', 'linear', 'quadric', 'quadratic'], []],
  lightSourceSize: [['width', 'height'], []],
  position: xyz, normal: xyz, translate: xyz, translation: xyz,
  scale: [['x', 'y', 'z', 'factor'], []], rotation: orientation, rotate: orientation,
  axis: xyz, angle: [['value'], []]
};

/**
 * Check all known light/transform fields without GPU state, resources or I/O.
 * Unknown subtrees never gain recognized effects. Structural preflight precedes
 * conversion, with exactly one diagnostic per typo under permissive policy.
 * Every repeated transform parses, including overwritten and DotScene-ignored
 * values: deliberate human-error validation, not a change to setter selection.
 * Application data uses the existing shared grammar and scalar converter.
 * Numeric light values use the same CPU-only reader as construction;
 * flags use their shared converter on a throwaway CPU-only Object3D. No light,
 * shadow resource, material or LTC texture is created. Runtime attenuation unit
 * conversion and renderer/device/lifecycle qualification remain separate gates.
 * With no diagnostics collector, direct helper behavior remains unchanged.
 * @param {Element} node - Immutable light definition.
 * @param {object} [context] - Diagnostics, strictness and scene dialect.
 * @param {'scene'|'model'} [sourceReader='scene'] - Source parameter-constructor defaults.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for strict unknown fields; E_FORMAT or
 * E_RANGE for malformed transforms/application data.
 */
export function validateLightXML(node, context, sourceReader = 'scene') {
  if (!context?.diagnostics) return;
  check(node?.nodeName === 'light', 'Expected a light XML owner');
  const stack = [node], inspected = [];
  while (stack.length) {
    const source = stack.pop(), [fields, edges] = lightVocabulary[source.nodeName];
    unsupportedAttributes(source, fields, context.diagnostics, context.strict);
    unsupported(source, edges, context.diagnostics, context.strict);
    inspected.push(source);
    stack.push(...children(source).filter(part => edges.includes(part.nodeName) && Object.hasOwn(lightVocabulary, part.nodeName)).reverse());
  }
  for (const source of inspected) {
    if (source.nodeName === 'normal') vector(source);
    else if (['position', 'translate', 'translation'].includes(source.nodeName)) transformVector(source, 0, context.sceneDialect || 'ogremax');
    else if (['rotation', 'rotate'].includes(source.nodeName)) rotation(source, context.sceneDialect);
    else if (source.nodeName === 'scale') transformScale(source, context.sceneDialect || 'ogremax');
  }
  objectData(node, { userData: {} }, context);
  readLightValues(node, context.sceneDialect, sourceReader, context);
  renderFlags(node, new THREE.Object3D(), context);
}

/**
 * Preflight light definitions on recognized scene-node edges before dependency
 * discovery. Lights inside opaque unknown XML never become active definitions.
 * Synthetic model scenes use the same traversal; entity attachment selection
 * and replaced model descriptions retain their dedicated validation workflows.
 * @param {Element} scene - Scene or synthetic model scene root.
 * @param {object} context - Loader diagnostics and dialect.
 * @param {'scene'|'model'} [sourceReader='scene'] - Source parameter-constructor defaults.
 * @returns {WeakSet<Element>} Checked light identities, for later conversion without duplicate diagnostics.
 * @throws {OgreMaxError} Same errors as validateLightXML.
 */
export function validateLights(scene, context, sourceReader = 'scene') {
  const checked = new WeakSet();
  for (const { node } of sceneXMLGraph(scene, true)) {
    if (node.nodeName === 'light') { validateLightXML(node, context, sourceReader); checked.add(node); }
  }
  return checked;
}
