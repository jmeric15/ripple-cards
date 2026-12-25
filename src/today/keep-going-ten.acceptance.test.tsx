import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { elements, shown } from './fixtures';
import * as roundsModule from './rounds';
import { addExtraRound, type TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan.md step 2 (Keep going holds 10). request.md:90 "KEEP_GOING_SIZE 8 → 10":
// Keep going's Learn N new words and Practise N weak words rounds hold up to 10. Every fixture has
// more than 10 candidates, so the cap (literal 10) is what limits them.
// M16 16.2 (plan v3 Step 1; milestone plan :159-160 "Learn 5 more words (counts; new-word block
// 10 → 5), Practise weak words"; design :74-75 "Learn 5 more words"): Learn now holds up to 5 and
// Practise keeps 10. Tiles are found by their name (`.keep-going__tile-name`), not the button text.

const NOW = Date.UTC(2026, 11, 22, 3);
const OLD = Date.UTC(2025, 0, 1);
const TODAY_UTC = '2026-12-22';
const sched = (stability: number): Schedule => ({
  ...{ due: NOW + 9e8, lastReview: OLD, difficulty: 5, reps: 3 },
  ...{ stability, lapses: 0 },
});
const card = (key: string, createdAt = 1, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...(schedule ? { schedule } : {}),
});
const W = Array.from({ length: 13 }, (_, i) => `w${String(i).padStart(2, '0')}`);

// The day's queue (review r, new q), both answered: the day is complete.
const DONE: DayRecord = {
  ...{ day: TODAY_UTC, reviews: ['r'], newCards: ['q'] },
  answered: { r: 'right', q: 'right' },
};
const ready = (cards: StoredCard[]): TodayState => ({
  ...{ status: 'ready', day: DONE, cards, streak: 1 },
});
/** 13 new words left beyond the day's. */
const MANY_NEW = [card('r', 1, sched(5)), card('q'), ...W.map((k) => card(k, 6))];
/** 13 reviewed (weak-word candidates) plus r; q is new. */
const MANY_WEAK = [
  card('r', 1, sched(50)),
  card('q'),
  ...W.map((k, i) => card(k, 6, sched(i + 1))),
];

type Props = Parameters<typeof TodayView>[0];
const html = (state: TodayState) =>
  renderToString(
    <TodayView
      {...({
        ...{ state, onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
        ...{ backupDue: false, onBackup: () => {}, onSettings: () => {}, onLearnMore: () => {} },
      } as Props)}
    />,
  );
const keepGoing = (state: TodayState) => elements(html(state), 'keep-going')[0] ?? '';
// 16.2 plan "Size": a tile is found by `.keep-going__tile-name`, so copy changes don't ripple.
const tileNames = (state: TodayState) =>
  elements(keepGoing(state), 'keep-going__tile-name').map(shown);

describe("Keep going's offer holds up to 10 (plan step 2, Today)", () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  // 16.2 plan Step 1 / milestone plan :160 "new-word block 10 → 5" (was request.md:90 "Learn 10"):
  // 13 new words left → Learn 5 more words
  it('offers Learn 5 more words when 13 are left', () => {
    expect(tileNames(ready(MANY_NEW))).toContain('Learn 5 more words');
  });

  // request.md:90: 14 reviewed words → Practise 10 (16.2 plan Step 1: PRACTICE_SIZE stays 10)
  it('offers Practise 10 weak words when 14 have been reviewed', () => {
    // 16.2 plan "Size": read from the tile's name, not the card's whole text
    expect(tileNames(ready(MANY_WEAK))).toContain('Practise 10 weak words');
  });

  // request.md:90: the practice round itself holds the 10 weakest
  it('opens a practice round of the 10 weakest words', () => {
    const mode = { screen: 'practice' } as unknown as Parameters<typeof screenFor>[0];
    const open = screenFor(mode, ready(MANY_WEAK)) as {
      name: string;
      practice?: { cards: StoredCard[] };
    };
    expect(open.name).toBe('practice');
    expect(open.practice?.cards.map((c) => c.key)).toEqual(W.slice(0, 10));
  });

  // 16.2 plan Step 1 "KEEP_GOING_SIZE (10, rounds.ts:33) splits in two: LEARN_MORE_SIZE = 5 … and
  // PRACTICE_SIZE = 10": two facts, two names, and the shared one goes (one source of truth each).
  it('rounds.ts names the two sizes, Learn 5 and Practise 10, and drops KEEP_GOING_SIZE', () => {
    const sizes = roundsModule as unknown as Record<string, unknown>;
    expect([sizes.LEARN_MORE_SIZE, sizes.PRACTICE_SIZE]).toEqual([5, 10]);
    expect('KEEP_GOING_SIZE' in sizes).toBe(false);
  });
});

describe('addExtraRound stores up to 5 new words (16.2 plan Step 1, data)', () => {
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  // 16.2 plan Step 1 / milestone plan :160 "new-word block 10 → 5" (was request.md:90 "10"):
  // 13 new words left → a list of the next 5 in import order
  it('appends the next 5 new words when 13 are left', async () => {
    const db = await getDb();
    for (const c of MANY_NEW) await db.put('cards', c);
    await db.put('days', DONE);
    const day = { ...DONE, extraRounds: [W.slice(0, 5)] };
    expect(await addExtraRound(TODAY_UTC, NOW)).toEqual({ ok: true, day });
    const check = await openRippleDb();
    expect(await check.getAll('days')).toEqual([day]);
    check.close();
  });

  // 16.2 plan "Tests the acceptance agent should cover": "addExtraRound stores 5 keys (fewer when
  // fewer are left)"; README Step 3 "(up to 5, or as many as are left)". Exactly 5 left: all 5; 1
  // left: that one.
  it.each([
    [5, W.slice(0, 5)],
    [1, W.slice(0, 1)],
  ])('with only %i left, stores just those', async (left, stored) => {
    const db = await getDb();
    for (const c of [
      card('r', 1, sched(5)),
      card('q'),
      ...W.slice(0, left).map((k) => card(k, 6)),
    ]) {
      await db.put('cards', c);
    }
    await db.put('days', DONE);
    expect(await addExtraRound(TODAY_UTC, NOW)).toEqual({
      ok: true,
      day: { ...DONE, extraRounds: [stored] },
    });
  });
});
