import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import { playCue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { Round } from './Round';
import { buttons, classes, elements, text, type ElementNode } from './testVnodes';

// Acceptance, plan.md step 2 (Round: the Next card, its Start guard, focus keys), with the
// "Amendments after plan review r1" (F1 one-stage rounds byte-identical, F2 practice is the only
// staged Round in this PR, F3 stageShownAt guard, F7 the count). request.md:21 "Inside a round the
// games run in stages: multiple choice → typing → new words … A short "Next: Typing" style card
// marks each change of game; it must respect Reduce Motion, and focus/VoiceOver must land
// sensibly." request.md:25 "Everything else keeps working: … Keep going (Learn new words and
// Practise weak words)".
//
// No DOM: Round is called as a function under a stand-in for preact/hooks that keeps Round's own
// state between calls (pattern from practice-round.acceptance.test.tsx). Date.now is stubbed so
// the 240 ms Start guard (motion.base) and the flip-card turn are under the test's control.

const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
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
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, recordAnswer: vi.fn(async () => ({ ok: true })) };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

const DAY = '2026-12-14';
/** motion.base: the Next card's Start waits this long after the card appears (plan Round). */
const ENTER_MS = 240;
/** motion.flip: a flip card can be graded once it has turned. */
const FLIP_MS = 400;

const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(card);
// Five distinct backs, so multiple choice never falls back to flip.
const POOL = CARDS.map((c) => c.back);
const TWO = CARDS.slice(0, 2);

