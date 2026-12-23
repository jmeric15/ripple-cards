import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import type { Outcome, Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { recordAnswer, undoAnswer, type UndoToken } from './todayActions';

// Acceptance, plan step 2 ("undoAnswer(token)").
// request.md:45 "Reverts the schedule, the log entry and the day's answer in one transaction."
// So an undone answer leaves cards, days and log as they were before it; anything else (an Edit
// word since) is not one of the three and stays. A token that no longer matches what is stored
// (undone already, card or day or log entry gone, answered again) has nothing to revert: refused,
// writing nothing (plan step 2). "in one transaction": a failed write leaves every store as it was.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 3);
const TODAY = localDayKey(NOW);
const GAP2: Schedule = {
  ...{ due: NOW, lastReview: NOW - 2 * DAY, stability: 2, difficulty: 5, reps: 3, lapses: 0 },
};
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const NEW = card('new1');
const REVIEW = card('two', { schedule: GAP2, best: 2 });
const RECORD: DayRecord = { day: TODAY, reviews: ['two'], newCards: ['new1'], answered: {} };

const seed = async (day: DayRecord = RECORD) => {
  const db = await getDb();
  for (const c of [NEW, REVIEW]) await db.put('cards', c);
  await db.put('days', day);
};
// Read through a second connection, so a mocked transaction on the shared one can't interfere.
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all(
    (['cards', 'days', 'reviewLog'] as const).map((store) => db.getAll(store)),
  );
  db.close();
  return { cards: cards as StoredCard[], days: days as DayRecord[], log };
};
const answer = async (key: string, outcome: Outcome = 'right', at = NOW): Promise<UndoToken> => {
  const result = await recordAnswer(TODAY, key, outcome, at);
  if (!result.ok || !result.undo) throw new Error(`no undo token: ${JSON.stringify(result)}`);
  return result.undo;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('undoAnswer reverts the answer (plan step 2)', () => {
  // request.md:45 "Reverts the schedule, the log entry and the day's answer"
  it('a review card: cards, days and log are as before the answer', async () => {
    await seed();
    const before = await stored();
    const token = await answer('two', 'wrong');
    expect(await undoAnswer(token)).toStrictEqual({ ok: true, day: RECORD });
    expect(await stored()).toStrictEqual(before);
  });

  // request.md:45 reverted to "as for a new card": schedule and best absent, not undefined (F3)
  it('a new card: schedule and best are absent again', async () => {
    await seed();
    const before = await stored();
    expect(await undoAnswer(await answer('new1'))).toMatchObject({ ok: true });
    expect(await stored()).toStrictEqual(before);
    const saved = (await stored()).cards.find((c) => c.key === 'new1')!;
    expect('schedule' in saved || 'best' in saved).toBe(false);
  });

  // request.md:45 names only schedule, log entry and the day's answer: an Edit word since stays
  it('keeps a front and back edited after the answer', async () => {
    await seed();
    const token = await answer('two');
    const db = await getDb();
    const answered = (await db.get('cards', 'two'))!;
    await db.put('cards', { ...answered, front: 'dos', back: 'two (number)' });
    expect(await undoAnswer(token)).toMatchObject({ ok: true });
    const saved = (await stored()).cards.find((c) => c.key === 'two');
    expect(saved).toStrictEqual({ ...REVIEW, front: 'dos', back: 'two (number)' });
  });

  // request.md:45 the day goes back to before the answer: ticked then, ticked now (F6 Keep going)
  it('a day ticked before the answer stays ticked', async () => {
    const ticked = { ...RECORD, complete: true as const };
    await seed(ticked);
    expect(await undoAnswer(await answer('new1'))).toMatchObject({ ok: true });
    expect((await stored()).days).toStrictEqual([ticked]);
  });

  // request.md:45 the day goes back to before the answer: another tab's tick after it goes (F1)
  it('a day ticked after the answer is unticked', async () => {
    await seed();
    const token = await answer('new1');
    const db = await getDb();
    await db.put('days', { ...(await db.get('days', TODAY))!, complete: true });
    expect(await undoAnswer(token)).toMatchObject({ ok: true });
    expect((await stored()).days).toStrictEqual([RECORD]);
  });
});

describe('undoAnswer refuses a stale token, writing nothing (plan step 2)', () => {
  const refuses = async (token: UndoToken) => {
    const before = await stored();
    expect(await undoAnswer(token)).toMatchObject({ ok: false, message: expect.any(String) });
    expect(await stored()).toStrictEqual(before);
  };

  it('undo twice with one token', async () => {
    await seed();
    const token = await answer('two');
    await undoAnswer(token);
    await refuses(token);
  });

  // F4: the re-answer at the same clock has the same lastReview; only the log entry differs
  it('an old token after answer, undo and the same answer again', async () => {
    await seed();
    const first = await answer('two');
    await undoAnswer(first);
    const second = await answer('two');
    await refuses(first);
    expect(await undoAnswer(second)).toMatchObject({ ok: true });
  });

  it('the card is gone (deleted or re-keyed since)', async () => {
    await seed();
    const token = await answer('two');
    await (await getDb()).delete('cards', 'two');
    await refuses(token);
  });

  it('the card was answered again since (its schedule changed)', async () => {
    await seed();
    const token = await answer('two');
    const db = await getDb();
    const answered = (await db.get('cards', 'two'))!;
    await db.put('cards', {
      ...answered,
      schedule: { ...answered.schedule!, lastReview: NOW + DAY },
    });
    await refuses(token);
  });

  // Code review round 1: with the clock set back a day, another tab's answer on the earlier day
  // keeps the same lastReview (nextSchedule answers at max(now, lastReview)); reps still grow.
  it('the card was answered since with the clock set back', async () => {
    const yesterday = localDayKey(NOW - DAY);
    await seed();
    await (await getDb()).put('days', { ...RECORD, day: yesterday });
    const token = await answer('two');
    expect(await recordAnswer(yesterday, 'two', 'right', NOW - DAY)).toMatchObject({ ok: true });
    await refuses(token);
  });

  it('the day record is gone', async () => {
    await seed();
    const token = await answer('two');
    await (await getDb()).delete('days', TODAY);
    await refuses(token);
  });

  it('the day has no answer for the card', async () => {
    await seed();
    const token = await answer('two');
    await (await getDb()).put('days', RECORD);
    await refuses(token);
  });

  it('the log entry is gone', async () => {
    await seed();
    const token = await answer('two');
    await (await getDb()).clear('reviewLog');
    await refuses(token);
  });
});

// request.md:45 "in one transaction": the day put, the last write issued, fails as a quota or
// clone failure would, so the card and log must be left as the answer saved them.
it('a failed write leaves card, log and day as they were', async () => {
  await seed();
  const token = await answer('two');
  const after = await stored();
  const db = await getDb();
  const open = db.transaction.bind(db);
  vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
    const tx = unwrap(open(...args));
    const objectStore = tx.objectStore.bind(tx);
    tx.objectStore = (name: string) => {
      const store = objectStore(name);
      if (name === 'days') {
        store.put = () => {
          throw new DOMException('forced', 'DataCloneError');
        };
      }
      return store;
    };
    return tx;
  }) as unknown as typeof db.transaction);
  const result = await undoAnswer(token);
  await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
  expect(result).toMatchObject({ ok: false });
  expect(await stored()).toStrictEqual(after);
});
