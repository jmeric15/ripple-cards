import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, ready, rowLeads as rowButtons, shown, stripAriaHidden } from './fixtures';
import { Round } from './Round';
import * as sessionModule from './session';
import { liveCards, type Session } from './session';
import { buttons, byClass, classes, elements, spoken, text, type ButtonNode } from './testVnodes';
import { recordAnswer, type TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, plan.md step 1 (D1–D6). request.md "Agreed": rows say "Continue" with "N of M left"
// when part-done; re-asks pending at exit are kept for the day (in memory) so Continue asks them;
// N3 keyed by card key; practice excluded.
//
// No DOM. One stand-in for preact/hooks (as keep-going-today): Round and TodayScreen keep their
// state between calls; TodayScreen's effects run after each render. Saves and loads are mocked.
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false },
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
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('./todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./todayActions')>()),
  recordAnswer: vi.fn(async () => ({ ok: true })),
  loadToday: vi.fn(async () => loaded),
  addExtraRound: vi.fn(),
}));
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- the plan's new exports, looked up so a missing one fails its own test --------------------
type Answered = DayRecord['answered'];
type Kept = { day: string; keys: string[] };
const lookup = <F,>(name: string): F => {
  const fn = (sessionModule as unknown as Record<string, F | undefined>)[name];
  expect(fn, `session.ts exports ${name}`).toBeTypeOf('function');
  return fn!;
};
type StartSession = (l: StoredCard[], a: Answered, r?: string[]) => Session;
const startSession = (live: StoredCard[], answered: Answered, reasks?: string[]) =>
  lookup<StartSession>('startSession')(live, answered, reasks);
const pendingReasks = (s: Session) => lookup<(s: Session) => string[]>('pendingReasks')(s);
type KeepReasks = (kept: Kept, dayKey: string, roundKeys: string[], reasks: string[]) => Kept;
const keepReasks: KeepReasks = (...args) => lookup<KeepReasks>('keepReasks')(...args);

const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3'].map(card);
const items = (s: Session) => s.pending.map((item) => [item.card.key, item.reask]);

describe('session.ts (plan step 1, D2, D3)', () => {
  // D3 "unanswered live cards as now, then live cards whose key is in reasks and already
  // answered, as { card, reask: true }"; "A re-ask key not in this round's live cards, or still
  // unanswered, adds nothing extra"
  it('startSession asks a kept, answered key again after the unanswered cards', () => {
    const s = startSession(CARDS, { k0: 'wrong', k1: 'right' }, ['k0', 'k9', 'k2']);
    expect(items(s)).toEqual([
      ['k2', false],
      ['k3', false],
      ['k0', true],
    ]);
    expect(s.missed).toBe(0);
  });

  // D3 `reasks = []`: without it, as before
  it('startSession without reasks asks only the unanswered cards', () => {
    expect(items(startSession(CARDS, { k0: 'wrong' }))).toEqual([
      ['k1', false],
      ['k2', false],
      ['k3', false],
    ]);
  });

  // plan step 1 "archived card dropped via liveCards"
  it('an archived card kept as a re-ask is not asked', () => {
    const live = liveCards(['k0', 'k1'], [{ ...card('k0'), archived: true }, card('k1')]);
    expect(items(startSession(live, { k0: 'wrong', k1: 'right' }, ['k0']))).toEqual([]);
  });

  // D2 "pendingReasks(session) (keys of pending reask: true items)"
  it('pendingReasks lists the pending re-asks only', () => {
    const s: Session = {
      pending: [
        { card: card('k2'), reask: false },
        { card: card('k0'), reask: true },
      ],
      missed: 1,
    };
    expect(pendingReasks(s)).toEqual(['k0']);
    expect(pendingReasks({ pending: [], missed: 0 })).toEqual([]);
  });

  // D2 "a different day starts empty; else (kept keys not in this round's cards) ∪ reasks"
  const D = '2026-03-10';
  it.each([
    ['a new day starts empty', { day: '2026-03-09', keys: ['k5'] }, ['k1'], ['k1']],
    ["this round's old keys are replaced", { day: D, keys: ['k0'] }, ['k1'], ['k1']],
    ["other rounds' keys are kept", { day: D, keys: ['k5'] }, ['k0'], ['k0', 'k5']],
    ['finishing a round clears its keys', { day: D, keys: ['k0', 'k5'] }, [], ['k5']],
  ])('keepReasks: %s', (_, kept, reasks, want) => {
    const next = keepReasks(kept, D, ['k0', 'k1'], reasks);
    expect([next.day, [...next.keys].sort()]).toEqual([D, want]);
  });
});

