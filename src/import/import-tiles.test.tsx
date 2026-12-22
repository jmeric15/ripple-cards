import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { decls, parse, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { buttons, byClass, classes, elements, inside, text } from '../today/testVnodes';
import { ImportView } from './ImportScreen';
import type { ImportResult } from './runImport';

// Acceptance, plan step 1. request.md:132 "its summary as tiles and the 'not in this file' list
// collapsed"; request.md:134 "The summary is a bulleted list. Forty-one 'not in this file' names
// run down the page before the Archive button." Classes, the h3 and "Show N cards": plan step 1.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const stored = (front: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'x', tags: [], archived: false, createdAt: 1 },
});
const result = (missing: string[]): ImportResult => ({
  summary: { added: 2, updated: 1, unchanged: 4, missing: missing.map(stored) },
  ...{ skipped: [], duplicates: [], fallback: false },
});
type Props = Parameters<typeof ImportView>[0];
const view = (missing: string[], overrides: Partial<Props> = {}): ComponentChildren =>
  ImportView({
    ...{ installed: true, state: { status: 'done', source: 'file', result: result(missing) } },
    ...{
      onPick: () => {},
      onPaste: () => {},
      onAddDeck: () => {},
      onArchive: () => {},
      onRetry: () => {},
      onDone: () => {},
    },
    ...overrides,
  });
const details = (tree: ComponentChildren) => elements(tree).filter((el) => el.type === 'details');

describe('Import summary as tiles', () => {
  // request.md:132 "summary as tiles"; plan step 1: ul.stat-tiles.import-counts[role=status] of
  // three li.stat-tile, value then label, inside a section.card.import-card
  it('shows Added, Updated and Unchanged as three tiles, each a value and a label', () => {
    const tree = view([]);
    const [list] = byClass(tree, 'import-counts');
    expect(list?.type).toBe('ul');
    expect(classes(list)).toContain('stat-tiles');
    expect(list.props.role).toBe('status');
    const tiles = byClass(list.props.children, 'stat-tile');
    const read = (cls: string) => tiles.map((t) => text(byClass(t.props.children, cls)[0]));
    expect(tiles.map((t) => t.type)).toEqual(['li', 'li', 'li']);
    expect(read('stat-tile__value')).toEqual(['2', '1', '4']);
    expect(read('stat-tile__label')).toEqual(['Added', 'Updated', 'Unchanged']);
    // Matched by content: each byClass call re-expands Report, so vnode identity differs per call.
    const card = byClass(tree, 'import-card').find(
      (c) => byClass(c.props.children, 'import-counts').length > 0,
    );
    expect(classes(card!)).toContain('card');
  });

  // plan step 1: a ul of tiles loses the browser's list indent and bullets
  it('resets .stat-tiles as a list', () => {
    expect(values(APP, '.stat-tiles', 'list-style')).toContain('none');
    expect(values(APP, '.stat-tiles', 'padding')).toContain('0');
    expect(values(APP, '.stat-tiles', 'margin')).toContain('0');
  });
});

describe('Import "Not in this file" collapsed', () => {
  // request.md:132 "the 'not in this file' list collapsed"; plan step 1: h3 kept, then a closed
  // details.import-missing whose summary reads "Show N cards" and holds the fronts
  it('keeps the heading and puts the fronts in a closed details', () => {
    const tree = view(['gato', 'perro']);
    const heading = elements(tree).find(
      (el) => el.type === 'h3' && text(el).trim() === 'Not in this file',
    );
    expect(heading).toBeDefined();
    const [box] = details(tree);
    expect(classes(box)).toContain('import-missing');
    expect(box.props.open).toBeFalsy();
    const summary = elements(box.props.children).find((el) => el.type === 'summary');
    expect(text(summary).trim()).toBe('Show 2 cards');
    const fronts = elements(box.props.children)
      .filter((el) => el.type === 'li')
      .map(text);
    expect(fronts).toEqual(['gato', 'perro']);
  });

  // plan step 1: "Show N cards" (plural)
  it('says "Show 1 card" for one missing card', () => {
    const summary = elements(details(view(['gato']))[0]).find((el) => el.type === 'summary');
    expect(text(summary).trim()).toBe('Show 1 card');
  });

  // request.md:134 names "before the Archive button"; plan step 1: the typo note and Archive stay
  // outside the details, always visible; Archive becomes btn--secondary btn--block
  it('keeps the typo note and a full-width Archive button outside the details', () => {
    const tree = view(['gato', 'perro']);
    const [box] = details(tree);
    const archive = buttons(tree).find((b) => /^Archive these 2 cards$/.test(text(b).trim()));
    expect(archive).toBeDefined();
    expect(classes(archive!)).toEqual(expect.arrayContaining(['btn--secondary', 'btn--block']));
    expect(inside(box, archive!)).toBe(false);
    const note = elements(tree).find((el) => /Fixed a typo/.test(text(el)) && el.type === 'p');
    expect(note && inside(box, note)).toBe(false);
  });

  it('shows "Archived N cards" outside the details', () => {
    const tree = view(['gato', 'perro'], { archivedCount: 2 });
    const [box] = details(tree);
    const done = elements(tree).find((el) => el.type === 'p' && text(el) === 'Archived 2 cards');
    expect(done).toBeDefined();
    expect(inside(box, done!)).toBe(false);
  });

  // plan step 1: the native marker hidden (the CSS chevron replaces it) and a 44px tap row
  it('hides the native disclosure marker and gives the summary a 44px row', () => {
    const onSummary = (s: string) => s.includes('.import-missing') && s.includes('summary');
    const props = decls(APP, onSummary);
    expect(props).toContainEqual(['list-style', 'none']);
    expect(
      decls(APP, (s) => onSummary(s) && s.includes('::-webkit-details-marker')),
    ).toContainEqual(['display', 'none']);
    const height = props.find(([p]) => p === 'min-height')?.[1] ?? '';
    expect(['44px', '2.75rem']).toContain(height);
  });
});
