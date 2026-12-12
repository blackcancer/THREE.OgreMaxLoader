import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function checkLedger(dtdPath, ledgerPath) {
  const [dtd, ledger] = await Promise.all([
    readFile(new URL(dtdPath, import.meta.url), 'utf8'),
    readFile(new URL(ledgerPath, import.meta.url), 'utf8')
  ]);
  const elements = [...dtd.matchAll(/^<!ELEMENT\s+(\w+)/gm)].map(match => match[1]).sort();
  const rows = [...ledger.matchAll(/^\| `(\w+)` \| ([^|]*) \|/gm)];
  assert.equal(rows.length, elements.length, 'one inventory row per DTD element');
  assert.deepEqual(rows.map(row => row[1]).sort(), elements);
  const attributes = new Map([...dtd.matchAll(/<!ATTLIST\s+(\w+)([\s\S]*?)>/g)].map(match => {
    const fields = [...match[2].matchAll(/^\s*(\w+)\s+(?:CDATA|ID|\([^)]*\))\s+(#REQUIRED|#IMPLIED|#FIXED\s+"[^"]*"|"[^"]*")/gm)]
      .map(field => [field[1], field[2] === '#REQUIRED' ? 'required' : field[2] === '#IMPLIED' ? 'implied'
        : field[2].startsWith('#FIXED') ? `fixed ${field[2].slice(8, -1)}` : field[2].slice(1, -1) || 'empty']);
    return [match[1], fields.sort((a, b) => a[0].localeCompare(b[0]))];
  }));
  for (const row of rows) {
    const documented = [...row[2].matchAll(/`(\w+)` \(([^)]+)\)/g)]
      .map(field => [field[1], field[2]]).sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(documented, attributes.get(row[1]) || [], `${row[1]} fields/defaults must match the DTD`);
  }
}

test('mesh XML ledger enumerates every pinned DTD element, attribute and default', () =>
  checkLedger('../docs/reference/ogremeshxml.dtd', '../docs/MESH-XML-INVENTORY.md'));

test('skeleton XML ledger enumerates every pinned DTD element, attribute and default', () =>
  checkLedger('../docs/reference/ogreskeletonxml.dtd', '../docs/SKELETON-XML-INVENTORY.md'));

test('DotScene XML ledger enumerates every pinned DTD element, attribute and default', () =>
  checkLedger('../docs/reference/dotscene.dtd', '../docs/DOTSCENE-XML-INVENTORY.md'));
