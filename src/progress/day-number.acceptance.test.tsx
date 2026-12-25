import { describe, expect, it } from 'vitest';
import { daysBetween } from '../schedule/day';
import type { DayRecord } from '../storage/db';
import { startDay } from './history';

// Acceptance, plan Step 2 (M7 T2.1), trimmed in M14 14.4b when the band and its "day N" went: the
// day keys stay for Since you started and the streak. Counted by hand: 3–31 Oct is 28 days on,
// + 30 (Nov) + 23 (Dec) = 81 days on.
const rec = (day: string, reviews: string[] = []): DayRecord => {
  return { day, reviews, newCards: [], answered: {} };
};

describe('day keys: daysBetween and startDay (plan Step 2)', () => {
  it('daysBetween counts calendar days between two keys', () => {
    expect(daysBetween('2026-12-23', '2026-12-23')).toBe(0);
    expect(daysBetween('2026-10-03', '2026-12-23')).toBe(81);
  });

  // "day N ... from startDay": the start is the earliest record; none before the first record
  it('startDay is the earliest record, undefined with none', () => {
    expect(startDay([])).toBeUndefined();
    expect(startDay([rec('2026-10-03'), rec('2026-10-04'), rec('2026-12-23')])).toBe('2026-10-03');
  });
});
