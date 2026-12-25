import { isReverseKey } from '../cards/reverse';
import { deckKey, deckOf } from '../decks/deck';
import { stuckFirst } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { answerKeys, choiceOutcome, sameKey, shuffle } from './choice';
import { answer, type RunnerAnswer, type Session } from './session';

// Normalising every back is the cost of a false-meaning check on each Today render: once per card
// object.
const keysByCard = new WeakMap<StoredCard, string[]>();
function answerKeysOf(word: StoredCard): string[] {
  let keys = keysByCard.get(word);
  if (!keys) keysByCard.set(word, (keys = answerKeys(word.back)));
  return keys;
}

/** Whether `other`'s back is a false meaning for a word with these right answers: not a reverse
 * card's (a word, not a meaning) and sharing no answer. */
const isFalse = (right: Set<string>) => (other: StoredCard) =>
  !isReverseKey(other.key) && !answerKeysOf(other).some((key) => right.has(key));

/** The answers right for `word`: its own and every same-front word's in `words`. */
function rightMeanings(word: StoredCard, words: StoredCard[]): Set<string> {
  const front = sameKey(word.front);
  const sameFront = words.filter((w) => sameKey(w.front) === front);
  return new Set([word, ...sameFront].flatMap(answerKeysOf));
}

/** Whether `words` holds a meaning false for `word` (stops at the first). */
export const hasFalseMeaning = (word: StoredCard, words: StoredCard[]): boolean =>
  words.some(isFalse(rightMeanings(word, words)));

/** A meaning false for `word` ("bank" twice counts as one word), the same deck's first. */
export function falseMeaning(word: StoredCard, words: StoredCard[], random: () => number) {
  const others = words.filter(isFalse(rightMeanings(word, words)));
  const deck = deckKey(deckOf(word));
  const sameDeck = others.filter((w) => deckKey(deckOf(w)) === deck);
  const from = sameDeck.length > 0 ? sameDeck : others;
  return from.length > 0 ? from[Math.floor(random() * from.length)].back : undefined;
}

/**
 * One swipe question: "card means meaning", true or false. `wrong` is its pair's false meaning, so a
 * re-ask asks the same pair; it is the card's own back when the pool had none (both questions true).
 */
export interface SwipeQuestion {
  card: StoredCard;
  truth: boolean;
  wrong: string;
}

/** The meaning a swipe question shows. */
export const meaningOf = (question: SwipeQuestion): string =>
  question.truth ? question.card.back : question.wrong;

/**
 * A swipe stage in play. `firstPass` asks each word's pair; `reasks` asks a missed word's pair once
 * more, after the whole first pass. `asked` counts answers given, so each question shown has its own
 * turn (a count of questions left would repeat: a miss takes two and adds two).
 */
export interface SwipeRun {
  firstPass: SwipeQuestion[];
  reasks: SwipeQuestion[];
  asked: number;
}

/** A word's true question and its false one, in random order (both true when `wrong` is its back). */
const pairOf = (card: StoredCard, wrong: string, random: () => number): SwipeQuestion[] =>
  shuffle(
    [
      { card, truth: true, wrong },
      { card, truth: wrong === card.back, wrong },
    ],
    random,
  );

const keyOf = (question: SwipeQuestion | undefined) => question?.card.key;

/**
 * `questions` with no word asked twice running (nor first, `after`'s word) while another word's
 * question waits: at each clash the next question of another word moves up.
 */
function unrepeated(questions: SwipeQuestion[], after?: string): SwipeQuestion[] {
  const order = [...questions];
  for (let i = 0; i < order.length; i++) {
    const before = i === 0 ? after : keyOf(order[i - 1]);
    if (keyOf(order[i]) !== before) continue;
    const other = order.findIndex((question, j) => j > i && keyOf(question) !== before);
    if (other < 0) break;
    order.splice(i, 0, ...order.splice(other, 1));
  }
  return order;
}

/**
 * Each pair's first question in a random word order, then each second in another, so twins sit
 * apart; within each, stuck words first. The draws are as they were before stuck words led.
 */
function spread(pairs: SwipeQuestion[][], random: () => number): SwipeQuestion[] {
  const deal = () => stuckFirst(shuffle(pairs, random), ([first]) => first.card);
  const firsts = deal().map(([first]) => first);
  const seconds = deal().map(([, second]) => second);
  return unrepeated([...firsts, ...seconds]);
}

