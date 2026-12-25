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
      });
    },
  );

  // plan.md:14–15, 62: round trip, one JSON object under ripple.settings
  // 15.5b: the stored object also carries the old count for an older build (plan.md:30-33): a
  // fresh store's save at 10 minutes writes 4.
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
    };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
    expect(JSON.parse(store.map.get(KEY) ?? '')).toEqual({ ...settings, newPerDay: 4 });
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
  it('GOAL_MINUTES is 10, 15, 20 and DEFAULT_GOAL is 15 minutes', () => {
    expect([...GOAL_MINUTES]).toEqual([10, 15, 20]);
    expect(DEFAULT_GOAL).toEqual({ minutes: 15 });
  });

  // Acceptance, 15.5b plan Step 1
  it.each([{ minutes: 10 }, { minutes: 15 }, { minutes: 20 }])('isGoal accepts %j', (value) => {
    expect(isGoal(value)).toBe(true);
  });

  // Acceptance, 15.5b plan Step 1: plan.md:40-41 bad shapes, plus 30 (design :43 "30 dropped")
  // (Each row wrapped, so the [] row is passed as [] rather than as no argument.)
  it.each([[{ minutes: 25 }], [{ minutes: '15' }], [{ minutes: 30 }], [15], [null], [[]], [{}]])(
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
describe('saveSettings carries an old count that gives the same goal (15.5b plan Step 1)', () => {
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
  // What an older build (before 15.5b) does with a stored count: request.md:49-51.
  const olderBuildMinutes = (newPerDay: number) => {
    if (newPerDay <= 4) return 10;
    return newPerDay <= 10 ? 15 : 20;
  };

  // Acceptance, 15.5b plan Step 1: plan.md:31-32 "the stored count … when it is valid and gives the
  // same goal"; plan.md:42-43 "a stored 7 is kept at 15 min". A stale roundSize still goes.
  it.each<[number, Goal['minutes']]>([
    [7, 15],
    [5, 15],
    [10, 15],
    [0, 10],
    [3, 10],
    [11, 20],
    [50, 20],
  ])('a stored %i that gives the saved %i-minute goal is kept', (count, minutes) => {
    const before = JSON.stringify({ newPerDay: count, roundSize: 8 });
    expect(savedAfter(before, minutes)).toEqual({ ...withGoal(minutes), newPerDay: count });
  });

  // Acceptance, 15.5b plan Step 1: plan.md:32 "else the goal's own count"; plan.md:24 the old
  // count that gives each goal, 10 → 4, 15 → 10, 20 → 11; plan.md:43 "a stored 7 becomes 11 when
  // the goal is 20, 4 when 10"
  it.each<[number, Goal['minutes'], number]>([
    [7, 20, 11],
    [7, 10, 4],
    [0, 15, 10],
    [0, 20, 11],
    [50, 10, 4],
    [50, 15, 10],
  ])('a stored %i at a %i-minute goal is replaced by %i', (count, minutes, want) => {
    expect(savedAfter(JSON.stringify({ newPerDay: count }), minutes).newPerDay).toBe(want);
  });

  // Acceptance, 15.5b plan Step 1: plan.md:44 "an invalid stored count is replaced by the goal's count"
  it.each<[unknown, Goal['minutes'], number]>([
    [51, 15, 10],
    [-1, 10, 4],
    [2.5, 20, 11],
    ['7', 15, 10],
    [null, 20, 11],
  ])('an invalid stored count %j at a %i-minute goal is replaced by %i', (count, minutes, want) => {
    expect(savedAfter(JSON.stringify({ newPerDay: count }), minutes).newPerDay).toBe(want);
  });

  // Acceptance, 15.5b plan Step 1: plan.md:33 "A fresh install's first save writes 10 at the
  // default 15 min"; unreadable stored JSON has no valid count either (plan.md:32 "else")
  it.each<[string | undefined, Goal['minutes'], number]>([
    [undefined, 10, 4],
    [undefined, 15, 10],
    [undefined, 20, 11],
    ['{"newPerDay":', 15, 10],
  ])('a store holding %j saved at %i minutes gets the count %i', (before, minutes, want) => {
    expect(savedAfter(before, minutes)).toEqual({ ...withGoal(minutes), newPerDay: want });
  });

  // Acceptance, 15.5b plan Step 1: plan.md:44-45 "an older build's read of what was saved … equals
  // the saved goal for each goal"; milestone plan :138 "a revert then loses nothing"
  it.each(
    [
      undefined,
      '{"newPerDay":0}',
      '{"newPerDay":7}',
      '{"newPerDay":50}',
      '{"newPerDay":51}',
    ].flatMap((before) => GOALS.map((minutes) => [before, minutes] as const)),
  )(
    'after a store holding %j, an older build reads the saved %i-minute goal',
    (before, minutes) => {
      const { newPerDay } = savedAfter(before, minutes);
      expect(Number.isInteger(newPerDay), `stored newPerDay ${String(newPerDay)}`).toBe(true);
      expect(newPerDay as number).toBeGreaterThanOrEqual(0);
      expect(newPerDay as number).toBeLessThanOrEqual(50);
      expect(olderBuildMinutes(newPerDay as number)).toBe(minutes);
    },
  );
});
