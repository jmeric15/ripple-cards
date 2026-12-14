import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { parse, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { TypeCardView } from './TypeCardView';

// Acceptance for PR 10 Step 2 (plan.md:21-24). request.md:98 "widen the question card" and
// "(typing wrong shake)".
const CARD: StoredCard = {
  ...{ key: 'k', tags: [], archived: false, createdAt: 1 },
  ...{ front: 'gato', back: 'cat' },
};
type Typed = NonNullable<Parameters<typeof TypeCardView>[0]['typed']>;

describe('wide question card (plan.md:22)', () => {
  it('.round-stage > .card is full width with border-box sizing', () => {
    const rules = parse(stylesheets());
    expect(values(rules, '.round-stage > .card', 'width')).toContain('100%');
    expect(values(rules, '.round-stage > .card', 'box-sizing')).toContain('border-box');
  });
});

describe('typing shake (plan.md:23 "motion-shake when the result is wrong (not typo)")', () => {
  const inputClasses = (typed?: Typed) => {
    const markup = renderToString(
      <TypeCardView card={CARD} typed={typed} onSubmit={() => {}} onNext={() => {}} />,
    );
    const input = /<input\b[^>]*>/.exec(markup)?.[0] ?? '';
    return /class="([^"]*)"/.exec(input)?.[1].split(/\s+/) ?? [];
  };

  it('wrong: the input shakes', () => {
    expect(inputClasses({ text: 'dog', result: 'wrong' })).toContain('motion-shake');
  });
  it.each([
    ['unanswered', undefined],
    ['right', { text: 'cat', result: 'right' }],
    ['typo', { text: 'caat', result: 'typo' }],
  ] as const)('%s: the input does not shake', (_, typed) => {
    expect(inputClasses(typed as Typed | undefined)).not.toContain('motion-shake');
  });
});
