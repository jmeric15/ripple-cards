import { describe, expect, it } from 'vitest';
import { NEW_WORDS_BATCH } from '../schedule/goal';
import { BOARD_MAX } from './matching';

// Acceptance, M15 15.3 plan step 2. Design (.git/ripple-m13-16-design.md:48): "New words fill the
// time left, 5 at a time (one Matching board)". schedule/ can't import today/'s BOARD_MAX (plan
// step 2), so this test in today/ pins the goal engine's batch to the board.
describe('a batch of new words is one Matching board (plan step 2)', () => {
  // design :48 "5 at a time (one Matching board)"
  it('NEW_WORDS_BATCH equals BOARD_MAX, 5 pairs', () => {
    expect(BOARD_MAX).toBe(5);
    expect(NEW_WORDS_BATCH).toBe(BOARD_MAX);
  });
});
