import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT2a plan step 5 (LT1's deferred NOTE 2). GUARD: passes at base (LT1 built it).
// request.md:18-19 "Tomorrow's count becomes one line under "Day complete!""; the Day complete line
// with nothing met and nothing due tomorrow was settled at Gate 1 as plan U1 (recommendation
// accepted, request.md:161 standing instruction): "with tomorrow empty, "Nothing due tomorrow"".

beforeEach(() => vi.stubEnv('TZ', 'UTC'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const MAR = (d: number, h = 0) => Date.UTC(2026, 2, d, h);
// The day's one review, answered and next due in ten days; no new word met, none waiting.
const R: StoredCard = {
  ...{ key: 'r', front: 'r', back: 'back r', tags: [], archived: false, createdAt: 1 },
  schedule: { due: MAR(20, 8), stability: 10, difficulty: 5, reps: 3, lapses: 0, lastReview: 1 },
};
const DONE: DayRecord = {
  day: '2026-03-10',
  reviews: ['r'],
  newCards: [],
  answered: { r: 'right' },
};

describe('the Day complete line with nothing met and nothing due tomorrow (guard)', () => {
  it('reads "Nothing due tomorrow", capitalised and alone', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MAR(10, 12));
    const state: TodayState = { status: 'ready', day: DONE, cards: [R], streak: 1 };
    const hero = elements(renderToString(<TodayView {...props(state)} />), 'today-hero');
    expect(hero).toHaveLength(1);
    expect(shown(hero[0])).toBe('Day complete! Nothing due tomorrow');
  });
});
