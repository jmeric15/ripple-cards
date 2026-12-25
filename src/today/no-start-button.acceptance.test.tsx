import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { deck, keys, props, ready } from './fixtures';
import { levelRounds, nowRound, ROUND_NAMES, type TodayRound } from './rounds';
import { buttons, byClass, classes, spoken, type ButtonNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 14.3b-2 "The big Start button goes" (plan.md v2 step 1). request.md:30-31: the user
// deleted the big Start button from the mock-up; request.md:42-44: drop it; the milestone plan
// :231-232: a row does the button's job. Each test's source line is in acceptance/index.md.

type Ready = Extract<TodayState, { status: 'ready' }>;
const CARDS = deck(30);
const FRESH = ready(CARDS) as Ready;
const [RECOGNISE, SORT] = levelRounds(FRESH.day!, CARDS);
// 4 of Sort's cards answered; Recognise, the round before it, untouched.
const SORT_PART = ready(
  CARDS,
  SORT.cards.slice(0, 4).map((c) => c.key),
);
const COMPLETE = ready(CARDS, keys(30));
const NOTHING_DUE = { ...FRESH, cards: deck(5), day: (ready([]) as Ready).day };

const view = (state: TodayState, onStart: (index: number) => void = () => {}) =>
  TodayView({ ...props(state), onStart });
// M14 14.3b-3: what VoiceOver reads, so a row button's aria-hidden mark doesn't lead its name.
const nameOf = (b: ButtonNode) => (b.props as { 'aria-label'?: string })['aria-label'] ?? spoken(b);
/** The names of the buttons in `node` that read "Start …" or "Continue …", sorted. */
const starters = (node: ComponentChildren) =>
  buttons(node)
    .map(nameOf)
    .filter((name) => /^(Start|Continue)\b/.test(name))
    .sort();

describe('no Start or Continue button outside the rows (plan step 1)', () => {
  it.each([
    ['an open', FRESH],
    ['a part-done', SORT_PART],
    ['a Day complete', COMPLETE],
    ['a Nothing-due', NOTHING_DUE],
  ])('on %s day', (_, state) => {
    const tree = view(state);
    expect(starters(tree)).toEqual(starters(byClass(tree, 'round-list')));
  });
});

describe('the coral node opens the round to do now (plan step 1, r1-8)', () => {
  /** The buttons that start round `index` when clicked, each clicked in turn. */
  const openers = (state: TodayState, index: number) => {
    let started: number | undefined;
    const all = buttons(view(state, (i) => void (started = i)));
    return all.filter((b) => {
      started = undefined;
      b.props.onClick?.();
      return started === index;
    });
  };

  it('the part-done fixture day is Recognise then Sort', () => {
    const names = [RECOGNISE, SORT].map((r) => ROUND_NAMES[r.level]);
    expect(names).toEqual(['Recognise', 'Sort']);
  });

  it.each([
    ['a fresh day', 0, FRESH],
    ['Sort part-done, Recognise untouched', 1, SORT_PART],
  ])('%s: only the coral node starts round %i', (_, index, state) => {
    const found = openers(state, index);
    expect(found).toHaveLength(1);
    expect(classes(found[0])).toContain('round-row__button--now'); // M14 14.3b-3: the row is the button
  });
});

const round = (done: number, total = 10): TodayRound => ({
  ...{ stages: [], cards: [], done, total, right: done },
  ...{ complete: done === total, estimate: 0 },
});
const [OPEN, PART, DONE] = [round(0), round(4), round(10)];

describe('nowRound: the index of the round to do now (plan step 1)', () => {
  it.each([
    ['none started: 0, not dropped as falsy', [OPEN, OPEN, OPEN], 0],
    ['the first part-done round', [DONE, PART, PART], 1],
    ['a part-done round after an untouched one', [OPEN, PART, OPEN], 1],
    ['else the first not done', [DONE, DONE, OPEN], 2],
    ['none once all are done', [DONE, DONE], undefined],
    ['none on a day with no rounds', [], undefined],
  ])('%s', (_, rounds, expected) => {
    expect(nowRound(rounds)).toBe(expected);
  });
});
