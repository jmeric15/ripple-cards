import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { props, shown } from './fixtures';
import { newWordsWhy, withKnownReplaced, withNewCap } from './rounds';
import { addNewToday, recordAnswer, type TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT2b plan step 3 "Nothing writes extraRounds". request.md:22-23 "Day records'
// extraRounds stay readable in storage and backups, with no format change; nothing new is written
// there"; :163 (U2) "A longer goal, or words added today, on a finished day → they join today's New
// words row (the stored tick and streak stay; Day complete, … come back once they're answered)".
// Plan step 3: withNewCap puts the words in newCards and keeps the stored tick; withKnownReplaced
// adds to newCards only ("a known word in an old extra round frees no place"); newWordsWhy stops
// checking for a live extra round. Expected keys are worked by hand from import order (createdAt,
// then key): q, then e0, then n1, n2, n3.

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12);
const TODAY = '2026-03-10';
const MAR = (d: number, h: number) => Date.UTC(2026, 2, d, h);
const sched = (due: number, days: number): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3, lapses: 0 },
});
const card = (key: string, createdAt: number, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...(schedule && { schedule }),
});
const R = card('r', 0, sched(MAR(20, 9), 9));
const Q = card('q', 1);
const E0 = card('e0', 1);
const WAITING = [card('n1', 2), card('n2', 2), card('n3', 2)];
// Due before today began and not in the day: overdue, waiting for a catch-up.
const OVERDUE = card('o', 0, sched(MAR(8, 9), 4));
// Without e0, which only the old extra round's day holds (in import order it would come first).
const OWN = [R, Q, ...WAITING];
const CARDS = [...OWN, E0];
// Today finished and ticked: its review and its one new word answered.
const DONE: DayRecord = {
  ...{ day: TODAY, reviews: ['r'], newCards: ['q'], answered: { r: 'right', q: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
// The same day with an extra round stored before Keep going went.
const withOld = (outcome: 'right' | 'alreadyKnown'): DayRecord => ({
  ...DONE,
  extraRounds: [['e0']],
  answered: { ...DONE.answered, e0: outcome },
});

const seed = async (cards: StoredCard[], days: DayRecord[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDay = async (): Promise<DayRecord | undefined> => {
  const db = await openRippleDb();
  const day = (await db.get('days', TODAY)) as DayRecord | undefined;
  db.close();
  return day;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('withNewCap on a finished day puts the words in newCards (request.md:22-23, :163)', () => {
  it("adds the next words to today's newCards, keeps the tick, writes no extra round", () => {
    expect(withNewCap(DONE, OWN, 3)).toEqual({ ...DONE, newCards: ['q', 'n1', 'n2'] });
  });

  it('leaves an old extra round as it was', () => {
    const next = withNewCap(withOld('right'), CARDS, 10);
    expect(next.extraRounds).toEqual([['e0']]);
    expect(next.newCards[0]).toBe('q');
    expect(next.newCards.slice(1)).toEqual(expect.arrayContaining(['n1']));
    expect(next.complete).toBe(true);
  });

  it('Today shows the New words row again and Day complete! waits for them (U2)', () => {
    const day = withNewCap(DONE, OWN, 3);
    const state: TodayState = { status: 'ready', day, cards: OWN, streak: 3 };
    const markup = shown(renderToString(<TodayView {...props(state)} />));
    expect(markup).not.toContain('Day complete!');
    // The New words row is named by its count (15.7): "3 new words".
    expect(markup).toMatch(/\b3 new words\b/);
  });
});

describe('withKnownReplaced adds a replacement to newCards only (plan step 3)', () => {
  // GUARD (passes at base): a known word in newCards still frees its place.
  it("a known word in today's newCards gives its place to the next word (guard)", () => {
    const day = { ...DONE, answered: { r: 'right' as const, q: 'alreadyKnown' as const } };
    expect(withKnownReplaced(day, 'q', OWN)).toEqual({ ...day, newCards: ['q', 'n1'] });
  });

  it('a known word in an old extra round frees nothing', () => {
    const day = withOld('alreadyKnown');
    expect(withKnownReplaced(day, 'e0', CARDS)).toEqual(day);
  });
});

describe('newWordsWhy no longer looks at an old extra round (plan step 3)', () => {
  it('a live old extra round no longer hides "catching up": it says catchingUp', () => {
    const day: DayRecord = {
      ...{ day: TODAY, reviews: ['r'], newCards: [], answered: { r: 'right' } },
      ...{ games: { r: 'choice' }, extraRounds: [['e0']] },
    };
    expect(newWordsWhy(day, [...CARDS, OVERDUE], { minutes: 15 }, {})).toBe('catchingUp');
  });
});

describe('the actions write no extra round (request.md:22-23, :163)', () => {
  it('a longer goal on a finished day stores the words in newCards, ticked', async () => {
    await seed(OWN, [DONE]);
    expect(await addNewToday({ minutes: 45 }, NOW)).toEqual({ ok: true });
    const day = await storedDay();
    expect(day?.extraRounds).toBeUndefined();
    expect(day?.newCards).toEqual(['q', 'n1', 'n2', 'n3']);
    expect(day?.complete).toBe(true);
  });

  it('a known word in an old extra round is saved and frees no place', async () => {
    await seed(CARDS, [{ ...withOld('right'), answered: DONE.answered }]);
    const saved = await recordAnswer(TODAY, 'e0', 'alreadyKnown', NOW);
    expect(saved.ok).toBe(true);
    const day = await storedDay();
    expect(day?.answered.e0).toBe('alreadyKnown');
    expect(day?.extraRounds).toEqual([['e0']]);
    expect(day?.newCards).toEqual(['q']);
  });

  // GUARD (passes at base): plan step 2 "its answers still count … recordAnswer accepts their cards".
  it("an answer to an old extra round's word is still saved (guard)", async () => {
    const day = { ...withOld('right'), answered: DONE.answered };
    await seed(CARDS, [day]);
    const saved = await recordAnswer(TODAY, 'e0', 'right', NOW);
    expect(saved.ok && saved.day.answered).toEqual({ r: 'right', q: 'right', e0: 'right' });
  });
});
