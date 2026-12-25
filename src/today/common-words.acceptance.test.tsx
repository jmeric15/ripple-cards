import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMON_RUSSIAN } from '../decks/commonWords';
import { contrast } from '../design/contrast';
import { decls, parse } from '../design/testReading';
import { palette } from '../design/tokens';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { MoreWordsScreen, MoreWordsView } from './MoreWords';
import { buttons, byClass, elements, spoken, text, type ButtonNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen } from './TodayScreen';

// Acceptance, M16 16.9 "Next 50 common Russian words", plan Step 2 (MoreWords.tsx, TodayScreen.tsx,
// app.css) and the folded 16.8 NOTE b1. plan.md = .git/pr-cycle/feat__common-words/plan.md. Sources:
// - mock-up AddWords' first row: "Next 50 common words", a teal pill "Best next step", "The
//   most-used Spanish words you don't have yet, from a list built into the app." (Russian here),
//   then Back to front, Import or paste a list, Starter decks, Add with AI.
// - design ripple-m13-16-design.md:68-69 "Next 50 common words (… built into the app: tagged "Best
//   next step")"; milestone plan ripple-m13-16-plan.md:183-184 "for a deck whose fronts are mostly
//   Cyrillic (else the row isn't shown); adds the next 50 … into that deck".
// - plan.md:84-87 (D6, D7), :102-111 (v1 Step 2), :168-180 (v2 D5, D6), :198-204 (v2 Step 2),
//   :32-33 (16.8 NOTE b1). request.md:34 dark mode designed.
// No DOM: MoreWordsView is called as a function; MoreWordsScreen and TodayScreen run under a
// stand-in for preact/hooks (as more-words-today.acceptance), over fake-indexeddb. Taps call onClick.
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false, effectsOn: true },
  ...{ effects: [] as (() => void)[], cleanups: [] as (() => void)[] },
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  const effect = (fn: () => void | (() => void), deps?: unknown[]) => {
    const s = slot(() => ({ deps: undefined as unknown[] | undefined, stop: () => {} }));
    if (!hooks.owned || !hooks.effectsOn) return;
    if (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i]))) return;
    s.v.deps = deps;
    hooks.effects.push(() => {
      s.v.stop();
      const stop = fn();
      s.v.stop = typeof stop === 'function' ? stop : () => {};
      hooks.cleanups.push(() => s.v.stop());
    });
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useReducer: (reducer: (s: unknown, a: unknown) => unknown, init: unknown) => {
      const s = slot(() => init);
      return [s.v, (action: unknown) => void (s.v = reducer(s.v, action))];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- words ------------------------------------------------------------------------------------
const DAY = '2026-03-10';
const TODAY_DUE = Date.UTC(2026, 2, 10, 6);
const LATER = Date.UTC(2026, 3, 20, 9);
const sched = (due: number): Schedule => ({
  ...{ due, lastReview: due - 30 * 86_400_000, stability: 30, difficulty: 5, reps: 3, lapses: 0 },
});
/** A met word, due next month. Fixture fronts hold a digit, so none is on the list (letters only). */
const word = (key: string, front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${key}`, front, back: `${key} back`, tags: [], archived: false, createdAt: 1 },
  ...{ schedule: sched(LATER), ...extra },
});
const RUSSIAN = [
  word('r1', 'слово 1', { deck: 'Russian' }),
  word('r2', 'слово 2', { deck: 'Russian' }),
];
const SPANISH = [word('s1', 'palabra 1', { deck: 'Spanish' })];
/** The first `n` list rows as stored words, in `extra`'s deck or archived: words the phone has. */
const listed = (n: number, extra: Partial<StoredCard>) =>
  COMMON_RUSSIAN.slice(0, n).map(([front, back], i) => word(`l${i}`, front, { back, ...extra }));
const seed = async (cards: StoredCard[], day?: DayRecord) => {
  const db = await getDb();
  for (const card of cards) await db.put('cards', card);
  if (day) await db.put('days', day);
};
const stored = async () => (await getDb()).getAll('cards');

// --- the shown text: D7 (plan.md:85-87), the mock-up's row; v2 D5 (:171-173) the status ---------
const TAG = 'Best next step';
const LINE = (deck: string) =>
  `The most-used Russian words you don't have yet, from a list built into the app. They go into ${deck}.`;
const JOIN =
  "Added words join tomorrow's new words, or Keep going's Learn more once a day with rounds is done.";
const OUT = 'Your decks have no new words left.'; // 16.7's line over Russian and Spanish (outLine)

// --- reading and tapping ----------------------------------------------------------------------
const noop = () => {};
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/’/g, "'").trim();
const labelOf = (b: ButtonNode) => flat(text(b));
const commonRow = (tree: ComponentChildren) =>
  buttons(tree).find((b) => /^Next \d+ common words?\b/.test(labelOf(b)));
/** What VoiceOver reads for the row (aria-hidden parts left out), and its name, before the first ", ". */
const phrase = (row: ButtonNode) => flat(spoken(row));
const nameOf = (tree: ComponentChildren) => {
  const row = commonRow(tree);
  return row && phrase(row).split(', ')[0];
};
const withRole = (tree: ComponentChildren, role: string) =>
  elements(tree).filter((el) => el.props.role === role);
const roleText = (tree: ComponentChildren, role: string) =>
  withRole(tree, role).map((el) => flat(text(el)));
const disabled = (row: ButtonNode | undefined) => row?.props.disabled === true;
const tapButton = (tree: ComponentChildren, label: string) => {
  const found = buttons(tree).find((b) => labelOf(b) === label);
  expect(found, `a ${label} button`).toBeDefined();
  found!.props.onClick?.();
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const until = async (done: () => boolean) => {
  for (let n = 0; n < 200 && !done(); n += 1) await tick();
};
/** Calls `component` with its own hook slots (its effects don't run); each call renders it again. */
const mount = (component: unknown, props: object) => {
  const slots: { v: unknown }[] = [];
  return (): ComponentChildren => {
    Object.assign(hooks, { slots, i: 0, owned: true, effectsOn: false });
    try {
      return (component as (p: object) => ComponentChildren)(props);
    } finally {
      Object.assign(hooks, { owned: false, effectsOn: true });
    }
  };
};
type Render = ReturnType<typeof mount>;
const tapCommon = (render: Render) => {
  const row = commonRow(render());
  expect(row, 'the Next … common words row').toBeDefined();
  row!.props.onClick?.();
};
/** Waits for the tap's outcome: a status saying what was added, or an alert. */
const added = async (render: Render) =>
  until(
    () =>
      roleText(render(), 'status').some((s) => /^Added \d+ words? to /.test(s)) ||
      withRole(render(), 'alert').length > 0,
  );

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: Date.UTC(2026, 2, 10, 12), toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  const settings = { autoAdvance: false, welcomed: true };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? JSON.stringify(settings) : null),
    setItem: () => {},
    removeItem: () => {},
  });
  const doc = { addEventListener() {}, removeEventListener() {}, querySelector: () => null };
  vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  screenSlots = [];
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  for (let n = 0; n < 3; n += 1) await tick();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('MoreWordsView: the Next 50 common words row (D6, D7; v2 Step 2)', () => {
  type ViewProps = Parameters<typeof MoreWordsView>[0];
  const COMMON = { count: 50, deck: 'Russian', busy: false };
  const view = (over: Record<string, unknown> = {}) =>
    MoreWordsView({
      ...{ line: OUT, decks: ['Russian', 'Spanish'], backToFront: 3, aiOpen: false },
      ...{ onBack: noop, onDecks: noop, onImport: noop, onToggleAi: noop, onCopy: noop },
      ...{ onShare: noop, onCommon: noop, ...over },
    } as ViewProps) as ComponentChildren;

  // Mock-up AddWords: the row first, then the four; plan.md:105 "the row is first in the card";
  // :85-87 (D7) "VoiceOver: one button, "Next 50 common words, Best next step, The most-used …"".
  it('comes first, one button read as one phrase: name, tag, line', () => {
    const tree = view({ common: COMMON });
    const ROWS = [
      'Next 50 common words',
      'Back to front',
      'Import or paste a list',
      'Starter decks',
    ];
    const names = buttons(tree)
      .map(labelOf)
      .flatMap((label) => [...ROWS, 'Add with AI'].filter((name) => label.startsWith(name)));
    expect(names).toEqual([...ROWS, 'Add with AI']);
    expect(phrase(commonRow(tree)!)).toBe(`Next 50 common words, ${TAG}, ${LINE('Russian')}`);
  });

  // Mock-up "a teal pill "Best next step""; plan.md:103 "a pill after the name, read in the phrase";
  // :202 `.more-words__tag`.
  it('shows Best next step as a .more-words__tag pill inside the row', () => {
    const row = commonRow(view({ common: COMMON }));
    expect(byClass(row, 'more-words__tag').map((el) => flat(text(el)))).toEqual([TAG]);
  });

  // plan.md:84 (D6) "Next N common words", N = min(50, left); :179-180 (v2 D6) "Next 1 common word".
  it.each([
    [50, 'Next 50 common words'],
    [37, 'Next 37 common words'],
    [1, 'Next 1 common word'],
  ])('names a count of %i "%s"', (count, name) => {
    expect(nameOf(view({ common: { ...COMMON, count } }))).toBe(name);
  });

  // plan.md:104 onCommon; :177-178 (v2 D5) "While writing the row is `disabled`".
  it('calls onCommon on a tap, and is disabled while busy', () => {
    const onCommon = vi.fn();
    const row = commonRow(view({ common: COMMON, onCommon }));
    row?.props.onClick?.();
    expect(onCommon).toHaveBeenCalledOnce();
    expect(disabled(row)).toBe(false);
    expect(disabled(commonRow(view({ common: { ...COMMON, busy: true } })))).toBe(true);
  });

  // plan.md:105 "`status` replaces the top line"; :173-174 (v2 D5) "in a paragraph that is always
  // rendered with `role="status"`" (Add with AI closed, so its Copied status isn't there).
  it('always has a status paragraph, and a status takes the place of the top line', () => {
    expect(withRole(view(), 'status').some((el) => el.type === 'p')).toBe(true);
    expect(flat(text(view()))).toContain(OUT);
    const status = `Added 50 words to Russian. ${JOIN}`;
    const after = view({ status });
    expect(withRole(after, 'status').some((el) => el.type === 'p')).toBe(true);
    expect(roleText(after, 'status')).toContain(status);
    expect(flat(text(after))).not.toContain(OUT);
  });
});

