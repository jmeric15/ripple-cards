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
const KEPT = {
  newPerDay: 7,
  accentsMustMatch: true,
  sound: true,
  autoAdvance: true,
  welcomed: false,
  pausedDecks: [], // M10 8.2b-1
  reverseDecks: [], // M11 9.1a
}; // 6.9 added autoAdvance

describe('Settings without roundSize (plan step 2)', () => {
  it('DEFAULT_SETTINGS holds exactly newPerDay, accentsMustMatch, sound, autoAdvance and welcomed', () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual([
      'accentsMustMatch',
      'autoAdvance',
      'newPerDay',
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
    expect(JSON.parse(store.map.get(KEY)!)).toEqual(KEPT);
  });
});

// 6.9 added the auto-advance row last.
const ROWS = ['New cards per day', 'Accents must match', 'Sounds', 'Move on after a right answer'];

describe('Settings screen (plan step 2, request.md:25)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows four rows, New cards per day · Accents must match · Sounds · Move on', () => {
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
    expect(html.match(/class="settings-row"/g)).toHaveLength(4);
  });
});
