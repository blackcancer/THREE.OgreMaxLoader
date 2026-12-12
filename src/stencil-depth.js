import * as THREE from 'three';

/**
 * Build a counting material that keeps far closure without changing the camera.
 * Rasterize with clip Z zero, keeping original X/Y/W and native side clipping.
 * Perspective-correct varyings carry original clip Z/W and world homogeneous W;
 * their ratio reconstructs original normalized depth. Discard fragments behind
 * the near plane, clamp far depth to one, and write depth explicitly before
 * native depth/stencil operations. A vertex-only Z clamp is deliberately avoided
 * because it changes interpolated depths throughout crossing faces.
 *
 * Position is vec4: ordinary itemSize=3 attributes receive native default W=1,
 * while infinite extrusion provides explicit W=0 endpoints. World positions
 * have already been sampled/deformed/transformed by volume preparation; model
 * matrices, normal streams, lights and borrowed caster programs are unnecessary.
 * The clip-W/world-W ratio reconstructs physical view distance for fragment
 * logarithmic depth. A homogeneous infinite cap uses the active projection's
 * far-direction depth, or one for logarithmic depth. Orthographic
 * finite volumes retain ordinary projected depth even in a log-enabled renderer.
 *
 * GLSL 300 uses core gl_FragDepth; GLSL 100 requests EXT_frag_depth and writes
 * gl_FragDepthEXT. The caller must verify actual extension support/default depth
 * range and provide a finite native log coefficient before any draw. Per-sample
 * MSAA depth invariance, clip-boundary precision and output remain to qualify.
 * @param {object} parameters - Validated native material depth/stencil settings.
 * @param {object} options - webgl2, logarithmicDepthBuffer, perspective, logDepthFC.
 * @returns {THREE.RawShaderMaterial} Owned raw counting material.
 * @internal
 */
export function stencilDepthMaterial(parameters, options) {
  const modern = options.webgl2, vertexVarying = modern ? 'out' : 'varying', fragmentVarying = modern ? 'in' : 'varying';
  const logarithmic = options.logarithmicDepthBuffer && options.perspective;
  return new THREE.RawShaderMaterial({
    ...parameters,
    glslVersion: modern ? THREE.GLSL3 : null,
    extensions: { fragDepth: !modern },
    uniforms: { ogreLogDepthFC: { value: options.logDepthFC } },
    vertexShader: `
      precision highp float;
      uniform mat4 projectionMatrix;
      uniform mat4 viewMatrix;
      ${modern ? 'in' : 'attribute'} vec4 position;
      ${vertexVarying} vec3 ogreClipDepth;
      void main() {
        vec4 clip = projectionMatrix * viewMatrix * position;
        ogreClipDepth = vec3(clip.z, clip.w, position.w);
        gl_Position = vec4(clip.xy, 0.0, clip.w);
      }`,
    fragmentShader: `
      precision highp float;
      uniform float ogreLogDepthFC;
      ${fragmentVarying} vec3 ogreClipDepth;
      ${modern ? 'out vec4 ogreColour;' : ''}
      void main() {
        if (ogreClipDepth.y <= 0.0) discard;
        float projected = 0.5 * ogreClipDepth.x / ogreClipDepth.y + 0.5;
        if (projected < 0.0) discard;
        float depth = clamp(projected, 0.0, 1.0);
        ${logarithmic ? `
          if (ogreClipDepth.z <= 0.0) depth = 1.0;
          else depth = clamp(log2(1.0 + ogreClipDepth.y / ogreClipDepth.z) * ogreLogDepthFC * 0.5, 0.0, 1.0);
        ` : ''}
        ${modern ? 'gl_FragDepth' : 'gl_FragDepthEXT'} = depth;
        ${modern ? 'ogreColour' : 'gl_FragColor'} = vec4(0.0);
      }`
  });
}
