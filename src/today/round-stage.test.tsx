import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { keyframes, parse, splitReducedMotion, values } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import type { MatchStep } from './matching';
import * as RoundModule from './Round';
import { exitReady, introReady, Round, RoundView, roundFocus, withTyped, type Step } from './Round';
import type { Session } from './session';

// Acceptance, plan.md Step 2 (stage and question transition), plan.md:21-25.
// request.md:71 "motion: screen and card transitions"; request.md:73 "layout jumps";
// request.md:81 "Animate only transform and opacity ... a still alternative for every animation";
// request.md:98 "round shell (... fixed stage ... question transition)".

const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(card);
const session = (...items: [StoredCard, boolean][]): Session => ({
  pending: items.map(([c, reask]) => ({ card: c, reask })),
  missed: 0,
});
const POOL = ['back-a', 'back-b', 'back-c', 'back-d'];
const FRESH: Step = { revealed: false };
const BOARD: MatchStep = { board: ['a', 'b', 'c', 'd'], matched: [] };

type QuestionKey = (s: Session, match: { step: MatchStep } | undefined) => string | undefined;
const questionKey = (s: Session, match?: { step: MatchStep }) => {
  const fn = (RoundModule as unknown as { questionKey?: QuestionKey }).questionKey;
  expect(fn, 'Round.tsx exports questionKey').toBeTypeOf('function');
  return (fn as QuestionKey)(s, match);
};

describe('questionKey (plan.md:22)', () => {
  // plan.md:22 returns `q|<card>|<reask>` or `board|<ids>` (or undefined when done)
  it.each<[string, Session, { step: MatchStep } | undefined, string | undefined]>([
    ['a first-pass question', session([A, false], [B, false]), undefined, 'q|a|false'],
    ['a re-ask', session([A, true]), undefined, 'q|a|true'],
    ['a board', session([A, false], [B, false]), { step: BOARD }, 'board|a b c d'],
    ['a done round', { pending: [], missed: 0 }, undefined, undefined],
  ])('%s', (_, s, match, want) => {
    expect(questionKey(s, match)).toBe(want);
  });

  // plan.md:22 "roundFocus builds its keys from it (one source)"
  it('roundFocus keys start from questionKey', () => {
    const s = session([A, false]);
    expect(roundFocus(s, FRESH, undefined).key).toBe(questionKey(s));
    expect(roundFocus(s, { ...FRESH, revealed: true }, undefined).key).toBe(
      `${questionKey(s)}|revealed`,
    );
    expect(roundFocus(s, FRESH, { step: BOARD }).key).toBe(questionKey(s, { step: BOARD }));
  });
});

type Props = Parameters<typeof RoundView>[0];
type Extra = Partial<Props> & { total?: number };
const props = (overrides: Extra): Props =>
  ({
    session: session([A, false], [B, false]),
    total: 2,
    started: { at: 0, cards: 0 },
    dayKey: DAY_KEY,
    pool: POOL,
    game: 'choice',
    step: FRESH,
    onReveal: () => {},
    onPick: () => {},
    onSubmit: () => {},
    onAnswer: () => {},
    onGrade: () => {},
    onExit: () => {},
    ...overrides,
  }) as Props;
const matching = (step: MatchStep) => ({
  step,
  cards: [A, B, C, D],
  onTap: () => {},
  onNext: () => {},
  nextLabel: 'Next board',
});

type Node = VNode<{ class?: string; children?: unknown }>;
const classes = (n: Node) => String(n.props.class ?? '').split(/\s+/);
/** Every host element in RoundView's own (shallow) tree with this class; components unexpanded. */
const find = (node: unknown, cls: string): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap((n) => find(n, cls));
  const vnode = node as Node;
  const here = typeof vnode.type === 'string' && classes(vnode).includes(cls) ? [vnode] : [];
  return [...here, ...find(vnode.props.children, cls)];
};
const stage = (o: Extra) => {
  const found = find(RoundView(props(o)), 'round-stage');
  expect(found, 'one div.round-stage').toHaveLength(1);
  expect(found[0].type).toBe('div');
  return found[0];
};
const stageKey = (o: Extra) => stage(o).key;

describe('.round-stage (plan.md:23, :25)', () => {
  // plan.md:23 "div.round-stage keyed by questionKey, with class question-enter"
  it('is keyed by questionKey and carries question-enter', () => {
    const s = session([A, false], [B, false]);
    const found = stage({ session: s });
    expect(found.key).toBe(questionKey(s));
    expect(classes(found)).toContain('question-enter');
  });

  // plan.md:25 "the same across a pick, a typed answer, a matching tap and an error"
  it.each<[string, Extra, Extra]>([
    [
      'a pick',
      { game: 'choice' },
      { game: 'choice', step: { ...FRESH, pick: { index: 1, right: true } } },
    ],
    ['a typed answer', { game: 'typing' }, { game: 'typing', step: withTyped(FRESH, 'x', A, 0) }],
    ['a reveal', { game: 'flip' }, { game: 'flip', step: { ...FRESH, revealed: true } }],
    [
      'a matching tap',
      { game: 'matching', matching: matching(BOARD) },
      {
        game: 'matching',
        matching: matching({ ...BOARD, matched: ['a'], selected: { side: 'front', key: 'b' } }),
      },
    ],
    ['an error (failed save)', {}, { error: 'Could not save: disk full' }],
  ])('keeps its key across %s', (_, before, after) => {
    expect(stageKey(before)).toBeDefined();
    expect(stageKey(after)).toBe(stageKey(before));
  });

  // plan.md:25 "different after the head changes and on a re-ask of the same card"; plan.md:23
  // the board's key "only changes per board"
  it.each<[string, Extra, Extra]>([
    ['the head changes', {}, { session: session([B, false]) }],
    ['a re-ask of the same card', {}, { session: session([A, true]) }],
    [
      'a new board',
      { game: 'matching', matching: matching(BOARD) },
      { game: 'matching', matching: matching({ board: ['b', 'c'], matched: [] }) },
    ],
  ])('changes its key when %s', (_, before, after) => {
    expect(stageKey(before)).toBeDefined();
    expect(stageKey(after)).not.toBe(stageKey(before));
  });
});

