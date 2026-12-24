import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard, WrongPick } from '../storage/db';
import { seededRandom } from './choice';
import { submitAnswer } from './Round';
import { answer, stagedSession, startSession, type Session } from './session';
import {
  answerSwipe,
  applySwipeResult,
  currentSwipe,
  meaningOf,
  startSwipes,
  withEditedSwipe,
  type SwipeQuestion,
  type SwipeRun,
  type SwipeState,
} from './swipe';

// M13 13.7b: the swipe stage's order, re-asks and turns, and the runner kept in step with a Round
// session (A9). The rule and the scoring are in the swipe acceptance tests.
const DAY_KEY = '2026-12-24';
const DAY: DayRecord = { day: DAY_KEY, reviews: [], newCards: [], answered: {} };
const word = (key: string, back = `${key} meaning`): StoredCard => ({
  ...{ key, front: key, back, deck: 'Spanish', tags: [], archived: false, createdAt: 1 },
});
const WORDS = 'abcdefgh'.split('').map((key) => word(key));
const [A, B, C] = WORDS;
/** A random that never swaps in a shuffle and takes the last false meaning. */
const KEEP = () => 0.999;
const keys = (questions: SwipeQuestion[]) => questions.map((q) => q.card.key).join(' ');
const ask = (card: StoredCard, truth: boolean, wrong = 'other'): SwipeQuestion => ({
  ...{ card, truth, wrong },
});
const run = (firstPass: SwipeQuestion[], reasks: SwipeQuestion[] = []): SwipeRun => ({
  ...{ firstPass, reasks, asked: 0 },
});

interface Played {
  /** Each question shown and what was said to it, in order. */
  shown: { q: SwipeQuestion; said: boolean }[];
  saved: { key: string; outcome: Outcome; picked?: WrongPick; answersBefore: number }[];
  state: SwipeState;
}

/**
 * Plays the swipe stage over `items` of `session` to the end, through Round's own save path, saying
 * `say(question)` to each. Checks on every answer that its key is pending and that the run empties
 * when the session's pending list does (the stage is the last one left).
 */
async function play(
  session: Session,
  items: Session['pending'],
  random: () => number,
  say: (q: SwipeQuestion) => boolean,
): Promise<Played> {
  let state: SwipeState = { session, run: startSwipes(items, WORDS, random) };
  const shown: Played['shown'] = [];
  const saved: Played['saved'] = [];
  const save = async (_: string, key: string, outcome: Outcome, __: number, picked?: WrongPick) => {
    const answersBefore = shown.filter(({ q }) => q.card.key === key).length;
    saved.push({ key, outcome, picked, answersBefore });
    return { ok: true as const, day: DAY };
  };
  for (let q = currentSwipe(state.run); q; q = currentSwipe(state.run)) {
    const said = say(q);
    shown.push({ q, said });
    const result = answerSwipe(state.run, said, random);
    const sent = result.answer;
    if (sent) expect(state.session.pending.map((i) => i.card.key)).toContain(sent.key);
    const submitted =
      sent &&
      (await submitAnswer(state.session, sent.outcome, DAY_KEY, 1, save, sent.key, sent.picked));
    state = applySwipeResult(state, result, submitted ? !submitted.error : undefined);
    expect(currentSwipe(state.run) === undefined).toBe(state.session.pending.length === 0);
  }
  return { shown, saved, state };
}

/** The question shown repeats the word before only when every question left in its pass is that word's. */
function checkOrder(shown: SwipeQuestion[], passes: SwipeQuestion[][]) {
  shown.forEach((q, i) => {
    if (i === 0 || shown[i - 1].card.key !== q.card.key) return;
    expect(passes[i].every((left) => left.card.key === q.card.key)).toBe(true);
  });
}

