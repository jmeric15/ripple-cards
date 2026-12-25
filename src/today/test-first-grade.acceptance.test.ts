import { describe, expect, it } from 'vitest';
import { testFirstOutcome } from './testFirst';
import { checkTyped, type TypedAnswer } from './typing';

// Acceptance, 15.1 plan Step 1 "Test it first's grade". Sources: design (ripple-m13-16-design.md:11,
// table row "1 Meet") "typed right first try: **Easy** (next in ~8 days); one slip: **Good**; Show
// me / wrong: intro + Matching as now (Hard)"; milestone plan (ripple-m13-16-plan.md:116-117) "Typed
// right first try → `known` (Easy, ~8 days); one slip → `right` (Good); a miss or "Show me" →
// nothing saved" (`known` was renamed `alreadyKnown` in 13.2, scheduler.ts:28); milestone plan
// :126 (15.2) "'I was right' after a miss = one slip".

describe('testFirstOutcome (plan Step 1)', () => {
  // milestone plan :116-117 "Typed right first try → `known` (Easy, ~8 days)"
  it('grades a meaning typed right before the word is taught as alreadyKnown', () => {
    expect(testFirstOutcome('right')).toBe('alreadyKnown');
  });

  // milestone plan :116-117 "one slip → `right` (Good)"; design :11 "one slip: **Good**"
  it('grades one slip as right (Good)', () => {
    expect(testFirstOutcome('typo')).toBe('right');
  });

  // milestone plan :116-117 "a miss … → nothing saved"; design :11 "wrong: intro + Matching as now"
  it('gives no outcome for a miss, so nothing is saved', () => {
    expect(testFirstOutcome('wrong')).toBeUndefined();
  });

  // milestone plan :126 "'I was right' after a miss = one slip". The miss re-marked as Round does
  // it (Round.tsx:1227: result 'typo', overruled), so it grades as a slip: right (Good).
  it('grades a miss re-marked "I was right" as one slip: right', () => {
    const miss: TypedAnswer = { text: 'hi there', result: 'wrong' };
    const overruled: TypedAnswer = { ...miss, result: 'typo', overruled: true };
    expect(testFirstOutcome(overruled.result)).toBe('right');
  });

  // The three grades from real typed answers to "hello" (5 letters, so one slip is a typo:
  // typing.ts:2 TYPO_MIN_LENGTH 5): worked examples of design :11's three cases.
  it.each([
    { typed: 'hello', grade: 'alreadyKnown' },
    { typed: 'helo', grade: 'right' },
    { typed: 'goodbye', grade: undefined },
  ])('typing "$typed" for "hello" grades $grade', ({ typed, grade }) => {
    expect(testFirstOutcome(checkTyped(typed, 'hello'))).toBe(grade);
  });
});
