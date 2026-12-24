import { describe, expect, it } from 'vitest';
import { firstAnswer, hintLabel, hintOf } from './typing';

// Acceptance, plan step 1 (typing.ts firstAnswer / hintOf / hintLabel). request.md Gate 0 Q2
// (picked "Each word's first"): 'A hint line under the word shows the first letter of each word
// and a dash for every other letter: "p _ _ _ _", "t _   g _   o _ _" … VoiceOver reads "5
// letters, starts with p".' Other literals are the plan's own worked examples.

describe('firstAnswer (plan step 1)', () => {
  it.each([
    ['dog, hound', 'dog'], // plan: first comma alternative
    ['run / jog', 'run'], // plan: first slash piece
    ['(to) run', 'run'], // plan: bracketed words dropped
    ['Hello, how are you', 'Hello, how are you'], // plan: a phrase doesn't split
    ['perro', 'perro'], // plan: nothing splits
  ])('%j → %j', (back, want) => {
    expect(firstAnswer(back)).toBe(want);
  });
});

describe('hintOf (plan step 1; request.md Gate 0 Q2)', () => {
  it.each([
    ['perro', 'p _ _ _ _'], // Gate 0 Q2 example
    ['to go out', 't _   g _   o _ _'], // Gate 0 Q2 example: words three spaces apart
    ['¿Qué tal?', '¿Q _ _   t _ _?'], // plan: punctuation kept, first *letter* shown
    ['Que\u0301', 'Q _ _'], // plan: NFC first, so a combining accent is no extra letter
  ])('%j → %j', (text, want) => {
    expect(hintOf(text)).toBe(want);
  });
});

describe('hintLabel (plan step 1)', () => {
  // request.md Gate 0 Q2 'VoiceOver reads "5 letters, starts with p"'
  it('one word: its length and first letter', () => {
    expect(hintLabel('perro')).toBe('5 letters, starts with p');
  });

  // plan step 1 "more words → "3 words: t, g, o""
  it('more words: the count and each first letter', () => {
    expect(hintLabel('to go out')).toBe('3 words: t, g, o');
  });
});
