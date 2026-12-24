import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllCards, openRippleDb, type RippleDb } from '../storage/db';
import { decodeCardFile, importInto, readCardFile } from './runImport';

// Sources: plan.md Step 1 (rules and test list); project-plan Notes PR 3c/PR 4 ("try UTF-8 with
// `fatal: true`; on failure decode as windows-1252 and tell the user").
const NOW = 1_800_000_000_000;
// M10 8.1c: runImport became readCardFile then importInto; a one-deck import goes into My words.
const runImport = async (db: RippleDb, file: File, now: number) =>
  importInto(db, await readCardFile(db, file), 'My words', now);
const latin1 = (text: string) => new Uint8Array(Array.from(text, (c) => c.charCodeAt(0)));
const utf16 = (text: string, littleEndian: boolean) => {
  const view = new DataView(new ArrayBuffer(2 + text.length * 2));
  view.setUint16(0, 0xfeff, littleEndian); // the BOM: FF FE little-endian, FE FF big-endian
  for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), littleEndian);
  return new Uint8Array(view.buffer);
};
const file = (content: string | Uint8Array<ArrayBuffer>, name = 'cards.csv') =>
  new File([content], name);
const fronts = async () => (await getAllCards(db)).map((c) => c.front).sort();

let db: RippleDb;
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  db = await openRippleDb();
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

describe('decodeCardFile', () => {
  // plan Step 1: UTF-16 BOM → utf-16le/be; else UTF-8 fatal; on failure windows-1252 + fallback
  it.each([
    ['UTF-8', new TextEncoder().encode('café,coffee\n'), 'café,coffee\n', false],
    ['windows-1252', latin1('caf\xe9,coffee\n\x80,euro\n'), 'café,coffee\n€,euro\n', true],
    ['UTF-16LE with BOM', utf16('hola,hello\n', true), 'hola,hello\n', false],
    ['UTF-16BE with BOM', utf16('hola,hello\n', false), 'hola,hello\n', false],
  ])('decodes %s', (_, bytes, text, fallback) => {
    const decoded = decodeCardFile(new Uint8Array(bytes).buffer);
    // Whether a decoder keeps the BOM is not a rule here: parseCards tolerates one.
    expect({ ...decoded, text: decoded.text.replace(/^\uFEFF/, '') }).toEqual({ text, fallback });
  });
});

describe('runImport', () => {
  // plan Step 1: "a UTF-8 file imports"; returns { summary, skipped, duplicates, fallback }
  it('imports a UTF-8 file and passes on the parse report', async () => {
    const csv = 'front,back\nhola,hello\nadiós,goodbye\nhola,hi\n';
    expect(await runImport(db, file(csv), NOW)).toEqual({
      summary: { added: 2, updated: 0, unchanged: 0, missing: [], inOtherDecks: 0 }, // M10 8.1b
      skipped: [],
      duplicates: [{ front: 'hola', lines: [2, 4] }],
      fallback: false,
    });
    expect(await fronts()).toEqual(['adiós', 'hola']);
  });

  // plan Step 1: "a windows-1252 file with "café" imports as "café" with `fallback: true`"
  it('imports a windows-1252 file as café, flagged as a fallback', async () => {
    const result = await runImport(db, file(latin1('caf\xe9,coffee\n')), NOW);
    expect(result).toMatchObject({ fallback: true, summary: { added: 1 } });
    expect(await fronts()).toEqual(['café']);
  });

  // plan Step 1: "a UTF-16LE file with a BOM imports its fronts cleanly" (BE: same rule)
  it.each([true, false])('imports a UTF-16 file cleanly (little-endian: %s)', async (le) => {
    await runImport(db, file(utf16('hola,hello\nadiós,goodbye\n', le), 'cards.txt'), NOW);
    expect(await fronts()).toEqual(['adiós', 'hola']);
  });

  // plan Step 1: "re-importing reports unchanged"
  it('reports a re-imported file as unchanged', async () => {
    const csv = 'hola,hello\nadiós,goodbye\n';
    await runImport(db, file(csv), NOW);
    const again = await runImport(db, file(csv), NOW + 86_400_000);
    expect(again.summary).toEqual({
      added: 0,
      updated: 0,
      unchanged: 2,
      missing: [],
      inOtherDecks: 0,
    }); // M10 8.1b
  });

  // plan Step 1: a file with no usable rows (empty or every row skipped) doesn't call
  // importCards: summary null, the skipped lines returned, nothing written
  it.each([
    ['every row skipped', 'hola\nadiós\n', [1, 2]],
    ['empty', '', []],
  ])('writes nothing for a file with no usable rows (%s)', async (_, text, lines) => {
    await runImport(db, file('gato,cat\n'), NOW);
    const before = await getAllCards(db);
    const result = await runImport(db, file(text), NOW + 1);
    expect(result.summary).toBeNull();
    expect(result.skipped.map((s) => s.line)).toEqual(lines);
    expect(await getAllCards(db)).toEqual(before);
  });
});