describe('round root (plan.md:24)', () => {
  // plan.md:24 "the round's root div (Round.tsx:333, given class round-root)"
  it("Round's root div has class round-root", () => {
    const day: DayRecord = { day: DAY_KEY, reviews: ['a'], newCards: [], answered: {} };
    const page = renderToString(
      <Round day={day} live={[A]} pool={POOL} game="choice" onExit={() => {}} />,
    );
    expect(page).toMatch(/^<div class="(?:[^"]* )?round-root\b/);
  });
});

describe('flex chain CSS (plan.md:24)', () => {
  const rules = parse(splitReducedMotion(stylesheets()).outside);
  const last = (sel: string, prop: string) => values(rules, sel, prop).at(-1);
  const FLEX_ONE = /^1(\s+1(\s+(0|0%|0px|auto))?)?$/;

  // plan.md:24 "#app gets box-sizing: border-box; min-height: 100dvh; display: flex;
  // flex-direction: column"
  it('#app is a full-height border-box flex column', () => {
    expect(last('#app', 'box-sizing')).toBe('border-box');
    expect(last('#app', 'min-height')).toBe('100dvh');
    expect(last('#app', 'display')).toBe('flex');
    expect(last('#app', 'flex-direction')).toBe('column');
  });

  // plan.md:24 main "plus width: 100%, keeping max-width: 32rem and margin: 0 auto"
  it('main fills the width, keeps its max width and centring, and grows', () => {
    expect(last('main', 'width')).toBe('100%');
    expect(last('main', 'max-width')).toBe('32rem');
    expect(last('main', 'margin')).toBe('0 auto');
    expect(last('main', 'flex')).toMatch(FLEX_ONE);
  });

  // plan.md:24 main, .screens, .screen and .round-root "each become flex: 1 flex columns"
  it.each(['main', '.screens', '.screen', '.round-root'])('%s is a growing flex column', (sel) => {
    expect(last(sel, 'flex'), `${sel} flex`).toMatch(FLEX_ONE);
    expect(last(sel, 'display'), `${sel} display`).toBe('flex');
    expect(last(sel, 'flex-direction'), `${sel} flex-direction`).toBe('column');
  });

  // plan.md:24 ".round takes flex: 1, and .round-stage takes flex: 1"
  it.each(['.round', '.round-stage'])('%s grows (flex: 1)', (sel) => {
    expect(last(sel, 'flex'), `${sel} flex`).toMatch(FLEX_ONE);
  });
});

describe('question transition CSS (plan.md:23)', () => {
  const { outside, reduced } = splitReducedMotion(stylesheets());
  const animationName = () => {
    const anim = values(parse(outside), '.question-enter', 'animation').at(-1) ?? '';
    const named = [...keyframes(outside).keys()].find((k) => anim.split(/\s+/).includes(k));
    expect(named, `.question-enter animation "${anim}" names a @keyframes`).toBeDefined();
    return named as string;
  };

  // plan.md:23 "keyframes: from opacity 0, translateX(24px)"; request.md:81 transform/opacity only
  it('.question-enter slides in with transform and opacity only', () => {
    const name = animationName();
    expect(new Set(keyframes(outside).get(name))).toEqual(new Set(['opacity', 'transform']));
    const block = outside.slice(outside.indexOf(`@keyframes ${name}`));
    const from = block.match(/(?:from|0%)\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(from).toMatch(/opacity\s*:\s*0\s*(;|$)/);
    expect(from).toMatch(/transform\s*:\s*translateX\(24px\)/);
  });

  // plan.md:23 "Under Reduce Motion .question-enter { animation: none }"; request.md:81
  it('Reduce Motion stops the slide', () => {
    expect(values(parse(reduced), '.question-enter', 'animation')).toContain('none');
  });
});

describe('introReady', () => {
  // Code round 1: Got it waits out the card's slide-in (motion.base, 240 ms).
  it.each([
    [0, false],
    [239, false],
    [240, true],
    [5_000, true],
  ])('%i ms after the card appeared → %s', (elapsed, ready) => {
    expect(introReady(1_000, 1_000 + elapsed)).toBe(ready);
  });
});

// Code review r1 #1 (6.9): a right answer on the last card can move on just as Next is tapped, and
// Round done's Back sits where Next was.
describe('exitReady', () => {
  const card = { key: 'k', front: 'f', back: 'b', tags: [], archived: false, createdAt: 1 };
  const LEFT: Session = { pending: [{ card, reask: false }], missed: 0 };
  const DONE: Session = { pending: [], missed: 0 };

  it.each([
    [LEFT, 0, true],
    [DONE, 0, false],
    [DONE, 239, false],
    [DONE, 240, true],
  ])('session %#, %i ms after Round done showed: %s', (session, elapsed, ready) => {
    expect(exitReady(session, 1_000, 1_000 + elapsed)).toBe(ready);
  });
});
