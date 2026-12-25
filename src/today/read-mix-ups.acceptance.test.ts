import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { ReviewEntry, StoredCard, WrongPick } from '../storage/db';
import type { MixUp } from './mixUps';
import { readMixUps } from './todayActions';

// Acceptance, 16.5 "Words you mix up, engine", plan v1 Step 2: readMixUps(dayKey, cards) in
// src/today/todayActions.ts.
// Sources:
// - milestone plan ripple-m13-16-plan.md:168-170 "picked twice or more in 30 days (D8), most
//   frequent first, up to 5 pairs"; :264 D8; design ripple-m13-16-design.md:76 "from recorded
//   wrong picks; saves nothing".
// - plan.md:74-80 "readMixUps(dayKey, cards): Promise<MixUp[]>: its own read-only transaction over
//   `reviewLog`, from the window's start, then `mixUps`"; the start found by readOwnPace's
//   newest-first cursor (stepping 200 entries, by `at`), shared as logFrom. plan.md:57 the window
//   is the entries whose `day` is today or one of the 29 days before.
// - plan.md:106-107 (tests to cover) "Reader: … for a log longer than one read step (entries before
//   and inside the window); empty store → []". Here compared with literal pairs worked by hand.
// The cards store is left empty: readMixUps matches against the `cards` it is given.
// Tokyo (UTC+9, no DST), as read-own-pace.acceptance.test.ts: TODAY 2026-03-10, so the window is
// 2026-02-09 (29 days back: 03-10 − 10 = 02-28, − 19 = 02-09) … 2026-03-10.
const TODAY = '2026-03-10';
const FIRST = '2026-02-09'; // 29 days back, the window's first day
const BEFORE = '2026-02-08'; // 30 days back, the day before the window
const SP = 'Spanish';

/** Epoch ms of HH:MM:SS local (Tokyo, UTC+9) on `day`. */
const jst = (day: string, time = '09:00:00') => Date.parse(`${day}T${time}+09:00`);
const word = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], deck: SP, archived: false, createdAt: 1 },
});
// Keys sort as written: id:gato < id:lobo < id:perro < id:raton < id:zorro.
const GATO = word('id:gato', 'gato', 'cat');
const LOBO = word('id:lobo', 'lobo', 'wolf');
const PERRO = word('id:perro', 'perro', 'dog');
const RATON = word('id:raton', 'rat\u00f3n', 'mouse');
const ZORRO = word('id:zorro', 'zorro', 'fox');
const CARDS = [PERRO, GATO, RATON, LOBO, ZORRO];

/** A wrong answer to `cardKey` on `day` at `time` that picked the back `text`. */
const pick = (cardKey: string, day: string, time: string, text: string): ReviewEntry => {
  const picked: WrongPick = { side: 'back', text };
  return { cardKey, day, at: jst(day, time), outcome: 'wrong', picked };
};
/** `n` answers without a pick on `day`, from 10:00, 10 s apart: a day's round with no wrong pick. */
const filler = (day: string, n: number): ReviewEntry[] =>
  Array.from({ length: n }, (_, i) => ({
    ...{ cardKey: `id:f${day}-${i}`, day, at: jst(day, '10:00:00') + i * 10_000 },
    outcome: 'right' as const,
  }));
const pair = (first: StoredCard, second: StoredCard, count: number): MixUp => ({
  ...{ words: [first, second], picks: count },
});
// 2026-01-20 … 2026-02-07 (19 days, all before the window)
const OLD_DAYS = Array.from({ length: 19 }, (_, i) =>
  i < 12 ? `2026-01-${20 + i}` : `2026-02-0${i - 11}`,
);
// 2026-02-10 … 2026-02-21 (12 days inside the window)
const IN_DAYS = Array.from({ length: 12 }, (_, i) => `2026-02-${10 + i}`);