describe('MoreWordsScreen: which deck, how many, the tap (D3-D6; v2 Step 2)', () => {
  type ScreenProps = Parameters<typeof MoreWordsScreen>[0] & { onDone: () => void };
  const mountScreen = (over: Partial<ScreenProps> = {}) => {
    const props: ScreenProps = {
      ...{ cards: [...RUSSIAN, ...SPANISH], paused: [], reverseDecks: [] },
      ...{ onBack: vi.fn(), onDecks: noop, onImport: noop, onDone: vi.fn(), ...over },
    };
    return { props, render: mount(MoreWordsScreen, props) };
  };
  /** How often [onBack, onDone] were called. */
  const backs = ({ props }: ReturnType<typeof mountScreen>) =>
    [props.onBack, props.onDone].map((f) => vi.mocked(f).mock.calls.length);

  // Milestone plan :183 "a deck whose fronts are mostly Cyrillic (else the row isn't shown)";
  // plan.md:73-75 (D4) the open decks; D7 the line names the deck.
  it.each<[string, Partial<ScreenProps>, string | undefined]>([
    ['Russian open', {}, 'Russian'],
    ['the only Cyrillic deck paused', { paused: ['Russian'] }, undefined],
    ['no Cyrillic deck', { cards: SPANISH }, undefined],
  ])('with %s, offers the words into the deck it names, if any', (_, over, deck) => {
    const row = commonRow(mountScreen(over).render());
    expect(row && phrase(row)).toBe(deck && `Next 50 common words, ${TAG}, ${LINE(deck)}`);
  });

  // plan.md:165-166 (v2 D3) had = any stored front, "any deck, archived included" (a paused deck's
  // too); :179-180 (v2 D6) N = min(50, left), "Next 1 common word"; :84 "0 left → no row".
  it.each<[string, StoredCard[], string[], string | undefined]>([
    [
      '210 list words in a paused deck',
      listed(210, { deck: 'Old' }),
      ['Old'],
      'Next 40 common words',
    ],
    ['249 list words archived', listed(249, { archived: true }), [], 'Next 1 common word'],
    ['every list word in a paused deck', listed(250, { deck: 'Old' }), ['Old'], undefined],
  ])('with %s, names what is left', (_, had, paused, name) => {
    expect(nameOf(mountScreen({ cards: [...RUSSIAN, ...SPANISH, ...had], paused }).render())).toBe(
      name,
    );
  });

  // Milestone plan :184 "adds the next 50 … into that deck"; plan.md:168-177 (v2 D5) "`app-` cards
  // in the deck, `tags: []`, createdAt in list order; on success the row is hidden …, the top line
  // is replaced by the status "Added 50 words to Russian. Added words join …"", "Back after an add
  // = `onDone`"; :106 the `onDone` prop.
  it('adds the first 50 rows to Russian in list order; the status replaces the line and the row; Back is onDone', async () => {
    const seeded = [...RUSSIAN, ...SPANISH];
    await seed(seeded);
    const screen = mountScreen();
    const { render } = screen;
    tapCommon(render);
    await added(render);
    const all = await stored();
    const fresh = all
      .filter((card) => !seeded.some((s) => s.key === card.key))
      .sort((a, b) => a.createdAt - b.createdAt);
    expect(fresh.map((card) => [card.front, card.back])).toEqual(COMMON_RUSSIAN.slice(0, 50));
    expect(new Set(fresh.map((card) => card.createdAt)).size).toBe(50);
    const odd = fresh.filter(
      (c) => !c.id?.startsWith('app-') || c.deck !== 'Russian' || c.tags.length > 0 || c.archived,
    );
    expect(odd).toEqual([]);
    expect(seeded.map((s) => all.find((card) => card.key === s.key))).toEqual(seeded);
    const tree = render();
    expect(roleText(tree, 'status')).toContain(`Added 50 words to Russian. ${JOIN}`);
    expect(flat(text(tree))).not.toContain(OUT);
    expect(commonRow(tree)).toBeUndefined();
    tapButton(tree, 'Back');
    expect(backs(screen)).toEqual([0, 1]);
  });

  // plan.md:172 (v2 D5) "count from `summary.added`": a list word stored after the screen's cards
  // were read isn't added again, nor changed, and the status counts only what was added.
  it('counts in the status only the words actually added', async () => {
    const since = word('since', COMMON_RUSSIAN[0][0], { deck: 'Spanish' });
    await seed([...RUSSIAN, ...SPANISH, since]);
    const { render } = mountScreen();
    tapCommon(render);
    await added(render);
    const all = await stored();
    expect(all.find((card) => card.key === since.key)).toEqual(since);
    expect(roleText(render(), 'status').join(' ')).toContain(
      `Added ${all.length - 4} words to Russian.`,
    );
  });

  // Added after Gate 1 (Chrome check 5): a double tap lands before the disabled row renders; the
  // second tap must not write again and replace "Added 50 words" with "You have these words already."
  it('a second tap before the row re-renders adds nothing and keeps the status', async () => {
    await seed([...RUSSIAN, ...SPANISH]);
    const { render } = mountScreen();
    const row = commonRow(render());
    row!.props.onClick?.();
    row!.props.onClick?.();
    await added(render);
    for (let n = 0; n < 5; n += 1) await tick();
    expect(await stored()).toHaveLength(53);
    expect(roleText(render(), 'status')).toEqual([`Added 50 words to Russian. ${JOIN}`]);
  });

  // plan.md:180 (v2 D6) "status "Added 1 word to …"".
  // Added after code review r1 (Gate 1 answer 3): every offered word stored after the screen's
  // cards were read (another tab): nothing is added, and the status says so instead of "Added 0".
  it('says "You have these words already." when every offered word was stored meanwhile', async () => {
    await seed([...RUSSIAN, ...SPANISH]);
    const screen = mountScreen();
    const { render } = screen;
    await seed(listed(50, { deck: 'Spanish' }));
    tapCommon(render);
    await until(() => roleText(render(), 'status').some((s) => s !== ''));
    const tree = render();
    expect(roleText(tree, 'status')).toEqual(['You have these words already.']);
    expect(await stored()).toHaveLength(53);
    expect(commonRow(tree)).toBeUndefined();
    tapButton(tree, 'Back');
    expect(backs(screen)).toEqual([0, 1]);
  });

  it('says "Added 1 word" when one word was left', async () => {
    const cards = [...RUSSIAN, ...listed(249, { archived: true })];
    await seed(cards);
    const { render } = mountScreen({ cards });
    tapCommon(render);
    await added(render);
    expect(roleText(render(), 'status')).toContain(`Added 1 word to Russian. ${JOIN}`);
  });

  // plan.md:176-178 (v2 D5) "A failed write: the existing alert "Couldn't add the words: <reason>",
  // nothing written, the row enabled again. While writing the row is `disabled`"; :108
  // describeError('add the words', …); :176-177 "Back with nothing added = `onBack` as now". The
  // browser's store refuses the write (an external seam).
  it('disables the row while writing; a failed write alerts, writes nothing, enables the row; Back is onBack', async () => {
    const seeded = [...RUSSIAN, ...SPANISH];
    await seed(seeded);
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('disk full');
    });
    const screen = mountScreen();
    const { render } = screen;
    tapCommon(render);
    expect(disabled(commonRow(render())), 'disabled while writing').toBe(true);
    await added(render);
    expect(roleText(render(), 'alert')).toEqual(["Couldn't add the words: disk full"]);
    expect(await stored()).toEqual(expect.arrayContaining(seeded));
    expect(await stored()).toHaveLength(seeded.length);
    expect(commonRow(render()), 'the row, still offered').toBeDefined();
    expect(disabled(commonRow(render()))).toBe(false);
    tapButton(render(), 'Back');
    expect(backs(screen)).toEqual([1, 0]);
  });
});

