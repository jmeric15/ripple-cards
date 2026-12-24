import { describe, expect, it } from 'vitest';
import {
  builtText,
  checkBuilt,
  placeTile,
  puzzleFor,
  removeAt,
  suitsUnscramble,
  type Puzzle,
} from './unscramble';

// Acceptance, plan step 1 (src/today/unscramble.ts). request.md Gate 0 Q1 "Letter tiles for the
// whole answer. The slots show the word breaks, and spaces and punctuation are placed for you. An
// answer with alternatives ("dog, hound") unscrambles only its first one ("dog"). Answers over 20
// letters play multiple choice instead." Q3 "Tap tiles into the slots, and tap a placed tile to
// send it back."

const T = { tile: true } as const;
const sorted = (tiles: string[]) => [...tiles].sort();

/** The tile indices that spell `letters` in order (each tile used once). */
const indicesFor = (puzzle: Puzzle, letters: string[]): number[] => {
  const used: number[] = [];
  for (const letter of letters) {
    used.push(puzzle.tiles.findIndex((t, i) => t === letter && !used.includes(i)));
  }
  return used;
};

describe('puzzleFor (plan step 1; Gate 0 Q1)', () => {
  it('"dog, hound" unscrambles only "dog"', () => {
    const puzzle = puzzleFor('dog, hound', 'seed');
    expect(puzzle.slots).toEqual([T, T, T]);
    expect(sorted(puzzle.tiles)).toEqual(['d', 'g', 'o']);
  });

  it('"to go" shows the word break as a fixed space', () => {
    const puzzle = puzzleFor('to go', 'seed');
    expect(puzzle.slots).toEqual([T, T, { fixed: ' ' }, T, T]);
    expect(sorted(puzzle.tiles)).toEqual(['g', 'o', 'o', 't']);
  });

  it('places punctuation for you', () => {
    expect(puzzleFor("it's", 'seed').slots).toEqual([T, T, { fixed: "'" }, T]);
  });

  // plan step 1 "Same back + seed → same puzzle (resume, re-render after Edit word)"
  it('gives the same puzzle for the same back and seed', () => {
    expect(puzzleFor('perro', '2026-12-24|front:perro')).toEqual(
      puzzleFor('perro', '2026-12-24|front:perro'),
    );
  });

  // plan step 1 "when the shuffle equals the answer order, rotated by one"
  it.each(['ab', 'perro', 'to go'])('never deals %j already in order (200 seeds)', (back) => {
    const answer = back.replace(/ /g, '');
    for (let seed = 0; seed < 200; seed++) {
      expect(puzzleFor(back, `s${seed}`).tiles.join('')).not.toBe(answer);
    }
  });
});

describe('suitsUnscramble (plan step 1; Gate 0 Q1 "over 20 letters")', () => {
  it.each([
    ['dog, hound', true],
    ['to go', true],
    ['abcdefghijklmnopqrst', true], // 20 letters
    ['abcdefghij klmnopqrst', true], // 20 letters and a space
    ['abcdefghijklmnopqrstu', false], // 21 letters
    ['aa', false], // one letter repeated: every order is the answer
    ['a', false],
    ['', false],
  ])('%j → %s', (back, want) => {
    expect(suitsUnscramble(back)).toBe(want);
  });
});

describe('placing and removing tiles (plan step 1; Gate 0 Q3)', () => {
  it('appends a tile, ignoring one already placed or a full row', () => {
    expect(placeTile([], 2)).toEqual([2]);
    expect(placeTile([2], 0)).toEqual([2, 0]);
    expect(placeTile([2, 0], 2)).toEqual([2, 0]);
    expect(placeTile([2, 0, 1], 1)).toEqual([2, 0, 1]);
  });

  // plan step 1 "later ones move up, as in a word you're spelling" (one word: slot = tile slot)
  it('removes the tile in a slot and moves later ones up', () => {
    expect(removeAt([2, 0, 1], 1)).toEqual([2, 1]);
  });
});

describe('builtText and checkBuilt (plan step 1)', () => {
  it('builds "to go" with its space, and checks it right', () => {
    const puzzle = puzzleFor('to go', 'seed');
    const placed = indicesFor(puzzle, ['t', 'o', 'g', 'o']);
    expect(builtText(puzzle, placed)).toBe('to go');
    expect(checkBuilt(puzzle, placed)).toBe('right');
  });

  it('checks a wrong order wrong', () => {
    const puzzle = puzzleFor('to go', 'seed');
    const placed = indicesFor(puzzle, ['o', 't', 'g', 'o']);
    expect(builtText(puzzle, placed)).toBe('ot go');
    expect(checkBuilt(puzzle, placed)).toBe('wrong');
  });

  it('treats equal letters as interchangeable', () => {
    const puzzle = puzzleFor('perro', 'seed');
    const [p, e, r1, r2, o] = indicesFor(puzzle, ['p', 'e', 'r', 'r', 'o']);
    expect(checkBuilt(puzzle, [p, e, r2, r1, o])).toBe('right');
  });

  // plan step 1 "case and accents as the tiles show them"
  it('compares case exactly', () => {
    const puzzle = puzzleFor('Ana', 'seed');
    expect(checkBuilt(puzzle, indicesFor(puzzle, ['a', 'n', 'A']))).toBe('wrong');
    expect(checkBuilt(puzzle, indicesFor(puzzle, ['A', 'n', 'a']))).toBe('right');
  });
});
