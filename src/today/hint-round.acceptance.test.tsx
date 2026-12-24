import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 3 (Round: hint line, aria-label, scoring) and step 2's stage line.
// request.md Gate 0 Q2 "A hint line under the word … "p _ _ _ _" … The box starts empty and you
// type the whole answer. VoiceOver reads "5 letters, starts with p""; roadmap M9 "unscramble and
// hint typing count as known but hard (`recognised`/`typo` → Hard)". Plan step 3: hinted right →
// recognised, typo → typo, wrong → wrong, I was right → typo; status stays "Correct!". 13.1 (M13
// design: Recall right = Good) made a hinted right `right`.
// Harness: i-was-right.acceptance.test.tsx (Round called under a preact/hooks stand-in).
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

const BACKS = ['perro', 'gatos', 'casa', 'mesa', 'libro'];
const CARDS: StoredCard[] = BACKS.map((back, i) => ({
  ...{ key: `k${i}`, front: `word k${i}`, back },
  ...{ tags: [], archived: false, createdAt: 1 },
}));
const mount = (games: { stages: Stage[] } | { live: StoredCard[]; game: string }) => {
  const day: DayRecord = { day: '2026-12-24', reviews: ['k0', 'k1'], newCards: [], answered: {} };
  const props = { ...games, day, pool: BACKS, onExit: () => {} };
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
const hinted = () => mount({ live: CARDS.slice(0, 2), game: 'hint' });
type Render = ReturnType<typeof mount>;
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const type = (render: Render, typed: string) => {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  const fields = { namedItem: () => input };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: fields },
  });
  return render();
};
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
const hintLine = (tree: ComponentChildren) =>
  elements(tree).find((el) => text(el.props.children) === 'p _ _ _ _');

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('the hint line (plan step 3; Gate 0 Q2)', () => {
  it('shows "p _ _ _ _" under the front, read as "5 letters, starts with p"', () => {
    const all = elements(hinted()());
    // Searched in `all` itself: hintLine(all) re-expands components, giving fresh nodes.
    const line = all.find((el) => text(el.props.children) === 'p _ _ _ _');
    expect(line, 'the hint line').toBeDefined();
    expect(line!.props['aria-label']).toBe('5 letters, starts with p');
    expect(classes(line!)).toContain('muted');
    const front = all.find((el) => el.props['data-focus'] === 'question')!;
    expect(text(front.props.children)).toBe('word k0');
    expect(all.indexOf(line!)).toBeGreaterThan(all.indexOf(front));
  });

  // Gate 0 Q2 "Typing with no hint" is Master's game: plain typing shows none
  it('plain typing shows no hint line', () => {
    expect(hintLine(mount({ live: CARDS.slice(0, 2), game: 'typing' })())).toBeUndefined();
  });
});

describe('hinted scoring (plan step 3; roadmap "count as known but hard")', () => {
  it.each([
    ['perro', 'right'], // right with a hint: known (13.1; was recognised)
    ['pero', 'typo'], // one slip in a 5-letter answer
    ['zzz', 'wrong'],
  ])('typing %j then Next saves %s', async (typed, outcome) => {
    const render = hinted();
    type(render, typed);
    await tap(render, 'Next');
    expect(saved()).toEqual([['k0', outcome]]);
  });

  // plan step 3 'Status text stays "Correct!" for a right hinted answer'
  it('a right hinted answer still says "Correct!"', () => {
    expect(text(type(hinted(), 'perro'))).toContain('Correct!');
  });

  // plan step 3 "I was right (→ `typo`)"
  it('"I was right" after a hinted miss saves typo', async () => {
    const render = hinted();
    type(render, 'zzz');
    await tap(render, 'I was right');
    await tap(render, 'Next');
    expect(saved()).toEqual([['k0', 'typo']]);
  });
});

// plan step 2: NextStageCard "Next: Typing with a hint" and STAGE_LINES
// "Type the answer. Its first letter and length are shown."
it('the Next card before a hint stage names it and says what it asks', async () => {
  const render = mount({
    stages: [
      { game: 'choice', cards: [CARDS[0]], intro: false },
      { game: 'hint', cards: [CARDS[1]], intro: false } as unknown as Stage,
    ],
  });
  button(
    elements(render()).find((el) => classes(el).includes('choice')),
    'perro',
  )!.props.onClick?.();
  const card = elements(await tap(render, 'Next')).find((el) => classes(el).includes('stage-card'));
  expect(text(card)).toContain('Next: Typing with a hint');
  expect(text(card)).toContain('Type the answer. Its first letter and length are shown.');
});
