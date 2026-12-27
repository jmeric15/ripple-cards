import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import * as rounds from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1. request.md:138-140 "Round rows' meta shows the games in words:
// "Choice · Typing · New" — short names as one map beside GAME_NAMES / KIND_NAMES in rounds.ts
// ..., replacing the icon strip and its hidden names"; request.md:152 design rows "Choice · Typing"
// and "Choice · Typing · New". Read through the module object so a missing export fails its own test.
// M14 14.3a-2: stageShortName went; new words are their own row, which shows their game.
const mod = rounds as unknown as { GAME_SHORT_NAMES: Record<string, string> };

describe('short names (Step 1)', () => {
  // request.md:138-139 "one map beside GAME_NAMES"
  // request.md:160 Gate 1: flip "Flip", matching "Matching"
  it('GAME_SHORT_NAMES: Choice, Flip, Typing, Matching', () => {
    // M9 7.3 adds Hint; 7.4 Unscramble; M11 9.2 Gap, 9.3 Sentence.
    const expected = {
      // M13 13.4: unscramble is shown as Spell.
      ...{ choice: 'Choice', flip: 'Flip', unscramble: 'Spell', hint: 'Hint', gap: 'Gap' },
      ...{ sentence: 'Sentence', pick: 'Pick the word' }, // M13 13.6b; M14 14.3a-3: in full
      ...{ swipe: 'Swipe' }, // M13 13.7c-1: Swipe true or false
      ...{ typing: 'Typing', matching: 'Matching' },
    };
    expect(mod.GAME_SHORT_NAMES).toEqual(expected);
  });
});

// 32 cards: 16 choice and 8 typed reviews, 8 new words (M14 14.3a-2: a round per level).
const THREE = deck(32);
const slice = (from: number) => THREE.slice(from, from + 8).map((c) => c.key);
const OPEN_THREE = ready(THREE, [], { typing: slice(16), newCards: slice(24) });
const metas = (state: TodayState) =>
  elements(renderToString(<TodayView {...props(state)} />), 'round-row__meta');

describe("Today's rows show their games in words (Step 1)", () => {
  // request.md:152 design rows; M14 14.3a-2: a row per level, New words showing its game
  it('a round per level: "Matching", "Choice · Swipe", then "Typing"', () => {
    // 15.7: the New words row says why ("Fits your 15-min goal") in its games' place
    // Level practice LP1b: Build and Recall listed between, grey (these cards have no schedule).
    expect(metas(OPEN_THREE).map(shown)).toEqual([
      'Fits your 15-min goal',
      'Choice · Swipe',
      'No words here yet',
      'No words here yet',
      'Typing',
    ]);
  });

  // request.md:138 a round of reviews shows its games' short names (M13 13.7c-2: about half the
  // Recognise words swipe, drawn by day and word)
  it('a single round of reviews: "Choice · Swipe"', () => {
    // Level practice LP1b: then Build, Recall and Master, grey (these cards have no schedule).
    expect(metas(ready(deck(11), keys(2))).map(shown)).toEqual([
      'Choice · Swipe',
      ...Array<string>(3).fill('No words here yet'),
    ]);
  });

  // request.md:140 "replacing the icon strip and its hidden names"
  it('the meta has no icon strip and no hidden names', () => {
    for (const meta of metas(OPEN_THREE)) {
      expect(meta).not.toContain('<svg');
      expect(meta).not.toContain('aria-hidden');
      expect(meta).not.toContain('visually-hidden');
      expect(meta).not.toContain('Multiple choice');
    }
  });

  // request.md:160 Gate 1 "extra rows too": a Keep going round of 4 new words plays matching
  it('a Keep going row reads "Matching"', () => {
    const day: DayRecord = {
      ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [] },
      ...{ extraRounds: [['k2', 'k3', 'k4', 'k5']], answered: { k0: 'right', k1: 'right' } },
    };
    const state: TodayState = { status: 'ready', day, cards: deck(6), streak: 1 };
    expect(metas(state).map(shown).at(-1)).toBe('Matching');
  });
});
