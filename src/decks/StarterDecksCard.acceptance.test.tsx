import { describe, expect, it, vi } from 'vitest';
import { buttons, byClass, elements, text } from '../today/testVnodes';
import { STARTER_DECKS } from './starterDecks';
import { StarterDecksCard } from './StarterDecksCard';

// Acceptance, plan step 4 (plan.md "### 4. Starter decks card"); file per request.md:238 (Gate 1, 7). request.md:228 "Offered on
// empty Today". A plain function with no hooks (plan.md step 4), so it is called directly.
const card = (busy = false, onAdd = vi.fn()) => StarterDecksCard({ busy, onAdd });

describe('StarterDecksCard', () => {
  // plan.md step 4: 'a card with h3 "Start with a deck"'
  it('is headed Start with a deck', () => {
    const h3 = elements(card()).filter((el) => el.type === 'h3');
    expect(h3.map((el) => text(el).trim())).toEqual(['Start with a deck']);
  });

  // plan.md step 4: "one secondary block button per deck … its name, with 'N cards' from
  // deck.cards.length as a second line (<span class="deck-button__count">)"
  // M7 T1.2: an outlined (ghost) block button, as secondary actions on Today are; teal is for progress.
  it('has one ghost block button per deck, with its name and card count', () => {
    const all = buttons(card());
    expect(all).toHaveLength(STARTER_DECKS.length);
    all.forEach((button, i) => {
      const deck = STARTER_DECKS[i];
      const cls = String((button.props as { class?: string }).class);
      expect(cls).toMatch(/\bbtn--ghost\b/);
      expect(cls).toMatch(/\bbtn--block\b/);
      expect(text(button)).toContain(deck.name);
      expect(byClass(button, 'deck-button__count').map((el) => text(el).trim())).toEqual([
        `${deck.cards.length} cards`,
      ]);
    });
  });

  // request.md:234 (Gate 1, answer 3) aria-label "<name>, <N> cards"; plan.md:51 VoiceOver
  it('labels each button with its name and card count', () => {
    expect(
      buttons(card()).map((b) => (b.props as { 'aria-label'?: string })['aria-label']),
    ).toEqual(STARTER_DECKS.map((d) => `${d.name}, ${d.cards.length} cards`));
  });

  // plan.md step 4 / step 5: a tap adds that deck
  it('calls onAdd with the tapped deck', () => {
    const onAdd = vi.fn();
    buttons(card(false, onAdd))[1].props.onClick?.();
    expect(onAdd).toHaveBeenCalledWith(STARTER_DECKS[1]);
  });

  // plan.md step 4: "Buttons are disabled while busy"
  it.each([true, false])('disables every button only while busy (busy: %s)', (busy) => {
    expect(buttons(card(busy)).map((b) => Boolean(b.props.disabled))).toEqual(
      STARTER_DECKS.map(() => busy),
    );
  });
});
