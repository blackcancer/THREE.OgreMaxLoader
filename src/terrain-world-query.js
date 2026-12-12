import * as THREE from 'three';
import { check } from './xml.js';

const worlds = new WeakMap();
const finite = value => [value.x, value.y, value.z].every(Number.isFinite);
const round = Math.fround;
const gridSize = value => Number.isInteger(value) && value >= 3 && value <= 32769 && Number.isInteger(Math.log2(value - 1));

/**
 * Snapshot the full-resolution heightfield decoded from a legacy terrain file.
 * Samples run along +X within each row and +Z between rows. Heights are final
 * source-unit Y values, including the terrain file's vertical scale. Tiles
 * share their border samples. Neither render geometry nor LOD edits affect the
 * resulting query surface.
 * @param {object} data - Decoded legacy page descriptor.
 * @param {number} data.size - Page sample count per edge, 2^n+1.
 * @param {number} data.tileSize - Tile sample count per edge, 2^n+1.
 * @param {number} data.width - Page extent along +X, in source units.
 * @param {number} data.depth - Page extent along +Z, in source units.
 * @param {number[]|Float32Array} data.heights - Row-major source height samples.
 * @returns {object} Private grid with Float32 sample storage.
 * @throws {OgreMaxError} E_ADAPTER for invalid sizes, extents or samples.
 * @internal
 */
export function readTerrainHeightfield(data) {
  check(data && typeof data === 'object', 'Invalid terrain heightfield descriptor', 'E_ADAPTER');
  const { size, tileSize, width, depth, heights } = data;
  check(gridSize(size) && gridSize(tileSize) && tileSize <= size, 'Invalid terrain page or tile size', 'E_ADAPTER');
  check(Number.isFinite(width) && Number.isFinite(depth), 'Invalid terrain heightfield extents', 'E_ADAPTER');
  const cells = size - 1, tileCells = tileSize - 1;
  const stepX = round(round(width) / cells), stepZ = round(round(depth) / cells);
  check([width, depth, stepX, stepZ].every(value => Number.isFinite(round(value)) && round(value) > 0),
    'Invalid terrain heightfield extents', 'E_ADAPTER');
  check((Array.isArray(heights) || heights instanceof Float32Array) && heights.length === size * size,
    'Terrain heightfield needs one height per sample', 'E_ADAPTER');
  const samples = new Float32Array(heights.length);
  let maximum = -Infinity, magnitude = 0;
  for (let index = 0; index < heights.length; index++) {
    const value = heights[index];
    check(Number.isFinite(value) && Number.isFinite(round(value)), 'Invalid terrain sample height', 'E_ADAPTER');
    samples[index] = value;
    maximum = Math.max(maximum, samples[index]);
    magnitude = Math.max(magnitude, Math.abs(samples[index]));
  }
  // Allow for interpolation rounding when skipping ray steps above the grid.
  return { size, tileCells, tiles: cells / tileCells, width: round(cells * stepX), depth: round(cells * stepZ), stepX, stepZ,
    samples, ceiling: maximum + magnitude * 2 ** -18 };
}

/**
 * Register the independent world-geometry query state for a selected manager.
 * @param {THREE.Scene} scene - TerrainSceneManager graph.
 * @param {object} [context] - Import transaction responsible for teardown.
 * @returns {void}
 * @internal
 */
export function registerTerrainWorldQueries(scene, context) {
  worlds.set(scene, { holder: undefined, grid: undefined });
  context?.onDispose?.(() => worlds.delete(scene));
}

/**
 * Link the actual published terrain node and its final file's query payload.
 * Sync imports publish the node while leaving its external heightfield pending.
 * @param {THREE.Scene} scene - Registered terrain scene.
 * @param {THREE.Object3D} holder - Source terrain node in the Three.js graph.
 * @param {object} [grid] - Validated heightfield snapshot.
 * @returns {void}
 * @internal
 */
export function bindTerrainWorldQueries(scene, holder, grid) {
  const world = worlds.get(scene);
  world.holder = holder;
  world.grid = grid;
}

