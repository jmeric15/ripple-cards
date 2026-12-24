import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import * as rounds from './rounds';
import type { Stage } from './session';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1. request.md:138-140 "Round rows' meta shows the games in words:
// "Choice · Typing · New" — short names as one map beside GAME_NAMES / KIND_NAMES in rounds.ts
// ..., replacing the icon strip and its hidden names"; request.md:152 design rows "Choice · Typing"
// and "Choice · Typing · New". Read through the module object so a missing export fails its own test.
const mod = rounds as unknown as {
  GAME_SHORT_NAMES: Record<string, string>;
  stageShortName: (stage: Stage) => string;
};

describe('short names (Step 1)', () => {
  // request.md:138 "Choice · Typing · New"
  it.each([
    ['a choice stage', { game: 'choice', cards: [] }, 'Choice'],
    ['a typing stage', { game: 'typing', cards: [] }, 'Typing'],
    ['new words introduced (matching)', { game: 'matching', cards: [], intro: true }, 'New'],
    ['new words introduced (choice)', { game: 'choice', cards: [], intro: true }, 'New'],
  ] as const)('stageShortName: %s', (_, stage, expected) => {
    expect(mod.stageShortName(stage as unknown as Stage)).toBe(expected);
  });

  // request.md:138-139 "one map beside GAME_NAMES"
  // request.md:160 Gate 1: flip "Flip", matching "Matching"
  it('GAME_SHORT_NAMES: Choice, Flip, Typing, Matching', () => {
    // M9 7.3 adds Hint; 7.4 Unscramble; M11 9.2 Gap, 9.3 Sentence.
    const expected = {
      // M13 13.4: unscramble is shown as Spell.
      ...{ choice: 'Choice', flip: 'Flip', unscramble: 'Spell', hint: 'Hint', gap: 'Gap' },
      ...{ sentence: 'Sentence', pick: 'Pick' }, // M13 13.6b: Pick the word
      ...{ swipe: 'Swipe' }, // M13 13.7c-1: Swipe true or false
      ...{ typing: 'Typing', matching: 'Matching' },
    };
    expect(mod.GAME_SHORT_NAMES).toEqual(expected);
  });
});

// Three rounds over 32 cards (as job-rows.acceptance): rounds 2 and 3 hold new words.
const THREE = deck(32);
const slice = (from: number) => THREE.slice(from, from + 8).map((c) => c.key);
const OPEN_THREE = ready(THREE, [], { typing: slice(16), newCards: slice(24) });
const metas = (state: TodayState) =>
  elements(renderToString(<TodayView {...props(state)} />), 'round-row__meta');

describe("Today's rows show their games in words (Step 1)", () => {
  // request.md:152 design rows "Choice · Typing" and "Choice · Typing · New"
  it('three rounds: "Choice · Typing", then "Choice · Typing · New" twice', () => {
    expect(metas(OPEN_THREE).map(shown)).toEqual([
      'Choice · Typing',
      'Choice · Typing · New',
      'Choice · Typing · New',
    ]);
  });

  // request.md:138 a round of reviews only shows its one game's short name
  it('a single round of reviews: "Choice"', () => {
    // M13 13.7c-2: about half the Recognise words swipe (seeded by day and word).
    expect(metas(ready(deck(11), keys(2))).map(shown)).toEqual(['Choice · Swipe']);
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
