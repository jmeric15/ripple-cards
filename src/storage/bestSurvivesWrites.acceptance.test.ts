import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { localDayKey } from '../schedule/day';
import { addExtraRound, addNewToday, loadToday, recordAnswer } from '../today/todayActions';
import { addCards, addDeckCards, importCards, saveCard, setArchived } from './cards';
import { getDb } from './connection';
import { openRippleDb, type DayRecord, type StoredCard } from './db';
import { rekeyDay } from './rekey';

// Acceptance, plan.md step 4 ("Survives every write path", no code): "seed best 4 / stepsAtStart 7,
// run import merge, paste, starter deck, import re-key, saveCard edit (same key and re-key),
// setArchived both ways, addExtraRound, addNewToday, rekeyDay; assert unchanged or moved with the
// key". request.md:74 "a re-key keeps the card, so its best moves with it". plan.md "Where cards
// and days are written" lists the spreads these rely on. Most pass at base (the spreads keep
// unknown fields): they guard against a later rewrite that builds records field by field.
const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const TODAY = localDayKey(NOW);
type Stored = StoredCard & { best?: number };
type Day = DayRecord & { stepsAtStart?: number };
const HOLA: Stored = {
  ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: ['greetings'], archived: false },
  ...{ createdAt: 1, best: 4 },
  schedule: {
    due: NOW + 5 * DAY,
    lastReview: NOW - DAY,
    stability: 3,
    difficulty: 5,
    reps: 2,
    lapses: 0,
  },
};
const NEW2: StoredCard = {
  ...{ key: 'front:new2', front: 'new2', back: 'two', tags: [], archived: false, createdAt: 2 },
};
const RECORD: Day = {
  ...{ day: TODAY, reviews: ['front:hola'], newCards: [], answered: {} },
  ...{ typing: [], stepsAtStart: 7 },
};
const row = (front: string, back: string, extra: Partial<ParsedCard> = {}): ParsedCard => ({
  ...{ front, back, tags: [], line: 1 },
  ...extra,
});

const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days] = await Promise.all([db.getAll('cards'), db.getAll('days')]);
  db.close();
  return { cards: cards as Stored[], days: days as Day[] };
};
const cardAt = async (key: string) => (await stored()).cards.find((c) => c.key === key);
const today = async () => (await stored()).days.find((d) => d.day === TODAY);

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
  const db = await getDb();
  await db.put('cards', HOLA);
  await db.put('cards', NEW2);
  await db.put('days', RECORD);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('best survives every card write (plan step 4)', () => {
  it('import merge that updates the card keeps best 4', async () => {
    await importCards(await getDb(), [row('hola', 'hi'), row('new2', 'two')], NOW);
    expect(await cardAt('front:hola')).toMatchObject({ back: 'hi', best: 4 });
  });

  it('paste that updates the card keeps best 4', async () => {
    await addCards(await getDb(), [row('hola', 'hi')], NOW);
    expect(await cardAt('front:hola')).toMatchObject({ back: 'hi', best: 4 });
  });

  it('a starter deck that tags the card keeps best 4', async () => {
    await addDeckCards(await getDb(), [row('hola', 'hello', { tags: ['deck'] })], NOW, 'My words');
    expect(await cardAt('front:hola')).toMatchObject({ tags: ['greetings', 'deck'], best: 4 });
  });

  // an id column added: front:hola moves to id:c9, its best and its day record with it
  it('import re-key moves best 4 to the new key, and the day keeps stepsAtStart 7', async () => {
    await importCards(await getDb(), [row('hola', 'hello', { id: 'c9' }), row('new2', 'two')], NOW);
    expect(await cardAt('front:hola')).toBeUndefined();
    expect(await cardAt('id:c9')).toMatchObject({ best: 4 });
    expect(await today()).toMatchObject({ reviews: ['id:c9'], stepsAtStart: 7 });
  });

  it('saveCard edit on the same key keeps best 4', async () => {
    const result = await saveCard(await getDb(), { front: 'hola', back: 'hi' }, NOW, 'front:hola');
    expect(result).toMatchObject({ status: 'saved', card: { best: 4 } });
    expect(await cardAt('front:hola')).toMatchObject({ back: 'hi', best: 4 });
  });

  it('saveCard re-key moves best 4 with the card, and the day keeps stepsAtStart 7', async () => {
    const db = await getDb();
    const result = await saveCard(
      db,
      { front: 'hola!', back: 'hello' },
      NOW,
      'front:hola',
      () => 'app-1',
    );
    expect(result).toMatchObject({ status: 'saved', from: 'front:hola' });
    expect(await cardAt('id:app-1')).toMatchObject({ front: 'hola!', best: 4 });
    expect(await today()).toMatchObject({ reviews: ['id:app-1'], stepsAtStart: 7 });
  });

  it('setArchived both ways keeps best 4', async () => {
    const db = await getDb();
    await setArchived(db, ['front:hola'], true);
    expect(await cardAt('front:hola')).toMatchObject({ archived: true, best: 4 });
    await setArchived(db, ['front:hola'], false);
    expect(await cardAt('front:hola')).toMatchObject({ archived: false, best: 4 });
  });
});

describe('stepsAtStart survives every day write (plan step 4)', () => {
  it('addExtraRound keeps stepsAtStart 7', async () => {
    const result = await addExtraRound(TODAY, NOW);
    expect(result).toMatchObject({ ok: true, day: { extraRounds: [['front:new2']] } });
    expect(await today()).toMatchObject({ extraRounds: [['front:new2']], stepsAtStart: 7 });
  });

  it('addNewToday keeps stepsAtStart 7', async () => {
    expect(await addNewToday({ minutes: 20 }, NOW)).toEqual({ ok: true });
    expect(await today()).toMatchObject({ newCards: ['front:new2'], stepsAtStart: 7 });
  });

  it('recordAnswer keeps stepsAtStart 7 on the day it writes', async () => {
    expect(await recordAnswer(TODAY, 'front:hola', 'right', NOW)).toMatchObject({
      ok: true,
      day: { stepsAtStart: 7 },
    });
    expect(await today()).toMatchObject({ answered: { 'front:hola': 'right' }, stepsAtStart: 7 });
  });

  // loadToday's other fills (typing back-fill, complete) spread the record
  it("loadToday's typing back-fill and complete flag keep stepsAtStart 7", async () => {
    const db = await getDb();
    const noTyping: Day = { ...RECORD, answered: { 'front:hola': 'right' } };
    delete noTyping.typing;
    await db.put('days', noTyping);
    const state = await loadToday(NOW);
    expect(state).toMatchObject({ status: 'ready', day: { complete: true, stepsAtStart: 7 } });
    expect(await today()).toMatchObject({ games: {}, complete: true, stepsAtStart: 7 }); // M9 7.2
  });

  it('rekeyDay keeps stepsAtStart 7', () => {
    const next = rekeyDay(RECORD, new Map([['front:hola', 'id:x']]));
    expect(next).toEqual({ ...RECORD, reviews: ['id:x'] });
  });
});
