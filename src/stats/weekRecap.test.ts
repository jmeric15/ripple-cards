import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';
import { percentRight, weekRecap } from './stats';

// M12 10.3: Your week. Today is Thursday 12 March 2026; this week began Monday 9 March, last week
// ran Monday 2 to Sunday 8 March.
const TODAY = '2026-03-12';
const DAY = 86_400_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** An answer on `day` that left the word due in `gapDays` (21 or more: learnt). */
const answer = (cardKey: string, day: string, gapDays: number): ReviewEntry => ({
  ...{ cardKey, day, at: noon(day), outcome: 'right' },
  due: noon(day) + gapDays * DAY,
});
const word = (key: string, archived = false): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
});
const record = (day: string, outcomes: Outcome[]): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(outcomes.map((o, i) => [`k${i}`, o])),
});
const learnt = (log: ReviewEntry[], cards = [word('a'), word('b'), word('c')]) => {
  const { thisWeek, lastWeek } = weekRecap([], log, cards, TODAY);
  return [thisWeek.learnt, lastWeek.learnt];
};

describe('weekRecap: words learnt', () => {
  it('counts a word that reached a 21-day gap this week', () => {
    expect(learnt([answer('a', '2026-03-05', 8), answer('a', '2026-03-10', 25)])).toEqual([1, 0]);
  });

  it('counts it in last week, not this, once it stays learnt', () => {
    expect(learnt([answer('a', '2026-03-03', 30)])).toEqual([0, 1]);
  });

  it('counts Sunday in last week and Monday in this week', () => {
    expect(learnt([answer('a', '2026-03-08', 30), answer('b', '2026-03-09', 30)])).toEqual([1, 1]);
  });

  it('learnt last week, slipped Tuesday, learnt again Thursday: none this week', () => {
    const log = [
      answer('a', '2026-03-04', 30),
      answer('a', '2026-03-10', 1),
      answer('a', '2026-03-12', 22),
    ];
    expect(learnt(log)).toEqual([0, 1]);
  });

  it('first learnt Tuesday, slipped Wednesday, learnt again Thursday: one this week', () => {
    const log = [
      answer('a', '2026-03-10', 21),
      answer('a', '2026-03-11', 1),
      answer('a', '2026-03-12', 22),
    ];
    expect(learnt(log)).toEqual([1, 0]);
  });

  it('learnt last Tuesday, slipped this Wednesday: last week one, this week none', () => {
    expect(learnt([answer('a', '2026-03-03', 30), answer('a', '2026-03-11', 2)])).toEqual([0, 1]);
  });

  it('leaves out archived words, reverse cards and answers after today', () => {
    const log = [
      answer('a', '2026-03-10', 30),
      answer('rev:b', '2026-03-10', 30),
      answer('c', '2026-03-13', 30),
    ];
    expect(learnt(log, [word('a', true), word('b'), word('c')])).toEqual([0, 0]);
  });
});

describe('weekRecap: accuracy and best day', () => {
  const days = [
    record('2026-03-01', ['right', 'right']), // the Sunday before last week: out
    record('2026-03-03', ['right', 'wrong', 'typo']),
    record('2026-03-06', ['right', 'right', 'wrong']),
    record('2026-03-09', ['right']),
    record('2026-03-11', ['wrong', 'right', 'slow', 'right']),
  ];
  const { thisWeek, lastWeek } = weekRecap(days, [], [], TODAY);

  it('counts each week’s first answers and the right ones', () => {
    expect([thisWeek.answered, thisWeek.right]).toEqual([5, 4]);
    expect([lastWeek.answered, lastWeek.right]).toEqual([6, 4]);
  });

  it('names the busiest day, the earliest on a tie', () => {
    expect(thisWeek.best).toEqual({ day: '2026-03-11', answers: 4 });
    expect(lastWeek.best).toEqual({ day: '2026-03-03', answers: 3 });
  });

  it('takes the earliest of a tie whatever order the days come in', () => {
    const tied = [
      record('2026-03-11', ['right', 'right']),
      record('2026-03-10', ['right', 'wrong']),
    ];
    expect(weekRecap(tied, [], [], TODAY).thisWeek.best).toEqual({ day: '2026-03-10', answers: 2 });
  });

  it('has no best day and nothing answered in an empty week', () => {
    const empty = weekRecap([], [], [], TODAY).thisWeek;
    expect(empty).toEqual({ learnt: 0, answered: 0, right: 0, best: undefined });
  });

  it('on a Monday, this week is that day alone', () => {
    const monday = weekRecap(days, [], [], '2026-03-09');
    expect(monday.thisWeek.answered).toBe(1);
    expect(monday.lastWeek.best).toEqual({ day: '2026-03-03', answers: 3 });
  });
});

describe('percentRight', () => {
  it.each([
    [200, 199, 99],
    [200, 200, 100],
    [3, 2, 67],
    [1, 0, 0],
  ])('%i answers, %i right: %i%%', (answered, right, want) => {
    expect(percentRight(answered, right)).toBe(want);
  });
});
