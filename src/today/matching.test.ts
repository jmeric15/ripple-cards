import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { applyTapResult, backOrder, boardDone, nextBoard, tapTile } from './matching';
import type { MatchStep, TapResult, Tile } from './matching';
import type { Session } from './session';

// Sources: plan.md Step 2 (nextBoard, MatchStep, tapTile, boardDone, applyTapResult and the test
// list); request.md "Tap to match 4–5 pairs … the first-try result feeds the scheduler" and "A
// card missed in a session is re-asked once at the end of that session".
// Notation: 'a b*' = pending a (first pass), then b's re-ask; keys are cards a, b, … in round order.
const DAY_KEY = '2026-03-10';
const card = (key: string, back = `back-${key}`, front = `front-${key}`): StoredCard => ({
  ...{ key, front, back },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const words = (list: string) => list.split(' ').filter(Boolean);
const deck = (list: string) => words(list).map((k) => card(k));
const session = (list: string): Session => ({
  pending: words(list).map((w) => ({ card: card(w.replace('*', '')), reask: w.endsWith('*') })),
  missed: 0,
});
const pending = (s: Session) => s.pending.map((p) => p.card.key + (p.reask ? '*' : '')).join(' ');
const step = (board: string, matched = '', selected?: Tile): MatchStep => ({
  board: words(board),
  matched: words(matched),
  ...(selected && { selected }),
});
const effect = (r: TapResult) => {
  if ('answer' in r) return `${r.answer.key} ${r.answer.outcome}`;
  return 'defer' in r ? `defer ${r.defer}` : '-';
};
const sum = (r: TapResult) => [effect(r), r.step.last, r.step.selected, String(r.step.matched)];
const runner = (list: string, start: MatchStep) => ({
  session: session(list),
  step: start,
  deferred: [] as string[],
});
// 'Fa' = a's front tile, 'Bb' = b's back tile; play taps them in turn, returning the last result.
const tile = (t: string): Tile => ({ side: t[0] === 'F' ? 'front' : 'back', key: t[1] });
const play = (start: MatchStep, s: Session, cards: StoredCard[], taps: string) =>
  words(taps).reduce((r, t) => tapTile(r.step, s, cards, tile(t)), { step: start } as TapResult);

describe('nextBoard', () => {
  it.each([
    // plan Step 2: "the first up to 5 first-pass pending cards"; boards have 4–5 pairs
    ['a fresh 6-card round plays 5 first', 'a b c d e f', 'a b c d e f', [], 'a b c d e'],
    // plan Step 2: "a 6-card round plays 5 then 1 + 3 fillers"
    ['then 1 + 3 fillers in round order', 'a b c d e f', 'f', [], 'f a b c'],
    // plan Step 2: "not in deferred"
    ['deferred cards are skipped', 'a b c d e f', 'a b c d e f', ['a'], 'b c d e f'],
    // plan Step 2: fillers "cards with nothing pending first, then cards whose re-ask is pending"
    ['done cards fill before re-asks', 'a b c d', 'd b* a*', [], 'd c a b'],
    // plan Step 2: fillers are "never a first-pass pending card", so never a deferred one
    ['a deferred card is not a filler', 'a b c d e', 'd e', ['d'], 'e a b c'],
    // plan Step 2: "Empty when no first-pass card outside deferred is pending"
    ['every pending card deferred', 'a b c d', 'd', ['d'], ''],
    ['only re-asks pending', 'a b c d', 'a*', [], ''],
  ])('%s', (_, round, list, deferred, want) => {
    expect(nextBoard(session(list), deck(round), deferred).join(' ')).toBe(want);
  });
});

describe('tapTile: selecting', () => {
  // plan Step 2: "nothing selected, or same side → select (tapping the selected tile deselects);
  // matched tiles are ignored". Columns: matched, selected before, tapped, selected after.
  it.each([
    ['nothing selected selects', '', '', 'Fa', 'Fa'],
    ['same side moves it', '', 'Fa', 'Fb', 'Fb'],
    ['the selected tile deselects', '', 'Bc', 'Bc', ''],
    ['a matched front is ignored', 'a', '', 'Fa', ''],
    ['a matched back is ignored', 'a', 'Fb', 'Ba', 'Fb'],
  ])('%s', (_, matched, before, tapped, after) => {
    const start = step('a b c d', matched, before ? tile(before) : undefined);
    const want = step('a b c d', matched, after ? tile(after) : undefined);
    expect(tapTile(start, session('a b c d'), deck('a b c d'), tile(tapped))).toEqual({
      step: want,
    });
  });
});

describe('tapTile: an attempt', () => {
  it.each([
    // plan Step 2: a match → matched, last 'match', answer right "only if F is still first-pass
    // pending"; a miss → last 'miss', answer wrong only then; the order of taps is free
    ['a first-try match', 'a b c d e', 'Fa Ba', 'a recognised', 'match', 'a'],
    ['back first, then front', 'a b c d e', 'Ba Fa', 'a recognised', 'match', 'a'],
    ['a first-try miss', 'a b c d e', 'Fa Bb', 'a wrong', 'miss', ''],
    // plan Unsettled: "Attempt is charged to the front's card only"
    ['a miss is charged to the front', 'a b c d e', 'Bb Fa', 'a wrong', 'miss', ''],
    // plan Step 2: "a missed card's later match changes nothing"
    ['a missed card matches later', 'b c d e a*', 'Fa Ba', '-', 'match', 'a'],
    // plan Step 2: "fillers never score"
    ['a filler matches', 'b c d e', 'Fa Ba', '-', 'match', 'a'],
    ['a filler misses', 'b c d e', 'Fa Bb', '-', 'miss', ''],
  ])('%s → %s', (_, list, taps, want, last, matched) => {
    const result = play(step('a b c d e'), session(list), deck('a b c d e'), taps);
    // plan Step 2: "Selection is cleared after every attempt"
    expect(sum(result)).toEqual([want, last, undefined, matched]);
  });

  // plan Step 2: backs compare "after sameKey", so same-back cards are interchangeable; same-front
  // cards are not: "the attempt belongs to the front tile's own card"
  it.each([
    [
      'same backs are interchangeable',
      card('a', 'same'),
      card('b', ' Same'),
      'Fa Bb',
      'a recognised',
    ],
    ['same fronts are not', card('a', 'cat', 'gato'), card('b', 'dog', 'gato'), 'Fb Ba', 'b wrong'],
  ])('%s', (_, a, b, taps, want) => {
    const cards = [a, b, ...deck('c d e')];
    expect(effect(play(step('a b c d e'), session('a b c d e'), cards, taps))).toBe(want);
  });
});

describe('tapTile: a forced pair', () => {
  // plan Step 2: a match "when every back tile still unmatched would match F (the board's last
  // pair, or the last two with the same back text)" defers F if it is first-pass pending;
  // otherwise it changes nothing
  const SAME_CD = [...deck('a b'), card('c', 'same'), card('d', 'same')];
  it.each([
    ['the last pair, a scoring card', 'a b c d', 'a b c', deck('a b c d'), 'd', 'Fd Bd', 'defer d'],
    ['the last pair, a filler', 'a b c d', 'a b c', deck('a b c d'), '', 'Fd Bd', '-'],
    ['the last pair, a missed card', 'a b c d', 'a b c', deck('a b c d'), 'd*', 'Fd Bd', '-'],
    ['1 + 3, fillers matched first', 'f a b c', 'a b c', deck('a b c f'), 'f', 'Ff Bf', 'defer f'],
    ['the last two share a back', 'a b c d', 'a b', SAME_CD, 'c d', 'Fc Bd', 'defer c'],
    ['the last two differ', 'a b c d', 'a b', deck('a b c d'), 'c d', 'Fc Bc', 'c recognised'],
    // code review rounds 1–2: every open scoring back matches F's, so F can be found by elimination
    ['the only scoring card, others open', 'd a b c', '', deck('a b c d'), 'd', 'Fd Bd', 'defer d'],
    ['two scoring share a back, fillers open', 'c d a b', '', SAME_CD, 'c d', 'Fc Bd', 'defer c'],
  ])('%s → %s', (_, board, matched, cards, list, taps, want) => {
    const result = play(step(board, matched), session(list), cards, taps);
    expect(sum(result).slice(0, 3)).toEqual([want, 'match', undefined]);
  });
});

describe('boardDone', () => {
  // plan Step 2: "every board tile matched"
  it.each([
    ['nothing matched', '', false],
    ['all but one', 'a b c', false],
    ['all, in any order', 'd b c a', true],
  ])('%s → %s', (_, matched, want) => {
    expect(boardDone(step('a b c d', matched))).toBe(want);
  });
});

describe('backOrder', () => {
  // plan Step 2: "backs in a seeded shuffle (by day and board), stable across re-renders"
  const BOARD = words('a b c d e');
  it('is a stable shuffle of the board that varies by day', () => {
    expect(backOrder(BOARD, DAY_KEY)).toEqual(backOrder(BOARD, DAY_KEY));
    expect([...backOrder(BOARD, DAY_KEY)].sort()).toEqual(BOARD);
    const days = Array.from({ length: 10 }, (_, i) => `2026-03-${10 + i}`);
    expect(new Set(days.map((d) => backOrder(BOARD, d).join(''))).size).toBeGreaterThan(1);
  });
});

describe('applyTapResult', () => {
  // plan Step 2: an answer that saved applies the step and answer(session, outcome, key); one that
  // failed keeps the old state; a defer applies the step and adds the key; a plain step applies
  const before = runner('a b c d', step('a b c d', '', tile('Fb')));
  const NEXT = step('a b c d', '', undefined);
  const MISS_B = { step: NEXT, answer: { key: 'b', outcome: 'wrong' as const } };
  it.each([
    ['a saved answer', MISS_B, true, 'a c d b*', NEXT, []],
    ['a failed answer keeps the selection', MISS_B, false, 'a b c d', before.step, []],
    ['a defer', { step: NEXT, defer: 'd' }, undefined, 'a b c d', NEXT, ['d']],
    ['a plain step', { step: NEXT }, undefined, 'a b c d', NEXT, []],
  ] as [string, TapResult, boolean | undefined, string, MatchStep, string[]][])(
    '%s',
    (_, result, saved, list, want, deferred) => {
      const after = applyTapResult(before, result, saved);
      expect([pending(after.session), after.step, after.deferred]).toEqual([list, want, deferred]);
    },
  );

  // worked example: a 5-card board, a tapped with b's back first, then every pair matched
  it('plays a whole board with one miss', () => {
    const cards = deck('a b c d e');
    let state = runner('a b c d e', step('a b c d e'));
    const log: string[] = [];
    for (const [f, b] of ['ab', 'aa', 'bb', 'cc', 'dd', 'ee']) {
      state = applyTapResult(state, tapTile(state.step, state.session, cards, tile(`F${f}`)), true);
      const result = tapTile(state.step, state.session, cards, tile(`B${b}`));
      log.push(effect(result));
      state = applyTapResult(state, result, true);
    }
    expect(log).toEqual([
      'a wrong',
      '-',
      'b recognised',
      'c recognised',
      'd recognised',
      'defer e',
    ]);
    expect([pending(state.session), state.deferred]).toEqual(['e a*', ['e']]);
    expect(boardDone(state.step)).toBe(true);
    // plan Step 2: then no board: the deferred card and the re-ask play as flip cards
    expect(nextBoard(state.session, cards, state.deferred)).toEqual([]);
  });
});
