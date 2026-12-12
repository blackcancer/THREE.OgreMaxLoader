import { child, children } from './xml.js';
import { readCameraValues } from './scene.js';
import { readTargetValues } from './target-values.js';
import { sceneXMLGraph } from './scene-xml-graph.js';

/**
 * Preflight the active camera family before public resource/target effects.
 * Root cameras, recognized node/model/bone owners and cameras in the first
 * environment use the same CPU-only decoder as camera construction. Unknown
 * subtrees, later inactive environments and manager-member attachment trees
 * do not acquire camera effects. Model replacement selection runs beforehand.
 * Selected target vectors/spaces and required binding input validate here,
 * including DotScene's first-child values. Standalone camera grammar helpers
 * retain their deferred missing-input contract. Target names are intentionally not resolved here; finalized graph/world
 * transforms are required. Newly deferred definitions still decode on creation.
 * This stage validates the selected source values, not every unused DotScene
 * scalar, all XML families, runtime graph changes or GPU/device limits.
 * @param {Element} root - Scene or synthetic model scene, never mutated.
 * @param {object} context - Diagnostic policy and source dialect.
 * @param {'scene'|'model'} [sourceReader='scene'] - Camera constructor defaults.
 * @returns {WeakSet<Element>} Checked identities for exactly-once diagnostics.
 * @throws {OgreMaxError} Shared camera grammar/scalar/TRS/flag/data/target-input errors.
 * @internal
 */
export function validateCameras(root, context, sourceReader = 'scene') {
  const checked = new WeakSet();
  const dialect = context.sceneDialect || 'ogremax';
  const sources = Array.from(sceneXMLGraph(root, true), entry => entry.node);
  if (root.nodeName === 'scene') sources.push(...children(child(root, 'environment'), 'camera'));
  for (const node of sources) {
    if (node.nodeName !== 'camera') continue;
    readCameraValues(node, dialect, context, sourceReader);
    for (const target of children(node).filter(part => ['lookTarget', 'trackTarget'].includes(part.nodeName))) {
      readTargetValues(target, { ...context, diagnostics: [] }, true);
    }
    checked.add(node);
  }
  return checked;
}
