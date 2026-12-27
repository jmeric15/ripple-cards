import { describe, expect, it } from 'vitest';
import { DEFAULT_GOAL, GOAL_MINUTES, isGoal, type Goal } from '../schedule/goal';
import { readGoal, readSettings, saveSettings, type Settings } from './settings';

// Sources: plan.md 13a design "Where settings live" (14–18), "Settings" (22–26), step 1 (59–63).
// 15.5b: Settings.dailyGoal replaces Settings.newPerDay (15.5b plan.md:26); the old count still
// reads through plan gate answer 3 (request.md:49-51) "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min".
const KEY = 'ripple.settings'; // plan.md:14
const DEFAULTS: Settings = {
  dailyGoal: { minutes: 15 }, // 15.5b: design :43 "(default 15)"; plan.md:27 (was newPerDay: 10)
  accentsMustMatch: false,
  sound: false,
  autoAdvance: true,
  welcomed: false,
  pausedDecks: [], // M10 8.2b-1
  reverseDecks: [], // M11 9.1a
  appBadge: false, // M17 17.1
}; // plan.md:22, 24
const fakeStore = (raw?: string) => {
  const map = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const read = (raw?: string) => readSettings(fakeStore(raw));
// 15.5b: the three goals as literals (request.md:49-51), so tables don't hang on GOAL_MINUTES.
const GOALS: Goal['minutes'][] = [10, 15, 20];
const fail = (): never => {
  throw new Error('SecurityError');
};

describe('settings', () => {
  // plan.md:16–17 missing or corrupt → defaults; plan.md:25–26 a top-level non-object → defaults
  it.each([undefined, '{"newPerDay":', 'null', '[]', '"5"'])('reads %j as the defaults', (raw) => {
    expect(read(raw)).toEqual(DEFAULTS);
  });

  // plan.md:22–26, 61–62: each field is checked alone; 0 and 50 are the range ends
  // 15.5b: the old count now reads as its goal (request.md:49-51); an invalid one as the default 15.
  it.each([
    [-1, true, 15, true],
    [51, true, 15, true],
    [2.5, true, 15, true],
    ['5', true, 15, true],
    [null, true, 15, true],
    [3, 'no', 10, false],
    [0, false, 10, false],
    [50, true, 20, true],
  ])(
    'reads {newPerDay: %j, accentsMustMatch: %j} as a %i-minute goal, %j',
    (stored, accents, m, a) => {
      const raw = JSON.stringify({ newPerDay: stored, accentsMustMatch: accents });
      expect(read(raw)).toEqual({
        dailyGoal: { minutes: m },
        accentsMustMatch: a,
        sound: false,
        autoAdvance: true,
        welcomed: false,
        pausedDecks: [], // M10 8.2b-1
        reverseDecks: [], // M11 9.1a
        appBadge: false, // M17 17.1
      });
    },
  );

  // plan.md:14–15, 62: round trip, one JSON object under ripple.settings
  // 15.8 changed (plan v2 Step 5: "saveSettings writes the settings only: no newPerDay"; milestone
  // plan :151 "The old `newPerDay` key is dropped here"): the stored object is the settings alone
  // (was: 15.5b's old count for an older build, 4 at 10 minutes).
  it('reads back what it saved, stored as JSON under ripple.settings', () => {
    const store = fakeStore();
    const settings: Settings = {
      dailyGoal: { minutes: 10 },
      accentsMustMatch: true,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
    expect(JSON.parse(store.map.get(KEY) ?? '')).toEqual(settings);
  });

  // plan.md:16–17, 62–63: unreadable → defaults; a refused write is ignored
  it('survives a store that throws', () => {
    const throwing = { getItem: fail, setItem: fail };
    expect(readSettings(throwing)).toEqual(DEFAULTS);
    expect(() => saveSettings(DEFAULTS, throwing)).not.toThrow();
  });

  // plan.md:62–63 "a localStorage that throws on access (global restored)"
  it('survives a localStorage that throws on access', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: fail });
    try {
      expect(readSettings()).toEqual(DEFAULTS);
      expect(() => saveSettings(DEFAULTS)).not.toThrow();
    } finally {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });
});

