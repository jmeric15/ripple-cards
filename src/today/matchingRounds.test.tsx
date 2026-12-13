import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { deckGames, roundAt, todayRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Sources: plan.md Step 3 (deckGames → [gameFor(pool), 'typing', 'matching']; a round assigned
// 'matching' with fewer than MATCH_MIN = 4 live cards plays games[0], decided in todayRounds;
// GAME_NAMES.matching = 'Matching pairs'); request.md "skipped if fewer than 4 cards are in the
// round". Round i plays games[(i + dayNumber) % 3] (roundGames.test.tsx). Day numbers by hand:
// 2026-03-10 = 20522 ≡ 2 (mod 3), so its first round is 'matching'; 2026-03-11 = 20523 ≡ 0.
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
const deck = (n: number, backs = n, archived = ''): StoredCard[] =>
  letters(n).map((key, i) => ({
    ...{ key, front: key, back: `back-${i % backs}` },
    ...{ tags: [], archived: archived.includes(key), createdAt: 1 },
  }));
const day = (dayKey: string, n: number, answered = ''): DayRecord => ({
  ...{ day: dayKey, reviews: letters(n), newCards: [] },
  answered: Object.fromEntries([...answered].map((k) => [k, 'right' as const])),
});

// plan Step 3: deckGames(pool) → [gameFor(pool), 'typing', 'matching']
it('deckGames adds matching', () => {
  expect(deckGames(['cat', 'dog', 'fox'])).toEqual(['flip', 'typing', 'matching']);
});

describe('TodayRound.game with matching', () => {
  // 17 cards → rounds a–f, g–l, m–q. "fewer than MATCH_MIN live cards" (plan Step 3): answered
  // cards still count, since they fill the boards.
  it.each([
    ['three games rotate', '2026-03-10', 17, '', deck(17), ['matching', 'choice', 'typing']],
    ['the next day', '2026-03-11', 17, '', deck(17), ['choice', 'typing', 'matching']],
    ['a 4-card round matches', '2026-03-10', 4, '', deck(4), ['matching']],
    ['1 left of 5 still matches', '2026-03-10', 5, 'abcd', deck(5), ['matching']],
    ['a 3-card round plays games[0]', '2026-03-10', 3, '', deck(5), ['choice']],
    ['a 3-card round, 3-back deck', '2026-03-10', 3, '', deck(3, 3), ['flip']],
    ['3 live of 6', '2026-03-10', 17, '', deck(17, 17, 'abc'), ['choice', 'choice', 'typing']],
  ])('%s', (_, dayKey, n, answered, cards, want) => {
    expect(todayRounds(day(dayKey, n, answered), cards).map((r) => r.game)).toEqual(want);
  });

  // plan Step 3: "Decided in todayRounds, so the checklist label and the runner agree"
  it('roundAt and the checklist row agree', () => {
    const state: TodayState = {
      status: 'ready',
      day: day('2026-03-10', 9),
      cards: deck(9),
      streak: 0,
    };
    expect([0, 1].map((i) => roundAt(state, i)?.round.game)).toEqual(['matching', 'choice']);
    const props = {
      state,
      onStart: () => {},
      onImport: () => {},
      onStats: () => {},
      backupDue: false,
      onBackup: () => {},
      onSettings: () => {},
      onRetry: () => {},
    };
    const page = renderToString(<TodayView {...props} />).replace(/<button[\s\S]*?<\/button>/g, '');
    expect(page.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain(
      'Round 1 — 5 left · Matching pairs Round 2 — 4 left · Multiple choice',
    );
  });
});
