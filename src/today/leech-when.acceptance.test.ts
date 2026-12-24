import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { shownAnswer, type Step } from './Round';

// Acceptance, plan step 1 ("when"): shownAnswer also returns `leech`.
// request.md:57-58 "A word missed 6 or more times (`schedule.lapses`) gets a nudge to rewrite it or
// add a hint"; request.md:104 (Gate 1, picked) "Answer panel on a miss — … shown on the miss that
// reaches 6." A shown miss isn't saved yet (plan "Facts"), so 5 stored lapses + this miss = 6.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 23, 12);
const leechCard = (key: string, lapses?: number): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(lapses === undefined
    ? {}
    : {
        schedule: {
          ...{ due: NOW, stability: 2, difficulty: 7, reps: lapses + 3, lapses },
          lastReview: NOW - 2 * DAY,
        },
      }),
});
const typed = (result: 'wrong' | 'typo' | 'right', overruled = false): Step => ({
  revealed: false,
  typed: { text: 'zzz', result, ...(overruled ? { overruled: true as const } : {}) },
  answeredAt: NOW,
});
const picked = (right: boolean): Step => ({
  revealed: false,
  pick: { index: 0, right },
  answeredAt: NOW,
});
const leech = (step: Step, lapses: number | undefined, practice = false) =>
  shownAnswer(step, { card: leechCard('k0', lapses), reask: false }, practice, 'typing').leech; // M9 7.3: the game is passed in

describe('shownAnswer leech (plan step 1)', () => {
  // request.md:104 "shown on the miss that reaches 6"
  it('a typed miss on a word with 5 stored lapses is a leech (this miss is the 6th)', () => {
    expect(leech(typed('wrong'), 5)).toBe(true);
  });

  it('a wrong multiple-choice pick with 5 stored lapses is a leech too', () => {
    expect(leech(picked(false), 5)).toBe(true);
  });

  // request.md:57 "6 or more times": a word already past 6 keeps getting it on a miss
  it.each([6, 9])('a miss with %i stored lapses is a leech', (lapses) => {
    expect(leech(typed('wrong'), lapses)).toBe(true);
  });

  // request.md:57 "6 or more": this miss makes 5
  it('a miss with 4 stored lapses is not', () => {
    expect(leech(typed('wrong'), 4)).toBe(false);
    expect(leech(picked(false), 4)).toBe(false);
  });

  // request.md:104 "on a miss": right answers and slips get none, however often the word slipped
  it.each([
    ['typed right', typed('right')],
    ['a typo', typed('typo')],
    ['a right pick', picked(true)],
  ])('%s at 9 lapses is not', (_, step) => {
    expect(leech(step, 9)).toBe(false);
  });

  // request.md:98-100 "I was right" saves the miss as known but hard (a typo): no miss is shown
  it('a typed miss re-marked with "I was right" is not, at 5 or 9 lapses', () => {
    expect(leech(typed('typo', true), 5)).toBe(false);
    expect(leech(typed('typo', true), 9)).toBe(false);
  });

  // request.md:57 "(`schedule.lapses`)": a new word has no schedule, so no lapses
  it('a miss on a new word (no schedule) is not', () => {
    expect(leech(typed('wrong'), undefined)).toBe(false);
  });

  // request.md:57 counts `schedule.lapses`; a practice miss is never saved (README "in Keep
  // going's practice nothing is recorded"), so only stored lapses count there
  it('in practice: 6 stored lapses is a leech, 5 is not', () => {
    expect(leech(typed('wrong'), 6, true)).toBe(true);
    expect(leech(typed('wrong'), 5, true)).toBe(false);
  });

  // Gate 1 (Unsettled, my recommendation): a re-ask shows no nudge, whatever its card's lapses
  it('a re-ask miss is no leech, even at 9 stored lapses', () => {
    const head = { card: leechCard('k0', 9), reask: true };
    expect(shownAnswer(typed('wrong'), head, false, 'typing').leech).toBe(false);
  });
});
