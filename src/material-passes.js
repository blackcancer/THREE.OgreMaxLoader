import { acceptsSecondaryColour } from './material-illumination.js';
import { skinTextureMaterial } from './skin-texture.js';
import { setViewOrder } from './view-order.js';
import * as THREE from 'three';
import { check } from './xml.js';
import { materialResources, materialScheme } from './material-library.js';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { pointSkinMaterial } from './skinned-points.js';
import { poseNormalMaterial, hasPoseNormals } from './pose-normals.js';
import { shareDrawableSkin } from './drawable-skin.js';

/** Invisible slot used only to preserve grouped geometry's material indices. @internal */
const absentPass = new THREE.MeshBasicMaterial({ visible: false });
const decorators = new WeakMap(), installed = new WeakMap(), passIndices = new WeakMap();

const pointSizeScope = {};

/**
 * OGRE point lists can select a converted surface pass. Native Three.js
 * triangle programs omit gl_PointSize, which leaves point coverage undefined.
 * Supply one pixel when a built-in shader has no explicit point size. Custom
 * ShaderMaterial adapters keep their own vertex and rasterization policy.
 * @param {THREE.Material} source - Borrowed surface pass.
 * @returns {THREE.Material} Independent point-list variant or prepared input.
 * @internal
 */
function pointSurfaceMaterial(source) {
  if (source.isPointsMaterial || source.isShaderMaterial ||
    hasMaterialTransform(source, 'point-size', pointSizeScope)) return source;
  const result = cloneMaterial(source);
  const compile = source.onBeforeCompile, key = source.customProgramCacheKey;
  result.customProgramCacheKey = () => key.call(source) + ':ogre-unit-point';
  result.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    if (!shader.vertexShader.includes('gl_PointSize')) {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\ngl_PointSize = 1.0;');
    }
  };
  markMaterialTransform(result, 'point-size', pointSizeScope);
  return result;
}

const secondaryScope = {};

/**
 * Apply the OGRE GL fixed-function secondary colour sum to an unlit pass.
 * The normalized XML stream contains four components. Only RGB contributes
 * after texturing. Clamp RGB to [0, 1] before fog and shadow modulation. Alpha rejection
 * and depth/distance passes continue to use primary alpha. The native
 * lighting path computes specular radiance from the light and BRDF instead.
 * @param {THREE.Material} source - Converted, unlit pass.
 * @returns {THREE.Material} Owned variant, or the already prepared source.
 * @throws {OgreMaxError} At compile time for a missing native shader marker.
 * @see https://registry.khronos.org/OpenGL/extensions/EXT/EXT_secondary_color.txt
 * @internal
 */
function secondaryColourMaterial(source) {
  if (!acceptsSecondaryColour(source) || hasMaterialTransform(source, 'secondary-colour', secondaryScope)) return source;
  const result = cloneMaterial(source);
  const compile = source.onBeforeCompile, key = source.customProgramCacheKey;
  result.customProgramCacheKey = function () { return key.call(this) + ':ogre-secondary-rgb'; };
  result.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const vertex = '#include <project_vertex>', fragment = '#include <envmap_fragment>';
    check(shader.vertexShader.includes(vertex) && shader.fragmentShader.includes(fragment),
      'Secondary colour needs native surface markers', 'E_UNSUPPORTED');
    const varying = 'varying vec3 vOgreSecondaryRGB;\n';
    shader.vertexShader = 'attribute vec4 ogreSpecular;\n' + varying +
      shader.vertexShader.replace(vertex, vertex + '\nvOgreSecondaryRGB = ogreSpecular.rgb;');
    shader.fragmentShader = varying +
      shader.fragmentShader.replace(fragment, fragment + '\noutgoingLight = clamp(outgoingLight + vOgreSecondaryRGB, 0.0, 1.0);');
  };
  markMaterialTransform(result, 'secondary-colour', secondaryScope);
  return result;
}

