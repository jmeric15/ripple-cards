import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deckOf } from '../decks/deck';
import { getDb } from '../storage/connection';
import { readBackup, restoreBackup } from './backupActions';
import fixture from './fixtures/v5-backup.json';
import { parseBackup } from './format';

// Acceptance, plan step 4, plan.md:21–22: "src/backup/fixtures/v5-backup.json pinned (a card with
// `deck: "Spanish"`, one without), and its test: parses, restores, deckOf gives Spanish / My
// words." request.md:31 "Each card gets one deck name; existing cards go into "My words"".
const NOW = Date.UTC(2026, 11, 24, 3);

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('the pinned v5 fixture (plan step 4)', () => {
  it('is version 5 with one card in Spanish and one without a deck', () => {
    expect(fixture.version).toBe(5);
    expect(fixture.cards.map((c) => ('deck' in c ? c.deck : undefined))).toEqual([
      'Spanish',
      undefined,
    ]);
  });

  it('parses to itself, restores, and reads back unchanged', async () => {
    const result = parseBackup(JSON.stringify(fixture));
    expect(result).toEqual({ ok: true, backup: fixture });
    if (!result.ok) return;
    await restoreBackup(result.backup);
    // M11 9.1b, M13 13.2, M18 18.2a: read back as a v8 backup; the records are unchanged.
    expect(await readBackup(NOW)).toEqual({
      ...fixture,
      version: 8,
      exportedAt: NOW,
      pictures: [],
    }); // M18 18.2
  });

  it('after a restore, deckOf gives Spanish and My words', async () => {
    const result = parseBackup(JSON.stringify(fixture));
    if (!result.ok) throw new Error(result.message);
    await restoreBackup(result.backup);
    const { cards } = await readBackup(NOW);
    expect(cards.map((c) => [c.key, deckOf(c)])).toEqual([
      ['front:hola', 'Spanish'],
      ['id:c2', 'My words'],
    ]);
  });
});
