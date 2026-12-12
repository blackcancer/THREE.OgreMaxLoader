import { attemptResourceRestore } from './resource-lifecycle.js';

const controllers = new WeakMap();

/**
 * Clear owned target records, including aliased/transplanted model controllers.
 * Shared controller objects are emptied before deleting this root's registration;
 * no live pose is changed and stale aliases cannot resume target tracking.
 * @param {THREE.Object3D} root - Registered imported root.
 * @returns {void}
 * @internal
 */
export function disposeTargetLinks(root) {
  const stack = [controllers.get(root)], seen = new Set();
  while (stack.length) {
    const current = stack.pop();
    if (!current || seen.has(current)) continue;
    seen.add(current); stack.push(...current.nested);
    current.links.length = 0; current.nested.length = 0;
  }
  controllers.delete(root);
}

/**
 * Register the mutable binding records owned by one imported scene.
 * Records stay private and outside userData/JSON; names or XML cannot counterfeit
 * controller ownership. An aggregate includes nested model bindings without
 * adding their declarations to the host's source-name finalization loop.
 * @param {THREE.Object3D} root - Newly constructed imported scene.
 * @param {object[]} links - Owned target records, populated in source order.
 * @returns {void}
 * @internal
 */
export function registerTargetLinks(root, links) {
  controllers.set(root, { links, nested: [] });
}

/**
 * Share controller identity with the returned model root, not native clones.
 * @param {THREE.Object3D} model - Public model extracted from its synthetic scene.
 * @param {THREE.Scene} scene - Registered synthetic scene.
 * @returns {void}
 * @internal
 */
export function aliasTargetLinks(model, scene) {
  controllers.set(model, controllers.get(scene));
}

/**
 * Adopt target bindings when model creation reuses an existing scene node.
 * Like animation UUID retargeting, both controlled root and a resolved reference
 * to that root must become the instance node. Descendant bindings keep object
 * identity through prefix renaming and child moves. Nested controller aggregates
 * transfer too; no source declaration is replayed or resolved by stale names.
 * @param {THREE.Object3D} model - Registered model whose children will be adopted.
 * @param {THREE.Object3D} instance - Existing destination node; template TRS is ignored.
 * @param {THREE.Scene} host - Registered destination scene.
 * @returns {void}
 * @internal
 */
export function transplantTargetLinks(model, instance, host) {
  const controller = controllers.get(model), stack = [controller];
  while (stack.length) {
    const current = stack.pop();
    for (const link of current.links) {
      if (link.object === model) link.object = instance;
      if (link.target === model) link.target = instance;
    }
    stack.push(...current.nested);
  }
  controllers.get(host).nested.push(controller);
}

/**
 * Apply already-bound target directives after final host assembly.
 * Dependency models resolve their local names but defer setters until adoption;
 * one-shot local look directives must not rotate twice. Templates' root TRS
 * cannot participate after NO_INITIAL_TRANSFORMATION-style root reuse. Nested
 * controllers precede their host's declarations, so a host directive can
 * overwrite a template-root directive. OgreMax resolves all one-shot looks
 * before registering tracking; one object owns only its last track setter.
 * First public tracking evaluation follows all looks, never stale setters.
 * @param {THREE.Object3D} root - Registered finalized host scene/model scene.
 * @param {boolean} [apply=true] - False resolves effective setters without applying poses for dependency templates.
 * @returns {void}
 * @throws {Error} Invalid final world-space target math.
 * @internal
 */
export function applyTargetLinks(root, apply = true) {
  const links = [];
  const visit = controller => {
    for (const nested of controller.nested) visit(nested);
    links.push(...controller.links);
  };
  visit(controllers.get(root));
  const tracking = new Map();
  for (const link of links) if (link.node.nodeName === 'trackTarget') tracking.set(link.object, link);
  for (const link of links) link.activeTracking = tracking.get(link.object) === link;
  if (!apply) return;
  for (const link of links) if (link.node.nodeName === 'lookTarget') link.update();
  for (const link of links) if (link.activeTracking) link.update();
}

/**
 * Execute ordered target/controller updates with scoped orientation rollback.
 * Sequential dependency semantics are retained: later links see earlier poses.
 * If a later target or nested controller throws, every controlled orientation
 * is restored, including earlier successful links. Derived matrix caches refresh
 * only after all poses are restored. Binding/reference/effective-setter records
 * also restore on failed re-finalization. Animation clocks/TRS have their own outer
 * transaction. Each binding field, orientation and cache refresh is attempted
 * independently; secondary E_RESTORE diagnostics never mask the initial error.
 * Adapter callbacks, dispatched events and arbitrary application
 * mutations are not undone. Registered roots are required; native clone/JSON
 * rehydration is deliberately not inferred from copied userData functions.
 * @param {THREE.Object3D} root - Registered scene or extracted model.
 * @param {function():void} update - Ordered local/nested controller work.
 * @returns {void}
 * @throws {Error} Original update error after restoring controlled orientations.
 * @internal
 */
export function withTargetRollback(root, update) {
  const previous = new Map(), bindings = [], stack = [controllers.get(root)];
  while (stack.length) {
    const current = stack.pop();
    for (const link of current.links) {
      if (!previous.has(link.object)) previous.set(link.object, link.object.quaternion.clone());
      bindings.push([link, link.target, link.update, link.activeTracking]);
    }
    stack.push(...current.nested);
  }
  try { update(); }
  catch (error) {
    for (const [link, target, setter, active] of bindings) {
      for (const [key, value] of [['target', target], ['update', setter], ['activeTracking', active]]) {
        attemptResourceRestore(root, () => { link[key] = value; });
      }
    }
    for (const [object, quaternion] of previous) attemptResourceRestore(root, () => object.quaternion.copy(quaternion));
    for (const object of previous.keys()) attemptResourceRestore(root, () => object.updateWorldMatrix(true, false));
    throw error;
  }
}
