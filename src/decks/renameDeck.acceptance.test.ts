import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renameDeckAction } from '../cards/cardActions';
import { renameDeck } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards, type StoredCard } from '../storage/db';
import { DECK_RULE, renamedDeck, renameRefusal } from './deck';

// Acceptance, plan step 1 (engine). m10 plan F5: "Rename onto another existing name is refused
// ('A deck called X already exists'); a case-only rename is allowed".
const RULE = 'A deck name has 1 to 40 characters, and no / \\ or :';
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const UNO = card('uno', { deck: 'Spanish' });
const DOS = card('dos', { deck: 'Spanish', archived: true });
const UN = card('un', { deck: 'french' });
const MINE = card('mine');
const OLD = card('old', { deck: 'Latin', archived: true });
const CARDS = [UNO, DOS, UN, MINE, OLD];
const keys = (cards: StoredCard[]) => cards.map((c) => c.key).sort();

describe('DECK_RULE (plan step 1)', () => {
  it('is the 8.1c message, now read from deck.ts', () => {
    expect(DECK_RULE).toBe(RULE);
  });
});

describe('renameRefusal (plan step 1)', () => {
  it.each(['', '   ', 'a/b', 'a\\b', 'Spanish: verbs', 'a'.repeat(41)])(
    'refuses %j with DECK_RULE',
    (to) => {
      expect(renameRefusal(CARDS, 'Spanish', to)).toBe(RULE);
    },
  );

  it('names the clashing deck in its stored spelling', () => {
    expect(renameRefusal(CARDS, 'Spanish', ' FRENCH ')).toBe('A deck called french already exists');
  });

  it('refuses a deck whose cards are all archived: it still exists', () => {
    expect(renameRefusal(CARDS, 'Spanish', 'latin')).toBe('A deck called Latin already exists');
  });

  it('refuses My words when it has cards', () => {
    expect(renameRefusal(CARDS, 'Spanish', 'my words')).toBe(
      'A deck called My words already exists',
    );
  });

  it.each([
    ['a case-only change', 'spanish'],
    ['a spacing-only change', '  Spanish '],
    ['a new name', 'Castellano'],
  ])('allows %s', (_, to) => {
    expect(renameRefusal(CARDS, 'Spanish', to)).toBeUndefined();
  });

  it('allows My words when no card is in it', () => {
    expect(renameRefusal([UNO, UN], 'Spanish', 'My words')).toBeUndefined();
  });
});

describe('renamedDeck (plan step 1)', () => {
  it("returns only the deck's cards, archived included, with the normalised new name", () => {
    const out = renamedDeck(CARDS, 'spanish', '  Castellano   viejo ');
    expect(keys(out)).toEqual([DOS.key, UNO.key]);
    expect(out.map((c) => c.deck)).toEqual(['Castellano viejo', 'Castellano viejo']);
    expect(out.find((c) => c.key === DOS.key)?.archived).toBe(true);
  });

  it('drops the field when renaming to My words', () => {
    const out = renamedDeck([UNO, UN], 'Spanish', 'my words');
    expect(keys(out)).toEqual([UNO.key]);
    expect(Object.hasOwn(out[0], 'deck')).toBe(false);
  });

  it('gives My words cards the new name, and leaves the inputs as they were', () => {
    const out = renamedDeck(CARDS, 'My words', 'Basics');
    expect(out).toEqual([{ ...MINE, deck: 'Basics' }]);
    expect(MINE.deck).toBeUndefined();
  });
});

describe('renameDeck and renameDeckAction (plan step 1)', () => {
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  const decks = async () =>
    Object.fromEntries((await getAllCards(await getDb())).map((c) => [c.front, c.deck]));
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const db = await getDb();
    for (const c of CARDS) await db.put('cards', c);
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
  });

  it('stores the renamed cards and returns the ones it changed', async () => {
    const result = await renameDeck(await getDb(), 'Spanish', 'Castellano');
    expect(result.status).toBe('renamed');
    expect(keys((result as { cards: StoredCard[] }).cards)).toEqual([DOS.key, UNO.key]);
    expect(await decks()).toEqual({
      uno: 'Castellano',
      dos: 'Castellano',
      un: 'french',
      mine: undefined,
      old: 'Latin',
    });
  });

  it('stores nothing when refused', async () => {
    const before = await decks();
    expect(await renameDeck(await getDb(), 'Spanish', 'French')).toEqual({
      status: 'refused',
      message: 'A deck called french already exists',
    });
    expect(await decks()).toEqual(before);
  });

  it('the action answers ok with the changed cards, or the refusal message', async () => {
    const ok = await renameDeckAction('french', 'Français');
    expect(ok.ok).toBe(true);
    expect((ok as { cards: StoredCard[] }).cards.map((c) => c.deck)).toEqual(['Français']);
    expect(await renameDeckAction('Spanish', 'a:b')).toEqual({ ok: false, message: RULE });
  });
});