// Acceptance, 15.5b plan Step 1
describe('the goal list and its default (15.5b plan Step 1)', () => {
  // design :43 "Daily goal: 10, 15 or 20 minutes (default 15)"; request.md:49-51 the three goals;
  // plan.md:20-23 GOAL_MINUTES, DEFAULT_GOAL, isGoal ("an object whose minutes is one of GOAL_MINUTES")
  // Intensity ladder IL1: six levels (feat__goal-levels request.md:13-14), 15 still the default.
  it('GOAL_MINUTES is 5, 10, 15, 20, 30, 45 and DEFAULT_GOAL is 15 minutes', () => {
    expect([...GOAL_MINUTES]).toEqual([5, 10, 15, 20, 30, 45]);
    expect(DEFAULT_GOAL).toEqual({ minutes: 15 });
  });

  // Acceptance, 15.5b plan Step 1
  it.each([{ minutes: 10 }, { minutes: 15 }, { minutes: 20 }])('isGoal accepts %j', (value) => {
    expect(isGoal(value)).toBe(true);
  });

  // Acceptance, 15.5b plan Step 1: plan.md:40-41 bad shapes. 30 was rejected here until the
  // intensity ladder made it Intense; 25 is no level. (Each row wrapped, so the [] row is passed as []
  // rather than as no argument.)
  it.each([[{ minutes: 25 }], [{ minutes: '15' }], [15], [null], [[]], [{}]])(
    'isGoal rejects %j',
    (value) => {
      expect(isGoal(value)).toBe(false);
    },
  );
});

// Acceptance, 15.5b plan Step 1
describe('readSettings: a stored dailyGoal, else the old count, else 15 minutes (15.5b plan Step 1)', () => {
  const goalOf = (stored: Record<string, unknown>) => read(JSON.stringify(stored)).dailyGoal;

  // Acceptance, 15.5b plan Step 1: request.md:49-51 band edges not in the table above (plan.md:40-41)
  it.each([
    [4, 10],
    [5, 15],
    [10, 15],
    [11, 20],
  ])('an old count of %i alone reads as a %i-minute goal', (newPerDay, minutes) => {
    expect(goalOf({ newPerDay })).toEqual({ minutes });
  });

  // Acceptance, 15.5b plan Step 1: plan.md:28 "a stored dailyGoal that isGoal accepts" comes first;
  // plan.md:42 "a valid dailyGoal wins over the old key". Each old count gives another goal.
  it.each([
    [10, 50],
    [15, 0],
    [20, 0],
  ])('a stored %i-minute goal wins over an old count of %i', (minutes, newPerDay) => {
    expect(goalOf({ dailyGoal: { minutes }, newPerDay })).toEqual({ minutes });
  });

  // Acceptance, 15.5b plan Step 1: plan.md:41-42 "bad dailyGoal shapes … → the old key's goal,
  // else 15"; an old 11 is 20 minutes (request.md:49-51)
  it.each([[{ minutes: 25 }], [{ minutes: '15' }], [15], [null], [[]]])(
    'a bad dailyGoal %j reads the old count (11 → 20 min), else 15 min',
    (dailyGoal) => {
      expect(goalOf({ dailyGoal, newPerDay: 11 })).toEqual({ minutes: 20 });
      expect(goalOf({ dailyGoal })).toEqual({ minutes: 15 });
    },
  );

  // Acceptance, 15.5b plan Step 1: plan.md:28-29 "returned as a fresh { minutes }, dropping extra keys"
  it('drops extra keys from a stored dailyGoal', () => {
    expect(goalOf({ dailyGoal: { minutes: 20, extra: true } })).toStrictEqual({ minutes: 20 });
  });

  // Acceptance, 15.5b plan Step 1: plan.md:33-34 readGoal's body is readSettings(store).dailyGoal
  it('readGoal gives the stored dailyGoal over the old count', () => {
    const store = fakeStore(JSON.stringify({ dailyGoal: { minutes: 20 }, newPerDay: 0 }));
    expect(readGoal(store)).toEqual({ minutes: 20 });
  });
});

