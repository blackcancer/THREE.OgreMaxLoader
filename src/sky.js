import * as THREE from 'three';
import { cloneMaterial, hasMaterialTransform, markMaterialTransform } from './material-variants.js';
import { registerPassDecorator } from './material-passes.js';
import { attr, bool, check, children, integer, number } from './xml.js';
import { objectData } from './object-data.js';
import { validateEnvironmentXML } from './environment-xml.js';
import { inverseQuaternion } from './interpolation.js';
import { skyOrientation, skyDomeFrames, usesSkyNodes } from './sky-orientation.js';
import { ogreCameraWorldPosition } from './camera.js';

// OGRE 1.8 appends these families in this order within a sky render queue.
const skyQueue = ['skyPlane', 'skyBox', 'skyDome'];

/**
 * Prepare one native/adapted sky pass without mutating its borrowed library.
 * Depth, fog, near clipping and far-depth projection apply equally to base,
 * additional and RTT scheme passes. Late opaque skies enter the native
 * transparent partition without enabling blending or double-sided double draws;
 * this permits them to follow main-queue transparent objects as in OGRE.
 * Private lineage makes ordinary native preparation clones idempotent. Scoped
 * scheme variants are never cached beyond their caller-owned lifetime.
 * @param {THREE.Material} source - Original or already prepared native pass.
 * @param {THREE.Group} root - Private sky transform scope.
 * @param {{value:number}} nearUniform - Shared per-camera near-plane input.
 * @param {boolean} late - XML drawFirst=false queue selection.
 * @param {Set<THREE.Material>} [allocated] - Caller-owned fresh variant ledger.
 * @returns {THREE.Material} Original prepared identity or independent variant.
 * @throws {*} Clone/preparation failure after local allocation cleanup.
 * @internal
 */
function skyMaterial(source, root, nearUniform, late, allocated) {
  if (hasMaterialTransform(source, 'sky', root)) return source;
  const material = cloneMaterial(source);
  try {
    material.depthWrite = false; material.fog = false; material.side = THREE.DoubleSide;
    if (late && !source.transparent) {
      material.transparent = true; material.forceSinglePass = true;
      if (source.blending === THREE.NormalBlending) material.blending = THREE.NoBlending;
      material.defines = { ...source.defines, OPAQUE: '' };
    }
    const compile = source.onBeforeCompile, key = source.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      check(shader.vertexShader.includes('#include <project_vertex>'), 'Sky shader requires the standard projection chunk', 'E_UNSUPPORTED');
      const main = /void\s+main\s*\(\s*(?:void\s*)?\)\s*\{/;
      check(shader.fragmentShader === undefined || main.test(shader.fragmentShader), 'Sky shader requires a fragment main function', 'E_UNSUPPORTED');
      shader.uniforms ??= {}; shader.uniforms.ogreSkyNear = nearUniform;
      shader.vertexShader = 'varying float vOgreSkyDepth;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvOgreSkyDepth = -mvPosition.z;\ngl_Position.z = gl_Position.w * (1.0 - 0.000001);');
      shader.fragmentShader = 'varying float vOgreSkyDepth;\nuniform float ogreSkyNear;\n' + (shader.fragmentShader ?? '').replace(main, '$&\nif (vOgreSkyDepth < ogreSkyNear) discard;');
    };
    material.customProgramCacheKey = () => `${key}:ogre-sky`;
    markMaterialTransform(material, 'sky', root); allocated?.add(material);
    return material;
  } catch (error) { try { material.dispose(); } catch { /* Preserve preparation failure. */ } throw error; }
}

/**
 * Select the last sky directive in XML child order. OGRE's SceneManager has one
 * active sky renderer: each skyBox/skyDome/skyPlane call replaces the previous
 * one, and a final disabled directive clears it.
 * @param {Element|undefined} environment - Environment XML element.
 * @returns {Element|undefined} Last sky directive, including a disabled one.
 */
