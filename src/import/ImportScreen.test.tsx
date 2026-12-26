import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ImportView } from './ImportScreen';
import type { ImportResult } from './runImport';

// Sources: plan.md Step 3 (ImportView states, exact strings and render test list); project-plan
// PR 5 (Safari tab message; picker accepts .csv, .tsv and .txt; missing cards offered for archive).
const noop = () => {};
const CARD = { back: 'x', tags: [], archived: false, createdAt: 1 };
const stored = (front: string): StoredCard => ({ ...CARD, key: `front:${front}`, front });
const done = (overrides: Partial<ImportResult> = {}): ImportResult => ({
  summary: { added: 2, updated: 1, unchanged: 4, missing: [stored('gato'), stored('perro')] },
  skipped: [{ line: 3, reason: 'no back' }],
  duplicates: [{ front: 'hola', lines: [4, 7] }],
  fallback: false,
  ...overrides,
});
type Props = Parameters<typeof ImportView>[0];
const render = (props: Partial<Props>) =>
  renderToString(
    <ImportView
      installed
      state={{ status: 'idle' }}
      onPick={noop}
      onPaste={noop}
      onAddDeck={noop}
      onArchive={noop}
      onRetry={noop}
      onDone={noop}
      {...props}
    />,
  );
const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const FILE_INPUT = /<input[^>]*type="file"/;
const count = (n: number, label: string) =>
  new RegExp(`\\b${n}\\s+${label}|${label}\\W*${n}\\b`, 'i');

describe('ImportView', () => {
  // PR 13b plan step 4 (was: no picker in a Safari tab): a browser tab gets the note and the picker
  it('notes a browser tab keeps its own storage, and still offers the picker', () => {
    const html = render({ installed: false });
    expect(textOf(html)).toMatch(/browser tab/);
    expect(textOf(html)).toMatch(/Home Screen/i);
    expect(html).toMatch(FILE_INPUT);
  });

  // plan Step 3: idle → a file input with the accept list, and a line on the columns
  // 19.2 Step 2.1: .apkg added for Anki decks
  it('offers a file picker for .csv, .tsv, .txt and .apkg and names the columns', () => {
    const html = render({});
    const input = /<input[^>]*type="file"[^>]*>/.exec(html)?.[0] ?? '';
    expect(input).toContain(
      'accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values,.apkg"',
    );
    expect(textOf(html)).toMatch(/front.*back/i);
  });

  // plan Step 3: done → counts, skipped rows as "Line N: reason", the repeated-key line, the
  // missing list with "Archive these N cards", and the typo note
  it('shows what the import did', () => {
    const text = textOf(render({ state: { status: 'done', source: 'file', result: done() } }));
    expect(text).toMatch(count(2, 'added'));
    expect(text).toMatch(count(1, 'updated'));
    expect(text).toMatch(count(4, 'unchanged'));
    expect(text).toContain('Line 3: no back');
    expect(text).toContain('"hola" appears on lines 4, 7 — the last one was kept');
    expect(text).toMatch(/gato[\s\S]*perro/);
    expect(text).toContain('Archive these 2 cards');
    expect(text).toContain(
      'Fixed a typo on the front? The corrected card is new; archive the old one here.',
    );
    expect(text).not.toContain('Read as Windows text');
  });

  // plan Step 3: after tapping archive → "Archived N cards"
  it('confirms how many cards were archived', () => {
    const html = render({
      state: { status: 'done', source: 'file', result: done() },
      archivedCount: 2,
    });
    expect(textOf(html)).toContain('Archived 2 cards');
  });

  // plan Step 3: "Read as Windows text" note when `fallback`
  it('notes a file read as Windows text', () => {
    const html = render({
      state: { status: 'done', source: 'file', result: done({ fallback: true }) },
    });
    expect(textOf(html)).toContain('Read as Windows text');
  });

  // plan Step 3: summary null → "No cards found in this file" plus the skipped rows; nothing to
  // archive (plan Step 1: a broken file is never a request to archive)
  it('says no cards were found, lists the skipped rows and offers no archive', () => {
    const result = done({ summary: null, skipped: [{ line: 1, reason: 'no back' }] });
    const text = textOf(render({ state: { status: 'done', source: 'file', result } }));
    expect(text).toContain('No cards found in this file');
    expect(text).toContain('Line 1: no back');
    expect(text).not.toMatch(/Archive these/);
  });

  // plan Step 3: error → the message and "Try again"
  it('shows the error message and Try again', () => {
    const text = textOf(render({ state: { status: 'error', message: 'Disk on fire' } }));
    expect(text).toContain('Disk on fire');
    expect(text).toMatch(/Try again/i);
  });

  // plan Step 3: persistence denied → the eviction warning; not shown otherwise
  it.each([
    ['denied', true],
    ['persisted', false],
  ] as const)('persistence %s → warning shown: %s', (persistence, shown) => {
    const text = textOf(
      render({ state: { status: 'done', source: 'file', result: done() }, persistence }),
    );
    // PR 13b: the browser, not iOS, as import now also runs in desktop browser tabs
    expect(text.includes('Your browser may clear your cards if storage runs low')).toBe(shown);
    // PR 13b: backups exist now (PR 12), so the warning points to them
    if (shown) expect(text).toMatch(/keep your file, or save a backup from Today/);
  });
});

// M5 PR 1: a paste has no file to keep, so the warning offers only the backup
it('tells someone who pasted to save a backup, not to keep a file', () => {
  const text = textOf(
    render({ state: { status: 'done', source: 'paste', result: done() }, persistence: 'denied' }),
  );
  expect(text).toContain(
    'Your browser may clear your cards if storage runs low — save a backup from Today.',
  );
  expect(text).not.toMatch(/keep your file/);
});
