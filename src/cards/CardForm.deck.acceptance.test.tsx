import { describe, expect, it, vi } from 'vitest';
import { DeckField } from '../decks/DeckChips';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { CardFormView } from './CardForm';

// Acceptance, 8.5 plan step 2 (card form Deck field; v2 C1-C3, N4: DeckField, no <select>).
// request.md:54 "Card form Deck … (existing decks + New deck…), which moves a word";
// request.md:58 (F7) "Add a word into a paused deck notes \"This deck is paused\"";
// request.md:60-61 read pausedDecks with isPausedDeck; request.md:62 "Reuse DeckChip for any deck
// choice (8.5's card form / paste deck field)".
type Props = Parameters<typeof CardFormView>[0];
type FieldProps = Parameters<typeof DeckField>[0];
const noop = () => {};
const FIELDS = { front: 'perro', back: 'dog', example: '', notes: '' };
const DECKS = ['My words', 'Spanish'];
const RULE = 'A deck name has 1 to 40 characters, and no / \\ or :';
const props = (over: Partial<Props> = {}): Props => ({
  ...{ heading: 'Add a word', fields: FIELDS, onField: noop, onSave: noop, onCancel: noop },
  ...{ busy: false },
  ...over,
});
const form = (over: Partial<Props> = {}) => CardFormView(props(over));
const field = (over: Partial<FieldProps> = {}) =>
  DeckField({ value: 'My words', decks: DECKS, busy: false, onInput: noop, ...over });
/** The input a label whose text starts with "Deck" names, by wrapping it or by `for`. */
const deckInput = (root: unknown) => {
  const els = elements(root as never);
  const label = els.find((el) => el.type === 'label' && /^Deck\b/.test(text(el).trim()));
  if (!label) return undefined;
  const wrapped = elements(label.props.children).find((el) => el.type === 'input');
  const id = label.props.for ?? label.props.htmlFor;
  return wrapped ?? els.find((el) => el.type === 'input' && id && el.props.id === id);
};
const type = (input: ElementNode | undefined, value: string) =>
  (input?.props.onInput as (e: { currentTarget: { value: string } }) => void)({
    currentTarget: { value },
  });
const button = (root: unknown, label: string) =>
  buttons(root as never).find((b) => text(b).trim() === label);
const alerts = (root: unknown) =>
  elements(root as never)
    .filter((el) => el.props.role === 'alert')
    .map((el) => text(el).trim());

describe('DeckField (8.5 step 2, plan v2 C2)', () => {
  // request.md:54 the deck as a field; request.md:35 "you can rename it" — a typed name
  it('is a labelled Deck text field holding the value and reporting what is typed', () => {
    const onInput = vi.fn();
    const input = deckInput(field({ value: 'Spanish', onInput }));
    expect(input?.props.value).toBe('Spanish');
    type(input, 'French');
    expect(onInput).toHaveBeenCalledWith('French');
  });

  // request.md:54 "existing decks"; request.md:62 "Reuse DeckChip for any deck choice"
  it('offers each existing deck as a chip that fills the field, pressed when it matches', () => {
    const onInput = vi.fn();
    const root = field({ value: 'spanish', onInput });
    expect(button(root, 'Spanish')?.props).toMatchObject({ 'aria-pressed': true });
    expect(button(root, 'My words')?.props).toMatchObject({ 'aria-pressed': false });
    button(root, 'My words')?.props.onClick?.();
    expect(onInput).toHaveBeenCalledWith('My words');
  });

  // request.md:54 + the 8.1 deck name rule, worded as Import says it
  it('says the deck rule only for a name that is not allowed', () => {
    expect(alerts(field({ value: 'a/b' }))).toEqual([RULE]);
    expect(alerts(field({ value: 'Spanish' }))).toEqual([]);
  });
});

describe('Card form: Deck field (8.5 step 2)', () => {
  // request.md:54 the card form has a Deck field, on add and on edit
  it.each(['Add a word', 'Edit word'])('%s shows the Deck field with the deck', (heading) => {
    expect(deckInput(form({ heading, deck: 'Spanish', decks: DECKS }))?.props.value).toBe(
      'Spanish',
    );
  });

  // request.md:10, 31 the default deck is My words (plan N4: deck left out shows My words)
  it('shows My words when no deck is given', () => {
    expect(deckInput(form())?.props.value).toBe('My words');
  });

  // request.md:54 "existing decks", which moves a word; request.md:62 via DeckChip
  it('chooses an existing deck by chip, or a new one by typing', () => {
    const onDeck = vi.fn();
    const root = form({ deck: 'My words', decks: DECKS, onDeck });
    button(root, 'Spanish')?.props.onClick?.();
    expect(onDeck).toHaveBeenLastCalledWith('Spanish');
    type(deckInput(root), 'French');
    expect(onDeck).toHaveBeenLastCalledWith('French');
  });

  // request.md:58 (F7) "notes \"This deck is paused\""; request.md:61 isPausedDeck (by deckKey)
  it('notes "This deck is paused" when the chosen deck is paused', () => {
    const root = form({ deck: 'spanish ', decks: DECKS, paused: ['Spanish'] });
    expect(text(root)).toContain('This deck is paused');
  });

  // request.md:58 the note is about the chosen deck only
  it.each([
    ['nothing is paused', 'Spanish', []],
    ['another deck is paused', 'My words', ['Spanish']],
  ])('has no paused note when %s', (_, deck, paused) => {
    expect(text(form({ deck, decks: DECKS, paused }))).not.toContain('This deck is paused');
  });

  // request.md:54 + the 8.1 deck name rule: a word can't be saved into a name that isn't allowed
  it('says the deck rule and disables Save for a deck name that is not allowed', () => {
    const root = form({ deck: 'a/b', decks: DECKS });
    expect(alerts(root)).toContain(RULE);
    expect(button(root, 'Save')?.props.disabled).toBe(true);
    expect(button(form({ deck: 'Spanish', decks: DECKS }), 'Save')?.props.disabled).toBe(false);
  });
});
