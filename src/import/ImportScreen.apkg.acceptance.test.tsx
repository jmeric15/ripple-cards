import { describe, expect, it, vi } from 'vitest';
import { buttons, elements, text } from '../today/testVnodes';
import { ImportView } from './ImportScreen';

// Acceptance, 19.2 plan v3 Step 2 (the screen). milestone:N = .git/ripple-m17-20-plan.md line N;
// plan:N = the part plan v3. The props `reading` (plan:97) and `onSwap` (the Swap button's action,
// plan:101 "calls swapSides") are this suite's names (index.md). Gate 1.N = request.md's Gate 1
// item N (request.md:101-125).
type Props = Parameters<typeof ImportView>[0];
const noop = () => {};
const view = (state: object, over: Record<string, unknown> = {}) =>
  ImportView({
    ...{ installed: true, state, onPick: noop, onPaste: noop, onAddDeck: noop, onArchive: noop },
    ...{ onRetry: noop, onDone: noop, onDeckInput: noop, onImport: noop, onCancel: noop },
    ...over,
  } as unknown as Props);
const IDLE = { status: 'idle' };
const isFileInput = (el: { type: unknown; props: Record<string, unknown> }) =>
  el.type === 'input' && el.props.type === 'file';

describe('the picker (plan Step 2.1)', () => {
  // milestone:352 "Import's picker also takes `.apkg`"
  it('lets an .apkg be picked', () => {
    const input = elements(view(IDLE)).find(isFileInput);
    expect(String(input?.props.accept).split(',')).toContain('.apkg');
  });

  // Gate 1.10 (request.md:116-117) the hint's wording
  it('says what files it takes', () => {
    expect(text(view(IDLE))).toContain(
      'A .csv, .tsv or .txt file with front and back columns, or an Anki deck (.apkg); example, ' +
        'notes, tags and id are optional.',
    );
  });

  // milestone:364 'A big deck shows "Reading…"'
  it('says Reading… while a picked file is read', () => {
    const picker = elements(view(IDLE, { busy: true, reading: true })).find(
      (el) => el.type === 'label' && elements(el.props.children).some(isFileInput),
    );
    expect(text(picker).trim()).toBe('Reading…');
  });
});

const word = (front: string, back: string, line: number) => ({ front, back, tags: [], line });
const WORDS = [
  ...[word('привет', 'hello', 1), word('кошка', 'cat', 2)],
  ...[word('собака', 'dog', 3), word('дом', 'house', 4)],
];
const ankiStep = (cards: object[], swapped = false) => ({
  status: 'deck',
  read: {
    ...{ fileName: 'Russian.apkg', cards, skipped: [], duplicates: [], fallback: false },
    ...{ suggested: 'Russian · Basics', decks: [] },
    anki: { notes: [], swapped, cloze: 0, sounds: 0 },
  },
});
// Gate 1.15 (request.md:125) "front – back" as the plan words it
const pair = (front: string, back: string) => `${front} – ${back}`;
const SWAP = 'Swap front and back';

describe('the deck step for an Anki deck (plan Step 2.2)', () => {
  // milestone:359 "The deck step shows the first three words as they'll import"
  it('shows the first three words, front then back', () => {
    const shown = text(view(ankiStep(WORDS)));
    expect(shown).toContain(pair('привет', 'hello'));
    expect(shown).toContain(pair('кошка', 'cat'));
    expect(shown).toContain(pair('собака', 'dog'));
    expect(shown).not.toContain('дом');
  });

  // Gate 1.9 (request.md:115) the preview and Swap are for Anki decks only
  it('shows neither for a CSV', () => {
    const csv = { status: 'deck', read: { ...ankiStep(WORDS).read, anki: undefined } };
    expect(text(view(csv))).not.toContain(pair('привет', 'hello'));
    expect(buttons(view(csv)).some((b) => text(b).trim() === SWAP)).toBe(false);
  });

  // plan:100 '"and 1,203 more" via `count`'; nothing more to say for 1 to 3 words
  it.each([
    [1, undefined],
    [3, undefined],
    [4, 'and 1 more'],
    [1206, 'and 1,203 more'],
  ])('with %i words, the "more" line is %j', (n, more) => {
    const cards = Array.from({ length: n }, (_, i) => word(`слово${i}`, `word${i}`, i + 1));
    expect(/and [\d,]+ more/.exec(text(view(ankiStep(cards))))?.[0]).toBe(more);
  });

  // milestone:359-360 'with "Swap front and back"'; plan:101 a toggle (`aria-pressed`)
  it.each([false, true])('has a Swap front and back toggle (swapped: %s)', (swapped) => {
    const onSwap = vi.fn();
    const swap = buttons(view(ankiStep(WORDS, swapped), { onSwap })).find(
      (b) => text(b).trim() === SWAP,
    );
    const pressed = (swap?.props as Record<string, unknown> | undefined)?.['aria-pressed'];
    expect(String(pressed)).toBe(String(swapped));
    swap?.props.onClick?.();
    expect(onSwap).toHaveBeenCalledOnce();
  });
});

const SUMMARY = { added: 2, updated: 0, unchanged: 0, missing: [], inOtherDecks: 0 };
const report = (result: object, summary: object | null = SUMMARY) =>
  text(
    view({
      ...{ status: 'done', source: 'file', deck: 'Russian' },
      result: { summary, skipped: [], duplicates: [], fallback: false, ...result },
    }),
  );
const NONE_LEFT_OUT = { cloze: 0, sounds: 0 };

describe('the report for an Anki deck (plan Step 2.3)', () => {
  // milestone:363 'The report says what was left out ("12 cloze notes skipped · sounds removed")'
  it.each([
    [12, 3, '12 cloze notes skipped · sounds removed'],
    [1, 0, '1 cloze note skipped'],
    [0, 2, 'sounds removed'],
    [0, 0, undefined],
  ])('left out %i cloze notes and sounds in %i notes: says %j', (cloze, sounds, line) => {
    const shown = report({ anki: { cloze, sounds } });
    if (line) expect(shown).toContain(line);
    expect(shown.includes('cloze')).toBe(cloze > 0);
    expect(shown.includes('sounds removed')).toBe(sounds > 0);
  });

  // A deck has notes, not lines (plan:105-107): "Note 7" / "notes 3, 9"
  it('names skipped and repeated notes by note, not line', () => {
    const shown = report({
      anki: NONE_LEFT_OUT,
      skipped: [{ line: 7, reason: 'no back' }],
      duplicates: [{ front: 'кот', lines: [3, 9] }],
    });
    expect(shown).toContain('Note 7');
    expect(shown).toContain('notes 3, 9');
    expect(shown).not.toMatch(/\blines?\b/i);
  });

  // milestone:363; plan:107-108 the hint when an Anki deck gives no cards
  it.each([
    ['only cloze notes', { anki: { cloze: 2, sounds: 0 } }, ['2 cloze notes skipped']],
    [
      'only skipped notes',
      { anki: NONE_LEFT_OUT, skipped: [1, 2].map((line) => ({ line, reason: 'no back' })) },
      ['Note 1', 'Note 2'],
    ],
  ])('for a deck of %s, says what was left out and how fields are read', (_, result, lines) => {
    const shown = report(result, null);
    expect(shown).toContain('No cards found in this file.');
    for (const line of lines) expect(shown).toContain(line);
    expect(shown).toMatch(/first field as the front/);
  });
});
