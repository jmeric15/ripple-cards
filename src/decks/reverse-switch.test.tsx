import type { VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renameDeckAction } from '../cards/cardActions';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from '../settings/settings';
import type { StoredCard } from '../storage/db';
import { elements, text, type ElementNode } from '../today/testVnodes';
import { WordListScreen } from '../words/WordList';
import { listFocus } from '../words/words';
import { DecksView } from './DecksScreen';

// M11 9.1e: the Back to front switch on each deck row, its note, status line, focus and saving.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0 }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = (make: () => unknown) => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = make();
    return i;
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const i = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        hooks.slots[i] =
          typeof next === 'function' ? (next as (v: unknown) => unknown)(hooks.slots[i]) : next;
      };
      return [hooks.slots[i], set];
    },
    useRef: (init: unknown) => hooks.slots[slot(() => ({ current: init }))],
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});

vi.mock('../cards/cardActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardActions')>()),
  renameDeckAction: vi.fn(),
}));
vi.mock('../today/todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../today/todayActions')>()),
  pauseChanged: vi.fn(async () => ({ ok: true })),
}));

type Props = Parameters<typeof DecksView>[0];
const card = (front: string, deck?: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...(deck ? { deck } : {}),
});
const CARDS = [card('uno', 'Spanish verbs'), card('mine'), card('un', 'French')];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop, onShare: noop },
  ...{ reverse: [], newPerDay: 10, onReverse: noop, ...over },
});
const label = (el: ElementNode) => el.props['aria-label'];
const press = (el: ElementNode | undefined) => (el?.props.onClick as (() => void) | undefined)?.();
const switchOf = (els: ElementNode[], deck: string) =>
  els.find((el) => label(el) === `Back to front for ${deck}`);
const status = (els: ElementNode[]) => text(els.find((el) => el.props.role === 'status')).trim();
const NOTE =
  "Words you've met here also come back to front, new ones once every word not yet met, in all your decks, has come up. In time, about doubles this deck's reviews.";

describe('the Back to front switch on the Decks screen', () => {
  it('is on each row, beside its visible label, on only for a listed deck (any case)', () => {
    const els = elements(DecksView(props({ reverse: ['spanish VERBS'] })));
    expect(
      ['My words', 'French', 'Spanish verbs'].map((d) => switchOf(els, d)?.props['aria-checked']),
    ).toEqual([false, false, true]);
    expect(
      els.filter((el) => el.props.class === 'deck-row__reverse').map((el) => text(el).trim()),
    ).toEqual(Array(3).fill('Back to front'));
  });

  it('when on, says what it does under the row, read by VoiceOver with the switch', () => {
    const els = elements(DecksView(props({ reverse: ['Spanish verbs'] })));
    const notes = els.filter((el) => el.props.class === 'deck-row__note muted');
    expect(notes.map((el) => text(el).trim())).toEqual([NOTE]);
    // The id is one token though the deck's name has a space.
    const id = switchOf(els, 'Spanish verbs')?.props['aria-describedby'];
    expect(id).toMatch(/^\S+$/);
    expect(notes[0].props.id).toBe(id);
    expect(switchOf(els, 'French')?.props['aria-describedby']).toBeUndefined();
    const count = els.find((el) => text(el).trim() === '1 word · Back to front');
    expect(count).toBeDefined();
  });

  it('at New cards per day 0 says no new back-to-front cards join', () => {
    const els = elements(DecksView(props({ reverse: ['French'], newPerDay: 0 })));
    const note = els.find((el) => el.props.class === 'deck-row__note muted');
    expect(text(note).trim()).toBe('New cards per day is 0, so no new back-to-front cards join.');
    const on = elements(
      DecksView(props({ reverse: ['French'], newPerDay: 0, lastReverse: 'French' })),
    );
    expect(status(on)).toBe('Back to front on for French.'); // no promise of more reviews at 0
  });

  it('reports a tap, and the status line says the cost when switched on', () => {
    const onReverse = vi.fn();
    press(switchOf(elements(DecksView(props({ onReverse }))), 'French'));
    expect(onReverse.mock.calls).toEqual([['French']]);
    const on = elements(DecksView(props({ reverse: ['French'], lastReverse: 'French' })));
    expect(status(on)).toBe('Back to front on for French. In time, about doubles its reviews.');
    const off = elements(DecksView(props({ lastReverse: 'French' })));
    expect(status(off)).toBe('Back to front off for French.');
  });

  it('keeps focus on the switch pressed', () => {
    const focus = listFocus({ decks: { draft: '', lastReverse: 'Spanish verbs' } });
    expect(focus).toEqual({
      key: 'reverse|Spanish verbs',
      selector: '[data-focus="reverse"][data-deck="Spanish verbs"]',
    });
  });
});

describe('WordListScreen saves the Back to front switch', () => {
  type ScreenProps = Parameters<typeof WordListScreen>[0];
  const screen = { cards: CARDS, day: undefined, now: 1, onBack: noop, onEdited: noop };
  const render = () => {
    hooks.i = 0;
    return (WordListScreen as (p: ScreenProps) => VNode)(screen);
  };
  const tap = (name: string) => {
    const button = elements(render()).find((el) => label(el) === name || text(el).trim() === name);
    if (!button) throw new Error(`no ${name} button`);
    press(button);
  };
  beforeEach(() => {
    hooks.slots = [];
    const map = new Map([['ripple.settings', JSON.stringify(DEFAULT_SETTINGS)]]);
    const getItem = (key: string) => map.get(key) ?? null;
    vi.stubGlobal('localStorage', { getItem, setItem: (k: string, v: string) => map.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saves the deck to Settings, then off again; a pause status gives way to it', () => {
    tap('Decks');
    tap('Pause French');
    tap('Back to front for Spanish verbs');
    expect(readSettings().reverseDecks).toEqual(['Spanish verbs']);
    const els = elements(render());
    expect(switchOf(els, 'Spanish verbs')?.props['aria-checked']).toBe(true);
    expect(status(els)).toBe(
      'Back to front on for Spanish verbs. In time, about doubles its reviews.',
    );
    tap('Back to front for Spanish verbs');
    expect(readSettings().reverseDecks).toEqual([]);
    expect(readSettings().pausedDecks).toEqual(['French']);
  });

  it('a pause after it takes the status line and focus back', () => {
    tap('Decks');
    tap('Back to front for French');
    tap('Pause French');
    const els = elements(render());
    expect(status(els)).toBe('Paused French.');
    const view = hooks.slots.find((v) => typeof v === 'object' && v !== null && 'decks' in v);
    expect(view).toMatchObject({ decks: { lastPause: { kind: 'toggle', deck: 'French' } } });
    expect((view as { decks: object }).decks).not.toHaveProperty('lastReverse');
  });

  it('a renamed deck keeps its switch on under the new name', async () => {
    vi.mocked(renameDeckAction).mockImplementation(async () => {
      // As storage does: the setting follows the rename.
      saveSettings({ ...readSettings(), reverseDecks: ['Español'] });
      return { ok: true, cards: [{ ...CARDS[0], deck: 'Español' }] };
    });
    tap('Decks');
    tap('Back to front for Spanish verbs');
    tap('Rename Spanish verbs');
    const field = elements(render()).find((el) => el.type === 'input');
    (field?.props.onInput as (e: unknown) => void)({ currentTarget: { value: 'Español' } });
    tap('Save');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(switchOf(elements(render()), 'Español')?.props['aria-checked']).toBe(true);
  });
});
