import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { palette } from '../design/tokens';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT1 plan.md step 2. request.md (prompt) "Remove from Today: Since you started, Today
// so far …"; request.md first message "Remove the since you started section and the today so
// far"; prompt "Remove the code, CSS, tokens and tests that only the removed sections use, such as
// the growth tones." Each state below showed the section at base (Since you started only once
// words are met, so it has one state).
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
// since-card.acceptance's history: words met, a month of days, today open.
const CARDS = [...keys(4, 'x').map((k) => card(k, 30)), card('g0', 1), card('g1', 1), card('n0')];
const rec = (day: string, answered: DayRecord['answered'] = {}): DayRecord => ({
  ...{ day, reviews: [], newCards: [], answered, complete: true },
});
const TODAY: DayRecord = { day: '2026-12-23', reviews: ['g0'], newCards: [], answered: {} };
const HISTORY = [rec('2026-10-03', { r0: 'right' }), rec('2026-10-04', { r1: 'right' }), TODAY];
const metState = { status: 'ready', day: TODAY, cards: CARDS, streak: 0, days: HISTORY };
// Two right answers today, day in progress; and every card answered (Day complete).
const answered = ready(deck(4), keys(2));
const done = ready(deck(4), keys(4));
const render = (state: TodayState) => renderToString(<TodayView {...props(state)} />);

describe('Since you started and Today so far leave Today (LT1 step 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => vi.useRealTimers());

  // prompt: "Remove from Today: Since you started"
  it('no Since you started card once words are met', () => {
    const markup = render(metState as TodayState);
    expect(elements(markup, 'since')).toEqual([]);
    expect(shown(markup)).not.toMatch(/since you started/i);
    expect(markup).not.toMatch(/words met</);
  });

  // prompt: "Remove from Today: … Today so far"
  it.each([
    ['answers today', answered],
    ['Day complete', done],
  ])('no Today so far card (%s)', (_, state) => {
    const markup = render(state);
    expect(elements(markup, 'today-so-far')).toEqual([]);
    expect(shown(markup)).not.toMatch(/today so far/i);
  });
});

// prompt: "Remove the code, CSS, tokens … that only the removed sections use, such as the growth
// tones."
describe('their tokens and CSS go (LT1 step 2)', () => {
  it.each(['light', 'dark'] as const)('%s palette has no growth tones', (theme) => {
    expect(Object.keys(palette[theme]).filter((k) => /^growth/i.test(k))).toEqual([]);
  });

  it('no stylesheet rule styles Since you started or Today so far', () => {
    expect(stylesheets()).not.toMatch(/\.since\b|\.since__|\.today-so-far\b|\.stat-tile--run\b/);
  });
});
