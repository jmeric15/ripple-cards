import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// The run follows the order the answers were given, not the cards' keys: k0 right, k3 wrong, k1
// right, k2 right is a run of 2 (k1, k2); read in key order (k0 k1 k2 right, then k3) it would be 3.
describe('best run so far reads answers in the order given', () => {
  it('k0 right, k3 wrong, k1 right, k2 right → "Best run so far: 2"', () => {
    const base = ready(deck(4), keys(4)) as Extract<TodayState, { status: 'ready' }>;
    const day = {
      ...base.day!,
      answered: { k0: 'right', k3: 'wrong', k1: 'right', k2: 'right' } as const,
    };
    const page = renderToString(<TodayView {...props({ ...base, day, days: [day] })} />);
    expect(shown(elements(page, 'today-job__run')[0]).trim()).toBe('Best run so far: 2');
  });
});
