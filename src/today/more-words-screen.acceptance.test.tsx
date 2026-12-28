import type { ComponentChildren } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DECK_SHARE_WORDS } from '../decks/deckCsv';
import type { Schedule } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { AI_REQUEST, MoreWordsScreen, MoreWordsView } from './MoreWords';
import { spoken, text, type ButtonNode, type ElementNode } from './testVnodes';

// Acceptance, M16 16.7 "Add words screen", plan Step 2 (src/today/MoreWords.tsx: MoreWordsView and
// MoreWordsScreen; src/decks/deckCsv.ts: DECK_SHARE_WORDS). plan.md = .git/pr-cycle/feat__add-words/
// plan.r3.md. Sources:
// - milestone plan ripple-m13-16-plan.md:173-177 "<deck> has no new words left. Your reviews carry
//   on either way." Rows: Back to front (opens Decks), Import or paste a list, Starter decks, Add with
//   AI (Share as CSV; ask an AI chat to add words and one short example each …; import the whole file
//   back …; or paste only new words). Footnote as the mock-up.
// - design ripple-m13-16-design.md:68-71 "Back to front, Import or paste a list, Starter decks, Add
//   with AI (Share as CSV, ask an AI chat for words and examples, import the reply). Adding nothing
//   leaves days of reviews only; the streak still counts."
// - plan.md:56-74 (v1 Step 2: Back as Stats', the title, rows as buttons read "name, line", Share
//   straight from the tap, one inline alert, a cancelled share says nothing); :120-134 (v2 F1 the
//   steps, replacing v1's: Copy first, the request in full, Copied / the copy alert, Share per open
//   deck, Import the file and its hints); :141-148 (v2 F10, F12 Back to front's N, F8 open decks =
//   progressDecks(studiable(…)) and DECK_SHARE_WORDS moved); :155-158 (v2 F6 (ii)-(iv), the tests
//   asked for); :167-172 (v3 C1, C2 the hints' wording); :175-177 (v3 N2, N3 My words' line);
//   :188-199 and :205-211 (the interfaces and the exact shown text).
// No DOM: MoreWordsView is called as a function and its vnodes read (testVnodes); MoreWordsScreen
// runs under a stand-in for preact/hooks that keeps its state in slots (as mix-ups-today.acceptance),
// with no effects run. Taps call onClick. `navigator` is stubbed per test (plan.md:196).
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  const state = (init: unknown) => {
    const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
    const set = (next: unknown) => {
      s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
    };
    return [s.v, set];
  };
  return {
    ...real,
    useState: state,
    useReducer: (reducer: (s: unknown, a: unknown) => unknown, init: unknown) => {
      const s = slot(() => init);
      return [s.v, (action: unknown) => void (s.v = reducer(s.v, action))];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});

