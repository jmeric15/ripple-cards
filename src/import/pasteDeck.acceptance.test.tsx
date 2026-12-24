import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { deckOf } from '../decks/deck';
import { addCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { mergeAdd } from '../storage/merge';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { pasteCards } from './importActions';
import { ImportView } from './ImportScreen';

// Acceptance, 8.5 plan step 3 (paste deck). request.md:55 "Add words (paste) deck field, default
// My words"; request.md:59 (v1 wording) "Paste (Add words) gets the same deck field, default My
// words"; request.md:62 "Reuse DeckChip for any deck choice (… paste deck field)".
// ImportView prop names chosen here (see index.md): decks, pasteDeck, onPasteDeck.
const NOW = 1_800_000_000_000;
const RULE = 'A deck name has 1 to 40 characters, and no / \\ or :';
const row = (front: string, back: string): ParsedCard => ({ front, back, tags: [], line: 1 });
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 5 },
  ...extra,
});
const GATO = stored('id:g1', 'gato', { id: 'g1', deck: 'Spanish' });
const ids = () => {
  let n = 0;
  return () => `app-${++n}`;
};
const fakeStorage = {
  persisted: vi.fn(async () => true),
  persist: vi.fn(async () => true),
} as unknown as StorageManager;
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

describe('mergeAdd into a deck (8.5 step 3)', () => {
  // request.md:55, 59 pasted words go into the chosen deck; one deck per name (request.md:35)
  it("puts new words in the chosen deck, in an existing deck's spelling", () => {
    const plan = mergeAdd([GATO], [row('casa', 'house')], NOW, ids(), 'spanish');
    expect(plan.added).toBe(1);
    expect(plan.put.map((c) => [c.front, deckOf(c)])).toEqual([['casa', 'Spanish']]);
  });

  // request.md:55, 59 "default My words"
  it('puts new words in My words when that is the deck', () => {
    const plan = mergeAdd([GATO], [row('casa', 'house')], NOW, ids(), 'My words');
    expect(plan.put.map(deckOf)).toEqual(['My words']);
  });
});

describe('addCards and pasteCards into a deck (8.5 step 3)', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await closeShared();
    vi.unstubAllGlobals();
  });

  // request.md:55 a paste into a deck that doesn't exist yet makes it
  it('addCards stores the new words in the deck', async () => {
    const db = await getDb();
    await addCards(db, [row('chat', 'cat'), row('chien', 'dog')], NOW, 'French');
    const cards = await db.getAll('cards');
    expect(cards.map((c) => [c.front, deckOf(c)])).toEqual(
      expect.arrayContaining([
        ['chat', 'French'],
        ['chien', 'French'],
      ]),
    );
    expect(cards).toHaveLength(2);
  });

  // request.md:55, 59 the paste action takes the deck (plan v2 N6: before the optional params)
  it('pasteCards adds the pasted words into the deck', async () => {
    const { state } = await pasteCards(
      'perro – dog\ngato – cat',
      NOW,
      'Spanish',
      true,
      fakeStorage,
    );
    expect(state).toMatchObject({ status: 'done', result: { summary: { added: 2 } } });
    const cards = await (await getDb()).getAll('cards');
    expect(cards.map(deckOf)).toEqual(['Spanish', 'Spanish']);
  });
});

describe('Import screen: Paste a list deck field (8.5 step 3)', () => {
  type Props = Parameters<typeof ImportView>[0];
  type Extra = { decks?: string[]; pasteDeck?: string; onPasteDeck?: (text: string) => void };
  const noop = () => {};
  const view = (over: Partial<Props> & Extra = {}) =>
    ImportView({
      ...{ installed: true, state: { status: 'idle' } },
      ...{ onPick: noop, onPaste: noop, onAddDeck: noop, onArchive: noop, onRetry: noop },
      ...{ onDone: noop, pasteText: 'perro – dog' },
      ...over,
    } as Props);
  /** The Paste a list card: the section its h3 titles. */
  const pasteCard = (over: Partial<Props> & Extra = {}) =>
    elements(view(over)).find(
      (el) => el.type === 'section' && el.props['aria-labelledby'] === 'paste-title',
    );
  const deckInput = (card: ElementNode | undefined) => {
    const els = elements(card?.props.children);
    const label = els.find((el) => el.type === 'label' && /^Deck\b/.test(text(el).trim()));
    if (!label) return undefined;
    const wrapped = elements(label.props.children).find((el) => el.type === 'input');
    const id = label.props.for ?? label.props.htmlFor;
    return wrapped ?? els.find((el) => el.type === 'input' && id && el.props.id === id);
  };
  const button = (card: ElementNode | undefined, label: string) =>
    buttons(card?.props.children).find((b) => text(b).trim() === label);

  // request.md:55, 59 "deck field, default My words"
  it('has a Deck field that starts at My words', () => {
    expect(deckInput(pasteCard())?.props.value).toBe('My words');
  });

  // request.md:55 the field shows the deck chosen, and reports what is typed
  it('shows the chosen deck and reports a typed one', () => {
    const onPasteDeck = vi.fn();
    const input = deckInput(pasteCard({ pasteDeck: 'Spanish', onPasteDeck }));
    expect(input?.props.value).toBe('Spanish');
    (input?.props.onInput as (e: { currentTarget: { value: string } }) => void)({
      currentTarget: { value: 'French' },
    });
    expect(onPasteDeck).toHaveBeenCalledWith('French');
  });

  // request.md:62 "Reuse DeckChip for any deck choice (… paste deck field)"
  it('offers the existing decks as chips that fill the field', () => {
    const onPasteDeck = vi.fn();
    const card = pasteCard({ decks: ['My words', 'Spanish'], pasteDeck: 'My words', onPasteDeck });
    expect(button(card, 'My words')?.props).toMatchObject({ 'aria-pressed': true });
    button(card, 'Spanish')?.props.onClick?.();
    expect(onPasteDeck).toHaveBeenCalledWith('Spanish');
  });

  // request.md:55 + the 8.1 deck name rule: nothing is added into a name that isn't allowed
  it('says the deck rule and disables Add cards for a deck name that is not allowed', () => {
    const bad = pasteCard({ pasteDeck: 'a/b' });
    expect(text(bad)).toContain(RULE);
    expect(button(bad, 'Add cards')?.props.disabled).toBe(true);
    expect(button(pasteCard({ pasteDeck: 'Spanish' }), 'Add cards')?.props.disabled).toBe(false);
  });
});
