import { modelScene } from './scene.js';
import { attachmentXML } from './attachment-xml.js';
import { validateSceneStructure } from './scene-structure.js';
import { validateLights } from './light-xml.js';
import { validateDrawables } from './drawable-xml.js';
import { validateCameras } from './camera-preflight.js';
import { validateEntities } from './entity-preflight.js';
import { validateNodeAnimations } from './node-animation-xml.js';
import { validateExternalXML } from './external-xml.js';

/**
 * Validate one replaced OgreMax movable with the shared CPU description readers.
 * An independently copied synthetic model preserves model defaults for every
 * light/camera/entity/plane/billboard/particle family, including nested selected
 * entity attachments. Replaced attachment grammar still validates; recognized
 * source edges alone contribute descriptions, never opaque lookalikes.
 * Attachment transforms are checked without resolving bone or target names.
 * Missing mesh/template references remain valid deferred descriptions: only a
 * final created object needs those resources. Numeric/data/flag/grammar errors
 * still reject, even when a later movable replaces this one.
 * No geometry, material, texture, native camera/light/shadow/controller, caller
 * resolver, factory, adapter or transport is allocated/invoked. CPU holders,
 * vectors, application-data values and detached DOM copies are temporary and
 * require no native disposal. A throwing native dispose listener cannot mask
 * description errors or interrupt cleanup because no disposable is created.
 * This is CPU conversion validation, not evidence of all historical format
 * fields, exporter versions or renderer/device semantics.
 * @param {Element} object - Replaced movable XML, never mutated.
 * @param {{diagnostics: object[], strict: boolean, configuration: object}} context - Diagnostic policy and captured billboard pool mode.
 * @returns {void}
 * @throws {OgreMaxError} From the shared description converters.
 */
export function validateModelMovable(object, context) {
  const document = object.ownerDocument;
  const root = document.createElement('model');
  root.appendChild(object.cloneNode(true));
  const temporary = { diagnostics: context.diagnostics, strict: context.strict,
    configuration: { billboardMode: context.configuration?.billboardMode },
    sceneDialect: 'ogremax', sceneBooleanMode: context.sceneBooleanMode,
    convertCoordinates: false, ogreMaxVersion: context.ogreMaxVersion };
  const source = attachmentXML(modelScene(root), temporary);
  validateSceneStructure(source, temporary);
  validateLights(source, temporary, 'model');
  validateDrawables(source, temporary);
  validateCameras(source, temporary, 'model');
  validateEntities(source, temporary, true);
  validateNodeAnimations(source, temporary, 'model');
  validateExternalXML(source, temporary);
}