// --- words: five decks ------------------------------------------------------------------------
const LATER = Date.UTC(2026, 3, 20, 9);
const MET: Schedule = {
  ...{ due: LATER, lastReview: LATER - 30 * 86_400_000, stability: 30, difficulty: 5 },
  ...{ reps: 3, lapses: 0 },
};
const word = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${key}`, front, back: `${key} back`, tags: [], archived: false, createdAt: 1 },
  ...{ schedule: MET, ...extra },
});
// My words: two met words. Spanish (Back to front off): one met, one never answered, one met and
// archived. Russian (Back to front on): two met. Old (paused): one met. Gone: every word archived.
const MINE = [word('kot', 'кот'), word('dom', 'дом')];
const SPANISH = [
  word('uno', 'uno', { deck: 'Spanish' }),
  word('dos', 'dos', { deck: 'Spanish', schedule: undefined }),
  word('tres', 'tres', { deck: 'Spanish', archived: true }),
];
const RUSSIAN = [word('mir', 'мир', { deck: 'Russian' }), word('les', 'лес', { deck: 'Russian' })];
const OLD = [word('viejo', 'viejo', { deck: 'Old' })];
const GONE = [word('zub', 'зуб', { deck: 'Gone', archived: true })];
const ALL = [...MINE, ...SPANISH, ...RUSSIAN, ...OLD, ...GONE];

// --- the shown text (plan.md:205-211, :121-125, :167-172) --------------------------------------
const CARRY_ON = 'Your reviews carry on either way.';
const ROWS = {
  backToFront: 'Back to front',
  importList: 'Import or paste a list',
  starter: 'Starter decks',
  ai: 'Add with AI',
};
const askLine = (n: number) =>
  `Ask your ${n} words the other way round: see the meaning, give the word.`;
const LINES = {
  importList: 'A file, or lines like “кот – cat”.',
  starter: 'Ready-made decks to begin a new topic.',
  ai: 'Share the deck as CSV, ask an AI chat for more words and examples, then import its reply.',
};
const FOOTNOTE =
  'New words still come 5 at a time, inside your daily goal. Add nothing and your days are just ' +
  'reviews: the streak still counts.';
// plan.md:121-125, copied by hand (not read from AI_REQUEST, so a changed constant fails here).
const REQUEST =
  "Add 50 common words that aren't in this file yet. Give each new row an empty id and one short " +
  'example sentence that holds the word exactly as written, with the same letters and case (not as ' +
  "the sentence's first word). Keep the header row and every row as they are, with their ids. Put " +
  'quotes around any cell with a comma. Send it back as a CSV file I can download.';
const COPY_FAILED = "Couldn't copy. Select the text instead.";
const fileHint = (deck: string) =>
  'Save the file the chat sends, tap Import the file and choose it. At Add to a deck, choose ' +
  `${deck}: your words keep their progress and none is offered for archiving.`;
const pasteHint = (deck: string) =>
  "If the chat can't send a file, ask it for just the new words, one per line like “кот – cat” " +
  `(no examples), and paste them at Import or paste a list, choosing ${deck} in its Deck field`;

// --- reading the tree -------------------------------------------------------------------------
const noop = () => {};
type ViewProps = Parameters<typeof MoreWordsView>[0];
const viewProps = (over: Partial<ViewProps> = {}): ViewProps => ({
  ...{ line: 'Spanish has no new words left.', decks: ['Spanish'], backToFront: 3, aiOpen: false },
  ...{ onBack: noop, onDecks: noop, onImport: noop, onToggleAi: noop, onCopy: noop, onShare: noop },
  ...over,
});
const view = (over: Partial<ViewProps> = {}) => MoreWordsView(viewProps(over)) as ComponentChildren;

/** Host elements in document order, function components expanded, `hidden` subtrees left out. */
const seen = (node: ComponentChildren): ElementNode[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(seen);
  const vnode = node as ElementNode;
  if (typeof vnode.type === 'function') {
    return seen((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  if (vnode.props.hidden) return [];
  return [...(typeof vnode.type === 'string' ? [vnode] : []), ...seen(vnode.props.children)];
};
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const BLOCKS = new Set(['p', 'div', 'li', 'ol', 'ul', 'h1', 'h2', 'h3', 'section', 'button']);
const visible = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(visible).join('');
  const vnode = node as ElementNode;
  if (typeof vnode.type === 'function') {
    return visible((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  if (vnode.props.hidden) return '';
  const inner = visible(vnode.props.children);
  return BLOCKS.has(String(vnode.type)) ? ` ${inner} ` : inner;
};
/** The text on screen (hidden subtrees left out), blocks apart, whitespace collapsed. */
const seenText = (tree: ComponentChildren) => flat(visible(tree));
const seenButtons = (tree: ComponentChildren) =>
  seen(tree).filter((el) => el.type === 'button') as unknown as ButtonNode[];
const labelOf = (b: ButtonNode) => flat(text(b));
const button = (tree: ComponentChildren, label: string) =>
  seenButtons(tree).find((b) => labelOf(b) === label);
/** The row whose name is `name` (its text starts with it: name, then its line). */
const row = (tree: ComponentChildren, name: string) =>
  seenButtons(tree).find((b) => labelOf(b).startsWith(name));
const withRole = (tree: ComponentChildren, role: string) =>
  seen(tree)
    .filter((el) => el.props.role === role)
    .map((el) => flat(text(el)))
    .filter(Boolean);
const expanded = (b: ButtonNode | undefined) =>
  String((b as ElementNode | undefined)?.props['aria-expanded']);
const tapButton = (b: ButtonNode | undefined, what: string) => {
  expect(b, what).toBeDefined();
  b!.props.onClick?.();
};

describe('MoreWordsView: the screen (plan v1 Step 2, Interfaces "Exact shown text")', () => {
  // plan.md:57-58 "Back (ghost block button, as Stats), title "Add words" (`screen-title`, focus
  // target), the line + " Your reviews carry on either way."" (every screen title is data-focus
  // "screen"); milestone plan :173-174.
  it('has Back, the title as the focus target, and the line followed by "Your reviews carry on"', () => {
    const onBack = vi.fn();
    const tree = view({ onBack });
    const back = button(tree, 'Back');
    expect(back, 'a Back button').toBeDefined();
    expect(String((back as unknown as ElementNode).props.class)).toMatch(/\bbtn--ghost\b/);
    expect(String((back as unknown as ElementNode).props.class)).toMatch(/\bbtn--block\b/);
    back!.props.onClick?.();
    expect(onBack).toHaveBeenCalledOnce();
    const title = seen(tree).find((el) =>
      String(el.props.class).split(/\s+/).includes('screen-title'),
    );
    expect(title && flat(text(title))).toBe('Add words');
    expect(title?.props['data-focus']).toBe('screen');
    expect(seenText(tree)).toContain(`Spanish has no new words left. ${CARRY_ON}`);
  });

  // plan.md:59-64, :205-209 the four rows in the milestone plan's order (:174-175), each a button
  // VoiceOver reads as one phrase, name then line (v1 "name, line"; v2 F8 a visually hidden
  // separator, as Keep going's tiles, which read " — ").
  it('lists the four rows in order, each one button read as one phrase: name, line', () => {
    const tree = view({ backToFront: 3 });
    const names = seenButtons(tree)
      .map(labelOf)
      .flatMap((label) => Object.values(ROWS).filter((name) => label.startsWith(name)));
    expect(names).toEqual([
      'Back to front',
      'Import or paste a list',
      'Starter decks',
      'Add with AI',
    ]);
    const phrases: [string, string][] = [
      [ROWS.backToFront, askLine(3)],
      [ROWS.importList, LINES.importList],
      [ROWS.starter, LINES.starter],
      [ROWS.ai, LINES.ai],
    ];
    for (const [name, line] of phrases) {
      const voiced = flat(spoken(row(tree, name)));
      expect([`${name}, ${line}`, `${name} — ${line}`], `${name}'s phrase`).toContain(voiced);
    }
  });

  // plan.md:60-64 Back to front → onDecks; Import or paste a list → onImport; Starter decks →
  // onImport ("the Import screen holds the starter decks card"); Add with AI → toggles its steps.
  it('leads each row where the plan says', () => {
    const calls = { onDecks: vi.fn(), onImport: vi.fn(), onToggleAi: vi.fn() };
    const tree = view(calls);
    tapButton(row(tree, ROWS.backToFront), 'Back to front');
    expect(
      [calls.onDecks, calls.onImport, calls.onToggleAi].map((f) => f.mock.calls.length),
    ).toEqual([1, 0, 0]);
    tapButton(row(tree, ROWS.importList), 'Import or paste a list');
    tapButton(row(tree, ROWS.starter), 'Starter decks');
    expect(calls.onImport).toHaveBeenCalledTimes(2);
    tapButton(row(tree, ROWS.ai), 'Add with AI');
    expect([calls.onDecks, calls.onToggleAi].map((f) => f.mock.calls.length)).toEqual([1, 1]);
  });

  // plan.md:50-51 "0 → the row isn't shown: nothing to offer"; :143-144 (v2 F12) "0 → no row".
  it('shows no Back to front row when no word can be asked the other way round (N = 0)', () => {
    const tree = view({ backToFront: 0 });
    expect(row(tree, ROWS.backToFront)).toBeUndefined();
    expect(seenText(tree)).not.toContain('the other way round');
    for (const name of [ROWS.importList, ROWS.starter, ROWS.ai]) {
      expect(row(tree, name), name).toBeDefined();
    }
    expect(flat(text(row(view({ backToFront: 12 }), ROWS.backToFront)))).toContain(askLine(12));
  });

  // plan.md:63-64 "Add with AI … → toggles its steps below (`aria-expanded`)"; v2 F6 (ii).
  it('says whether Add with AI is open (aria-expanded) and shows its steps only when open', () => {
    const closed = view({ aiOpen: false });
    expect(expanded(row(closed, ROWS.ai))).toBe('false');
    for (const label of ['Copy the request', 'Share Spanish as CSV', 'Import the file']) {
      expect(button(closed, label), label).toBeUndefined();
    }
    expect(seenText(closed)).not.toContain(REQUEST);
    const open = view({ aiOpen: true });
    expect(expanded(row(open, ROWS.ai))).toBe('true');
    for (const label of ['Copy the request', 'Share Spanish as CSV', 'Import the file']) {
      expect(button(open, label), label).toBeDefined();
    }
  });

  // plan.md:121 (v2 F1) "1. Copy the request (first: sharing usually jumps into the AI app)", then
  // "2. Share `<deck>` as CSV per open deck", then "3. Import the file → Import screen"; :155 (v2 F6)
  // "one Share button per open deck"; :209 the buttons' text.
  it('orders the steps Copy, one Share button per open deck, Import the file, each doing its job', () => {
    const calls = { onCopy: vi.fn(), onShare: vi.fn(), onImport: vi.fn() };
    const tree = view({ aiOpen: true, decks: ['My words', 'Russian', 'Spanish'], ...calls });
    const steps = seenButtons(tree)
      .map(labelOf)
      .filter((label) => /^(?:Copy the request|Share .+ as CSV|Import the file)$/.test(label));
    expect(steps).toEqual([
      'Copy the request',
      'Share My words as CSV',
      'Share Russian as CSV',
      'Share Spanish as CSV',
      'Import the file',
    ]);
    tapButton(button(tree, 'Copy the request'), 'Copy the request');
    expect(calls.onCopy).toHaveBeenCalledOnce();
    for (const deck of ['Spanish', 'My words']) {
      tapButton(button(tree, `Share ${deck} as CSV`), `Share ${deck} as CSV`);
    }
    expect(calls.onShare.mock.calls).toEqual([['Spanish'], ['My words']]);
    tapButton(button(tree, 'Import the file'), 'Import the file');
    expect(calls.onImport).toHaveBeenCalledOnce();
  });

  // plan.md:121-125 "The request, shown in full: …"; :198 AI_REQUEST "one source for the screen".
  it("shows the plan's request in full, and exports it as AI_REQUEST", () => {
    expect(AI_REQUEST).toBe(REQUEST);
    expect(seenText(view({ aiOpen: true }))).toContain(REQUEST);
  });

  // plan.md:170-172 (v3 C2) the file hint and :167-168 (v3 C1) the paste fallback, under step 3,
  // naming the one open deck.
  it.each(['Spanish', 'My words'])('names the one open deck, %s, in the step hints', (deck) => {
    const shown = seenText(view({ aiOpen: true, decks: [deck] }));
    expect(shown).toContain(fileHint(deck));
    expect(shown).toContain(pasteHint(deck));
  });

  // plan.md:132 (v2 F1) "several: "choose the deck you shared""; :168 (v3 C1) "("the deck you
  // shared" with several open decks)".
  it('says "the deck you shared" in the step hints when several decks are open', () => {
    const shown = seenText(view({ aiOpen: true, decks: ['My words', 'Spanish'] }));
    expect(shown).toContain(fileHint('the deck you shared'));
    expect(shown).toContain(pasteHint('the deck you shared'));
    expect(shown).not.toContain('choose Spanish');
  });

  // plan.md:141-142 (v2 F10) "the Import hint say[s] added words join tomorrow's new words, or today
  // through Keep going's Learn more once the day is done"; :175-176 (v3 N2); :170 (v3 C2) the hints
  // sit on this screen. The wording isn't given, so only its two facts are looked for.
  // LT2b: Keep going's Learn more went, so only tomorrow is named.
  it("says added words join tomorrow's new words", () => {
    const shown = seenText(view({ aiOpen: true }));
    expect(shown).toMatch(/\btomorrow\b/i);
    expect(shown).not.toMatch(/\bKeep going\b|\bLearn (?:5 |N )?more\b/);
  });

  // plan.md:32-33, :73 "Footnote as the mock-up"; :210-211 the exact text.
  it.each([false, true])('shows the mock-up footnote (Add with AI open: %s)', (aiOpen) => {
    expect(seenText(view({ aiOpen }))).toContain(FOOTNOTE);
  });

  // plan.md:126-127 (v2 F1) "Copied → status "Copied"", the copy failure's words; :74 "Share/copy
  // failures show in one inline alert (role=alert)".
  it('shows Copied as a status, and a failure in one alert', () => {
    const copied = view({ aiOpen: true, copied: true });
    expect(withRole(copied, 'status').join(' ')).toMatch(/\bCopied\b/);
    expect(withRole(copied, 'alert')).toEqual([]);
    const failed = view({ aiOpen: true, error: COPY_FAILED });
    expect(withRole(failed, 'alert')).toEqual([COPY_FAILED]);
    expect(seenText(failed)).not.toMatch(/\bCopied\b/);
    const neither = view({ aiOpen: true });
    expect(withRole(neither, 'alert')).toEqual([]);
    expect(seenText(neither)).not.toMatch(/\bCopied\b/);
  });
});

