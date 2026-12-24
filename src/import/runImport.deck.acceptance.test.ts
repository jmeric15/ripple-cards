import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { importCards } from '../storage/cards';
import { getAllCards, openRippleDb, type RippleDb, type StoredCard } from '../storage/db';
import { runImport } from './runImport';

// Acceptance, plan step 4 (importCards/runImport take a deck). m10 plan N6 "in 8.1b the import
// passes the suggestion only when it names an existing deck, else My words"; plan step 4
// "Behaviour for a one-deck user is then exactly as before"; R3-4 (a moved card's history moves).
const NOW = 1_800_000_000_000;
const DAY = '2026-01-01';
const row = (front: string, back: string, id?: string): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...(id ? { id } : {}),
});
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const byFront = async () =>
  Object.fromEntries((await getAllCards(db)).map((c) => [c.front, { key: c.key, deck: c.deck }]));

let db: RippleDb;
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  db = await openRippleDb();
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

describe('importCards into a deck (plan step 4)', () => {
  // plan step 2 + 4: other-deck match untouched and counted; ImportSummary gains inOtherDecks
  it('leaves a card in another deck unchanged and reports it', async () => {
    const hola = stored('front:hola', 'hola', { back: 'hi' });
    await db.put('cards', hola);
    const summary = await importCards(db, [row('hola', 'hello')], NOW, 'Spanish');
    expect(summary).toMatchObject({ added: 0, updated: 0, missing: [], inOtherDecks: 1 });
    expect(await db.get('cards', 'front:hola')).toEqual(hola);
  });

  // plan Tests: "move: true updates, moves deck, re-keys a front-only match with its day records
  // and review log (R3-4)"
  it('moves a front-only match with its day records and review log', async () => {
    await db.put('cards', stored('front:hola', 'hola', { back: 'hi' }));
    await db.put('days', {
      ...{ day: DAY, reviews: ['front:hola'], newCards: [], typing: ['front:hola'] },
      answered: { 'front:hola': 'right' },
    });
    await db.add('reviewLog', { cardKey: 'front:hola', day: DAY, at: 5, outcome: 'right' });

    await importCards(db, [row('hola', 'hello', 'c9')], NOW, 'Spanish', { move: true });

    expect(await getAllCards(db)).toEqual([
      stored('id:c9', 'hola', { id: 'c9', back: 'hello', deck: 'Spanish' }),
    ]);
    expect(await db.get('days', DAY)).toEqual({
      ...{ day: DAY, reviews: ['id:c9'], newCards: [], typing: ['id:c9'] },
      answered: { 'id:c9': 'right' },
    });
    expect((await db.getAll('reviewLog')).map((e) => e.cardKey)).toEqual(['id:c9']);
  });
});

describe('runImport picks the deck (plan step 4)', () => {
  // plan Tests: "runImport for a one-deck user imports into My words exactly as before (missing =
  // all unclaimed)"; N6: no file-name deck yet
  it('imports into My words for a one-deck user, as before', async () => {
    const gato = stored('front:gato', 'gato');
    await db.put('cards', stored('front:perro', 'perro', { back: 'dog' }));
    await db.put('cards', gato);
    const csv = 'perro,dog\nhola,hello\n';
    const result = await runImport(db, new File([csv], 'spanish.csv'), NOW);
    expect(result.summary).toEqual({
      ...{ added: 1, updated: 0, unchanged: 1, missing: [gato], inOtherDecks: 0 },
    });
    expect((await byFront()).hola).toEqual({ key: 'front:hola', deck: undefined });
  });

  // N6: "passes the suggestion only when it names an existing deck" (e.g. from a restored backup)
  it('imports into the suggested deck when it already exists', async () => {
    await db.put('cards', stored('front:hola', 'hola', { deck: 'Spanish' }));
    await db.put('cards', stored('front:adiós', 'adiós', { deck: 'Spanish' }));
    await db.put('cards', stored('front:perro', 'perro'));
    const csv = 'hola,b\nadiós,b\nnuevo,new\n';
    const { summary } = await runImport(db, new File([csv], 'words.csv'), NOW);
    expect(summary).toMatchObject({ added: 1, unchanged: 2, missing: [], inOtherDecks: 0 });
    expect((await byFront()).nuevo).toEqual({ key: 'front:nuevo', deck: 'Spanish' });
  });
});
