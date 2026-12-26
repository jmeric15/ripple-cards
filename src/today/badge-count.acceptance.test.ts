import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { keys, props, shown } from './fixtures';
import { cardsLeft, type TodayRound } from './rounds';
import { loadToday, readTodayCount, recordAnswer, refreshBadge, undoAnswer } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 17.1 plan v3 Step 1 (cardsLeft) and Step 3 (readTodayCount, refreshBadge, the
// saveAnswer / undoAnswer hooks); lands with Steps 1 and 3 (Step 4's `appBadge` read from storage).
// request.md:69-72 (gate answer 2a) the number is "cards left today, as Today shows"; :73-75 (answer
// 3) "off until switched on". Rules: plan.md:42-44, :59-66, Tests :115, :122-125; p2-1 (:155-156) the
// refresh reads the save's own day, no clock. Seams: navigator's badge API and localStorage stubbed,
// IndexedDB from fake-indexeddb; nothing of ours is mocked.
const DAY = '2026-03-10';
const AT = Date.UTC(2026, 2, 10, 12); // an answer's time on DAY
const CLOCK = Date.UTC(2026, 5, 1, 12); // the clock reads another day: DAY is only ever passed in
const unseen = (key: string, deck?: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck && { deck }),
});
const reviewed = (key: string, deck?: string): StoredCard => ({
  ...unseen(key, deck),
  schedule: {
    due: AT,
    lastReview: AT - 3 * 86_400_000,
    stability: 3,
    difficulty: 5,
    reps: 2,
    lapses: 0,
  },
});
const dayOf = (reviews: string[], answered: string[], newCards: string[] = []): DayRecord => ({
  ...{ day: DAY, reviews, newCards, stepsAtStart: 0 },
  games: Object.fromEntries(reviews.map((k) => [k, 'choice' as const])),
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const K12 = keys(12, 'id:c');
const TWELVE = K12.map((key) => reviewed(key));
/** 12 reviews today with c0…c2 answered: 9 cards left. */
const NINE_LEFT = dayOf(K12, K12.slice(0, 3));

let settings: Record<string, unknown> = {};
let calls: string[] = []; // every badge call in order: "set 9", "clear"
const seed = async (cards: StoredCard[], day?: DayRecord) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  if (day) await db.put('days', day);
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: CLOCK, toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  settings = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? JSON.stringify(settings) : null),
    setItem: () => {},
  });
  calls = [];
  vi.stubGlobal('navigator', {
    setAppBadge: vi.fn(async (n: number) => void calls.push(`set ${n}`)),
    clearAppBadge: vi.fn(async () => void calls.push('clear')),
  });
});
afterEach(async () => {
  await wait(20); // a refresh a save started finishes before the database closes
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('cardsLeft (plan Step 1)', () => {
  const round = (total: number, done: number) => ({ total, done }) as TodayRound;

  // plan.md:42 "Σ(total − done)"; Tests :115 "no rounds → 0; partial; all done → 0"
  it.each<[string, number, TodayRound[]]>([
    ['no rounds', 0, []],
    ['5 (2 done), 3 (none done) and 4 (all done)', 6, [round(5, 2), round(3, 0), round(4, 4)]],
    ['every round done', 0, [round(4, 4), round(2, 2)]],
  ])('%s → %i', (_, expected, rounds) => {
    expect(cardsLeft(rounds)).toBe(expected);
  });
});

describe('readTodayCount (plan Step 3)', () => {
  // plan.md:60-61 "0 with no record"; Tests :122-123 "a day of 12 with 3 answered → 9; a paused
  // deck's cards not counted" (c8…c11 in the paused deck Russian → 5)
  it('is 0 with no record, 9 for 12 with 3 answered, 5 with 4 of them paused', async () => {
    await seed(TWELVE);
    expect(await readTodayCount(DAY)).toBe(0);
    await seed(TWELVE, NINE_LEFT);
    expect(await readTodayCount(DAY)).toBe(9);
    settings = { pausedDecks: ['Russian'] };
    await seed(K12.slice(8).map((key) => reviewed(key, 'Russian')));
    expect(await readTodayCount(DAY)).toBe(5);
  });

  // request.md:69-72 "as Today shows"; Tests :123 "equals the Today line's count". Reviews c0…c9 (c6…c9
  // paused, c5 archived), new words n0 n1, c0…c2 answered: 2 + 2 left, "4 cards left".
  it('equals the Today line\'s "4 cards left" for the same stored state', async () => {
    const reviews = keys(10, 'id:c');
    const cards = reviews.map((key, i) => reviewed(key, i >= 6 ? 'Russian' : undefined));
    cards[5] = { ...cards[5], archived: true };
    settings = { pausedDecks: ['Russian'], welcomed: true };
    await seed(
      [...cards, unseen('id:n0'), unseen('id:n1')],
      dayOf(reviews, reviews.slice(0, 3), ['id:n0', 'id:n1']),
    );
    const line = shown(renderToString(h(TodayView, props(await loadToday(AT))))).match(
      /\d+ cards? left/,
    );
    expect(line?.[0]).toBe('4 cards left');
    expect(await readTodayCount(DAY)).toBe(4);
  });
});

describe('refreshBadge (plan Step 3)', () => {
  // request.md:73-75 "off until switched on"; plan.md:62; Tests :124 "setting off → no badge call;
  // on → setAppBadge(count)"; a finished day shows no number (Step 8 :97, showCount(0) clears)
  it.each<[string, string[], Record<string, unknown>, DayRecord]>([
    ['unset (the default)', [], {}, NINE_LEFT],
    ['off', [], { appBadge: false }, NINE_LEFT],
    ['on, 9 cards left', ['set 9'], { appBadge: true }, NINE_LEFT],
    ['on, every card answered', ['clear'], { appBadge: true }, dayOf(K12, K12)],
  ])('with the setting %s → badge calls %j', async (_, expected, stored, day) => {
    settings = stored;
    await seed(TWELVE, day);
    await refreshBadge(DAY);
    expect(calls).toEqual(expected);
  });

  // 17.1 code review r1: on then off quickly (permission already granted): the off's clear stays
  // the last call, so no number is left on the icon while the switch reads off.
  it('a switch turned off during the read leaves no number', async () => {
    settings = { appBadge: true };
    await seed(TWELVE, NINE_LEFT);
    const refreshing = refreshBadge(DAY);
    settings = { appBadge: false };
    await refreshing;
    expect(calls).toEqual([]);
  });

  // plan.md:62-63 "never throws (a refused read leaves the badge as it is)"; Tests :124
  it('resolves without a badge call when IndexedDB refuses to open', async () => {
    settings = { appBadge: true };
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('Insecure', 'SecurityError');
      },
    });
    try {
      await expect(refreshBadge(DAY)).resolves.toBeUndefined();
      expect(calls).toEqual([]);
    } finally {
      vi.stubGlobal('indexedDB', new IDBFactory());
    }
  });
});

