import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, keyframes, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 3 "This week card + record line". request.md:134 roadmap T2.2; request.md:
// 142-148 milestone 2.2; request.md:156-157 Gate 1 Q4 / Q-E; request.md:160-166 the design. Today
// is Tuesday 2026-03-10 (the fixtures' day); 2026-02-23 and 03-09 are Mondays.
const rec = (day: string, n: number): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(keys(n, 'c').map((k) => [k, 'right' as const])),
});
const base = ready(deck(4), keys(4)) as Extract<TodayState, { status: 'ready' }>; // 4 answered: the day is complete, Tomorrow shows
const DAY = base.day!;
// Last 7 days: Wed 4, Thu 0, Fri 8, Sat 2, Sun 0, Mon 6, today 4 = 24. Complete weeks: 23 Feb 20,
// 2 Mar 14, so the record is 20; since Monday 6 + 4 = 10.
const MAIN = [
  ...[rec('2026-02-23', 20), rec('2026-03-04', 4), rec('2026-03-06', 8)],
  ...[rec('2026-03-07', 2), rec('2026-03-09', 6)],
];
const render = (days: DayRecord[]) =>
  renderToString(<TodayView {...props({ ...base, days: [...days, DAY] } as TodayState)} />);
const card = (markup: string) => {
  const found = elements(markup, 'week');
  expect(found).toHaveLength(1);
  expect(found[0]).toMatch(/^<section\b[^>]*class="card week"/);
  return found[0];
};
const recordLine = (days: DayRecord[]) => elements(card(render(days)), 'week__record');

describe('the This week card (plan Step 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  // request.md:160-166 Today's job, Today so far, This week, then Tomorrow
  it('sits after Today so far and before Tomorrow', () => {
    const markup = render(MAIN);
    const order = ['today-job', 'today-so-far', 'week', 'today-tomorrow'].map((cls) =>
      markup.indexOf(elements(markup, cls)[0] ?? '\u0000'),
    );
    expect(Math.min(...order)).toBeGreaterThanOrEqual(0);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  // request.md:162 h2 "This week", head "N cards" (the last 7 days, request.md:156)
  it('is headed "This week" with the cards of the last 7 days', () => {
    const section = card(render(MAIN));
    expect(shown(section.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/)?.[0] ?? '')).toBe('This week');
    expect(shown(section)).toContain('24 cards');
  });

  // request.md:142 rolling "Thu…Today"; request.md:148 one VoiceOver label; request.md:163 "Thu 12, …"
  it('draws 7 bars, oldest first and today last, read as one image', () => {
    const bars = elements(card(render(MAIN)), 'week__bars');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatch(/^<div\b[^>]*role="img"/);
    expect(bars[0]).toMatch(/aria-label="[^"]*Wed 4, Thu 0, Fri 8, Sat 2, Sun 0, Mon 6,[^"]*"/);
    const days = elements(bars[0], 'week__bar').map((bar) => shown(bar).split(' ').pop());
    expect(days).toEqual(['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today']);
  });

  // request.md:162 bars by count: each bar's --h is its count over the week's largest (8)
  it("sizes each bar to its count over the week's largest", () => {
    const bars = elements(card(render(MAIN)), 'week__bar');
    const h = bars.map((bar) => Number(bar.match(/--h:\s*([\d.]+)/)?.[1]));
    [0.5, 0, 1, 0.25, 0, 0.75, 0.5].forEach((want, i) => expect(h[i]).toBeCloseTo(want));
  });

  // request.md:156 Q4 record in cards over calendar weeks; request.md:147 "(record: R)"
  it('shows the record to beat once a calendar week is complete', () => {
    const line = recordLine(MAIN);
    expect(line).toHaveLength(1);
    expect(line[0]).toMatch(/^<p\b/);
    expect(shown(line[0])).toContain('record: 20');
  });

  // request.md:147 "Best week yet: N": 10 since Monday beats the 5 of the week of 23 Feb
  it('says "Best week yet" once this week passes the record', () => {
    const line = recordLine([rec('2026-02-23', 5), rec('2026-03-09', 6)]);
    expect(shown(line[0] ?? '')).toContain('Best week yet: 10');
  });

  // request.md:157 Q-E "shows once one calendar week is complete"
  it('has no record line before a calendar week is complete', () => {
    expect(recordLine([rec('2026-03-09', 6)])).toEqual([]);
  });
});

describe('This week styles and tokens (plan Step 3)', () => {
  const css = stylesheets();
  const rules = parse(css);
  const on = (cls: string) => decls(rules, (s) => s.includes(cls)).map(([p, v]) => `${p}: ${v}`);

  // request.md:143 "today coral"; request.md:145 "the record line's text in gold ink on goldSoft"
  it('colours a bar coral and the record line gold ink on goldSoft', () => {
    expect(on('week__fill').join('; ')).toContain('var(--color-primary)');
    expect(on('week__record')).toContain('color: var(--color-gold-ink)');
    expect(on('week__record')).toContain('background: var(--color-gold-soft)');
  });

  // request.md:148 "transform-only growth (scaleY)"
  it('grows the bars with a transform-only keyframe', () => {
    const outside = parse(splitReducedMotion(css).outside);
    const anim = decls(outside, (s) => s.includes('week__fill')).find(([p]) =>
      p.startsWith('animation'),
    );
    const name = anim?.[1].split(/[\s,]+/).find((word) => keyframes(css).has(word)) ?? '';
    expect(keyframes(css).get(name)).toEqual(['transform']);
  });

  // request.md:166 design goldInk #5c4300 / #ffcf5c; request.md:145 "(AA)" on goldSoft
  it.each([
    ['light', '#5c4300'],
    ['dark', '#ffcf5c'],
  ] as const)('%s goldInk is %s and at least 4.5:1 on goldSoft', (theme, value) => {
    const tones = palette[theme] as Record<string, string>;
    expect(tones.goldInk?.toLowerCase()).toBe(value);
    expect(contrast(tones.goldInk, tones.goldSoft)).toBeGreaterThanOrEqual(4.5);
  });
});