/**
 * Prepare a material for its actual drawable, not its traversal ancestor.
 * Native colour attributes enable built-in material vertex colours on an owned
 * clone. Supplied ShaderMaterial/RawShaderMaterial keep their declared flags:
 * custom programs can bind colour attributes directly without Three.js injecting
 * a duplicate declaration. Skinned
 * points and dashed lines receive the missing r160 skinning chunks. Original pose-normal streams
 * receive their pre-skin source normal shader bridge. Borrowed sources, their
 * callbacks, texture resources and complete technique libraries remain intact.
 * Only the final variant enters the caller's ledger. Intermediate clones are
 * retired locally, including on failure; disposal never owns shared textures.
 * Private shader lineage makes repeated preparation idempotent.
 * @param {THREE.Object3D} owner - Drawable whose geometry/topology will be rendered.
 * @param {THREE.Material} source - Valid borrowed or already prepared material.
 * @param {Set<THREE.Material>} allocated - Newly owned final variants.
 * @returns {THREE.Material} Source identity when no adaptation is necessary.
 * @throws {*} Original preparation failure after local cleanup attempts.
 * @internal
 */
function drawableMaterial(owner, source, allocated) {
  check(source?.isMaterial, 'Invalid drawable material slot');
  const fresh = new Set();
  let material = source;
  try {
    if ((owner.isPoints || material.isLineDashedMaterial) && owner.isSkinnedMesh) {
      material = pointSkinMaterial(material);
      if (material !== source) fresh.add(material);
    }
    if (owner.isPoints) {
      const sized = pointSurfaceMaterial(material);
      if (sized !== material) { material = sized; fresh.add(material); }
    }
    if (owner.geometry?.hasAttribute('color') && !material.vertexColors && !material.isShaderMaterial) {
      material = cloneMaterial(material); fresh.add(material); material.vertexColors = true;
    }
    if (owner.geometry?.hasAttribute('ogreSpecular')) {
      const secondary = secondaryColourMaterial(material);
      if (secondary !== material) { material = secondary; fresh.add(secondary); }
    }
    const normalMaterial = poseNormalMaterial(owner, material);
    if (normalMaterial !== material) { material = normalMaterial; fresh.add(material); }
    const skinned = skinTextureMaterial(owner, material);
    if (skinned !== material) { material = skinned; fresh.add(material); }
    for (const intermediate of fresh) {
      if (intermediate === material) continue;
      fresh.delete(intermediate); intermediate.dispose();
    }
    if (material !== source) allocated.add(material);
    return material;
  } catch (error) {
    for (const variant of fresh) { try { variant.dispose(); } catch { /* Keep preparation failure primary. */ } }
    throw error;
  }
}

/**
 * Prepare one replacement material for an already bound XML skinned drawable.
 * Loader material libraries and XML overrides are prepared automatically.
 * Call this helper when replacing a slot after loading, before assigning it
 * to a mesh, line, point cloud or an existing pass. It prepares vertex colours,
 * point skinning, pose normals and the r160 WebGL1 bone texture bridge.
 *
 * The returned material is caller-owned. Dispose it separately after use.
 * The original material, textures and XML pass library remain borrowed.
 * This does not rebuild additional pass shells or change the current binding.
 * A custom program supplies its own skinning or the native skinning chunks.
 * @param {THREE.SkinnedMesh} object - Bound drawable with a live skeleton.
 * @param {THREE.Material} source - Single replacement material.
 * @returns {THREE.Material} Independent material ready for this skeleton layout.
 * @throws {OgreMaxError} E_FORMAT for missing skin, geometry or material.
 * @throws {*} Native clone or hook failure during preparation.
 * @example
 * const original = draw.material;
 * const variant = prepareOgreSkinnedMaterial(draw, replacement);
 * draw.material = variant;
 * // After the final draw
 * draw.material = original;
 * variant.dispose();
 */
export function prepareOgreSkinnedMaterial(object, source) {
  check(object?.isSkinnedMesh && object.geometry?.isBufferGeometry && object.skeleton?.bones?.length,
    'Skinned material requires a bound drawable');
  const prepared = drawableMaterial(object, source, new Set());
  return prepared === source ? cloneMaterial(source) : prepared;
}

