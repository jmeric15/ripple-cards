import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bestWeek } from '../progress/history';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// The plan's rules for Today so far and This week that the acceptance tests leave open (Gate 1
// Unsettled 4, 6, 8–11 and the record wordings). Today is Tuesday 2026-03-10; 03-09 is a Monday.
type Ready = Extract<TodayState, { status: 'ready' }>;
const rec = (day: string, n: number): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(keys(n, 'c').map((k) => [k, 'right' as const])),
});
const render = (state: Ready, days: DayRecord[]) =>
  renderToString(<TodayView {...props({ ...state, days: [...days, state.day!] })} />);
const answered = ready(deck(4), keys(4)) as Ready; // 4 answered today
const fresh = ready(deck(4)) as Ready; // nothing answered yet

describe('Today so far and This week rules', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  it('leaves Today so far out until the first answer, then names steps today', () => {
    expect(elements(render(fresh, []), 'today-so-far')).toEqual([]);
    expect(shown(elements(render(answered, []), 'today-so-far')[0])).toContain('steps today');
  });

  it('draws an all-zero week flat, with today the one coral bar and last', () => {
    const markup = render(fresh, []);
    expect(markup.match(/--h:\s*0(?![.\d])/g)).toHaveLength(7);
    const bars = elements(markup, 'week__bar');
    expect(bars.map((bar) => bar.includes('week__fill--today'))).toEqual([
      ...[false, false, false, false, false, false, true],
    ]);
  });

  it('says how many more cards beat the record, then that this is the best week', () => {
    // Complete week of 23 Feb: 20. Since Monday: 6 + today's 4 = 10, so 20 − 10 + 1 = 11 more.
    const behind = render(answered, [rec('2026-02-23', 20), rec('2026-03-09', 6)]);
    expect(shown(elements(behind, 'week__record')[0]).trim()).toBe(
      '10 cards since Monday; 11 more for your best week yet (record: 20).',
    );
    // A tie isn't a new best: 16 + 4 = 20 still needs 1 more.
    const tied = render(answered, [rec('2026-02-23', 20), rec('2026-03-09', 16)]);
    expect(shown(elements(tied, 'week__record')[0]).trim()).toBe(
      '20 cards since Monday; 1 more for your best week yet (record: 20).',
    );
    // One card so far reads "1 card": a fresh day (nothing today) plus Monday's 1.
    const one = render(fresh, [rec('2026-02-23', 20), rec('2026-03-09', 1)]);
    expect(shown(elements(one, 'week__record')[0]).trim()).toBe(
      '1 card since Monday; 20 more for your best week yet (record: 20).',
    );
    const ahead = render(answered, [rec('2026-02-23', 20), rec('2026-03-09', 17)]);
    expect(shown(elements(ahead, 'week__record')[0]).trim()).toBe(
      'Best week yet: 21 cards since Monday.',
    );
  });

  // 18.2b code review c1-1: plural() groups thousands, so every number on the line does too.
  it('groups thousands in every number of the record line', () => {
    // Since Monday: 1,199 + today's 4 = 1,203; 2,500 − 1,203 + 1 = 1,298 more.
    const behind = render(answered, [rec('2026-02-23', 2500), rec('2026-03-09', 1199)]);
    expect(shown(elements(behind, 'week__record')[0]).trim()).toBe(
      '1,203 cards since Monday; 1,298 more for your best week yet (record: 2,500).',
    );
    const ahead = render(answered, [rec('2026-02-23', 1000), rec('2026-03-09', 2596)]);
    expect(shown(elements(ahead, 'week__record')[0]).trim()).toBe(
      'Best week yet: 2,600 cards since Monday.',
    );
  });

  it('has no record while every complete week is 0', () => {
    expect(bestWeek([rec('2026-02-23', 0), rec('2026-03-10', 3)], '2026-03-10')).toBeUndefined();
  });

  it('skips a first week that began before the first day record', () => {
    // Started Wednesday 25 Feb (30 cards): that week isn't whole, so the record is 2 March's 5.
    const days = [rec('2026-02-25', 30), rec('2026-03-02', 5), rec('2026-03-10', 1)];
    expect(bestWeek(days, '2026-03-10')).toBe(5);
  });
});
