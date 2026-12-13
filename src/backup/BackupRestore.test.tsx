import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportView } from '../import/ImportScreen';
import type { StoredCard } from '../storage/db';
import { TodayView } from '../today/TodayScreen';
import { BackupView } from './BackupScreen';
import fixture from './fixtures/v1-backup.json';
import type { Backup } from './format';

// Sources: plan.md "Where" and "Installed-app gate" (lines 11–21), "Flow on the Backup screen"
// (52–75), step 3 (92–100).
const V1 = fixture as unknown as Backup; // 3 cards (one archived), 2 days, saved 13 Dec 2026
const PHONE: Backup = { ...V1, cards: V1.cards.slice(0, 2), days: [] };
const FILE = new File(['{}'], 'ripple-backup-2026-12-13.ripple.json', { type: 'application/json' });
const FILE_LINE = 'Backup from 13 Dec 2026: 3 cards, 2 days of history.'; // plan.md:59, 61–62
const PHONE_LINE = 'This phone has 2 cards, 0 days of history.'; // plan.md:60–62
const WARNING = 'Restoring replaces them; save a backup first if you might want them.'; // :60–61
const FAILED = "Couldn't restore the backup: storage gone"; // plan.md:69
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const button = (label: string) => new RegExp(`<button\\b[^>]*>\\s*${label}\\s*</button>`);
const disabled = (label: string) =>
  new RegExp(`<button\\b[^>]*\\bdisabled\\b[^>]*>\\s*${label}\\s*</button>`);
const PICKER = /<input\b[^>]*type="file"[^>]*>/;

type Props = Parameters<typeof BackupView>[0];
const STATES = {
  idle: { status: 'idle' },
  checking: { status: 'checking' },
  invalid: { status: 'invalid', message: "This isn't a Ripple backup." },
  confirm: { status: 'confirm', backup: V1 },
  restoring: { status: 'restoring', backup: V1 },
  restored: { status: 'restored', count: 3 },
  failed: { status: 'failed', message: FAILED },
} as const;
const view = (restore: keyof typeof STATES, overrides: Partial<Props> = {}) =>
  renderToString(
    <BackupView
      {...{ file: FILE, lastBackupAt: undefined, saving: false, result: undefined }}
      {...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} }}
      {...{ installed: true, snapshot: PHONE, restore: STATES[restore] }}
      {...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} }}
      {...overrides}
    />,
  );

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
});
afterEach(() => vi.unstubAllEnvs());

describe('BackupView restore', () => {
  // plan.md:53–54, 95 the picker (accept .json) only in idle and invalid; plan.md:56 invalid →
  // the message in an alert with "Choose another file"; plan.md:66, 68–69 "Restoring…",
  // "Restored 240 cards", or the describeError message
  it.each([
    ['idle', true, ['Restore from a backup']],
    ['checking', false, []],
    [
      'invalid',
      true,
      [/role="alert"[^>]*>[^<]*This isn't a Ripple backup\./, 'Choose another file'],
    ],
    ['confirm', false, [FILE_LINE]],
    ['restoring', false, ['Restoring…']],
    ['restored', false, ['Restored 3 cards']],
    ['failed', false, [FAILED]],
  ] as const)('in the %s state: picker %s, and its text', (state, picker, texts) => {
    const page = view(state);
    expect(PICKER.exec(page)?.[0].includes('accept=".json,application/json"') ?? false).toBe(
      picker,
    );
    for (const text of texts) expect(typeof text === 'string' ? shown(page) : page).toMatch(text);
  });

  // plan.md:59–62, 97–98 confirm shows the file's and the phone's counts (archived cards
  // included), with Replace everything and Cancel; with no snapshot yet, only the file's line
  it("asks before replacing, with the file's and the phone's counts", () => {
    const page = view('confirm');
    for (const line of [FILE_LINE, PHONE_LINE, WARNING]) expect(shown(page)).toContain(line);
    for (const label of ['Replace everything', 'Cancel']) expect(page).toMatch(button(label));
    expect(page).not.toMatch(disabled('Replace everything'));
    const noSnapshot = shown(view('confirm', { snapshot: undefined }));
    expect(noSnapshot).toContain(FILE_LINE);
    expect(noSnapshot).not.toContain('This phone has');
  });

  // plan.md:66–67, 96 Restoring… disables Replace, Cancel and Back
  it('disables Replace everything, Cancel and Back while restoring', () => {
    const page = view('restoring');
    for (const label of ['Replace everything', 'Cancel', 'Back']) {
      expect(page).toMatch(disabled(label));
    }
    expect(view('idle')).not.toMatch(disabled('Back'));
  });

  // plan.md:72–73, 97 after a restore the Save file is rebuilt: cleared → "Preparing…"
  it('shows Preparing… for the rebuilt Save file after a restore', () => {
    const page = view('restored', { file: undefined, snapshot: undefined });
    expect(shown(page)).toContain('Preparing…');
    expect(page).not.toMatch(button('Save a backup'));
  });

  // plan.md:16–21, 98 not installed → the note ("a backup restored here"), no picker
  it('explains a Safari tab keeps separate storage instead of offering the picker', () => {
    const page = view('idle', { installed: false });
    expect(shown(page)).toContain('Safari and the Home Screen app keep separate storage');
    expect(shown(page)).toContain("a backup restored here wouldn't appear in the app");
    expect(page).not.toMatch(PICKER);
  });
});

describe('the moved Safari note and Today', () => {
  // plan.md:19–21, 99 ImportView's note text unchanged by the move to src/pwa/NotInstalled.tsx
  it("keeps ImportView's note word for word", () => {
    const page = renderToString(
      <ImportView
        {...{ installed: false, state: { status: 'idle' } }}
        {...{ onPick: () => {}, onArchive: () => {}, onRetry: () => {}, onDone: () => {} }}
      />,
    );
    expect(shown(page)).toContain(
      "Safari and the Home Screen app keep separate storage, so cards imported here wouldn't " +
        'appear in the app. Add Ripple to your Home Screen and import there.',
    );
  });

  // plan.md:13–14, 98–99 Today's empty state (no active cards) has a "Restore a backup"
  // btn--secondary; with an active card it doesn't
  const card = { key: 'front:a', front: 'a', back: 'b', tags: [], archived: false, createdAt: 1 };
  it.each([
    ['no cards', [], 1],
    ['only archived cards', [{ ...card, archived: true }], 1],
    ['an active card', [card], 0],
  ] as [string, StoredCard[], number][])(
    'with %s shows the expected number of Restore a backup buttons',
    (_, cards, count) => {
      const page = renderToString(
        <TodayView
          {...{ state: { status: 'ready', day: undefined, cards, streak: 0 }, backupDue: false }}
          {...{ onStart: () => {}, onImport: () => {}, onRetry: () => {} }}
          {...{ onStats: () => {}, onBackup: () => {}, onSettings: () => {} }}
        />,
      );
      const restore =
        /<button\b[^>]*class="[^"]*\bbtn--secondary\b[^"]*"[^>]*>\s*Restore a backup\s*<\/button>/g;
      expect(page.match(restore)?.length ?? 0).toBe(count);
    },
  );
});
