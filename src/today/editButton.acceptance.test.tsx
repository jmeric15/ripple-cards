import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { questionFor } from './choice';
import { ChoiceCardView } from './ChoiceCardView';
import { RoundView, type Step } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';
import { TypeCardView } from './TypeCardView';

// Acceptance, plan step 2 ("### 2. An Edit button in the answer panel"). request.md:234 "An
// **Edit** button in a round's answer panel". The label "Edit word", its ghost style and its place
// under Next are plan step 2's.
const EDIT = /^Edit word$/;
const CARD: StoredCard = {
  ...{ key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
};
const RIGHT = { tone: 'right', status: 'Correct!' } as const;
const editButtons = (node: Parameters<typeof buttons>[0]) =>
  buttons(node).filter((b) => EDIT.test(text(b).trim()));
const clickEdit = (node: Parameters<typeof buttons>[0]) => {
  const [button] = editButtons(node);
  if (!button) throw new Error('no Edit word button');
  button.props.onClick?.();
};
const buttonTags = (markup: string) =>
  [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({
    attrs,
    label: inner.replace(/<[^>]*>/g, '').trim(),
  }));

describe('AnswerPanel Edit word (plan step 2)', () => {
  // plan step 2 "When given, a ghost **Edit word** button sits under Next"
  it('shows a ghost Edit word button under Next when given onEdit and a result', () => {
    const markup = renderToString(
      <AnswerPanel result={RIGHT} onNext={() => {}} onEdit={() => {}} />,
    );
    const labels = buttonTags(markup).map((b) => b.label);
    expect(labels).toContain('Next');
    expect(labels).toContain('Edit word');
    expect(labels.indexOf('Edit word')).toBeGreaterThan(labels.indexOf('Next'));
    const edit = buttonTags(markup).find((b) => b.label === 'Edit word');
    expect(edit?.attrs).toMatch(/class="[^"]*\bbtn--ghost\b/);
    expect(edit?.attrs).toMatch(/type="button"/);
  });

  // request.md:243 (Gate 1, answer 3) "Edit word gets aria-describedby like Next → no; its own
  // label says what it does"
  it('gives Edit word no aria-describedby, while Next keeps its own', () => {
    const markup = renderToString(
      <AnswerPanel result={RIGHT} onNext={() => {}} onEdit={() => {}} />,
    );
    const edit = buttonTags(markup).find((b) => b.label === 'Edit word');
    expect(edit).toBeDefined();
    expect(edit?.attrs).not.toMatch(/aria-describedby/);
    const next = buttonTags(markup).find((b) => b.label === 'Next');
    expect(next?.attrs).toMatch(/aria-describedby="answer-status"/);
  });

  it('calls onEdit when Edit word is tapped, and not onNext', () => {
    const [onNext, onEdit] = [vi.fn(), vi.fn()];
    clickEdit(AnswerPanel({ result: RIGHT, onNext, onEdit }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
  });

  // plan step 2 "shown only with a result"
  it('shows no Edit word before an answer', () => {
    expect(editButtons(AnswerPanel({ onNext: () => {}, onEdit: () => {} }))).toHaveLength(0);
  });

  // plan step 2 "When given": without onEdit the panel is as before
  it('shows no Edit word without onEdit', () => {
    expect(editButtons(AnswerPanel({ result: RIGHT, onNext: () => {} }))).toHaveLength(0);
  });
});

describe('ChoiceCardView and TypeCardView pass onEdit through (plan step 2)', () => {
  const choice = (o: Partial<Parameters<typeof ChoiceCardView>[0]>) =>
    ChoiceCardView({
      ...{ card: CARD, options: ['dog', 'cat', 'owl', 'fox'], answer: 1 },
      ...{ onPick: () => {}, onNext: () => {}, ...o },
    });
  const typing = (o: Partial<Parameters<typeof TypeCardView>[0]>) =>
    TypeCardView({ card: CARD, onSubmit: () => {}, onNext: () => {}, ...o });

  it.each([
    ['a right pick', 1],
    ['a wrong pick', 0],
  ])('choice: Edit word after %s calls onEdit', (_, picked) => {
    const onEdit = vi.fn();
    clickEdit(choice({ picked, onEdit }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['right', 'cat'],
    ['typo', 'caat'],
    ['wrong', 'dog'],
  ] as const)('typing: Edit word after a %s answer calls onEdit', (result, typed) => {
    const onEdit = vi.fn();
    clickEdit(typing({ typed: { text: typed, result }, onEdit }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('shows no Edit word before a pick or a typed answer', () => {
    expect(editButtons(choice({ onEdit: () => {} }))).toHaveLength(0);
    expect(editButtons(typing({ onEdit: () => {} }))).toHaveLength(0);
  });
});

describe('RoundView onEdit gets the outcome Next would record (plan step 2)', () => {
  const DAY_KEY = '2026-12-22';
  const POOL = ['cat', 'dog', 'owl', 'fox'];
  const SESSION: Session = { pending: [{ card: CARD, reask: false }], missed: 0 };
  type Props = Parameters<typeof RoundView>[0];
  const props = (o: Partial<Props>): Props => ({
    ...{ session: SESSION, dayKey: DAY_KEY, pool: POOL, game: 'choice', total: 1 },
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
      ...o,
    },
  });
  // Where the right option sits (input set-up, not the expected value).
  const rightIndex = () => {
    const question = questionFor(CARD, POOL, `${DAY_KEY}|${CARD.key}`, false);
    if (question.kind !== 'choice') throw new Error('expected a choice question');
    return question.answer;
  };

  // request.md:113 "a right multiple-choice answer counts as Hard" (recognised); plan "Facts":
  // Next answers choiceOutcome(pick.index === question.answer); plan step 2 "calls it with the
  // outcome its Next would use"
  it.each([
    ['a right pick', true, 'recognised'],
    ['a wrong pick', false, 'wrong'],
  ] as const)('choice: %s gives its outcome', (_, right, outcome) => {
    const [onEdit, onAnswer] = [vi.fn(), vi.fn()];
    const pick = { index: right ? rightIndex() : (rightIndex() + 1) % 4, right };
    clickEdit(RoundView(props({ step: { revealed: false, pick }, onEdit, onAnswer })));
    expect(onEdit).toHaveBeenCalledWith(outcome);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  // request.md:113 "a right typed answer as Good"; plan "Facts": typing's Next answers typed.result
  it.each([
    ['right', 'cat'],
    ['typo', 'caat'],
    ['wrong', 'dog'],
  ] as const)('typing: a %s answer gives that outcome', (result, typed) => {
    const [onEdit, onAnswer] = [vi.fn(), vi.fn()];
    const step: Step = { revealed: false, typed: { text: typed, result } };
    clickEdit(RoundView(props({ game: 'typing', step, onEdit, onAnswer })));
    expect(onEdit).toHaveBeenCalledWith(result satisfies Outcome);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  // plan "Facts": "Flip cards grade with their own buttons, and matching has no panel. So Edit goes
  // on the multiple-choice and typing panels."
  it('a flip card shows no Edit word', () => {
    const flip = props({ pool: POOL.slice(0, 3), step: { revealed: true }, onEdit: () => {} });
    expect(editButtons(RoundView(flip))).toHaveLength(0);
  });

  it('shows no Edit word without onEdit', () => {
    const step: Step = { revealed: false, pick: { index: 0, right: true } };
    expect(editButtons(RoundView(props({ step })))).toHaveLength(0);
  });
});
