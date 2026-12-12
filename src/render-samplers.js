import { textureLayerKey } from './texture-layers.js';
import { check } from './xml.js';

const publications = new WeakMap();

/**
 * Remember a public XML image's sampling contract independently of mutable
 * metadata and private capture storage. Depth cubes and volumes expose colour
 * images. Only a native depth image can enable hardware depth comparison.
 * @param {THREE.Texture} texture - Public texture identity for this target.
 * @param {object} description - Validated target description.
 * @returns {void}
 * @internal
 */
export function registerRenderSampler(texture, description) {
  const shape = description.kind === 'cubic' ? 'CUBE' : description.kind === '3d' ? '3D' : '2D';
  const type = (description.colourEncoding === 'uint' ? 'UNSIGNED_INT_' : '') + 'SAMPLER_' + shape;
  publications.set(texture, { name: description.name, type });
}

/**
 * Resolve an adapter's uniform slot before allocating a material variant.
 * An indexed slot addresses one existing element of a JavaScript array.
 * Indices are canonical nonnegative decimal integers. The array length is
 * supplied by the program adapter, never inferred from untrusted XML.
 * @param {THREE.ShaderMaterial} material - Borrowed program pass.
 * @param {string} slot - Text following the uniform prefix.
 * @param {string} [code='E_RANGE'] - Error code for the calling XML binding.
 * @returns {{name:string,index:(number|undefined)}} Checked adapter selection.
 * @throws {OgreMaxError} E_RANGE by default or E_ADAPTER for malformed alias bindings.
 * @internal
 */
export function samplerSlot(material, slot, code = 'E_RANGE') {
  const match = /^([a-zA-Z_]\w*)(?:\[(0|[1-9]\d*)\])?$/.exec(slot);
  const name = match?.[1], index = match?.[2] === undefined ? undefined : Number(match[2]);
  const record = name && material.uniforms && Object.hasOwn(material.uniforms, name) && material.uniforms[name];
  check(record && typeof record === 'object', 'Render texture slot is unavailable', code);
  if (index !== undefined) check(Array.isArray(record.value) && index < record.value.length,
    'Render texture sampler array index out of range', code);
  return { name, index };
}

/**
 * Install a public image and its optional live projection on an owned material.
 * Copy only selected uniform records and array shells. Other resources and
 * the matrices themselves keep their original identities across pass variants.
 * Indexed projections use the corresponding element of ogreProjection_NAME.
 * @param {THREE.ShaderMaterial} material - Independent loader variant.
 * @param {{name:string,index:(number|undefined)}} slot - Checked slot.
 * @param {object} entry - Runtime XML texture and optional reflection plane.
 * @returns {void}
 * @throws {OgreMaxError} E_RANGE for an undersized projection array.
 * @internal
 */
export function bindRenderSampler(material, { name, index }, entry) {
  const assign = (key, image) => {
    const record = material.uniforms[key];
    let value = image;
    if (index !== undefined) {
      check(Array.isArray(record?.value) && index < record.value.length, 'Render texture uniform array index out of range', 'E_RANGE');
      value = record.value.slice();
      value[index] = image;
    }
    material.uniforms[key] = { ...record, value, needsUpdate: true };
  };
  assign(name, entry.texture);
  if (entry.plane) {
    const projection = 'ogreProjection_' + name;
    if (Object.hasOwn(material.uniforms, projection)) assign(projection, entry.projection);
    material.uniforms.ogreProjection = { value: entry.projection };
  }
}

/**
 * Compare actual public XML images with the linked program's active uniform
 * descriptors. Three.js r160 builds these from getActiveUniform. Optimized-out
 * uniforms have no setter. The active prefix of a sampler array can be shorter
 * than the declared array, but cannot require more values than supplied.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl - Owning context.
 * @param {THREE.Material} material - Active material, before native uniform refresh.
 * @param {object} properties - Three.js material properties for the selected program.
 * @param {THREE.WebGLRenderTarget|null} target - Active draw attachment.
 * @returns {void}
 * @throws {OgreMaxError} E_ADAPTER for incompatible inputs or a feedback loop.
 * @internal
 */
function validateSamplers(gl, properties, target, material) {
  for (const uniform of properties.currentProgram.getUniforms().seq) {
    const value = uniform.id === 'map' && !material.isShaderMaterial ? material.map : properties.uniforms[uniform.id]?.value;
    const array = Array.isArray(value);
    if (!array && !value?.isTexture) continue;
    // Only check arrays containing at least one XML publication.
    if (array && !value.some(item => item?.isTexture && publications.has(item))) continue;
    if (!array && !publications.has(value)) continue;
    check(array ? uniform.size !== undefined && value.length >= uniform.size : uniform.size === undefined,
      `Incompatible render texture sampler array binding for ${uniform.id}`, 'E_ADAPTER');
    for (let index = 0; index < (uniform.size ?? 1); index++) {
      const texture = array ? value[index] : value;
      check(texture?.isTexture, `Missing active texture for ${uniform.id}[${index}]`, 'E_ADAPTER');
      const info = publications.get(texture);
      if (!info) continue;
      const type = texture.isDepthTexture && texture.compareFunction != null ? 'SAMPLER_2D_SHADOW' : info.type;
      check(gl[type] !== undefined && uniform.type === gl[type],
        `Render texture ${info.name} requires ${type} for ${uniform.id}`, 'E_ADAPTER');
      check(texture !== target?.texture && texture !== target?.depthTexture,
        `Render texture ${info.name} cannot sample its own attachment through ${uniform.id}`, 'E_ADAPTER');
    }
  }
}

/**
 * Inspect the actual shader variant before r160 uploads sampler uniforms.
 * A mismatched cube/volume binding can set a GL error during upload itself.
 * Intercept useProgram even on a program cache hit. Restore the renderer hook
 * before entering native uploads so nested draws select their own material.
 * @param {THREE.WebGLRenderer} renderer - Renderer in a managed frame.
 * @param {THREE.Material} material - Draw material after scheme and pass selection.
 * @param {Function} draw - Synchronous renderBufferDirect call.
 * @returns {*} Result of the native draw.
 * @throws {OgreMaxError} E_ADAPTER for active incompatible XML inputs.
 * @internal
 */
export function withRenderSamplers(renderer, material, draw) {
  if ((!material?.isShaderMaterial && !textureLayerKey(material)) || !renderer.state?.useProgram) return draw();
  const state = renderer.state, original = state.useProgram;
  const inspect = function (program) {
    const properties = renderer.properties.get(material);
    if (properties.currentProgram?.program === program) {
      state.useProgram = original;
      validateSamplers(renderer.getContext(), properties, renderer.getRenderTarget(), material);
    }
    return original.call(this, program);
  };
  state.useProgram = inspect;
  try { return draw(); }
  finally { if (state.useProgram === inspect) state.useProgram = original; }
}
