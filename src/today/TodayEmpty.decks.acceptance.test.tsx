import type { ComponentChildren } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { STARTER_DECKS } from '../decks/starterDecks';
import { ImportView } from '../import/ImportScreen';
import type { StoredCard } from '../storage/db';
import { buttons, byClass, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan step 5 (plan.md "### 5. Empty Today and Import"). request.md:228 "Offered on
// empty Today, and added the same way as a paste".
const noop = () => {};
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: undefined,
  cards,
  streak: 0,
});
type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, over: Partial<Props> = {}): Props => ({
  ...{ state, onStart: noop, onImport: noop, onStats: noop, onBackup: noop, onAddDeck: noop },
  ...{ backupDue: false, onSettings: noop, onRetry: noop },
  ...over,
});
const html = (p: Props) => renderToString(<TodayView {...p} />);
const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const deckButtons = (view: ComponentChildren) =>
  buttons(view).filter((b) => STARTER_DECKS.some((d) => text(b).includes(d.name)));
const EMPTY = ready([]);
const HEADING = /<h3\b[^>]*>\s*Start with a deck\s*<\/h3>/;

describe('empty Today', () => {
  // plan.md step 5: "under the Paste a list button, the Starter decks card"
  it('shows the Starter decks card under Paste a list', () => {
    const page = html(props(EMPTY));
    expect(page.search(HEADING)).toBeGreaterThan(page.search(/>\s*Paste a list\s*<\/button>/));
    expect(page.search(/>\s*Paste a list\s*<\/button>/)).toBeGreaterThan(-1);
  });

  // plan.md step 5: 'The note becomes "Paste a list of words, pick a starter deck, or import a
  // card file."'
  it('mentions starter decks in its note', () => {
    expect(strip(html(props(EMPTY)))).toContain(
      'Paste a list of words, pick a starter deck, or import a card file.',
    );
  });

  // plan.md step 5: "TodayViewProps gains onAddDeck: (deck) => void"
  it('calls onAddDeck with the tapped deck', () => {
    const onAddDeck = vi.fn();
    deckButtons(TodayView(props(EMPTY, { onAddDeck })))[0].props.onClick?.();
    expect(onAddDeck).toHaveBeenCalledWith(STARTER_DECKS[0]);
  });

  // plan.md step 5: "While it runs, the deck buttons are disabled"
  it('disables the deck buttons while deckBusy', () => {
    const all = deckButtons(TodayView(props(EMPTY, { deckBusy: true })));
    expect(all).toHaveLength(STARTER_DECKS.length);
    expect(all.every((b) => b.props.disabled)).toBe(true);
  });

  // plan.md step 5: "On failure, p.inline-alert[role=alert] shows the message under the card"
  it('shows deckError in an alert under the card', () => {
    const message = "Couldn't add the deck: disk full";
    const [alert] = byClass(TodayView(props(EMPTY, { deckError: message })), 'inline-alert');
    expect(alert).toMatchObject({ type: 'p', props: { role: 'alert' } });
    expect(text(alert)).toBe(message);
  });

  // plan.md step 5: the card is on "Empty Today (no cards)"; request.md:228 "Offered on empty Today"
  it('does not offer decks once there are cards', () => {
    const one = { key: 'a', front: 'a', back: 'b', tags: [], archived: false, createdAt: 1 };
    expect(html(props(ready([one])))).not.toMatch(HEADING);
  });

  // request.md:236 (Gate 1, answer 5) only the no-cards Today shows the deck card
  it('does not offer decks when every card is archived', () => {
    const gone = { key: 'a', front: 'a', back: 'b', tags: [], archived: true, createdAt: 1 };
    expect(html(props(ready([gone])))).not.toMatch(HEADING);
  });
});

describe('Import', () => {
  const base = { installed: true, state: { status: 'idle' } as const, onPick: noop, onPaste: noop };
  // request.md:232 (Gate 1, answer 1) onAddDeck on ImportView, required there
  const idle = { ...base, onArchive: noop, onRetry: noop, onDone: noop, onAddDeck: noop };
  type ImportProps = Parameters<typeof ImportView>[0];
  const render = (over: Partial<ImportProps> = {}) =>
    renderToString(<ImportView {...idle} {...over} />);
  const summary = { added: 40, updated: 0, unchanged: 0, missing: [] };
  const done = {
    status: 'done',
    result: { summary, skipped: [], duplicates: [], fallback: false },
    source: 'deck',
  } as unknown as ImportProps['state'];

  // plan.md step 5: "the idle state shows the Starter decks card after the paste card and before
  // the file picker"
  it('shows the Starter decks card between the paste card and the file picker', () => {
    const page = render();
    const decks = page.search(HEADING);
    expect(decks).toBeGreaterThan(page.search(/<h3\b[^>]*>\s*Paste a list/));
    expect(page.search(/type="file"/)).toBeGreaterThan(decks);
  });

  // plan.md step 5: "A tap shares Import's busy flag"
  it('disables the deck buttons while Import is busy', () => {
    const all = deckButtons(ImportView({ ...idle, busy: true }));
    expect(all.map((b) => Boolean(b.props.disabled))).toEqual(STARTER_DECKS.map(() => true));
  });

  // request.md:232 (Gate 1, answer 1) a tap calls ImportView's onAddDeck with the deck
  it('calls onAddDeck with the tapped deck', () => {
    const onAddDeck = vi.fn();
    deckButtons(ImportView({ ...idle, onAddDeck }))[2].props.onClick?.();
    expect(onAddDeck).toHaveBeenCalledWith(STARTER_DECKS[2]);
  });

  // request.md:237 (Gate 1, answer 6) the same report, source 'deck'; request.md:232 shared report
  it('shows the report after a deck instead of the cards', () => {
    const page = render({ state: done });
    expect(strip(page)).toMatch(/Added/);
    expect(page).not.toMatch(HEADING);
    expect(page).not.toMatch(/type="file"/);
  });

  // request.md:237 (Gate 1, answer 6) storage warning "save a backup from Today"
  it('offers a backup in the storage warning after a deck', () => {
    expect(strip(render({ state: done, persistence: 'denied' }))).toContain(
      'Your browser may clear your cards if storage runs low — save a backup from Today.',
    );
  });
});
