import { coordinateFrame } from './camera.js';
import { setViewOrder } from './view-order.js';
import * as THREE from 'three';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { registerPassDecorator } from './material-passes.js';
import { attr, bool, check, child, children, color, integer, metadata, number, rotation, transform, transformVector, unsupported, unsupportedAttributes } from './xml.js';
import { objectData } from './object-data.js';
import { drawableFlags, readMovableMask, renderFlags } from './render-flags.js';
import { sortDot, updateOgreTransparency } from './extremes.js';
import { registerBillboardFacing, billboardCameraFrame, billboardAxes, billboardVertexBasis } from './billboard-frame.js';
import { packedRGBA } from './packed-colour.js';

/** Retained source construction fields, not caller-editable metadata. @internal */
const sourceFrames = new WeakMap();

/**
 * Order one XML billboard set before Three.js builds its render list. OGRE sorts
 * camera-facing sets along the view direction and accurate/perpendicular sets
 * by squared camera distance, both back-to-front. The mode is serializable so
 * model instances remain sortable after graph cloning or reparenting.
 * @param {THREE.Group} set - Billboard set returned by billboards().
 * @param {THREE.Camera} camera - Camera for this render pass.
 * @returns {void}
 */
export function updateBillboardSort(set, camera) {
  const mode = set.userData.ogreBillboardSort;
  if (!mode) return;
  const source = set.children.some(quad => sourceFrames.has(quad));
  const inverse = source ? null : set.matrixWorld.clone().invert();
  const frame = source ? billboardCameraFrame(set, camera) : null;
  const position = frame ? frame.position : camera.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
  const backward = frame ? frame.direction.clone().negate() : camera.getWorldDirection(new THREE.Vector3()).transformDirection(inverse).negate();
  const ordered = set.children.map((quad, index) => {
    const point = quad.position;
    let key;
    if (!source) key = mode === 'distance' ? -point.distanceToSquared(position) : point.dot(backward);
    else if (mode === 'distance') {
      // The source subtracts local Real coordinates before squaring. Rounding
      // only the final scalar can reverse near ties between moving quads.
      const f = Math.fround;
      const x = f(f(position.x) - f(point.x)), y = f(f(position.y) - f(point.y)), z = f(f(position.z) - f(point.z));
      key = -sortDot(x, y, z, x, y, z);
    } else key = sortDot(backward.x, backward.y, backward.z, point.x, point.y, point.z);
    check(Number.isFinite(key), 'Billboard sort key overflows', 'E_RUNTIME');
    return { quad, index, key };
  });
  ordered.sort((a, b) => a.key - b.key || a.index - b.index);
  for (let i = 0; i < ordered.length; i++) {
    setViewOrder(ordered[i].quad, Math.floor(ordered[i].quad.renderOrder) + (i + 1) / (ordered.length + 1));
  }
}

/**
 * Give every quad in a non-individually-culled set the same conservative
 * set-local bound. Three.js tests Mesh bounds, not Group bounds. The factor
 * sqrt(3) bounds an arbitrary affine ancestor's operator norm by its largest
 * column length, which is the scale used by Three.js Sphere.applyMatrix4().
 * Refresh after changing billboard positions or scales at runtime.
 * With a camera, source raw axes expand bounds before native render-list culling;
 * individual quads use the same guard by default. In ogre1.8 mode their
 * sphere uses the selected dimensions in scene units without parent scale.
 * No camera uses an identity source frame, retaining the prior DotScene policy.
 * @param {THREE.Group} set - XML billboard set.
 * @param {THREE.Camera} [camera] - Current view, including a reflected RTT camera.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for a singular/nonfinite source camera frame.
 */
