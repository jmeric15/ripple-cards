import { describe, expect, it } from 'vitest';
import { growthPath } from './history';

// Gate 1 (2.1b) item 1: the line's path data over the 160 × 74 box, inset 4 on every side (x 4–156,
// y 70 at 0 up to 4 at the largest point), worked by hand.
describe('growthPath', () => {
  it.each([
    [[0, 0], 'M4 70 L156 70'],
    [[2, 4], 'M4 37 L156 4'],
    [[1, 2, 4], 'M4 53.5 L80 37 L156 4'],
  ])('%j → %s', (points, line) => {
    expect(growthPath(points)).toEqual({ line, area: `${line} L156 70 L4 70 Z` });
  });
});
