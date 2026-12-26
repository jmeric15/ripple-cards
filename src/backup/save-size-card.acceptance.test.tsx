import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { OPTIONAL_ICON } from '../design/testReading';
import { count, plural } from '../import/ImportScreen';
import { buttons, text } from '../today/testVnodes';
import { BackupView } from './BackupScreen';
import type { SaveChoice } from './format';
import type { RestoreState } from './RestoreSection';

// Acceptance, 18.2b plan v2 Step 3 (the Save card shows the size and offers Save without
// pictures); lands with Step 3. Sources, cited as:
// - request.md:N: 18 "keeping backups a sensible size"; 103 "Save shows the backup's size"; 103-104
//   "Save without pictures is offered when a backup is over 50 MB".
// - milestone:N = .git/ripple-m17-20-plan.md line N: 233-236 rule 1 "works out the file's size
//   before saving. Over the limit … it says so and offers 'Save without pictures' (words, progress
//   and history kept; restoring that file leaves no pictures, and the screen says so)"; 273-274
//   "shows the size before saving ('2.4 MB · 37 pictures'), refuses past the shared limit".
// - plan:N = plan.md (v2) line N: 123-167 Step 3; the exact lines are plan:137-150.
// The size shown comes from the File's own size (a real File of exactly that many bytes) or the
// choice's byte counts, so each expected line is a literal from the plan's rounding rule.
const NAME = 'ripple-backup-2026-12-26.ripple.json';
const OVER_1203 =
  'With its 1,203 pictures this backup would be 64.4 MB, over the 50 MB a backup can hold.';
const WITHOUT_31 = 'Without pictures: 3.1 MB';
const KEEPS = 'Your words, progress and history are saved; restoring this file leaves no pictures.';
const SHARE_ERROR = "Couldn't open the share sheet. Tap Save again.";

/** A file of exactly `bytes` bytes. */
const fileOf = (bytes: number) =>
  new File([new Uint8Array(bytes)], NAME, { type: 'application/json' });
const whole = (bytes: number, pictures = 0): SaveChoice => ({
  kind: 'whole',
  file: fileOf(bytes),
  pictures,
});
const withoutPictures = (pictures: number, wholeBytes: number, bytes: number): SaveChoice => ({
  kind: 'withoutPictures',
  file: fileOf(bytes),
  pictures,
  wholeBytes,
});
const OVER = withoutPictures(1203, 64_400_000, 3_100_000);

type Props = Parameters<typeof BackupView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{ save: undefined, lastBackupAt: undefined, saving: false, result: undefined },
  ...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} },
  ...{ installed: true, snapshot: undefined, restore: { status: 'idle' } as RestoreState },
  ...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} },
  ...overrides,
});
/** The Save card's markup: the page up to the Restore card's heading. */
const saveCard = (overrides: Partial<Props> = {}) => {
  const page = renderToString(<BackupView {...props(overrides)} />);
  return page.slice(0, page.indexOf('>Restore</h3>'));
};
const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const shown = (markup: string) => decode(markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
/** Each <p> in `markup`: its classes, its role and its text. */
const paragraphs = (markup: string) =>
  [...markup.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)].map(([, attrs, inner]) => ({
    classes: (/class="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/\s+/),
    role: /role="([^"]*)"/.exec(attrs)?.[1],
    text: shown(inner).trim(),
  }));
const paragraph = (markup: string, line: string) => paragraphs(markup).find((p) => p.text === line);
/** The text of each muted <p> in `markup`. */
const muted = (markup: string) =>
  paragraphs(markup)
    .filter((p) => p.classes.includes('muted'))
    .map((p) => p.text);
const button = (label: string) =>
  new RegExp(`<button\\b([^>]*)>\\s*${OPTIONAL_ICON}\\s*${label}\\s*</button>`);
const disabled = (label: string) =>
  new RegExp(`<button\\b[^>]*\\bdisabled\\b[^>]*>\\s*${OPTIONAL_ICON}\\s*${label}\\s*</button>`);
const SAVE_LABELS = ['Save a backup', 'Save without pictures'];
const SIZE = /\d (KB|MB)\b/;