export function updateBillboardBounds(set, camera) {
  const group = set.userData.ogreBillboardGroupCull;
  if (!group && !camera) return;
  if (!set.children.length) return;
  if (!group && set.userData.ogreBillboardLegacy) {
    const unit = coordinateFrame(set)?.userData.ogreUnitScale ?? 1;
    for (const quad of set.children) {
      quad.updateWorldMatrix(true, false);
      const scale = quad.matrixWorld.getMaxScaleOnAxis();
      quad.frustumCulled = scale > 0;
      if (scale > 0) {
        const radius = unit * Math.max(Math.abs(quad.scale.x), Math.abs(quad.scale.y));
        quad.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius / scale);
      }
    }
    return;
  }
  const frame = camera && set.children.some(quad => sourceFrames.has(quad)) ? billboardCameraFrame(set, camera)
    : { orientation: new THREE.Quaternion(), position: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, -1) };
  const growth = new Map();
  for (const quad of set.children) {
    const definition = sourceFrames.get(quad);
    const axes = definition ? billboardAxes(definition, frame, quad.position) : null;
    growth.set(quad, axes ? axes.x.length() + axes.y.length() : 1);
  }
  if (!group) {
    for (const quad of set.children) if (sourceFrames.has(quad)) {
      quad.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), quad.userData.ogreBillboardPivotRadius * growth.get(quad) * Math.sqrt(3));
    }
    return;
  }
  const minimum = new THREE.Vector3(Infinity, Infinity, Infinity);
  const maximum = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const quad of set.children) {
    minimum.min(quad.position);
    maximum.max(quad.position);
  }
  const center = minimum.add(maximum).multiplyScalar(0.5);
  let radius = 0;
  for (const quad of set.children) radius = Math.max(radius, quad.position.distanceTo(center) + quad.userData.ogreBillboardPivotRadius * growth.get(quad) * Math.max(Math.abs(quad.scale.x), Math.abs(quad.scale.y)));
  for (const quad of set.children) {
    const smallest = Math.min(Math.abs(quad.scale.x), Math.abs(quad.scale.y), Math.abs(quad.scale.z));
    // A singular user-edited transform cannot map the set origin into this
    // mesh's local space. Disable culling instead of risking a false negative.
    quad.frustumCulled = smallest > 0;
    if (smallest > 0) {
      quad.geometry.boundingSphere = new THREE.Sphere(
        new THREE.Vector3((center.x - quad.position.x) / quad.scale.x, (center.y - quad.position.y) / quad.scale.y, (center.z - quad.position.z) / quad.scale.z),
        radius * Math.sqrt(3) / smallest
      );
    }
  }
}

/**
 * Refresh XML billboard ordering and group bounds in any caller-owned graph before
 * `renderer.render(scene, camera)`. Imported OgreMax scenes do this automatically;
 * call this helper when an imported model is placed under a different
 * application-created Scene, whose own onBeforeRender hook is independent.
 * Parent and child world matrices are updated, so reparenting and live model
 * motion are reflected without modifying application materials or the camera.
 * Transparent sets and their pass streams are also ranked with other transparent
 * renderables in the enclosing graph, preserving each XML queue/priority.
 * @param {THREE.Object3D} root - Imported model or enclosing application graph.
 * @param {THREE.Camera} camera - Camera used in the immediately following render.
 * @returns {void}
 * @throws {OgreMaxError} E_RUNTIME for a missing or invalid graph/camera.
 */
export function updateOgreBillboards(root, camera) {
  check(root?.isObject3D && camera?.isCamera, 'Billboard update requires an Object3D and Camera', 'E_RUNTIME');
  root.updateWorldMatrix(true, true);
  root.traverse(object => {
    if (object.userData.ogreBillboardSort) updateBillboardSort(object, camera);
    if (object.userData.ogreBillboardQueryDimensions) updateBillboardBounds(object, camera);
  });
  updateOgreTransparency(root, camera);
}

/**
 * Diagnose misspelled rendering fields without treating application-data XML
 * as billboard geometry. The accepted set fields combine the published
 * OgreMax reader with the loader's explicit queue/transform extensions.
 * @param {Element} node - XML billboardSet to inspect.
 * @param {object} context - Diagnostics array and strict-mode policy.
 * @returns {void}
 * @throws {OgreMaxError} E_UNSUPPORTED for unknown fields in strict mode.
 */