describe('answers and undo refresh the badge (plan Step 3)', () => {
  // plan.md:64-65 "saveAnswer … refreshBadge(dayKey) with its own dayKey argument, and undoAnswer
  // with token.dayKey, after an ok write"; Tests :125. The clock reads another day (p2-1).
  it("an answer shows one fewer (9 → 8) and its undo one more (→ 9), from the answer's own day", async () => {
    settings = { appBadge: true };
    await seed(TWELVE, NINE_LEFT);
    const result = await recordAnswer(DAY, 'id:c3', 'right', AT);
    if (!result.ok || !result.undo) throw new Error(`no undo token: ${JSON.stringify(result)}`);
    await vi.waitFor(() => expect(calls).toEqual(['set 8']));
    expect(await undoAnswer(result.undo)).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(calls).toEqual(['set 8', 'set 9']));
  });

  // Tests :125 "refused → none": a card outside the day's lists is refused
  it('a refused answer makes no badge call', async () => {
    settings = { appBadge: true };
    await seed([...TWELVE, reviewed('id:outside')], NINE_LEFT);
    expect((await recordAnswer(DAY, 'id:outside', 'right', AT)).ok).toBe(false);
    await wait(50);
    expect(calls).toEqual([]);
  });

  // request.md:73-75 "off until switched on": answering never touches the icon while it's off
  it('an answer and its undo make no badge call with the setting off', async () => {
    await seed(TWELVE, NINE_LEFT);
    const result = await recordAnswer(DAY, 'id:c3', 'right', AT);
    if (!result.ok || !result.undo) throw new Error(`no undo token: ${JSON.stringify(result)}`);
    expect(await undoAnswer(result.undo)).toMatchObject({ ok: true });
    await wait(50);
    expect(calls).toEqual([]);
  });
});
