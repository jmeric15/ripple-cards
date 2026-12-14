import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { gradeReady, RoundView, type Step } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Sources: plan.md:46-56 (step 1b: Step.revealedAt, gradeReady(step, now) true once
// now - revealedAt >= FLIP_MS; only FlipCardView's onAnswer is wrapped; choice fallback and a
// matching round's flip tail reach it; typing/choice Next untouched), plan.md:63 (motion.flip is
// 400ms, so FLIP_MS = 400), decisions.md R2-1/R2-2 (guard only on FlipCardView's onAnswer; a
// RoundView-level test).
const T = Date.UTC(2026, 11, 14, 9);
const FLIP_MS = 400; // plan.md:63 "motion.flip = '400ms'"; plan.md:48 FLIP_MS = parseInt(motion.flip)
const SHOWN: Step = { revealed: false, shownAt: T - 5000 };
const REVEALED: Step = { ...SHOWN, revealed: true, revealedAt: T };

describe('gradeReady (plan.md:47-48, 54-55)', () => {
  it.each([
    ['at the reveal', T, false],
    ['1ms before the turn ends', T + FLIP_MS - 1, false],
    ['when the turn ends', T + FLIP_MS, true],
    ['well after', T + 10_000, true],
  ])('%s → %s', (_, now, ready) => {
    expect(gradeReady(REVEALED, now)).toBe(ready);
  });

  // plan.md:55 "undefined revealedAt → false"
  it('is false while revealedAt is undefined', () => {
    expect(gradeReady({ ...SHOWN, revealed: true }, T + 10_000)).toBe(false);
  });
});

const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}`, tags: [], archived: false, createdAt: 1 },
});
const A = card('a');
const SESSION: Session = {
  pending: [A, card('b')].map((c) => ({ card: c, reask: false })),
  missed: 0,
};
const POOL3 = ['back-a', 'back-b', 'back-c'];
const POOL4 = [...POOL3, 'back-d'];
type Props = Parameters<typeof RoundView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{
    session: SESSION,
    total: 2,
    started: { at: 0, cards: 0 },
    dayKey: '2026-12-14',
    pool: POOL3,
    game: 'choice',
  },
  ...{ step: REVEALED, onReveal: () => {}, onPick: () => {}, onSubmit: () => {} },
  ...{ onAnswer: () => {}, onExit: () => {}, ...overrides },
});
const press = (overrides: Partial<Props>, label: string) => {
  const button = buttons(RoundView(props(overrides))).find((b) => text(b).trim() === label);
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};

describe('RoundView ignores a grade before the card has turned (plan.md:49-56)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // plan.md:7-8, 49-50: the choice fallback (pool of 3), game 'flip' (small deck) and a matching
  // round's flip tail (no board) all render FlipCardView through the wrapped onAnswer.
  const FLIP_ROUNDS: [string, Partial<Props>][] = [
    ['multiple choice with a small deck', { game: 'choice' }],
    ["game 'flip'", { game: 'flip' }],
    ["a matching round's flip tail", { game: 'matching' }],
  ];

  // plan.md:55-56 "reveal at t, 'Knew it' at t+100 → no onAnswer, at t+400 → onAnswer('right')"
  it.each(FLIP_ROUNDS)('%s: Knew it at t+100 is ignored, at t+400 answers right', (_, round) => {
    const onAnswer = vi.fn();
    vi.setSystemTime(T + 100);
    press({ ...round, onAnswer }, 'Knew it');
    expect(onAnswer.mock.calls).toEqual([]);
    vi.setSystemTime(T + FLIP_MS);
    press({ ...round, onAnswer }, 'Knew it');
    expect(onAnswer.mock.calls).toEqual([['right']]);
  });

  // plan.md:52-53 "a double tap on Show answer can't land on 'Didn't know'/'Knew it' mid-turn"
  it("Didn't know mid-turn is ignored, and answers wrong once the card has turned", () => {
    const onAnswer = vi.fn();
    vi.setSystemTime(T + 1);
    press({ onAnswer }, "Didn't know");
    vi.setSystemTime(T + FLIP_MS + 1);
    press({ onAnswer }, "Didn't know");
    expect(onAnswer.mock.calls).toEqual([['wrong']]);
  });

  // plan.md:50-51 "typing/choice Next are untouched, as their steps never set revealedAt"
  it("multiple choice's Next still answers at once (no revealedAt)", () => {
    const onAnswer = vi.fn();
    vi.setSystemTime(T);
    const picked: Step = { revealed: false, shownAt: T - 1000, pick: { index: 0, at: T - 500 } };
    press({ pool: POOL4, step: picked, onAnswer }, 'Next');
    expect(onAnswer.mock.calls).toHaveLength(1);
  });

  it("typing's Next still answers at once (no revealedAt)", () => {
    const onAnswer = vi.fn();
    vi.setSystemTime(T);
    const typed: Step = { revealed: false, shownAt: T, typed: { text: 'x', result: 'wrong' } };
    press({ game: 'typing', step: typed, onAnswer }, 'Next');
    expect(onAnswer.mock.calls).toEqual([['wrong']]);
  });
});
