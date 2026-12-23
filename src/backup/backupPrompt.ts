import { DAY_MS } from '../schedule/day';
import type { StoredCard } from '../storage/db';
import { wordsMet } from '../stats/stats';
import type { KeyValueStore } from './lastBackup';

/** Words met, and days of streak, at which Today asks once for a backup. */
export const MILESTONE_WORDS = 50;
export const MILESTONE_STREAK = 7;
/** A backup saved within this many days (× 24 h) settles a milestone without asking. */
export const RECENT_BACKUP_DAYS = 7;

export type Milestone = 'words50' | 'streak7';

// Facts about the phone, like ripple.lastBackupAt: in localStorage, outside the backup file.
const SEEN = (milestone: Milestone) => `ripple.backupPrompt.${milestone}`;
const SNOOZED = 'ripple.backupReminder.snoozed';

// `localStorage` is resolved inside each `try`: merely reading it throws when site data is blocked.
function read(key: string, store?: KeyValueStore): string | null | undefined {
  try {
    return (store ?? localStorage).getItem(key);
  } catch {
    return undefined; // storage can throw in private mode
  }
}

function write(key: string, value: string, store?: KeyValueStore): void {
  try {
    (store ?? localStorage).setItem(key, value);
  } catch {
    // Refused (quota, private mode): the prompt may come back, which is harmless.
  }
}

const markSeen = (milestones: Milestone[], store?: KeyValueStore) =>
  milestones.forEach((milestone) => write(SEEN(milestone), '1', store));

interface PromptInput {
  cards: StoredCard[];
  /** The streak Today shows (freeze and pending rule included). */
  streak: number;
  lastBackupAt: number | undefined;
  now: number;
}

/**
 * The milestones reached and not yet seen, for one backup card on Today; empty for none. Storage
 * that can't be read counts as seen, so private mode isn't asked on every open. With a backup in
 * the last RECENT_BACKUP_DAYS the reached ones are marked seen instead (a write that repeats
 * harmlessly on every render).
 */
export function backupPrompt(input: PromptInput, store?: KeyValueStore): Milestone[] {
  const reached: Milestone[] = [];
  if (wordsMet(input.cards) >= MILESTONE_WORDS) reached.push('words50');
  if (input.streak >= MILESTONE_STREAK) reached.push('streak7');
  const unseen = reached.filter((milestone) => read(SEEN(milestone), store) === null);
  const { lastBackupAt, now } = input;
  if (lastBackupAt === undefined || now - lastBackupAt >= RECENT_BACKUP_DAYS * DAY_MS)
    return unseen;
  markSeen(unseen, store);
  return [];
}

/**
 * Marks `milestones` seen. With `snooze` ("Not now") the 14-day reminder also stays hidden for
 * the day `todayKey`.
 */
export function dismissBackupPrompt(
  milestones: Milestone[],
  todayKey: string,
  { snooze }: { snooze: boolean },
  store?: KeyValueStore,
): void {
  markSeen(milestones, store);
  if (snooze) write(SNOOZED, todayKey, store);
}

/** Whether "Not now" hid the 14-day backup reminder for the day `todayKey`. */
export const reminderSnoozed = (todayKey: string, store?: KeyValueStore): boolean =>
  read(SNOOZED, store) === todayKey;
