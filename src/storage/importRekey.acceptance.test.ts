import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { localDayKey } from '../schedule/day';
import { loadStats } from '../stats/statsActions';
import { levelRounds } from '../today/rounds';
import { loadToday, recordAnswer } from '../today/todayActions';
import { importCards } from './cards';
import { getDb } from './connection';
import type { StoredCard } from './db';
import { mergeAdd, mergeImport } from './merge';

// Acceptance, plan step 3 (plan.md "### 3. Import re-keys move history") and "## Testing
// strategy" ("Through the readers", "Queue behaviour pinned"). request.md "This PR": "Editing a
// card never cuts it off from its history"; plan.md Decisions: "One rule for every re-key".
const NOW = 1_800_000_000_000;
const TODAY = localDayKey(NOW);
const row = (front: string, back: string, id?: string): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...(id ? { id } : {}),
});
const stored = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front, back: 'b', tags: [], archived: false, createdAt: 1 },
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
  return { day: state.day, cards: state.cards };
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('the import plan', () => {
  // plan.md step 3: "`ImportPlan.delete: string[]` becomes `rekeyed: { from: string; to: string }[]`.
  // mergeImport pushes `{ from: stored.key, to: key }` where it pushed `stored.key`"
  it.each([
    ['adds', stored('front:hola', 'hola'), row('hola', 'b', 'c9'), 'id:c9'],
    ['drops', stored('id:c2', 'adiós', { id: 'c2' }), row('adiós', 'b'), 'front:adiós'],
  ])('lists a card re-keyed when a file %s an id column', (_, card, r, to) => {
    const plan = mergeImport([card], [r], NOW);
    expect(plan.rekeyed).toEqual([{ from: card.key, to }]);
    expect(plan).not.toHaveProperty('delete');
  });

  // plan.md step 3: "mergeAdd and mergeDeck never re-key"
  it('never re-keys a paste', () => {
    expect(mergeAdd([stored('front:hola', 'hola')], [row('hola', 'new')], NOW).rekeyed).toEqual([]);
  });
});

describe('importCards re-keys with the history', () => {
  // plan.md step 3 tests: "a file that gains an id column keeps the card's reviews, new-card slot
  // and log"; plan.md "Facts": "Today an import re-key ... writes only the `cards` store"
  it.each([
    ['gains', 'front:hola', 'id:c9', undefined, 'c9'],
    ['loses', 'id:c9', 'front:hola', 'c9', undefined],
  ])('a file that %s an id column keeps the day and log', async (_, from, to, oldId, newId) => {
    const db = await getDb();
    await db.put('cards', stored(from, 'hola', oldId ? { id: oldId } : {}));
    await db.put('cards', stored('id:keep', 'keep', { id: 'keep' }));
    await db.put('days', {
      ...{ day: '2026-01-01', reviews: [from], newCards: ['id:keep'], typing: [from] },
      answered: { [from]: 'right' },
    });
    for (const cardKey of [from, 'id:keep', from])
      await db.add('reviewLog', { cardKey, day: '2026-01-01', at: 5, outcome: 'right' });
    const keysBefore = await db.getAllKeys('reviewLog');

    await importCards(db, [row('hola', 'b', newId), row('keep', 'b', 'keep')], NOW);

    expect((await db.getAll('cards')).map((c) => c.key).sort()).toEqual(['id:keep', to].sort());
    expect(await db.get('days', '2026-01-01')).toEqual({
      ...{ day: '2026-01-01', reviews: [to], newCards: ['id:keep'], typing: [to] },
      answered: { [to]: 'right' },
    });
    expect(await db.getAllKeys('reviewLog')).toEqual(keysBefore);
    expect((await db.getAll('reviewLog')).map((e) => e.cardKey)).toEqual([to, 'id:keep', to]);
  });
});

describe('the readers after an import re-key', () => {
  // plan.md testing strategy: "loadToday counts X answered and the round doesn't offer it again;
  // `loadStats` still counts X's answers. Same for an import that adds an id column."
  it("keeps today's answer and the log entry with the card", async () => {
    const db = await getDb();
    await importCards(db, [row('hola', 'hello')], NOW);
    ready(await loadToday(NOW, { minutes: 15 }));
    expect(await recordAnswer(TODAY, 'front:hola', 'right', NOW)).toMatchObject({ ok: true });

    await importCards(db, [row('hola', 'hello', 'c9')], NOW + 1);

    const { day, cards } = ready(await loadToday(NOW + 2, { minutes: 15 }));
    expect(day.newCards).toEqual(['id:c9']);
    expect(day.answered).toEqual({ 'id:c9': 'right' });
    expect(levelRounds(day, cards)).toMatchObject([{ done: 1, total: 1, complete: true }]);
    const stats = await loadStats(NOW + 2);
    if (stats.status !== 'ready') throw new Error(stats.message);
    expect(stats.log.map((e) => e.cardKey)).toEqual(['id:c9']);
  });

  // plan.md testing strategy "Queue behaviour pinned": "an unanswered card re-keyed by an import
  // stays in today's queue under its new key; the day isn't completed"; plan.md step 6
  it('keeps an unanswered card in the queue under its new key', async () => {
    const db = await getDb();
    await importCards(db, [row('hola', 'hello')], NOW);
    ready(await loadToday(NOW, { minutes: 15 }));

    await importCards(db, [row('hola', 'hello', 'c9')], NOW + 1);

    const { day, cards } = ready(await loadToday(NOW + 2, { minutes: 15 }));
    expect(day.newCards).toEqual(['id:c9']);
    expect(day.complete).toBeUndefined();
    expect(levelRounds(day, cards)).toMatchObject([{ done: 0, total: 1, complete: false }]);
    expect((await db.get('days', TODAY))?.complete).toBeUndefined();
  });
});
