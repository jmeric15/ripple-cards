import { describe, expect, it } from 'vitest';
import { choiceOutcome, SLOW_MS } from './choice';

// Sources: plan.md Step 1 ("SLOW_MS = 10_000"; wrong pick → 'wrong'; right within SLOW_MS
// inclusive → 'right'; after → 'slow'; negative or NaN elapsed → 'right'); request.md "wrong →
// Again; right but slow … → Hard; right → Good".
describe('choiceOutcome', () => {
  it('counts an answer as slow after 10 seconds', () => {
    expect(SLOW_MS).toBe(10_000);
  });

  it.each([
    ['a right pick at once', 'right', true, 0],
    ['a right pick at exactly 10 s', 'right', true, 10_000],
    ['a right pick 1 ms after 10 s', 'slow', true, 10_001],
    ['a right pick a minute later (time in the background counts)', 'slow', true, 60_000],
    ['a right pick with the clock set back', 'right', true, -1],
    ['a right pick with no usable time', 'right', true, Number.NaN],
    ['a wrong pick at once', 'wrong', false, 0],
    ['a wrong pick after 10 s', 'wrong', false, 10_001],
  ])('%s → %s', (_, outcome, correct, elapsedMs) => {
    expect(choiceOutcome(correct, elapsedMs)).toBe(outcome);
  });
});
