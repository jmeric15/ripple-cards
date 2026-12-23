import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { todayProgress } from '../today/session';
import { countsRight, type Outcome } from './scheduler';

// Acceptance, plan.md Step 1 "'right' as one rule": scheduler.ts exports countsRight (anything
// answered but 'wrong' is right, the rule Stats' accuracy uses), and session.ts todayProgress also
// returns `right`: live cards whose stored first outcome countsRight. request.md:116 (a done round
// shows "9 of 11 right"), request.md:143 and :145 ("9 of 11 right" per Q-D, in 1.5b).

describe('countsRight (plan Step 1)', () => {
  it.each<[Outcome | undefined, boolean]>([
    ['wrong', false],
    ['slow', true],
    ['typo', true],
    ['recognised', true],
    ['right', true],
    [undefined, false],
  ])('%s → %s', (outcome, expected) => {
    expect(countsRight(outcome)).toBe(expected);
  });
});

const card = (key: string, archived = false) => ({
  ...{ key, front: key, back: `back ${key}`, tags: [] },
  ...{ archived, createdAt: 1 },
});
const LIVE = ['k0', 'k1', 'k2', 'k3'].map((key) => card(key));

describe('todayProgress counts right answers (plan Step 1)', () => {
  it('a wrong, a typo, a right and an unanswered card: 2 right of 3 done of 4', () => {
    const day: DayRecord = {
      ...{ day: '2026-03-10', reviews: ['k0', 'k1', 'k2', 'k3'], newCards: [] },
      answered: { k0: 'wrong', k1: 'typo', k2: 'right' },
    };
    expect(todayProgress(day, LIVE)).toEqual({ done: 3, total: 4, complete: false, right: 2 });
  });

  it('nothing answered: 0 right', () => {
    const day: DayRecord = { day: '2026-03-10', reviews: ['k0'], newCards: [], answered: {} };
    expect(todayProgress(day, LIVE.slice(0, 1)).right).toBe(0);
  });

  it('only the live cards passed in count: an answer for a card not passed (archived) is not right', () => {
    const day: DayRecord = {
      ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [] },
      answered: { k0: 'right', k1: 'slow' },
    };
    expect(todayProgress(day, LIVE.slice(1, 2))).toEqual({
      ...{ done: 1, total: 1, complete: true },
      right: 1,
    });
  });
});
