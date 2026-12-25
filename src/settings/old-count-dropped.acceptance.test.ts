import { describe, expect, it } from 'vitest';
import type { Goal } from '../schedule/goal';
import { DEFAULT_SETTINGS, readGoal, readSettings, saveSettings, type Settings } from './settings';

// Acceptance, 15.8 "Your own pace", plan v2 Step 5 (the old New cards per day key stops being
// written: settings.ts, goal.ts). Sources:
// - milestone plan ripple-m13-16-plan.md:151 (15.8): "The old `newPerDay` key is dropped here."
// - milestone plan :138 (15.5): "the old key kept until M15 ends (a revert then loses nothing)";
//   15.8 is M15's last part (plan.md:3).
// - plan v2 Step 5 (plan.md:82-87): "saveSettings writes the settings only: no newPerDay (it goes
//   from storage on the next save). newPerDayFor goes. readSettings keeps reading the old key only
//   as the fallback when dailyGoal is missing (15.5b handoff), so a phone that saved nothing since
//   15.5b keeps its goal; the next save writes dailyGoal."
// - plan "Tests the acceptance agent should cover" (plan.md:124-125): "saveSettings writes no
//   newPerDay; a stored old key alone still gives its goal; a save after that writes dailyGoal."
// - plan gate answer 3 (request.md:49-51): an old count of "0–4 → 10 min, 5–10 → 15 min, 11+ → 20".
const KEY = 'ripple.settings';
const fakeStore = (stored?: Record<string, unknown>) => {
  const map = new Map<string, string>(stored ? [[KEY, JSON.stringify(stored)]] : []);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const storedJson = (store: ReturnType<typeof fakeStore>) =>
  JSON.parse(store.map.get(KEY) ?? 'null') as Record<string, unknown>;
const withGoal = (minutes: Goal['minutes']): Settings => ({
  ...DEFAULT_SETTINGS,
  dailyGoal: { minutes },
});

describe('saveSettings stores the settings only (plan Step 5)', () => {
  // plan.md:83 "saveSettings writes the settings only: no newPerDay"
  it.each<Goal['minutes']>([10, 15, 20])(
    'a fresh save at %i minutes stores no newPerDay',
    (minutes) => {
      const store = fakeStore();
      saveSettings(withGoal(minutes), store);
      expect(storedJson(store)).toEqual(withGoal(minutes));
      expect(storedJson(store)).not.toHaveProperty('newPerDay');
    },
  );

  // plan.md:83 "(it goes from storage on the next save)": a stored 7 (the 15-minute goal) goes.
  it('an old count already stored goes on the next save', () => {
    const store = fakeStore({ newPerDay: 7, accentsMustMatch: true });
    saveSettings(readSettings(store), store);
    expect(storedJson(store)).toEqual({ ...withGoal(15), accentsMustMatch: true });
  });
});

describe('an old count alone still gives its goal, and the next save keeps it (plan Step 5)', () => {
  // plan.md:84-86 "readSettings keeps reading the old key only as the fallback when dailyGoal is
  // missing … so a phone that saved nothing since 15.5b keeps its goal"; request.md:49-51 bands.
  // (Unchanged behaviour, kept: these pass before the change too.)
  it.each<[number, Goal['minutes']]>([
    [3, 10],
    [7, 15],
    [11, 20],
  ])('a stored old count of %i alone reads as a %i-minute goal', (newPerDay, minutes) => {
    expect(readGoal(fakeStore({ newPerDay }))).toEqual({ minutes });
  });

  // plan.md:86 "the next save writes dailyGoal": a phone holding only an old 3 (10 min) saves once,
  // say turning sound on; the store then holds dailyGoal 10 and no count, and still reads 10 min.
  it.each<[number, Goal['minutes']]>([
    [3, 10],
    [7, 15],
    [11, 20],
  ])(
    'an old count of %i, saved once, is stored as dailyGoal %i and read back as it',
    (newPerDay, minutes) => {
      const store = fakeStore({ newPerDay });
      saveSettings({ ...readSettings(store), sound: true }, store);
      expect(storedJson(store)).toEqual({ ...withGoal(minutes), sound: true });
      expect(readGoal(store)).toEqual({ minutes });
    },
  );
});
