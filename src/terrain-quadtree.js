import * as THREE from 'three';
import { check } from './xml.js';

/**
 * Source-order terrain quadtree LOD/morph selection kernel.
 * Decoded nodes provide centre Vector3, bounds Box3, bounding radius, attached
 * boolean, baseLod integer, ascending height-error levels and zero/four children.
 * Nonleaves explicitly identify maxDeltaChild (0..3), as decoded from the source.
 * Topology and numeric data are copied without modifying decoder descriptors.
 * This kernel has no XML/renderer/binary I/O, geometry switching or shader hooks;
 * its eventual render binding must consume the selected lod and morphTarget.
 * It ports default half-radius distance, not optional ray-box distance.
 * @class
 */
export class TerrainQuadTree {
  #nodes = new Map();
  #states = new Map();
  #root;

  /**
   * Retain the current private cache map for an independent nested camera frame.
   * Plans clone this map and commit by replacement; restoring this reference
   * therefore cannot expose/mutate decoder nodes or copy caches through userData.
   * @returns {Function} Idempotent synchronous cache restoration.
   * @internal
   */
  captureState() {
    const states = this.#states; let restored = false;
    return () => { if (!restored) { restored = true; this.#states = states; } };
  }

  /**
   * Validate and snapshot a decoded tree without recursive constructor traversal.
   * Shared/cyclic nodes, invalid bounds/errors and incomplete child quartets fail.
   * @param {object} root - Root decoded terrain node.
   * @throws {OgreMaxError} E_ADAPTER for invalid decoded topology or numbers.
   */
  constructor(root) {
    this.#root = root;
    const pending = [root];
    while (pending.length) {
      const node = pending.pop();
      check(node && !this.#nodes.has(node), 'Shared or cyclic terrain quadtree node', 'E_ADAPTER');
      check(node.centre?.isVector3 && node.centre.toArray().every(Number.isFinite), 'Invalid terrain node centre', 'E_ADAPTER');
      check(node.bounds?.isBox3 && !node.bounds.isEmpty() && [...node.bounds.min.toArray(), ...node.bounds.max.toArray()].every(Number.isFinite), 'Invalid terrain node bounds', 'E_ADAPTER');
      check(Number.isFinite(node.radius) && node.radius >= 0, 'Invalid terrain node radius', 'E_ADAPTER');
      check(typeof node.attached === 'boolean' && Number.isSafeInteger(node.baseLod) && node.baseLod >= 0, 'Invalid terrain attachment/base LOD', 'E_ADAPTER');
      check(Array.isArray(node.levels) && node.levels.length > 0 && Array.from(node.levels).every((error, i) => Number.isFinite(error) && error >= 0 && (i === 0 || error >= node.levels[i - 1])), 'Invalid terrain height-error levels', 'E_ADAPTER');
      check(Number.isSafeInteger(node.baseLod + node.levels.length), 'Terrain morph target exceeds integer range', 'E_ADAPTER');
      check(Array.isArray(node.children) && (node.children.length === 0 || node.children.length === 4), 'Terrain nodes require zero or four children', 'E_ADAPTER');
      check(node.children.length === 0 || (Number.isInteger(node.maxDeltaChild) && node.maxDeltaChild >= 0 && node.maxDeltaChild < 4), 'Missing terrain maximum-delta child', 'E_ADAPTER');
      this.#nodes.set(node, { centre: node.centre.clone(), bounds: node.bounds.clone(), radius: node.radius, attached: node.attached, baseLod: node.baseLod, levels: [...node.levels], children: [...node.children], maxDeltaChild: node.maxDeltaChild });
      this.#states.set(node, { lod: -1, rendered: false, transition: 0, morphTarget: 0, levels: node.levels.map(() => ({ lastFactor: 0, lastDistance: 0 })) });
      pending.push(...node.children);
    }
  }

  /**
   * Plan and commit source LOD state for one camera/factor without rendering.
   * Eye, frustum and decoded bounds use the same terrain-source frame. Children
   * are visited first; partial quartets force absent siblings to their coarsest
   * LOD and transition 1, without rewriting their source self-or-child flag.
   * Culled parents leave descendant state/cache untouched, as the source does.
   * Root's final LOD is unconditional fallback. Other thresholds use strict `<`.
   * Morphing occupies the final quarter of the selected transition interval and
   * targets baseLod + selectedLod + 1. Disabled morphing retains prior parameters.
   * Transition caches reproduce default float-Real epsilon comparison, using
   * JavaScript arithmetic rather than claiming bit-exact float32 execution.
   * Every state/cache mutation is staged: arithmetic errors preserve the prior
   * frame. Returned snapshots cannot mutate the internal next-frame caches.
   * @param {THREE.Vector3} eye - Source-frame camera position.
   * @param {THREE.Frustum} frustum - Source-frame camera visibility volume.
   * Zero XML pixel error produces positive Infinity: zero-delta NaN transitions
   * do not select a level, and source std::min(1, NaN) morph clamping returns 1.
   * Finite negative factors retain their signed strict-comparison behavior.
   * @param {number} factor - Finite signed cFactor, or positive Infinity for zero error.
   * @param {boolean} morph - Whether the decoded terrain requires morphing.
   * @returns {Map<object, object>} Decoder node to lod/rendered/transition/target/cache snapshot.
   * @throws {OgreMaxError} For invalid inputs or unintended finite-factor overflow.
   */
  select(eye, frustum, factor, morph) {
    const plan = this.plan(eye, frustum, factor, morph);
    plan.commit();
    return plan.states;
  }

  /**
   * Prepare a selection without committing caches, for multi-page render scopes.
   * Renderer bindings commit only after every page's selection is valid. The
   * exposed states are copies, independent of the private commit closure.
   * @param {THREE.Vector3} eye - Source-frame camera position.
   * @param {THREE.Frustum} frustum - Source-frame visibility volume.
   * @param {number} factor - Finite signed cFactor, or positive Infinity.
   * @param {boolean} morph - Source material morph requirement.
   * @returns {{states: Map<object,object>, commit: function():void}} Validated plan.
   * @throws {OgreMaxError} For the same invalid inputs/arithmetic as select().
   */
  plan(eye, frustum, factor, morph) {
    check(eye?.isVector3 && eye.toArray().every(Number.isFinite), 'Invalid terrain LOD eye');
    check(frustum instanceof THREE.Frustum && frustum.planes.every(plane => [...plane.normal.toArray(), plane.constant].every(Number.isFinite)), 'Invalid terrain LOD frustum');
    check((Number.isFinite(factor) || factor === Infinity) && typeof morph === 'boolean', 'Invalid terrain LOD factor/morph policy');
    const states = new Map();
    for (const [node, state] of this.#states) states.set(node, { ...state, levels: state.levels.map(level => ({ ...level })) });
    const pending = [[this.#root, null, false]];
    while (pending.length) {
      const [node, parent, visited] = pending.pop();
      const definition = this.#nodes.get(node), state = states.get(node);
      if (!visited) {
        state.rendered = false;
        if (!frustum.intersectsBox(definition.bounds)) { state.lod = -1; continue; }
        pending.push([node, parent, true]);
        for (let i = definition.children.length - 1; i >= 0; i--) pending.push([definition.children[i], node, false]);
        continue;
      }
      const childCount = definition.children.filter(child => states.get(child).rendered).length;
      if (!definition.attached) { state.lod = -1; continue; }
      if (childCount > 0) {
        state.lod = -1; state.rendered = true;
        if (childCount < 4) for (const child of definition.children) {
          const childState = states.get(child), childDefinition = this.#nodes.get(child);
          if (!childState.rendered) {
            childState.lod = childDefinition.levels.length - 1;
            childState.transition = 1;
            childState.morphTarget = childState.lod + childDefinition.baseLod + 1;
          }
        }
        continue;
      }
      const distance = eye.distanceTo(definition.centre) - definition.radius * 0.5;
      check(Number.isFinite(distance), 'Terrain LOD distance overflows');
      state.lod = -1;
      for (let index = 0; index < definition.levels.length; index++) {
        if (!parent && index === definition.levels.length - 1) {
          state.lod = index; state.rendered = true; state.transition = 0;
        } else {
          const cache = state.levels[index];
          if (!(Math.abs(factor - cache.lastFactor) <= 2 ** -23)) {
            const transition = definition.levels[index] * factor;
            check(factor === Infinity || Number.isFinite(transition), 'Terrain LOD transition overflows');
            cache.lastFactor = factor; cache.lastDistance = transition;
          }
          if (distance < cache.lastDistance) {
            state.lod = index; state.rendered = true;
            if (morph) {
              let interval = cache.lastDistance;
              if (definition.children.length === 0) {
                if (index > 0) interval -= state.levels[index - 1].lastDistance;
              } else {
                const child = states.get(definition.children[definition.maxDeltaChild]);
                interval -= child.levels[child.levels.length - 1].lastDistance;
              }
              const value = 1 - (cache.lastDistance - distance) / (interval * 0.25);
              // std::min(1, value) compares value < 1: NaN keeps operand 1.
              state.transition = Math.max(0, value < 1 ? value : 1);
              state.morphTarget = index + definition.baseLod + 1;
            }
            break;
          }
        }
      }
    }
    return {
      states: new Map([...states].map(([node, state]) => [node, { ...state, levels: state.levels.map(level => ({ ...level })) }])),
      commit: () => { this.#states = states; }
    };
  }
}
