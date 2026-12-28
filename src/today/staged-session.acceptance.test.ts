import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { nextBoard } from './matching';
import { GAME_NAMES, KIND_NAMES, stageName } from './rounds';
import { answer, stagedSession, startSession, type Session, type Stage } from './session';

// Acceptance, plan.md step 1 (session.ts Stage / stagedSession / answer placement, matching.ts
// nextBoard filter, rounds.ts GAME_NAMES / KIND_NAMES / stageName), with the "Amendments after plan
// review r1" (F1, F2, F5). request.md:21 "Inside a round the games run in stages: multiple choice →
// typing → new words (intro, then matching)"; request.md:25 "Everything else keeps working:
// Continue with kept re-asks (PR 8 keys them by card key)".

const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const cards = (...keys: string[]) => keys.map(card);
const right = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, 'right' as const]));

type Tagged = { card: StoredCard; reask: boolean; game?: string; stage?: number };
/** Each pending item as [key, game, stage, reask]. */
const items = (s: Session) =>
  (s.pending as Tagged[]).map((item) => [item.card.key, item.game, item.stage, item.reask]);
const answerAll = (s: Session, outcomes: ('right' | 'wrong')[]) =>
  outcomes.reduce((acc, outcome) => answer(acc, outcome).session, s);

/** The milestone review's C6 round: choice ×1, typing ×1, then 4 new words (intro, matching). */
const THREE_STAGES: Stage[] = [
  { game: 'choice', cards: cards('a') },
  { game: 'typing', cards: cards('b') },
  { game: 'matching', cards: cards('n0', 'n1', 'n2', 'n3'), intro: true },
];

describe('stagedSession (plan step 1)', () => {
  // Amendment F1: "stagedSession with ONE stage returns startSession(...) untouched (no game/stage
  // on items)"
  it('with one stage is startSession untouched: no game or stage on its items', () => {
    const live = cards('a', 'b', 'c');
    const one = stagedSession([{ game: 'choice', cards: live }], right('b'), ['b']);
    expect(one).toEqual(startSession(live, right('b'), ['b']));
    expect(one.pending.map((item) => Object.keys(item).sort())).toEqual([
      ['card', 'reask'],
      ['card', 'reask'],
      ['card', 'reask'],
    ]);
  });

  // plan Model: "within each stage: first-pass cards, then that stage's kept re-asks (C3 for
  // Continue)"; request.md:25 "Continue with kept re-asks"
  it("tags items with their stage's game and index; each stage asks its kept re-asks at its end", () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('a', 'b', 'c') },
        { game: 'typing', cards: cards('d', 'e') },
      ],
      right('b', 'd'),
      ['b', 'd'],
    );
    expect(items(s)).toEqual([
      ['a', 'choice', 0, false],
      ['c', 'choice', 0, false],
      ['b', 'choice', 0, true],
      ['e', 'typing', 1, false],
      ['d', 'typing', 1, true],
    ]);
    expect(s.missed).toBe(0);
  });

  // plan Model: stage = index into the round's stages, so an emptied stage keeps the next index
  it('keeps stage indexes when a stage has nothing left to ask', () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('a') },
        { game: 'typing', cards: cards('b') },
      ],
      right('a'),
    );
    expect(items(s)).toEqual([['b', 'typing', 1, false]]);
  });
});

describe('answer() places a miss at the end of its stage (plan step 1, C3)', () => {
  // plan Tests (C6) "a miss on the last card of stage 0 of [choice, typing, new] goes before typing"
  it('a miss on the last card of stage 0 of [choice, typing, new] is asked before typing', () => {
    const after = answerAll(stagedSession(THREE_STAGES, {}), ['wrong']);
    expect(items(after)).toEqual([
      ['a', 'choice', 0, true],
      ['b', 'typing', 1, false],
      ['n0', 'matching', 2, false],
      ['n1', 'matching', 2, false],
      ['n2', 'matching', 2, false],
      ['n3', 'matching', 2, false],
    ]);
    expect(after.missed).toBe(1);
  });

  // plan Model: "re-inserted before the first pending item of a later stage"
  it('a miss early in a stage waits behind the rest of that stage, not behind later stages', () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('a', 'b') },
        { game: 'typing', cards: cards('c') },
      ],
      {},
    );
    expect(items(answerAll(s, ['wrong']))).toEqual([
      ['b', 'choice', 0, false],
      ['a', 'choice', 0, true],
      ['c', 'typing', 1, false],
    ]);
  });

  // plan Tests (C6) "a miss in the last stage goes to the end"
  it('a miss in the last stage goes to the end', () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('a') },
        { game: 'typing', cards: cards('b', 'c') },
      ],
      {},
    );
    expect(items(answerAll(s, ['right', 'wrong']))).toEqual([
      ['c', 'typing', 1, false],
      ['b', 'typing', 1, true],
    ]);
  });

  // matching answers by key: a miss tapped mid-board in the last stage also goes to the end
  it('a keyed miss in the last stage goes to the end', () => {
    const s = answerAll(stagedSession(THREE_STAGES, {}), ['right', 'right']);
    expect(items(answer(s, 'wrong', 'n1').session).at(-1)).toEqual(['n1', 'matching', 2, true]);
  });

  // plan Tests (C6) "a one-stage session unchanged"
  it('a one-stage session still re-asks a miss at the end, untagged', () => {
    const after = answer(startSession(cards('a', 'b'), {}), 'wrong').session;
    expect(after.pending).toEqual([
      { card: card('b'), reask: false },
      { card: card('a'), reask: true },
    ]);
  });
});

