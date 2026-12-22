import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepCount, stopReached } from '../progress/journey';
import { localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { submitAnswer } from './Round';
import type { Session } from './session';
import { recordAnswer } from './todayActions';

// Acceptance, plan.md Step 1 "Rises from the save" + "Changes after plan review r1" (R1 C1, C5, N1,
// N2). request.md:68 "N words levelled up · +M steps"; request.md:75–76 (C3) the rise is about BEST
// level, as stored by the save; request.md:69 a stop is crossed when "steps at round start < stop ≤
// steps now". R1 C1: `rise?: { word, from, to }`, word = the front as stored. R1 C5: one rule
// `stopReached(from, to)` = highest stop with from < stop.steps ≤ to, else undefined.
//
// Levels by hand from recordAnswer-best.acceptance.test.ts (probed at base): at NOW on a schedule
// due NOW, a new card answered right stores best 3; GAP2 (2 d, stability 2) + right stores 4;
// GAP1 + right on stored best 5 keeps 5. A new card has best level 1 (Meet) before its first answer.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 3);
const TODAY = localDayKey(NOW);
const sched = (days: number, stability: number): Schedule => ({
  ...{ due: NOW, lastReview: NOW - days * DAY, stability, difficulty: 5, reps: 3, lapses: 0 },
});
const card = (key: string, extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key, front: `front of ${key}`, back: `back ${key}`, tags: [], archived: false },
    ...{ createdAt: 1, ...extra },
  }) as StoredCard;
const DECK = [
  card('new1'),
  card('new2'),
  card('two', { schedule: sched(2, 2), best: 2 }),
  card('five', { schedule: sched(1, 1), best: 5 }),
];
const RECORD: DayRecord = {
  ...{ day: TODAY, reviews: ['two', 'five'], newCards: ['new1', 'new2'] },
  answered: {},
};

const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const storedBest = async (key: string) => {
  const db = await openRippleDb();
  const found = (await db.get('cards', key)) as (StoredCard & { best?: number }) | undefined;
  db.close();
  return found?.best;
};
const riseOf = (result: unknown) => (result as { rise?: unknown }).rise;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
  const db = await getDb();
  for (const c of DECK) await db.put('cards', c);
  await db.put('days', RECORD);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('recordAnswer returns the rise in best level (plan Step 1, R1 C1)', () => {
  it('a new card answered right rises from Meet to the best it stored, with its front', async () => {
    const result = await recordAnswer(TODAY, 'new1', 'right', NOW);
    expect(result).toMatchObject({ ok: true });
    expect(riseOf(result)).toEqual({ word: 'front of new1', from: 1, to: 3 });
    expect(await storedBest('new1')).toBe(3); // the rise is what was stored (C3)
  });

  it('a review that raises stored best 2 to 4 returns 2 → 4', async () => {
    expect(riseOf(await recordAnswer(TODAY, 'two', 'right', NOW))).toEqual({
      ...{ word: 'front of two', from: 2, to: 4 },
    });
  });

  // C6: "a missed new word earns no step"
  it('a wrong answer returns no rise', async () => {
    const result = await recordAnswer(TODAY, 'new1', 'wrong', NOW);
    expect(result).toMatchObject({ ok: true });
    expect(riseOf(result)).toBeUndefined();
  });

  it('a right answer that keeps best (5 stays 5) returns no rise', async () => {
    const result = await recordAnswer(TODAY, 'five', 'right', NOW);
    expect(result).toMatchObject({ ok: true });
    expect(riseOf(result)).toBeUndefined();
  });

  // "a round crosses a stop once"; plan: "a repeat save returns no rise"
  it('a second save of the same card the same day returns no rise', async () => {
    expect(riseOf(await recordAnswer(TODAY, 'new1', 'right', NOW))).toBeDefined();
    const again = await recordAnswer(TODAY, 'new1', 'right', NOW + 1000);
    expect(again).toMatchObject({ ok: true });
    expect(riseOf(again)).toBeUndefined();
  });

  // R1 C1: "an Edit word that changed the front shows the new front"
  it('a card whose front was edited before the save returns the new front', async () => {
    const db = await getDb();
    await db.put('cards', { ...DECK[0], front: 'el puente' });
    expect(riseOf(await recordAnswer(TODAY, 'new1', 'right', NOW))).toEqual({
      ...{ word: 'el puente', from: 1, to: 3 },
    });
  });

  it('a failed save returns no rise', async () => {
    const result = await recordAnswer('2026-01-01', 'new1', 'right', NOW); // no such day record
    expect(result).toMatchObject({ ok: false });
    expect(riseOf(result)).toBeUndefined();
  });
});

