import type { ComponentChildren, VNode } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { FlipCardView } from './FlipCardView';
import { text } from './testVnodes';

// Sources: request.md:107 ("11 flip (back face inert and aria-hidden until reveal;
// data-focus="answer" only after reveal; decide whether to reuse AnswerPanel)"); request.md:82
// (focus moves and VoiceOver kept); plan.md:10-15 (AnswerPanel not reused: a pinned action row),
// plan.md:34-45 (step 1: the two faces, which is inert, focus markers, the action row),
// plan.md:69-72 (step 3: FlipCardView and roundFocus test asks).
const CARD: StoredCard = {
  ...{ key: 'k', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
  ...{ example: 'El gato duerme.', notes: 'masculine noun' },
};
type Props = Parameters<typeof FlipCardView>[0];
const view = (revealed: boolean, overrides: Partial<Props> = {}) =>
  FlipCardView({ card: CARD, revealed, onReveal: () => {}, onAnswer: () => {}, ...overrides });

type El = VNode<Record<string, unknown> & { children?: ComponentChildren }>;
// Every host element in the tree, in document order (function components and fragments expanded).
const elements = (node: ComponentChildren): El[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  const vnode = node as El;
  if (typeof vnode.type === 'function') {
    return elements((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  return [...(typeof vnode.type === 'string' ? [vnode] : []), ...elements(vnode.props.children)];
};
const classes = (el: El) => String(el.props.class ?? el.props.className ?? '').split(/\s+/);
const byClass = (root: ComponentChildren, name: string) =>
  elements(root).filter((el) => classes(el).includes(name));
const only = (root: ComponentChildren, name: string): El => {
  const found = byClass(root, name);
  if (found.length !== 1) throw new Error(`expected one .${name}, found ${found.length}`);
  return found[0];
};
const inside = (ancestor: El, el: El) => elements(ancestor.props.children).includes(el);
const tabIndex = (el: El) => el.props.tabIndex ?? el.props.tabindex;
// Turned away: inert and aria-hidden="true" (plan.md:40).
const turnedAway = (el: El) =>
  Boolean(el.props.inert) && String(el.props['aria-hidden']) === 'true';
const facingUser = (el: El) => !el.props.inert && String(el.props['aria-hidden']) !== 'true';
const faces = (revealed: boolean) => {
  const tree = view(revealed);
  return { tree, front: only(tree, 'flip__face--front'), back: only(tree, 'flip__face--back') };
};
const buttonsIn = (root: ComponentChildren) => elements(root).filter((el) => el.type === 'button');
const labels = (root: ComponentChildren) => buttonsIn(root).map((b) => text(b).trim());

describe('FlipCardView structure (plan.md:35-38)', () => {
  // plan.md:35 "div.flip > div.flip__inner (flip__inner--revealed once revealed)"
  it.each([
    [false, false],
    [true, true],
  ])('revealed=%s: .flip holds .flip__inner, --revealed is %s', (revealed, turned) => {
    const tree = view(revealed);
    const flip = only(tree, 'flip');
    const inner = only(tree, 'flip__inner');
    expect([flip.type, inner.type, inside(flip, inner)]).toEqual(['div', 'div', true]);
    expect(classes(inner).includes('flip__inner--revealed')).toBe(turned);
  });

  // plan.md:36-38 both faces are div.card.flip-card.flip__face inside .flip__inner
  it.each(['flip__face--front', 'flip__face--back'])('the %s face is a card face', (name) => {
    const tree = view(false);
    const face = only(tree, name);
    expect(face.type).toBe('div');
    expect(classes(face)).toEqual(expect.arrayContaining(['card', 'flip-card', 'flip__face']));
    expect(inside(only(tree, 'flip__inner'), face)).toBe(true);
  });

  // plan.md:36-37 front text in p.flip-card__front with data-focus="question", tabIndex -1
  it('marks the front text as the question target, on the front face', () => {
    const { tree, front } = faces(false);
    const targets = elements(tree).filter((el) => el.props['data-focus'] === 'question');
    expect(targets).toHaveLength(1);
    const [question] = targets;
    expect([question.type, classes(question).includes('flip-card__front')]).toEqual(['p', true]);
    expect([text(question), tabIndex(question), inside(front, question)]).toEqual([
      'gato',
      -1,
      true,
    ]);
  });

  // plan.md:38-40 the back face repeats the front, and holds the back (.flip-card__answer),
  // example and notes
  it('puts the front again, the back, example and notes on the back face', () => {
    const { tree, back } = faces(true);
    const answer = only(tree, 'flip-card__answer');
    expect([text(answer), inside(back, answer)]).toEqual(['cat', true]);
    const words = text(back);
    const missing = ['gato', 'El gato duerme.', 'masculine noun'].filter((s) => !words.includes(s));
    expect(missing).toEqual([]);
  });

  // plan.md:45 "Drop the back's .screen-enter"
  it.each([false, true])('revealed=%s: nothing uses .screen-enter', (revealed) => {
    expect(byClass(view(revealed), 'screen-enter')).toEqual([]);
  });
});

describe('the face turned away is inert and aria-hidden (request.md:107; plan.md:40-41)', () => {
  // request.md:107 "back face inert and aria-hidden until reveal"; plan.md:69-70 "the back's
  // text is present before reveal but only inside an inert, aria-hidden face"
  it('before reveal: the back is turned away with its text inside; the front faces the user', () => {
    const { tree, front, back } = faces(false);
    expect([turnedAway(back), facingUser(front)]).toEqual([true, true]);
    const answer = only(tree, 'flip-card__answer');
    expect([text(answer), inside(back, answer)]).toEqual(['cat', true]);
  });

  // plan.md:40-41 "the front after"; plan.md:71 "front face inert/hidden after reveal"
  it('after reveal: the front is turned away and the back faces the user', () => {
    const { front, back } = faces(true);
    expect([turnedAway(front), facingUser(back)]).toEqual([true, true]);
  });
});

describe('data-focus="answer" only after reveal (request.md:107; plan.md:41-42, 71)', () => {
  const answerTargets = (revealed: boolean) =>
    elements(view(revealed)).filter((el) => el.props['data-focus'] === 'answer');

  it('has no answer target before reveal', () => {
    expect(answerTargets(false)).toEqual([]);
  });

  // plan.md:41-42 "data-focus="answer" (and tabIndex -1) are on the back text only once revealed"
  it('marks the back text, on the back face, with tabIndex -1 once revealed', () => {
    const { back } = faces(true);
    const targets = answerTargets(true);
    expect(targets).toHaveLength(1);
    const [answer] = targets;
    expect([text(answer), tabIndex(answer)]).toEqual(['cat', -1]);
    expect(classes(answer)).toContain('flip-card__answer');
    const onBack = elements(back.props.children).some((el) => el.props['data-focus'] === 'answer');
    expect(onBack).toBe(true);
  });
});

describe('the pinned action row (plan.md:10-15, 42-45)', () => {
  // plan.md:42 "Below div.flip, div.round-actions"; plan.md:13-14 the buttons leave the card
  it.each([false, true])('revealed=%s: .round-actions follows .flip, outside it', (revealed) => {
    const tree = view(revealed);
    const [flip, actions] = [only(tree, 'flip'), only(tree, 'round-actions')];
    const order = elements(tree);
    expect(actions.type).toBe('div');
    expect(inside(flip, actions)).toBe(false);
    expect(order.indexOf(flip)).toBeLessThan(order.indexOf(actions));
    expect(buttonsIn(flip.props.children)).toEqual([]);
  });

  // plan.md:42-43 "Show answer" (btn btn--block) before reveal; plan.md:70-71 the grading buttons
  // appear only after reveal
  it('before reveal: only Show answer, a block button', () => {
    const tree = view(false);
    expect(labels(tree)).toEqual(['Show answer']);
    const [show] = buttonsIn(only(tree, 'round-actions').props.children);
    expect(classes(show)).toEqual(expect.arrayContaining(['btn', 'btn--block']));
  });

  // plan.md:43 "Didn't know" (btn--secondary) and "Knew it" (btn); no Show answer once revealed
  it("after reveal: Didn't know (secondary) then Knew it (primary)", () => {
    const tree = view(true);
    expect(labels(tree)).toEqual(["Didn't know", 'Knew it']);
    const [didnt, knew] = buttonsIn(only(tree, 'round-actions').props.children);
    expect(classes(didnt)).toEqual(expect.arrayContaining(['btn', 'btn--secondary']));
    expect(classes(knew)).toContain('btn');
    expect(classes(knew)).not.toContain('btn--secondary');
  });

  const press = (revealed: boolean, label: string, overrides: Partial<Props>) => {
    const button = buttonsIn(view(revealed, overrides)).find((b) => text(b).trim() === label);
    if (!button) throw new Error(`no button labelled ${label}`);
    (button.props.onClick as () => void)();
  };

  // plan.md:44-45 "Labels and outcomes unchanged (Didn't know → wrong, Knew it → right)"
  it.each([
    ["Didn't know", 'wrong'],
    ['Knew it', 'right'],
  ])('%s answers %s', (label, outcome) => {
    const onAnswer = vi.fn();
    press(true, label, { onAnswer });
    expect(onAnswer.mock.calls).toEqual([[outcome]]);
  });

  it('Show answer reveals and does not answer', () => {
    const [onReveal, onAnswer] = [vi.fn(), vi.fn()];
    press(false, 'Show answer', { onReveal, onAnswer });
    expect([onReveal.mock.calls.length, onAnswer.mock.calls.length]).toEqual([1, 0]);
  });
});