export function selectedSky(environment) {
  let selected;
  for (const node of children(environment)) {
    if (['skyBox', 'skyDome', 'skyPlane'].includes(node.nodeName)) selected = node;
  }
  return selected;
}

/**
 * Select the final drawable definition of each applicable family. OGRE 1.8 independently enables
 * each family. Versionless legacy and DotScene imports select a single sky.
 * @param {Element|undefined} environment - Effective source environment.
 * @param {boolean} skyNodes - Whether the scene uses OgreMax 2.x sky nodes.
 * @returns {Element[]} Effective definitions, including disabled declarations.
 * @internal
 */
export function skyDefinitions(environment, skyNodes) {
  if (!skyNodes) return [selectedSky(environment)].filter(Boolean);
  const definitions = new Map();
  for (const source of children(environment)) if (skyQueue.includes(source.nodeName)) definitions.set(source.nodeName, source);
  return skyQueue.filter(type => definitions.has(type)).map(type => definitions.get(type));
}

/**
 * Build camera-centred OGRE skyBox, skyDome and skyPlane geometry. A disabled
 * definition returns a metadata-only group and does not resolve a material.
 * Dome curvature warps UVs using OGRE's sphere-intersection projection, not vertices.
 * Sky planes use OGRE's scale-times-100 dimensions and sinusoidal radial bow.
 * OgreMax repeated rotation setters use the last value; DotScene uses the first.
 * Legacy box/dome construction retains the source quaternion magnitude. The
 * public holder stays a unit native orientation; owned geometry compensates
 * that holder while preserving raw source vertex/basis/UV construction. Dome axes
 * normalize independently, retain skew and use the raw plane offset and general
 * quaternion inverse for sphere-projected UVs, not an inverse native matrix.
 * Environment preflight checks replaced/disabled fields and application data
 * before material lookup or geometry allocation, without adding their effects.
 * OgreMax node animations keep construction and the live holder independent.
 * Each draw replaces animated translation with the active camera position,
 * while retaining animated rotation and scale, as OGRE does for skies.
 * Encoded source queues are 5 (early) and 90 (late). All additional/RTT scheme
 * passes inherit camera placement, near clipping and background depth. Cube
 * programs may consume the unrotated, Z-mirrored ogreSkyCube direction attribute.
 * Plane translation uses the raw normal times -D, independently of its basis.
 * Plane/dome tessellation permits at most 65536 vertices per surface; finite
 * Float32 geometry and camera placement are checked before publication. Failed
 * construction releases every locally owned allocation, never library materials.
 * @param {Element} node - One sky definition.
 * @param {object} context - Material resolver.
 * @param {boolean} [prevalidated=false] - Caller already checked environment grammar/data.
 * @param {boolean} [skyNodes] - Scene-wide OgreMax sky-node behavior.
 * @returns {THREE.Group} Background geometry with per-camera render hooks.
 * @throws {OgreMaxError} For unknown types, degenerate planes or invalid dimensions.
 * @see https://github.com/OGRECave/ogre/blob/5cccbeec824798629931cfd9184bde729610e30d/OgreMain/src/OgrePrefabFactory.cpp
 */
