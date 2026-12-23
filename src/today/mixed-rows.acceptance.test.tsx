import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Icon } from '../design/Icon';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements as htmlElements, props, shown, stylesheets } from './fixtures';
import type { Stage } from './session';
import { buttons, classes, elements, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, plan.md step 3 (Today rows), step 2 / amendment C3 (TodayScreen passes only `stages`),
// step 4 (docs), with amendments C1 (estimate ≥ 300 s, Math.round(seconds / 60)) and C2 (one icon per
// stage: GAME_ICONS for review stages, `plus` for New words). request.md:24 'Rows read like "Round 2
// · 14 cards" with small icons for the games inside; a rough time estimate on heavy days';
// request.md:26 Continue and Keep going keep working; request.md:41 new iPhone checks go in
// docs/iphone-checklist.md.
//
// No DOM: TodayScreen is called as a function under a stand-in for preact/hooks that keeps its
// state and runs its effects between renders (pattern from practice-today.acceptance.test.tsx).
const hooks = vi.hoisted(() => ({
  slots: [] as { v: unknown }[],
  i: 0,
  owned: false,
  effects: [] as (() => void)[],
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
    const s = slot(() => ({ deps: undefined as unknown[] | undefined }));
    if (!hooks.owned || (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i])))) return;
    s.v.deps = deps;
    hooks.effects.push(() => void fn());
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
  loadToday: vi.fn(async () => loaded),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- fixtures: m* multiple-choice reviews, t* typing reviews, n* new words, x* Keep going ------
const keys = (prefix: string, n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => `${prefix}${from + i}`);
const card = (key: string, sameBack = false): StoredCard => ({
  ...{ key, front: key, back: sameBack ? 'same' : `back ${key}`, tags: [] },
  ...{ archived: false, createdAt: 1 },
});
interface Spec {
  mc?: number;
  typing?: number;
  fresh?: number;
  answered?: string[];
  extraRounds?: string[][];
  sameBack?: boolean;
}
const today = (spec: Spec): TodayState => {
  const { mc = 0, typing = 0, fresh = 0, answered = [], extraRounds, sameBack } = spec;
  const day: DayRecord = {
    ...{ day: '2026-12-15', reviews: [...keys('m', mc), ...keys('t', typing)] },
    ...{ typing: keys('t', typing), newCards: keys('n', fresh), extraRounds },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  const all = [...day.reviews, ...day.newCards, ...(extraRounds ?? []).flat()];
  return { status: 'ready', day, cards: all.map((k) => card(k, sameBack)), streak: 0 };
};
// The seed at M6's floor of about 10 a round: R1 8 MC + 2 typing, R2 3 MC + 2 typing + 5 new,
// R3 2 MC + 3 typing + 5 new (mixed-rounds.acceptance).
const SEED: Spec = { mc: 13, typing: 7, fresh: 10 };
let loaded: TodayState = today(SEED);

// --- rows, from markup (text) and from vnodes (icons, badges, buttons) -------------------------
const HIDDEN = /<span class="visually-hidden">([^<]*)<\/span>/g;
const rowMarkup = (state: TodayState) =>
  htmlElements(renderToString(<TodayView {...props(state)} />), 'round-row').filter((r) =>
    r.startsWith('<li'),
  );
/** What each row shows on screen (hidden text left out), on one line. */
const seen = (state: TodayState) => rowMarkup(state).map((r) => shown(r.replace(HIDDEN, '')));
/** What each row says only to VoiceOver. */
const hidden = (state: TodayState) =>
  rowMarkup(state).map((r) => [...r.matchAll(HIDDEN)].map((m) => m[1]).join(''));
const rowNodes = (state: TodayState) =>
  elements(TodayView(props(state))).filter(
    (el) => el.type === 'li' && classes(el).includes('round-row'),
  );
/** The Icon names under `node`, in order. */
const icons = (node: ComponentChildren): string[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(icons);
  const vnode = node as VNode<{ name?: string; children?: ComponentChildren }>;
  if (vnode.type === Icon) return [vnode.props.name!];
  if (typeof vnode.type === 'function') {
    return icons((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  return icons(vnode.props.children);
};
// 6.7a: the number sits in the node's disc (aria-hidden); a done row's node is the ✓ itself.
const numberBadge = (row: ElementNode) =>
  elements(row.props.children).find(
    (el) =>
      classes(el).includes('round-row__disc') || classes(el).includes('round-row__node--done'),
  );
const labels = (state: TodayState) =>
  buttons(TodayView(props(state))).map((b) => (b.props as { 'aria-label'?: string })['aria-label']);

beforeEach(() => {
  vi.stubGlobal('localStorage', undefined);
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Today's rows (plan step 3)", () => {
  // request.md:24 'Rows read like "Round 2 · 14 cards"'; plan step 3 name "Round N", meta "14 cards"
  it('names each row "Round N" and counts its cards', () => {
    expect(seen(today(SEED))).toEqual([
      expect.stringMatching(/Round 1 .*10 cards/),
      expect.stringMatching(/Round 2 .*10 cards/),
      expect.stringMatching(/Round 3 .*10 cards/),
    ]);
    expect(seen(today(SEED)).join()).not.toMatch(/about|left/);
  });

  // plan step 3 "6 of 14 left" / "done"; request.md:26 Continue keeps working. 42 reviews make
  // three rounds of 14; round 1 holds every third (m0, m3, …), 8 of them answered.
  it('says "6 of 14 left" and Continue on a part-done row', () => {
    const state = today({ mc: 42, answered: keys('m', 8).map((_, i) => `m${i * 3}`) });
    const rows = seen(state);
    expect(rows[0]).toMatch(/Round 1 .*6 of 14 left/);
    expect(rows[1]).toMatch(/Round 2 .*14 cards/);
    expect(labels(state)).toEqual(
      expect.arrayContaining(['Continue round 1', 'Start round 2', 'Start round 3']),
    );
  });

  // M7 T1.5b-1: a finished row shows "N of M right"; "done" is said to VoiceOver only.
  it('says "N of M right", with a ✓ badge and no button, on a finished row', () => {
    const round1 = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm8', 'm11', 't1', 't4'];
    const state = today({ ...SEED, answered: round1 });
    expect(seen(state)[0]).toMatch(/Round 1 .*\d+ of \d+ right$/);
    expect(hidden(state)[0]).toContain('done, ');
    expect(text(numberBadge(rowNodes(state)[0])).trim()).toBe('✓');
    expect(labels(state)).not.toContain('Start round 1');
    expect(labels(state)).toEqual(expect.arrayContaining(['Start round 2', 'Start round 3']));
  });

  // plan step 3 "badge the round number (✓ when done) in a neutral colour (round-row__badge--number)"
  it('badges each row with its number, hidden from VoiceOver', () => {
    const badges = rowNodes(today(SEED)).map(numberBadge);
    expect(badges.map((b) => b && text(b).trim())).toEqual(['1', '2', '3']);
    expect(badges.map((b) => b?.props['aria-hidden'])).toEqual(['true', 'true', 'true']);
  });

  it('app.css styles the node holding the number', () => {
    expect(stylesheets()).toMatch(/\.round-row__node\b[^{]*\{/);
  });

  // amendment C2: one icon per stage, GAME_ICONS for review stages and `plus` for New words
  it.each([
    [
      'the seed day',
      SEED,
      [
        ['list-checks', 'keyboard'],
        ['list-checks', 'keyboard', 'plus'],
        ['list-checks', 'keyboard', 'plus'],
      ],
    ],
    ['a flip deck', { mc: 2, fresh: 3, sameBack: true }, [['cards', 'plus']]],
    ['3 new words on choice', { mc: 17, fresh: 3 }, [['list-checks'], ['list-checks', 'plus']]],
  ])('shows one icon per stage for %s', (_, spec, want) => {
    expect(rowNodes(today(spec)).map((row) => icons(row.props.children))).toEqual(want);
  });

  // plan step 3 'visually-hidden ", Multiple choice, Typing, New words" (stageName)'
  it('names the stages to VoiceOver only', () => {
    const said = hidden(today(SEED));
    expect(said[0]).toContain('Multiple choice, Typing');
    expect(said[1]).toContain('Typing, New words');
    expect(said[2]).toContain('New words');
    expect(seen(today(SEED)).join()).not.toMatch(/Multiple choice|Typing|New words/);
  });

  // request.md:24 "a rough time estimate on heavy days"; amendment C1 threshold 300 s, rounded to
  // the nearest minute. Each round gets a third of each list (8 s a choice, 15 s typed).
  it.each([
    [84, 15, '33 cards', undefined],
    [90, 12, '34 cards', 'about 5 min'],
    [84, 21, '35 cards', 'about 5 min'],
    [90, 18, '36 cards', 'about 6 min'],
  ])('%i MC + %i typing: "%s" then %s', (mc, typing, count, estimate) => {
    const rows = seen(today({ mc, typing }));
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toContain(estimate ? `${count} · ${estimate}` : count);
      if (!estimate) expect(row).not.toContain('about');
    }
  });

  // request.md:26 Keep going keeps working; plan step 3 "Keep going rows unchanged in look"
  it('keeps Keep going rows as they were', () => {
    const answered = [...keys('m', 13), ...keys('t', 7), ...keys('n', 10)];
    const state = today({ ...SEED, answered, extraRounds: [keys('x', 5), keys('x', 2, 5)] });
    const rows = rowMarkup(state).map(shown);
    expect(rows.slice(3)).toEqual([
      expect.stringMatching(/More new words — Matching pairs , 5 left$/),
      expect.stringMatching(/More new words — Multiple choice , 2 left$/),
    ]);
    expect(labels(state)).toEqual(
      expect.arrayContaining(['Start extra round 1', 'Start extra round 2']),
    );
  });
});

describe('TodayScreen opens a round with its stages (amendment C3)', () => {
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
    return tree.props.children as Shown;
  };
  const settle = async () => {
    for (let n = 0; n < 3; n++) {
      render();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return render();
  };
  const open = async (label: string) => {
    hooks.slots = [];
    const view = await settle();
    const start = buttons(TodayView(view.props as unknown as Parameters<typeof TodayView>[0])).find(
      (b) => (b.props as { 'aria-label'?: string })['aria-label'] === label,
    );
    expect(start, label).toBeDefined();
    start!.props.onClick?.();
    return render().props;
  };
  const stageList = (stages: unknown) =>
    (stages as Stage[] | undefined)?.map(
      (s) => `${s.intro ? 'new:' : ''}${s.game}: ${s.cards.map((c) => c.key).join(' ')}`,
    );

  // C3 "TodayScreen passes only `stages` for today's and Keep going rounds"
  it("passes round 2's stages to Round, and no live, game or intro", async () => {
    loaded = today(SEED);
    const p = await open('Start round 2');
    expect(stageList(p.stages)).toEqual([
      'choice: m6 m9 m12',
      'typing: t2 t5',
      'new:matching: n0 n1 n2 n3 n4',
    ]);
    expect([p.live, p.game, p.intro]).toEqual([undefined, undefined, undefined]);
  });

  it("passes a Keep going round's one New words stage the same way", async () => {
    const answered = [...keys('m', 13), ...keys('t', 7), ...keys('n', 10)];
    loaded = today({ ...SEED, answered, extraRounds: [keys('x', 5)] });
    const p = await open('Start extra round 1');
    expect(stageList(p.stages)).toEqual(['new:matching: x0 x1 x2 x3 x4']);
    expect([p.live, p.game, p.intro]).toEqual([undefined, undefined, undefined]);
  });
});

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

describe('docs (plan step 4)', () => {
  const flat = (s: string) => s.replace(/\s+/g, ' ');
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  const checklist = readFileSync(
    new URL('../../docs/iphone-checklist.md', import.meta.url),
    'utf8',
  );
  /** README paragraphs about today's path (the practice paragraph left out). */
  const path = readme
    .split(/\n\s*\n/)
    .map(flat)
    .filter((p) => !p.includes('Practise'));
  /** Unticked Milestone 4 checklist items, each on one line. */
  const m4 = checklist
    .split(/^- /m)
    .slice(1)
    .map((item) => flat(`- ${item}`))
    .filter((item) => item.startsWith('- [ ]') && /Milestone 4/.test(item));

  // plan step 4 "README learning-path paragraph rewritten (up to three rounds, stages, Next cards)"
  it('README says the day is up to three rounds, with Next cards between games', () => {
    expect(path.some((p) => /up to (three|3) (mixed )?rounds/i.test(p))).toBe(true);
    expect(path.some((p) => /Next: New words/.test(p))).toBe(true);
  });

  // plan step 4 checklist items; request.md:41 "add any new iPhone checks"
  it.each([
    ['the Round N rows', (i: string) => /Round (\d|N)/.test(i) && /icon/i.test(i)],
    [
      'Next: New words with VoiceOver',
      (i: string) => /Next: New words/.test(i) && /VoiceOver/.test(i),
    ],
    [
      'Next cards with Reduce Motion',
      (i: string) => /Next: New/.test(i) && /Reduce Motion/.test(i),
    ],
    ['the heavy-day estimate', (i: string) => /about \w+ min/.test(i)],
    [
      'a raise regrouping the Round rows',
      (i: string) => /New cards per day/.test(i) && /Round (\d|N)|reopen/i.test(i),
    ],
  ])('the checklist has an unticked Milestone 4 item for %s', (_, matches) => {
    expect(m4.filter(matches)).not.toHaveLength(0);
  });
});
