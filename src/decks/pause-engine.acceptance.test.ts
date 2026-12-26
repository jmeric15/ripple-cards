import type { VNode } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from '../settings/settings';
import { SettingsScreen } from '../settings/SettingsScreen';
import type { DayRecord, StoredCard } from '../storage/db';
import { buttons } from '../today/testVnodes';
import { nextReview } from '../words/words';
import { deckListAfter } from './deck';

// Acceptance, plan step 1 (engine/pure). plan.md Decisions: "pure deckListAfter(paused, decks,
// action) in deck.ts — toggle(deck) / only(deck) / all — returns the new list keeping only names of
// decks that exist"; "a word in a paused deck shows 'Paused' in place of its next review";
// "SettingsScreen's change merges over a fresh readSettings()". The action's shape and nextReview's
// 4th argument (the paused list) are this suite's reading (index.md).
// SettingsScreen called as a function: its state is the mount-time value, as on screen.
vi.mock('preact/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('preact/hooks')>()),
  useState: (init: unknown) => [
    typeof init === 'function' ? (init as () => unknown)() : init,
    () => {},
  ],
  // M17 17.1: SettingsScreen's focus effect (Count on the app icon) needs a render; none here.
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));

const DECKS = ['My words', 'French', 'Spanish'];
const sorted = (names: string[]) => [...names].sort();

describe('deckListAfter (plan step 1)', () => {
  it('toggle pauses an open deck and unpauses a paused one', () => {
    expect(deckListAfter([], DECKS, { kind: 'toggle', deck: 'Spanish' })).toEqual(['Spanish']);
    const out = deckListAfter(['French', 'Spanish'], DECKS, { kind: 'toggle', deck: 'Spanish' });
    expect(out).toEqual(['French']);
  });

  // only(deck) pauses every other deck; all clears them. F5 / 8.2b-1 notes: stale names are pruned
  // on save, so a later deck with that name isn't born paused.
  it.each([
    ['toggle', { kind: 'toggle', deck: 'Spanish' } as const, ['Spanish']],
    ['only', { kind: 'only', deck: 'French' } as const, ['My words', 'Spanish']],
    ['all', { kind: 'all' } as const, []],
  ])('%s keeps only decks that exist', (_, action, expected) => {
    expect(sorted(deckListAfter(['Latin', 'Old'], DECKS, action))).toEqual(expected);
  });
});

describe('nextReview with paused decks (plan step 1)', () => {
  const NOW = Date.UTC(2026, 11, 22, 10);
  const DAY: DayRecord = {
    ...{ day: '2026-12-22', reviews: ['front:queued', 'front:mine'], newCards: ['front:fresh'] },
    answered: {},
  };
  const card = (front: string, deck?: string, due?: number): StoredCard => ({
    ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
    ...(deck && { deck }),
    ...(due !== undefined && {
      schedule: { due, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
    }),
  });
  const OVERDUE = Date.UTC(2026, 11, 20);

  it.each([
    ['a queued review', card('queued', 'Spanish', OVERDUE)],
    ['a queued new word', card('fresh', 'Spanish')],
    ['a new word not queued', card('other', 'Spanish')],
    ['a review due later', card('later', 'Spanish', Date.UTC(2027, 1, 1))],
  ])('%s in a paused deck says "Paused"', (_, word) => {
    expect(nextReview(word, DAY, NOW, ['Spanish'])).toBe('Paused');
  });

  it('a word in another deck keeps its label', () => {
    expect(nextReview(card('mine', undefined, OVERDUE), DAY, NOW, ['Spanish'])).toBe('Today');
    expect(nextReview(card('fresh', 'French'), DAY, NOW, ['Spanish'])).toBe('Today');
  });

  it('pausing My words pauses words with no deck field', () => {
    expect(nextReview(card('other'), DAY, NOW, ['My words'])).toBe('Paused');
  });
});

describe('Settings keeps pausedDecks saved meanwhile (plan step 1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // 8.2b-1 code r1 N4: Settings opened before a pause must not write the old list back.
  it('a change after a pause elsewhere keeps the new pausedDecks', () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: map.set.bind(map) };
    vi.stubGlobal('localStorage', store);
    saveSettings({ ...DEFAULT_SETTINGS }, store);
    const tree = (SettingsScreen as (p: { onBack: () => void }) => VNode)({ onBack: () => {} });
    saveSettings({ ...readSettings(store), pausedDecks: ['Spanish'] }, store);
    const accents = buttons(tree).find(
      (b) => (b.props as Record<string, unknown>)['aria-labelledby'] === 'accents-label',
    );
    accents?.props.onClick?.();
    expect(readSettings(store)).toMatchObject({ accentsMustMatch: true, pausedDecks: ['Spanish'] });
  });
});
