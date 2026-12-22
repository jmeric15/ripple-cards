import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { elements, shown } from './fixtures';
import { addExtraRound, type TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan.md step 2 (Keep going holds 10). request.md:90 "KEEP_GOING_SIZE 8 → 10":
// Keep going's Learn N new words and Practise N weak words rounds hold up to 10. Every fixture has
// more than 10 candidates, so the cap (literal 10) is what limits them.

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
const keepGoing = (state: TodayState) => shown(elements(html(state), 'keep-going')[0] ?? '');

describe("Keep going's offer holds up to 10 (plan step 2, Today)", () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  // request.md:90 "KEEP_GOING_SIZE 8 → 10": 13 new words left → Learn 10
  it('offers Learn 10 new words when 13 are left', () => {
    expect(keepGoing(ready(MANY_NEW))).toContain('Learn 10 new words');
  });

  // request.md:90: 14 reviewed words → Practise 10
  it('offers Practise 10 weak words when 14 have been reviewed', () => {
    expect(keepGoing(ready(MANY_WEAK))).toContain('Practise 10 weak words');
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
});

describe('addExtraRound stores up to 10 new words (plan step 2, data)', () => {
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

  // request.md:90 "KEEP_GOING_SIZE 8 → 10": 13 new words left → a list of the next 10 in import order
  it('appends the next 10 new words when 13 are left', async () => {
    const db = await getDb();
    for (const c of MANY_NEW) await db.put('cards', c);
    await db.put('days', DONE);
    const day = { ...DONE, extraRounds: [W.slice(0, 10)] };
    expect(await addExtraRound(TODAY_UTC, NOW)).toEqual({ ok: true, day });
    const check = await openRippleDb();
    expect(await check.getAll('days')).toEqual([day]);
    check.close();
  });
});
