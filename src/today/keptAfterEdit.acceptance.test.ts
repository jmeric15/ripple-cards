import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { submitAnswer } from './Round';
import {
  keepReasks,
  pendingReasks,
  startSession,
  withEditedCard,
  type KeptReasks,
} from './session';
import { keptAfterEdit } from './TodayScreen';

// Acceptance, plan step 4 ("### 4. TodayScreen keeps re-asks under the new key") and "## Testing
// strategy" (Storage item 3; "The kept rule"). request.md:237 "Editing a card never cuts it off
// from its history".
const TODAY = '2026-12-22';

describe('keptAfterEdit (plan step 4, testing strategy "The kept rule")', () => {
  const KEPT: KeptReasks = { day: TODAY, keys: ['front:a', 'front:b'] };

  // "a key in the round is left alone": the round's own re-asks come back through pendingReasks
  it('leaves a kept key that is one of the running round keys alone', () => {
    expect(keptAfterEdit(KEPT, ['front:a', 'front:c'], 'front:a', 'id:app-1')).toEqual(KEPT);
  });

  // "a key outside it (practice) is re-keyed": practice has no running round, so no round keys
  it('re-keys a kept key outside the round, as in practice', () => {
    const next = keptAfterEdit(KEPT, [], 'front:a', 'id:app-1');
    expect(next.day).toBe(TODAY);
    expect([...next.keys].sort()).toEqual(['front:b', 'id:app-1']);
  });

  // plan step 4 "any kept key outside the round"
  it('re-keys a kept key from another round of the day', () => {
    const next = keptAfterEdit(KEPT, ['front:c', 'front:d'], 'front:b', 'id:app-2');
    expect([...next.keys].sort()).toEqual(['front:a', 'id:app-2']);
  });

  it('leaves the kept re-asks as they are when the edited card is not kept', () => {
    expect(keptAfterEdit(KEPT, [], 'front:z', 'id:app-3')).toEqual(KEPT);
  });
});

describe('leaving the round after an edit keeps no answered re-ask (plan step 4)', () => {
  const NOW = 1_800_000_000_000;
  const HOLA: StoredCard = {
    ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false },
    createdAt: 5,
  };
  const ROUND_KEYS = [HOLA.key]; // the running round's cards, as TodayScreen's exitRound reads them
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  const seed = async (answered: DayRecord['answered']) => {
    const db = await getDb();
    await db.put('cards', HOLA);
    await db.put('days', { day: TODAY, reviews: [HOLA.key], newCards: [], answered });
  };
  const editFront = async () => {
    const saved = await saveWord({ front: 'ola', back: 'hello' }, NOW, HOLA.key);
    if (!saved.ok || !saved.from) throw new Error('expected a re-keyed save');
    return { card: saved.card, from: saved.from };
  };

  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
  });

  // Testing strategy, Storage 3: "Then `keepReasks` and `pendingReasks` on exit leave no answered
  // re-ask kept". plan step 4: "Re-keying those too would keep an answered re-ask".
  it('a kept re-ask answered after its card was edited is not kept on exit', async () => {
    await seed({ [HOLA.key]: 'wrong' }); // missed earlier today, its re-ask kept on leaving
    const kept: KeptReasks = { day: TODAY, keys: [HOLA.key] };
    const session = startSession([HOLA], { [HOLA.key]: 'wrong' }, kept.keys);
    expect(pendingReasks(session)).toEqual([HOLA.key]);

    const { card, from } = await editFront();
    const keptNow = keptAfterEdit(kept, ROUND_KEYS, from, card.key);
    const result = await submitAnswer(withEditedCard(session, from, card), 'right', TODAY, NOW);
    expect(result.error).toBeUndefined();

    const reasks = pendingReasks(result.session);
    expect(reasks).toEqual([]);
    expect(keepReasks(keptNow, TODAY, ROUND_KEYS, reasks).keys).toEqual([]);
    // The re-ask is not a second rating: the day keeps the first answer, under the new key.
    expect((await (await getDb()).get('days', TODAY))?.answered).toEqual({ [card.key]: 'wrong' });
  });

  // plan "Decision": "A later re-ask of the same card (after a miss) uses the edited card"; the
  // re-ask pending on Stop is kept under the new key and asked when the round is continued.
  it('a miss left pending on exit is kept under the new key and asked again as the edited card', async () => {
    await seed({});
    const kept: KeptReasks = { day: TODAY, keys: [] };
    const session = startSession([HOLA], {}, []);

    const { card, from } = await editFront();
    const keptNow = keptAfterEdit(kept, ROUND_KEYS, from, card.key);
    const result = await submitAnswer(withEditedCard(session, from, card), 'wrong', TODAY, NOW);
    const onExit = keepReasks(keptNow, TODAY, ROUND_KEYS, pendingReasks(result.session));
    expect(onExit.keys).toEqual([card.key]);

    const db = await getDb();
    const answered = (await db.get('days', TODAY))?.answered ?? {};
    const live = await db.getAll('cards');
    // The answer gave the stored card a schedule since `card` was saved, so compare the edit itself.
    const pending = startSession(live, answered, onExit.keys).pending;
    expect(
      pending.map((item) => [item.card.key, item.card.front, item.card.back, item.reask]),
    ).toEqual([[card.key, 'ola', 'hello', true]]);
  });
});
