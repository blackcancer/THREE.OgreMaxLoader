import * as THREE from 'three';
import { attr, children, integer, check, transform, unsupported, unsupportedAttributes } from './xml.js';
import { renderFlags, renderQueue } from './render-flags.js';
import { bufferPolicies } from './buffer-usage.js';
import { objectData } from './object-data.js';

/**
 * Decode the later OgreMax entity's SkeletonInstance blend policy before I/O.
 * Empty/omitted OgreMax values select average; cumulative and average are
 * case-insensitive without trimming. Unknown values always reject rather than
 * silently becoming a fallback. DotScene omission preserves the skeleton XML's
 * own blend mode; an explicit attribute opts into this OgreMax extension.
 * Temporary geometry-manager entities do not read this ordinary entity field.
 * @param {Element} entity - Scene/model entity description, never mutated.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {string|undefined} Validated average/cumulative policy, or no override.
 * @throws {OgreMaxError} E_FORMAT for an unsupported blend value.
 * @internal
 */
function entitySkeletonBlendMode(entity, context) {
  if (context.sceneDialect === 'dotscene' && !entity.hasAttribute('skeletonAnimationBlendMode')) return undefined;
  const mode = attr(entity, 'skeletonAnimationBlendMode').toLowerCase() || 'average';
  check(['average', 'cumulative'].includes(mode), 'Unknown entity skeleton animation blend mode');
  return mode;
}

/**
 * Parse and validate the source entity's repeated subentity override vector.
 * Every block resizes the vector, preserving old slots on growth and dropping
 * them on shrink. Sparse slots remain empty; duplicate indices overwrite in
 * source order. All supplied queue fields are validated even when replaced.
 * Mesh bounds are intentionally not consulted: valid XML slots beyond an actual
 * mesh are ignored only when overrides are subsequently applied to renderables.
 * @param {Element} entity - Source entity owning zero or more subentities blocks.
 * @param {{diagnostics: object[], strict: boolean}} context - Diagnostic policy.
 * @param {Element[]} [blocks] Exact selected containers when decoding manual levels.
 * @param {Element[]} [overrides] Owned vector to resize, preserving retained slots.
 * @returns {Element[]} Effective sparse override slots, without resource I/O.
 * @throws {OgreMaxError} For unsupported strict fields or invalid indices/queues.
 */
export function subentityOverrides(entity, context, blocks = children(entity, 'subentities'), overrides = []) {
  for (const block of blocks) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    unsupported(block, ['subentity'], context.diagnostics, context.strict);
    const entries = children(block, 'subentity');
    overrides.length = entries.length;
    for (const sub of entries) {
      unsupportedAttributes(sub, ['index', 'materialName', 'renderQueue', 'renderQueuePriority'], context.diagnostics, context.strict);
      unsupported(sub, [], context.diagnostics, context.strict);
      const index = integer(sub, 'index', 0);
      check(index < entries.length, 'Subentity index outside XML block', 'E_RANGE');
      renderQueue(sub, undefined, context);
      overrides[index] = sub;
    }
  }
  return overrides;
}

/**
 * Decode later OgreMax per-entity material overrides for manual mesh levels.
 * The zero-based vector excludes the original mesh and generated levels.
 * Repeated sets resize the effective array, preserving slots inside the new
 * length. A manualLod's first subentities child resizes that level's current
 * vector, including when a later declaration addresses the same level.
 * Every supplied block validates even when a later setter wins.
 * @param {Element} entity Source entity.
 * @param {object} context Operation grammar and diagnostic policy.
 * @returns {Element[][]} Sparse per-level vectors of validated subentity setters.
 * @throws {OgreMaxError} For invalid indices or unsupported strict fields.
 * @see https://github.com/ungod/Racing-Game/blob/628a5bb2ab3e3eee12ad4fd283351817af4b9e19/RacingGame/OgreMax/OgreMaxUtilities.cpp
 * @internal
 */
function manualLODOverrides(entity, context) {
  const overrides = [];
  for (const block of children(entity, 'manualLods')) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    unsupported(block, ['manualLod'], context.diagnostics, context.strict);
    const levels = children(block, 'manualLod');
    overrides.length = levels.length;
    for (const level of levels) {
      unsupportedAttributes(level, ['index'], context.diagnostics, context.strict);
      unsupported(level, ['subentities'], context.diagnostics, context.strict);
      const index = integer(level, 'index');
      check(index < levels.length, 'Manual LOD index outside XML block', 'E_RANGE');
      const [selected, ...extra] = children(level, 'subentities');
      if (selected) overrides[index] = subentityOverrides(level, context, [selected], overrides[index]);
      subentityOverrides(level, context, extra);
    }
  }
  return overrides;
}

