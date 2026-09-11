import * as THREE from 'three';
import { attr, bool, check, child, children, color, integer, metadata, number, required, transform, unsupported, vector } from './xml.js';
import { transformTracks } from './skeleton.js';

/**
 * Build scene objects and placeholders for entities awaiting external meshes.
 * Source metadata is preserved. Optional coordinate conversion resides on a parent group.
 * Dynamic tracking is updated through scene.userData.updateOgre().
 * @param {Element} node - Scene root.
 * @param {object} context - Conversion policy and material resolver.
 * @returns {object}
 * @throws {OgreMaxError} For invalid axes, units, targets or unsupported strict conversion.
 */
export function scene(node, context) {
  const result = new THREE.Scene();
  result.userData.ogre = metadata(node);
  const root = transform(child(node, 'nodes'), new THREE.Group());
  root.name = 'nodes';
  result.add(root);
  const axis = attr(node, 'upAxis', 'y').toLowerCase();
  check(['x', 'y', 'z'].includes(axis), 'Unknown up axis');
  result.up.set(+(axis === 'x'), +(axis === 'y'), +(axis === 'z'));
  const units = number(node, 'unitsPerMeter', 1);
  check(units > 0, 'unitsPerMeter must be positive');
  if (context.convertCoordinates) {
    const conversion = new THREE.Group();
    conversion.name = 'ogreCoordinates';
    conversion.quaternion.setFromUnitVectors(result.up, new THREE.Vector3(0, 1, 0));
    conversion.scale.setScalar(1 / units);
    result.add(conversion);
    conversion.add(root);
    result.up.set(0, 1, 0);
  }
  const entities = [];
  const targetLinks = [];
  /**
   * Create and populate a recursive scene node.
   * @param {Element} source - Source node.
   * @param {THREE.Object3D} parent - Destination parent.
   * @returns {THREE.Group}
   */
  function visit(source, parent) {
    const object = transform(source, new THREE.Group());
    object.name = attr(source, 'name');
    object.visible = bool(source, 'visibility', bool(source, 'visible', true));
    object.userData.ogre = metadata(source);
    parent.add(object);
    /**
     * Dispatch direct node content, animation and user properties.
     * @param {Element} source - Source node.
     * @param {THREE.Object3D} parent - Destination object.
     * @returns {void}
     * @throws {OgreMaxError} For invalid child data.
     */
    contents(source, object);
    return object;
  }
  function contents(source, parent) {
    unsupported(source, ['node', 'entity', 'light', 'camera', 'plane', 'billboardSet', 'position', 'rotation', 'scale', 'userData', 'animations', 'lookTarget', 'trackTarget'], context.diagnostics, context.strict);
    for (const n of children(source)) {
      switch (n.nodeName) {
        case 'node': visit(n, parent); break;
        case 'entity': {
          const holder = transform(n, new THREE.Group());
          holder.name = attr(n, 'name');
          holder.visible = bool(n, 'visible', true);
          holder.userData.ogre = metadata(n);
          parent.add(holder);
          entities.push({ node: n, parent: holder });
          break;
        }
        case 'light': parent.add(light(n)); break;
        case 'camera': parent.add(camera(n)); break;
        case 'plane': parent.add(plane(n, context)); break;
        case 'billboardSet': parent.add(billboards(n, context)); break;
        case 'lookTarget':
        case 'trackTarget': targetLinks.push({ node: n, object: parent }); break;
        case 'animations':
          for (const a of children(n, 'animation')) {
            const length = number(a, 'length', NaN);
            result.animations.push(new THREE.AnimationClip(required(a, 'name'), length, transformTracks(a, parent, length, true)));
          }
          break;
        case 'userData':
          for (const p of children(n, 'property')) {
            const name = required(p, 'name');
            const type = attr(p, 'type', 'str');
            let value = required(p, 'data');
            if (type === 'bool') value = bool(p, 'data');
            if (type === 'float' || type === 'int') value = number(p, 'data');
            Object.defineProperty(parent.userData, name, { value, enumerable: true, configurable: true });
          }
          break;
      }
    }
  }
  for (const n of children(child(node, 'nodes'), 'node')) visit(n, root);
  for (const n of children(node, 'light')) root.add(light(n));
  for (const n of children(node, 'camera')) root.add(camera(n));
  /**
   * Apply ambient lighting, scene background and supported fog.
   * @param {Element|undefined} node - Environment definition.
   * @param {THREE.Scene} result - Mutable destination scene.
   * @param {object} context - Strictness and diagnostics.
   * @returns {void}
   * @throws {OgreMaxError} For unsupported fog or strict environment features.
   */
  environment(child(node, 'environment'), result, context);
  unsupported(node, ['nodes', 'environment', 'externals', 'light', 'camera', 'userData'], context.diagnostics, context.strict);
  result.updateMatrixWorld(true);
  const updates = [];
  for (const link of targetLinks) {
    const name = attr(link.node, 'nodeName');
    const target = name ? result.getObjectByName(name) : null;
    check(!name || target, `Unknown target ${name}`, 'E_RANGE');
    const space = attr(link.node, 'relativeTo', 'parent');
    check(['local', 'parent', 'world'].includes(space), 'Unknown target coordinate space');
    const directionNode = child(link.node, 'localDirection');
    const localDirection = directionNode ? vector(directionNode) : new THREE.Vector3(0, 0, -1);
    check(localDirection.lengthSq() > 0, 'Zero target local direction');
    const correction = new THREE.Quaternion().setFromUnitVectors(localDirection.normalize(), new THREE.Vector3(0, 0, -1));
    const update = () => {
      const position = target ? target.getWorldPosition(new THREE.Vector3()) : vector(child(link.node, 'position'));
      if (!target && space !== 'world') {
        const frame = space === 'local' ? link.object : link.object.parent;
        frame.localToWorld(position);
      }
      position.add(vector(child(link.node, 'offset')));
      const worldPosition = link.object.getWorldPosition(new THREE.Vector3());
      const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(worldPosition, position, link.object.up)).multiply(correction);
      quaternion.premultiply(link.object.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
      link.object.quaternion.copy(quaternion);
    };
    update();
    if (link.node.nodeName === 'trackTarget') updates.push(update);
  }
  result.userData.updateOgre = () => { for (const update of updates) update(); };
  return { root: result, entities };
}

