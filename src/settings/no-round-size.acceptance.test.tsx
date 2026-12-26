import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { byClass, text } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from './settings';
import { SettingsScreen, SettingsView } from './SettingsScreen';

// Acceptance, plan step 2 (settings.ts, SettingsScreen). request.md:25 "The 'Cards per round'
// setting goes." Plan Behaviour: "Settings has three rows: New cards per day · Accents must match
// · Sounds ... A stored roundSize in localStorage is ignored (readSettings drops it; the next save
// drops it)."
const KEY = 'ripple.settings';
const fakeStore = (stored?: object) => {
  const map = new Map<string, string>(stored ? [[KEY, JSON.stringify(stored)]] : []);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const OLD = { newPerDay: 7, accentsMustMatch: true, sound: true, roundSize: 12 };
// 15.5b: the old count 7 reads as the 15-minute goal (plan-gate answer 3: 5–10 → 15).
const KEPT = {
  dailyGoal: { minutes: 15 },
  accentsMustMatch: true,
  sound: true,
  autoAdvance: true,
  welcomed: false,
  pausedDecks: [], // M10 8.2b-1
  reverseDecks: [], // M11 9.1a
  appBadge: false, // M17 17.1
}; // 6.9 added autoAdvance

describe('Settings without roundSize (plan step 2)', () => {
  it('DEFAULT_SETTINGS holds exactly dailyGoal, accentsMustMatch, sound, autoAdvance and welcomed', () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual([
      'accentsMustMatch',
      'appBadge', // M17 17.1
      'autoAdvance',
      'dailyGoal', // 15.5b (was newPerDay)
      'pausedDecks', // M10 8.2b-1
      'reverseDecks', // M11 9.1a
      'sound',
      'welcomed',
    ]);
  });

  it('readSettings ignores a stored roundSize and keeps the other fields', () => {
    expect(readSettings(fakeStore(OLD))).toEqual(KEPT);
  });

  it('readSettings with nothing stored has no roundSize', () => {
    expect(readSettings(fakeStore())).not.toHaveProperty('roundSize');
  });

  it('the next save drops the stored roundSize', () => {
    const store = fakeStore(OLD);
    saveSettings(readSettings(store), store);
    // 15.8 changed (plan v2 Step 5: "saveSettings writes the settings only: no newPerDay (it goes
    // from storage on the next save)"; milestone plan :151): the stored 7 goes with the roundSize
    // (was: 15.5b kept the 7, which gives the same goal, for an older build).
    expect(JSON.parse(store.map.get(KEY)!)).toEqual(KEPT);
  });
});

// 6.9 added the auto-advance row last.
const ROWS = ['Daily goal', 'Accents must match', 'Sounds', 'Move on after a right answer']; // 15.5b

describe('Settings screen (plan step 2, request.md:25)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows four rows, Daily goal · Accents must match · Sounds · Move on', () => {
    const tree = SettingsView({ settings: DEFAULT_SETTINGS, onChange: () => {}, onBack: () => {} });
    const rows = byClass(tree, 'settings-row').map((row) => text(row));
    expect(rows).toHaveLength(4);
    rows.forEach((row, i) => expect(row.startsWith(ROWS[i])).toBe(true));
    expect(text(tree)).not.toContain('Cards per round');
  });

  it('with roundSize 12 stored, the screen still has no Cards per round row', () => {
    vi.stubGlobal('localStorage', fakeStore(OLD));
    const html = renderToString(<SettingsScreen onBack={() => {}} />);
    expect(html).not.toContain('Cards per round');
    // 17.0: rows counted by their settings-row class token (the Daily goal row adds a modifier).
    // 17.2: the screen adds the Daily reminder row (always shown), so 5; still no Cards per round.
    expect(html.match(/class="settings-row( [^"]*)?"/g)).toHaveLength(5);
  });
});
