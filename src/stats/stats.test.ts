import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { accuracy, cardStates, forecast, heatmap, heatmapStart } from './stats';

// Sources: request.md "4. A streak and simple progress stats"; plan item 11 "cards by state, a
// 7-day forecast, a 30-day accuracy figure and a small heatmap". Definitions: plan.md:8–25; test
// list plan.md:34–39. Every expected value is counted by hand from the fixtures.
const DAY = 86_400_000;
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: OLD },
  ...extra,
});
const sched = (key: string, lastReview: number, due: number, archived = false) =>
  card(key, {
    archived,
    schedule: { due, lastReview, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
  });
const rec = (day: string, outcomes: Outcome[]): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(outcomes.map((o, i) => [`k${i}`, o])),
});
const answers = (day: string, n: number) => rec(day, Array<Outcome>(n).fill('right'));
// Assert the pinned zone first, so a pool that ignores TZ fails loudly (as in streak.test.ts).
const pinZone = (zone: string) => {
  vi.stubEnv('TZ', zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
};
beforeEach(() => pinZone('Asia/Tokyo'));
afterEach(() => vi.unstubAllEnvs());

describe('cardStates', () => {
  // plan.md:8–11: New = no schedule; Learning = interval under 21 days; Mature = interval ≥ 21
  // days; archived left out. plan.md:34 "state boundary at exactly 21 days; archived excluded"
  it('splits active cards at an interval of exactly 21 days and leaves archived ones out', () => {
    const deck = [
      card('new'),
      sched('learning', OLD, OLD + 21 * DAY - 1),
      sched('mature', OLD, OLD + 21 * DAY),
      card('archivedNew', { archived: true }),
      sched('archivedMature', OLD, OLD + 40 * DAY, true),
    ];
    expect(cardStates(deck)).toEqual({ new: 1, learning: 1, learnt: 1 });
  });
});

describe('forecast', () => {
  // plan.md:12–15, test list plan.md:35–36: overdue → today; due at next midnight → tomorrow;
  // due after day 7 → not counted; new and archived cards aren't forecast. Tokyo: now is 12:00
  // on Tue 2026-03-10, whose next midnight is 2026-03-10 15:00 UTC.
  it('counts overdue cards in today and nothing past the seventh day', () => {
    const deck = [
      sched('overdue', OLD, Date.UTC(2026, 0, 1)),
      sched('nextMidnight', OLD, Date.UTC(2026, 2, 10, 15)),
      sched('lastMinuteOfDay7', OLD, Date.UTC(2026, 2, 16, 14, 59)),
      sched('day8', OLD, Date.UTC(2026, 2, 16, 15)),
      sched('archived', OLD, Date.UTC(2026, 2, 10, 5), true),
      card('new'),
    ];
    expect(forecast(deck, Date.UTC(2026, 2, 10, 3))).toEqual([1, 1, 0, 0, 0, 0, 1]);
  });

  // plan.md:13–14 "Day edges are repeated nextLocalMidnight, so 23/25-hour DST days bucket
  // correctly"; plan.md:36 "DST week in Europe/London". London springs forward on Sun 2026-03-29,
  // a 23-hour day that ends at 23:00 UTC (00:00 BST on the 30th). Now is Fri 2026-03-27 12:00.
  it('buckets by local midnights across the spring-forward day in London', () => {
    pinZone('Europe/London');
    const deck = [
      sched('sun2330bst', OLD, Date.UTC(2026, 2, 29, 22, 30)),
      sched('mon0030bst', OLD, Date.UTC(2026, 2, 29, 23, 30)),
    ];
    expect(forecast(deck, Date.UTC(2026, 2, 27, 12))).toEqual([0, 0, 1, 1, 0, 0, 0]);
  });
});

describe('accuracy', () => {
  const TODAY = '2026-03-10'; // 29 days back is 2026-02-09, 30 back is 2026-02-08

  // plan.md:16–19, test list plan.md:36–37: the share of first answers that weren't `wrong`, slow
  // and typo counting as right, over the records from addDays(today, −29) to today.
  const r = (answered: number, right: number) => ({ answered, right });
  it.each([
    ['no answers', [], r(0, 0)],
    ['all wrong', [rec(TODAY, ['wrong', 'wrong'])], r(2, 0)],
    ['slow and typo right', [rec(TODAY, ['right', 'slow', 'typo', 'wrong'])], r(4, 3)],
    [
      '29 days back in, 30 out',
      [rec('2026-02-09', ['right']), rec('2026-02-08', ['wrong'])],
      r(1, 1),
    ],
  ])('%s', (_, days, want) => {
    expect(accuracy(days, TODAY)).toEqual(want);
  });
});

describe('heatmapStart and heatmap', () => {
  // plan.md:22 "weekday from the key via UTC, so TZ-free": in Honolulu (UTC−10) a key's UTC
  // midnight is the previous local day, so a local-time weekday would be off by one.
  beforeEach(() => pinZone('Pacific/Honolulu'));

  // plan.md:20–22: from the Monday 11 weeks before this week's Monday through today; plan.md:37–38
  // Monday → 78 cells, Wednesday → 80, Sunday → 84, first cell a Monday. 2025-12-22 is the Monday
  // 11 weeks before Mon 2026-03-09.
  it.each([
    ['Monday', '2026-03-09', 78],
    ['Wednesday', '2026-03-11', 80],
    ['Sunday', '2026-03-15', 84],
  ])('on a %s (%s) starts on Monday 2025-12-22 with %i daily cells', (_, today, length) => {
    expect(heatmapStart(today)).toBe('2025-12-22');
    const cells = heatmap([], today);
    expect(cells).toHaveLength(length);
    const ends = [cells[0].day, cells[1].day, cells.at(-1)?.day];
    expect(ends).toEqual(['2025-12-22', '2025-12-23', today]);
  });

  // plan.md:24–25: level 0 = no answers; levels 1–3 = ceil(3 × n / max) of the window's busiest
  // day; plan.md:38 "levels with max 9 (3→1, 4→2, 9→3)". The 20-answer day before the window
  // must not set the max.
  it('levels days against the busiest day in the window', () => {
    const days = [
      answers('2025-12-21', 20),
      answers('2025-12-22', 3),
      answers('2026-01-05', 4),
      answers('2026-03-09', 9),
    ];
    const cells = heatmap(days, '2026-03-09');
    expect(cells).toHaveLength(78);
    expect(cells.filter((c) => c.level > 0 || c.answers > 0)).toEqual([
      { day: '2025-12-22', answers: 3, level: 1 },
      { day: '2026-01-05', answers: 4, level: 2 },
      { day: '2026-03-09', answers: 9, level: 3 },
    ]);
  });

  // plan.md:39 "empty window all level 0" (an idle day's record has no answers)
  it('gives every cell level 0 when the window has no answers', () => {
    const cells = heatmap([rec('2026-03-01', [])], '2026-03-15');
    expect(new Set(cells.map((c) => `${c.answers}/${c.level}`))).toEqual(new Set(['0/0']));
  });
});
