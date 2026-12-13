import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { answer, liveQueue, startSession, todayProgress, type Session } from './session';

// Sources: plan.md Step 2 (signatures and rules); request.md "A card missed in a session is
// re-asked once at the end of that session, but this doesn't change its schedule" and "A day with
// nothing due or new counts as complete for the streak".
// Notation: 'a b' = cards a, b in order; 'x!' = archived; in a session, 'a*' = a re-ask of a.
type Answered = Record<string, Outcome>;
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    return { key, front: key, back: key, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
const day = (reviews: string, newCards: string, answered: Answered = {}) => ({
  day: '2026-03-10',
  reviews: words(reviews),
  newCards: words(newCards),
  answered,
});
const keys = (list: StoredCard[]) => list.map((c) => c.key).join(' ');
const pending = (session: Session) =>
  session.pending.map((p) => p.card.key + (p.reask ? '*' : '')).join(' ');

describe('liveQueue', () => {
  // plan Step 2: reviews then newCards "in that persisted order", dropping a key with no card
  // (stale) or an archived card
  it.each([
    ['empty day', '', '', 'a', ''],
    ['one card', '', 'a', 'a', 'a'],
    ['reviews first, persisted order', 'c a', 'b', 'a b c', 'c a b'],
    ['a stale key', 'gone a', '', 'a', 'a'],
    ['an archived card', 'a', 'b', 'a b!', 'a'],
  ])('%s', (_, reviews, newCards, stored, live) => {
    expect(keys(liveQueue(day(reviews, newCards), cards(stored)))).toBe(live);
  });
});

describe('todayProgress', () => {
  // plan Step 2: total = live cards, done = live cards in answered, complete = done === total
  it.each([
    ['an empty queue is complete', '', {}, [0, 0, true]],
    ['one card, unanswered', 'a', {}, [0, 1, false]],
    ['one of three answered', 'a b c', { b: 'wrong' }, [1, 3, false]],
    ['all answered', 'a b', { a: 'right', b: 'wrong' }, [2, 2, true]],
    ['an answer for a dropped card', 'a', { gone: 'right' }, [0, 1, false]],
  ] as [string, string, Answered, unknown[]][])('%s', (_, live, answered, want) => {
    const { done, total, complete } = todayProgress(day(live, '', answered), cards(live));
    expect([done, total, complete]).toEqual(want);
  });
});

describe('startSession', () => {
  // plan Step 2: "the live cards not yet answered today (a reopened half-done day resumes)"
  it.each([
    ['no cards', '', {}, ''],
    ['a fresh day', 'a b', {}, 'a b'],
    ['a half-done day resumes', 'a b c', { b: 'wrong' }, 'a c'],
    ['all answered', 'a', { a: 'right' }, ''],
  ] as [string, string, Answered, string][])('%s', (_, live, answered, want) => {
    expect(pending(startSession(cards(live), answered))).toBe(want);
  });
});

describe('answer', () => {
  // plan Step 2: drops the head; record true on a first pass; only a first-pass `wrong` re-asks
  it.each([
    ['right', 'b'],
    ['slow', 'b'],
    ['typo', 'b'],
    ['wrong', 'b a*'],
  ] as [Outcome, string][])('first-pass %s → pending "%s", recorded', (outcome, want) => {
    const result = answer(startSession(cards('a b'), {}), outcome);
    expect([pending(result.session), result.record]).toEqual([want, true]);
  });

  // request.md: re-asked "once" and it "doesn't change its schedule" → not recorded, never again
  it.each(['wrong', 'right'] as Outcome[])('a re-ask answered %s: not recorded', (outcome) => {
    const { session: reasking } = answer(startSession(cards('a'), {}), 'wrong');
    expect(pending(reasking)).toBe('a*');
    const result = answer(reasking, outcome);
    expect([pending(result.session), result.record]).toEqual(['', false]);
  });

  // plan Step 2: "`answer` on an empty session returns it unchanged with `record: false`"
  it('leaves an empty session unchanged and records nothing', () => {
    const result = answer(startSession([], {}), 'right');
    expect([result.session.pending, result.record]).toEqual([[], false]);
  });

  // worked example: a wrong, b right, then a re-asked at the end and answered right → over
  it('runs a whole session of two cards with one miss', () => {
    let session = startSession(cards('a b'), {});
    const log: string[] = [];
    for (const outcome of ['wrong', 'right', 'right'] as Outcome[]) {
      const result = answer(session, outcome);
      log.push(`${pending(session).split(' ')[0]}:${result.record}`);
      session = result.session;
    }
    expect([log.join(' '), pending(session)]).toEqual(['a:true b:true a*:false', '']);
  });

  // Gate 1: startSession and answer don't change their inputs (a wrong answer appends a re-ask)
  it('leaves its inputs unchanged', () => {
    const live = cards('a b');
    const answered: Answered = {};
    const session = startSession(live, answered);
    const before = structuredClone({ live, answered, session });
    answer(session, 'wrong');
    expect({ live, answered, session }).toEqual(before);
  });
});
