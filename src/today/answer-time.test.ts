import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { withPick, withTyped, type Step } from './Round';

// The answer panel's level chip and the save both read step.answeredAt: the first answer's time.
const CARD = {
  key: 'k',
  front: 'gato',
  back: 'cat',
  tags: [],
  archived: false,
  createdAt: 1,
} as StoredCard;
const FRESH: Step = { revealed: false };

describe('answeredAt: the time of the first answer', () => {
  it('a pick stamps the time it was given', () => {
    expect(withPick(FRESH, 2, 1000, true)).toEqual({
      revealed: false,
      pick: { index: 2, right: true },
      answeredAt: 1000,
    });
  });

  it('a second pick keeps the first pick and its time', () => {
    const once = withPick(FRESH, 2, 1000, true);
    expect(withPick(once, 0, 5000, false)).toBe(once);
  });

  it('a typed answer stamps the time it was given', () => {
    expect(withTyped(FRESH, 'cat', CARD.back, 1000)).toEqual({
      revealed: false,
      typed: { text: 'cat', result: 'right' },
      answeredAt: 1000,
    });
  });

  it('a second typed answer keeps the first and its time', () => {
    const once = withTyped(FRESH, 'cat', CARD.back, 1000);
    expect(withTyped(once, 'dog', CARD.back, 5000)).toBe(once);
  });
});
