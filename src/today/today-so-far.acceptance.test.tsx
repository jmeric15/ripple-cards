import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 2 "Today so far card". request.md:134 roadmap T2.2 "Today so far";
// request.md:138 "right answers today (from `day.answered`)"; request.md:160-161 design: after
// Today's job, "Today so far" (h2) with tiles such as "9 right answers"; request.md:162-166 then
// This week, then Tomorrow. Markup names from plan Step 2.
const base = ready(deck(4), keys(4)) as Extract<TodayState, { status: 'ready' }>;
// Every card answered, so the day is complete and Tomorrow shows; typo and recognised count as
// right (countsRight), wrong doesn't: 3 right answers.
const DAY: DayRecord = {
  ...base.day!,
  answered: { k0: 'right', k1: 'wrong', k2: 'typo', k3: 'recognised' },
};
const state = { ...base, day: DAY, days: [DAY] } as TodayState;
const render = () => renderToString(<TodayView {...props(state)} />);
const section = (markup: string) => {
  const found = elements(markup, 'today-so-far');
  expect(found).toHaveLength(1);
  expect(found[0]).toMatch(/^<section\b[^>]*class="card today-so-far"/);
  return found[0];
};

describe('the Today so far card (plan Step 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  // request.md:160 "after Today's job"; request.md:166 "then Tomorrow"
  it("sits after Today's job and before Tomorrow", () => {
    const markup = render();
    const at = (html: string) => markup.indexOf(html);
    expect(at(section(markup))).toBeGreaterThan(at(elements(markup, 'today-job')[0]));
    expect(at(section(markup))).toBeLessThan(at(elements(markup, 'today-tomorrow')[0]));
  });

  // request.md:160 h2 "Today so far"
  it('is headed "Today so far"', () => {
    const h2 = section(render()).match(/<h2\b[^>]*>[\s\S]*?<\/h2>/)?.[0] ?? '';
    expect(shown(h2)).toBe('Today so far');
  });

  // request.md:138 right answers from day.answered; request.md:161 tile "9 right answers"
  it("shows today's right answers as a stat tile", () => {
    const tiles = elements(section(render()), 'stat-tiles');
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatch(/^<ul\b/);
    expect(elements(tiles[0], 'stat-tile').map(shown)).toContain('3 right answers');
  });
});
