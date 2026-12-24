import type { StoredCard } from '../storage/db';
import type { Game } from './rounds';
import { isSingleAnswer } from './typing';

/** A letter, combining mark or digit: a front next to one sits inside a longer word. */
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

const isWordEdge = (text: string, at: number) =>
  at < 0 || at >= text.length || !WORD_CHAR.test(text[at]);

/**
 * Fill the gap's sentence: the card's example split around every place its front appears exactly
 * as written (NFC, case kept) as a whole word, so the answer is never on screen. Undefined when the
 * card has no example, the front isn't in it as a word, or the front holds alternatives.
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
    const end = at + front.length;
    if (at < from || !isWordEdge(example, at - 1) || !isWordEdge(example, end)) continue;
    pieces.push(example.slice(from, at));
    from = end;
  }
  if (pieces.length === 0) return undefined;
  return [...pieces, example.slice(from)];
}

/** What a typed answer is checked against: Fill the gap asks for the word, every other game its meaning. */
export const expectedAnswer = (card: Pick<StoredCard, 'front' | 'back'>, game: Game): string =>
  game === 'gap' ? card.front.normalize('NFC').trim() : card.back;
