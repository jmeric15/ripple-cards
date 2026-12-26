import { describe, expect, it } from 'vitest';
import { fitWithin } from './shrinkPicture';

// Gate 1 answer 9: round to whole pixels, and name the size refused.
describe('fitWithin', () => {
  it('rounds the short side: 1,000 × 335 is 512 × 171.52, so 512 × 172', () => {
    expect(fitWithin(1000, 335)).toEqual({ width: 512, height: 172 });
  });

  it('names the size it refuses', () => {
    expect(() => fitWithin(0, 300)).toThrow(/0 × 300/);
  });
});