/**
 * Create a native point, directional, spot or rectangular light.
 * Spotlight angles are full cone angles in radians. Exact OGRE attenuation coefficients
 * are retained in metadata; the native Three.js lighting model is used.
 * @param {Element} node - Light definition.
 * @returns {THREE.Light}
 * @throws {OgreMaxError} For unknown types or invalid cone angles.
 */
export function light(node) {
  const type = attr(node, 'type', 'point');
  const types = { point: THREE.PointLight, directional: THREE.DirectionalLight, spot: THREE.SpotLight, rect: THREE.RectAreaLight };
  check(type in types, `Unknown light ${type}`);
  const result = new types[type](color(child(node, 'colourDiffuse')), number(node, 'powerScale', 1));
  result.name = attr(node, 'name');
  result.visible = bool(node, 'visible', true);
  result.castShadow = bool(node, 'castShadows', true);
  transform(node, result);
  const attenuation = child(node, 'lightAttenuation');
  result.distance = number(attenuation, 'range');
  result.userData.ogre = metadata(node);
  if (type === 'spot') {
    const range = child(node, 'lightRange');
    const outer = number(range, 'outer', Math.PI / 4);
    const inner = number(range, 'inner', Math.PI / 6);
    check(outer > 0 && outer <= Math.PI && inner >= 0 && inner <= outer, 'Invalid spotlight cone');
    result.angle = outer / 2;
    result.penumbra = 1 - inner / outer;
  }
  if (type === 'rect') {
    const size = child(node, 'lightSourceSize');
    result.width = number(size, 'width', 1); result.height = number(size, 'height', 1);
  }
  if (result.target) {
    result.target.position.copy(vector(child(node, 'normal')));
    if (result.target.position.lengthSq() === 0) result.target.position.z = -1;
    result.add(result.target);
  }
  return result;
}

