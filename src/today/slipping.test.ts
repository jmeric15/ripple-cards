import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { practiceAt, slippingWords, weakCards } from './rounds';
import type { TodayState } from './todayActions';

// M12 10.4: the words that keep slipping, and Practise weak words starting with them.
const DAY = 86_400_000;
const T = Date.UTC(2026, 2, 10, 12);
/** A reviewed word: `lapses` misses after its first answer, its last gap `gapDays`. */
const word = (
  key: string,
  lapses: number,
  gapDays = 2,
  extra: Partial<StoredCard> = {},
): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: {
    ...{ due: T + gapDays * DAY, lastReview: T, stability: gapDays, difficulty: 5 },
    ...{ reps: lapses + 2, lapses },
  },
  ...extra,
});
const keys = (cards: StoredCard[]) => cards.map((c) => c.key);

describe('slippingWords', () => {
  it('takes words missed twice or more since their first answer, most slips first', () => {
    const cards = [word('once', 1), word('two', 2), word('five', 5), word('three', 3)];
    expect(keys(slippingWords(cards))).toEqual(['five', 'three', 'two']);
  });

  it('breaks ties by least stable, then key', () => {
    const cards = [word('b', 2, 3), word('a', 2, 3), word('c', 2, 1)];
    expect(keys(slippingWords(cards))).toEqual(['c', 'a', 'b']);
  });

  it('leaves out a word learnt since (a 21-day gap), archived words and reverse cards', () => {
    const cards = [
      word('settled', 4, 21),
      word('nearly', 4, 20),
      word('archived', 4, 2, { archived: true }),
      word('rev:id:1', 4),
    ];
    expect(keys(slippingWords(cards))).toEqual(['nearly']);
  });

  it('has none among new words or with no words', () => {
    const fresh: StoredCard = { ...word('new', 0), schedule: undefined };
    expect(slippingWords([fresh])).toEqual([]);
    expect(slippingWords([])).toEqual([]);
  });
});

describe('weakCards starts with the slipping words', () => {
  it('puts a slipping word before a less stable one, then fills in the usual order', () => {
    const cards = [word('shaky', 0, 0.5), word('slips', 3, 5), word('ok', 0, 4)];
    expect(keys(weakCards(cards, 10))).toEqual(['slips', 'shaky', 'ok']);
    expect(keys(weakCards(cards, 1))).toEqual(['slips']);
  });

  it("Practise's round begins with exactly Stats' list, a paused deck's words left out", () => {
    const cards = [
      word('a', 2),
      word('b', 4, 2, { deck: 'Paused' }),
      word('c', 0, 1),
      word('d', 3),
    ];
    const state = {
      ...{ status: 'ready', cards, paused: ['Paused'], reverseDecks: [], streak: 0 },
      day: { day: '2026-03-10', reviews: [], newCards: [], answered: {} },
    } as unknown as TodayState;
    expect(keys(practiceAt(state, 10)!.cards)).toEqual(['d', 'a', 'c']);
  });
});
