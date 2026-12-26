import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deckOf } from '../decks/deck';
import { getDb } from '../storage/connection';
import { readBackup, restoreBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { BACKUP_VERSION, parseBackup, type Backup } from './format';

// Acceptance, plan step 3 (format.ts v5 + restore), plan.md:16–20: "BACKUP_VERSION 5; checkCard:
// `deck` absent or text passing isDeckName → message `cards[i].deck: expected a deck name (1–40
// characters, no / \ :)`. Checked in files of every version … restoreBackup stores each card with
// its deck through storedDeck (the key removed when undefined), so "my words", " Spanish " or NFD
// text restore normalised (N5)." request.md:31 "Backups go to version 5, and older backups still
// restore into "My words"".
const NOW = Date.UTC(2026, 11, 24, 3);
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';
const BAD_DECK = 'cards[1].deck: expected a deck name (1–40 characters, no / \\ :)';

type Loose = Record<string, unknown> & { version: number; cards: Record<string, unknown>[] };
/** The v1 fixture's records at `version`, with `decks[i]` set on card i when given. */
const file = (version: number, ...decks: unknown[]) => {
  const backup = structuredClone(fixture) as unknown as Loose;
  backup.version = version;
  decks.forEach((deck, i) => {
    if (deck !== undefined) backup.cards[i].deck = deck;
  });
  return backup;
};
const refusal = (backup: unknown) => parseBackup(JSON.stringify(backup));
const parsed = (backup: unknown): Backup => {
  const result = parseBackup(JSON.stringify(backup));
  if (!result.ok) throw new Error(result.message);
  return result.backup;
};
const restoredCards = async (backup: unknown) => {
  await restoreBackup(parsed(backup));
  return (await readBackup(NOW)).cards;
};

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('backup version 5 (plan step 3)', () => {
  it('BACKUP_VERSION is 8 (M18 18.2), and readBackup writes it', async () => {
    expect(BACKUP_VERSION).toBe(8);
    expect(await readBackup(NOW)).toMatchObject({ format: 'ripple-backup', version: 8 }); // M18 18.2: the version moves on
  });

  it('version 9 is refused as newer (M13 13.2)', () => {
    expect(refusal(file(9))).toEqual({ ok: false, message: NEWER });
  });

  it('a v5 file with valid decks reads to itself', () => {
    const backup = file(5, 'Spanish', undefined, `  ${'a'.repeat(40)} `);
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  it.each([
    ['41 characters', 'a'.repeat(41)],
    ['blank', ''],
    ['whitespace only', '   '],
    ['a slash', 'a/b'],
    ['a colon', 'a:b'],
    ['a backslash', 'a\\b'],
    ['a control character', 'a\u0000b'],
    ['a number', 5],
    ['null', null],
  ] as [string, unknown][])('refuses a deck of %s with the exact message', (_, deck) => {
    expect(refusal(file(5, undefined, deck))).toEqual({ ok: false, message: BAD_DECK });
  });

  it('a v1 file with a bad deck is refused the same way (checked in every version)', () => {
    expect(refusal(file(1, undefined, 'a/b'))).toEqual({ ok: false, message: BAD_DECK });
  });
});

describe('restore normalises decks (plan.md:19–20, N5)', () => {
  it('"my words" is stored with no deck; " Spanish " and NFD text are stored normalised', async () => {
    const cards = await restoredCards(file(5, 'my words', ' Spanish ', 'Español'));
    expect(cards.map((c) => [c.key, c.deck])).toEqual([
      ['front:gato', undefined],
      ['front:hola', 'Spanish'],
      ['id:c2', 'Español'],
    ]);
    expect('deck' in cards[0]).toBe(false);
  });

  it('"MY WORDS" is stored with no deck', async () => {
    const [gato] = await restoredCards(file(5, 'MY WORDS'));
    expect('deck' in gato).toBe(false);
    expect(deckOf(gato)).toBe('My words');
  });

  it('the v1 fixture restores with every word in My words', async () => {
    const cards = await restoredCards(file(1));
    expect(cards.map((c) => [c.key, deckOf(c)])).toEqual([
      ['front:gato', 'My words'],
      ['front:hola', 'My words'],
      ['id:c2', 'My words'],
    ]);
    expect(cards.some((c) => 'deck' in c)).toBe(false);
  });
});
