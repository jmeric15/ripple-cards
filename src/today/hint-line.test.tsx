import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { classes, elements, text } from './testVnodes';
import { TypeCardView } from './TypeCardView';
import { shownAnswer, type Step } from './Round';
import { hintable } from './typing';

const card: StoredCard = {
  ...{ key: 'front:x', front: 'x', back: 'internacionalización grande' },
  ...{ tags: [], archived: false, createdAt: 1 },
};
const line = () =>
  elements(
    <TypeCardView card={card} hint={card.back} onSubmit={() => {}} onNext={() => {}} />,
  ).find((el) => classes(el).includes('type-hint'))!;

describe('the hint line (7.3 review fixes)', () => {
  // VoiceOver reads a paragraph's text, not its label: the line is an image with a label.
  it('is read by its label, as an image', () => {
    expect(line().props.role).toBe('img');
    expect(line().props['aria-label']).toBe('2 words: i, g');
  });

  // Each word is one unbreakable span, so a long word's dashes never wrap apart.
  it('puts each word in its own span, three spaces apart', () => {
    const words = elements(line().props.children).filter((el) =>
      classes(el).includes('type-hint__word'),
    );
    expect(words.map((w) => text(w.props.children))).toEqual([
      'i _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _',
      'g _ _ _ _ _',
    ]);
    expect(text(line().props.children)).toBe(
      'i _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _   g _ _ _ _ _',
    );
  });

  // An answer with no letter would show itself whole, so it gets no hint.
  it.each([
    ['perro', true],
    ['123', false],
    ['🐶', false],
    ['...', false],
  ])('hintable(%j) is %s', (answer, want) => {
    expect(hintable(answer)).toBe(want);
  });
});

// A hint card with no letter to hint shows no line, so a right answer is typed cold: known.
it('a right answer on a letterless hint card counts as known', () => {
  const step: Step = { revealed: false, typed: { text: '1984', result: 'right' }, answeredAt: 1 };
  const head = { card: { ...card, back: '1984' }, reask: false };
  expect(shownAnswer(step, head, false, 'hint').answered).toBe('right');
  expect(shownAnswer(step, { ...head, card }, false, 'hint').answered).toBe('recognised');
});
