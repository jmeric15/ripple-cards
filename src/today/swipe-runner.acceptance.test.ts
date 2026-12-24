import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard, WrongPick } from '../storage/db';
import { seededRandom } from './choice';
import { submitAnswer } from './Round';
import { startSession } from './session';
import {
  answerSwipe,
  applySwipeResult,
  currentSwipe,
  meaningOf,
  startSwipes,
  type SwipeQuestion,
  type SwipeState,
} from './swipe';

// Acceptance, M13 13.7b plan.md step 2: pairs and the stage runner, played through Round's own
// save path (`submitAnswer` with a stub save), so a "save" is what counts for the scheduler.
// Sources: design "Swipe true or false asks each word twice in the burst (real meaning and a wrong
// one) and counts right only if both are, so a guess is 1 in 4, like Multiple choice"; level
// table "Recognise … Hard" and "Wrong is Again everywhere"; milestone plan 13.7b "same deck
// first" and "accepting a false meaning gives `picked` (side back)"; 13.2 "`picked`: the wrong
// option as shown"; D4 "reverse cards don't swipe". Order, re-asks and `asked` are the plan's own.
const DAY_KEY = '2026-12-24';
const NOW = Date.UTC(2026, 11, 24, 9);
const DAY: DayRecord = { day: DAY_KEY, reviews: [], newCards: [], answered: {} };
const word = (key: string, back: string, deck = 'Spanish'): StoredCard => ({
  ...{ key, front: key, back, deck, tags: [], archived: false, createdAt: 1, best: 2 as const },
});
const PERRO = word('perro', 'dog');
const GATO = word('gato', 'cat');
// Each word's one wrong meaning is the other's back: "house" is another deck's, and "perro" is a
// reverse card's back, so neither may be offered.
const POOL = [PERRO, GATO, word('maison', 'house', 'French'), reverseOf(PERRO)];
const SEEDS = Array.from({ length: 20 }, (_, i) => `seed-${i}`);

interface Saved {
  key: string;
  outcome: Outcome;
  picked?: WrongPick;
}
const byKey = (a: Saved, b: Saved) => a.key.localeCompare(b.key);

/** Plays one burst over perro and gato, saying `say(question, isRealMeaning)` to each question. */
async function burst(seed: string, say: (q: SwipeQuestion, real: boolean) => boolean) {
  const random = seededRandom(seed);
  const session = startSession([PERRO, GATO], {});
  let state: SwipeState = { session, run: startSwipes(session.pending, POOL, random) };
  const shown: SwipeQuestion[] = [];
  const saved: Saved[] = [];
  const askedAtSave: Record<string, number> = {};
  const save = async (_: string, key: string, outcome: Outcome, __: number, picked?: WrongPick) => {
    saved.push({ key, outcome, picked });
    askedAtSave[key] = shown.filter((q) => q.card.key === key).length;
    return { ok: true as const, day: DAY };
  };
  for (let q = currentSwipe(state.run); q && shown.length < 50; q = currentSwipe(state.run)) {
    shown.push(q);
    const real = meaningOf(q) === q.card.back; // backs are distinct, so this is "true"
    const said = say(q, real);
    const result = answerSwipe(state.run, said, random);
    expect(result.right).toBe(said === real);
    const { answer } = result;
    const sent =
      answer &&
      (await submitAnswer(
        state.session,
        answer.outcome,
        DAY_KEY,
        NOW,
        save,
        answer.key,
        answer.picked,
      ));
    state = applySwipeResult(state, result, sent ? !sent.error : undefined);
  }
  expect(currentSwipe(state.run)).toBeUndefined(); // the burst ends
  return { shown, saved: saved.sort(byKey), askedAtSave };
}
const answerRight = (_: SwipeQuestion, real: boolean) => real;

describe('a swipe burst', () => {
  // design "asks each word twice in the burst (real meaning and a wrong one)"; the wrong one is
  // the same deck's ("same deck first"), never a reverse card's back (D4).
  it.each(SEEDS)('asks each word twice: its real meaning and a wrong one (%s)', async (seed) => {
    const { shown } = await burst(seed, answerRight);
    expect(shown.map((q) => `${q.card.key} ${meaningOf(q)} ${q.truth}`).sort()).toEqual([
      'gato cat true',
      'gato dog false',
      'perro cat false',
      'perro dog true',
    ]);
  });

  // design "counts right only if both are"; Recognise grades Hard, which is `recognised`.
  it.each(SEEDS)('both right: one save per word, recognised, after both (%s)', async (seed) => {
    const { saved, askedAtSave } = await burst(seed, answerRight);
    expect(saved).toEqual([
      { key: 'gato', outcome: 'recognised' },
      { key: 'perro', outcome: 'recognised' },
    ]);
    expect(askedAtSave).toEqual({ gato: 2, perro: 2 });
  });

  // "Wrong is Again everywhere": either question missed makes the word `wrong`, saved once.
  // Accepting the wrong meaning logs it as `picked`, side back, text as shown; rejecting the real
  // meaning picks no option, so it logs none. The other word still counts on its own.
  it.each([
    ['rejecting its real meaning', true, undefined],
    ['accepting its wrong meaning', false, { side: 'back', text: 'cat' }],
  ] as const)('perro missed by %s: saved wrong once', async (_, missReal, picked) => {
    for (const seed of SEEDS) {
      let missed = false;
      const { saved } = await burst(seed, (q, real) => {
        const miss = !missed && q.card.key === 'perro' && real === missReal;
        missed ||= miss;
        return miss ? !real : real;
      });
      expect(saved).toEqual([
        { key: 'gato', outcome: 'recognised' },
        { key: 'perro', outcome: 'wrong', picked },
      ]);
    }
  });

  // design "so a guess is 1 in 4, like Multiple choice": random True/False over 2,000 words
  // (5 standard errors is ±0.05). Whatever is answered, re-asks included, only the word's own
  // pair is shown: never another deck's meaning or a reverse card's back.
  it('a guess counts right 1 time in 4', async () => {
    const guess = seededRandom('guess');
    let right = 0;
    let words = 0;
    for (let i = 0; i < 1000; i++) {
      const { shown, saved } = await burst(`guess-${i}`, () => guess() < 0.5);
      for (const q of shown) expect(['dog', 'cat']).toContain(meaningOf(q));
      right += saved.filter((s) => s.outcome === 'recognised').length;
      words += saved.length;
    }
    expect(words).toBe(2000);
    expect(right / words).toBeCloseTo(0.25, 1);
  });
});