// --- driving TodayScreen ----------------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
type Ready = Extract<TodayState, { status: 'ready' }>;
let screenSlots: { v: unknown }[] = [];
const renderScreen = () => {
  Object.assign(hooks, { slots: screenSlots, i: 0, owned: true });
  let tree: Shown;
  try {
    tree = (TodayScreen as () => Shown)();
  } finally {
    hooks.owned = false;
  }
  hooks.effects.splice(0).forEach((run) => run());
  return { key: tree.props.name as string, screen: tree.props.children as Shown };
};
/** Today loaded (rendered until its day is ready), the log's reads landed, and drawn again. */
const openToday = async () => {
  for (let n = 0; n < 200; n += 1) {
    const now = renderScreen();
    if ((now.screen.props.state as TodayState | undefined)?.status === 'ready') break;
    await tick();
  }
  for (let n = 0; n < 3; n += 1) await tick();
  return renderScreen().screen;
};
const notice = (today: ComponentChildren) => byClass(today, 'more-words-note')[0];

describe('Today after an add (v1 Step 2 "onDone={backToToday}"; v2 D5)', () => {
  // plan.md:109 "TodayScreen: `onDone={backToToday}`"; :175-176 (v2 D5) "(TodayScreen:
  // `backToToday`, so the stale notice isn't shown)". Russian alone: слово 0 to review today, слово
  // 1 met, no new word left, so Today shows 16.7's notice.
  it('reloads Today with the 50 new words and without the stale notice', async () => {
    const review = word('r0', 'слово 0', { deck: 'Russian', schedule: sched(TODAY_DUE) });
    await seed([review, RUSSIAN[0]], {
      day: DAY,
      reviews: [review.key],
      newCards: [],
      answered: {},
    });
    const today = await openToday();
    tapButton(notice(today), 'Add words');
    const next = renderScreen();
    expect(next.key).toBe('moreWords');
    const render = mount(next.screen.type, next.screen.props);
    tapCommon(render);
    await added(render);
    tapButton(render(), 'Back');
    const back = renderScreen();
    expect(back.key).toBe('today');
    expect(back.screen.props.state, 'cleared for a reload').toBeUndefined();
    const reloaded = await openToday();
    expect((reloaded.props.state as Ready).cards).toHaveLength(52);
    expect(notice(reloaded)).toBeUndefined();
  });
});

