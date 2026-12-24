import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, readSettings } from '../settings/settings';
import type { DayRecord, StoredCard } from '../storage/db';
import { pauseChanged } from '../today/todayActions';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { WordListScreen } from '../words/WordList';
import { DecksView } from './DecksScreen';

// Acceptance, plan step 2 (Decks screen controls, WordListScreen wiring). plan.md Decisions: switch
// "Pause" (role="switch", aria-checked, aria-label "Pause <deck>"); "Study only this deck"
// (aria-label "Study only <deck>") with 2+ decks; "Study all decks" when any deck is paused;
// "12 words · Paused"; the four status lines; save, then pauseChanged(Date.now(), before, after),
// the day takes result.day, an error shows as the screen's alert. `lastPause` (the action the
// status line reports) is this suite's name (index.md).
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
vi.mock('../today/todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../today/todayActions')>()),
  pauseChanged: vi.fn(),
}));

type Props = Parameters<typeof DecksView>[0];
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const CARDS = [card('uno', { deck: 'Spanish' }), card('mine'), card('un', { deck: 'French' })];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ reverse: [], newPerDay: 10, onReverse: noop }, // + M11 9.1e
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop, onShare: noop, ...over },
});
const label = (el: ElementNode) => el.props['aria-label'];
const byLabel = (tree: ComponentChildren, name: string) =>
  buttons(tree).find((b) => label(b as ElementNode) === name || text(b).trim() === name);
const rowOf = (els: ElementNode[], deck: string) =>
  els
    .filter((el) => elements(el.props.children).some((child) => label(child) === `Rename ${deck}`))
    .sort((a, b) => text(a).length - text(b).length)[0];

describe('Decks screen pause controls (plan step 2)', () => {
  it('each row has a Pause switch named for its deck, on when paused', () => {
    const switches = elements(DecksView(props({ paused: ['Spanish'] }))).filter(
      // 9.1e: each row also has a Back to front switch, tested in reverse-switch.test.tsx.
      (el) => el.props.role === 'switch' && String(label(el)).startsWith('Pause '),
    );
    expect(switches.map((el) => [el.type, label(el), el.props['aria-checked']])).toEqual([
      ['button', 'Pause My words', false],
      ['button', 'Pause French', false],
      ['button', 'Pause Spanish', true],
    ]);
  });

  // Code review r1: the app's Switch, whose knob and fill show on and off (not a plain button).
  it('the Pause switch is the app switch, with a visible Pause label beside it', () => {
    const els = elements(DecksView(props({ paused: ['Spanish'] })));
    const switches = els.filter((el) => el.props.role === 'switch');
    expect(switches.every((el) => el.props.class === 'switch')).toBe(true);
    expect(els.filter((el) => el.props.class === 'deck-row__pause').map((el) => text(el))).toEqual(
      Array(3).fill('Pause'),
    );
  });

  it('the switch, Study only and Study all (shown only when a deck is paused) report', () => {
    expect(byLabel(DecksView(props()), 'Study all decks')).toBeUndefined();
    const [onPause, onOnly, onAll] = [vi.fn(), vi.fn(), vi.fn()];
    const over = { paused: ['French'], onPause, onOnly, onAll };
    byLabel(DecksView(props(over)), 'Pause Spanish')?.props.onClick?.();
    byLabel(DecksView(props(over)), 'Study only Spanish')?.props.onClick?.();
    byLabel(DecksView(props(over)), 'Study all decks')?.props.onClick?.();
    expect(onPause.mock.calls).toEqual([['Spanish']]);
    expect(onOnly.mock.calls).toEqual([['Spanish']]);
    expect(onAll).toHaveBeenCalledOnce();
  });

  it('has "Study only this deck" for each deck with 2 or more, none with one', () => {
    const only = buttons(DecksView(props())).filter((b) => /^Study only/.test(text(b)));
    const names = ['My words', 'French', 'Spanish'].map((deck) => `Study only ${deck}`);
    expect(only.map((b) => label(b as ElementNode))).toEqual(names);
    expect(only.map((b) => text(b).trim())).toEqual(Array(3).fill('Study only this deck'));
    const single = buttons(DecksView(props({ cards: [card('mine')] })));
    expect(single.filter((b) => /Study only/.test(text(b)))).toEqual([]);
  });

  it('a paused row says "Paused" in its count line; others don\'t', () => {
    const els = elements(DecksView(props({ paused: ['Spanish'] })));
    expect(text(rowOf(els, 'Spanish'))).toContain('1 word · Paused');
    expect(text(rowOf(els, 'My words'))).not.toContain('Paused');
  });

  it.each([
    [{ kind: 'toggle', deck: 'Spanish' }, ['Spanish'], 'Paused Spanish.'],
    [{ kind: 'toggle', deck: 'Spanish' }, [], 'Spanish is back in your days.'],
    [{ kind: 'only', deck: 'Spanish' }, ['My words', 'French'], 'Studying only Spanish.'],
    [{ kind: 'all' }, [], 'All decks are back in your days.'],
  ] as const)('status line for %j (paused after: %j)', (lastPause, paused, line) => {
    const els = elements(DecksView(props({ lastPause, paused: [...paused] })));
    expect(text(els.find((el) => el.props.role === 'status')).trim()).toBe(line);
  });
});

