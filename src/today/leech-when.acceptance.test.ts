import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { shownAnswer, type Step } from './Round';

// Acceptance, plan step 1 ("when"): shownAnswer also returns `leech`.
// request.md:57-58 "A word missed 6 or more times (`schedule.lapses`) gets a nudge to rewrite it or
// add a hint"; request.md:104 (Gate 1, picked) "Answer panel on a miss — … shown on the miss that
// reaches 6." A shown miss isn't saved yet (plan "Facts"), so 5 stored lapses + this miss = 6.
//
// 16.1 (feat/fix-word, plan v3 Step 1): the rule moves to 4 misses and `leech: boolean` becomes
// `stuckMiss?: number`, the miss's own number. Sources: request.md:25-27 (stuck words) → design.md:62
// "After a word's **4th miss** … its answer offers **Fix this word**"; ripple-m13-16-plan.md:155-157
// "`STUCK_LAPSES` = 4 … replaces `LEECH_LAPSES` 6: the miss shows "This is your 4th miss of this
// word …""; :263 D7 "Stuck = 4+ misses". plan.md Step 1 (:24-28): for a wrong answer that isn't a
// re-ask, on a word with a schedule, when lapses + (practice ? 0 : 1) ≥ STUCK_LAPSES, the number
// lapses + 1. The shown miss is saved on Next, so 3 stored lapses + this miss = the 4th.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 23, 12);
const stuckCard = (key: string, lapses?: number): StoredCard => ({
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
// 16.1 new: Spell the word and Sentence builder answer by a built row (plan Step 2 lists them
// among the games with Edit word, so their misses count too).
const built = (result: 'right' | 'wrong'): Step => ({
  revealed: false,
  built: { placed: [0, 1, 2], tileCount: 3, result },
  answeredAt: NOW,
});
// 16.1 changed (plan Step 1): reads `stuckMiss` (the miss's number, or undefined), not `leech`.
const stuckMiss = (step: Step, lapses: number | undefined, practice = false) =>
  shownAnswer(step, { card: stuckCard('k0', lapses), reask: false }, practice).stuckMiss; // 13.1: no game argument

describe('shownAnswer stuckMiss (16.1 plan Step 1)', () => {
  // 16.1 changed (plan Step 1): was 5 stored lapses → leech; now 3 stored + this miss is the 4th
  // (design.md:62 "4th miss"; plan "Tests" :80 "3 stored lapses + a miss → stuckMiss 4").
  it('a typed miss on a word with 3 stored lapses is its 4th miss', () => {
    const shown = shownAnswer(typed('wrong'), { card: stuckCard('k0', 3), reask: false }, false);
    expect(shown.stuckMiss).toBe(4);
    expect(shown).not.toHaveProperty('leech'); // plan Step 1 "in place of `leech`"
  });

  // 16.1 changed (plan Step 1): was 5 → leech; now 3 → the 4th, for a pick too.
  it('a wrong multiple-choice pick with 3 stored lapses is its 4th miss too', () => {
    expect(stuckMiss(picked(false), 3)).toBe(4);
  });

  // 16.1 new (plan Step 1 "for a wrong answer"; Step 2's games include Spell the word): a wrong
  // build counts as a miss like the others.
  it('a wrong build (Spell the word) with 3 stored lapses is its 4th miss', () => {
    expect(stuckMiss(built('wrong'), 3)).toBe(4);
    expect(stuckMiss(built('right'), 3)).toBeUndefined();
  });

  // 16.1 changed (plan Step 1): was it.each([6, 9]) → leech; now the miss's own number, lapses + 1
  // (plan "Tests" :80 "9 → 10"; decisions.md "on later misses "4th" would be false").
  it.each([
    [4, 5],
    [9, 10],
  ])('a miss with %i stored lapses is miss number %i', (lapses, number) => {
    expect(stuckMiss(typed('wrong'), lapses)).toBe(number);
  });

  // 16.1 changed (plan Step 1): was 4 stored → not a leech; now 2 stored + this miss = 3, under
  // STUCK_LAPSES 4 (plan "Tests" :80 "2 → none"; D7 "4+").
  it('a miss with 2 stored lapses is not stuck', () => {
    expect(stuckMiss(typed('wrong'), 2)).toBeUndefined();
    expect(stuckMiss(picked(false), 2)).toBeUndefined();
  });

  // request.md:104 "on a miss": right answers and slips get none, however often the word slipped
  // 16.1 changed (plan Step 1): none is now undefined (was false). Plan "Tests" :80 "a right answer".
  it.each([
    ['typed right', typed('right')],
    ['a typo', typed('typo')],
    ['a right pick', picked(true)],
  ])('%s at 9 lapses is not', (_, step) => {
    expect(stuckMiss(step, 9)).toBeUndefined();
  });

  // request.md:98-100 "I was right" saves the miss as known but hard (a typo): no miss is shown
  // 16.1 changed (plan Step 1 "'I was right' re-marks a typed miss right, so the note goes"): at
  // 3 (was 5, the old edge) or 9 lapses, undefined (was false).
  it('a typed miss re-marked with "I was right" is not, at 3 or 9 lapses', () => {
    expect(stuckMiss(typed('typo', true), 3)).toBeUndefined();
    expect(stuckMiss(typed('typo', true), 9)).toBeUndefined();
  });

  // request.md:57 "(`schedule.lapses`)": a new word has no schedule, so no lapses
  // 16.1 changed (plan Step 1 "on a word with a schedule"): undefined (was false).
  it('a miss on a new word (no schedule) is not', () => {
    expect(stuckMiss(typed('wrong'), undefined)).toBeUndefined();
  });

  // request.md:57 counts `schedule.lapses`; a practice miss is never saved (README "in Keep
  // going's practice nothing is recorded"), so only stored lapses count there
  // 16.1 changed (plan Step 1 "practice saves nothing, so it shows only for a word already stuck,
  // still numbered as the miss it is"; plan "Tests" :81 "practice: 4 stored → 5, 3 → none"): was
  // 6 → leech, 5 → not.
  it('in practice: 4 stored lapses is miss number 5, 3 is not stuck', () => {
    expect(stuckMiss(typed('wrong'), 4, true)).toBe(5);
    expect(stuckMiss(typed('wrong'), 3, true)).toBeUndefined();
  });

  // Gate 1 (Unsettled, my recommendation): a re-ask shows no nudge, whatever its card's lapses
  // 16.1 changed (plan Step 1 "a wrong answer that isn't a re-ask"; plan "Tests" :80 "a re-ask →
  // none"): undefined (was false).
  it('a re-ask miss is not stuck, even at 9 stored lapses', () => {
    const head = { card: stuckCard('k0', 9), reask: true };
    expect(shownAnswer(typed('wrong'), head, false).stuckMiss).toBeUndefined();
  });
});
