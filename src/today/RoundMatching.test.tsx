import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { backOrder, type MatchStep } from './matching';
import { Round, RoundView } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Sources: plan.md Step 5 (RoundView with game 'matching' renders MatchBoardView from the step
// while a board is active; then the pending items — deferred cards and re-asks — play as flip
// cards; the status line from `last`; a save error shows) and Step 2 (backs in backOrder).
const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = 'abcde'.split('').map(card);
const session = (list: string): Session => ({
  pending: list.split(' ').map((w) => ({ card: card(w[0]), reask: w.endsWith('*') })),
  missed: 0,
});
// A 1 + 3 board: d scores; a, b and c are fillers (nothing pending).
const BOARD: MatchStep = { board: ['d', 'a', 'b', 'c'], matched: [] };
type Props = Parameters<typeof RoundView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{ session: session('d e'), dayKey: DAY_KEY, pool: ['back-a', 'back-b'], game: 'matching' },
  total: 5,
  started: { at: 0, cards: 0 },
  ...{ step: { revealed: false }, onReveal: () => {}, onPick: () => {} },
  ...{
    onSubmit: () => {},
    onPlace: () => {},
    onRemove: () => {},
    onCheck: () => {},
    onAnswer: () => {},
    onGrade: () => {},
    onExit: () => {},
    ...overrides,
  },
});
const board = (step: MatchStep, onTap = () => {}) => ({
  ...{ step, cards: CARDS, onTap, onNext() {} },
  nextLabel: 'Next board',
});
const ON_BOARD = { matching: board(BOARD) };
const html = (o: Partial<Props>) => renderToString(<RoundView {...props(o)} />);
const shown = (o: Partial<Props>) =>
  html(o)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
// The header's close button comes first; these tests are about the board's tiles.
const labels = (o: Partial<Props>) =>
  buttons(RoundView(props(o)))
    .map((b) => text(b).trim())
    .filter((label) => label !== 'Stop');

describe('RoundView, matching', () => {
  // plan Step 5: the board, fillers included, from the round's cards; backs in backOrder
  it('shows the board while one is active', () => {
    const backs = backOrder(BOARD.board, DAY_KEY).map((k) => `back-${k}`);
    expect(labels(ON_BOARD).slice(0, 8)).toEqual([
      ...['front-d', 'front-a', 'front-b', 'front-c'],
      ...backs,
    ]);
    expect(shown(ON_BOARD)).toContain('Tap a word, then its match.');
    expect(shown(ON_BOARD)).not.toContain('Show answer');
    // plan Step 5: "the status line from `last`"
    expect(shown({ matching: board({ ...BOARD, last: 'miss' }) })).toContain(
      'Not a pair — try again',
    );
  });

  // plan Step 5: when no board is left, "the remaining pending items (deferred cards first pass —
  // scoring — and re-asks) play as flip cards"
  it.each([
    ['a deferred card', 'd a*', 'front-d'],
    ['a re-ask', 'a*', 'front-a'],
  ])('plays %s as a flip card once the boards are done', (_, list, front) => {
    const page = shown({ session: session(list) });
    expect(page).toContain(front);
    expect(page).toContain('Show answer');
    expect(page).not.toContain('Tap a word');
  });

  // plan Step 5: every tap goes to the runner's handler
  it('passes taps on', () => {
    const onTap = vi.fn();
    // [0] is the header's close button; [1] is the first tile.
    buttons(RoundView(props({ matching: board(BOARD, onTap) })))[1].props.onClick?.();
    expect(onTap.mock.calls).toEqual([[{ side: 'front', key: 'd' }]]);
  });
});

// plan Step 5: Round holds a RunnerState and starts on nextBoard — a fresh 5-card round's board
it('Round starts a matching round on its first board', () => {
  const day: DayRecord = { day: DAY_KEY, reviews: 'abcde'.split(''), newCards: [], answered: {} };
  const page = renderToString(
    <Round day={day} live={CARDS} pool={[]} game="matching" onExit={() => {}} />,
  );
  expect(page).toContain('Tap a word, then its match.');
  expect(CARDS.every((c) => page.includes(c.front) && page.includes(c.back))).toBe(true);
});
