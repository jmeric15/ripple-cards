import { Fragment, h, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { Round, RoundView } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 2 (the nudge), through AnswerPanel and the full Round.
// request.md:104 (Gate 1, picked) 'Answer panel on a miss — "You keep missing this word. A rewrite
// or a hint often helps." with the existing Edit word button, shown on the miss that reaches 6.'
// request.md:57 "A word missed 6 or more times (`schedule.lapses`)". Class and place (just above
// Edit word) are plan step 2's. Harness: i-was-right.acceptance.test.tsx.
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

const NUDGE = 'You keep missing this word. A rewrite or a hint often helps.'; // request.md:104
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

describe('AnswerPanel leech line (plan step 2)', () => {
  const WRONG = { tone: 'wrong', status: 'Not quite — the answer is cat' } as const;
  const panel = (leech: boolean, onEdit?: () => void) =>
    renderToString(<AnswerPanel result={WRONG} onNext={() => {}} onEdit={onEdit} leech={leech} />);

  // request.md:104 the nudge "with the existing Edit word button"; plan step 2 "just above Edit word"
  it('shows the nudge, with its class, between Next and Edit word', () => {
    const markup = panel(true, () => {});
    expect(markup).toContain(NUDGE);
    expect(markup).toMatch(/class="[^"]*\banswer-panel__leech\b[^"]*"[^>]*>[^<]*You keep missing/);
    const [next, nudge, edit] = ['>Next<', NUDGE, '>Edit word<'].map((s) => markup.indexOf(s));
    expect(next).toBeGreaterThanOrEqual(0);
    expect(nudge).toBeGreaterThan(next);
    expect(edit).toBeGreaterThan(nudge);
  });

  it('shows no nudge when not a leech', () => {
    expect(panel(false, () => {})).not.toContain('You keep missing');
  });

  // request.md:104 "with the existing Edit word button": no Edit word, no nudge
  it('shows no nudge without Edit word', () => {
    expect(panel(true)).not.toContain('You keep missing');
  });
});

describe('the nudge in a round (plan step 2)', () => {
  // request.md:104 "shown on the miss that reaches 6": 5 stored lapses + this miss
  it.each<Game>(['typing', 'choice'])('%s: a miss at 5 stored lapses shows the nudge', (game) => {
    const render = mount(game, 5);
    expect(shown(render)).not.toContain('You keep missing');
    answerK0(render, game, false);
    expect(shown(render)).toContain(NUDGE);
  });

  // request.md:57 "6 or more times": this miss makes 5
  it.each<Game>(['typing', 'choice'])('%s: a miss at 4 stored lapses shows none', (game) => {
    const render = mount(game, 4);
    answerK0(render, game, false);
    expect(shown(render)).not.toContain('You keep missing');
  });

  // request.md:104 "on a miss"
  it.each<Game>(['typing', 'choice'])('%s: a right answer at 9 lapses shows none', (game) => {
    const render = mount(game, 9);
    answerK0(render, game, true);
    expect(shown(render)).not.toContain('You keep missing');
  });

  // request.md:98-100 "I was right" re-marks the miss as known but hard: no longer a miss
  it('typing: "I was right" on the miss at 5 takes the nudge away', async () => {
    const render = mount('typing', 5);
    answerK0(render, 'typing', false);
    expect(shown(render)).toContain(NUDGE);
    await tap(render, 'I was right');
    expect(shown(render)).not.toContain('You keep missing');
  });
});
