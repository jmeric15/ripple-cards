import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deckNames } from '../decks/deck';
import { STARTER_DECKS } from '../decks/starterDecks';
import { importCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards, type StoredCard } from '../storage/db';
import { addStarterDeck, importFileInto, moveIntoDeck, readFile } from './importActions';
import { importInto, readCardFile } from './runImport';

// Acceptance, plan step 1 (engine and actions). request.md Gate 0 Q2 "New deck, or pick one": "The
// import screen offers a new deck named after the file (you can rename it), or any existing deck.
// Re-importing the same file picks its deck again."
const NOW = 1_800_000_000_000;
const [spanish] = STARTER_DECKS;
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const file = (text: string, name = 'cards.csv') => new File([text], name);
const put = async (...cards: StoredCard[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
};
const stored = async (front: string) =>
  (await getAllCards(await getDb())).find((c) => c.front === front);
// The plan says readFile "→ ImportState" and importFileInto takes `asked` (so may return
// { state, persistence? } like importFile): read the state either way.
type Out = { status: string } | { state: { status: string } };
const stateOf = (out: Out) => ('state' in out ? out.state : out) as Record<string, unknown>;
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

describe('deckNames (plan step 1)', () => {
  // plan step 1 "distinct deckOf by deckKey (archived cards count), My words first when any card
  // is in it, then by deckKey"
  it('lists each deck once, My words first, then by name ignoring case', () => {
    const names = deckNames([
      card('a', { deck: 'Spanish' }),
      card('b', { deck: 'french', archived: true }),
      card('c'),
      card('d', { deck: 'SPANISH' }),
      card('e', { deck: 'Basque' }),
    ]);
    expect(names).toHaveLength(4);
    expect(names.slice(0, 3)).toEqual(['My words', 'Basque', 'french']);
    expect(names[3].toLowerCase()).toBe('spanish');
  });

  it('leaves out My words when no card is in it', () => {
    expect(deckNames([card('a', { deck: 'Spanish' })])).toEqual(['Spanish']);
    expect(deckNames([])).toEqual([]);
  });
});

describe('readCardFile (plan step 1)', () => {
  // Gate 0 Q2 "a new deck named after the file"; reading doesn't import
  it("suggests the file's name for a new file, lists the decks and stores nothing", async () => {
    await put(card('perro'));
    const read = await readCardFile(
      await getDb(),
      file('hola,hello\nadiós,goodbye\n', 'spanish-a1.csv'),
    );
    expect(read).toMatchObject({ suggested: 'spanish-a1', decks: ['My words'], fallback: false });
    expect(read.cards.map((c) => c.front)).toEqual(['hola', 'adiós']);
    expect(await getAllCards(await getDb())).toHaveLength(1);
  });

  // Gate 0 Q2 "Re-importing the same file picks its deck again"
  it('suggests the deck most of a re-imported file is already in', async () => {
    await put(card('hola', { deck: 'Spanish' }), card('adiós', { deck: 'Spanish' }), card('x'));
    const read = await readCardFile(await getDb(), file('hola,b\nadiós,b\nnuevo,new\n'));
    expect(read).toMatchObject({ suggested: 'Spanish', decks: ['My words', 'Spanish'] });
  });
});

describe('importInto (plan step 1)', () => {
  // Gate 0 Q2 "you can rename it": a typed new deck; plan "Notes for 8.1c": tiles add up
  it('imports into a typed new deck, counting a word in another deck', async () => {
    await put(card('perro', { back: 'dog' }));
    const db = await getDb();
    const read = await readCardFile(db, file('hola,hello\nperro,dog\n', 'spanish-a1.csv'));
    const result = await importInto(db, read, 'French', NOW, { move: false });
    expect(result).toMatchObject({ skipped: [], duplicates: [], fallback: false });
    expect(result.summary).toEqual({
      ...{ added: 1, updated: 0, unchanged: 0, missing: [], inOtherDecks: 1 },
    });
    expect((await stored('hola'))?.deck).toBe('French');
    expect((await stored('perro'))?.deck).toBeUndefined();
  });

  // plan step 2 "a name matching an existing deck ignoring case and spacing goes into that deck"
  it('imports into an existing deck named with other case and spacing', async () => {
    const gato = card('gato', { deck: 'Spanish' });
    await put(card('hola', { deck: 'Spanish' }), card('adiós', { deck: 'Spanish' }), gato);
    const db = await getDb();
    const read = await readCardFile(db, file('hola,b\nadiós,b\nnuevo,new\n'));
    const { summary } = await importInto(db, read, '  spanish ', NOW, { move: false });
    expect(summary).toEqual({
      ...{ added: 1, updated: 0, unchanged: 2, missing: [gato], inOtherDecks: 0 },
    });
    expect((await stored('nuevo'))?.deck).toBe('Spanish');
  });
});

describe('import actions (plan step 1)', () => {
  it("reads a file into the deck step with the file's suggestion", async () => {
    const state = stateOf(await readFile(file('hola,hello\n', 'spanish-a1.csv')));
    expect(state).toMatchObject({ status: 'deck', read: { suggested: 'spanish-a1' } });
  });

  // plan step 1 "or `done` with summary null when the file has no usable rows, as now"
  it('goes straight to the report when the file has no usable rows', async () => {
    const state = stateOf(await readFile(file('hola\n')));
    expect(state).toMatchObject({ status: 'done', source: 'file', result: { summary: null } });
  });

  // plan step 1 "`done` with `deck` (the stored spelling) and `read` kept for Move"
  it('reports the deck by its stored spelling and keeps the read file', async () => {
    await put(card('hola', { deck: 'Spanish' }));
    const read = stateOf(await readFile(file('hola,b\nqué,what\n'))).read;
    const state = stateOf(await importFileInto(read as never, ' spanish ', NOW, true));
    expect(state).toMatchObject({ status: 'done', source: 'file', deck: 'Spanish', read });
    expect((await stored('qué'))?.deck).toBe('Spanish');
  });

  // plan "Notes for 8.1c": "an archived card in another deck is counted and Move brings it back
  // into the deck"; plan step 1 moveIntoDeck → the move run's `updated` count
  it('counts an archived word in another deck, and Move brings it into the deck', async () => {
    await put(card('hola', { deck: 'Spanish' }), card('perro', { back: 'dog', archived: true }));
    const read = stateOf(await readFile(file('hola,b\nperro,dog\n'))).read as never;
    const state = stateOf(await importFileInto(read, 'Spanish', NOW, true));
    expect(state).toMatchObject({ result: { summary: { inOtherDecks: 1, added: 0 } } });
    expect(await moveIntoDeck(read, 'Spanish', NOW + 1)).toBe(1);
    expect(await stored('perro')).toMatchObject({ archived: false, deck: 'Spanish', back: 'dog' });
  });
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
