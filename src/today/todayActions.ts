import type { IDBPObjectStore, StoreNames } from 'idb';
import {
  baseKeyOf,
  isReverseKey,
  openCardsOf,
  reverseOf,
  storedForm,
  studyCardOf,
  withReverses,
} from '../cards/reverse';
import { describeError } from '../import/importActions';
import { showCount } from '../pwa/badge';
import { studiable } from '../decks/deck';
import { addDays, localDayKey, localDayStart, localKeyStart } from '../schedule/day';
import { queueFor, type Goal } from '../schedule/goal';
import { ownPace, PACE_DAYS, type OwnPace } from '../schedule/pace';
import { buildDailyQueue, CATCH_UP_PER_DAY } from '../schedule/queue';
import {
  bestFrom,
  bestLevel,
  stepsOf,
  reviewGames,
  type Level,
  type LevelRise,
} from '../schedule/stage';
import { nextSchedule, type Outcome, type Schedule } from '../schedule/scheduler';
import { readGoal, readSettings } from '../settings/settings';
import { getDb } from '../storage/connection';
import {
  commitWrites,
  dayKeys,
  queueKeys,
  writeTransaction,
  type DayRecord,
  type ReviewEntry,
  type RippleSchema,
  type StoredCard,
  type WrongPick,
} from '../storage/db';
import { mixUps, mixUpsFrom, type MixUp } from './mixUps';
import {
  badgeCount,
  freesPlace,
  goalCap,
  isAhead,
  LEARN_MORE_SIZE,
  keepGoingPick,
  withKnownReplaced,
  withNewCap,
} from './rounds';
import { currentStreak, dayComplete, idleGapDays } from './streak';

export type TodayState =
  | {
      status: 'ready';
      day: DayRecord | undefined;
      cards: StoredCard[];
      streak: number;
      /** Every day record up to today, oldest first; absent in states built without history. */
      days?: DayRecord[];
      /** The paused decks the load left out of the day (openCards); absent = none. */
      paused?: string[];
      /** The decks whose met words the day also asks back to front (openCards); absent = none. */
      reverseDecks?: string[];
      /** The user's own pace for today (readOwnPace); absent in states built without it = guesses. */
      pace?: OwnPace;
    }
  | { status: 'error'; message: string };

/** A word's best level raised by a saved answer, for Round done's "levelled up" list. */
export interface Rise extends LevelRise {
  /** The word as stored (after any Edit word). */
  word: string;
}

/**
 * What undoAnswer needs to take back one saved answer: where it was saved, what the card and day
 * held before it, and the saved schedule's lastReview and reps, so a later answer to the card is
 * spotted (with the clock set back, a later answer can keep the same lastReview; reps still grow).
 */
export interface UndoToken {
  dayKey: string;
  key: string;
  logKey: number;
  before: { schedule?: Schedule; best?: Level; complete?: true };
  lastReview: number;
  reps: number;
}

export type AnswerResult =
  { ok: true; day: DayRecord; rise?: Rise; undo?: UndoToken } | { ok: false; message: string };

/** `day` ticked if its open cards are done; a tick already stored stays. */
const ticked = (day: DayRecord, open: StoredCard[]): DayRecord =>
  !day.complete && dayComplete(day, open) ? { ...day, complete: true } : day;

/** The log is stepped back this many entries at a time to find where a window of days starts. */
const LOG_READ_STEP = 200;
// An answer's `at` can fall before its day starts here when it was given in a time zone up to 26 h
// ahead (UTC+14 vs UTC-12), so the start is looked for this many days early; readers filter by day.
const LOG_SLACK_DAYS = 2;

/**
 * The log's entries from where the window starting on day `first` begins (some just before it may
 * come too: readers filter by day). Log keys follow answer time (one append per answer; a restore
 * re-adds in file order), so a newest-first cursor stepping LOG_READ_STEP entries finds that start
 * without reading the whole log, then one getAll reads from it. It steps by `at`, not `day`: an
 * answer is saved to the day its round began, which can be before midnight.
 */