/**
 * Validate entity description fields without opening its mesh or materials.
 * Missing mesh references are permitted at this stage: the reference model
 * reader stores them as strings and resolves only the final created object.
 * Application data is decoded onto an owned CPU holder, without geometry,
 * material or borrowed-resource work. Nested attachment descriptions require
 * the caller's selected/deferred population traversal. Transform field names
 * validate even in replaced/ignored setters; selected values retain the dialect's
 * existing first/last semantics. All boneAttachments containers validate spelling;
 * only the final block has resource-dependent attachment effects.
 * DotScene static/instanced manager references and entity-local TRS/material/queue priority
 * remain compatibility fields beyond the historical OgreMax description. A
 * returned policy is reused by actual creation instead of emitting diagnostics
 * twice; explicit manager members use their separate reduced source grammar.
 * The entity blend policy overrides only the created entity's main skeleton
 * instance, not shared resource XML or independently created manual LOD entities.
 * @param {Element} entity - Ordinary or overwritten model entity description.
 * @param {object} context - OgreMax diagnostic and transform policy.
 * @returns {{bufferPolicies: ReturnType<bufferPolicies>, overrides: Element[], manualOverrides: Element[][], skeletonBlendMode:(string|undefined)}}
 * Parsed policy and sparse subentity slots to apply after mesh loading.
 * @throws {OgreMaxError} For malformed flags, TRS, buffer policies, subentities, application data
 * or unsupported strict fields.
 */
export function validateEntityDescription(entity, context) {
  unsupportedAttributes(entity, ['name', 'id', 'meshFile', 'materialFile', 'material', 'visible', 'castShadows', 'receiveShadows', 'queryFlags', 'visibilityFlags', 'renderQueue', 'renderQueuePriority', 'renderingDistance', 'static', 'instanced', 'skeletonAnimationBlendMode'], context.diagnostics, context.strict);
  unsupported(entity, ['position', 'rotation', 'scale', 'vertexBuffer', 'indexBuffer', 'userData', 'userDataReference', 'noteTracks', 'customParameters', 'subentities', 'manualLods', 'boneAttachments'], context.diagnostics, context.strict);
  for (const part of children(entity).filter(node => ['position', 'rotation', 'scale'].includes(node.nodeName))) {
    const fields = part.nodeName === 'rotation' ? ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w']
      : part.nodeName === 'scale' ? ['x', 'y', 'z', 'factor'] : ['x', 'y', 'z'];
    unsupportedAttributes(part, fields, context.diagnostics, context.strict);
    const leaves = part.nodeName === 'rotation' ? ['axis', 'angle'] : [];
    unsupported(part, leaves, context.diagnostics, context.strict);
    for (const leaf of children(part).filter(node => leaves.includes(node.nodeName))) {
      unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], context.diagnostics, context.strict);
      unsupported(leaf, [], context.diagnostics, context.strict);
    }
  }
  for (const block of children(entity, 'boneAttachments')) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    unsupported(block, ['boneAttachment'], context.diagnostics, context.strict);
  }
  const holder = transform(entity, new THREE.Group(), context.sceneDialect || 'ogremax');
  renderFlags(entity, holder, context);
  objectData(entity, holder, context);
  return { bufferPolicies: bufferPolicies(entity, context), overrides: subentityOverrides(entity, context),
    manualOverrides: manualLODOverrides(entity, context), skeletonBlendMode: entitySkeletonBlendMode(entity, context) };
}

/**
 * Decode an explicit geometry manager's temporary entity without resource work.
 * OgreMax reads its transform, mesh string and subentity vector, not ordinary
 * entity flags, hardware-buffer policies or attachment payloads. Existing graph
 * application-data extensions remain validated; attachment container names are
 * checked but their ignored payloads do not become setters or dependencies.
 * This shares the previous late reduced validation, not a new ordinary grammar
 * imposed on manager members. Resource mesh requirements remain creation-time.
 * @param {Element} entity - Selected static/instanced manager member.
 * @param {object} context - Source dialect and diagnostic policy.
 * @returns {{bufferPolicies: null, overrides: Element[]}} Sparse selected slots.
 * @throws {OgreMaxError} For invalid selected TRS, subentities or data.
 * @internal
 */
export function validateBatchEntityDescription(entity, context) {
  const holder = transform(entity, new THREE.Group(), context.sceneDialect || 'ogremax');
  objectData(entity, holder, context);
  for (const block of children(entity, 'boneAttachments')) {
    unsupportedAttributes(block, [], context.diagnostics, context.strict);
    unsupported(block, ['boneAttachment'], context.diagnostics, context.strict);
  }
  return { bufferPolicies: null, overrides: subentityOverrides(entity, context) };
}
