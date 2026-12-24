import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';
import { buttons, text } from './testVnodes';

// M13 13.6a plan step 2: ChoiceCardView takes Pick the word's gap. Milestone plan 13.6a: "The example
// with a blank and 4 words … VoiceOver reads "blank"". Mock-up (PickFits): the sentence with a blank,
// the meaning under it, four words as buttons. Harness as ChoiceCardView.test.tsx.
const PERRO: StoredCard = {
  ...{ key: 'perro', front: 'perro', back: 'dog', example: 'Veo un perro grande.' },
  ...{ notes: 'masculine noun', tags: [], archived: false, createdAt: 1 },
};
const OPTIONS = ['gato', 'perro', 'casa', 'mesa'];
type Props = Parameters<typeof ChoiceCardView>[0];
const props = (overrides: Partial<Props> = {}): Props => ({
  ...{ card: PERRO, gap: ['Veo un ', ' grande.'], options: OPTIONS, answer: 1 },
  ...{ onPick: () => {}, onNext: () => {}, ...overrides },
});
const html = (o?: Partial<Props>) => renderToString(<ChoiceCardView {...props(o)} />);
const shown = (o?: Partial<Props>) =>
  html(o)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
const status = (o: Partial<Props>) =>
  /<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/
    .exec(html(o))?.[1]
    .replace(/<[^>]*>/g, '')
    .trim();
const optionButtons = (o?: Partial<Props>) => buttons(ChoiceCardView(props(o))).slice(0, 4);
const squash = (s: string) => s.replace(/\s+/g, '');

describe('Pick the word (ChoiceCardView with a gap)', () => {
  it('shows the sentence with a blank, read as "blank", as the question', () => {
    const sentence = /<p([^>]*)>([^<]*)<\/p>/.exec(html())!;
    expect(sentence[2]).toBe('Veo un _____ grande.');
    expect(sentence[1]).toContain('role="img"');
    expect(sentence[1]).toContain('aria-label="Veo un blank grande."');
    expect(sentence[1]).toContain('data-focus="question"');
  });

  it('shows the meaning under the sentence, then the four words as buttons', () => {
    expect(shown()).toMatch(/Veo un _____ grande\. dog gato perro casa mesa/);
    expect(optionButtons().map((b) => text(b).trim())).toEqual(OPTIONS);
  });

  // The word is the answer: before a pick it is only on its own button, in text or attributes.
  it('never shows or labels the word before a pick, but on its own button', () => {
    expect(html().match(/perro/g)).toHaveLength(1);
    expect(html()).toMatch(/<button[^>]*>perro<\/button>/);
    expect(html()).toMatch(
      /role="group"[^>]*aria-label="Words"|aria-label="Words"[^>]*role="group"/,
    );
  });

  it('calls onPick with the index of the word tapped', () => {
    const onPick = vi.fn();
    optionButtons({ onPick })[2].props.onClick?.();
    expect(onPick.mock.calls).toEqual([[2]]);
  });

  const RIGHT = 'perro ✓ (correct answer)';
  it.each([
    ['right', 1, 'Correct!', ['gato', RIGHT, 'casa', 'mesa']],
    [
      'wrong',
      3,
      'Not quite — the answer is perro',
      ['gato', RIGHT, 'casa', 'mesa ✗ (your answer)'],
    ],
  ] as const)('after a %s pick marks the words and shows the example', (_, picked, line, want) => {
    expect(optionButtons({ picked }).map((b) => squash(text(b)))).toEqual(want.map(squash));
    expect(optionButtons({ picked }).every((b) => b.props.disabled)).toBe(true);
    expect(status({ picked })).toBe(line);
    expect(shown({ picked })).toMatch(/Veo un perro grande\..*masculine noun/);
  });
});