/** The pairs waiting in `questions`, each in its order there. */
const pairsIn = (questions: SwipeQuestion[]): SwipeQuestion[][] =>
  [...new Set(questions.map(keyOf))].map((key) => questions.filter((q) => keyOf(q) === key));

/**
 * A swipe stage over `items`, the session's pending items it owns: each word's pair, its false
 * meaning from `pool` (the same deck's first), spread over the first pass; a resumed day's re-asks
 * spread after it.
 */
export function startSwipes(
  items: Session['pending'],
  pool: StoredCard[],
  random: () => number,
): SwipeRun {
  const pairs = (reask: boolean) =>
    items
      .filter((item) => item.reask === reask)
      .map(({ card }) => pairOf(card, falseMeaning(card, pool, random) ?? card.back, random));
  return { firstPass: spread(pairs(false), random), reasks: spread(pairs(true), random), asked: 0 };
}

/** The question in play: the first pass's next, then the re-asks'. */
export const currentSwipe = (run: SwipeRun): SwipeQuestion | undefined =>
  run.firstPass[0] ?? run.reasks[0];

/** A swipe's effect: the run after it, whether it was right, and an answer to save once a word is done. */
export interface SwipeResult {
  run: SwipeRun;
  right: boolean;
  answer?: RunnerAnswer;
}

/**
 * Says true or false to the question in play. A word is answered Hard once both its questions are
 * right, and Again at its first wrong one, which drops its twin and, in the first pass, asks its pair
 * once more after it. Accepting a false meaning logs it. Throws when no question is left.
 */
export function answerSwipe(run: SwipeRun, said: boolean, random: () => number): SwipeResult {
  const question = currentSwipe(run);
  if (!question) throw new Error('answerSwipe: no swipe question is left to answer');
  const key = question.card.key;
  const reasking = run.firstPass.length === 0;
  const rest = (reasking ? run.reasks : run.firstPass).slice(1);
  const right = said === question.truth;
  const twinLeft = rest.some((q) => keyOf(q) === key);
  const left = right ? rest : rest.filter((q) => keyOf(q) !== key);
  const firstPass = reasking ? [] : unrepeated(left, key);
  let reasks = reasking ? left : run.reasks;
  // Only a first-pass miss is asked again, as session's answer() queues it (the A9 test keeps both in step).
  if (!right && !reasking) {
    reasks = spread([...pairsIn(reasks), pairOf(question.card, question.wrong, random)], random);
  }
  const next = {
    firstPass,
    reasks: unrepeated(reasks, keyOf(firstPass.at(-1)) ?? key),
    asked: run.asked + 1,
  };
  if (right && twinLeft) return { run: next, right };
  const picked = said && !right ? { side: 'back' as const, text: meaningOf(question) } : undefined;
  return { run: next, right, answer: { key, outcome: choiceOutcome(right), picked } };
}

/**
 * The run after Edit word saved the word under `from` as `word` (from its other direction, elsewhere
 * in the round): its questions ask `word`, and one whose false meaning is now right for it (by
 * rightMeanings over `words`, as dealt) turns true, as a pair with no false meaning is.
 */
export function withEditedSwipe(
  run: SwipeRun,
  from: string,
  word: StoredCard,
  words: StoredCard[],
): SwipeRun {
  const right = rightMeanings(word, words);
  const edited = (question: SwipeQuestion): SwipeQuestion => {
    if (question.card.key !== from) return question;
    const stillFalse = !answerKeys(question.wrong).some((key) => right.has(key));
    return stillFalse ? { ...question, card: word } : { card: word, truth: true, wrong: word.back };
  };
  return { ...run, firstPass: run.firstPass.map(edited), reasks: run.reasks.map(edited) };
}

/** A Round session with its swipe stage in play. */
export interface SwipeState {
  session: Session;
  run: SwipeRun;
}

/** The state after a swipe; an answer applies only once it has saved. */
export function applySwipeResult(
  state: SwipeState,
  result: SwipeResult,
  saved?: boolean,
): SwipeState {
  if (!result.answer) return { ...state, run: result.run };
  if (!saved) return state;
  const { key, outcome } = result.answer;
  return { session: answer(state.session, outcome, key).session, run: result.run };
}
