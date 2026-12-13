import { describe, expect, it, vi } from 'vitest';
import { CELEBRATE_PATTERN, celebrateHaptic } from './haptics';

// plan.md:41-47, step 2 (plan.md:59-60): vibrate the named pattern unless Reduce Motion is on or
// the browser has no vibrate (iPhone Safari); return whether it vibrated.
describe('celebrateHaptic', () => {
  it.each([
    ['motion allowed', false, true],
    ['Reduce Motion on', true, false],
  ])('with vibrate, %s → %s', (_, reduceMotion, vibrated) => {
    const vibrate = vi.fn(() => true);
    expect(celebrateHaptic({ vibrate }, reduceMotion)).toBe(vibrated);
    expect(vibrate.mock.calls).toEqual(vibrated ? [[CELEBRATE_PATTERN]] : []);
  });

  it.each([
    ['no vibrate', {} as Pick<Navigator, 'vibrate'>],
    ['no navigator', undefined],
  ])('%s → false, no throw', (_, nav) => {
    expect(celebrateHaptic(nav, false)).toBe(false);
  });
});
