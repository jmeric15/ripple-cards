import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { frontGroups, pickWordFor, pickWordPool, suitsPickWord } from './choice';
import { gapOf } from './gap';
import { playedGame } from './rounds';

// Acceptance, 17.0 plan Step 1 "Fill the gap and Pick the word never show the word in another
// case". request.md "Also fold in the review notes deferred …"; the milestone plan's deferred note
// 13.6a P1-7 "gap matches case-sensitively, so "Собака" stays on screen" (verdict 17.0: answer
// leak; common in Russian) and its 17.0 entry: "`gapOf` refuses the gap when the front appears
// anywhere in the example in another case and that place wasn't blanked". plan.md Step 1: compared
// case-insensitively as a whole word (word edges as today); the card then plays its level's other
// game, as any card whose example doesn't fit. Both games read gapOf.
const card = (front: string, example?: string, deck = 'Russian'): StoredCard => ({
  ...{ key: `${deck}:${front}`, front, back: `meaning of ${front}`, deck, example },
  ...{ tags: [], archived: false, createdAt: 1 },
});
// The deferred note's own sentence: the second "собака" is blanked, the first stays on screen.
const LEAKS = 'Собака лает. Моя собака большая.';

describe('gapOf refuses an example holding the word in another case (plan Step 1)', () => {
  // 13.6a P1-7; plan Step 1 "sentence-start capital refuses"
  it('"собака" in "Собака лает. Моя собака большая." does not fit', () => {
    expect(gapOf(card('собака', LEAKS))).toBeUndefined();
  });

  // plan Step 1 "Latin case ("Gato… gato") refuses too"
  it('"gato" in "Gato come. Mi gato duerme." does not fit', () => {
    expect(gapOf(card('gato', 'Gato come. Mi gato duerme.', 'Spanish'))).toBeUndefined();
  });

  // plan Step 1 '"москва" elsewhere in it refuses': a capitalised front, an exact place blanked,
  // and the word again in lower case
  it('"Москва" in "Москва большая, а москва — слово." does not fit', () => {
    expect(gapOf(card('Москва', 'Москва большая, а москва — слово.'))).toBeUndefined();
  });

  // milestone plan 17.0 "in another case": all capitals is another case too
  it('"собака" in "Моя собака большая. СОБАКА!" does not fit', () => {
    expect(gapOf(card('собака', 'Моя собака большая. СОБАКА!'))).toBeUndefined();
  });
});

describe('gapOf still fits when every place is blanked (plan Step 1)', () => {
  // plan Step 1 "all places exact still fits"; pins unchanged behaviour
  it('"собака" in "Моя собака и твоя собака." blanks both', () => {
    expect(gapOf(card('собака', 'Моя собака и твоя собака.'))).toEqual(['Моя ', ' и твоя ', '.']);
  });

  // plan Step 1 'A front written with a capital ("Москва") and an example holding only "Москва"
  // still fits (the exact place is blanked)'; pins unchanged behaviour
  it('"Москва" in "Москва — столица." fits', () => {
    expect(gapOf(card('Москва', 'Москва — столица.'))).toEqual(['', ' — столица.']);
  });

  // plan Step 1 'a lower-case occurrence inside a longer word ("собаками") doesn't count (word
  // edges as today)'; pins unchanged behaviour
  it('"собака" in "Моя собака играет с собаками." fits: "собаками" is another word', () => {
    expect(gapOf(card('собака', 'Моя собака играет с собаками.'))).toEqual([
      'Моя ',
      ' играет с собаками.',
    ]);
  });

  // plan Step 1 "word edges as today", in another case: "Собаками" starts with "Собака" but is a
  // longer word, so it isn't the word in another case; pins unchanged behaviour
  it('"собака" in "Собаками пахнет дом, где моя собака живёт." fits', () => {
    expect(gapOf(card('собака', 'Собаками пахнет дом, где моя собака живёт.'))).toEqual([
      'Собаками пахнет дом, где моя ',
      ' живёт.',
    ]);
  });
});

describe("the card plays its level's other game (plan Step 1)", () => {
  // A Russian deck whose other words fit Pick the word's options (one lower-case word each, a
  // meaning of their own, none in the example), so only the example decides.
  const others = [card('кот', undefined), card('дом', undefined), card('стол', undefined)];
  const fitting = card('собака', 'Моя собака большая.');
  const leaking = card('собака', LEAKS);
  const groups = (word: StoredCard) => frontGroups([word, ...others]);
  const DAYS = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);

  // Fixture guard, pins unchanged behaviour: the example that holds only "собака" plays Pick the word.
  it('[guard] "Моя собака большая." with three other words plays Pick the word', () => {
    expect(suitsPickWord(fitting, groups(fitting))).toBe(true);
  });

  // plan Step 1 "Fill the gap and Pick the word (both read gapOf) — the answer shows"
  it("Pick the word: the leaking example doesn't suit it and gives no question", () => {
    const fronts = groups(leaking);
    expect(suitsPickWord(leaking, fronts)).toBe(false);
    expect(pickWordFor(leaking, pickWordPool(leaking, fronts), 'seed', false)).toBeUndefined();
  });

  // plan Step 1 "The card then plays its level's other game": a Recognise card asked as Pick the
  // word plays multiple choice (playedGame's doc: "else multiple choice")
  it('a Recognise card asked as Pick the word plays multiple choice', () => {
    expect(playedGame('pick', leaking, DAYS[0], groups(leaking))).toBe('choice');
  });

  // plan Step 1 "The card then plays its level's other game": a Recall card never plays Fill the
  // gap with that example, on any day (on main the day's pick lands on Fill the gap on some days)
  it('a Recall card never plays Fill the gap, whatever the day', () => {
    const games = DAYS.map((day) => playedGame('hint', leaking, day, groups(leaking)));
    expect(games).not.toContain('gap');
  });
});
