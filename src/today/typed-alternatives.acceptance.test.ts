import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { backPool, questionFor } from './choice';
import { checkTyped, type TypedResult } from './typing';

// Acceptance, plan.md step 1 (6.1 alternative answers). Expected values come from request.md:
// line 38 "A back like "dog, hound" or "run / jog" accepts either word when typed", and the Gate 1
// pick (line 71 "/ ; and short commas"), whose rule and examples are on line 67: "/ and ; always;
// a comma only when every part is at most 2 words ("dog, hound", "to run, to jog" split; "Hello,
// how are you" doesn't; "yes, please" would). Brackets optional: "(to) run" accepts "run"."
const cases: [string, string, string, TypedResult][] = [
  // request.md:38 "dog, hound" or "run / jog" accepts either word
  ['request.md:38 comma, first word', 'dog', 'dog, hound', 'right'],
  ['request.md:38 comma, second word', 'hound', 'dog, hound', 'right'],
  ['request.md:38 slash, first word', 'run', 'run / jog', 'right'],
  ['request.md:38 slash, second word', 'jog', 'run / jog', 'right'],
  // request.md:67 "/ and ; always"
  ['request.md:67 semicolon, first part', 'run', 'run; jog', 'right'],
  ['request.md:67 semicolon, second part', 'jog', 'run; jog', 'right'],
  ['request.md:67 slash always, even unspaced ("km/h")', 'h', 'km/h', 'right'],
  ['request.md:67 slash splits a long phrase too', 'how are you', 'Hello / how are you', 'right'],
  // request.md:67 "to run, to jog" split (two-word parts)
  ['request.md:67 two-word comma part', 'to jog', 'to run, to jog', 'right'],
  ['request.md:67 two-word comma part, first', 'to run', 'to run, to jog', 'right'],
  // request.md:67 "yes, please" would split
  ['request.md:67 "yes, please" splits', 'yes', 'yes, please', 'right'],
  // request.md:67 "Hello, how are you" doesn't split
  [
    'request.md:67 long comma part: second part alone',
    'how are you',
    'Hello, how are you',
    'wrong',
  ],
  ['request.md:67 long comma part: first part alone', 'Hello', 'Hello, how are you', 'wrong'],
  [
    'request.md:67 long comma part: whole phrase',
    'hello how are you',
    'Hello, how are you',
    'right',
  ],
  // request.md:67 "Brackets optional: "(to) run" accepts "run""
  ['request.md:67 bracketed word left out', 'run', '(to) run', 'right'],
  ['request.md:67 bracketed word typed', 'to run', '(to) run', 'right'],
  ['request.md:67 brackets inside an alternative', 'jog', '(to) run / jog', 'right'],
  ['request.md:67 brackets in a comma part', 'run', '(to) run, (to) jog', 'right'],
  // request.md:38 "accepts either word": a word that is neither stays wrong
  ['request.md:38 neither word', 'cat', 'dog, hound', 'wrong'],
  ['request.md:38 neither part of a slash back', 'walk', 'run / jog', 'wrong'],
];

describe('checkTyped with alternative answers (plan.md step 1)', () => {
  it.each(cases)('%s: %j against %j is %s', (_, typed, back, want) => {
    expect(checkTyped(typed, back)).toBe(want);
  });
});

// request.md:39 "Multiple choice still shows the whole back." Passes at base; pins that it stays.
describe('multiple choice keeps the whole back (request.md:39)', () => {
  const card = (back: string, i: number): StoredCard => ({
    ...{ key: `k${i}`, front: `front ${i}`, back },
    ...{ tags: [], archived: false, createdAt: 1 },
  });
  const cards = ['dog, hound', 'cat', 'fox', 'owl', 'bee'].map(card);

  it('offers "dog, hound" as one option, not split', () => {
    const q = questionFor(cards[0], backPool(cards), '2026-12-23|k0', false);
    expect(q.kind).toBe('choice');
    const options = q.kind === 'choice' ? q.options : [];
    expect(options).toContain('dog, hound');
    expect(options).not.toContain('hound');
  });
});
