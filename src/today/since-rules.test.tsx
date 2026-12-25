import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { metByWeek } from '../progress/history';
import { wordsMet } from '../stats/stats';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Gate 1 for part 2.1b (request.md): items 2 (line from day 15), 5 (label), 6 (nothing-due
// placement), 7 (no card without records or words met) and 8 (archived words left out).
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const met = (key: string, archived = false) =>
  card(key, {
    archived,
    schedule: {
      due: 2 * 86_400_000,
      lastReview: 0,
      stability: 3,
      difficulty: 5,
      reps: 1,
      lapses: 0,
    },
  });
const rec = (day: string, answered: DayRecord['answered'] = {}): DayRecord => ({
  ...{ day, reviews: [], newCards: [], answered, complete: true },
});
const page = (cards: StoredCard[], days: DayRecord[] | undefined, day: DayRecord) =>
  renderToString(
    <TodayView
      {...props({ status: 'ready', day, cards, streak: 0, ...(days && { days }) } as TodayState)}
    />,
  );

describe('metByWeek and wordsMet edges', () => {
  it('no line on day 14; two weekly points on day 15', () => {
    const days = [rec('2026-03-01', { a: 'right' }), rec('2026-03-09', { b: 'right' })];
    expect(metByWeek(days, '2026-03-14')).toEqual([]);
    expect(metByWeek(days, '2026-03-15')).toEqual([1, 2]);
  });

  it('leaves archived and never-answered words out of words met', () => {
    expect(wordsMet([met('a'), met('b', true), card('c')])).toBe(1);
  });
});

describe('when the card shows', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => vi.useRealTimers());
  const TODAY = rec('2026-12-23');
  const HISTORY = [rec('2026-10-03', { a: 'right' }), TODAY];

  it('not without day records, nor with no word met', () => {
    expect(elements(page([met('a')], undefined, TODAY), 'since')).toEqual([]);
    expect(elements(page([card('a')], HISTORY, TODAY), 'since')).toEqual([]);
  });

  // M14 14.4b: after the Today line (the band went).
  it('on a nothing-due day: after the Today line, before the shortcuts', () => {
    const markup = page([met('a')], HISTORY, TODAY);
    const at = (cls: string) => markup.indexOf(elements(markup, cls)[0]);
    expect(at('today-job')).toBeGreaterThanOrEqual(0);
    expect(at('today-job')).toBeLessThan(at('since'));
    expect(at('since')).toBeLessThan(at('today-shortcuts'));
  });

  it('reads the growth line as one sentence', () => {
    expect(page([met('a')], HISTORY, TODAY)).toContain(
      'aria-label="Words met by week since 3 October: 1 in week 1, 1 in week 11"',
    );
  });
});
