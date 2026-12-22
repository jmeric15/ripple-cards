import { describe, expect, it } from 'vitest';
import type { Schedule } from './scheduler';
import { bestAfter, bestLevel, stepsOf } from './stage';
import type { StoredCard } from '../storage/db';

// Acceptance, plan.md step 1 ("Pure rules", stage.ts): bestLevel, bestAfter, stepsOf.
// request.md:72–75 "a wrong answer never raises it; otherwise best = max(best ?? levelOf(before),
// levelOf(after))"; "A card with no `best` reads as max(levelOf now) (lazy backfill)"; request.md:67
// "steps = Σ (best − 1). Archived cards still count"; request.md:80 C6 "a missed new word earns no
// step". plan.md Definitions: best is an integer 1–5 and a wrong answer writes `kept`.
//
// Expected levels after an answer were found by probing nextSchedule in a scratch copy at base
// fb05ee5 (fuzz off, so deterministic), answering at NOW on a schedule due at NOW:
//   new card: wrong → gap 1 d (2), slow/typo/recognised → 2 d (2), right → 3 d (3)
//   GAP1  (1 d gap, stability 1,   difficulty 5, level 2): right → 4 d (3)
//   GAP2  (2 d gap, stability 2,   difficulty 5, level 2): right → 8 d (4)
//   SOFT  (1 d gap, stability 0.5, difficulty 5, level 2): slow → 2 d (2)
//   MASTER (30 d gap, stability 30, difficulty 5, level 5): wrong → 2 d (2)
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22, 3);
const sched = (days: number, stability: number): Schedule => ({
  ...{ due: NOW, lastReview: NOW - days * DAY, stability, difficulty: 5, reps: 3, lapses: 0 },
});
const GAP1 = sched(1, 1);
const GAP2 = sched(2, 2);
const SOFT = sched(1, 0.5);
const MASTER = sched(30, 30);
const card = (extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false },
    ...{ createdAt: 1 },
    ...extra,
  }) as StoredCard;

describe('bestLevel: the stored best, else the level now (plan step 1)', () => {
  it('a new card with no best reads 1', () => {
    expect(bestLevel(card())).toBe(1);
  });

  it('a Master card with no best reads 5 (lazy backfill)', () => {
    expect(bestLevel(card({ schedule: MASTER }))).toBe(5);
  });

  // plan step 1: "best 1 with a level-2 schedule reads 1"
  it('a stored best 1 on a level-2 schedule reads 1, not the level now', () => {
    expect(bestLevel(card({ schedule: GAP1, best: 1 }))).toBe(1);
  });

  it('a stored best 4 on a level-2 schedule reads 4', () => {
    expect(bestLevel(card({ schedule: GAP1, best: 4 }))).toBe(4);
  });
});

describe('bestAfter: only a right answer raises it (plan step 1)', () => {
  // plan step 1 "new card wrong → 1, right → 3, recognised → 2"; (R1 F1) "new card slow → 2 and
  // typo → 2". Wrong → 1 is C6: a missed new word earns no step.
  it.each([
    ['wrong', 1],
    ['right', 3],
    ['recognised', 2],
    ['slow', 2],
    ['typo', 2],
  ] as const)('a new card answered %s → %i', (outcome, want) => {
    expect(bestAfter(card(), outcome, NOW)).toBe(want);
  });

  // plan step 1: "level-5 card with no best answered wrong → 5 (levelOf then 4)"; the probe gives
  // level 2 after the wrong answer here, so freezing the lazy 5 is what keeps steps from falling.
  it('a Master card with no best answered wrong → 5 (the lazy value frozen)', () => {
    expect(bestAfter(card({ schedule: MASTER }), 'wrong', NOW)).toBe(5);
  });

  // plan step 1: "best 4 + right to a level-3 schedule → 4": GAP1 + right gives level 3
  it('best 4 + a right answer that gives level 3 → 4 (never lowered)', () => {
    expect(bestAfter(card({ schedule: GAP1, best: 4 }), 'right', NOW)).toBe(4);
  });

  // plan step 1 (R1 F1): "stored best 2 + right answer whose schedule gives 4 → 4": GAP2 + right
  it('stored best 2 + a right answer that gives level 4 → 4', () => {
    expect(bestAfter(card({ schedule: GAP2, best: 2 }), 'right', NOW)).toBe(4);
  });

  // plan step 1 (R1 F1): "stored best 1 on a level-2 schedule + slow → 2": SOFT + slow gives level 2
  it('stored best 1 on a level-2 schedule + slow → 2', () => {
    expect(bestAfter(card({ schedule: SOFT, best: 1 }), 'slow', NOW)).toBe(2);
  });

  // request.md:73 "a wrong answer never raises it": best 1 on a level-2 schedule stays 1
  it('stored best 1 on a level-2 schedule + wrong → 1', () => {
    expect(bestAfter(card({ schedule: GAP1, best: 1 }), 'wrong', NOW)).toBe(1);
  });

  it('stored best 3 + wrong → 3', () => {
    expect(bestAfter(card({ schedule: GAP2, best: 3 }), 'wrong', NOW)).toBe(3);
  });

  it('does not change the card it is given', () => {
    const before = card({ schedule: GAP2, best: 2 });
    const copy = structuredClone(before);
    bestAfter(before, 'right', NOW);
    expect(before).toEqual(copy);
  });
});

describe('stepsOf: Σ (best − 1) over every card (plan step 1)', () => {
  it('no cards → 0', () => {
    expect(stepsOf([])).toBe(0);
  });

  // plan step 1 "five Master cards → 20" (lazy: no best stored)
  it('five Master cards with no best → 20', () => {
    const cards = ['a', 'b', 'c', 'd', 'e'].map((key) => card({ key, schedule: MASTER }));
    expect(stepsOf(cards)).toBe(20);
  });

  // request.md:67 "Archived cards still count"
  it('archived cards count: best 3 archived + best 3 active → 4', () => {
    expect(
      stepsOf([card({ key: 'a', best: 3 }), card({ key: 'b', best: 3, archived: true })]),
    ).toBe(4);
  });

  // stored best wins over the lazy level; new cards and best 1 add nothing
  it('mixes stored and lazy: best 4 (on a level-2 schedule) + lazy level 2 + new + best 1 → 4', () => {
    expect(
      stepsOf([
        card({ key: 'a', schedule: GAP1, best: 4 }),
        card({ key: 'b', schedule: GAP1 }),
        card({ key: 'c' }),
        card({ key: 'd', schedule: GAP1, best: 1 }),
      ]),
    ).toBe(4);
  });
});