describe('the swipe order', () => {
  it('deals each true question in item order, then each false one, when nothing is shuffled', () => {
    const { firstPass } = startSwipes(startSession([A, B, C], {}).pending, WORDS, KEEP);
    expect(firstPass.map((q) => `${q.card.key} ${q.truth}`)).toEqual([
      ...['a true', 'b true', 'c true', 'a false', 'b false', 'c false'],
    ]);
    expect(firstPass.map(meaningOf).slice(3)).toEqual(Array(3).fill('h meaning'));
  });

  it('shuffles both the word order and which of its pair comes first (1,000 seeded deals)', () => {
    let firstIsA = 0;
    let firstIsTrue = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const random = seededRandom(`deal-${seed}`);
      const [first] = startSwipes(startSession([A, B], {}).pending, WORDS, random).firstPass;
      if (first.card.key === 'a') firstIsA++;
      if (first.truth) firstIsTrue++;
    }
    expect(firstIsA / 1000).toBeCloseTo(0.5, 1);
    expect(firstIsTrue / 1000).toBeCloseTo(0.5, 1);
  });

  it("shuffles the second questions' word order on its own (1,000 seeded 3-word deals)", () => {
    let asItems = 0;
    let asFirsts = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const random = seededRandom(`seconds-${seed}`);
      const dealt = keys(startSwipes(startSession([A, B, C], {}).pending, WORDS, random).firstPass);
      const [firsts, seconds] = [dealt.slice(0, 5), dealt.slice(6)];
      if (seconds === 'a b c') asItems++;
      if (seconds === firsts) asFirsts++;
    }
    // Each of the 6 orders about equally often, with no tie to the item order or the first half's.
    expect(asItems / 1000).toBeCloseTo(1 / 6, 1);
    expect(asFirsts / 1000).toBeCloseTo(1 / 6, 1);
  });

  it("closes the gap a dropped twin leaves: a b c a' c' b', a missed → b c b' c'", () => {
    const dealt = [ask(A, false), ask(B, true), ask(C, true), ask(A, true), ask(C, false)];
    const { run: after } = answerSwipe(run([...dealt, ask(B, false)]), true, KEEP);
    expect(keys(after.firstPass)).toBe('b c b c');
  });

  it('never asks a word twice running while another waits in its pass (300 seeded bursts)', async () => {
    for (let seed = 0; seed < 300; seed++) {
      const random = seededRandom(`order-${seed}`);
      const session = startSession(WORDS.slice(0, 2 + (seed % 7)), {});
      let state: SwipeState = { session, run: startSwipes(session.pending, WORDS, random) };
      const shown: SwipeQuestion[] = [];
      const passes: SwipeQuestion[][] = [];
      const wrongs = new Map<string, string>();
      for (let q = currentSwipe(state.run); q; q = currentSwipe(state.run)) {
        shown.push(q);
        passes.push(state.run.firstPass.length > 0 ? state.run.firstPass : state.run.reasks);
        expect(wrongs.get(q.card.key) ?? q.wrong).toBe(q.wrong); // one pair per word, re-asks too
        wrongs.set(q.card.key, q.wrong);
        const result = answerSwipe(state.run, random() < 0.7 === q.truth, random);
        state = applySwipeResult(state, result, true);
      }
      checkOrder(shown, passes);
    }
  });
});

describe('re-asks', () => {
  it('a first-pass miss asks the same pair again after the whole first pass', () => {
    const start = run([ask(A, false, 'b meaning'), ask(B, true), ask(A, true, 'b meaning')]);
    const { run: after } = answerSwipe(start, true, KEEP);
    expect(keys(after.firstPass)).toBe('b');
    expect(after.reasks.map((q) => `${q.card.key} ${meaningOf(q)}`).sort()).toEqual([
      ...['a a meaning', 'a b meaning'],
    ]);
  });

  it('a missed re-ask is not asked again, and drops its twin', () => {
    const { run: after, answer: given } = answerSwipe(
      run([], [ask(A, true), ask(B, true), ask(A, false), ask(B, false)]),
      false,
      KEEP,
    );
    expect(keys(after.reasks)).toBe('b b');
    expect(given).toMatchObject({ key: 'a', outcome: 'wrong' });
  });

  it("spreads two re-ask words, and after the first pass's last miss starts on the other word", () => {
    const waiting = [ask(B, true), ask(B, false)];
    // A random of 0 puts a's new pair first; the re-asks follow a's miss, so b moves up.
    const { run: after } = answerSwipe(run([ask(A, true)], waiting), false, () => 0);
    expect(keys(after.reasks)).toBe('b a b a');
  });

  it('spreads three re-ask words: misses on a, b and c re-ask a b c a b c', () => {
    const missEach = (state: SwipeRun) => answerSwipe(state, !currentSwipe(state)!.truth, KEEP).run;
    const dealt = [A, B, C, A, B, C].map((card, i) => ask(card, i < 3));
    const after = [0, 1, 2].reduce(missEach, run(dealt));
    expect(after.firstPass).toEqual([]);
    expect(keys(after.reasks)).toBe('a b c a b c');
  });

  it("a resumed day's re-asks wait in the re-asks only", () => {
    const session = startSession([A, B, C], { a: 'wrong' }, ['a']);
    const resumed = startSwipes(session.pending, WORDS, KEEP);
    expect(keys(resumed.firstPass).split(' ').sort().join(' ')).toBe('b b c c');
    expect(keys(resumed.reasks)).toBe('a a');
  });

  it('a word with no false meaning is asked true twice, its re-ask too', () => {
    const alone = word('solo', 'only');
    const { firstPass } = startSwipes(startSession([alone], {}).pending, [alone], KEEP);
    expect(firstPass.map((q) => q.truth)).toEqual([true, true]);
    const { run: after } = answerSwipe(run(firstPass), false, KEEP);
    expect(after.reasks.map((q) => `${q.truth} ${meaningOf(q)}`)).toEqual([
      'true only',
      'true only',
    ]);
  });
});

