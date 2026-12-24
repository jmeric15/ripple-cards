import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeckName } from '../decks/deck';
import { STARTER_DECKS } from '../decks/starterDecks';
import { importCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards, type StoredCard } from '../storage/db';
import { addStarterDeck } from './importActions';

// Acceptance (from 8.1c's run, split into 8.1c-2): m10 plan R3-5, starter decks go into their own
// deck; a word you already have keeps its deck.
const NOW = 1_800_000_000_000;
const [spanish] = STARTER_DECKS;
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const put = async (...cards: StoredCard[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('starter decks go into their own deck (plan step 1, R3-5)', () => {
  const add = () => addStarterDeck(spanish, NOW, true, {} as StorageManager);

  it('puts new words in the deck named after the starter deck; yours keep theirs', async () => {
    const [front] = spanish.cards[0];
    await importCards(await getDb(), [{ front, back: 'mine', tags: [], line: 1 }], NOW);
    await add();
    const cards = await getAllCards(await getDb());
    const mine = cards.find((c) => c.front === front);
    expect(mine).toMatchObject({ back: 'mine', tags: ['Spanish basics'] });
    expect(mine?.deck).toBeUndefined();
    const others = cards.filter((c) => c !== mine);
    expect(others).toHaveLength(39);
    for (const c of others) expect(c.deck).toBe('Spanish basics');
  });

  // plan step 1 "(existing deck's spelling if one matches)"
  it("uses an existing deck's spelling", async () => {
    await put(card('zzz', { deck: 'SPANISH BASICS' }));
    await add();
    const decks = new Set((await getAllCards(await getDb())).map((c) => c.deck));
    expect([...decks]).toEqual(['SPANISH BASICS']);
  });
});

// 8.1c-2 review: storedDeck throws on a name that isn't allowed, so every starter deck's must be.
it('names every starter deck with an allowed deck name', () => {
  for (const deck of STARTER_DECKS) expect(isDeckName(deck.name)).toBe(true);
});
