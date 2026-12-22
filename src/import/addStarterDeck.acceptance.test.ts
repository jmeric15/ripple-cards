import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_DECKS } from '../decks/starterDecks';
import { setArchived, importCards } from '../storage/cards';
import { getDb } from '../storage/connection';
import { getAllCards } from '../storage/db';
import { todayRounds } from '../today/rounds';
import { loadToday } from '../today/todayActions';
import { addStarterDeck } from './importActions';

// Acceptance, plan step 3 (plan.md "### 3. Add a deck") and "## Testing strategy". request.md:192
// "a stranger can start using Ripple without a card file"; request.md:228 "added the same way as
// a paste".
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const [spanish] = STARTER_DECKS;
const storage = () =>
  ({ persisted: vi.fn(async () => false), persist: vi.fn(async () => true) }) as const;
const add = (now = NOW, asked = true, s = storage()) =>
  addStarterDeck(spanish, now, asked, s as unknown as StorageManager);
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

describe('addStarterDeck', () => {
  // plan.md testing strategy: "it adds 40 app-made cards tagged with the deck name"; plan.md step 3
  // ImportSource gains 'deck'
  it("adds the deck's cards as app-made cards tagged with its name", async () => {
    const { state } = await add();
    expect(state).toMatchObject({
      status: 'done',
      source: 'deck',
      result: { summary: { added: 40, updated: 0, unchanged: 0, missing: [] } },
    });
    const cards = await getAllCards(await getDb());
    expect(cards.map((c) => [c.front, c.back]).sort()).toEqual(
      spanish.cards.map(([f, b]) => [f, b]).sort(),
    );
    for (const card of cards) {
      expect(card).toMatchObject({ id: expect.stringMatching(/^app-/), tags: ['Spanish basics'] });
    }
  });

  // plan.md testing strategy: "adding it twice gives 0 added and 40 unchanged"
  it('adds nothing the second time', async () => {
    await add();
    const { state } = await add(NOW + DAY);
    expect(state).toMatchObject({
      result: { summary: { added: 0, updated: 0, unchanged: 40, missing: [] } },
    });
  });

  // plan.md testing strategy: "a card from a file with the same front gets the tag and keeps its
  // key", "keeps its back and stays archived if archived"
  it.each([false, true])(
    "tags the user's own card (archived: %s), keeping the rest",
    async (arc) => {
      const db = await getDb();
      const [front] = spanish.cards[0];
      await importCards(db, [{ front, back: 'my own words', tags: [], line: 1 }], NOW);
      const [mine] = await getAllCards(db);
      if (arc) await setArchived(db, [mine.key], true);
      const { state } = await add(NOW + DAY);
      expect(state).toMatchObject({ result: { summary: { added: 39, updated: 1, unchanged: 0 } } });
      const after = (await getAllCards(db)).find((c) => c.key === mine.key);
      expect(after).toMatchObject({ front, back: 'my own words', archived: arc });
      expect(after?.tags).toEqual(['Spanish basics']);
    },
  );

  // plan.md step 3: "returns { state, persistence? }, like pasteCards, through withPersistence"
  it.each([
    [false, 'persisted', 1],
    [true, undefined, 0],
  ])('asks to keep storage unless asked before (asked: %s)', async (asked, expected, asks) => {
    const s = storage();
    expect((await add(NOW, asked, s)).persistence).toBe(expected);
    expect(s.persist).toHaveBeenCalledTimes(asks);
  });

  // plan.md step 3: 'Its failure text is "Couldn't add the deck: …"'
  it('returns the error state when the database cannot be opened', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('open failed');
    });
    const { state } = await add();
    expect(state).toEqual({
      status: 'error',
      message: expect.stringMatching(/^Couldn't add the deck: /),
    });
  });
});

// plan.md testing strategy: "an empty DB, then addStarterDeck(spanish), then loadToday gives 10
// newCards"; plan.md goal "tap one starter deck and have a round ready" (M6: 10 cards make one
// round, the floor being about 10 a round)
it('gives an empty day its new cards in one round', async () => {
  await add();
  const today = await loadToday(NOW, 10);
  if (today.status !== 'ready' || !today.day) throw new Error(`no day: ${JSON.stringify(today)}`);
  expect(today.day.newCards).toHaveLength(10);
  expect(todayRounds(today.day, today.cards)).toHaveLength(1);
});
