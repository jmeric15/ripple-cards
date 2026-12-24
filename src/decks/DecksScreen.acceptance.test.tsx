import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { WordListView } from '../words/WordList';
import { DecksView } from './DecksScreen';

// Acceptance, plan step 2 (Decks screen, Word list's Decks button). The props are this suite's
// reading of the plan (see index.md).
type Props = Parameters<typeof DecksView>[0];
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const CARDS = [
  card('uno', { deck: 'Spanish' }),
  card('mine'),
  card('also'),
  card('gone', { archived: true }),
  card('un', { deck: 'French', archived: true }),
];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ reverse: [], newPerDay: 10, onReverse: noop }, // + M11 9.1e
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop }, // + M10 8.2b-2
  onShare: noop, // + M10 8.4
  ...over,
});
const all = (over: Partial<Props> = {}) => elements(DecksView(props(over)));
const button = (over: Partial<Props>, label: string) =>
  buttons(DecksView(props(over))).find(
    (b) =>
      (b.props as { 'aria-label'?: string })['aria-label'] === label || text(b).trim() === label,
  );
const field = (els: ElementNode[]) => els.find((el) => el.type === 'input');
const EDITING = { editing: 'Spanish', draft: 'Spanish' };

describe('Decks screen rows (plan step 2)', () => {
  it('is headed "Decks"', () => {
    const h2 = all().find((el) => el.type === 'h2');
    expect(text(h2?.props.children).trim()).toBe('Decks');
  });

  it('has one Rename button per deck, named for it, My words first then by name', () => {
    const labels = buttons(DecksView(props()))
      .map((b) => (b.props as { 'aria-label'?: string })['aria-label'])
      .filter((label) => label?.startsWith('Rename'));
    expect(labels).toEqual(['Rename My words', 'Rename French', 'Rename Spanish']);
  });

  // plan decision: "Word counts count active (unarchived) cards; a deck whose cards are all
  // archived still lists, with "0 words"."
  it.each([
    ['My words', /(^|\D)2 words/],
    ['French', /(^|\D)0 words/],
    ['Spanish', /(^|\D)1 word(?!s)/],
  ])('the %s row shows its active word count', (deck, count) => {
    const els = all();
    const rows = els.filter(
      (el) =>
        text(el).includes(deck) &&
        /\d+ words?/.test(text(el)) &&
        elements(el).some((child) => child.props['aria-label'] === `Rename ${deck}`),
    );
    const row = rows.sort((a, b) => text(a).length - text(b).length)[0];
    expect(text(row)).toMatch(count);
  });

  it('Rename asks to rename that deck', () => {
    const onRename = vi.fn();
    button({ onRename }, 'Rename Spanish')?.props.onClick?.();
    expect(onRename).toHaveBeenCalledWith('Spanish');
  });

  it('shows no name field until a rename is open', () => {
    expect(field(all())).toBeUndefined();
  });
});

describe('Renaming a deck (plan step 2)', () => {
  it('opens a "New name" field holding the draft, with Save and Cancel', () => {
    const els = all(EDITING);
    const input = field(els);
    expect(input?.props.value).toBe('Spanish');
    const label = els.find(
      (el) => el.type === 'label' && elements(el).some((child) => child.type === 'input'),
    );
    expect(String(input?.props['aria-label'] ?? text(label)).trim()).toMatch(/^New name/);
    expect(button(EDITING, 'Save')).toBeDefined();
    expect(button(EDITING, 'Cancel')).toBeDefined();
  });

  it('reports typing, Save and Cancel', () => {
    const [onDraft, onSave, onCancel] = [vi.fn(), vi.fn(), vi.fn()];
    const over = { ...EDITING, onDraft, onSave, onCancel };
    const target = { value: 'Castellano' };
    (field(all(over))?.props.onInput as (e: unknown) => void)({ currentTarget: target, target });
    button(over, 'Save')?.props.onClick?.();
    button(over, 'Cancel')?.props.onClick?.();
    expect(onDraft).toHaveBeenCalledWith('Castellano');
    expect(onSave).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it.each(['', '   ', 'a/b', 'x'.repeat(41)])('disables Save for %j', (draft) => {
    expect(button({ ...EDITING, draft }, 'Save')?.props.disabled).toBe(true);
  });

  it('enables Save for a deck name', () => {
    expect(button({ ...EDITING, draft: 'Castellano' }, 'Save')?.props.disabled).toBeFalsy();
  });

  it('shows a refusal as an alert and keeps the field open', () => {
    const message = 'A deck called French already exists';
    const els = all({ ...EDITING, draft: 'french', refusal: message });
    const alert = els.find((el) => el.props.role === 'alert');
    expect(text(alert).trim()).toBe(message);
    expect(field(els)).toBeDefined();
  });

  it('says what was renamed', () => {
    const text_ = text(DecksView(props({ renamed: { from: 'Spanish', to: 'Castellano' } })));
    expect(text_).toContain('Renamed Spanish to Castellano.');
  });

  it('Back returns to the Word list', () => {
    const onBack = vi.fn();
    button({ onBack }, 'Back')?.props.onClick?.();
    expect(onBack).toHaveBeenCalledOnce();
  });
});

describe('Word list Decks button (plan step 2)', () => {
  type ListProps = Parameters<typeof WordListView>[0];
  const list = (onDecks = noop) =>
    WordListView({
      ...{ cards: CARDS, day: undefined, now: 0, query: '', onQuery: noop, onEdit: noop },
      ...{ onUndo: noop, onUnarchive: noop, onBack: noop, onDecks },
    } as ListProps);

  it('sits under Search as a secondary button', () => {
    const els = elements(list());
    const decks = els.findIndex((el) => el.type === 'button' && text(el).trim() === 'Decks');
    const search = els.findIndex((el) => el.type === 'input' && el.props.type === 'search');
    const firstWord = els.findIndex((el) => el.props['data-focus'] === 'word');
    expect(decks).toBeGreaterThan(search);
    expect(decks).toBeLessThan(firstWord);
    expect(classes(els[decks])).toContain('btn--secondary');
  });

  it('opens the Decks screen through onDecks', () => {
    const onDecks = vi.fn();
    buttons(list(onDecks))
      .find((b) => text(b).trim() === 'Decks')
      ?.props.onClick?.();
    expect(onDecks).toHaveBeenCalledOnce();
  });
});
