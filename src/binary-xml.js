import { adapterRequest, invokeAdapter, selectAdapter } from './adapters.js';
import { check, ownedDocumentRoot as documentRoot } from './xml.js';
import { xmlURL } from './resources.js';

/**
 * Convert one resolved OGRE binary into source XML. The callback receives
 * a transferable copy so a worker can take ownership without detaching the
 * transport cache. Only immutable text is shared between scene instances.
 * A converter cannot substitute a scene or inject a completed object graph.
 * @param {string} kind - Expected mesh or skeleton family.
 * @param {Function} adapter - Operation-local converter.
 * @param {string} url - Resolved resource, including any query or fragment.
 * @param {ArrayBuffer} bytes - Private transport cache value.
 * @param {object} context - Open resource transaction.
 * @returns {Promise<string>} XML source, parsed separately for each owner.
 * @throws {OgreMaxError} E_IO on invalid transport or E_ADAPTER on conversion failure.
 * @internal
 */
async function convert(kind, adapter, url, bytes, context) {
  check(bytes instanceof ArrayBuffer && bytes.byteLength > 0, 'Expected nonempty OGRE binary at ' + url, 'E_IO');
  const xml = await invokeAdapter(adapter, {
    ...adapterRequest(url, context), kind, bytes: bytes.slice(0)
  }, kind);
  check(typeof xml === 'string', kind + ' adapter must return XML text', 'E_ADAPTER');
  return xml;
}

/**
 * Open a mesh or skeleton reference under the captured resource policy.
 * Explicit XML references always stay XML. Without a selected converter,
 * dependencies keep the .xml suffix convention and top-level loads retain
 * their exact URL. Resource locations choose the real base for nested links.
 * @param {string} reference - Resolved entry URL or source dependency spelling.
 * @param {object} context - Resource operation owning I/O and conversion cache.
 * @param {string} [directory] - Parent directory, absent for top-level load.
 * @param {string} [expected] - Expected dependency family, absent at entry.
 * @returns {Promise<{url:string,root:Element}>} Original URL and fresh document root.
 * @throws {OgreMaxError} For transport, converter, XML or root-family errors.
 * @internal
 */
export async function openOgreDocument(reference, context, directory, expected) {
  const kind = /\.(mesh|skeleton)$/i.exec(reference.split(/[?#]/)[0])?.[1].toLowerCase();
  const adapter = kind && (!expected || expected === kind) && selectAdapter(kind, context);
  if (!adapter) {
    const { url, data } = directory === undefined ? { url: reference, data: await context.text(reference) } :
      await context.locations.open(xmlURL(reference),
        context.exportBases[expected === 'model' ? 'model' : 'meshXML'] ?? directory);
    return { url, root: documentRoot(data) };
  }
  const { url, data } = directory === undefined ? { url: reference, data: await context.binary(reference) } :
    await context.locations.open(reference, context.exportBases.mesh ?? directory, 'arraybuffer');
  if (!context.convertedXML.has(url)) context.convertedXML.set(url, convert(kind, adapter, url, data, context));
  const root = documentRoot(await context.convertedXML.get(url));
  check(root.nodeName === kind, 'Expected ' + kind + ' XML from adapter for ' + url, 'E_ADAPTER');
  return { url, root };
}
