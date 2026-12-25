import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { deck, shown } from './fixtures';
import { RoundView } from './Round';

// Acceptance, 14.3a-3 plan.md Step 2 "Round's line names the level". Gate 1 (request.md:87):
// Round's line "Recognise · 8 left"; plan Step 2: no title (Keep going, practice) keeps "8 left".
type Props = Parameters<typeof RoundView>[0];
const CARDS = deck(8);
const page = (title?: string) => {
  const view: Props = {
    ...{ session: { pending: CARDS.map((card) => ({ card, reask: false })), missed: 0 } },
    ...{ dayKey: '2026-03-10', pool: CARDS.map((card) => card.back), game: 'choice', total: 8 },
    ...{ started: { at: 0, cards: 8 }, step: { revealed: false }, ...(title ? { title } : {}) },
    ...{ onReveal() {}, onPick() {}, onSubmit() {}, onAnswer() {}, onGrade() {}, onExit() {} },
  };
  return renderToString(<RoundView {...view} />);
};
/** Every "N left" on the page, with a "<Name> · " before it when there is one. */
const leftLines = (markup: string) =>
  shown(markup.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')).match(/(?:\S+ · )?\d+ left/g);

describe("Round's line (request.md:87)", () => {
  it('a round of the day titled "Recognise", 8 to go: "Recognise · 8 left"', () => {
    expect(leftLines(page('Recognise'))).toEqual(['Recognise · 8 left']);
  });

  it('no title (Keep going, practice): "8 left"', () => {
    expect(leftLines(page())).toEqual(['8 left']);
  });
});