/**
 * Determine the first inclusive tile on a source axis. Tile endpoints use
 * the terrain vertex multiplication's Float32 rounding.
 * @param {number} coordinate - Rounded source coordinate within the page.
 * @param {number} step - Source interval between two tile borders.
 * @param {number} tiles - Count along the queried axis.
 * @returns {number} Index with shared borders assigned to the lower tile.
 * @internal
 */
function tileAt(coordinate, step, tiles) {
  let index = Math.min(tiles - 1, Math.max(0, Math.ceil(coordinate / step) - 1));
  if (index > 0 && coordinate <= round(index * step)) index--;
  else if (index < tiles - 1 && coordinate > round((index + 1) * step)) index++;
  return index;
}

/**
 * Evaluate a legacy tile's triangle height using the source Float32 arithmetic.
 * The upper-right and lower-left corners define the shared cell diagonal.
 * @param {object} grid - Local source grid.
 * @param {number} column - Tile X index.
 * @param {number} row - Tile Z index.
 * @param {number} x - Point X inside the tile.
 * @param {number} z - Point Z inside the tile.
 * @returns {number} Interpolated source Y height.
 * @internal
 */
function height(grid, column, row, x, z) {
  const { tileCells: stride, size, stepX, stepZ, samples } = grid;
  const minX = round(column * stride * stepX), maxX = round((column + 1) * stride * stepX);
  const minZ = round(row * stride * stepZ), maxZ = round((row + 1) * stride * stepZ);
  const xPoint = round(round(round(x - minX) / round(maxX - minX)) * stride);
  const zPoint = round(round(round(z - minZ) / round(maxZ - minZ)) * stride);
  const col = Math.min(stride - 1, Math.floor(xPoint));
  const line = Math.min(stride - 1, Math.floor(zPoint));
  const u = round(xPoint - col), v = round(zPoint - line);
  const offset = (row * stride + line) * size + column * stride + col;
  const nw = samples[offset], ne = samples[offset + 1], sw = samples[offset + size], se = samples[offset + size + 1];
  const midpoint = round(round(sw + ne) / 2);
  const onUpper = round(u + v) <= 1;
  const top = onUpper ? nw : round(midpoint + round(midpoint - se));
  const bottom = onUpper ? round(midpoint + round(midpoint - nw)) : se;
  const upper = round(round(top * round(1 - u)) + round(ne * u));
  const lower = round(round(sw * round(1 - u)) + round(bottom * u));
  const value = round(round(upper * round(1 - v)) + round(lower * v));
  if (Number.isFinite(value)) return value;
  // The actual triangle is bounded by the samples, even if the source's
  // intermediate extrapolated corner exceeds the Float32 range.
  return round(u + v <= 1 ? nw * (1 - u - v) + ne * u + sw * v
    : se * (u + v - 1) + ne * (1 - v) + sw * (1 - u));
}

/**
 * Find a run of successive Float32 increments within a single spacing interval.
 * Two equal deltas establish a stable increment, including round-to-even ties.
 * Stop before a power-of-two boundary or the tile or height limit; the caller
 * rechecks the next step with the original rounded addition.
 * @param {number} value - Current Float32 coordinate.
 * @param {number} increment - Source Float32 step.
 * @param {number} minimum - Lower extent allowed for the skip.
 * @param {number} maximum - Upper extent allowed for the skip.
 * @returns {{delta:number,steps:number}} Exact repeatable increment and run limit.
 * @internal
 */
function repeatedIncrement(value, increment, minimum, maximum) {
  const next = round(value + increment);
  const delta = next - value;
  if (delta === 0) return { delta, steps: Infinity };
  const lowerMagnitude = 2 ** Math.floor(Math.log2(Math.abs(value)));
  if (!lowerMagnitude || value === 0 || !Number.isFinite(next) ||
    Math.sign(next) !== Math.sign(value) ||
    Math.abs(next) < lowerMagnitude || Math.abs(next) >= 2 * lowerMagnitude ||
    round(next + increment) - next !== delta) return { delta, steps: 1 };
  const limit = delta > 0
    ? Math.min(maximum, value > 0 ? 2 * lowerMagnitude : -lowerMagnitude)
    : Math.max(minimum, value > 0 ? lowerMagnitude : -2 * lowerMagnitude);
  return { delta, steps: Math.max(1, Math.ceil((limit - value) / delta) - 1) };
}

