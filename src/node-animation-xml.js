import * as THREE from 'three';
import { attr, bool, check, children, number, required, transform, unsupported, unsupportedAttributes } from './xml.js';
import { animationLength, animationReal } from './animation-base-time.js';
import { interpolation } from './interpolation.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

const translations = ['position', 'translate', 'translation'], rotations = ['rotation', 'rotate'];
const transformNames = [...translations, ...rotations, 'scale'];
const rotationFields = ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'];

/**
 * Decode one node animation onto owned CPU rows, without clips/tracks/mixers.
 * OgreMax absent length/key time defaults to zero; empty interpolation strings
 * leave constructor/retained model-slot settings unchanged. The DotScene path
 * retains its existing nonempty-name/required-clock/nonempty-mode input guards;
 * nonempty CDATA names are a local guard, not a DTD lexical constraint. Explicit
 * invalid numeric tokens always reject; signed keys are source Float32, stably
 * sorted only during track construction. Model replacement carries omitted key
 * transform families by vector slot, not by timestamp/name, and resizes keys.
 * Existing generic transform aliases/forms remain compatibility extensions;
 * XYZ parsing now follows default source Float32 and OgreMax present-scale
 * defaults zero, while absent/model-retained scale families stay independent.
 * DotScene node-key compatibility retains its OgreMax-style radian/order/last
 * setters and prior optional scale default one, not the separate node TRS reader.
 * Rotation inputs round to source Float32. Key quaternions retain magnitude and
 * Euler matrix-conversion sign; only native sampling/node application normalizes.
 * Every supplied field is validated even if source creation later ignores it.
 * @param {Element} node - Animation declaration; never mutated.
 * @param {object} context - Strict/diagnostic policy and scene dialect.
 * @param {object} [previous] - Previous model vector slot, never mutated.
 * @returns {{name: string, duration: number, settings: object, state: object, rows: object[], source: Element}}
 * Owned description/rows and a read-only source identity for scene block order.
 * @throws {OgreMaxError} For grammar, clocks, modes, flags or Float32 values.
 * @internal
 */
export function readNodeAnimationValues(node, context, previous) {
  const ogremax = (context.sceneDialect || 'ogremax') === 'ogremax';
  unsupportedAttributes(node, ['name', 'length', 'enable', 'loop', 'interpolationMode', 'rotationInterpolationMode'], context.diagnostics, context.strict);
  unsupported(node, ['keyframe'], context.diagnostics, context.strict);
  const name = ogremax ? attr(node, 'name') : required(node, 'name');
  const duration = animationLength(number(node, 'length', ogremax ? 0 : NaN));
  const normalized = node.cloneNode(false);
  if (ogremax) {
    normalized.setAttribute('interpolationMode', attr(node, 'interpolationMode') || previous?.settings.mode || 'spline');
    normalized.setAttribute('rotationInterpolationMode', attr(node, 'rotationInterpolationMode') || previous?.settings.rotation || 'linear');
  }
  const settings = interpolation(normalized, ogremax ? 'spline' : 'linear');
  const state = { enable: bool(node, 'enable', ogremax, context), loop: bool(node, 'loop', ogremax, context) };
  const rows = children(node, 'keyframe').map((frame, index) => {
    unsupportedAttributes(frame, ['time'], context.diagnostics, context.strict);
    unsupported(frame, transformNames, context.diagnostics, context.strict);
    const parts = children(frame);
    for (const part of parts.filter(value => transformNames.includes(value.nodeName))) {
      const rotation = rotations.includes(part.nodeName);
      unsupportedAttributes(part, rotation ? rotationFields : part.nodeName === 'scale' ? ['x', 'y', 'z', 'factor'] : ['x', 'y', 'z'], context.diagnostics, context.strict);
      unsupported(part, rotation ? ['axis', 'angle'] : [], context.diagnostics, context.strict);
      for (const leaf of children(part).filter(value => rotation && ['axis', 'angle'].includes(value.nodeName))) {
        unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], context.diagnostics, context.strict);
        unsupported(leaf, [], context.diagnostics, context.strict);
      }
    }
    const time = animationReal(number(frame, 'time', ogremax ? 0 : NaN));
    // DotScene node-animation support is the existing OgreMax-style key
    // compatibility extension (radian/order/last setters), not its node reader.
    const pose = transform(frame, new THREE.Object3D(), 'ogremax', ogremax ? 0 : 1, false), retained = previous?.rows[index];
    if (retained) {
      if (!parts.some(part => translations.includes(part.nodeName))) pose.position.fromArray(retained.position);
      if (!parts.some(part => rotations.includes(part.nodeName))) pose.quaternion.fromArray(retained.quaternion);
      if (!parts.some(part => part.nodeName === 'scale')) pose.scale.fromArray(retained.scale);
    }
    const result = { time, position: pose.position.toArray(), quaternion: pose.quaternion.toArray(), scale: pose.scale.toArray() };
    check([...result.position, ...result.quaternion, ...result.scale].every(value => Number.isFinite(Math.fround(value))), 'Animation value exceeds finite float32 range', 'E_RANGE');
    return result;
  });
  return { name, duration, settings, state, rows, source: node };
}

