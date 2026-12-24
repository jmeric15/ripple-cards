import { describe, expect, it } from 'vitest';
import { swipeSaid } from './SwipeCard';

// M13 13.7a: moved from speed.test.ts with swipeSaid.
describe('swipeSaid', () => {
  it('says True from 80 px right, False from 80 px left, nothing less', () => {
    expect([0, 79, -79, 80, -80, 200, -200].map(swipeSaid)).toEqual([
      ...[undefined, undefined, undefined],
      ...[true, false, true, false],
    ]);
  });
});