async function logFrom(
  log: IDBPObjectStore<RippleSchema, ArrayLike<StoreNames<RippleSchema>>, 'reviewLog', 'readonly'>,
  first: string,
): Promise<ReviewEntry[]> {
  const from = localKeyStart(addDays(first, -LOG_SLACK_DAYS));
  let cursor = await log.openCursor(null, 'prev');
  while (cursor && cursor.value.at >= from) cursor = await cursor.advance(LOG_READ_STEP);
  const start = cursor?.primaryKey;
  return log.getAll(start === undefined ? undefined : IDBKeyRange.lowerBound(start));
}

/**
 * The user's own pace for `dayKey` (ownPace), in its own read-only transaction: the window's day
 * records and the log from the window's start (logFrom). Throws IndexedDB's error.
 */
export async function readOwnPace(dayKey: string): Promise<OwnPace> {
  const tx = (await getDb()).transaction(['days', 'reviewLog']);
  // A failed read rejects the awaited request; the transaction's own rejection then has no reader.
  tx.done.catch(() => undefined);
  const first = addDays(dayKey, -PACE_DAYS);
  // The log's store is taken before the days read: a failed read aborts the transaction, and taking
  // a store after that throws before Promise.all can catch the read's rejection (streak.test.ts).
  const log = tx.objectStore('reviewLog');
  const [days, entries] = await Promise.all([
    tx.objectStore('days').getAll(IDBKeyRange.bound(first, addDays(dayKey, -1))),
    logFrom(log, first),
  ]);
  return ownPace(entries, days, dayKey);
}

/**
 * The words confused with each other up to `dayKey` (mixUps), matched against `cards` (Today's open
 * cards), in its own read-only transaction over the log from the window's start (logFrom). Throws
 * IndexedDB's error.
 */
export async function readMixUps(dayKey: string, cards: StoredCard[]): Promise<MixUp[]> {
  const tx = (await getDb()).transaction('reviewLog');
  tx.done.catch(() => undefined);
  const entries = await logFrom(tx.objectStore('reviewLog'), mixUpsFrom(dayKey));
  return mixUps(entries, cards, dayKey);
}

/**
 * Today's record, every stored card, every day record up to today and the streak. The first open of a day with an active card
 * stores its queue, and later imports don't change it; with none there's no record yet, so a first
 * import still gets today's new cards. A record from before stages gets its `games`, and one
 * from before journey steps its `stepsAtStart`.
 * Building the record also back-fills idle days since the last one, and a day seen complete is
 * stored as such. A new queue's new words fill what its reviews leave of `goal` at the user's own
 * pace (readOwnPace, returned as the state's `pace`). A raised goal reaches today through
 * addNewToday, never here, so an import later in the day doesn't change today's words. `paused` decks stay out of the open
 * day (its queue, idle gap days and tick); past days and the streak read every card. The words of
 * `reverseDecks` also come back to front, in the open day and the streak alike. Never throws:
 * failures become the error state.
 */
