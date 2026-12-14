import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import { playCue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import { buttons, classes, elements, inside, text, type ElementNode } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan.md step 1 (intro view + round wiring) and "After plan round 1" (B1, C1).
// request.md: "New words: an intro showing word and answer, then matching" (milestone 3 item 1).
//
// There is no DOM in these tests, so Round is driven by calling it as a function under a small
// stand-in for preact/hooks that keeps Round's own state between calls (children get throwaway
// state). Saves (todayActions), tones (sound) and focus moves (design/focus) are the seams spied.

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
    // Round's memo deps (day, sound) never change within one test.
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
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(card);
const POOL = CARDS.map((c) => c.back);

type Game = 'choice' | 'flip' | 'typing' | 'matching';
interface Options {
  game?: Game;
  intro?: boolean;
  answered?: string[];
  sound?: boolean;
}
/** Mounts Round over `live`; render() calls it again with the state its handlers have set. */
const mount = (live: StoredCard[], { game = 'matching', intro, answered = [], sound }: Options) => {
  const day: DayRecord = {
    ...{ day: DAY, reviews: [], newCards: live.map((c) => c.key) },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  const props = { day, live, pool: POOL, game, onExit: () => {}, sound, intro };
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
const introCard = (tree: ComponentChildren): ElementNode | undefined =>
  ofClass(tree, 'intro-card')[0];
/** The word the intro card shows, or undefined when no intro card is on stage. */
const introWord = (tree: ComponentChildren) => {
  const shown = introCard(tree);
  if (!shown) return undefined;
  const front = byFocus(shown, 'question')[0];
  return front && text(front.props.children);
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const gotIt = (tree: ComponentChildren) => {
  const b = button(tree, 'Got it');
  expect(b, '"Got it" button').toBeDefined();
  // Code round 1: a Got it within the card's slide-in is ignored, so each tap comes after it.
  vi.setSystemTime(Date.now() + 1_000);
  b!.props.onClick?.();
};
/** Clicks "Got it" `n` times, re-rendering between; returns the tree after the last. */
const through = (render: () => ComponentChildren, n: number) => {
  let tree = render();
  for (let i = 0; i < n; i += 1) {
    gotIt(tree);
    tree = render();
  }
  return tree;
};
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const lastFocus = () => {
  const call = vi.mocked(useFocusOnChange).mock.calls.at(-1);
  expect(call, 'Round called useFocusOnChange').toBeDefined();
  return { key: call![1], selector: call![2] };
};
const progressDone = (tree: ComponentChildren) =>
  elements(tree).find((el) => el.props.role === 'progressbar')?.props['aria-valuenow'];
const leftLine = (tree: ComponentChildren) => text(byFocus(tree, 'screen')[0]?.props.children);

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
  vi.mocked(playCue).mockClear();
  vi.mocked(useFocusOnChange).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a New words round starts with the intro (plan step 1)', () => {
  const ROUND = CARDS.slice(0, 4);

  // plan step 1 "introLeft = the keys of the session's pending cards at mount"; "intro order"
  it('introduces each card one at a time, in the round order', () => {
    const render = mount(ROUND, { intro: true });
    const seen: (string | undefined)[] = [];
    let tree = render();
    for (let i = 0; i < ROUND.length; i += 1) {
      seen.push(introWord(tree));
      gotIt(tree);
      tree = render();
    }
    expect(seen).toEqual(['word k0', 'word k1', 'word k2', 'word k3']);
  });

  // request.md "an intro showing word and answer"; plan step 1 IntroCardView: front and back
  it('the intro card shows the word and its answer', () => {
    const shown = introCard(mount(ROUND, { intro: true })());
    expect(shown, '.intro-card on stage').toBeDefined();
    const words = text(shown!.props.children);
    expect(words).toContain('New word');
    expect(words).toContain('word k0');
    expect(words).toContain('meaning k0');
    expect(words).not.toContain('word k1');
  });

  // plan step 1 '"Got it" drops the first key'; "Got it advances"
  it('"Got it" moves to the next card', () => {
    const render = mount(ROUND, { intro: true });
    expect(introWord(render())).toBe('word k0');
    expect(introWord(through(render, 1))).toBe('word k1');
  });

  // Code round 1: a double tap on Got it must not skip the word sliding in under it.
  it("a second Got it during the next card's slide-in is ignored", () => {
    const render = mount(ROUND, { intro: true });
    gotIt(render());
    const second = button(render(), 'Got it');
    second!.props.onClick?.(); // no time passes: the same double tap
    expect(introWord(render())).toBe('word k1');
  });

  // plan step 1 "While introLeft is non-empty, RoundView shows the intro card ... instead of the
  // game"; request.md "then matching"; "game after the last"
  it('shows no game during the intro, and the matching board after the last card', () => {
    const render = mount(ROUND, { intro: true });
    const during = render();
    expect(byFocus(during, 'board'), 'no board during the intro').toHaveLength(0);
    const after = through(render, ROUND.length);
    expect(introCard(after), 'no intro card after the last').toBeUndefined();
    expect(button(after, 'Got it')).toBeUndefined();
    expect(byFocus(after, 'board'), 'the matching board').toHaveLength(1);
  });

  // plan Goal "(matching, or multiple choice/flip for a round under 4, as PR 1a set)"
  it('a 3-card round plays multiple choice after its intro', () => {
    const render = mount(CARDS.slice(0, 3), { intro: true, game: 'choice' });
    const after = through(render, 3);
    expect(introCard(after)).toBeUndefined();
    const front = byFocus(after, 'question')[0];
    expect(text(front?.props.children)).toBe('word k0');
    expect(ofClass(after, 'choice'), 'the options').toHaveLength(1);
  });

  // plan step 1 "nothing is answered, recorded, played (no tone) or counted (progress bar stays
  // where it was)"; plan Goal "The intro is not scored and saves nothing"
  it('saves nothing, plays no tone and counts nothing during the intro, with Sounds on', async () => {
    const render = mount(ROUND, { intro: true, sound: true });
    let tree = render();
    for (let i = 0; i < ROUND.length; i += 1) {
      expect(progressDone(tree), `progress at intro card ${i}`).toBe(0);
      // plan step 1 'The "N left" line ... shows the round's count'
      expect(leftLine(tree)).toBe(`${ROUND.length} left`);
      gotIt(tree);
      await flush();
      tree = render();
    }
    expect(recordAnswer).not.toHaveBeenCalled();
    expect(playCue).not.toHaveBeenCalled();
    expect(progressDone(tree)).toBe(0);
    expect(leftLine(tree)).toBe(`${ROUND.length} left`);
  });

  // plan step 1 "so each intro card slides in like a question": the keyed .question-enter stage
  it('each intro card is its own keyed stage that slides in', () => {
    const render = mount(ROUND, { intro: true });
    const stage = (tree: ComponentChildren) => {
      const found = ofClass(tree, 'round-stage');
      expect(found).toHaveLength(1);
      expect(classes(found[0])).toContain('question-enter');
      return found[0].key;
    };
    expect(stage(render())).toBe('intro|k0');
    expect(stage(through(render, 1))).toBe('intro|k1');
  });
});

describe('rounds without an intro (plan step 1)', () => {
  // plan step 1 "Round gets prop intro?: boolean (TodayScreen passes running.round.kind ===
  // 'new')": a review round passes false; "review rounds have no intro"
  it.each([
    ['intro omitted', undefined],
    ['intro false', false],
  ])('%s: the game is on stage at once', (_, intro) => {
    const tree = mount(CARDS.slice(0, 4), { intro, game: 'choice' })();
    expect(introCard(tree)).toBeUndefined();
    expect(button(tree, 'Got it')).toBeUndefined();
    expect(text(byFocus(tree, 'question')[0]?.props.children)).toBe('word k0');
  });
});

describe('a resumed New words round (plan step 1)', () => {
  // plan step 1 "A round re-opened after Stop shows the intro again for its unanswered cards
  // only (startSession skips answered ones)"
  it('introduces only the cards not yet answered today', () => {
    const render = mount(CARDS.slice(0, 4), { intro: true, answered: ['k0', 'k2'] });
    const seen: (string | undefined)[] = [];
    let tree = render();
    while (introCard(tree) && seen.length < 10) {
      seen.push(introWord(tree));
      gotIt(tree);
      tree = render();
    }
    expect(seen).toEqual(['word k1', 'word k3']);
  });

  // plan step 1, same line: a round whose cards are all answered has nothing to introduce
  it('a round with every card answered opens on Round done, not an intro', () => {
    const tree = mount(CARDS.slice(0, 2), { intro: true, answered: ['k0', 'k1'] })();
    expect(introCard(tree)).toBeUndefined();
    expect(byFocus(tree, 'done')).toHaveLength(1);
  });
});

describe('B1: the first question is timed from the end of the intro (plan, After round 1)', () => {
  // plan B1 "when the last Got it empties introLeft, Round calls setStep(freshStep()) ...
  // fake timers, a 3-card new-words choice round, 11 s through the intro, right pick at once →
  // saved outcome 'right'"
  // M3 PR 2 removed the slow rule: a right pick is 'recognised' however long the intro took.
  it("a right pick made at once after an 11 s intro is saved as 'recognised'", async () => {
    vi.useFakeTimers({ now: 0 });
    const live = CARDS.slice(0, 3);
    const render = mount(live, { intro: true, game: 'choice' });
    let tree = render();
    for (let i = 0; i < 3; i += 1) {
      vi.advanceTimersByTime(11_000 / 3 + 1);
      gotIt(tree);
      tree = render();
    }
    expect(introCard(tree)).toBeUndefined();
    const right = buttons(tree).find((b) => text(b.props.children).includes('meaning k0'));
    expect(right, 'the right option').toBeDefined();
    right!.props.onClick?.();
    tree = render();
    const next = button(tree, 'Next');
    expect(next, 'Next after the pick').toBeDefined();
    next!.props.onClick?.();
    await flush();
    expect(recordAnswer).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordAnswer).mock.calls[0].slice(0, 3)).toEqual([DAY, 'k0', 'recognised']);
  });
});

