import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord } from '../storage/db';
import { loadStats } from './statsActions';

// Sources: plan.md step 2 (lines 41–47): loadStats(now) reads only the days from
// heatmapStart(today) to today and never throws. Tokyo: NOW is 12:00 on Tue 2026-03-10, so
// heatmapStart is Mon 2025-12-22 (plan.md:21, the Monday 11 weeks before this week's Monday).
const NOW = Date.UTC(2026, 2, 10, 3);
const rec = (day: string): DayRecord => ({ day, reviews: [], newCards: [], answered: {} });
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loadStats', () => {
  // plan.md:46–47 "returns only in-window days (a record the day before heatmapStart and one
  // after today are excluded)"
  it("returns today's key and only the day records from heatmapStart to today", async () => {
    const db = await getDb();
    for (const day of ['2025-12-21', '2025-12-22', '2026-03-10', '2026-03-11']) {
      await db.put('days', rec(day));
    }
    expect(await loadStats(NOW)).toEqual({
      status: 'ready',
      todayKey: '2026-03-10',
      days: [rec('2025-12-22'), rec('2026-03-10')],
      log: [],
    });
  });

  // plan.md:45 "Never throws (describeError, like loadToday)"; plan.md:47 "error state when the
  // read fails". The message carries the cause, as describeError does.
  it.each([
    ['the database cannot be opened', () => vi.spyOn(indexedDB, 'open')],
    ['the read fails', async () => vi.spyOn(await getDb(), 'getAll')],
  ])('returns the error state when %s', async (_, spy) => {
    (await spy()).mockImplementation(() => {
      throw new Error('disk gone');
    });
    const state = await loadStats(NOW);
    expect(state).toMatchObject({ status: 'error', message: expect.stringContaining('disk gone') });
  });
});
