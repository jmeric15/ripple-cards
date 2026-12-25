import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, keys, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 3 "The card on Today". request.md:134 roadmap T2.1; request.md:159-163 the
// design: a "Since you started" section after the header and before Today's job, kicker "SINCE YOU
// STARTED · 3 OCT", big count over "words met" (Q5, request.md:155), growth SVG role="img", tiles
// "3,150 right answers", "13 mastered", "21 best streak". Markup names from plan Step 3.
const DAY = 86_400_000;
const card = (key: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(gapDays !== undefined && {
    schedule: {
      ...{ due: gapDays * DAY, lastReview: 0 },
      ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
    },
  }),
});
// 4 Master (gap 30), 2 Recognise (gap 1), 1 Meet: 6 words met, 4 mastered.
const CARDS = [...keys(4, 'x').map((k) => card(k, 30)), card('g0', 1), card('g1', 1), card('n0')];
const rec = (day: string, answered: DayRecord['answered'] = {}): DayRecord => ({
  ...{ day, reviews: [], newCards: [], answered, complete: true },
});
const TODAY: DayRecord = { day: '2026-12-23', reviews: ['g0'], newCards: [], answered: {} };
// From 3 October (design): 1,050 + 1 right answers (r0's wrong doesn't count); best run 3–5 Oct.
const HISTORY = [
  rec('2026-10-03', Object.fromEntries(keys(1050, 'r').map((k) => [k, 'right' as const]))),
  rec('2026-10-04', { r0: 'wrong' }),
  rec('2026-10-05', { r1: 'recognised' }),
  rec('2026-10-07'),
  TODAY,
];
const state = (days?: DayRecord[]): TodayState =>
  ({ status: 'ready', day: TODAY, cards: CARDS, streak: 0, ...(days && { days }) }) as TodayState;
const render = (days?: DayRecord[]) => renderToString(<TodayView {...props(state(days))} />);
const card1 = (markup: string) => {
  const found = elements(markup, 'since');
  expect(found).toHaveLength(1);
  const open = found[0].match(/^<section\b[^>]*>/)?.[0];
  expect(open).toMatch(/class="card since"/);
  expect(open).toMatch(/aria-labelledby="since-title"/);
  return found[0];
};

describe('the Since you started card (plan Step 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => vi.useRealTimers());

  // request.md:160 "after the header and before Today's job"; M14 14.4a: moved under the rows, so
  // Words mastered's bar leads straight into the day's rounds.
  it("sits after Today's job (the rows)", () => {
    const markup = render(HISTORY);
    const at = (html: string) => markup.indexOf(html);
    const job = elements(markup, 'today-job')[0];
    expect(at(job)).toBeGreaterThanOrEqual(0);
    expect(at(card1(markup))).toBeGreaterThan(at(job) + job.length - 1);
  });

  // request.md:160 kicker "SINCE YOU STARTED · 3 OCT" (case may come from CSS)
  it('heads it with the kicker and the start date', () => {
    const h2 = card1(render(HISTORY)).match(/<h2\b[^>]*>[\s\S]*?<\/h2>/)?.[0] ?? '';
    expect(h2).toMatch(/id="since-title"/);
    expect(h2).toMatch(/class="[^"]*\bsince__kicker\b/);
    expect(shown(h2)).toMatch(/^since you started · 3 oct$/i);
  });

  // request.md:155 Q5 "words met"; request.md:161 "big count ... over words you know → words met"
  it('shows the words-met count over "words met"', () => {
    const section = card1(render(HISTORY));
    expect(elements(section, 'since__count').map(shown)).toEqual(['6']);
    expect(shown(section)).toContain('6 words met');
  });

  // request.md:163 tiles "3,150 right answers", "13 mastered", "21 best streak", in that order
  it('lists right answers, mastered and best streak as stat tiles', () => {
    const tiles = elements(card1(render(HISTORY)), 'since__tiles');
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatch(/^<ul\b[^>]*class="[^"]*\bstat-tiles\b/);
    const shownTiles = elements(tiles[0], 'stat-tile').map(shown);
    // M8 6.4b: 10-06's miss is forgiven, so 10-03..10-05 and 10-07 make 4
    expect(shownTiles).toEqual(['1,051 right answers', '4 mastered', '4 best streak']);
  });

  // request.md:156 Q-E line once there are 2 full weeks; :155 labelled "words met"; :162 role="img"
  it('draws the growth line, an image labelled with words met, after 2 full weeks', () => {
    const lines = elements(card1(render(HISTORY)), 'since__line');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^<svg\b[^>]*role="img"/);
    expect(lines[0]).toMatch(/^<svg\b[^>]*aria-label="[^"]*words met[^"]*"/i);
    expect(lines[0]).not.toContain('NaN');
  });

  // request.md:156 Q-E "before that 'since <date>' with no line": 13 Dec to 23 Dec is 1 full week
  it('shows the date but no line before 2 full weeks', () => {
    const section = card1(render([rec('2026-12-13', { g0: 'right' }), TODAY]));
    expect(shown(section)).toMatch(/^since you started · 13 dec/i);
    expect(elements(section, 'since__line')).toEqual([]);
  });
});
