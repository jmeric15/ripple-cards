import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import { deckOf } from '../decks/deck';
import { saveCard } from './cards';
import { getDb } from './connection';
import type { StoredCard } from './db';

// Acceptance, 8.5 plan step 1 (saveCard deck). request.md:54 "Card form Deck … which moves a
// word"; request.md:56-57 "without it a word imported into the wrong deck can't be moved";
// request.md:10 "Existing cards go into one default deck" (My words, request.md:31).
const NOW = 1_800_000_000_000;
const D = '2026-12-20';
const SCHEDULE = { due: 9, stability: 2, difficulty: 5, reps: 3, lapses: 1, lastReview: 1 };
const ids = () => {
  let n = 0;
  return () => `app-${++n}`;
};
const card = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: ['t'], archived: false, createdAt: 5 },
  ...extra,
});
// In the default deck (no deck stored), with progress and history.
const PERRO = card('id:p1', 'perro', { id: 'p1', back: 'dog', schedule: SCHEDULE });
// Spells the existing deck "Spanish".
const GATO = card('id:g1', 'gato', { id: 'g1', back: 'cat', deck: 'Spanish' });
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const seed = async () => {
  const db = await getDb();
  for (const c of [PERRO, GATO]) await db.put('cards', c);
  await db.put('days', {
    ...{ day: D, reviews: ['id:p1'], newCards: [] },
    answered: { 'id:p1': 'right' },
  });
  await db.add('reviewLog', { cardKey: 'id:p1', day: D, at: 1, outcome: 'right' });
  return db;
};
const stored = async (key: string) => (await getDb()).get('cards', key);

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('saveCard with a deck (8.5 step 1)', () => {
  // request.md:54 "which moves a word"; request.md:56-57 a misfiled word can be moved
  it('moves an edited word into another deck, keeping its key, progress and history', async () => {
    const db = await seed();
    const fields = { front: 'perro', back: 'dog', deck: 'Spanish' };
    const result = await saveCard(db, fields, NOW, 'id:p1', ids());
    expect(result).toMatchObject({ status: 'saved', card: { key: 'id:p1', deck: 'Spanish' } });
    expect(result).not.toHaveProperty('from');
    const moved = await stored('id:p1');
    expect(moved && deckOf(moved)).toBe('Spanish');
    expect(moved?.schedule).toEqual(SCHEDULE);
    expect((await db.getAll('reviewLog')).map((e) => e.cardKey)).toEqual(['id:p1']);
    expect((await db.get('days', D))?.answered).toEqual({ 'id:p1': 'right' });
  });

  // request.md:54 + request.md:35 (one deck per name, as Import picks "any existing deck")
  it("files the word under an existing deck's spelling", async () => {
    const db = await seed();
    await saveCard(db, { front: 'perro', back: 'dog', deck: ' spanish ' }, NOW, 'id:p1', ids());
    const moved = await stored('id:p1');
    expect(moved && deckOf(moved)).toBe('Spanish');
  });

  // request.md:58 "Add a word into a … deck"; request.md:35 a new name makes a new deck
  it('adds a new word into a deck that did not exist yet', async () => {
    const db = await seed();
    const fields = { front: 'chat', back: 'cat', deck: 'French' };
    const result = await saveCard(db, fields, NOW, undefined, ids());
    expect(result).toMatchObject({ status: 'saved', card: { front: 'chat' } });
    const added = (await db.getAll('cards')).find((c) => c.front === 'chat');
    expect(added && deckOf(added)).toBe('French');
  });

  // request.md:31 the default deck is "My words": a word can be moved back into it
  it('moves a word back into My words', async () => {
    const db = await seed();
    await saveCard(db, { front: 'gato', back: 'cat', deck: 'My words' }, NOW, 'id:g1', ids());
    const back = await stored('id:g1');
    expect(back && deckOf(back)).toBe('My words');
  });

  // request.md:54 only the form's deck choice moves a word: an edit without one leaves it put
  it('keeps the stored deck when no deck is sent', async () => {
    const db = await seed();
    await saveCard(db, { front: 'gato', back: 'kitty' }, NOW, 'id:g1', ids());
    const kept = await stored('id:g1');
    expect(kept?.back).toBe('kitty');
    expect(kept && deckOf(kept)).toBe('Spanish');
  });

  // request.md:54 + the deck name rule (8.1, DECK_RULE); the refusal is the plan's `bad-deck`
  it.each(['a/b', '   ', 'x'.repeat(41)])('refuses deck %j and writes nothing', async (deck) => {
    const db = await seed();
    const before = await db.getAll('cards');
    const result = await saveCard(db, { front: 'perro', back: 'dog', deck }, NOW, 'id:p1', ids());
    expect(result).toEqual({ status: 'bad-deck' });
    expect(await db.getAll('cards')).toEqual(before);
  });

  // The card form's wording for that refusal: the deck rule Import and Decks already show.
  it('saveWord words a bad deck with the deck rule', async () => {
    await seed();
    const result = await saveWord({ front: 'perro', back: 'dog', deck: 'a:b' }, NOW, 'id:p1');
    expect(result).toEqual({
      ok: false,
      message: 'A deck name has 1 to 40 characters, and no / \\ or :',
    });
  });
});
