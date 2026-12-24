import { afterEach, describe, expect, it, vi } from 'vitest';
import * as choice from '../today/choice';
import { checkTyped } from '../today/typing';
import * as scheduler from './scheduler';
import { isOutcome, nextSchedule, type Outcome } from './scheduler';

// Acceptance, plan.md step 1. request.md milestone 3 item 2: "Scoring by game: a right
// multiple-choice answer counts as Hard, a right typed answer as Good."
// plan.md Goal: "a new Outcome `recognised` (→ Hard) ... typed right stays `right` (→ Good)".
const NOW = Date.UTC(2026, 0, 15, 12); // 2026-01-15 12:00 UTC
const LATER = Date.UTC(2026, 0, 18, 12);
const RECOGNISED = 'recognised' as Outcome;

afterEach(() => {
  vi.useRealTimers();
});

describe('the recognised outcome (plan.md step 1)', () => {
  // plan.md step 1 "Outcome adds 'recognised'; RATINGS.recognised = Rating.Hard (isOutcome follows)"
  it('is an outcome', () => {
    expect(isOutcome('recognised')).toBe(true);
  });

  // plan.md step 3 "export an `OUTCOMES` list from scheduler.ts"; plan Goal "`slow` stays a valid
  // stored outcome for old data"
  it('is in the exported OUTCOMES list, alongside the old ones', () => {
    const outcomes = (scheduler as unknown as { OUTCOMES?: readonly string[] }).OUTCOMES;
    expect(outcomes, 'scheduler exports OUTCOMES').toBeDefined();
    // M13 13.2 adds `alreadyKnown` (knew it already: Easy).
    expect([...outcomes!].sort()).toEqual([
      'alreadyKnown',
      'recognised',
      'right',
      'slow',
      'typo',
      'wrong',
    ]);
  });

  // plan.md step 1 test "rating map (recognised → Hard schedule equals a Hard answer's)"; a typo
  // is Hard (plan Goal "typo Hard"), so its schedule is a Hard answer's
  it('schedules a new card exactly as a Hard answer does (+2 days)', () => {
    const recognised = nextSchedule(undefined, RECOGNISED, NOW);
    expect(recognised).toEqual(nextSchedule(undefined, 'typo', NOW));
    // project-plan "Hard → +2 ... on a new card" (as in scheduler.test.ts)
    expect(recognised.due).toBe(Date.UTC(2026, 0, 17, 12));
  });

  // plan.md "After plan round 1" item 6: "asserts recognised's due date is earlier than right's
  // from the same schedule"
  it.each([
    ['a new card', undefined],
    ['a reviewed card', nextSchedule(undefined, 'right', NOW)],
  ])("on %s, comes due earlier than a right (typed) answer's", (_, before) => {
    const recognised = nextSchedule(before && structuredClone(before), RECOGNISED, LATER);
    const right = nextSchedule(before && structuredClone(before), 'right', LATER);
    expect(recognised.due).toBeLessThan(right.due);
  });
});

describe('a right typed answer is Good (request.md item 2; plan Goal "typed right stays right")', () => {
  it("an exact typed answer is 'right', which schedules a new card +3 days (Good)", () => {
    expect(checkTyped('gato', 'gato')).toBe('right');
    // project-plan "Good → +3 on a new card"
    expect(nextSchedule(undefined, 'right', NOW).due).toBe(Date.UTC(2026, 0, 18, 12));
  });
});

describe('choiceOutcome (plan.md step 1)', () => {
  const choiceOutcome = choice.choiceOutcome as unknown as (correct: boolean) => Outcome;

  // plan.md step 1 "`choiceOutcome(correct)` → 'recognised' | 'wrong'"
  it.each([
    [true, 'recognised'],
    [false, 'wrong'],
  ])('choiceOutcome(%s) is %s', (correct, want) => {
    expect(choiceOutcome(correct)).toBe(want);
  });

  // plan Goal "The 10 s slow rule goes (a right pick is Hard either way)"; step 1 "SLOW_MS deleted"
  it('does not depend on the time: the same at 0 s and after an hour', () => {
    vi.useFakeTimers({ now: 0 });
    const atOnce = choiceOutcome(true);
    vi.advanceTimersByTime(3_600_000);
    expect([atOnce, choiceOutcome(true)]).toEqual(['recognised', 'recognised']);
  });

  it('SLOW_MS is gone', () => {
    expect('SLOW_MS' in choice).toBe(false);
  });
});
