import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays } from './day';

// Sources: plan.md step 1 (lines 31–34): addDays(key, n) is the YYYY-MM-DD key n days after key,
// negative n goes back, by UTC arithmetic on the key so it is time-zone and DST independent.
// Expected keys are calendar facts worked out by hand (2028 is a leap year, 2027 is not).
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('addDays', () => {
  it.each([
    // plan step 1 test: "−1 over a month end"
    { key: '2026-04-01', n: -1, want: '2026-03-31' },
    // plan step 1 test: "a year end"
    { key: '2027-01-01', n: -1, want: '2026-12-31' },
    // plan step 1 test: "leap day (2028-03-01 → 2028-02-29)"
    { key: '2028-03-01', n: -1, want: '2028-02-29' },
    // plan step 1 test: "+1 from 2027-02-28 → 2027-03-01"
    { key: '2027-02-28', n: 1, want: '2027-03-01' },
    // plan step 1 test: "n = 0"
    { key: '2026-03-10', n: 0, want: '2026-03-10' },
    // plan step 1: "negative n goes back" by more than one day, zero-padded
    { key: '2026-03-02', n: -3, want: '2026-02-27' },
  ])('addDays($key, $n) → $want', ({ key, n, want }) => {
    expect(addDays(key, n)).toBe(want);
  });

  // plan step 1: "time-zone and DST independent". Europe/London springs forward on 2026-03-29
  // and Auckland is a day ahead of UTC; the key arithmetic must not move with either.
  it.each(['Europe/London', 'Pacific/Auckland', 'America/New_York'])(
    'steps over the 2026-03-29 London DST change the same way in %s',
    (zone) => {
      vi.stubEnv('TZ', zone);
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
      expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
      expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
      expect(addDays('2026-03-30', -2)).toBe('2026-03-28');
    },
  );
});
