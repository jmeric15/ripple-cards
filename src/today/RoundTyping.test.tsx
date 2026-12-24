import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, RoundView, withTyped } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';
import { TypeCardView } from './TypeCardView';

// Sources: plan.md Step 4 (Round/RoundView get game; 'typing' → TypeCardView keyed per question,
// a re-ask too; Step.typed = { text, result }; Next answers typed.result; no slow rule; otherwise
// questionFor as now, flip for a small deck); request.md "a one-edit typo … → Hard".
const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const [A, B] = [card('a'), card('b')];
const POOL4 = ['back-a', 'back-b', 'back-c', 'back-d'];
const POOL3 = POOL4.slice(0, 3);
const session = (...items: [StoredCard, boolean][]): Session => ({
  pending: items.map(([c, reask]) => ({ card: c, reask })),
  missed: 0,
});

type Props = Parameters<typeof RoundView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{ session: session([A, false], [B, false]), dayKey: DAY_KEY, pool: POOL4, game: 'typing' },
  total: 2,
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
const html = (o: Partial<Props>) => renderToString(<RoundView {...props(o)} />);
const click = (o: Partial<Props>, label: RegExp) => {
  const button = buttons(RoundView(props(o))).find((b) => label.test(text(b)));
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};

// The TypeCardView vnode RoundView returns (not expanded), to read its key.
const findTypeCard = (node: ComponentChildren): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(findTypeCard).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === TypeCardView) return vnode;
  return typeof vnode.type === 'string' ? findTypeCard(vnode.props.children) : undefined;
};
const keyFor = (s: Session) => findTypeCard(RoundView(props({ session: s })))?.key;

// What each game renders: a text input, the options group, or the flip card's reveal button.
const MARK: Record<string, string> = {
  type: '<input',
  choice: 'role="group"',
  flip: 'Show answer',
};

describe('RoundView game', () => {
  // plan Step 4: "'typing' → TypeCardView" (typing needs no distractors, so a 3-back pool types
  // too); "otherwise questionFor as now (choice, or flip for a small deck)"
  it.each([
    ['typing, 4 backs', 'typing', POOL4, 'type'],
    ['typing, 3 backs', 'typing', POOL3, 'type'],
    ['choice, 4 backs', 'choice', POOL4, 'choice'],
    ['choice, 3 backs still flips', 'choice', POOL3, 'flip'],
  ] as const)('%s → %s', (_, game, pool, want) => {
    const page = html({ game, pool });
    expect(page).toContain('front-a');
    expect(Object.keys(MARK).filter((k) => page.includes(MARK[k]))).toEqual([want]);
  });

  // plan Step 4: "Next answers typed.result"; no slow rule, so a minute's typing still counts right
  it.each(['right', 'typo', 'wrong'] as const)('Next after a %s answer answers it', (result) => {
    const onAnswer = vi.fn();
    const step = { revealed: false, typed: { text: 'x', result } };
    click({ step, onAnswer }, /Next/);
    expect(onAnswer.mock.calls).toEqual([[result]]);
  });

  // plan Step 4: key={`${card.key}|${reask}`} "so each question (a re-ask too) mounts a fresh,
  // empty input"; the same question keeps its key across renders
  it('keys the TypeCardView per question, a re-ask included, and stably', () => {
    const keys = [session([A, false]), session([A, true]), session([B, false])].map(keyFor);
    expect(new Set(keys).size).toBe(3);
    expect(keyFor(session([A, false]))).toBe(keys[0]);
  });
});

// plan Step 4: "TodayScreen passes running.round.game" into Round, which hands it to RoundView
it('Round plays the game it is given', () => {
  const day: DayRecord = { day: DAY_KEY, reviews: ['a', 'b'], newCards: [], answered: {} };
  const page = (game: 'typing' | 'choice') =>
    renderToString(<Round day={day} live={[A, B]} pool={POOL4} game={game} onExit={() => {}} />);
  expect(page('typing')).toContain('<input');
  expect(page('choice')).not.toContain('<input');
});

// code review round 1: Round records the first typed answer, checked against the card's back
describe('withTyped', () => {
  const step = { revealed: false };
  it.each([
    ['the back', 'back-a', 'right'],
    ['a slip in it', 'bakc-a', 'typo'],
    ['the front', 'front-a', 'wrong'],
  ] as const)('typing %s → %s', (_, typed, result) => {
    expect(withTyped(step, typed, A, 0).typed).toEqual({ text: typed, result });
  });

  it('keeps the first answer', () => {
    const once = withTyped(step, 'back-a', A, 0);
    expect(withTyped(once, 'nonsense', A, 0)).toBe(once);
  });
});
