import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup, restoreBackup } from '../backup/backupActions';
import fixture from '../backup/fixtures/v1-backup.json';
import type { Backup } from '../backup/format';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { deckKey, isDeckName, normaliseDeckName, storedDeck } from './deck';

// Review round 1 of 8.1a: the frozen v5 name rules' edges, and restore's one spelling per deck.
const FAMILY = '👨‍👩‍👧'; // 5 code points (3 people, 2 joiners)

describe('deck names (review round 1)', () => {
  it('counts code points: 40 astral characters fit, 41 do not', () => {
    expect(isDeckName('😀'.repeat(40))).toBe(true);
    expect(isDeckName('😀'.repeat(41))).toBe(false);
  });

  it('keeps joiners, so an emoji family is one name', () => {
    expect(normaliseDeckName(`${FAMILY} words`)).toBe(`${FAMILY} words`);
  });

  it.each(['\u200B', '\u200E', '\u00AD', '\u2060', '\u202C', '\u2066'])(
    'drops the invisible %j, so a look-alike is the same deck and an invisible-only name is none',
    (invisible) => {
      expect(deckKey(`Spanish${invisible}`)).toBe(deckKey('Spanish'));
      expect(isDeckName(invisible)).toBe(false);
    },
  );

  // Review round 2: a soft hyphen between e and its accent blocked NFC when dropped after it.
  it('normalises in one pass, composing across a dropped invisible character', () => {
    const once = normaliseDeckName('Cafe\u00AD\u0301');
    expect(once).toBe('Caf\u00E9');
    expect(normaliseDeckName(once)).toBe(once);
  });

  // Review round 3: toLowerCase of Ώͅ isn't NFC, which keyed one name as two decks.
  it('keys spellings that lowercase to the same text as one deck', () => {
    expect(deckKey('\u038F\u0345')).toBe(deckKey('\u1FF4'));
  });

  it('refuses to store a name that breaks the rules', () => {
    expect(() => storedDeck('French: verbs')).toThrow(RangeError);
    expect(() => storedDeck('   ')).toThrow(RangeError);
  });
});

describe('restore keeps one spelling per deck (review round 1)', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  it('stores the first card’s spelling for every card of that deck', async () => {
    const backup = structuredClone(fixture) as unknown as Backup;
    const decks = ['spanish', ' Spanish ', 'SPANISH'];
    backup.cards = backup.cards.map((card: StoredCard, i) => ({ ...card, deck: decks[i % 3] }));
    await restoreBackup(backup);
    const stored = (await readBackup(1)).cards.map((card) => card.deck);
    expect(new Set(stored)).toEqual(new Set(['spanish']));
  });
});
