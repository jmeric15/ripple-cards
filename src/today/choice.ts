import { isReverseKey } from '../cards/reverse';
import { deckKey, deckOf } from '../decks/deck';
import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { gapOf } from './gap';
import { answerParts, isSingleAnswer, normaliseTyped } from './typing';

/** Options in a multiple-choice question: the right back and three from other cards. */
export const CHOICE_COUNT = 4;

/** The outcome of a pick: picking the answer from options is recognising it, so Hard at best. */
export const choiceOutcome = (correct: boolean): Outcome => (correct ? 'recognised' : 'wrong');

/** Two backs are the same answer when they match after trimming, NFC and case-folding. */
export const sameKey = (back: string) => back.trim().normalize('NFC').toLowerCase();

/**
 * The distinct backs of the active words (never reverse cards), each in the spelling first seen:
 * forward questions' options, and the count that picks choice or flip for both directions.
 */
export function backPool(cards: StoredCard[]): string[] {
  const byKey = new Map<string, string>();
  for (const card of cards) {
    if (card.archived || isReverseKey(card.key) || byKey.has(sameKey(card.back))) continue;
    byKey.set(sameKey(card.back), card.back);
  }
  return [...byKey.values()];
}

/** Reverse questions' answers: per deck and meaning, every front with it. */
export type FrontGroups = Record<string, string[]>;

// A newline can't be in a deck name, so deck and meaning can't run together.
const groupOf = (word: Pick<StoredCard, 'back' | 'deck'>) =>
  `${deckKey(deckOf(word))}\n${sameKey(word.back)}`;
/** What a back-to-front option's group of fronts is joined with, as shown and as a pick logs it. */
export const FRONT_GROUP_JOINER = ' / ';
// checkTyped splits "/" into alternatives, so any front of the group is a right typed answer.
const joined = (fronts: string[]) => fronts.join(FRONT_GROUP_JOINER);
const withFront = (fronts: string[] | undefined, front: string) =>
  fronts?.some((f) => sameKey(f) === sameKey(front)) ? fronts : [...(fronts ?? []), front];

/**
 * The active words' FrontGroups: a reverse card's right answers are its word's front and every
 * other front in the same deck with the same back (synonyms), distinct by sameKey.
 */
export function frontGroups(cards: StoredCard[]): FrontGroups {
  const groups: FrontGroups = {};
  for (const card of cards) {
    if (!card.archived && !isReverseKey(card.key)) {
      groups[groupOf(card)] = withFront(groups[groupOf(card)], card.front);
    }
  }
  return groups;
}

/**
 * `card` as a round asks it: a reverse card's back is its own word's front, then the synonyms in
 * its group, joined (so any is right, typed or picked); a forward card is itself. Hints and puzzles
 * read the card itself, so they stay its own word's.
 */
export const askedCard = (card: StoredCard, fronts: FrontGroups): StoredCard =>
  isReverseKey(card.key) ? { ...card, back: joined(rightFronts(card, fronts)) } : card;

/** A reverse card's right answers: its own word's front first, then its group's synonyms. */
function rightFronts(card: StoredCard, fronts: FrontGroups): string[] {
  const group = fronts[groupOf({ back: card.front, deck: card.deck })] ?? [];
  return [card.back, ...group.filter((f) => sameKey(f) !== sameKey(card.back))];
}

/**
 * A back's answers as typing compares them, accents, punctuation and spaces free: "(el) perro" is
 * "elperro" and "perro". A part with nothing left (all punctuation) is never right, so it's dropped.
 * Two backs sharing one of these could each be right for the other's word.
 */
export const answerKeys = (back: string): string[] =>
  answerParts(back)
    .map((a) => normaliseTyped(a, false).replace(/ /g, ''))
    .filter((a) => a !== '');

/**
 * The options `card`'s question draws from: the backs; or for a reverse card its right answers,
 * then every other group (distinct) holding none of them, so a right answer is never a wrong option.
 */
export function optionPool(card: StoredCard, pool: string[], fronts: FrontGroups): string[] {
  if (!isReverseKey(card.key)) return pool;
  const right = rightFronts(card, fronts);
  // Compared answer by answer, as checkTyped compares them with accents free: "perro / chucho"
  // holds "perro", "el perro" is "(el) perro". So no wrong option would be right typed.
  const answers = (group: string[]) => group.flatMap(answerKeys);
  const rightAnswers = new Set(answers(right));
  // Keyed by its fronts in any order, first seen kept: two decks' same synonyms are one option,
  // and the right answers' own group is never offered again.
  const keyOf = (group: string[]) => group.map(sameKey).sort().join('\n');
  const options = new Map([[keyOf(right), joined(right)]]);
  for (const group of Object.values(fronts)) {
    if (!options.has(keyOf(group)) && !answers(group).some((a) => rightAnswers.has(a))) {
      options.set(keyOf(group), joined(group));
    }
  }
  return [...options.values()];
}

/**
 * The groups after a word's fields change from `before` to `after` (an Edit word in a round): its
 * old front leaves its old group (so it's never offered twice), its new front joins its new group.
 */
export function editedFronts(
  fronts: FrontGroups,
  before: Pick<StoredCard, 'front' | 'back' | 'deck'>,
  after: Pick<StoredCard, 'front' | 'back' | 'deck'>,
): FrontGroups {
  const next = { ...fronts };
  const left = (next[groupOf(before)] ?? []).filter((f) => sameKey(f) !== sameKey(before.front));
  if (left.length > 0) next[groupOf(before)] = left;
  else delete next[groupOf(before)];
  next[groupOf(after)] = withFront(next[groupOf(after)], after.front);
  return next;
}

/**
 * The pool after a card's back changes from `oldBack` to `newBack`. It never shrinks, so a round's
 * game (choice or flip) can't switch partway: when the new back is already there, the old one stays.
 */
