import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup, restoreBackup } from '../backup/backupActions';
import fixture from '../backup/fixtures/v1-backup.json';
import { parseBackup, type Backup } from '../backup/format';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type StoredCard } from '../storage/db';
import { addExtraRound, loadToday, recordAnswer } from './todayActions';

// Acceptance, plan.md step 1 (data + actions) with D1, D2, D4, D8, D9, D10, C1, C4, C5.
// request.md:7 "Keep going" after Day complete, never unticking the day: learn new cards;
// request.md:31–34 a round of new words beyond the daily cap, scheduled like any new words, and
// the day stays complete (ring, streak, Day complete unchanged).
// Tokyo (UTC+9, no DST): NOW is 23:58 on 2026-03-10 local, NEXT_DAY 00:02 on 2026-03-11.
const NOW = Date.UTC(2026, 2, 10, 14, 58);
const NEXT_DAY = NOW + 4 * 60_000;
const TODAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const card = (key: string, createdAt = 1, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...extra,
});
const scheduled = (key: string) =>
  card(key, 1, {
    schedule: { due: NOW + 9e8, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
  });
// Today's queue (review r, new q) all answered: the day is complete.
const DONE: DayRecord = {
  ...{ day: TODAY, reviews: ['r'], newCards: ['q'] },
  answered: { r: 'right', q: 'right' },
};
const withExtra = (extraRounds: string[][], answered: string[] = []): DayRecord => ({
  ...DONE,
  extraRounds,
  answered: { ...DONE.answered, ...Object.fromEntries(answered.map((k) => [k, 'right'])) },
});

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all(
    (['cards', 'days', 'reviewLog'] as const).map((store) => db.getAll(store)),
  );
  db.close();
  return { cards: cards as StoredCard[], days: days as DayRecord[], log };
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const readyDay = (state: Awaited<ReturnType<typeof loadToday>>) => {
  if (state.status !== 'ready' || !state.day) throw new Error(`not ready: ${state.status}`);
  return { day: state.day, streak: state.streak };
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('addExtraRound', () => {
  // D2: q is queued and e already in an extra round (both answered without a schedule, so only
  // that rule skips them), x archived, s answered on an earlier day. Import order is createdAt,
  // then key: zeta (3), alpha (4), beta (4), gamma (5), then w00–w12 (6).
  const W = Array.from({ length: 13 }, (_, i) => `w${String(i).padStart(2, '0')}`);
  const DECK = [
    ...[scheduled('r'), card('q'), card('e'), card('x', 1, { archived: true }), scheduled('s')],
    ...[card('gamma', 5), card('beta', 4), card('zeta', 3), card('alpha', 4)],
    ...W.map((key) => card(key, 6)),
  ];
  // M16 16.2 plan Step 1 / milestone plan :160 "new-word block 10 → 5": the next 5, not 10
  it('appends the next 5 new cards in import order as one list', async () => {
    const record = withExtra([['e']], ['e']);
    await seed(DECK, [record]);
    const day = {
      ...record,
      extraRounds: [['e'], ['zeta', 'alpha', 'beta', 'gamma', 'w00']],
    };
    expect(await addExtraRound(TODAY, NOW)).toEqual({ ok: true, day });
    expect((await stored()).days).toEqual([day]);
  });

  // C5 "0 left (... action unchanged)"
  it('leaves the day unchanged when no new card is left', async () => {
    await seed([scheduled('r'), card('q')], [DONE]);
    expect(await addExtraRound(TODAY, NOW)).toEqual({ ok: true, day: DONE });
    expect((await stored()).days).toEqual([DONE]);
  });

  // C4 idempotency split: unchanged while an extra round is open; appends once it is finished
  it('adds nothing while an extra round is unfinished, and a second list once it is done', async () => {
    const open = withExtra([['n1', 'n2']], ['n1']);
    await seed([scheduled('r'), card('q'), card('n1'), card('n2'), card('n3')], [open]);
    expect(await addExtraRound(TODAY, NOW)).toEqual({ ok: true, day: open });
    expect((await recordAnswer(TODAY, 'n2', 'right', NOW)).ok).toBe(true);
    const result = await addExtraRound(TODAY, NOW);
    expect(result.ok && result.day.extraRounds).toEqual([['n1', 'n2'], ['n3']]);
  });

  // plan step 1 "no day record → error"; D4 "throws inside → { ok: false, message }"
  it('refuses a day with no record', async () => {
    await seed([card('n1')]);
    expect(await addExtraRound(TODAY, NOW)).toEqual({ ok: false, message: expect.any(String) });
    expect((await stored()).days).toEqual([]);
  });

  // Gate 1 answer 6: a day that isn't now's local day (a tab left open past midnight) is refused
  // with the day unchanged
  it('refuses when now is the next day', async () => {
    await seed([scheduled('r'), card('q'), card('n1')], [DONE]);
    expect(await addExtraRound(TODAY, NEXT_DAY)).toEqual({
      ok: false,
      message: expect.any(String),
    });
    expect((await stored()).days).toEqual([DONE]);
  });
});

describe('recordAnswer with extra rounds (D8)', () => {
  it('saves an extra key like any answer and still refuses a key in no list', async () => {
    await seed([scheduled('r'), card('q'), card('n1'), card('n9')], [withExtra([['n1']])]);
    const saved = await recordAnswer(TODAY, 'n1', 'right', NOW);
    expect(saved.ok && saved.day.answered).toEqual({ r: 'right', q: 'right', n1: 'right' });
    const after = await stored();
    const due = after.cards.find((c) => c.key === 'n1')?.schedule?.due;
    expect(due).toBeGreaterThan(NOW);
    expect(after.log).toEqual([{ cardKey: 'n1', day: TODAY, at: NOW, outcome: 'right', due }]);

    expect(await recordAnswer(TODAY, 'n9', 'right', NOW)).toEqual({
      ok: false,
      message: expect.stringContaining('n9'),
    });
    expect(await stored()).toEqual(after);
  });
});

describe('the day after Keep going (request.md:7, 33–34; D10, C5)', () => {
  it('keeps the day complete and the streak unchanged after extra answers', async () => {
    const yesterday = { day: '2026-03-09', reviews: [], newCards: [], answered: {} };
    await seed([scheduled('r'), card('q'), card('n1'), card('n2')], [yesterday, DONE]);
    expect(readyDay(await loadToday(NOW)).streak).toBe(2);
    expect((await addExtraRound(TODAY, NOW)).ok).toBe(true);
    expect((await recordAnswer(TODAY, 'n1', 'wrong', NOW)).ok).toBe(true);
    const { day, streak } = readyDay(await loadToday(NOW));
    expect([day.complete, day.extraRounds, streak]).toEqual([true, [['n1', 'n2']], 2]);
  });

  // An answered extra word comes back as a review; an unanswered one is new, within the cap. 15.5a:
  // a light day's goal leaves room for 10, so q and r1–r9 fill day one's places and the next day's
  // 10 are r1–r9 (still unanswered) and n2; n3 waits.
  it("next day's queue reviews an answered extra word and takes an unanswered one as new", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => card(`r${i + 1}`));
    await seed([card('q'), ...nine, card('n1', 2), card('n2', 2), card('n3', 2)]);
    const firstDay = readyDay(await loadToday(NOW, { minutes: 15 })).day.newCards;
    expect(firstDay).toEqual(['q', ...nine.map((c) => c.key)]);
    await recordAnswer(TODAY, 'q', 'right', NOW);
    const added = await addExtraRound(TODAY, NOW);
    expect(added.ok && added.day.extraRounds).toEqual([['n1', 'n2', 'n3']]);
    await recordAnswer(TODAY, 'n1', 'wrong', NOW);
    const { day } = readyDay(await loadToday(NEXT_DAY, { minutes: 15 }));
    expect(day.reviews).toContain('n1');
    expect(day.newCards).toEqual([...nine.map((c) => c.key), 'n2']);
  });
});

