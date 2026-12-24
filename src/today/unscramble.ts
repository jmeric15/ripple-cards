// Unscramble: tap a word's letter tiles into order. The engine for UnscrambleView; Build words play
// it once 7.4b wires it into the round.
import { seededRandom, shuffle } from './choice';
import { firstAnswer, graphemes } from './typing';

/** Answers with more tiles than this play multiple choice instead. */
export const MAX_TILES = 20;

/** A place in the answer: a tile to fill, or text placed for you (a space, punctuation). */
export type PuzzleSlot = { tile: true } | { fixed: string };

export interface Puzzle {
  slots: PuzzleSlot[];
  /** The tile slots' letters, shuffled: what the tray shows. */
  tiles: string[];
  /** The tile slots' letters in the answer's order. */
  letters: string[];
}

const isTile = (grapheme: string) => /^[\p{L}\p{N}]/u.test(grapheme);

/** The first answer's characters (firstAnswer is NFC): letters and digits are tiles, the rest is placed for you. */
const answerOf = (back: string) => graphemes(firstAnswer(back));

/**
 * The puzzle for `back`: its first answer's slots, and its letters shuffled by `seed`, so the same
 * back and seed always deal the same tiles. Never dealt in the answer's order: that shuffle is
 * rotated by one, which differs unless every letter is the same (and such a back doesn't suit).
 */
export function puzzleFor(back: string, seed: string): Puzzle {
  const answer = answerOf(back);
  const slots = answer.map((grapheme): PuzzleSlot =>
    isTile(grapheme) ? { tile: true } : { fixed: grapheme },
  );
  const letters = tileLetters(back);
  const dealt = shuffle(letters, seededRandom(seed));
  const inOrder = dealt.every((letter, i) => letter === letters[i]);
  return { slots, tiles: inOrder ? [...dealt.slice(1), ...dealt.slice(0, 1)] : dealt, letters };
}

/** The letters `back` deals as tiles, in the answer's order. */
export const tileLetters = (back: string): string[] => answerOf(back).filter(isTile);

/** Whether `back` makes a puzzle: 2 to MAX_TILES tiles, not all the same letter. */
export function suitsUnscramble(back: string): boolean {
  const letters = tileLetters(back);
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
