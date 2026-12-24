import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, classes, elements, text } from '../today/testVnodes';
import { ImportView } from './ImportScreen';

// Acceptance, plan step 3 (the report after a file import into a deck). m10 plan N3 "Move them
// into <deck>"; "Notes for 8.1c": one line for all inOtherDecks, tiles add up to the file's rows.
// The props movedCount / onMove are this suite's names (see index.md).
type Props = Parameters<typeof ImportView>[0];
const noop = () => {};
const gato: StoredCard = {
  ...{ key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
  deck: 'Spanish',
};
const read = (decks: string[]) => ({
  ...{ cards: [], skipped: [], duplicates: [], fallback: false, suggested: 'Spanish', decks },
});
const done = (summary: object, decks = ['My words', 'Spanish']) => ({
  status: 'done',
  source: 'file',
  deck: 'Spanish',
  read: read(decks),
  result: { summary, skipped: [], duplicates: [], fallback: false },
});
const SUMMARY = { added: 2, updated: 1, unchanged: 4, missing: [], inOtherDecks: 3 };
const view = (state: object, over: Record<string, unknown> = {}) =>
  ImportView({
    ...{ installed: true, state, onPick: noop, onPaste: noop, onAddDeck: noop },
    ...{ onArchive: noop, onRetry: noop, onDone: noop, onMove: noop },
    ...over,
  } as unknown as Props);
const tiles = (state: object) =>
  elements(view(state))
    .filter((el) => classes(el).includes('stat-tile'))
    .map((tile) => text(tile).trim().replace(/\s+/g, ' '));
const moveButton = (state: object, over = {}) =>
  buttons(view(state, over)).find((b) => text(b).trim() === 'Move them into Spanish');

describe('Import report for a deck (plan step 3)', () => {
  it('says which deck the file went into', () => {
    expect(text(view(done(SUMMARY)))).toContain('Imported into Spanish');
  });

  // plan step 3 'tiles Added / Updated / Unchanged, plus "In another deck" when inOtherDecks > 0'
  it('adds an "In another deck" tile only when some words are in another deck', () => {
    expect(tiles(done(SUMMARY))).toEqual(['2Added', '1Updated', '4Unchanged', '3In another deck']);
    expect(tiles(done({ ...SUMMARY, inOtherDecks: 0 }))).toEqual([
      ...['2Added', '1Updated', '4Unchanged'],
    ]);
  });

  // plan step 3 'a card "N words are already in another deck and weren't changed." with **Move
  // them into <deck>** → after the tap "Moved N words into <deck>." (button gone)'
  it('offers to move the words in another deck into this one', () => {
    const onMove = vi.fn();
    expect(text(view(done(SUMMARY)))).toContain(
      "3 words are already in another deck and weren't changed.",
    );
    moveButton(done(SUMMARY), { onMove })?.props.onClick?.();
    expect(onMove).toHaveBeenCalledOnce();
    expect(text(view(done({ ...SUMMARY, inOtherDecks: 0 })))).not.toMatch(/another deck/);
  });

  it('says how many words were moved, and the button is gone', () => {
    const state = done(SUMMARY);
    expect(text(view(state, { movedCount: 3 }))).toContain('Moved 3 words into Spanish.');
    expect(moveButton(state, { movedCount: 3 })).toBeUndefined();
  });

  // plan step 3 '"Not in this file" heading unchanged; its note says it lists only <deck>'s words
  // when there are 2+ decks'
  it.each([
    [['My words', 'Spanish'], true],
    [['Spanish'], false],
  ])('with decks %j, the Not in this file card names the deck: %s', (decks, named) => {
    const missingCard = elements(view(done({ ...SUMMARY, missing: [gato] }, decks))).find(
      (el) => classes(el).includes('card') && text(el).includes('Not in this file'),
    );
    expect(missingCard).toBeDefined();
    expect(text(missingCard).includes('Spanish')).toBe(named);
  });
});