/**
 * Retain a native drawable-specific material transform (currently billboard
 * colour/alpha) for every base and RTT technique pass. XML cannot install code.
 * The callback registers fresh variants in the supplied ownership ledger and
 * must leave borrowed inputs unchanged. Native drawable preparation precedes
 * decoration; fog/light/custom-parameter activation remains a separate stage.
 * @param {THREE.Object3D} owner - Primary drawable identity.
 * @param {Function} decorate - (material, allocated) -> Material.
 * @returns {void}
 * @internal
 */
export function registerPassDecorator(owner, decorate) { decorators.set(owner, decorate); }

/**
 * Decode complete pass layers without changing grouped geometry slot indices.
 * Sparse/invalid libraries reject before graph replacement. Missing later slot
 * passes use one invisible borrowed material, never another slot's pass.
 * @param {THREE.Material|THREE.Material[]} material - Primary binding.
 * @returns {THREE.Material[][]} Source-order streams, one per geometry slot.
 * @throws {OgreMaxError} Malformed material or pass arrays.
 * @internal
 */
function streamsFor(material) {
  const slots = Array.isArray(material) ? Array.from(material) : [material];
  check(slots.length > 0 && slots.every(value => value?.isMaterial), 'Invalid material slots');
  return slots.map(value => {
    const passes = value.userData.passes ?? [];
    check(Array.isArray(passes) && Array.from(passes).every(pass => pass?.isMaterial), 'Invalid material pass library');
    return [value, ...passes];
  });
}

/**
 * Place a secondary draw after its owner inside the same OGRE queue/priority.
 * Billboard sets reserve the final fraction of that interval for extra layers,
 * preserving their pass-major order even when their quads sort by the camera.
 * Transparent render-list preparation can then refine ordering within the
 * same interval. The fraction approaches the next priority without using it.
 * @param {THREE.Object3D} owner - Primary drawable.
 * @param {number} index - One-based extra layer.
 * @param {number} [billboardCount=0] - Number of primary quads sharing this set.
 * @returns {number} Source queue/priority plus the secondary phase offset.
 * @internal
 */
function secondaryPassOrder(owner, index, billboardCount = 0) {
  const priority = Math.floor(owner.renderOrder);
  const phaseStart = (index - 1) / index, phaseEnd = index / (index + 1);
  const rank = owner.renderOrder - priority;
  if (!billboardCount) return priority + rank + (1 - rank) * phaseEnd;
  const start = billboardCount / (billboardCount + 1);
  return priority + start + (1 - start) * (phaseStart + (phaseEnd - phaseStart) * rank);
}

/**
 * Create a pass sharing live geometry, deformation and instance data.
 * The pass is an identity-transform child: copying its parent's local TRS would
 * apply it twice. Runtime hooks and morph/skin/instance resources stay shared.
 * Source userData is copied without native JSON serialization of adapter graphs.
 * No geometry/material allocation belongs to this disposable Object3D shell.
 * @param {THREE.Object3D} owner - Primary drawable, with native clone support.
 * @param {THREE.Material|THREE.Material[]} material - Pass material slots.
 * @param {number} index - Positive pass layer index.
 * @returns {THREE.Object3D} Unattached pass shell.
 * @internal
 */