export function validateBillboardXML(node, context) {
  const diagnostics = context.diagnostics, strict = context.strict;
  const validateRotation = source => {
    unsupportedAttributes(source, ['qx', 'qy', 'qz', 'qw', 'axisX', 'axisY', 'axisZ', 'angle', 'angleX', 'angleY', 'angleZ', 'order'], diagnostics, strict);
    unsupported(source, ['axis', 'angle'], diagnostics, strict);
    for (const part of children(source)) {
      if (part.nodeName === 'axis' || part.nodeName === 'angle') {
        unsupportedAttributes(part, part.nodeName === 'axis' ? ['x', 'y', 'z'] : ['value'], diagnostics, strict);
        unsupported(part, [], diagnostics, strict);
      }
    }
  };
  unsupportedAttributes(node, ['name', 'id', 'material', 'width', 'height', 'type', 'origin', 'rotationType', 'poolSize', 'autoExtendPool', 'cullIndividual', 'sort', 'accurateFacing', 'renderQueue', 'renderQueuePriority', 'renderingDistance', 'receiveShadows', 'castShadows', 'queryFlags', 'visibilityFlags', 'visible'], diagnostics, strict);
  unsupported(node, ['billboard', 'commonDirection', 'commonUpVector', 'userDataReference', 'userData', 'noteTracks', 'customParameters', 'position', 'translate', 'translation', 'rotation', 'rotate', 'scale'], diagnostics, strict);
  for (const item of children(node)) {
    if (['commonDirection', 'commonUpVector', 'position', 'translate', 'translation'].includes(item.nodeName)) {
      unsupportedAttributes(item, ['x', 'y', 'z'], diagnostics, strict);
      unsupported(item, [], diagnostics, strict);
    } else if (item.nodeName === 'scale') {
      unsupportedAttributes(item, ['x', 'y', 'z', 'factor'], diagnostics, strict);
      unsupported(item, [], diagnostics, strict);
    }
    if (item.nodeName === 'rotation' || item.nodeName === 'rotate') validateRotation(item);
    if (item.nodeName !== 'billboard') continue;
    unsupportedAttributes(item, ['id', 'name', 'width', 'height', 'rotation'], diagnostics, strict);
    unsupported(item, ['position', 'direction', 'rotation', 'colourDiffuse', 'texCoordRectangle'], diagnostics, strict);
    for (const field of children(item)) {
      const attributes = {
        position: ['x', 'y', 'z'], direction: ['x', 'y', 'z'],
        colourDiffuse: ['r', 'g', 'b', 'a'],
        texCoordRectangle: ['left', 'top', 'right', 'bottom']
      }[field.nodeName];
      if (attributes) {
        unsupportedAttributes(field, attributes, diagnostics, strict);
        unsupported(field, [], diagnostics, strict);
      }
      if (field.nodeName === 'rotation') validateRotation(field);
    }
  }
}

/**
 * Build OgreMax billboard quads, including point, oriented and perpendicular modes.
 * Facing is evaluated per draw camera, so nested transforms and multiple viewports
 * do not share stale orientation. Geometry and texture rotations are independent.
 * `cullIndividual` enables per-quad frustum testing with a pivot-centred sphere
 * inflated conservatively by default. The ogre1.8 mode uses the larger
 * selected dimension and retains the initial twenty-slot minimum pool.
 * Otherwise all quads share a conservative set bound for group-level culling.
 * Explicit colourDiffuse follows OgreMax LoadColor: omitted RGB channels are
 * zero, while an absent colour element leaves the source material unchanged.
 * OgreMax writes the final colour to normalized logical RGBA8 vertex data;
 * source material colour, opacity and blending remain independent. [0,1]
 * component validation precedes resources, including overwritten colours.
 * OgreMax repeats use the final position, rotation, colour, rectangle and
 * common-axis setters, validating every numeric setter before replacement.
 * DotScene keeps the first child of each family. OgreMax individual dimensions
 * apply only when both width and height are nonzero. A zero-area final texture
 * rectangle uses the full default UV range; negative extents mirror it.
 * poolSize=0 retains OGRE's initial 20-slot pool. Invalid pool sizes are checked
 * even when autoExtendPool=true; exhausted fixed pools fail with E_RANGE.
 * `sort` records OGRE's per-camera back-to-front mode; imported scenes refresh
 * the rank before each render. When disabled, XML order overrides Three.js's
 * automatic transparent-depth sort for multi-billboard sets.
 * Decoding creates CPU vectors/colours and a detached transform/data Group only;
 * no geometry, material, texture or caller material resolver is used. Returned
 * quad records are shared by public preflight and construction. Resource opacity
 * remains a later material-dependent guard, not a preflight guarantee.
 * Source direction magnitudes and raw rotation-to-angle semantics are retained;
 * DotScene keeps normalized directions and rotation compatibility. Camera axes
 * exclude parent scale; source spin rotates offsets about the negative quad
 * normal rather than multiplying a skewed basis by a Z-rotation matrix.
 * Default/selected dimensions stay positive finite Float32; selected positions
 * and final rotated UV corners must fit Float32. Source vector inputs follow
 * Float32/default decoding; scalar dimensions/UVs retain their existing policy.
 * arbitrary combined parent transforms retain their separate numerical gates.
 * @param {Element} node - billboardSet definition.
 * @param {object} context - Diagnostics, dialect and strict policy.
 * @returns {object} Detached set and owned quad records, modes, axes and flags.
 * @throws {OgreMaxError} For invalid modes, dimensions, axes, pool capacity or
 * unknown rendering XML fields when context.strict is enabled.
 */