describe('the size line above Save a backup (plan step 3, whole)', () => {
  // plan:137-138 "`<p class="muted">2.4 MB · 37 pictures</p>` above **Save a backup**; just "2.4
  // MB" with 0 pictures"; milestone:274 "('2.4 MB · 37 pictures')"; plan:152-153 plural ("1
  // picture")
  it.each([
    [37, '2.4 MB · 37 pictures'],
    [1, '2.4 MB · 1 picture'],
    [0, '2.4 MB'],
  ])('with %i pictures reads "%s", muted, above an enabled Save a backup', (pictures, line) => {
    const card = saveCard({ save: whole(2_400_000, pictures) });
    expect(muted(card)).toContain(line);
    expect(card).toMatch(button('Save a backup'));
    expect(card).not.toMatch(disabled('Save a backup'));
    expect(card.indexOf(line)).toBeLessThan(card.search(button('Save a backup')));
    expect(shown(card).includes('·')).toBe(pictures > 0);
  });

  // plan:128-133 "Decimal units, rounded up … KB = ⌈bytes / 1,000⌉; shown as "840 KB" while under
  // 1,000; else MB = ⌈bytes / 100,000⌉ / 10, shown to one decimal ("2.4 MB", "50.0 MB" for exactly
  // 50,000,000) … the switch is at 999,000 → "999 KB" and 999,001 → "1.0 MB" (r1-6: both are
  // tested)"
  it.each([
    [1, '1 KB'],
    [1_000, '1 KB'],
    [1_001, '2 KB'],
    [840_000, '840 KB'],
    [999_000, '999 KB'],
    [999_001, '1.0 MB'],
    [2_400_000, '2.4 MB'],
    [2_400_001, '2.5 MB'],
    [50_000_000, '50.0 MB'],
  ])('a file of %i bytes shows "%s"', (bytes, line) => {
    expect(muted(saveCard({ save: whole(bytes) }))).toContain(line);
  });
});

