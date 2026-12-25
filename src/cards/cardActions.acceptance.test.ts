import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { loadToday } from '../today/todayActions';
import { saveWord } from './cardActions';

// Acceptance, plan step 1 (plan.md:19-27 "Save a word") and "## Testing strategy" (End to end).
// request.md:231 "A card form with front, back, example and notes."
const NOW = 1_800_000_000_000;
const ONE_DAY = 24 * 60 * 60 * 1000;
const card = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 5 },
  ...extra,
});
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const ready = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day)
    throw new Error(`not ready: ${JSON.stringify(state)}`);
  return state.day;
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('saveWord saves', () => {
  // plan.md:20 `{ ok: true; card: StoredCard; from?: string }`; plan.md:56 "an add never has `from`"
  it('adds an app-made, active card with no from', async () => {
    const result = await saveWord({ front: ' perro ', back: 'dog', example: '', notes: '' }, NOW);
    expect(result).toMatchObject({
      ok: true,
      card: { front: 'perro', back: 'dog', archived: false },
    });
    expect(result).not.toHaveProperty('from');
    if (!result.ok) throw new Error(result.message);
    expect(result.card.id).toBeTruthy();
    expect(await (await getDb()).get('cards', result.card.key)).toEqual(result.card);
  });

  // plan.md:20 `from?: string` passed through from saveCard (plan.md Facts: "with `from` when the
  // key moved")
  it('returns from when an edit moves the key', async () => {
    await (await getDb()).put('cards', card('front:hola', 'hola'));
    const result = await saveWord({ front: 'hola!', back: 'hi' }, NOW, 'front:hola');
    expect(result).toMatchObject({ ok: true, card: { front: 'hola!' }, from: 'front:hola' });
  });
});

describe('saveWord refusals', () => {
  // plan.md:22-25 the SAVE_REFUSED messages
  it.each([
    ['an empty front', { front: '  ', back: 'dog' }, undefined, 'Type the word.'],
    ['an empty back', { front: 'gato', back: ' ' }, undefined, 'Type its meaning.'],
    [
      'a duplicate of an active card (its front, not the typed one)',
      { front: ' PERRO', back: 'dog' },
      undefined,
      'There\'s already a card for "perro".',
    ],
    [
      'a duplicate of an archived card',
      { front: 'gato', back: 'cat' },
      undefined,
      'There\'s already a card for "gato". It\'s archived: bring it back from the Word list.',
    ],
    [
      'a missing key',
      { front: 'x', back: 'y' },
      'front:nope',
      'This word was changed somewhere else. Go back and open it again.',
    ],
  ])('%s', async (_, fields, key, message) => {
    const db = await getDb();
    await db.put('cards', card('front:perro', 'perro'));
    await db.put('cards', card('front:gato', 'gato', { archived: true }));
    expect(await saveWord(fields, NOW, key)).toEqual({ ok: false, message });
  });

  // plan.md:20 "Never throws"; plan.md:26 a thrown DB error: `Couldn't save the word: <describeError>`
  it('turns a database failure into a message instead of throwing', async () => {
    await getDb();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('disk full');
    });
    const result = await saveWord({ front: 'perro', back: 'dog' }, NOW);
    expect(result).toEqual({ ok: false, message: "Couldn't save the word: disk full" });
  });
});

describe('a saved word and today', () => {
  // plan.md testing strategy: "On an empty Today, the next loadToday has it in `newCards`";
  // plan.md:55 "unless today has no queue yet"
  it('joins today when today has no queue yet', async () => {
    const result = await saveWord({ front: 'perro', back: 'dog' }, NOW);
    if (!result.ok) throw new Error(result.message);
    expect(ready(await loadToday(NOW, { minutes: 15 })).newCards).toEqual([result.card.key]);
  });

  // plan.md:55 "A saved card waits for tomorrow's queue"; testing strategy "With today's queue
  // already built, it isn't in today's queue"
  it("waits for tomorrow once today's queue is built", async () => {
    await (await getDb()).put('cards', card('front:gato', 'gato'));
    ready(await loadToday(NOW, { minutes: 15 }));
    const result = await saveWord({ front: 'perro', back: 'dog' }, NOW + 1);
    if (!result.ok) throw new Error(result.message);
    const today = ready(await loadToday(NOW + 2, { minutes: 15 }));
    expect(today.newCards).toEqual(['front:gato']);
    const tomorrow = ready(await loadToday(NOW + ONE_DAY, { minutes: 15 }));
    expect(tomorrow.day).toBe(localDayKey(NOW + ONE_DAY));
    expect(tomorrow.newCards).toContain(result.card.key);
  });
});
