import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { completeRuns, currentStreak } from './streak';

// Gate 1 (T2.1a): an unfinished past day splits runs, as a missing one does.
const CARDS: StoredCard[] = [
  { key: 'a', front: 'a', back: 'a', tags: [], archived: false, createdAt: 1 },
];
const rec = (day: string, answered: boolean): DayRecord => ({
  ...{ day, reviews: ['a'], newCards: [] },
  answered: answered ? { a: 'right' } : {},
});

describe('completeRuns: an unfinished past day', () => {
  // M8 6.4b: a single unfinished past day is forgiven and adds nothing
  it('is forgiven: the run carries on over it', () => {
    const days = [rec('2026-03-06', true), rec('2026-03-07', false), rec('2026-03-08', true)];
    expect(completeRuns(days, CARDS, '2026-03-09')).toEqual([{ end: '2026-03-08', length: 2 }]);
    expect(currentStreak(days, CARDS, '2026-03-09')).toBe(2);
  });
});