describe('Add words after an add (added after code review r1)', () => {
  // Back to front, Share and the Decks screen read Today's cards: after an add they must hold the
  // new words, or a shared CSV leaves them out and the AI is asked for them again.
  it('reloads its cards in place, so Back to front opens Decks with the new words', async () => {
    const review = word('r0', 'слово 0', { deck: 'Russian', schedule: sched(TODAY_DUE) });
    await seed([review, RUSSIAN[0]], {
      day: DAY,
      reviews: [review.key],
      newCards: [],
      answered: {},
    });
    const today = await openToday();
    tapButton(notice(today), 'Add words');
    const open = renderScreen();
    // Add words' own load on opening lands first, as when the user reads the screen before tapping:
    // only the reload after the add can then bring the new words.
    for (let n = 0; n < 20; n += 1) await tick();
    renderScreen();
    const render = mount(open.screen.type, open.screen.props);
    tapCommon(render);
    await added(render);
    const cardsShown = () => (renderScreen().screen.props.cards as unknown[]).length;
    await until(() => cardsShown() === 52);
    const after = renderScreen();
    expect(after.key).toBe('moreWords');
    expect(after.screen.props.cards).toHaveLength(52);
    (after.screen.props.onDecks as () => void)();
    const decks = renderScreen();
    expect(decks.key).toBe('words');
    expect(decks.screen.props.cards).toHaveLength(52);
  });
});

