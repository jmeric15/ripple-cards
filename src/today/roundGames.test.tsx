import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { deck, props, ready, shown } from './fixtures';
import { roundAt } from './rounds';
import { TodayView } from './TodayScreen';

// The runner and the checklist read the same todayRounds, so a row's game is the game its Start
// opens. 4 multiple-choice reviews (a…), 4 typed reviews, 4 new words.
const cards = deck(12);
const keys = cards.map((card) => card.key);
const state = ready(cards, [], { typing: keys.slice(4, 8), newCards: keys.slice(8) });

describe('round games', () => {
  it('roundAt opens each round with the game its row names', () => {
    expect([0, 1, 2].map((i) => roundAt(state, i, 8)?.round.game)).toEqual([
      'choice',
      'typing',
      'matching',
    ]);
    const page = shown(renderToString(<TodayView {...props(state)} />));
    expect(page).toContain(
      'Review — 4 left · Multiple choice Start Review — 4 left · Typing Start New words — 4 left · Matching pairs Start',
    );
  });
});
