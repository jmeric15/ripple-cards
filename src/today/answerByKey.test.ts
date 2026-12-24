import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { submitAnswer } from './Round';
import { answer, type Session } from './session';

// Sources: plan.md Step 1 (`answer(session, outcome, key = head's key)` answers the first pending
// item with that key, first pass or re-ask, same re-ask/record rules; unknown key → unchanged,
// record false; submitAnswer passes `key` through to save); request.md "A card missed in a
// session is re-asked once at the end of that session, but this doesn't change its schedule".
// Notation: 'a b*' = pending a (first pass), then b's re-ask.
const NOW = Date.UTC(2026, 2, 10, 9);
const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const session = (list: string): Session => ({
  pending: list.split(' ').map((w) => ({ card: card(w.replace('*', '')), reask: w.endsWith('*') })),
  missed: 0,
});
const pending = (s: Session) => s.pending.map((p) => p.card.key + (p.reask ? '*' : '')).join(' ');
const DAY: DayRecord = { day: DAY_KEY, reviews: ['a', 'b', 'c'], newCards: [], answered: {} };
const okSave = () => vi.fn(async () => ({ ok: true as const, day: DAY }));

describe('answer by key', () => {
  it.each([
    // plan Step 1: a key that is not the head is answered; the head stays pending
    ['b right, not the head', 'a b c', 'right', 'b', 'a c', true],
    ['b wrong, re-asked at the end', 'a b c', 'wrong', 'b', 'a c b*', true],
    // plan Step 1: "first pass or re-ask"; a re-ask is never recorded (request.md)
    ['a re-ask found by key', 'c a*', 'right', 'a', 'c', false],
    // plan Step 1: "the first pending item with that card key"
    ['the first pass before its re-ask', 'a b a*', 'right', 'a', 'b a*', true],
    // plan Step 1: "unknown key → unchanged, record false"
    ['an unknown key', 'a b', 'right', 'z', 'a b', false],
  ] as [string, string, Outcome, string, string, boolean][])(
    '%s',
    (_, list, outcome, key, want, record) => {
      const result = answer(session(list), outcome, key);
      expect([pending(result.session), result.record]).toEqual([want, record]);
    },
  );
});

describe('submitAnswer with a key', () => {
  // plan Step 1: "a key that is NOT the head → save receives that key and the head stays pending;
  // a re-ask found by key → record false, no save; an unknown key → unchanged, no save"
  it.each([
    // M13 13.3: save also gets the wrong pick (`picked`), here none.
    [
      'saves the keyed card, not the head',
      'a b c',
      'b',
      [[DAY_KEY, 'b', 'wrong', NOW, undefined]],
      'a c b*',
    ],
    ['does not save a re-ask', 'b a*', 'a', [], 'b'],
    ['does not save an unknown key', 'a b', 'z', [], 'a b'],
  ])('%s', async (_, list, key, saves, want) => {
    const save = okSave();
    const result = await submitAnswer(session(list), 'wrong', DAY_KEY, NOW, save, key);
    expect([save.mock.calls, pending(result.session)]).toEqual([saves, want]);
  });
});
