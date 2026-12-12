import { afterEach, describe, expect, it, vi } from 'vitest';
import { localDayKey, nextLocalMidnight } from './day';

// Sources: project-plan "Decisions › Day boundary" (local midnight from the device time zone);
// plan.md Step 2 (rules and test list). Expected instants are UTC literals with the zone's
// offset worked out by hand, so they do not reuse the local Date constructor the code uses.
// vi.stubEnv sets process.env.TZ (the repo has no node types) and unstubAllEnvs restores it.
afterEach(() => {
  vi.unstubAllEnvs();
});

// plan Step 2: assert the pinned zone first, so a pool that ignores TZ fails loudly.
function pinZone(zone: string) {
  vi.stubEnv('TZ', zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
}

const HOUR = 3_600_000;

describe('nextLocalMidnight', () => {
  it.each([
    {
      // plan Step 2 test: "23:59 → midnight in 1 min" (New York, EST = UTC-5)
      name: '23:59 is one minute before midnight',
      zone: 'America/New_York',
      now: Date.UTC(2026, 0, 16, 4, 59), // 2026-01-15 23:59 EST
      midnight: Date.UTC(2026, 0, 16, 5), // 2026-01-16 00:00 EST
      untilMidnight: 60_000,
    },
    {
      // plan Step 2 test: "New York spring-forward day (2026-03-08) midnight-to-midnight is 23 h"
      name: 'New York spring-forward day is 23 h',
      zone: 'America/New_York',
      now: Date.UTC(2026, 2, 8, 5), // 2026-03-08 00:00 EST
      midnight: Date.UTC(2026, 2, 9, 4), // 2026-03-09 00:00 EDT
      untilMidnight: 23 * HOUR,
    },
    {
      // plan Step 2 test: "fall-back (2026-11-01) 25 h"
      name: 'New York fall-back day is 25 h',
      zone: 'America/New_York',
      now: Date.UTC(2026, 10, 1, 4), // 2026-11-01 00:00 EDT
      midnight: Date.UTC(2026, 10, 2, 5), // 2026-11-02 00:00 EST
      untilMidnight: 25 * HOUR,
    },
    {
      // plan Step 2 test: "Europe/London 2026-03-29"
      name: 'London spring-forward day is 23 h',
      zone: 'Europe/London',
      now: Date.UTC(2026, 2, 29, 0), // 2026-03-29 00:00 GMT
      midnight: Date.UTC(2026, 2, 29, 23), // 2026-03-30 00:00 BST
      untilMidnight: 23 * HOUR,
    },
    {
      // plan Step 2 test: "a time zone east of UTC (Pacific/Auckland)" (NZDT = UTC+13)
      name: 'Auckland, where the UTC date is a day behind',
      zone: 'Pacific/Auckland',
      now: Date.UTC(2026, 11, 11, 20), // 2026-12-12 09:00 NZDT
      midnight: Date.UTC(2026, 11, 12, 11), // 2026-12-13 00:00 NZDT
      untilMidnight: 15 * HOUR,
    },
  ])('$name', ({ zone, now, midnight, untilMidnight }) => {
    pinZone(zone);
    expect(nextLocalMidnight(now)).toBe(midnight);
    expect(midnight - now).toBe(untilMidnight);
  });

  // plan Step 2: "new Date(y, m, d + 1) of the local date": at midnight, the next one, not itself
  it('returns the following midnight when now is exactly midnight', () => {
    pinZone('America/New_York');
    expect(nextLocalMidnight(Date.UTC(2026, 0, 16, 5))).toBe(Date.UTC(2026, 0, 17, 5));
  });
});

describe('localDayKey', () => {
  it.each([
    {
      // plan Step 2 test: "day key at 23:59:59.999 vs 00:00 the next day"
      zone: 'America/New_York',
      now: Date.UTC(2026, 0, 16, 4, 59, 59, 999), // 2026-01-15 23:59:59.999 EST
      key: '2026-01-15',
    },
    { zone: 'America/New_York', now: Date.UTC(2026, 0, 16, 5), key: '2026-01-16' },
    // plan Step 2 test: Auckland, "where the UTC date differs from the local date"
    { zone: 'Pacific/Auckland', now: Date.UTC(2026, 11, 11, 20), key: '2026-12-12' },
    // zero-padded month and day (plan Step 2: 'YYYY-MM-DD')
    { zone: 'Europe/London', now: Date.UTC(2026, 2, 8, 12), key: '2026-03-08' },
  ])('$zone $now → $key', ({ zone, now, key }) => {
    pinZone(zone);
    expect(localDayKey(now)).toBe(key);
  });
});