export async function loadToday(
  now: number,
  goal = readGoal(),
  paused = readSettings().pausedDecks,
  reverseDecks = readSettings().reverseDecks,
): Promise<TodayState> {
  try {
    const dayKey = localDayKey(now);
    // Read before the write transaction opens: awaiting another transaction would let it commit.
    const pace = await readOwnPace(dayKey);
    // One transaction, awaiting only IndexedDB, so two quick opens can't both build the queue.
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [cards, stored] = await Promise.all([tx.objectStore('cards').getAll(), days.get(dayKey)]);
    const writes: DayRecord[] = [];
    // The open day reads only unpaused decks; past days and the streak read every card.
    const open = openCardsOf(cards, paused, reverseDecks);
    let day = stored;
    // Any active card, paused or not: an all-paused day gets an empty, complete record.
    if (!stored && cards.some((card) => !card.archived)) {
      writes.push(...(await idleGapDays(days, dayKey, open)));
      const queue = queueFor(open, now, goal, pace);
      day = { day: dayKey, ...queue, answered: {}, stepsAtStart: stepsOf(cards) };
    }
    // Built before stages: frozen from today's schedules once (cards answered today may move row).
    // A record with a typing list keeps it: dayGames reads it, so it is never rewritten.
    if (day && day.games === undefined && day.typing === undefined) {
      day = { ...day, games: reviewGames(day.reviews, cards) };
    }
    // Built before journey steps: counted from the first open after the update, once.
    if (day && day.stepsAtStart === undefined) day = { ...day, stepsAtStart: stepsOf(cards) };
    if (day) day = ticked(day, open);
    if (day && day !== stored) writes.push(day);
    // The puts are issued first and the records read before the commit is awaited: the
    // transaction closes once nothing is pending, and the read must see the new records.
    const [, history] = await Promise.all([
      commitWrites(
        tx,
        writes.map((record) => () => days.put(record)),
      ),
      // Async, so a read on a transaction a failed put already aborted rejects (and Promise.all
      // handles the put's rejection too) instead of throwing while this array is built.
      (async () => days.getAll(IDBKeyRange.upperBound(dayKey)))(),
    ]);
    return {
      status: 'ready',
      day,
      cards,
      streak: currentStreak(history, withReverses(cards, reverseDecks), dayKey),
      days: history,
      paused,
      reverseDecks,
      pace,
    };
  } catch (error) {
    return { status: 'error', message: describeError("load today's cards", error) };
  }
}

/** Which cards a save takes on a day, and what its refusal says of any other, before the day. */
interface SaveRoute {
  admits: (day: DayRecord, card: StoredCard) => boolean;
  refusal: string;
}

/** A save's arguments after its route, as saveAnswer takes them. */
type SaveArgs = [
  dayKey: string,
  key: string,
  outcome: Outcome,
  now: number,
  picked?: WrongPick,
  paused?: string[],
  reverseDecks?: string[],
];

/**
 * The cards left on `dayKey`, as its Today line counts them (cardsLeft over levelRounds): 0 with no
 * record for that day. One read-only transaction; it rejects if storage refuses.
 */
export async function readTodayCount(dayKey: string): Promise<number> {
  const { pausedDecks, reverseDecks } = readSettings();
  const tx = (await getDb()).transaction(['cards', 'days']);
  const [cards, day] = await Promise.all([
    tx.objectStore('cards').getAll(),
    tx.objectStore('days').get(dayKey),
  ]);
  return badgeCount(day, openCardsOf(cards, pausedDecks, reverseDecks));
}

/** With Count on the app icon on, shows `dayKey`'s cards left on the icon. Never throws: a refused
 * read leaves the icon as it was. */
export async function refreshBadge(dayKey: string): Promise<void> {
  if (!readSettings().appBadge) return;
  try {
    const count = await readTodayCount(dayKey);
    // Turned off during the read (a quick on-off): its clear must stay the last call.
    if (readSettings().appBadge) showCount(count);
  } catch {
    // Storage refused (private mode, a closing database): the icon keeps its last number.
  }
}

/**
 * Saves an answer to a card in `dayKey`'s lists (its queue or an extra round), as saveAnswer
 * describes: schedule, best level, log entry and `answered`, with the rise and an undo token.
 * Refuses a card outside them (Review ahead saves through recordAheadAnswer). Never throws.
 */
export const recordAnswer = (...args: SaveArgs) =>
  saveAnswer(
    {
      admits: (day, card) => dayKeys(day).includes(card.key),
      refusal: "isn't in the queue or an extra round for",
    },
    ...args,
  );

/**
 * Review ahead: saves an answer to a card due ahead of `dayKey` (isAhead) as recordAnswer saves
 * one (saveAnswer). The card stays outside the day's lists, so the answer never decides whether
 * the day is done; it may store a tick the day had already earned. Refuses a card that isn't
 * ahead. Never throws.
 */