/**
 * Build a perspective or orthographic camera with validated clipping.
 * fov uses radians; orthographic widths use source units.
 * @param {Element} node - Camera definition.
 * @returns {THREE.Camera}
 * @throws {OgreMaxError} For invalid projection, aspect ratio or clipping.
 */
export function camera(node) {
  const type = attr(node, 'projectionType', 'perspective');
  check(['perspective', 'orthographic'].includes(type), 'Unknown camera projection');
  const clip = child(node, 'clipping');
  const near = number(clip, 'near', 0.1), far = number(clip, 'far', 1000);
  check(near >= 0 && far > near, 'Invalid camera clipping');
  const aspect = number(node, 'aspectRatio', 1);
  check(aspect > 0, 'Invalid camera aspect ratio');
  const width = number(node, 'orthoWidth', 2);
  const result = type === 'perspective'
    ? new THREE.PerspectiveCamera(number(node, 'fov', Math.PI / 4) * 180 / Math.PI, aspect, near, far)
    : new THREE.OrthographicCamera(-width / 2, width / 2, width / aspect / 2, -width / aspect / 2, near, far);
  result.name = attr(node, 'name');
  result.userData.ogre = metadata(node);
  return transform(node, result);
}

/**
 * Create an indexed plane with source-space normal/distance and tiled UVs.
 * @param {Element} node - Plane definition.
 * @param {object} context - Material resolver.
 * @returns {THREE.Mesh}
 * @throws {OgreMaxError} For a zero normal or missing material.
 */
export function plane(node, context) {
  const g = new THREE.PlaneGeometry(number(node, 'width', 1), number(node, 'height', 1), integer(node, 'xSegments', 1), integer(node, 'ySegments', 1));
  const normal = vector(child(node, 'normal'));
  check(normal.lengthSq() > 0, 'Zero plane normal');
  normal.normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal));
  const position = normal.multiplyScalar(-number(node, 'distance'));
  g.translate(position.x, position.y, position.z);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * number(node, 'uTile', 1), uv.getY(i) * number(node, 'vTile', 1));
  const result = new THREE.Mesh(g, context.material(attr(node, 'material')));
  result.name = attr(node, 'name');
  result.userData.ogre = metadata(node);
  return result;
}

/**
 * Build independently sized and coloured point billboards as native sprites.
 * @param {Element} node - Billboard-set definition.
 * @param {object} context - Material resolver.
 * @returns {THREE.Group}
 * @throws {OgreMaxError} For unsupported oriented modes or unresolved materials.
 */
export function billboards(node, context) {
  const result = new THREE.Group();
  result.name = attr(node, 'name');
  result.userData.ogre = metadata(node);
  check(attr(node, 'type', 'point') === 'point', 'Oriented billboards require adaptation', 'E_UNSUPPORTED');
  const source = context.material(attr(node, 'material'));
  for (const n of children(node, 'billboard')) {
    const material = new THREE.SpriteMaterial({ map: source.map, color: child(n, 'colourDiffuse') ? color(child(n, 'colourDiffuse')) : source.color });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(vector(child(n, 'position')));
    sprite.scale.set(number(n, 'width', number(node, 'width', 10)), number(n, 'height', number(node, 'height', 10)), 1);
    result.add(sprite);
  }
  return result;
}

export function environment(node, result, context) {
  const ambient = child(node, 'colourAmbient'), background = child(node, 'colourBackground');
  if (ambient) result.add(new THREE.AmbientLight(color(ambient)));
  if (background) result.background = color(background);
  const fog = child(node, 'fog');
  const mode = attr(fog, 'mode', 'none');
  if (mode === 'linear') result.fog = new THREE.Fog(color(child(fog, 'colourDiffuse')), number(fog, 'linearStart'), number(fog, 'linearEnd', 1));
  else if (mode === 'exp2') result.fog = new THREE.FogExp2(color(child(fog, 'colourDiffuse')), number(fog, 'expDensity', 0.001));
  else check(mode === 'none', `Unsupported fog ${mode}`, 'E_UNSUPPORTED');
  unsupported(node, ['colourAmbient', 'colourBackground', 'fog', 'clipping'], context.diagnostics, context.strict);
}