describe('answering', () => {
  it('counts every answer, so each question shown has its own turn', () => {
    let state = run([ask(A, true), ask(B, true), ask(A, false), ask(B, false)]);
    const turns = [state.asked];
    for (const said of [true, false, true, true, false]) {
      state = answerSwipe(state, said, KEEP).run;
      turns.push(state.asked);
    }
    expect(turns).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('applies an answer only once saved; a swipe with nothing to save moves the run alone', () => {
    const session = startSession([A, B], {});
    const state: SwipeState = { session, run: run([ask(A, true), ask(B, true), ask(A, false)]) };
    const first = answerSwipe(state.run, true, KEEP);
    expect(applySwipeResult(state, first)).toEqual({ session, run: first.run });
    const miss = answerSwipe(state.run, false, KEEP);
    expect(applySwipeResult(state, miss, false)).toBe(state);
    const saved = applySwipeResult(state, miss, true);
    expect(saved.session).toEqual(answer(session, 'wrong', 'a').session);
    expect(saved.run).toBe(miss.run);
  });

  it('throws when no question is left', () => {
    const empty = run([]);
    expect(() => answerSwipe(empty, true, KEEP)).toThrow('no swipe question is left');
  });
});

describe('the runner keeps a Round session in step (A9, seeded bursts)', () => {
  const staged = (words: StoredCard[]) => {
    let session = stagedSession(
      [
        { game: 'choice', cards: [word('x'), word('y')] },
        { game: 'choice', cards: words },
      ],
      {},
    );
    for (const key of ['x', 'y']) session = answer(session, 'recognised', key).session;
    return session;
  };
  const shapes = { staged, 'one-stage': (words: StoredCard[]) => startSession(words, {}) };

  /** What a word's first two answers say should be saved: its first wrong one, else Hard after both. */
  const expected = (answers: Played['shown']) => {
    const missAt = answers
      .slice(0, 2)
      .findIndex(({ q, said }) => said !== (meaningOf(q) === q.card.back));
    if (missAt < 0) return { outcome: 'recognised', picked: undefined, answersBefore: 2 };
    const { q, said } = answers[missAt];
    const picked = said ? { side: 'back', text: meaningOf(q) } : undefined;
    return { outcome: 'wrong', picked, answersBefore: missAt + 1 };
  };

  it.each(Object.entries(shapes))(
    '%s: each word saved once, as its first two answers say',
    async (_, make) => {
      for (let seed = 0; seed < 200; seed++) {
        const random = seededRandom(`a9-${seed}`);
        const words = WORDS.slice(0, 2 + (seed % 5));
        const session = make(words);
        const { shown, saved, state } = await play(
          session,
          session.pending,
          random,
          () => random() < 0.6,
        );
        expect(saved.map((entry) => entry.key).sort()).toEqual(words.map((w) => w.key)); // re-asks never save
        for (const { key, ...entry } of saved) {
          expect(entry).toEqual(expected(shown.filter(({ q }) => q.card.key === key)));
        }
        expect(state.session.missed).toBe(
          saved.filter((entry) => entry.outcome === 'wrong').length,
        );
      }
    },
  );
});

// 13.7c-1: Edit word on a word's other direction, elsewhere in the round, re-keys it in the stage.
describe('withEditedSwipe', () => {
  const edited = { ...A, key: 'a2', front: 'a fixed' };
  it('asks the edited word under its new key, in both lists, its false meanings kept', () => {
    const before = run([ask(A, true, 'b meaning'), ask(B, false)], [ask(A, false, 'b meaning')]);
    const after = withEditedSwipe(before, 'a', edited, WORDS);
    expect(after.firstPass).toEqual([ask(edited, true, 'b meaning'), ask(B, false)]);
    expect(after.reasks).toEqual([ask(edited, false, 'b meaning')]);
  });

  it('turns true a false meaning the new back now shares an answer with', () => {
    const widened = { ...A, back: 'a meaning; b meaning' };
    const after = withEditedSwipe(run([ask(A, false, 'b meaning')]), 'a', widened, WORDS);
    expect(after.firstPass).toEqual([ask(widened, true, 'a meaning; b meaning')]);
    expect(meaningOf(after.firstPass[0])).toBe('a meaning; b meaning');
  });

  it('turns true a false meaning that is a same-front word’s, once the front is fixed to it', () => {
    const fixed = { ...A, front: 'b' }; // B's front: "b meaning" is now a right meaning
    const after = withEditedSwipe(run([ask(A, false, 'b meaning')]), 'a', fixed, WORDS);
    expect(after.firstPass).toEqual([ask(fixed, true, 'a meaning')]);
  });
});
