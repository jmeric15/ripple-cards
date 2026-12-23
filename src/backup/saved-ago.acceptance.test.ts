import { afterEach, expect, it, vi } from 'vitest';
import * as lastBackup from './lastBackup';

// Acceptance, plan.md Step 1 / Change 3 / P1-C7: `savedAgo(lastBackupAt, now)` counts local calendar
// days, not 24 h blocks; a future backup reads "saved today". request.md:119 '"saved N days ago" /
// "never saved"'. Instants are ISO literals with each zone's offset worked out by hand.
// Read through the namespace so this compiles before the export exists.
const { savedAgo } = lastBackup as unknown as {
  savedAgo: (lastBackupAt: number | undefined, now: number) => string;
};
const NY = 'America/New_York';

afterEach(() => vi.unstubAllEnvs());

it('no backup yet → "never saved"', () => {
  expect(typeof savedAgo).toBe('function');
  expect(savedAgo(undefined, Date.parse('2026-01-15T12:00-05:00'))).toBe('never saved');
});

it.each([
  [NY, '2026-01-15T00:01-05:00', '2026-01-15T23:59-05:00', 'saved today'],
  // two minutes, across local midnight
  [NY, '2026-01-15T23:59-05:00', '2026-01-16T00:01-05:00', 'saved yesterday'],
  ['Asia/Tokyo', '2026-01-15T23:59+09:00', '2026-01-16T00:01+09:00', 'saved yesterday'],
  // 35 h, but two calendar days
  [NY, '2026-01-13T22:00-05:00', '2026-01-15T09:00-05:00', 'saved 2 days ago'],
  [NY, '2025-12-16T12:00-05:00', '2026-01-15T12:00-05:00', 'saved 30 days ago'],
  // clock moved back: the backup is 3 days ahead
  [NY, '2026-01-18T12:00-05:00', '2026-01-15T12:00-05:00', 'saved today'],
  // spring forward: 47 h 40 min, two calendar days
  [NY, '2026-03-07T00:30-05:00', '2026-03-09T00:10-04:00', 'saved 2 days ago'],
  // fall back: 24 h 40 min, the same calendar day
  [NY, '2026-11-01T00:10-04:00', '2026-11-01T23:50-05:00', 'saved today'],
])('%s: saved %s, now %s → "%s"', (zone, saved, now, want) => {
  vi.stubEnv('TZ', zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
  expect(savedAgo(Date.parse(saved), Date.parse(now))).toBe(want);
});
