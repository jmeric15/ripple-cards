import type { Outcome } from '../schedule/scheduler';

/** A one-edit slip counts as a typo (Hard) only in answers at least this long, once normalised. */
export const TYPO_MIN_LENGTH = 5;

/**
 * The text with case, punctuation, extra spacing and (unless `accentsMustMatch`) accents removed;
 * checkTyped also drops the remaining spaces before comparing. Only the combining diacritics block
 * (U+0300–U+036F) is stripped, so marks that are part of a letter in other scripts (Japanese
 * voicing, Devanagari vowel signs) survive. й stays a letter (it is one in Russian); ё folds to е,
 * as Russian commonly writes it.
 */
export function normaliseTyped(text: string, accentsMustMatch = false): string {
  const nfc = text.normalize('NFC');
  return (accentsMustMatch ? nfc : stripAccents(nfc))
    .toLowerCase()
    .replace(/\p{P}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Per character, after NFC, so precomposed й/Й are skipped while a stress mark on и (no
// precomposed form, so a separate character) is still removed. No regex lookbehind: iOS < 16.4.
const stripAccents = (nfc: string) =>
  nfc
    .replace(/[^йЙ]/gu, (char) => char.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
    .normalize('NFC'); // recompose what the strip left decomposed (e.g. Hangul)

/** Optimal-string-alignment distance by code point: inserts, deletes, substitutions, adjacent swaps. */
export function editDistance(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  // d[i][j] = distance between the first i characters of x and the first j of y.
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array<number>(y.length).fill(0)]);
  d[0] = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[x.length][y.length];
}

export type TypedResult = 'right' | 'typo' | 'wrong';

/** What a typed answer records: a right answer typed with a hint is known but hard (Hard). */
export const typedOutcome = (result: TypedResult, hinted: boolean): Outcome =>
  hinted && result === 'right' ? 'recognised' : result;

/** A typed answer and how it compared with the card's back. */
export interface TypedAnswer {
  text: string;
  result: TypedResult;
  /** A miss the user re-marked with "I was right": its result became `typo` (known but hard). */
  overruled?: true;
}

/**
 * How a typed answer compares with the card's back, or with any alternative in it (answerParts);
 * an empty answer is wrong. Spaces are ignored too, since dropping a hyphen joins words ("x-ray" →
 * "xray") that a typist may split ("x ray"). A slip counts only against a part of 5+ letters.
 */
export function checkTyped(typed: string, back: string, accentsMustMatch = false): TypedResult {
  const letters = (text: string) => normaliseTyped(text, accentsMustMatch).replace(/ /g, '');
  const mine = letters(typed);
  if (mine === '') return 'wrong';
  const parts = answerParts(back).map(letters);
  if (parts.includes(mine)) return 'right';
  const slip = (part: string) =>
    [...part].length >= TYPO_MIN_LENGTH && editDistance(mine, part) <= 1;
  return parts.some(slip) ? 'typo' : 'wrong';
}

// A comma splits alternatives only between parts this short ("dog, hound"), never in a phrase
// ("Hello, how are you"); bracketed words don't count ("(to) go out, (to) leave").
const COMMA_PART_MAX_WORDS = 2;

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';

/**
 * Splits `text` at each `separator` character outside round brackets, except a comma between two
 * digits ("1,000", "3,5" are numbers, not alternatives). Depth never drops below 0, so a stray ")"
 * ("a) one / b) two") doesn't hide later separators; an unclosed "(" hides the rest.
 */
function splitOutsideBrackets(text: string, separators: string): string[] {
  const chars = [...text];
  const pieces = [''];
  let depth = 0;
  chars.forEach((char, i) => {
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    const inNumber = char === ',' && isDigit(chars[i - 1]) && isDigit(chars[i + 1]);
    if (depth === 0 && separators.includes(char) && !inNumber) pieces.push('');
    else pieces[pieces.length - 1] += char;
  });
  return pieces.map((piece) => piece.trim());
}

/** `text` without its outermost balanced "( … )" spans (nested ones go with them), spaces tidied. */
function withoutBrackets(text: string): string {
  let out = '';
  let depth = 0;
  let span = '';
  for (const char of text) {
    if (char === '(') depth += 1;
    if (depth === 0) out += char;
    else span += char;
    if (char === ')' && depth > 0) {
      depth -= 1;
      if (depth === 0) span = '';
    }
  }
  // An unclosed "(" keeps what follows it as plain text.
  return (out + span).replace(/\s+/g, ' ').trim();
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The back's alternatives: its pieces split by "/" or ";", and a piece's comma parts when each is
 * one or two words. Separators inside brackets never split. */
function alternatives(back: string): string[] {
  const pieces = splitOutsideBrackets(back, '/;').filter(Boolean);
  return pieces.flatMap((piece) => {
    const parts = splitOutsideBrackets(piece, ',');
    const short = parts.every((part) => {
      const words = wordCount(withoutBrackets(part));
      return words > 0 && words <= COMMA_PART_MAX_WORDS;
    });
    return short ? parts : [piece];
  });
}

/**
 * The answers a typed reply may match: the whole back, each of its alternatives, and each of those
 * with bracketed words left out ("(to) run" → "run").
 */
export function answerParts(back: string): string[] {
  const parts = [back, ...alternatives(back)];
  return [...parts, ...parts.filter((part) => part.includes('(')).map(withoutBrackets)];
}

/** Whether `text` is one answer only: no alternatives or optional bracketed words a part could match. */
export const isSingleAnswer = (text: string) =>
  answerParts(text).every((part) => part.trim() === text.trim());

/** The answer hints and unscramble show: the back's first alternative, bracketed words left out
 * ("dog, hound" → "dog", "(to) run" → "run"). */
export function firstAnswer(back: string): string {
  const first = (alternatives(back)[0] ?? back).normalize('NFC').trim();
  return withoutBrackets(first) || first;
}

const isLetter = (grapheme: string) => /^\p{L}/u.test(grapheme);

/** Whether a hint can help: an answer with no letter ("123", "🐶") would show itself whole. */
export const hintable = (answer: string) => /\p{L}/u.test(answer);
/** A text's user-perceived characters (an accented letter is one, however it is encoded). */
export const graphemes = (word: string) =>
  [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)].map(
    (part) => part.segment,
  );

/** A word's letter slots: its first letter shown, later ones "_", other marks kept beside them. */
function wordSlots(word: string): string[] {
  const slots: string[] = [];
  let before = '';
  for (const grapheme of graphemes(word)) {
    if (isLetter(grapheme)) slots.push(before + (slots.length === 0 ? grapheme : '_'));
    else if (slots.length === 0) before += grapheme;
    else slots[slots.length - 1] += grapheme;
    if (isLetter(grapheme)) before = '';
  }
  return before ? [...slots, before] : slots;
}

/** What separates two words' slots in the hint line. */
export const WORD_GAP = '   ';

const words = (text: string) => text.normalize('NFC').split(/\s+/).filter(Boolean);

/** The hint line: each word's first letter and a dash for every later letter ("t _   g _   o _ _"). */
export const hintOf = (text: string): string =>
  words(text)
    .map((word) => wordSlots(word).join(' '))
    .join(WORD_GAP);

/** What VoiceOver reads for the hint: "5 letters, starts with p", or "3 words: t, g, o". */
export function hintLabel(text: string): string {
  const all = words(text).map(graphemes);
  // A word with no letter ("123") is named by its first mark.
  const firsts = all.map((word) => word.find(isLetter) ?? word[0]);
  if (all.length !== 1) return `${all.length} words: ${firsts.join(', ')}`;
  const count = all[0].filter(isLetter).length;
  return `${count} ${count === 1 ? 'letter' : 'letters'}, starts with ${firsts[0]}`;
}
