import { describe, expect, it } from 'vitest';
import { cardKey } from '../cards/cardKey';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';
import { mergeAdd, mergeImport, type ImportPlan } from './merge';

// Acceptance, plan step 3 (plan.md:35-53). request.md:194-195 "A paste adds cards and never offers
// to archive the rest"; request.md:198 "Editing a card never cuts it off from its history".
const NOW = 1_800_000_000_000;
const OLD = 1_700_000_000_000;
const row = (front: string, back: string, extra: Partial<ParsedCard> = {}): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...extra,
});
const stored = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  ({ key, front, back, tags: [], archived: false, createdAt: OLD, ...extra }) as StoredCard;
const plan = (p: Partial<ImportPlan>): ImportPlan => ({
  ...{ put: [], rekeyed: [], added: 0, updated: 0, unchanged: 0, missing: [] },
  ...p,
});
// M10 8.1b: a file import's plan also counts rows whose card is in another deck.
const importPlan = (p: Partial<ImportPlan>) => plan({ inOtherDecks: 0, ...p });
// plan.md:31 the test seam: mergeAdd's newId parameter
const ids = () => {
  let n = 0;
  return () => `app-${++n}`;
};
const SCHEDULE = { due: 5, stability: 1, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const PASTED = stored('id:app-1', 'perro', 'dog', { id: 'app-1' });
const RICH = stored('id:app-1', 'perro', 'dog', {
  ...{ id: 'app-1', example: 'El perro ladra', notes: 'masc.', tags: ['a1'] },
  schedule: SCHEDULE,
});

describe('mergeImport over app-made cards', () => {
  // plan.md:36-39 matched by the front fallback: unchanged, not rewritten, never re-keyed
  it('finds an unchanged file row over a pasted card Unchanged', () => {
    expect(mergeImport([PASTED], [row('perro', 'dog')], NOW)).toEqual(importPlan({ unchanged: 1 }));
  });

  // plan.md:37 the put keeps the stored key and id; plan.md:39 no delete entry
  it('updates a pasted card in place, keeping its key and id', () => {
    expect(mergeImport([PASTED], [row('perro', 'hound')], NOW)).toEqual(
      importPlan({ put: [{ ...PASTED, back: 'hound' }], updated: 1 }),
    );
  });

  // plan.md:40 a row with its own id (an Anki guid) matches the app-made card by front
  it('matches a row with a guid to a pasted card instead of adding a second card', () => {
    const result = mergeImport([PASTED], [row('perro', 'dog', { id: 'guid-9' })], NOW);
    expect(result).toEqual(importPlan({ unchanged: 1 }));
  });

  // plan.md:41; request.md:195 "never offers to archive the rest"
  it('never lists an app-made card as missing', () => {
    const gato = stored('front:gato', 'gato', 'cat');
    const result = mergeImport([PASTED, gato], [row('hola', 'hello')], NOW);
    expect(result.missing).toEqual([gato]);
  });
});

describe('mergeAdd', () => {
  // plan.md:48-51 new cards: newId(), key cardKey({id}), tags [], createdAt now + n
  it('adds unmatched rows as app-made cards in paste order', () => {
    const parsed = [row('perro', 'dog'), row('gato', 'cat')];
    const card = (n: number, front: string, back: string) =>
      stored(`id:app-${n}`, front, back, { id: `app-${n}`, createdAt: NOW + n - 1 });
    expect(mergeAdd([], parsed, NOW, ids())).toEqual(
      plan({ put: [card(1, 'perro', 'dog'), card(2, 'gato', 'cat')], added: 2 }),
    );
  });

  // plan.md:43, 104 the active card wins over an archived one with the same front
  it('updates the active card when an archived one shares its front', () => {
    const archived = stored('front:perro', 'perro', 'dog', { archived: true });
    const active = stored('id:anki-1', 'Perro', 'dog', { id: 'anki-1' });
    const result = mergeAdd([archived, active], [row('perro', 'hound')], NOW, ids());
    expect(result).toMatchObject({ added: 0, updated: 1, rekeyed: [], missing: [] });
    expect(result.put).toHaveLength(1);
    expect(result.put[0]).toMatchObject({ key: 'id:anki-1', id: 'anki-1', back: 'hound' });
  });

  // plan.md:45 a matched card gets archived: false
  it('brings back an archived card', () => {
    const archived = stored('front:perro', 'perro', 'dog', { archived: true, schedule: SCHEDULE });
    expect(mergeAdd([archived], [row('perro', 'dog')], NOW, ids())).toEqual(
      plan({ put: [{ ...archived, archived: false }], updated: 1 }),
    );
  });

  // plan.md:46-47, 106 example, notes, tags and schedule kept; same back → Unchanged
  it('leaves a card with an example and notes Unchanged when the back is the same', () => {
    expect(mergeAdd([RICH], [row('perro', 'dog')], NOW, ids())).toEqual(plan({ unchanged: 1 }));
  });

  // plan.md:45-46 a new back is taken; everything else kept
  it('takes a new back and keeps the rest', () => {
    expect(mergeAdd([RICH], [row('perro', 'hound')], NOW, ids())).toEqual(
      plan({ put: [{ ...RICH, back: 'hound' }], updated: 1 }),
    );
  });

  // plan.md:45 notes only when the row has them (the tab 3rd column)
  it('takes the notes a row brings', () => {
    expect(mergeAdd([RICH], [row('perro', 'dog', { notes: 'm.' })], NOW, ids())).toEqual(
      plan({ put: [{ ...RICH, notes: 'm.' }], updated: 1 }),
    );
  });

  // request.md:231 (Gate 1, answer 2) the stored front is kept; plan.md:47 so case alone is Unchanged
  it('keeps the stored front when the pasted front differs only in case or spacing', () => {
    expect(mergeAdd([RICH], [row('PERRO', 'dog')], NOW, ids())).toEqual(plan({ unchanged: 1 }));
    expect(mergeAdd([RICH], [row('Perro ', 'hound')], NOW, ids())).toEqual(
      plan({ put: [{ ...RICH, back: 'hound' }], updated: 1 }),
    );
  });

  // request.md:232 (Gate 1, answer 3) a new card keeps a tab line's 3rd column as notes
  it('keeps the notes on a new pasted card', () => {
    const { put } = mergeAdd([], [row('perro', 'dog', { notes: 'masc.' })], NOW, ids());
    expect(put).toEqual([
      stored('id:app-1', 'perro', 'dog', { id: 'app-1', notes: 'masc.', createdAt: NOW }),
    ]);
  });

  // plan.md:52 delete and missing always empty; request.md:195
  it('never deletes and never lists missing cards', () => {
    const gato = stored('front:gato', 'gato', 'cat');
    const result = mergeAdd([RICH, gato], [row('sol', 'sun')], NOW, ids());
    expect(result).toMatchObject({ added: 1, rekeyed: [], missing: [] });
  });
});

// plan.md:53 every put satisfies key === cardKey(card), on every path
describe('the key invariant', () => {
  const anki = stored('id:anki-1', 'perro', 'dog', { id: 'anki-1' });
  it.each([
    ['file add', () => mergeImport([], [row('a', 'b')], NOW)],
    ['file update', () => mergeImport([stored('front:a', 'a', 'b')], [row('a', 'c')], NOW)],
    [
      'file re-key',
      () => mergeImport([stored('front:a', 'a', 'b')], [row('a', 'b', { id: '7' })], NOW),
    ],
    ['file over app-made', () => mergeImport([PASTED], [row('perro', 'hound')], NOW)],
    ['guid over app-made', () => mergeImport([PASTED], [row('perro', 'hound', { id: 'g' })], NOW)],
    ['paste add', () => mergeAdd([], [row('a', 'b')], NOW, ids())],
    ['paste update', () => mergeAdd([anki], [row('perro', 'hound')], NOW, ids())],
  ])('%s', (_, run) => {
    const { put } = run();
    expect(put.length).toBeGreaterThan(0);
    for (const card of put) expect(card.key).toBe(cardKey(card));
  });
});
