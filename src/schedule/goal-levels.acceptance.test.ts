import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from '../settings/settings';
import type { DayRecord, StoredCard } from '../storage/db';
import { deckLow } from '../today/moreWordsRules';
import {
  DEFAULT_GOAL,
  GOAL_ESTIMATES,
  GOAL_LEVELS,
  GOAL_MINUTES,
  isGoal,
  newWordsFor,
  OFFERED_GOAL_MINUTES,
  queueFor,
  type Goal,
} from './goal';
import type { OwnPace } from './pace';
import { NEW_PER_DAY_MAX } from './queue';

// Acceptance, intensity ladder IL1 plan v2 Step 1 (six levels in src/schedule/goal.ts, each with its
// estimate and maximum; the readers that change with them). plan.md =
// .git/pr-cycle/feat__goal-levels/plan.md. Sources:
// - request.md:13-14 "Six daily goal levels, lightest first: Ultralight 5 min, Light 10, Regular 15,
//   Keen 20, Intense 30, Hardcore 45. Regular 15 stays the default, and a goal already chosen stays
//   as it is."
// - request.md:15-19 "its estimate as now ("About N new words a day · N words in 6 months") … Keep
//   the three existing strings exactly as they are"; the new levels' numbers are the method's
//   (plan.md:13-20 What it builds, plan.md:25-57 the method), OK'd with the mockup (request.md:111-116).
// - request.md:20-22 "Light, Regular and Keen behave exactly as now, at most 10 new words a day.
//   Ultralight's and the heavy levels' daily maximum comes from the estimates, so Hardcore can reach
//   about 20 or more. New words still come 5 at a time (one Matching board)." Maximums plan.md:15-20.
// - request.md:27-29 check everything that reads the goal (the running-low notice, moreWordsRules).
// - request.md:35-36 "The goal lives in settings"; request.md:52-54 "The stored goal only gains new
//   allowed values"; plan.md:155-157 OFFERED_GOAL_MINUTES keeps the pickers on 10, 15 and 20 in IL1.
// Seconds worked by hand: a goal of 5 / 30 / 45 minutes is 300 / 1,800 / 2,700 s; a new word is 20 s
// (SECONDS.new), so one board of 5 is 100 s, three 300 s, five 500 s.

const SIX: Goal['minutes'][] = [5, 10, 15, 20, 30, 45]; // request.md:13-14, shortest first

describe('six goal levels, shortest first, Regular 15 the default (plan Step 1)', () => {
  // request.md:13-14; plan.md:145 "GOAL_MINUTES = [5, 10, 15, 20, 30, 45] as const (shortest first)"
  it('GOAL_MINUTES is 5, 10, 15, 20, 30, 45 and DEFAULT_GOAL is 15 minutes', () => {
    expect([...GOAL_MINUTES]).toEqual([5, 10, 15, 20, 30, 45]);
    expect(DEFAULT_GOAL).toEqual({ minutes: 15 });
  });

  // plan.md:160 "isGoal accepts all six"; plan.md:189 "isGoal true for each"
  it.each(SIX)('isGoal accepts a %i-minute goal', (minutes) => {
    expect(isGoal({ minutes })).toBe(true);
  });

  // plan.md:189 "false for 25, 60, "15", 0"; plan.md:163-164 "25 stays rejected"; other bad shapes
  // (a bare number, a string of a new level, nothing)
  it.each([
    [{ minutes: 25 }],
    [{ minutes: 60 }],
    [{ minutes: '15' }],
    [{ minutes: 0 }],
    [{ minutes: '45' }],
    [{ minutes: 4.9 }],
    [45],
    [null],
    [{}],
  ])('isGoal rejects %j', (value) => {
    expect(isGoal(value)).toBe(false);
  });
});