export const recordAheadAnswer = (...args: SaveArgs) =>
  saveAnswer({ admits: isAhead, refusal: "isn't one Review ahead can take on" }, ...args);

/**
 * Saves a card's first answer of the day (schedule, best level, log entry, `answered`), all or
 * nothing, if `route` admits the card; refuses one it doesn't, and a day with no record. A later
 * answer (a second tab, a double tap), or a card re-keyed since (its key no longer stored) or a
 * reverse card no longer offered (studyCardOf), writes nothing. Returns the rise in best level
 * when this save raised it (never for a reverse card: levels are the word's). An answer that
 * finishes the day's open cards (not in a `paused` deck, reverses of `reverseDecks` included)
 * stores its tick then and there (an ahead answer stores a tick the day had already earned).
 * `picked`, the wrong option a game offered, goes into the log entry. A known word (Test it first)
 * on today's record gives its place to the next new word (withKnownReplaced) in the same write,
 * before the tick is worked out; on an earlier day it is only graded. Never throws: failures
 * become `{ ok: false }`.
 */
async function saveAnswer(
  route: SaveRoute,
  ...[
    dayKey,
    key,
    outcome,
    now,
    picked,
    paused = readSettings().pausedDecks,
    reverseDecks = readSettings().reverseDecks,
  ]: SaveArgs
): Promise<AnswerResult> {
  try {
    const tx = writeTransaction(await getDb(), ['cards', 'days', 'reviewLog']);
    // A day key's card, read before this answer's put (a reverse card from its stored word).
    const studyCard = async (k: string) =>
      studyCardOf(await tx.objectStore('cards').get(baseKeyOf(k)), k, reverseDecks);
    const [day, base] = await Promise.all([
      tx.objectStore('days').get(dayKey),
      tx.objectStore('cards').get(baseKeyOf(key)),
    ]);
    const card = studyCardOf(base, key, reverseDecks);
    if (!day) throw new Error(`there's no record for ${dayKey} to save card "${key}" to`);
    // A card re-keyed since the round began writes nothing: its day record has moved with it. An
    // answered card writes nothing before the route is asked: an ahead card's due has moved on.
    if (!base || !card || key in day.answered) return { ok: true, day };
    if (!route.admits(day, card)) {
      throw new Error(`card "${key}" ${route.refusal} ${dayKey}`);
    }
    const withAnswer: DayRecord = { ...day, answered: { ...day.answered, [key]: outcome } };
    // Read in this transaction (never getAllCards, which opens its own), so the replacement is
    // written with the answer. A screen left open past midnight saves to yesterday: no new word.
    const answered =
      freesPlace(outcome) && dayKey === localDayKey(now)
        ? withKnownReplaced(
            withAnswer,
            key,
            openCardsOf(await tx.objectStore('cards').getAll(), paused, reverseDecks),
          )
        : withAnswer;
    // Stored as soon as it's seen: past days are later judged with every card, paused or not.
    const queued = await Promise.all(queueKeys(answered).map(studyCard));
    const open = studiable(
      queued.filter((c): c is StoredCard => c !== undefined),
      paused,
    );
    const next = ticked(answered, open);
    const schedule = nextSchedule(card.schedule, outcome, now);
    const best = bestFrom(card, outcome, schedule);
    let logKey = 0;
    await commitWrites(tx, [
      () => tx.objectStore('cards').put(storedForm(base, { ...card, schedule, best })),
      () =>
        tx
          .objectStore('reviewLog')
          .add({
            cardKey: key,
            day: dayKey,
            at: now,
            outcome,
            due: schedule.due,
            ...(picked && { picked }),
          })
          .then((added) => (logKey = added)),
      () => tx.objectStore('days').put(next),
    ]);
    void refreshBadge(dayKey);
    const from = bestLevel(card);
    const before = {
      ...(card.schedule && { schedule: card.schedule }),
      ...(card.best !== undefined && { best: card.best }),
      ...(day.complete && { complete: day.complete }),
    };
    return {
      ok: true,
      day: next,
      ...(best > from && !isReverseKey(key) && { rise: { word: card.front, from, to: best } }),
      undo: { dayKey, key, logKey, before, lastReview: schedule.lastReview, reps: schedule.reps },
    };
  } catch (error) {
    return { ok: false, message: describeError('save the answer', error) };
  }
}

