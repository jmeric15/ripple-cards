import { cardKey } from '../cards/cardKey';
import { DECK_NAME_MAX, isDeckName } from '../decks/deck';
import { localDayKey } from '../schedule/day';
import { isOutcome, OUTCOMES } from '../schedule/scheduler';
import { REVIEW_GAMES } from '../schedule/stage';
import { CARD_SIDES, type DayRecord, type ReviewEntry, type StoredCard } from '../storage/db';

// The backup file's shape is frozen once a real backup exists: change it only by a new version
// that readers of every older one still accept (src/backup/fixtures/v1-backup.json pins v1).
// v2 (milestone 3): answers may be 'recognised', and log entries may carry `due`.
// v3 (milestone 6): cards may carry `best` (1–5), and days `stepsAtStart`.
// v4 (milestone 9): days may carry `games` (card key → a review game). A day built before
// milestone 9 keeps its `typing` list, so a v4 file may hold either.
// v5 (milestone 10): cards may carry `deck`; a card without one is in the default deck.
// v6 (milestone 11): cards may carry `reverse` ({schedule?, best?}): the word's back-to-front
// progress, as foldReverse writes it.
// v7 (milestone 13): answers may be 'alreadyKnown' (knew it already), and log entries may carry
// `picked` ({side, text}: the wrong option picked).
export const BACKUP_FORMAT = 'ripple-backup';
export const BACKUP_VERSION = 7;

/** Everything Ripple stores, each record exactly as stored; the log in the order it was added. */
export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number; // BACKUP_VERSION when written; a parsed file may be any version up to it
  exportedAt: number; // epoch ms
  cards: StoredCard[];
  days: DayRecord[];
  reviewLog: ReviewEntry[];
}

/** The backup's file name for the local day of `now`; `.ripple.json` is git-ignored. */
export const backupFileName = (now: number) => `ripple-backup-${localDayKey(now)}.ripple.json`;

/** The backup as a compact JSON file named for the day. */
export const backupFile = (backup: Backup, now: number) =>
  new File([JSON.stringify(backup)], backupFileName(now), { type: 'application/json' });

/** The largest file read as a backup; a year of daily use is well under 5 MB. */
export const MAX_BACKUP_BYTES = 50_000_000;
const NOT_A_BACKUP = "This isn't a Ripple backup.";
const NEWER_VERSION =
  'This backup was made by a newer version of Ripple. Update the app and try again.';
export const TOO_BIG = 'This file is too big to be a Ripple backup.';

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; message: string };

/**
 * Checks a backup file's text field by field. Never throws: a bad file gives a message naming the
 * first bad field, e.g. `cards[3].front: expected text`. Fields this version doesn't know are kept:
 * only Ripple writes the file, and a later version that adds fields also raises `version`. Fields
 * a version added are checked in files of every version, since no older file holds them.
 */
export function parseBackup(text: string): ParsedBackup {
  try {
    return { ok: true, backup: checkBackup(text) };
  } catch (error) {
    if (error instanceof InvalidField) return { ok: false, message: error.message };
    throw error;
  }
}

function checkBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidField("This isn't a Ripple backup (not JSON).");
  }
  const version = isRecord(data) && data.format === BACKUP_FORMAT ? data.version : undefined;
  if (!Number.isInteger(version) || (version as number) < 1) throw new InvalidField(NOT_A_BACKUP);
  if ((version as number) > BACKUP_VERSION) throw new InvalidField(NEWER_VERSION);
  const fields = data as Fields;
  check(isTime(fields.exportedAt), 'exportedAt', A_TIME);
  checkList(fields.cards, 'cards', checkCard, 'key');
  checkList(fields.days, 'days', checkDay, 'day');
  checkList(fields.reviewLog, 'reviewLog', checkLogEntry);
  return data as unknown as Backup;
}

class InvalidField extends Error {}
type Fields = Record<string, unknown>;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TIME = 8.64e15; // the largest time a Date can hold
const A_TIME = 'a time';
const A_RECORD = 'a record';
const OUTCOME_LIST = `an outcome (${OUTCOMES.join(', ')})`;
const GAME_LIST = `a game (${REVIEW_GAMES.join(', ')})`;
const SIDE_LIST = `a side (${CARD_SIDES.join(', ')})`;

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isLevel = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const isTime = (value: unknown) =>
  isNumber(value) && (value as number) >= 0 && (value as number) <= MAX_TIME;