describe("GOAL_LEVELS: each level's estimate and daily maximum in one table (plan Step 1)", () => {
  // plan.md:146-149 newWordsADay, wordsIn6Months, newWordsMax; values plan.md:15-20 (What it builds)
  it.each<[Goal['minutes'], number, number, number]>([
    [5, 2, 400, 5],
    [10, 4, 900, 10],
    [15, 6, 1350, 10],
    [20, 9, 1700, 10],
    [30, 12, 2300, 15],
    [45, 19, 3600, 25],
  ])(
    '%i minutes: about %i new words a day, %i words in 6 months, at most %i a day',
    (minutes, newWordsADay, wordsIn6Months, newWordsMax) => {
      expect(GOAL_LEVELS[minutes]).toMatchObject({ newWordsADay, wordsIn6Months, newWordsMax });
    },
  );

  it('holds exactly the six levels', () => {
    expect(
      Object.keys(GOAL_LEVELS)
        .map(Number)
        .sort((a, b) => a - b),
    ).toEqual(SIX);
  });

  // plan.md:165-166 (R1 F3) the table's invariants: every newWordsMax a whole number of boards and
  // at most NEW_PER_DAY_MAX; maximums never falling as minutes rise; newWordsADay ≤ newWordsMax.
  // request.md:22 a board is 5 words.
  it('every maximum is a whole number of boards of 5, from one board up to NEW_PER_DAY_MAX', () => {
    for (const minutes of SIX) {
      const { newWordsMax } = GOAL_LEVELS[minutes];
      expect(newWordsMax % 5).toBe(0);
      expect(newWordsMax).toBeGreaterThanOrEqual(5);
      expect(newWordsMax).toBeLessThanOrEqual(NEW_PER_DAY_MAX);
    }
  });

  it('a longer goal never has a lower maximum', () => {
    const maximums = SIX.map((minutes) => GOAL_LEVELS[minutes].newWordsMax);
    maximums.slice(1).forEach((max, i) => expect(max).toBeGreaterThanOrEqual(maximums[i]));
  });

  it("a level's typical day is never more than its maximum", () => {
    for (const minutes of SIX) {
      const { newWordsADay, newWordsMax } = GOAL_LEVELS[minutes];
      expect(newWordsADay).toBeLessThanOrEqual(newWordsMax);
    }
  });
});

// The six strings; the 10/15/20 ones are goal.ts:23-25 at 11829d8 byte for byte (request.md:17-19);
// · is the middle dot (U+00B7) they hold; the thousands comma is en-GB's (plan.md:150-152, R1 F4).
const ESTIMATES = {
  5: 'About 2 new words a day · 400 words in 6 months',
  10: 'About 4 new words a day · 900 words in 6 months',
  15: 'About 6 new words a day · 1,350 words in 6 months',
  20: 'About 9 new words a day · 1,700 words in 6 months',
  30: 'About 12 new words a day · 2,300 words in 6 months',
  45: 'About 19 new words a day · 3,600 words in 6 months',
};

describe('GOAL_ESTIMATES: each level\'s "About N new words a day · N words in 6 months" (plan Step 1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  // request.md:15-19; plan.md:150-152 "the three existing strings byte for byte"; plan.md:193
  it('gives all six, the three existing ones unchanged', () => {
    expect(GOAL_ESTIMATES).toEqual(ESTIMATES);
    expect(GOAL_ESTIMATES[15]).toContain('·');
  });

  // plan.md:151-152 "formatted with toLocaleString('en-GB') … so a phone set to another region still
  // shows "1,350" (R1 F4)": the module is loaded afresh while a number with no locale formats as
  // de-DE does ("1.350").
  it('groups thousands with a comma on a phone set to another region', async () => {
    const own = Number.prototype.toLocaleString;
    vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (
      this: number,
      locales?: Intl.LocalesArgument,
      options?: Intl.NumberFormatOptions,
    ) {
      return own.call(this, locales ?? 'de-DE', options);
    });
    expect((1350).toLocaleString()).toBe('1.350');
    vi.resetModules();
    const fresh = await import('./goal');
    expect(fresh.GOAL_ESTIMATES).toEqual(ESTIMATES);
  });
});

