import { check, child, children, integer, number, rotation, unsupported, unsupportedAttributes, bool } from './xml.js';
import { objectData } from './object-data.js';
import { skyOrientation, skyDomeFrames, usesSkyNodes } from './sky-orientation.js';
import { shadowCameraDescription, shadowCameraFields, shadowTextureDescription } from './shadow-camera-xml.js';
import { readNodeAnimations } from './node-animation-xml.js';
import { readFogValues } from './fog.js';

const colour = [['r', 'g', 'b', 'a'], []];
const data = ['userData', 'userDataReference', 'noteTracks', 'customParameters'];
const skyFields = ['name', 'enable', 'material', 'distance', 'drawFirst', 'xSegments', 'ySegments'];
const skyChildren = ['rotation', ...data];
const ogremaxSkyChildren = [...skyChildren, 'animations'];

/**
 * Source-derived environment grammar, including existing explicit extensions.
 * OgreMax 2008 defines fog, colours, clipping, skies and shadows; alpha, named
 * skies, typed/application-data extensions and shared rotation forms remain
 * local compatibility forms. Environment camera is a separate compatibility
 * owner validated by the existing camera converter, not this grammar table.
 * The DotScene reader's fog aliases are added when selecting that dialect.
 * Each entry contains case-sensitive attribute and child names.
 * @type {Object<string, Array<Array<string>>>}
 */
export const environmentVocabulary = {
  environment: [[], ['colourAmbient', 'colourBackground', 'fog', 'clipping', 'skyBox', 'skyDome', 'skyPlane', 'shadows', 'camera']],
  colourAmbient: colour, colourBackground: colour, colourDiffuse: colour, colourShadow: colour,
  clipping: [['near', 'far'], []],
  fog: [['mode', 'expDensity', 'linearStart', 'linearEnd'], ['colourDiffuse']],
  skyBox: [skyFields, ogremaxSkyChildren],
  skyDome: [[...skyFields, 'curvature', 'tiling'], ogremaxSkyChildren],
  skyPlane: [[...skyFields, 'planeX', 'planeY', 'planeZ', 'planeD', 'scale', 'bow', 'tiling'], ogremaxSkyChildren],
  rotation: [['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'], ['axis', 'angle']],
  axis: [['x', 'y', 'z'], []], angle: [['value'], []],
  shadows: [['technique', 'selfShadow', 'useDepthTexture', 'farDistance', 'planeX', 'planeY', 'planeZ', 'planeD'], ['shadowTextures', 'shadowCameraSetup', 'colourShadow']],
  shadowTextures: [['size', 'count', 'offset', 'fadeStart', 'fadeEnd', 'shadowCasterMaterial', 'shadowReceiverMaterial'], []],
  shadowCameraSetup: [shadowCameraFields, []],
  userDataReference: [['id'], []], userData: [[], ['property']], property: [['name', 'type', 'data'], []],
  noteTracks: [[], ['noteTrack']], noteTrack: [['name'], ['note']], note: [['time'], []],
  customParameters: [[], ['customParameter', 'parameter']],
  customParameter: [['id', 'x', 'y', 'z', 'w'], []], parameter: [['id', 'x', 'y', 'z', 'w'], []]
};

const dotSceneVocabulary = { ...environmentVocabulary,
  fog: [[...environmentVocabulary.fog[0], 'density', 'start', 'end'], [...environmentVocabulary.fog[1], 'colour']],
  colour
};

/**
 * Validate one environment/sky/shadow subtree without geometry, materials or I/O.
 * Iterative traversal checks known owner edges only, retaining source order and
 * emitting one diagnostic per unknown field. Unknown subtrees are not interpreted.
 * Every sky's numeric, rotation, animation and application data validates,
 * including overwritten and disabled definitions. Nested OgreMax animation
 * grammar is delegated to the node reader. DotScene sky animations diagnose
 * as an unknown child. Explicit numeric tokens never silently use defaults.
 * OgreMax dome orientation frames validate on CPU here, including disabled or
 * replaced definitions, so raw degenerate/overflowed axes cannot trigger material
 * requests before rejection. This deliberate strict input policy does not claim
 * that OGRE itself constructed disabled or replaced geometry.
 * Structural and scalar validation is not complete renderer/device qualification;
 * cross-field fog/shadow runtime rules stay in the existing converters. Legacy
 * unknown setup attributes remain unconditional E_UNSUPPORTED. Source focus and
 * LiSPSM controls share the immutable CPU decoder used by the renderer.
 * Caller DOM and allocation/material/resource state are never changed.
 * @param {Element|undefined} node - Environment, sky or shadow owner.
 * @param {object} [context] - Strictness, diagnostics and reader dialect.
 * @param {WeakMap<Element, object[]>} [skyAnimations] - Operation-local collector.
 * @returns {WeakMap<Element, object[]>} Final-block rows for skies with animation containers.
 * @throws {OgreMaxError} E_UNSUPPORTED for strict spelling/setup/technique errors,
 * E_FORMAT for malformed scalars, booleans, animation, rotation or application data,
 * and E_RANGE for invalid segment/count integers, Float32 overflow or plane/dome
 * tessellation exceeding the source's inclusive 65536-vertex surface limit.
 */
