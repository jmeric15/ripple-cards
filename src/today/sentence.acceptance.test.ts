import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import {
  MAX_WORDS,
  builtText,
  checkBuilt,
  puzzleFor,
  puzzleOf,
  sentencePuzzle,
  suitsSentence,
  type Puzzle,
  type PuzzleSlot,
} from './unscramble';

// Acceptance, plan step 1 (engine). request.md:18 "Sentence builder. Tap the example sentence's
// word tiles into order. Only cards with an example."; :57 "Duplicate words are interchangeable
// (checkBuilt compares text)"; :58 "words as tiles, spaces and punctuation fixed, `suitsSentence`
// 2–12 words not all equal … Tests: 0/1/2/12/13 words, all same, punctuation, repeated words, never
// dealt in order"; :62 "N5: punctuation is fixed (not a tile); tiles are words". Plan: one tile per
// letter/digit run joined by an inner apostrophe or hyphen; NFC; v2 F2 whitespace runs are their own
// fixed slots ("Sí, claro que sí." → 4 word groups); v2 F7 Puzzle gains `answer` and `words`.
const words = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ') + '.';
const fixed = (p: Puzzle) => p.slots.flatMap((s) => ('fixed' in s ? [s.fixed] : []));
/** The slots read back as text, tiles in the answer's order. */
const spelled = (p: Puzzle) => {
  let next = 0;
  return p.slots.map((s) => ('fixed' in s ? s.fixed : p.letters[next++])).join('');
};
/** Word groups as UnscrambleView forms them: a whitespace-only fixed slot ends a group. */
const groups = (slots: PuzzleSlot[]) => {
  const all: PuzzleSlot[][] = [[]];
  for (const s of slots) {
    if ('fixed' in s && /^\s+$/u.test(s.fixed)) all.push([]);
    else all[all.length - 1].push(s);
  }
  return all.filter((g) => g.length > 0);
};
/** Tile indices that spell the letters in order, taking a repeated word's last tile first if `swap`. */
const solve = (p: Puzzle, swap = false) => {
  const used = new Set<number>();
  return p.letters.map((word) => {
    const free = p.tiles.flatMap((t, i) => (t === word && !used.has(i) ? [i] : []));
    const tile = swap ? free[free.length - 1] : free[0];
    used.add(tile);
    return tile;
  });
};

describe('sentencePuzzle tiles (plan step 1; request.md:18, :58, :62)', () => {
  it('makes each word a tile and fixes spaces and punctuation, ¿ included', () => {
    const p = sentencePuzzle('¿Dónde está el perro?', 's');
    expect(p.letters).toEqual(['Dónde', 'está', 'el', 'perro']);
    expect(fixed(p).join('')).toBe('¿   ?');
    expect(spelled(p)).toBe('¿Dónde está el perro?');
  });

  it.each([
    ["J'aime l'eau.", ["J'aime", "l'eau"]],
    ['Bebo l’eau fría.', ['Bebo', 'l’eau', 'fría']],
    ['Un x-ray rápido.', ['Un', 'x-ray', 'rápido']],
    ['¡Tengo 12 gatos!', ['Tengo', '12', 'gatos']],
  ])('keeps an inner apostrophe or hyphen, and digits, in one tile: %j', (example, tiles) => {
    expect(sentencePuzzle(example, 's').letters).toEqual(tiles);
  });

  it('cuts fixed text at whitespace, so each word is its own group (plan v2 F2)', () => {
    const p = sentencePuzzle('Sí, claro que sí.', 's');
    expect(fixed(p).every((f) => /^\s+$/u.test(f) || !/\s/u.test(f))).toBe(true);
    expect(groups(p.slots)).toHaveLength(4);
  });

  it('reads the example as NFC', () => {
    const p = sentencePuzzle('Él está aquí.'.normalize('NFD'), 's');
    expect(p.letters).toEqual(['Él', 'está', 'aquí']);
  });

  it('carries the example as its answer and is marked as words (plan v2 F7)', () => {
    const p = sentencePuzzle('¿Dónde está el perro?', 's');
    expect([p.answer, p.words]).toEqual(['¿Dónde está el perro?', true]);
    const letters = puzzleFor('perro', 's');
    expect([letters.answer, letters.words]).toEqual(['perro', false]);
  });
});

describe('sentencePuzzle dealing (plan step 1; request.md:58 "never dealt in order")', () => {
  const example = 'El perro y el gato comen.';
  it('deals every word, never in the sentence order, the same for the same seed', () => {
    for (let i = 0; i < 40; i += 1) {
      const p = sentencePuzzle(example, `seed${i}`);
      expect([...p.tiles].sort()).toEqual([...p.letters].sort());
      expect(p.tiles).not.toEqual(p.letters);
    }
    expect(sentencePuzzle(example, 'x').tiles).toEqual(sentencePuzzle(example, 'x').tiles);
  });

  it('never deals two words in order either', () => {
    expect(sentencePuzzle('Hola amigo.', 'any').tiles).toEqual(['amigo', 'Hola']);
  });

  // request.md:57 "Duplicate words are interchangeable (checkBuilt compares text)"
  it('takes either "el" tile in either place, and builds the text so far', () => {
    const p = sentencePuzzle('el perro y el gato', 's');
    expect(checkBuilt(p, solve(p))).toBe('right');
    expect(checkBuilt(p, solve(p, true))).toBe('right');
    expect(checkBuilt(p, [...solve(p)].reverse())).toBe('wrong');
    expect(
      builtText(sentencePuzzle(example, 's'), solve(sentencePuzzle(example, 's')).slice(0, 2)),
    ).toBe('El perro');
  });
});

// M13 13.5 (design "only examples of 8 words or fewer"): 2–8 words (was 2–12).
describe('suitsSentence (plan step 1; request.md:58 "2–12 words not all equal")', () => {
  it('is 8 words at most', () => expect(MAX_WORDS).toBe(8));
  it.each([
    [undefined, false],
    ['', false],
    ['… ¿?', false], // punctuation only: 0 words
    ['¡Hola!', false], // 1 word
    ['Hola amigo.', true], // 2
    [words(8), true],
    [words(9), false],
    ['sí sí sí', false], // all the same word
  ])('%j → %s', (example, fits) => expect(suitsSentence(example)).toBe(fits));
});

describe('puzzleOf (plan step 1: the one dispatch Round and roundFocus read)', () => {
  const card: StoredCard = {
    ...{ key: 'k', front: 'perro', back: 'dog', example: 'Veo el perro.' },
    ...{ tags: [], archived: false, createdAt: 1 },
  };
  // M13 13.4: Spell the word deals the front (was the back).
  it('deals the example for a sentence and the front otherwise', () => {
    expect(puzzleOf(card, 'sentence', 's').letters).toEqual(['Veo', 'el', 'perro']);
    expect(puzzleOf(card, 'unscramble', 's').letters).toEqual(['p', 'e', 'r', 'r', 'o']);
  });
});