/**
 * Takes back the answer `token` names, all or nothing: the card's schedule and best level as they
 * were (its other fields, e.g. an Edit word, stay), its log entry, the day's answer for it and the
 * day's tick as it was. Refuses, writing nothing, once the card, its day answer or log entry has
 * gone or the card has been answered since (another tab, an earlier undo). A known word's
 * replacement stays in its list (Test it first offers no Undo). Never throws.
 */
export async function undoAnswer(token: UndoToken): Promise<AnswerResult> {
  try {
    const tx = writeTransaction(await getDb(), ['cards', 'days', 'reviewLog']);
    const [base, day, entry] = await Promise.all([
      tx.objectStore('cards').get(baseKeyOf(token.key)),
      tx.objectStore('days').get(token.dayKey),
      tx.objectStore('reviewLog').get(token.logKey),
    ]);
    // A reverse answer is undone on the word's reverse progress, whatever the setting is now.
    const card = base && isReverseKey(token.key) ? reverseOf(base) : base;
    const saved = card?.schedule;
    if (!base || !card || saved?.lastReview !== token.lastReview || saved.reps !== token.reps) {
      throw new Error(`"${token.key}" has changed since that answer`);
    }
    if (!day || !(token.key in day.answered) || entry?.cardKey !== token.key) {
      throw new Error(`that answer to "${token.key}" is no longer stored`);
    }
    const restored: StoredCard = { ...card };
    delete restored.schedule;
    delete restored.best;
    if (token.before.schedule) restored.schedule = token.before.schedule;
    if (token.before.best !== undefined) restored.best = token.before.best;
    const next: DayRecord = { ...day, answered: { ...day.answered } };
    delete next.answered[token.key];
    delete next.complete;
    if (token.before.complete) next.complete = true;
    await commitWrites(tx, [
      () => tx.objectStore('cards').put(storedForm(base, restored)),
      () => tx.objectStore('reviewLog').delete(token.logKey),
      () => tx.objectStore('days').put(next),
    ]);
    void refreshBadge(token.dayKey);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('undo the answer', error) };
  }
}

/**
 * Keep going: adds an extra round of up to LEARN_MORE_SIZE new words (nextExtraKeys) to today's record, or
 * leaves it as it is while an extra round is still open (a double tap or a second tab can't stack
 * a second one) or when no new word is left. Refuses a day that isn't today (a tab left open past
 * midnight) and a day with no record. Never throws.
 */
export async function addExtraRound(
  dayKey: string,
  now: number,
  paused = readSettings().pausedDecks,
  reverseDecks = readSettings().reverseDecks,
): Promise<AnswerResult> {
  try {
    if (dayKey !== localDayKey(now)) throw new Error(`${dayKey} is no longer today`);
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [day, cards] = await Promise.all([days.get(dayKey), tx.objectStore('cards').getAll()]);
    if (!day) throw new Error(`there's no record for ${dayKey}`);
    const keys = keepGoingPick(day, openCardsOf(cards, paused, reverseDecks), LEARN_MORE_SIZE);
    if (keys.length === 0) {
      await commitWrites(tx, []);
      return { ok: true, day };
    }
    const next = { ...day, extraRounds: [...(day.extraRounds ?? []), keys] };
    await commitWrites(tx, [() => days.put(next)]);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('add more new words', error) };
  }
}