describe('backup of extraRounds (D9)', () => {
  const V1 = fixture as unknown as Backup;
  const withRounds = (extraRounds: unknown) => ({
    ...V1,
    days: [{ ...V1.days[0], extraRounds }, V1.days[1]],
  });

  it.each([
    ['one list', [['id:c2']]],
    ['two lists, one empty', [['id:c2', 'front:hola'], []]],
    ['no lists', []],
  ])('parses a day with %s', (_, extraRounds) => {
    const backup = withRounds(extraRounds);
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  it.each([
    ['text', 'x'],
    ['a list of text', ['id:c2']],
    ['a list holding a number', [['a', 1]]],
    ['null', null],
  ])('refuses extraRounds as %s, naming the field', (_, extraRounds) => {
    const text = JSON.stringify(withRounds(extraRounds));
    expect(parseBackup(text)).toEqual({
      ok: false,
      message: expect.stringMatching(/^days\[0\]\.extraRounds/),
    });
  });

  // Guard (passes on base: stores keep unknown fields): a restore then a save keeps the lists.
  it('keeps extraRounds through a restore and a new backup', async () => {
    await restoreBackup(withRounds([['id:c2']]) as Backup);
    const { days } = await readBackup(NOW);
    expect(days[0]).toEqual({ ...V1.days[0], extraRounds: [['id:c2']] });
  });
});
