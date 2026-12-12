import * as THREE from 'three';
import { attr, bool, check, child, children, number, rotation, vector } from './xml.js';

/**
 * Decode source light values without native lights, GPU initialization or I/O.
 * The same reader serves public preflight and actual construction. OgreMax visits
 * repeated fields and folds light types case-insensitively. DotScene selects
 * the first field of each family. Scene rotations rotate the accumulated
 * direction in source order. A model's final normal wins over its rotation.
 * Nonempty
 * attenuation/cone attributes update preceding values, while empty attributes
 * inherit them as in the published OgreMax reader. Colours replace complete RGB.
 * Invalid earlier selected declarations still reject; ignored DotScene numeric
 * blocks retain their established selection contract. Full transform/application
 * data grammar and flags use their separate shared validators.
 *
 * Native GPU colour/intensity products must be finite Float32; rectangle sizes
 * must remain positive Float32. These are explicit local numerical guards, not
 * source quantization. Raw direction magnitude stays unquantized for shadows.
 * Rectangle unit vectors normalize scaled components, avoiding both reciprocal
 * overflow on subnormals and squared-length overflow on large finite normals.
 * Non-spot cone and non-rectangle size blocks retain source no-effect behavior.
 * Scene cones default to inner 30 degrees, outer 40 degrees, falloff 2; OgreMax
 * model parameters default to inner 40 degrees, outer 30 degrees, falloff 1.
 * Source setters allow inverted cones: their order is not an input error and
 * must not be sorted. Both angles remain subject to the local physical-domain
 * guard (inner in [0, PI], outer in (0, PI]). Real OgreMax exports can also
 * declare both angles as zero for an empty cone. DotScene keeps scene defaults even
 * with a model reader marker; public model loading forces OgreMax separately.
 * @param {Element} node - Immutable light definition.
 * @param {'ogremax'|'dotscene'} [dialect='ogremax'] - Repeated-field policy.
 * @param {'scene'|'model'} [sourceReader='scene'] - Select model direction/cone/falloff defaults; rectangle extensions stay -Z.
 * @param {object} [context] - Operation dialect and scene boolean policy.
 * @returns {object} Owned values: type, power, diffuse/specular RGB, raw direction,
 * optional rectangle unit direction, attenuation, native distance/hasDistance, cone/falloff
 * and rectangle width/height. Contribution defaults are diffuse/specular on,
 * ambient only off. No mutable caller references are retained.
 * @throws {OgreMaxError} E_FORMAT for unknown type, malformed/contradictory
 * scalars, invalid direction/cone/dimensions or GPU conversion overflow.
 * @see https://chinese.drivehq.com/folder/p4906403/1245180367.aspx
 * @see https://chinese.drivehq.com/folder/p4906403/1245194823.aspx
 * @internal
 */
