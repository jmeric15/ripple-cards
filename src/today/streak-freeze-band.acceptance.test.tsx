import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 2 (shown on Today). request.md:83 "One miss in any 7 days is forgiven and
// adds 0"; the line's class and texts are the plan's (Step 2): `today-band__forgiven` (M14 14.4b:
// `today-job__forgiven`, on the Today line's streak row once the band went),
// "1 missed day forgiven" / "2 missed days forgiven", and while pending "Finish today and
// yesterday's miss is forgiven"; shown only when the streak shows. Today is 2026-03-10 (local).
const T = '2026-03-10';
const CARDS: StoredCard[] = [
  {
    ...{ key: 'a', front: 'a', back: 'b', tags: [], archived: false, createdAt: 1 },
    schedule: { due: 0, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 0 },
  },
];
const rec = (day: string, answered: boolean): DayRecord => ({
  ...{ day, reviews: ['a'], newCards: [] },
  answered: answered ? { a: 'right' } : {},
});
const m = (d: number) => `2026-03-${String(d).padStart(2, '0')}`;
const doneDays = (...ds: number[]) => ds.map((d) => rec(m(d), true));
const TODAY_OPEN = rec(T, false);
// `streak` is the hand-counted currentStreak for `past` + an unfinished today.
const render = (past: DayRecord[], streak: number) => {
  const state: TodayState = {
    ...{ status: 'ready', day: TODAY_OPEN, cards: CARDS },
    ...{ streak, days: [...past, TODAY_OPEN] },
  };
  return renderToString(<TodayView {...props(state)} />);
};
const forgivenLines = (markup: string) => elements(markup, 'today-job__forgiven');

describe('the forgiven line on the Today line (plan Step 2; M14 14.4b)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  // 03-07 missed and forgiven: 05, 06, 08, 09 → streak 4
  it('says "1 missed day forgiven" on the streak row, after the pill', () => {
    const markup = render(doneDays(5, 6, 8, 9), 4);
    const lines = forgivenLines(markup);
    expect(lines.map(shown)).toEqual(['1 missed day forgiven']);
    const row = elements(markup, 'today-job__streak')[0];
    expect(row).toContain(lines[0]);
    expect(row.indexOf(lines[0])).toBeGreaterThan(row.indexOf('today-streak'));
  });

  // 03-01 and 03-08 missed, 7 days apart: both forgiven; 9 complete days since 02-27
  it('says "2 missed days forgiven" for two', () => {
    const past = [
      rec('2026-02-27', true),
      rec('2026-02-28', true),
      ...doneDays(2, 3, 4, 5, 6, 7, 9),
    ];
    expect(forgivenLines(render(past, 9)).map(shown)).toEqual(['2 missed days forgiven']);
  });

  // Yesterday (03-09) missed, today unfinished: the miss isn't forgiven yet, so not "forgiven"
  it('while pending says "Finish today and yesterday\'s miss is forgiven"', () => {
    const lines = forgivenLines(render(doneDays(6, 7, 8), 3));
    expect(lines.map(shown)).toEqual(["Finish today and yesterday's miss is forgiven"]);
    expect(lines[0]).not.toMatch(/missed days? forgiven/);
  });

  // Code review: the line is for the loaded day, as the pill's streak is. Past midnight, before
  // Today reloads, the 03-10 state still shows its pending line rather than losing it under the pill.
  it('keeps the loaded day’s line after midnight until Today reloads', () => {
    vi.setSystemTime(new Date(2026, 2, 11, 0, 5));
    const lines = forgivenLines(render(doneDays(6, 7, 8), 3));
    expect(lines.map(shown)).toEqual(["Finish today and yesterday's miss is forgiven"]);
  });

  it('shows no line when no day was missed', () => {
    const markup = render(doneDays(7, 8, 9), 3);
    expect(forgivenLines(markup)).toEqual([]);
    expect(shown(markup)).not.toMatch(/forgiven/);
  });

  // 03-06 forgiven, then yesterday 03-09 missed within 7 days: streak 0, so no pill and no line
  it('shows no line when the streak is 0', () => {
    const markup = render(doneDays(3, 4, 5, 7, 8), 0);
    expect(markup).not.toContain('today-streak');
    expect(forgivenLines(markup)).toEqual([]);
    expect(shown(markup)).not.toMatch(/forgiven/);
  });
});