// --- MoreWordsScreen, under the hooks stand-in -------------------------------------------------
type ScreenProps = Parameters<typeof MoreWordsScreen>[0];
const screenProps = (over: Partial<ScreenProps> = {}): ScreenProps => ({
  ...{ cards: ALL, paused: ['Old'], reverseDecks: ['Russian'] },
  ...{ onBack: noop, onDecks: noop, onImport: noop },
  ...over,
});
/** Mounts MoreWordsScreen with its own hook slots; each call renders it again. */
const mount = (props: ScreenProps) => {
  const slots: { v: unknown }[] = [];
  return (): ComponentChildren => {
    Object.assign(hooks, { slots, i: 0, owned: true });
    try {
      return MoreWordsScreen(props) as ComponentChildren;
    } finally {
      hooks.owned = false;
    }
  };
};
type Render = ReturnType<typeof mount>;
const tap = (
  render: Render,
  find: (tree: ComponentChildren) => ButtonNode | undefined,
  what: string,
) => tapButton(find(render()), what);
const openAi = (render: Render) => tap(render, (t) => row(t, ROWS.ai), 'Add with AI');
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
type NodeEvents = Record<'on' | 'off', (event: string, listener: (r: unknown) => void) => void>;
const proc = (globalThis as unknown as { process: NodeEvents }).process;
/** Runs `body`, then fails if it left a promise rejection unhandled. */
const noUnhandled = async (body: () => Promise<void>) => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => void unhandled.push(reason);
  proc.on('unhandledRejection', onUnhandled);
  try {
    await body();
    await tick();
    expect(unhandled).toEqual([]);
  } finally {
    proc.off('unhandledRejection', onUnhandled);
  }
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MoreWordsScreen: the line, Back to front and the decks (plan v2 F8, F9, F12; v3 N3)', () => {
  // plan.md:48-49 (v1 outLine), :138-140 (v2 F9) and :177 (v3 N3): My words → "You have no new
  // words left."; another single deck → "<deck> has no new words left."; several → "Your decks
  // have no new words left."; :145 (v2 F8) open decks = progressDecks(studiable(cards, paused)), so
  // a paused deck and a deck of archived words aren't counted (plan.md:49 "paused decks hold none
  // the day can draw").
  it.each<[string, StoredCard[], string[], string]>([
    ['only My words (Gone archived)', [...MINE, ...GONE], [], 'You have no new words left.'],
    [
      'only Spanish open (Old paused, My words archived)',
      [...SPANISH, ...OLD, word('gato', 'gato', { archived: true })],
      ['Old'],
      'Spanish has no new words left.',
    ],
    ['several open decks', ALL, ['Old'], 'Your decks have no new words left.'],
  ])('says the line for %s', (_, cards, paused, line) => {
    const render = mount(screenProps({ cards, paused, reverseDecks: [] }));
    expect(seenText(render())).toContain(`${line} ${CARRY_ON}`);
  });

  // plan.md:143-144 (v2 F12) "N counts met (scheduled) active forward words in open decks with Back
  // to front off": кот, дом (My words) and uno (Spanish) = 3; not dos (never answered), tres
  // (archived), Russian's two (Back to front on), viejo (Old, paused), зуб (archived).
  it('counts only met, active words in open decks with Back to front off', () => {
    const shown = seenText(mount(screenProps())());
    expect(shown).toContain(askLine(3));
  });

  // plan.md:143-144 "0 → no row": every open deck has Back to front on, or no open word is met.
  it.each<[string, Partial<ScreenProps>]>([
    ['every open deck has Back to front on', { reverseDecks: ['My words', 'Spanish', 'Russian'] }],
    [
      'no word in an open deck has been met',
      { cards: [...SPANISH.slice(1), ...OLD], paused: ['Old'], reverseDecks: [] },
    ],
  ])('shows no Back to front row when %s', (_, over) => {
    const tree = mount(screenProps(over))();
    expect(row(tree, ROWS.backToFront)).toBeUndefined();
    expect(row(tree, ROWS.importList)).toBeDefined();
  });

  // plan.md:52-53 the share buttons' decks, "in Decks order"; :145 (v2 F8) progressDecks(studiable(
  // …)); :155 (v2 F6) "one Share button per open deck": none for Old (paused) or Gone (archived).
  it('offers one Share button per open deck, in Decks order', () => {
    const render = mount(screenProps());
    openAi(render);
    const shares = seenButtons(render())
      .map(labelOf)
      .filter((label) => /^Share .+ as CSV$/.test(label));
    expect(shares).toEqual([
      'Share My words as CSV',
      'Share Russian as CSV',
      'Share Spanish as CSV',
    ]);
  });

  // plan.md:63-64 toggles its steps (`aria-expanded`); :194 the screen holds aiOpen.
  it('opens and closes Add with AI on each tap, saying so with aria-expanded', () => {
    const render = mount(screenProps());
    expect(expanded(row(render(), ROWS.ai))).toBe('false');
    expect(button(render(), 'Copy the request')).toBeUndefined();
    openAi(render);
    expect(expanded(row(render(), ROWS.ai))).toBe('true');
    expect(button(render(), 'Copy the request')).toBeDefined();
    expect(seenText(render())).toContain(REQUEST);
    openAi(render);
    expect(expanded(row(render(), ROWS.ai))).toBe('false');
    expect(button(render(), 'Copy the request')).toBeUndefined();
  });

  // plan.md:60-64, :130 (v2 F1 "Import the file → Import screen"), :203-204 (onDecks, onImport,
  // onBack): the screen hands each tap to its own props.
  it('hands Back, Back to front and the three Import taps to its props', () => {
    const calls = { onBack: vi.fn(), onDecks: vi.fn(), onImport: vi.fn() };
    const render = mount(screenProps(calls));
    tap(render, (t) => row(t, ROWS.backToFront), 'Back to front');
    tap(render, (t) => row(t, ROWS.importList), 'Import or paste a list');
    tap(render, (t) => row(t, ROWS.starter), 'Starter decks');
    openAi(render);
    tap(render, (t) => button(t, 'Import the file'), 'Import the file');
    tap(render, (t) => button(t, 'Back'), 'Back');
    expect([calls.onDecks, calls.onImport, calls.onBack].map((f) => f.mock.calls.length)).toEqual([
      1, 3, 1,
    ]);
  });
});