type Game = 'choice' | 'flip' | 'typing' | 'matching';
interface Options {
  practice?: boolean;
  game?: Game;
  pool?: string[];
  sound?: boolean;
  onExit?: (reasks: string[]) => void;
}
/** Mounts Round over `live`: practice (game 'choice') plays multiple choice, then typing. */
const mount = (live: StoredCard[], options: Options = {}) => {
  const { practice = true, game = 'choice', pool = POOL, sound = false } = options;
  const day: DayRecord = {
    ...{ day: DAY, reviews: live.map((c) => c.key), newCards: [] },
    answered: {},
  };
  const onExit = options.onExit ?? (() => {});
  // LT2a: Round no longer builds practice's two stages itself (Practise weak words went), so they're handed in.
  const stages =
    practice && game === 'choice'
      ? [
          { game: 'choice' as const, cards: live },
          { game: 'typing' as const, cards: live },
        ]
      : [{ game, cards: live, intro: false }];
  const props = { day, stages, pool, onExit, practice, sound };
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

let clock = 1_000_000;
let now: MockInstance<() => number>;
beforeEach(() => {
  clock = 1_000_000;
  now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.mocked(useFocusOnChange).mockClear();
  vi.mocked(playCue).mockClear();
});
afterEach(() => {
  now.mockRestore();
});

const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const byFocus = (tree: ComponentChildren, name: string) =>
  elements(tree).filter((el) => el.props['data-focus'] === name);
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ').trim();
const stageCard = (tree: ComponentChildren): ElementNode | undefined =>
  ofClass(tree, 'stage-card')[0];
/** What is on stage: a Next card's title, the question kind and its word, or 'done'. */
const onStage = (tree: ComponentChildren): string => {
  if (byFocus(tree, 'done').length > 0) return 'done';
  const next = stageCard(tree);
  if (next) return flat(byFocus(next, 'question')[0]?.props.children);
  const word = text(byFocus(tree, 'question')[0]?.props.children);
  if (ofClass(tree, 'choice').length > 0) return `choice ${word}`;
  if (ofClass(tree, 'typing').length > 0) return `typing ${word}`;
  if (button(tree, 'Show answer')) return `flip ${word}`;
  return `other ${word}`;
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** The RoundView element Round renders (its only child), for its typing handler. */
const view = (tree: ComponentChildren) =>
  (tree as VNode<{ children: VNode<{ onSubmit: (s: string) => void }> }>).props.children;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const progress = (tree: ComponentChildren) => {
  const bar = elements(tree).find((el) => el.props.role === 'progressbar');
  return { now: bar?.props['aria-valuenow'], max: bar?.props['aria-valuemax'] };
};
const fillClass = (tree: ComponentChildren) =>
  ofClass(tree, 'round-progress__fill')
    .flatMap(classes)
    .find((c) => c.startsWith('round-progress__fill--'));
const lastFocus = () => {
  const call = vi.mocked(useFocusOnChange).mock.calls.at(-1);
  return { key: call?.[1], selector: call?.[2] };
};
const options = (tree: ComponentChildren) =>
  buttons(ofClass(tree, 'choice')[0]).map((b) => text(b.props.children));

/** Answers the question on stage right or wrong, through the UI, then returns the next tree. */
const answerOnStage = async (render: () => ComponentChildren, right: boolean) => {
  let tree = render();
  const stage = onStage(tree);
  const key = stage.split(' ').at(-1)!;
  if (stage.startsWith('flip')) {
    button(tree, 'Show answer')!.props.onClick?.();
    clock += FLIP_MS;
    button(render(), right ? 'Knew it' : "Didn't know")!.props.onClick?.();
    await flush();
    return render();
  }
  if (stage.startsWith('choice')) {
    const choices = buttons(ofClass(tree, 'choice')[0]);
    const pick = choices.find((b) => (text(b.props.children) === `meaning ${key}`) === right);
    expect(pick, `a ${right ? 'right' : 'wrong'} option`).toBeDefined();
    pick!.props.onClick?.();
  } else if (stage.startsWith('typing')) {
    view(tree).props.onSubmit(right ? `meaning ${key}` : 'zzz');
  } else {
    throw new Error(`not a question: ${stage}`);
  }
  tree = render();
  const next = button(tree, 'Next');
  expect(next, 'Next after answering').toBeDefined();
  next!.props.onClick?.();
  await flush();
  return render();
};
const play = async (render: () => ComponentChildren, answers: boolean[]) => {
  let tree = render();
  for (const right of answers) tree = await answerOnStage(render, right);
  return tree;
};
/** Waits out the Start guard, then taps Start on the Next card. */
const start = (render: () => ComponentChildren, wait = ENTER_MS) => {
  clock += wait;
  const go = button(render(), 'Start');
  expect(go, 'Start on the Next card').toBeDefined();
  go!.props.onClick?.();
  return render();
};

describe('the Next card between stages (plan step 2)', () => {
  // plan Round "Never before the first stage"
  it('shows no Next card before the first stage', () => {
    const tree = mount(TWO)();
    expect(stageCard(tree)).toBeUndefined();
    expect(onStage(tree)).toBe('choice word k0');
  });

  // request.md:21 'A short "Next: Typing" style card marks each change of game'
  it('after the last multiple-choice answer, shows "Next: Typing" instead of a question', async () => {
    const tree = await play(mount(TWO), [true, true]);
    expect(stageCard(tree), 'a .card.stage-card').toBeDefined();
    expect(classes(stageCard(tree)!)).toContain('card');
    expect(onStage(tree)).toBe('Next: Typing');
    expect(ofClass(tree, 'choice')).toHaveLength(0);
    expect(ofClass(tree, 'typing')).toHaveLength(0);
  });

  // request.md:21 "focus/VoiceOver must land sensibly"; plan Round: h3 "Next: <stageName>"
  // (data-focus="question", tabIndex -1)
  it('puts the focus target on its title, an h3 VoiceOver can land on', async () => {
    const tree = await play(mount(TWO), [true, true]);
    const titles = byFocus(stageCard(tree), 'question');
    expect(titles).toHaveLength(1);
    expect(titles[0].type).toBe('h3');
    expect(titles[0].props.tabIndex).toBe(-1);
    expect(flat(titles[0].props.children)).toBe('Next: Typing');
  });

  // plan Round: the typing line "Type the answer for each word." with the stage's count ("4
  // words"); amendment F7: count = first-pass pending items of the head's stage
  it.each([
    [2, '2 words'],
    [5, '5 words'],
  ])('with %i words, says what to do and counts "%s"', async (n, count) => {
    const tree = await play(mount(CARDS.slice(0, n)), Array(n).fill(true));
    expect(stageCard(tree), 'the Next card').toBeDefined();
    const said = flat(stageCard(tree)!.props.children);
    expect(said).toContain('Type the answer for each word.');
    expect(said).toContain(count);
  });

  // plan Round: "a .round-actions Start btn--block"
  it('has a full-width Start button in its actions', async () => {
    const tree = await play(mount(TWO), [true, true]);
    const actions = ofClass(stageCard(tree), 'round-actions');
    expect(actions).toHaveLength(1);
    const go = buttons(actions[0]).find((b) => text(b.props.children).trim() === 'Start');
    expect(go, 'Start').toBeDefined();
    expect(classes(go as ElementNode)).toContain('btn--block');
  });

  // plan Round: "Start sets stageSeen" — the typed pass begins
  it('Start shows the first typed question', async () => {
    const render = mount(TWO);
    await play(render, [true, true]);
    expect(onStage(start(render))).toBe('typing word k0');
  });

  // plan Round + amendment F3: "Start is ignored for motion.base (240 ms) after the card appears",
  // so a double tap on the last question's Next can't skip it
  it('ignores Start for 240 ms after the card appears', async () => {
    const render = mount(TWO);
    await play(render, [true, true]);
    expect(onStage(start(render, ENTER_MS - 1))).toBe('Next: Typing');
    expect(onStage(start(render, 1))).toBe('typing word k0');
  });

  // request.md:21 "it must respect Reduce Motion": plan "It sits in the keyed
  // .round-stage.question-enter div like every question, so it slides in, and Reduce Motion gives
  // the still version (existing CSS)"; questionKey "stage|<i>"
  it('sits in the keyed .round-stage.question-enter, keyed stage|1', async () => {
    const tree = await play(mount(TWO), [true, true]);
    expect(stageCard(tree), 'the Next card').toBeDefined();
    const stage = ofClass(tree, 'round-stage')[0];
    expect(classes(stage)).toContain('question-enter');
    expect(stage.key).toBe('stage|1');
    // By class: the helpers re-render function components on each walk, so vnodes differ by identity.
    expect(ofClass(stage.props.children, 'stage-card')).toHaveLength(1);
  });

  // request.md:21 "focus/VoiceOver must land sensibly"; plan "roundFocus take the pending stage
  // card: key stage|<i>, focus [data-focus="question"]; Start then moves focus to the next
  // question"
  it('moves focus to the Next card, then to the typed question on Start', async () => {
    const render = mount(TWO);
    await play(render, [true, true]);
    expect(lastFocus()).toEqual({ key: 'stage|1', selector: '[data-focus="question"]' });
    start(render);
    expect(lastFocus()).toEqual({ key: 'q|k0|typing|false', selector: '[data-focus="question"]' });
  });

  // plan Round "No tone"
  it('plays no tone for the card or for Start', async () => {
    const render = mount(TWO, { sound: true });
    await play(render, [true, true]);
    vi.mocked(playCue).mockClear();
    start(render);
    expect(playCue).not.toHaveBeenCalled();
  });

  // plan Round: "RoundHead colour follows the head's game (now: the next stage's colour shows
  // under its Next card)"; amendment "RoundHead on a Next card (done unchanged, colour = next
  // stage)"
  it('keeps the bar where it was, in the next stage colour', async () => {
    const tree = await play(mount(TWO), [true, true]);
    expect(stageCard(tree), 'the Next card').toBeDefined();
    expect(progress(tree)).toEqual({ now: 2, max: 4 });
    expect(fillClass(tree)).toBe('round-progress__fill--typing');
  });

  // request.md:25 Continue with kept re-asks; amendment "Stop on a Next card → onExit gets
  // pending re-asks" (practice keeps none, so none are passed)
  it('Stop on a Next card leaves with the pending re-asks', async () => {
    const onExit = vi.fn();
    const render = mount(TWO, { onExit });
    const tree = await play(render, [true, true]);
    expect(stageCard(tree)).toBeDefined();
    button(tree, 'Stop')!.props.onClick?.();
    expect(onExit).toHaveBeenCalledWith([]);
  });
});

describe('a practice round runs in two stages (plan step 2, amendment F2)', () => {
  // request.md:21 "multiple choice → typing"; plan Screens changed "Practice order"
  it('asks each word as multiple choice, then "Next: Typing", then each typed', async () => {
    const render = mount(TWO);
    const seen = [onStage(render())];
    seen.push(onStage(await answerOnStage(render, true)));
    seen.push(onStage(await answerOnStage(render, true)));
    seen.push(onStage(start(render)));
    seen.push(onStage(await answerOnStage(render, true)));
    seen.push(onStage(await answerOnStage(render, true)));
    expect(seen).toEqual([
      'choice word k0',
      'choice word k1',
      'Next: Typing',
      'typing word k0',
      'typing word k1',
      'done',
    ]);
  });

  // plan step 3 / Screens changed: "a missed multiple-choice word is asked again before the typed
  // pass"; re-asks keep their stage, so no Next card before one
  it('asks a missed multiple-choice word again before the Next card', async () => {
    const render = mount(TWO);
    const afterMiss = await play(render, [false, true]);
    expect(stageCard(afterMiss)).toBeUndefined();
    expect(onStage(afterMiss)).toBe('choice word k0');
    expect(onStage(await answerOnStage(render, true))).toBe('Next: Typing');
    expect(onStage(start(render))).toBe('typing word k0');
  });

  // amendment "practice with < 4 backs still shows Next: Typing": the first stage plays flip
  it('with under 4 distinct backs, flips first, then still shows "Next: Typing"', async () => {
    const render = mount(TWO, { pool: TWO.map((c) => c.back) });
    expect(onStage(render())).toBe('flip word k0');
    expect(onStage(await play(render, [true, true]))).toBe('Next: Typing');
  });

  // plan N1 "practice keeps its own choice seed" (${dayKey}|${key}|choice): layouts captured from
  // main at 0706f3a
  it("keeps practice's own option layouts", async () => {
    const render = mount(TWO);
    expect(options(render())).toEqual(['meaning k0', 'meaning k1', 'meaning k3', 'meaning k4']);
    expect(options(await answerOnStage(render, true))).toEqual([
      'meaning k2',
      'meaning k1',
      'meaning k0',
      'meaning k3',
    ]);
  });
});

describe('a one-stage round is unchanged (plan step 2, amendment F1)', () => {
  // request.md:25 "Everything else keeps working"; amendment F1 "questionKey, the seed and
  // RoundHead keys stay byte-identical for every one-stage round". Layouts captured from main at
  // 0706f3a (seed ${dayKey}|${key}).
  it('keeps its question keys, focus keys and option layouts, with no Next card', async () => {
    const render = mount(TWO, { practice: false });
    let tree = render();
    const keys = [ofClass(tree, 'round-stage')[0]?.key];
    const focus = [lastFocus().key];
    const layouts = [options(tree)];
    tree = await answerOnStage(render, true);
    keys.push(ofClass(tree, 'round-stage')[0]?.key);
    focus.push(lastFocus().key);
    layouts.push(options(tree));
    expect(stageCard(tree)).toBeUndefined();
    expect(keys).toEqual(['q|k0|false', 'q|k1|false']);
    expect(focus).toEqual(['q|k0|false', 'q|k1|false']);
    expect(layouts).toEqual([
      ['meaning k0', 'meaning k2', 'meaning k1', 'meaning k3'],
      ['meaning k1', 'meaning k3', 'meaning k2', 'meaning k0'],
    ]);
    expect(onStage(await answerOnStage(render, true))).toBe('done');
  });

  it('a typing round opens on its question, not a Next card', () => {
    const tree = mount(TWO, { practice: false, game: 'typing' })();
    expect(stageCard(tree)).toBeUndefined();
    expect(onStage(tree)).toBe('typing word k0');
  });
});

describe('.stage-card styles (plan step 2)', () => {
  const css = stylesheets();
  const rules = [...css.matchAll(/([^{}]*\.stage-card[^{}]*)\{([^}]*)\}/g)];

  // plan step 2 "app.css .stage-card (centered title 2xl/800 like the intro front, muted line)"
  it('app.css styles .stage-card', () => {
    expect(rules.length).toBeGreaterThan(0);
  });

  // request.md:21 "must respect Reduce Motion": the card moves only through .question-enter, which
  // already has a Reduce Motion rule; plan Tests "no new animation"
  it('adds no animation or transition of its own', () => {
    expect(rules.map((r) => r[2]).join(';')).not.toMatch(/animation|transition/);
  });
});
