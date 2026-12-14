import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';
import { FlipCardView } from './FlipCardView';
import { hasNextBoard } from './matching';
import { MatchBoardView } from './MatchBoardView';
import { RoundView, roundFocus, type Step } from './Round';
import type { Session } from './session';
import { TypeCardView } from './TypeCardView';

// Sources: plan.md:26-44 (Round's focus key and selector; Next described by the result line;
// "Continue"), :78-83 (step 2).
const words = (list: string) => list.split(' ').filter(Boolean);
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}`, tags: [], archived: false, createdAt: 1 },
});
const CARDS = words('a b c d').map(card);
const session = (list: string): Session => ({
  pending: words(list).map((w) => ({ card: card(w[0]), reask: w.endsWith('*') })),
  missed: 0,
});
const board = (keys: string, matched = '') => ({
  step: { board: words(keys), matched: words(matched) },
  deferred: [],
});
const FRESH: Step = { revealed: false, shownAt: 0 };
const TYPED: Step = { ...FRESH, typed: { text: 'x', result: 'wrong' } };
const PICKED: Step = { ...FRESH, pick: { index: 0, at: 1 } };
const REVEALED: Step = { ...FRESH, revealed: true };
const [QUESTION, NEXT] = ['[data-focus="question"]', '[data-focus="next"]'];

describe('roundFocus', () => {
  // plan.md:28-36 question, answered (typed or picked), round done
  it.each([
    ['a question', 'a b', FRESH, 'q|a|false', QUESTION],
    ['a re-ask', 'a*', FRESH, 'q|a|true', QUESTION],
    ['a typed answer', 'a', TYPED, 'q|a|false|answered', NEXT],
    ['a pick', 'a', PICKED, 'q|a|false|answered', NEXT],
    // Gate 1 answer 3: a revealed flip card targets its answer
    ['a revealed flip card', 'a', REVEALED, 'q|a|false|revealed', '[data-focus="answer"]'],
    ['round done', '', FRESH, 'done', '[data-focus="done"]'],
  ] as const)('%s', (_, list, step, key, selector) => {
    expect(roundFocus(session(list), step, undefined)).toEqual({ key, selector });
  });

  // plan.md:32-35 a board: key from its keys, kept while pairs match; "|done" once all match
  it('keys a board by its cards, not by its matches', () => {
    const start = roundFocus(session('a b c d'), FRESH, board('a b c d'));
    expect(start.key).toMatch(/^board\|/);
    expect(start.selector).toBe('[data-focus="board"]');
    expect(roundFocus(session('b c d'), FRESH, board('a b c d', 'a')).key).toBe(start.key);
    expect(roundFocus(session('c d e f'), FRESH, board('c d e f')).key).not.toBe(start.key);
    const done = roundFocus(session('e'), FRESH, board('a b c d', 'a b c d'));
    expect(done).toEqual({ key: `${start.key}|done`, selector: NEXT });
    // No board left: the rest play as flip cards (Round passes no board then).
    expect(roundFocus(session('a*'), FRESH, board('')).key).toBe('q|a|true');
  });
});

// The opening tag of the element whose text starts with `text`.
const openTag = (html: string, text: string) =>
  new RegExp(`<[a-z0-9]+\\b[^<>]*>\\s*${text}`).exec(html)?.[0] ?? '';
const marked = (tag: string, focus: string) =>
  tag.includes(`data-focus="${focus}"`) && tag.includes('tabindex="-1"');
const render = (view: unknown, props: object) => renderToString(h(view as never, props as never));
const A = CARDS[0];
const CHOICE = { card: A, options: ['back-a', 'b', 'c', 'd'], answer: 0 };
const DONE_BOARD = { board: words('a b c d'), matched: words('a b c d') };
const ROUND = { dayKey: '2026-12-13', pool: [], step: FRESH, started: { at: 0, cards: 0 } };

// plan.md:28-30, 39-41, 80-81 the front is the question target; once answered, Next is the
// target and is described by the result line #answer-status
it.each([
  ['flip', FlipCardView, { card: A, revealed: false }, undefined],
  ['typing', TypeCardView, { card: A }, { card: A, typed: { text: 'x', result: 'wrong' } }],
  ['choice', ChoiceCardView, CHOICE, { ...CHOICE, picked: 1 }],
])('%s card markers', (_, view, before, after) => {
  expect(marked(openTag(render(view, before), 'front-a'), 'question')).toBe(true);
  if (!after) return;
  const html = render(view, after);
  expect(openTag(html, 'Next')).toMatch(/^<button\b(?=[^>]*data-focus="next")/);
  expect(openTag(html, 'Next')).toContain('aria-describedby="answer-status"');
  // The result line leads with its decorative icon, then the words.
  expect(html).toMatch(/<p\b[^>]*id="answer-status"[^>]*><svg\b[\s\S]*?<\/svg>Not quite/);
});

// plan.md:32-36, 42-44, 81-83 the board line; the label MatchBoardView is given, via RoundView
it.each(['Next board', 'Continue'])('a finished board offers "%s" as its target', (label) => {
  const board = render(MatchBoardView, {
    ...DONE_BOARD,
    fronts: CARDS,
    backs: CARDS,
    nextLabel: label,
  });
  expect(marked(openTag(board, 'Tap a word'), 'board')).toBe(true);
  expect(openTag(board, label)).toMatch(/^<button\b[^>]*data-focus="next"/);
  const matching = { step: DONE_BOARD, cards: CARDS, nextLabel: label };
  const round = render(RoundView, { ...ROUND, game: 'matching', session: session('e'), matching });
  expect(openTag(round, label)).toMatch(/^<button\b/);
});

// Gate 1 answer 3: the revealed back is the answer target
it('marks the revealed answer of a flip card', () => {
  const html = render(FlipCardView, { card: A, revealed: true });
  expect(marked(openTag(html, 'back-a'), 'answer')).toBe(true);
});

// Gate 1 answer 2: true iff nextBoard would give a board, so Round shows "Next board", else
// "Continue" (plan.md:42-44)
it.each([
  ['first-pass cards left', 'a b', [], true],
  ['only re-asks left', 'a* b*', [], false],
  ['the only first-pass card deferred', 'a b*', ['a'], false],
  ['nothing left', '', [], false],
])('hasNextBoard: %s', (_, list, deferred, expected) => {
  expect(hasNextBoard(session(list), CARDS, deferred)).toBe(expected);
});

// plan.md:36, 81 Round done's h2 is the target
it('marks Round done', () => {
  const done = render(RoundView, { ...ROUND, game: 'flip', session: session('') });
  expect(marked(openTag(done, 'Round done'), 'done')).toBe(true);
});