describe('WordListScreen saves a pause (plan step 2)', () => {
  const T = Date.UTC(2026, 2, 10, 9);
  type ScreenProps = Parameters<typeof WordListScreen>[0];
  const screen = { cards: CARDS, day: undefined, now: T, onBack: noop, onEdited: noop };
  const render = () => {
    hooks.i = 0;
    return (WordListScreen as (p: ScreenProps) => VNode)(screen);
  };
  const tap = (name: string) => {
    const button = byLabel(render(), name);
    if (!button) throw new Error(`no ${name} button`);
    button.props.onClick?.();
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  beforeEach(() => {
    hooks.slots = [];
    const map = new Map([['ripple.settings', JSON.stringify(DEFAULT_SETTINGS)]]);
    const getItem = (key: string) => map.get(key) ?? null;
    vi.stubGlobal('localStorage', { getItem, setItem: (k: string, v: string) => map.set(k, v) });
    vi.spyOn(Date, 'now').mockReturnValue(T);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('saves, tells today, shows the switch on and its status; the list follows', async () => {
    const day: DayRecord = {
      day: '2026-03-10',
      reviews: [],
      newCards: ['front:mine'],
      answered: {},
    };
    vi.mocked(pauseChanged).mockResolvedValue({ ok: true, day });
    tap('Decks');
    tap('Pause Spanish');
    await tick();
    expect(readSettings().pausedDecks).toEqual(['Spanish']);
    expect(vi.mocked(pauseChanged).mock.calls[0].slice(0, 3)).toEqual([T, [], ['Spanish']]);
    const els = elements(render());
    expect(els.find((el) => label(el) === 'Pause Spanish')?.props['aria-checked']).toBe(true);
    expect(text(els.find((el) => el.props.role === 'status')).trim()).toBe('Paused Spanish.');
    tap('Back');
    const list = elements(render());
    const row = (key: string) => text(list.find((el) => el.props['data-key'] === key));
    expect(row('front:mine')).toContain('Today'); // 'New' without the returned day
    expect(row('front:uno')).toContain('Paused'); // plan: "Paused" in place of its next review
  });

  it("shows pauseChanged's error as an alert and keeps the setting saved", async () => {
    const message = "Couldn't change the paused decks: disk full";
    vi.mocked(pauseChanged).mockResolvedValue({ ok: false, message });
    tap('Decks');
    tap('Pause Spanish');
    await tick();
    const alert = elements(render()).find((el) => el.props.role === 'alert');
    expect(text(alert).trim()).toBe(message);
    expect(readSettings().pausedDecks).toEqual(['Spanish']);
    tap('Back'); // code review r1: the Decks screen's alert stays there
    expect(elements(render()).some((el) => el.props.role === 'alert')).toBe(false);
  });
});
