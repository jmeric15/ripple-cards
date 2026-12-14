import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { roundsComplete } from './rounds';
import { celebrateFlagStale, screenFor, TodayView } from './TodayScreen';
import type { TodayState } from './todayActions';

// plan.md:11-26, step 3 (plan.md:61-64).
const KEYS = 'a b c d e f g h i'.split(' '); // nine cards: rounds a–e and f–i
const CARDS: StoredCard[] = KEYS.map((key) => ({
  key,
  front: key,
  back: key,
  tags: [],
  archived: false,
  createdAt: 1,
}));
const day = (queue: string[], answered: string[] = []): DayRecord => ({
  ...{ day: '2026-03-10', reviews: queue, newCards: [] },
  answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
});
const ready = (record: DayRecord): TodayState => ({
  status: 'ready',
  day: record,
  cards: CARDS,
  streak: 0,
});
const ALL = day(KEYS, KEYS);
const HALF = day(KEYS, KEYS.slice(0, 5));
const [COMPLETE, OPEN] = [ready(ALL), ready(HALF)];

describe('roundsComplete (rounds.ts)', () => {
  it.each([
    ['no rounds', false, day([])],
    ['all rounds complete', true, ALL],
    ['one round open', false, HALF],
  ])('%s → %s', (_, complete, record) => {
    expect(roundsComplete(record, CARDS)).toBe(complete);
  });
});

describe('screenFor celebrate', () => {
  it.each([
    ['flag, complete day', true, { screen: 'today', celebrate: true } as const, COMPLETE],
    ['flag, incomplete day', false, { screen: 'today', celebrate: true } as const, OPEN],
    ['flag, loading', false, { screen: 'today', celebrate: true } as const, undefined],
    ['no flag, complete day', false, { screen: 'today' } as const, COMPLETE],
  ])('%s → %s', (_, celebrate, mode, state) => {
    expect(screenFor(mode, state)).toMatchObject({ name: 'today', celebrate });
  });
});

describe('TodayView celebrate', () => {
  const noop = () => {};
  const actions = { onStart: noop, onImport: noop, onStats: noop, onRetry: noop };
  const more = { backupDue: false, onBackup: noop, onSettings: noop };
  it.each([
    [true, true],
    [undefined, false],
  ])('celebrate=%s on a complete day → Pip bounces %s', (celebrate, bounces) => {
    const page = renderToString(
      <TodayView state={COMPLETE} celebrate={celebrate} {...actions} {...more} />,
    );
    expect(page).toContain('aria-label="Pip the brain, cheering"');
    expect(/class="[^"]*\bpip--bounce\b/.test(page)).toBe(bounces);
  });
});

// Code review r2 (a1 fix): a round that left the day incomplete drops the flag at the first
// loaded state, so a day finished in another tab doesn't celebrate here on a later reload.
it.each([
  ['an incomplete day loaded', { screen: 'today', celebrate: true }, OPEN, true],
  ['the complete day it celebrates', { screen: 'today', celebrate: true }, COMPLETE, false],
  ['still loading', { screen: 'today', celebrate: true }, undefined, false],
  ['no flag', { screen: 'today' }, OPEN, false],
] as const)('celebrateFlagStale: %s → %s', (_, mode, state, stale) => {
  expect(celebrateFlagStale(mode, state)).toBe(stale);
});
