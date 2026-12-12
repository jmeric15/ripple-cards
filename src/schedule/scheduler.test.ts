import { describe, expect, it } from 'vitest';
import { nextSchedule, type Outcome } from './scheduler';

// Sources: project-plan "Decisions › Scheduler" (whole days; Again +1, Hard +2, Good +3 on a new
// card; wrong → Again, slow or typo → Hard, right → Good); plan.md Step 1 (Schedule, test list).
const NOW = Date.UTC(2026, 0, 15, 12); // 2026-01-15 12:00 UTC
const THREE_DAYS_LATER = Date.UTC(2026, 0, 18, 12);

describe('nextSchedule', () => {
  // project-plan: "Again → +1 day; Hard → +2; Good → +3 on a new card"; outcome mapping
  it.each<{ outcome: Outcome; due: number }>([
    { outcome: 'wrong', due: Date.UTC(2026, 0, 16, 12) },
    { outcome: 'slow', due: Date.UTC(2026, 0, 17, 12) },
    { outcome: 'typo', due: Date.UTC(2026, 0, 17, 12) },
    { outcome: 'right', due: Date.UTC(2026, 0, 18, 12) },
  ])('schedules a new card answered $outcome', ({ outcome, due }) => {
    const schedule = nextSchedule(undefined, outcome, NOW);
    expect(schedule.due).toBe(due);
    // plan Step 1: lastReview is stored; reps counts reviews
    expect(schedule.lastReview).toBe(NOW);
    expect(schedule.reps).toBe(1);
  });

  // plan Step 1 test: "a second 'right' 3 days later ... → +14 days (a ts-fsrs characterisation)".
  // Characterisation of ts-fsrs 6.0.1 with 90% retention, short-term and fuzz off, not a rule.
  it('schedules a second right answer 3 days later 14 days out (ts-fsrs characterisation)', () => {
    const first = nextSchedule(undefined, 'right', NOW);
    const second = nextSchedule(structuredClone(first), 'right', THREE_DAYS_LATER);
    expect(second.due).toBe(Date.UTC(2026, 1, 1, 12)); // 2026-01-18 + 14 days
    expect(second.lastReview).toBe(THREE_DAYS_LATER);
    expect([second.reps, second.lapses]).toEqual([2, 0]);
  });

  // plan Step 1 test: "reps/lapses increment (wrong increments lapses on a reviewed card)"
  it('counts a lapse when a reviewed card is answered wrong', () => {
    const reviewed = nextSchedule(undefined, 'right', NOW);
    expect([reviewed.reps, reviewed.lapses]).toEqual([1, 0]);
    const lapsed = nextSchedule(reviewed, 'wrong', THREE_DAYS_LATER);
    expect([lapsed.reps, lapsed.lapses]).toEqual([2, 1]);
  });

  // plan Step 1: Schedule = { due, stability, difficulty, reps, lapses, lastReview }, dates as
  // epoch ms; test: "round-trips through structuredClone (IndexedDB-safe: no Dates or classes)"
  it('returns a plain object of numbers with only the stored fields', () => {
    const schedule = nextSchedule(nextSchedule(undefined, 'slow', NOW), 'right', THREE_DAYS_LATER);
    expect(Object.keys(schedule).sort()).toEqual([
      'difficulty',
      'due',
      'lapses',
      'lastReview',
      'reps',
      'stability',
    ]);
    for (const value of Object.values(schedule)) expect(typeof value).toBe('number');
    expect(Object.getPrototypeOf(schedule)).toBe(Object.prototype);
    expect(structuredClone(schedule)).toEqual(schedule);
  });
});