/** Appends `entries` to the log in the order given, as answers are saved (log keys follow time). */
const seedLog = async (entries: ReviewEntry[]) => {
  const tx = (await getDb()).transaction('reviewLog', 'readwrite');
  for (const entry of entries) void tx.store.add(entry);
  await tx.done;
};
const inTimeOrder = (entries: ReviewEntry[]) =>
  entries.every((entry, i) => i === 0 || entries[i - 1].at < entry.at);

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('readMixUps: the pairs of the 30-day window, read from storage (plan Step 2)', () => {
  // plan.md:106-107. 498 entries, appended in time order:
  // - 2026-01-20 … 02-07: 19 days × 13 answers without a pick (247), then on 02-07 perro picking
  //   "cat" and gato picking "dog": gato+perro, 2 picks, all before the window.
  // - 02-08 (30 days back): ratón picking "cat" at 23:58, and again at 00:00:04 on 02-09 still saved
  //   to 02-08 (a round open across midnight): both outside the window by `day` (plan.md:57).
  // - 02-09 (29 days back, the window's first day): perro picking "wolf" (lobo+perro).
  // - 02-10 … 02-21: 12 days × 20 answers without a pick (240), so the cursor steps more than once
  //   inside the window before it reaches 02-09.
  // - 02-22 zorro picks "cat", 03-01 gato picks "fox", 03-09 zorro picks "cat": gato+zorro, 3.
  // - 03-05 perro picks "cat": gato+perro's only pick inside the window (3 with the old two).
  // - today: ratón picks "cat" at 08:00 (gato+ratón's only pick in the window by day; 2 by time),
  //   perro picks "wolf" at 09:00 (lobo+perro: 2 with 02-09's; 1 if the first day were missed).
  // Expected: gato+zorro 3, then lobo+perro 2. Gato+perro (1 in the window) and gato+ratón (1) hide.
  it('a log before and inside the window, longer than one read step → gato+zorro 3, lobo+perro 2', async () => {
    const acrossMidnight: ReviewEntry = {
      ...pick('id:raton', BEFORE, '23:58:00', 'cat'),
      at: jst(FIRST, '00:00:04'),
    };
    const log = [
      ...OLD_DAYS.flatMap((day) => filler(day, 13)),
      pick('id:perro', '2026-02-07', '20:00:00', 'cat'),
      pick('id:gato', '2026-02-07', '21:00:00', 'dog'),
      pick('id:raton', BEFORE, '23:58:00', 'cat'),
      acrossMidnight,
      pick('id:perro', FIRST, '09:00:00', 'wolf'),
      ...IN_DAYS.flatMap((day) => filler(day, 20)),
      pick('id:zorro', '2026-02-22', '09:00:00', 'cat'),
      pick('id:gato', '2026-03-01', '09:00:00', 'fox'),
      pick('id:perro', '2026-03-05', '09:00:00', 'cat'),
      pick('id:zorro', '2026-03-09', '09:00:00', 'cat'),
      pick('id:raton', TODAY, '08:00:00', 'cat'),
      pick('id:perro', TODAY, '09:00:00', 'wolf'),
    ];
    expect(log).toHaveLength(498);
    expect(inTimeOrder(log), 'the log is appended in answer-time order').toBe(true);
    await seedLog(log);
    expect(await readMixUps(TODAY, CARDS)).toEqual([pair(GATO, ZORRO, 3), pair(LOBO, PERRO, 2)]);
  });

  // plan.md:78-80 readOwnPace's cursor: when the whole log is inside the window and longer than one
  // step (242 entries), the cursor steps past the oldest entry, so every entry is read. The oldest
  // entry is lobo+perro's first pick: missing it would leave 1 pick and no pair.
  it('a log wholly inside the window, longer than one step: its oldest entry counts', async () => {
    const log = [
      pick('id:perro', FIRST, '09:00:00', 'wolf'),
      ...IN_DAYS.flatMap((day) => filler(day, 20)),
      pick('id:perro', TODAY, '09:00:00', 'wolf'),
    ];
    expect(log).toHaveLength(242);
    await seedLog(log);
    expect(await readMixUps(TODAY, CARDS)).toEqual([pair(LOBO, PERRO, 2)]);
  });

  // plan.md:57: a pair picked twice on 02-08, the day before the window, and never since
  it('a log wholly before the window → []', async () => {
    await seedLog([
      ...filler(BEFORE, 5),
      pick('id:perro', BEFORE, '20:00:00', 'wolf'),
      pick('id:lobo', BEFORE, '21:00:00', 'dog'),
    ]);
    expect(await readMixUps(TODAY, CARDS)).toEqual([]);
  });

  // plan.md:107 "empty store → []"
  it('an empty store → []', async () => {
    expect(await readMixUps(TODAY, CARDS)).toEqual([]);
  });
});