describe('running low across several decks (folded 16.8 NOTE b1)', () => {
  // plan.md:32-33 b1 "no test pins the several-decks forms ("Your decks run out…", "N left in your
  // decks")"; README:342-345 the forms for one deck and "about 4, 6 or 9 new words for a 10, 15 or
  // 20-minute goal". Default goal 15 min. Spanish basics: today's 5 new words, 3 more beyond today's
  // lists; Russian: 5 beyond. 8 left in 2 decks, ceil(8 / 6) = 2 days.
  it('says "Your decks run out of new words in 2 days." and "8 left in your decks"', async () => {
    const fresh = (n: number, deck: string, p: string, at: number) =>
      Array.from({ length: n }, (_, i) =>
        word(`${p}${i}`, `${p} palabra ${i}`, { deck, schedule: undefined, createdAt: at + i }),
      );
    const review = word('d0', 'слово 0', { schedule: sched(TODAY_DUE) });
    const todays = fresh(5, 'Spanish basics', 't', 2);
    const beyond = [...fresh(3, 'Spanish basics', 'b', 10), ...fresh(5, 'Russian', 'r', 20)];
    const day = {
      day: DAY,
      reviews: [review.key],
      newCards: todays.map((c) => c.key),
      answered: {},
    };
    await seed([review, ...todays, ...beyond], day);
    const today = await openToday();
    const newRow = byClass(today, 'round-row').find(
      (li) => flat(text(byClass(li, 'round-row__name')[0])) === '5 new words',
    );
    expect(newRow && flat(text(byClass(newRow, 'round-row__meta')[0]))).toBe(
      '8 left in your decks',
    );
    expect(flat(text(notice(today)))).toContain('Your decks run out of new words in 2 days.');
  });
});

