import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import {
  canSpeed,
  dealSpeed,
  speedAnswer,
  speedWords,
  swipeSaid,
  timeLeft,
  timeNote,
  type SpeedCard,
} from './speed';

// M12 10.1a (request: "60 seconds of true/false … does this word mean this? Uses words already
// known"; milestone plan v2 and this part's plan v2: known = answered right at least once).
const word = (key: string, back: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back, tags: [], archived: false, createdAt: 1, best: 2 as const },
  ...extra,
});
/** A random() that returns these values in turn. */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const TRUE = 0.1; // random() < 0.5: a true card
const FALSE = 0.9;

describe('speedWords', () => {
  it('keeps words answered right at least once, stored direction, not archived', () => {
    const cards = [
      word('met', 'x'),
      word('missed', 'x', { best: 1 }),
      word('new', 'x', { best: undefined }),
      word('old', 'x', { archived: true }),
      word('rev:met', 'x'),
    ];
    expect(speedWords(cards).map((c) => c.key)).toEqual(['met']);
  });
});

describe('canSpeed', () => {
  it('needs four words with two meanings between them', () => {
    expect(canSpeed([word('a', '1'), word('b', '2'), word('c', '3')])).toBe(false);
    expect(canSpeed([word('a', 'x'), word('b', 'X'), word('c', ' x'), word('d', 'x')])).toBe(false);
    expect(canSpeed([word('a', 'x'), word('b', 'x'), word('c', 'x'), word('d', 'y')])).toBe(true);
    // Distinct backs, but every one holds "x": no word has a false meaning.
    const shared = [word('a', 'x'), word('b', 'x / y'), word('c', 'y / x'), word('d', 'X.')];
    expect(canSpeed(shared)).toBe(false);
  });
});

describe('dealSpeed', () => {
  const words = [word('perro', 'dog'), word('gato', 'cat'), word('casa', 'house')];

  it('deals a word with its own meaning half the time', () => {
    expect(dealSpeed(words, seq(0, TRUE))).toEqual({
      ...{ key: 'perro', front: 'perro', meaning: 'dog', truth: true },
    });
  });

  it("otherwise with another word's meaning", () => {
    expect(dealSpeed(words, seq(0, FALSE, 0.99))).toEqual({
      ...{ key: 'perro', front: 'perro', meaning: 'house', truth: false },
    });
  });

  it('never deals the previous word twice running', () => {
    for (const r of [0, 0.4, 0.99])
      expect(dealSpeed(words, seq(r, TRUE), 'gato').key).not.toBe('gato');
  });

  it('never offers as false a meaning that is true: a shared answer or the same front', () => {
    const tricky = [
      word('grande', 'big / large'),
      word('enorme', 'large'),
      word('bank', 'river edge'),
      word('bank2', 'financial institution', { front: 'bank' }),
      word('perro', 'dog'),
    ];
    for (let r = 0; r < 1; r += 0.05) {
      const grande = dealSpeed([tricky[0], ...tricky.slice(1)], seq(0, FALSE, r));
      expect(grande.meaning).not.toBe('large');
      const bank = dealSpeed(tricky, seq(0.5, FALSE, r)); // bank: river edge
      expect(bank.meaning).not.toBe('financial institution');
      if (!grande.truth) expect(grande.meaning).toMatch(/river edge|financial|dog/);
    }
  });

  it('compares meanings as typing does: brackets, accents and punctuation free', () => {
    const loose = [
      word('correr', '(to) run'),
      word('x', 'to run'),
      word('cafe', 'café'),
      word('y', 'cafe'),
      word('perro', 'dog'),
      word('z', 'Dog.'),
    ];
    const pairs: Record<string, string> = { correr: 'to run', cafe: 'cafe', perro: 'Dog.' };
    for (const [key, twin] of Object.entries(pairs)) {
      const at = loose.findIndex((w) => w.key === key) / loose.length + 0.01;
      for (let r = 0; r < 1; r += 0.05) {
        const card = dealSpeed(loose, seq(at, FALSE, r));
        expect(card.key).toBe(key);
        if (!card.truth) expect(card.meaning).not.toBe(twin);
      }
    }
  });

  it("prefers a false meaning from the word's own deck", () => {
    const decks = [
      word('a', 'one', { deck: 'Spanish' }),
      word('b', 'two', { deck: 'Spanish' }),
      word('c', 'three', { deck: 'French' }),
    ];
    for (let r = 0; r < 1; r += 0.1) expect(dealSpeed(decks, seq(0, FALSE, r)).meaning).toBe('two');
  });

  it('deals a true card when no false meaning is left', () => {
    const same = [word('a', 'x'), word('b', 'x / y'), word('c', 'y / x')];
    expect(dealSpeed(same, seq(0, FALSE, 0))).toMatchObject({ meaning: 'x', truth: true });
  });
});

describe('speedAnswer', () => {
  const card: SpeedCard = { key: 'a', front: 'a', meaning: 'x', truth: false };
  it('scores a right answer and counts every one', () => {
    const before = { right: 2, answered: 3 };
    expect(speedAnswer(before, card, false)).toEqual({
      right: true,
      score: { right: 3, answered: 4 },
    });
    expect(speedAnswer(before, card, true)).toEqual({
      right: false,
      score: { right: 2, answered: 4 },
    });
  });
});

describe('swipeSaid', () => {
  it('says True from 80 px right, False from 80 px left, nothing less', () => {
    expect([0, 79, -79, 80, -80, 200, -200].map(swipeSaid)).toEqual([
      ...[undefined, undefined, undefined],
      ...[true, false, true, false],
    ]);
  });
});

describe('timeLeft and timeNote', () => {
  it('counts down 60 seconds and stops at 0', () => {
    expect([0, 1, 59_999, 60_000, 70_000].map((t) => timeLeft(1_000, 1_000 + t))).toEqual([
      60_000, 59_999, 1, 0, 0,
    ]);
  });

  it('tells the time at 30 seconds, 10 seconds and the end', () => {
    expect([30_001, 30_000, 10_001, 10_000, 1, 0].map(timeNote)).toEqual([
      undefined,
      '30 seconds left',
      '30 seconds left',
      '10 seconds left',
      '10 seconds left',
      "Time's up",
    ]);
  });
});