export function editedPool(pool: string[], oldBack: string, newBack: string): string[] {
  if (pool.some((back) => sameKey(back) === sameKey(newBack))) return pool;
  return [...pool.filter((back) => sameKey(back) !== sameKey(oldBack)), newBack];
}

/** Multiple choice needs a deck with CHOICE_COUNT distinct backs; with fewer, every card flips. */
export function gameFor(pool: string[]): 'choice' | 'flip' {
  return pool.length >= CHOICE_COUNT ? 'choice' : 'flip';
}

/** `answer` is the index of the right option. */
export type Question = { kind: 'flip' } | { kind: 'choice'; options: string[]; answer: number };

/**
 * The question for `card`. Seeded (by day and card), so the options survive re-renders, Stop and a
 * restart; a re-ask shows the same options in a fresh order, so a remembered position doesn't help.
 */
export function questionFor(
  card: StoredCard,
  pool: string[],
  seed: string,
  reask: boolean,
  include: string[] = [],
): Question {
  if (gameFor(pool) === 'flip') return { kind: 'flip' };
  const others = pool.filter((back) => sameKey(back) !== sameKey(card.back));
  return { kind: 'choice', ...dealOptions(card.back, others, seed, reask, include) };
}

/**
 * `right` and CHOICE_COUNT - 1 wrong options in an order a re-ask reshuffles: `include`'s (Words you
 * mix up's partners: not the right one, distinct, the first ones) first, then ones of `others`
 * picked by `seed`, never one already dealt.
 */
function dealOptions(
  right: string,
  others: string[],
  seed: string,
  reask: boolean,
  include: string[] = [],
) {
  const must = new Map<string, string>();
  for (const back of include) {
    if (sameKey(back) !== sameKey(right) && !must.has(sameKey(back))) must.set(sameKey(back), back);
  }
  const dealt = [...must.values()].slice(0, CHOICE_COUNT - 1);
  const rest = others.filter((back) => !must.has(sameKey(back)));
  const drawn = shuffle(rest, seededRandom(seed)).slice(0, CHOICE_COUNT - 1 - dealt.length);
  const options = shuffle([right, ...dealt, ...drawn], seededRandom(`${seed}|order|${reask}`));
  return { options, answer: options.indexOf(right) };
}

/** How a word looks at a glance: how many words, a capital first letter ("¿Qué?" too), any punctuation. */
const shapeOf = (word: string) => {
  const text = word.normalize('NFC').trim();
  return `${text.split(/\s+/u).length}|${/^\P{L}*\p{Lu}/u.test(text)}|${/\p{P}/u.test(text)}`;
};

/**
 * Pick the word's wrong options for `card`: the other words (fronts) of its deck that couldn't be
 * right (no meaning and no answer shared with it) and can't be ruled out at sight (one answer and
 * shaped as its word, and not already in its example); distinct by answer, first seen kept.
 * Seed-free, like optionPool.
 */
export const pickWordPool = (card: StoredCard, fronts: FrontGroups): string[] => [
  ...pickWordOptions(card, fronts),
];

/** Pick the word needs this many wrong options, besides the word. */
const PICK_WORD_OTHERS = CHOICE_COUNT - 1;

/**
 * Whether `card` plays Pick the word: its example holds its word (gapOf) and its deck has
 * PICK_WORD_OTHERS wrong options. It stops at the last one it needs, since staging asks it of every
 * Recognise card on each Today render.
 */
export function suitsPickWord(card: StoredCard, fronts: FrontGroups): boolean {
  if (!gapOf(card)) return false;
  const options = pickWordOptions(card, fronts);
  for (let found = 0; found < PICK_WORD_OTHERS; found++) if (options.next().done) return false;
  return true;
}

/** pickWordPool's words, one at a time. */
function* pickWordOptions(card: StoredCard, fronts: FrontGroups): Generator<string> {
  const deck = `${deckKey(deckOf(card))}\n`;
  const meanings = new Set(answerKeys(card.back));
  const taken = new Set(answerKeys(card.front));
  const shape = shapeOf(card.front);
  const passes = (word: string) =>
    isSingleAnswer(word) &&
    shapeOf(word) === shape &&
    // Lower-cased: a word starting the sentence is in it too ("Кошка и собака дружат.").
    !gapOf({ front: word.toLowerCase(), example: card.example?.toLowerCase() });
  for (const [group, words] of Object.entries(fronts)) {
    const meaning = group.slice(deck.length);
    if (!group.startsWith(deck) || answerKeys(meaning).some((a) => meanings.has(a))) continue;
    for (const word of words) {
      const keys = answerKeys(word);
      // Punctuation alone has no answer to tell it apart, from the word or from another option.
      if (keys.length === 0 || keys.some((k) => taken.has(k)) || !passes(word)) continue;
      keys.forEach((k) => taken.add(k));
      yield word;
    }
  }
}

/**
 * Pick the word's question: `card`'s example with its word blanked (gapOf) and four words, its own
 * and three of `pool` (pickWordPool), seeded as questionFor's. Undefined when the example doesn't
 * hold the word or `pool` has fewer than three words; neither depends on the seed.
 */
export function pickWordFor(card: StoredCard, pool: string[], seed: string, reask: boolean) {
  const gap = gapOf(card);
  if (!gap || pool.length < PICK_WORD_OTHERS) return undefined;
  return { gap, ...dealOptions(card.front, pool, seed, reask) };
}

/** A repeatable source of numbers in [0, 1) for `seed`: an FNV-1a hash feeding mulberry32. */
export function seededRandom(seed: string): () => number {
  let state = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 0x01000193);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shuffled copy of `items` (Fisher–Yates). */
export function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
