import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import { buttons, byClass, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md step 2 (Today). request.md:51-52 "when there are 2+ decks, Today's "Your
// words" card gets deck chips (All · each deck) above the level tiles"; request.md:12 "Per-deck
// progress on Today". Prop names chosenDeck / onChooseDeck from plan.md Design.
const DAY = 86_400_000;
const OLD = Date.UTC(2026, 0, 1);
/** A card in `deck` (default deck when undefined); `gapDays` sets its level, absent = Meet. */
const card = (key: string, deck?: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck === undefined ? {} : { deck }),
  ...(gapDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + gapDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: { day: '2026-03-10', reviews: [], newCards: [], answered: {} },
  cards,
  streak: 0,
});
type ViewProps = Parameters<typeof TodayView>[0];
type Extra = { chosenDeck?: string; onChooseDeck?: (deck?: string) => void };
const viewProps = (state: TodayState, extra: Extra = {}) =>
  ({ ...props(state), ...extra }) as ViewProps;
const html = (state: TodayState, extra?: Extra) =>
  renderToString(<TodayView {...viewProps(state, extra)} />);
const card1 = (markup: string) => {
  const found = elements(markup, 'mastered');
  expect(found).toHaveLength(1);
  return found[0];
};
const GROUP = /<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Deck")[^>]*>/;
/** Hand-worked: Spanish s0 Meet, s1 Master (gap 21); French f0 Meet, f1 Build (gap 3), f2 Recall (7). */
const TWO_DECKS = [
  card('s0', 'Spanish'),
  card('s1', 'Spanish', 21),
  card('f0', 'French'),
  card('f1', 'French', 3),
  card('f2', 'French', 7),
];
const chipsIn = (state: TodayState, extra?: Extra) => {
  const [section] = byClass(TodayView(viewProps(state, extra)), 'mastered');
  expect(section, '.mastered').toBeDefined();
  // Your journey is a button in the card too; only the chips carry aria-pressed.
  return (buttons(section) as unknown as ElementNode[]).filter(
    (b) => b.props['aria-pressed'] !== undefined,
  );
};
const chip = (chips: ElementNode[], name: string) => {
  const found = chips.find((b) => text(b.props.children).trim() === name);
  expect(found, `chip "${name}"`).toBeDefined();
  return found!;
};

// LT3: the chips moved from Your words to Words mastered, and filter the whole card (U3).
describe('deck chips on Words mastered (plan.md step 2; LT3)', () => {
  // request.md:51 "when there are 2+ decks"
  it.each([
    ['one named deck', [card('s0', 'Spanish'), card('s1', 'Spanish', 21)]],
    ['only the default deck', [card('a'), card('b', undefined, 3)]],
  ])('%s: no chips', (_, cards) => {
    const section = card1(html(ready(cards)));
    expect(section).not.toMatch(GROUP);
    expect(chipsIn(ready(cards))).toEqual([]);
  });

  // request.md:51 "deck chips (All · each deck)"
  it('two decks: a Deck group of All, then each deck, inside the card', () => {
    const section = card1(html(ready(TWO_DECKS)));
    expect(section).toMatch(GROUP);
    const names = chipsIn(ready(TWO_DECKS)).map((b) => text(b.props.children).trim());
    expect(names).toHaveLength(3);
    expect(names[0]).toBe('All');
    expect(names.slice(1).sort()).toEqual(['French', 'Spanish']);
  });

  // request.md:51 "each deck": the default deck is one of them
  it('the default deck gets its own chip beside a named deck', () => {
    const cards = [card('a'), card('s0', 'Spanish')];
    const names = chipsIn(ready(cards)).map((b) => text(b.props.children).trim());
    expect(names.slice(1).sort()).toEqual(['My words', 'Spanish']);
  });

  // request.md:51 "above the level tiles"
  // LT3: Words mastered draws the chips under its head; in the markup they follow the hidden
  // phrase and the drawn levels, so VoiceOver reads the phrase first.
  it('sits after the level counts, before Your journey', () => {
    const section = card1(html(ready(TWO_DECKS)));
    const group = section.search(GROUP);
    expect(group).toBeGreaterThan(section.indexOf('mastered__levels'));
    expect(group).toBeLessThan(section.indexOf('Your journey'));
  });

  // request.md:51 chips (All · …); All is the starting choice (request.md:52 "All by default")
  it('with nothing chosen, All is pressed and the card counts every deck', () => {
    const chips = chipsIn(ready(TWO_DECKS));
    expect(String(chip(chips, 'All').props['aria-pressed'])).toBe('true');
    expect(String(chip(chips, 'Spanish').props['aria-pressed'])).toBe('false');
    const text1 = shown(card1(html(ready(TWO_DECKS))));
    expect(text1).toMatch(/\b5 words\b/);
    expect(text1).toContain('2 Meet, 0 Recognise, 1 Build, 1 Recall, 1 Master');
  });

  // request.md:12 "Per-deck progress on Today": total, tiles and VoiceOver phrase follow the deck
  it('with Spanish chosen, its chip is pressed and the card counts Spanish only', () => {
    const extra = { chosenDeck: 'Spanish', onChooseDeck: () => {} };
    const chips = chipsIn(ready(TWO_DECKS), extra);
    expect(String(chip(chips, 'Spanish').props['aria-pressed'])).toBe('true');
    expect(String(chip(chips, 'All').props['aria-pressed'])).toBe('false');
    const section = card1(html(ready(TWO_DECKS), extra));
    expect(shown(section)).toMatch(/\b2 words\b/);
    expect(shown(section)).toContain('1 Meet, 0 Recognise, 0 Build, 0 Recall, 1 Master');
    const tiles = shown(elements(section, 'mastered__levels')[0] ?? '');
    expect(tiles).toBe('1 Meet 0 Recognise 0 Build 0 Recall 1 Master');
  });

  it('with French chosen, the card counts French only', () => {
    const section = card1(html(ready(TWO_DECKS), { chosenDeck: 'French' }));
    expect(shown(section)).toMatch(/\b3 words\b/);
    expect(shown(section)).toContain('1 Meet, 0 Recognise, 1 Build, 1 Recall, 0 Master');
  });

  // request.md:51 choosing a chip; plan.md: onChooseDeck(name), All → undefined
  it('a deck chip calls onChooseDeck with its name; All calls it with undefined', () => {
    const onChooseDeck = vi.fn();
    const chips = chipsIn(ready(TWO_DECKS), { chosenDeck: 'Spanish', onChooseDeck });
    (chip(chips, 'French').props.onClick as () => void)();
    expect(onChooseDeck).toHaveBeenLastCalledWith('French');
    (chip(chips, 'All').props.onClick as () => void)();
    expect(onChooseDeck).toHaveBeenCalledTimes(2);
    expect(onChooseDeck.mock.calls[1][0]).toBeUndefined();
  });
});