// A real calendar day only: engines reject or roll over 2025-02-30, which breaks addDays.
function isDayKey(value: unknown): boolean {
  if (!isText(value) || !DAY_KEY.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return isTime(at) && new Date(at).toISOString().startsWith(value);
}

// What the scheduler (ts-fsrs) accepts: anything else throws or schedules the card out of reach.
const SCHEDULE_FIELDS: [string, (value: number) => boolean, string][] = [
  ['due', isTime, A_TIME],
  ['lastReview', isTime, A_TIME],
  ['stability', (value) => value > 0, 'a number above 0'],
  ['difficulty', (value) => value >= 1 && value <= 10, 'a number from 1 to 10'],
  ['reps', (value) => value >= 0, 'a count'],
  ['lapses', (value) => value >= 0, 'a count'],
];

function check(ok: boolean, path: string, expected: string): void {
  if (!ok) throw new InvalidField(`${path}: expected ${expected}`);
}

function checkTextList(value: unknown, path: string): void {
  check(Array.isArray(value), path, 'a list of text');
  (value as unknown[]).forEach((item, i) => check(isText(item), `${path}[${i}]`, 'text'));
}

/** Checks each record of a list, and that no two share `keyField` when one is given. */
function checkList(
  value: unknown,
  path: string,
  checkRecord: (record: Fields, path: string) => void,
  keyField?: 'key' | 'day',
): void {
  check(Array.isArray(value), path, 'a list');
  const seen = new Set<unknown>();
  (value as unknown[]).forEach((record, i) => {
    const at = `${path}[${i}]`;
    check(isRecord(record), at, A_RECORD);
    checkRecord(record as Fields, at);
    if (!keyField) return;
    const key = (record as Fields)[keyField];
    if (seen.has(key)) throw new InvalidField(`${at}.${keyField}: repeated ${JSON.stringify(key)}`);
    seen.add(key);
  });
}

function checkCard(card: Fields, path: string): void {
  for (const field of ['key', 'front', 'back'])
    check(isText(card[field]), `${path}.${field}`, 'text');
  for (const field of ['example', 'notes', 'id'])
    check(card[field] === undefined || isText(card[field]), `${path}.${field}`, 'text');
  checkTextList(card.tags, `${path}.tags`);
  check(typeof card.archived === 'boolean', `${path}.archived`, 'true or false');
  check(isTime(card.createdAt), `${path}.createdAt`, A_TIME);
  checkProgress(card, path);
  // Import merges by this key, so a card stored under another key would be duplicated later.
  const key = cardKey(card as { id?: string; front: string });
  check(card.key === key, `${path}.key`, JSON.stringify(key));
  const { deck, reverse } = card;
  if (reverse !== undefined) {
    check(isRecord(reverse), `${path}.reverse`, A_RECORD);
    checkProgress(reverse as Fields, `${path}.reverse`);
  }
  check(deck === undefined || (isText(deck) && isDeckName(deck)), `${path}.deck`, A_DECK_NAME);
}

/** A direction's progress: `schedule` absent or one the scheduler accepts, `best` absent or a level. */
function checkProgress(fields: Fields, path: string): void {
  const { schedule, best } = fields;
  if (schedule !== undefined) {
    check(isRecord(schedule), `${path}.schedule`, A_RECORD);
    for (const [field, ok, expected] of SCHEDULE_FIELDS) {
      const value = (schedule as Fields)[field];
      check(isNumber(value) && ok(value as number), `${path}.schedule.${field}`, expected);
    }
  }
  check(best === undefined || isLevel(best), `${path}.best`, 'a level from 1 to 5');
}

const A_DECK_NAME = `a deck name (1–${DECK_NAME_MAX} characters, no / \\ :)`;

function checkDay(day: Fields, path: string): void {
  check(isDayKey(day.day), `${path}.day`, 'a date (YYYY-MM-DD)');
  checkTextList(day.reviews, `${path}.reviews`);
  checkTextList(day.newCards, `${path}.newCards`);
  if (day.typing !== undefined) checkTextList(day.typing, `${path}.typing`);
  if (day.games !== undefined) {
    check(isRecord(day.games), `${path}.games`, A_RECORD);
    for (const [key, game] of Object.entries(day.games as Fields)) {
      const known = (REVIEW_GAMES as readonly unknown[]).includes(game);
      check(known, `${path}.games[${JSON.stringify(key)}]`, GAME_LIST);
    }
  }
  check(isRecord(day.answered), `${path}.answered`, A_RECORD);
  for (const [key, outcome] of Object.entries(day.answered as Fields)) {
    check(isOutcome(outcome), `${path}.answered[${JSON.stringify(key)}]`, OUTCOME_LIST);
  }
  check(day.complete === undefined || day.complete === true, `${path}.complete`, 'true or nothing');
  const steps = day.stepsAtStart;
  check(steps === undefined || isCount(steps), `${path}.stepsAtStart`, 'a whole number, 0 or more');
  if (day.extraRounds !== undefined) {
    check(Array.isArray(day.extraRounds), `${path}.extraRounds`, 'a list of lists of text');
    (day.extraRounds as unknown[]).forEach((round, i) =>
      checkTextList(round, `${path}.extraRounds[${i}]`),
    );
  }
}

function checkLogEntry(entry: Fields, path: string): void {
  check(isText(entry.cardKey), `${path}.cardKey`, 'text');
  check(isDayKey(entry.day), `${path}.day`, 'a date (YYYY-MM-DD)');
  check(isTime(entry.at), `${path}.at`, A_TIME);
  check(isOutcome(entry.outcome), `${path}.outcome`, OUTCOME_LIST);
  if (entry.due !== undefined) check(isTime(entry.due), `${path}.due`, A_TIME);
  if (entry.picked !== undefined) checkPicked(entry.picked, `${path}.picked`);
}

/** A wrong pick: a record with a side of a card and the text shown. */
function checkPicked(picked: unknown, path: string): void {
  check(isRecord(picked), path, A_RECORD);
  const { side, text } = picked as Fields;
  check((CARD_SIDES as readonly unknown[]).includes(side), `${path}.side`, SIDE_LIST);
  check(isText(text), `${path}.text`, 'text');
}
