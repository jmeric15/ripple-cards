import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { trackWeekLog, weekMastered, type StatsState, type WeekLog } from './statsActions';

// LT3: trackWeekMastered split into trackWeekLog (one read, handed over) and weekMastered (any
// cards' count from it), so a deck chip counts its own words; same cases, same numbers.
// Acceptance, plan Step 1 (Decisions 2-3): trackWeekMastered(cards, todayKey, onRead, load) starts
// load(Date.now()); a ready result calls onRead with Stats' "learnt" this week (weekRecap's rule);
// an error result does nothing; the returned stop makes a late result do nothing. Milestone entry
// 14.4a: "+21 this week" (active words, not `rev:`; mastered = Master level; newly mastered this
// week by weekRecap's rule, which needs each word's last answer before Monday, so the whole log is
// read; "a test holds a pre-Monday entry"). request.md:23 "progress bar ... number of words mastered".
// Today is Thursday 12 March 2026; this week began Monday 9 March (as weekRecap.test.ts).
const TODAY = '2026-03-12';
const NOW = Date.UTC(2026, 2, 12, 12);
const DAY = 86_400_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** An answer on `day` that left the word due in `gapDays` (21 or more: Master). */
const answer = (cardKey: string, day: string, gapDays: number): ReviewEntry => ({
  ...{ cardKey, day, at: noon(day), outcome: 'right' },
  due: noon(day) + gapDays * DAY,
});
const word = (key: string, archived = false): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
});
const CARDS = [word('a'), word('b'), word('c'), word('d', true)];
// a: Master since Tuesday 3 March (the pre-Monday entry), answered again this week and still
// Master: not new this week. b: Master on Tuesday 10 March: new this week. c: answered this week,
// not yet Master. d (archived) and rev:b (a reverse card) reached Master this week: left out.
const LOG = [
  answer('a', '2026-03-03', 30),
  answer('a', '2026-03-11', 40),
  answer('b', '2026-03-05', 8),
  answer('b', '2026-03-10', 25),
  answer('c', '2026-03-11', 5),
  answer('d', '2026-03-10', 30),
  answer('rev:b', '2026-03-10', 30),
];
const ready = (log: ReviewEntry[], todayKey = TODAY): StatsState => ({
  ...{ status: 'ready', todayKey, days: [], log },
});
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('trackWeekLog and weekMastered (plan Step 1, Decisions 2-3; LT3)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const read = async (state: StatsState) => {
    const onRead = vi.fn<(week: WeekLog) => void>();
    trackWeekLog(onRead, async () => state);
    await settle();
    return onRead;
  };

  it('starts one load at Date.now()', () => {
    const load = vi.fn<(now: number) => Promise<StatsState>>(async () => ready(LOG));
    trackWeekLog(() => {}, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(NOW);
  });

  // Milestone entry 14.4a "a test holds a pre-Monday entry": read from this week alone, a's
  // Wednesday answer would look newly mastered (2); its 3 March answer shows it already was (1).
  it('a ready log: onRead gets it once, and the words newly Master this week are 1 (b)', async () => {
    const onRead = await read(ready(LOG));
    expect(onRead.mock.calls).toEqual([[{ days: [], log: LOG }]]);
    expect(weekMastered(onRead.mock.calls[0][0], CARDS, TODAY)).toBe(1);
  });

  // Decision 3: 0 replaces an earlier number (the card hides "+0").
  it('a ready log with none newly Master this week: 0', async () => {
    const onRead = await read(ready([answer('a', '2026-03-03', 30)]));
    expect(weekMastered(onRead.mock.calls[0][0], CARDS, TODAY)).toBe(0);
  });

  // LT3 (U3): the count follows the cards given, so a chosen deck counts only its words.
  it('counts only the cards given: without b, 0', async () => {
    const onRead = await read(ready(LOG));
    expect(weekMastered(onRead.mock.calls[0][0], [word('a'), word('c')], TODAY)).toBe(0);
  });

  // Decision 3 (`todayKey`, from Today's loaded day): the week is that day's, so after midnight on
  // Sunday the count waits for Today's reload, as the streak pill does. From Monday 16 March, b is old.
  it("the week is the todayKey passed (Today's day), not the load's", async () => {
    const onRead = await read(ready(LOG, '2026-03-16'));
    expect(weekMastered(onRead.mock.calls[0][0], CARDS, TODAY)).toBe(1);
  });

  // Decision 3 "on an error result does nothing" (W9: loadStats never throws)
  it('an error result: onRead is not called', async () => {
    const failed: StatsState = { status: 'error', message: 'Could not load your stats.' };
    expect(await read(failed)).not.toHaveBeenCalled();
  });

  // Decision 3 "the returned stop function makes a late result do nothing"
  it('stopped before the load resolves: onRead is not called', async () => {
    let resolve: (state: StatsState) => void = () => {};
    const pending = new Promise<StatsState>((r) => (resolve = r));
    const onRead = vi.fn();
    const stop = trackWeekLog(onRead, () => pending);
    stop();
    resolve(ready(LOG));
    await settle();
    expect(onRead).not.toHaveBeenCalled();
  });
});
