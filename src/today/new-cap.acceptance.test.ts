import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { todayRounds, withNewCap } from './rounds';
import { addNewToday, loadToday } from './todayActions';

// Acceptance, plan.md step 2 (withNewCap, addNewToday) and plan.md:6 "## Rule".
// request.md:30 "raising 'New cards per day' in Settings adds the extra new words to today
// straight away (lowering it never removes any)". request.md:26 the ring, the streak and Day
// complete keep working. Expected values are literals worked out by hand from the deck below.
// Tokyo (UTC+9, no DST): NOW is 12:00 on 2026-03-10 local.
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, createdAt = 1, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...extra,
});
const scheduled = (key: string): StoredCard =>
  card(key, 1, {
    schedule: { due: NOW - 1000, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  });
// Import order (createdAt, then key): c (3), a (4), b (4), d (5), e (6), f (7). x is archived,
// so never new; r is a review.
const DECK: StoredCard[] = [
  ...[scheduled('r'), card('x', 1, { archived: true })],
  ...[card('d', 5), card('b', 4), card('f', 7), card('a', 4), card('e', 6), card('c', 3)],
];
const right = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, 'right' as const]));
// An unfinished day: review r answered, new words c and a not yet.
const OPEN: DayRecord = {
  ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a'], typing: [] },
  answered: right(['r']),
};
// A finished day: every queue card answered and stored complete.
const DONE: DayRecord = { ...OPEN, answered: right(['r', 'c', 'a']), complete: true };

describe('withNewCap (plan step 2, plan.md:6 Rule)', () => {
  // request.md:30 "adds the extra new words to today straight away"; plan.md:6 next new cards in
  // import order that today hasn't taken, appended to newCards on an unfinished day.
  it('a raise from 2 to 4 on an unfinished day appends the next 2 new words in import order', () => {
    expect(withNewCap(OPEN, DECK, 4)).toEqual({
      ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a', 'b', 'd'], typing: [] },
      answered: { r: 'right' },
    });
  });

  // request.md:30 "(lowering it never removes any)"; plan.md step 2 returns the same object.
  it.each([1, 0])('lowering the cap to %i removes nothing (same record)', (newPerDay) => {
    expect(withNewCap(OPEN, DECK, newPerDay)).toBe(OPEN);
  });

  // plan.md:6 "a raise still under what today already has → nothing"
  it('a cap equal to what today already has changes nothing', () => {
    expect(withNewCap(OPEN, DECK, 2)).toBe(OPEN);
  });

  // plan.md:6 want is capped by the new words left (archived x is never taken).
  it('a raise to 50 takes every new word left, and no more', () => {
    expect(withNewCap(OPEN, DECK, 50).newCards).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
  });

  // plan.md:6 no new words left → nothing.
  it('with no new word left, a raise changes nothing', () => {
    const all: DayRecord = { ...OPEN, newCards: ['c', 'a', 'b', 'd', 'e', 'f'] };
    expect(withNewCap(all, DECK, 10)).toBe(all);
  });

  // request.md:26 the ring, the streak and Day complete keep working; plan.md:6 a complete day
  // gets the words as one more extra round, and stays complete.
  it('a raise from 2 to 5 on a complete day adds one extra round of 3, and the day stays complete', () => {
    expect(withNewCap(DONE, DECK, 5)).toEqual({
      ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a'], typing: [] },
      ...{ answered: { r: 'right', c: 'right', a: 'right' }, complete: true },
      extraRounds: [['b', 'd', 'e']],
    });
  });

  // plan.md:6 "Complete day" is dayComplete: every queue card answered counts, flag or not.
  it('a day with every card answered but no stored flag also gets an extra round', () => {
    const answeredAll: DayRecord = { ...OPEN, answered: right(['r', 'c', 'a']) };
    const next = withNewCap(answeredAll, DECK, 3);
    expect(next.newCards).toEqual(['c', 'a']);
    expect(next.extraRounds).toEqual([['b']]);
  });

  // plan.md:6 want = newPerDay − (newCards + Keep going extra keys): extras count toward the cap.
  const kept: DayRecord = {
    ...DONE,
    extraRounds: [['b', 'd']],
    answered: right(['r', 'c', 'a', 'b', 'd']),
  };
  it('with Keep going words b and d already added, a cap of 4 changes nothing', () => {
    expect(withNewCap(kept, DECK, 4)).toBe(kept);
  });
  it('with Keep going words b and d already added, a cap of 5 adds only e', () => {
    expect(withNewCap(kept, DECK, 5).extraRounds).toEqual([['b', 'd'], ['e']]);
  });

  // plan.md:16 "Decided": a raise while a Keep going round is still open pushes another list.
  it('a raise on a complete day with a Keep going round still open adds a second extra round', () => {
    const open: DayRecord = { ...DONE, extraRounds: [['b']] };
    expect(withNewCap(open, DECK, 5).extraRounds).toEqual([['b'], ['d', 'e']]);
  });

  // plan.md:6 throttled when backlogged(stored reviews, newPerDay): reviews > 10 × newPerDay.
  // 21 reviews: a cap of 2 (limit 20) is throttled, a cap of 3 (limit 30) is not.
  const R = Array.from({ length: 21 }, (_, i) => `r${String(i).padStart(2, '0')}`);
  const heavyDeck = [...R.map(scheduled), ...DECK.filter((c) => !c.schedule)];
  const heavy: DayRecord = { day: TODAY, reviews: R, newCards: [], typing: [], answered: {} };
  it('a throttled day (21 reviews, cap 2) gets no new words', () => {
    expect(withNewCap(heavy, heavyDeck, 2)).toBe(heavy);
  });
  it('the same day at cap 3 is no longer throttled and gets 3 new words', () => {
    expect(withNewCap(heavy, heavyDeck, 3).newCards).toEqual(['c', 'a', 'b']);
  });
});