describe('Share <deck> as CSV, with a stubbed navigator (plan v2 F1 step 2, F6 (iii))', () => {
  type Share = (data: ShareData) => Promise<void>;
  const stubShare = (share: Share) => {
    const fn = vi.fn<Share>(share);
    vi.stubGlobal('navigator', { canShare: vi.fn(() => true), share: fn });
    return fn;
  };
  const failing = (name: string) => () => Promise.reject(new DOMException('x', name));
  const shareSpanish = (render: Render) => {
    openAi(render);
    tap(render, (t) => button(t, 'Share Spanish as CSV'), 'Share Spanish as CSV');
  };

  // plan.md:65-66 "shareFile(deckCsv(cards, deck)), straight from the tap, as the Word list's"; :128
  // (v2 F1) "from the tap"; :195 shareFile(deckCsv(cards, deck), DECK_SHARE_WORDS). The share sheet
  // is asked before anything is awaited (iOS allows it only then); the file is Spanish's active
  // words (plan.md:99 "deckCsv writes id first and active words only").
  it("hands the deck's CSV to the share sheet straight from the tap, and says nothing wrong", async () => {
    const share = stubShare(async () => {});
    const render = mount(screenProps());
    shareSpanish(render);
    expect(share).toHaveBeenCalledOnce(); // before any await
    const file = share.mock.calls[0][0].files?.[0];
    expect(file?.name).toBe('Spanish.csv');
    const csv = (await file?.text()) ?? '';
    expect([csv.includes('uno'), csv.includes('dos')]).toEqual([true, true]);
    expect([csv.includes('tres'), csv.includes('кот'), csv.includes('мир')]).toEqual([
      false,
      false,
      false,
    ]);
    await flush();
    expect(withRole(render(), 'alert')).toEqual([]);
  });

  // plan.md:128 "Error → alert"; :74 one inline alert (role=alert); :195 DECK_SHARE_WORDS, whose
  // `again` (moved from WordList.tsx:56, plan.md:146) ends the share error.
  it('shows a share error in one alert', async () => {
    stubShare(failing('NotAllowedError'));
    const render = mount(screenProps());
    await noUnhandled(async () => {
      shareSpanish(render);
      await flush();
    });
    const alerts = withRole(render(), 'alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain('Tap Share as CSV again.');
  });

  // plan.md:74 "a cancelled share says nothing"; :128-129 "cancel → nothing".
  it('says nothing when the share sheet is closed (AbortError)', async () => {
    stubShare(failing('AbortError'));
    const render = mount(screenProps());
    await noUnhandled(async () => {
      shareSpanish(render);
      await flush();
    });
    expect(withRole(render(), 'alert')).toEqual([]);
    expect(seenText(render())).not.toMatch(/\bCopied\b/);
  });
});

describe('Copy the request, with a stubbed clipboard (plan v2 F1 step 1, F6 (iv))', () => {
  type WriteText = (data: string) => Promise<void>;
  const stubClipboard = (writeText: WriteText) => {
    const fn = vi.fn<WriteText>(writeText);
    vi.stubGlobal('navigator', { clipboard: { writeText: fn } });
    return fn;
  };
  const copy = (render: Render) => {
    openAi(render);
    tap(render, (t) => button(t, 'Copy the request'), 'Copy the request');
  };

  // plan.md:121-126 the request word for word, "Copied → status "Copied""; :196 Copy calls
  // navigator.clipboard.writeText(REQUEST).
  it("copies the plan's request word for word, then says Copied", async () => {
    const writeText = stubClipboard(async () => {});
    const render = mount(screenProps());
    copy(render);
    await flush();
    expect(writeText.mock.calls).toEqual([[REQUEST]]);
    expect(withRole(render(), 'status').join(' ')).toMatch(/\bCopied\b/);
    expect(withRole(render(), 'alert')).toEqual([]);
  });

  // plan.md:126-127 "writeText rejects … → alert "Couldn't copy. Select the text instead." (text
  // stays selectable)": the request is still on screen to select.
  it('shows the copy alert when the clipboard refuses, keeping the request on screen', async () => {
    stubClipboard(() => Promise.reject(new DOMException('x', 'NotAllowedError')));
    const render = mount(screenProps());
    await noUnhandled(async () => {
      copy(render);
      await flush();
    });
    expect(withRole(render(), 'alert')).toEqual([COPY_FAILED]);
    expect(seenText(render())).not.toMatch(/\bCopied\b/);
    expect(seenText(render())).toContain(REQUEST);
  });

  // plan.md:126-127 "`navigator.clipboard` is missing (caught, it throws synchronously) → alert";
  // :157 (v2 F6 (iv)) "no clipboard → alert, no throw".
  it('shows the copy alert, and throws nothing, when there is no clipboard', async () => {
    vi.stubGlobal('navigator', {});
    const render = mount(screenProps());
    await noUnhandled(async () => {
      expect(() => copy(render)).not.toThrow();
      await flush();
    });
    expect(withRole(render(), 'alert')).toEqual([COPY_FAILED]);
  });
});

describe('DECK_SHARE_WORDS (plan v2 F8)', () => {
  // plan.md:146 "`DECK_SHARE_WORDS` moves from WordList.tsx:56 to a shared export (deckCsv.ts) used
  // by both": its words as WordList.tsx:56 had them at 9bc98a1.
  it("is exported from deckCsv.ts with the Word list's words", () => {
    expect(DECK_SHARE_WORDS).toEqual({
      action: 'share the deck',
      again: 'Tap Share as CSV again.',
    });
  });
});
