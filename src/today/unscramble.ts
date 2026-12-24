// Spell the word (internal id unscramble): tap a word's letter tiles into order, its meaning shown;
// Sentence builder: tap an example's word tiles into order. The engine for UnscrambleView, which
// Build words (Spell the word) and Recall words (Sentence builder) play.
import { seededRandom, shuffle } from './choice';
import type { StoredCard } from '../storage/db';
import type { Game } from './rounds';
import { firstAnswer, graphemes } from './typing';

/** Answers with more tiles than this play multiple choice instead. */
export const MAX_TILES = 20;
/** Examples with more words than this play the other Recall games. */
export const MAX_WORDS = 8;

/** A place in the answer: a tile to fill, or text placed for you (a space, punctuation). */
export type PuzzleSlot = { tile: true } | { fixed: string };

export interface Puzzle {
  slots: PuzzleSlot[];
  /** The tile slots' text, shuffled: what the tray shows. */
  tiles: string[];
  /** The tile slots' text in the answer's order: letters, or words for a sentence. */
  letters: string[];
  /** What a miss quotes: the word, or the example for a sentence. */
  answer: string;
  /** Sentence builder: the tiles are words. */
  words: boolean;
}

const isTile = (grapheme: string) => /^[\p{L}\p{N}]/u.test(grapheme);

/** The first form's characters (firstAnswer is NFC): letters and digits are tiles, the rest is placed for you. */
const answerOf = (word: string) => graphemes(firstAnswer(word));

/**
 * `letters` shuffled by `seed`, so the same answer and seed always deal the same tiles. Never in the
 * answer's order: that shuffle is rotated by one, which differs unless every tile is the same (and
 * such an answer doesn't suit).
 */
function deal(letters: string[], seed: string): string[] {
  const dealt = shuffle(letters, seededRandom(seed));
  const inOrder = dealt.every((letter, i) => letter === letters[i]);
  return inOrder ? [...dealt.slice(1), ...dealt.slice(0, 1)] : dealt;
}

/** The puzzle for `word`: its first form's slots, and its letters dealt by `seed`. */
export function puzzleFor(word: string, seed: string): Puzzle {
  const slots = answerOf(word).map((grapheme): PuzzleSlot =>
    isTile(grapheme) ? { tile: true } : { fixed: grapheme },
  );
  const letters = tileLetters(word);
  return { slots, tiles: deal(letters, seed), letters, answer: word, words: false };
}

/**
 * A sentence's pieces in order: words (a letter or digit, then letters, marks and digits, joined by
 * an inner apostrophe or hyphen: "l'eau", "x-ray"), whitespace runs, and the other runs between
 * them (punctuation, ¿¡, emoji). A word starts with a letter or digit, so a stray mark (an emoji's
 * variation selector) is placed text rather than an invisible tile.
 */
const SENTENCE_PIECE =
  /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{M}\p{N}]+)*|\s+|[^\s\p{L}\p{N}]+/gu;

const sentencePieces = (example: string) =>
  example.normalize('NFC').trim().match(SENTENCE_PIECE) ?? [];

/** The example's words, in order: Sentence builder's tiles. */
const sentenceWords = (example: string) => sentencePieces(example).filter(isTile);

/** The puzzle for an example: its words as tiles, dealt by `seed`; spaces and punctuation are placed for you. */
export function sentencePuzzle(example: string, seed: string): Puzzle {
  const slots = sentencePieces(example).map((piece): PuzzleSlot =>
    isTile(piece) ? { tile: true } : { fixed: piece },
  );
  const letters = sentenceWords(example);
  return { slots, tiles: deal(letters, seed), letters, answer: example.trim(), words: true };
}

/** Whether an example makes a sentence puzzle: 2 to MAX_WORDS words, not all the same word. */
export function suitsSentence(example: string | undefined): boolean {
  const words = sentenceWords(example ?? '');
  return words.length >= 2 && words.length <= MAX_WORDS && new Set(words).size > 1;
}

/** A tile question's puzzle: the example's words for Sentence builder, else the word's letters. */
export const puzzleOf = (card: Pick<StoredCard, 'front' | 'example'>, game: Game, seed: string) =>
  game === 'sentence' && card.example !== undefined
    ? sentencePuzzle(card.example, seed)
    : puzzleFor(card.front, seed);

/** The letters `word` deals as tiles, in order. */
export const tileLetters = (word: string): string[] => answerOf(word).filter(isTile);

/** Whether `word` makes a puzzle: 2 to MAX_TILES tiles, not all the same letter. */
export function suitsUnscramble(word: string): boolean {
  const letters = tileLetters(word);
  return letters.length >= 2 && letters.length <= MAX_TILES && new Set(letters).size > 1;
}

/** `placed` (tile indices, in slot order) with `tile` put in the next free slot; a placed tile
 * can't be placed twice, so a full row stays as it is. */
export const placeTile = (placed: number[], tile: number): number[] =>
  placed.includes(tile) ? placed : [...placed, tile];

/** `placed` without the tile in tile slot `slot`; the tiles after it move up one slot. */
export const removeAt = (placed: number[], slot: number): number[] =>
  placed.filter((_, i) => i !== slot);

/** The answer as built so far: placed letters with the fixed text between them. */
export function builtText(puzzle: Puzzle, placed: number[]): string {
  let next = 0;
  let text = '';
  for (const slot of puzzle.slots) {
    if (next === placed.length) break;
    if ('fixed' in slot) text += slot.fixed;
    else text += puzzle.tiles[placed[next++]];
  }
  return text;
}

/** Whether the placed tiles spell the answer: letters compared exactly as the tiles show them, so
 * two equal letters are interchangeable. */
export const checkBuilt = (puzzle: Puzzle, placed: number[]): 'right' | 'wrong' =>
  placed.length === puzzle.letters.length &&
  placed.every((tile, i) => puzzle.tiles[tile] === puzzle.letters[i])
    ? 'right'
    : 'wrong';