// --- Round (intro-round harness, with reasks and onExit) ----------------------------------------
interface Options {
  game?: 'choice' | 'matching';
  intro?: boolean;
  answered?: string[];
  reasks?: string[];
  onExit?: (reasks: string[]) => void;
}
const mount = (live: StoredCard[], options: Options) => {
  const { game = 'choice', intro, answered = [], reasks, onExit = () => {} } = options;
  const day: DayRecord = {
    ...{ day: '2026-12-14', reviews: [], newCards: live.map((c) => c.key) },
    answered: Object.fromEntries(answered.map((k) => [k, 'wrong' as const])),
  };
  const props = { day, live, pool: CARDS.map((c) => c.back), game, onExit, intro, reasks };
  hooks.slots = [];
  return () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof props) => ComponentChildren)(props);
    } finally {
      hooks.owned = false;
    }
  };
};
const byFocus = (tree: ComponentChildren, name: string) =>
  elements(tree).filter((el) => el.props['data-focus'] === name);
const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const word = (tree: ComponentChildren) => text(byFocus(tree, 'question')[0]?.props.children);
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** Picks the right or a wrong option of the multiple-choice question on stage, then Next. */
const answerOnStage = async (render: () => ComponentChildren, right: boolean) => {
  const key = word(render()).split(' ').at(-1);
  const pick = buttons(ofClass(render(), 'choice')[0]).find(
    (b) => (text(b.props.children) === `meaning ${key}`) === right,
  );
  expect(pick, `a ${right ? 'right' : 'wrong'} option for ${key}`).toBeDefined();
  pick!.props.onClick?.();
  button(render(), 'Next')!.props.onClick?.();
  await flush();
  return render();
};

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
});

describe('Round with kept re-asks (plan step 1, D2, D3, D6)', () => {
  // D2 "the close button passes pendingReasks(session)"
  it('Stop after a miss passes the missed key to onExit', async () => {
    const onExit = vi.fn();
    const tree = await answerOnStage(mount(CARDS, { onExit }), false);
    const close = buttons(tree).find((b) => (b.props as { class?: string }).class === 'btn--close');
    expect(close, 'the close button').toBeDefined();
    close!.props.onClick?.();
    expect(onExit.mock.calls).toEqual([[['k0']]]);
  });

  // D2 "RoundDone's Back passes []"
  it("Round done's Back passes no re-asks", async () => {
    const onExit = vi.fn();
    const render = mount(CARDS.slice(0, 2), { onExit });
    for (const right of [false, true, true]) await answerOnStage(render, right);
    // 6.9: Round done's Back waits out a tap meant for Next (exitReady).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 1_000);
    button(render(), 'Back to today')!.props.onClick?.();
    vi.useRealTimers();
    expect(onExit.mock.calls).toEqual([[[]]]);
  });

  // D3 the re-ask after the unanswered, "not recorded"; D6 "N left" counts it as not done;
  // r1 a-B "started.cards counts only non-re-ask items" (3 cards, all right first time)
  it('asks a kept re-ask last, saves nothing for it, and leaves it out of Round done', async () => {
    const render = mount(CARDS, { answered: ['k0'], reasks: ['k0'] });
    let tree = render();
    expect(text(byFocus(tree, 'screen')[0]?.props.children)).toBe('4 left');
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push(word(tree));
      tree = await answerOnStage(render, true);
    }
    expect(seen).toEqual(['word k1', 'word k2', 'word k3', 'word k0']);
    expect(vi.mocked(recordAnswer).mock.calls.map((call) => call[1])).not.toContain('k0');
    expect(recordAnswer).toHaveBeenCalledTimes(3);
    expect(byFocus(tree, 'done')).toHaveLength(1);
    // M7 T2.3a: the summary tiles became the round result's score.
    const summary = text(ofClass(tree, 'round-result')[0]?.props.children);
    expect(summary).toMatch(/^3 \/ 3\s*right first time/);
  });

  // r1 a-C "the intro lists only non-re-ask items"
  it('does not introduce a kept re-ask in a New words round', () => {
    const render = mount(CARDS, {
      game: 'matching',
      intro: true,
      answered: ['k0'],
      reasks: ['k0'],
    });
    const seen: string[] = [];
    for (let tree = render(); ofClass(tree, 'intro-card').length > 0 && seen.length < 9;) {
      seen.push(word(tree));
      vi.setSystemTime(Date.now() + 1_000); // past the intro card's slide-in guard
      button(tree, 'Got it')!.props.onClick?.();
      tree = render();
    }
    vi.useRealTimers();
    expect(seen).toEqual(['word k1', 'word k2', 'word k3']);
  });

  // plan step 1 "a matching round with reasks still opens a board"
  it('a matching round with a kept re-ask opens a board', () => {
    const tree = mount(CARDS, { game: 'matching', answered: ['k0'], reasks: ['k0'] })();
    expect(byFocus(tree, 'board')).toHaveLength(1);
  });
});

