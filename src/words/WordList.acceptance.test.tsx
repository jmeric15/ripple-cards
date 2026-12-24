import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { buttons, elements, inside, text, type ElementNode } from '../today/testVnodes';
import { WordListView } from './WordList';
import { listFocus } from './words';

// Acceptance, plan step 4 ("### 4. The Word list screen"). request.md "This PR": "Search, then each
// word with its next review date. Tap a word to edit it. Archive and unarchive from here. Archive
// comes with an undo toast." The props are this suite's reading of the plan (see index.md).
type Props = Parameters<typeof WordListView>[0];
const NOW = Date.UTC(2026, 11, 22, 10);
const card = (front: string, back: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back, tags: [], archived: false, createdAt: 5 },
  ...extra,
});
const PERRO = card('perro', 'dog');
const CAFE = card('café', 'coffee');
const CASA = card('casa', 'house', { archived: true });
const DAY: DayRecord = { day: '2026-12-22', reviews: [], newCards: [PERRO.key], answered: {} };
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: [PERRO, CAFE, CASA], day: DAY, now: NOW, query: '', onQuery: noop },
  ...{ onEdit: noop, onUndo: noop, onUnarchive: noop, onBack: noop },
  onDecks: noop, // M10 8.2a: the Word list's Decks button
  ...over,
});
const all = (over: Partial<Props> = {}) => elements(WordListView(props(over)));
const rows = (over: Partial<Props> = {}) =>
  all(over).filter((el) => el.props['data-focus'] === 'word');
const status = (over: Partial<Props> = {}) => all(over).find((el) => el.props.role === 'status');
const button = (over: Partial<Props>, label: string) =>
  buttons(WordListView(props(over))).find((b) => text(b).trim() === label);
const searchField = (els: ElementNode[]) =>
  els.find((el) => el.type === 'input' && el.props.type === 'search');
