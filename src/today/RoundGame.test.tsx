import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { questionFor } from './choice';
import { Round, RoundView } from './Round';
import { roundAt } from './rounds';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Sources: plan.md Step 3 (RoundView picks the game by the pool; Step = { revealed, shownAt,
// pick?: { index, at } }; Next answers choiceOutcome(pick.index === answer, pick.at − shownAt);
// seed `${day.day}|${head.card.key}`; a save error keeps the step; roundAt's pool is the whole
// active deck); request.md "with fewer [than 4 cards], the round falls back to a flip card".
const NOW = Date.UTC(2026, 2, 10, 9);
const DAY_KEY = '2026-03-10';
const card = (key: string, archived = false): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived, createdAt: 1 },
});
const deck = (keys: string) => keys.split('').map((k) => card(k));
const A = card('a');
const POOL4 = ['back-a', 'back-b', 'back-c', 'back-d'];
const session = (...items: [StoredCard, boolean][]): Session => ({
  pending: items.map(([c, reask]) => ({ card: c, reask })),
  missed: 0,
});
// The plan fixes the seed and that the answer is the right option's index (choice.ts, #13).
const question = (reask: boolean) => {
  const q = questionFor(A, POOL4, `${DAY_KEY}|a`, reask);
  if (q.kind !== 'choice') throw new Error('expected a choice question');
  return q;
};

type Props = Parameters<typeof RoundView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{
    session: session([A, false], [card('b'), false]),
    dayKey: DAY_KEY,
    pool: POOL4,
    game: 'choice',
    total: 2,
    started: { at: 0, cards: 0 },
  },
  ...{ step: { revealed: false, shownAt: NOW }, onReveal: () => {}, onPick: () => {} },
  ...{ onSubmit: () => {}, onAnswer: () => {}, onGrade: () => {}, onExit: () => {}, ...overrides },
});
const html = (o: Partial<Props>) => renderToString(<RoundView {...props(o)} />);

// The header's close button comes first; these tests are about the question's own buttons.
const all = (o: Partial<Props>) => buttons(RoundView(props(o))).filter((b) => text(b) !== 'Stop');
const options = (o: Partial<Props>) => all(o).slice(0, 4); // the options come first in DOM order
const click = (o: Partial<Props>, label: RegExp) => {
  const button = all(o).find((b) => label.test(text(b)));
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};

describe('RoundView', () => {
  // plan Step 3: "RoundView renders choice for a 4-back pool and flip for 3"
  it.each([
    ['4 backs → multiple choice', POOL4, true],
    ['3 backs → flip card', POOL4.slice(0, 3), false],
  ])('%s', (_, pool, isChoice) => {
    const page = html({ pool });
    expect(page.includes('role="group"')).toBe(isChoice);
    expect(page.includes('Show answer')).toBe(!isChoice);
    expect(page).toContain('front-a');
  });

  // plan Step 3: the flip game still reveals and answers as before
  it('a flip card reveals, then answers with the user verdict', () => {
    const [onReveal, onGrade] = [vi.fn(), vi.fn()];
    click({ pool: POOL4.slice(0, 3), onReveal }, /Show answer/);
    click(
      { pool: POOL4.slice(0, 3), step: { revealed: true, shownAt: NOW, revealedAt: 0 }, onGrade },
      /Knew/,
    );
    expect([onReveal.mock.calls.length, onGrade.mock.calls]).toEqual([1, [['right']]]);
  });

  // plan Step 3: an option passes its index up; Round stores { index, at }
  // PR 17: onPick also says whether the option is the card's back, for the answer's tone.
  it('an option calls onPick with its index and whether it is the answer', () => {
    const onPick = vi.fn();
    const shown = options({ onPick });
    shown.forEach((option) => option.props.onClick?.());
    const right = shown.map((option) => text(option).includes('back-a'));
    expect(onPick.mock.calls).toEqual(right.map((isAnswer, i) => [i, isAnswer]));
    expect(right.filter(Boolean)).toHaveLength(1);
  });

  // plan Step 3: "on Next it answers choiceOutcome(pick.index === answer, pick.at − shownAt)";
  // plan Step 1: right within 10 000 ms inclusive → right, after → slow, wrong → wrong
  it.each([
    ['wrong at once', false, 1_000, 'wrong'],
    ['wrong and slow', false, 20_000, 'wrong'],
    ['right at exactly 10 s', true, 10_000, 'right'],
    ['right 1 ms after 10 s', true, 10_001, 'slow'],
  ])('Next after a pick %s answers %s', (_, right, elapsed, outcome) => {
    const { answer } = question(false);
    const pick = { index: right ? answer : (answer + 1) % 4, at: NOW + elapsed };
    const onAnswer = vi.fn();
    click({ step: { revealed: false, shownAt: NOW, pick }, onAnswer }, /Next/);
    expect(onAnswer.mock.calls).toEqual([[outcome]]);
  });

  // plan Step 3: options disabled after a pick; "A save error keeps the step (the pick stays
  // shown; Next retries)"
  it.each([undefined, 'Could not save: disk full'])('keeps the pick shown (error: %s)', (error) => {
    const step = {
      revealed: false,
      shownAt: NOW,
      pick: { index: question(false).answer, at: NOW },
    };
    expect(options({ step, error }).every((b) => b.props.disabled)).toBe(true);
    expect(all({ step, error }).some((b) => /Next/.test(text(b)))).toBe(true);
    expect(html({ step, error })).toContain('Correct!');
    expect(html({ step, error }).includes('role="alert"')).toBe(error !== undefined);
  });

  // plan Step 3: "a re-ask shows the same options" — the re-ask question, seeded by day and card
  it('a re-ask shows the options of the re-ask question, in its order', () => {
    const shown = options({ session: session([A, true]) }).map((b) => text(b).trim());
    expect(shown).toEqual(question(true).options);
  });
});

describe('roundAt pool and Round', () => {
  const ready = (queue: string, cards: StoredCard[]) => {
    const day: DayRecord = { day: DAY_KEY, reviews: queue.split(''), newCards: [], answered: {} };
    return { status: 'ready' as const, day, cards, streak: 0 };
  };

  // plan Step 3: "a 12-card deck cut 5+5 (queue of 10) gives round 2 a pool of 12 backs"; the
  // pool is the active deck, so an archived card's back is left out
  it('gives a later round the backs of the whole active deck', () => {
    const cards = [...deck('abcdefghijkl'), card('m', true)];
    const found = roundAt(ready('abcdefghij', cards), 1);
    expect(found?.round.cards.map((c) => c.key).join('')).toBe('fghij');
    expect([...(found?.pool ?? [])].sort()).toEqual(
      'abcdefghijkl'.split('').map((k) => `back-${k}`),
    );
  });

  // plan Step 3: "a round of 3 cards in a 4+-back deck still plays choice"; a 3-back deck flips
  it.each([
    ['a 5-back deck plays choice', 'abcde', true],
    ['a 3-back deck flips', 'abc', false],
  ])('a 3-card round in %s', (_, keys, isChoice) => {
    const found = roundAt(ready('abc', deck(keys)), 0);
    if (!found) throw new Error('expected round 1');
    const { day, round, pool } = found;
    const page = renderToString(
      <Round day={day} live={round.cards} pool={pool} game="choice" onExit={() => {}} />,
    );
    expect(page.includes('role="group"')).toBe(isChoice);
    expect(page.includes('Show answer')).toBe(!isChoice);
  });
});
