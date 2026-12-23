import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import {
  MILESTONE_STREAK,
  MILESTONE_WORDS,
  RECENT_BACKUP_DAYS,
  backupPrompt,
  dismissBackupPrompt,
  reminderSnoozed,
} from './backupPrompt';

// Acceptance, plan Step 1 (src/backup/backupPrompt.ts). request.md:61 "A one-time backup prompt at
// milestones: the first 50 words, and a 7-day streak"; request.md:110 (Gate 1 Q7, picked) "50 words
// met and a 7-day streak (with the freeze). Users already past one get it once after the update
// unless they backed up in the last 7 days; Not now also hides the 14-day reminder that day".
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12);
const TODAY = '2026-12-23';
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const card = (key: string, met: boolean): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  // Answered at least once: a schedule puts the word above Meet (wordsMet, stats.ts:31).
  ...(met && {
    schedule: { due: NOW + DAY, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: NOW },
  }),
});
/** `met` words answered at least once, plus 10 never answered. */
const cards = (met: number) => [
  ...Array.from({ length: met }, (_, i) => card(`m${i}`, true)),
  ...Array.from({ length: 10 }, (_, i) => card(`n${i}`, false)),
];
const input = (met: number, streak: number, lastBackupAt?: number, now = NOW) => ({
  ...{ cards: cards(met), streak, lastBackupAt, now },
});
const sorted = (list: string[]) => [...list].sort();
const BOTH = ['streak7', 'words50'];

describe('which milestones prompt (plan Step 1)', () => {
  // request.md:61 "the first 50 words, and a 7-day streak"; request.md:110 "in the last 7 days"
  it('names the thresholds: 50 words, a 7-day streak, a backup in the last 7 days', () => {
    expect(MILESTONE_WORDS).toBe(50);
    expect(MILESTONE_STREAK).toBe(7);
    expect(RECENT_BACKUP_DAYS).toBe(7);
  });

  // request.md:110 "50 words met"
  it.each([
    [0, []],
    [49, []],
    [50, ['words50']],
  ])('%i words met, no streak → %j', (met, expected) => {
    expect(backupPrompt(input(met, 0), fakeStore())).toEqual(expected);
  });

  // request.md:110 "a 7-day streak (with the freeze)": the number passed in is the pill's (plan D1).
  it.each([
    [6, []],
    [7, ['streak7']],
  ])('streak %i, 10 words met → %j', (streak, expected) => {
    expect(backupPrompt(input(10, streak), fakeStore())).toEqual(expected);
  });

  it('both reached: both milestones', () => {
    expect(sorted(backupPrompt(input(50, 7), fakeStore()))).toEqual(BOTH);
  });

  // request.md:110 "Users already past one get it once after the update"
  it('a user far past both (300 met, 40-day streak), never backed up: both prompt', () => {
    expect(sorted(backupPrompt(input(300, 40), fakeStore()))).toEqual(BOTH);
  });
});

describe('one-time (request.md:61 "A one-time backup prompt")', () => {
  it.each([
    ['Save a backup', { snooze: false }],
    ['Not now', { snooze: true }],
  ])('after %s, the same milestones never prompt again', (_, options) => {
    const store = fakeStore();
    dismissBackupPrompt(backupPrompt(input(50, 7), store), TODAY, options, store);
    expect(backupPrompt(input(50, 7), store)).toEqual([]);
    expect(backupPrompt(input(400, 90, undefined, NOW + 30 * DAY), store)).toEqual([]);
  });

  // request.md:61 "at milestones": each milestone has its own one-time prompt.
  it('words50 seen, then the streak reaches 7 later: streak7 alone prompts', () => {
    const store = fakeStore();
    dismissBackupPrompt(backupPrompt(input(50, 3), store), TODAY, { snooze: false }, store);
    expect(backupPrompt(input(50, 7, undefined, NOW + 4 * DAY), store)).toEqual(['streak7']);
  });
});

describe('a recent backup skips it (request.md:110 "unless they backed up in the last 7 days")', () => {
  it('backed up 6 days ago: no prompt, and none later once that backup is old', () => {
    const store = fakeStore();
    expect(backupPrompt(input(300, 40, NOW - 6 * DAY), store)).toEqual([]);
    expect(backupPrompt(input(300, 40, NOW - 6 * DAY, NOW + 30 * DAY), store)).toEqual([]);
  });

  it('backed up 8 days ago: the prompt shows', () => {
    expect(sorted(backupPrompt(input(300, 40, NOW - 8 * DAY), fakeStore()))).toEqual(BOTH);
  });

  // Only a milestone already passed is skipped ("Users already past one"): one not yet reached isn't.
  it('a recent backup before 50 words are met does not use up that milestone', () => {
    const store = fakeStore();
    expect(backupPrompt(input(10, 2, NOW - DAY), store)).toEqual([]);
    expect(backupPrompt(input(50, 2, NOW - DAY, NOW + 20 * DAY), store)).toEqual(['words50']);
  });
});

describe('Not now hides the 14-day reminder that day (request.md:110)', () => {
  it('snoozed on the day Not now was tapped, not the next day', () => {
    const store = fakeStore();
    dismissBackupPrompt(['words50'], TODAY, { snooze: true }, store);
    expect(reminderSnoozed(TODAY, store)).toBe(true);
    expect(reminderSnoozed('2026-12-24', store)).toBe(false);
  });

  it('nothing is snoozed before any Not now', () => {
    expect(reminderSnoozed(TODAY, fakeStore())).toBe(false);
  });
});

// Gate 1 (Unsettled, plan D4): storage that can't be read shows no card, and a refused write
// is ignored
describe('storage that refuses (plan D4)', () => {
  const throwing = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  it('a store that throws on read shows no card', () => {
    expect(backupPrompt(input(300, 40), throwing)).toEqual([]);
  });
  it('a store that throws on write is ignored', () => {
    expect(() => dismissBackupPrompt(['words50'], TODAY, { snooze: true }, throwing)).not.toThrow();
  });
});
