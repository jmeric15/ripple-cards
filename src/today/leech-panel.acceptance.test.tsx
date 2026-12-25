import { Fragment, h, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { elements as outerHtml, shown as flatText } from './fixtures';
import { Round, RoundView } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 2 (the nudge), through AnswerPanel and the full Round.
// request.md:104 (Gate 1, picked) 'Answer panel on a miss — "You keep missing this word. A rewrite
// or a hint often helps." with the existing Edit word button, shown on the miss that reaches 6.'
// request.md:57 "A word missed 6 or more times (`schedule.lapses`)". Class and place (just above
// Edit word) are plan step 2's. Harness: i-was-right.acceptance.test.tsx.
//
// 16.1 (feat/fix-word, plan v3 Step 2): the nudge becomes a note and Fix this word beside Next, on
// the 4th miss. Sources: request.md:25-27 → design.md:62-63 "After a word's **4th miss** … its
// answer offers **Fix this word** (opens the edit form …), with Next beside it (mock-up "6 · A
// stuck word")"; ripple-m13-16-plan.md:156-157 'the miss shows "This is your 4th miss of this word
// · An example, a hint or a note often makes it stick." and **Fix this word** beside Next'. The
// mock-up (plan.md :13-16, decisions.md "Mock-up read"): the result, then a coral-bordered card
// holding the two lines, then a row of Fix this word (outlined, left) and Next (primary, right).
// Names (`stuckMiss`, `answer-panel__stuck`, `answer-panel__actions`) are plan Step 2's.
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

// 16.1 changed (plan Step 2): the old nudge goes; the note's two lines replace it (ms:156-157).
const OLD_NUDGE = 'You keep missing';
const FOURTH = 'This is your 4th miss of this word';
const STICK = 'An example, a hint or a note often makes it stick.';
const NOW = Date.UTC(2026, 11, 23, 12);
const card = (key: string, lapses: number): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: { due: NOW, stability: 2, difficulty: 7, reps: lapses + 3, lapses, lastReview: NOW },
});
type Game = 'choice' | 'typing';

