import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renameDeckAction } from '../cards/cardActions';
import { readSettings } from '../settings/settings';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';

// Acceptance, plan.md step 4 (8.2b-1), F5: "renameDeckAction, after a rename, rewrites
// pausedDecks entries matching `from` to `to` (saveSettings), so the renamed deck stays paused."
const card = (front: string, deck: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1, deck },
});
const store = (settings: object) => {
  const map = new Map([['ripple.settings', JSON.stringify(settings)]]);
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', store({ newPerDay: 7, pausedDecks: ['Spanish', 'French'] }));
  const db = await getDb();
  for (const c of [card('uno', 'Spanish'), card('un', 'French')]) await db.put('cards', c);
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('rename keeps a pause (plan step 4)', () => {
  it('a renamed paused deck stays paused under its new name', async () => {
    expect((await renameDeckAction('Spanish', 'Castellano')).ok).toBe(true);
    // 15.5b: the stored old count 7 reads as the 15-minute goal (plan-gate answer 3: 5–10 → 15)
    const want = { dailyGoal: { minutes: 15 }, pausedDecks: ['Castellano', 'French'] };
    expect(readSettings()).toMatchObject(want);
  });

  it('a refused rename leaves the paused decks as they were', async () => {
    expect((await renameDeckAction('Spanish', 'french')).ok).toBe(false);
    expect(readSettings().pausedDecks).toEqual(['Spanish', 'French']);
  });
});
