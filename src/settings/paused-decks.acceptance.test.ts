import { describe, expect, it } from 'vitest';
import { studiable } from '../decks/deck';
import type { StoredCard } from '../storage/db';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from './settings';

// Acceptance, plan.md step 1 (8.2b-1): Settings.pausedDecks and studiable. plan.md Design:
// "readSettings keeps only entries that pass isDeckName, normalised, deduplicated by deckKey;
// anything else reads as []. Stale names (no card in that deck) are kept but match nothing."
const KEY = 'ripple.settings';
const fakeStore = (stored?: unknown) => {
  const map = new Map<string, string>(stored === undefined ? [] : [[KEY, JSON.stringify(stored)]]);
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const paused = (pausedDecks: unknown) => readSettings(fakeStore({ pausedDecks })).pausedDecks;

describe('Settings.pausedDecks (plan step 1)', () => {
  it('defaults to none, stored or not', () => {
    expect(DEFAULT_SETTINGS.pausedDecks).toEqual([]);
    expect(readSettings(fakeStore()).pausedDecks).toEqual([]);
    expect(readSettings(fakeStore({ newPerDay: 5 })).pausedDecks).toEqual([]);
  });

  it('reads anything but a list as []', () => {
    for (const stored of ['Spanish', null, 5, { Spanish: true }])
      expect(paused(stored)).toEqual([]);
  });

  it('keeps only entries that are deck names, normalised', () => {
    const stored = ['  Spanish   verbs ', 5, '', 'a/b', 'x:y', 'z'.repeat(41), null, 'Latin'];
    expect(paused(stored)).toEqual(['Spanish verbs', 'Latin']);
  });

  it('keeps one entry per deck (deckKey)', () => {
    expect(paused(['French', ' French '])).toEqual(['French']);
    expect(paused(['Spanish', 'spanish', ' SPANISH '])).toHaveLength(1);
  });

  it('reads back what it saved, the other settings untouched', () => {
    const store = fakeStore();
    const settings = {
      ...DEFAULT_SETTINGS,
      dailyGoal: { minutes: 20 } as const,
      pausedDecks: ['Spanish', 'My words'],
    };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
  });
});

const card = (front: string, deck?: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...(deck !== undefined && { deck }),
});
const CARDS = [card('uno', 'Spanish'), card('un', 'French'), card('mine'), card('dos', 'Spanish')];
const fronts = (cards: StoredCard[]) => cards.map((c) => c.front);

describe('studiable (plan step 1)', () => {
  it('with nothing paused, is every card', () => {
    expect(fronts(studiable(CARDS, []))).toEqual(['uno', 'un', 'mine', 'dos']);
  });

  it("leaves out a paused deck's cards, matched by deckKey", () => {
    expect(fronts(studiable(CARDS, [' SPANISH ']))).toEqual(['un', 'mine']);
  });

  it('pausing My words leaves out the cards that name no deck', () => {
    expect(fronts(studiable(CARDS, ['my words']))).toEqual(['uno', 'un', 'dos']);
  });

  it('a stale name (no card in that deck) matches nothing', () => {
    expect(fronts(studiable(CARDS, ['Latin']))).toEqual(['uno', 'un', 'mine', 'dos']);
  });

  it('every deck paused leaves no card', () => {
    expect(studiable(CARDS, ['Spanish', 'French', 'My words'])).toEqual([]);
  });
});
