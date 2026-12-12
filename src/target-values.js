import * as THREE from 'three';
import { attr, check, child, children, unsupported, unsupportedAttributes, vector } from './xml.js';

/**
 * Decode a look/track target without resolving any graph name or changing poses.
 * OgreMax applies repeated vector setters in XML order; DotScene retains its
 * first-child selection. Every vector's grammar validates even when ignored.
 * OgreMax look relativeTo is case-insensitive and empty retains the parent
 * constructor default. DotScene retains its existing empty-space rejection.
 * Tracking never reads a
 * relativeTo setter. Cameras validate but do not use localDirection for aiming;
 * node local directions must have finite, nonzero squared length.
 * Required name-or-position syntax validates unless the standalone camera
 * grammar helper defers it; active scene preflight always requires it. Existence/world-space math
 * still needs the final graph. Explicit look position takes precedence over name.
 * @param {Element} node - lookTarget or trackTarget element; never mutated.
 * @param {object} context - Diagnostic policy and source dialect.
 * @param {boolean} [cameraTarget=false] - Camera's ignored local-direction rule.
 * @param {boolean} [requireInput=true] - Require binding input; false only for standalone camera grammar.
 * @returns {{name: string, tracking: boolean, space: string, explicit: THREE.Vector3|undefined, offset: THREE.Vector3, localDirection: THREE.Vector3}}
 * Owned vectors and source strings; no borrowed/native target is created.
 * @throws {OgreMaxError} For grammar, selected vectors, direction/space or
 * missing input syntax. Graph references remain a separate binding stage.
 * @internal
 */
export function readTargetValues(node, context, cameraTarget = false, requireInput = true) {
  const tracking = node.nodeName === 'trackTarget', dialect = context.sceneDialect || 'ogremax';
  const vectors = tracking ? ['offset', 'localDirection'] : ['position', 'localDirection'];
  unsupportedAttributes(node, tracking ? ['nodeName'] : ['nodeName', 'relativeTo'], context.diagnostics, context.strict);
  unsupported(node, vectors, context.diagnostics, context.strict);
  for (const part of children(node).filter(value => vectors.includes(value.nodeName))) {
    unsupportedAttributes(part, ['x', 'y', 'z'], context.diagnostics, context.strict);
    unsupported(part, [], context.diagnostics, context.strict);
  }
  const selected = dialect === 'dotscene' ? [child(node, tracking ? 'offset' : 'position'), child(node, 'localDirection')].filter(Boolean) : children(node);
  let explicit, offset = new THREE.Vector3(), localDirection = new THREE.Vector3(0, 0, -1);
  for (const part of selected) {
    if (part.nodeName === 'position' && !tracking) explicit = vector(part);
    else if (part.nodeName === 'offset' && tracking) offset = vector(part);
    else if (part.nodeName === 'localDirection') {
      localDirection = vector(part);
      check(cameraTarget || (Number.isFinite(localDirection.lengthSq()) && localDirection.lengthSq() > 0), 'Invalid target local direction');
    }
  }
  const name = attr(node, 'nodeName'), rawSpace = attr(node, 'relativeTo', 'parent');
  const space = tracking ? 'world' : dialect === 'ogremax' ? rawSpace.toLowerCase() || 'parent' : rawSpace;
  check(['local', 'parent', 'world'].includes(space), 'Unknown target coordinate space');
  if (requireInput) check(tracking ? name : explicit || name, 'Target nodeName or position is required', 'E_XML');
  return { name, tracking, space, explicit, offset, localDirection };
}
