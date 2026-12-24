import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renameDeckAction } from '../cards/cardActions';
import { readSettings } from '../settings/settings';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';

// M11 9.1a: a renamed deck keeps its back-to-front cards as it keeps its pause.
const card = (front: string, deck: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1, deck },
});
const store = (settings: object) => {
  const map = new Map([['ripple.settings', JSON.stringify(settings)]]);
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', store({}));
  const db = await getDb();
  for (const c of [card('uno', 'Spanish'), card('un', 'French')]) await db.put('cards', c);
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

const renamed = async (stored: object) => {
  vi.stubGlobal('localStorage', store(stored));
  const before = localStorage.getItem('ripple.settings');
  expect((await renameDeckAction('Spanish', 'Castellano')).ok).toBe(true);
  return { settings: readSettings(), written: localStorage.getItem('ripple.settings') !== before };
};

describe('rename keeps back-to-front cards', () => {
  it('a deck in both lists keeps both under its new name', async () => {
    const { settings } = await renamed({
      pausedDecks: ['Spanish'],
      reverseDecks: ['spanish', 'French'],
    });
    expect(settings).toMatchObject({
      pausedDecks: ['Castellano'],
      reverseDecks: ['Castellano', 'French'],
    });
  });

  it('a deck only reversed keeps that, and nothing is paused', async () => {
    const { settings } = await renamed({ reverseDecks: ['Spanish'] });
    expect(settings).toMatchObject({ pausedDecks: [], reverseDecks: ['Castellano'] });
  });

  it('a deck in neither list writes no settings', async () => {
    expect((await renamed({ newPerDay: 3, reverseDecks: ['French'] })).written).toBe(false);
  });
});

describe('readSettings reverseDecks', () => {
  it('reads names like pausedDecks: normalised, one per deck, anything else as none', () => {
    const read = (reverseDecks: unknown) => (
      vi.stubGlobal('localStorage', store({ reverseDecks })),
      readSettings().reverseDecks
    );
    expect(read(undefined)).toEqual([]);
    expect(read('Spanish')).toEqual([]);
    expect(read(['  Spanish ', 'spanish', 3, ''])).toEqual(['Spanish']);
  });
});
