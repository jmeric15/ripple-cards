import { describe, expect, it } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';
import { mergeImport } from './merge';

// Acceptance, plan step 2 (mergeImport with a target deck). request.md Gate 0 Q2: ""Not in this
// file" will then only look inside that deck"; m10 plan F4 "a row whose key matches a card in
// another deck leaves that card unchanged and counts it as `inOtherDecks`", N2 (front-only match
// in another deck: the same), N3 "Move them into <deck>", R3-4 "test a front-only match moving
// with its history" (app-made cards keep their key).
const NOW = 1_800_000_000_000;
const SCHEDULE = { due: 5, stability: 1, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const row = (front: string, back: string, id?: string): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...(id ? { id } : {}),
});
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const HOLA = stored('front:hola', 'hola', { back: 'hi', schedule: SCHEDULE });
const APP_HOLA = stored('id:app-1', 'hola', { id: 'app-1', back: 'hi', schedule: SCHEDULE });

describe('mergeImport into a deck: new cards (plan step 2)', () => {
  // plan: "New cards get the target deck (absent for My words)"
  it.each([
    ['Spanish', { deck: 'Spanish' }],
    ['My words', {}],
  ])('a new card imported into %s', (deck, extra) => {
    expect(mergeImport([], [row('hola', 'hello')], NOW, deck).put).toEqual([
      {
        key: 'front:hola',
        front: 'hola',
        back: 'hello',
        tags: [],
        archived: false,
        createdAt: NOW,
        ...extra,
      },
    ]);
  });

  // plan Tests: "new cards' deck spelling taken from an existing deck by deckKey"
  it("takes the existing deck's spelling", () => {
    const gato = stored('front:gato', 'gato', { deck: 'Spanish' });
    const plan = mergeImport([gato], [row('gato', 'b'), row('perro', 'dog')], NOW, ' spanish ');
    expect(plan.put.map((c) => [c.front, c.deck])).toEqual([['perro', 'Spanish']]);
  });
});

describe('mergeImport into a deck: missing (plan step 2)', () => {
  // plan: "`missing` = active, not app-made, unclaimed cards in the target deck only"; Tests:
  // "another deck's card, archived or not, never listed"
  it('lists only unclaimed cards of the target deck', () => {
    const gato = stored('front:gato', 'gato', { deck: 'Spanish' });
    const perro = stored('front:perro', 'perro');
    const chat = stored('front:chat', 'chat', { deck: 'French', archived: true });
    const pez = stored('front:pez', 'pez', { deck: 'Spanish', archived: true });
    const plan = mergeImport([gato, perro, chat, pez], [row('nuevo', 'new')], NOW, 'Spanish');
    expect(plan.missing).toEqual([gato]);
  });
});

describe('mergeImport: a match in another deck (plan step 2)', () => {
  // plan: "leaves that card untouched and counts in `plan.inOtherDecks` (a number)"; Tests:
  // "other-deck match by key and by front fallback (app-made "hola" in My words + spanish.csv into
  // Spanish) untouched and counted"
  it.each([
    ['by key', HOLA],
    ['by the front fallback (app-made)', APP_HOLA],
  ])('leaves it untouched and counts it, matched %s', (_, card) => {
    const plan = mergeImport([card], [row('hola', 'hello')], NOW, 'Spanish');
    expect(plan).toMatchObject({ put: [], rekeyed: [], added: 0, updated: 0, inOtherDecks: 1 });
    expect(plan.missing).toEqual([]);
  });

  // plan: "Matching stays store-wide … so a front lives in one deck only"; ImportPlan gains
  // `inOtherDecks: number`
  it('counts none when every match is in the target deck', () => {
    const plan = mergeImport([HOLA], [row('hola', 'hi')], NOW, 'My words');
    expect(plan).toMatchObject({ put: [], unchanged: 1, inOtherDecks: 0 });
  });
});

describe('mergeImport with move: true (plan step 2)', () => {
  // plan: "With `move: true` such cards are instead updated from the row … and get the target deck"
  it('updates the card from the row and moves it into the deck', () => {
    const plan = mergeImport([HOLA], [row('hola', 'hello')], NOW, 'Spanish', { move: true });
    expect(plan.put).toEqual([{ ...HOLA, back: 'hello', deck: 'Spanish' }]);
    expect(plan).toMatchObject({ rekeyed: [], added: 0, updated: 1 });
  });

  // plan: "(re-keyed by the usual rules, history moves, app-made keep their key)"; R3-4
  it('re-keys a front-only match by the usual rules', () => {
    const plan = mergeImport([HOLA], [row('hola', 'hello', 'c9')], NOW, 'Spanish', { move: true });
    expect(plan.rekeyed).toEqual([{ from: 'front:hola', to: 'id:c9' }]);
    expect(plan.put).toEqual([{ ...HOLA, key: 'id:c9', id: 'c9', back: 'hello', deck: 'Spanish' }]);
  });

  it('keeps an app-made card on its key', () => {
    const plan = mergeImport([APP_HOLA], [row('hola', 'hello', 'c9')], NOW, 'Spanish', {
      move: true,
    });
    expect(plan.rekeyed).toEqual([]);
    expect(plan.put).toEqual([{ ...APP_HOLA, back: 'hello', deck: 'Spanish' }]);
  });

  // plan: "New cards get the target deck (absent for My words)" — moving into My words drops it
  it('moving into My words leaves no deck stored', () => {
    const gato = stored('front:gato', 'gato', { deck: 'Spanish' });
    const plan = mergeImport([gato], [row('gato', 'cat')], NOW, 'My words', { move: true });
    expect(plan.put).toEqual([
      { key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
    ]);
  });
});