/**
 * Advance an oblique ray through the original 1.7.4 tile walk. Each handoff
 * restarts the rounded direction toward the fixed segment endpoint. While
 * above every sample, blocks of identical Float32 steps may be skipped.
 * A stalled coordinate triple or a repeated tile entry terminates the walk.
 * @param {object} grid - Local source grid.
 * @param {THREE.Vector3} origin - Rounded page-space origin.
 * @param {THREE.Vector3} direction - Rounded page-space direction.
 * @param {number} tileX - First containing column.
 * @param {number} tileZ - First containing row.
 * @returns {THREE.Vector3|null} Independent first sample at or below terrain.
 * @throws {OgreMaxError} E_RANGE if the source endpoint or step overflows.
 * @internal
 */
function walkTerrain(grid, origin, direction, tileX, tileZ) {
  const { tiles, stepX, stepZ, tileCells, ceiling } = grid;
  const end = new THREE.Vector3(round(origin.x + round(direction.x * 100000)),
    round(origin.y + round(direction.y * 100000)), round(origin.z + round(direction.z * 100000)));
  check(finite(end), 'Terrain ray endpoint overflows Float32', 'E_RANGE');
  const point = origin.clone(), entries = new Set();
  const strideX = tileCells * stepX, strideZ = tileCells * stepZ;
  while (tileX >= 0 && tileX < tiles && tileZ >= 0 && tileZ < tiles) {
    const key = `${tileX},${tileZ},${point.x},${point.y},${point.z}`;
    if (entries.has(key)) return null;
    entries.add(key);
    const minX = round(tileX * strideX), maxX = round((tileX + 1) * strideX);
    const minZ = round(tileZ * strideZ), maxZ = round((tileZ + 1) * strideZ);
    let x = round(end.x - point.x), y = round(end.y - point.y), z = round(end.z - point.z);
    if (x === 0 && z === 0 && point.x >= minX && point.x <= maxX && point.z >= minZ && point.z <= maxZ &&
      point.y <= height(grid, tileX, tileZ, point.x, point.z)) return point;
    const length = round(Math.sqrt(round(round(round(x * x) + round(y * y)) + round(z * z))));
    check(Number.isFinite(length), 'Terrain ray step overflows Float32', 'E_RANGE');
    if (length > 1e-8) {
      const inverse = round(1 / length);
      x = round(x * inverse); y = round(y * inverse); z = round(z * inverse);
    }
    while (true) {
      const nextX = round(point.x + x), nextY = round(point.y + y), nextZ = round(point.z + z);
      const stalled = nextX === point.x && nextY === point.y && nextZ === point.z;
      point.set(nextX, nextY, nextZ);
      if (nextX < minX || nextX > maxX || nextZ < minZ || nextZ > maxZ) break;
      const surface = height(grid, tileX, tileZ, nextX, nextZ);
      if (nextY <= surface) return point;
      if (stalled) return null;
      const localCeiling = round(nextX + x) === nextX && round(nextZ + z) === nextZ ? surface : ceiling;
      if (point.y > localCeiling) {
        const a = repeatedIncrement(point.x, x, minX, maxX);
        const b = repeatedIncrement(point.y, y, localCeiling, Infinity);
        const c = repeatedIncrement(point.z, z, minZ, maxZ);
        const steps = Math.min(a.steps, b.steps, c.steps);
        if (!Number.isFinite(steps)) return null;
        if (steps > 1) point.set(point.x + steps * a.delta, point.y + steps * b.delta, point.z + steps * c.delta);
      }
    }
    if (point.x < minX && tileX > 0) tileX--;
    else if (point.z < minZ && tileZ > 0) tileZ--;
    else if (point.x > maxX && tileX + 1 < tiles) tileX++;
    else if (point.z > maxZ && tileZ + 1 < tiles) tileZ++;
    else return null;
  }
  return null;
}

