import type { StoredCard } from '../storage/db';
import type { Game } from './rounds';
import { isSingleAnswer } from './typing';

/** A letter, combining mark or digit: a front next to one sits inside a longer word. */
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

const isWordEdge = (text: string, at: number) =>
  at < 0 || at >= text.length || !WORD_CHAR.test(text[at]);

const isWholeWord = (text: string, at: number, length: number) =>
  isWordEdge(text, at - 1) && isWordEdge(text, at + length);

/**
 * Fill the gap's sentence: the card's example split around every place its front appears exactly
 * as written (NFC, case kept) as a whole word, so the answer is never on screen. Undefined when the
 * card has no example, the front isn't in it as a word, the front holds alternatives, or the front
 * also appears as a word in another case ("Собака лает" for собака), which no blank would hide.
 */
export function gapOf(card: Pick<StoredCard, 'front' | 'example'>): string[] | undefined {
  const front = card.front.normalize('NFC').trim();
  const example = card.example?.normalize('NFC');
  // A front with alternatives ("sí, claro") would take half the blank as right: it never fits.
  if (!front || !example || !isSingleAnswer(front)) return undefined;
  const pieces: string[] = [];
  let from = 0;
  // indexOf, not a RegExp built from the front: fronts may hold "?", "(" or ".".
  for (let at = example.indexOf(front); at !== -1; at = example.indexOf(front, at + 1)) {
    if (at < from || !isWholeWord(example, at, front.length)) continue;
    pieces.push(example.slice(from, at));
    from = at + front.length;
  }
  if (pieces.length === 0 || inAnotherCase(example, front)) return undefined;
  return [...pieces, example.slice(from)];
}

/** True when `front` is a whole word of `example` somewhere only case-insensitively, as a
 * sentence's capital first word is. Same-length slices: a letter whose lower case is longer
 * (İ) just never matches. */
function inAnotherCase(example: string, front: string): boolean {
  const lower = front.toLowerCase();
  for (let at = 0; at + front.length <= example.length; at++) {
    const word = example.slice(at, at + front.length);
    if (word !== front && word.toLowerCase() === lower && isWholeWord(example, at, front.length)) {
      return true;
    }
  }
  return false;
}

/** What a typed answer is checked against: Fill the gap asks for the word, every other game its meaning. */
export const expectedAnswer = (card: Pick<StoredCard, 'front' | 'back'>, game: Game): string =>
  game === 'gap' ? card.front.normalize('NFC').trim() : card.back;
