import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { mixUps } from './mixUps';
import { readMixUps } from './todayActions';

const TODAY = '2026-03-10';
const FIRST = '2026-02-09'; // the window's first day, 29 days back
const word = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], deck: 'Spanish', archived: false, createdAt: 1 },
});
const GATO = word('id:gato', 'gato', 'cat');
const LOBO = word('id:lobo', 'lobo', 'wolf');
const PERRO = word('id:perro', 'perro', 'dog');

describe('mixUps: a front holding " / " inside a back-to-front group', () => {
  it('names that word and the group\'s others: "can / chucho / perro" → alt and perro', () => {
    const alt = word('id:alt', 'can / chucho', 'dog');
    const twice = [1, 2].map((n): ReviewEntry => ({
      ...{ cardKey: 'rev:id:gato', day: TODAY, at: n, outcome: 'wrong' },
      picked: { side: 'front', text: 'can / chucho / perro' },
    }));
    expect(mixUps(twice, [alt, GATO, PERRO], TODAY)).toEqual([
      { words: [alt, GATO], picks: 2 },
      { words: [GATO, PERRO], picks: 2 },
    ]);
  });
});

describe('readMixUps from storage', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const startOf = (day: string) => Date.parse(`${day}T00:00:00+09:00`);
  const entry = (day: string, at: number, picked?: string): ReviewEntry => ({
    ...{ cardKey: 'id:perro', day, at, outcome: picked ? 'wrong' : 'right' },
    ...(picked && { picked: { side: 'back' as const, text: picked } }),
  });

  it("counts an answer timed before its day's start (answered in another time zone)", async () => {
    // Saved to FIRST but timed 2 h before FIRST starts here, as from a phone 2 h behind; the
    // newest-first step of 200 lands on the second early entry, so a start found by `at` alone
    // would skip the first.
    const log = [
      entry(FIRST, startOf(FIRST) - 2 * 3_600_000, 'wolf'),
      entry(FIRST, startOf(FIRST) - 3_600_000),
      ...Array.from({ length: 199 }, (_, i) => entry(TODAY, startOf(TODAY) + i * 1_000)),
      entry(TODAY, startOf(TODAY) + 300_000, 'wolf'),
    ];
    const tx = (await getDb()).transaction('reviewLog', 'readwrite');
    for (const item of log) void tx.store.add(item);
    await tx.done;
    expect(await readMixUps(TODAY, [GATO, LOBO, PERRO])).toEqual([
      { words: [LOBO, PERRO], picks: 2 },
    ]);
  });

  it("rejects with IndexedDB's error when the log read fails, leaving nothing unhandled", async () => {
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args)); // idb wraps what this returns
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        store.openCursor = () => {
          tx.abort();
          throw new DOMException('forced', 'UnknownError');
        };
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    await expect(readMixUps(TODAY, [GATO, PERRO])).rejects.toThrow('forced');
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
  });
});
