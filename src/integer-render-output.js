import { check } from './xml.js';

const programs = new WeakMap();

/**
 * Validate the compiled fragment output used by a typed colour draw.
 * The linked program supplies the location of each candidate output. A
 * temporary fragment compilation checks the actual preprocessed scalar
 * type, which WebGL cannot query directly. The renderer calls setMaterial
 * after selecting the actual program and before writing fragments,
 * including cache hits and onBeforeCompile variants. The original source
 * and attachments remain unchanged.
 * @param {THREE.WebGLRenderer} renderer - Renderer owning the draw.
 * @param {THREE.ShaderMaterial} material - Actual selected program material.
 * @param {Function} draw - Native draw to run synchronously.
 * @param {boolean} unsigned - True for packed integer targets, false for
 * floating-point and normalized attachments.
 * @returns {*} Draw result.
 * @throws {OgreMaxError} E_ADAPTER for an incompatible colour output or E_RUNTIME
 * for an unavailable Three.js program.
 * @internal
 */
export function withTypedOutput(renderer, material, draw, unsigned) {
  const state = renderer.state, original = state.setMaterial;
  const gl = renderer.getContext();
  const checkOutput = function (...args) {
    const compiled = renderer.properties.get(material).currentProgram;
    check(compiled?.program && compiled.fragmentShader, 'Colour capture requires the selected Three.js r160 program', 'E_RUNTIME');
    let output = programs.get(compiled.program);
    if (output === undefined) {
      output = outputType(gl, compiled);
      programs.set(compiled.program, output);
    }
    check(output === (unsigned ? 'uint' : 'float'), unsigned
      ? 'Integer colour writes require a linked unsigned output at location zero'
      : 'Normalized and floating colour writes require a linked floating output at location zero', 'E_ADAPTER');
    return original.apply(this, args);
  };
  state.setMaterial = checkOutput;
  try { return draw(); }
  finally { if (state.setMaterial === checkOutput) state.setMaterial = original; }
}

/**
 * Find the active output even when its declaration comes from a function
 * macro, a chain of aliases or a conditional. GLSL ES 3.00 does not support
 * token pasting. Every output identifier therefore occurs in the source.
 * Query likely declarations first to avoid scanning library names on the
 * common path. Array element zero can require an explicit subscript.
 * @param {WebGL2RenderingContext} gl - Context owning the linked program.
 * @param {WebGLProgram} program - Selected, successfully linked program.
 * @param {string} source - Compiled source with original preprocessing directives.
 * @returns {string|undefined} Identifier of the active colour output at slot zero.
 * @internal
 */
function outputName(gl, program, source) {
  const text = source.replace(/\\\r?\n/g, '').replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ');
  const names = new Set();
  for (const [, name] of text.matchAll(/\bout\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+([A-Za-z_]\w*)/g)) names.add(name);
  for (const name of text.match(/[A-Za-z_]\w*/g) ?? []) names.add(name);
  for (const name of names) {
    if (name.startsWith('gl_') || name.length > 1024) continue;
    if (gl.getFragDataLocation(program, name) === 0 || gl.getFragDataLocation(program, name + '[0]') === 0) return name;
  }
}

/**
 * Check the output with the same GLSL preprocessor and compiler used for
 * the draw. Bitwise OR with a uint scalar accepts only uint or uvecN.
 * Addition with a float accepts only float or vecN in GLSL ES 3.00.
 * Compile an unused function on a separate shader, trying an array element
 * when necessary. Indexing a vector preserves its scalar type. No probe
 * is linked, attached or executed.
 * @param {WebGL2RenderingContext} gl - Context that linked the program.
 * @param {object} compiled - Three.js program wrapper with attached shaders.
 * @returns {'uint'|'float'|null} Supported output type at zero, or null.
 * @throws {OgreMaxError} E_RUNTIME if a temporary shader cannot be allocated.
 * @internal
 */
function outputType(gl, compiled) {
  if (!gl.getProgramParameter(compiled.program, gl.LINK_STATUS)) return null;
  const source = gl.getShaderSource(compiled.fragmentShader);
  if (!source) return null;
  const name = outputName(gl, compiled.program, source);
  if (!name) return null;
  let probe = 'ogreMaxCheckUnsigned';
  while (source.includes(probe)) probe += 'X';
  const shader = gl.createShader(gl.FRAGMENT_SHADER);
  check(shader, 'Cannot allocate colour output validation shader', 'E_RUNTIME');
  try {
    for (const [type, operator] of [['float', ' + 0.0'], ['uint', ' | 0u']]) {
      for (const index of ['', '[0]']) {
        gl.shaderSource(shader, source + '\n\n#undef ' + name + '\nvoid ' + probe + '(){ ' + name + index + operator + '; }\n');
        gl.compileShader(shader);
        if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return type;
      }
    }
    return null;
  } finally { gl.deleteShader(shader); }
}