describe('submitAnswer passes the rise up (plan Step 1)', () => {
  const session = (keys: string[]): Session => ({
    pending: keys.map((key) => ({ card: DECK.find((c) => c.key === key)!, reask: false })),
    missed: 0,
  });

  it('returns the rise of a counted answer', async () => {
    const result = await submitAnswer(session(['new1']), 'right', TODAY, NOW);
    expect(result.error).toBeUndefined();
    expect(riseOf(result)).toEqual({ word: 'front of new1', from: 1, to: 3 });
  });

  it('returns no rise for a wrong answer', async () => {
    expect(riseOf(await submitAnswer(session(['new1']), 'wrong', TODAY, NOW))).toBeUndefined();
  });

  // Re-asks don't save, so they can't rise.
  it('returns no rise for a re-ask', async () => {
    const reask: Session = { pending: [{ card: DECK[0], reask: true }], missed: 1 };
    expect(riseOf(await submitAnswer(reask, 'right', TODAY, NOW))).toBeUndefined();
  });

  // Practice's save is a no-op returning { ok: true, day } with no rise.
  it('returns no rise from a save that reports none (practice)', async () => {
    const noop = async () => ({ ok: true as const, day: RECORD });
    expect(
      riseOf(await submitAnswer(session(['new1']), 'right', TODAY, NOW, noop)),
    ).toBeUndefined();
  });

  it('a failed save returns the error and no rise', async () => {
    const fail = async () => ({ ok: false as const, message: 'Could not save the answer' });
    const result = await submitAnswer(session(['new1']), 'right', TODAY, NOW, fail);
    expect(result.error).toBe('Could not save the answer');
    expect(riseOf(result)).toBeUndefined();
  });
});

describe('stopReached(from, to): the highest stop with from < stop ≤ to (R1 C5, N1)', () => {
  it.each([
    [19, 20, 'Drop', 1, 20],
    [0, 20, 'Drop', 1, 20],
    [0, 70, 'Puddle', 2, 60],
    [50, 130, 'Stream', 3, 120],
    [150, 230, 'Brook', 4, 200],
    [1040, 1050, 'Ocean', 10, 1050],
    [1199, 1200, 'Ocean 2', 11, 1200],
    [1000, 1400, 'Ocean 3', 12, 1350],
  ])('%i → %i reaches %s (stop %i, %i steps)', (from, to, name, number, steps) => {
    expect(stopReached(from, to)).toMatchObject({ name, number, steps });
  });

  it.each([
    ['equal counts', 20, 20],
    ['no stop in between', 20, 59],
    ['starting on a stop', 60, 119],
    ['nothing reached yet', 0, 19],
    ['going down', 70, 0],
    ['past Ocean between stops', 1200, 1349],
  ])('%s: undefined', (_, from, to) => {
    expect(stopReached(from, to)).toBeUndefined();
  });
});

describe('stepCount is exported from journey.ts (R1 N2)', () => {
  it.each([
    [0, '0 steps'],
    [1, '1 step'],
    [6, '6 steps'],
    [1200, '1200 steps'],
  ])('%i → "%s"', (n, text) => {
    expect(stepCount(n)).toBe(text);
  });
});