// fake-indexeddb harness, as in keep-going-actions.acceptance.test.ts.
const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const storedDays = async () => {
  const db = await openRippleDb();
  const days = (await db.getAll('days')) as DayRecord[];
  db.close();
  return days;
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const readyDay = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return state.day;
};
const fresh = () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
};

describe('addNewToday (plan step 2), fake-indexeddb', () => {
  fresh();

  // request.md:30 a raise adds the extra new words to today straight away.
  it('a raise from 2 to 4 stores the next 2 new words on today', async () => {
    await seed(DECK, [OPEN]);
    expect(await addNewToday(4, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([
      {
        ...{ day: TODAY, reviews: ['r'], newCards: ['c', 'a', 'b', 'd'], typing: [] },
        answered: { r: 'right' },
      },
    ]);
  });

  // plan.md step 2: a repeat of the same raise adds nothing more.
  it('is idempotent: the same raise twice stores the same record', async () => {
    await seed(DECK, [OPEN]);
    await addNewToday(4, NOW);
    expect(await addNewToday(4, NOW)).toEqual({ ok: true });
    expect((await storedDays())[0].newCards).toEqual(['c', 'a', 'b', 'd']);
  });

  // request.md:30 "(lowering it never removes any)"
  it('lowering to 1 leaves today as stored', async () => {
    await seed(DECK, [OPEN]);
    expect(await addNewToday(1, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([OPEN]);
  });

  // request.md:26 Day complete stays; plan.md:6 the words come as an extra round.
  it('a raise on a complete day stores an extra round and keeps the day complete', async () => {
    await seed(DECK, [DONE]);
    expect(await addNewToday(3, NOW)).toEqual({ ok: true });
    const [day] = await storedDays();
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([['c', 'a'], [['b']], true]);
  });

  // plan.md:6 no record for today yet → nothing (the first load builds with the new cap).
  it('with no record for today, writes nothing', async () => {
    await seed(DECK);
    expect(await addNewToday(4, NOW)).toEqual({ ok: true });
    expect(await storedDays()).toEqual([]);
  });

  // plan.md steps 1–2: assertNewPerDay's 0–50 whole-number check becomes ok:false naming the value.
  it.each([51, -1, 2.5, Number.NaN])('refuses %s without writing', async (bad) => {
    await seed(DECK, [OPEN]);
    const result = await addNewToday(bad, NOW);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.message).toContain(String(bad));
    expect(result.ok === false && result.message).toMatch(/^Couldn't add new words to today: /);
    expect(await storedDays()).toEqual([OPEN]);
  });
});

describe('end to end: loadToday, raise, loadToday (request.md:30)', () => {
  fresh();

  // request.md:30 "Today it waits until tomorrow" is the bug: today's load must see the words.
  it('today built at cap 2, raised to 4, loads with 4 new words', async () => {
    await seed(DECK);
    expect(readyDay(await loadToday(NOW, 2)).newCards).toEqual(['c', 'a']);
    expect(await addNewToday(4, NOW)).toEqual({ ok: true });
    expect(readyDay(await loadToday(NOW, 4)).newCards).toEqual(['c', 'a', 'b', 'd']);
  });

  // plan.md step 3: Settings fires addNew without waiting and Back goes straight to Today; the
  // load started after it must still see the new words.
  it('a load started right after an unawaited raise sees the new words', async () => {
    await seed(DECK);
    readyDay(await loadToday(NOW, 2));
    const adding = addNewToday(4, NOW);
    const loaded = loadToday(NOW, 4);
    expect(readyDay(await loaded).newCards).toEqual(['c', 'a', 'b', 'd']);
    expect(await adding).toEqual({ ok: true });
  });

  // request.md:26 Day complete and the streak keep working after a raise on a finished day.
  it('a finished day raised from 2 to 3 loads still complete, with b in an extra round', async () => {
    await seed(DECK, [DONE]);
    expect(await addNewToday(3, NOW)).toEqual({ ok: true });
    const state = await loadToday(NOW, 3);
    const day = readyDay(state);
    expect([day.complete, day.newCards, day.extraRounds]).toEqual([true, ['c', 'a'], [['b']]]);
    expect(state.status === 'ready' && state.streak).toBe(1);
  });

  // Review fix (round 1): a day built with nothing to do (cap 0) is stored complete; a raise must
  // give it rows Today shows, not an extra round hidden behind "Nothing due today".
  it('an empty day raised from 0 to 2 loads with c and a as its new words, no longer ticked', async () => {
    const newOnly = DECK.filter((c) => c.key !== 'r');
    await seed(newOnly);
    expect(readyDay(await loadToday(NOW, 0))).toMatchObject({ newCards: [], complete: true });
    expect(await addNewToday(2, NOW)).toEqual({ ok: true });
    const day = readyDay(await loadToday(NOW, 2));
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([
      ['c', 'a'],
      undefined,
      undefined,
    ]);
    expect(todayRounds(day, newOnly, 8).map((round) => round.cards.length)).toEqual([2]);
  });

  // Review fix (round 2): a day the user finished keeps its tick when a raise gives it rows
  // because its cards were archived since.
  it('a finished day whose cards were archived since takes the words and stays complete', async () => {
    const archived = DECK.map((c) =>
      ['r', 'c', 'a'].includes(c.key) ? { ...c, archived: true } : c,
    );
    await seed(archived, [DONE]);
    expect(await addNewToday(3, NOW)).toEqual({ ok: true });
    const state = await loadToday(NOW, 3);
    const day = readyDay(state);
    expect([day.newCards, day.extraRounds, day.complete]).toEqual([
      ['c', 'a', 'b'],
      undefined,
      true,
    ]);
    expect(state.status === 'ready' && state.streak).toBe(1);
  });
});