export function validateEnvironmentXML(node, context, skyAnimations = new WeakMap()) {
  if (!node || !context?.diagnostics) return skyAnimations;
  const dotScene = context.sceneDialect === 'dotscene';
  const vocabulary = dotScene ? dotSceneVocabulary : environmentVocabulary;
  check(Object.hasOwn(vocabulary, node.nodeName), 'Invalid environment owner');
  const stack = [node], inspected = [];
  while (stack.length) {
    const source = stack.pop(), tag = source.nodeName;
    const [fields, edges] = vocabulary[tag];
    unsupportedAttributes(source, fields, context.diagnostics, context.strict);
    const supported = edges === ogremaxSkyChildren && context.sceneDialect === 'dotscene' ? skyChildren : edges;
    unsupported(source, supported, context.diagnostics, context.strict);
    inspected.push(source);
    const descendants = children(source).filter(part => supported.includes(part.nodeName) && Object.hasOwn(vocabulary, part.nodeName));
    stack.push(...descendants.reverse());
  }
  // Finish spelling preflight before a required-value typo can look like a
  // missing numeric/property value in an ancestor's semantic conversion.
  for (const source of inspected) {
    const tag = source.nodeName, fields = vocabulary[tag][0];
    if (['shadows', 'shadowTextures', 'shadowCameraSetup'].includes(tag)) {
      for (const field of Array.from(source.attributes)) check(fields.includes(field.name), `Shadow attribute not yet implemented: ${field.name}`, 'E_UNSUPPORTED');
    }
    if (tag.startsWith('colour')) {
      for (const field of fields) if (source.hasAttribute(field)) number(source, field);
      if (tag === 'colourBackground') {
        const alpha = number(source, 'a', 1);
        check(alpha >= 0 && alpha <= 1, 'Scene background alpha outside 0..1', 'E_RANGE');
      }
    } else if (tag === 'clipping') {
      const near = number(source, 'near', 1), far = number(source, 'far', 10000);
      check(near >= 0 && (far === 0 || far > near), 'Invalid environment clipping');
    } else if (tag === 'fog') {
      readFogValues(source, dotScene);
    } else if (['skyBox', 'skyDome', 'skyPlane'].includes(tag)) {
      bool(source, 'enable', true, context); bool(source, 'drawFirst', true, context);
      for (const field of ['distance', 'scale']) if (source.hasAttribute(field)) check(number(source, field) > 0, `Invalid sky ${field}`);
      for (const field of ['xSegments', 'ySegments']) if (source.hasAttribute(field)) check(integer(source, field) > 0, 'Sky segments must be positive');
      for (const field of ['planeX', 'planeY', 'planeZ', 'planeD', 'curvature', 'tiling', 'bow']) if (source.hasAttribute(field)) number(source, field);
      for (const field of ['distance', 'scale', 'planeX', 'planeY', 'planeZ', 'planeD', 'curvature', 'tiling', 'bow']) {
        if (source.hasAttribute(field)) check(Number.isFinite(Math.fround(number(source, field))), `Sky ${field} overflows Float32`, 'E_RANGE');
      }
      if (tag !== 'skyBox') {
        const segments = tag === 'skyDome' ? 16 : 1;
        const count = (integer(source, 'xSegments', segments) + 1) * (integer(source, 'ySegments', segments) + 1);
        check(Number.isSafeInteger(count) && count <= 65536, 'Sky plane tessellation exceeds 65536 vertices', 'E_RANGE');
      }
      if (source.hasAttribute('bow')) check(number(source, 'bow') >= 0, 'Invalid sky bow');
      if (source.hasAttribute('curvature')) {
        const radius = 100 - number(source, 'curvature'), eye = radius - 5;
        check(radius > 0 && Math.abs(eye) <= radius, 'Invalid sky dome curvature');
      }
      if (tag === 'skyDome' && context.sceneDialect !== 'dotscene') {
        const skyNodes = usesSkyNodes(source, context.sceneDialect, context.ogreMaxVersion);
        skyDomeFrames(skyOrientation(source, context.sceneDialect, skyNodes).basis);
      }
      if (context.sceneDialect !== 'dotscene' && child(source, 'animations')) {
        skyAnimations.set(source, readNodeAnimations(source, context, 'sky'));
      }
      objectData(source, { userData: {} });
    } else if (tag === 'rotation') rotation(source, context.sceneDialect);
    else if (tag === 'shadows') {
      bool(source, 'selfShadow', true, context);
      bool(source, 'useDepthTexture', false, context);
      for (const field of ['planeX', 'planeY', 'planeZ', 'planeD']) if (source.hasAttribute(field)) number(source, field);
      shadowTextureDescription(source);
    } else if (tag === 'shadowTextures' && source === node) {
      shadowTextureDescription(source);
    } else if (tag === 'shadowCameraSetup') {
      shadowCameraDescription(source, context);
    }
  }
  return skyAnimations;
}

/**
 * Preflight all direct scene environment blocks before resource discovery.
 * The reader applies only the first block; ignored blocks still validate for
 * human mistakes without gaining rendering, material-loading or adapter effects.
 * @param {Element} scene - Immutable source scene or synthetic model scene.
 * @param {object} context - Loader diagnostic policy.
 * @returns {WeakMap<Element, object[]>} Effective sky animation descriptions by source identity.
 * @throws {OgreMaxError} Same errors as validateEnvironmentXML.
 */
export function validateEnvironments(scene, context) {
  const skyAnimations = new WeakMap();
  for (const node of children(scene, 'environment')) validateEnvironmentXML(node, context, skyAnimations);
  return skyAnimations;
}
