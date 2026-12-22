import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { cardStates, levelCounts } from '../stats/stats';
import { BUILD_DAYS, LEVEL_NAMES, MATURE_DAYS, TYPING_DAYS, levelOf } from './stage';

// Acceptance, plan.md Step 1 (levelOf). request.md:64–66 the one rule: no schedule → 1 Meet;
// gap = due − lastReview: < 3 d → 2 Recognise, 3–7 d → 3 Build, 7–21 d → 4 Recall, ≥ 21 d → 5 Master;
// thresholds reuse TYPING_DAYS (7) and MATURE_DAYS (21), new BUILD_DAYS 3; Master ≡ learnt.
const DAY = 86_400_000;
const OLD = Date.UTC(2026, 0, 1);
const schedule = (gapDays: number) => ({
  ...{ due: OLD + gapDays * DAY, lastReview: OLD },
  ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
/** A card; `gapDays` sets its schedule (due − lastReview), absent = never answered. */
const card = (key: string, gapDays?: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(gapDays === undefined ? {} : { schedule: schedule(gapDays) }),
});

describe('level names and thresholds (plan.md Step 1)', () => {
  // request.md:64 the five names, in order; plan.md Step 1 LEVEL_NAMES
  it('names the five levels Meet, Recognise, Build, Recall, Master', () => {
    expect([...LEVEL_NAMES]).toEqual(['Meet', 'Recognise', 'Build', 'Recall', 'Master']);
  });

  // request.md:65–66 "new BUILD_DAYS 3"; TYPING_DAYS 7 and MATURE_DAYS 21 reused, unchanged
  it('has BUILD_DAYS 3, TYPING_DAYS 7 and MATURE_DAYS 21', () => {
    expect(BUILD_DAYS).toBe(3);
    expect(TYPING_DAYS).toBe(7);
    expect(MATURE_DAYS).toBe(21);
  });
});

describe('levelOf (plan.md Step 1)', () => {
  // request.md:64 "no schedule → 1 Meet"
  it('gives level 1 (Meet) to a card with no schedule', () => {
    expect(levelOf({})).toBe(1);
    expect(levelOf({ schedule: undefined })).toBe(1);
  });

  // request.md:64–65 each gap boundary, worked by hand: < 3 → 2, 3–7 → 3, 7–21 → 4, ≥ 21 → 5
  it.each([
    [0, 2],
    [1, 2],
    [2.99, 2],
    [3, 3],
    [6.99, 3],
    [7, 4],
    [20.99, 4],
    [21, 5],
    [365, 5],
  ])('a %s-day gap is level %s', (gapDays, level) => {
    expect(levelOf({ schedule: schedule(gapDays) })).toBe(level);
  });
});

describe('levelCounts (plan.md Step 1)', () => {
  // plan.md Step 1: five counts, index = level − 1; empty deck → [0,0,0,0,0]
  it('counts an empty deck as five zeros', () => {
    expect(levelCounts([])).toEqual([0, 0, 0, 0, 0]);
  });

  // plan.md Step 1: archived skipped
  it('counts an all-archived deck as five zeros', () => {
    const cards = [card('a', undefined, true), card('b', 1, true), card('c', 30, true)];
    expect(levelCounts(cards)).toEqual([0, 0, 0, 0, 0]);
  });

  // By hand: Meet a b; Recognise c(0) d(2.99); Build e(3) f(6.99); Recall g(7); Master h(21);
  // the archived x* (one per level) are left out.
  it('counts a 2/2/2/1/1 deck by level and leaves archived cards out', () => {
    const cards = [
      ...[card('a'), card('b'), card('c', 0), card('d', 2.99)],
      ...[card('e', 3), card('f', 6.99), card('g', 7), card('h', 21)],
      ...[card('x1', undefined, true), card('x2', 1, true), card('x3', 4, true)],
      ...[card('x4', 10, true), card('x5', 40, true)],
    ];
    expect(levelCounts(cards)).toEqual([2, 2, 2, 1, 1]);
  });

  it('counts a one-card deck', () => {
    expect(levelCounts([card('a', 20.99)])).toEqual([0, 0, 0, 1, 0]);
  });

  // request.md:66 "Master ≡ learnt (cardStage) — same constant, so Today's ladder and Stats'
  // Mature agree"; plan.md Step 1: Meet = new, levels 2–4 = learning
  it("agrees with Stats' New / Learning / Mature on a mixed deck", () => {
    const cards = [
      ...[card('a'), card('b', 2), card('c', 5), card('d', 8), card('e', 20.99)],
      ...[card('f', 21), card('g', 50), card('x', 30, true)],
    ];
    const [meet, recognise, build, recall, master] = levelCounts(cards);
    expect(master).toBe(2);
    expect(cardStates(cards)).toEqual({
      new: meet,
      learning: recognise + build + recall,
      learnt: master,
    });
  });
});
