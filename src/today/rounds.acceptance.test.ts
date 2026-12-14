import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { todayRounds, type TodayRound } from './rounds';

// Acceptance, plan.md Step 3 (rounds by stage). request.md:16 "the game depends on how well the
// cards are known"; request.md:17–19 new words → matching (intro in PR 1b), learning → multiple
// choice then typing, learnt → typing; request.md:20 "reviews first and new words last".
// plan.md:27–29 three groups in order: reviews not in `typing` (multiple choice), reviews in
// `typing` (typing), new cards (matching); each cut by cutRounds (≤ 8, balanced), then live-filtered.
// Notation: 'a b' = cards a, b in order; 'x!' = archived. Every card has its own back unless `same`.
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string, same = false): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    const back = same ? 'same' : `back ${key}`;
    return { key, front: key, back, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
const letters = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + from + i)).join(' ');
const day = (reviews: string, typing?: string, newCards = '', date = '2026-03-10'): DayRecord => ({
  ...{ day: date, reviews: words(reviews), newCards: words(newCards), answered: {} },
  ...(typing === undefined ? {} : { typing: words(typing) }),
});
const summary = (rounds: TodayRound[]) =>
  rounds.map((r) => `${r.kind} ${r.game}: ${r.cards.map((c) => c.key).join(' ')}`);

describe('todayRounds by stage', () => {
  // plan.md:27–29 the three groups in order, kind 'review' | 'new'; plan.md:29 "Groups never mix:
  // 3 MC + 3 typing reviews give 2 rounds"; each group keeps queue order.
  it('cuts multiple-choice reviews, then typing reviews, then new words', () => {
    const record = day('a b c d e f', 'b d f', 'g h i j');
    expect(summary(todayRounds(record, cards(letters(10)), 8))).toEqual([
      'review choice: a c e',
      'review typing: b d f',
      'new matching: g h i j',
    ]);
  });

  // plan.md:29 "Groups never mix: 3 MC + 3 typing reviews give 2 rounds"
  it('gives 3 multiple-choice and 3 typing reviews two rounds', () => {
    expect(todayRounds(day('a b c d e f', 'd e f'), cards(letters(6)), 8)).toHaveLength(2);
  });

  // plan.md:28 "each group by cutRounds (≤ ROUND_MAX 8, balanced)": 9 → 5, 4; 17 → 6, 6, 5;
  // 10 → 5, 5; the groups are cut separately, not as one queue of 36
  it('cuts each group on its own into balanced rounds of at most 8', () => {
    const mc = letters(9); // a–i
    const typing = letters(17, 9); // j–z
    const fresh = Array.from({ length: 10 }, (_, i) => `n${i}`).join(' ');
    const rounds = todayRounds(
      day(`${mc} ${typing}`, typing, fresh),
      cards(`${mc} ${typing} ${fresh}`),
      8,
    );
    expect(rounds.map((r) => `${r.game} ${r.cards.length}`)).toEqual([
      ...['choice 5', 'choice 4'],
      ...['typing 6', 'typing 6', 'typing 5'],
      ...['matching 5', 'matching 5'],
    ]);
  });

  // plan.md:30 "`day.typing` missing → treated as []": a record built before this version plays
  // every review as multiple choice
  it('treats a record with no typing list as all multiple choice', () => {
    expect(summary(todayRounds(day('a b c d'), cards(letters(4)), 8))).toEqual([
      'review choice: a b c d',
    ]);
  });

  // plan.md:10 "Reviews under 7 d play multiple choice (flip with < 4 distinct backs, as now)"
  it('flips the multiple-choice reviews when the deck has fewer than 4 distinct backs', () => {
    expect(summary(todayRounds(day('a b c d e', 'e'), cards(letters(5), true), 8))).toEqual([
      'review flip: a b c d',
      'review typing: e',
    ]);
  });

  // plan.md:11 "New words play matching (needs MATCH_MIN 4 cards in the round; fewer → multiple
  // choice/flip)". Distinct backs: a b c d reviews + 3 new → choice; only the 3 new → flip.
  it.each([
    ['multiple choice with 4+ distinct backs in the deck', 'a b c d', 'choice'],
    ['flip with fewer', '', 'flip'],
  ])('plays a new-word round of 3 as %s', (_, reviews, game) => {
    const rounds = todayRounds(day(reviews, '', 'x y z'), cards(`${reviews} x y z`), 8);
    expect(rounds.at(-1)).toMatchObject({ kind: 'new', game });
  });

  // plan.md:11 matching needs 4 cards in the round, counted after the live filter ("then
  // live-filtered as now"): 4 new words, one archived since, leave 3 → multiple choice
  it('plays a new-word round left with 3 live cards as multiple choice', () => {
    const rounds = todayRounds(day('a b c d', '', 'w x y z'), cards('a b c d w! x y z'), 8);
    expect(summary(rounds)).toEqual(['review choice: a b c d', 'new choice: x y z']);
  });

  // Plan "Screenshots/PR text: a 1-card round is expected when a group is small"
  it('gives a single typing review its own one-card typing round', () => {
    expect(summary(todayRounds(day('a b c d e', 'e'), cards(letters(5)), 8))).toEqual([
      'review choice: a b c d',
      'review typing: e',
    ]);
  });

  // plan.md:28 "then live-filtered as now": a round whose cards are all archived drops out and the
  // other groups keep their games
  it('drops a round left empty without changing the other groups', () => {
    const rounds = todayRounds(
      day('a b c d e f', 'd e f', 'g h i j'),
      cards('a! b! c! d e f g h i j'),
      8,
    );
    expect(summary(rounds)).toEqual(['review typing: d e f', 'new matching: g h i j']);
  });

  // plan.md:30 "the day-number shift [is] deleted": the game comes from the stage, not the date
  it.each(['2026-03-10', '2026-03-11', '2026-03-12'])('plays the same games on %s', (date) => {
    const record = day('a b c d', 'c d', 'e f g h', date);
    expect(summary(todayRounds(record, cards(letters(8)), 8))).toEqual([
      'review choice: a b',
      'review typing: c d',
      'new matching: e f g h',
    ]);
  });
});