export function readLightValues(node, dialect = 'ogremax', sourceReader = 'scene', context) {
  check(['scene', 'model'].includes(sourceReader), 'Unknown light source reader');
  const rawType = attr(node, 'type', 'point');
  const type = dialect === 'ogremax' ? rawType.toLowerCase() : rawType;
  check(['point', 'directional', 'spot', 'rect'].includes(type), `Unknown light ${type}`);
  const power = number(node, 'power', number(node, 'powerScale', 1));
  check(power >= 0 && Number.isFinite(Math.fround(power)), 'Light power must be nonnegative and GPU-representable');
  check(!node.hasAttribute('powerScale') || number(node, 'powerScale') === power, 'Conflicting light power attributes');
  const sources = name => dialect === 'dotscene' ? [child(node, name)].filter(Boolean) : children(node, name);
  const lightColour = source => {
    const value = ['r', 'g', 'b'].map(channel => number(source, channel));
    check(value.every(channel => Number.isFinite(Math.fround(channel)) && Number.isFinite(Math.fround(channel * power))), 'Light colour/radiance conversion overflow');
    return value;
  };
  let diffuse = [1, 1, 1], specular = [0, 0, 0];
  for (const source of sources('colourDiffuse')) diffuse = lightColour(source);
  for (const source of sources('colourSpecular')) specular = lightColour(source);
  const model = sourceReader === 'model' && dialect === 'ogremax';
  let direction = new THREE.Vector3(0, 0, model && type !== 'rect' ? 1 : -1), areaDirection;
  const parseDirection = normal => {
    const value = vector(normal);
    const length = Math.hypot(...value.toArray());
    check(length > 0 && Number.isFinite(length), 'Light direction must be finite and nonzero');
    return value;
  };
  if (dialect === 'ogremax' && type !== 'rect') {
    let order = new THREE.Quaternion(), hasNormal = false;
    for (const part of children(node)) {
      if (part.nodeName === 'normal') { direction = parseDirection(part); hasNormal = true; }
      else if (part.nodeName === 'rotation') {
        order = rotation(part, dialect);
        if (!model) direction.applyQuaternion(order);
      }
    }
    if (model && !hasNormal) direction.applyQuaternion(order);
    const length = Math.hypot(...direction.toArray());
    check(length > 0 && Number.isFinite(length), 'Light direction must be finite and nonzero');
  } else for (const normal of sources('normal')) {
    direction = parseDirection(normal);
    if (type === 'rect') {
      const scale = Math.max(...direction.toArray().map(Math.abs));
      areaDirection = new THREE.Vector3(direction.x / scale, direction.y / scale, direction.z / scale).normalize();
    }
  }
  const attenuation = { range: 100000, constant: 1, linear: 0, quadric: 0 };
  let distance = 0, hasDistance = false;
  for (const source of sources('lightAttenuation')) {
    for (const field of ['range', 'constant', 'linear']) if (attr(source, field) !== '') attenuation[field] = number(source, field);
    const quadric = attr(source, 'quadric'), quadratic = attr(source, 'quadratic');
    if (quadric !== '' && quadratic !== '') check(number(source, 'quadric') === number(source, 'quadratic'), 'Conflicting quadratic attenuation attributes');
    if (quadric !== '' || quadratic !== '') attenuation.quadric = number(source, quadric !== '' ? 'quadric' : 'quadratic');
    check(attenuation.range >= 0, 'Light range must be nonnegative');
    if (attr(source, 'range') !== '') { distance = attenuation.range; hasDistance = true; }
  }
  let outer = model ? Math.PI / 6 : THREE.MathUtils.degToRad(40), inner = model ? THREE.MathUtils.degToRad(40) : Math.PI / 6, falloff = model ? 1 : 2;
  if (type === 'spot') {
    for (const range of sources('lightRange')) {
      if (attr(range, 'outer') !== '') outer = number(range, 'outer');
      if (attr(range, 'inner') !== '') inner = number(range, 'inner');
      if (attr(range, 'falloff') !== '') falloff = number(range, 'falloff');
      const empty = dialect === 'ogremax' && outer === 0 && inner === 0;
      check((empty || outer > 0) && outer <= Math.PI && inner >= 0 && inner <= Math.PI && falloff >= 0 && Number.isFinite(Math.fround(falloff)), 'Invalid spotlight cone or falloff');
    }
  }
  let width = 1, height = 1;
  if (type === 'rect') for (const size of sources('lightSourceSize')) {
    width = number(size, 'width', 1); height = number(size, 'height', 1);
    check([width, height].every(value => value > 0 && Math.fround(value) > 0 && Number.isFinite(Math.fround(value))), 'Area light dimensions must be positive and GPU-representable');
  }
  const contributions = {
    diffuse: bool(node, 'affectDiffuse', true, context),
    specular: bool(node, 'affectSpecular', true, context),
    ambient: bool(node, 'ambientOnly', false, context)
  };
  return { type, power, diffuse, specular, direction, areaDirection, attenuation, distance, hasDistance, outer, inner, falloff, width, height, contributions };
}