describe('over the limit with pictures: Save without pictures (plan step 3, withoutPictures)', () => {
  // plan:139-146 the over-limit line, "<p class="muted">Without pictures: 3.1 MB</p>", **Save
  // without pictures** (`btn btn--block`), then the muted note, in that order; plan:162 "**Save a
  // backup** is absent there"; plan:126 "Preparing…" only until built; milestone:235-236
  // "restoring that file leaves no pictures, and the screen says so"
  it('says how big it would be, the size without, then Save without pictures and what it keeps', () => {
    const card = saveCard({ save: OVER });
    expect(paragraphs(card).map((p) => p.text)).toContain(OVER_1203);
    expect(muted(card)).toEqual(expect.arrayContaining([WITHOUT_31, KEEPS]));
    const saveAt = card.search(button('Save without pictures'));
    expect(saveAt).toBeGreaterThan(-1);
    const order = [card.indexOf(OVER_1203), card.indexOf(WITHOUT_31), saveAt, card.indexOf(KEEPS)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const classes = button('Save without pictures').exec(card)?.[1] ?? '';
    expect(/class="([^"]*)"/.exec(classes)?.[1].split(/\s+/)).toEqual(
      expect.arrayContaining(['btn', 'btn--block']),
    );
    expect(card).not.toMatch(disabled('Save without pictures'));
    expect(card).not.toMatch(button('Save a backup'));
    expect(shown(card)).not.toContain('Preparing…');
  });

  // plan:132 "50.1 MB" for 50,000,001; plan:152-153 the count through plural ("1 picture")
  it('with 1 picture one byte over reads "With its 1 picture … 50.1 MB …"', () => {
    const card = saveCard({ save: withoutPictures(1, 50_000_001, 999_001) });
    const line =
      'With its 1 picture this backup would be 50.1 MB, over the 50 MB a backup can hold.';
    expect(paragraphs(card).map((p) => p.text)).toContain(line);
    expect(muted(card)).toContain('Without pictures: 1.0 MB');
  });

  // plan:143 "disabled while saving, like Save"
  it('disables Save without pictures while saving', () => {
    expect(saveCard({ save: OVER, saving: true })).toMatch(disabled('Save without pictures'));
  });

  // plan:124-127 BackupView's one prop change is `file` → `save`, so the button saves through the
  // existing onSave (BackupScreen shares the choice's file)
  it('tapping Save without pictures calls onSave', () => {
    const onSave = vi.fn();
    const tree = BackupView(props({ save: OVER, onSave }));
    const save = buttons(tree).find((b) => text(b).trim() === 'Save without pictures');
    save?.props.onClick?.();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  // plan:145-147 "The result lines and Download instead are as today. Download instead offers the
  // same without-pictures file": after a share error or a closed sheet, not after a save
  it('shows the result lines, and Download instead after a share error or a closed sheet', () => {
    const after = (result: Props['result']) => saveCard({ save: OVER, result });
    const error = after({ status: 'error', message: SHARE_ERROR });
    expect(shown(error)).toContain(SHARE_ERROR);
    expect(error).toMatch(button('Download instead'));
    expect(after({ status: 'cancelled' })).toMatch(button('Download instead'));
    const saved = after({ status: 'saved', how: 'shared' });
    expect(shown(saved)).toContain('Backup saved');
    expect(saved).not.toMatch(button('Download instead'));
  });
});

describe('too big even without pictures (plan step 3, tooBig)', () => {
  // plan:148-151 "<p class="inline-alert" role="alert">Your backup would be 51.2 MB, over the 50 MB
  // a backup can hold, so it can't be saved.</p> No button. There is no file, so no Download
  // instead" (even after a closed share sheet); plan:163 "no Save button of either kind and no
  // "Preparing…" (r1-5)"; plan:132 "50.1 MB" for 50,000,001
  it.each([
    [51_200_000, '51.2 MB'],
    [50_000_001, '50.1 MB'],
  ])('at %i bytes says it would be %s and can’t be saved, with no button', (bytes, size) => {
    const card = saveCard({ save: { kind: 'tooBig', bytes } });
    const line = `Your backup would be ${size}, over the 50 MB a backup can hold, so it can't be saved.`;
    const alert = paragraph(card, line);
    expect([alert?.role, alert?.classes.includes('inline-alert')]).toEqual(['alert', true]);
    for (const label of SAVE_LABELS) expect(card).not.toMatch(button(label));
    expect(shown(card)).not.toContain('Preparing…');
    const cancelled = saveCard({
      save: { kind: 'tooBig', bytes },
      result: { status: 'cancelled' },
    });
    expect(cancelled).not.toMatch(button('Download instead'));
  });
});

describe('Preparing… until the choice is built (plan step 3)', () => {
  // plan:125-126 "`save: SaveChoice | undefined` (undefined until built: "Preparing…")"; plan:164
  // "Preparing…" until built: then the size line takes its place
  it('shows Preparing… with no size or Save button, then the size line once built', () => {
    const preparing = saveCard({ save: undefined });
    expect(shown(preparing)).toContain('Preparing…');
    expect(shown(preparing)).not.toMatch(SIZE);
    for (const label of SAVE_LABELS) expect(preparing).not.toMatch(button(label));
    const built = saveCard({ save: whole(840_000) });
    expect(shown(built)).not.toContain('Preparing…');
    expect(muted(built)).toContain('840 KB');
  });
});

describe('plural and count group thousands (plan step 3)', () => {
  // plan:152-153 "One exported `count(n)` = `n.toLocaleString('en-GB')`, beside `plural` …
  // `plural` uses it ("1,203 pictures")"; plan:165 "`plural(1203, 'picture')` = "1,203 pictures"
  // and `plural(1, 'card')` = "1 card""; A8 plan:44-47 only counts of 1,000 or more change
  it('plural groups thousands and leaves smaller counts as they were', () => {
    const said = [
      plural(1203, 'picture'),
      plural(1, 'card'),
      plural(0, 'picture'),
      plural(999, 'day'),
      plural(1000, 'card'),
    ];
    expect(said).toEqual(['1,203 pictures', '1 card', '0 pictures', '999 days', '1,000 cards']);
  });

  it.each([
    [0, '0'],
    [1, '1'],
    [999, '999'],
    [1000, '1,000'],
    [1203, '1,203'],
    [1_234_567, '1,234,567'],
  ])('count(%i) is "%s"', (n, want) => {
    expect(count(n)).toBe(want);
  });
});
