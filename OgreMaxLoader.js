/**
 * @fileoverview Ogre XML conversion and asynchronous dependency loading for Three.js.
 * @author Blackcancer <init-sys-rev@hotmail.com>
 * @version 2.0.0-alpha.1
 * @license CC-BY-3.0
 * @see ./LICENSE for the project licence and third-party notices.
 * @module OgreMaxLoader
 */
import * as THREE from 'three';
import { OgreMaxError, attr, bool, check, child, children, documentRoot, integer, number, required, transform } from './src/xml.js';
import { mesh, faces } from './src/geometry.js';
import { skeleton, bindSkeleton } from './src/skeleton.js';
import { scene } from './src/scene.js';
import { DotMaterialError, materials } from './src/material.js';
import { Resources, resolveURL, xmlURL, baseURL, companionURL, notify } from './src/resources.js';

export { OgreMaxError, DotMaterialError };

/**
 * @typedef {object} ParsedOgreDocument
 * @property {THREE.Scene} [scene] Parsed scene with deferred entity placeholders.
 * @property {THREE.Group} [mesh] Mesh root, with one child per submesh.
 * @property {SkeletonData} [skeleton] Parsed bone forest and animations.
 */
/**
 * @typedef {object} SkeletonData
 * @property {THREE.Skeleton} skeleton Sorted bones and inverse bind matrices.
 * @property {THREE.Bone[]} roots All roots of the bone forest.
 * @property {THREE.AnimationClip[]} animations Rest-composed animation clips.
 * @property {Element[]} links Deferred animationlink elements.
 * @property {string} blendmode Source blending policy.
 */
/**
 * @typedef {object} OgreDiagnostic
 * @property {string} code E_UNSUPPORTED or E_CALLBACK.
 * @property {string} [path] Source element/directive path.
 * @property {object} [source] Preserved source subtree.
 * @property {Error} [cause] Exception thrown by an observer.
 */

/**
 * Load `.scene`, `.mesh.xml` and `.skeleton.xml` resources.
 * `load` resolves only after all required XML, material and texture dependencies.
 * Each operation has its own state; concurrent calls cannot overwrite one another.
 * `parse` is synchronous and performs no I/O; use `parseAsync` for dependencies.
 * Mesh roots are consistently Groups, including meshes with a single submesh.
 * @extends THREE.Loader
 * @example
 * const loader = new OgreMaxLoader().setPath('/models/');
 * const object = await loader.load('robot.scene');
 * scene.add(object);
 */
