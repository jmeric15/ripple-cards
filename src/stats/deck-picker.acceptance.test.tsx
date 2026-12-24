import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { elements, shown } from '../today/fixtures';
import { buttons, text, type ElementNode } from '../today/testVnodes';
import type { StatsState } from './statsActions';
import { StatsView } from './StatsScreen';

// Acceptance, plan.md step 3 (Stats). request.md:52-54 "In Stats, a deck picker (All by default)
// drives the Cards (New/Learning/Mature) row and the words learnt chart. The charts follow the
// current decks."; request.md:12 "Per-deck progress ... in Stats". Prop names chosenDeck /
// onChooseDeck from plan.md Design.
const DAY = 86_400_000;
const OLD = Date.UTC(2026, 0, 1);
const TODAY = '2026-03-10';
const NOW = Date.UTC(2026, 2, 10, 3);
/** A card in `deck`; `gapDays` sets its stage: absent New, under 21 Learning, 21+ Mature. */
const card = (key: string, deck: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
  ...(gapDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + gapDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});
/** An answer long before the chart's window with a 40-day gap: learnt on every point. */
const learnt = (key: string): ReviewEntry => {
  const at = Date.parse('2026-01-01T12:00:00Z');
  return { cardKey: key, day: '2026-01-01', at, outcome: 'right', due: at + 40 * DAY };
};
// Hand-worked: Spanish s0 New, s1 Mature; French f0 New, f1 Learning, f2 Learning, f3 Mature.
const CARDS = [
  card('s0', 'Spanish'),
  card('s1', 'Spanish', 21),
  card('f0', 'French'),
  card('f1', 'French', 3),
  card('f2', 'French', 10),
  card('f3', 'French', 30),
];
const LOG = [learnt('s1'), learnt('f3')];
const READY: StatsState = { status: 'ready', days: [], log: LOG, todayKey: TODAY };

type ViewProps = Parameters<typeof StatsView>[0];
type Extra = { chosenDeck?: string; onChooseDeck?: (deck?: string) => void };
const viewProps = (cards: StoredCard[], extra: Extra = {}, state: StatsState = READY) =>
  ({
    ...{ state, cards, streak: 3, now: NOW, onBack: () => {}, onRetry: () => {} },
    ...extra,
  }) as ViewProps;
const html = (cards: StoredCard[], extra?: Extra, state?: StatsState) =>
  renderToString(<StatsView {...viewProps(cards, extra, state)} />);
/** The Cards row's three values, New / Learning / Mature, by label. */
const cardsRow = (markup: string) => {
  const tiles = elements(markup, 'stat-tile').map(shown);
  const value = (label: string) =>
    tiles.find((t) => new RegExp(`\\b${label}\\b`).test(t))?.split(' ')[0];
  return { new: value('New'), learning: value('Learning'), mature: value('Mature') };
};
const chartLabel = (markup: string) =>
  /aria-label="([^"]*)"/.exec(elements(markup, 'learnt-chart')[0] ?? '')?.[1];
const GROUP = /<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Deck")[^>]*>/;
const chips = (cards: StoredCard[], extra?: Extra) =>
  (buttons(StatsView(viewProps(cards, extra))) as unknown as ElementNode[]).filter(
    (b) => text(b.props.children).trim() !== 'Back',
  );
const chip = (all: ElementNode[], name: string) => {
  const found = all.find((b) => text(b.props.children).trim() === name);
  expect(found, `chip "${name}"`).toBeDefined();
  return found!;
};

describe('the deck picker in Stats (plan.md step 3)', () => {
  // request.md:52 "a deck picker (All · each deck)"
  it('two decks: a Deck picker of All, then each deck', () => {
    expect(html(CARDS)).toMatch(GROUP);
    const names = chips(CARDS).map((b) => text(b.props.children).trim());
    expect(names).toHaveLength(3);
    expect(names[0]).toBe('All');
    expect(names.slice(1).sort()).toEqual(['French', 'Spanish']);
  });

  // request.md:52 "(All by default)"
  it('with nothing chosen, All is pressed and Cards and Words learnt count every deck', () => {
    const all = chips(CARDS);
    expect(String(chip(all, 'All').props['aria-pressed'])).toBe('true');
    expect(String(chip(all, 'Spanish').props['aria-pressed'])).toBe('false');
    expect(String(chip(all, 'French').props['aria-pressed'])).toBe('false');
    const page = html(CARDS);
    expect(cardsRow(page)).toEqual({ new: '2', learning: '2', mature: '2' });
    expect(chartLabel(page)).toBe('Words learnt over the last 30 days: from 2 to 2');
  });

  // request.md:52-53 the picker "drives the Cards (New/Learning/Mature) row and the words learnt chart"
  it('with Spanish chosen, its chip is pressed and both follow Spanish', () => {
    const extra = { chosenDeck: 'Spanish', onChooseDeck: () => {} };
    expect(String(chip(chips(CARDS, extra), 'Spanish').props['aria-pressed'])).toBe('true');
    expect(String(chip(chips(CARDS, extra), 'All').props['aria-pressed'])).toBe('false');
    const page = html(CARDS, extra);
    expect(cardsRow(page)).toEqual({ new: '1', learning: '0', mature: '1' });
    expect(chartLabel(page)).toBe('Words learnt over the last 30 days: from 1 to 1');
  });

  it('with French chosen, both follow French', () => {
    const page = html(CARDS, { chosenDeck: 'French' });
    expect(cardsRow(page)).toEqual({ new: '1', learning: '2', mature: '1' });
    expect(chartLabel(page)).toBe('Words learnt over the last 30 days: from 1 to 1');
  });

  // request.md:53-54 "The charts follow the current decks": a word moved from Spanish to French
  // counts in French on every day of the chart, and no longer in Spanish
  it('a word moved to another deck counts in the deck it is in now', () => {
    const moved = CARDS.map((c) => (c.key === 's1' ? { ...c, deck: 'French' } : c));
    const spanish = html(moved, { chosenDeck: 'Spanish' });
    expect(chartLabel(spanish)).toBe('Words learnt over the last 30 days: none yet');
    const french = html(moved, { chosenDeck: 'French' });
    expect(chartLabel(french)).toBe('Words learnt over the last 30 days: from 2 to 2');
    expect(cardsRow(french).mature).toBe('2');
  });

  // request.md:52 choosing a deck; plan.md: onChooseDeck(name), All → undefined
  it('a deck chip calls onChooseDeck with its name; All calls it with undefined', () => {
    const onChooseDeck = vi.fn();
    const all = chips(CARDS, { chosenDeck: 'Spanish', onChooseDeck });
    (chip(all, 'French').props.onClick as () => void)();
    expect(onChooseDeck).toHaveBeenLastCalledWith('French');
    (chip(all, 'All').props.onClick as () => void)();
    expect(onChooseDeck).toHaveBeenCalledTimes(2);
    expect(onChooseDeck.mock.calls[1][0]).toBeUndefined();
  });
});
