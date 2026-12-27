import { describe, expect, it } from 'vitest';
import { GOAL_ESTIMATES } from './goal';

// Acceptance, M16 16.8 "A deck running low", plan Step 1 (goal.ts). plan.md =
// .git/pr-cycle/feat__deck-low/plan.r1.md:51-53: the typical new words a day become
// GOAL_NEW_WORDS_A_DAY (4 / 6 / 9), "and GOAL_ESTIMATES' "About N new words a day" reads it (one
// source; the strings stay byte-identical)". The expected strings are goal.ts:16-20 at 1df3db1, as
// the first run and Settings show them; · is the middle dot they hold. A regression guard: it
// passes before and after the change.
describe('the goal estimates (plan.md:51-53)', () => {
  // Intensity ladder IL1: three more levels join (goal-levels.acceptance.test.ts pins all six);
  // these three keep their text.
  it('keep their text byte for byte', () => {
    expect(GOAL_ESTIMATES).toMatchObject({
      10: 'About 4 new words a day · 900 words in 6 months',
      15: 'About 6 new words a day · 1,350 words in 6 months',
      20: 'About 9 new words a day · 1,700 words in 6 months',
    });
  });
});