describe("newWordsFor: whole boards of 5 in the goal's time left, at most the level's maximum (plan Step 1)", () => {
  // plan.md:153-154 "at most GOAL_LEVELS[goal.minutes].newWordsMax; otherwise as now"; edges
  // plan.md:190-192; maximums 5 / 15 / 25 (plan.md:15, 19-20), 10 for 10 / 15 / 20 (request.md:20)
  it.each<[Goal['minutes'], number, number, string]>([
    [5, 0, 5, 'no reviews: 300 s would fit 15, at most 5'],
    [5, 200, 5, '100 s left: exactly one board'],
    [5, 201, 0, '99 s left: a second short of one board'],
    [5, 300, 0, '0 s left: reviews fill the goal'],
    [5, 301, 0, 'reviews run over the goal'],
    [10, 0, 10, 'no reviews: 600 s would fit 30, at most 10 as now'],
    [15, 0, 10, 'no reviews: 900 s would fit 45, at most 10 as now'],
    [20, 0, 10, 'no reviews: 1,200 s would fit 60, at most 10 as now'],
    [30, 0, 15, 'no reviews: 1,800 s would fit 90, at most 15'],
    [30, 1000, 15, '800 s left would fit 40, at most 15'],
    [30, 1500, 15, '300 s left: exactly three boards'],
    [30, 1501, 10, '299 s left: two whole boards'],
    [30, 1600, 10, '200 s left: exactly two boards'],
    [30, 1700, 5, '100 s left: exactly one board'],
    [30, 1701, 0, '99 s left: a second short of one board'],
    [30, 1800, 0, '0 s left: reviews fill the goal'],
    [45, 0, 25, 'no reviews: 2,700 s would fit 135, at most 25'],
    [45, 1000, 25, '1,700 s left would fit 85, at most 25'],
    [45, 2200, 25, '500 s left: exactly five boards'],
    [45, 2201, 20, '499 s left: four whole boards'],
    [45, 2600, 5, '100 s left: exactly one board'],
    [45, 2601, 0, '99 s left: a second short of one board'],
    [45, 2700, 0, '0 s left: reviews fill the goal'],
    [45, Number.MAX_VALUE, 0, 'the longest finite review time'],
  ])('%i-minute goal, %d s of reviews: %i new words (%s)', (minutes, reviewSeconds, words) => {
    expect(newWordsFor(reviewSeconds, { minutes })).toBe(words);
  });

  // plan.md:154 "RangeError for bad seconds", on a new level too
  it.each([NaN, -1, Infinity])(
    'throws a RangeError naming review seconds of %s at 45 minutes',
    (s) => {
      const goal: Goal = { minutes: 45 };
      expect(() => newWordsFor(s, goal)).toThrow(RangeError);
      expect(() => newWordsFor(s, goal)).toThrow(String(s));
    },
  );
});

const RU = 'Russian';
const NO_PACE: OwnPace = {};
const NOW = Date.UTC(2027, 0, 4, 12);
/** `n` never-answered words, imported in order n00, n01, … */
const unseen = (n: number): StoredCard[] =>
  Array.from({ length: n }, (_, i) => {
    const key = `n${String(i).padStart(2, '0')}`;
    return {
      key,
      front: key,
      back: `back ${key}`,
      tags: [],
      archived: false,
      createdAt: 10 + i,
      deck: RU,
    };
  });

describe("queueFor on a fresh deck: the level's maximum of new words (plan Step 1)", () => {
  // plan.md:166-168 (R1 F3) "queueFor on a fresh deck of 30 unseen cards gives 5, 15 and 25 new cards
  // at 5, 30 and 45 minutes (10 at 10/15/20, as now)"; in import order, no reviews
  it.each<[Goal['minutes'], number]>([
    [5, 5],
    [10, 10],
    [15, 10],
    [20, 10],
    [30, 15],
    [45, 25],
  ])('%i minutes: the first %i of 30 unseen words, in import order', (minutes, n) => {
    const cards = unseen(30);
    expect(queueFor(cards, NOW, { minutes }, NO_PACE)).toEqual({
      reviews: [],
      newCards: cards.slice(0, n).map((card) => card.key),
      games: {},
    });
  });
});