export function materialPass(owner, material, index) {
  const view = Object.create(owner); view.userData = {};
  const pass = owner.clone.call(view, false);
  passIndices.set(pass, index);
  pass.userData = { ...owner.userData, ogrePass: true };
  pass.material = material;
  pass.position.set(0, 0, 0); pass.quaternion.identity(); pass.scale.set(1, 1, 1);
  pass.matrix.identity(); pass.matrixAutoUpdate = true;
  // Facing/custom-parameter callbacks logically belong to the primary source
  // drawable. In particular billboard hooks change its draw-time world matrix,
  // after collection. Reuse that matrix, not a stale identity-child cache.
  pass.onBeforeRender = function (...args) {
    const primary = this.parent ?? owner;
    primary.onBeforeRender.apply(primary, args);
    this.matrixWorld.copy(primary.matrixWorld);
  };
  pass.onAfterRender = function (...args) { const primary = this.parent ?? owner; primary.onAfterRender.apply(primary, args); };
  pass.onBeforeShadow = owner.onBeforeShadow; pass.onAfterShadow = owner.onAfterShadow;
  if (owner.morphTargetInfluences) pass.morphTargetInfluences = owner.morphTargetInfluences;
  shareDrawableSkin(pass, owner);
  if (owner.isInstancedMesh) {
    pass.instanceMatrix = owner.instanceMatrix; pass.instanceColor = owner.instanceColor;
  }
  pass.renderOrder = secondaryPassOrder(owner, index);
  pass.visible = true; pass.castShadow = false;
  pass.raycast = () => {};
  return pass;
}

/**
 * Install complete material pass streams on every primary drawable in a graph.
 * Applies to planes, billboard quads, decoded external resources and batch
 * outputs as well as entity submeshes. All layers are constructed before their
 * owner's old shells are replaced; geometry, textures and skeletons are borrowed.
 * Repeated installation retains matching shells and runtime shader variants.
 * Base and additional passes receive the same colour/point/pose-normal preparation,
 * separately for each actual drawable. An optional callback runs on additional
 * passes before that preparation; it must register/own its own fresh outputs.
 * Fresh native/decorated materials register with the operation allocation ledger.
 * Failed layer construction drains locally created variants and leaves that
 * owner's previous binding/shells intact. This is not a transaction for arbitrary
 * application event listeners invoked by Object3D.add/remove during publication.
 * This does not activate fog/light/custom-parameter policies on newly installed
 * materials; call it before those runtime preparations. Live material-library
 * changes need explicit reinstallation and corresponding runtime preparation.
 * @param {THREE.Object3D} root - Graph or one primary drawable.
 * @param {Set<THREE.Material>} [allocated] - Native/decorated variant ownership ledger.
 * @param {Function} [configure] - Optional additional-pass family adaptation.
 * @returns {number} Number of new pass shells installed.
 * @throws {OgreMaxError} Invalid material libraries before owner replacement.
 * @internal
 */
