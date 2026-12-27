import { describe, expect, it } from 'vitest';
import { GOAL_LEVELS, GOAL_MINUTES, goalReviewsLine, type GoalMinutes } from './goal';

// Acceptance, intensity ladder IL2 (feat/goal-levels-screens) plan v2 Step 1: names and reviews
// lines in the model (goal.ts). request.md = .git/pr-cycle/feat__goal-levels-screens/request.md;
// mockup = that folder's mockup/ (OK'd by the user, "go and auto-approve", request.md:116).
// Seams: plan Step 1 "GOAL_LEVELS gains `name` … and, for 30 and 45 only, `reviewsIn3Months` (120,
// 190)"; "`goalReviewsLine(minutes)`: "Reviews grow to about N a day within 3 months", or undefined
// for 5–20". Every expected value below is a literal from request.md or the mockup, never rebuilt
// from GOAL_LEVELS. (The pin of 120 and 190 to simulateGoal is IL1's goal-simulation test plus
// Step 1's C1-N1 in that file; not repeated here.)

// request.md:13-14 "Six daily goal levels, lightest first: Ultralight 5 min, Light 10, Regular 15,
// Keen 20, Intense 30, Hardcore 45"; mockup/Main.dc.html:58-63 the same names and minutes.
const NAMES: [GoalMinutes, string][] = [
  [5, 'Ultralight'],
  [10, 'Light'],
  [15, 'Regular'],
  [20, 'Keen'],
  [30, 'Intense'],
  [45, 'Hardcore'],
];

// request.md:23-24 "Intense and Hardcore say plainly that reviews grow, e.g. "Reviews grow to about N
// a day within 3 months""; N from mockup/Main.dc.html:62-63 (`reviews: 120`, `reviews: 190`), the
// line's words mockup/Main.dc.html:73. The four lighter levels have no line (Main.dc.html:58-61
// carry no `reviews`, so `heavy` is false at :71).
const REVIEWS_LINES: [GoalMinutes, string | undefined][] = [
  [5, undefined],
  [10, undefined],
  [15, undefined],
  [20, undefined],
  [30, 'Reviews grow to about 120 a day within 3 months'],
  [45, 'Reviews grow to about 190 a day within 3 months'],
];

describe("each goal level's name (IL2 plan Step 1)", () => {
  // request.md:13-14; mockup/Main.dc.html:58-63
  it.each(NAMES)('the %i-minute level is named %s', (minutes, name) => {
    expect(GOAL_LEVELS[minutes].name).toBe(name);
  });

  // request.md:13 "lightest first": read in GOAL_MINUTES' order, the names go Ultralight → Hardcore
  it('in GOAL_MINUTES order the names run Ultralight, Light, Regular, Keen, Intense, Hardcore', () => {
    expect(GOAL_MINUTES.map((minutes) => GOAL_LEVELS[minutes].name)).toEqual([
      'Ultralight',
      'Light',
      'Regular',
      'Keen',
      'Intense',
      'Hardcore',
    ]);
  });
});

describe('the heavy levels say how reviews grow (IL2 plan Step 1)', () => {
  // mockup/Main.dc.html:62-63 `reviews: 120` and `reviews: 190`; request.md:23-24
  it.each([
    [30, 120],
    [45, 190],
  ] as const)(
    'the %i-minute level grows to about %i reviews a day within 3 months',
    (minutes, n) => {
      expect(GOAL_LEVELS[minutes].reviewsIn3Months).toBe(n);
    },
  );

  // mockup/Main.dc.html:58-61: Ultralight, Light, Regular and Keen carry no reviews figure
  it.each([5, 10, 15, 20] as const)('the %i-minute level has no reviews figure', (minutes) => {
    expect(GOAL_LEVELS[minutes].reviewsIn3Months).toBeUndefined();
  });

  // request.md:23-24; mockup/Main.dc.html:73. Both edges of the 20 ↔ 30 crossing are in the table:
  // Keen (20) has no line, Intense (30) has one.
  it.each(REVIEWS_LINES)('goalReviewsLine(%i) is %j', (minutes, line) => {
    expect(goalReviewsLine(minutes)).toBe(line);
  });
});
