import { describe, expect, it, vi } from 'vitest';
import { readBackupFile } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { MAX_BACKUP_BYTES, parseBackup } from './format';

// Sources: plan.md "Validation" (lines 22–42) and step 1 (78–83).
const NOT_JSON = "This isn't a Ripple backup (not JSON)."; // plan.md:24
const NOT_RIPPLE = "This isn't a Ripple backup."; // plan.md:25–26
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.'; // plan.md:26–27
const TOO_BIG = 'This file is too big to be a Ripple backup.'; // plan.md:41–42

/** The fixture as JSON text with the value at `path` replaced (`undefined` drops the field). */
const edited = (path: (string | number)[], value: unknown) => {
  const backup = structuredClone(fixture) as unknown as Record<string | number, unknown>;
  let at = backup;
  for (const key of path.slice(0, -1)) at = at[key] as typeof backup;
  at[path[path.length - 1]] = value;
  return JSON.stringify(backup);
};
const refused = (want: string | RegExp) => ({
  ok: false,
  message: typeof want === 'string' ? want : expect.stringMatching(want),
});

describe('parseBackup', () => {
  // plan.md:79 the committed 12a fixture parses to itself (forever); empty arrays parse;
  // plan.md:39–40 unknown extra fields are kept, not rejected
  it.each([
    ['the committed v1 fixture', fixture],
    ['empty arrays', { ...fixture, cards: [], days: [], reviewLog: [] }],
    ['extra fields', { ...fixture, note: 'x', cards: [{ ...fixture.cards[0], colour: 'red' }] }],
  ])('parses %s to itself', (_, backup) => {
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  // plan.md:24–27, 79–80: not JSON; wrong format; version 0, 1.5, "1"; a newer version (3 since
  // M3 PR 2)
  it.each([
    ['not JSON', '{"format": "ripple-backup",', NOT_JSON],
    ['null', 'null', NOT_RIPPLE],
    ['an array', '[]', NOT_RIPPLE],
    ['another format', edited(['format'], 'anki-backup'), NOT_RIPPLE],
    ['version 0', edited(['version'], 0), NOT_RIPPLE],
    ['version 1.5', edited(['version'], 1.5), NOT_RIPPLE],
    ['version "1"', edited(['version'], '1'), NOT_RIPPLE],
    ['no version', edited(['version'], undefined), NOT_RIPPLE],
    ['version 4', edited(['version'], 4), NEWER], // M6 PR 6.3a: 3 is now current
    // plan.md:28 exportedAt a finite number ≥ 0; cards, days, reviewLog arrays (text unsettled)
    ['exportedAt -1', edited(['exportedAt'], -1), /./],
    ['exportedAt "today"', edited(['exportedAt'], 'today'), /./],
    ['cards as an object', edited(['cards'], {}), /./],
    ['days null', edited(['days'], null), /./],
    ['no reviewLog', edited(['reviewLog'], undefined), /./],
  ])('refuses %s with its message', (_, text, want) => {
    expect(parseBackup(text)).toEqual(refused(want));
  });

  // plan.md:29–38, 80–81: one bad field per record kind → the message names the first bad path;
  // the exact texts are the plan's examples (lines 30, 36, 38) re-indexed to the fixture
  it.each([
    [['cards', 0, 'front'], 5, 'cards[0].front: expected text'],
    [['cards', 0, 'back'], undefined, 'cards[0].back: expected text'],
    [['cards', 0, 'notes'], 5, /^cards\[0\]\.notes: expected /],
    [['cards', 0, 'tags'], ['animals', 1], /^cards\[0\]\.tags/],
    [['cards', 0, 'archived'], 'yes', /^cards\[0\]\.archived: expected /],
    [['cards', 0, 'createdAt'], null, /^cards\[0\]\.createdAt: expected /],
    [['cards', 1, 'schedule', 'due'], 'soon', /^cards\[1\]\.schedule\.due: expected /],
    [['cards', 1, 'schedule', 'lapses'], null, /^cards\[1\]\.schedule\.lapses: expected /],
    // Code review: values ts-fsrs rejects or schedules out of reach, and impossible dates
    [
      ['cards', 1, 'schedule', 'stability'],
      0,
      'cards[1].schedule.stability: expected a number above 0',
    ],
    [['cards', 1, 'schedule', 'difficulty'], 0, /^cards\[1\]\.schedule\.difficulty: expected /],
    [['cards', 1, 'schedule', 'lastReview'], 1e300, /^cards\[1\]\.schedule\.lastReview: expected /],
    [['cards', 0, 'createdAt'], 1e300, /^cards\[0\]\.createdAt: expected /],
    [['days', 0, 'day'], '2025-13-01', /^days\[0\]\.day: expected /],
    [['reviewLog', 0, 'day'], '2026-12-00', /^reviewLog\[0\]\.day: expected /],
    [['days', 1, 'day'], '2025-02-30', /^days\[1\]\.day: expected /],
    [['cards', 1, 'key'], 'front:Hola', 'cards[1].key: expected "front:hola"'],
    [['cards', 3], fixture.cards[1], 'cards[3].key: repeated "front:hola"'],
    [['days', 0, 'day'], '2026-12-1', /^days\[0\]\.day: expected /],
    [['days', 0, 'reviews'], 'front:hola', /^days\[0\]\.reviews/],
    [['days', 0, 'answered', 'front:hola'], 'meh', /^days\[0\]\.answered/],
    [['days', 1, 'complete'], false, /^days\[1\]\.complete: expected /],
    [['days', 2], fixture.days[0], 'days[2].day: repeated "2026-12-11"'],
    [['reviewLog', 0, 'cardKey'], 1, /^reviewLog\[0\]\.cardKey: expected /],
    [['reviewLog', 0, 'day'], '11/12/2026', /^reviewLog\[0\]\.day: expected /],
    [['reviewLog', 0, 'at'], '1796958300000', /^reviewLog\[0\]\.at: expected /],
    [['reviewLog', 2, 'outcome'], 'meh', /^reviewLog\[2\]\.outcome: expected /],
  ] as const)('refuses a bad %j', (path, value, want) => {
    expect(parseBackup(edited([...path], value))).toEqual(refused(want));
  });
});

describe('readBackupFile', () => {
  // plan.md:55 size check, file.text(), parseBackup
  it.each([
    ['the fixture', JSON.stringify(fixture), { ok: true, backup: fixture }],
    ['a file that is not JSON', 'front,back\nhola,hello', { ok: false, message: NOT_JSON }],
  ])('reads %s', async (_, text, result) => {
    expect(await readBackupFile(new File([text], 'b.ripple.json'))).toEqual(result);
  });

  // plan.md:41 a 50 MB cap; plan.md:41–42, 82–83 "too-big file refused without reading (a { size, text } stub whose
  // text() throws)"
  it('refuses a file over the cap without reading it', async () => {
    const text = vi.fn(() => {
      throw new Error('read a too-big file');
    });
    const big = { size: MAX_BACKUP_BYTES + 1, text } as unknown as File;
    expect(await readBackupFile(big)).toEqual({ ok: false, message: TOO_BIG });
    expect(text).not.toHaveBeenCalled();
    expect(MAX_BACKUP_BYTES).toBeGreaterThanOrEqual(50_000_000);
    expect(MAX_BACKUP_BYTES).toBeLessThanOrEqual(50 * 1024 * 1024);
  });
});