const mount = (game: Game, lapses: number) => {
  const live = [card('k0', lapses), card('k1', 0)];
  const day: DayRecord = { day: '2026-12-23', reviews: ['k0', 'k1'], newCards: [], answered: {} };
  const extra = ['k2', 'k3', 'k4'].map((k) => `meaning ${k}`);
  const props = { day, live, pool: [...live.map((c) => c.back), ...extra], game, onExit: () => {} };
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
type Render = ReturnType<typeof mount>;

const findVnode = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findVnode(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findVnode(vnode.props.children, type) : undefined;
};
const roundView = (render: Render) =>
  findVnode(render(), RoundView) as VNode<{ onSubmit: (s: string) => void }>;
/** What the round shows now, rendered to markup. */
const shown = (render: Render) => renderToString(h(RoundView, roundView(render).props as never));
const labels = (node: ComponentChildren) => buttons(node).map((b) => text(b.props.children).trim());
const tap = async (render: Render, label: string) => {
  const found = buttons(render()).find((b) => text(b.props.children).trim() === label);
  expect(found, `a "${label}" button`).toBeDefined();
  found!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const pick = (render: Render, right: boolean) => {
  const choice = elements(render()).find((el) => classes(el).includes('choice'));
  buttons(choice)
    .find((b) => (text(b.props.children) === 'meaning k0') === right)!
    .props.onClick?.();
};
const answerK0 = (render: Render, game: Game, right: boolean) =>
  game === 'typing'
    ? roundView(render).props.onSubmit(right ? 'meaning k0' : 'zzz')
    : pick(render, right);

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('AnswerPanel stuck note (16.1 plan Step 2)', () => {
  const WRONG = { tone: 'wrong', status: 'Not quite — the answer is cat' } as const;
  // 16.1 changed (plan Step 2): `stuckMiss` (the miss's number) replaces `leech`.
  const panel = (stuckMiss?: number, onEdit?: () => void) =>
    renderToString(
      <AnswerPanel result={WRONG} onNext={() => {}} onEdit={onEdit} stuckMiss={stuckMiss}>
        <p>el gato come</p>
      </AnswerPanel>,
    );

  // 16.1 changed (plan Step 2): was "the nudge, with its class, between Next and Edit word". Now
  // the mock-up's order (ms:156-157; plan.md :13-16): the result's body, then the note card
  // (id answer-stuck, class answer-panel__stuck) with its two lines, then the row of Fix this word
  // and Next; the old nudge and its class are gone.
  it('shows the note, with its id and class, after the body and before Fix this word and Next', () => {
    const markup = panel(4, () => {});
    const [note] = outerHtml(markup, 'answer-panel__stuck');
    expect(note, 'an .answer-panel__stuck note').toBeDefined();
    expect(note).toMatch(/^<\w+\b[^>]*\bid="answer-stuck"/);
    expect(flatText(note)).toContain(FOURTH);
    expect(flatText(note)).toContain(STICK);
    expect(flatText(note).indexOf(FOURTH)).toBeLessThan(flatText(note).indexOf(STICK));
    const at = ['el gato come', FOURTH, '>Fix this word<', '>Next<'].map((s) => markup.indexOf(s));
    expect(
      at.every((i) => i >= 0),
      `all four shown: ${at}`,
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(markup).not.toContain(OLD_NUDGE);
    expect(markup).not.toContain('answer-panel__leech');
  });

  // 16.1 changed (plan Step 2 "Otherwise the panel is as now (Next, then Edit word under it)"):
  // not stuck, no note and no Fix this word; Edit word still follows Next.
  it('shows no note when not stuck: Next, then Edit word, as before', () => {
    const markup = panel(undefined, () => {});
    expect(markup).not.toContain('answer-stuck');
    expect(markup).not.toContain('Fix this word');
    expect(labels(AnswerPanel({ result: WRONG, onNext: () => {}, onEdit: () => {} }))).toEqual([
      'Next',
      'Edit word',
    ]);
  });

  // request.md:104 "with the existing Edit word button": no Edit word, no nudge
  // 16.1 changed (plan Step 2 "With `onEdit` and `stuckMiss`"): without onEdit there is no form
  // to open, so no note and no Fix this word; Next alone.
  it('shows no note without onEdit', () => {
    const markup = panel(4);
    expect(markup).not.toContain('answer-stuck');
    expect(markup).not.toContain('miss of this word');
    expect(labels(AnswerPanel({ result: WRONG, onNext: () => {}, stuckMiss: 4 }))).toEqual([
      'Next',
    ]);
  });
});

describe('the stuck note in a round (16.1 plan Step 2)', () => {
  // request.md:104 "shown on the miss that reaches 6": 5 stored lapses + this miss
  // 16.1 changed (plan Step 2; design.md:62 "4th miss"): 3 stored lapses + this miss is the 4th.
  it.each<Game>(['typing', 'choice'])(
    '%s: a miss at 3 stored lapses shows "This is your 4th miss of this word"',
    (game) => {
      const render = mount(game, 3);
      expect(shown(render)).not.toContain('miss of this word');
      answerK0(render, game, false);
      const markup = shown(render);
      expect(markup).toContain(FOURTH);
      expect(markup).toContain(STICK);
      expect(labels(render())).toContain('Fix this word');
    },
  );

  // request.md:57 "6 or more times": this miss makes 5
  // 16.1 changed (plan Step 1; D7 "4+"): 2 stored lapses + this miss makes 3, so no note.
  it.each<Game>(['typing', 'choice'])('%s: a miss at 2 stored lapses shows none', (game) => {
    const render = mount(game, 2);
    answerK0(render, game, false);
    expect(shown(render)).not.toContain('miss of this word');
    expect(labels(render())).not.toContain('Fix this word');
    expect(labels(render())).toContain('Edit word');
  });

  // request.md:104 "on a miss"
  // 16.1 changed (plan Step 2): the new note's text (was the nudge's).
  it.each<Game>(['typing', 'choice'])('%s: a right answer at 9 lapses shows none', (game) => {
    const render = mount(game, 9);
    answerK0(render, game, true);
    expect(shown(render)).not.toContain('miss of this word');
    expect(labels(render())).not.toContain('Fix this word');
  });

  // request.md:98-100 "I was right" re-marks the miss as known but hard: no longer a miss
  // 16.1 changed (plan Step 1 "'I was right' re-marks a typed miss right, so the note goes"; Step 2
  // "Otherwise the panel is as now"): at 3 (was 5); the note and Fix this word go, Edit word is back.
  it('typing: "I was right" on the miss at 3 takes the note away', async () => {
    const render = mount('typing', 3);
    answerK0(render, 'typing', false);
    expect(shown(render)).toContain(FOURTH);
    await tap(render, 'I was right');
    expect(shown(render)).not.toContain('miss of this word');
    expect(labels(render())).not.toContain('Fix this word');
    expect(labels(render())).toContain('Edit word');
  });
});
