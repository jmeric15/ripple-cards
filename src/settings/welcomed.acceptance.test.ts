import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from './settings';

// Acceptance, plan step 2 ("Welcomed flag"). request.md:60 the walkthrough is "shown once";
// request.md:57 the goal is "the same setting as Settings". plan step 2: `Settings.welcomed`,
// default false, a non-boolean reads false; plan A1: Settings saves the whole object it read.
const KEY = 'ripple.settings';
const fakeStore = (stored?: unknown) => {
  const map = new Map<string, string>(stored === undefined ? [] : [[KEY, JSON.stringify(stored)]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

describe('Settings.welcomed (plan step 2)', () => {
  it('defaults to false', () => {
    expect(DEFAULT_SETTINGS.welcomed).toBe(false);
    expect(readSettings(fakeStore()).welcomed).toBe(false);
  });

  // An existing user's stored settings have no welcomed field (plan "Stored data")
  it('reads false when the stored settings have no welcomed field', () => {
    const stored = { newPerDay: 15, accentsMustMatch: true, sound: false };
    const settings = readSettings(fakeStore(stored));
    expect(settings.welcomed).toBe(false);
    // 15.5b: the old count 15 reads as the 20-minute goal (plan-gate answer 3: 11+ → 20)
    expect(settings.dailyGoal).toEqual({ minutes: 20 });
  });

  it.each([['yes'], [1], [0], [null], ['true'], [{}]])('reads welcomed %j as false', (value) => {
    expect(readSettings(fakeStore({ newPerDay: 10, welcomed: value })).welcomed).toBe(false);
  });

  it.each([true, false])('round-trips welcomed: %s', (welcomed) => {
    const store = fakeStore();
    const settings = { ...DEFAULT_SETTINGS, dailyGoal: { minutes: 20 } as const, welcomed };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
  });

  // plan A1: a Settings edit saves what it read, so welcomed survives a later change of goal
  it('survives a later change to the daily goal', () => {
    const store = fakeStore({
      newPerDay: 10,
      accentsMustMatch: false,
      sound: false,
      welcomed: true,
    });
    saveSettings({ ...readSettings(store), dailyGoal: { minutes: 20 } }, store);
    expect(readSettings(store)).toMatchObject({ dailyGoal: { minutes: 20 }, welcomed: true });
  });

  // plan step 2: a refused save leaves welcomed unsaved (the welcome comes back), without a crash
  it('a store that refuses the save is ignored', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => saveSettings({ ...DEFAULT_SETTINGS, welcomed: true }, refusing)).not.toThrow();
    expect(readSettings(refusing).welcomed).toBe(false);
  });
});
