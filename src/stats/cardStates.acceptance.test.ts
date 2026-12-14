import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { cardStates } from './stats';

// Acceptance, plan.md Step 1: "stats.ts cardStates uses cardStage and returns Record<Stage>
// (`learnt` replaces `mature`)". request.md:19 "Learnt (21 days or more)".
const DAY = 86_400_000;
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, intervalDays?: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: OLD },
  ...(intervalDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + intervalDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});

describe('cardStates by stage', () => {
  // plan.md:14–15 keys new / learning / learnt; plan.md:8 the 21-day boundary; archived cards stay
  // out (the existing cardStates rule, kept). By hand: new n1 n2; learning 0 d, 20.99 d; learnt
  // 21 d, 40 d, 100 d; the archived 30-day card isn't counted.
  it('counts active cards as new, learning and learnt', () => {
    const deck = [
      ...[card('n1'), card('n2'), card('l0', 0), card('l20', 20.99)],
      ...[card('m21', 21), card('m40', 40), card('m100', 100), card('gone', 30, true)],
    ];
    expect(cardStates(deck)).toEqual({ new: 2, learning: 2, learnt: 3 });
  });

  // plan.md:14 Record<Stage>: an empty deck still has all three keys
  it('counts zero of each for no cards', () => {
    expect(cardStates([])).toEqual({ new: 0, learning: 0, learnt: 0 });
  });
});