export class OgreMaxLoader extends THREE.Loader {
  /**
   * Reject unknown elements instead of reporting diagnostics.
   * @type {boolean}
   */
  strict = false;
  /**
   * Convert source up-axis and units to Y-up metres when true.
   * @type {boolean}
   */
  convertCoordinates = false;
  /**
   * Texture classification; StarMade is opt-in.
   * @type {'ogre'|'starmade'}
   */
  materialProfile = 'ogre';
  /**
   * Caller-owned material library.
   * @type {Map<string, THREE.Material>}
   */
  materials = new Map();
  /**
   * Optional injected texture transport.
   * @type {THREE.TextureLoader|undefined}
   */
  textureLoader;
  #texturePath = '';
  /**
   * Diagnostics from the last completed operation.
   * @type {Array<object>}
   */
  diagnostics = [];
  /** @param {THREE.LoadingManager} [manager] Application loading manager. */
  constructor(manager) { super(manager); }
  /** @returns {string} Explicit texture directory, or the material directory. */
  get texturePath() { return this.#texturePath; }
  /**
   * Configure an explicit texture directory.
   * @param {string} value Texture base URL.
   * @throws {OgreMaxError} For nonstrings.
   */
  set texturePath(value) { check(typeof value === 'string', 'texturePath must be a string', 'E_RUNTIME'); this.#texturePath = value; }

  /**
   * Load a document and its dependencies. Resource errors reject exactly once.
   * Callback exceptions produce E_CALLBACK diagnostics without changing the outcome.
   * @param {string} url URL relative to setPath(), or an absolute URL.
   * @param {function((THREE.Object3D|object)):void} [onLoad] Completion observer.
   * @param {function(number,number):void} [onProgress] Per-request bytes and total.
   * @param {function(Error):void} [onError] Failure observer, called once.
   * @returns {Promise<THREE.Object3D|object>} Fully loaded scene, mesh Group or skeleton.
   * @throws {OgreMaxError} E_IO, E_XML, E_FORMAT, E_RANGE or E_UNSUPPORTED.
   */
  async load(url, onLoad, onProgress, onError) {
    const context = new Resources(this, onProgress);
    const resolved = resolveURL(url, this.path);
    const sentinel = `OgreMaxLoader:${THREE.MathUtils.generateUUID()}`;
    this.manager.itemStart(sentinel);
    let result;
    try {
      result = await this._build(documentRoot(await context.text(resolved)), resolved, context, []);
      await Promise.all(context.pending);
    } catch (error) {
      context.dispose();
      this.diagnostics = context.diagnostics;
      notify(onError, error, this.diagnostics);
      this.manager.itemError(sentinel);
      this.manager.itemEnd(sentinel);
      throw error;
    }
    this.diagnostics = context.diagnostics;
    notify(onLoad, result, this.diagnostics);
    this.manager.itemEnd(sentinel);
    return result;
  }

  /**
   * Parse without I/O. Unresolved meshes stay Mesh objects with skin attributes;
   * scene entities remain placeholders until parseAsync/load resolves dependencies.
   * @param {string|XMLDocument} xml XML source or parsed document.
   * @returns {ParsedOgreDocument} Keyed result.
   * @throws {OgreMaxError} Malformed documents or invalid geometry/animation data.
   */
  parse(xml) {
    const context = new Resources(this);
    context.convertCoordinates = this.convertCoordinates;
    const node = documentRoot(xml);
    let result;
    switch (node.nodeName) {
      case 'mesh': result = { mesh: mesh(node, context).root }; break;
      case 'scene': result = { scene: scene(node, context).root }; break;
      case 'skeleton': result = { skeleton: skeleton(node) }; break;
      default: throw new OgreMaxError('E_XML', `Unknown root ${node.nodeName}`);
    }
    this.diagnostics = context.diagnostics;
    return result;
  }

  /**
   * Parse XML in memory and fetch its dependencies.
   * @param {string|XMLDocument} xml Source document.
   * @param {string} [url=''] Document URL for resolving relative dependencies.
   * @returns {Promise<THREE.Object3D|object>} Same assembled value as load().
   * @throws {OgreMaxError} Parsing, resource or conversion failure.
   */
  async parseAsync(xml, url = '') {
    const context = new Resources(this);
    try {
      const result = await this._build(documentRoot(xml), url, context, []);
      await Promise.all(context.pending);
      this.diagnostics = context.diagnostics;
      return result;
    } catch (error) { context.dispose(); throw error; }
  }

  /**
   * Build a resource, detecting dependency cycles along the current path.
   * @internal
   * @param {Element} node XML root.
   * @param {string} url Canonical source URL.
   * @param {Resources} context Resource ownership and material library.
   * @param {string[]} ancestors Current dependency path.
   * @returns {Promise<THREE.Object3D|object>} Built resource.
   */
  async _build(node, url, context, ancestors) {
    check(!ancestors.includes(url), `Cyclic dependency ${url}`);
    const lineage = [...ancestors, url];
    const directory = baseURL(url);
    const loadChild = async reference => {
      const target = resolveURL(xmlURL(reference), directory);
      return this._build(documentRoot(await context.text(target)), target, context, lineage);
    };
    if (node.nodeName === 'skeleton') {
      const data = skeleton(node);
      for (const link of data.links) {
        const linked = await loadChild(required(link, 'skeletonName'));
        const scale = number(link, 'scale', 1);
        for (const original of linked.animations) {
          const clip = original.clone();
          for (const track of clip.tracks) {
            const [uuid, property] = track.name.split('.');
            const source = linked.skeleton.bones.find(b => b.uuid === uuid);
            const target = data.skeleton.bones.find(b => b.name === source.name);
            check(target, `Linked animation bone ${source.name} missing`, 'E_RANGE');
            track.name = `${target.uuid}.${property}`;
            if (property === 'position') {
              for (let i = 0; i < track.values.length; i++) track.values[i] = (track.values[i] - source.position.getComponent(i % 3)) * scale + target.position.getComponent(i % 3);
            } else if (property === 'quaternion') {
              const inverse = source.quaternion.clone().invert();
              for (let i = 0; i < track.values.length; i += 4) new THREE.Quaternion().fromArray(track.values, i).premultiply(inverse).premultiply(target.quaternion).normalize().toArray(track.values, i);
            } else {
              for (let i = 0; i < track.values.length; i++) {
                const component = i % 3;
                check(source.scale.getComponent(component) !== 0, 'Zero linked skeleton rest scale');
                track.values[i] *= target.scale.getComponent(component) / source.scale.getComponent(component);
              }
            }
          }
          data.animations.push(clip);
        }
      }
      return data;
    }
    if (node.nodeName === 'mesh') {
      const data = mesh(node, context);
      context.retain(data.root);
      if (data.skeletonLink) {
        bindSkeleton(data.root, data.objects, await loadChild(required(data.skeletonLink, 'name')));
        context.retain(data.root);
      }
      else check(!data.objects.some(o => o.geometry.hasAttribute('skinIndex')), 'Bone assignments require skeletonlink');
      const missing = data.objects.some(o => o.userData.materialName && !context.materials.has(o.userData.materialName));
      if (missing) await this._materials(companionURL(url), context);
      for (const object of data.objects) {
        if (object.userData.materialName) object.material = context.material(object.userData.materialName);
        this._passes(object);
      }
      if (!data.lod) return data.root;
      check(/distance/i.test(attr(data.lod, 'strategy', 'Distance')), 'Only distance LOD is supported', 'E_UNSUPPORTED');
      const lod = new THREE.LOD();
      lod.addLevel(data.root, 0);
      for (const level of children(data.lod)) {
        let object;
        if (level.nodeName === 'lodmanual') object = await loadChild(required(level, 'meshname'));
        else {
          check(level.nodeName === 'lodgenerated', 'Unknown LOD element');
          check(!data.skeletonLink, 'Generated skinned LOD requires adaptation', 'E_UNSUPPORTED');
          object = data.root.clone();
          for (const list of children(level, 'lodfacelist')) {
            const sub = object.children[integer(list, 'submeshindex', NaN)];
            check(sub, 'Invalid LOD submesh', 'E_RANGE');
            sub.geometry = sub.geometry.clone();
            sub.geometry.setIndex(faces(list, sub.geometry.attributes.position.count));
          }
        }
        lod.addLevel(object, number(level, 'value', NaN));
      }
      check(integer(data.lod, 'numlevels', lod.levels.length) === lod.levels.length, 'LOD level count mismatch');
      lod.animations = data.root.animations;
      return lod;
    }
    check(node.nodeName === 'scene', `Unknown root ${node.nodeName}`, 'E_XML');
    const externals = children(child(node, 'externals'), 'item');
    for (const item of externals) {
      if (attr(item, 'type') === 'material') await this._materials(resolveURL(required(child(item, 'file'), 'name'), directory), context);
    }
    const materialNames = Array.from(node.getElementsByTagName('subentity')).map(n => attr(n, 'materialName'));
    if (materialNames.some(name => name && !context.materials.has(name))) await this._materials(companionURL(url), context);
    context.convertCoordinates = this.convertCoordinates;
    const data = scene(node, context);
    context.retain(data.root);
    for (const entity of data.entities) {
      const object = await loadChild(required(entity.node, 'meshFile'));
      entity.parent.add(object);
      const renderables = [];
      object.traverse(o => { if (o.userData.materialSlot !== undefined) renderables.push(o); });
      for (const mesh of renderables) {
        mesh.castShadow = bool(entity.node, 'castShadows', false);
        mesh.receiveShadow = bool(entity.node, 'receiveShadows', false);
        const materialName = attr(entity.node, 'material');
        if (materialName) mesh.material = context.material(materialName);
      }
      for (const sub of children(child(entity.node, 'subentities'), 'subentity')) {
        const index = integer(sub, 'index', NaN);
        const targets = renderables.filter(o => o.userData.materialSlot === index);
        check(targets.length, 'Subentity index out of range', 'E_RANGE');
        for (const target of targets) {
          target.material = context.material(required(sub, 'materialName'));
          target.renderOrder = integer(sub, 'renderQueue') * 65536 + integer(sub, 'renderQueuePriority');
        }
      }
      for (const renderable of renderables) this._passes(renderable);
      for (const attachment of children(child(entity.node, 'boneAttachments'), 'boneAttachment')) {
        const boneName = required(attachment, 'bone');
        let bone;
        object.traverse(candidate => { if (candidate.isBone && candidate.name === boneName) bone = candidate; });
        check(bone?.isBone, 'Attachment references unknown bone', 'E_RANGE');
        const anchor = transform(attachment, new THREE.Group());
        anchor.name = attr(attachment, 'name', `attachment:${bone.name}`);
        bone.add(anchor);
      }
      data.root.animations.push(...object.animations);
      entity.parent.animations = object.animations;
    }
    data.root.updateMatrixWorld(true);
    return data.root;
  }

  /**
   * Refresh selected material passes after applying entity-specific overrides.
   * @internal
   * @param {THREE.Mesh} object Primary draw object.
   * @returns {void}
   */
  _passes(object) {
    for (const child of [...object.children]) if (child.userData.ogrePass) object.remove(child);
    if (object.geometry.hasAttribute('color') && !object.material.vertexColors) {
      const material = object.material.clone();
      material.userData = { ...object.material.userData };
      material.vertexColors = true;
      object.material = material;
    }
    for (const material of object.material.userData.passes || []) {
      const pass = object.clone(false);
      pass.userData = { ogrePass: true };
      pass.material = material;
      pass.renderOrder = object.renderOrder + object.children.length + 1;
      object.add(pass);
    }
  }

  /**
   * Parse a material script into the operation's library and track image dependencies.
   * @internal
   * @param {string} url Script URL.
   * @param {Resources} context Operation resource state.
   * @returns {Promise<void>}
   * @throws {OgreMaxError|DotMaterialError} Transport or script conversion error.
   */
  async _materials(url, context) {
    const list = materials(await context.text(url), {
      strict: this.strict, diagnostics: context.diagnostics, profile: this.materialProfile,
      texture: name => context.texture(resolveURL(name, this.texturePath || baseURL(url)))
    });
    for (const material of list) { context.materials.set(material.name, material); context.allocated.add(material); }
  }
}

/**
 * OGRE material loader. Syntax parsing is independent of texture I/O.
 * The first technique is selected; additional techniques produce diagnostics.
 * Selected passes are available in material.userData.passes.
 * @extends THREE.Loader
 */
export class DotMaterialLoader extends THREE.Loader {
  /**
   * Reject unsupported directives when enabled.
   * @type {boolean}
   */
  strict = false;
  /**
   * Texture naming interpretation.
   * @type {'ogre'|'starmade'}
   */
  materialProfile = 'ogre';
  /**
   * Initial resource library.
   * @type {Map<string,THREE.Material>}
   */
  materials = new Map();
  /**
   * Conversion and callback diagnostics.
   * @type {Array<object>}
   */
  diagnostics = [];
  #texturePath = '';
  /** @param {THREE.LoadingManager} [manager] Application resource manager. */
  constructor(manager) { super(manager); this.textureLoader = new THREE.TextureLoader(this.manager); }
  /** @returns {string} Texture directory override. */
  get texturePath() { return this.#texturePath; }
  /**
   * Configure the directory for referenced textures.
   * @param {string} value Texture directory.
   * @throws {DotMaterialError} For nonstrings.
   */
  set texturePath(value) {
    if (typeof value !== 'string') throw new DotMaterialError('E_RUNTIME', 'texturePath must be a string');
    this.#texturePath = value;
  }
  /**
   * Parse without I/O. Textures are placeholders with source URLs in userData.url.
   * @param {string} text Material source.
   * @param {string} [texturePath=''] Base URL for texture placeholders.
   * @returns {THREE.Material[]} Selected techniques and their passes.
   * @throws {OgreMaxError|DotMaterialError} Invalid or unsupported script.
   */
  parse(text, texturePath = '') {
    this.diagnostics = [];
    return materials(text, { strict: this.strict, diagnostics: this.diagnostics, profile: this.materialProfile, texture: name => {
      const texture = new THREE.Texture(); texture.userData.url = resolveURL(name, texturePath); return texture;
    } });
  }
  /**
   * Load material text and wait for every referenced texture.
   * @param {string} url Script URL, relative to setPath().
   * @param {function(THREE.Material[]):void} [onLoad] Success observer.
   * @param {function(number,number):void} [onProgress] Per-request byte progress.
   * @param {function(Error):void} [onError] Failure observer.
   * @returns {Promise<THREE.Material[]>} Materials with loaded textures.
   * @throws {OgreMaxError|DotMaterialError} Resource or parsing error.
   */
  async load(url, onLoad, onProgress, onError) {
    const context = new Resources(this, onProgress);
    const resolved = resolveURL(url, this.path);
    let list;
    try {
      list = materials(await context.text(resolved), { strict: this.strict, diagnostics: context.diagnostics, profile: this.materialProfile, texture: name => context.texture(resolveURL(name, this.texturePath || baseURL(resolved))) });
      for (const material of list) context.allocated.add(material);
      await Promise.all(context.pending);
    } catch (error) { context.dispose(); notify(onError, error, context.diagnostics); throw error; }
    this.diagnostics = context.diagnostics;
    notify(onLoad, list, this.diagnostics);
    return list;
  }
}
