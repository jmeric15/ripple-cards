import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text, type ElementNode } from '../today/testVnodes';
import { deckShown, DeckChips, progressDecks } from './DeckChips';

// Acceptance, plan.md step 1 (the shared DeckChips piece). request.md:51 "when there are 2+ decks,
// Today's "Your words" card gets deck chips (All · each deck)"; request.md:52 "a deck picker (All
// by default)"; request.md:12 "Per-deck progress on Today and in Stats". Names, the group label
// and the pressed classes from plan.md Design.
const card = (key: string, deck?: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck === undefined ? {} : { deck }),
});
const CARDS = [card('s0', 'Spanish'), card('s1', 'Spanish'), card('f0', 'French')];
const keysOf = (cards: StoredCard[]) => cards.map((c) => c.key);

type Chips = { decks: string[]; chosen?: string; onChoose: (deck?: string) => void };
const chips = (p: Chips) => DeckChips(p as Parameters<typeof DeckChips>[0]);
const html = (p: Chips) => renderToString(chips(p) as never);
const chipButtons = (p: Chips) => buttons(chips(p)) as unknown as ElementNode[];
const named = (p: Chips, name: string) => {
  const found = chipButtons(p).find((b) => text(b.props.children).trim() === name);
  expect(found, `chip "${name}"`).toBeDefined();
  return found!;
};
const classList = (b: ElementNode) => String(b.props.class ?? b.props.className ?? '').trim();
const pressed = (b: ElementNode) => String(b.props['aria-pressed']);
const TWO = ['French', 'Spanish'];

describe('progressDecks and deckShown (plan.md step 1)', () => {
  // request.md:51 "each deck"
  it('progressDecks names each deck once', () => {
    expect([...progressDecks(CARDS)].sort()).toEqual(TWO);
  });

  // request.md:52 "All by default": no choice shows every card
  it('with no deck chosen, chooses All (undefined) and shows every card', () => {
    const result = deckShown(CARDS, undefined);
    expect(result.chosen).toBeUndefined();
    expect(keysOf(result.shown)).toEqual(['s0', 's1', 'f0']);
    expect([...result.decks].sort()).toEqual(TWO);
  });

  // request.md:12 per-deck progress: a chosen deck shows only its cards
  it('with a deck chosen, shows only that deck’s cards', () => {
    const result = deckShown(CARDS, 'Spanish');
    expect(result.chosen).toBe('Spanish');
    expect(keysOf(result.shown)).toEqual(['s0', 's1']);
  });
});

describe('DeckChips (plan.md step 1)', () => {
  // request.md:51 "when there are 2+ decks": none for one deck
  it('renders nothing for one deck', () => {
    expect(html({ decks: ['Spanish'], onChoose: () => {} })).toBe('');
  });

  // request.md:51 "(All · each deck)"; plan.md: div role=group aria-label="Deck"
  it('for two decks, a "Deck" group of chips: All first, then each deck', () => {
    const p = { decks: TWO, onChoose: () => {} };
    expect(html(p)).toMatch(/<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Deck")[^>]*>/);
    const names = chipButtons(p).map((b) => text(b.props.children).trim());
    expect(names).toHaveLength(3);
    expect(names[0]).toBe('All');
    expect(names.slice(1).sort()).toEqual(TWO);
  });

  // request.md:52 "All by default"; plan.md: aria-pressed, pressed btn btn--secondary, others btn--ghost
  it('with nothing chosen, All is the pressed chip', () => {
    const p = { decks: TWO, onChoose: () => {} };
    expect(pressed(named(p, 'All'))).toBe('true');
    expect(pressed(named(p, 'Spanish'))).toBe('false');
    expect(classList(named(p, 'All'))).toBe('btn btn--secondary');
    expect(classList(named(p, 'Spanish'))).toBe('btn btn--ghost');
    expect(classList(named(p, 'French'))).toBe('btn btn--ghost');
  });

  it('with a deck chosen, only that chip is pressed', () => {
    const p = { decks: TWO, chosen: 'Spanish', onChoose: () => {} };
    expect(pressed(named(p, 'Spanish'))).toBe('true');
    expect(pressed(named(p, 'All'))).toBe('false');
    expect(pressed(named(p, 'French'))).toBe('false');
    expect(classList(named(p, 'Spanish'))).toBe('btn btn--secondary');
    expect(classList(named(p, 'All'))).toBe('btn btn--ghost');
  });

  // request.md:51-52 choosing: a deck's chip passes its name, All passes undefined (plan.md)
  it('a deck chip calls onChoose with its name; All calls it with undefined', () => {
    const onChoose = vi.fn();
    const p = { decks: TWO, chosen: 'Spanish', onChoose };
    (named(p, 'French').props.onClick as () => void)();
    expect(onChoose).toHaveBeenLastCalledWith('French');
    (named(p, 'All').props.onClick as () => void)();
    expect(onChoose).toHaveBeenCalledTimes(2);
    expect(onChoose.mock.calls[1][0]).toBeUndefined();
  });
});
