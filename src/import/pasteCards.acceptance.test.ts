import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { parsePaste } from '../cards/parseCards';
import { addCards, importCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards } from '../storage/db';
import { pasteCards } from './importActions';
import { DEFAULT_DECK } from '../decks/deck';

// Acceptance, plan step 4 (plan.md:56-63, 107-110). request.md:194-195 "Paste a list … A paste
// adds cards and never offers to archive the rest"; request.md:198-199 "Editing a card never cuts
// it off from its history, and old backups still restore".
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const row = (front: string, back: string) => ({ front, back, tags: [], line: 1 });
const fakeStorage = (grant: boolean) => {
  const fake = { persisted: vi.fn(async () => false), persist: vi.fn(async () => grant) };
  return {
    storage: fake as unknown as StorageManager,
    asked: () => fake.persist.mock.calls.length,
  };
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

describe('addCards', () => {
  // plan.md:57 returns the ImportSummary with missing always []
  it('adds pasted cards and never reports the others as missing', async () => {
    const db = await getDb();
    await importCards(db, [row('gato', 'cat')], NOW);
    const summary = await addCards(db, parsePaste('perro – dog').cards, NOW + DAY);
    expect(summary).toEqual({ added: 1, updated: 0, unchanged: 0, missing: [] });
    const perro = (await getAllCards(db)).find((c) => c.front === 'perro');
    expect(perro?.id).toMatch(/^app-/);
    expect(perro?.key).toBe(`id:${perro?.id}`);
  });

  // plan.md:108-109 the round trip through a later file import
  it('keeps a pasted card and its history through later file imports', async () => {
    const db = await getDb();
    await addCards(db, parsePaste('perro – dog').cards, NOW);
    const [{ key }] = await getAllCards(db);
    await db.add('reviewLog', { cardKey: key, day: '2027-01-15', at: NOW, outcome: 'right' });

    const without = await importCards(db, [row('gato', 'cat')], NOW + DAY);
    expect(without.missing).toEqual([]);

    await importCards(db, [row('perro', 'dog')], NOW + 2 * DAY);
    const perros = (await getAllCards(db)).filter((c) => c.front === 'perro');
    expect(perros.map((c) => c.key)).toEqual([key]);
    expect((await db.getAll('reviewLog')).map((e) => e.cardKey)).toEqual([key]);
  });

  // plan.md:110 a paste-made card survives building a backup and parseBackup
  it('keeps a pasted card through a backup', async () => {
    await addCards(await getDb(), parsePaste('perro – dog').cards, NOW);
    const backup = await readBackup(NOW + DAY);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed).toEqual({ ok: true, backup: JSON.parse(JSON.stringify(backup)) });
    expect(parsed.ok && parsed.backup.cards[0].id).toMatch(/^app-/);
  });
});

describe('pasteCards', () => {
  // plan.md:59, 61 the done state with the summary
  it('adds the pasted words and returns the done state', async () => {
    const { state } = await pasteCards(
      'perro – dog\ngato — cat',
      NOW,
      DEFAULT_DECK,
      true,
      fakeStorage(true).storage,
    );
    expect(state).toMatchObject({
      status: 'done',
      result: { summary: { added: 2, updated: 0, unchanged: 0, missing: [] }, duplicates: [] },
    });
  });

  // plan.md:59, 105 nothing usable → summary null, skipped rows still listed
  it('returns a null summary and the skipped rows for a paste with no cards', async () => {
    const { state } = await pasteCards(
      'perro\ngato',
      NOW,
      DEFAULT_DECK,
      true,
      fakeStorage(true).storage,
    );
    expect(state).toMatchObject({
      status: 'done',
      result: { summary: null, skipped: [{ line: 1, reason: 'no separator' }, { line: 2 }] },
    });
  });

  // plan.md:60 the same persistence request as importFile, after the first paste that stores cards
  it.each([
    ['first paste, granted', 'perro – dog', false, true, 'persisted', true],
    ['first paste, denied', 'perro – dog', false, false, 'denied', true],
    ['already asked', 'perro – dog', true, true, undefined, false],
    ['no cards', 'perro', false, true, undefined, false],
  ])('persistence: %s', async (_, text, askedBefore, grant, expected, asks) => {
    const fake = fakeStorage(grant);
    const { persistence } = await pasteCards(text, NOW, DEFAULT_DECK, askedBefore, fake.storage);
    expect(persistence).toBe(expected);
    expect(fake.asked() > 0).toBe(asks);
  });

  // plan.md:62 never throws; "Couldn't add the cards: …"
  it('returns the error state when the database cannot be opened', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('open failed');
    });
    const { state } = await pasteCards(
      'perro – dog',
      NOW,
      DEFAULT_DECK,
      true,
      fakeStorage(true).storage,
    );
    expect(state).toEqual({
      status: 'error',
      message: expect.stringMatching(/^Couldn't add the cards: /),
    });
  });
});