export function readBillboardValues(node, context) {
  validateBillboardXML(node, context);
  const result = transform(node, new THREE.Group(), context.sceneDialect);
  result.name = attr(node, 'name');
  result.visible = bool(node, 'visible', true, context);
  objectData(node, result, context);
  const type = attr(node, 'type', 'point').toLowerCase();
  check(['point', 'orientedcommon', 'orientedself', 'perpendicularcommon', 'perpendicularself'].includes(type), 'Unknown billboard type');
  const origins = { center: [0.5, 0.5], left: [0, 0.5], centerleft: [0, 0.5], right: [1, 0.5], centerright: [1, 0.5], topleft: [0, 1], topcenter: [0.5, 1], topright: [1, 1], bottomleft: [0, 0], bottomcenter: [0.5, 0], bottomright: [1, 0] };
  const origin = origins[attr(node, 'origin', 'center').toLowerCase()];
  check(Array.isArray(origin), 'Unknown billboard origin');
  const rotationType = attr(node, 'rotationType', 'vertex').toLowerCase();
  check(['vertex', 'texcoord'].includes(rotationType), 'Unknown billboard rotation type');
  const definitions = children(node, 'billboard');
  const poolSize = integer(node, 'poolSize', 20);
  check(poolSize <= 0xffffffff, 'Billboard pool size exceeds 32 bits', 'E_RANGE');
  const legacy = context.sceneDialect !== 'dotscene' && context.configuration?.billboardMode === 'ogre1.8';
  if (legacy) result.userData.ogreBillboardLegacy = true;
  const capacity = legacy ? Math.max(20, poolSize) : poolSize || 20;
  check(bool(node, 'autoExtendPool', true, context) || definitions.length <= capacity, 'Billboard pool capacity exceeded', 'E_RANGE');
  const defaultWidth = number(node, 'width', 10), defaultHeight = number(node, 'height', 10);
  check(defaultWidth > 0 && defaultHeight > 0, 'Billboard dimensions must be positive');
  check([defaultWidth, defaultHeight].every(value => Math.fround(value) > 0 && Number.isFinite(Math.fround(value))), 'Billboard dimensions must remain positive finite Float32');
  result.userData.ogreBillboardQueryDimensions = [defaultWidth, defaultHeight];
  result.userData.ogreQueryFlags = readMovableMask(node, 'queryFlags', context) ?? 0xffffffff;
  const ogremax = context.sceneDialect !== 'dotscene';
  const readVector = field => transformVector(field, 0, context.sceneDialect || 'ogremax');
  const sources = (owner, name) => ogremax ? children(owner, name) : [child(owner, name)].filter(Boolean);
  const commonDirection = new THREE.Vector3(0, 0, 1), commonUp = new THREE.Vector3(0, 1, 0);
  for (const field of sources(node, 'commonDirection')) commonDirection.copy(readVector(field));
  for (const field of sources(node, 'commonUpVector')) commonUp.copy(readVector(field));
  const accurate = bool(node, 'accurateFacing', false, context);
  const cullIndividual = bool(node, 'cullIndividual', false, context);
  if (!cullIndividual) result.userData.ogreBillboardGroupCull = true;
  const sort = bool(node, 'sort', false, context);
  if (sort) result.userData.ogreBillboardSort = accurate || type.startsWith('perpendicular') ? 'distance' : 'direction';
  const records = [];
  for (const n of definitions) {
    const ownWidth = number(n, 'width'), ownHeight = number(n, 'height');
    check(ownWidth >= 0 && ownHeight >= 0, 'Negative billboard dimensions', 'E_RANGE');
    const ownDimensions = ownWidth !== 0 && ownHeight !== 0;
    const width = ogremax ? (ownDimensions ? ownWidth : defaultWidth) : (ownWidth || defaultWidth);
    const height = ogremax ? (ownDimensions ? ownHeight : defaultHeight) : (ownHeight || defaultHeight);
    check([width, height].every(value => Math.fround(value) > 0 && Number.isFinite(Math.fround(value))), 'Selected billboard dimensions must remain positive finite Float32');
    const direction = commonDirection.clone();
    for (const field of sources(n, 'direction')) {
      const value = readVector(field);
      if (type.endsWith('self')) direction.copy(value);
    }
    check(type === 'point' || direction.lengthSq() > 0, 'Zero billboard direction');
    if (!ogremax) direction.normalize();
    check(!type.startsWith('perpendicular') || new THREE.Vector3().crossVectors(commonUp, direction).lengthSq() > 0, 'Parallel billboard direction and up vector');
    const position = new THREE.Vector3();
    for (const field of sources(n, 'position')) position.copy(readVector(field));
    check(position.toArray().every(value => Number.isFinite(Math.fround(value))), 'Billboard position overflows Float32');
    let angle = number(n, 'rotation');
    for (const field of sources(n, 'rotation')) {
      const value = rotation(field, context.sceneDialect, !ogremax);
      angle = ogremax && value.x === 0 && value.y === 0 && value.z === 0 ? 0
        : 2 * Math.acos(THREE.MathUtils.clamp(value.w, -1, 1));
    }
    let left = 0, top = 0, right = 1, bottom = 1;
    for (const rectangle of sources(n, 'texCoordRectangle')) {
      left = number(rectangle, 'left'); top = number(rectangle, 'top');
      right = number(rectangle, 'right', ogremax ? 0 : 1); bottom = number(rectangle, 'bottom', ogremax ? 0 : 1);
      if (!ogremax) check(right >= left && bottom >= top, 'Inverted billboard texture rectangle');
    }
    if (ogremax && (right === left || bottom === top)) { left = top = 0; right = bottom = 1; }
    for (const u of [left, right]) for (const v of [top, bottom]) {
      const midU = (left + right) / 2, midV = (top + bottom) / 2;
      const output = rotationType === 'texcoord'
        ? [midU + (u - midU) * Math.cos(angle) - (v - midV) * Math.sin(angle), midV + (u - midU) * Math.sin(angle) + (v - midV) * Math.cos(angle)] : [u, v];
      check(output.every(value => Number.isFinite(Math.fround(value))), 'Billboard texture coordinates overflow Float32');
    }
    const colours = [];
    let colourBytes = [255, 255, 255, 255];
    for (const field of sources(n, 'colourDiffuse')) {
      const diffuse = color(field, 0), alpha = number(field, 'a', 1);
      check(alpha >= 0 && alpha <= 1, 'Billboard alpha outside [0,1]');
      if (ogremax) colourBytes = packedRGBA([...diffuse.toArray(), alpha], 'billboard colourDiffuse');
      colours.push({ diffuse, alpha });
    }
    if (ogremax && type.startsWith('perpendicular')) {
      const x = new THREE.Vector3().crossVectors(commonUp, direction);
      if (type === 'perpendicularself') x.normalize();
      const y = new THREE.Vector3().crossVectors(direction, x);
      check([...x, ...y].every(value => Number.isFinite(Math.fround(value))) &&
        Number.isFinite(Math.fround(width * x.length() + height * y.length())),
      'Billboard source offsets overflow Float32', 'E_RANGE');
    } else if (ogremax && type.startsWith('oriented')) {
      check(Number.isFinite(Math.fround(width + height * direction.length())), 'Billboard source offsets overflow Float32', 'E_RANGE');
    }
    records.push({ n, width, height, direction, position, angle, left, top, right, bottom, colours, colourBytes });
  }
  renderFlags(node, new THREE.Object3D(), context);
  return { result, type, origin, rotationType, commonUp, accurate, cullIndividual, sort, records };
}