/** The elements an attribute-only selector like `[a="x"][b="y\"z"]` matches. */
const matching = (els: ElementNode[], selector: string) => {
  const attrs = [...selector.matchAll(/\[([\w-]+)="((?:[^"\\]|\\.)*)"\]/g)].map(
    ([, name, value]) => [name, value.replace(/\\(.)/g, '$1')] as const,
  );
  return els.filter((el) => attrs.every(([name, value]) => el.props[name] === value));
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/London');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Word list layout (plan step 4)', () => {
  it('is headed by a focusable h2 "Word list"', () => {
    const h2 = all().find((el) => el.type === 'h2');
    expect(text(h2?.props.children).trim()).toBe('Word list');
    expect(h2?.props['data-focus']).toBe('screen');
  });

  // plan step 4 'a labelled search field ("Search", type="search", 20 px, autocapitalize/autocorrect off)'
  it('has a search field labelled Search, with no auto-capital or autocorrect', () => {
    const els = all();
    const field = searchField(els);
    expect(field, 'an <input type="search">').toBeDefined();
    const label = els.find(
      (el) =>
        el.type === 'label' &&
        (inside(el, field!) || (field!.props.id !== undefined && el.props.for === field!.props.id)),
    );
    const name = String(field!.props['aria-label'] ?? text(label?.props.children)).trim();
    expect(name).toMatch(/^Search/);
    expect(field!.props.autocapitalize).toBe('off');
    expect(field!.props.autocorrect).toBe('off');
    // the 20 px rule is the shared .field-input (src/cards/CardForm.acceptance.test.tsx)
    expect(String(field!.props.class)).toMatch(/\bfield-input\b/);
  });

  it('reports what is typed in the search field through onQuery', () => {
    const onQuery = vi.fn();
    const handler = searchField(all({ onQuery }))?.props.onInput as (e: unknown) => void;
    const target = { value: 'caf' };
    handler({ currentTarget: target, target });
    expect(onQuery).toHaveBeenCalledWith('caf');
  });

  // plan step 4: search field, then the toast region, then the words
  it('puts the toast region between the search field and the words', () => {
    const els = all({ toast: { kind: 'archived', key: CASA.key } });
    const at = (found: ElementNode | undefined) => (found ? els.indexOf(found) : -1);
    const region = at(els.find((el) => el.props.role === 'status'));
    expect(at(searchField(els))).toBeGreaterThanOrEqual(0);
    expect(at(searchField(els))).toBeLessThan(region);
    expect(region).toBeLessThan(at(els.find((el) => el.props['data-focus'] === 'word')));
  });

  it('shows each active word, sorted, with its meaning and next review', () => {
    const shown = rows();
    expect(shown.map((row) => row.props['data-key'])).toEqual([CAFE.key, PERRO.key]);
    expect(shown.every((row) => row.type === 'button')).toBe(true);
    const perro = text(shown[1].props.children);
    for (const part of ['perro', 'dog', 'Today']) expect(perro).toContain(part);
    expect(text(shown[0].props.children)).toContain('New');
  });

  it('tapping a word asks to edit it', () => {
    const onEdit = vi.fn();
    const row = rows({ onEdit }).find((el) => el.props['data-key'] === PERRO.key);
    (row?.props.onClick as () => void)();
    expect(onEdit).toHaveBeenCalledWith(PERRO.key);
  });

  it('filters by the query, folding accents', () => {
    expect(rows({ query: 'cafe' }).map((row) => row.props['data-key'])).toEqual([CAFE.key]);
  });

  it('says "No words match" when the search finds nothing', () => {
    expect(text(WordListView(props({ query: 'zzz' })))).toContain('No words match');
    expect(text(WordListView(props()))).not.toContain('No words match');
  });

  it('lists archived words under "Archived (N)", each with Unarchive', () => {
    const onUnarchive = vi.fn();
    const page = text(WordListView(props()));
    expect(page).toContain('Archived (1)');
    expect(page).toContain('casa');
    button({ onUnarchive }, 'Unarchive')?.props.onClick?.();
    expect(onUnarchive).toHaveBeenCalledWith(CASA.key);
    expect(rows().map((row) => row.props['data-key'])).not.toContain(CASA.key);
  });

  // request.md Gate 1, answer 4: shown in place of the active list; Archived still lists matches
  it('says "No words match" when only archived words match, still listing them under Archived', () => {
    const page = text(WordListView(props({ query: 'house' })));
    expect(page).toContain('No words match');
    expect(page).toContain('Archived (1)');
    expect(page).toContain('casa');
    expect(rows({ query: 'house' })).toEqual([]);
  });

  // request.md Gate 1, answer 5: an empty Archived section is hidden
  it('shows no Archived heading when nothing is archived', () => {
    expect(text(WordListView(props({ cards: [PERRO, CAFE] })))).not.toContain('Archived');
  });

  // request.md Gate 1, answer 8: just the word, its meaning and Unarchive
  it('gives an archived word no next-review label', () => {
    const page = text(WordListView(props({ cards: [CASA] })));
    const archivedPart = page.slice(page.indexOf('Archived (1)'));
    expect(archivedPart).toContain('casa');
    expect(archivedPart).toContain('house');
    expect(archivedPart).not.toMatch(/New|Today|Tomorrow|In \d+ days/);
  });

  it('Back calls onBack', () => {
    const onBack = vi.fn();
    button({ onBack }, 'Back')?.props.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('shows a failed storage write', () => {
    expect(text(WordListView(props({ error: "Couldn't archive the word: disk full" })))).toContain(
      'disk full',
    );
  });
});

describe('the undo toast (plan step 4)', () => {
  // "always rendered, a role="status" live region, so iOS announces it when it fills"
  it('is an empty status region with no toast', () => {
    expect(status()).toBeDefined();
    expect(text(status()?.props.children).trim()).toBe('');
  });

  it.each([
    ['archived', 'Archived "perro".', true],
    ['restored', 'Brought back "perro".', false],
  ] as const)('a %s toast reads %j (Undo: %s)', (kind, message, undo) => {
    const region = status({ toast: { kind, key: PERRO.key } })!;
    expect(text(region.props.children)).toContain(message);
    const undoButton = buttons(region.props.children).find((b) => text(b).trim() === 'Undo');
    expect(undoButton !== undefined).toBe(undo);
  });

  it('Undo calls onUndo', () => {
    const onUndo = vi.fn();
    button({ onUndo, toast: { kind: 'archived', key: PERRO.key } }, 'Undo')?.props.onClick?.();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});

describe("listFocus's targets exist in the view (plan steps 2 and 4)", () => {
  it.each([
    ['the heading', {}, {}, 'Word list'],
    ['Undo after Archive', { toast: { kind: 'archived', key: PERRO.key } }, {}, 'Undo'],
    ['the row after Save, Cancel, Undo or Unarchive', { focusWord: PERRO.key }, {}, 'perro'],
  ] as const)('%s', (_, view, over, label) => {
    const toast = 'toast' in view ? view.toast : undefined;
    const found = matching(all({ ...over, toast }), listFocus(view).selector);
    expect(found).toHaveLength(1);
    expect(text(found[0].props.children)).toContain(label);
  });
});
