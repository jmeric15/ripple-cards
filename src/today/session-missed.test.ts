import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { answer, startSession, type Session } from './session';

// Acceptance, plan.md:34-39 (Step 1): `Session.missed` counts cards answered wrong on their first
// answer this session; startSession sets 0; a re-ask never counts; every answer() keeps the field.
const cards = (...keys: string[]): StoredCard[] =>
  keys.map((key) => ({ key, front: key, back: key, tags: [], archived: false, createdAt: 1 }));
const run = (session: Session, outcomes: Outcome[]) =>
  outcomes.reduce((s, outcome) => answer(s, outcome).session, session);

describe('Session.missed (plan.md:34-39)', () => {
  // plan.md:35 "`startSession` sets 0"
  it('starts at 0, on a fresh and an empty session', () => {
    expect(startSession(cards('a', 'b'), {}).missed).toBe(0);
    expect(startSession([], {}).missed).toBe(0);
  });

  // plan.md:38-39 "wrong first answer counts ... right/slow/typo don't"
  it.each([
    ['wrong', 1],
    ['right', 0],
    ['slow', 0],
    ['typo', 0],
  ] as [Outcome, number][])('a first answer of %s → missed %i', (outcome, want) => {
    expect(answer(startSession(cards('a', 'b'), {}), outcome).session.missed).toBe(want);
  });

  // plan.md:36 "adds 1 when the answer is recorded (not a re-ask)"; plan.md:39 "a re-ask's wrong
  // doesn't". Worked example: a wrong, b wrong, then a* wrong, b* right → 2 cards missed.
  it('counts each card once: re-asks never add', () => {
    const session = run(startSession(cards('a', 'b'), {}), ['wrong', 'wrong', 'wrong', 'right']);
    expect(session).toEqual({ pending: [], missed: 2 });
  });

  // plan.md:37 "returns `{ ...session, pending, missed }` so no path drops the field"
  it('keeps the count through right answers and an unknown key', () => {
    const missedOne = run(startSession(cards('a', 'b', 'c'), {}), ['wrong', 'right']);
    expect(missedOne.missed).toBe(1);
    expect(answer(missedOne, 'wrong', 'nope').session.missed).toBe(1);
  });
});
