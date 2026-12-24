import { describe, expect, it } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';
import { mergeAdd, mergeImport, type ImportPlan } from './merge';

// Sources: project-plan "Decisions › Merge on re-import"; plan.md Step 2 (rules and test list).
const NOW = 1_800_000_000_000;
const OLD = 1_700_000_000_000;

const row = (front: string, back: string, extra: Partial<ParsedCard> = {}): ParsedCard => ({
  front,
  back,
  tags: [],
  line: 2,
  ...extra,
});
const stored = (
  key: string,
  front: string,
  back: string,
  extra: Partial<StoredCard> = {},
): StoredCard => ({ key, front, back, tags: [], archived: false, createdAt: OLD, ...extra });
// M10 8.1b: a file import's plan also counts rows whose card is in another deck.
const EMPTY: ImportPlan = {
  ...{ put: [], rekeyed: [], added: 0, updated: 0, unchanged: 0, missing: [] },
  inOtherDecks: 0,
};
const plan = (p: Partial<ImportPlan>): ImportPlan => ({ ...EMPTY, ...p });

// An extra stored field stands in for PR 6's schedule (plan Step 2 test list).
const SCHEDULE = { due: 5, stability: 1, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const scheduled = { ...stored('front:hola', 'hola', 'hello'), schedule: SCHEDULE };
const scheduledWithId = { ...stored('id:7', 'hola', 'hello', { id: '7' }), schedule: SCHEDULE };
const active = stored('front:uno', 'uno', 'one');
const archived = stored('front:dos', 'dos', 'two', { archived: true });

describe('mergeImport', () => {
  it.each([
    {
      // plan Step 2: "Unmatched row → a new StoredCard with archived: false, createdAt = now"
      name: 'adds a new row as a new card',
      existing: [],
      parsed: [row('Hola', 'hello', { notes: 'hi', tags: ['a1'] })],
      expected: plan({
        put: [
          {
            ...stored('front:hola', 'Hola', 'hello', { notes: 'hi', tags: ['a1'] }),
            createdAt: NOW,
          },
        ],
        added: 1,
      }),
    },
    {
      // project-plan: "A row with a known key updates back, example, notes and tags but keeps the
      // scheduling state"; plan Step 2: createdAt and any other stored fields are kept
      name: 'updates a known card, keeping createdAt and other stored fields',
      existing: [scheduled],
      parsed: [row('hola', 'hi', { example: 'Hola, Ana', tags: ['x'] })],
      expected: plan({
        put: [{ ...scheduled, back: 'hi', example: 'Hola, Ana', tags: ['x'] }],
        updated: 1,
      }),
    },
    {
      // plan Step 2: front takes the file's value "so case or spacing changes on the front show"
      name: 'shows a case/spacing change on the front under the same key',
      existing: [stored('front:hola mundo', 'hola mundo', 'hello world')],
      parsed: [row('Hola  Mundo', 'hello world')],
      expected: plan({
        put: [stored('front:hola mundo', 'Hola  Mundo', 'hello world')],
        updated: 1,
      }),
    },
    {
      // plan Step 2: nothing changed → `unchanged`, not in put; a stored `example: undefined`
      // equals an absent one
      name: 'leaves an unchanged card out of put, even with a stored example: undefined',
      existing: [stored('front:hola', 'hola', 'hello', { example: undefined, tags: ['a'] })],
      parsed: [row('hola', 'hello', { tags: ['a'] })],
      expected: plan({ unchanged: 1 }),
    },
    {
      // plan Step 2: "archived becomes false (a card back in the file is wanted again)"
      name: 'unarchives an archived card that is back in the file',
      existing: [stored('front:hola', 'hola', 'hello', { archived: true })],
      parsed: [row('hola', 'hello')],
      expected: plan({ put: [stored('front:hola', 'hola', 'hello')], updated: 1 }),
    },
    {
      // project-plan: cards missing from the file are kept and listed; plan Step 2: "Stored, not
      // archived, unclaimed → missing"
      name: 'lists unclaimed active cards as missing, not archived ones',
      existing: [active, archived],
      parsed: [row('tres', 'three')],
      expected: plan({
        put: [{ ...stored('front:tres', 'tres', 'three'), createdAt: NOW }],
        added: 1,
        missing: [active],
      }),
    },
    {
      // project-plan: covers "an id column added later"; plan Step 2 rule 2 (re-key, old key in
      // rekeyed, progress kept)
      name: 're-keys a card when an id column is added later',
      existing: [scheduled],
      parsed: [row('hola', 'hello', { id: '7' })],
      expected: plan({
        put: [{ ...scheduled, key: 'id:7', id: '7' }],
        rekeyed: [{ from: 'front:hola', to: 'id:7' }],
        updated: 1,
      }),
    },
    {
      // plan Step 2 test: "an id column removed later re-keys back"
      name: 're-keys a card back when the id column is removed',
      existing: [scheduledWithId],
      parsed: [row('Hola', 'hello')],
      expected: plan({
        put: [{ ...scheduledWithId, key: 'front:hola', front: 'Hola', id: undefined }],
        rekeyed: [{ from: 'id:7', to: 'front:hola' }],
        updated: 1,
      }),
    },
    {
      // plan Step 2 rule 1 runs before rule 2: "the exact match wins and the other row is added"
      name: 'lets the exact match win over the front-key fallback',
      existing: [stored('front:hola', 'hola', 'hello')],
      parsed: [row('hola', 'hello', { id: '7' }), row('hola', 'hello')],
      expected: plan({
        put: [{ ...stored('id:7', 'hola', 'hello', { id: '7' }), createdAt: NOW }],
        added: 1,
        unchanged: 1,
      }),
    },
    {
      // plan Step 2 rule 2: "two different ids are two different cards"
      name: 'adds a new id with the same front as a stored card with another id',
      existing: [stored('id:7', 'hola', 'hello', { id: '7' })],
      parsed: [row('hola', 'hello', { id: '8' })],
      expected: plan({
        put: [{ ...stored('id:8', 'hola', 'hello', { id: '8' }), createdAt: NOW }],
        added: 1,
        missing: [stored('id:7', 'hola', 'hello', { id: '7' })],
      }),
    },
    {
      // plan Step 2 test: "an empty file → nothing put, every active card missing"
      name: 'puts nothing for an empty file and lists every active card as missing',
      existing: [active, archived],
      parsed: [],
      expected: plan({ missing: [active] }),
    },
  ])('$name', ({ existing, parsed, expected }) => {
    expect(mergeImport(existing, parsed, NOW)).toEqual(expected);
  });

  // plan Step 2 rule 2: "A stored card is claimed at most once." (which row wins: Unsettled)
  it('lets only one row claim a stored card by front key', () => {
    const result = mergeImport(
      [scheduled],
      [row('hola', 'hello', { id: '7' }), row('hola', 'hello', { id: '8' })],
      NOW,
    );
    expect(result.rekeyed).toEqual([{ from: 'front:hola', to: 'id:7' }]);
    expect([result.added, result.updated, result.unchanged, result.missing]).toEqual([1, 1, 0, []]);
    expect(result.put.map((c) => c.key).sort()).toEqual(['id:7', 'id:8']);
    expect(result.put.map((c) => c.createdAt).sort()).toEqual([OLD, NOW]);
  });
});

// M5 PR 1 review: a pasted header with an Example column keeps the example
describe('mergeAdd examples', () => {
  const row = { front: 'perro', back: 'dog', example: 'el perro ladra', tags: [], line: 2 };
  it('stores the example a pasted row brings on a new card', () => {
    const { put } = mergeAdd([], [row], 5, () => 'app-1');
    expect(put[0]).toMatchObject({ key: 'id:app-1', example: 'el perro ladra' });
  });
});

// M5 PR 1 review round 2: a pasted Tags column reaches new cards
it('stores the tags a pasted row brings on a new card', () => {
  const row = { front: 'perro', back: 'dog', tags: ['animal'], line: 2 };
  expect(mergeAdd([], [row], 5, () => 'app-1').put[0].tags).toEqual(['animal']);
});
