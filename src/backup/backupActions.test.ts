import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';
import { readBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { backupFile, backupFileName, type Backup } from './format';

// Sources: plan.md "Backup format" (lines 12–25) and step 2 (41–53). The fixture is hand-written
// test data: 3 cards in key order, as getAll returns them (one scheduled, one archived), 2 days (one `complete: true`), 3 log entries
// whose third has an earlier `at` than the second (plan.md:20–21, 50–51).
const NOW = Date.UTC(2026, 11, 13, 3); // the fixture's exportedAt
const V1 = fixture as unknown as Backup;
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const seed = async (cards: StoredCard[], days: DayRecord[], log: ReviewEntry[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
  for (const e of log) await db.add('reviewLog', e);
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('v1 format', () => {
  // plan.md:14–17 the frozen v1 header, checked against literals
  it('pins the frozen v1 header in the committed fixture', () => {
    // M3 PR 2: the app now writes v2; the fixture stays a v1 file that must still read.
    expect(Object.keys(fixture).sort()).toEqual(
      ['cards', 'days', 'exportedAt', 'format', 'reviewLog', 'version'].sort(),
    );
    expect(fixture).toMatchObject({ format: 'ripple-backup', version: 1, exportedAt: NOW });
  });

  // plan.md:21 "ripple-backup-YYYY-MM-DD.ripple.json (local day)": 00:00:30 on 13 Dec in Tokyo
  // is still 12 Dec in UTC
  it('names the file by the local day, just after local midnight', () => {
    expect(backupFileName(Date.UTC(2026, 11, 12, 15, 0, 30))).toBe(
      'ripple-backup-2026-12-13.ripple.json',
    );
  });

  // plan.md:42 backupFile(backup, now): File; plan.md:22 "Pretty-printing off";
  // plan.md:136 "an application/json File"
  it('builds an unindented JSON file named for the day', async () => {
    const file = backupFile(V1, NOW);
    expect(file.name).toBe('ripple-backup-2026-12-13.ripple.json');
    expect(file.type).toBe('application/json');
    const text = await file.text();
    expect(text).not.toContain('\n');
    expect(JSON.parse(text)).toEqual({ ...fixture, pictures: [] }); // M18 18.2: a file always lists pictures
  });
});

describe('readBackup', () => {
  // plan.md:49–51 "a seeded db produces exactly the committed fixture", the log in insertion
  // order (not sorted by `at`) and without its auto keys
  it('reads a seeded db as exactly the committed fixture', async () => {
    await seed(V1.cards, V1.days, V1.reviewLog);
    const backup = await readBackup(NOW);
    expect(backup).toEqual({ ...fixture, version: 8, pictures: [] }); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2: written backups are v8
    expect(backup.reviewLog.map((e) => e.at)).toEqual([
      1796958300000, 1796958360000, 1796954760000,
    ]);
  });

  // plan.md:51 "empty db → empty arrays"
  it('reads an empty db as the header and empty arrays', async () => {
    expect(await readBackup(NOW)).toEqual({
      ...{ format: 'ripple-backup', version: 8, exportedAt: NOW }, // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2: v8
      ...{ cards: [], days: [], reviewLog: [], pictures: [] },
    });
  });
});
