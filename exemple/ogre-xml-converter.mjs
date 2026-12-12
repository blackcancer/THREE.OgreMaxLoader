import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Create a Node-only adapter for trusted local assets using OgreXMLConverter.
 * Install OGRE's command-line tools separately. Pass an absolute executable
 * path or a command available on PATH. The converter runs in a private
 * directory per invocation. Neither source URLs nor XML names become paths
 * or shell commands. Use an isolated worker for untrusted native input.
 * @param {string} [executable='OgreXMLConverter'] - Administrator-selected executable.
 * @returns {function(object):Promise<string>} Adapter for mesh and skeleton.
 * @example
 * const convert = ogreXMLConverter('/usr/bin/OgreXMLConverter');
 * loader.adapters.mesh = loader.adapters.skeleton = convert;
 * const scene = await loader.load('https://localhost/assets/PlayerMdl.scene');
 */
export function ogreXMLConverter(executable = 'OgreXMLConverter') {
  return async ({ kind, bytes }) => {
    if (kind !== 'mesh' && kind !== 'skeleton') throw new TypeError('Expected mesh or skeleton');
    const cwd = await mkdtemp(join(tmpdir(), 'ogre-xml-'));
    const input = 'source.' + kind, output = input + '.xml';
    try {
      await writeFile(join(cwd, input), new Uint8Array(bytes));
      await run(executable, ['-q', input, output], { cwd, timeout: 60000 });
      return await readFile(join(cwd, output), 'utf8');
    } finally {
      await rm(cwd, { force: true, recursive: true });
    }
  };
}
