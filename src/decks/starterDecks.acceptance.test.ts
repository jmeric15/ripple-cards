import { describe, expect, it } from 'vitest';
import { cardKey } from '../cards/cardKey';
import { sameKey } from '../today/choice';
import { STARTER_DECKS } from './starterDecks';

// Acceptance, plan step 1 (plan.md "### 1. Deck data"). request.md:196 "5.2 Starter decks";
// request.md:228 "each about 30–50 words".
const front = (f: string) => cardKey({ front: f });
// Each rule runs over every deck from the real export, not a copied word list.
const each = STARTER_DECKS.map((d) => [d.name, d] as const);

describe('STARTER_DECKS', () => {
  // plan.md step 1: "in this order: spanish 'Spanish basics', french 'French basics', capitals
  // 'World capitals'"
  it('lists Spanish basics, French basics and World capitals in that order', () => {
    expect(STARTER_DECKS.map(({ id, name }) => [id, name])).toEqual([
      ['spanish', 'Spanish basics'],
      ['french', 'French basics'],
      ['capitals', 'World capitals'],
    ]);
  });
});

describe.each(each)('the data rules: %s', (_, d) => {
  // plan.md step 1: "40 cards each", within the rule "30–50 cards" (request.md:228)
  it('has 40 cards', () => {
    expect(d.cards).toHaveLength(40);
  });

  // plan.md step 1: "fronts unique within a deck by cardKey"
  it('has no two fronts with the same card key', () => {
    const keys = d.cards.map(([f]) => front(f));
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  // plan.md step 1: "backs unique within a deck by sameKey, so options are never synonyms"
  it('has no two backs with the same sameKey', () => {
    const keys = d.cards.map(([, b]) => sameKey(b));
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  // plan.md step 1: "no empty field"
  it('has no empty front or back', () => {
    expect(d.cards.filter(([f, b]) => f.trim() === '' || b.trim() === '')).toEqual([]);
  });

  // plan.md step 1: "no back with a comma, slash or parentheses"
  it('has no back with a comma, slash or parentheses', () => {
    expect(d.cards.filter(([, b]) => /[,/()]/.test(b))).toEqual([]);
  });
});

// plan.md step 1: "any front that appears in two decks has the same back in both"
it('gives a front shared by two decks the same back in both', () => {
  const backs = new Map<string, Set<string>>();
  for (const d of STARTER_DECKS) {
    for (const [f, b] of d.cards) backs.set(front(f), (backs.get(front(f)) ?? new Set()).add(b));
  }
  expect([...backs].filter(([, set]) => set.size > 1)).toEqual([]);
});

// plan.md step 1 answer convention: "English backs have no article and no 'to'"
it.each([['Spanish basics'], ['French basics']])('%s backs have no article or "to"', (name) => {
  const d = STARTER_DECKS.find((x) => x.name === name)!;
  expect(d.cards.filter(([, b]) => /^(the|a|an|to)\s/i.test(b.trim()))).toEqual([]);
});

// plan.md step 1: "no country whose capital is split, moved, being moved or disputed … Egypt
// and Chile are left out"; the examples are plan.md step 6 "Left out (the rule)"
const LEFT_OUT = [
  ...['Bolivia', 'Israel', 'Netherlands', 'South Africa', 'Switzerland', 'Sri Lanka'],
  ...["Côte d'Ivoire", 'Benin', 'Malaysia', 'Tanzania', 'Myanmar', 'Eswatini'],
  ...['Indonesia', 'Egypt', 'Chile'],
];
it('leaves out every country whose capital is split, moved or disputed', () => {
  const plain = (s: string) => front(s.replace(/’/g, "'").replace(/^the /i, ''));
  const fronts = STARTER_DECKS.find((d) => d.id === 'capitals')!.cards.map(([f]) => plain(f));
  expect(LEFT_OUT.filter((c) => fronts.includes(plain(c)))).toEqual([]);
});
