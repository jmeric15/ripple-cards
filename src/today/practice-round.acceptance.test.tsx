import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { shown } from './fixtures';
import { questionKey, Round, RoundDone } from './Round';
import * as sessionModule from './session';
import { answer, type Session } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan.md step 1 (Session + Round) with D4. request.md:18 "Practise weak cards
// (most-missed/least-stable, choice then typing, no schedule change)"; request.md:31–33 "each asked
// as multiple choice and then typed; practice changes nothing stored (no schedule, log, answers,
// streak or day state)".
//
// No DOM: Round is called as a function under a stand-in for preact/hooks that keeps Round's own
// state between calls (pattern from intro-round.acceptance.test.tsx). recordAnswer (the only
// stored write, plan Assumptions) and focus moves are the seams spied.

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
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(card);
// Five distinct backs, so multiple choice never falls back to flip (D4 questionFor).
const POOL = CARDS.map((c) => c.back);
const TWO = CARDS.slice(0, 2);

type Game = 'choice' | 'flip' | 'typing' | 'matching';
type Item = { card: StoredCard; reask: boolean; game?: Game };
const practiceSession = (live: StoredCard[]): Session => {
  const fn = (sessionModule as unknown as { practiceSession?: (l: StoredCard[]) => Session })
    .practiceSession;
  expect(fn, 'session.ts exports practiceSession').toBeTypeOf('function');
  return fn!(live);
};
const items = (s: Session) =>
  (s.pending as Item[]).map((item) => [item.card.key, item.game, item.reask]);

