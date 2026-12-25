import { describe, expect, it } from 'vitest';
import { SECONDS } from './pace';

// Acceptance, M15 15.3 plan step 1 (default seconds move to `schedule/pace.ts`). Milestone plan
// (.git/ripple-m13-16-plan.md:128-129): "`SECONDS` (`rounds.ts:21`) moves to `schedule/`", so the
// goal engine and 15.5's queue read the same table as the rows. Design
// (.git/ripple-m13-16-design.md:46-47): reviews' time is "estimated per level (today's per-game
// seconds; later from the user's own answer times)": the values stay today's, as rounds.ts:26-34
// has them at 5e0453a.
describe('SECONDS: the default seconds a card takes, read from schedule/ (plan step 1)', () => {
  // design :46-47 "today's per-game seconds": the table keeps every value it had in rounds.ts
  it('keeps today’s seconds for every stage', () => {
    expect(SECONDS).toMatchObject({
      review: 8,
      unscramble: 12,
      sentence: 15,
      hint: 12,
      gap: 15,
      typing: 15,
      new: 20,
    });
  });
});
