import { describe, expect, it } from 'vitest';
import { daysBetween } from '../schedule/day';

// Acceptance, plan Step 2 (M7 T2.1), trimmed in M14 14.4b when the band and its "day N" went: the
// day keys stay for the streak (LT1: startDay went with Since you started). Counted by hand: 3–31 Oct is 28 days on,
// + 30 (Nov) + 23 (Dec) = 81 days on.
describe('day keys: daysBetween (plan Step 2)', () => {
  it('daysBetween counts calendar days between two keys', () => {
    expect(daysBetween('2026-12-23', '2026-12-23')).toBe(0);
    expect(daysBetween('2026-10-03', '2026-12-23')).toBe(81);
  });
});