interface Options {
  practice?: boolean;
  answered?: string[];
  intro?: boolean;
}
/** Mounts Round over `live` as TodayScreen will (game 'choice', plan step 2). */
const mount = (live: StoredCard[], { practice = true, answered = [], intro }: Options) => {
  const day: DayRecord = {
    ...{ day: DAY, reviews: live.map((c) => c.key), newCards: [] },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  const props = {
    day,
    live,
    pool: POOL,
    game: 'choice' as Game,
    onExit: () => {},
    practice,
    intro,
  };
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

const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const byFocus = (tree: ComponentChildren, name: string) =>
  elements(tree).filter((el) => el.props['data-focus'] === name);
/** What is on stage: the question kind and its word, or 'done'. */
const onStage = (tree: ComponentChildren): string => {
  if (byFocus(tree, 'done').length > 0) return 'done';
  const word = text(byFocus(tree, 'question')[0]?.props.children);
  if (ofClass(tree, 'choice').length > 0) return `choice ${word}`;
  if (ofClass(tree, 'typing').length > 0) return `typing ${word}`;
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
const summary = (tree: ComponentChildren) =>
  // M7 T2.3a: the summary tiles became the round result ("R / N … right first time").
  text(ofClass(tree, 'round-result')[0]?.props.children).replace(/\s+/g, ' ');

/** Answers what's on stage right or wrong, through the UI, then returns the next tree. */
const answerOnStage = async (render: () => ComponentChildren, right: boolean) => {
  let tree = render();
  const stage = onStage(tree);
  const key = stage.split(' ').at(-1)!;
  if (stage.startsWith('choice')) {
    const options = buttons(ofClass(tree, 'choice')[0]);
    const pick = options.find((b) => (text(b.props.children) === `meaning ${key}`) === right);
    expect(pick, `a ${right ? 'right' : 'wrong'} option`).toBeDefined();
    pick!.props.onClick?.();
  } else if (stage.startsWith('typing')) {
    view(tree).props.onSubmit(right ? `meaning ${key}` : 'zzz');
  } else {
    throw new Error(`not a choice or typing question: ${stage}`);
  }
  tree = render();
  const next = button(tree, 'Next');
  expect(next, 'Next after answering').toBeDefined();
  next!.props.onClick?.();
  await flush();
  return pastNextCard(render);
};
/** M4 PR 2: taps Start on a Next card between the passes (after its 240 ms guard), if one shows. */
const pastNextCard = (render: () => ComponentChildren) => {
  const start = ofClass(render(), 'stage-card').flatMap((card) => buttons(card))[0];
  if (!start) return render();
  const later = Date.now() + 1000;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(later);
  start.props.onClick?.();
  clock.mockRestore();
  return render();
};
/** Taps "Got it" on each intro card (after its slide-in guard) until a question shows. */
const pastIntro = (render: () => ComponentChildren) => {
  for (let got = button(render(), 'Got it'); got; got = button(render(), 'Got it')) {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    got.props.onClick?.();
    clock.mockRestore();
  }
  return render();
};
const play = async (render: () => ComponentChildren, answers: boolean[]) => {
  let tree = render();
  for (const right of answers) tree = await answerOnStage(render, right);
  return tree;
};

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
  vi.mocked(useFocusOnChange).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('practiceSession (plan step 1, D4)', () => {
  // D4 "every live card twice — a first pass with game: 'choice', then a second with game:
  // 'typing'"; request.md:32 "multiple choice and then typed"
  it('asks every live card as multiple choice, then every one typed', () => {
    const s = practiceSession(CARDS.slice(0, 3));
    expect(items(s)).toEqual([
      ['k0', 'choice', false],
      ['k1', 'choice', false],
      ['k2', 'choice', false],
      ['k0', 'typing', false],
      ['k1', 'typing', false],
      ['k2', 'typing', false],
    ]);
    expect(s.missed).toBe(0);
  });

  it('is empty for no cards', () => {
    expect(practiceSession([]).pending).toEqual([]);
  });
});

describe('answer() keeps a re-ask in its pass (plan step 1, D4, r1 c-C1)', () => {
  const answerAll = (s: Session, outcomes: Outcome[]) =>
    outcomes.reduce((acc, outcome) => answer(acc, outcome).session, s);

  // D4 "a re-ask keeps its pass's game"; plan step 1 "asserted on the session for a pass-2
  // (typing) miss — the re-ask is typed"
  it('a typed miss is asked again, typed, at the end', () => {
    const after = answerAll(practiceSession(TWO), ['right', 'right', 'wrong']);
    expect(items(after)).toEqual([
      ['k1', 'typing', false],
      ['k0', 'typing', true],
    ]);
    expect(after.missed).toBe(1);
  });

  // D4 same line: a pass-1 miss's re-ask stays multiple choice. M4 PR 2 (C3): it's asked at the
  // end of the multiple-choice pass, before the typed pass, so the passes stay in one piece.
  it('a multiple-choice miss is asked again as multiple choice, before the typed pass', () => {
    const after = answerAll(practiceSession(TWO), ['wrong']);
    expect(items(after)).toEqual([
      ['k1', 'choice', false],
      ['k0', 'choice', true],
      ['k0', 'typing', false],
      ['k1', 'typing', false],
    ]);
  });

  // plan step 1 "normal rounds unchanged": an item without a game re-asks without one
  it('a normal session re-asks with no game', () => {
    const after = answer(sessionModule.startSession(TWO, {}), 'wrong').session;
    expect(after.pending.at(-1)).toEqual({ card: TWO[0], reask: true });
  });
});

describe('questionKey (plan step 1, D4)', () => {
  // D4 "questionKey adds the item's game when present (q|key|typing|false)"
  it("adds the item's game, so the same card's typed question is a new stage", () => {
    const typed = { pending: [{ card: TWO[0], reask: false, game: 'typing' }], missed: 0 };
    expect(questionKey(typed as Session)).toBe('q|k0|typing|false');
  });

  // plan step 1 "normal rounds unchanged (questionKey for an item without game keeps today's form)"
  it('keeps the old form for an item without a game', () => {
    expect(questionKey({ pending: [{ card: TWO[0], reask: false }], missed: 0 })).toBe(
      'q|k0|false',
    );
    expect(questionKey({ pending: [{ card: TWO[0], reask: true }], missed: 0 })).toBe('q|k0|true');
  });
});

describe('a practice round (plan step 1, D4)', () => {
  // D4 "RoundView takes the head item's game ?? game for the question kind"; request.md:32
  it('asks each word as multiple choice, then each typed', async () => {
    const render = mount(TWO, {});
    const seen = [onStage(render())];
    for (let i = 0; i < 4; i += 1) seen.push(onStage(await answerOnStage(render, true)));
    expect(seen).toEqual([
      'choice word k0',
      'choice word k1',
      'typing word k0',
      'typing word k1',
      'done',
    ]);
  });

  // D4 "day.answered is ignored, so today's answers don't skip anything" (plan-review C1)
  it('asks words already answered today, not Round done', () => {
    expect(onStage(mount(TWO, { answered: ['k0', 'k1'] })())).toBe('choice word k0');
  });

  // D4 "total = the session's first-pass item count (2N)"; "so pass 1 moves the bar"
  it('counts 2 answers per word on the bar, and moves it in the multiple-choice pass', async () => {
    const render = mount(TWO, {});
    expect(progress(render())).toEqual({ now: 0, max: 4 });
    expect(progress(await answerOnStage(render, true))).toEqual({ now: 1, max: 4 });
    expect(progress(await answerOnStage(render, true))).toEqual({ now: 2, max: 4 });
    expect(progress(await answerOnStage(render, true))).toEqual({ now: 3, max: 4 });
  });

  // D4 "the progress colour" follows the head item's game
  it("colours the bar by the question's game", async () => {
    const render = mount(TWO, {});
    expect(fillClass(render())).toBe('round-progress__fill--choice');
    expect(fillClass(await play(render, [true, true]))).toBe('round-progress__fill--typing');
  });

  // D4 questionKey "so the same card's typed question slides in and takes focus after its
  // multiple-choice one"
  it('gives the typed question its own stage and focus key', async () => {
    const render = mount(TWO, {});
    const typing = await play(render, [true, true]);
    expect(ofClass(typing, 'round-stage')[0]?.key).toBe('q|k0|typing|false');
    expect(vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[1]).toBe('q|k0|typing|false');
  });

  // plan step 1 "answer() keeps the item's game on a re-ask ... the re-ask is typed": Round's game
  // prop is 'choice', so only the item's game makes the re-ask typed
  it('asks a typed miss again, typed', async () => {
    const render = mount(TWO, {});
    // k0 choice, k1 choice, k0 typed wrong, k1 typed
    expect(onStage(await play(render, [true, true, false, true]))).toBe('typing word k0');
  });

  // request.md:32–33 "practice changes nothing stored"; D4 "saves nothing ... no IndexedDB write
  // at all"; plan step 1 "save never called (spy) through a practice round"
  it('saves nothing, right or wrong, to the end', async () => {
    const render = mount(TWO, {});
    const end = await play(render, [false, true, true, false, true, true]);
    expect(onStage(end)).toBe('done');
    expect(recordAnswer).not.toHaveBeenCalled();
  });

  // D4 'The practice round's title line (above "N left"): "Practice — nothing is saved" (p.muted)'
  it('says above "N left" that nothing is saved', () => {
    const tree = mount(TWO, {})();
    const muted = ofClass(tree, 'muted').map((el) => text(el.props.children).trim());
    const title = muted.indexOf('Practice — nothing is saved');
    expect(title, 'the title line').toBeGreaterThanOrEqual(0);
    expect(muted.indexOf('4 left')).toBeGreaterThan(title);
  });

  // Code review r1: a practice question has its own options seed, not this morning's round's
  // (same day, same card), so the answer's position isn't remembered from earlier
  it("lays out a word's options apart from today's own round", () => {
    const options = (practice: boolean) =>
      buttons(ofClass(mount(TWO, { practice })(), 'choice')[0]).map((b) => text(b.props.children));
    expect(options(true)).not.toEqual(options(false));
  });

  // Code review r1: opening a screen focuses data-focus="screen", and VoiceOver reads on from
  // there, so the notice holds it in practice (Gate 1: read before "N left"); a review round's
  // "N left" keeps it.
  it.each([
    [true, 'Practice — nothing is saved'],
    [false, '2 left'],
  ])('practice %s: the screen focus is on "%s"', (practice, want) => {
    const tree = mount(TWO, { practice })();
    expect(byFocus(tree, 'screen').map((el) => text(el.props.children).trim())).toEqual([want]);
  });

  // D4 "No intro, no matching"
  it('shows no intro and no matching board, even for 4 words', () => {
    const tree = mount(CARDS.slice(0, 4), {})();
    expect(ofClass(tree, 'intro-card')).toHaveLength(0);
    expect(byFocus(tree, 'board')).toHaveLength(0);
    expect(onStage(tree)).toBe('choice word k0');
  });

  // D4 'Round done: "N cards" counts questions in practice ("16 answers" for 8 words)'; plan
  // step 1 'Round done "4 answers" for 2 words, and with one word missed in both passes "50%"'
  it.each([
    ['all right', [true, true, true, true], '4 / 4'],
    // M4 PR 2: k0's choice re-ask now comes before the typed pass.
    ['k0 missed in both passes', [false, true, true, false, true, true], '2 / 4'],
  ])('ends on Round done, %s: 4 answers', async (_, answers, accuracy) => {
    const end = await play(mount(TWO, {}), answers);
    expect(onStage(end)).toBe('done');
    expect(summary(end)).toContain(accuracy);
    expect(summary(end)).toContain('answers right first time');
    // M7 T2.3a: the saved outcomes reach the result, in answer order; re-asks aren't saved, so k0's
    // misses leave wrong, right, wrong, right (k0, k1 per pass): runs of 1.
    expect(summary(end)).toContain(
      answers.every(Boolean) ? '4 right in a row' : '1 right in a row',
    );
  });
});

describe('normal rounds unchanged (plan step 1)', () => {
  // plan step 1 "normal rounds unchanged": answers saved, no practice line, cards counted as cards
  it('a review round saves each answer, has no practice line and ends in cards', async () => {
    const render = mount(TWO, { practice: false });
    expect(text(render())).not.toContain('nothing is saved');
    const end = await play(render, [true, true]);
    expect(onStage(end)).toBe('done');
    expect(recordAnswer).toHaveBeenCalledTimes(2);
    expect(summary(end)).toMatch(/2 \/ 2\s*right first time/);
  });

  // M7 T2.3a: a new-words round's result counts the words its intro met.
  it('a new-words round ends with "2 new words met" and its run', async () => {
    const render = mount(TWO, { practice: false, intro: true });
    pastIntro(render);
    const end = await play(render, [true, true]);
    expect(onStage(end)).toBe('done');
    expect(summary(end)).toContain('2 right in a row');
    expect(summary(end)).toContain('2 new words met');
  });

  it('a review round still skips words answered today', () => {
    expect(onStage(mount(TWO, { practice: false, answered: ['k0'] })())).toBe('choice word k1');
  });
});

describe('RoundDone unit (plan step 1, D4)', () => {
  const page = (cards: number, unit?: [string, string]) =>
    shown(
      renderToString(
        <RoundDone
          cards={cards}
          missed={0}
          startedAt={Date.now()}
          onExit={() => {}}
          {...({ unit } as object)}
        />,
      ),
    );

  // D4 "RoundDone gets unit?: [one, many] (default card/cards); practice passes ['answer',
  // 'answers']"; "16 answers" for 8 words
  it.each([
    [16, ['answer', 'answers'], '16 / 16 answers right first time'],
    [1, ['answer', 'answers'], '1 / 1 answer right first time'],
    [3, undefined, '3 / 3 right first time'],
    [1, undefined, '1 / 1 right first time'],
  ] as [number, [string, string] | undefined, string][])(
    '%i with unit %j reads "%s"',
    (cards, unit, want) => {
      expect(page(cards, unit)).toContain(want);
    },
  );
});