/**
 * The goal raised to `goal`: today's record gets the extra new words it leaves room for
 * (withNewCap). With no record yet, nothing: the day's first open builds its queue under the new
 * goal. Never throws.
 */
export async function addNewToday(
  goal: Goal,
  now: number,
  paused = readSettings().pausedDecks,
  reverseDecks = readSettings().reverseDecks,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const pace = await readOwnPace(localDayKey(now));
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [day, cards] = await Promise.all([
      days.get(localDayKey(now)),
      tx.objectStore('cards').getAll(),
    ]);
    const next =
      day && withNewCap(day, openCardsOf(cards, paused, reverseDecks), goalCap(day, goal, pace));
    await commitWrites(tx, next && next !== day ? [() => days.put(next)] : []);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: describeError('add new words to today', error) };
  }
}

/**
 * Today's record after the paused decks changed from `before` to `after` (the Decks screen saves
 * the setting, then calls this). A deck it reopens brings its reviews due today, its overdue ones
 * within what's left of the day's catch-up (CATCH_UP_PER_DAY less the record's reviews, which
 * answers can't hide), and the new words `goal` leaves room for after the reviews, theirs included;
 * then the tick is worked out afresh. A pause
 * adds nothing: it can finish the day, never take back a tick. No record yet: nothing to change.
 * Never throws.
 */
export async function pauseChanged(
  now: number,
  before: string[],
  after: string[],
  goal = readGoal(),
  reverseDecks = readSettings().reverseDecks,
): Promise<{ ok: true; day: DayRecord | undefined } | { ok: false; message: string }> {
  try {
    const pace = await readOwnPace(localDayKey(now));
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [day, cards] = await Promise.all([
      days.get(localDayKey(now)),
      tx.objectStore('cards').getAll(),
    ]);
    const next = day && withPauseChange(day, cards, now, [before, after], goal, pace, reverseDecks);
    await commitWrites(tx, next && next !== day ? [() => days.put(next)] : []);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('change the paused decks', error) };
  }
}

/** pauseChanged's record, worked out without storage. */
function withPauseChange(
  day: DayRecord,
  cards: StoredCard[],
  now: number,
  [before, after]: [string[], string[]],
  goal: Goal,
  pace: OwnPace,
  reverseDecks: string[],
): DayRecord {
  const open = openCardsOf(cards, after, reverseDecks);
  // By key: reverse cards are built afresh on each call.
  const wasOpen = new Set(openCardsOf(cards, before, reverseDecks).map((card) => card.key));
  const reopened = open.filter((card) => !wasOpen.has(card.key));
  if (reopened.length === 0) return ticked(day, open);
  const taken = new Set(dayKeys(day));
  const dayStart = localDayStart(now);
  const dueAt = new Map(reopened.map((card) => [card.key, card.schedule?.due ?? 0]));
  const fresh = buildDailyQueue(reopened, now, 0).reviews.filter((key) => !taken.has(key));
  // Due today always joins, as in a fresh queue; overdue only within the day's catch-up room.
  const room = Math.max(0, CATCH_UP_PER_DAY - day.reviews.length);
  const dueToday = fresh.filter((key) => (dueAt.get(key) ?? 0) >= dayStart);
  const overdue = fresh.filter((key) => (dueAt.get(key) ?? 0) < dayStart).slice(0, room);
  const added = fresh.filter((key) => dueToday.includes(key) || overdue.includes(key));
  // New words only: withNewCap's own rules keep a tick the user earned.
  if (added.length === 0) return ticked(withNewCap(day, open, goalCap(day, goal, pace)), open);
  const reviewed: DayRecord = {
    ...day,
    reviews: [...day.reviews, ...added],
    ...(day.typing === undefined && { games: { ...day.games, ...reviewGames(added, open) } }),
  };
  // New reviews reopen the day: without the tick, withNewCap puts new words in the day too.
  delete reviewed.complete;
  return ticked(withNewCap(reviewed, open, goalCap(reviewed, goal, pace)), open);
}
