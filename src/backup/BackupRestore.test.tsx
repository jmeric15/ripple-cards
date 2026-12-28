import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { TodayView } from '../today/TodayScreen';
import { BackupView } from './BackupScreen';
import fixture from './fixtures/v1-backup.json';
import type { Backup } from './format';
import type { BackupCounts } from './RestoreSection';
import { OPTIONAL_ICON } from '../design/testReading';

// Sources: plan.md "Where" and "Installed-app gate" (lines 11–21), "Flow on the Backup screen"
// (52–75), step 3 (92–100).
const V1 = fixture as unknown as Backup; // 3 cards (one archived), 2 days, saved 13 Dec 2026
const PHONE: BackupCounts = { cards: 2, days: 0, pictures: 0 };
const FILE = new File(['{}'], 'ripple-backup-2026-12-13.ripple.json', { type: 'application/json' });
const SAVE = { kind: 'whole', file: FILE, pictures: 0 } as const;
const FILE_LINE = 'Backup from 13 Dec 2026: 3 cards, 2 days of history.'; // plan.md:59, 61–62
// PR 13b: "device", as restore now also runs in desktop browser tabs (plan.md:60–62 said phone)
const PHONE_LINE = 'This device has 2 cards, 0 days of history.';
const WARNING = 'Restoring replaces them; save a backup first if you might want them.'; // :60–61
const FAILED = "Couldn't restore the backup: storage gone"; // plan.md:69
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const button = (label: string) =>
  new RegExp(`<button\\b[^>]*>\\s*${OPTIONAL_ICON}\\s*${label}\\s*</button>`);
const disabled = (label: string) =>
  new RegExp(`<button\\b[^>]*\\bdisabled\\b[^>]*>\\s*${OPTIONAL_ICON}\\s*${label}\\s*</button>`);
const PICKER = /<input\b[^>]*type="file"[^>]*>/;

type Props = Parameters<typeof BackupView>[0];
const STATES = {
  idle: { status: 'idle' },
  checking: { status: 'checking' },
  invalid: { status: 'invalid', message: "This isn't a Ripple backup." },
  confirm: { status: 'confirm', backup: V1 },
  restoring: { status: 'restoring', backup: V1 },
  restored: { status: 'restored', cards: 3, pictures: 0 },
  failed: { status: 'failed', message: FAILED },
} as const;
const view = (restore: keyof typeof STATES, overrides: Partial<Props> = {}) =>
  renderToString(
    <BackupView
      {...{ save: SAVE, lastBackupAt: undefined, saving: false, result: undefined }}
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
    expect(noSnapshot).not.toContain('This device has');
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
    const page = view('restored', { save: undefined, snapshot: undefined });
    expect(shown(page)).toContain('Preparing…');
    expect(page).not.toMatch(button('Save a backup'));
  });

  // PR 13b plan step 4 (was: no picker in a Safari tab): a browser tab gets the note and the picker
  it('notes a browser tab keeps its own storage, and still offers the picker', () => {
    const page = view('idle', { installed: false });
    expect(shown(page)).toContain('Ripple is open in a browser tab');
    expect(page).toMatch(PICKER);
  });
});

describe('Today', () => {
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
      const restore = new RegExp(
        String.raw`<button\b[^>]*class="[^"]*\btoday-links__link\b[^"]*"[^>]*>\s*${OPTIONAL_ICON}\s*Restore a backup\s*</button>`,
        'g',
      );
      expect(page.match(restore)?.length ?? 0).toBe(count);
    },
  );
});