export function installMaterialPasses(root, allocated, configure = material => material) {
  const owners = []; root.traverse(object => {
    if (object.material && !object.userData.ogrePass && !object.userData.ogreShadowReceiverOverlay) owners.push(object);
  });
  let count = 0;
  for (const owner of owners) {
    const streams = streamsFor(owner.material), signature = streams.map(stream => stream.slice(1));
    const previous = installed.get(owner);
    const colours = !!owner.geometry?.hasAttribute('color'), points = !!(owner.isPoints && owner.isSkinnedMesh);
    const secondary = !!owner.geometry?.hasAttribute('ogreSpecular');
    const poseNormals = hasPoseNormals(owner.geometry);
    const existing = owner.children.filter(child => child.userData.ogrePass);
    if (previous && previous.primary === owner.material && previous.colours === colours && previous.points === points
      && previous.secondary === secondary && previous.poseNormals === poseNormals
      && previous.geometry === owner.geometry && previous.shells.length === existing.length
      && previous.shells.every((shell, index) => shell === existing[index])
      && previous.signature.length === signature.length && signature.every((stream, index) => stream.length === previous.signature[index].length
        && stream.every((material, pass) => material === previous.signature[index][pass]))) continue;
    const generated = [], decorate = decorators.get(owner), fresh = new Set(), variants = new Map(), passes = new Map();
    const prepare = source => {
      if (!variants.has(source)) variants.set(source, drawableMaterial(owner, source, fresh));
      return variants.get(source);
    };
    const preparePass = source => {
      if (!passes.has(source)) {
        const material = prepare(configure(source));
        const result = decorate ? decorate(material, fresh) : material;
        check(result?.isMaterial, 'Invalid configured material pass');
        passes.set(source, result);
      }
      return passes.get(source);
    };
    const layers = streams.reduce((maximum, stream) => Math.max(maximum, stream.length), 1);
    let primary;
    try {
      const prepared = streams.map(stream => prepare(stream[0]));
      primary = prepared.every((material, index) => material === streams[index][0]) ? owner.material
        : Array.isArray(owner.material) ? prepared : prepared[0];
      for (let index = 1; index < layers; index++) {
        const materials = streams.map(stream => {
          if (!stream[index]) return absentPass;
          return preparePass(stream[index]);
        });
        check(materials.every(material => material?.isMaterial), 'Invalid configured material pass');
        generated.push(materialPass(owner, Array.isArray(owner.material) ? materials : materials[0], index));
      }
      // A decorator can replace a newly prepared native variant. Retire only
      // fresh variants absent from all final bindings and their live libraries;
      // the same variant may still be the primary or another slot's material.
      const retained = new Set();
      for (const binding of [primary, ...generated.map(pass => pass.material)]) {
        for (const material of Array.isArray(binding) ? binding : [binding]) {
          for (const resource of materialResources(material)) retained.add(resource);
        }
      }
      for (const material of fresh) {
        if (retained.has(material)) continue;
        fresh.delete(material); material.dispose();
      }
    } catch (error) {
      for (const material of fresh) { try { material.dispose(); } catch { /* Preserve construction failure. */ } }
      throw error;
    }
    for (const material of fresh) allocated?.add(material);
    owner.material = primary;
    for (const child of existing) owner.remove(child);
    for (const child of generated) owner.add(child);
    installed.set(owner, { geometry: owner.geometry, primary, colours, points, secondary, poseNormals, signature, shells: generated });
    count += generated.length;
  }
  syncMaterialPasses(root);
  return count;
}

/**
 * Synchronize draw state before collection, without allocating or changing the
 * chosen pass materials. Instance counts/buffers, morph weights, raster layers,
 * source ordering and bounds stay live. Parent visibility suppresses every
 * layer; a caller's explicit child visibility remains intact. Extra passes never
 * cast duplicate native shadows or appear as independent triangle ray hits.
 * @param {THREE.Object3D} root - Graph containing owned pass shells.
 * @returns {void}
 * @internal
 */
export function syncMaterialPasses(root) {
  const billboardCounts = new Map();
  root.traverse(pass => {
    if (!pass.userData.ogrePass || !pass.parent?.material) return;
    const owner = pass.parent;
    pass.geometry = owner.geometry; pass.receiveShadow = owner.receiveShadow;
    pass.layers.mask = owner.layers.mask; pass.frustumCulled = owner.frustumCulled;
    const index = passIndices.get(pass) ?? owner.children.filter(child => child.userData.ogrePass).indexOf(pass) + 1;
    const set = owner.userData.ogreBillboardPivotRadius !== undefined ? owner.parent : undefined;
    if (set?.userData.ogreBillboardQueryDimensions && !billboardCounts.has(set)) {
      billboardCounts.set(set, set.children.filter(child => child.userData.ogreBillboardPivotRadius !== undefined).length);
    }
    setViewOrder(pass, secondaryPassOrder(owner, index, billboardCounts.get(set))); pass.castShadow = false;
    if (owner.morphTargetInfluences) pass.morphTargetInfluences = owner.morphTargetInfluences;
    if (owner.isInstancedMesh) {
      pass.count = owner.count; pass.instanceMatrix = owner.instanceMatrix; pass.instanceColor = owner.instanceColor;
      pass.boundingBox = owner.boundingBox; pass.boundingSphere = owner.boundingSphere;
    }
    if (owner.isSkinnedMesh) {
      pass.skeleton = owner.skeleton; pass.bindMode = owner.bindMode;
      pass.bindMatrix.copy(owner.bindMatrix); pass.bindMatrixInverse.copy(owner.bindMatrixInverse);
    }
  });
}

