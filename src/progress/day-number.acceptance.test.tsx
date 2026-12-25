import { describe, expect, it } from 'vitest';
import { daysBetween } from '../schedule/day';
import type { DayRecord } from '../storage/db';
import { startDay } from './history';

// Acceptance, plan Step 2. request.md Gate 1 decisions: '"day N" in the header — in 2.1 (from
// startDay)'; roadmap T2.1 "... day N"; design (Final frame): header date line "Wednesday 23
// December · day 82" with SINCE YOU STARTED · 3 OCT, so 3 October is day 1. Counted by hand:
// 3–31 Oct is 28 days on, + 30 (Nov) + 23 (Dec) = 81 days on, so day 82. M14 14.4b: the band and
// its "day N" went (the mock-up has none); the day keys stay for Since you started.
const rec = (day: string, reviews: string[] = []): DayRecord => {
  return { day, reviews, newCards: [], answered: {} };
};

describe('day keys and the day number (plan Step 2)', () => {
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
