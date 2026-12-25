import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../backup/lastBackup';
import { useFocusOnChange } from '../design/focus';
import type { Outcome, Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { roundAt } from './rounds';
import { TestFirst } from './TestFirstScreen';
import { readShown } from './testFirst';
import { playCue } from '../sound/sound';
import { buttons, classes, elements, text, type ElementNode } from './testVnodes';
import { recordAnswer, undoAnswer, type TodayState } from './todayActions';
import { TypeCardView } from './TypeCardView';

// Acceptance, 15.2 plan Step 2 "The Test it first screen". Sources:
// - design (.git/ripple-m13-16-design.md:11, row "1 Meet"): "**Test it first**: type the meaning, or
//   tap "Show me, it's new". Then (only for words not known) intro + Matching pairs, as now";
//   grades "typed right first try: **Easy** (next in ~8 days); one slip: **Good**; Show me / wrong:
//   intro + Matching as now". design :48-49 "Words known in Test it first don't take a place (the
//   next word is tested instead)".
// - milestone plan (.git/ripple-m13-16-plan.md:121-127, 15.2): "a Today mode reusing the typing card
//   asks each new word: type its meaning, or "Show me, it's new" … Words shown are stored per day …
//   so a reload after the intro doesn't test them again and grade a just-seen word Easy. "I was
//   right" after a miss = one slip. No Undo (as matching). New reverse cards skip the test. README,
//   VoiceOver, iPhone keyboard."; :116-117 (15.1) "Typed right first try → `known` (Easy); one slip →
//   `right` (Good); a miss or "Show me" → nothing saved" (`known` is `alreadyKnown`, scheduler.ts:28).
// - "reusing the typing card": TypeCardView's statuses ("Correct!", "Almost — the answer is …", "Not
//   quite — the answer is …"), its field label and keyboard attributes, and Round's focus rules for
//   it (roundFocus, Round.tsx:220-260) are the card's behaviour as now.
// Names and seams (TestFirst's props, TypeCardView's onShowMe / overruledStatus) are the plan's.
// The component's file is TestFirstScreen.tsx, not the plan's TestFirst.tsx: beside testFirst.ts that
// name differs only in case, and on macOS (case-insensitive) './TestFirst' resolves to testFirst.ts
// (seen in a scratch copy: vitest loads the engine; tsc TS1261). See index.md, Unsettled.
//
// Harness: i-was-right.acceptance.test.tsx:14-40 (the component called as a function under a
// preact/hooks stand-in; recordAnswer, sound and focus mocked), with effects run after each render
// as in keep-going-today's stand-in, so leaving from an effect or from a handler both work. Node has no localStorage: a store
// is stubbed for markShown / readShown.
const hooks = vi.hoisted(() => ({
  slots: [] as { v: unknown }[],
  i: 0,
  owned: false,
  effects: [] as (() => void)[],
  cleanups: [] as (() => void)[],
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  // Effects run after each render, deps-aware (keep-going-today.acceptance.test.tsx's stand-in).
  const effect = (fn: () => void | (() => void), deps?: unknown[]) => {
    const s = slot(() => ({ deps: undefined as unknown[] | undefined, stop: () => {} }));
    if (!hooks.owned || (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i])))) return;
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
    useMemo: (fn: () => unknown) => slot(fn).v,
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useCallback: (fn: unknown) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, recordAnswer: vi.fn(), undoAnswer: vi.fn() };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

const SHOW_ME = "Show me, it's new"; // design :11; milestone plan :123
const I_WAS_RIGHT = 'I was right'; // milestone plan :126
const DAY = '2026-12-25';
const DAY_MS = 86_400_000;
const T0 = Date.UTC(2026, 11, 25, 9);
// Past ENTER_MS (motion.base, 240 ms): the word has been up long enough to answer.
const SETTLED_MS = 1000;
// Within ENTER_MS: a double tap landing on the word that just slid in.
const DOUBLE_TAP_MS = 100;

const word = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}`, tags: [], archived: false },
  ...{ createdAt: 1, ...extra },
});
const met: Schedule = {
  ...{ due: T0 + 30 * DAY_MS, stability: 30, lastReview: T0 - DAY_MS, difficulty: 5 },
  ...{ reps: 3, lapses: 0 },
};
const CARDS = ['k0', 'k1', 'k2', 'k3'].map((key) => word(key));
const dayOf = (newCards: string[], answered: Record<string, Outcome> = {}): DayRecord => ({
  ...{ day: DAY, reviews: [], newCards, answered },
});

// A clock the test moves: Check and Show me wait out ENTER_MS (plan Step 2).
let clock = T0;
const later = (ms: number) => {
  clock += ms;
};

/** An in-memory localStorage. */
const memory = (): KeyValueStore => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
};
let store: KeyValueStore = memory();

/**
 * TestFirst over the New words round of `day`, rebuilt from the latest day on each render as Today
 * does (screenFor → roundAt), so a day passed to onDay reaches the next render.
 */
const mount = (
  day: DayRecord,
  cards: StoredCard[] = CARDS,
  reverseDecks: string[] = [],
  settings: { sound?: boolean; autoAdvance?: boolean } = {},
) => {
  hooks.slots = [];
  const world = { day };
  const onDay = vi.fn((next: DayRecord) => {
    world.day = next;
  });
  const onExit = vi.fn();
  // Each save gives back the latest day with the answer in it, as recordAnswer does.
  vi.mocked(recordAnswer).mockImplementation(async (_dayKey, key, outcome) => ({
    ok: true,
    day: { ...world.day, answered: { ...world.day.answered, [key]: outcome } },
  }));
  const render = (): ComponentChildren => {
    const state: TodayState = { status: 'ready', day: world.day, cards, streak: 0, reverseDecks };
    const running = roundAt(state, 0)!;
    hooks.i = 0;
    hooks.owned = true;
    let tree: ComponentChildren;
    try {
      tree = TestFirst({
        ...{ round: running.round, day: world.day, accentsMustMatch: false },
        ...{ sound: false, autoAdvance: false, onDay, onExit },
        ...settings,
      });
    } finally {
      hooks.owned = false;
    }
    hooks.effects.splice(0).forEach((run) => run());
    return tree;
  };
  render(); // the screen opens now: the first word is up from this moment
  return { render, onDay, onExit, world };
};
type Mounted = ReturnType<typeof mount>;

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const byFocus = (tree: ComponentChildren, name: string) =>
  elements(tree).find((el) => el.props['data-focus'] === name);
/** The word being asked: the typing card's front. */
const asked = (tree: ComponentChildren) => text(byFocus(tree, 'question')?.props.children);
const status = (tree: ComponentChildren) =>
  text(elements(tree).find((el) => el.props.role === 'status')?.props.children).trim();
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const field = (tree: ComponentChildren) => elements(tree).find((el) => el.type === 'input');
/** A submit of the typing card's form with `typed` in its box, as the browser sends it. */
const submitted = (typed: string) =>
  ({
    preventDefault: () => {},
    currentTarget: { elements: { namedItem: () => ({ value: typed, blur: () => {} }) } },
  }) as unknown as Event;
/** Types `typed` and taps Check, `wait` ms after the last step. */
const check = (t: Mounted, typed: string, wait = SETTLED_MS) => {
  later(wait);
  const form = elements(t.render()).find((el) => classes(el).includes('typing'));
  expect(form, 'the typing card').toBeDefined();
  (form!.props.onSubmit as (event: Event) => void)(submitted(typed));
  return t.render();
};
const tap = async (t: Mounted, label: string, wait = 0) => {
  later(wait);
  const found = button(t.render(), label);
  expect(found, `a "${label}" button`).toBeDefined();
  found!.props.onClick?.();
  await flush();
  return t.render();
};
const showMe = (t: Mounted, wait = SETTLED_MS) => tap(t, SHOW_ME, wait);
const saved = () => vi.mocked(recordAnswer).mock.calls.map((call) => [call[0], call[1], call[2]]);

beforeEach(() => {
  clock = T0;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  store = memory();
  vi.stubGlobal('localStorage', store);
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('TypeCardView: Show me and the overruled line (plan Step 2)', () => {
  const card = word('k0');
  const base = { card, onSubmit: () => {}, onNext: () => {} };

  // design :11 'or tap "Show me, it's new"' before typing an answer
  it('offers "Show me, it\'s new" before an answer, as a plain button that calls onShowMe', () => {
    const onShowMe = vi.fn();
    const found = button(TypeCardView({ ...base, onShowMe }), SHOW_ME);
    expect(found).toBeDefined();
    // Inside the typing form: a submit button would also check a blank answer.
    expect((found!.props as { type?: string }).type).toBe('button');
    found!.props.onClick?.();
    expect(onShowMe).toHaveBeenCalledOnce();
  });

  it('drops "Show me, it\'s new" once the answer is checked', () => {
    const typed = { text: 'banana', result: 'wrong' as const };
    expect(button(TypeCardView({ ...base, typed, onShowMe: () => {} }), SHOW_ME)).toBeUndefined();
  });

  // Guard (passes at base on purpose): Round's typing card, given no onShowMe, has no such button.
  it("has no Show me button in Round's typing card", () => {
    expect(button(TypeCardView(base), SHOW_ME)).toBeUndefined();
  });

  // design :11 "one slip: **Good**" and milestone plan :126 "I was right after a miss = one slip":
  // the test's re-marked answer is Good, so its line must not call it Round's "known but hard".
  it('shows the overruled line it is given instead of "known but hard"', () => {
    const typed = { text: 'banana', result: 'typo' as const, overruled: true as const };
    const tree = TypeCardView({ ...base, typed, overruledStatus: 'Marked right' });
    expect(status(tree)).toContain('Marked right');
    expect(status(tree)).not.toMatch(/known but hard/);
  });

  // Guard (passes at base on purpose): Round's overruled line is unchanged (README:206).
  it("keeps Round's overruled line when none is given", () => {
    const typed = { text: 'banana', result: 'typo' as const, overruled: true as const };
    expect(status(TypeCardView({ ...base, typed }))).toContain('Marked right (known but hard)');
  });
});

describe('TestFirst: grading each new word (plan Step 2)', () => {
  // design :11 "typed right first try: **Easy**"; milestone plan :116 → alreadyKnown
  it('a meaning typed right first try shows "Correct!" and Next saves it known (alreadyKnown)', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    expect(asked(t.render())).toBe('word k0');
    expect(status(check(t, 'meaning k0'))).toContain('Correct!');
    const after = await tap(t, 'Next');
    expect(saved()).toEqual([[DAY, 'k0', 'alreadyKnown']]);
    // The saved day goes to Today, which holds the answers (and any replacement word).
    expect(t.onDay).toHaveBeenCalledWith(
      expect.objectContaining({ answered: { k0: 'alreadyKnown' } }),
    );
    expect(asked(after)).toBe('word k1');
  });

  // design :11 "one slip: **Good**"; milestone plan :116-117 "one slip → `right` (Good)"
  it('one slip shows "Almost" and Next saves it right (Good)', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    expect(status(check(t, 'meanin k0'))).toContain('Almost — the answer is meaning k0');
    await tap(t, 'Next');
    expect(saved()).toEqual([[DAY, 'k0', 'right']]);
  });

  // milestone plan :116-117 "a miss … → nothing saved"; design :11 "wrong: intro + Matching as now";
  // :124-126 the meaning is now seen, so the word is kept as shown straight away (a reload before
  // Next mustn't test it again and grade a just-seen word Easy).
  it('a miss shows the meaning, is kept as shown at once, and Next saves nothing', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    expect(status(check(t, 'banana'))).toContain('Not quite — the answer is meaning k0');
    expect(readShown(DAY, store)).toEqual(['k0']);
    const after = await tap(t, 'Next');
    expect(saved()).toEqual([]);
    expect(asked(after)).toBe('word k1');
  });

  // milestone plan :126 '"I was right" after a miss = one slip' → right (Good), design :11.
  // (15.1 review F4: the re-mark lives in the screen, so the screen's test drives it.)
  it('"I was right" after a miss: Next saves right (one slip), not "known but hard"', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    check(t, 'banana');
    const remarked = await tap(t, I_WAS_RIGHT);
    expect(status(remarked)).not.toMatch(/known but hard/);
    expect(button(remarked, I_WAS_RIGHT)).toBeUndefined();
    await tap(t, 'Next');
    expect(saved()).toEqual([[DAY, 'k0', 'right']]);
  });

  // The typing card as now (TypeCardView.tsx:69 "A blank submit is a skip, not an answer that could
  // have been right"): a blank Check is a miss with no "I was right".
  it('a blank Check is a miss: the meaning, no "I was right", nothing saved', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    const tree = check(t, '   ');
    expect(status(tree)).toContain('Not quite — the answer is meaning k0');
    expect(button(tree, I_WAS_RIGHT)).toBeUndefined();
    expect(readShown(DAY, store)).toEqual(['k0']);
    await tap(t, 'Next');
    expect(saved()).toEqual([]);
  });

  // design :11 'tap "Show me, it's new"' → "intro + Matching as now"; milestone plan :116-117 "a
  // miss or "Show me" → nothing saved"; :124-126 kept as shown.
  it('"Show me, it\'s new" saves nothing, keeps the word as shown and asks the next', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    const after = await showMe(t);
    expect(saved()).toEqual([]);
    expect(readShown(DAY, store)).toEqual(['k0']);
    expect(asked(after)).toBe('word k1');
  });

  // milestone plan :127 "New reverse cards skip the test"; D3 (:259)
  it('never asks a new back-to-front card', async () => {
    const cards = [word('k0', { schedule: met, best: 3 }), word('k1')];
    const t = mount(dayOf(['k1', 'rev:k0']), cards, ['My words']);
    expect(asked(t.render())).toBe('word k1');
    await showMe(t);
    expect(t.onExit).toHaveBeenCalledOnce();
  });

  // design :11 "Then (only for words not known) intro + Matching": after the last word, Today opens
  // what comes next.
  it.each([
    ['Show me', (t: Mounted) => showMe(t)],
    [
      'a right answer and Next',
      async (t: Mounted) => {
        check(t, 'meaning k0');
        return tap(t, 'Next');
      },
    ],
  ])('after the last word (%s) it leaves through onExit', async (_, answer) => {
    const t = mount(dayOf(['k0']));
    await answer(t);
    expect(t.onExit).toHaveBeenCalledOnce();
  });

  // milestone plan :126-127 "No Undo (as matching)"
  it('offers no Undo', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    const tree = check(t, 'meaning k0');
    expect(buttons(tree).some((b) => /undo/i.test(text(b.props.children)))).toBe(false);
    const after = await tap(t, 'Next');
    expect(buttons(after).some((b) => /undo/i.test(text(b.props.children)))).toBe(false);
    expect(undoAnswer).not.toHaveBeenCalled();
  });

  // Plan Step 2 "a Stop button" (as Round's) → onExit; nothing is saved by it.
  it('Stop leaves through onExit and saves nothing', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    await tap(t, 'Stop');
    expect(t.onExit).toHaveBeenCalledOnce();
    expect(saved()).toEqual([]);
  });
});

describe('TestFirst: the next word (plan Step 2)', () => {
  // design :48-49 "Words known in Test it first don't take a place (the next word is tested
  // instead)": the word recordAnswer appends is asked too.
  it('asks the replacement word the saved day brings', async () => {
    const t = mount(dayOf(['k0']));
    vi.mocked(recordAnswer).mockImplementationOnce(async () => ({
      ok: true,
      day: dayOf(['k0', 'k1'], { k0: 'alreadyKnown' }),
    }));
    check(t, 'meaning k0');
    const after = await tap(t, 'Next');
    expect(asked(after)).toBe('word k1');
    expect(t.onExit).not.toHaveBeenCalled();
  });

  // :124-126 a word whose meaning was shown is never tested again, even when storage refuses the
  // mark (the visit still remembers it).
  it('never asks a missed or shown word again, even when storage refuses the mark', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    const t = mount(dayOf(['k0', 'k1', 'k2']));
    const fronts = [asked(t.render())];
    check(t, 'banana');
    fronts.push(asked(await tap(t, 'Next')));
    fronts.push(asked(await showMe(t)));
    await showMe(t);
    expect(fronts).toEqual(['word k0', 'word k1', 'word k2']);
    expect(t.onExit).toHaveBeenCalledOnce();
    expect(saved()).toEqual([]);
  });
});

describe('TestFirst: saves that fail or overlap (plan Step 2)', () => {
  // Plan Step 2 (as Round, Round.tsx:98-99): a failed save keeps the answer and its message, and Next
  // retries the same save, so a word just shown is never tested afresh (:124-126).
  it('a failed save keeps the panel and its message; Next retries the same save', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    vi.mocked(recordAnswer).mockResolvedValueOnce({
      ok: false,
      message: "Couldn't save: disk full",
    });
    check(t, 'meaning k0');
    const failed = await tap(t, 'Next', 500);
    expect(text(failed)).toContain("Couldn't save: disk full");
    expect(status(failed)).toContain('Correct!');
    expect(asked(failed)).toBe('word k0');
    const retried = await tap(t, 'Next', 500);
    const calls = vi.mocked(recordAnswer).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1].slice(0, 4)).toEqual(calls[0].slice(0, 4));
    expect(saved()[1]).toEqual([DAY, 'k0', 'alreadyKnown']);
    expect(asked(retried)).toBe('word k1');
  });

  // Plan Step 2 "Next is ignored while a save is in flight": a double tap saves once.
  it('a second Next while the save is in flight does nothing', async () => {
    const t = mount(dayOf(['k0', 'k1', 'k2']));
    let land: (value: Awaited<ReturnType<typeof recordAnswer>>) => void = () => {};
    vi.mocked(recordAnswer).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = resolve;
        }),
    );
    check(t, 'meaning k0');
    button(t.render(), 'Next')!.props.onClick?.();
    button(t.render(), 'Next')?.props.onClick?.();
    expect(recordAnswer).toHaveBeenCalledOnce();
    land({ ok: true, day: dayOf(['k0', 'k1', 'k2'], { k0: 'alreadyKnown' }) });
    await flush();
    expect(recordAnswer).toHaveBeenCalledOnce();
    expect(asked(t.render())).toBe('word k1');
  });

  // Plan Step 2 (Round's introReady, ENTER_MS): a double tap can't check a word that just slid in,
  // nor mark it shown unseen.
  it('Check and Show me within ENTER_MS of a word appearing do nothing', async () => {
    const t = mount(dayOf(['k0', 'k1', 'k2']));
    const early = check(t, 'meaning k0', DOUBLE_TAP_MS);
    expect(status(early)).toBe('');
    await showMe(t, 0);
    expect(asked(t.render())).toBe('word k0');
    expect(readShown(DAY, store)).toEqual([]);
    // Settled, Show me works; a second tap straight after lands on k1 and does nothing.
    expect(asked(await showMe(t))).toBe('word k1');
    expect(asked(await showMe(t, DOUBLE_TAP_MS))).toBe('word k1');
    expect(readShown(DAY, store)).toEqual(['k0']);
    expect(saved()).toEqual([]);
  });
});

describe('TestFirst: VoiceOver and the iPhone keyboard (plan Step 2)', () => {
  /** Where focus is sent now: the element under the last useFocusOnChange selector, and its key. */
  const focused = (tree: ComponentChildren): { key: string; target?: ElementNode } => {
    const call = vi.mocked(useFocusOnChange).mock.calls.at(-1);
    expect(call, 'focus moved with useFocusOnChange, as Round does').toBeDefined();
    const [, key, selector] = call!;
    const name = /\[data-focus="([^"]+)"\]/.exec(selector)?.[1];
    return { key, target: name ? byFocus(tree, name) : undefined };
  };

  // milestone plan :127 "VoiceOver"; the typing card's focus as Round has it (roundFocus): Next once
  // answered, Next again after "I was right" (its button goes), the front of each new word.
  it('sends focus to Next once answered, again after "I was right", then to the next word', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    const opened = focused(t.render());
    const answered = check(t, 'banana');
    const onAnswer = focused(answered);
    expect(onAnswer.key).not.toBe(opened.key);
    expect(text(onAnswer.target?.props.children).trim()).toBe('Next');
    const remarked = await tap(t, I_WAS_RIGHT);
    const onRemark = focused(remarked);
    expect(onRemark.key).not.toBe(onAnswer.key);
    expect(text(onRemark.target?.props.children).trim()).toBe('Next');
    const next = await tap(t, 'Next');
    const onNext = focused(next);
    expect(onNext.key).not.toBe(onRemark.key);
    expect(text(onNext.target?.props.children)).toBe('word k1');
  });

  // Added after code review round 1: Gate 1 answer 7, focus after Show me is the next word's front.
  it("sends focus to the next word's front after Show me", async () => {
    const t = mount(dayOf(['k0', 'k1']));
    const opened = focused(t.render());
    const onShowMe = focused(await showMe(t));
    expect(onShowMe.key).not.toBe(opened.key);
    expect(text(onShowMe.target?.props.children)).toBe('word k1');
  });

  // design :11 names the game "Test it first"; the screen's focus home (data-focus="screen", as
  // every screen has, Round.tsx:640) is read first when it opens.
  it('opens on a "Test it first" heading, the screen\'s focus home', () => {
    const tree = mount(dayOf(['k0'])).render();
    const homes = elements(tree).filter((el) => el.props['data-focus'] === 'screen');
    expect(homes).toHaveLength(1);
    expect(text(homes[0].props.children)).toContain('Test it first');
  });

  // milestone plan :123 "Show me, it's new"; the typing card's label as now (TypeCardView.tsx:96).
  it('names the field for the word and the button "Show me, it\'s new"', () => {
    const tree = mount(dayOf(['k0'])).render();
    expect(field(tree)?.props['aria-label']).toBe('Answer for word k0');
    expect(button(tree, SHOW_ME)).toBeDefined();
  });

  // milestone plan :127 "iPhone keyboard": no capitals, no autocorrect, a Done key.
  it('keeps the iPhone keyboard plain: no capitals, no autocorrect or spellcheck, Done', () => {
    const props = field(mount(dayOf(['k0'])).render())?.props;
    expect(props).toMatchObject({
      ...{ autocapitalize: 'off', autocorrect: 'off', spellcheck: false, enterkeyhint: 'done' },
    });
  });
});

// Added after code review round 1 (not the acceptance run): leaving happens once and says why, and
// Gate 1 answers 1 and 4 (the level chip; Sound and Auto-advance), which it left to iPhone checks.
describe('TestFirst: leaving once, the settings and the level chip (review round 1)', () => {
  /** Fake timers for Auto-advance only: Date.now stays the test's clock. */
  const withTimers = async (run: () => Promise<void>) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await run();
    } finally {
      vi.useRealTimers();
    }
  };

  // Today opens the round when the test finished, without asking storage (which may refuse writes).
  it('the last word leaves as finished', async () => {
    const t = mount(dayOf(['k0']));
    await showMe(t);
    expect(t.onExit).toHaveBeenCalledWith(true);
  });

  it('Stop leaves unfinished', async () => {
    const t = mount(dayOf(['k0', 'k1']));
    await tap(t, 'Stop');
    expect(t.onExit).toHaveBeenCalledWith(false);
  });

  // The screen stays up while it slides out: a move-on due then must not save, nor leave again.
  it('after Stop, a pending Auto-advance saves nothing and leaves no second time', () =>
    withTimers(async () => {
      const t = mount(dayOf(['k0']), CARDS, [], { autoAdvance: true });
      check(t, 'meaning k0');
      await tap(t, 'Stop');
      vi.advanceTimersByTime(5000);
      await flush();
      t.render();
      expect(saved()).toEqual([]);
      expect(t.onExit).toHaveBeenCalledOnce();
    }));

  it('a save landing after Stop leaves no second time', async () => {
    const t = mount(dayOf(['k0']));
    let land: (value: Awaited<ReturnType<typeof recordAnswer>>) => void = () => {};
    vi.mocked(recordAnswer).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = resolve;
        }),
    );
    check(t, 'meaning k0');
    button(t.render(), 'Next')!.props.onClick?.();
    await tap(t, 'Stop');
    land({ ok: true, day: dayOf(['k0'], { k0: 'alreadyKnown' }) });
    await flush();
    t.render();
    expect(t.onExit).toHaveBeenCalledOnce();
    expect(t.onDay).not.toHaveBeenCalled();
  });

  // Gate 1 answer 1: a known word shows its level chip, Meet → Recall (best level 1 → 4).
  it('a word typed right first try shows its rise, Meet → Recall', () => {
    const t = mount(dayOf(['k0']));
    // Read as "Meet → to Recall" here: the chip's "to" is for VoiceOver only.
    expect(text(check(t, 'meaning k0'))).toMatch(/Meet→.*Recall/);
  });

  // Gate 1 answer 4: Sound and Auto-advance as in a round.
  it('with Sound on, Check plays the wrong tone for a miss', () => {
    const t = mount(dayOf(['k0', 'k1']), CARDS, [], { sound: true });
    check(t, 'banana');
    expect(playCue).toHaveBeenCalledWith('wrong', expect.anything());
  });

  it('with Sound off, Check plays nothing', () => {
    const t = mount(dayOf(['k0', 'k1']));
    check(t, 'meaning k0');
    expect(playCue).not.toHaveBeenCalled();
  });

  it('with Auto-advance on, a right answer saves and moves on by itself; a miss waits', () =>
    withTimers(async () => {
      const t = mount(dayOf(['k0', 'k1', 'k2']), CARDS, [], { autoAdvance: true });
      check(t, 'meaning k0');
      vi.advanceTimersByTime(5000);
      await flush();
      expect(asked(t.render())).toBe('word k1');
      expect(saved()).toEqual([[DAY, 'k0', 'alreadyKnown']]);
      check(t, 'banana');
      vi.advanceTimersByTime(5000);
      await flush();
      expect(asked(t.render())).toBe('word k1');
    }));
});
