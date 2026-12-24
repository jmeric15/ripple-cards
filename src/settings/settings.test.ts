import { describe, expect, it } from 'vitest';
import { readSettings, saveSettings } from './settings';

// Sources: plan.md 13a design "Where settings live" (14–18), "Settings" (22–26), step 1 (59–63).
const KEY = 'ripple.settings'; // plan.md:14
const DEFAULTS = {
  newPerDay: 10,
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
const fail = (): never => {
  throw new Error('SecurityError');
};

describe('settings', () => {
  // plan.md:16–17 missing or corrupt → defaults; plan.md:25–26 a top-level non-object → defaults
  it.each([undefined, '{"newPerDay":', 'null', '[]', '"5"'])('reads %j as the defaults', (raw) => {
    expect(read(raw)).toEqual(DEFAULTS);
  });

  // plan.md:22–26, 61–62: each field is checked alone; 0 and 50 are the range ends
  it.each([
    [-1, true, 10, true],
    [51, true, 10, true],
    [2.5, true, 10, true],
    ['5', true, 10, true],
    [null, true, 10, true],
    [3, 'no', 3, false],
    [0, false, 0, false],
    [50, true, 50, true],
  ])('reads {newPerDay: %j, accentsMustMatch: %j} as %j, %j', (stored, accents, n, a) => {
    const raw = JSON.stringify({ newPerDay: stored, accentsMustMatch: accents });
    expect(read(raw)).toEqual({
      newPerDay: n,
      accentsMustMatch: a,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
    });
  });

  // plan.md:14–15, 62: round trip, one JSON object under ripple.settings
  it('reads back what it saved, stored as JSON under ripple.settings', () => {
    const store = fakeStore();
    const settings = {
      newPerDay: 0,
      accentsMustMatch: true,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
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