describe('C1: focus moves to each intro word, then to the game (plan, After round 1)', () => {
  // plan C1 "after each Got it, document.activeElement is the next intro front; after the last,
  // the board (or first question)"; plan step 1 "key intro|<card key>, focus the front". Without a
  // DOM: the key and selector Round hands useFocusOnChange, and what that selector finds.
  const QUESTION = '[data-focus="question"]';

  it('in a matching round: each intro front, then the board', () => {
    const render = mount(CARDS.slice(0, 4), { intro: true });
    let tree = render();
    expect(lastFocus()).toEqual({ key: 'intro|k0', selector: QUESTION });
    for (const key of ['k1', 'k2', 'k3']) {
      gotIt(tree);
      tree = render();
      expect(lastFocus()).toEqual({ key: `intro|${key}`, selector: QUESTION });
      // One expansion of the tree, so the intro card and its front are the same nodes.
      const all = elements(tree);
      const target = all.filter((el) => el.props['data-focus'] === 'question');
      expect(target, 'one focus target').toHaveLength(1);
      const shownCard = all.find((el) => classes(el).includes('intro-card'));
      expect(shownCard && inside(shownCard, target[0]), 'the front is in the intro card').toBe(
        true,
      );
      expect(text(target[0].props.children)).toBe(`word ${key}`);
      expect(target[0].props.tabIndex ?? target[0].props.tabindex).toBe(-1);
    }
    gotIt(tree);
    tree = render();
    expect(lastFocus()).toEqual({ key: 'board|k0 k1 k2 k3', selector: '[data-focus="board"]' });
    expect(byFocus(tree, 'board')).toHaveLength(1);
  });

  it('in a choice round: the last intro front, then the first question', () => {
    const render = mount(CARDS.slice(0, 3), { intro: true, game: 'choice' });
    const tree = through(render, 3);
    expect(lastFocus()).toEqual({ key: 'q|k0|false', selector: QUESTION });
    const target = byFocus(tree, 'question');
    expect(target).toHaveLength(1);
    expect(text(target[0].props.children)).toBe('word k0');
  });
});
