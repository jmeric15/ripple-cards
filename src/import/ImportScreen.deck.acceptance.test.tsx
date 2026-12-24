import { describe, expect, it, vi } from 'vitest';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { ImportView } from './ImportScreen';

// Acceptance, plan step 2 (the deck step after a file is read). request.md Gate 0 Q2: "The import
// screen offers a new deck named after the file (you can rename it), or any existing deck." The
// props deckName / onDeckInput / onImport / onCancel are this suite's names (see index.md).
type Props = Parameters<typeof ImportView>[0];
const noop = () => {};
const row = (front: string) => ({ front, back: 'b', tags: [], line: 1 });
const READ = {
  ...{ cards: [row('hola'), row('adiós'), row('gato')], skipped: [], duplicates: [] },
  ...{ fallback: false, suggested: 'spanish-a1', decks: ['My words', 'Spanish'] },
};
const props = (over: Partial<Props> = {}): Props =>
  ({
    ...{ installed: true, state: { status: 'deck', read: READ } },
    ...{ onPick: noop, onPaste: noop, onAddDeck: noop, onArchive: noop, onRetry: noop },
    ...{ onDone: noop, onDeckInput: noop, onImport: noop, onCancel: noop },
    ...over,
  }) as Props;
const view = (over: Partial<Props & Record<string, unknown>> = {}) =>
  ImportView(props(over as Partial<Props>));
const all = (over = {}) => elements(view(over));
const button = (over: object, label: string) =>
  buttons(view(over)).find((b) => text(b).trim() === label);
/** The input a label whose text starts with "Deck" names, by wrapping it or by `for`. */
const deckField = (els: ElementNode[]) => {
  const label = els.find((el) => el.type === 'label' && /^Deck\b/.test(text(el).trim()));
  if (!label) return undefined;
  const wrapped = elements(label.props.children).find((el) => el.type === 'input');
  const id = label.props.for ?? label.props.htmlFor;
  return wrapped ?? els.find((el) => el.type === 'input' && id && el.props.id === id);
};
const MESSAGE = 'A deck name has 1 to 40 characters, and no / \\ or :';

describe('Import screen: the deck step (plan step 2)', () => {
  // plan step 2 heading "Add to a deck"; "The file name and word count show above"
  it('is headed "Add to a deck", counts the words and hides the pickers', () => {
    const els = all();
    const heading = els.find(
      (el) => /^h[2-4]$/.test(String(el.type)) && text(el).trim() === 'Add to a deck',
    );
    expect(heading).toBeDefined();
    expect(text(view())).toContain('3 words');
    expect(els.some((el) => el.type === 'input' && el.props.type === 'file')).toBe(false);
    expect(els.some((el) => el.type === 'textarea')).toBe(false);
  });

  // plan step 2 'a text field "Deck" pre-filled with the suggestion'
  it('has a Deck field holding the suggestion, then what was typed', () => {
    expect(deckField(all())?.props.value).toBe('spanish-a1');
    expect(deckField(all({ deckName: 'French' }))?.props.value).toBe('French');
  });

  // plan step 2 '"Your decks" — one button per existing deck that fills the field'
  it('offers a button per existing deck under "Your decks" that fills the field', () => {
    const onDeckInput = vi.fn();
    expect(text(view())).toContain('Your decks');
    expect(button({}, 'My words')).toBeDefined();
    button({ onDeckInput }, 'Spanish')?.props.onClick?.();
    expect(onDeckInput).toHaveBeenCalledWith('Spanish');
  });

  // plan step 2 'an invalid name shows "…" and disables **Import**'
  it.each(['a/b', 'x'.repeat(41)])('refuses %j with the rule and a disabled Import', (deckName) => {
    expect(text(view({ deckName }))).toContain(MESSAGE);
    expect(button({ deckName }, 'Import')?.props.disabled).toBe(true);
  });

  it('disables Import for a blank name, and enables it for a valid one', () => {
    expect(button({ deckName: '   ' }, 'Import')?.props.disabled).toBe(true);
    const valid = button({ deckName: 'French' }, 'Import');
    expect(valid).toBeDefined();
    expect(valid?.props.disabled).toBeFalsy();
    expect(text(view({ deckName: 'French' }))).not.toContain(MESSAGE);
  });

  // plan step 2 '**Import** imports into the field's deck'
  it.each([
    [undefined, 'spanish-a1'],
    ['French', 'French'],
  ])('Import with the field at %j imports into %j', (deckName, expected) => {
    const onImport = vi.fn();
    button({ deckName, onImport }, 'Import')?.props.onClick?.();
    expect(onImport).toHaveBeenCalledWith(expected);
  });

  // plan step 2 '**Cancel** goes back'
  it('Cancel goes back', () => {
    const onCancel = vi.fn();
    button({ onCancel }, 'Cancel')?.props.onClick?.();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
