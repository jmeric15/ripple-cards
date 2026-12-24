import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { recordAnswer } from '../today/todayActions';
import { localDayKey } from './day';
import { countsRight, isOutcome, nextSchedule, OUTCOMES } from './scheduler';
import { bestAfter, bestLevel, LEVEL_NAMES } from './stage';

// Acceptance, M13 13.2 plan step 2 "`known` grades Easy, tested": "a new card answered `known` is
// next due 8 days on (design "~8 days"), later than `right` (3), best 1 → 4 (Recall);
// `countsRight('known')`; `isOutcome('known')`; `recordAnswer(…, 'known')` stores a log entry that
// `parseBackup` accepts in a v7 file (the path 15.1 writes through)". Design (ripple-m13-16-design.md
// Test it first): "typed right first try: **Easy** (next in ~8 days)". plan.md Shapes "`Outcome`
// gains `'known'` → `Rating.Easy`". Code review round 1 renamed the outcome `alreadyKnown` (the
// README says "counts as known" for Good), so the tests below use that name.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 3);
const TODAY = localDayKey(NOW);

describe('alreadyKnown grades Easy (plan step 2)', () => {
  // design "next in ~8 days"; plan.md Step 2 "next due 8 days on"
  it('a new card answered alreadyKnown is due 8 days later', () => {
    const next = nextSchedule(undefined, 'alreadyKnown', NOW);
    expect(next.due - NOW).toBe(8 * DAY);
    expect(next.lastReview).toBe(NOW);
  });

  // plan.md Step 2 "later than `right` (3)"
  it('is due later than a right answer, which is due in 3 days', () => {
    const right = nextSchedule(undefined, 'right', NOW);
    expect(right.due - NOW).toBe(3 * DAY);
    expect(nextSchedule(undefined, 'alreadyKnown', NOW).due).toBeGreaterThan(right.due);
  });

  // plan.md Step 2 "best 1 → 4 (Recall)"
  it('lifts a new word’s best level from 1 (Meet) to 4 (Recall)', () => {
    expect(bestLevel({})).toBe(1);
    expect(bestAfter({}, 'alreadyKnown', NOW)).toBe(4);
    expect(LEVEL_NAMES[4 - 1]).toBe('Recall');
  });

  // plan.md Step 2 "`countsRight('alreadyKnown')`"; Facts "`countsRight` = not `wrong`: `alreadyKnown` counts
  // right with no change". Guard: passes on base (anything but wrong counts right).
  it('counts as right', () => {
    expect(countsRight('alreadyKnown')).toBe(true);
  });

  // plan.md Step 2 "`isOutcome('alreadyKnown')`; … the `OUTCOMES` list pin re-pinned"
  it('is an outcome, listed with the five before it', () => {
    expect(isOutcome('alreadyKnown')).toBe(true);
    expect([...OUTCOMES].sort()).toEqual([
      'alreadyKnown',
      'recognised',
      'right',
      'slow',
      'typo',
      'wrong',
    ]);
  });
});

describe('recordAnswer saves an alreadyKnown answer a backup keeps (plan step 2)', () => {
  const NEW_WORD: StoredCard = {
    ...{ key: 'front:привет', front: 'привет', back: 'hello', tags: [] },
    ...{ archived: false, createdAt: NOW - 10 * DAY },
  };
  const RECORD: DayRecord = { day: TODAY, reviews: [], newCards: [NEW_WORD.key], answered: {} };

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    const db = await getDb();
    await db.put('cards', NEW_WORD);
    await db.put('days', RECORD);
  });
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  // plan.md Step 2 "`recordAnswer(…, 'alreadyKnown')` stores a log entry"; the card's schedule and best
  // follow the Easy grade above
  it('stores the answer, an 8-day schedule and best 4', async () => {
    const result = await recordAnswer(TODAY, NEW_WORD.key, 'alreadyKnown', NOW);
    expect(result).toMatchObject({
      ok: true,
      day: { answered: { [NEW_WORD.key]: 'alreadyKnown' } },
    });
    const db = await openRippleDb();
    const [log, card] = await Promise.all([db.getAll('reviewLog'), db.get('cards', NEW_WORD.key)]);
    db.close();
    expect(log).toEqual([
      { cardKey: NEW_WORD.key, day: TODAY, at: NOW, outcome: 'alreadyKnown', due: NOW + 8 * DAY },
    ]);
    expect(card).toMatchObject({ best: 4, schedule: { due: NOW + 8 * DAY, lastReview: NOW } });
  });

  // plan.md Step 2 "a log entry that `parseBackup` accepts in a v7 file (the path 15.1 writes
  // through)"
  it('is kept by a version 7 backup that parses', async () => {
    await recordAnswer(TODAY, NEW_WORD.key, 'alreadyKnown', NOW);
    const backup = await readBackup(NOW);
    expect(backup.version).toBe(7);
    expect(backup.reviewLog).toMatchObject([{ cardKey: NEW_WORD.key, outcome: 'alreadyKnown' }]);
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });
});
