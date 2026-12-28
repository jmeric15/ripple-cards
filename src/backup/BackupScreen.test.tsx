import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import type { TodayState } from '../today/todayActions';
import { screenFor, TodayView } from '../today/TodayScreen';
import { BackupView } from './BackupScreen';
import { OPTIONAL_ICON } from '../design/testReading';

// Sources: plan.md step 5 (lines 89–108).
const FILE = new File(['{}'], 'ripple-backup-2026-12-13.ripple.json', { type: 'application/json' });
const SAVE = { kind: 'whole', file: FILE, pictures: 0 } as const;
const SHARE_ERROR = "Couldn't open the share sheet. Tap Save again."; // plan.md:62–63
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const button = (label: string) =>
  new RegExp(`<button\\b[^>]*>\\s*${OPTIONAL_ICON}\\s*${label}\\s*</button>`);

type Props = Parameters<typeof BackupView>[0];
const view = (overrides: Partial<Props> = {}) =>
  renderToString(
    <BackupView
      {...{ save: SAVE, lastBackupAt: undefined, saving: false, result: undefined }}
      {...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} }}
      {...{ installed: true, snapshot: undefined, restore: { status: 'idle' } }}
      {...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} }}
      {...overrides}
    />,
  );

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
});
afterEach(() => vi.unstubAllEnvs());

describe('BackupView', () => {
  // plan.md:96 "Preparing…" while the file is built; plan.md:101 Back
  it('shows Preparing… and Back, and no Save, until the file is built', () => {
    const page = view({ save: undefined });
    expect(shown(page)).toContain('Preparing…');
    expect(page).toMatch(button('Back'));
    expect(page).not.toMatch(button('Save a backup'));
  });

  // plan.md:96–99 "Save a backup", the last backup date ("Last backup: 12 Dec 2026" / "No backup
  // yet"), and Back
  it.each([
    [undefined, 'No backup yet'],
    [Date.UTC(2026, 11, 12, 3), 'Last backup: 12 Dec 2026'],
  ])('when ready (last backup %s) shows "%s"', (lastBackupAt, text) => {
    const page = view({ lastBackupAt });
    expect(shown(page)).toContain(text);
    expect(page).toMatch(button('Save a backup'));
    expect(page).toMatch(button('Back'));
  });

  // plan.md:97–98 "the button is disabled while saving"
  it('disables Save while saving', () => {
    expect(view({ saving: true })).toMatch(/<button\b[^>]*\bdisabled\b[^>]*>\s*Save a backup/);
    expect(view()).not.toMatch(/<button\b[^>]*\bdisabled\b[^>]*>\s*Save a backup/);
  });

  // plan.md:99–100 result line "Backup saved" / "Backup file created" for a download / the error;
  // "Download instead" after a share error (plan.md:64–65) or a closed sheet (code review: a desktop
  // share menu may have nowhere to save); plan.md:61 a closed sheet shows neither success line
  it.each([
    ['shared', { status: 'saved', how: 'shared' }, 'Backup saved', false],
    ['downloaded', { status: 'saved', how: 'downloaded' }, 'Backup file created', false],
    ['share error', { status: 'error', message: SHARE_ERROR }, SHARE_ERROR, true],
    ['cancelled', { status: 'cancelled' }, undefined, true],
  ] as const)('after a %s result shows its line', (_, result, line, offersDownload) => {
    const page = view({ result });
    const lines = ['Backup saved', 'Backup file created', SHARE_ERROR];
    expect(lines.filter((l) => shown(page).includes(l))).toEqual(line ? [line] : []);
    expect(button('Download instead').test(page)).toBe(offersDownload);
  });
});

describe('Today wiring', () => {
  const card = (key: string, archived = false): StoredCard => ({
    ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
  });
  const ready = (cards: StoredCard[]): TodayState => ({
    status: 'ready',
    day: undefined,
    cards,
    streak: 0,
  });
  const today = (state: TodayState, backupDue = false) =>
    renderToString(
      <TodayView
        {...{ state, backupDue, onStart: () => {}, onImport: () => {}, onRetry: () => {} }}
        {...{ onStats: () => {}, onBackup: () => {}, onSettings: () => {} }}
      />,
    );
  const REMINDER = 'No backup in 14 days. iOS can clear app data, so save a copy.'; // plan.md:91–92

  // plan.md:90–93 a reminder card above the count with "Back up now", only when backupDue
  it('shows the reminder with Back up now above the count only when a backup is due', () => {
    const due = today(ready([card('a')]), true);
    expect(shown(due)).toContain(REMINDER);
    expect(due).toMatch(button('Back up now'));
    expect(due.indexOf('Back up now')).toBeLessThan(due.indexOf('today-links')); // LT3: Your words went; the links line follows
    const notDue = today(ready([card('a')]));
    expect(shown(notDue)).not.toContain(REMINDER);
    expect(notDue).not.toMatch(button('Back up now'));
  });

  // plan.md:94–95 a "Backup" button (btn--secondary) beside Stats, only with an active card
  it.each([
    ['an active card', [card('a')], 1],
    ['no cards', [], 0],
    ['only archived cards', [card('x', true)], 0],
  ])('with %s shows the expected number of Backup buttons', (_, cards, count) => {
    const backupButton = new RegExp(
      // M7 T1.3: a sub-line after a hidden ", " ("Backup, never saved"). LT3: a link in the links
      // line, " · " drawn and the sub-line as plain text.
      String.raw`<button\b[^>]*class="[^"]*\btoday-links__link\b[^"]*"[^>]*>\s*${OPTIONAL_ICON}\s*Backup\s*(?:<span\b[^>]*>[^<]*</span>|[^<])*</button>`,
      'g',
    );
    expect(today(ready(cards)).match(backupButton)?.length ?? 0).toBe(count);
  });

  // plan.md:95 mode `backup` like `stats`: ready → backup; otherwise the checklist
  it.each([
    ['ready', ready([card('a')]), 'backup'],
    ['loading', undefined, 'today'],
    ['error', { status: 'error', message: 'x' } as const, 'today'],
  ])('routes a backup mode while %s', (_, state, name) => {
    expect(screenFor({ screen: 'backup' }, state)).toMatchObject({ name });
  });
});
