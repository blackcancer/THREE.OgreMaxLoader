import { DOMParser } from '@xmldom/xmldom';
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
globalThis.DOMParser = class extends DOMParser {
  constructor() { super({ onError: (level, message) => { throw new Error(message); } }); }
};
export const xml = text => new globalThis.DOMParser().parseFromString(text, 'application/xml').documentElement;
export const positions = '<vertex><position x="0" y="0" z="0"/></vertex><vertex><position x="1" y="0" z="0"/></vertex><vertex><position x="0" y="1" z="0"/></vertex>';
export const geo = `<geometry vertexcount="3"><vertexbuffer positions="true">${positions}</vertexbuffer></geometry>`;
export const face = '<faces count="1"><face v1="0" v2="1" v3="2"/></faces>';
export const submesh = (extra = '', attrs = '') => `<submesh usesharedvertices="false" ${attrs}>${geo}${face}${extra}</submesh>`;
export const meshXML = (extra = '', sub = submesh()) => `<mesh><submeshes>${sub}</submeshes>${extra}</mesh>`;
export const bone = (id = 0, name = 'root', extra = '') => `<bone id="${id}" name="${name}"><position x="0" y="0" z="0"/>${extra}</bone>`;
export const skeletonXML = (extra = '', bones = bone()) => `<skeleton><bones>${bones}</bones>${extra}</skeleton>`;
export const weights = '<boneassignments>' + [0, 1, 2].map(i => `<vertexboneassignment vertexindex="${i}" boneindex="0" weight="1"/>`).join('') + '</boneassignments>';
export const materialXML = (commands = '', extra = '') => `material test { technique { pass {\n${commands}\n} ${extra} } }`;
export const context = () => ({ strict: false, diagnostics: [], convertCoordinates: false, material: () => new THREE.MeshPhongMaterial() });
export function transport(t, resources) {
  const requests = [];
  t.mock.method(THREE.FileLoader.prototype, 'load', function(url, done, progress, fail) {
    requests.push({ url, credentials: this.withCredentials, headers: this.requestHeader });
    this.manager.itemStart(url);
    queueMicrotask(async () => {
      try {
        const resource = resources[url];
        if (resource === undefined || resource instanceof Error) throw resource || new Error(url);
        const text = typeof resource === 'function' ? await resource() : resource;
        progress?.({ loaded: text.length, total: text.length });
        done(text);
      } catch (error) { fail(error); this.manager.itemError(url); }
      finally { this.manager.itemEnd(url); }
    });
    return this;
  });
  return requests;
}
export const fixture = name => readFile(new URL(`../exemple/res/models/${name}`, import.meta.url), 'utf8');