// Acceptance, 15.5b plan Step 1
// 15.8 changed, the whole describe (plan v2 Step 5, plan.md:82-88: "saveSettings writes the settings
// only: no newPerDay (it goes from storage on the next save)"; "Tests that assert the written
// newPerDay (settings.test.ts:82, 204-260 …) assert its absence"; milestone plan :151 "The old
// `newPerDay` key is dropped here", :138 the old key "kept until M15 ends"). Each 15.5b case below
// keeps its stored values and now asserts the count's absence (was: kept, or the goal's own count).
describe('saveSettings drops the old count (15.5b plan Step 1; 15.8 plan v2 Step 5)', () => {
  const withGoal = (minutes: Goal['minutes']): Settings => ({
    ...DEFAULTS,
    dailyGoal: { minutes },
  });
  /** What `saveSettings` stored, after a store holding `before` (raw JSON, or nothing). */
  const savedAfter = (before: string | undefined, minutes: Goal['minutes']) => {
    const store = fakeStore(before);
    saveSettings(withGoal(minutes), store);
    return JSON.parse(store.map.get(KEY) ?? 'null') as Record<string, unknown>;
  };

  // Acceptance, 15.5b plan Step 1: a stored count that gives the saved goal; a stale roundSize goes.
  // 15.8 changed (plan v2 Step 5): the count goes too (was: kept).
  it.each<[number, Goal['minutes']]>([
    [7, 15],
    [5, 15],
    [10, 15],
    [0, 10],
    [3, 10],
    [11, 20],
    [50, 20],
  ])('a stored %i that gives the saved %i-minute goal goes on the save', (count, minutes) => {
    const before = JSON.stringify({ newPerDay: count, roundSize: 8 });
    expect(savedAfter(before, minutes)).toEqual(withGoal(minutes));
  });

  // Acceptance, 15.5b plan Step 1: a stored count that gives another goal.
  // 15.8 changed (plan v2 Step 5): it goes (was: replaced by the goal's own count, 10 → 4, 15 → 10,
  // 20 → 11).
  it.each<[number, Goal['minutes']]>([
    [7, 20],
    [7, 10],
    [0, 15],
    [0, 20],
    [50, 10],
    [50, 15],
  ])('a stored %i at a %i-minute goal goes on the save', (count, minutes) => {
    expect(savedAfter(JSON.stringify({ newPerDay: count }), minutes)).not.toHaveProperty(
      'newPerDay',
    );
  });

  // Acceptance, 15.5b plan Step 1: an invalid stored count.
  // 15.8 changed (plan v2 Step 5): it goes (was: replaced by the goal's own count).
  it.each<[unknown, Goal['minutes']]>([
    [51, 15],
    [-1, 10],
    [2.5, 20],
    ['7', 15],
    [null, 20],
  ])('an invalid stored count %j at a %i-minute goal goes on the save', (count, minutes) => {
    expect(savedAfter(JSON.stringify({ newPerDay: count }), minutes)).not.toHaveProperty(
      'newPerDay',
    );
  });

  // Acceptance, 15.5b plan Step 1: a fresh install's first save, and unreadable stored JSON.
  // 15.8 changed (plan v2 Step 5 "writes the settings only"): no count (was: the goal's own count).
  it.each<[string | undefined, Goal['minutes']]>([
    [undefined, 10],
    [undefined, 15],
    [undefined, 20],
    ['{"newPerDay":', 15],
  ])('a store holding %j saved at %i minutes stores the settings only', (before, minutes) => {
    expect(savedAfter(before, minutes)).toEqual(withGoal(minutes));
  });

  // Acceptance, 15.5b plan Step 1: what an older build reads after a save.
  // 15.8 changed (plan v2 Step 5, plan.md:86-87 "An older build after this reads no count and uses
  // its default (10 a day, the 15-min goal): dailyGoal stays stored, so updating again restores the
  // choice"): no count is stored, so an older build falls back to its default whatever was saved,
  // and dailyGoal keeps the choice (was: an older build read the saved goal from the count,
  // milestone plan :138 "a revert then loses nothing", which held until M15 ended).
  it.each(
    [
      undefined,
      '{"newPerDay":0}',
      '{"newPerDay":7}',
      '{"newPerDay":50}',
      '{"newPerDay":51}',
    ].flatMap((before) => GOALS.map((minutes) => [before, minutes] as const)),
  )(
    'after a store holding %j saved at %i minutes, no count is left for an older build, and dailyGoal keeps the choice',
    (before, minutes) => {
      const saved = savedAfter(before, minutes);
      expect(saved).not.toHaveProperty('newPerDay');
      expect(saved.dailyGoal).toEqual({ minutes });
    },
  );
});