// LT2a: practiceSession went with Practise weak words; its two stages, staged here, keep the rule.
describe('a choice-then-typing session (plan step 1, amendment F2)', () => {
  // plan step 3 / Screens changed: "a missed multiple-choice word is asked again before the typed
  // pass"
  it('asks a missed multiple-choice word again before the typed pass', () => {
    const after = answerAll(
      stagedSession(
        [
          { game: 'choice', cards: cards('k0', 'k1') },
          { game: 'typing', cards: cards('k0', 'k1') },
        ],
        {},
      ),
      ['wrong'],
    );
    expect(items(after)).toEqual([
      ['k1', 'choice', 0, false],
      ['k0', 'choice', 0, true],
      ['k0', 'typing', 1, false],
      ['k1', 'typing', 1, false],
    ]);
  });
});

describe('nextBoard plays only the matching stage (plan step 1, C2)', () => {
  const NEW = cards('n0', 'n1', 'n2', 'n3');

  // plan Tests "board of only the 4 new cards (no review fillers)"
  it('scores only the matching stage, not earlier review items', () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('r0', 'r1') },
        { game: 'matching', cards: NEW, intro: true },
      ],
      {},
    );
    expect(nextBoard(s, NEW, [])).toEqual(['n0', 'n1', 'n2', 'n3']);
  });

  // plan Model: "fillers come from the roundCards passed in" (the matching stage's cards)
  it('tops up with done matching-stage cards, never a pending review', () => {
    const s = stagedSession(
      [
        { game: 'choice', cards: cards('r0') },
        { game: 'matching', cards: NEW },
      ],
      right('n0', 'n1', 'n2'),
    );
    expect(nextBoard(s, NEW, [])).toEqual(['n3', 'n0', 'n1', 'n2']);
  });

  // plan Model: "an unset game is a one-stage matching round, as now" (regression)
  it('still scores a one-stage matching session, whose items carry no game', () => {
    expect(nextBoard(startSession(NEW, {}), NEW, [])).toEqual(['n0', 'n1', 'n2', 'n3']);
  });
});

describe('stage names (plan step 1, C7, amendment F5)', () => {
  // TodayScreen's current labels, moved to one source
  it('GAME_NAMES and KIND_NAMES live in rounds.ts with their current labels', () => {
    expect(GAME_NAMES).toEqual({
      choice: 'Multiple choice',
      pick: 'Pick the word', // M13 13.6b
      swipe: 'Swipe true or false', // M13 13.7c-1
      flip: 'Flip cards',
      unscramble: 'Spell the word', // M9 7.4; M13 13.4 renamed
      hint: 'Typing with a hint', // M9 7.3
      gap: 'Fill the gap', // M11 9.2
      sentence: 'Sentence builder', // M11 9.3
      typing: 'Typing',
      matching: 'Matching pairs',
    });
    // M4: no Review rows. LT2b: Keep going's "More new words" rows went.
    expect(KIND_NAMES).toEqual({ new: 'New words' });
  });

  // request.md:21 'A short "Next: Typing" style card'; C7 '"New words" for the intro stage'; B1:
  // an intro stage whose game fell back to choice is still "New words"
  it.each([
    [{ game: 'typing', cards: [] }, 'Typing'],
    [{ game: 'choice', cards: [] }, 'Multiple choice'],
    [{ game: 'flip', cards: [] }, 'Flip cards'],
    [{ game: 'matching', cards: [] }, 'Matching pairs'],
    [{ game: 'matching', cards: [], intro: true }, 'New words'],
    [{ game: 'choice', cards: [], intro: true }, 'New words'],
  ] as [Stage, string][])('stageName(%j) is "%s"', (stage, want) => {
    expect(stageName(stage)).toBe(want);
  });
});
