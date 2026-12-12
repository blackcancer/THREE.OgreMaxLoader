import * as THREE from 'three';

/**
 * Clip one oriented triangle to either side of the homogeneous far plane.
 * The intersection cache shares vertices across the halves and adjacent
 * triangles. The projected stream already clamps original far-side vertices.
 * @param {number[]} triangle - Original vertex indices in winding order.
 * @param {Float64Array} distances - Per-vertex W-Z distances to the far plane.
 * @param {function(number,number):number} intersection - Shared edge split.
 * @param {boolean} beyond - Keep the far side instead of the visible side.
 * @returns {number[]} Convex polygon with indices in the projected stream.
 * @internal
 */
function farPolygon(triangle, distances, intersection, beyond) {
  const polygon = [];
  for (let corner = 0; corner < 3; corner++) {
    const index = triangle[corner], next = triangle[(corner + 1) % 3];
    const a = distances[index], b = distances[next];
    if (beyond ? a <= 0 : a >= 0) polygon.push(index);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const inside = a > 0 ? index : next, outside = a > 0 ? next : index;
      polygon.push(intersection(inside, outside));
    }
  }
  return polygon;
}

/**
 * Prepare temporary vec4 clip coordinates for WebGL1 stencil counting without
 * fragment-depth writes. Keep the original depth interpolation on the near
 * side of the far plane and rasterize beyond-far fragments at maximum depth.
 * Native clipping still uses the original X/Y/W, including for finite
 * orthographic shells and perspective world-space W=0 endpoints.
 * Preserve winding, near/side clipping and all borrowed position/index buffers.
 * @param {THREE.BufferGeometry} geometry - Prevalidated complete world shell.
 * @param {THREE.Camera} camera - Effective view and projection of the receivers.
 * @returns {THREE.BufferGeometry} Owned indexed projected geometry.
 * @internal
 */
export function projectStencilClipSpace(geometry, camera) {
  const source = geometry.getAttribute('position'), indices = geometry.index;
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const vertices = new Float64Array(4 * source.count), distances = new Float64Array(source.count);
  const point = new THREE.Vector4();
  for (let index = 0; index < source.count; index++) {
    point.set(source.getX(index), source.getY(index), source.getZ(index), source.itemSize === 4 ? source.getW(index) : 1)
      .applyMatrix4(projection);
    distances[index] = point.w - point.z;
    point.z = Math.min(point.z, point.w);
    point.toArray(vertices, 4 * index);
  }
  const splits = [], edges = new Map(), triangles = [];
  const intersection = (inside, outside) => {
    const edge = `${inside}:${outside}`;
    if (edges.has(edge)) return edges.get(edge);
    const t = distances[inside] / (distances[inside] - distances[outside]);
    const a = 4 * inside, b = 4 * outside;
    const x = THREE.MathUtils.lerp(vertices[a], vertices[b], t);
    const y = THREE.MathUtils.lerp(vertices[a + 1], vertices[b + 1], t);
    const w = THREE.MathUtils.lerp(vertices[a + 3], vertices[b + 3], t);
    const result = source.count + splits.length / 4;
    splits.push(x, y, w, w); edges.set(edge, result);
    return result;
  };
  const append = polygon => {
    for (let index = 2; index < polygon.length; index++) triangles.push(polygon[0], polygon[index - 1], polygon[index]);
  };
  const count = indices ? indices.count : source.count;
  for (let index = 0; index < count; index += 3) {
    const triangle = indices ? [indices.getX(index), indices.getX(index + 1), indices.getX(index + 2)]
      : [index, index + 1, index + 2];
    if (triangle.every(vertex => distances[vertex] >= 0) || triangle.every(vertex => distances[vertex] <= 0)) append(triangle);
    else {
      append(farPolygon(triangle, distances, intersection, false));
      append(farPolygon(triangle, distances, intersection, true));
    }
  }
  const result = new THREE.BufferGeometry();
  try {
    const positions = new Float32Array(vertices.length + splits.length);
    positions.set(vertices);
    positions.set(splits, vertices.length);
    result.setAttribute('position', new THREE.BufferAttribute(positions, 4));
    result.setIndex(triangles);
    return result;
  } catch (error) {
    try { result.dispose(); } catch { /* Preserve allocation failure. */ }
    throw error;
  }
}

/**
 * Submit already projected/clamped clip coordinates for native interpolation.
 * Colour and depth writes and front/back operations come from the supplied
 * stencil pass settings. Keep the real receiving camera as the render camera
 * so a reflected view retains its camera-specific winding scope.
 * @param {object} parameters - Native material depth/stencil parameters.
 * @returns {THREE.RawShaderMaterial} Owned GLSL ES 100 counting material.
 * @internal
 */
export function stencilClipSpaceMaterial(parameters) {
  return new THREE.RawShaderMaterial({
    ...parameters,
    vertexShader: 'precision highp float; attribute vec4 position; void main(){ gl_Position = position; }',
    fragmentShader: 'precision mediump float; void main(){ gl_FragColor = vec4(0.0); }'
  });
}
