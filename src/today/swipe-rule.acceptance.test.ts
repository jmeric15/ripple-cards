import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { falseMeaning, hasFalseMeaning } from './swipe';

// Acceptance, M13 13.7b plan.md step 1: the false-meaning rule (`falseMeaning`, `hasFalseMeaning`).
// Sources: design "Swipe true or false asks each word twice in the burst (real meaning and a wrong
// one)"; milestone plan 13.7b "a false one by speed.ts's rule, same deck first" (the rule now lives
// in swipe.ts); D4 "reverse cards don't swipe". Each pool allows exactly one wrong meaning, so every
// random() must give that one.
const word = (key: string, back: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back, tags: [], archived: false, createdAt: 1, best: 2 as const },
  ...extra,
});
const RANDOMS = Array.from({ length: 20 }, (_, i) => i / 20);
/** Every meaning falseMeaning offers `w` from `pool`, across the randoms, once each. */
const offered = (w: StoredCard, pool: StoredCard[]) => [
  ...new Set(RANDOMS.map((r) => falseMeaning(w, pool, () => r))),
];
const TREE = word('arbol', 'tree');

describe('falseMeaning: the wrong meaning is never one that is right', () => {
  // design "a wrong one": a meaning the word shares, or a same-front word's, is a right one. So is
  // one typing accepts as the same answer (brackets, accents, case and punctuation).
  it.each([
    ['a shared answer', word('grande', 'big / large'), word('enorme', 'large')],
    ['the same front', word('bank', 'river edge'), word('b2', 'money place', { front: 'bank' })],
    ['brackets', word('correr', '(to) run'), word('x', 'to run')],
    ['accents', word('cafe', 'café'), word('y', 'cafe')],
    ['case and punctuation', word('perro', 'dog'), word('z', 'Dog.')],
  ])('%s', (_, w, twin) => {
    expect(offered(w, [w, twin, TREE])).toEqual(['tree']);
    expect(hasFalseMeaning(w, [w, twin, TREE])).toBe(true);
  });

  // design "real meaning and a wrong one": the word's own meaning is never the wrong one, even
  // when the pool lacks the word (plan step 1: "even when `words` lacks the word").
  it("never offers the word's own meaning, from a pool without the word", () => {
    const perro = word('perro', 'dog');
    expect(offered(perro, [word('hund', 'dog'), TREE])).toEqual(['tree']);
    expect(hasFalseMeaning(perro, [word('hund', 'dog')])).toBe(false);
  });

  // D4 "reverse cards don't swipe": a reverse card's back is a word, never offered as a meaning.
  it("never offers a reverse card's back", () => {
    const gato = word('gato', 'cat');
    const reverse = reverseOf(word('perro', 'dog')); // asks "dog", answers "perro"
    expect(offered(gato, [gato, reverse, TREE])).toEqual(['tree']);
    expect(hasFalseMeaning(gato, [gato, reverse])).toBe(false);
  });

  // milestone plan 13.7b "same deck first": first, so another deck's when the word's has none.
  it("takes the word's own deck first, then another deck", () => {
    const one = word('uno', 'one', { deck: 'Spanish' });
    const two = word('dos', 'two', { deck: 'Spanish' });
    const three = word('trois', 'three', { deck: 'French' });
    expect(offered(one, [one, two, three])).toEqual(['two']);
    expect(offered(one, [one, three])).toEqual(['three']);
  });

  // design "a wrong one": when every meaning in the pool is right, there is none to offer.
  it('offers none when every meaning is right', () => {
    const same = [word('a', 'x'), word('b', 'x / y'), word('c', 'y / x')];
    expect(offered(same[0], same)).toEqual([undefined]);
    expect(hasFalseMeaning(same[0], same)).toBe(false);
  });
});