/**
 * Decode a node's repeated animations containers with reader-specific semantics.
 * Scenes append all declarations. Model containers resize their vector, retaining
 * interpolation and omitted key families at surviving slots; shrink/empty drops
 * slots and later growth creates default slots. Names, duration, states and key
 * times reset independently. All sky blocks validate independently and only the
 * final block supplies tracks, including an empty block that clears earlier ones.
 * @param {Element} owner - Scene node, model root or OgreMax sky.
 * @param {object} context - Diagnostic policy and scene dialect.
 * @param {'scene'|'model'|'sky'} [sourceReader='scene'] - Published reader rule.
 * @returns {object[]} Owned effective descriptions in source vector order.
 * @throws {OgreMaxError} Shared declaration/grammar errors.
 * @internal
 */
export function readNodeAnimations(owner, context, sourceReader = 'scene') {
  let result = [];
  for (const block of children(owner, 'animations')) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    unsupported(block, ['animation'], context.diagnostics, context.strict);
    const sources = children(block, 'animation');
    if (sourceReader === 'model') result = sources.map((source, index) => readNodeAnimationValues(source, context, result[index]));
    else {
      const values = sources.map(source => readNodeAnimationValues(source, context));
      if (sourceReader === 'sky') result = values;
      else result.push(...values);
    }
  }
  return result;
}

/**
 * Preflight recognized node animations before public RTT/archive/dependency work.
 * Prototype-safe node/model edges exclude opaque/application-data/bone/manager
 * subtrees. No target, clip, native track, mixer or borrowed resource is created.
 * DotScene duplicate effective names reject before effects; graph/model-reference
 * collisions that require later instance retargeting remain creation-time.
 * @param {Element} root - Scene or synthetic model scene, never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @param {'scene'|'model'} [sourceReader='scene'] - Source model-vector rule.
 * @returns {WeakMap<Element, object[]>} Identity-keyed effective descriptions.
 * @throws {OgreMaxError} Shared errors or duplicate DotScene name.
 * @internal
 */
export function validateNodeAnimations(root, context, sourceReader = 'scene') {
  const checked = new WeakMap(), names = new Set();
  for (const { node: owner } of sceneXMLGraph(root)) {
    if (['node', 'modelInstance'].includes(owner.nodeName)) {
      const values = readNodeAnimations(owner, context, sourceReader); checked.set(owner, values);
      if (context.sceneDialect === 'dotscene') for (const value of values) { check(!names.has(value.name), `Duplicate scene animation name ${value.name}`); names.add(value.name); }
    }
  }
  return checked;
}
