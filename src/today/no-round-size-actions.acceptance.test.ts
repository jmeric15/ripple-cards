import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { addExtraRound } from './todayActions';

// Acceptance, plan step 1: "todayActions addExtraRound(dayKey, now): size argument and its 5–12
// RangeError go; it uses KEEP_GOING_SIZE" (= 8). request.md:25 "The 'Cards per round' setting
// goes."; plan Behaviour "Learn N new words ... up to KEEP_GOING_SIZE = 8 words" (10 since M6).
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const card = (key: string, createdAt = 1): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
});
const scheduled = (key: string): StoredCard => ({
  ...card(key),
  schedule: { due: NOW + 9e8, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});
const DONE: DayRecord = {
  ...{ day: TODAY, reviews: ['r'], newCards: ['q'] },
  answered: { r: 'right', q: 'right' },
};
const W = (n: number) => Array.from({ length: n }, (_, i) => `w${String(i).padStart(2, '0')}`);
const seed = async (newWords: string[]) => {
  const db = await getDb();
  for (const c of [scheduled('r'), scheduled('q'), ...newWords.map((k) => card(k, 2))]) {
    await db.put('cards', c);
  }
  await db.put('days', DONE);
};
// The plan's two-argument call; at base (dayKey, size, now) reads NOW as the size.
type Add = (dayKey: string, now: number) => ReturnType<typeof addExtraRound>;
const add = addExtraRound as unknown as Add;

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.stubGlobal('indexedDB', new IDBFactory());
  const raw = JSON.stringify({
    newPerDay: 10,
    accentsMustMatch: false,
    sound: false,
    roundSize: 12,
  });
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: () => {} });
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('addExtraRound(dayKey, now) (plan step 1)', () => {
  // M6 PR 6.1: Keep going holds up to 10. M16 16.2 plan Step 1 / milestone plan :160 "new-word
  // block 10 → 5": Learn's block is 5
  it('adds 5 of 13 new words, whatever roundSize is stored', async () => {
    await seed(W(13));
    expect(await add(TODAY, NOW)).toEqual({ ok: true, day: { ...DONE, extraRounds: [W(5)] } });
  });

  it('adds all 3 when only 3 new words are left', async () => {
    await seed(W(3));
    expect(await add(TODAY, NOW)).toEqual({ ok: true, day: { ...DONE, extraRounds: [W(3)] } });
  });
});
