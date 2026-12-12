import { children, unsupported, unsupportedAttributes } from './xml.js';
import { readTargetValues } from './target-values.js';

const fields = {
  position: ['x', 'y', 'z'], translate: ['x', 'y', 'z'], translation: ['x', 'y', 'z'],
  normal: ['x', 'y', 'z'], scale: ['x', 'y', 'z', 'factor'], clipping: ['near', 'far'],
  rotation: ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w'],
  rotate: ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order', 'x', 'y', 'z', 'w']
};

/**
 * Validate camera XML field names before allocating a Three.js camera.
 * The published OgreMax scene/model readers define scalar camera settings,
 * clipping, position/rotation/normal, targets and application data. Existing
 * The 2011 reader pairs projectionType with orthoWidth and orthoHeight.
 * Transform aliases, scale and shared rotation forms are compatibility fields.
 * Every repeated nested block is checked, including overwritten vectors and
 * blocks ignored by DotScene's first-child numeric reader. Targets are checked
 * structurally here; selected target vectors are also parsed for malformed
 * numeric input, even in replaced model descriptions. No graph references or
 * orientation setters run here; finalize performs those operations. DotScene's
 * first-child numeric selection is retained. Missing target binding input stays
 * deferred for standalone camera helpers; active scene preflight requires it
 * before resource effects. Application-data grammar stays
 * with objectData. Diagnostic names are emitted exactly once for camera targets.
 * These grammar mistakes fail strictly before projection construction; permissive diagnostics
 * retain the offending source. The input DOM is never modified. With no
 * diagnostics collector, direct helper calls retain their existing behavior.
 * @param {Element} camera - Source camera definition.
 * @param {object} [context] - Optional diagnostics collector and strict policy.
 * @param {'ogremax'|'dotscene'} dialect - Numeric target reader dialect.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for strict unknown attributes/children;
 * E_FORMAT for malformed selected target-vector numbers or coordinate spaces.
 */
export function validateCameraXML(camera, context, dialect) {
  const diagnostics = context?.diagnostics;
  if (!diagnostics) return;
  const strict = context.strict;
  unsupportedAttributes(camera, ['name', 'id', 'type', 'projectionType', 'fov', 'aspectRatio', 'orthoWidth', 'orthoHeight', 'visible', 'queryFlags', 'visibilityFlags'], diagnostics, strict);
  unsupported(camera, [...Object.keys(fields), 'lookTarget', 'trackTarget', 'userData', 'userDataReference', 'noteTracks', 'customParameters'], diagnostics, strict);
  for (const part of children(camera)) {
    const attributes = Object.hasOwn(fields, part.nodeName) ? fields[part.nodeName] : undefined;
    if (attributes) {
      const rotation = ['rotation', 'rotate'].includes(part.nodeName);
      unsupportedAttributes(part, attributes, diagnostics, strict);
      unsupported(part, rotation ? ['axis', 'angle'] : [], diagnostics, strict);
      if (rotation) for (const leaf of children(part)) {
        if (!['axis', 'angle'].includes(leaf.nodeName)) continue;
        unsupportedAttributes(leaf, leaf.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], diagnostics, strict);
        unsupported(leaf, [], diagnostics, strict);
      }
    } else if (['lookTarget', 'trackTarget'].includes(part.nodeName)) {
      readTargetValues(part, { diagnostics, strict, sceneDialect: dialect }, true, false);
    }
  }
}