/**
 * Dispatch the legacy vertical height query or the rounded oblique tile walk.
 * The Three.js bridge accepts nonunit vertical rays. Origins outside the
 * heightfield have no terrain surface.
 * @param {object} grid - Local source grid.
 * @param {THREE.Ray} ray - Original source direction and origin in page coordinates.
 * @returns {THREE.Vector3|null} Independent local intersection point.
 * @throws {OgreMaxError} E_RANGE for source coordinates outside Float32.
 * @internal
 */
function intersectTerrain(grid, ray) {
  const { tileCells, stepX, stepZ, tiles, width, depth } = grid;
  const { origin, direction } = ray;
  origin.set(round(origin.x), round(origin.y), round(origin.z));
  direction.set(round(direction.x), round(direction.y), round(direction.z));
  check(finite(origin) && finite(direction) && direction.lengthSq() > 0, 'Invalid Float32 terrain ray', 'E_RANGE');
  if (origin.x < 0 || origin.x > width || origin.z < 0 || origin.z > depth) return null;
  const tileX = tileAt(origin.x, tileCells * stepX, tiles);
  const tileZ = tileAt(origin.z, tileCells * stepZ, tiles);
  if (direction.x === 0 && direction.z === 0) {
    const y = height(grid, tileX, tileZ, origin.x, origin.z);
    if (direction.y < 0 ? y !== -1 && y <= origin.y : y >= origin.y) return origin.setY(y);
    return null;
  }
  return walkTerrain(grid, origin, direction, tileX, tileZ);
}

/**
 * Resolve one legacy world fragment independently of movable candidates. The
 * rendered terrain node supplies its current transform, including up axis and
 * unit conversion. The returned distance shares the public ray parameter used
 * by movable hits, so sorting remains consistent for nonunit directions.
 * @param {THREE.Scene} scene - Query scope selecting TerrainSceneManager.
 * @param {THREE.Ray} ray - Validated world ray snapshot.
 * @returns {{object: THREE.Object3D, type: string, distance: number, fragment: {type: string, point: THREE.Vector3}}|null}
 * First world intersection, or null for a missing/detached/unhit terrain node.
 * @throws {OgreMaxError} E_UNSUPPORTED for other scene managers, E_ADAPTER for
 * missing heightfield data and E_RANGE for invalid transforms.
 * @internal
 */
export function queryTerrainWorldFragment(scene, ray) {
  const world = worlds.get(scene);
  check(world, 'World fragments require TerrainSceneManager', 'E_UNSUPPORTED');
  const { holder, grid } = world;
  if (!holder) return null;
  const ancestors = new Set([holder]);
  let parent = holder.parent;
  while (parent && parent !== scene) {
    check(!ancestors.has(parent), 'Cyclic terrain query parent chain', 'E_RANGE');
    ancestors.add(parent);
    parent = parent.parent;
  }
  if (!parent) return null;
  check(grid, 'Terrain world fragments require the adapter heightfield', 'E_ADAPTER');
  holder.updateWorldMatrix(true, false);
  const frame = holder.matrixWorld, determinant = frame.determinant();
  check(frame.elements.every(Number.isFinite) && Number.isFinite(determinant) && determinant !== 0,
    'Terrain query requires an invertible world transform', 'E_RANGE');
  const inverse = frame.clone().invert();
  const origin = ray.origin.clone().applyMatrix4(inverse);
  const direction = ray.direction.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse));
  const length = direction.lengthSq();
  check(finite(origin) && finite(direction) && length > 0 && Number.isFinite(length), 'Invalid terrain-local ray', 'E_RANGE');
  // Recover the axis ray through a rotated and scaled Three.js frame. A
  // quarter-turn quaternion can otherwise create residual X/Z components.
  if (Math.hypot(direction.x, direction.z) <= 8 * Number.EPSILON * Math.abs(direction.y)) direction.set(0, direction.y, 0);
  const point = intersectTerrain(grid, new THREE.Ray(origin, direction));
  if (!point) return null;
  point.applyMatrix4(frame);
  const distance = point.clone().sub(ray.origin).dot(ray.direction) / ray.direction.lengthSq();
  check(finite(point) && Number.isFinite(distance), 'Terrain world intersection overflows', 'E_RANGE');
  return { object: holder, type: 'terrain', distance, fragment: { type: 'singleIntersection', point } };
}