/**
 * Install a viewport scheme's complete pass stream for a scoped RTT render.
 * Original multipass shells are hidden, not removed; differing pass counts and
 * grouped material slots get fresh temporary shells. Missing per-slot layers
 * use an invisible material without renumbering geometry groups. The caller
 * restores its framebuffer independently. On any preparation/render exception
 * the returned cleanup or local catch restores original materials/visibility and
 * removes only shells created here. A nested scheme scope sees the current
 * primary objects but never treats generated pass shells as new primaries.
 * Selected base and extra passes receive drawable-specific vertex colours and
 * point skinning before decoration. All fresh variants are scope-owned, including
 * failed preparation; repeated source slots share one prepared variant per owner.
 * An empty scheme selects Default. If every primary already selects its
 * current material under Default, the entire live pass stream is retained.
 * This stages material selection, not arbitrary OGRE illumination/device rules.
 * @param {THREE.Object3D} root - Imported render graph.
 * @param {string} scheme - Case-sensitive requested material scheme, or empty.
 * @param {function(THREE.Material):THREE.Material} configure - XML RTT bindings.
 * @returns {function():void|undefined} Idempotent restoration of this scoped
 * pass stream, or undefined when the implicit default is already in effect.
 * @throws {OgreMaxError} E_FORMAT for malformed pass libraries.
 * @internal
 */
export function prepareMaterialScheme(root, scheme, configure) {
  const materials = new Map(), visibility = new Map(), generated = [], owners = [], allocated = new Set();
  const name = scheme || 'Default';
  let restored = false;
  const restore = () => {
    if (restored) return; restored = true;
    let failed = false, failure;
    const attempt = action => { try { action(); } catch (error) { if (!failed) { failed = true; failure = error; } } };
    for (const object of generated) attempt(() => object.removeFromParent());
    for (const [object, material] of materials) attempt(() => { object.material = material; });
    for (const [object, visible] of visibility) attempt(() => { object.visible = visible; });
    for (const material of allocated) attempt(() => material.dispose());
    if (failed) throw failure;
  };
  try {
    root.traverse(object => {
      if (object.userData.ogrePass) visibility.set(object, object.visible);
      else if (object.material && !object.userData.ogreShadowReceiverOverlay) owners.push(object);
    });
    if (!scheme && !owners.some(owner => {
      const slots = Array.isArray(owner.material) ? owner.material : [owner.material];
      return slots.some(material => material?.isMaterial && materialScheme(material, name) !== material);
    })) return undefined;
    for (const object of visibility.keys()) object.visible = false;
    for (const owner of owners) {
      const array = Array.isArray(owner.material), slots = streamsFor(owner.material).map(stream => stream[0]);
      const selected = slots.map(material => materialScheme(material, name));
      const streams = streamsFor(selected);
      const decorate = decorators.get(owner), variants = new Map();
      const prepare = material => {
        if (variants.has(material)) return variants.get(material);
        const configured = configure(material);
        check(configured?.isMaterial, 'Invalid configured scheme material');
        const native = drawableMaterial(owner, configured, allocated);
        const result = decorate ? decorate(native, allocated) : native;
        check(result?.isMaterial, 'Invalid decorated scheme material');
        variants.set(material, result);
        return result;
      };
      materials.set(owner, owner.material);
      const primary = streams.map(stream => prepare(stream[0]));
      owner.material = array ? primary : primary[0];
      const count = streams.reduce((maximum, stream) => Math.max(maximum, stream.length), 1);
      for (let index = 1; index < count; index++) {
        const layer = streams.map(stream => stream[index] ? prepare(stream[index]) : absentPass);
        const pass = materialPass(owner, array ? layer : layer[0], index);
        owner.add(pass); generated.push(pass);
      }
    }
    root.updateMatrixWorld(true);
    return restore;
  } catch (error) { try { restore(); } catch { /* Keep the preparation failure primary. */ } throw error; }
}
