import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import { bestRun } from './history';

// Acceptance, plan.md Step 1: bestRun(outcomes) in history.ts. request.md:141 "Best run: the
// longest run of right first answers ... in order"; request.md:143 "the result screen shows the
// round's own run". "Right" is the repo's countsRight (anything answered but wrong), as
// rightAnswers in history.ts already counts it.
describe('bestRun: the longest run of right first answers, in order (request.md:141)', () => {
  it.each<[string, Outcome[], number]>([
    ['no answers', [], 0],
    ['every answer wrong', ['wrong', 'wrong', 'wrong'], 0],
    ['one right', ['right'], 1],
    ['a wrong breaks the run', ['right', 'right', 'wrong', 'right'], 2],
    ['the longer run wins, wherever it is', ['right', 'wrong', 'right', 'right', 'right'], 3],
    ['a run at the very end counts', ['wrong', 'wrong', 'right', 'right'], 2],
    ['all right', ['right', 'right', 'right', 'right', 'right', 'right'], 6],
  ])('%s', (_, outcomes, want) => {
    expect(bestRun(outcomes)).toBe(want);
  });

  // countsRight: a typo, a recognised pick and a (legacy) slow pick are right first answers.
  it.each<[Outcome[], number]>([
    [['right', 'typo', 'wrong', 'right'], 2],
    [['recognised', 'recognised', 'slow', 'wrong'], 3],
  ])('%j → %i', (outcomes, want) => {
    expect(bestRun(outcomes)).toBe(want);
  });
});
