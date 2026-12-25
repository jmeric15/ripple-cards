import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { roundAt } from './rounds';
import { liveCards } from './session';

// Sources: plan.md Step 1 (liveCards and roundAt; M14 14.3a-2: Today's rounds are by level, tested
// in level-rounds.acceptance).
// Notation: 'a b' = cards a, b in order; 'x!' = archived.
const words = (list: string) => list.split(' ').filter(Boolean);
// M13 13.7c-2: every back holds the meaning "shared", so no word has a false meaning (no Swipe)
// nor another word to offer (no Pick the word): these tests pin the split, not the Recognise game.
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    const back = `${key}; shared`;
    return { key, front: key, back, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
// The first n letters, 'a b c …'.
const letters = (n: number) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(' ');
const day = (queue: string, answered: Record<string, Outcome> = {}, newCards = ''): DayRecord => ({
  ...{ day: '2026-03-10', reviews: words(queue), newCards: words(newCards) },
  answered,
});
const keys = (list: StoredCard[]) => list.map((c) => c.key).join(' ');

describe('liveCards', () => {
  // plan Step 1: "drop missing or archived keys, keep order" (the rule liveQueue had)
  it.each([
    ['no keys', '', 'a', ''],
    ['one card', 'a', 'a', 'a'],
    ['keeps the order of the keys', 'c a b', 'a b c', 'c a b'],
    ['a stale key', 'gone a', 'a', 'a'],
    ['an archived card', 'a b', 'a b!', 'a'],
  ])('%s', (_, keyList, stored, live) => {
    expect(keys(liveCards(words(keyList), cards(stored)))).toBe(live);
  });
});

describe('roundAt', () => {
  const TWENTY = day(letters(20));
  const READY: TodayState = { status: 'ready', day: TWENTY, cards: cards(letters(20)), streak: 0 };

  // M14 14.3a-2: one Recognise round (was two rounds of 10); level-rows.acceptance pins the rest
  it('returns the day and the round at the index', () => {
    const found = roundAt(READY, 0);
    expect(found?.day).toEqual(TWENTY);
    expect(found && keys(found.round.cards)).toBe(letters(20));
  });

  // undefined when the state isn't ready, has no day, or the index is out of range
  it.each([
    ['still loading', undefined, 0],
    ['an error', { status: 'error', message: 'boom' } as TodayState, 0],
    ['ready with no day', { ...READY, day: undefined }, 0],
    ['past the last round', READY, 1],
    ['a negative index', READY, -1],
  ])('%s → undefined', (_, state, index) => {
    expect(roundAt(state, index)).toBeUndefined();
  });
});
