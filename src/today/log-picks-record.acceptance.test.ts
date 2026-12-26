import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { backSide } from '../cards/reverse';
import { localDayKey } from '../schedule/day';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard, WrongPick } from '../storage/db';
import { submitAnswer } from './Round';
import type { Session } from './session';
import { recordAnswer } from './todayActions';

// Acceptance, M13 13.3 plan.md step 1 "recordAnswer saves picked": a 5th parameter
// `picked?: WrongPick` before paused/reverseDecks; the log entry gets `picked` only when given;
// `backSide(key)` in cards/reverse.ts; `submitAnswer` takes `picked?` last and passes it to `save`.
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 3);
const TODAY = localDayKey(NOW);
const GAP2: Schedule = {
  ...{ due: NOW, lastReview: NOW - 2 * DAY, stability: 2, difficulty: 5, reps: 3, lapses: 0 },
};
const WORD: StoredCard = {
  ...{ key: 'id:1', id: '1', front: 'perro', back: 'dog', tags: [], deck: 'Spanish' },
  ...{ archived: false, createdAt: 1, schedule: GAP2, best: 2 },
};
// A word met both ways: its back-to-front card is offered in the listed deck.
const REVIEWED: StoredCard = { ...WORD, reverse: { schedule: { ...GAP2, reps: 1 }, best: 1 } };
const LISTED = ['Spanish'];

const seed = async (key: string) => {
  const db = await getDb();
  await db.put('cards', REVIEWED);
  const day: DayRecord = { day: TODAY, reviews: [key], newCards: [], answered: {} };
  await db.put('days', day);
  return db;
};
/** The day's one log entry, as stored and as a backup file read back through parseBackup. */
const logged = async () => {
  const db = await getDb();
  const stored = await db.getAll('reviewLog');
  const parsed = parseBackup(JSON.stringify(await readBackup(NOW)));
  if (!parsed.ok) throw new Error(`backup refused: ${parsed.message}`);
  return { stored, parsed: parsed.backup };
};

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('recordAnswer saves picked (plan.md step 1)', () => {
  // plan.md step 1 "Tests: an entry with `picked` round-trips through readBackup and `parseBackup`
  // (v7)"; 13.2 note "side = the field of the stored (forward) word(s) the text comes from
  // (forward ...: `back`; back-to-front: `front`, a " / "-joined group)"
  it.each([
    ['a forward miss', 'id:1', { side: 'back', text: 'cat' }],
    ['a back-to-front miss', 'rev:id:1', { side: 'front', text: 'gato / minino' }],
  ] as const)('%s: the entry keeps picked, through a v7 backup', async (_, key, given) => {
    const picked: WrongPick = { ...given };
    await seed(key);
    const result = await recordAnswer(TODAY, key, 'wrong', NOW, picked, [], LISTED);
    expect(result.ok, 'the answer saved').toBe(true);
    const { stored, parsed } = await logged();
    expect(stored).toEqual([
      expect.objectContaining({ cardKey: key, day: TODAY, at: NOW, outcome: 'wrong', picked }),
    ]);
    expect(parsed.version).toBe(8);
    expect(parsed.reviewLog).toEqual([expect.objectContaining({ cardKey: key, picked })]);
  });

  // plan.md step 1 "the log entry gets `picked` only when given (no `picked: undefined` key)";
  // "without it the entry has no `picked` key" (GUARD: no entry has picked on main)
  it('without picked, the entry has no picked key, stored or read back', async () => {
    await seed('id:1');
    const result = await recordAnswer(TODAY, 'id:1', 'right', NOW, undefined, [], LISTED);
    expect(result.ok, 'the answer saved').toBe(true);
    const { stored, parsed } = await logged();
    expect(stored).toHaveLength(1);
    expect(Object.keys(stored[0])).not.toContain('picked');
    expect(Object.keys(parsed.reviewLog[0])).not.toContain('picked');
  });
});

describe('backSide (plan.md step 1)', () => {
  // plan.md step 1 "`backSide(key): CardSide` in `reverse.ts` — the field of its stored word a
  // study card's back is (`rev:` → `front`, else `back`)"
  it.each([
    ['id:1', 'back'],
    ['front:hola', 'back'],
    ['rev:id:1', 'front'],
    ['rev:front:hola', 'front'],
  ])('%s → %s', (key, side) => {
    expect(backSide(key)).toBe(side);
  });
});

describe('submitAnswer passes picked to save (plan.md step 1)', () => {
  const card = (key: string): StoredCard => ({
    ...{ key, front: `word ${key}`, back: `meaning ${key}` },
    ...{ tags: [], archived: false, createdAt: 1 },
  });
  const session = (reask: boolean): Session => ({
    pending: [{ card: card('k0'), reask }],
    missed: 0,
  });
  const PICKED: WrongPick = { side: 'back', text: 'meaning k2' };
  const saveMock = () => vi.fn(async () => ({ ok: true as const, day: {} as DayRecord }));

  // plan.md step 1 "`submitAnswer` takes `picked?` last and passes it to `save`"
  it('a first answer with picked saves it as the 5th argument', async () => {
    const save = saveMock();
    await submitAnswer(session(false), 'wrong', TODAY, NOW, save, 'k0', PICKED);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0].slice(0, 5)).toEqual([TODAY, 'k0', 'wrong', NOW, PICKED]);
  });

  // plan.md step 1: picked only "when given" (GUARD: main never passes a 5th argument)
  it('without picked, save gets none', async () => {
    const save = saveMock();
    await submitAnswer(session(false), 'recognised', TODAY, NOW, save, 'k0');
    expect(save).toHaveBeenCalledTimes(1);
    expect((save.mock.calls[0] as unknown[])[4]).toBeUndefined();
  });

  // plan.md step 2 "a re-ask saves nothing" (submitAnswer: "saving it when it counts (not a
  // re-ask)") (GUARD)
  it('a re-ask with picked saves nothing', async () => {
    const save = saveMock();
    await submitAnswer(session(true), 'wrong', TODAY, NOW, save, 'k0', PICKED);
    expect(save).not.toHaveBeenCalled();
  });
});