export function sky(node, context, prevalidated = false, skyNodes = usesSkyNodes(node, context.sceneDialect, context.ogreMaxVersion)) {
  // Unknown direct helper types retain their explicit error before grammar lookup.
  check(['skyBox', 'skyDome', 'skyPlane'].includes(node.nodeName), 'Unknown sky type');
  if (!prevalidated) validateEnvironmentXML(node, context);
  const root = new THREE.Group(); root.name = attr(node, 'name', node.nodeName);
  root.visible = bool(node, 'enable', true, context); objectData(node, root);
  const type = node.nodeName;
  const fresh = new Set();
  /** Register native allocations before geometry processing can fail. @param {object} value Owned allocation. @returns {object} Same allocation. */
  const own = value => {
    if (context.own) context.own(value); else context.allocated?.add(value);
    fresh.add(value); return value;
  };
  try {
    check(['skyBox', 'skyDome', 'skyPlane'].includes(type), 'Unknown sky type');
    const { orientation, basis: construction, raw } = skyOrientation(node, context.sceneDialect, skyNodes);
    root.quaternion.copy(orientation).normalize();
    const holderInverse = raw ? root.quaternion.clone().invert() : null;
    if (!root.visible) return root;
    const distance = number(node, 'distance', type === 'skyDome' ? 4000 : 5000);
    const segments = type === 'skyDome' ? 16 : 1;
    const nx = integer(node, 'xSegments', segments), ny = integer(node, 'ySegments', segments);
    check(distance > 0 && nx > 0 && ny > 0, 'Sky distance and segments must be positive');
    if (type !== 'skyBox') check(Number.isSafeInteger((nx + 1) * (ny + 1)) && (nx + 1) * (ny + 1) <= 65536,
      'Sky plane tessellation exceeds 65536 vertices', 'E_RANGE');
    const domeFrames = type === 'skyDome' ? skyDomeFrames(construction) : [];
    const source = context.material(attr(node, 'material'));
    const nearUniform = { value: 0 };
    const late = !bool(node, 'drawFirst', true, context);
    const material = own(skyMaterial(source, root, nearUniform, late));
    const decoratedScopes = new WeakMap();
    /**
     * Share a sky technique across its surfaces within one allocation scope.
     * Opaque Three.js sorting uses material identity before depth: independent
     * clones per dome face would change overlap order during RTT schemes. The
     * ledger is scope-owned, so nested/later renders never reuse disposed clones.
     * Distinct configured sources and separate skies remain independent.
     * @param {THREE.Material} source - Configured technique pass.
     * @param {Set<THREE.Material>} allocated - Current preparation ledger.
     * @returns {THREE.Material} Scope-shared, owned sky variant.
     */
    const decorate = (source, allocated) => {
      let variants = decoratedScopes.get(allocated);
      if (!variants) { variants = new WeakMap(); decoratedScopes.set(allocated, variants); }
      if (!variants.has(source)) variants.set(source, skyMaterial(source, root, nearUniform, late, allocated));
      return variants.get(source);
    };
    const renderOrder = (late ? 90 : 5) * 65536 + (skyNodes ? skyQueue.indexOf(type) * 1024 : 0);
    /**
     * Attach one surface and place it relative to each active camera at draw time.
     * @param {THREE.BufferGeometry} geometry - Owned generated surface.
     * @returns {void}
     */
    function add(geometry) {
      check(Object.values(geometry.attributes).every(attribute => attribute.array.every(value => Number.isFinite(Math.fround(value)))),
        'Sky geometry overflows Float32', 'E_RANGE');
      const object = new THREE.Mesh(geometry, material);
      object.frustumCulled = false; object.renderOrder = renderOrder;
      object.onBeforeRender = (renderer, scene, camera) => {
        check(camera?.isCamera && Number.isFinite(Math.fround(camera.near)) && camera.near >= 0, 'Invalid sky camera near plane', 'E_RANGE');
        const matrix = new THREE.Matrix4().multiplyMatrices(root.matrixWorld, object.matrix);
        const position = ogreCameraWorldPosition(camera);
        if (!skyNodes) position.add(new THREE.Vector3().setFromMatrixPosition(matrix));
        matrix.setPosition(position);
        check(matrix.elements.every(value => Number.isFinite(Math.fround(value))), 'Sky camera placement overflows Float32', 'E_RANGE');
        nearUniform.value = camera.near; object.matrixWorld.copy(matrix);
      };
      registerPassDecorator(object, decorate);
      root.add(object);
    }
    if (type === 'skyBox') {
      const geometry = own(new THREE.BoxGeometry(distance * 2, distance * 2, distance * 2));
      const positions = geometry.attributes.position, directions = [], direction = new THREE.Vector3(), point = new THREE.Vector3();
      for (let i = 0; i < positions.count; i++) {
        direction.fromBufferAttribute(positions, i).normalize(); directions.push(direction.x, direction.y, -direction.z);
        if (holderInverse) {
          point.fromBufferAttribute(positions, i).applyQuaternion(construction).applyQuaternion(holderInverse);
          positions.setXYZ(i, point.x, point.y, point.z);
        }
      }
      if (skyNodes) geometry.applyQuaternion(construction);
      geometry.setAttribute('ogreSkyCube', new THREE.Float32BufferAttribute(directions, 3));
      add(geometry);
    }
    else if (type === 'skyPlane') {
      const normal = new THREE.Vector3(number(node, 'planeX'), number(node, 'planeY', -1), number(node, 'planeZ'));
      const offset = normal.clone().multiplyScalar(-number(node, 'planeD', 5000));
      check(normal.lengthSq() > 0, 'Zero sky plane normal'); normal.normalize();
      let up = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(1, 0, 0));
      if (up.lengthSq() === 0) up.crossVectors(normal, new THREE.Vector3(0, 0, -1));
      up.normalize();
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, normal).normalize(), up, normal);
      const scale = number(node, 'scale', 1000), bow = number(node, 'bow'), tile = number(node, 'tiling', 10);
      check(scale > 0 && bow >= 0, 'Invalid sky plane scale or bow');
      const geometry = own(new THREE.PlaneGeometry(scale * 100, scale * 100, nx, ny));
      const positions = geometry.attributes.position, uv = geometry.attributes.uv;
      for (let i = 0; i < positions.count; i++) {
        const x = i % (nx + 1), y = ny - Math.floor(i / (nx + 1));
        const radius = Math.hypot((x - Math.floor(nx / 2)) / nx, (y - Math.floor(ny / 2)) / ny);
        positions.setZ(i, (1 - Math.sin((1 - radius) * Math.PI / 2)) * scale * bow * 100);
        uv.setXY(i, uv.getX(i) * tile, 1 - uv.getY(i) * tile);
      }
      geometry.applyMatrix4(basis);
      geometry.translate(offset.x, offset.y, offset.z);
      add(geometry);
    } else {
      const curvature = number(node, 'curvature', 10), tile = number(node, 'tiling', 8);
      const radius = 100 - curvature, eye = radius - 5;
      check(radius > 0 && Math.abs(eye) <= radius, 'Sky dome curvature places the viewer outside the projection sphere');
      const inverse = raw ? inverseQuaternion(construction) : construction.clone().invert();
      for (const { normal: sourceNormal, x, y, z } of domeFrames) {
        const geometry = own(new THREE.PlaneGeometry(distance * 2, distance * 2, nx, ny));
        geometry.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
        const offset = sourceNormal.multiplyScalar(-distance); geometry.translate(offset.x, offset.y, offset.z);
        const positions = geometry.attributes.position, uv = geometry.attributes.uv;
        for (let i = 0; i < positions.count; i++) {
          const point = new THREE.Vector3().fromBufferAttribute(positions, i);
          const direction = point.clone().applyQuaternion(inverse).normalize();
          const length = Math.sqrt(eye * eye * (direction.y * direction.y - 1) + radius * radius) - eye * direction.y;
          uv.setXY(i, direction.x * length * 0.01 * tile, 1 - direction.z * length * 0.01 * tile);
          if (holderInverse) {
            point.applyQuaternion(holderInverse); positions.setXYZ(i, point.x, point.y, point.z);
          }
        }
        add(geometry);
      }
    }
    return root;
  } catch (error) {
    for (const value of fresh) {
      try {
        if (context.release) context.release(value);
        else { context.allocated?.delete(value); value.dispose(); }
      } catch { /* Attempt every allocation without replacing the first failure. */ }
    }
    throw error;
  }
}
