import { h, type ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { ImportView } from '../import/ImportScreen';
import { parse, values } from '../design/testReading';
import { buttons, byClass, classes, elements, text, type ElementNode } from '../today/testVnodes';
import type { Backup } from './format';
import { BackupView } from './BackupScreen';
import type { RestoreState } from './RestoreSection';

// Acceptance, plan step 4. request.md:132 "Backup as cards. 'Replace everything' becomes a danger
// button"; request.md:133 "Save a backup, the browser-tab note and Restore are three different
// shapes and widths" and a destructive action should look destructive; request.md:135 screen
// titles distinct from the bar. Classes and card layout: plan step 4.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const FILE = new File(['{}'], 'ripple-backup.json', { type: 'application/json' });
const SAVE = { kind: 'whole', file: FILE, pictures: 0 } as const;
const BACKUP = { exportedAt: Date.UTC(2026, 11, 1), cards: [], days: [] } as unknown as Backup;

type Props = Parameters<typeof BackupView>[0];
const view = (overrides: Partial<Props> = {}): ComponentChildren =>
  BackupView({
    ...{ save: SAVE, lastBackupAt: undefined, saving: false, result: undefined },
    ...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} },
    ...{ installed: true, snapshot: undefined, restore: { status: 'idle' } as RestoreState },
    ...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} },
    ...overrides,
  });
const cards = (tree: ComponentChildren) => byClass(tree, 'backup-card');
const heading = (card: ElementNode) =>
  text(elements(card.props.children).find((el) => el.type === 'h3')).trim();
const card = (tree: ComponentChildren, title: string) =>
  cards(tree).find((c) => heading(c) === title)!;
const within = (c: ElementNode) => elements(c.props.children);
const buttonIn = (c: ElementNode, label: string) =>
  buttons(c.props.children).find((b) => text(b).trim() === label);
const alerts = (c: ElementNode) =>
  within(c).filter((el) => (el.props as Record<string, unknown>).role === 'alert');

describe('Backup as cards', () => {
  // plan step 4: h2.screen-title "Backup"; two section.card.backup-card with h3 "Save a backup",
  // "Restore"; Save is btn--block in the first
  it('is a titled screen of a Save card and a Restore card', () => {
    const tree = view();
    const [h2] = elements(tree).filter((el) => el.type === 'h2');
    expect(classes(h2)).toContain('screen-title');
    expect(text(h2).trim()).toBe('Backup');
    expect(cards(tree).map((c) => [c.type, classes(c).includes('card'), heading(c)])).toEqual([
      ['section', true, 'Save a backup'],
      ['section', true, 'Restore'],
    ]);
    expect(classes(buttonIn(card(tree, 'Save a backup'), 'Save a backup')!)).toContain(
      'btn--block',
    );
  });

  // plan step 4: a share error shows in the Save card as p.inline-alert[role=alert], with
  // Download instead (btn--secondary btn--block) there too
  it('keeps a save error and Download instead inside the Save card', () => {
    const save = card(view({ result: { status: 'error', message: 'No share' } }), 'Save a backup');
    expect(
      alerts(save).map((el) => [el.type, classes(el).includes('inline-alert'), text(el)]),
    ).toEqual([['p', true, 'No share']]);
    const download = buttonIn(save, 'Download instead')!;
    expect(classes(download)).toEqual(expect.arrayContaining(['btn--secondary', 'btn--block']));
  });

  // request.md:132–133 + plan step 4: confirm sits in the Restore card (not its own .card);
  // Replace everything is btn--danger btn--block, Cancel btn--ghost btn--block
  it('confirms a restore inside the Restore card with a danger button', () => {
    const tree = view({ restore: { status: 'confirm', backup: BACKUP } });
    const restore = card(tree, 'Restore');
    const replace = buttonIn(restore, 'Replace everything')!;
    expect(classes(replace)).toEqual(expect.arrayContaining(['btn--danger', 'btn--block']));
    expect(classes(buttonIn(restore, 'Cancel')!)).toEqual(
      expect.arrayContaining(['btn--ghost', 'btn--block']),
    );
    cards(tree).forEach((c) =>
      expect(within(c).some((el) => classes(el).includes('card'))).toBe(false),
    );
  });

  // plan step 4: a bad file's message is p.inline-alert[role=alert] inside the Restore card
  it('shows an invalid file as an inline alert in the Restore card', () => {
    const restore = card(
      view({ restore: { status: 'invalid', message: 'Not a backup' } }),
      'Restore',
    );
    expect(alerts(restore).map((el) => [el.type, classes(el), text(el)])).toEqual([
      ['p', expect.arrayContaining(['inline-alert']), 'Not a backup'],
    ]);
  });

  // plan step 4: in a browser tab the note is p.file-picker__note (not a nested card) in the
  // Restore card, above a full-width (btn--block) picker
  it('puts the browser-tab note and a full-width picker in the Restore card', () => {
    const restore = card(view({ installed: false }), 'Restore');
    const [note] = within(restore).filter((el) => classes(el).includes('file-picker__note'));
    expect(note?.type).toBe('p');
    expect(text(note)).toContain('browser tab');
    const picker = within(restore).find(
      (el) => el.type === 'label' && text(el).includes('Restore from a backup'),
    )!;
    expect(classes(picker)).toContain('btn--block');
  });

  // plan step 4: Back is btn--ghost btn--block after the cards, disabled mid-restore
  it.each([
    ['restoring', { status: 'restoring', backup: BACKUP } as RestoreState, true],
    ['idle', { status: 'idle' } as RestoreState, false],
  ])('Back while %s', (_, restore, disabled) => {
    const tree = view({ restore });
    const back = buttons(tree).find((b) => text(b).trim() === 'Back')!;
    expect(classes(back)).toEqual(expect.arrayContaining(['btn--ghost', 'btn--block']));
    expect(Boolean(back.props.disabled)).toBe(disabled);
    cards(tree).forEach((c) => expect(buttonIn(c, 'Back')).toBeUndefined());
  });

  // plan step 4: .inline-alert is danger-soft with danger text
  it('styles the inline alert as danger', () => {
    const fill = [
      ...values(APP, '.inline-alert', 'background'),
      ...values(APP, '.inline-alert', 'background-color'),
    ];
    expect(fill).toContain('var(--color-danger-soft)');
    expect(values(APP, '.inline-alert', 'color').at(-1)).toBe('var(--color-danger)');
  });
});

// plan step 4: Import shows the browser-tab note the same way (a p, no card)
it('Import shows the browser-tab note as a paragraph, not a card', () => {
  const all = elements(h(ImportView, { installed: false, state: { status: 'idle' } } as never));
  const [note] = all.filter((el) => classes(el).includes('file-picker__note'));
  expect(note?.type).toBe('p');
  expect(text(note)).toContain('browser tab');
  // PR 16 puts Import's picker in one card; the note is never a card of its own inside it.
  const cardsHere = all.filter((el) => classes(el).includes('card'));
  expect(
    cardsHere.some((c) => elements(c.props.children).some((el) => classes(el).includes('card'))),
  ).toBe(false);
});
