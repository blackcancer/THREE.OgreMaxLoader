import { check } from './xml.js';
import { nodeAnimation } from './scene-animations.js';

const libraries = new WeakMap();

/**
 * Select the source-ordered node-animation creation stream for a scene.
 * Private records never mutate the source DOM or serialize original graph
 * pointers into application data.
 * @param {THREE.Object3D} root - Scene library owner.
 * @returns {object[]} Mutable owner-local creation stream.
 * @internal
 */
function stream(root) {
  if (!libraries.has(root)) libraries.set(root, []);
  return libraries.get(root);
}

/**
 * Record a validated ordinary scene declaration at its XML creation position.
 * Existing construction still validates/constructs local clips; final async
 * assembly replays these descriptions with actual model library interactions.
 * @param {THREE.Object3D} root - Scene library owner.
 * @param {THREE.Object3D} target - Actual scene node owner.
 * @param {object} value - Owned CPU animation description.
 * @param {'ogremax'|'dotscene'} dialect - Ordinary scene creation rule.
 * @returns {void}
 * @internal
 */
export function recordSceneAnimation(root, target, value, dialect) { stream(root).push({ kind: 'animation', target, value, dialect }); }

/**
 * Reserve a model's library creation before its host node children are visited.
 * The dependency assembler later fills entry.animations after prefix/UUID
 * adoption; source text caching does not share instance records or clips.
 * @param {THREE.Object3D} root - Scene library owner.
 * @param {object} entry - Mutable dependency record.
 * @param {THREE.Object3D} entry.parent - Actual model instance owner.
 * @param {THREE.AnimationClip[]} [entry.animations] - Filled by dependency assembly before replay.
 * @returns {void}
 * @internal
 */
export function recordSceneModel(root, entry) { stream(root).push({ kind: 'model', entry }); }

/**
 * Replay the assembled scene/model node-animation library in source XML order.
 * Scene-first names append scene tracks but suppress later model declarations.
 * Model-first names suppress later model declarations; an ordinary scene
 * declaration then rejects because the historical scene reader's private state
 * registry does not contain model-created states and OGRE rejects their second
 * creation. Both scene dialects reject the collision (DotScene already rejects
 * duplicate animation creation). This does not silently merge independent states.
 * With automatic states disabled, OgreMax appends later scene tracks to the
 * model-created library instead: no duplicate state is requested. First model
 * duration/interpolation/default flags remain descriptive clip metadata. DotScene
 * still rejects duplicate animation creation independently of state policy.
 * Native resource clips are retained without renaming/replaying them as nodes.
 * The runtime mixer has not been installed; failures belong to the public
 * resource transaction, not to a mutation of an already exposed graph.
 * @param {THREE.Object3D} root - Fully assembled scene/library owner.
 * @param {boolean} [createStates=true] - Operation-local automatic state policy.
 * @returns {void}
 * @throws {OgreMaxError} E_FORMAT for model-first scene state/name collisions.
 * @internal
 */
export function rebuildSceneAnimations(root, createStates = true) {
  const events = libraries.get(root);
  if (!events) return;
  const resources = root.animations.filter(clip => !clip.ogreState), modelNames = new Set();
  root.animations = [];
  /** Replay source creation events. @param {object[]} entries Owned event records. @returns {void} */
  const replay = entries => {
    for (const event of entries) {
      if (event.kind === 'model') {
        for (const clip of event.entry.animations) {
          if (!clip.ogreState || root.animations.some(existing => existing.name === clip.name)) continue;
          root.animations.push(clip); modelNames.add(clip.name);
        }
      } else {
        check(!createStates || !modelNames.has(event.value.name), `Scene animation state conflicts with model animation ${event.value.name}`);
        nodeAnimation(root, undefined, event.target, event.dialect, 'scene', event.value);
      }
    }
  };
  replay(events);
  root.animations.push(...resources);
}
