import { describe, expect, it } from 'vitest';
import { readAnkiNotes } from './anki';
import { ApkgRefusal } from './refusal';
import { collectionEntry, dummyEntry, exportedPackage, openPackage } from './testAnki';
import type { TestCollection } from './testAnki';

// 19.1b Gate 1 items 8 and 9, and the filtered-deck order Anki's scheduler leaves (19.2 Step 1.4).
const BASIC = 101;
const words = (sql = ''): TestCollection => ({
  notetypes: [{ id: BASIC }],
  decks: [
    { id: 201, name: 'Russian' },
    { id: 202, name: 'Filtered' },
  ],
  notes: [1, 2, 3].map((id) => ({ id, mid: BASIC, fields: [`word${id}`, `meaning${id}`] })),
  cards: [
    { id: 11, nid: 1, did: 201, due: 2 },
    { id: 12, nid: 2, did: 202, odid: 201, due: 50 },
    { id: 13, nid: 3, did: 201, due: 3 },
  ],
  sql,
});
const fronts = async (format: 'latest' | 'legacy', sql?: string) =>
  (await readAnkiNotes(await exportedPackage(format, words(sql)))).map((note) => note.fields[0]);

describe.each(['latest', 'legacy'] as const)('a %s package', (format) => {
  // rslib scheduler/filtered/card.rs: move_into_filtered_deck keeps due in original_due
  it('orders a new card in a filtered deck by its home position (odue)', async () => {
    const homeFirst = 'UPDATE cards SET odue = 1 WHERE id = 12';
    expect(await fronts(format, homeFirst)).toEqual(['word2', 'word1', 'word3']);
  });

  // 19.1b Gate 1 item 8: a row id past 2^53 is refused, not rounded onto another note's id
  it.each([
    ['notes.id', 'UPDATE notes SET id = 9007199254740993 WHERE id = 1'],
    ['cards.nid', 'UPDATE cards SET nid = 9007199254740993 WHERE id = 11'],
    ['notes.mid', 'UPDATE notes SET mid = 9007199254740993 WHERE id = 1'],
    ['cards.due', 'UPDATE cards SET due = 9007199254740993 WHERE id = 11'],
  ])('refuses %s past 2^53', async (_, sql) => {
    await expect(fronts(format, sql)).rejects.toThrow(ApkgRefusal);
  });
});

// 19.1b Gate 1 item 9: protobuf field 1 repeated, the last value wins (as prost reads it)
describe('a repeated field 1', () => {
  const cloze = async (config: string) => {
    const sql = `UPDATE notetypes SET config = X'${config}' WHERE id = ${BASIC}`;
    const [note] = await readAnkiNotes(await exportedPackage('latest', words(sql)));
    return note.cloze;
  };

  it.each([
    ['08010800', false],
    ['08000801', true],
    ['0A01010801', true],
  ])('reads notetype config %s as cloze: %s', async (config, expected) => {
    expect(await cloze(config)).toBe(expected);
  });

  it('reads meta 08 09 08 03 as the latest collection', async () => {
    const zip = await openPackage([
      { name: 'meta', data: Uint8Array.of(0x08, 0x09, 0x08, 0x03) },
      collectionEntry('collection.anki21b', words()),
      dummyEntry(),
    ]);
    expect(await readAnkiNotes(zip)).toHaveLength(3);
  });
});
