import type { Outcome } from '../schedule/scheduler';
import type { TypedResult } from './typing';

// Test it first asks a new word's meaning before it's taught, so one slip still shows the word was
// known: Good here, where Typing (a word already taught) grades a slip Hard. A miss saves nothing:
// the word is then taught as any new word.
const TEST_FIRST_OUTCOMES: Record<TypedResult, Outcome | undefined> = {
  right: 'alreadyKnown',
  typo: 'right',
  wrong: undefined,
};

/**
 * Test it first's grade for a meaning typed before the word was taught (a miss re-marked "I was
 * right" is a slip), or undefined when nothing is saved.
 */
export const testFirstOutcome = (result: TypedResult): Outcome | undefined =>
  TEST_FIRST_OUTCOMES[result];