describe('the pickers still offer 10, 15 and 20 minutes until IL2 (plan Step 1)', () => {
  // plan.md:126-127 "the pickers still offer 10, 15 and 20"; plan.md:155-157 OFFERED_GOAL_MINUTES =
  // [10, 15, 20] for the first run and Settings. (The screens: Welcome.acceptance.test.tsx:265-279 and
  // settings-list.test.tsx:112-146 already require three options, ending at 10 and 20.)
  it('OFFERED_GOAL_MINUTES is 10, 15 and 20, each a goal', () => {
    expect([...OFFERED_GOAL_MINUTES]).toEqual([10, 15, 20]);
    for (const minutes of OFFERED_GOAL_MINUTES) expect(isGoal({ minutes })).toBe(true);
  });
});

const KEY = 'ripple.settings'; // settings.ts:39
const fakeStore = (raw?: string) => {
  const map = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

describe('a stored goal of any level reads back as itself (plan Step 1)', () => {
  // request.md:14 "a goal already chosen stays as it is"; request.md:35-36 the goal lives in settings;
  // plan.md:160 "a stored 5, 30 or 45 reads back as itself"; plan.md:194 round-trip
  it.each(SIX)('saves and reads back a %i-minute goal', (minutes) => {
    const store = fakeStore();
    saveSettings({ ...DEFAULT_SETTINGS, dailyGoal: { minutes } }, store);
    expect(readSettings(store).dailyGoal).toEqual({ minutes });
  });

  // plan.md:194 "a stored 25 reads as 15" (DEFAULT_GOAL, request.md:14); 60 and 0 are no level either
  it.each([25, 60, 0])('a stored %i-minute goal reads as 15 minutes', (minutes) => {
    const store = fakeStore(JSON.stringify({ dailyGoal: { minutes } }));
    expect(readSettings(store).dailyGoal).toEqual({ minutes: 15 });
  });
});

const DAY: DayRecord = { day: '2027-01-04', reviews: [], newCards: [], answered: {} };

describe("deckLow: running low counts days by the level's typical new words a day (plan Step 1)", () => {
  // request.md:27-28 "the running-low notice (today/moreWordsRules.ts)"; plan.md:148-149
  // moreWordsRules reads GOAL_LEVELS[goal.minutes].newWordsADay; plan.md:195-196 "5 min (2 a day) is
  // low at 6 left (3 days), not at 7; 45 min (19 a day) low at 57, not 58; days = ceil(left / per
  // day)". Low within 3 typical days (moreWordsRules LOW_DAYS; 16.8 "three days before"). By hand:
  // 2 a day: 1 → 1 day, 3 → 2, 6 → 3, 7 not low; 12 a day: 12 → 1, 13 → 2, 36 → 3, 37 not low;
  // 19 a day: 19 → 1, 20 → 2, 57 → 3, 58 not low; and as now 4 / 6 / 9 a day: 12 / 18 / 27 → 3 days,
  // 13 / 19 / 28 not low.
  it.each<[Goal['minutes'], number, number | undefined]>([
    [5, 1, 1],
    [5, 3, 2],
    [5, 6, 3],
    [5, 7, undefined],
    [10, 12, 3],
    [10, 13, undefined],
    [15, 18, 3],
    [15, 19, undefined],
    [20, 27, 3],
    [20, 28, undefined],
    [30, 12, 1],
    [30, 13, 2],
    [30, 36, 3],
    [30, 37, undefined],
    [45, 19, 1],
    [45, 20, 2],
    [45, 57, 3],
    [45, 58, undefined],
  ])('%i minutes, %i new words to come: low for %s days', (minutes, left, days) => {
    const low = deckLow(DAY, unseen(left), [], { minutes });
    expect(low).toEqual(days === undefined ? undefined : { left, days, decks: [RU] });
  });
});
