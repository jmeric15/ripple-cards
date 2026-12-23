import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysBetween } from '../schedule/day';
import type { DayRecord } from '../storage/db';
import { deck, elements, props, shown } from '../today/fixtures';
import type { TodayState } from '../today/todayActions';
import { TodayView } from '../today/TodayScreen';
import { dayNumber, startDay } from './history';

// Acceptance, plan Step 2. request.md Gate 1 decisions: '"day N" in the header — in 2.1 (from
// startDay)'; roadmap T2.1 "... day N"; design (Final frame): header date line "Wednesday 23
// December · day 82" with SINCE YOU STARTED · 3 OCT, so 3 October is day 1. Counted by hand:
// 3–31 Oct is 28 days on, + 30 (Nov) + 23 (Dec) = 81 days on, so day 82.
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

  it('the start day is day 1, the next day 2, 3 October to 23 December day 82', () => {
    expect(dayNumber('2026-10-03', '2026-10-03')).toBe(1);
    expect(dayNumber('2026-10-03', '2026-10-04')).toBe(2);
    expect(dayNumber('2026-10-03', '2026-12-23')).toBe(82);
  });

  it('a DST change and a year end shift nothing', () => {
    vi.stubEnv('TZ', 'Europe/London'); // clocks go forward on 29 March 2026
    expect(dayNumber('2026-03-28', '2026-03-30')).toBe(3);
    expect(dayNumber('2026-12-31', '2027-01-01')).toBe(2);
  });

  afterEach(() => vi.unstubAllEnvs());
});

describe('the band shows "· day N" (plan Step 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12)); // Wednesday 23 December
  });
  afterEach(() => vi.useRealTimers());

  const TODAY = rec('2026-12-23', ['k0', 'k1']);
  // `days` absent, as in states built before any record (plan A4: the field is optional).
  const withDays = (day: DayRecord, days?: DayRecord[]): TodayState =>
    ({ status: 'ready', day, cards: deck(2), streak: 0, ...(days && { days }) }) as TodayState;
  const dateLine = (state: TodayState) => {
    const found = elements(renderToString(<TodayView {...props(state)} />), 'today-band__date');
    expect(found).toHaveLength(1);
    return shown(found[0]);
  };

  // Design: "Wednesday 23 December · day 82"
  it('a day with rounds reads the design line', () => {
    const state = withDays(TODAY, [rec('2026-10-03'), TODAY]);
    expect(dateLine(state)).toBe('Wednesday 23 December · day 82');
  });

  // Gate 1 '"day N" in the header': the header on a nothing-due day too
  it('a nothing-due day shows it too', () => {
    const empty = rec('2026-12-23');
    const line = dateLine(withDays(empty, [rec('2026-10-03'), empty]));
    expect(line).toBe('Wednesday 23 December · day 82');
  });

  // "from startDay": no records means no start day, so no day number
  it('no day records: the date alone', () => {
    expect(dateLine(withDays(TODAY))).toBe('Wednesday 23 December');
  });
});
