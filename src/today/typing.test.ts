import { describe, expect, it } from 'vitest';
import { checkTyped, editDistance, normaliseTyped, TYPO_MIN_LENGTH } from './typing';

// Sources: plan.md Step 1 (normaliseTyped: NFD, strip U+0300–U+036F only, NFC, lower-case, drop
// \p{P} but keep symbols, collapse whitespace, trim; editDistance: optimal string alignment by
// code point; checkTyped: right / typo (normalised back ≥ 5, distance ≤ 1) / wrong; its worked
// examples); request.md "ignores case, accents (optionally) and punctuation; a Damerau-Levenshtein
// distance of ≤1 counts as Hard, but only for answers of 5 or more characters".

describe('normaliseTyped', () => {
  it.each([
    ['case and accents', 'Café', 'cafe'],
    ['punctuation', "Don't!", 'dont'],
    ['inner and outer spacing', '  big \t  dog ', 'big dog'],
    ['a symbol is kept, not dropped as punctuation', '€', '€'],
    ['Cyrillic й stays a letter (PR 13 plan: separate letter in Russian)', 'мой', 'мой'],
    ['Japanese voicing survives (U+3099 is outside U+0300–U+036F)', 'が', 'が'],
    ['Korean recomposes to 3 syllables (NFC)', '한국어', '한국어'],
  ])('%s: %j → %j', (_, input, want) => {
    expect(normaliseTyped(input)).toBe(want);
  });
});

describe('editDistance', () => {
  // plan Step 1: insert, delete, substitute, swap adjacent; '' cases; a swap = 1
  it.each([
    ['', '', 0],
    ['', 'abc', 3],
    ['abc', '', 3],
    ['house', 'house', 0],
    ['house', 'huose', 1], // swap
    ['house', 'hous', 1], // delete
    ['house', 'houses', 1], // insert
    ['house', 'mouse', 1], // substitute
    ['house', 'hxusx', 2],
    ['ca', 'abc', 3], // optimal string alignment: no edit inside a swapped pair (unrestricted DL: 2)
    ['😀a', 'a', 1], // by code point: the emoji is one character, two UTF-16 units
  ])('%j ↔ %j = %i', (a, b, want) => {
    expect(editDistance(a, b)).toBe(want);
  });
});

describe('checkTyped', () => {
  // plan Step 1: "TYPO_MIN_LENGTH = 5"
  it('allows a typo from 5 characters', () => {
    expect(TYPO_MIN_LENGTH).toBe(5);
  });

  it.each([
    // equal after normalising → right (plan worked examples)
    ['Cat', 'cat', 'right'],
    ['cafe', 'café', 'right'],
    ['dont', "don't", 'right'],
    ['cat!', 'cat', 'right'],
    ['  big   dog ', 'big dog', 'right'],
    // one edit on a 5+ character back → typo
    ['huose', 'house', 'typo'],
    ['hous', 'house', 'typo'],
    ['hose', 'house', 'typo'],
    ['houses', 'house', 'typo'], // insert
    ['hoise', 'house', 'typo'], // substitute
    // spaces are ignored too, so a dropped hyphen doesn't split a word (code review round 1)
    ['x ray', 'x-ray', 'right'],
    ['e mail', 'e-mail', 'right'],
    ['icecream', 'ice cream', 'right'],
    ['an ax', 'an ox', 'wrong'], // 4 letters: no typo allowance
    // under 5, or 2 edits → wrong
    ['cot', 'cat', 'wrong'],
    ['bard', 'bird', 'wrong'], // 4 characters: one under the boundary
    ['hxusx', 'house', 'wrong'],
    ['', 'house', 'wrong'],
    ['   ', 'house', 'wrong'],
    ['!!!', 'house', 'wrong'],
    // non-Latin and symbols (plan Step 1's stated outcomes)
    ['か', 'が', 'wrong'],
    ['कताब', 'किताब', 'typo'], // 5 code points, distance 1
    ['мои', 'мой', 'wrong'], // й is its own letter (PR 13), 3 letters: no typo allowance
    ['λεξη', 'λέξη', 'right'],
    ['한국오', '한국어', 'wrong'], // 3 characters after NFC
    ['€', '€', 'right'],
    // punctuation pushes the back under 5: "l'eau" → "leau"
    ['lea', "l'eau", 'wrong'],
  ])('%j for back %j → %s', (typed, back, want) => {
    expect(checkTyped(typed, back)).toBe(want);
  });
});

// M8 plan step 1: the edges of the alternatives rule (Gate 1 Q1 and plan review F1, F2, F7).
describe('checkTyped alternatives', () => {
  it.each([
    ['dg', 'dog, hound', 'wrong'], // a slip against a part under 5 letters
    ['hund', 'dog, hound', 'typo'], // a slip against one 5-letter part
    ['dog hound', 'dog, hound', 'right'], // the whole back typed in full
    ['a', '(a/b) c', 'wrong'], // a separator inside brackets doesn't split
    ['c', '(a/b) c', 'right'], // the brackets may be left out
    ['leave', '(to) go out, (to) leave', 'right'], // bracketed words aren't counted
    ['b two', 'a) one / b) two', 'right'], // a stray ")" doesn't hide the "/"
    ['ae', 'a (b (c) d) e', 'right'], // nested brackets go with their outer span
    ['run', 'run (fast (very))', 'right'],
    ['run', 'run (fast / slow', 'wrong'], // an unclosed "(" hides the rest
    ['dog', 'dog,', 'right'],
    ['dog', 'dog /', 'right'],
    ['x', '/', 'wrong'],
    ['', 'dog, hound', 'wrong'],
    ['1', '1,000', 'wrong'], // a comma between digits is a number (code review C1)
    ['3', '3,5', 'wrong'],
    ['10', '10,000 steps', 'wrong'],
    ['1', '1, 2', 'right'], // spaced, it still splits
    ['1', '1/2', 'right'], // a slash between digits still splits (code review round 2)
    ['2', '1;2', 'right'],
  ])('%j for back %j → %s', (typed, back, want) => {
    expect(checkTyped(typed, back)).toBe(want);
  });

  it('applies the accents setting to each part', () => {
    expect(checkTyped('cafe', 'café / coffee', true)).toBe('wrong');
    expect(checkTyped('cafe', 'café / coffee')).toBe('right');
  });
});
