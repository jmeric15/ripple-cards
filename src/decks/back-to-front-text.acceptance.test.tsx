import type { VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import type { StoredCard } from '../storage/db';
import { elements, text, type ElementNode } from '../today/testVnodes';
import { WordListScreen } from '../words/WordList';
import { DecksView } from './DecksScreen';

// Acceptance, plan step 1: Decks' Back to front text stops reading New cards per day.
// Why: request.md:49-51 (plan gate answer 3) maps New cards per day onto the daily goal, and "a
// stored 0 starts getting new words"; design :43 the goal "replaces New cards per day", :48 "New
// words fill the time left". So no setting will mean "no new words", and plan.md:11-15 says the
// deck note "always says what the switch does and the status line always says the cost".

// WordListScreen keeps its state in hooks: a slot store lets a test re-render it by calling it
// again (the pattern of reverse-switch.test.tsx).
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

type Props = Parameters<typeof DecksView>[0];
const card = (front: string, deck?: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...(deck ? { deck } : {}),
});
const CARDS = [card('uno', 'Spanish verbs'), card('mine'), card('un', 'French')];
const noop = () => {};
// No newPerDay: at base this fails tsc (the prop is required); after step 1 it must compile.
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop, onShare: noop },
  ...{ reverse: [], onReverse: noop, ...over },
});
const label = (el: ElementNode) => el.props['aria-label'];
const status = (els: ElementNode[]) => text(els.find((el) => el.props.role === 'status')).trim();
const notes = (els: ElementNode[]) =>
  els.filter((el) => el.props.class === 'deck-row__note muted').map((el) => text(el).trim());

// The texts that stay. plan.md:14-15 quotes the status line; the note is today's long note
// (DecksScreen.tsx:67, pinned at reverse-switch.test.tsx:62-63), which plan.md:42 keeps as "a
// constant (the long note)".
const NOTE =
  "Words you've met here also come back to front, new ones once every word not yet met, in all your decks, has come up. In time, about doubles this deck's reviews.";
const ON_FRENCH = 'Back to front on for French. In time, about doubles its reviews.';

describe("Decks' Back to front text no longer reads New cards per day (plan step 1)", () => {
  // plan.md:41-42 "Drop newPerDay from DecksViewProps; reverseLine(deck, on) always adds " In
  // time, about doubles its reviews."; reverseNote becomes a constant (the long note)".
  it('needs no New cards per day: a deck switched on shows the long note and the cost', () => {
    const els = elements(DecksView(props({ reverse: ['French'], lastReverse: 'French' })));
    expect(notes(els)).toEqual([NOTE]);
    expect(status(els)).toBe(ON_FRENCH);
  });

  // plan.md:44-45 "DecksView rejecting a newPerDay prop (@ts-expect-error)". vitest doesn't
  // type-check: `npm run build` (tsc covers tests) fails with TS2578 while the prop is accepted.
  // An object literal typed as the props, so the excess property is flagged on its own line.
  it('rejects a newPerDay prop at compile time, and a stale 0 changes no text', () => {
    const stale: Props = {
      cards: CARDS,
      draft: '',
      onRename: noop,
      onDraft: noop,
      onSave: noop,
      onCancel: noop,
      onBack: noop,
      paused: [],
      onPause: noop,
      onOnly: noop,
      onAll: noop,
      onShare: noop,
      reverse: ['French'],
      lastReverse: 'French',
      onReverse: noop,
      // @ts-expect-error DecksView no longer takes New cards per day (plan step 1)
      newPerDay: 0,
    };
    const els = elements(DecksView(stale));
    expect(notes(els)).toEqual([NOTE]);
    expect(status(els)).toBe(ON_FRENCH);
  });
});

describe('Word list → Decks with a stored New cards per day of 0 (plan step 1)', () => {
  // plan.md:16 "The Word list stops reading the setting (it read it only to pass it to Decks)";
  // request.md:50 "a stored 0 starts getting new words", so a stored 0 no longer hides the cost.
  type ScreenProps = Parameters<typeof WordListScreen>[0];
  const screen = { cards: CARDS, day: undefined, now: 1, onBack: noop, onEdited: noop };
  const render = () => {
    hooks.i = 0;
    return (WordListScreen as (p: ScreenProps) => VNode)(screen);
  };
  const tap = (name: string) => {
    const el = elements(render()).find((e) => label(e) === name || text(e).trim() === name);
    if (!el) throw new Error(`no ${name} button`);
    (el.props.onClick as () => void)();
  };
  const store = (reverseDecks: string[]) => {
    const saved = { ...DEFAULT_SETTINGS, newPerDay: 0, reverseDecks };
    const map = new Map([['ripple.settings', JSON.stringify(saved)]]);
    const getItem = (key: string) => map.get(key) ?? null;
    vi.stubGlobal('localStorage', { getItem, setItem: (k: string, v: string) => map.set(k, v) });
  };
  beforeEach(() => {
    hooks.slots = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a deck already back to front shows the long note', () => {
    store(['French']);
    tap('Decks');
    expect(notes(elements(render()))).toEqual([NOTE]);
  });

  it('switching Back to front on, the status line says the cost', () => {
    store([]);
    tap('Decks');
    tap('Back to front for French');
    const els = elements(render());
    expect(status(els)).toBe(ON_FRENCH);
    expect(notes(els)).toEqual([NOTE]);
  });
});