// --- Today rows (D1) ----------------------------------------------------------------------------
type Props = Parameters<typeof TodayView>[0];
type Ready = Extract<TodayState, { status: 'ready' }>;
const props = (state: TodayState): Props => ({
  ...{ state, onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
  ...{ backupDue: false, onBackup: () => {}, onSettings: () => {}, onLearnMore: () => {} },
});
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
/** What VoiceOver reads. M14 14.3b-3: a row is one button, its spoken name led by "Start <name>". */
const heard = (markup: string) => shown(stripAriaHidden(markup));
/** k0–k3 reviewed and done; k4, k5 new, in one Keep going round with `answered` of them done. */
const withExtra = (answered: string[]): TodayState => {
  const base = ready(deck(6), ['k0', 'k1', 'k2', 'k3', ...answered]) as Ready;
  const day = { ...base.day!, reviews: ['k0', 'k1', 'k2', 'k3'], extraRounds: [['k4', 'k5']] };
  return { ...base, day };
};

describe('Today rows: Start, Continue or done (plan step 1, D1)', () => {
  const MC = 'Choice';
  it.each([
    // D1 "a round with done 0 keeps 'N left' and Start"
    ['a queue round not begun', ready(deck(4)), `Recognise — ${MC} , 4 cards`, 'Start Recognise'],
    // D1 "${total − done} of ${total} left · Game"; "Continue round N" (M14 14.3a-2: the level, "Continue Recognise")
    [
      'a part-done queue round',
      ready(deck(4), ['k1']),
      `Recognise — ${MC} , 3 of 4 left`,
      'Continue Recognise',
    ],
    [
      'an extra round not begun',
      withExtra([]),
      `More new words — ${MC} , 2 left`,
      'Start More new words',
    ],
    // D1 "Continue extra round N"
    [
      'a part-done extra round',
      withExtra(['k4']),
      `More new words — ${MC} , 1 of 2 left`,
      'Continue More new words',
    ],
  ])('%s', (_, state, row, label) => {
    const markup = html(state);
    expect(heard(markup)).toContain(row);
    expect(rowButtons(markup)).toEqual([label]);
  });

  // D1 "complete unchanged"
  it('a complete round has no button', () => {
    const markup = html(ready(deck(4), ['k0', 'k1', 'k2', 'k3']));
    // Level practice LP2 changed (G13): "done, 4 of 4 right" in its games' place.
    expect(shown(stripAriaHidden(markup))).toContain('Recognise — done, 4 of 4 right');
    expect(rowButtons(markup)).toEqual([]);
  });
});

// --- TodayScreen keeps re-asks for the day (D2, D4, D5) -----------------------------------------
const AT = Date.UTC(2026, 2, 10);
const sched: Schedule = {
  ...{ due: AT, lastReview: AT - 86_400_000, difficulty: 5, reps: 3, stability: 2, lapses: 0 },
};
/** Four reviewed cards k0–k3 due on `day` (one Multiple choice round), `answered` done. */
const today = (answered: string[], day = '2026-03-10'): TodayState => {
  const state = ready(
    deck(4).map((c) => ({ ...c, schedule: sched })),
    answered,
  ) as Ready;
  return { ...state, day: { ...state.day!, day }, streak: 3 };
};
let loaded: TodayState = today([]);

describe('TodayScreen keeps re-asks for the day (plan step 1, D2, D4, D5)', () => {
  type Shown = VNode<Record<string, unknown>>;
  const render = () => {
    hooks.i = 0;
    hooks.owned = true;
    let tree: Shown;
    try {
      tree = (TodayScreen as () => Shown)();
    } finally {
      hooks.owned = false;
    }
    hooks.effects.splice(0).forEach((run) => run());
    return { key: tree.props.name, screen: tree.props.children as Shown };
  };
  const settle = async () => {
    for (let n = 0; n < 3; n++) {
      render();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return render();
  };
  const todayHtml = (view: Shown) =>
    renderToString(<TodayView {...(view.props as unknown as Props)} />);
  const click = (view: Shown, label: (b: ButtonNode) => boolean) => {
    const found = buttons(TodayView(view.props as unknown as Props)).find(label);
    if (!found) throw new Error('no such button');
    found.props.onClick?.();
  };
  // M14 14.3b-3: a row's button is named by its content ("Start Recognise — …").
  const ariaIs = (label: string) => (b: ButtonNode) => spoken(b).startsWith(`${label} — `);
  const reasksOf = (view: Shown) => (view.props.reasks as string[] | undefined) ?? [];
  /** Opens the Recognise round, then leaves it with `reasks` once `after` is what loads. */
  const stopRound = async (reasks: string[], after: TodayState) => {
    loaded = today([]);
    click((await settle()).screen, ariaIs('Start Recognise'));
    const round = await settle();
    expect(round.key).toBe('round-0');
    loaded = after;
    (round.screen.props.onExit as (r: string[]) => void)(reasks);
    return settle();
  };

  beforeEach(() => {
    hooks.slots = [];
    vi.stubGlobal('localStorage', undefined); // default settings
    vi.stubGlobal('document', {
      ...{ visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    hooks.cleanups.splice(0).forEach((stop) => stop());
    vi.unstubAllGlobals();
  });

  // M14 14.3a-2 (from mixed-rows): a row opens its own round, with its stages, named by its level
  it('Start Recognise opens Round with its stages, titled "Recognise"', async () => {
    loaded = today([]);
    click((await settle()).screen, ariaIs('Start Recognise'));
    const { key, screen } = render();
    expect(key).toBe('round-0');
    const stages = screen.props.stages as { game: string; cards: { key: string }[] }[];
    expect(stages.map((s) => `${s.game}: ${s.cards.map((c) => c.key).join(' ')}`)).toEqual([
      'choice: k0 k1 k2 k3',
    ]);
    expect(screen.props.title).toBe('Recognise');
  });

  // request.md "re-asks pending at exit are kept for the day (in memory) so Continue asks them";
  // D1 row; D2 "Round gets reasks = kept keys when kept.day is that day"
  it('Continue reopens the round with the re-asks kept at Stop', async () => {
    const back = await stopRound(['k0'], today(['k0', 'k3']));
    expect(back.key).toBe('today');
    expect(heard(todayHtml(back.screen))).toContain('Recognise — Choice , 2 of 4 left');
    click(back.screen, ariaIs('Continue Recognise'));
    const again = render();
    expect(again.key).toBe('round-0');
    expect(again.screen.props.reasks).toEqual(['k0']);
  });

  // D2 "a different day starts empty"
  it('a new day drops the kept re-asks', async () => {
    const back = await stopRound(['k0'], today(['k0', 'k3'], '2026-03-11'));
    click(back.screen, ariaIs('Continue Recognise'));
    const again = render();
    expect(again.key).toBe('round-0');
    expect(reasksOf(again.screen)).toEqual([]);
  });

  // D5 "A row whose cards are all answered is complete even with kept re-asks"
  it('a round with every card answered is done, with no Continue, despite kept re-asks', async () => {
    const back = await stopRound(['k0'], today(['k0', 'k1', 'k2', 'k3']));
    const markup = todayHtml(back.screen);
    // Level practice LP2 changed (G13): the done row reads "done, …" in its games' place and, its
    // words being reviewed, opens Recognise's practice; still no Start or Continue (D5).
    expect(shown(stripAriaHidden(markup))).toContain('Recognise — done,');
    expect(rowButtons(markup)).toEqual(['Practise Recognise']);
  });

  // D4 "Practice is excluded: its Round gets no reasks and its exit ignores the argument"
  it('practice gets no re-asks, and leaving it keeps none', async () => {
    loaded = today(['k0', 'k1', 'k2', 'k3']);
    // M16 16.2 plan "Size": the Practise tile by its name (`.keep-going__tile-name`), not its text
    const practise = (b: ButtonNode) =>
      /^Practise \d+ weak words?$/.test(text(byClass(b, 'keep-going__tile-name')).trim());
    click((await settle()).screen, practise);
    const first = await settle();
    expect(first.key).toBe('practice');
    expect(reasksOf(first.screen)).toEqual([]);
    // Back on a day where Recognise is part-done (k0 answered): had practice kept k0, Continue
    // would ask it again.
    loaded = today(['k0']);
    (first.screen.props.onExit as (r: string[]) => void)(['k0']);
    click((await settle()).screen, ariaIs('Continue Recognise'));
    const next = await settle();
    expect(next.key).toBe('round-0');
    expect(reasksOf(next.screen)).toEqual([]);
  });
});