describe('.more-words__tag in app.css (v2 Step 2)', () => {
  // plan.md:202-203 "white bold `--text-sm` on `--color-secondary-edge` (… a test pins ≥ 4.5:1 from
  // tokens)"; request.md:34 dark mode designed. Small text: WCAG AA 4.5:1.
  const tag = decls(
    parse(stylesheets()),
    (s) => s === '.more-words__tag' || s.endsWith(' .more-words__tag'),
  );
  const last = (...props: string[]) => tag.filter(([p]) => props.includes(p)).at(-1)?.[1];
  const colour = (value: string | undefined, theme: 'light' | 'dark') => {
    const token = /^var\(--color-([\w-]+)\)$/.exec(value ?? '')?.[1];
    if (!token) return /^(?:#fff|#ffffff|white)$/i.test(value ?? '') ? '#ffffff' : String(value);
    const name = token.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
    return (palette[theme] as Record<string, string>)[name];
  };

  it('sits on --color-secondary-edge', () => {
    expect(last('background', 'background-color')).toBe('var(--color-secondary-edge)');
  });

  it.each(['light', 'dark'] as const)('reads at 4.5:1 or more in %s', (theme) => {
    const ink = colour(last('color'), theme);
    const pill = colour(last('background', 'background-color'), theme);
    expect(contrast(ink, pill)).toBeGreaterThanOrEqual(4.5);
  });
});
