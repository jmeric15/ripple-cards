import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { deckGames, roundAt, todayRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Sources: plan.md Step 2 (deckGames → ['choice', 'typing'] with ≥ 4 distinct backs, else
// ['flip', 'typing']; round i of the cut plays games[(i + dayNumber) % 2], dayNumber = days since
// 1970-01-01 of the day key; roundAt's round carries game; rows "Round 1 — 5 left · Typing").
// Day numbers worked by hand (PR 10: three games, so mod 3): 2025-12-31 = 20453 ≡ 2,
// 2026-01-02 = 20455 ≡ 1, 2026-03-10 = 20522 ≡ 2, 2026-03-11 ≡ 0; a round under 4 cards that
// would match plays games[0].
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
// n cards a, b, …; with `backs`, the backs repeat after that many; 'archived' lists keys.
const deck = (n: number, backs = n, archived = ''): StoredCard[] =>
  letters(n).map((key, i) => ({
    ...{ key, front: key, back: `back-${i % backs}` },
    ...{ tags: [], archived: archived.includes(key), createdAt: 1 },
  }));
const day = (dayKey: string, n: number, answered = ''): DayRecord => ({
  ...{ day: dayKey, reviews: letters(n), newCards: [] },
  answered: Object.fromEntries([...answered].map((k) => [k, 'right' as const])),
});
const games = (record: DayRecord, cards: StoredCard[]) =>
  todayRounds(record, cards).map((r) => r.game);

describe('deckGames', () => {
  it.each([
    ['4 distinct backs', ['cat', 'dog', 'fox', 'owl'], ['choice', 'typing', 'matching']],
    ['3 distinct backs', ['cat', 'dog', 'fox'], ['flip', 'typing', 'matching']],
    ['no backs', [], ['flip', 'typing', 'matching']],
  ])('%s → %j', (_, pool, want) => {
    expect(deckGames(pool)).toEqual(want);
  });
});

describe('TodayRound.game', () => {
  // 17 cards → 3 rounds (6 + 6 + 5); 9 → 2 rounds; 3 → 1 round. A 3-back deck flips (plan:
  // "a 3-back deck → flip/typing"). Round i is its position in the cut before empty rounds drop,
  // so archiving the whole middle round (g–l) leaves rounds 0 and 2 both 'choice'.
  it.each([
    ['rounds take turns', '2026-03-10', 17, deck(17), ['matching', 'choice', 'typing']],
    [
      'the next day starts the other game',
      '2026-03-11',
      17,
      deck(17),
      ['choice', 'typing', 'matching'],
    ],
    ['day 0 starts with games[0]', '1970-01-01', 9, deck(9), ['choice', 'typing']],
    ['a 1-round day: 31 Dec (3 cards: no matching)', '2025-12-31', 3, deck(5), ['choice']],
    ['a 1-round day: 2 Jan', '2026-01-02', 3, deck(5), ['typing']],
    ['a 3-back deck', '2026-03-10', 9, deck(9, 3), ['matching', 'flip']],
    ['an archived middle round', '2026-03-10', 17, deck(17, 17, 'ghijkl'), ['matching', 'typing']],
  ])('%s', (_, dayKey, n, cards, want) => {
    expect(games(day(dayKey, n), cards)).toEqual(want);
  });

  // plan Step 2: "roundAt returns game with the round as part of it"
  it('roundAt carries the round game', () => {
    const state: TodayState = {
      status: 'ready',
      day: day('2026-03-10', 9),
      cards: deck(9),
      streak: 0,
    };
    expect([0, 1].map((i) => roundAt(state, i)?.round.game)).toEqual(['matching', 'choice']);
  });
});

// plan Step 2: "Round 1 — 5 left · Typing" / "✓ Round 1 — done · Multiple choice" (Start
// buttons removed: the label follows the count)
describe('checklist row labels', () => {
  it.each([
    [
      'a done round keeps it',
      deck(9),
      'fghi',
      '5 left · Matching pairs ✓ Round 2 — done · Multiple choice',
    ],
    [
      'a 3-back deck',
      deck(9, 3),
      '',
      'Round 1 — 5 left · Matching pairs Round 2 — 4 left · Flip cards',
    ],
  ])('%s', (_, cards, answered, want) => {
    const state: TodayState = {
      status: 'ready',
      day: day('2026-03-10', 9, answered),
      cards,
      streak: 0,
    };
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
    expect(page.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain(want);
  });
});
