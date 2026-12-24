import { describe, expect, it } from 'vitest';
import { buildDailyQueue } from './queue';
import { REVIEW_GAMES, dayGames, reviewGame, reviewGames } from './stage';
import type { DayRecord, StoredCard } from '../storage/db';

// Acceptance, plan step 1 (stage.ts REVIEW_GAMES / reviewGame / reviewGames / dayGames; queue.ts
// DailyQueue.games). request.md roadmap 7.2 "`DayRecord` stores each card's game instead of only
// the `typing` list"; M9 table: Recognise (under 3 days) and Build (3–7) play choice in this PR,
// Recall (7–21) and Master (21+) typing (plan: "2 and 3 → `choice`, 4 and 5 → `typing`").
const DAY = 86_400_000;
const AT = Date.UTC(2026, 11, 1);
const card = (key: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(gapDays === undefined
    ? {}
    : {
        schedule: {
          due: AT + gapDays * DAY,
          lastReview: AT,
          stability: 3,
          difficulty: 5,
          reps: 1,
          lapses: 0,
        },
      }),
});
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: ['a', 'b', 'c'], newCards: [], answered: {} },
  ...fields,
});

describe('review games (plan step 1)', () => {
  it('REVIEW_GAMES is the ladder: choice, unscramble, hint, typing', () => {
    expect(REVIEW_GAMES).toEqual(['choice', 'unscramble', 'hint', 'typing']);
  });

  it.each([
    [1, 'choice'], // Recognise
    [3, 'unscramble'], // Build starts at 3 days (M9 7.4: unscramble)
    [7, 'hint'], // Recall starts at 7 days (M9 7.3: hint typing)
    [21, 'typing'], // Master
  ])('a %s-day gap plays %s', (gap, game) => {
    expect(reviewGame(card('x', gap))).toBe(game);
  });

  it('reviewGames maps each scheduled key; no card or no schedule is left out', () => {
    const cards = [card('short', 2), card('long', 30), card('new')];
    expect(reviewGames(['short', 'long', 'new', 'gone'], cards)).toEqual({
      short: 'choice',
      long: 'typing',
    });
  });

  it('buildDailyQueue returns games for its reviews instead of a typing list', () => {
    const cards = [card('short', 1), card('long', 30), card('new')];
    const queue = buildDailyQueue(cards, AT + 40 * DAY, 10);
    expect(queue.games).toEqual({ short: 'choice', long: 'typing' });
    expect(queue).not.toHaveProperty('typing');
  });
});

describe('dayGames (plan step 1)', () => {
  it('reads stored games as they are, ignoring a typing list beside them', () => {
    const games = { a: 'choice', b: 'hint', c: 'unscramble' } as const;
    expect(dayGames(day({ games, typing: ['a'] }))).toEqual(games);
  });

  it('reads a legacy typing list: typing keys play typing, the other reviews choice', () => {
    expect(dayGames(day({ typing: ['b'] }))).toEqual({ a: 'choice', b: 'typing', c: 'choice' });
  });

  it('reads an empty legacy typing list as all choice', () => {
    expect(dayGames(day({ typing: [] }))).toEqual({ a: 'choice', b: 'choice', c: 'choice' });
  });
});
