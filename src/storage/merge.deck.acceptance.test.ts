import { describe, expect, it } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';
import { mergeDeck, type ImportPlan } from './merge';

// Acceptance, plan step 2 (plan.md "### 2. A deck only adds"). request.md:228 "added the same
// way as a paste"; request.md:195 "never offers to archive the rest".
const NOW = 1_800_000_000_000;
const OLD = 1_700_000_000_000;
const TAG = 'Spanish basics';
const row = (front: string, back: string): ParsedCard => ({ front, back, tags: [TAG], line: 1 });
const stored = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  ({ key, front, back, tags: [], archived: false, createdAt: OLD, ...extra }) as StoredCard;
const plan = (p: Partial<ImportPlan>): ImportPlan => ({
  ...{ put: [], rekeyed: [], added: 0, updated: 0, unchanged: 0, missing: [] },
  ...p,
});
// plan.md step 2: the test seam, `newId = newAppId`
const ids = () => {
  let n = 0;
  return () => `app-${++n}`;
};
const SCHEDULE = { due: 5, stability: 1, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const MINE = stored('front:el perro', 'el perro', 'hound', {
  ...{ example: 'El perro ladra', notes: 'masc.', tags: ['a1'], schedule: SCHEDULE },
});

describe('mergeDeck', () => {
  // plan.md step 2: "Other rows become app-made cards, as in mergeAdd"; step 3 tags [deck.name]
  it('adds unmatched rows as app-made cards tagged with the deck', () => {
    const card = (n: number, front: string, back: string) =>
      stored(`id:app-${n}`, front, back, { id: `app-${n}`, tags: [TAG], createdAt: NOW + n - 1 });
    expect(mergeDeck([], [row('hola', 'hello'), row('adiós', 'goodbye')], NOW, ids())).toEqual(
      plan({ put: [card(1, 'hola', 'hello'), card(2, 'adiós', 'goodbye')], added: 2 }),
    );
  });

  // plan.md step 2: "only adds the row's tags that the card lacks. Its back, example, notes,
  // archived, key and schedule are untouched … Otherwise it counts as Updated."
  it("adds only the deck's tag to the user's card with the same front", () => {
    expect(mergeDeck([MINE], [row('El Perro', 'dog')], NOW, ids())).toEqual(
      plan({ put: [{ ...MINE, tags: ['a1', TAG] }], updated: 1 }),
    );
  });

  // plan.md step 2: "never … brings back a card they archived"
  it('keeps an archived card archived', () => {
    const archived = { ...MINE, archived: true };
    const result = mergeDeck([archived], [row('el perro', 'dog')], NOW, ids());
    expect(result).toEqual(plan({ put: [{ ...archived, tags: ['a1', TAG] }], updated: 1 }));
  });

  // plan.md step 2: "When the card already has every tag, the row counts as Unchanged"
  it('leaves a card that already has the tag Unchanged', () => {
    const tagged = { ...MINE, tags: ['a1', TAG] };
    expect(mergeDeck([tagged], [row('el perro', 'dog')], NOW, ids())).toEqual(
      plan({ unchanged: 1 }),
    );
  });

  // plan.md step 2: "matches a stored card (active first)"
  it('tags the active card when an archived one shares its front', () => {
    const archived = stored('front:el perro', 'el perro', 'dog', { archived: true });
    const active = stored('id:anki-1', 'El perro', 'dog', { id: 'anki-1' });
    const result = mergeDeck([archived, active], [row('el perro', 'dog')], NOW, ids());
    expect(result).toEqual(plan({ put: [{ ...active, tags: [TAG] }], updated: 1 }));
  });

  // plan.md step 2: "delete and missing are empty"; request.md:195
  it('never deletes and never lists missing cards', () => {
    const gato = stored('front:el gato', 'el gato', 'cat');
    const result = mergeDeck([MINE, gato], [row('hola', 'hello')], NOW, ids());
    expect(result).toMatchObject({ added: 1, rekeyed: [], missing: [] });
  });
});