/**
 * Build owned billboard geometry/materials from the shared CPU-only XML decoder.
 * Facing, sorting, pools, rectangles and source setter contracts are documented
 * on readBillboardValues. Material-dependent opacity validates only after the
 * caller resolves its resource. Native buffer JSON retains pivot/UV/RGBA data,
 * not a procedural primitive recipe. This does not reconstruct camera-facing
 * callbacks after native Object3D clone/JSON. No caller material is mutated.
 * @param {Element} node - billboardSet definition.
 * @param {object} context - Material resolver, allocation and diagnostic policy.
 * @param {object} [xmlContext=context] - Prechecked XML diagnostic context only; resources retain their original collector.
 * @returns {THREE.Group} Owned quads with per-camera facing hooks.
 * @throws {OgreMaxError} Invalid XML values or material-dependent opacity.
 */
export function billboards(node, context, xmlContext = context) {
  const { result, type, origin, rotationType, commonUp, accurate, cullIndividual, sort, records } = readBillboardValues(node, xmlContext);
  const source = context.material(attr(node, 'material'));
  const ogremax = xmlContext.sceneDialect !== 'dotscene';
  for (const { n, width, height, direction, position, angle, left, top, right, bottom, colours, colourBytes } of records) {
    // Publish buffer data, not procedural PlaneGeometry parameters: native JSON
    // reconstruction must retain XML pivot/UV edits and the source RGBA stream.
    const geometry = new THREE.BufferGeometry();
    context.allocated?.add(geometry);
    const primitive = new THREE.PlaneGeometry(1, 1);
    try { geometry.copy(primitive); } finally { primitive.dispose(); }
    geometry.translate(0.5 - origin[0], 0.5 - origin[1], 0);
    if (ogremax) geometry.setAttribute('color', new THREE.Uint8BufferAttribute(Array.from({ length: 4 }, () => colourBytes).flat(), 4, true));
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      let u = left + uv.getX(i) * (right - left), v = top + (1 - uv.getY(i)) * (bottom - top);
      if (rotationType === 'texcoord') {
        const midU = (left + right) / 2, midV = (top + bottom) / 2;
        const x = u - midU, y = v - midV;
        u = midU + x * Math.cos(angle) - y * Math.sin(angle);
        v = midV + x * Math.sin(angle) + y * Math.cos(angle);
      }
      uv.setXY(i, u, v);
    }
    const quad = new THREE.Mesh(geometry, source);
    /**
     * Bind OgreMax source RGBA vertex data without replacing pass colour/opacity
     * or selecting blending from alpha. Native Three.js materials multiply the
     * enabled colour attribute; adapted programs may consume it explicitly.
     * DotScene keeps the prior per-material colour/opacity compatibility path.
     * Private transform lineage prevents repeated Default/RTT decoration after
     * fog/lighting variants. Inputs/textures remain borrowed; each new material
     * is independently owned by the load or scoped scheme ledger.
     * @param {THREE.Material} input - Current selected pass.
     * @param {Set<THREE.Material>} [allocated] - Immediate ownership ledger.
     * @returns {THREE.Material} Decorated variant or already prepared input.
     */
    function decorate(input, allocated) {
      if (hasMaterialTransform(input, 'billboard-colour', quad)) return input;
      const material = cloneMaterial(input); allocated?.add(material);
      if (ogremax) { if (!material.isShaderMaterial) material.vertexColors = true; }
      else for (const { diffuse, alpha } of colours) {
        material.color = diffuse.clone();
        material.opacity = input.opacity * alpha;
      }
      check(material.opacity >= 0 && material.opacity <= 1, 'Billboard alpha outside [0,1]');
      if (!ogremax) material.transparent ||= material.opacity < 1;
      markMaterialTransform(material, 'billboard-colour', quad);
      return material;
    }
    registerPassDecorator(quad, decorate);
    quad.material = decorate(source, context.allocated);
    drawableFlags(node, quad, xmlContext);
    quad.name = attr(n, 'name');
    quad.position.copy(position);
    quad.scale.set(width, height, 1);
    quad.frustumCulled = true;
    const extentX = Math.max(origin[0], 1 - origin[0]);
    const extentY = Math.max(origin[1], 1 - origin[1]);
    quad.userData.ogreBillboardPivotRadius = Math.hypot(extentX, extentY);
    if (cullIndividual) {
      // The source pivot need not be the quad centre. Inflate for any camera-
      // facing orientation and for a possible sheared ancestor transform.
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(extentX, extentY) * Math.sqrt(3));
    }
    quad.userData.ogre = metadata(n);
    result.add(quad);
    const definition = { type, direction, up: commonUp, accurate };
    if (ogremax) sourceFrames.set(quad, definition);
    /**
     * Compute billboard world matrix immediately before Three.js computes model-view.
     * OgreMax retains source selective normalization and collapsed parallel
     * facing. DotScene keeps its deterministic orthogonal compatibility fallback.
     * @param {THREE.WebGLRenderer} renderer - Active renderer (unused).
     * @param {THREE.Scene} scene - Render scene (unused).
     * @param {THREE.Camera} camera - Active view camera.
     * @returns {void}
     */
    quad.onBeforeRender = (renderer, scene, camera) => {
      if (ogremax) {
        const axes = billboardAxes(definition, billboardCameraFrame(result, camera), quad.position);
        const basis = billboardVertexBasis(axes, rotationType === 'vertex' ? angle : 0);
        basis.scale(quad.scale).setPosition(quad.position);
        const world = new THREE.Matrix4().multiplyMatrices(result.matrixWorld, basis);
        check(world.elements.every(value => Number.isFinite(Math.fround(value))), 'Billboard world vertices overflow Float32', 'E_RUNTIME');
        quad.matrixWorld.copy(world);
        return;
      }
      const inverse = result.matrixWorld.clone().invert();
      const facing = accurate
        ? camera.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse).sub(quad.position).normalize()
        : new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).transformDirection(inverse);
      let y, z;
      if (type.startsWith('perpendicular')) { z = direction.clone().normalize(); y = commonUp.clone(); }
      else { z = facing; y = type === 'point' ? new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inverse) : direction.clone(); }
      const x = new THREE.Vector3().crossVectors(y, z);
      if (x.lengthSq() < 1e-12) {
        z = Math.abs(y.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        x.crossVectors(y, z);
      }
      x.normalize();
      if (type.startsWith('oriented')) { y.normalize(); z.crossVectors(x, y).normalize(); }
      else y = new THREE.Vector3().crossVectors(z, x).normalize();
      const basis = new THREE.Matrix4().makeBasis(x, y, z);
      if (rotationType === 'vertex') basis.multiply(new THREE.Matrix4().makeRotationZ(angle));
      basis.scale(quad.scale).setPosition(quad.position);
      quad.matrixWorld.multiplyMatrices(result.matrixWorld, basis);
    };
    if (ogremax) registerBillboardFacing(quad, quad.onBeforeRender);
  }
  // Three.js otherwise depth-sorts transparent quads even when OGRE's sort
  // switch is disabled. Reserve fractional priorities within the XML queue.
  if (!sort && result.children.length > 1) for (let i = 0; i < result.children.length; i++) {
    const quad = result.children[i];
    quad.renderOrder += (i + 1) / (result.children.length + 1);
  }
  updateBillboardBounds(result);
  return result;
}
